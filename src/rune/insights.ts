import type { QuotaSnapshot } from "../core/types.js";
import type { UsageReport } from "../core/usage.js";
import { t } from "../gui/i18n.js";
import {
  cacheStats,
  heatmap,
  overviewModel,
  providerTrends,
  type DayComparison,
  type HealthRow,
  type HealthSummary,
} from "../gui/insights-model.js";
import type { UsageMode } from "../gui/usage-model.js";
import {
  formatCount,
  formatShare,
  formatTokens,
  formatUsd,
  LOW_CACHE_MARK,
} from "../view/format.js";
import type { RuneNode } from "./host-types.js";
import { points, quotaTable, statusColor } from "./rows.js";
import { body, metric, ui } from "./theme.js";

const card = {
  w: "full",
  borderWidth: 1,
  border: "border-weak",
  radius: 12,
  fill: "surface-1",
  pad: 12,
  gap: 10,
} as const;
const muted = { ...body, color: "text-weak" } as const;
const small = { size: 11.5, color: "text-weak", tabular: true } as const;
const heading = (text: string) => ui.text(text, { weight: "semibold", size: 14 });

function signed(change: number): string {
  const sign = change > 0 ? "+" : change < 0 ? "-" : "";
  return sign + formatShare(Math.abs(change));
}

function healthRowView(row: HealthRow): RuneNode {
  const name = [row.providerName, row.rowName].filter(Boolean).join(" · ");
  const details = [
    row.paceWords,
    row.reset ? t("limits.resetsIn", { time: row.reset }) : undefined,
    row.error,
  ]
    .filter(Boolean)
    .join(" · ");
  return ui.row(
    { key: "health.row." + row.key, w: "full", gap: 8, wrap: true, justify: "between" },
    [
      ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
        ui.text(name, {
          ...body,
          weight: "medium",
          truncate: true,
          shrink: true,
          minW: 0,
          help: name,
        }),
        ...(details
          ? [
              ui.text(details, {
                ...small,
                wrap: true,
                color: row.error ? "status-danger-strong" : "text-weak",
              }),
            ]
          : []),
      ]),
      ui.col({ gap: 2, align: "start" }, [
        ui.text(t("health.status." + row.status), {
          size: 11.5,
          weight: "medium",
          color: statusColor(row.status),
          textAlign: "end",
        }),
        ...(row.percent === undefined
          ? []
          : [
              ui.text(t("health.percentLeft", { percent: Math.round(row.percent) }), {
                ...body,
                tabular: true,
                textAlign: "end",
              }),
            ]),
      ]),
    ],
  );
}

/** The quota-health card; undefined while the snapshot has no limit rows. */
export function healthCard(health: HealthSummary | undefined, width = 0): RuneNode | undefined {
  if (!health || !health.rows.length) return undefined;
  const counts = (["critical", "at_risk", "error", "on_track", "unknown"] as const)
    .filter((status) => health.counts[status] > 0)
    .map((status) =>
      ui.text(String(health.counts[status]) + " " + t("health.count." + status), {
        ...small,
        color: statusColor(status),
      }),
    );
  const shown = health.rows.slice(0, 4);
  const more = health.rows.length - shown.length;
  const wide = width >= 680;
  const warning =
    wide &&
    shown.find((row) => !row.error && row.rowName && row.paceWords?.startsWith("runs out in "));
  const table = wide
    ? quotaTable(
        width - 26,
        "health.columns",
        shown.map((row) => ({
          key: "health.row." + row.key,
          name: [row.providerName, row.rowName].filter(Boolean).join(" · "),
          value: row.percent === undefined ? "—" : Math.round(row.percent) + "%",
          reset: row.reset,
          status: row.status,
          error: row.error,
          note: row === warning ? undefined : row.paceWords,
          valueColor:
            row.level === "warning"
              ? "status-warning"
              : row.level === "low"
                ? "status-danger-strong"
                : "text-strong",
          bar(room) {
            if (row.percent === undefined) return null;
            const w = Math.round((room * Math.min(100, Math.max(0, row.percent))) / 100);
            const fill =
              row.level === "low"
                ? "status-danger-strong"
                : row.level === "warning"
                  ? "status-warning"
                  : "status-success";
            return ui.box(
              { w: room, h: 8, radius: 4, fill: "border-weak" },
              w ? [ui.box({ key: "bar.health", w, h: 8, radius: 4, fill })] : [],
            );
          },
        })),
      )
    : undefined;
  return ui.col({ ...card, key: "health.card" }, [
    ui.row({ w: "full", gap: 8, wrap: true, align: "center", justify: "between" }, [
      heading(t("health.title")),
      warning
        ? ui.text(t("health.warning", { window: warning.rowName, pace: warning.paceWords! }), {
            ...body,
            color: statusColor(warning.status),
            wrap: true,
          })
        : ui.row({ gap: 10, wrap: true }, counts),
    ]),
    ...(table ? [table] : shown.map(healthRowView)),
    ...(warning && more ? [ui.row({ gap: 10, wrap: true }, counts)] : []),
    ...(more > 0 ? [ui.text(t("health.more", { count: more }), small)] : []),
  ]);
}

