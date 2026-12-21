import type { UsageReport } from "../core/usage.js";
import { t } from "../gui/i18n.js";
import { agentGroups, type AgentGroup, type AgentModelRow } from "../gui/insights-model.js";
import type { UsageMode } from "../gui/usage-model.js";
import { formatCount, formatShare, formatTokens, formatUsd } from "../view/format.js";
import { usageProviderName } from "../view/usage.js";
import type { RuneNode } from "./host-types.js";
import { body, metric, ui } from "./theme.js";

const muted = { ...body, color: "text-weak" } as const;
const small = { size: 11.5, color: "text-weak", tabular: true } as const;
const heading = (text: string) => ui.text(text, { weight: "semibold", size: 14 });
const ACCENT = ui.hex("#5489ed");
const card = {
  w: "full",
  borderWidth: 1,
  border: "border-weak",
  radius: 12,
  fill: "surface-1",
  pad: 12,
  gap: 10,
} as const;

export type AgentsProps = {
  report: UsageReport;
  provider: string | undefined;
  mode: UsageMode;
  sortBy(mode: UsageMode): void;
  width: number;
  detail: string | undefined;
  reveal?: number;
  fromReport?: UsageReport;
  showDetail(agent: string | undefined): void;
};

const REVEAL_TOTAL_MS = 340;
const REVEAL_ROW_MS = 230;
const REVEAL_DELAY_MS = 22;
const REVEAL_LIFT = 7;

function rise(reveal: number, delay = 0): number {
  const elapsed = Math.max(0, Math.min(1, reveal)) * REVEAL_TOTAL_MS - delay;
  const local = Math.max(0, Math.min(1, elapsed / REVEAL_ROW_MS));
  const eased = 1 - Math.pow(1 - local, 3);
  return REVEAL_LIFT * (1 - eased);
}

function roleLabel(role: "parent" | "child"): string {
  return t(role === "parent" ? "agents.parent" : "agents.child");
}

function avgTokens(tokens: number, requests: number): string {
  if (!(requests > 0)) return "—";
  return formatTokens(Math.round(tokens / requests));
}

function cacheRead(cached: number, uncached: number): string {
  const input = cached + uncached;
  return input > 0 ? formatShare(cached / input) : "—";
}

function figures(
  key: string,
  items: ([string, string] | [string, string, number])[],
  blending = false,
): RuneNode {
  return ui.row(
    { key, w: "full", gap: 16, wrap: true },
    items.map(([label, text, value]) =>
      ui.col({ key: "figure." + label, gap: 3 }, [
        ui.text(label, small),
        value === undefined || blending
          ? ui.text(text, { size: 15, weight: "semibold", tabular: true })
          : metric(value, text, { size: 15, weight: "semibold", tabular: true }),
      ]),
    ),
  );
}

function modelRow(
  report: UsageReport,
  row: AgentModelRow,
  selected: AgentGroup,
  width: number,
): RuneNode {
  const provider = usageProviderName(row.providerID, report.providerNames);
  const name = row.modelID + " · " + provider;
  const share = selected.tokens > 0 ? row.tokens / selected.tokens : 0;
  const barWidth = Math.max(0, Math.min(1, share)) * width;
  const tokensDetail = [
    t("usage.cachedInput") + " " + formatTokens(row.cachedInput),
    t("usage.uncachedInput") + " " + formatTokens(row.uncachedInput),
    t("usage.output") + " " + formatTokens(row.output),
    ...(row.unpricedTokens > 0
      ? [formatTokens(row.unpricedTokens) + " " + t("usage.noPrice")]
      : []),
  ].join(" · ");
  return ui.col({ key: "agent.model." + row.key, w: "full", gap: 5, layout: true }, [
    ui.row({ w: "full", gap: 8, wrap: true, justify: "between" }, [
      ui.col({ gap: 2, grow: 1, shrink: true, minW: 0 }, [
        ui.text(name, {
          ...body,
          weight: "medium",
          truncate: true,
          shrink: true,
          minW: 0,
          help: name,
        }),
        ui.text(
          roleLabel(row.role) +
            " · " +
            formatCount(row.requests) +
            " " +
            t("usage.requests").toLowerCase() +
            " · " +
            t("agents.ofAgent", { share: formatShare(share) }),
          small,
        ),
      ]),
      ui.col({ gap: 2 }, [
        ui.text(formatUsd(row.costUsd), {
          ...body,
          weight: "medium",
          tabular: true,
          textAlign: "end",
        }),
        ui.text(formatTokens(row.tokens), { ...small, textAlign: "end" }),
      ]),
    ]),
    ui.row(
      { w: "full", h: 4, fill: "surface-2", radius: 2, clip: true },
      barWidth > 0
        ? [ui.box({ key: "bar.model", w: barWidth, h: 4, radius: 2, fill: ACCENT })]
        : [],
    ),
    ui.text(tokensDetail, { ...small, w: "full", wrap: true }),
  ]);
}

