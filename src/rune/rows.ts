import { en, t } from "../gui/i18n.js";
import type { HealthStatus } from "../gui/insights-model.js";
import { barPositions, type PickedGroup, type SurfaceRow } from "../gui/surfaces-model.js";
import type { SurfaceSettings } from "../settings/display.js";
import { columnsOf } from "../view/columns.js";
import { roundedBar } from "../view/format.js";
import { joinsPercent } from "../view/row-facts.js";
import type { RuneColor, RuneNode } from "./host-types.js";
import { body, ink, ui } from "./theme.js";

// Rune has no intrinsic text measurement API. Budget tabular digits in points,
// allowing extra room for wide glyphs and less for spaces and punctuation.
export const COLUMN = 8;
export function points(text: string) {
  let width = columnsOf(text) * COLUMN;
  for (const char of text) {
    if (" .:il,|".includes(char)) width -= 4;
    if ("WMmw%".includes(char)) width += 4;
  }
  return Math.max(0, width);
}

export function details(group: PickedGroup) {
  const { name, account, row, error } = group;
  return [name, account, row?.name, row?.value, row?.reset, row?.pace?.words, error]
    .filter(Boolean)
    .join(" · ");
}

export function trackWidth(settings: SurfaceSettings, room: number) {
  const cap = settings.layout.barWidth;
  return cap === "fill" ? room : Math.min(room, cap * COLUMN);
}

export function track(settings: SurfaceSettings, row: SurfaceRow, room: number, large = false) {
  const w = trackWidth(settings, room);
  const shape = settings.layout.bar;
  if (w < 4 || row.percent === undefined || shape === "none") return null;
  const { fill, even } = barPositions(settings.words, row);
  const h = shape === "line" ? 2 : large ? 8 : 6;
  const color = ink(settings, "bar", row);
  const empty = ink(settings, "empty", row);
  const layers: RuneNode[] = [];
  const segmented = shape === "squares" || shape === "dots";
  const radius = roundedBar(shape) ? h / 2 : 1;
  if (segmented) {
    const size = Math.min(w, h);
    const count = Math.floor((w + 2) / (size + 2));
    const filled = Math.round((count * fill) / 100);
    const step = count > 1 ? (w - size) / (count - 1) : 0;
    for (let i = 0; i < count; i++) {
      layers.push(
        ui.box({
          w: size,
          h: size,
          radius: shape === "dots" ? size / 2 : 1,
          pin: { left: count === 1 ? (w - size) / 2 : i * step, top: (h - size) / 2 },
          fill: i < filled ? color : empty,
        }),
      );
    }
  } else {
    const filled = Math.round((w * fill) / 100);
    if (filled)
      layers.push(
        ui.box({
          w: filled,
          h,
          radius,
          pin: { left: 0, top: 0 },
          fill: color,
          opacity: shape === "shades" || shape === "rounded-shades" ? 0.65 : 1,
        }),
      );
  }
  const markerHeight = large ? 14 : 10;
  if (even !== undefined)
    layers.push(
      ui.box({
        w: 2,
        h: markerHeight,
        radius: 1,
        pin: {
          left: Math.max(1, Math.min(w - 3, Math.round((w * even) / 100) - 1)),
          top: (h - markerHeight) / 2,
        },
        fill: ink(settings, "label", row),
        ...(large ? { outline: "surface-1", outlineWidth: 1 } : {}),
      }),
    );
  return ui.box(segmented ? { w, h } : { w, h, radius, fill: empty }, layers);
}

const GAP = 6;

export function statusColor(status: HealthStatus) {
  if (status === "critical" || status === "error") return "status-danger-strong";
  if (status === "at_risk") return "status-warning";
  if (status === "on_track") return "status-success";
  return "text-weak";
}

type TableRow = {
  key: string;
  name: string;
  value: string;
  reset?: string;
  when?: string;
  status: HealthStatus;
  note?: string;
  error?: string;
  labelColor?: RuneColor;
  valueColor?: RuneColor;
  resetColor?: RuneColor;
  bar(room: number): RuneNode | null;
};

