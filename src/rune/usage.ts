import type { UsageByType, UsageReport } from "../core/usage.js";
import { t } from "../gui/i18n.js";
import {
  breakdownRows,
  chartMax,
  modelDetail,
  niceMax,
  typeShares,
  usageView,
  type ChartData,
  type UsageBreakdown,
  type UsageMode,
} from "../gui/usage-model.js";
import {
  formatCount,
  formatShare,
  formatTokens,
  formatUsd,
  LOW_CACHE_MARK,
} from "../view/format.js";
import type { RuneNode } from "./host-types.js";
import { cacheCard, heatmapCard, trendsCard } from "./insights.js";
import { body, metric, ui } from "./theme.js";

export type Detail = { state: "summary"; by: UsageBreakdown } | { state: "model"; key: string };
export const CHART_REVEAL_MS = 460;
const CHART_GROW_MS = 260;
const CHART_STAGGER_MS = 16;
const CHART_STAGGER_STEPS = 12;
type ReportProps = {
  report: UsageReport;
  mode: UsageMode;
  provider?: string;
  width: number;
  day?: string;
  detail: Detail;
  reveal?: number;
  fromReport?: UsageReport;
  selectDay(day: string): void;
  show(detail: Detail): void;
};

function barGrowth(reveal: number, index: number): number {
  const elapsed =
    Math.max(0, Math.min(1, reveal)) * CHART_REVEAL_MS -
    Math.min(index, CHART_STAGGER_STEPS) * CHART_STAGGER_MS;
  const local = Math.max(0, Math.min(1, elapsed / CHART_GROW_MS));
  return 1 - Math.pow(1 - local, 3);
}
const colors = ["#5489ed", "#36b89a", "#eea640", "#ad81eb", "#eb728a", "#8196aa"];
const series = (index: number) => ui.hex(colors[index]);
const muted = { ...body, color: "text-weak" };
const heading = (text: string) => ui.text(text, { weight: "semibold", size: 14 });
const amount = (mode: UsageMode) => (mode === "cost" ? formatUsd : formatTokens);
const card = {
  w: "full",
  borderWidth: 1,
  border: "border-weak",
  radius: 12,
  fill: "surface-1",
  pad: 12,
  gap: 10,
} as const;

function figures(items: ([string, string] | [string, string, number])[], blending = false) {
  return ui.row(
    { ...card, wrap: true, gap: 16 },
    items.map(([label, text, value]) =>
      ui.col({ grow: 1, gap: 3 }, [
        ui.text(label, muted),
        value === undefined || blending
          ? ui.text(text, { size: 16, weight: "semibold", tabular: true })
          : metric(value, text, { size: 16, weight: "semibold", tabular: true }),
      ]),
    ),
  );
}

function shares(
  width: number,
  parts: { id: string; color: number; share: number; label: string }[],
) {
  return ui.col({ w: "full", gap: 7 }, [
    ui.row(
      { w: width, h: 8, radius: 4, clip: true, fill: "surface-2" },
      parts
        .filter((p) => p.share > 0)
        .map((part) =>
          ui.box({
            key: "share.fill." + part.id,
            fill: series(part.color),
            h: 8,
            w: width * part.share,
            help: part.label,
          }),
        ),
    ),
    ui.row(
      { wrap: true, gap: 12 },
      parts.map((part) =>
        ui.row({ key: "share.legend." + part.id, gap: 5, align: "center", shrink: true, minW: 0 }, [
          ui.box({ w: 9, h: 9, radius: 3, fill: series(part.color) }),
          ui.text(part.label, { ...body, wrap: true, shrink: true, minW: 0 }),
        ]),
      ),
    ),
  ]);
}

function byType(data: UsageByType, mode: UsageMode, width: number) {
  return ui.col({ gap: 8 }, [
    heading(t(mode === "cost" ? "usage.costByType" : "usage.tokensByType")),
    shares(
      width,
      typeShares(data).map(({ type, value, share }, color) => ({
        id: type,
        color,
        share,
        label:
          t("usage.type." + type) +
          (type === "output" ? " (incl. reasoning)" : "") +
          " " +
          amount(mode)(value),
      })),
    ),
  ]);
}

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
function dateLabel(date: string) {
  return months[Number(date.slice(5, 7)) - 1] + " " + Number(date.slice(8));
}

