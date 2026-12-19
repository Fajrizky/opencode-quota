import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vite-plus/test";

const repo = new URL("../", import.meta.url);
const text = (path: string) => readFileSync(new URL(path, repo), "utf8");
const json = <T = unknown>(path: string): T => JSON.parse(text(path)) as T;

const pkg = json<{ exports: Record<string, unknown>; files: string[] }>("package.json");
const manifestText = text("gui-experimental/plugin.toml");
const en = json<Record<string, string>>("gui-experimental/locales/en.json");
const initSource = text("gui-experimental/init.js");
const settingsSource = text("gui-experimental/gui-settings.js");
const insightsSource = text("gui-experimental/gui-insights.js");
const healthSource = text("gui-experimental/gui-health.js");
const modelSource = text("gui-experimental/gui-model.js");

function tomlValue(key: string): string | undefined {
  const match = new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "mu").exec(manifestText);
  return match?.[1];
}

function loadCommonJs(source: string): Record<string, any> {
  const module = { exports: {} as Record<string, any> };
  runInNewContext(source, { module, exports: module.exports }, { filename: "gui-model.js" });
  return module.exports;
}

const model = loadCommonJs(modelSource);

function makeSnapshot(overrides: Record<string, unknown> = {}): Record<string, any> {
  const now = Date.now();
  return {
    version: 6,
    serverId: "server-1",
    revision: 1,
    generatedAtMs: now,
    providers: [
      {
        providerId: "anthropic",
        label: "Claude",
        checkedAtMs: now,
        rows: [
          {
            id: "anthropic.five_hour",
            providerId: "anthropic",
            label: "5h",
            type: "quota",
            method: "remote_api",
            authority: "provider_reported",
            window: "five_hour",
            prominence: "primary",
            percentRemaining: 65,
            resetsAt: new Date(now + 2 * 3600000).toISOString(),
            windowStartedAt: new Date(now - 3 * 3600000).toISOString(),
          },
          {
            id: "anthropic.weekly",
            providerId: "anthropic",
            label: "Weekly",
            type: "quota",
            method: "remote_api",
            authority: "provider_reported",
            window: "week",
            prominence: "primary",
            percentRemaining: 20,
            resetsAt: new Date(now + 4 * 86400000).toISOString(),
          },
        ],
      },
      {
        providerId: "openai",
        label: "OpenAI",
        checkedAtMs: now,
        rows: [
          {
            id: "openai.codex_credits",
            providerId: "openai",
            label: "Credits",
            type: "balance",
            method: "remote_api",
            authority: "provider_reported",
            prominence: "primary",
            amount: { decimal: "12.50", unit: { kind: "count", unit: "credit" } },
          },
        ],
        error: { code: "login_expired" },
      },
    ],
    currentModelProviderIds: ["anthropic"],
    sessionTokens: {
      input: 12300,
      cachedInput: 5000,
      output: 2100,
      models: [{ modelID: "claude-sonnet", input: 10, cacheRead: 190000, cacheWrite: 0 }],
    },
    settings: {
      values: { "toast.resetNotice": "all" },
      fromFile: ["toast.resetNotice"],
      providers: [],
      custom: [],
    },
    resetNotices: [
      {
        id: "n1",
        rowId: "anthropic.weekly",
        providerId: "anthropic",
        label: "Weekly",
        window: "week",
        percentRemaining: 100,
        atMs: now,
      },
    ],
    ...overrides,
  };
}

function makeReport(): Record<string, any> {
  return {
    range: "7d",
    totals: {
      costUsd: 1.5,
      sessions: 2,
      requests: 10,
      tokens: { processed: 1000, cachedInput: 100, uncachedInput: 500, output: 400 },
      tokensByType: { input: 400, cacheRead: 100, cacheWrite: 100, output: 400 },
      costByType: { input: 0.5, cacheRead: 0.1, cacheWrite: 0.2, output: 0.7 },
      cacheSavingsUsd: 0.3,
      unpricedTokens: 0,
      unpricedShare: 0,
    },
    providers: [
      {
        providerID: "anthropic",
        costUsd: 1.5,
        tokens: 1000,
        costShare: 1,
        tokenShare: 1,
        unpricedTokens: 0,
        sessions: 2,
        requests: 10,
      },
    ],
    models: [
      {
        providerID: "anthropic",
        modelID: "claude",
        costUsd: 1.5,
        tokens: 1000,
        costShare: 1,
        tokenShare: 1,
        unpricedTokens: 0,
        priced: true,
        costByType: { input: 0.5, cacheRead: 0.1, cacheWrite: 0.2, output: 0.7 },
        tokensByType: { input: 400, cacheRead: 100, cacheWrite: 100, output: 400 },
        days: [{ date: "2026-12-17", costUsd: 1.5, tokens: 1000, priced: true }],
      },
    ],
    days: [
      {
        date: "2026-12-17",
        costUsd: 1.5,
        tokens: 1000,
        costShare: 1,
        tokenShare: 1,
        unpricedTokens: 0,
      },
    ],
    providerNames: { anthropic: "Anthropic (Claude)" },
  };
}

