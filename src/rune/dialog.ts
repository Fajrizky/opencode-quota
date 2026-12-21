import type { GuiQuota } from "../client/gui-bridge.js";
import { rpcErrorMessage } from "../client/quota-client.js";
import type { QuotaSnapshot } from "../core/types.js";
import type { UsageReport } from "../core/usage.js";
import { t } from "../gui/i18n.js";
import { agentGroups } from "../gui/insights-model.js";
import { limitProviders } from "../gui/limits-model.js";
import {
  usageProviders,
  usageQuery,
  WINDOW_RANGES,
  type UsageChoice,
  type UsageScope,
  type UsageMode,
} from "../gui/usage-model.js";
import { agents } from "./agents.js";
import type { Editors } from "./controls.js";
import type { RuneNode, RuneServices } from "./host-types.js";
import { overview } from "./insights.js";
import { limits, type LimitSort, type LimitsView } from "./limits.js";
import { points } from "./rows.js";
import type { Scope } from "./rpc-transport.js";
import type { Screen } from "./surfaces.js";
import { body, ink, ui } from "./theme.js";
import { CHART_REVEAL_MS, usage, type Detail } from "./usage.js";

type Answer = { report: UsageReport; label: string };
type Request =
  | { state: "idle" | "invalid" }
  | { state: "loading"; previous?: Answer }
  | { state: "error"; message: string }
  | { state: "ready"; answer: Answer };
type ReportTab = UsageMode | "overview" | "agents";
export type Tab = "limits" | ReportTab;
type Dialog =
  | { state: "limits" }
  | { state: "report"; tab: ReportTab; request: Request; detail: Detail; agent?: string };
const WIDE = 860;
const COMPACT = 420;
const caption = { ...body, color: "text-weak", weight: "medium" } as const;

function filterRow(label: string, controls: RuneNode[]) {
  return ui.row({ w: "full", gap: 6, align: "start", label }, [
    ui.text(label, { ...caption, w: 56, pt: 4 }),
    ui.row({ grow: 1, shrink: true, minW: 0, gap: 5, wrap: true }, controls),
  ]);
}
function visible(request: Request) {
  if (request.state === "ready") return request.answer;
  if (request.state === "loading") return request.previous;
}
const dialogTabs: Tab[] = ["overview", "limits", "cost", "tokens", "agents"];

function snapshotKey(snapshot: QuotaSnapshot | undefined): string {
  if (!snapshot) return "";
  const tokens = snapshot.sessionTokens;
  return [
    snapshot.revision,
    snapshot.generatedAtMs,
    snapshot.sourceScope ?? "",
    tokens ? tokens.input + ":" + tokens.cachedInput + ":" + tokens.output : "",
  ].join("|");
}

function question(choice: UsageChoice) {
  if (choice.scope !== "all") return t("scope." + choice.scope);
  return choice.range === "between" ? choice.from + " – " + choice.to : t("range." + choice.range);
}

