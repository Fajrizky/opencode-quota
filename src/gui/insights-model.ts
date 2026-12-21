/**
 * The analytics behind the Overview and Agents tabs and the extra Cost/Tokens cards: quota
 * health from the snapshot's Limits cards, today-vs-previous usage, the provider trend,
 * daily heatmap, cache efficiency and the agent/model ranking. Pure, from a `UsageReport`.
 */
import type { QuotaSnapshot } from "../core/types.js";
import type { UsageReport } from "../core/usage.js";
import { type CacheHit, cacheHit } from "../view/format.js";
import { displayOf, limitCards, type GuiDisplay, type LimitRow } from "./limits-model.js";
import { chartOf, usageView, type ChartData, type UsageMode } from "./usage-model.js";

export type HealthStatus = "critical" | "at_risk" | "on_track" | "unknown" | "error";

export type HealthRow = {
  key: string;
  providerId: string;
  providerName: string;
  account?: string;
  rowName: string;
  percent?: number;
  level?: LimitRow["level"];
  status: HealthStatus;
  paceWords?: string;
  reset?: string;
  resetsAtMs?: number;
  error?: string;
};

export type HealthSummary = {
  status: HealthStatus;
  counts: Record<HealthStatus, number>;
  rows: HealthRow[];
};

/** The health of a limit row; a missing percent or pace leaves it unknown. */
function rowStatus(row: LimitRow): HealthStatus {
  if (row.percent === undefined) return "unknown";
  if (row.level === "low") return "critical";
  if (row.level === "warning") return "at_risk";
  if (row.pace?.fast || row.pace?.words.startsWith("runs out")) return "at_risk";
  if (row.pace) return "on_track";
  return "unknown";
}

const HEALTH_RANK: Record<HealthStatus, number> = {
  critical: 0,
  error: 1,
  at_risk: 2,
  unknown: 3,
  on_track: 4,
};

/** The health of the snapshot's Limits cards; undefined without a snapshot. */
export function healthSummary(
  snapshot: QuotaSnapshot | undefined,
  nowMs: number,
  providerID: string | undefined,
  display?: GuiDisplay,
): HealthSummary | undefined {
  if (!snapshot) return undefined;
  const shown = display ?? displayOf(snapshot);
  const cards = limitCards(snapshot, shown, nowMs, providerID);
  const rows: HealthRow[] = [];
  for (const card of cards) {
    if (!card.rows.length && card.error) {
      rows.push({
        key: card.id + ":error",
        providerId: card.providerId,
        providerName: card.name,
        ...(card.account === undefined ? {} : { account: card.account }),
        rowName: "",
        status: "error",
        error: card.error,
      });
    }
    for (const row of card.rows) {
      const status = rowStatus(row);
      rows.push({
        key: card.id + ":" + row.id,
        providerId: card.providerId,
        providerName: card.name,
        ...(card.account === undefined ? {} : { account: card.account }),
        rowName: row.name,
        ...(row.percent === undefined ? {} : { percent: row.percent }),
        ...(row.level === undefined ? {} : { level: row.level }),
        status,
        ...(row.pace ? { paceWords: row.pace.words } : {}),
        ...(row.reset ? { reset: row.reset } : {}),
        ...(row.resetsAtMs === undefined ? {} : { resetsAtMs: row.resetsAtMs }),
        ...(card.error === undefined ? {} : { error: card.error }),
      });
    }
  }
  const counts: Record<HealthStatus, number> = {
    critical: 0,
    at_risk: 0,
    on_track: 0,
    unknown: 0,
    error: 0,
  };
  for (const row of rows) counts[row.status] += 1;
  const status: HealthStatus =
    counts.critical > 0
      ? "critical"
      : counts.at_risk > 0 || counts.error > 0
        ? "at_risk"
        : counts.on_track > 0
          ? "on_track"
          : "unknown";
  rows.sort(
    (a, b) =>
      HEALTH_RANK[a.status] - HEALTH_RANK[b.status] ||
      (a.percent ?? 100) - (b.percent ?? 100) ||
      a.providerName.localeCompare(b.providerName) ||
      a.rowName.localeCompare(b.rowName),
  );
  return { status, counts, rows };
}

export type AgentRoleTotals = { costUsd: number; tokens: number; requests: number };

export type AgentModelRow = {
  key: string;
  providerID: string;
  modelID: string;
  role: "parent" | "child";
  costUsd: number;
  tokens: number;
  cachedInput: number;
  uncachedInput: number;
  output: number;
  requests: number;
  unpricedTokens: number;
};