function dayCard(
  key: string,
  title: string,
  totalValue: number,
  total: string,
  day: DayComparison,
  format: (value: number) => string,
  width: number,
  blending = false,
): RuneNode {
  const comparison =
    day.change === undefined
      ? t("overview.noPrevious")
      : t(day.isToday ? "overview.vsYesterday" : "overview.vsPrevious", {
          change: signed(day.change),
        });
  if (width >= 360 && points(total) * 2 + points(comparison) + 40 <= width) {
    return ui.row(
      { ...card, key, w: width, grow: 1, shrink: true, justify: "between", py: 15, px: 16 },
      [
        ui.col({ gap: 12 }, [
          heading(title),
          blending
            ? ui.text(total, { size: 26, weight: "semibold", tabular: true })
            : metric(totalValue, total, { size: 26, weight: "semibold", tabular: true }),
        ]),
        ui.col({ gap: 7, shrink: true, minW: 0 }, [
          ...(day.latest === undefined
            ? []
            : [
                ui.text(t(day.isToday ? "overview.today" : "overview.latestDay"), {
                  ...muted,
                  textAlign: "end",
                }),
                ui.text(format(day.latest), {
                  ...body,
                  weight: "semibold",
                  textAlign: "end",
                  wrap: true,
                }),
              ]),
          ui.text(comparison, { ...muted, textAlign: "end", wrap: true }),
        ]),
      ],
    );
  }
  return ui.col({ ...card, key, w: width, grow: 1, shrink: true, minW: 0 }, [
    ui.text(title, muted),
    ui.text(total, { size: 22, weight: "semibold", tabular: true, wrap: true }),
    ...(day.latest === undefined
      ? []
      : [
          ui.row({ w: "full", gap: 6, wrap: true, justify: "between" }, [
            ui.text(t(day.isToday ? "overview.today" : "overview.latestDay"), small),
            ui.text(format(day.latest), { ...body, weight: "medium", tabular: true }),
          ]),
        ]),
    ui.text(comparison, { ...small, wrap: true }),
  ]);
}

type RankRow = { id: string; name: string; costUsd: number; tokens: number; share: number };