describe("PsychoScript Desktop GUI package", () => {
  it("exports plugin.toml and ships every file the manifest names", () => {
    expect(pkg.exports["./gui-experimental"]).toBe("./gui-experimental/plugin.toml");
    expect(pkg.files).toContain("gui-experimental");
    expect(manifestText).toContain("#:schema");
    expect(tomlValue("id")).toMatch(/^[a-z][a-z0-9-]{0,63}$/u);
    expect(tomlValue("contract")).toMatch(/^\d+\.\d+$/u);
    expect(manifestText).toContain('entry = "init.js"');
    expect(manifestText).toContain('capabilities = ["server-write", "windows"]');
    expect(text("gui-experimental/init.js").length).toBeGreaterThan(0);
  });

  it("has a catalog entry for every literal t() key and every local require", () => {
    const keys = new Set<string>();
    const sources = [initSource, insightsSource, healthSource].join("\n");
    for (const match of sources.matchAll(/\bt\("([^"]+)"\s*[,)]/gu)) keys.add(match[1]);
    const missing = [...keys].filter((key) => !(key in en) && !(`${key}.one` in en));
    expect(missing).toEqual([]);
    for (const match of sources.matchAll(/require\("(\.[^"]+)"\)/gu)) {
      const file = match[1].replace(/^\.\//u, "");
      expect(text(`gui-experimental/${file}.js`).length).toBeGreaterThan(0);
    }
  });
});

describe("gui-model", () => {
  it("formats amounts, tokens and durations without Intl", () => {
    expect(model.formatTokens(950)).toBe("950");
    expect(model.formatTokens(12345)).toBe("12.3K");
    expect(model.formatTokens(8_000_000)).toBe("8.00M");
    expect(model.formatUsd(1234.5)).toBe("$1,234.50");
    expect(model.formatUsd(0.001)).toBe("<$0.01");
    expect(model.formatDuration(4.5 * 86400000, "smart", 1)).toBe("4.5d");
    expect(model.formatDuration(2 * 3600000 + 14 * 60000, "exact", 1)).toBe("2h 14m");
    expect(model.amountText({ decimal: "12.5", unit: { kind: "currency", code: "USD" } })).toBe(
      "$12.50",
    );
    expect(model.amountText({ decimal: "2", unit: { kind: "count", unit: "request" } })).toBe(
      "2 requests",
    );
    expect(
      model.rowValueText(
        {
          id: "openai.codex_credits",
          type: "balance",
          amount: { decimal: "12.345", unit: { kind: "count", unit: "credit" } },
        },
        "compact",
      ),
    ).toBe("12.35");
  });

  it("computes the panel, picked rows, status strip and tones from settings", () => {
    const snapshot = makeSnapshot();
    const settings = model.settingsOf(snapshot);
    const now = Date.now();
    const panel = model.panelView(snapshot, settings, now);
    expect(panel.session).toBe("12.3K (5.00K) in · 2.10K out");
    expect(panel.groups.map((group: any) => group.title)).toEqual(["Claude", "OpenAI"]);
    expect(panel.groups[0].rows.map((row: any) => row.value)).toEqual(["65%", "20%"]);
    const collapsed = model.pickedGroups(snapshot, settings, "collapsed", now);
    expect(model.pickedText(collapsed[0], "not checked")).toBe("Claude 20%");
    expect(collapsed[1].row.value).toBe("12.50");
    expect(model.pickedText(collapsed[1], "not checked")).toBe("OpenAI 12.50 (Sign in again)");
    const pick = model.currentModelPick(snapshot, settings, now);
    expect(pick?.providerId).toBe("anthropic");
    expect(model.groupTone(pick)).toBe("warning");
    expect(model.groupTone(collapsed[1])).toBe("danger");
    expect(model.statusStripShows(settings, { home: true, panelOnScreen: false })).toBe(false);
    expect(model.statusStripShows(settings, { home: false, panelOnScreen: true })).toBe(true);
    expect(model.composerPillShows(settings)).toBe(true);
  });

  it("honours hiding, ordering, custom names and current-model filtering", () => {
    const snapshot = makeSnapshot({
      providers: [
        ...makeSnapshot().providers,
        {
          providerId: "demo",
          label: "Demo",
          checkedAtMs: Date.now(),
          rows: [
            {
              id: "demo.month",
              providerId: "demo",
              label: "Monthly",
              type: "quota",
              method: "remote_api",
              authority: "provider_reported",
              window: "month",
              prominence: "primary",
              percentRemaining: 42,
            },
          ],
        },
      ],
    });
    const settings = model.settingsOf(snapshot);
    settings.collapsed.hidden = ["openai"];
    settings.collapsed.providerOrder = ["demo", "anthropic"];
    settings.sidebar.names = { "demo.month": "Plan" };
    settings.words.onlyCurrentModel = true;
    const groups = model.pickedGroups(snapshot, settings, "collapsed", Date.now());
    expect(groups.map((group: any) => group.providerId)).toEqual(["anthropic"]);
    settings.words.onlyCurrentModel = false;
    const ordered = model.pickedGroups(snapshot, settings, "collapsed", Date.now());
    expect(ordered.map((group: any) => group.providerId)).toEqual(["demo", "anthropic"]);
    const panel = model.panelView(snapshot, settings, Date.now());
    expect(panel.groups.flatMap((group: any) => group.rows.map((row: any) => row.name))).toContain(
      "Plan",
    );
  });

  it("computes pace, reset text and even-use marks", () => {
    const snapshot = makeSnapshot();
    const settings = model.settingsOf(snapshot);
    settings.sidebar.runsOut = true;
    const now = Date.now();
    const view = model.panelView(snapshot, settings, now);
    const row = view.groups[0].rows[0];
    expect(row.percent).toBe(65);
    expect(row.evenLeft).toBeGreaterThan(0);
    expect(row.reset).toMatch(/\d/);
    expect(row.pace).toBeUndefined();
    const pick = model.currentModelPick(snapshot, settings, now);
    expect(pick?.row?.pace?.words).toBe("runs out in 18h");
    expect(model.levelOf(19, { warningBelow: 50, lowBelow: 20 })).toBe("low");
    expect(model.levelOf(50, { warningBelow: 50, lowBelow: 20 })).toBe("good");
  });

  it("limits, reset notices and usage reports", () => {
    const snapshot = makeSnapshot();
    const display = model.displayOf(snapshot);
    const settings = model.settingsOf(snapshot);
    const cards = model.limitCards(snapshot, display, Date.now());
    expect(cards.map((card: any) => card.name)).toEqual(["Claude", "OpenAI"]);
    expect(cards[0].rows.map((row: any) => row.value)).toEqual(["65% left", "20% left"]);
    const notice = snapshot.resetNotices[0];
    expect(model.wantsResetNotice(settings, notice)).toBe(true);
    expect(model.resetMessage(notice, snapshot, settings, Date.now())).toContain(
      "Weekly quota reset: Claude Weekly is available again (100% left).",
    );
    const off = model.settingsOf(snapshot);
    off.toast.resetNotice = "off";
    expect(model.wantsResetNotice(off, notice)).toBe(false);

    const report = makeReport();
    const view = model.usageView(report, "cost", undefined, snapshot);
    expect(view.total).toBe(1.5);
    expect(view.providers[0].name).toBe("Anthropic (Claude)");
    const rows = model.breakdownRows(report, "cost", "model", undefined, snapshot);
    expect(rows[0].name).toBe("claude");
    expect(model.formatShare(rows[0].share)).toBe("100.0%");
    expect(
      model.usageQueryFor({ range: "between", scope: "all", from: "2026-02-01", to: "2026-01-01" }),
    ).toBeUndefined();
    expect(model.usageQueryFor({ range: "session", scope: "session", sessionID: "s1" })).toEqual({
      range: "session",
      sessionID: "s1",
      subagents: false,
    });
  });

  it("lays out status-strip detail and paging", () => {
    const grouped = model.stripLayout({
      widths: { full: [100, 120], bar: [80, 80], reset: [60, 60], numbers: [40, 40] },
      separator: 10,
      previous: 20,
      next: 30,
      room: 150,
      start: 0,
      detail: "auto",
    });
    expect(grouped).toEqual({ detail: "reset", start: 0, count: 2, hiddenAfter: 0 });
    const paged = model.stripLayout({
      widths: { full: [100, 120], bar: [80, 80], reset: [60, 60], numbers: [40, 40] },
      separator: 10,
      previous: 20,
      next: 30,
      room: 80,
      start: 0,
      detail: "auto",
    });
    expect(paged).toMatchObject({ detail: "numbers", start: 0, count: 1, hiddenAfter: 1 });
  });

  it("validates dates, describes toast lines and builds model detail", () => {
    expect(model.validCalendarDate("2024-02-29")).toBe(true);
    expect(model.validCalendarDate("2026-02-29")).toBe(false);
    expect(model.validCalendarDate("2026-02-30")).toBe(false);
    expect(model.validCalendarDate("2026-13-01")).toBe(false);
    expect(model.validCalendarDate("2026-00-10")).toBe(false);
    expect(
      model.usageQueryFor({
        range: "between",
        scope: "all",
        from: "2026-02-30",
        to: "2026-03-01",
      }),
    ).toBeUndefined();
    expect(
      model.usageQueryFor({
        range: "between",
        scope: "all",
        from: "2026-02-01",
        to: "2026-02-28",
      }),
    ).toEqual({ range: "between", from: "2026-02-01", to: "2026-02-28" });

    const snapshot = makeSnapshot();
    const settings = model.settingsOf(snapshot);
    const now = Date.now();
    expect(model.toastAnyLow(snapshot, settings)).toBe(true);
    const calm = model.settingsOf(
      makeSnapshot({
        settings: { values: { "colors.warningBelow": 10, "colors.lowBelow": 5 } },
        providers: [snapshot.providers[0]],
      }),
    );
    expect(model.toastAnyLow(snapshot, calm)).toBe(false);
    const lines = model.toastLines(snapshot, settings, now);
    expect(lines.some((line: string) => line.startsWith("Claude: 5h 65% left"))).toBe(true);
    expect(lines).toContain("OpenAI: Sign in again");
    expect(lines).toContain("Session: 12.3K (5.00K) in · 2.10K out");

    const failed = makeSnapshot({
      providers: [
        { ...snapshot.providers[0], rows: [], error: { code: "network" } },
        snapshot.providers[1],
      ],
      resetNotices: [],
    });
    expect(model.allProvidersFailed(snapshot)).toBe(false);
    expect(model.allProvidersFailed(failed)).toBe(true);
    expect(model.allProvidersFailed(makeSnapshot({ providers: [] }))).toBe(false);
    const failures = model.allFailLines(failed, now);
    expect(failures).toEqual(["Claude: Can't reach Claude", "OpenAI: Sign in again"]);

    const report = makeReport();
    const detail = model.modelDetail(report, "cost", "anthropic\nclaude", undefined, snapshot);
    expect(detail).toMatchObject({
      name: "claude",
      providerName: "Anthropic (Claude)",
      share: 1,
      priced: true,
      perMillionUsd: 1500,
    });
    expect(detail.cache).toMatchObject({ share: 100 / 600, text: "16%" });
    expect(detail.tokensByType.cacheRead).toBe(100);
    expect(model.modelDetail(report, "cost", "missing", undefined, snapshot)).toBeUndefined();
  });
});

describe("PsychoScript window half", () => {
  function harness(report = makeReport()) {
    const calls: Array<{ method: string; input: unknown; options: unknown }> = [];
    const toasts: Array<Record<string, unknown>> = [];
    const clipboard: string[] = [];
    const deferred: Array<() => void> = [];
    const spawned: Array<Promise<unknown>> = [];
    const contributions: Array<Record<string, any>> = [];
    const events = new Map<string, ReturnType<typeof signal>>();
    const signal = () => {
      let version = 0;
      const listeners: Array<(...args: any[]) => void> = [];
      return {
        Fire: (...args: unknown[]) => {
          version += 1;
          for (const listener of listeners.slice()) listener(...args);
        },
        Version: () => version,
        Connect: (callback: (...args: any[]) => void) => {
          listeners.push(callback);
          return { Disconnect: () => {} };
        },
        Once: () => ({ Disconnect: () => {} }),
        Wait: () => new Promise(() => {}),
      };
    };
    const editor = (initial: string) => {
      let value = initial;
      let version = 0;
      const changed = signal();
      const submitted = signal();
      const focusChanged = signal();
      const keyPressed = signal();
      const set = (next: string) => {
        const text = String(next);
        if (text === value) return;
        value = text;
        version += 1;
        changed.Fire(value);
      };
      return {
        Text: () => value,
        SetText: (next: string) => set(next),
        Version: () => version,
        Focus: () => {},
        Blur: () => {},
        SelectAll: () => {},
        Focused: () => false,
        Selection: () => ({ start: 0, stop: 0 }),
        SetSelection: () => {},
        Insert: (next: string) => set(value + next),
        Undo: () => {},
        Redo: () => {},
        Changed: changed,
        Submitted: submitted,
        FocusChanged: focusChanged,
        KeyPressed: keyPressed,
      };
    };
    const node = (kind: string, props: Record<string, unknown> = {}, children: unknown[] = []) => {
      if (props.grow !== undefined && typeof props.grow !== "number") {
        throw new TypeError(`${kind}.grow must be a number`);
      }
      return {
        kind,
        props,
        children: children
          .flat()
          .filter((child) => child !== null && child !== undefined && child !== false),
      };
    };
    const ui = {
      box: (props: Record<string, unknown>, children: unknown[]) => node("box", props, children),
      row: (props: Record<string, unknown>, children: unknown[]) => node("row", props, children),
      col: (props: Record<string, unknown>, children: unknown[]) => node("col", props, children),
      frame: (props: Record<string, unknown>, children: unknown[]) =>
        node("frame", props, children),
      spacer: (props: Record<string, unknown>) => node("spacer", props),
      divider: (props: Record<string, unknown>) => node("divider", props),
      text: (content: string | number, props: Record<string, unknown> = {}) =>
        node("text", { ...props, content: String(content) }),
      shimmer: (content: string | number, props: Record<string, unknown> = {}) =>
        node("shimmer", { ...props, content: String(content) }),
      metric: (props: Record<string, unknown>) => node("metric", { ...props, content: props.text }),
      button: (props: Record<string, unknown>) => node("button", props),
      switch: (props: Record<string, unknown>) => node("switch", props),
      select: (props: Record<string, unknown>) => node("select", props),
      field: (props: Record<string, unknown>) => node("field", props),
      settingsRow: (props: Record<string, unknown>, control: unknown) =>
        node("settingsRow", props, [control]),
      settingsList: (props: Record<string, unknown>, rows: unknown[]) =>
        node("settingsList", props, rows),
      icon: (name: string, props: Record<string, unknown> = {}) => node("icon", { ...props, name }),
      badge: (props: Record<string, unknown>) => node("badge", props),
      pill: (props: Record<string, unknown>) => node("pill", props),
      loader: (props: Record<string, unknown>) => node("loader", props),
      hex: (color: string) => color,
    };
    const translate = (key: string, args?: Record<string, any>): string => {
      let template = en[key];
      if (template === undefined && args && typeof args.count === "number") {
        template = en[`${key}${args.count === 1 ? ".one" : ".other"}`] ?? en[key];
      }
      if (template === undefined) return key;
      return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
        args && args[name] !== undefined ? String(args[name]) : "",
      );
    };
    const session = {
      id: "s1",
      serverId: "local",
      directory: "/tmp/project",
      title: "Test",
      busy: false,
      version: 1,
    };
    let windowsOpen = false;
    const windowsChanged = signal();
    const routedChanged = signal();
    let currentSnapshot: Record<string, any> | undefined;
    let refreshSnapshot: Record<string, any> | undefined;
    let dialogPromptResult: string | null = null;
    const schemaRules: Record<string, any> = {
      "sidebar.show": { kind: "boolean", default: true },
      "sidebar.sessionTokens": { kind: "boolean", default: true },
      "sidebar.runsOut": { kind: "boolean", default: true },
      "sidebar.hidden": { kind: "strings", default: [] },
      "sidebar.providerOrder": { kind: "strings", default: [] },
      "sidebar.rowOrder": { kind: "rowOrder", default: {} },
      "sidebar.names": { kind: "names", default: {} },
      "collapsed.show": { kind: "boolean", default: true },
      "collapsed.runsOut": { kind: "boolean", default: false },
      "collapsed.hidden": { kind: "strings", default: [] },
      "collapsed.providerOrder": { kind: "strings", default: [] },
      "collapsed.rowOrder": { kind: "rowOrder", default: {} },
      "collapsed.window": { kind: "window", default: {} },
      "statusLine.show": { kind: "boolean", default: true },
      "statusLine.composerPill": { kind: "boolean", default: true },
      "statusLine.detail": {
        kind: "choice",
        values: ["auto", "one", "full", "bar", "reset", "numbers"],
        default: "auto",
      },
      "statusLine.hidden": { kind: "strings", default: [] },
      "statusLine.providerOrder": { kind: "strings", default: [] },
      "statusLine.rowOrder": { kind: "rowOrder", default: {} },
      "statusLine.window": { kind: "window", default: {} },
      "toast.show": { kind: "boolean", default: true },
      "toast.afterReply": { kind: "choice", values: ["off", "always", "low"], default: "low" },
      "toast.afterQuestion": { kind: "boolean", default: false },
      "toast.afterCompaction": { kind: "boolean", default: true },
      "toast.whenAllFail": { kind: "boolean", default: true },
      "toast.resetNotice": { kind: "choice", values: ["off", "weekly", "all"], default: "off" },
      "toast.layout": { kind: "choice", values: ["grouped", "detailed"], default: "grouped" },
      "toast.seconds": { kind: "number", integer: true, min: 1, max: 120, default: 9 },
      "toast.sessionTokens": { kind: "boolean", default: true },
      "toast.runsOut": { kind: "boolean", default: true },
      "toast.hidden": { kind: "strings", default: [] },
      "toast.providerOrder": { kind: "strings", default: [] },
      "toast.rowOrder": { kind: "rowOrder", default: {} },
      "toast.names": { kind: "names", default: {} },
      "colors.warningBelow": { kind: "number", integer: true, min: 0, max: 100, default: 50 },
      "colors.lowBelow": { kind: "number", integer: true, min: 0, max: 100, default: 20 },
      "colors.good": { kind: "color", default: undefined },
      "colors.levelBy": { kind: "choice", values: ["left", "pace"], default: "left" },
      "layout.bar": { kind: "choice", values: ["blocks", "shades", "line"], default: "blocks" },
      "layout.separator": { kind: "separator", maxLength: 5, default: " · " },
      "words.percent": {
        kind: "choice",
        values: ["left", "remaining", "bare", "used"],
        default: "left",
      },
      "providers.off": { kind: "providers", default: [] },
      "providers.custom": { kind: "customProviders", default: [], fileOnly: true },
      "providers.anthropic.binaryPath": {
        kind: "path",
        allowCommand: true,
        default: "claude",
        fileOnly: true,
      },
      "system.exportFile": { kind: "boolean", default: false },
      "system.exportPath": { kind: "path", allowEmpty: true, default: "", fileOnly: true },
      version: { kind: "number", integer: true, min: 6, max: 6, default: 6 },
    };
    const services: Record<string, any> = {
      App: { ReducedMotion: () => false, ReducedMotionChanged: signal() },
      Server: {
        OnEvent: (prefix: string) => {
          let entry = events.get(prefix);
          if (!entry) {
            entry = signal();
            events.set(prefix, entry);
          }
          return entry;
        },
        RpcAsync: async (
          id: string,
          method: string,
          input: unknown,
          options: unknown,
        ): Promise<{ ok: boolean; status: number; json?: unknown }> => {
          calls.push({ method, input, options });
          if (id !== "slkiser.opencode-quota") return { ok: false, status: 404, json: {} };
          if (method === "snapshot") {
            return { ok: true, status: 200, json: { output: { snapshot: currentSnapshot } } };
          }
          if (method === "refresh") {
            return {
              ok: true,
              status: 200,
              json: { output: { snapshot: refreshSnapshot || currentSnapshot } },
            };
          }
          if (method === "usage") return { ok: true, status: 200, json: { output: { report } } };
          if (method === "settings") {
            return {
              ok: true,
              status: 200,
              json: {
                output: {
                  values: {
                    "sidebar.show": true,
                    "toast.show": true,
                    "toast.afterReply": "low",
                    "toast.resetNotice": "all",
                    "toast.seconds": 9,
                    "providers.off": [],
                  },
                  fromFile: ["toast.resetNotice"],
                  providers: [
                    { id: "anthropic", label: "Claude" },
                    { id: "openai", label: "OpenAI" },
                  ],
                  custom: [],
                },
              },
            };
          }
          if (method === "settingsSchema") {
            return {
              ok: true,
              status: 200,
              json: {
                output: {
                  rules: schemaRules,
                  path: "/tmp/project/opencode-quota/settings.jsonc",
                },
              },
            };
          }
          if (method === "saveSettings")
            return { ok: true, status: 200, json: { output: { ok: true, issues: [] } } };
          if (method === "noticeList")
            return {
              ok: true,
              status: 200,
              json: {
                output: {
                  notices: [{ id: "n1", message: "Heads up", url: "https://example.test/notice" }],
                },
              },
            };
          if (method === "status")
            return { ok: true, status: 200, json: { output: { text: "/quota_status report" } } };
          if (method === "downloadPrices")
            return { ok: true, status: 200, json: { output: { ok: true, message: "Updated" } } };
          return { ok: false, status: 400, json: { _tag: "RpcError", message: "bad" } };
        },
      },
      Sessions: {
        Routed: () => session,
        Get: (id: string) => (id === session.id ? session : null),
        List: () => [session],
        RoutedChanged: routedChanged,
        Changed: signal(),
      },
      Windows: {
        Open: () => {
          windowsOpen = true;
          windowsChanged.Fire("usage");
        },
        Close: () => {
          windowsOpen = false;
          windowsChanged.Fire("usage");
        },
        IsOpen: () => windowsOpen,
        Changed: windowsChanged,
      },
      Toast: {
        Show: (spec: Record<string, unknown>) => {
          toasts.push(spec);
          return { Dismiss: () => {}, Update: () => {} };
        },
        Success: (title: string, description?: string) => {
          toasts.push({ title, description, variant: "success" });
          return { Dismiss: () => {}, Update: () => {} };
        },
        Error: (title: string, description?: string) => {
          toasts.push({ title, description, variant: "error" });
          return { Dismiss: () => {}, Update: () => {} };
        },
      },
      Layout: { PanelState: () => "closed", OpenSettings: () => {} },
      System: {
        CopyText: (value: string) => clipboard.push(value),
        OpenExternal: () => {},
        Reveal: () => {},
      },
      Dialog: { PromptAsync: async () => dialogPromptResult },
      Store: {
        Value: (name: string, initial: unknown) => {
          let value = initial;
          let version = 0;
          const changed = signal();
          return {
            Get: () => value,
            Set: (next: unknown) => {
              value = next;
              version += 1;
              changed.Fire(next);
            },
            Version: () => version,
            Changed: changed,
          };
        },
      },
      I18n: {
        T: translate,
        Has: (key: string) => Object.prototype.hasOwnProperty.call(en, key),
      },
    };
    const ctx = {
      id: "slkiser-opencode-quota",
      half: "window",
      contract: "1.21",
      options: {},
      CreateSignal: signal,
      CreateEditor: editor,
      BindHotState: () => {},
      GetService: (name: string) => services[name],
      AddCommand: (spec: Record<string, any>) => {
        const entry = { type: "command", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      AddPanel: (spec: Record<string, any>) => {
        const entry = { type: "panel", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      AddTitlebarItem: (spec: Record<string, any>) => {
        const entry = { type: "titlebar", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      AddComposerPill: (spec: Record<string, any>) => {
        const entry = { type: "composer", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      AddSlot: (spec: Record<string, any>) => {
        const entry = { type: "slot", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      AddWindow: (spec: Record<string, any>) => {
        const entry = { type: "window", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      AddSettingsPage: (spec: Record<string, any>) => {
        const entry = { type: "settingsPage", ...spec };
        contributions.push(entry);
        return { Refresh: () => {}, Withdraw: () => {} };
      },
      Disposing: signal(),
    };
    const task = {
      spawn: (callback: () => unknown) => {
        const promise = Promise.resolve()
          .then(callback)
          .catch(() => undefined);
        spawned.push(promise);
        return { cancel: () => {} };
      },
      defer: (callback: () => void) => {
        deferred.push(callback);
        return { cancel: () => {} };
      },
      delay: () => ({ cancel: () => {} }),
      wait: () => new Promise(() => {}),
      cancel: () => {},
      signal: { aborted: false },
    };
    const loadGuiModule = (source: string, filename: string) => {
      const loaded = { exports: {} as Record<string, any> };
      runInNewContext(
        source,
        {
          module: loaded,
          exports: loaded.exports,
          task,
          console,
          require: (id: string) => {
            if (id === "@opencode/ui") return ui;
            if (id === "./gui-model") return model;
            throw new Error(`unexpected ${filename} require ${id}`);
          },
        },
        { filename },
      );
      return loaded.exports as Record<string, any>;
    };
    const settingsModule = loadGuiModule(settingsSource, "gui-settings.js");
    const insightsModule = loadGuiModule(insightsSource, "gui-insights.js");
    const healthModule = loadGuiModule(healthSource, "gui-health.js");
    const module = { exports: {} as Record<string, any> };
    runInNewContext(
      initSource,
      {
        module,
        exports: module.exports,
        require: (id: string) => {
          if (id === "@opencode/plugin")
            return {
              contract: "1.15",
              defineWindow: (setup: (context: any) => void) => ({ setup }),
            };
          if (id === "@opencode/ui") return ui;
          if (id === "./gui-model") return model;
          if (id === "./gui-settings") return settingsModule;
          if (id === "./gui-insights") return insightsModule;
          if (id === "./gui-health") return healthModule;
          throw new Error(`unexpected require ${id}`);
        },
        task,
        setInterval: () => 0,
        clearInterval: () => {},
        console,
      },
      { filename: "init.js" },
    );
    module.exports.setup(ctx);
    currentSnapshot = makeSnapshot();
    const view = {
      dark: true,
      reducedMotion: false,
      Memo: (_key: string, _version: unknown, build: () => unknown) => build(),
      Handler: (callback: unknown) => callback,
    };
    const settle = async () => {
      for (let index = 0; index < 8; index++) {
        while (deferred.length > 0) deferred.shift()?.();
        await Promise.race([
          Promise.allSettled(spawned.splice(0)),
          new Promise((resolve) => setImmediate(resolve)),
        ]);
        await new Promise((resolve) => setImmediate(resolve));
      }
    };
    const collectText = (input: unknown, out: string[] = []): string[] => {
      if (!input || typeof input === "string") return out;
      const current = input as {
        kind?: string;
        props?: Record<string, unknown>;
        children?: unknown[];
      };
      if (current.kind === "text" || current.kind === "shimmer" || current.kind === "metric")
        out.push(String(current.props?.content));
      for (const child of current.children ?? []) collectText(child, out);
      return out;
    };
    const findNodes = (
      input: unknown,
      predicate: (node: Record<string, any>) => boolean,
      out: Array<Record<string, any>> = [],
    ): Array<Record<string, any>> => {
      if (!input || typeof input === "string") return out;
      const current = input as Record<string, any>;
      if (predicate(current)) out.push(current);
      for (const child of current.children ?? []) findNodes(child, predicate, out);
      return out;
    };
    const find = (type: string) => contributions.find((entry) => entry.type === type);
    return {
      calls,
      clipboard,
      toasts,
      contributions,
      view,
      settle,
      collectText,
      findNodes,
      find,
      session,
      changeRouted: () => routedChanged.Fire(),
      fireEvent: (prefix: string, data: unknown, extra: Record<string, unknown> = {}) => {
        events.get(prefix)?.Fire({ type: prefix, data, serverId: "local", ...extra });
      },
      setSnapshot: (next: Record<string, any> | undefined) => {
        currentSnapshot = next;
      },
      setRefreshSnapshot: (next: Record<string, any> | undefined) => {
        refreshSnapshot = next;
      },
      setPromptResult: (next: string | null) => {
        dialogPromptResult = next;
      },
    };
  }

  async function dashboard(
    tab: "overview" | "limits" | "cost" | "tokens" | "agents",
    report = makeReport(),
    snapshot = makeSnapshot(),
  ) {
    const fixture = harness(report);
    fixture.setSnapshot(snapshot);
    fixture.find("panel")?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    await fixture.settle();
    fixture.find("command")?.run();
    await fixture.settle();
    const render = (width = 620) =>
      fixture.find("window")?.render(fixture.view, {
        id: "usage",
        title: "OpenCode Quota",
        focused: true,
        width,
        height: 720,
      });
    const keyed = (root: unknown, key: string) => {
      const node = fixture.findNodes(root, (candidate) => candidate.props.key === key)[0];
      expect(node, key).toBeDefined();
      return node;
    };
    if (tab !== "overview") {
      keyed(render(), `usage-view-${tab}`).props.onPress({});
      await fixture.settle();
    }
    return { ...fixture, render, keyed };
  }

  it("keeps overview navigation and motion preferences independent of usage requests", async () => {
    const { render, view, keyed, calls, findNodes, settle } = await dashboard("overview");
    const initial = render();
    for (const tab of ["overview", "limits", "cost", "tokens", "agents", "settings"]) {
      keyed(initial, `usage-view-${tab}`);
    }
    const before = calls.length;
    view.reducedMotion = true;
    const narrow = render(380);
    expect(
      findNodes(
        narrow,
        (n) =>
          n.props.layout ||
          n.props.loop ||
          n.props.animate ||
          (n.props.enter && n.props.enter !== "none") ||
          n.kind === "shimmer",
      ),
    ).toEqual([]);
    await settle();
    expect(calls).toHaveLength(before);
  });

  it("reveals changed views smoothly unless reduced motion is enabled", async () => {
    const { render, keyed, view, settle } = await dashboard("overview");
    view.reducedMotion = false;
    keyed(render(), "usage-view-limits").props.onPress({});
    const animated = keyed(render(), "usage-body-limits").props;
    expect(animated.opacity).toBeLessThan(1);
    expect(animated.offset.y).toBeGreaterThan(0);
    await settle();
    view.reducedMotion = true;
    keyed(render(), "usage-view-tokens").props.onPress({});
    await settle();
    const still = keyed(render(), "usage-body-tokens").props;
    expect(still.opacity).toBeUndefined();
    expect(still.offset).toBeUndefined();
    expect(still.enter).toBeUndefined();
    expect(still.layout).toBeUndefined();
  });

  it("only copies visible usage aggregates after an explicit action", async () => {
    const report = makeReport();
    report.sessionID = "private-session";
    const snapshot = makeSnapshot();
    snapshot.providers[0].rows[0].account = "private-account";
    snapshot.providers[1].error.detail = "private-detail";
    const { render, keyed, clipboard, settle } = await dashboard("cost", report, snapshot);
    expect(clipboard).toEqual([]);
    keyed(render(), "usage-copy").props.onPress({});
    await settle();
    expect(clipboard).toHaveLength(1);
    expect(clipboard[0]).toContain("$1.50");
    expect(clipboard[0]).not.toMatch(/private-|\/tmp\/project/);
  });

  it("keeps agent and model rankings scoped to the selected provider", async () => {
    const report = makeReport();
    report.agents = [
      {
        agent: "designer",
        role: "child",
        providerID: "anthropic",
        modelID: "claude",
        tokens: report.totals.tokens,
        requests: 10,
        costUsd: 1.5,
        unpricedTokens: 0,
      },
      {
        agent: "fixer",
        role: "parent",
        providerID: "openai",
        modelID: "gpt-5",
        tokens: report.totals.tokens,
        requests: 1,
        costUsd: 0.2,
        unpricedTokens: 0,
      },
    ];
    report.providers.push({ ...report.providers[0], providerID: "openai", costUsd: 0.2 });
    report.models.push({
      ...report.models[0],
      providerID: "openai",
      modelID: "gpt-5",
      costUsd: 0.2,
    });
    const { render, keyed, settle, findNodes } = await dashboard("agents", report);
    const press = async (key: string) => {
      keyed(render(), key).props.onPress({});
      await settle();
    };
    keyed(render(), "insights-rank-agent-designer");
    keyed(render(), "insights-rank-agent-fixer");
    await press("usage-provider-trigger");
    await press("filter-provider-anthropic");
    keyed(render(), "insights-rank-agent-designer");
    expect(findNodes(render(), (n) => n.props.key === "insights-rank-agent-fixer")).toHaveLength(0);
    await press("insights-model");
    keyed(render(), "insights-rank-model-anthropic/claude");
    expect(
      findNodes(render(), (n) => n.props.key === "insights-rank-model-openai/gpt-5"),
    ).toHaveLength(0);
  });

  it("forecasts only from current observations and respects retry backoff", async () => {
    const snap = makeSnapshot();
    const [provider, limited] = snap.providers;
    provider.okAtMs = Date.now() - 1000;
    limited.error = { code: "rate_limited", retryAtMs: Date.now() + 60000 };
    const { render, keyed, collectText, calls, settle } = await dashboard(
      "limits",
      undefined,
      snap,
    );
    const root = render();
    expect(collectText(root)).toContain(en["health.onTrack"]);
    expect(collectText(root).some((s) => s.startsWith(en["health.atRisk"]))).toBe(true);
    const disabled = keyed(root, "health-refresh-limits-card-openai");
    expect(disabled.props.disabled).toBe(true);
    disabled.props.onPress({});
    keyed(root, "health-refresh-limits-card-anthropic").props.onPress({});
    await settle();
    const refreshes = calls.filter((c) => c.method === "refresh");
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0].input).toMatchObject({ reason: "manual", providerIds: ["anthropic"] });
    provider.okAtMs = Date.now() - 60 * 60 * 1000;
    const stale = await dashboard("limits", undefined, snap);
    expect(stale.collectText(stale.render())).toContain(en["health.insufficient"]);
  });

  it("pins, sorts, folds and compacts without refreshing data", async () => {
    const { render, keyed, findNodes, calls, settle } = await dashboard("limits");
    const before = calls.length;
    for (const key of [
      "health-sort-reset",
      "health-pin-limits-card-openai",
      "health-density",
      "health-fold-limits-card-anthropic",
    ]) {
      keyed(render(), key).props.onPress({});
    }
    await settle();
    const root = render();
    const cards = findNodes(root, (n) => String(n.props.key).startsWith("limits-card-"));
    expect(cards[0].props.key).toBe("limits-card-openai");
    expect(
      findNodes(keyed(root, "limits-card-anthropic"), (n) => n.props.key === "limits-periods"),
    ).toHaveLength(0);
    expect(keyed(root, "health-density").props.text).toBe(en["health.detailed"]);
    expect(calls).toHaveLength(before);
  });

  it("compares local days only when the report covers yesterday", async () => {
    const report = makeReport();
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const local = (d: Date) =>
      [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0"),
      ].join("-");
    report.days = [
      { ...report.days[0], date: local(yesterday), tokens: 500 },
      { ...report.days[0], date: local(now), tokens: 1000 },
    ];
    report.sinceMs = yesterday.getTime();
    const full = await dashboard("overview", report);
    expect(full.collectText(full.render()).join(" ")).toContain("vs yesterday");
    report.range = "24h";
    const partial = await dashboard("overview", report);
    expect(partial.collectText(partial.render()).join(" ")).not.toContain("vs yesterday");
  });

  it.each(["cost", "tokens"] as const)(
    "reflows %s without requesting data on resize",
    async (tab) => {
      const { render, keyed, collectText, calls, settle } = await dashboard(tab);
      const wide = render();
      const summary = keyed(wide, "usage-summary");
      expect(summary.kind).toBe("row");
      expect(collectText(keyed(summary, "usage-total"))).toContain(
        tab === "cost" ? "$1.50" : model.formatTokens(1000),
      );
      keyed(keyed(summary, "usage-providers"), "usage-provider-anthropic");
      const metrics = keyed(wide, "usage-metrics");
      expect(metrics.kind).toBe("row");
      keyed(metrics, "usage-totals");
      keyed(metrics, "usage-types");
      const before = calls.length;
      const narrow = render(380);
      expect(keyed(narrow, "usage-summary").kind).toBe("col");
      expect(keyed(narrow, "usage-metrics").kind).toBe("col");
      await settle();
      expect(calls).toHaveLength(before);
    },
  );

  it("keeps the missing-price warning with the estimate and stacks long provider lists", async () => {
    const report = makeReport();
    const ids = ["anthropic", "openai", "google", "demo"];
    for (const field of ["providers", "models"]) {
      report[field] = ids.map((providerID) => ({
        ...report[field][0],
        providerID,
        unpricedTokens: 100,
      }));
    }
    const { render, keyed, collectText } = await dashboard("cost", report);
    const summary = keyed(render(), "usage-summary");
    expect(summary.kind).toBe("col");
    const providers = keyed(summary, "usage-providers");
    for (const id of ids) keyed(providers, `usage-provider-${id}`);
    expect(collectText(keyed(keyed(summary, "usage-total"), "usage-unpriced")).join(" ")).toContain(
      "10.0%",
    );
  });

  it("shows the empty range instead of a provider split", async () => {
    const report = { ...makeReport(), providers: [], models: [], days: [], totals: {} };
    const { render, collectText, findNodes } = await dashboard("cost", report);
    const root = render();
    expect(collectText(root)).toContain(en["usage.empty"]);
    expect(
      findNodes(root, (node) => node.props.key === "usage-summary" && node.kind === "row"),
    ).toHaveLength(0);
  });

  it.each(["left", "used"])("prioritizes lowest remaining quota in %s mode", async (mode) => {
    const snapshot = makeSnapshot();
    snapshot.settings.values["words.percent"] = mode;
    const { render, keyed, collectText, calls, settle } = await dashboard(
      "limits",
      undefined,
      snapshot,
    );
    const wide = render();
    const periods = keyed(keyed(wide, "limits-card-anthropic"), "limits-periods");
    expect(periods.kind).toBe("row");
    expect(collectText(keyed(periods, "limits-primary-anthropic.weekly"))).toContain(
      mode === "used" ? "80% used" : "20% left",
    );
    keyed(periods, "limits-secondary-anthropic.five_hour");
    expect(keyed(keyed(wide, "limits-card-openai"), "limits-periods").kind).toBe("col");
    const session = keyed(wide, "limits-session");
    for (const key of ["input", "cached", "output"]) keyed(session, `limits-session-${key}`);
    const before = calls.length;
    expect(keyed(keyed(render(380), "limits-card-anthropic"), "limits-periods").kind).toBe("col");
    await settle();
    expect(calls).toHaveLength(before);
  });

  it("registers all Desktop contributions and renders them with a live snapshot", async () => {
    const fixture = harness();
    expect(fixture.contributions.map((entry) => entry.type).sort()).toEqual(
      ["command", "composer", "panel", "settingsPage", "slot", "slot", "titlebar", "window"].sort(),
    );
    const panel = fixture.find("panel");
    expect(panel?.list).toBeUndefined();
    panel?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    await fixture.settle();
    const panelNode = panel?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    expect(fixture.collectText(panelNode)).toEqual(
      expect.arrayContaining(["Claude", "65%", "OpenAI", "Session"]),
    );
    expect(fixture.find("titlebar")?.show()).toMatchObject({
      icon: "warning",
      label: expect.stringContaining("Claude 20%"),
    });
    expect(
      fixture.find("composer")?.show({ sessionId: "s1", directory: "/tmp/project" }),
    ).toMatchObject({ icon: "status", tone: "warning" });
    const strip = fixture.contributions.find(
      (entry) => entry.type === "slot" && entry.at === "window.bottom",
    );
    expect(fixture.collectText(strip?.render(fixture.view, { width: 800 }))).toEqual(
      expect.arrayContaining(["Claude", "20%", "Credits 12.50 (Sign in again)"]),
    );
    expect(fixture.toasts[0]).toMatchObject({
      title: "Quota available",
      description: "Weekly quota reset: Claude Weekly is available again (100% left).",
    });
  });

  it("opens Overview, navigates to Limits and Cost, and saves settings", async () => {
    const fixture = harness();
    const panel = fixture.find("panel");
    panel?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    await fixture.settle();
    fixture.find("command")?.run();
    await fixture.settle();
    const windowSpec = fixture.find("window");
    const renderWindow = () =>
      windowSpec?.render(fixture.view, {
        id: "usage",
        title: "OpenCode Quota",
        focused: true,
        width: 620,
        height: 720,
      });
    const overview = renderWindow();
    const limits = fixture.findNodes(overview, (n) => n.props.key === "usage-view-limits")[0];
    limits.props.onPress({});
    await fixture.settle();
    let windowNode = renderWindow();
    expect(fixture.collectText(windowNode)).toEqual(
      expect.arrayContaining(["OpenCode Quota", "Claude", "65% left"]),
    );
    const cost = fixture
      .findNodes(windowNode, (node) => node.kind === "button" && node.props.text === "Cost")
      .at(0);
    cost?.props.onPress?.({});
    await fixture.settle();
    windowNode = windowSpec?.render(fixture.view, {
      id: "usage",
      title: "OpenCode Quota",
      focused: true,
      width: 620,
      height: 720,
    });
    expect(fixture.collectText(windowNode)).toEqual(expect.arrayContaining(["$1.50", "Totals"]));
    expect(fixture.calls.some((call) => call.method === "usage")).toBe(true);

    const settingsPage = fixture.find("settingsPage");
    settingsPage?.render(fixture.view, {});
    await fixture.settle();
    const settingsNode = settingsPage?.render(fixture.view, {});
    expect(fixture.collectText(settingsNode)).toEqual(
      expect.arrayContaining(["Where quota shows", "Show or hide each surface."]),
    );
    expect(
      fixture
        .findNodes(settingsNode, (node) => node.kind === "settingsRow")
        .map((node) => node.props.title),
    ).toContain("Quota side panel");
    expect(settingsPage?.entries?.length).toBeGreaterThan(0);
    const toggle = fixture.findNodes(settingsNode, (node) => node.kind === "switch").at(0);
    toggle?.props.onChange?.({ checked: false });
    const dirtyActions = settingsPage?.renderActions?.(fixture.view);
    expect(fixture.collectText(dirtyActions)).toEqual(expect.arrayContaining(["1 unsaved change"]));
    const save = fixture
      .findNodes(dirtyActions, (node) => node.kind === "button" && node.props.text === "Save")
      .at(0);
    expect(save?.props.disabled).toBe(false);
    save?.props.onPress?.({});
    await fixture.settle();
    expect(fixture.calls.find((call) => call.method === "saveSettings")?.input).toEqual({
      patch: { sidebar: { show: false } },
    });
    const savedActions = settingsPage?.renderActions?.(fixture.view);
    expect(fixture.collectText(savedActions)).toEqual(expect.arrayContaining(["Saved"]));
  });

  it("renders the full settings page, saves tree edits and runs plugin checks", async () => {
    const fixture = harness();
    const panel = fixture.find("panel");
    panel?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    await fixture.settle();
    const settingsPage = fixture.find("settingsPage");
    const renderSettings = async (props: Record<string, unknown> = {}) => {
      settingsPage?.render(fixture.view, props);
      await fixture.settle();
      return settingsPage?.render(fixture.view, props);
    };
    let settingsNode = await renderSettings();
    const pressKey = async (key: string) => {
      const button = fixture
        .findNodes(settingsNode, (node) => node.kind === "button" && node.props.key === key)
        .at(0);
      expect(button).toBeTruthy();
      button?.props.onPress?.({});
      settingsNode = await renderSettings();
    };
    const selectSection = async (id: string) => {
      await pressKey("settings-section-toggle");
      await pressKey(`nav-${id}`);
    };
    expect(
      fixture.findNodes(settingsNode, (node) => node.props.key === "nav-providers"),
    ).toHaveLength(0);
    await pressKey("settings-section-toggle");
    const nav = fixture
      .findNodes(settingsNode, (node) => node.kind === "button")
      .map((node) => node.props.text);
    expect(nav).toEqual(
      expect.arrayContaining([
        "Where quota shows",
        "Side panel",
        "Toasts",
        "Providers",
        "Checking and prices",
        "Plugin",
        "Set in the file only",
        "Kept by OpenCode",
      ]),
    );
    expect(settingsPage?.entries?.length).toBeGreaterThan(10);
    expect(
      settingsPage?.entries?.some(
        (entry: any) =>
          entry.id === "quota-setting-sidebar.show" && entry.title === "Quota side panel",
      ),
    ).toBe(true);

    const actionButton = (text: string) => {
      const actions = settingsPage?.renderActions?.(fixture.view);
      return fixture
        .findNodes(actions, (node) => node.kind === "button" && node.props.text === text)
        .at(0);
    };

    await pressKey("nav-providers");
    expect(
      fixture
        .findNodes(settingsNode, (node) => node.kind === "settingsRow")
        .map((node) => node.props.title),
    ).toEqual(expect.arrayContaining(["Claude", "OpenAI"]));
    const providerSwitch = fixture
      .findNodes(
        settingsNode,
        (node) => node.kind === "switch" && node.props.key === "switch-anthropic",
      )
      .at(0);
    providerSwitch?.props.onChange?.({ checked: false });
    expect(fixture.collectText(settingsPage?.renderActions?.(fixture.view))).toContain(
      "1 unsaved change",
    );
    actionButton("Discard")?.props.onPress?.({});
    expect(fixture.collectText(settingsPage?.renderActions?.(fixture.view))).toContain(
      "No changes",
    );
    const providerSwitchAgain = fixture
      .findNodes(
        settingsNode,
        (node) => node.kind === "switch" && node.props.key === "switch-anthropic",
      )
      .at(0);
    providerSwitchAgain?.props.onChange?.({ checked: false });
    actionButton("Save")?.props.onPress?.({});
    await fixture.settle();
    settingsNode = settingsPage?.render(fixture.view, {});
    expect(fixture.calls.filter((call) => call.method === "saveSettings").at(-1)?.input).toEqual({
      patch: { providers: { off: ["anthropic"] } },
    });

    await selectSection("sidebar");
    const treeText = fixture.collectText(settingsNode);
    expect(treeText).toEqual(expect.arrayContaining(["Claude", "OpenAI", "Weekly", "Credits"]));
    const hideRow = fixture
      .findNodes(
        settingsNode,
        (node) => node.kind === "switch" && node.props.key === "r-show-sidebar-anthropic.weekly",
      )
      .at(0);
    hideRow?.props.onChange?.({ checked: false });
    fixture.setPromptResult("Plan");
    await pressKey("r-rename-sidebar-anthropic.weekly");
    expect(fixture.collectText(settingsPage?.renderActions?.(fixture.view))).toContain(
      "2 unsaved changes",
    );
    actionButton("Save")?.props.onPress?.({});
    await fixture.settle();
    expect(fixture.calls.filter((call) => call.method === "saveSettings").at(-1)?.input).toEqual({
      patch: {
        sidebar: {
          hidden: ["anthropic.weekly"],
          names: { "anthropic.weekly": "Plan" },
        },
      },
    });

    await selectSection("checking");
    const prices = fixture
      .findNodes(
        settingsNode,
        (node) => node.kind === "button" && node.props.text === "Download latest prices",
      )
      .at(0);
    prices?.props.onPress?.({});
    await fixture.settle();
    expect(fixture.calls.some((call) => call.method === "downloadPrices")).toBe(true);
    expect(fixture.toasts.some((toast) => toast.title === "Download latest prices")).toBe(true);

    await selectSection("plugin");
    const pluginText = fixture.collectText(settingsNode);
    expect(pluginText).toContain("/quota_status report");
    expect(
      fixture
        .findNodes(settingsNode, (node) => node.kind === "settingsRow")
        .map((node) => node.props.title),
    ).toEqual(expect.arrayContaining(["Heads up"]));
    const instant = fixture
      .findNodes(
        settingsNode,
        (node) => node.kind === "switch" && node.props.key === "system.exportFile-switch",
      )
      .at(0);
    instant?.props.onChange?.({ checked: true });
    await fixture.settle();
    expect(fixture.calls.filter((call) => call.method === "saveSettings").at(-1)?.input).toEqual({
      patch: { system: { exportFile: true } },
    });
    expect(fixture.calls.some((call) => call.method === "status")).toBe(true);
    expect(fixture.calls.some((call) => call.method === "noticeList")).toBe(true);
  });

  it("opens the usage filters, updates scope/range and edits dates in the calendar", async () => {
    const fixture = harness();
    const panel = fixture.find("panel");
    panel?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    await fixture.settle();
    fixture.find("command")?.run();
    await fixture.settle();
    const windowSpec = fixture.find("window");
    const renderWindow = () =>
      windowSpec?.render(fixture.view, {
        id: "usage",
        title: "OpenCode Quota",
        focused: true,
        width: 620,
        height: 720,
      });
    let node = renderWindow();
    const press = async (key: string) => {
      const button = fixture
        .findNodes(node, (candidate) => candidate.kind === "button" && candidate.props.key === key)
        .at(0);
      expect(button).toBeTruthy();
      button?.props.onPress?.({});
      await fixture.settle();
      node = renderWindow();
    };
    const keysMatching = (pattern: RegExp) =>
      fixture
        .findNodes(node, (candidate) => pattern.test(candidate.props.key))
        .map((candidate) => candidate.props.key);
    await press("usage-view-limits");
    expect(keysMatching(/^usage-.*-trigger$/)).toEqual(["usage-provider-trigger"]);
    await press("usage-view-cost");
    expect(fixture.calls.filter((call) => call.method === "usage").at(-1)?.input).toEqual({
      range: "7d",
    });

    await press("usage-scope-trigger");
    expect(
      fixture
        .findNodes(node, (candidate) => candidate.kind === "button")
        .map((candidate) => candidate.props.key),
    ).toEqual(expect.arrayContaining(["filter-scope-session", "filter-scope-tree"]));
    expect(fixture.collectText(node)).toContain("$1.50");
    const switching = press("filter-scope-session");
    expect(fixture.collectText(renderWindow())).not.toContain("$1.50");
    await switching;
    expect(fixture.calls.filter((call) => call.method === "usage").at(-1)?.input).toEqual({
      range: "session",
      sessionID: "s1",
      subagents: false,
    });
    expect(fixture.collectText(node).some((entry) => entry.includes("This session"))).toBe(true);

    await press("usage-scope-trigger");
    await press("filter-scope-all");
    await press("usage-range-trigger");
    await press("filter-range-between");
    const betweenCall = fixture.calls.filter((call) => call.method === "usage").at(-1)
      ?.input as any;
    expect(betweenCall).toMatchObject({ range: "between" });
    expect(typeof betweenCall.from).toBe("string");
    expect(typeof betweenCall.to).toBe("string");

    await press("usage-provider-trigger");
    expect(
      fixture
        .findNodes(node, (candidate) => candidate.kind === "button")
        .map((candidate) => candidate.props.key),
    ).toEqual(expect.arrayContaining(["filter-provider-all", "filter-provider-anthropic"]));
    await press("filter-provider-anthropic");
    expect(
      fixture
        .findNodes(
          node,
          (candidate) =>
            candidate.kind === "button" && candidate.props.key === "usage-provider-trigger",
        )
        .at(0)?.props.text,
    ).toBe("Anthropic (Claude) ▾");

    const pad = (value: number) => String(value).padStart(2, "0");
    const monthOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
    const now = new Date();
    const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonthText = monthOf(prevMonth);
    const monthLabel = () =>
      fixture.findNodes(node, (candidate) => candidate.props.key === "date-month").at(0)?.props
        .content;
    const beforePicker = fixture.calls.filter((call) => call.method === "usage").length;
    await press("usage-from");
    expect(fixture.calls.filter((call) => call.method === "usage")).toHaveLength(beforePicker);
    expect(keysMatching(/^date-weekday-/)).toEqual(
      Array.from({ length: 7 }, (_, i) => `date-weekday-${i}`),
    );
    const displayMonth = (date: Date) =>
      date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const currentLabel = displayMonth(now);
    expect(monthLabel()).toBe(currentLabel);
    await press("date-prev");
    expect(fixture.calls.filter((call) => call.method === "usage")).toHaveLength(beforePicker);
    expect(monthLabel()).toBe(displayMonth(prevMonth));
    expect(keysMatching(/^date-day-\d+$/)).toEqual(
      Array.from(
        { length: new Date(now.getFullYear(), now.getMonth(), 0).getDate() },
        (_, i) => `date-day-${i + 1}`,
      ),
    );
    await press("date-day-15");
    const editedInput = fixture.calls.filter((call) => call.method === "usage").at(-1)
      ?.input as any;
    expect(editedInput?.from).toBe(`${prevMonthText}-15`);
    expect(fixture.collectText(node).some((text) => text.includes("Pick two dates"))).toBe(false);

    const beforeInvalid = fixture.calls.filter((call) => call.method === "usage").length;
    await press("usage-to");
    await press("date-prev");
    await press("date-day-1");
    expect(fixture.collectText(node)).toEqual(
      expect.arrayContaining(["Pick two dates, the first on or before the second."]),
    );
    expect(fixture.calls.filter((call) => call.method === "usage")).toHaveLength(beforeInvalid);
    await press("usage-to");
    const currentMonthText = monthOf(now);
    if (monthLabel() !== currentLabel) await press("date-next");
    expect(monthLabel()).toBe(currentLabel);
    await press("date-day-20");
    expect((fixture.calls.filter((call) => call.method === "usage").at(-1)?.input as any)?.to).toBe(
      `${currentMonthText}-20`,
    );
  });

  it("shows turn, all-fail, question and compaction toasts once per state", async () => {
    const fixture = harness();
    const panel = fixture.find("panel");
    panel?.render(fixture.view, {
      sessionId: "s1",
      directory: "/tmp/project",
      active: true,
      width: 320,
      height: 600,
    });
    await fixture.settle();
    fixture.toasts.length = 0;

    fixture.fireEvent("session.execution.succeeded", { sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts.at(-1)).toMatchObject({ title: "Quota", variant: "default" });
    expect(String(fixture.toasts.at(-1)?.description)).toContain("Claude: 5h 65% left");
    expect(
      fixture.calls.some(
        (call) =>
          call.method === "refresh" &&
          (call.input as any)?.reason === "turn" &&
          (call.input as any)?.sessionID === "s1",
      ),
    ).toBe(true);

    const base = makeSnapshot();
    const allFail = makeSnapshot({
      settings: {
        values: { "toast.afterReply": "off", "toast.whenAllFail": true, "toast.seconds": 9 },
      },
      providers: [
        { ...base.providers[0], rows: [], error: { code: "network" } },
        base.providers[1],
      ],
      resetNotices: [],
    });
    fixture.setSnapshot(allFail);
    fixture.setRefreshSnapshot(allFail);
    fixture.toasts.length = 0;
    fixture.fireEvent("session.execution.succeeded", { sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts).toHaveLength(1);
    expect(fixture.toasts[0]).toMatchObject({ title: "Quota", variant: "error" });
    expect(String(fixture.toasts[0].description)).toEqual(
      "Claude: Can't reach Claude\nOpenAI: Sign in again",
    );
    fixture.fireEvent("session.execution.succeeded", { sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts).toHaveLength(1);

    const healthy = makeSnapshot({
      settings: {
        values: { "toast.afterReply": "off", "toast.whenAllFail": true, "toast.seconds": 9 },
      },
      resetNotices: [],
    });
    fixture.setSnapshot(healthy);
    fixture.setRefreshSnapshot(healthy);
    fixture.fireEvent("session.execution.succeeded", { sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts).toHaveLength(1);
    fixture.setSnapshot(allFail);
    fixture.setRefreshSnapshot(allFail);
    fixture.fireEvent("session.execution.succeeded", { sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts).toHaveLength(2);

    const questions = makeSnapshot({
      settings: {
        values: { "toast.afterReply": "off", "toast.afterQuestion": true, "toast.seconds": 9 },
      },
      resetNotices: [],
    });
    fixture.setSnapshot(questions);
    fixture.setRefreshSnapshot(questions);
    fixture.toasts.length = 0;
    fixture.fireEvent("session.tool.input.started", { id: "q1", name: "question" });
    fixture.fireEvent("session.tool.success", { id: "q1", sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts).toHaveLength(1);
    expect(fixture.toasts[0]).toMatchObject({ title: "Quota", variant: "default" });

    const compact = makeSnapshot({
      settings: {
        values: { "toast.afterReply": "off", "toast.afterCompaction": true, "toast.seconds": 9 },
      },
      resetNotices: [],
    });
    fixture.setSnapshot(compact);
    fixture.setRefreshSnapshot(compact);
    fixture.toasts.length = 0;
    fixture.fireEvent("session.compaction.ended", { sessionID: "s1" });
    await fixture.settle();
    expect(fixture.toasts).toHaveLength(1);
    expect(fixture.toasts[0]).toMatchObject({ title: "Quota", variant: "default" });
  });
});