export type AgentGroup = {
  agent: string;
  costUsd: number;
  tokens: number;
  cachedInput: number;
  uncachedInput: number;
  output: number;
  requests: number;
  unpricedTokens: number;
  costShare: number;
  tokenShare: number;
  parent: AgentRoleTotals;
  child: AgentRoleTotals;
  rows: AgentModelRow[];
};

const emptyRole = (): AgentRoleTotals => ({ costUsd: 0, tokens: 0, requests: 0 });

/**
 * The agent ranking from `UsageReport.agents`, grouped by agent and sorted by `mode`. Each
 * group splits parent and subagent use and keeps its per-provider/model rows for details.
 */
export function agentGroups(
  report: UsageReport,
  providerID: string | undefined,
  mode: UsageMode = "cost",
): AgentGroup[] {
  const groups = new Map<string, AgentGroup>();
  let totalCost = 0;
  let totalTokens = 0;
  for (const row of report.agents ?? []) {
    if (providerID !== undefined && row.providerID !== providerID) continue;
    const tokens = row.tokens.processed;
    totalCost += row.costUsd;
    totalTokens += tokens;
    let group = groups.get(row.agent);
    if (!group) {
      group = {
        agent: row.agent,
        costUsd: 0,
        tokens: 0,
        cachedInput: 0,
        uncachedInput: 0,
        output: 0,
        requests: 0,
        unpricedTokens: 0,
        costShare: 0,
        tokenShare: 0,
        parent: emptyRole(),
        child: emptyRole(),
        rows: [],
      };
      groups.set(row.agent, group);
    }
    group.costUsd += row.costUsd;
    group.tokens += tokens;
    group.cachedInput += row.tokens.cachedInput;
    group.uncachedInput += row.tokens.uncachedInput;
    group.output += row.tokens.output;
    group.requests += row.requests;
    group.unpricedTokens += row.unpricedTokens;
    const role = group[row.role];
    role.costUsd += row.costUsd;
    role.tokens += tokens;
    role.requests += row.requests;
    group.rows.push({
      key: JSON.stringify([row.agent, row.providerID, row.modelID, row.role]),
      providerID: row.providerID,
      modelID: row.modelID,
      role: row.role,
      costUsd: row.costUsd,
      tokens,
      cachedInput: row.tokens.cachedInput,
      uncachedInput: row.tokens.uncachedInput,
      output: row.tokens.output,
      requests: row.requests,
      unpricedTokens: row.unpricedTokens,
    });
  }
  const out = [...groups.values()];
  for (const group of out) {
    group.costShare = totalCost > 0 ? group.costUsd / totalCost : 0;
    group.tokenShare = totalTokens > 0 ? group.tokens / totalTokens : 0;
    group.rows.sort(
      (a, b) =>
        (mode === "cost" ? b.costUsd - a.costUsd : b.tokens - a.tokens) ||
        b.tokens - a.tokens ||
        a.modelID.localeCompare(b.modelID) ||
        a.role.localeCompare(b.role),
    );
  }
  return out.sort(
    (a, b) =>
      (mode === "cost" ? b.costUsd - a.costUsd : b.tokens - a.tokens) ||
      b.costUsd - a.costUsd ||
      a.agent.localeCompare(b.agent),
  );
}

function dailyValues(report: UsageReport, providerID: string | undefined, mode: UsageMode) {
  const models = report.models.filter(
    (row) => providerID === undefined || row.providerID === providerID,
  );
  const byDate = new Map<string, number>();
  for (const model of models) {
    for (const day of model.days) {
      const value = mode === "cost" ? day.costUsd : day.tokens;
      byDate.set(day.date, (byDate.get(day.date) ?? 0) + value);
    }
  }
  return report.days.map((day) => byDate.get(day.date) ?? 0);
}

function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type DayComparison = {
  total: number;
  latest?: number;
  previous?: number;
  latestDate?: string;
  /** Latest value vs previous value; undefined without a previous day. */
  change?: number;
  isToday: boolean;
};

function dayComparison(
  report: UsageReport,
  providerID: string | undefined,
  mode: UsageMode,
  nowMs: number,
): DayComparison {
  const values = dailyValues(report, providerID, mode);
  const dates = report.days.map((day) => day.date);
  const index = dates.length - 1;
  const latest = index >= 0 ? (values[index] ?? 0) : undefined;
  const previous = index >= 1 ? (values[index - 1] ?? 0) : undefined;
  const latestDate = index >= 0 ? dates[index] : undefined;
  return {
    total: values.reduce((sum, value) => sum + value, 0),
    ...(latest === undefined ? {} : { latest }),
    ...(previous === undefined ? {} : { previous }),
    ...(latestDate === undefined ? {} : { latestDate }),
    ...(latest !== undefined && previous !== undefined && previous > 0
      ? { change: (latest - previous) / previous }
      : {}),
    isToday: latestDate === localDate(nowMs),
  };
}

