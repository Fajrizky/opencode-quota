import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  answer,
  changed,
  first,
  host,
  keyed,
  named,
  nodes,
  props,
  settle,
  type Tree,
} from "./helpers/rune-host.js";
import { REPORT } from "./helpers/usage-report.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
const text = (tree: Tree) =>
  nodes(tree)
    .map((node) => node.text)
    .join(" ");
function withAgents(report = REPORT) {
  return {
    ...structuredClone(report),
    agents: [
      {
        agent: "build",
        providerID: "anthropic",
        modelID: "opus",
        role: "parent" as const,
        tokens: { processed: 1_000, cachedInput: 0, uncachedInput: 1_000, output: 0 },
        requests: 2,
        costUsd: 3,
        unpricedTokens: 0,
      },
      {
        agent: "build",
        providerID: "anthropic",
        modelID: "opus",
        role: "child" as const,
        tokens: { processed: 500, cachedInput: 0, uncachedInput: 500, output: 0 },
        requests: 1,
        costUsd: 1,
        unpricedTokens: 0,
      },
      {
        agent: "plan",
        providerID: "openai",
        modelID: "sol",
        role: "parent" as const,
        tokens: { processed: 4_000, cachedInput: 0, uncachedInput: 4_000, output: 0 },
        requests: 3,
        costUsd: 2,
        unpricedTokens: 0,
      },
    ],
  };
}
async function loaded(report = REPORT) {
  const h = host();
  h.calls[0].finish(answer("OpenAI"));
  await settle();
  h.commands.usage.run();
  h.call("usage").reply({ report });
  await settle();
  return h;
}
describe("Rune usage dialog", () => {
  it("groups wide Usage metrics between Limits and Agents without reloading the active tab", async () => {
    const h = await loaded();
    h.strip({ ...props, width: 1280 });
    const views = keyed(h.status(), "views");
    expect(views.kind).toBe("row");
    const metrics = keyed(views, "usage.metrics");
    expect(metrics).toMatchObject({ kind: "row", label: "Usage metric" });
    expect(metrics.children?.map((node) => node.text)).toEqual(["Usage", "Cost", "Tokens"]);
    const tabs = () => nodes(keyed(h.status(), "views")).filter((node) => node.onPress);
    expect(tabs().map(({ text, pressed }) => [text, pressed])).toEqual([
      ["Overview", false],
      ["Limits", false],
      ["Cost", true],
      ["Tokens", false],
      ["Agents", false],
    ]);
    expect(keyed(h.status(), "view.cost")).toMatchObject({
      variant: "primary",
      pressed: true,
      label: "Usage metric: Cost",
    });
    expect(keyed(h.status(), "view.tokens")).toMatchObject({ variant: "ghost", pressed: false });
    expect(keyed(h.status(), "view.current").text).toBe("Usage › Cost");
    const count = h.calls.length;
    keyed(h.status(), "view.cost").onPress!();
    expect(h.calls).toHaveLength(count);
    keyed(h.status(), "view.tokens").onPress!();
    expect(tabs().map((tab) => tab.pressed)).toEqual([false, false, false, true, false]);
    expect(keyed(h.status(), "view.cost").variant).toBe("ghost");
    expect(keyed(h.status(), "view.tokens").variant).toBe("primary");
    expect(keyed(h.status(), "view.current").text).toBe("Usage › Tokens");
    keyed(h.status(), "view.limits").onPress!();
    expect(tabs().map((tab) => tab.pressed)).toEqual([false, true, false, false, false]);
    expect(keyed(h.status(), "view.limits").variant).toBe("primary");
    expect(keyed(h.status(), "view.current").text).toBe("Limits");
    h.dispose();
  });
  it("retains Tokens through Limits and responsive navigation without reloading or replaying motion on resize", async () => {
    const h = await loaded();
    h.strip({ ...props, width: 452 });
    keyed(h.status(), "view.tokens").onPress!();
    h.call("usage").reply({ report: REPORT });
    await settle();
    keyed(h.status(), "view.limits").onPress!();
    const views = () => keyed(h.status(), "views");
    expect(views().children).toHaveLength(1);
    expect(keyed(views(), "view.limits").pressed).toBe(true);
    expect(keyed(views(), "view.usage").pressed).toBe(false);
    keyed(views(), "view.usage").onPress!();
    expect(text(h.status())).toContain("Daily tokens");
    h.call("usage").reply({ report: REPORT });
    await vi.advanceTimersByTimeAsync(200);
    const count = h.calls.length;
    for (const width of [380, 1280, 452]) {
      h.strip({ ...props, width });
      const nav = views();
      if (width !== 1280) {
        expect(nav.kind).toBe("col");
        const rows = nav.children!.map((row) => row.children!.map((item) => item.text));
        expect(rows).toEqual([
          ...(width === 380
            ? [
                ["Overview", "Limits"],
                ["Usage", "Agents"],
              ]
            : [["Overview", "Limits", "Usage", "Agents"]]),
          ["Metric", "Cost", "Tokens"],
        ]);
        expect(keyed(nav, "view.usage").pressed).toBe(true);
        expect(keyed(nav, "view.usage").variant).toBe("primary");
        keyed(nav, "view.usage").onPress!();
      }
      expect(keyed(nav, "view.tokens")).toMatchObject({
        pressed: true,
        label: "Usage metric: Tokens",
        variant: width === 1280 ? "primary" : "neutral",
      });
      expect(keyed(nav, "view.cost")).toMatchObject({
        pressed: false,
        label: "Usage metric: Cost",
        variant: "ghost",
      });
      expect(keyed(h.status(), "view.current").text).toBe("Usage › Tokens");
      keyed(nav, "view.tokens").onPress!();
      expect(h.calls).toHaveLength(count);
      const body = keyed(h.status(), "view.body");
      expect(body.offset).toBeUndefined();
      expect(body.opacity).toBeUndefined();
      expect(text(body)).toContain("Daily tokens");
    }
    h.dispose();
  });
  it("keeps sibling keys unique throughout the dialog including Rune's default pill key", async () => {
    const h = await loaded(withAgents());
    for (const tab of ["cost", "agents", "overview", "limits"]) {
      keyed(h.status(), "view." + tab).onPress!();
      for (const width of [1280, 452, 380]) {
        h.strip({ ...props, width });
        for (const node of nodes(h.status())) {
          const keys = (node.children ?? []).map((child) => child.key).filter(Boolean);
          expect(new Set(keys).size, keys.join(", ")).toBe(keys.length);
          expect(keys).not.toContain("pill");
        }
      }
    }
    h.dispose();
  });
  it("scrolls the date row below the bars as a single column with space for the labels", async () => {
    const h = await loaded();
    const plot = keyed(h.status(), "plot");
    expect(plot.scrollX).toBe(true);
    expect(plot.children).toHaveLength(1);
    const inner = keyed(plot, "plot.inner");
    expect(inner).toMatchObject({ kind: "col", gap: 4 });
    const [bars, ticks] = inner.children!;
    expect(bars).toMatchObject({ kind: "row", w: inner.w });
    expect(ticks).toMatchObject({ kind: "row", w: inner.w });
    expect(ticks.children?.map((node) => node.text)).toEqual(["Oct 25", "Oct 26", "Oct 27"]);
    expect(Number(plot.h)).toBeGreaterThanOrEqual(Number(bars.h) + 22);
    h.dispose();
  });
  it("rounds floating-point costs in both the daily tooltip and selected summary", async () => {
    const report = structuredClone(REPORT);
    report.models[0].days[0].costUsd = 0.24150000000000002;
    report.models[1].days[0].date = "2026-10-25";
    report.models[1].days[0].costUsd = 0.046799999999999994;
    const h = await loaded(report);
    const bar = keyed(h.status(), "day.2026-10-25");
    const summary = "2026-10-25 · Anthropic $0.2415 · OpenAI $0.0468 · Total $0.2883";
    expect(bar.help).toBe(summary);
    expect(bar.label).toBe(summary);
    bar.onPress!();
    expect(named(h.status(), summary)).toBeDefined();
    h.dispose();
  });
  it("opens Cost directly, refreshes both sources and opens the native Settings page", async () => {
    const h = await loaded();
    expect(h.open).toHaveBeenCalledWith("quota");
    expect(h.call("usage")).toMatchObject({
      input: { range: "7d" },
      options: { directory: "/one", server: "local" },
    });
    expect(keyed(h.status(), "view.cost").pressed).toBe(true);
    expect(text(h.status())).toMatch(
      /\$8.00.*5 sessions.*20.0%.*no price.*Requests\s+1,234.*Cache savings.*\$1.50/u,
    );
    keyed(h.status(), "refresh").onPress!();
    expect(h.call("refresh").input).toEqual({ sessionID: "a", reason: "manual" });
    expect(h.calls.filter((c) => c.method === "usage")).toHaveLength(2);
    expect(keyed(h.status(), "refresh").disabled).toBe(true);
    expect(text(h.status())).not.toContain("Reading OpenCode");
    expect(text(h.status())).toContain("$8.00");
    h.call("usage").fail("history unavailable");
    await settle();
    expect(text(h.status())).toContain("history unavailable");
    named(h.status(), "Settings").onPress!();
    expect(h.close).toHaveBeenCalled();
    expect(h.openSettings).toHaveBeenCalledWith("quota");
    h.commands.quota.run();
    expect(keyed(h.status(), "view.overview").pressed).toBe(true);
    h.dispose();
  });
  it("drops earlier tab, scope, range and route answers including late errors", async () => {
    const h = await loaded();
    await vi.advanceTimersByTimeAsync(200);
    keyed(h.status(), "range.30d").onPress!();
    const a = h.call("usage");
    expect(a.input).toEqual({ range: "30d" });
    expect(text(h.status())).toContain("$8.00");
    expect(text(h.status())).not.toContain("Reading OpenCode");
    await vi.advanceTimersByTimeAsync(110);
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    expect(keyed(h.status(), "view.body").offset).toBeUndefined();
    keyed(h.status(), "scope.session").onPress!();
    const b = h.call("usage");
    expect(b.input).toEqual({ range: "session", sessionID: "a", subagents: false });
    expect(text(h.status())).toContain("The whole session");
    keyed(h.status(), "scope.tree").onPress!();
    const c = h.call("usage");
    expect(c.input).toEqual({ range: "session", sessionID: "a" });
    keyed(h.status(), "view.tokens").onPress!();
    const d = h.call("usage");
    expect(d).not.toBe(c);
    d.reply({ report: REPORT });
    c.fail("stale");
    b.fail("stale");
    a.reply({ report: { ...REPORT, models: [] } });
    await settle();
    expect(text(h.status())).toMatch(/5.00K.*processed tokens/u);
    expect(text(h.status())).not.toContain("stale");
    keyed(h.status(), "scope.all").onPress!();
    const old = h.call("usage");
    h.route({ ...first, id: "b", directory: "/two" });
    expect(h.call("usage").options).toMatchObject({ directory: "/two" });
    old.reply({ report: REPORT });
    await settle();
    expect(text(h.status())).not.toContain("5.00K");
    h.commands.quota.run();
    h.call("usage").fail("late");
    await settle();
    expect(text(h.status())).toContain("late");
    h.commands.usage.run();
    h.dispose();
    const count = h.redraw.mock.calls.length;
    h.call("usage").reply({ report: REPORT });
    await settle();
    expect(h.redraw).toHaveBeenCalledTimes(count);
  });
  it("swaps Period reports in place with stable report nodes, without manual dim, fade or slide", async () => {
    const h = await loaded();
    await vi.advanceTimersByTimeAsync(200);
    expect(keyed(h.status(), "view.report").key).toBe("view.report");
    keyed(h.status(), "range.30d").onPress!();
    expect(keyed(h.status(), "range.30d").pressed).toBe(true);
    expect(text(h.status())).toContain("$8.00");
    expect(text(h.status())).not.toContain("Reading OpenCode");
    await vi.advanceTimersByTimeAsync(120);
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    const report = structuredClone(REPORT);
    report.totals.sessions = 6;
    h.call("usage").reply({ report });
    await settle();
    expect(text(h.status())).toContain("5 sessions");
    expect(text(h.status())).not.toContain("6 sessions");
    await vi.advanceTimersByTimeAsync(500);
    expect(text(h.status())).toContain("6 sessions");
    expect(text(h.status())).not.toContain("5 sessions");
    expect(keyed(h.status(), "view.report").key).toBe("view.report");
    expect(keyed(h.status(), "view.report")).toMatchObject({ kind: "col" });
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    expect(keyed(h.status(), "view.report").opacity).toBeUndefined();
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    h.dispose();
  });
  it("keeps only the latest Period answer and swaps directly on failed and reduced-motion loads", async () => {
    const h = await loaded();
    await vi.advanceTimersByTimeAsync(200);
    keyed(h.status(), "range.30d").onPress!();
    const early = h.call("usage");
    await vi.advanceTimersByTimeAsync(120);
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    keyed(h.status(), "range.90d").onPress!();
    const latest = h.call("usage");
    expect(latest.input).toEqual({ range: "90d" });
    const stale = structuredClone(REPORT);
    stale.totals.sessions = 13;
    early.reply({ report: stale });
    await settle();
    expect(text(h.status())).not.toContain("13 sessions");
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    const fresh = structuredClone(REPORT);
    fresh.totals.sessions = 14;
    latest.reply({ report: fresh });
    await settle();
    expect(text(h.status())).not.toContain("14 sessions");
    await vi.advanceTimersByTimeAsync(500);
    expect(text(h.status())).toContain("14 sessions");
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    expect(keyed(h.status(), "view.report").opacity).toBeUndefined();
    keyed(h.status(), "range.24h").onPress!();
    await vi.advanceTimersByTimeAsync(100);
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    h.call("usage").fail("period failed");
    await settle();
    expect(nodes(h.status()).some((node) => node.key === "view.report")).toBe(false);
    expect(text(h.status())).toContain("period failed");
    const reduced = host(first, null, "", () => true);
    reduced.calls[0].finish(answer("OpenAI"));
    await settle();
    reduced.commands.usage.run();
    reduced.call("usage").reply({ report: REPORT });
    await settle();
    keyed(reduced.status(), "range.30d").onPress!();
    expect(keyed(reduced.status(), "view.body").opacity).toBeUndefined();
    expect(keyed(reduced.status(), "view.report").offset).toBeUndefined();
    expect(text(reduced.status())).toContain("$8.00");
    reduced.call("usage").reply({ report: fresh });
    await settle();
    expect(keyed(reduced.status(), "view.body").opacity).toBeUndefined();
    expect(keyed(reduced.status(), "view.report").offset).toBeUndefined();
    expect(text(reduced.status())).toContain("14 sessions");
    h.dispose();
    reduced.dispose();
  });
  it("rejects invalid calendar dates, reversed ranges and missing sessions without issuing requests", async () => {
    const h = host(null);
    h.commands.usage.run();
    keyed(h.status(), "scope.session").onPress!();
    expect(text(h.status())).toContain("Open a session");
    keyed(h.status(), "scope.all").onPress!();
    for (const range of ["today", "24h", "7d", "30d", "90d", "all"]) {
      keyed(h.status(), "range." + range).onPress!();
      expect(h.call("usage").input).toEqual({ range });
    }
    const last = h.call("usage");
    keyed(h.status(), "range.between").onPress!();
    const from = keyed(h.status(), "range.from").editor!,
      to = keyed(h.status(), "range.to").editor!;
    from.type("2026-02-29");
    to.type("2026-03-02");
    expect(keyed(h.status(), "range.from").invalid).toBe(true);
    from.type("2026-03-03");
    expect(text(h.status())).toContain("Pick two dates");
    expect(h.call("usage")).toBe(last);
    from.type("2026-03-01");
    const request = h.call("usage");
    expect(request.input).toEqual({ range: "between", from: "2026-03-01", to: "2026-03-02" });
    to.type("");
    request.reply({ report: REPORT });
    await settle();
    expect(text(h.status())).not.toContain("$8.00");
    expect(h.editors).toHaveLength(2);
    h.dispose();
  });
  it("stacks proportional daily series, selects exact day totals, and resizes the plot in both directions", async () => {
    const report = structuredClone(REPORT);
    report.models[1].days[0].date = "2026-10-25";
    const h = await loaded(report);
    const widths = [];
    for (const width of [1280, 640, 1280]) {
      h.strip({ ...props, width });
      const plot = keyed(h.status(), "plot");
      widths.push(plot.w);
      expect(Number(plot.w)).toBeLessThan(width - 64);
      const bar = keyed(plot, "day.2026-10-25");
      expect(bar.children?.map((n) => n.h)).toEqual([52.8, 52.8]);
      expect(bar.children![0].fill).not.toEqual(bar.children![1].fill);
      expect(bar.help).toMatch(/Anthropic \$2.*OpenAI \$2.*Total \$4/u);
      bar.onPress!();
      expect(text(h.status())).toMatch(/Oct 25.*Oct 26.*Oct 27.*2026-10-25.*Total \$4/u);
    }
    expect(widths[0]).toEqual(widths[2]);
    expect(Number(widths[0])).toBeGreaterThan(Number(widths[1]));
    h.dispose();
  });
  it("grows Daily tokens bars from the baseline with a per-day stagger after a Period change", async () => {
    const h = await loaded();
    keyed(h.status(), "view.tokens").onPress!();
    h.call("usage").reply({ report: REPORT });
    await settle();
    await vi.advanceTimersByTimeAsync(300);
    const heights = (date: string) =>
      keyed(keyed(h.status(), "plot"), date).children?.map((node) => Number(node.h)) ?? [];
    const firstBefore = heights("day.2026-10-25");
    const lateBefore = heights("day.2026-10-27");
    expect(firstBefore.length).toBeGreaterThan(0);
    expect(lateBefore.length).toBeGreaterThan(0);
    keyed(h.status(), "range.30d").onPress!();
    h.call("usage").reply({ report: REPORT });
    await settle();
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    expect(heights("day.2026-10-25")).toEqual([]);
    expect(heights("day.2026-10-27")).toEqual([]);
    await vi.advanceTimersByTimeAsync(96);
    const firstMid = heights("day.2026-10-25");
    const lateMid = heights("day.2026-10-27");
    expect(firstMid).toHaveLength(firstBefore.length);
    expect(firstMid.every((value, i) => value > 0 && value < firstBefore[i])).toBe(true);
    expect(firstMid[0] / firstBefore[0]).toBeGreaterThan(lateMid[0] / lateBefore[0]);
    await vi.advanceTimersByTimeAsync(600);
    expect(heights("day.2026-10-25")).toEqual(firstBefore);
    expect(heights("day.2026-10-27")).toEqual(lateBefore);
    h.dispose();
  });
  it("filters provider totals and opens a model's daily chart, token and cost bars, cache hit and per-million price", async () => {
    const h = await loaded();
    keyed(h.status(), "filter.openai").onPress!();
    expect(text(h.status())).toMatch(/\$2.00.*4 sessions.*Requests\s+234/u);
    expect(text(h.status())).not.toContain("Cache savings");
    keyed(h.status(), "by.provider").onPress!();
    expect(keyed(h.status(), "breakdown.openai")).toBeDefined();
    named(h.status(), "Day").onPress!();
    expect(keyed(h.status(), "breakdown.2026-10-27")).toBeDefined();
    named(h.status(), "Model").onPress!();
    keyed(h.status(), "breakdown.openai\nsol").onPress!();
    expect(text(h.status())).toMatch(
      /Back.*sol.*Cost per 1M tokens.*\$666.67.*Cache hit.*Daily cost.*Tokens by type.*Cost by type/u,
    );
    named(h.status(), "Back").onPress!();
    expect(text(h.status())).toContain("Breakdown");
    h.dispose();
  });
  it("keeps exact request counts without tokens, including a picked provider, and the one-day note", async () => {
    const h = await loaded({ ...REPORT, models: [], days: REPORT.days.slice(0, 1) });
    expect(text(h.status())).toMatch(/two or more days.*Requests\s+1,234/u);
    keyed(h.status(), "filter.openai").onPress!();
    expect(text(h.status())).toMatch(/Requests\s+234/u);
    h.dispose();
  });
  it("shows the empty state only without tokens or requests", async () => {
    const h = await loaded({ ...REPORT, models: [], totals: { ...REPORT.totals, requests: 0 } });
    expect(text(h.status())).toContain("No tokens used in this range.");
    h.dispose();
  });
  it("caps model rows at 40 and flags low cache hits", async () => {
    const models = Array.from({ length: 43 }, (_, index) => ({
      ...REPORT.models[0],
      modelID: "model-" + index,
      tokensByType: { ...REPORT.models[0].tokensByType, input: 400000 },
    }));
    const h = await loaded({ ...REPORT, models });
    expect(nodes(h.status()).filter((n) => n.key?.startsWith("breakdown."))).toHaveLength(40);
    expect(text(h.status())).toContain("⚠");
    h.dispose();
  });
  it("pairs Overview cards and filters on wide screens and retains the provider when stacked", async () => {
    const h = await loaded(withAgents());
    h.strip({ ...props, width: 1280 });
    keyed(h.status(), "view.overview").onPress!();
    const wide = h.status();
    for (const [key, children] of [
      ["overview.cards", ["overview.cost", "overview.tokens"]],
      ["overview.rankings", ["overview.providers", "overview.agents"]],
    ] as const) {
      const pair = keyed(wide, key);
      expect(pair.kind).toBe("row");
      expect(pair.children?.map((child) => child.key)).toEqual(children);
      expect(pair.children?.map((child) => child.w)).toEqual([412, 412]);
    }
    expect(keyed(wide, "health.columns").children?.map((child) => child.text)).toEqual([
      "Provider · Window",
      "Remaining",
      "Resets in",
      "Status",
    ]);
    const unknown = nodes(keyed(wide, "health.card")).find(
      (node) => node.help === "Not enough data",
    );
    expect(unknown?.children?.[0].text).toBe("Unknown");
    expect(text(keyed(wide, "overview.provider.anthropic"))).toMatch(
      /Anthropic.*\$6\.00.*1\.00K.*75/u,
    );
    expect(keyed(wide, "overview.agent.build").kind).toBe("row");
    const filters = keyed(wide, "overview.filters");
    expect(filters.kind).toBe("row");
    expect(keyed(filters, "scope.all").pressed).toBe(true);
    keyed(filters, "filter.openai").onPress!();
    for (const width of [380, 1280]) {
      h.strip({ ...props, width });
      const tree = h.status();
      expect(keyed(tree, "filter.openai").pressed).toBe(true);
      expect(text(keyed(tree, "overview.cost"))).toContain("$2.00");
      expect(text(keyed(tree, "overview.tokens"))).toContain("4.00K");
      expect(text(keyed(tree, "overview.rankings"))).not.toMatch(/Anthropic|build/u);
      expect(keyed(tree, "overview.agent.plan").kind).toBe(width === 380 ? "col" : "row");
      if (width === 380) {
        expect(keyed(tree, "overview.cards").kind).toBe("col");
        expect(keyed(tree, "overview.rankings").kind).toBe("col");
        expect(nodes(tree).map((node) => node.key)).not.toContain("overview.filters");
        expect(nodes(tree).map((node) => node.key)).not.toContain("health.columns");
        expect(text(keyed(tree, "health.card"))).toContain("Not enough data");
      }
    }
    h.dispose();
  });
  it("shows unavailable shares for zero cost and explains missing agent and day data", async () => {
    const report = structuredClone(REPORT);
    report.models = [report.models[2]];
    report.providers = [{ ...report.providers[1], costUsd: 0, costShare: 0, tokens: 1000 }];
    report.totals.costUsd = 0;
    report.days = report.days.slice(-1);
    const h = await loaded(report);
    keyed(h.status(), "view.overview").onPress!();
    for (const width of [1280, 380]) {
      h.strip({ ...props, width });
      const tree = h.status();
      expect(text(keyed(tree, "overview.provider.openai"))).toMatch(/1\.00K.*—/u);
      expect(text(keyed(tree, "overview.agents"))).toContain(
        "Agent details aren't available from this server.",
      );
      expect(text(keyed(tree, "overview.cards"))).toContain("No previous day in this range.");
      expect(text(tree)).not.toMatch(/NaN|Infinity/u);
    }
    h.dispose();
  });
  it("opens Overview by default with health, usage summary and a link into Agents details", async () => {
    const h = host();
    h.calls[0].finish(answer("OpenAI"));
    await settle();
    h.commands.quota.run();
    expect(h.call("usage").input).toEqual({ range: "7d" });
    h.call("usage").reply({ report: withAgents() });
    await settle();
    expect(keyed(h.status(), "view.overview").pressed).toBe(true);
    const summary = text(h.status());
    expect(summary).toContain("Quota health");
    expect(summary).toContain("OpenAI · Weekly");
    expect(summary).toContain("Not enough data");
    expect(summary).toContain("API estimate");
    expect(summary).toContain("$8.00");
    expect(named(h.status(), "$8.00")).toMatchObject({ value: 8 });
    expect(summary).toContain("Processed tokens");
    expect(summary).toContain("5.00K");
    expect(summary).toContain("Top providers");
    expect(summary).toContain("Top agents");
    expect(summary).toContain("build");
    named(h.status(), "View agents").onPress!();
    h.call("usage").reply({ report: withAgents() });
    await settle();
    expect(keyed(h.status(), "view.agents").pressed).toBe(true);
    const ranking = text(h.status());
    expect(ranking).toContain("Agent totals");
    expect(ranking).toContain("Parent");
    expect(ranking).toContain("Subagent");
    expect(ranking).toContain("Avg tokens / request");
    expect(ranking).toContain("Cache read");
    expect(ranking).toContain("tokens / request");
    keyed(h.status(), "agents.by.tokens").onPress!();
    expect(keyed(h.status(), "agents.by.tokens").pressed).toBe(true);
    keyed(h.status(), "agent.build").onPress!();
    expect(text(h.status())).toContain("Details for build");
    expect(text(h.status())).toContain("opus · Anthropic");
    expect(text(h.status())).toContain("By model and provider");
    expect(text(h.status())).toContain("Cached input");
    expect(text(h.status())).toContain("Uncached input");
    expect(text(h.status())).toContain("of agent tokens");
    named(h.status(), "Back").onPress!();
    expect(text(h.status())).not.toContain("Details for build");
    h.dispose();
  });
  it("keeps Agents sorting independent of the selected Usage metric", async () => {
    const h = await loaded(withAgents());
    h.strip({ ...props, width: 452 });
    const order = () =>
      nodes(h.status())
        .filter((node) => node.key?.startsWith("agent."))
        .map((node) => node.key);
    keyed(h.status(), "view.agents").onPress!();
    expect(order()).toEqual(["agent.build", "agent.plan"]);
    const count = h.calls.length;
    keyed(h.status(), "agents.by.tokens").onPress!();
    expect(h.calls).toHaveLength(count);
    expect(order()).toEqual(["agent.plan", "agent.build"]);
    keyed(h.status(), "view.usage").onPress!();
    expect(keyed(h.status(), "view.cost").pressed).toBe(true);
    keyed(h.status(), "view.agents").onPress!();
    expect(keyed(h.status(), "agents.by.tokens").pressed).toBe(true);
    expect(keyed(h.status(), "agents.by.cost").pressed).toBe(false);
    expect(order()).toEqual(["agent.plan", "agent.build"]);
    h.dispose();
  });
  it("interpolates Overview card totals and day figures from the previous Period before settling", async () => {
    const h = await loaded();
    keyed(h.status(), "view.overview").onPress!();
    h.call("usage").reply({ report: REPORT });
    await settle();
    await vi.advanceTimersByTimeAsync(400);
    const summary = () => text(keyed(h.status(), "overview.cost"));
    expect(summary()).toContain("$8.00");
    const tripled = structuredClone(REPORT);
    for (const model of tripled.models) {
      model.costUsd *= 3;
      model.tokens *= 3;
      model.days = model.days.map((day) => ({
        ...day,
        costUsd: day.costUsd * 3,
        tokens: day.tokens * 3,
      }));
    }
    keyed(h.status(), "range.30d").onPress!();
    expect(summary()).toContain("$8.00");
    h.call("usage").reply({ report: tripled });
    await settle();
    expect(summary()).toContain("$8.00");
    expect(summary()).not.toContain("$24.00");
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    await vi.advanceTimersByTimeAsync(128);
    expect(summary()).not.toContain("$8.00");
    expect(summary()).not.toContain("$24.00");
    expect(summary()).toMatch(/\$\d+\.\d{2}/u);
    await vi.advanceTimersByTimeAsync(500);
    expect(summary()).toContain("$24.00");
    expect(summary()).not.toContain("$8.00");
    h.dispose();
  });
  it("interpolates Agent detail figures and model rows across a Period change", async () => {
    const h = await loaded(withAgents());
    keyed(h.status(), "view.agents").onPress!();
    h.call("usage").reply({ report: withAgents() });
    await settle();
    await vi.advanceTimersByTimeAsync(400);
    keyed(h.status(), "agent.build").onPress!();
    const detail = () => text(keyed(h.status(), "agents.detail"));
    expect(detail()).toContain("$4.00");
    expect(detail()).toContain("$3.00");
    const doubled = withAgents();
    doubled.agents = doubled.agents!.map((row) => ({
      ...row,
      tokens: {
        processed: row.tokens.processed * 2,
        cachedInput: row.tokens.cachedInput * 2,
        uncachedInput: row.tokens.uncachedInput * 2,
        output: row.tokens.output * 2,
      },
      costUsd: row.costUsd * 2,
    }));
    keyed(h.status(), "range.30d").onPress!();
    h.call("usage").reply({ report: doubled });
    await settle();
    expect(detail()).toContain("$4.00");
    expect(detail()).toContain("$3.00");
    expect(detail()).not.toContain("$8.00");
    await vi.advanceTimersByTimeAsync(96);
    expect(detail()).not.toContain("$4.00");
    expect(detail()).not.toContain("$8.00");
    expect(detail()).not.toContain("$3.00");
    expect(detail()).not.toContain("$6.00");
    await vi.advanceTimersByTimeAsync(400);
    expect(detail()).toContain("$8.00");
    expect(detail()).toContain("$6.00");
    expect(detail()).not.toContain("$4.00");
    h.dispose();
  });
  it("staggers the Agents summary and ranking rows upward after a Period change without dimming", async () => {
    const h = await loaded(withAgents());
    keyed(h.status(), "view.agents").onPress!();
    h.call("usage").reply({ report: withAgents() });
    await settle();
    await vi.advanceTimersByTimeAsync(400);
    keyed(h.status(), "range.30d").onPress!();
    expect(text(h.status())).toContain("Agent ranking");
    h.call("usage").reply({ report: withAgents() });
    await settle();
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    expect(keyed(h.status(), "agents.summary").offset).toEqual({ x: 0, y: 7 });
    expect(keyed(h.status(), "agent.build").offset).toEqual({ x: 0, y: 7 });
    expect(keyed(h.status(), "agent.plan").offset).toEqual({ x: 0, y: 7 });
    await vi.advanceTimersByTimeAsync(96);
    const first = keyed(h.status(), "agent.build").offset?.y ?? 0;
    const second = keyed(h.status(), "agent.plan").offset?.y ?? 0;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(7);
    expect(second).toBeGreaterThan(first);
    expect(keyed(h.status(), "view.body").opacity).toBeUndefined();
    await vi.advanceTimersByTimeAsync(400);
    expect(keyed(h.status(), "agents.summary").offset).toBeUndefined();
    expect(keyed(h.status(), "agent.build").offset).toBeUndefined();
    expect(keyed(h.status(), "agent.plan").offset).toBeUndefined();
    const reduced = host(first, null, "", () => true);
    reduced.calls[0].finish(answer("OpenAI"));
    await settle();
    reduced.commands.usage.run();
    reduced.call("usage").reply({ report: withAgents() });
    await settle();
    keyed(reduced.status(), "view.agents").onPress!();
    keyed(reduced.status(), "range.30d").onPress!();
    reduced.call("usage").reply({ report: withAgents() });
    await settle();
    expect(keyed(reduced.status(), "agents.summary").offset).toBeUndefined();
    expect(keyed(reduced.status(), "agent.build").offset).toBeUndefined();
    h.dispose();
    reduced.dispose();
  });
  it("interpolates Agent totals from the previous Period values before settling on the new figures", async () => {
    const h = await loaded(withAgents());
    keyed(h.status(), "view.agents").onPress!();
    h.call("usage").reply({ report: withAgents() });
    await settle();
    await vi.advanceTimersByTimeAsync(400);
    const summary = () => text(keyed(h.status(), "agents.summary"));
    expect(summary()).toContain("$6.00");
    const doubled = withAgents();
    doubled.agents = doubled.agents!.map((row) => ({
      ...row,
      tokens: {
        processed: row.tokens.processed * 2,
        cachedInput: row.tokens.cachedInput * 2,
        uncachedInput: row.tokens.uncachedInput * 2,
        output: row.tokens.output * 2,
      },
      costUsd: row.costUsd * 2,
    }));
    const row = () => text(keyed(h.status(), "agent.build"));
    expect(row()).toContain("$4.00");
    keyed(h.status(), "range.30d").onPress!();
    h.call("usage").reply({ report: doubled });
    await settle();
    expect(summary()).toContain("$6.00");
    expect(summary()).not.toContain("$12.00");
    expect(row()).toContain("$4.00");
    expect(row()).not.toContain("$8.00");
    await vi.advanceTimersByTimeAsync(96);
    expect(summary()).not.toContain("$6.00");
    expect(summary()).not.toContain("$12.00");
    expect(summary()).toMatch(/\$\d+\.\d{2}/u);
    expect(row()).not.toContain("$4.00");
    expect(row()).not.toContain("$8.00");
    expect(row()).toMatch(/\$\d+\.\d{2}/u);
    await vi.advanceTimersByTimeAsync(400);
    expect(summary()).toContain("$12.00");
    expect(summary()).not.toContain("$6.00");
    expect(row()).toContain("$8.00");
    expect(row()).not.toContain("$4.00");
    h.dispose();
  });
  it("keeps an agent's detail open across Period changes and falls back when it leaves the report", async () => {
    const h = await loaded(withAgents());
    keyed(h.status(), "view.agents").onPress!();
    h.call("usage").reply({ report: withAgents() });
    await settle();
    keyed(h.status(), "agent.build").onPress!();
    expect(text(h.status())).toContain("Details for build");
    keyed(h.status(), "range.30d").onPress!();
    expect(text(h.status())).toContain("Details for build");
    h.call("usage").reply({ report: withAgents() });
    await settle();
    expect(text(h.status())).toContain("Details for build");
    expect(keyed(h.status(), "view.report").offset).toBeUndefined();
    expect(keyed(h.status(), "agents.detail").offset).toEqual({ x: 0, y: 7 });
    await vi.advanceTimersByTimeAsync(96);
    const detailLift = keyed(h.status(), "agents.detail").offset;
    expect(detailLift?.y).toBeGreaterThan(0);
    expect(detailLift?.y).toBeLessThan(7);
    await vi.advanceTimersByTimeAsync(400);
    expect(keyed(h.status(), "agents.detail").offset).toBeUndefined();
    keyed(h.status(), "range.90d").onPress!();
    const missing = withAgents();
    missing.agents = missing.agents!.filter((row) => row.agent !== "build");
    h.call("usage").reply({ report: missing });
    await settle();
    expect(text(h.status())).not.toContain("Details for build");
    expect(text(h.status())).toContain("Agent ranking");
    expect(keyed(h.status(), "agent.plan")).toBeDefined();
    h.dispose();
  });
  it("animates Limits percentages and bars when a fresh snapshot arrives", async () => {
    const h = await loaded();
    keyed(h.status(), "view.limits").onPress!();
    await settle();
    await vi.advanceTimersByTimeAsync(200);
    expect(text(h.status())).toContain("74% left");
    const updated = answer("OpenAI", 2);
    updated.providers[0].rows[0].percentRemaining = 30;
    h.emit(changed, { snapshot: updated }, { directory: "/one" });
    expect(text(h.status())).toContain("74% left");
    await vi.advanceTimersByTimeAsync(96);
    const mid = text(h.status());
    expect(mid).not.toContain("74% left");
    expect(mid).not.toContain("30% left");
    await vi.advanceTimersByTimeAsync(400);
    expect(text(h.status())).toContain("30% left");
    h.dispose();
  });
  it("animates Overview quota-health percentages when a fresh snapshot arrives", async () => {
    const h = await loaded();
    keyed(h.status(), "view.overview").onPress!();
    h.call("usage").reply({ report: REPORT });
    await settle();
    await vi.advanceTimersByTimeAsync(400);
    expect(text(h.status())).toContain("74% left");
    const updated = answer("OpenAI", 2);
    updated.providers[0].rows[0].percentRemaining = 30;
    h.emit(changed, { snapshot: updated }, { directory: "/one" });
    expect(text(h.status())).toContain("74% left");
    await vi.advanceTimersByTimeAsync(120);
    expect(text(h.status())).not.toContain("74% left");
    expect(text(h.status())).not.toContain("30% left");
    await vi.advanceTimersByTimeAsync(400);
    expect(text(h.status())).toContain("30% left");
    h.dispose();
  });
  it("interpolates Cost totals, analytics cards, heatmap labels and breakdown rows on Period change", async () => {
    const h = await loaded();
    await vi.advanceTimersByTimeAsync(200);
    const doubled = structuredClone(REPORT);
    for (const model of doubled.models) {
      model.costUsd *= 2;
      model.tokens *= 2;
      model.unpricedTokens *= 2;
      model.days = model.days.map((day) => ({
        ...day,
        costUsd: day.costUsd * 2,
        tokens: day.tokens * 2,
      }));
      for (const key of ["input", "cacheRead", "cacheWrite", "output"] as const) {
        model.tokensByType[key] *= 2;
        model.costByType[key] *= 2;
      }
    }
    doubled.providers = doubled.providers.map((provider) => ({
      ...provider,
      costUsd: provider.costUsd * 2,
      tokens: provider.tokens * 2,
      unpricedTokens: provider.unpricedTokens * 2,
    }));
    doubled.days = doubled.days.map((day) => ({
      ...day,
      costUsd: day.costUsd * 2,
      tokens: day.tokens * 2,
    }));
    doubled.totals.costUsd *= 2;
    doubled.totals.cacheSavingsUsd *= 2;
    doubled.totals.unpricedTokens *= 2;
    for (const key of ["input", "cacheRead", "cacheWrite", "output"] as const) {
      doubled.totals.tokensByType[key] *= 2;
      doubled.totals.costByType[key] *= 2;
    }
    doubled.totals.tokens.processed *= 2;
    doubled.totals.tokens.cachedInput *= 2;
    doubled.totals.tokens.uncachedInput *= 2;
    doubled.totals.tokens.output *= 2;
    const total = () =>
      nodes(h.status()).find((node) => node.text === "$8.00" || node.text === "$16.00");
    const cache = () => text(keyed(h.status(), "usage.cache"));
    const trends = () => text(keyed(h.status(), "usage.trends"));
    const row = () => text(keyed(h.status(), "breakdown.openai\nsol"));
    const heat = () => nodes(h.status()).find((node) => node.key === "heat.2026-10-27")?.help ?? "";
    expect(total()?.text).toBe("$8.00");
    const cacheBefore = cache();
    const trendsBefore = trends();
    const rowBefore = row();
    const heatBefore = heat();
    keyed(h.status(), "range.30d").onPress!();
    h.call("usage").reply({ report: doubled });
    await settle();
    expect(total()?.text).toBe("$8.00");
    expect(cache()).toBe(cacheBefore);
    expect(trends()).toBe(trendsBefore);
    expect(row()).toBe(rowBefore);
    expect(heat()).toBe(heatBefore);
    await vi.advanceTimersByTimeAsync(128);
    expect(total()?.text).not.toBe("$8.00");
    expect(total()?.text).not.toBe("$16.00");
    expect(cache()).not.toBe(cacheBefore);
    expect(trends()).not.toBe(trendsBefore);
    expect(row()).not.toBe(rowBefore);
    expect(heat()).not.toBe(heatBefore);
    await vi.advanceTimersByTimeAsync(500);
    expect(total()?.text).toBe("$16.00");
    expect(cache()).not.toBe(cacheBefore);
    expect(trends()).not.toBe(trendsBefore);
    expect(row()).not.toBe(rowBefore);
    expect(heat()).not.toBe(heatBefore);
    h.dispose();
  });
  it("adds the daily heatmap, provider trends and cache efficiency to Cost with selectable days", async () => {
    const h = await loaded();
    const status = h.status();
    expect(keyed(status, "usage.heatmap")).toBeDefined();
    expect(keyed(status, "usage.heatmap").help).toBeUndefined();
    const last = keyed(status, "heat.2026-10-27");
    expect(last.opacity).toBe(0.95);
    expect(text(status)).toContain("Provider trends");
    expect(text(status)).toContain("↑ 100.0%");
    expect(text(status)).toContain("Cache efficiency");
    expect(text(status)).toContain("Read from cache");
    expect(text(status)).toContain("38%");
    expect(text(status)).toContain("Cache savings $1.50");
    keyed(status, "heat.2026-10-25").onPress!();
    expect(text(h.status())).toMatch(/2026-10-25.*Anthropic \$2.*\$4/u);
    h.dispose();
  });
  it("gives Tokens the full analytics cards with token values and selectable days", async () => {
    const h = await loaded();
    keyed(h.status(), "view.tokens").onPress!();
    h.call("usage").reply({ report: REPORT });
    await settle();
    const status = h.status();
    expect(keyed(status, "view.tokens").pressed).toBe(true);
    const txt = text(status);
    expect(txt).toContain("5.00K");
    expect(txt).toContain("Avg tokens / request");
    expect(txt).toContain("Daily tokens");
    expect(txt).toContain("Daily activity");
    expect(txt).toContain("Provider trends");
    expect(txt).toContain("Cache efficiency");
    expect(txt).toContain("Tokens by type");
    expect(keyed(status, "heat.2026-10-27").opacity).toBe(0.68);
    keyed(status, "heat.2026-10-26").onPress!();
    expect(text(h.status())).toMatch(/2026-10-26.*OpenAI 3,000.*Total 3,000/u);
    h.dispose();
  });
  it("shows the last report immediately when returning from Limits, without a loading jump", async () => {
    const h = await loaded();
    keyed(h.status(), "view.limits").onPress!();
    await settle();
    const callsBefore = h.calls.filter((call) => call.method === "usage").length;
    keyed(h.status(), "view.usage").onPress!();
    expect(keyed(h.status(), "view.cost").pressed).toBe(true);
    const callsAfter = h.calls.filter((call) => call.method === "usage").length;
    expect(callsAfter).toBe(callsBefore + 1);
    expect(text(h.status())).toContain("$8.00");
    expect(text(h.status())).not.toContain("Reading OpenCode");
    h.call("usage").reply({ report: REPORT });
    await settle();
    expect(text(h.status())).toContain("$8.00");
    h.dispose();
  });
  it("reveals tab changes in order with a short slide, skipped under Reduce Motion", async () => {
    const h = await loaded();
    const moving = keyed(h.status(), "view.body");
    expect(moving.opacity).toBeLessThan(1);
    expect(moving.offset?.x).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(200);
    const settled = keyed(h.status(), "view.body");
    expect(settled.opacity).toBeUndefined();
    expect(settled.offset).toBeUndefined();
    keyed(h.status(), "view.overview").onPress!();
    expect(keyed(h.status(), "view.body").offset?.x).toBeLessThan(0);
    const reduced = host(first, null, "", () => true);
    reduced.calls[0].finish(answer("OpenAI"));
    await settle();
    reduced.commands.quota.run();
    reduced.call("usage").reply({ report: REPORT });
    await settle();
    expect(keyed(reduced.status(), "view.body").opacity).toBeUndefined();
    expect(keyed(reduced.status(), "view.body").offset).toBeUndefined();
    h.dispose();
    reduced.dispose();
  });
  it("offers Retry on the error state and requests a fresh check", async () => {
    const h = host();
    h.calls[0].fail("server failed");
    await settle();
    expect(text(h.status())).toContain("Could not load quota: server failed");
    named(h.status(), "Retry").onPress!();
    expect(h.call("refresh").input).toEqual({ sessionID: "a", reason: "manual" });
    h.dispose();
  });
  it("toggles compact, sorts Limits and pins or collapses a provider card", async () => {
    const h = await loaded();
    keyed(h.status(), "view.limits").onPress!();
    expect(keyed(h.status(), "limits.controls")).toBeDefined();
    expect(keyed(h.status(), "limits.compact").pressed).toBe(false);
    keyed(h.status(), "limits.compact").onPress!();
    expect(keyed(h.status(), "limits.compact").pressed).toBe(true);
    keyed(h.status(), "limits.sort.remaining").onPress!();
    expect(keyed(h.status(), "limits.sort.remaining").pressed).toBe(true);
    const action = (help: string) => nodes(h.status()).find((node) => node.help === help)!;
    action("Collapse").onPress!();
    expect(action("Expand")).toMatchObject({ icon: "chevron-right", label: "Expand" });
    action("Pin").onPress!();
    expect(action("Unpin")).toMatchObject({ icon: "pin", label: "Unpin", pressed: true });
    h.dispose();
  });
});