function groupRow(
  group: AgentGroup,
  mode: UsageMode,
  width: number,
  showDetail: AgentsProps["showDetail"],
  lift: number,
): RuneNode {
  const share = mode === "cost" ? group.costShare : group.tokenShare;
  const value =
    mode === "cost"
      ? formatUsd(group.costUsd) + " · " + formatShare(group.costShare)
      : formatTokens(group.tokens) + " · " + formatShare(group.tokenShare);
  const barWidth = Math.max(0, Math.min(1, share)) * Math.max(0, width - 12);
  const role = (totals: AgentGroup["parent"], label: string) =>
    label +
    " " +
    formatTokens(totals.tokens) +
    (group.tokens > 0 ? " (" + formatShare(totals.tokens / group.tokens) + ")" : "") +
    " · " +
    formatUsd(totals.costUsd);
  const meta = [
    formatCount(group.requests) + " " + t("usage.requests").toLowerCase(),
    t("agents.perRequest", { value: avgTokens(group.tokens, group.requests) }),
    t("agents.cacheRead", { share: cacheRead(group.cachedInput, group.uncachedInput) }),
  ].join(" · ");
  return ui.col(
    {
      key: "agent." + group.agent,
      w: "full",
      layout: true,
      ...(lift > 0.05 ? { offset: { x: 0, y: lift } } : {}),
      px: 6,
      py: 4,
      radius: 8,
      gap: 6,
      hover: "surface-2",
      hoverTransition: 0.12,
      cursor: "pointer",
      label: t("agents.detail", { name: group.agent }),
      help: t("agents.detail", { name: group.agent }),
      onPress: () => showDetail(group.agent),
    },
    [
      ui.row({ w: "full", gap: 8, wrap: true, justify: "between" }, [
        ui.text(group.agent, {
          ...body,
          weight: "medium",
          grow: 1,
          truncate: true,
          shrink: true,
          minW: 0,
          help: group.agent,
        }),
        ui.text(value, { ...body, weight: "semibold", tabular: true, textAlign: "end" }),
      ]),
      ui.row(
        { w: "full", h: 5, fill: "surface-2", radius: 3, clip: true },
        barWidth > 0
          ? [ui.box({ key: "bar.agent", w: barWidth, h: 5, radius: 3, fill: ACCENT })]
          : [],
      ),
      ui.row({ w: "full", gap: 10, wrap: true }, [
        ui.text(role(group.parent, roleLabel("parent")), small),
        ui.text(role(group.child, roleLabel("child")), small),
      ]),
      ui.text(meta, small),
    ],
  );
}

/** The Agents tab: totals, ranked agent groups, parent/subagent split, and per-model details. */
function sumGroups(groups: AgentGroup[]) {
  return groups.reduce(
    (sum, group) => ({
      costUsd: sum.costUsd + group.costUsd,
      tokens: sum.tokens + group.tokens,
      cachedInput: sum.cachedInput + group.cachedInput,
      uncachedInput: sum.uncachedInput + group.uncachedInput,
      requests: sum.requests + group.requests,
      count: sum.count + 1,
    }),
    { costUsd: 0, tokens: 0, cachedInput: 0, uncachedInput: 0, requests: 0, count: 0 },
  );
}

