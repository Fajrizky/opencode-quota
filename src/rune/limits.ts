import type { QuotaSnapshot } from "../core/types.js";
import { en, t } from "../gui/i18n.js";
import { healthSummary, type HealthStatus } from "../gui/insights-model.js";
import {
  displayOf,
  limitCards,
  sessionStrip,
  type GuiDisplay,
  type LimitCard,
} from "../gui/limits-model.js";
import type { SurfaceSettings } from "../settings/display.js";
import { formatTokens, percentText } from "../view/format.js";
import type { RuneNode, RuneServices } from "./host-types.js";
import { grid, quotaRow, quotaTable, track } from "./rows.js";
import type { Screen } from "./surfaces.js";
import { body, ink, ui } from "./theme.js";

export type LimitSort = "default" | "remaining" | "reset";
export type LimitsView = {
  compact: boolean;
  pinned: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
  sort: LimitSort;
  onPin(id: string): void;
  onCollapse(id: string): void;
};

function leastLeft(card: LimitCard): number {
  let least = 101;
  for (const row of card.rows) {
    if (row.percent !== undefined) least = Math.min(least, row.percent);
  }
  return least;
}

function nextReset(card: LimitCard): number {
  let next = Number.POSITIVE_INFINITY;
  for (const row of card.rows) {
    if (row.resetsAtMs !== undefined) next = Math.min(next, row.resetsAtMs);
  }
  return next;
}

const raised = { border: "border-weak", borderWidth: 1, radius: 12, fill: "surface-1", px: 14 };

function legend(display: GuiDisplay, settings: SurfaceSettings) {
  const { colors, words } = display;
  const limit = (left: number) =>
    en[words.percent === "used" ? "legend.above" : "legend.below"].replace(
      "{{percent}}",
      percentText(words, left, true),
    );
  const pace = colors.levelBy === "pace";
  const warning = en[pace ? "legend.warningPace" : "legend.warning"];
  const low = en[pace ? "legend.lowPace" : "legend.low"];
  return ui.row({ w: "full", wrap: true, gap: 12 }, [
    ui.text("● " + en["legend.good"], { ...body, color: ink(settings, "good") }),
    ui.text("▲ " + warning.replace("{{limit}}", limit(colors.warningBelow)), {
      ...body,
      color: ink(settings, "warning"),
    }),
    ui.text("■ " + low.replace("{{limit}}", limit(colors.lowBelow)), {
      ...body,
      color: ink(settings, "low"),
    }),
    ...(display.evenUse && settings.layout.bar !== "none"
      ? [ui.text("┃ " + en["legend.evenUse"], { ...body, color: ink(settings, "label") })]
      : []),
  ]);
}