export function createDialog(
  quota: GuiQuota,
  scope: Scope,
  editors: Editors,
  active: () => boolean,
  invalidate: () => void,
  reducedMotion: () => boolean = () => false,
) {
  let dialog: Dialog = { state: "limits" };
  let asked = 0;
  let day: string | undefined;
  let provider: string | undefined;
  let limitProvider: string | undefined;
  let agentSort: UsageMode = "cost";
  let usageMetric: UsageMode = "cost";
  let limitCompact = false;
  let limitSort: LimitSort = "default";
  let cachedReport: { key: string; answer: Answer } | undefined;
  const limitPinned = new Set<string>();
  const limitCollapsed = new Set<string>();
  const reveal = {
    active: false,
    opacity: 1,
    x: 0,
    y: 0,
    fromOpacity: 1,
    toOpacity: 1,
    fromX: 0,
    toX: 0,
    fromY: 0,
    toY: 0,
    startedAt: 0,
    duration: 0,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
  const agentReveal = {
    active: false,
    progress: 1,
    startedAt: 0,
    duration: 340,
    fromReport: undefined as UsageReport | undefined,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
  const chartReveal = {
    active: false,
    progress: 1,
    startedAt: 0,
    duration: CHART_REVEAL_MS,
    fromReport: undefined as UsageReport | undefined,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
  const overviewReveal = {
    active: false,
    progress: 1,
    startedAt: 0,
    duration: 360,
    fromReport: undefined as UsageReport | undefined,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
  let trackedSnapshotKey = "";
  let trackedSnapshot: QuotaSnapshot | undefined;
  const snapshotReveal = {
    active: false,
    progress: 1,
    startedAt: 0,
    duration: 360,
    fromSnapshot: undefined as QuotaSnapshot | undefined,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
  const choice: UsageChoice = {
    scope: "all",
    sessionID: scope.sessionID,
    range: "7d",
    from: "",
    to: "",
  };
  function update() {
    if (active()) invalidate();
  }
  function currentTab(): Tab {
    return dialog.state === "limits" ? "limits" : dialog.tab;
  }
  function direction(from: Tab, to: Tab): number {
    return dialogTabs.indexOf(to) >= dialogTabs.indexOf(from) ? 1 : -1;
  }
  function clearMotionTimer() {
    if (reveal.timer !== undefined) {
      clearTimeout(reveal.timer);
      reveal.timer = undefined;
    }
  }
  function settleMotion() {
    clearMotionTimer();
    reveal.active = false;
    reveal.opacity = 1;
    reveal.x = 0;
    reveal.y = 0;
  }
  function animateMotion(target: {
    opacity?: number;
    x?: number;
    y?: number;
    fromOpacity?: number;
    fromX?: number;
    fromY?: number;
    duration: number;
  }) {
    clearMotionTimer();
    const toOpacity = target.opacity ?? 1;
    const toX = target.x ?? 0;
    const toY = target.y ?? 0;
    if (!active() || reducedMotion()) {
      reveal.active = false;
      reveal.opacity = toOpacity;
      reveal.x = toX;
      reveal.y = toY;
      return;
    }
    const fromOpacity = target.fromOpacity ?? reveal.opacity;
    const fromX = target.fromX ?? reveal.x;
    const fromY = target.fromY ?? reveal.y;
    reveal.fromOpacity = fromOpacity;
    reveal.toOpacity = toOpacity;
    reveal.fromX = fromX;
    reveal.toX = toX;
    reveal.fromY = fromY;
    reveal.toY = toY;
    reveal.opacity = fromOpacity;
    reveal.x = fromX;
    reveal.y = fromY;
    if (!target.duration || (fromOpacity === toOpacity && fromX === toX && fromY === toY)) {
      clearMotionTimer();
      reveal.active = false;
      reveal.opacity = toOpacity;
      reveal.x = toX;
      reveal.y = toY;
      return;
    }
    reveal.active = true;
    reveal.startedAt = Date.now();
    reveal.duration = target.duration;
    const tick = () => {
      if (!reveal.active) return;
      if (!active()) {
        settleMotion();
        return;
      }
      const elapsed = Math.min(1, (Date.now() - reveal.startedAt) / reveal.duration);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      reveal.opacity = reveal.fromOpacity + (reveal.toOpacity - reveal.fromOpacity) * eased;
      reveal.x = reveal.fromX + (reveal.toX - reveal.fromX) * eased;
      reveal.y = reveal.fromY + (reveal.toY - reveal.fromY) * eased;
      if (elapsed >= 1) {
        reveal.active = false;
        reveal.opacity = reveal.toOpacity;
        reveal.x = reveal.toX;
        reveal.y = reveal.toY;
        reveal.timer = undefined;
      } else {
        reveal.timer = setTimeout(tick, 16);
      }
      update();
    };
    reveal.timer = setTimeout(tick, 16);
  }
  function slideIn(direction: number, duration = 170) {
    animateMotion({
      opacity: 1,
      x: 0,
      y: 0,
      fromOpacity: 0.72,
      fromX: direction * 8,
      fromY: 0,
      duration,
    });
  }
  function revealReport(duration = 150, fresh = false) {
    animateMotion({
      opacity: 1,
      x: 0,
      y: 0,
      fromOpacity: fresh ? 0.72 : Math.min(reveal.opacity, 0.72),
      fromY: fresh ? 4 : 3,
      duration,
    });
  }
  function settleAgentReveal() {
    if (agentReveal.timer !== undefined) {
      clearTimeout(agentReveal.timer);
      agentReveal.timer = undefined;
    }
    agentReveal.active = false;
    agentReveal.progress = 1;
    agentReveal.fromReport = undefined;
  }
  function startAgentReveal(fromReport?: UsageReport, duration = 340) {
    if (agentReveal.timer !== undefined) {
      clearTimeout(agentReveal.timer);
      agentReveal.timer = undefined;
    }
    if (!active() || reducedMotion() || fromReport === undefined) {
      agentReveal.active = false;
      agentReveal.progress = 1;
      agentReveal.fromReport = undefined;
      return;
    }
    agentReveal.active = true;
    agentReveal.progress = 0;
    agentReveal.fromReport = fromReport;
    agentReveal.startedAt = Date.now();
    agentReveal.duration = duration;
    const tick = () => {
      if (!agentReveal.active) return;
      if (!active()) {
        settleAgentReveal();
        return;
      }
      const elapsed = Math.min(1, (Date.now() - agentReveal.startedAt) / agentReveal.duration);
      agentReveal.progress = elapsed;
      if (elapsed >= 1) {
        agentReveal.active = false;
        agentReveal.progress = 1;
        agentReveal.fromReport = undefined;
        agentReveal.timer = undefined;
      } else {
        agentReveal.timer = setTimeout(tick, 16);
      }
      update();
    };
    agentReveal.timer = setTimeout(tick, 16);
  }
  function settleChartReveal() {
    if (chartReveal.timer !== undefined) {
      clearTimeout(chartReveal.timer);
      chartReveal.timer = undefined;
    }
    chartReveal.active = false;
    chartReveal.progress = 1;
    chartReveal.fromReport = undefined;
  }
  function startChartReveal(fromReport?: UsageReport, duration = CHART_REVEAL_MS) {
    if (chartReveal.timer !== undefined) {
      clearTimeout(chartReveal.timer);
      chartReveal.timer = undefined;
    }
    if (!active() || reducedMotion() || fromReport === undefined) {
      chartReveal.active = false;
      chartReveal.progress = 1;
      chartReveal.fromReport = undefined;
      return;
    }
    chartReveal.active = true;
    chartReveal.progress = 0;
    chartReveal.fromReport = fromReport;
    chartReveal.startedAt = Date.now();
    chartReveal.duration = duration;
    const tick = () => {
      if (!chartReveal.active) return;
      if (!active()) {
        settleChartReveal();
        return;
      }
      const elapsed = Math.min(1, (Date.now() - chartReveal.startedAt) / chartReveal.duration);
      chartReveal.progress = elapsed;
      if (elapsed >= 1) {
        chartReveal.active = false;
        chartReveal.progress = 1;
        chartReveal.fromReport = undefined;
        chartReveal.timer = undefined;
      } else {
        chartReveal.timer = setTimeout(tick, 16);
      }
      update();
    };
    chartReveal.timer = setTimeout(tick, 16);
  }
  function settleOverviewReveal() {
    if (overviewReveal.timer !== undefined) {
      clearTimeout(overviewReveal.timer);
      overviewReveal.timer = undefined;
    }
    overviewReveal.active = false;
    overviewReveal.progress = 1;
    overviewReveal.fromReport = undefined;
  }
  function startOverviewReveal(fromReport?: UsageReport, duration = 360) {
    if (overviewReveal.timer !== undefined) {
      clearTimeout(overviewReveal.timer);
      overviewReveal.timer = undefined;
    }
    if (!active() || reducedMotion() || fromReport === undefined) {
      overviewReveal.active = false;
      overviewReveal.progress = 1;
      overviewReveal.fromReport = undefined;
      return;
    }
    overviewReveal.active = true;
    overviewReveal.progress = 0;
    overviewReveal.fromReport = fromReport;
    overviewReveal.startedAt = Date.now();
    overviewReveal.duration = duration;
    const tick = () => {
      if (!overviewReveal.active) return;
      if (!active()) {
        settleOverviewReveal();
        return;
      }
      const elapsed = Math.min(
        1,
        (Date.now() - overviewReveal.startedAt) / overviewReveal.duration,
      );
      overviewReveal.progress = elapsed;
      if (elapsed >= 1) {
        overviewReveal.active = false;
        overviewReveal.progress = 1;
        overviewReveal.fromReport = undefined;
        overviewReveal.timer = undefined;
      } else {
        overviewReveal.timer = setTimeout(tick, 16);
      }
      update();
    };
    overviewReveal.timer = setTimeout(tick, 16);
  }
  function settleSnapshotReveal() {
    if (snapshotReveal.timer !== undefined) {
      clearTimeout(snapshotReveal.timer);
      snapshotReveal.timer = undefined;
    }
    snapshotReveal.active = false;
    snapshotReveal.progress = 1;
    snapshotReveal.fromSnapshot = undefined;
  }
  function startSnapshotReveal(fromSnapshot: QuotaSnapshot, duration = 360) {
    if (snapshotReveal.timer !== undefined) {
      clearTimeout(snapshotReveal.timer);
      snapshotReveal.timer = undefined;
    }
    if (!active() || reducedMotion()) {
      settleSnapshotReveal();
      return;
    }
    snapshotReveal.active = true;
    snapshotReveal.progress = 0;
    snapshotReveal.fromSnapshot = fromSnapshot;
    snapshotReveal.startedAt = Date.now();
    snapshotReveal.duration = duration;
    const tick = () => {
      if (!snapshotReveal.active) return;
      if (!active()) {
        settleSnapshotReveal();
        return;
      }
      const elapsed = Math.min(
        1,
        (Date.now() - snapshotReveal.startedAt) / snapshotReveal.duration,
      );
      snapshotReveal.progress = elapsed;
      if (elapsed >= 1) {
        snapshotReveal.active = false;
        snapshotReveal.progress = 1;
        snapshotReveal.fromSnapshot = undefined;
        snapshotReveal.timer = undefined;
      } else {
        snapshotReveal.timer = setTimeout(tick, 16);
      }
      update();
    };
    snapshotReveal.timer = setTimeout(tick, 16);
  }
  function ask(tab: Tab, reset = true) {
    if (!active()) return;
    const id = ++asked;
    const from = currentTab();
    if (tab === "limits") {
      settleAgentReveal();
      settleChartReveal();
      settleOverviewReveal();
      dialog = { state: "limits" };
      if (from !== "limits") slideIn(direction(from, tab), 150);
      update();
      return;
    }
    if (tab === "cost" || tab === "tokens") usageMetric = tab;
    const sameTab = from === tab;
    const previousAnswer = dialog.state === "report" ? visible(dialog.request) : undefined;
    const hadReport = previousAnswer !== undefined;
    const detail: Detail =
      !reset && dialog.state === "report" ? dialog.detail : { state: "summary", by: "model" };
    const agent =
      dialog.state === "report" &&
      dialog.agent !== undefined &&
      tab === "agents" &&
      (sameTab || !reset)
        ? dialog.agent
        : undefined;
    if (reset) day = undefined;
    const query = usageQuery(choice);
    const key = query === undefined ? "" : JSON.stringify(query);
    const cached = key !== "" && cachedReport?.key === key ? cachedReport.answer : undefined;
    const next: Dialog = {
      state: "report",
      tab,
      detail,
      ...(agent === undefined ? {} : { agent }),
      request: { state: "idle" },
    };
    dialog = next;
    if (!query) {
      settleMotion();
      settleAgentReveal();
      settleChartReveal();
      settleOverviewReveal();
      next.request = { state: "invalid" };
      update();
      return;
    }
    const label = question(choice);
    if (!sameTab) {
      settleAgentReveal();
      settleChartReveal();
      settleOverviewReveal();
      slideIn(direction(from, tab), 175);
    }
    // Returning from Limits shows the last report at once, then refreshes it without a jump.
    if (!hadReport && cached !== undefined) {
      next.request = { state: "ready", answer: cached };
      update();
      void quota.usage(query, scope.directory).then(
        (report) => {
          if (id !== asked || !active()) return;
          const answer = { report, label };
          cachedReport = { key, answer };
          next.request = { state: "ready", answer };
          update();
        },
        () => {
          // Keep the shown report when the silent refresh fails; a manual Refresh reports errors.
        },
      );
      return;
    }
    // Same-tab filters swap the report in place, like Limits sorting.
    // A different tab only keeps an exact-query cache, never another view's report.
    const carry = cached ?? (sameTab ? previousAnswer : undefined);
    next.request = {
      state: "loading",
      ...(carry === undefined ? {} : { previous: carry }),
    };
    update();
    void quota.usage(query, scope.directory).then(
      (report) => {
        if (id !== asked || !active()) return;
        const answer = { report, label };
        cachedReport = { key, answer };
        if (
          next.agent !== undefined &&
          !agentGroups(report, provider, agentSort).some((group) => group.agent === next.agent)
        )
          next.agent = undefined;
        next.request = { state: "ready", answer };
        if (sameTab) {
          if (tab === "agents") startAgentReveal(previousAnswer?.report);
          else if (tab === "overview") startOverviewReveal(previousAnswer?.report);
          else if (tab === "cost" || tab === "tokens") startChartReveal(previousAnswer?.report);
        } else if (carry === undefined && !reveal.active) revealReport(140, true);
        else if (carry !== undefined && !reveal.active) revealReport(150);
        update();
      },
      (error) => {
        if (id !== asked || !active()) return;
        settleMotion();
        settleAgentReveal();
        settleChartReveal();
        settleOverviewReveal();
        next.request = {
          state: "error",
          message: t("usage.error", { message: rpcErrorMessage(error) }),
        };
        update();
      },
    );
  }
  function filters(tab: ReportTab, invalid: boolean) {
    function change(patch: Partial<UsageChoice>) {
      if (dialog.state !== "report" || !active()) return;
      Object.assign(choice, patch);
      ask(tab);
    }
    const scopes: UsageScope[] = ["all", "session", "tree"];
    const nodes = [
      filterRow(
        t("view.scope"),
        scopes.map((scope) =>
          ui.pill({
            key: "scope." + scope,
            text: t("scope." + scope),
            pressed: choice.scope === scope,
            onPress: () => change({ scope }),
          }),
        ),
      ),
    ];
    if (choice.scope === "all") {
      nodes.push(
        filterRow(
          t("view.period"),
          WINDOW_RANGES.map((range) =>
            ui.pill({
              key: "range." + range,
              text: t("range." + range),
              pressed: choice.range === range,
              onPress: () => change({ range }),
            }),
          ),
        ),
      );
      if (choice.range === "between") {
        nodes.push(
          ui.row(
            { gap: 6, wrap: true, align: "center" },
            (["from", "to"] as const).flatMap((key) => [
              ui.text(t("range." + key), body),
              editors.field(
                "range." + key,
                t("range." + key),
                choice[key],
                (text) => {
                  if (choice[key] !== text && choice.scope === "all" && choice.range === "between")
                    change({ [key]: text });
                },
                invalid,
                "YYYY-MM-DD",
              ),
            ]),
          ),
        );
      }
    } else
      nodes.push(
        filterRow(t("view.period"), [
          ui.text(t("range.wholeSession"), { ...body, pt: 4, wrap: true }),
        ]),
      );
    return nodes;
  }
  function providers(
    options: [string, string][],
    pick: string | undefined,
    set: (next?: string) => void,
  ) {
    return filterRow(t("provider.filter"), [
      ui.pill({
        key: "providers.all",
        text: t("provider.all"),
        pressed: pick === undefined,
        onPress: () => set(),
      }),
      ...options.map(([key, name]) =>
        ui.pill({
          text: name,
          key: "filter." + key,
          pressed: pick === key,
          onPress: () => set(key),
        }),
      ),
    ]);
  }
  function content(screen: Screen, width: number, i18n: RuneServices["I18n"]): RuneNode[] {
    const current = dialog;
    if (current.state === "limits") {
      const list = screen.snapshot ? limitProviders(screen.snapshot) : [];
      const pick = list.some(([id]) => id === limitProvider) ? limitProvider : undefined;
      const view: LimitsView = {
        compact: limitCompact,
        pinned: limitPinned,
        collapsed: limitCollapsed,
        sort: limitSort,
        onPin(id) {
          if (limitPinned.has(id)) limitPinned.delete(id);
          else limitPinned.add(id);
          update();
        },
        onCollapse(id) {
          if (limitCollapsed.has(id)) limitCollapsed.delete(id);
          else limitCollapsed.add(id);
          update();
        },
      };
      const nodes: RuneNode[] = [];
      if (list.length > 1)
        nodes.push(
          providers(list, pick, (value) => {
            limitProvider = value;
            update();
          }),
        );
      const sorts: LimitSort[] = ["default", "remaining", "reset"];
      const controls = [
        ui.row({ gap: 4, wrap: true, align: "center", label: t("view.sort") }, [
          ui.text(t("view.sort"), { ...caption, w: 58 }),
          ...sorts.map((sort) =>
            ui.pill({
              key: "limits.sort." + sort,
              text: t("limits.sort." + sort),
              pressed: limitSort === sort,
              onPress: () => {
                limitSort = sort;
                update();
              },
            }),
          ),
        ]),
        ui.row({ gap: 4, align: "center", wrap: true, label: t("view.display") }, [
          ui.text(t("view.display"), { ...caption, ...(width < WIDE ? { w: 58 } : {}) }),
          ui.pill({
            key: "limits.compact",
            text: t("limits.compact"),
            pressed: limitCompact,
            onPress: () => {
              limitCompact = !limitCompact;
              update();
            },
          }),
        ]),
      ];
      const layout = { key: "limits.controls", w: "full", gap: 8 } as const;
      nodes.push(
        width >= WIDE
          ? ui.row({ ...layout, justify: "between", align: "center", wrap: true }, controls)
          : ui.col(layout, controls),
        ...limits(
          screen,
          width,
          i18n,
          pick,
          view,
          snapshotReveal.progress,
          snapshotReveal.fromSnapshot,
        ),
      );
      return nodes;
    }
    const { request, tab: reportTab, detail } = current;
    const nodes = filters(reportTab, request.state === "invalid");
    if (request.state === "invalid" || request.state === "error") {
      const error =
        request.state === "error"
          ? request.message
          : t(choice.scope === "all" ? "range.badDates" : "scope.needsSession");
      nodes.push(ui.text(error, { ...body, color: "status-danger-strong", wrap: true }));
    }
    const answer = visible(request);
    if (request.state === "loading" && !answer)
      nodes.push(
        ui.text(t("usage.loading") + " · " + question(choice), {
          ...body,
          color: "text-weak",
        }),
      );
    const reportNodes: RuneNode[] = [];
    if (answer) {
      const show = (next: Detail) => {
        if (dialog.state !== "report") return;
        const wasModel = dialog.detail.state === "model";
        const isModel = next.state === "model";
        const changed = JSON.stringify(dialog.detail) !== JSON.stringify(next);
        dialog.detail = next;
        dialog.agent = undefined;
        day = undefined;
        if (changed) slideIn(isModel && !wasModel ? 1 : wasModel && !isModel ? -1 : 0, 140);
        update();
      };
      const list = usageProviders(answer.report);
      const picked = list.some(([id]) => id === provider) ? provider : undefined;
      if (list.length) {
        const control = providers(list, picked, (value) => {
          provider = value;
          show({ state: "summary", by: "model" });
        });
        const providerWidth =
          62 +
          points(t("provider.all")) +
          20 +
          list.reduce((sum, [, name]) => sum + points(name) + 20, 0);
        if (reportTab === "overview" && width >= WIDE && providerWidth <= width - 530) {
          nodes[0] = ui.row({ key: "overview.filters", w: "full", gap: 12, align: "start" }, [
            ui.col({ grow: 1, shrink: true, minW: 0 }, [nodes[0]]),
            ui.col({ w: providerWidth }, [control]),
          ]);
        } else nodes.push(control);
      }
      if (reportTab === "cost" || reportTab === "tokens") {
        reportNodes.push(
          ...usage({
            report: answer.report,
            mode: reportTab,
            provider: picked,
            width: width - 44,
            day,
            detail,
            reveal: chartReveal.progress,
            fromReport: chartReveal.fromReport,
            show,
            selectDay(date) {
              day = date;
              update();
            },
          }),
        );
      } else if (reportTab === "overview") {
        reportNodes.push(
          ...overview({
            report: answer.report,
            snapshot: screen.snapshot,
            nowMs: Date.now(),
            provider: picked,
            width: width - 44,
            ...(screen.message === undefined ? {} : { message: screen.message }),
            error: screen.state === "error",
            reveal: overviewReveal.progress,
            fromReport: overviewReveal.fromReport,
            healthReveal: snapshotReveal.progress,
            healthFrom: snapshotReveal.fromSnapshot,
            retry: () => screen.refresh(),
            open: (target) => ask(target),
          }),
        );
      } else {
        reportNodes.push(
          ...agents({
            report: answer.report,
            provider: picked,
            mode: agentSort,
            sortBy(mode) {
              agentSort = mode;
              update();
            },
            width: width - 44,
            detail: current.agent,
            reveal: agentReveal.progress,
            fromReport: agentReveal.fromReport,
            showDetail(agent) {
              if (dialog.state !== "report") return;
              const changed = dialog.agent !== agent;
              dialog.agent = agent;
              if (changed) slideIn(agent === undefined ? -1 : 1, 130);
              update();
            },
          }),
        );
      }
      if (reportNodes.length)
        nodes.push(ui.col({ key: "view.report", w: "full", gap: 12 }, reportNodes));
    }
    return nodes;
  }
  function activeLocation(value: Tab): string {
    return value === "cost" || value === "tokens"
      ? t("view.usage") + " › " + t("view." + value)
      : t("view." + value);
  }
  function navigation(value: Tab, width: number) {
    const inUsage = value === "cost" || value === "tokens";
    const wide = width >= WIDE;
    const row = { gap: 4, wrap: true, align: "center" } as const;
    // A filled button marks the active tab; nested Usage metrics stay quieter.
    function destination(id: Tab | "usage", nested = false) {
      const metric = id === "cost" || id === "tokens";
      const text = t("view." + id);
      const active = id === "usage" ? inUsage : value === id;
      return ui.button({
        key: "view." + id,
        text,
        size: "small",
        variant: active ? (nested ? "neutral" : "primary") : "ghost",
        ...(metric ? { label: t("view.usageMetric") + ": " + text } : {}),
        pressed: active,
        onPress: () => {
          const target = id === "usage" ? usageMetric : id;
          if (target !== currentTab()) ask(target);
        },
      });
    }
    const metrics = (nested: boolean) =>
      ui.row({ ...row, key: "usage.metrics", label: t("view.usageMetric") }, [
        ui.text(t(wide ? "view.usage" : "view.metric"), { ...caption, px: 4 }),
        destination("cost", nested),
        destination("tokens", nested),
      ]);
    const first = [destination("overview"), destination("limits")];
    const agent = destination("agents");
    const layout = { key: "views", w: "full", gap: 6 } as const;
    const divider = () => ui.box({ w: 1, h: 18, fill: "border-weak" });
    if (wide)
      return ui.row({ ...row, ...layout, gap: 10 }, [
        ...first,
        divider(),
        metrics(false),
        divider(),
        agent,
      ]);
    const second = [destination("usage"), agent];
    return ui.col(layout, [
      ...(width < COMPACT
        ? [ui.row(row, first), ui.row(row, second)]
        : [ui.row(row, [...first, ...second])]),
      ...(inUsage ? [metrics(true)] : []),
    ]);
  }
  return {
    tab: currentTab,
    ask,
    dispose() {
      settleMotion();
      settleAgentReveal();
      settleChartReveal();
      settleOverviewReveal();
      settleSnapshotReveal();
    },
    version: () => editors.version(),
    render(screen: Screen, width: number, i18n: RuneServices["I18n"], settings: () => void) {
      const value = currentTab();
      const nextSnapshotKey = snapshotKey(screen.snapshot);
      if (nextSnapshotKey !== trackedSnapshotKey) {
        const prior = trackedSnapshot;
        trackedSnapshotKey = nextSnapshotKey;
        trackedSnapshot = screen.snapshot;
        if (screen.snapshot && prior && (value === "limits" || value === "overview"))
          startSnapshotReveal(prior);
        else settleSnapshotReveal();
      }
      const loading = dialog.state === "report" && dialog.request.state === "loading";
      const header = ui.row({ w: "full", gap: 8, wrap: true, align: "center" }, [
        ui.row({ gap: 6, align: "center", grow: 1, wrap: true }, [
          ui.text(t("view.title"), {
            size: 18,
            weight: "semibold",
            color: ink(screen.settings, "title"),
          }),
          ui.text("›", { ...body, color: "text-weak" }),
          ui.text(activeLocation(value), {
            key: "view.current",
            size: 18,
            weight: "semibold",
            color: "text-interactive",
          }),
        ]),
        ui.iconButton({
          key: "refresh",
          icon: "refresh",
          label: "Refresh",
          help: loading ? t("window.refreshing") : "Refresh",
          size: "small",
          variant: "ghost",
          disabled: screen.activity === "refreshing" || loading,
          onPress: () => {
            screen.refresh();
            if (value !== "limits") ask(value, false);
          },
        }),
        ui.button({ text: "Settings", size: "small", variant: "ghost", onPress: settings }),
      ]);
      return ui.col({ w: "full", h: "full", gap: 12, pad: 16 }, [
        ui.col({ w: "full", gap: 8 }, [
          header,
          navigation(value, width),
          ui.box({ w: "full", h: 1, fill: "border-weak" }),
        ]),
        ui.col({ w: "full", grow: 1, shrink: true, minH: 0, scrollY: true, gap: 12 }, [
          ui.col(
            {
              key: "view.body",
              w: "full",
              gap: 12,
              ...(reveal.opacity < 0.999 || Math.abs(reveal.x) > 0.001 || Math.abs(reveal.y) > 0.001
                ? {
                    opacity: reveal.opacity,
                    offset: { x: reveal.x, y: reveal.y },
                  }
                : {}),
            },
            content(screen, width, i18n),
          ),
        ]),
      ]);
    },
  };
}
export type QuotaDialog = ReturnType<typeof createDialog>;