function dailyCost(value: number) {
  if (value <= 0 || value >= 1) return formatUsd(value);
  const rounded = value.toFixed(4);
  if (rounded === "0.0000") return "<$0.0001";
  return "$" + rounded.replace(/(\.\d{2,}?)0+$/u, "$1");
}

// The axis stays beside the plot. Long histories scroll horizontally at a minimum
// hit width, while short ranges expand to fill the measured dialog.
function daily(chart: ChartData, { day, mode, width, selectDay, reveal = 1 }: ReportProps) {
  const { dates, series: lines } = chart;
  const title = heading(t(mode === "cost" ? "usage.dailyCost" : "usage.dailyTokens"));
  if (dates.length < 2)
    return ui.col({ gap: 6 }, [title, ui.text(t("usage.chartNeedsDays"), muted)]);
  const top = niceMax(chartMax(chart));
  const height = 132;
  const plot = Math.max(50, width - 78);
  const step = Math.max(7, plot / dates.length);
  const contentWidth = step * dates.length;
  const exact = mode === "cost" ? dailyCost : formatCount;
  const ticks = [...new Set([0, Math.floor((dates.length - 1) / 2), dates.length - 1])];
  function description(index: number) {
    const values = lines.map((line) => line.values[index] ?? 0);
    return [
      dates[index],
      ...lines.map((line, i) => line.name + " " + exact(values[i])),
      t("usage.total") + " " + exact(values.reduce((sum, value) => sum + value, 0)),
    ].join(" · ");
  }
  const bars = dates.map((date, index) => {
    const help = description(index);
    const slices: RuneNode[] = [];
    const growth = barGrowth(reveal, index);
    for (const line of lines) {
      const value = (line.values[index] ?? 0) * growth;
      if (value > 0.05)
        slices.push(
          ui.box({
            key: "slice." + line.providerID,
            w: "full",
            h: (value * height) / top,
            fill: series(line.color),
          }),
        );
    }
    return ui.col(
      {
        key: "day." + date,
        label: help,
        help,
        w: step - 2,
        h: height,
        justify: "end",
        fill: day === date ? "surface-2" : undefined,
        hover: "surface-hover",
        hoverTransition: 0.12,
        cursor: "pointer",
        onPress: () => selectDay(date),
      },
      slices.reverse(),
    );
  });
  const selected = day ? dates.indexOf(day) : -1;
  return ui.col({ gap: 6, w: "full" }, [
    title,
    ui.row({ gap: 6, w: "full", align: "start" }, [
      ui.col(
        { w: 68, h: height, justify: "between" },
        [top, top / 2, 0].map((value) =>
          ui.text(amount(mode)(value), { ...muted, textAlign: "end", size: 11, truncate: true }),
        ),
      ),
      // Rune lays out direct scrollX children horizontally. Scroll both rows as one column.
      ui.col({ key: "plot", w: plot, h: height + 24, scrollX: true, shrink: true, minW: 0 }, [
        ui.col({ key: "plot.inner", w: contentWidth, gap: 4 }, [
          ui.row({ gap: 2, w: contentWidth, h: height }, bars),
          ui.row(
            { w: contentWidth, justify: "between" },
            ticks.map((i) => ui.text(dateLabel(dates[i]), muted)),
          ),
        ]),
      ]),
    ]),
    ui.text(selected >= 0 ? description(selected) : t("usage.pickDay"), {
      ...body,
      wrap: true,
      minH: 18,
      ...(selected >= 0 ? {} : { color: "text-weak" }),
    }),
  ]);
}