function cardView(
  card: LimitCard,
  settings: SurfaceSettings,
  width: number,
  i18n: RuneServices["I18n"],
  display: GuiDisplay,
  statuses: ReadonlyMap<string, HealthStatus>,
  view?: LimitsView,
) {
  const compact = view?.compact === true;
  const px = compact ? 10 : raised.px;
  const inner = width - 2 * px;
  const collapsed = view?.collapsed.has(card.id) === true;
  const heading = [
    ui.text(card.name, { size: 14, weight: "semibold", color: ink(settings, "provider") }),
  ];
  if (card.account)
    heading.push(
      ui.row({ px: 7, py: 1, radius: 10, fill: "surface-2", maxW: inner, help: card.account }, [
        ui.text(card.account, {
          size: 11,
          truncate: true,
          noWrap: true,
          shrink: true,
          color: ink(settings, "account"),
        }),
      ]),
    );
  if (card.checked) heading.push(ui.text(card.checked, { size: 11.5, color: "text-weak" }));
  if (card.current)
    heading.push(
      ui.row({ px: 7, py: 1, radius: 10, fill: "status-info-bg", help: en["limits.current"] }, [
        ui.text("Current", { size: 11, weight: "medium", color: "text-interactive" }),
      ]),
    );
  const actions = view
    ? [
        ui.iconButton({
          key: "limits.pin." + card.id,
          icon: "pin",
          label: t(view.pinned.has(card.id) ? "limits.unpin" : "limits.pin"),
          help: t(view.pinned.has(card.id) ? "limits.unpin" : "limits.pin"),
          size: "small" as const,
          variant: "ghost" as const,
          pressed: view.pinned.has(card.id),
          onPress: () => view.onPin(card.id),
        }),
        ui.iconButton({
          key: "limits.collapse." + card.id,
          icon: collapsed ? "chevron-right" : "chevron-down",
          label: t(collapsed ? "limits.expand" : "limits.collapse"),
          help: t(collapsed ? "limits.expand" : "limits.collapse"),
          size: "small" as const,
          variant: "ghost" as const,
          onPress: () => view.onCollapse(card.id),
        }),
      ]
    : [];
  const title = ui.row({ align: "center", wrap: true, gap: 6 }, heading);
  const nodes = [
    actions.length
      ? ui.row({ w: "full", align: "center", wrap: true, gap: 6, justify: "between" }, [
          title,
          ui.row({ gap: 2, wrap: true }, actions),
        ])
      : title,
  ];
  if (card.error)
    nodes.push(ui.text(card.error, { ...body, wrap: true, color: ink(settings, "error") }));
  const wide = !compact && width >= 680;
  const sizes = grid(card.rows, inner, !compact);
  const resetAt = (row: LimitCard["rows"][number]) =>
    row.resetsAtMs !== undefined && row.reset
      ? en["limits.resetsIn"].replace("{{time}}", row.reset) +
        " · " +
        i18n.Date(row.resetsAtMs, "monthDayTime")
      : undefined;
  if (!collapsed && wide && card.rows.length) {
    nodes.push(
      quotaTable(
        inner - 2,
        "limits.columns." + card.id,
        card.rows.map((row) => ({
          key: "limits.row." + card.id + ":" + row.id,
          name: row.name,
          value: row.value.replace(/^(\d+%) (left|used)$/u, "$1"),
          reset: row.reset,
          when: row.percent === undefined ? undefined : (resetAt(row) ?? en["limits.noReset"]),
          status: statuses.get(card.id + ":" + row.id) ?? "unknown",
          note: row.pace?.words,
          labelColor: ink(settings, "label", row),
          valueColor: ink(settings, row.percent === undefined ? "value" : "percent", row),
          resetColor: ink(settings, "reset", row),
          bar: (room) => track(settings, row, room, true),
        })),
        display.words.percent === "used",
      ),
    );
  } else if (!collapsed) {
    for (const [index, row] of card.rows.entries()) {
      if (index) nodes.push(ui.box({ w: "full", h: 1, fill: "border-weak" }));
      nodes.push(quotaRow(settings, row, sizes, resetAt(row)));
    }
  }
  return ui.col(
    {
      ...raised,
      key: "limits.card." + card.id,
      w: width,
      px,
      pt: compact ? 8 : 12,
      pb: compact ? 6 : 8,
      gap: compact ? 8 : 12,
      shrink: true,
      minW: 0,
    },
    nodes,
  );
}