function ranking(width: number, rows: RankRow[], empty: string, viewAgents?: () => void) {
  const kind = viewAgents ? "agent" : "provider";
  const title = heading(t(viewAgents ? "overview.topAgents" : "overview.topProviders"));
  const colors = ["text-interactive", "status-success", "status-warning"];
  const numbers = rows.map((row) => [
    formatUsd(row.costUsd),
    formatTokens(row.tokens),
    rows.some((item) => item.costUsd > 0) ? formatShare(row.share) : "—",
  ]);
  const labels = [t("view.cost"), t("view.tokens"), t("overview.costShare")];
  const widths = labels.map((label, i) =>
    Math.max(64, points(label), ...numbers.map((values) => points(values[i]))),
  );
  const columns = width >= 146 + 26 + widths.reduce((sum, w) => sum + w, 0);
  const cells = (values: string[], header = false) =>
    values.map((text, i) =>
      ui.text(text, {
        ...(header ? muted : body),
        w: widths[i],
        textAlign: "end",
        weight: !header && !i ? "medium" : undefined,
      }),
    );
  const line = { w: "full", gap: 8, align: "center", py: 12 } as const;
  return ui.col(
    {
      ...card,
      w: width,
      grow: 1,
      shrink: true,
      minW: 0,
      key: "overview." + kind + "s",
      px: 14,
      py: 2,
      gap: 0,
    },
    [
      ui.row(line, [
        ui.row({ grow: 1 }, [title]),
        ...(columns && rows.length ? cells(labels, true) : []),
      ]),
      ...rows.flatMap((row, index) => {
        const name = ui.row({ grow: 1, minW: 0, shrink: true, gap: 7, align: "center" }, [
          ui.box({ w: 9, h: 9, radius: 3, fill: colors[index] }),
          ui.text(row.name, {
            ...body,
            size: 13,
            weight: "medium",
            shrink: true,
            minW: 0,
            wrap: true,
            help: row.name,
          }),
        ]);
        const key = "overview." + kind + "." + row.id;
        return [
          ui.box({ w: "full", h: 1, fill: "border-weak" }),
          columns
            ? ui.row({ ...line, key }, [name, ...cells(numbers[index])])
            : ui.col({ key, w: "full", gap: 4, py: 8 }, [
                name,
                ui.text(numbers[index].join(" · ") + " " + t("overview.costShare"), {
                  ...body,
                  wrap: true,
                }),
              ]),
        ];
      }),
      ...(!rows.length ? [ui.text(empty, { ...muted, pb: 10, wrap: true })] : []),
      ...(viewAgents
        ? [
            ui.row({ w: "full", justify: "end", pb: 4 }, [
              ui.button({
                text: t("overview.viewAgents"),
                size: "small",
                variant: "ghost",
                onPress: viewAgents,
              }),
            ]),
          ]
        : []),
    ],
  );
}

export type OverviewProps = {
  report: UsageReport;
  snapshot: QuotaSnapshot | undefined;
  nowMs: number;
  provider: string | undefined;
  width: number;
  message?: string;
  error?: boolean;
  reveal?: number;
  fromReport?: UsageReport;
  retry?: () => void;
  open(tab: "limits" | "agents"): void;
};

/** The Overview tab: quota health, period totals with today vs previous, top providers/agents. */
export function overview(props: OverviewProps): RuneNode[] {
  const { report, snapshot, nowMs, provider, width, open, reveal = 1, fromReport } = props;
  const current = overviewModel(report, snapshot, nowMs, provider);
  const previous =
    fromReport === undefined ? undefined : overviewModel(fromReport, snapshot, nowMs, provider);
  const blending = previous !== undefined && reveal < 1;
  const blend = 1 - Math.pow(1 - Math.max(0, Math.min(1, reveal)), 3);
  const mix = (from: number, to: number) => from + (to - from) * blend;
  const blendDay = (from: DayComparison, to: DayComparison): DayComparison => ({
    ...to,
    total: mix(from.total, to.total),
    ...(from.latest !== undefined && to.latest !== undefined
      ? { latest: mix(from.latest, to.latest) }
      : {}),
    ...(from.previous !== undefined && to.previous !== undefined
      ? { previous: mix(from.previous, to.previous) }
      : {}),
    ...(from.change !== undefined && to.change !== undefined
      ? { change: mix(from.change, to.change) }
      : {}),
  });
  const model = blending
    ? {
        ...current,
        cost: blendDay(previous.cost, current.cost),
        tokens: blendDay(previous.tokens, current.tokens),
        providers: current.providers.map((row) => {
          const old = previous.providers.find((item) => item.providerID === row.providerID);
          return old
            ? {
                ...row,
                costUsd: mix(old.costUsd, row.costUsd),
                tokens: mix(old.tokens, row.tokens),
                share: mix(old.share, row.share),
              }
            : row;
        }),
        topAgents: current.topAgents.map((group) => {
          const old = previous.topAgents.find((item) => item.agent === group.agent);
          return old
            ? {
                ...group,
                costUsd: mix(old.costUsd, group.costUsd),
                tokens: mix(old.tokens, group.tokens),
                costShare: mix(old.costShare, group.costShare),
              }
            : group;
        }),
      }
    : current;
  const nodes: RuneNode[] = [];
  if (props.message) {
    const message = ui.text(props.message, {
      ...body,
      color: props.error ? "status-danger-strong" : "text-weak",
      wrap: true,
      grow: props.error && props.retry ? 1 : undefined,
    });
    nodes.push(
      props.error && props.retry
        ? ui.row({ key: "overview.error", w: "full", gap: 8, wrap: true, align: "center" }, [
            message,
            ui.button({
              key: "overview.retry",
              text: t("window.retry"),
              size: "small",
              variant: "neutral",
              onPress: props.retry,
            }),
          ])
        : message,
    );
  }
  const paired = width >= 760;
  const cardWidth = paired ? Math.floor((width - 12) / 2) : width;
  const pair = (key: string, children: RuneNode[]) =>
    paired
      ? ui.row({ key, w: "full", gap: 12 }, children)
      : ui.col({ key, w: "full", gap: 12 }, children);
  const cost = dayCard(
    "overview.cost",
    t("usage.apiEstimate"),
    model.cost.total,
    formatUsd(model.cost.total),
    model.cost,
    formatUsd,
    cardWidth,
    blending,
  );
  const tokens = dayCard(
    "overview.tokens",
    t("usage.processedTokens"),
    model.tokens.total,
    formatTokens(model.tokens.total),
    model.tokens,
    formatTokens,
    cardWidth,
    blending,
  );
  nodes.push(pair("overview.cards", [cost, tokens]));
  const health = healthCard(model.health, width);
  if (health) nodes.push(health);
  nodes.push(
    pair("overview.rankings", [
      ranking(
        cardWidth,
        model.providers.slice(0, 3).map((row) => ({ ...row, id: row.providerID })),
        t("usage.empty"),
      ),
      ranking(
        cardWidth,
        model.topAgents.map((group) => ({
          id: group.agent,
          name: group.agent,
          costUsd: group.costUsd,
          tokens: group.tokens,
          share: group.costShare,
        })),
        t(report.agents === undefined ? "agents.missing" : "overview.noAgents"),
        () => open("agents"),
      ),
    ]),
  );
  return nodes;
}