function breakdown(props: ReportProps, by: UsageBreakdown) {
  const { report, provider, mode, width, show, reveal = 1, fromReport } = props;
  const rows = breakdownRows(report, mode, by, provider).slice(0, 40);
  const previousRows =
    fromReport !== undefined && reveal < 1
      ? new Map(breakdownRows(fromReport, mode, by, provider).map((row) => [row.key, row]))
      : undefined;
  const blend = 1 - Math.pow(1 - Math.max(0, Math.min(1, reveal)), 3);
  const mix = (from: number, to: number) => from + (to - from) * blend;
  const shownRows = rows.map((row) => {
    const old = previousRows?.get(row.key);
    if (!old) return row;
    const cache =
      row.cache && old.cache
        ? {
            ...row.cache,
            share: mix(old.cache.share, row.cache.share),
            text:
              mix(old.cache.share, row.cache.share) <= 0
                ? "0%"
                : Math.floor(mix(old.cache.share, row.cache.share) * 100) + "%",
          }
        : row.cache;
    return {
      ...row,
      value: mix(old.value, row.value),
      costUsd: mix(old.costUsd, row.costUsd),
      tokens: mix(old.tokens, row.tokens),
      share: mix(old.share, row.share),
      ...(cache === undefined ? {} : { cache }),
    };
  });
  const choices: UsageBreakdown[] = ["model", "provider", "day"];
  return ui.col({ gap: 10, w: "full" }, [
    ui.row({ align: "center", gap: 6, wrap: true }, [
      heading(t("usage.breakdown")),
      ...choices.map((value) =>
        ui.pill({
          key: "by." + value,
          text: t("usage.by." + value),
          pressed: by === value,
          onPress: () => show({ state: "summary", by: value }),
        }),
      ),
    ]),
    ...shownRows.map((row) => {
      const value = mode === "cost" && !row.priced ? "—" : amount(mode)(row.value);
      const other =
        mode === "cost" ? formatTokens(row.tokens) : row.priced ? formatUsd(row.costUsd) : "—";
      const cache = row.cache
        ? " · " +
          t("usage.column.cache") +
          " " +
          row.cache.text +
          (row.cache.low ? " " + LOW_CACHE_MARK : "")
        : "";
      return ui.col(
        {
          key: "breakdown." + row.key,
          label: row.name,
          w: "full",
          gap: 5,
          onPress: by === "model" ? () => show({ state: "model", key: row.key }) : undefined,
        },
        [
          ui.row({ w: "full", gap: 8, wrap: true, justify: "between" }, [
            ui.text(row.name, {
              ...body,
              weight: "medium",
              truncate: true,
              shrink: true,
              minW: 0,
              help: row.name,
            }),
            ui.text(value + " · " + formatShare(row.share), {
              ...body,
              textAlign: "end",
              weight: "semibold",
            }),
          ]),
          ui.row(
            { w: "full", h: 5, fill: "surface-2", radius: 3, clip: true },
            row.share > 0
              ? [
                  ui.box({
                    key: "bar.breakdown." + row.key,
                    w: width * row.share,
                    h: 5,
                    fill: series(row.color ?? 0),
                  }),
                ]
              : [],
          ),
          ui.text(other + (mode === "cost" ? " tokens" : "") + cache, {
            ...muted,
            w: "full",
            textAlign: "end",
            color: row.cache?.low ? "status-warning" : "text-weak",
          }),
        ],
      );
    }),
  ]);
}