export function limits(
  screen: Screen,
  width: number,
  i18n: RuneServices["I18n"],
  provider?: string,
  view?: LimitsView,
  reveal = 1,
  fromSnapshot?: QuotaSnapshot,
) {
  const { snapshot, settings } = screen;
  const content: RuneNode[] = [];
  if (screen.message)
    content.push(
      screen.state === "error"
        ? ui.row({ key: "limits.error", w: "full", gap: 8, wrap: true, align: "center" }, [
            ui.text(screen.message, {
              color: ink(settings, "error"),
              wrap: true,
              grow: 1,
            }),
            ui.button({
              key: "limits.retry",
              text: t("window.retry"),
              size: "small",
              variant: "neutral",
              onPress: () => screen.refresh(),
            }),
          ])
        : ui.text(screen.message, { color: "text-weak" }),
    );
  if (snapshot) {
    const display = displayOf(snapshot, screen.preferences.draft()?.saved() ? settings : undefined);
    const mixing = fromSnapshot !== undefined && reveal < 1;
    const blend = 1 - Math.pow(1 - Math.max(0, Math.min(1, reveal)), 3);
    const mix = (from: number, to: number) => from + (to - from) * blend;
    let totals = sessionStrip(snapshot, display.words);
    if (mixing && totals && fromSnapshot.sessionTokens && snapshot.sessionTokens) {
      const oldTokens = fromSnapshot.sessionTokens;
      const newTokens = snapshot.sessionTokens;
      totals = {
        ...totals,
        input: formatTokens(Math.round(mix(oldTokens.input, newTokens.input))),
        cached: formatTokens(Math.round(mix(oldTokens.cachedInput, newTokens.cachedInput))),
        output: formatTokens(Math.round(mix(oldTokens.output, newTokens.output))),
      };
    }
    if (totals)
      content.push(
        ui.row({ ...raised, w: "full", py: 8, gap: 16, wrap: true }, [
          ui.text(en[totals.tree ? "limits.sessionTree" : "limits.session"], {
            ...body,
            color: "text-weak",
          }),
          ...(["input", "cached", "output"] as const).map((key) =>
            ui.text(en[`limits.${key}`] + " " + totals[key], { ...body, weight: "medium" }),
          ),
        ]),
      );
    const now = Date.now();
    let cards = limitCards(snapshot, display, now, provider);
    if (mixing) {
      const previousCards = limitCards(fromSnapshot, displayOf(fromSnapshot), now, provider);
      const previousMap = new Map(previousCards.map((card) => [card.id, card]));
      cards = cards.map((card) => {
        const oldCard = previousMap.get(card.id);
        if (oldCard === undefined) return card;
        const oldRows = new Map(oldCard.rows.map((row) => [row.id, row]));
        return {
          ...card,
          rows: card.rows.map((row) => {
            const oldRow = oldRows.get(row.id);
            if (oldRow === undefined || row.percent === undefined || oldRow.percent === undefined)
              return row;
            const percent = mix(oldRow.percent, row.percent);
            return {
              ...row,
              percent,
              value: row.value.replace(/^(\d+)%/u, Math.round(percent) + "%"),
              ...(oldRow.evenLeft !== undefined && row.evenLeft !== undefined
                ? { evenLeft: mix(oldRow.evenLeft, row.evenLeft) }
                : {}),
            };
          }),
        };
      });
    }
    if (view) {
      const rank = new Map(cards.map((card, index) => [card.id, index]));
      cards.sort((a, b) => {
        const pinned = Number(view.pinned.has(b.id)) - Number(view.pinned.has(a.id));
        if (pinned) return pinned;
        if (view.sort === "remaining") {
          const diff = leastLeft(a) - leastLeft(b);
          if (diff) return diff;
        } else if (view.sort === "reset") {
          const diff = nextReset(a) - nextReset(b);
          if (diff) return diff;
        }
        return (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0);
      });
    }
    if (!cards.length) content.push(ui.text(en["limits.none"], { color: "text-weak" }));
    const room = width - 32;
    const columns = room >= 2 * 380 + 12 && cards.length > 1 ? 2 : 1;
    const cardWidth = Math.floor((room - (columns - 1) * 12) / columns);
    const statuses = new Map(
      !view?.compact && room >= 680 && (columns === 1 || cards.length % 2)
        ? healthSummary(snapshot, now, provider, display)?.rows.map(
            (row) => [row.key, row.status] as const,
          )
        : [],
    );
    for (let index = 0; index < cards.length; index += columns) {
      const group = cards.slice(index, index + columns);
      content.push(
        ui.row(
          { w: "full", gap: 12, align: "start" },
          group.map((card) =>
            cardView(
              card,
              settings,
              group.length === 1 ? room : cardWidth,
              i18n,
              display,
              statuses,
              view,
            ),
          ),
        ),
      );
    }
    if (cards.length && !view?.compact) content.push(legend(display, settings));
  }
  return content;
}