export type HeatmapProps = {
  report: UsageReport;
  mode: UsageMode;
  provider: string | undefined;
  width: number;
  day: string | undefined;
  selectDay(date: string): void;
};

const HEAT_OPACITY = [0, 0.22, 0.42, 0.68, 0.95] as const;

/** The daily-activity heatmap card; one square per day, shaded by use against the busiest day. */
export function heatmapCard(props: HeatmapProps): RuneNode[] {
  const { report, mode, provider, width, day, selectDay } = props;
  const { cells, max } = heatmap(report, mode, provider);
  if (!cells.length) return [];
  const format = mode === "cost" ? formatUsd : formatCount;
  const perRow = Math.max(7, Math.floor((width - 26) / 17));
  const rows: RuneNode[] = [];
  for (let i = 0; i < cells.length; i += perRow) {
    const slice = cells.slice(i, i + perRow);
    rows.push(
      ui.row(
        { key: "heat.row." + i, gap: 3, w: "full" },
        slice.map((cell) => {
          const label = cell.date + " · " + format(cell.value);
          return ui.box({
            key: "heat." + cell.date,
            w: 14,
            h: 14,
            radius: 3,
            fill: cell.level ? ui.hex("#5489ed") : "surface-2",
            opacity: cell.level ? HEAT_OPACITY[cell.level] : 1,
            ...(day === cell.date ? { outline: "status-info", outlineWidth: 2 } : {}),
            hover: "surface-hover",
            hoverTransition: 0.12,
            cursor: "pointer",
            label,
            help: label,
            onPress: () => selectDay(cell.date),
          });
        }),
      ),
    );
  }
  const legend = ui.row({ gap: 3, align: "center", wrap: true }, [
    ui.text(t("usage.heatmapLess"), small),
    ...[0, 1, 2, 3, 4].map((level) =>
      ui.box({
        w: 10,
        h: 10,
        radius: 2,
        fill: level ? ui.hex("#5489ed") : "surface-2",
        opacity: level ? HEAT_OPACITY[level] : 1,
      }),
    ),
    ui.text(t("usage.heatmapMore"), small),
  ]);
  return [
    ui.col({ ...card, key: "usage.heatmap" }, [
      ui.row({ w: "full", gap: 8, wrap: true, align: "center", justify: "between" }, [
        heading(t("usage.heatmap")),
        legend,
      ]),
      ...rows,
      ...(max <= 0 ? [ui.text(t("usage.empty"), small)] : []),
    ]),
  ];
}