export function usage(props: ReportProps): RuneNode[] {
  const { report, mode, detail, provider, width, show, reveal = 1, fromReport } = props;
  const currentView = usageView(report, mode, provider);
  if (!currentView.tokens.processed && !currentView.requests)
    return [ui.text(t("usage.empty"), muted)];
  const previousView =
    fromReport !== undefined && reveal < 1 ? usageView(fromReport, mode, provider) : undefined;
  const blend = 1 - Math.pow(1 - Math.max(0, Math.min(1, reveal)), 3);
  const mix = (from: number, to: number) => from + (to - from) * blend;
  const blending = previousView !== undefined;
  const view = previousView
    ? {
        ...currentView,
        total: mix(previousView.total, currentView.total),
        costUsd: mix(previousView.costUsd, currentView.costUsd),
        sessions: mix(previousView.sessions, currentView.sessions),
        requests: mix(previousView.requests, currentView.requests),
        providers: currentView.providers.map((row) => {
          const old = previousView.providers.find((item) => item.providerID === row.providerID);
          return old
            ? {
                ...row,
                costUsd: mix(old.costUsd, row.costUsd),
                tokens: mix(old.tokens, row.tokens),
                share: mix(old.share, row.share),
                sessions: mix(old.sessions, row.sessions),
                unpricedTokens: mix(old.unpricedTokens, row.unpricedTokens),
              }
            : row;
        }),
        tokens: {
          processed: mix(previousView.tokens.processed, currentView.tokens.processed),
          cachedInput: mix(previousView.tokens.cachedInput, currentView.tokens.cachedInput),
          uncachedInput: mix(previousView.tokens.uncachedInput, currentView.tokens.uncachedInput),
          output: mix(previousView.tokens.output, currentView.tokens.output),
        },
        byType: {
          input: mix(previousView.byType.input, currentView.byType.input),
          cacheRead: mix(previousView.byType.cacheRead, currentView.byType.cacheRead),
          cacheWrite: mix(previousView.byType.cacheWrite, currentView.byType.cacheWrite),
          output: mix(previousView.byType.output, currentView.byType.output),
        },
        ...(currentView.cacheSavingsUsd === undefined
          ? {}
          : {
              cacheSavingsUsd:
                previousView.cacheSavingsUsd === undefined
                  ? currentView.cacheSavingsUsd
                  : mix(previousView.cacheSavingsUsd, currentView.cacheSavingsUsd),
            }),
        unpricedShare: mix(previousView.unpricedShare, currentView.unpricedShare),
      }
    : currentView;
  const selected =
    detail.state === "model" ? modelDetail(report, mode, detail.key, provider) : undefined;
  if (selected) {
    const { model, cache, perMillionUsd } = selected;
    return [
      ui.row({ align: "center", gap: 8, wrap: true }, [
        ui.button({
          text: "Back",
          size: "small",
          variant: "ghost",
          onPress: () => show({ state: "summary", by: "model" }),
        }),
        heading(selected.name),
        ui.text(selected.providerName + " · " + formatShare(selected.share), muted),
      ]),
      figures([
        [t("model.cost"), model.priced ? formatUsd(model.costUsd) : t("usage.noPrice")],
        [t("model.tokens"), formatTokens(model.tokens)],
        [t("model.perMillion"), perMillionUsd === undefined ? "—" : formatUsd(perMillionUsd)],
        [t("model.cacheHit"), (cache?.text ?? "—") + (cache?.low ? " " + LOW_CACHE_MARK : "")],
      ]),
      daily(selected.chart, props),
      byType(model.tokensByType, "tokens", width),
      byType(model.costByType, "cost", width),
    ];
  }
  const cost = mode === "cost";
  const { tokens } = view;
  const average = view.requests
    ? cost
      ? view.total / view.requests
      : Math.round(view.total / view.requests)
    : undefined;
  const stats: ([string, string] | [string, string, number])[] = [
    [t("usage.requests"), formatCount(view.requests), view.requests],
    ...(view.requests > 0
      ? [
          [
            t(cost ? "usage.avgCost" : "usage.avgTokens"),
            cost ? formatUsd(average!) : formatTokens(average!),
            average!,
          ] as [string, string, number],
        ]
      : []),
    [t("usage.processedTokens"), formatTokens(tokens.processed), tokens.processed],
    [t("usage.cachedInput"), formatTokens(tokens.cachedInput), tokens.cachedInput],
    [t("usage.uncachedInput"), formatTokens(tokens.uncachedInput), tokens.uncachedInput],
    [t("usage.output"), formatTokens(tokens.output), tokens.output],
  ];
  return [
    ui.col(card, [
      heading(t(cost ? "usage.totalCost" : "usage.totalTokens")),
      ui.row({ gap: 12, align: "center", wrap: true }, [
        blending
          ? ui.text(amount(mode)(view.total), { size: 26, tabular: true, weight: "semibold" })
          : metric(view.total, amount(mode)(view.total), {
              size: 26,
              tabular: true,
              weight: "semibold",
            }),
        ui.text(t(cost ? "usage.apiEstimate" : "usage.processed"), muted),
        ui.text(
          t(view.sessions === 1 ? "usage.sessions.one" : "usage.sessions.other", {
            count: Math.round(view.sessions),
          }),
          muted,
        ),
      ]),
      shares(
        width - 26,
        view.providers.map((p) => ({
          id: p.providerID,
          color: p.color,
          share: p.share,
          label:
            p.name +
            " " +
            (cost ? formatUsd(p.costUsd) : formatTokens(p.tokens)) +
            " · " +
            formatShare(p.share),
        })),
      ),
    ]),
    ...(currentView.unpricedShare > 0
      ? [
          ui.text(t("usage.unpriced", { share: formatShare(view.unpricedShare) }), {
            ...body,
            wrap: true,
            color: "status-warning",
          }),
        ]
      : []),
    daily(view.chart, props),
    ...heatmapCard({
      report,
      mode,
      provider,
      width,
      day: props.day,
      reveal,
      fromReport,
      selectDay: props.selectDay,
    }),
    ...trendsCard({ report, mode, provider, reveal, fromReport }),
    figures(stats, blending),
    ...cacheCard({ report, provider, reveal, fromReport }),
    byType(view.byType, mode, width),
    breakdown(props, detail.state === "summary" ? detail.by : "model"),
  ];
}