export function agents(props: AgentsProps): RuneNode[] {
  const { report, provider, mode, width, detail, showDetail, reveal = 1, fromReport } = props;
  if (report.agents === undefined) return [ui.text(t("agents.missing"), muted)];
  const groups = agentGroups(report, provider, mode);
  if (!groups.length) return [ui.text(t("agents.empty"), muted)];
  const previousGroups =
    fromReport?.agents === undefined ? undefined : agentGroups(fromReport, provider, mode);
  const previous = previousGroups?.length ? sumGroups(previousGroups) : undefined;
  const blending = previous !== undefined && reveal < 1;
  const blend = 1 - Math.pow(1 - Math.max(0, Math.min(1, reveal)), 3);
  const mix = (from: number, to: number) => from + (to - from) * blend;
  const previousByAgent = new Map((previousGroups ?? []).map((group) => [group.agent, group]));
  const blendRole = (from: AgentGroup["parent"], to: AgentGroup["parent"]) => ({
    ...to,
    costUsd: mix(from.costUsd, to.costUsd),
    tokens: mix(from.tokens, to.tokens),
    requests: mix(from.requests, to.requests),
  });
  const blendGroup = (group: AgentGroup, old: AgentGroup | undefined): AgentGroup => {
    if (!blending || old === undefined) return group;
    return {
      ...group,
      costUsd: mix(old.costUsd, group.costUsd),
      tokens: mix(old.tokens, group.tokens),
      cachedInput: mix(old.cachedInput, group.cachedInput),
      uncachedInput: mix(old.uncachedInput, group.uncachedInput),
      output: mix(old.output, group.output),
      requests: mix(old.requests, group.requests),
      unpricedTokens: mix(old.unpricedTokens, group.unpricedTokens),
      costShare: mix(old.costShare, group.costShare),
      tokenShare: mix(old.tokenShare, group.tokenShare),
      parent: blendRole(old.parent, group.parent),
      child: blendRole(old.child, group.child),
    };
  };
  const selectedCurrent =
    detail === undefined ? undefined : groups.find((group) => group.agent === detail);
  const summaryLift = rise(reveal);
  const detailStyle = summaryLift > 0.05 ? { offset: { x: 0, y: summaryLift } } : {};
  if (selectedCurrent) {
    const oldSelected = previousByAgent.get(selectedCurrent.agent);
    const selected = blendGroup(selectedCurrent, oldSelected);
    const oldRows = new Map((oldSelected?.rows ?? []).map((row) => [row.key, row]));
    const displayRows = blending
      ? selectedCurrent.rows.map((row) => {
          const old = oldRows.get(row.key);
          if (old === undefined) return row;
          return {
            ...row,
            costUsd: mix(old.costUsd, row.costUsd),
            tokens: mix(old.tokens, row.tokens),
            cachedInput: mix(old.cachedInput, row.cachedInput),
            uncachedInput: mix(old.uncachedInput, row.uncachedInput),
            output: mix(old.output, row.output),
            requests: mix(old.requests, row.requests),
            unpricedTokens: mix(old.unpricedTokens, row.unpricedTokens),
          };
        })
      : selectedCurrent.rows;
    const items: ([string, string] | [string, string, number])[] = [
      [t("model.cost"), formatUsd(selected.costUsd), selected.costUsd],
      [t("model.tokens"), formatTokens(selected.tokens), selected.tokens],
      [t("usage.requests"), formatCount(selected.requests), selected.requests],
      ...(selected.requests > 0
        ? [
            [
              t("usage.avgTokens"),
              avgTokens(selected.tokens, selected.requests),
              Math.round(selected.tokens / selected.requests),
            ] as [string, string, number],
          ]
        : []),
      [t("agents.cacheRead"), cacheRead(selected.cachedInput, selected.uncachedInput)],
      [
        roleLabel("parent"),
        formatTokens(selected.parent.tokens) + " · " + formatUsd(selected.parent.costUsd),
      ],
      [
        roleLabel("child"),
        formatTokens(selected.child.tokens) + " · " + formatUsd(selected.child.costUsd),
      ],
    ];
    return [
      ui.col(
        {
          key: "agents.detail",
          w: "full",
          gap: 10,
          layout: true,
          ...detailStyle,
        },
        [
          ui.row({ key: "agents.header", w: "full", gap: 8, wrap: true, align: "center" }, [
            ui.button({
              text: "Back",
              size: "small",
              variant: "ghost",
              onPress: () => showDetail(undefined),
            }),
            heading(t("agents.detail", { name: selected.agent })),
          ]),
          figures("agents.figures", items, blending),
          ...(selected.unpricedTokens > 0
            ? [
                ui.text(t("agents.unpriced", { tokens: formatTokens(selected.unpricedTokens) }), {
                  ...body,
                  wrap: true,
                  color: "status-warning",
                }),
              ]
            : []),
          ui.col({ key: "agents.models", w: "full", gap: 10 }, [
            heading(t("agents.models")),
            ...(displayRows.length
              ? displayRows.map((row) => modelRow(report, row, selected, width))
              : [ui.text(t("agents.noModels"), muted)]),
          ]),
        ],
      ),
    ];
  }
  const totals = sumGroups(groups);
  const displayGroups = groups.map((group) => blendGroup(group, previousByAgent.get(group.agent)));
  const readShare = (cached: number, uncached: number) =>
    cached + uncached > 0 ? cached / (cached + uncached) : undefined;
  const blended = blending
    ? {
        costUsd: formatUsd(mix(previous.costUsd, totals.costUsd)),
        tokens: formatTokens(Math.round(mix(previous.tokens, totals.tokens))),
        requests: formatCount(Math.round(mix(previous.requests, totals.requests))),
        count: String(Math.round(mix(previous.count, totals.count))),
        avg:
          totals.requests > 0
            ? formatTokens(
                Math.round(
                  mix(
                    previous.requests > 0
                      ? Math.round(previous.tokens / previous.requests)
                      : Math.round(totals.tokens / totals.requests),
                    Math.round(totals.tokens / totals.requests),
                  ),
                ),
              )
            : undefined,
        cache:
          readShare(totals.cachedInput, totals.uncachedInput) === undefined
            ? "—"
            : formatShare(
                mix(
                  readShare(previous.cachedInput, previous.uncachedInput) ??
                    readShare(totals.cachedInput, totals.uncachedInput)!,
                  readShare(totals.cachedInput, totals.uncachedInput)!,
                ),
              ),
      }
    : undefined;
  const summaryItems: ([string, string] | [string, string, number])[] = blended
    ? [
        [t("model.cost"), blended.costUsd],
        [t("model.tokens"), blended.tokens],
        [t("usage.requests"), blended.requests],
        [t("agents.agentCount"), blended.count],
        ...(blended.avg === undefined
          ? []
          : [[t("usage.avgTokens"), blended.avg] as [string, string]]),
        [t("agents.cacheRead"), blended.cache],
      ]
    : [
        [t("model.cost"), formatUsd(totals.costUsd), totals.costUsd],
        [t("model.tokens"), formatTokens(totals.tokens), totals.tokens],
        [t("usage.requests"), formatCount(totals.requests), totals.requests],
        [t("agents.agentCount"), String(groups.length), groups.length],
        ...(totals.requests > 0
          ? [
              [
                t("usage.avgTokens"),
                avgTokens(totals.tokens, totals.requests),
                Math.round(totals.tokens / totals.requests),
              ] as [string, string, number],
            ]
          : []),
        [t("agents.cacheRead"), cacheRead(totals.cachedInput, totals.uncachedInput)],
      ];
  return [
    ui.col(
      {
        key: "agents.list",
        w: "full",
        gap: 10,
      },
      [
        ui.col({ ...card, key: "agents.summary", layout: true, ...detailStyle }, [
          heading(t("agents.summary")),
          figures("agents.summary.figures", summaryItems),
        ]),
        ui.row(
          {
            key: "agents.ranking",
            w: "full",
            gap: 8,
            wrap: true,
            align: "center",
            justify: "between",
          },
          [
            heading(t("agents.ranking")),
            ui.row(
              { key: "agents.sort", label: t("agents.sort"), gap: 4, align: "center", wrap: true },
              [
                ui.text(t("view.sort"), muted),
                ...(["cost", "tokens"] as const).map((metric) =>
                  ui.pill({
                    key: "agents.by." + metric,
                    text: t("view." + metric),
                    label: t("agents.sort") + " " + t("view." + metric),
                    pressed: mode === metric,
                    onPress: () => props.sortBy(metric),
                  }),
                ),
              ],
            ),
          ],
        ),
        ...displayGroups.map((group, index) =>
          groupRow(
            group,
            mode,
            width,
            showDetail,
            rise(reveal, Math.min(index, 5) * REVEAL_DELAY_MS),
          ),
        ),
      ],
    ),
  ];
}