export type TrendsProps = {
  report: UsageReport;
  mode: UsageMode;
  provider: string | undefined;
};

const SERIES = ["#5489ed", "#36b89a", "#eea640", "#ad81eb", "#eb728a", "#8196aa"] as const;
const seriesColor = (index: number) =>
  ui.hex(SERIES[Math.min(index, SERIES.length - 1)] ?? SERIES[0]);

/** The provider-trends card: a compact sparkline and second-half vs first-half change per provider. */
export function trendsCard(props: TrendsProps): RuneNode[] {
  const { report, mode, provider } = props;
  const trends = providerTrends(report, mode, provider);
  if (!trends.length) return [];
  const format = mode === "cost" ? formatUsd : formatCount;
  return [
    ui.col({ ...card, key: "usage.trends" }, [
      heading(t("usage.trends")),
      ...trends.map((trend) => {
        const max = Math.max(1, ...trend.values);
        const recent = trend.values.slice(-14);
        const change =
          trend.change === undefined
            ? t("usage.trendNoComparison")
            : trend.change > 0
              ? t("usage.trendUp", { change: formatShare(trend.change) })
              : trend.change < 0
                ? t("usage.trendDown", { change: formatShare(-trend.change) })
                : t("usage.trendFlat");
        return ui.row(
          { key: "trend." + trend.providerID, w: "full", gap: 8, wrap: true, align: "center" },
          [
            ui.box({ w: 8, h: 8, radius: 2, fill: seriesColor(trend.color) }),
            ui.text(trend.name, {
              ...body,
              weight: "medium",
              grow: 1,
              truncate: true,
              shrink: true,
              minW: 0,
              help: trend.name,
            }),
            ui.row(
              { key: "spark." + trend.providerID, gap: 1, h: 14, align: "center" },
              recent.map((value, index) =>
                ui.box({
                  key: "spark." + trend.providerID + "." + index,
                  w: 3,
                  h: Math.max(1, Math.round((value / max) * 14)),
                  radius: 1,
                  fill: seriesColor(trend.color),
                }),
              ),
            ),
            ui.text(change + " · " + format(trend.total), { ...body, tabular: true }),
          ],
        );
      }),
    ]),
  ];
}

export type CacheProps = {
  report: UsageReport;
  provider: string | undefined;
};

/** The cache-efficiency card: hit rate, cached vs uncached input and savings without a pick. */
export function cacheCard(props: CacheProps): RuneNode[] {
  const { report, provider } = props;
  const stats = cacheStats(report, provider);
  if (!stats.hit && stats.savingsUsd === undefined) return [];
  return [
    ui.col({ ...card, key: "usage.cache" }, [
      heading(t("usage.cacheEfficiency")),
      ui.row({ w: "full", gap: 16, wrap: true }, [
        ...(stats.hit
          ? [
              ui.col({ gap: 3 }, [
                ui.text(t("usage.cacheRatio"), small),
                ui.text(stats.hit.text + (stats.hit.low ? " " + LOW_CACHE_MARK : ""), {
                  size: 16,
                  weight: "semibold",
                  tabular: true,
                  color: stats.hit.low ? "status-warning" : "text-strong",
                }),
              ]),
            ]
          : []),
        ui.col({ gap: 3 }, [
          ui.text(t("usage.cachedInput"), small),
          ui.text(formatTokens(stats.cachedInput), { size: 16, weight: "semibold", tabular: true }),
        ]),
        ui.col({ gap: 3 }, [
          ui.text(t("usage.uncachedInput"), small),
          ui.text(formatTokens(stats.uncachedInput), {
            size: 16,
            weight: "semibold",
            tabular: true,
          }),
        ]),
        ...(stats.savingsUsd === undefined
          ? []
          : [
              ui.col({ gap: 3 }, [
                ui.text(t("usage.cacheSavings"), small),
                ui.text(formatUsd(stats.savingsUsd), {
                  size: 16,
                  weight: "semibold",
                  tabular: true,
                }),
              ]),
            ]),
      ]),
    ]),
  ];
}