export type OverviewModel = {
  cost: DayComparison;
  tokens: DayComparison;
  providers: Array<{
    providerID: string;
    name: string;
    costUsd: number;
    tokens: number;
    share: number;
  }>;
  topAgent?: { agent: string; costUsd: number; tokens: number; share: number };
  topAgents: AgentGroup[];
  health?: HealthSummary;
};

/** The Overview's numbers: usage totals and day comparison, top provider/agents and health. */
export function overviewModel(
  report: UsageReport,
  snapshot: QuotaSnapshot | undefined,
  nowMs: number,
  providerID: string | undefined,
): OverviewModel {
  const costView = usageView(report, "cost", providerID);
  const groups = agentGroups(report, providerID, "cost");
  return {
    cost: dayComparison(report, providerID, "cost", nowMs),
    tokens: dayComparison(report, providerID, "tokens", nowMs),
    providers: costView.providers.map((row) => ({
      providerID: row.providerID,
      name: row.name,
      costUsd: row.costUsd,
      tokens: row.tokens,
      share: row.share,
    })),
    ...(groups[0] === undefined
      ? {}
      : {
          topAgent: {
            agent: groups[0].agent,
            costUsd: groups[0].costUsd,
            tokens: groups[0].tokens,
            share: groups[0].costShare,
          },
        }),
    topAgents: groups.slice(0, 3),
    health: healthSummary(snapshot, nowMs, providerID),
  };
}

export type HeatCell = { date: string; value: number; level: 0 | 1 | 2 | 3 | 4 };

/** One cell per day of the report, its shade from the busiest day; zero days are level 0. */
export function heatmap(report: UsageReport, mode: UsageMode, providerID: string | undefined) {
  const values = dailyValues(report, providerID, mode);
  const max = Math.max(0, ...values);
  const cells: HeatCell[] = report.days.map((day, index) => {
    const value = values[index] ?? 0;
    const part = max > 0 ? value / max : 0;
    const level: HeatCell["level"] =
      value <= 0 ? 0 : part <= 0.25 ? 1 : part <= 0.5 ? 2 : part <= 0.75 ? 3 : 4;
    return { date: day.date, value, level };
  });
  return { cells, max, total: values.reduce((sum, value) => sum + value, 0) };
}

export type ProviderTrend = {
  providerID: string;
  name: string;
  color: number;
  values: number[];
  total: number;
  /** Second half vs first half of the days; undefined without a positive first half. */
  change?: number;
};

/** Each provider's daily values, chart order, with its second-half vs first-half change. */
export function providerTrends(
  report: UsageReport,
  mode: UsageMode,
  providerID: string | undefined,
): ProviderTrend[] {
  const models = report.models.filter(
    (row) => providerID === undefined || row.providerID === providerID,
  );
  const chart: ChartData = chartOf(report, models, mode);
  return chart.series.map((series) => {
    const mid = Math.floor(series.values.length / 2);
    const first = series.values.slice(0, mid).reduce((sum, value) => sum + value, 0);
    const second = series.values.slice(mid).reduce((sum, value) => sum + value, 0);
    const total = first + second;
    return {
      providerID: series.providerID,
      name: series.name,
      color: series.color,
      values: series.values,
      total,
      ...(mid > 0 && series.values.length - mid > 0 && first > 0
        ? { change: (second - first) / first }
        : {}),
    };
  });
}

export type CacheStats = {
  cachedInput: number;
  uncachedInput: number;
  hit?: CacheHit;
  savingsUsd?: number;
};

/** The cache hit of the view's input tokens and its savings (without a provider pick). */
export function cacheStats(report: UsageReport, providerID: string | undefined): CacheStats {
  const view = usageView(report, "tokens", providerID);
  const hit = cacheHit(view.byType);
  return {
    cachedInput: view.tokens.cachedInput,
    uncachedInput: view.tokens.uncachedInput,
    ...(hit ? { hit } : {}),
    ...(view.cacheSavingsUsd === undefined ? {} : { savingsUsd: view.cacheSavingsUsd }),
  };
}
