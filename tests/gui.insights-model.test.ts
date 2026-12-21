import { describe, expect, it } from "vite-plus/test";
import type { QuotaSnapshot } from "../src/core/types.js";
import type { UsageReport } from "../src/core/usage.js";
import {
  agentGroups,
  cacheStats,
  healthSummary,
  heatmap,
  overviewModel,
  providerTrends,
} from "../src/gui/insights-model.js";
import { providerSnapshot, quotaRow } from "./helpers/fake-answers.js";
import { REPORT } from "./helpers/usage-report.js";

const tokens = (processed: number) => ({
  processed,
  cachedInput: 0,
  uncachedInput: processed,
  output: 0,
});

function withAgents(): UsageReport {
  return {
    ...structuredClone(REPORT),
    agents: [
      {
        agent: "build",
        providerID: "anthropic",
        modelID: "opus",
        role: "parent",
        tokens: tokens(1_000),
        requests: 2,
        costUsd: 3,
        unpricedTokens: 0,
      },
      {
        agent: "build",
        providerID: "anthropic",
        modelID: "opus",
        role: "child",
        tokens: tokens(500),
        requests: 1,
        costUsd: 1,
        unpricedTokens: 0,
      },
      {
        agent: "plan",
        providerID: "openai",
        modelID: "sol",
        role: "parent",
        tokens: tokens(4_000),
        requests: 3,
        costUsd: 2,
        unpricedTokens: 0,
      },
    ],
  };
}

describe("GUI insights model", () => {
  it("ranks agents by cost or tokens, splits parent and child, and filters by provider", () => {
    const report = withAgents();
    const byCost = agentGroups(report, undefined, "cost");
    expect(byCost.map((group) => [group.agent, group.costUsd, group.costShare])).toEqual([
      ["build", 4, 4 / 6],
      ["plan", 2, 2 / 6],
    ]);
    expect(byCost[0].parent).toEqual({ costUsd: 3, tokens: 1_000, requests: 2 });
    expect(byCost[0].child).toEqual({ costUsd: 1, tokens: 500, requests: 1 });
    expect(byCost[0].rows.map((row) => row.role)).toEqual(["parent", "child"]);
    const byTokens = agentGroups(report, undefined, "tokens");
    expect(byTokens.map((group) => group.agent)).toEqual(["plan", "build"]);
    expect(agentGroups(report, "openai", "cost").map((group) => group.agent)).toEqual(["plan"]);
  });

  it("summarises the period, top provider and top agent for Overview", () => {
    const now = new Date(2026, 9, 27, 12).getTime();
    const model = overviewModel(withAgents(), undefined, now, undefined);
    expect(model.cost).toMatchObject({
      total: 8,
      latest: 4,
      previous: 2,
      change: 1,
      isToday: true,
    });
    expect(model.tokens.total).toBe(5_000);
    expect(model.tokens.latest).toBe(1_600);
    expect(model.tokens.previous).toBe(3_000);
    expect(model.providers[0]).toEqual({
      providerID: "anthropic",
      name: "Anthropic",
      costUsd: 6,
      tokens: 1_000,
      share: 0.75,
    });
    expect(model.topAgent).toEqual({
      agent: "build",
      costUsd: 4,
      tokens: 1_500,
      share: 4 / 6,
    });
    const filtered = overviewModel(withAgents(), undefined, now, "openai");
    expect(filtered.cost.total).toBe(2);
    expect(filtered.topAgent).toMatchObject({ agent: "plan", costUsd: 2 });
  });

  it("builds a daily heatmap whose shades follow the busiest day", () => {
    const map = heatmap(withAgents(), "cost", undefined);
    expect(map.max).toBe(4);
    expect(map.total).toBe(8);
    expect(map.cells).toEqual([
      { date: "2026-10-25", value: 2, level: 2 },
      { date: "2026-10-26", value: 2, level: 2 },
      { date: "2026-10-27", value: 4, level: 4 },
    ]);
    expect(heatmap(withAgents(), "tokens", "openai").cells.map((cell) => cell.value)).toEqual([
      0, 3_000, 1_000,
    ]);
  });

  it("compares each provider's second half with its first half and reports cache stats", () => {
    const trends = providerTrends(withAgents(), "cost", undefined);
    expect(trends.map((row) => [row.providerID, row.total, row.change])).toEqual([
      ["anthropic", 6, 1],
      ["openai", 2, undefined],
    ]);
    const cache = cacheStats(withAgents(), undefined);
    expect(cache.cachedInput).toBe(1_300);
    expect(cache.uncachedInput).toBe(2_100);
    expect(cache.hit?.text).toBe("38%");
    expect(cache.savingsUsd).toBe(1.5);
  });

  it("classifies quota health worst first and counts errors, risk and on-track rows", () => {
    const now = Date.parse("2026-10-27T12:00:00Z");
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;
    const snapshot: QuotaSnapshot = {
      version: 6,
      serverId: "local",
      revision: 1,
      generatedAtMs: now,
      providers: [
        providerSnapshot(
          "openai",
          "OpenAI",
          [
            quotaRow("openai.low", {
              label: "Weekly",
              window: "week",
              percentRemaining: 5,
              windowStartedAt: new Date(now - 5 * day).toISOString(),
              resetsAt: new Date(now + 2 * day).toISOString(),
            }),
            quotaRow("openai.fast", {
              label: "5h",
              window: "five_hour",
              percentRemaining: 20,
              windowStartedAt: new Date(now - 3 * hour).toISOString(),
              resetsAt: new Date(now + 2 * hour).toISOString(),
            }),
          ],
          { checkedAtMs: now },
        ),
        providerSnapshot(
          "anthropic",
          "Anthropic",
          [
            quotaRow("anthropic.steady", {
              label: "Weekly",
              window: "week",
              percentRemaining: 90,
              windowStartedAt: new Date(now - 1 * day).toISOString(),
              resetsAt: new Date(now + 6 * day).toISOString(),
            }),
            quotaRow("anthropic.unknown", { label: "Balance", type: "balance", text: "$5" }),
          ],
          { checkedAtMs: now - 60_000 },
        ),
        providerSnapshot("broken", "Broken", [], {
          checkedAtMs: now,
          error: { code: "timeout" },
        }),
      ],
      settings: { values: {}, fromFile: [], custom: [], providers: [] },
      resetNotices: [],
    };
    const health = healthSummary(snapshot, now, undefined);
    expect(health?.status).toBe("critical");
    expect(health?.counts).toMatchObject({
      critical: 1,
      at_risk: 1,
      on_track: 1,
      unknown: 1,
      error: 1,
    });
    expect(health?.rows[0]).toMatchObject({
      providerName: "OpenAI",
      rowName: "Weekly",
      status: "critical",
    });
    expect(health?.rows.at(-1)).toMatchObject({ status: "on_track" });
  });
});