/** Shared column budget for the full-width Overview and Limits cards. */
export function quotaTable(width: number, key: string, rows: TableRow[], used = false) {
  const label = Math.floor(width * 0.23);
  const reset = 100;
  const status = 102;
  const balance = width - label - reset - status - 3 * 14;
  const value = Math.min(
    Math.floor(balance / 2),
    Math.max(48, ...rows.map((row) => points(row.value))),
  );
  const room = balance - value - 10;
  const line = { w: "full", align: "center", gap: 14 } as const;
  const caption = { ...body, color: "text-weak" };
  const header = ui.row({ ...line, key, pb: 8 }, [
    ui.text(t(key === "health.columns" ? "health.providerWindow" : "health.window"), {
      ...caption,
      w: label,
    }),
    ui.text(t(used ? "health.used" : "health.remaining"), { ...caption, w: balance }),
    ui.text(t("health.reset"), { ...caption, w: reset }),
    ui.text(t("health.status"), { ...caption, pl: 10 }),
  ]);
  return ui.col({ w: "full" }, [
    header,
    ...rows.flatMap((row) => {
      const bar = row.bar(room);
      const color = statusColor(row.status);
      const fill =
        row.status === "on_track"
          ? "status-success-bg"
          : row.status === "at_risk"
            ? "status-warning-bg"
            : row.status === "unknown"
              ? "surface-2"
              : "status-danger-bg";
      const detail = [row.when, row.note].filter(Boolean).join(" · ");
      return [
        ui.box({ w: "full", h: 1, fill: "border-weak" }),
        ui.col({ key: row.key, w: "full", py: 10, gap: 3 }, [
          ui.row(line, [
            ui.text(row.name, {
              ...body,
              size: 13,
              weight: "medium",
              w: label,
              wrap: true,
              color: row.labelColor,
            }),
            ui.row({ w: balance, gap: 10, align: "center" }, [
              ...(bar ? [ui.row({ w: room, align: "center" }, [bar])] : []),
              ui.text(row.value, {
                ...body,
                size: 13,
                weight: "semibold",
                w: bar ? value : balance,
                textAlign: bar ? "end" : "start",
                wrap: true,
                color: row.valueColor,
              }),
            ]),
            ui.text(row.reset || "—", {
              ...body,
              size: 13,
              w: reset,
              wrap: true,
              color: row.resetColor,
              help: row.when,
            }),
            ui.row({ w: status }, [
              ui.row({ px: 10, py: 3, radius: 12, fill, help: t("health.status." + row.status) }, [
                ui.text(
                  t(row.status === "unknown" ? "health.unknown" : "health.status." + row.status),
                  { ...body, color, weight: "medium" },
                ),
              ]),
            ]),
          ]),
          ...(detail
            ? [
                ui.text(detail, {
                  size: 11.5,
                  tabular: true,
                  color: row.resetColor ?? "text-weak",
                  wrap: true,
                }),
              ]
            : []),
          ...(row.error
            ? [ui.text(row.error, { ...body, color: "status-danger-strong", wrap: true })]
            : []),
        ]),
      ];
    }),
  ]);
}

/** One grid for a whole panel or card. Headings and second lines never enter the measurement. */
export function grid(rows: SurfaceRow[], width: number, large = false) {
  let label = 0;
  let value = 0;
  let reset = 0;
  for (const row of rows) {
    label = Math.max(label, points(row.name));
    if (row.percent === undefined) continue;
    value = Math.max(value, points(row.value));
    if (!large) reset = Math.max(reset, points(row.reset));
  }
  const rest = width - value - reset - (reset ? 3 : 2) * GAP;
  label = Math.max(0, Math.min(label, Math.floor(width * 0.4), rest - 30));
  return { label, value, reset, room: Math.max(0, rest - label), large };
}

export type RowPart = "label" | "value" | "bar" | "percent" | "reset" | "runsOut";
export type Decorate = (part: RowPart, node: RuneNode) => RuneNode;

export function quotaRow(
  settings: SurfaceSettings,
  row: SurfaceRow,
  sizes: ReturnType<typeof grid>,
  resetAt?: string,
  decorate: Decorate = (_, node) => node,
) {
  const { label, room, value, reset, large } = sizes;
  const fields = [
    decorate(
      "label",
      ui.text(row.name, {
        ...body,
        w: label,
        truncate: true,
        noWrap: true,
        help: row.name,
        color: ink(settings, "label", row),
      }),
    ),
  ];
  if (row.percent === undefined) {
    fields.push(
      decorate(
        "value",
        ui.text(row.value, {
          ...body,
          grow: 1,
          minW: 0,
          shrink: true,
          truncate: true,
          help: row.value,
          color: ink(settings, "value", row),
        }),
      ),
    );
  } else {
    const bar = track(settings, row, room, large);
    fields.push(
      decorate(
        "bar",
        bar && trackWidth(settings, room) === room
          ? bar
          : ui.row({ w: room, align: "center" }, bar ? [bar] : []),
      ),
    );
    const number = decorate(
      "percent",
      ui.text(row.value, {
        ...body,
        w: value,
        textAlign: "end",
        noWrap: true,
        color: ink(settings, "percent", row),
      }),
    );
    fields.push(number);
    if (reset) {
      const joined = joinsPercent(row.reset);
      const time = decorate(
        "reset",
        ui.text(row.reset, {
          ...body,
          w: reset + (joined ? GAP : 0),
          textAlign: settings.words.reset === "percent" ? "start" : "end",
          noWrap: true,
          color: ink(settings, "reset", row),
        }),
      );
      if (joined) fields[fields.length - 1] = ui.row({ gap: 0 }, [number, time]);
      else fields.push(time);
    }
  }
  const line = ui.row({ w: "full", align: "center", gap: GAP, py: 2 }, fields);
  const below: RuneNode[] = [];
  if (large && row.percent !== undefined) {
    below.push(
      ui.text(resetAt ?? en["limits.noReset"], {
        size: 11.5,
        tabular: true,
        color: ink(settings, "reset", row),
      }),
    );
  }
  if (row.pace)
    below.push(
      decorate(
        "runsOut",
        ui.text(row.pace.words, {
          size: 11.5,
          color: ink(settings, row.pace.fast ? "warning" : "reset", row),
        }),
      ),
    );
  return below.length
    ? ui.col({ w: "full" }, [
        line,
        ui.row({ pl: label + GAP, w: "full", gap: 6, wrap: true, justify: "between" }, below),
      ])
    : line;
}
