// Full schema-driven Settings › Quota page for the PsychoScript Desktop GUI.
//
// Mirrors the legacy Desktop Settings page: every display section, presets, the per-surface
// show/hide/order/rename/window tree, providers (built-in and custom switches), checking and
// price download, the setup check and notices, the file-only keys, and the OpenCode-owned rows.
// CommonJS module, no host imports beyond `@opencode/ui` and `./gui-model`.

"use strict";

const ui = require("@opencode/ui");
const model = require("./gui-model");

const THEME_COLOR_NAMES = ["text", "muted", "accent", "green", "yellow", "red", "blue", "bar"];
const MINUTE_MS = 60000;
const COLOR_ROLES = [
  "good",
  "warning",
  "low",
  "empty",
  "title",
  "provider",
  "account",
  "label",
  "percent",
  "reset",
  "value",
  "error",
  "statusName",
  "separator",
  "arrows",
];
const LEVEL_COLORS = { "colors.good": true, "colors.warning": true, "colors.low": true };
const PROVIDER_KEYS = {
  cursor: [
    "providers.cursor.plan",
    "providers.cursor.includedApiUsd",
    "providers.cursor.billingCycleStartDay",
  ],
  opencode: ["providers.opencode.monthlyLimitUsd"],
  openai: ["providers.openai.codexCliSource"],
};
const TUI_ONLY = {
  "statusLine.width": true,
  "layout.bar": true,
  "layout.barWidth": true,
  "layout.indent": true,
  "layout.labelWidth": true,
};
const SUBHEADINGS = {
  "colors.good": "settings.sub.bars",
  "colors.title": "settings.sub.names",
  "colors.percent": "settings.sub.numbers",
  "colors.statusName": "settings.sub.strip",
};
const SUGGESTED = {
  "providers.checking.minIntervalMs": [1, 2, 5, 10, 15, 30].map(function (count) {
    return count * MINUTE_MS;
  }),
  "providers.checking.requestTimeoutMs": [null, 5000, 8000, 12000, 20000, 30000],
};

function colorKeys(roles) {
  var out = [];
  for (var i = 0; i < roles.length; i++) out.push("colors." + roles[i]);
  return out;
}

function layoutChoice(barWidth, indent, labelWidth, providerGap) {
  return {
    "layout.barWidth": barWidth,
    "layout.indent": indent,
    "layout.labelWidth": labelWidth,
    "layout.providerGap": providerGap,
  };
}

function toastChoice(afterReply, afterQuestion, afterCompaction, resetNotice) {
  return {
    "toast.afterReply": afterReply,
    "toast.afterQuestion": afterQuestion,
    "toast.afterCompaction": afterCompaction,
    "toast.whenAllFail": true,
    "toast.resetNotice": resetNotice,
  };
}

function colorChoice(changes) {
  var out = {};
  for (var i = 0; i < COLOR_ROLES.length; i++)
    out["colors." + COLOR_ROLES[i]] = changes[COLOR_ROLES[i]];
  return out;
}

const PRESET_CHOICES = {
  layout: {
    compact: layoutChoice(6, 1, 6, 0),
    normal: layoutChoice("fill", 1, 8, 1),
    large: layoutChoice("fill", 2, 8, 2),
  },
  toast: {
    "only failures": toastChoice("off", false, false, "off"),
    quiet: toastChoice("off", false, true, "off"),
    normal: toastChoice("low", false, true, "off"),
    "every reply": toastChoice("always", true, true, "all"),
  },
  colors: {
    "theme colors": colorChoice({}),
    grey: colorChoice({
      good: "muted",
      warning: "muted",
      provider: "muted",
      label: "muted",
      arrows: "muted",
    }),
  },
  words: {
    normal: { "words.percent": "left", "words.reset": "smart", "words.rowNames": "short" },
    short: { "words.percent": "bare", "words.reset": "compact", "words.rowNames": "short" },
    "spelled out": {
      "words.percent": "remaining",
      "words.reset": "exact",
      "words.rowNames": "full",
    },
  },
};

const SECTIONS = [
  {
    id: "places",
    title: "section.places",
    description: "section.places.description",
    keys: ["sidebar.show", "collapsed.show", "statusLine.show", "toast.show"],
  },
  {
    id: "sidebar",
    title: "section.sidebar",
    description: "section.sidebar.description",
    keys: ["sidebar.sessionTokens", "sidebar.runsOut"],
    editor: "sidebar",
  },
  {
    id: "collapsed",
    title: "section.collapsed",
    description: "section.collapsed.description",
    keys: ["collapsed.runsOut"],
    editor: "collapsed",
  },
  {
    id: "statusLine",
    title: "section.statusLine",
    description: "section.statusLine.description",
    keys: [
      "statusLine.withSidePanel",
      "statusLine.composerPill",
      "statusLine.home",
      "statusLine.detail",
      "statusLine.runsOut",
      "statusLine.width",
      "statusLine.autoScrollSeconds",
    ],
    editor: "statusLine",
  },
  {
    id: "toast",
    title: "section.toast",
    description: "section.toast.description",
    preset: "toast",
    keys: [
      "toast.afterReply",
      "toast.afterQuestion",
      "toast.afterCompaction",
      "toast.whenAllFail",
      "toast.resetNotice",
      "toast.layout",
      "toast.seconds",
      "toast.sessionTokens",
      "toast.runsOut",
    ],
    editor: "toast",
  },
  {
    id: "colors",
    title: "section.colors",
    description: "section.colors.description",
    preset: "colors",
    keys: colorKeys(["good", "warning", "low", "empty"]).concat(
      ["colors.levelBy", "colors.warningBelow", "colors.lowBelow"],
      colorKeys(["title", "provider", "account", "label", "percent", "reset", "value"]),
      colorKeys(["error", "statusName", "separator", "arrows"]),
    ),
  },
  {
    id: "layout",
    title: "section.layout",
    description: "section.layout.description",
    preset: "layout",
    keys: [
      "layout.bar",
      "layout.barWidth",
      "layout.evenUse",
      "layout.indent",
      "layout.labelWidth",
      "layout.providerGap",
      "layout.separator",
    ],
  },
  {
    id: "words",
    title: "section.words",
    description: "section.words.description",
    preset: "words",
    keys: [
      "words.percent",
      "words.reset",
      "words.resetDecimals",
      "words.rowNames",
      "words.detail",
      "words.onlyCurrentModel",
      "words.sessionTokens",
    ],
  },
  {
    id: "providers",
    title: "section.providers",
    description: "section.providers.description",
    keys: [
      "providers.off",
      "providers.cursor.plan",
      "providers.cursor.includedApiUsd",
      "providers.cursor.billingCycleStartDay",
      "providers.opencode.monthlyLimitUsd",
      "providers.openai.codexCliSource",
    ],
  },
  {
    id: "checking",
    title: "section.checking",
    description: "section.checking.description",
    keys: [
      "providers.checking.minIntervalMs",
      "providers.checking.requestTimeoutMs",
      "providers.checking.waitForQuotaReset",
      "providers.pricing.source",
      "providers.pricing.autoRefreshDays",
      "providers.pricing.refreshConnectedProviders",
    ],
  },
  {
    id: "plugin",
    title: "section.plugin",
    description: "section.plugin.description",
    keys: ["system.oldCommands", "system.exportFile", "system.telemetry"],
    instant: true,
  },
  {
    id: "file",
    title: "section.file",
    description: "section.file.description",
    keys: [],
  },
  {
    id: "opencode",
    title: "section.opencode",
    description: "section.opencode.description",
    keys: [],
  },
];

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function isTicked(off, id) {
  return !(Array.isArray(off) && off.indexOf(id) >= 0);
}

function withTick(off, id, checked) {
  var list = Array.isArray(off)
    ? off.filter(function (item) {
        return item !== id;
      })
    : [];
  if (!checked) list.push(id);
  return list;
}

function typedNumber(rule, text) {
  var trimmed = String(text).trim().replace(/^\$/u, "");
  if (!trimmed) return rule.nullable ? null : undefined;
  var value = Number(trimmed);
  var valid =
    Number.isFinite(value) &&
    (!rule.integer || Math.floor(value) === value) &&
    (rule.min === undefined || value >= rule.min) &&
    (rule.above === undefined || value > rule.above) &&
    (rule.max === undefined || value <= rule.max);
  return valid ? value : undefined;
}

function rangeWords(t, rule) {
  if (rule.min !== undefined && rule.max !== undefined) {
    return t("settings.range.between", { min: rule.min, max: rule.max });
  }
  if (rule.above !== undefined) return t("settings.range.above", { min: rule.above });
  if (rule.min !== undefined) return t("settings.range.atLeast", { min: rule.min });
  return "";
}

function suggestedWords(t, key, value) {
  if (value === null) return t("option." + key + ".unset");
  if (key === "providers.checking.minIntervalMs") {
    return t("option.minutes", { count: value / MINUTE_MS });
  }
  return t("option.seconds", { count: value / 1000 });
}

function optionLabel(t, key, value) {
  if (SUGGESTED[key]) {
    if (typeof value === "number" || value === null) return suggestedWords(t, key, value);
  }
  var wordKey = "option." + key + "." + String(value);
  if (t.has(wordKey)) return t.text(wordKey);
  var choiceKey = "choice." + key + "." + String(value);
  if (t.has(choiceKey)) return t.text(choiceKey);
  return String(value);
}

function colorOptions(t, key) {
  var out = [{ value: "__theme__", label: t("option.color.theme") }];
  for (var i = 0; i < THEME_COLOR_NAMES.length; i++) {
    var name = THEME_COLOR_NAMES[i];
    if (name === "bar" && LEVEL_COLORS[key]) continue;
    out.push({ value: name, label: t("option.color." + name) });
  }
  out.push({ value: "__custom__", label: t("settings.custom") });
  return out;
}

function createSettingsController(ctx, shared) {
  const Server = ctx.GetService("Server");
  const System = ctx.GetService("System");
  const Toast = ctx.GetService("Toast");
  const Layout = ctx.GetService("Layout");
  const Dialog = ctx.GetService("Dialog");
  const t = shared.t;

  let schema = null;
  let saved = null;
  let loading = false;
  let loaded = false;
  let error = "";
  let errorKind = "";
  let retries = 0;
  let loadSeq = 0;
  let saving = false;
  let saveError = "";
  let savedAt = 0;
  let section = "places";
  let sectionPickerOpen = false;
  let lastTarget = "";
  let draft = {};
  let fieldErrors = {};
  let notices = null;
  let noticesLoading = false;
  let noticesError = "";
  let statusText = "";
  let statusLoading = false;
  let statusError = "";
  let pricesLoading = false;
  let customSwitching = "";

  // Editors are host-owned and must be created during setup, not while rendering.
  const editorPool = [];
  const editors = new Map();
  let editorPoolIndex = 0;
  for (var poolIndex = 0; poolIndex < 64; poolIndex++) {
    editorPool.push(ctx.CreateEditor(""));
  }

  function notify() {
    shared.notify();
  }

  function errorMessage(err) {
    if (!err) return "Unknown error";
    if (typeof err === "string") return err;
    if (err.message) return String(err.message);
    return String(err);
  }

  function isUnavailable(err) {
    if (!err) return false;
    var status = err.status;
    return (
      err.type === "rpc.unavailable" ||
      status === 400 ||
      errorMessage(err).indexOf("RPC is unavailable") >= 0
    );
  }

  async function loadSettings(force) {
    if (loading) return;
    if (loaded && !force) return;
    if (force) retries = 0;
    loading = true;
    error = "";
    errorKind = "";
    loadSeq += 1;
    var seq = loadSeq;
    var directory = shared.directory();
    notify();
    try {
      var client = await Server.RpcAsync(
        shared.rpcId,
        "settings",
        {},
        directory ? { server: "local", directory: directory } : { server: "local" },
      );
      var clientOut = unwrap(client);
      var schemaResp = await Server.RpcAsync(
        shared.rpcId,
        "settingsSchema",
        {},
        directory ? { server: "local", directory: directory } : { server: "local" },
      );
      var schemaOut = unwrap(schemaResp);
      if (seq !== loadSeq) return;
      saved = clientOut || { values: {}, fromFile: [], providers: [], custom: [] };
      schema = {
        rules: schemaOut && schemaOut.rules ? schemaOut.rules : {},
        path: schemaOut && schemaOut.path ? schemaOut.path : "",
      };
      loaded = true;
      loading = false;
      error = "";
      errorKind = "";
      retries = 0;
      notify();
    } catch (err) {
      if (seq !== loadSeq) return;
      loading = false;
      error = errorMessage(err);
      var unavailable = isUnavailable(err);
      errorKind = unavailable ? "unavailable" : "error";
      if (unavailable && retries < 6) {
        retries += 1;
        task.delay(Math.min(8, retries * 1.5), function () {
          if (!loaded && seq === loadSeq) {
            error = "";
            errorKind = "";
            loadSettings(false);
          }
        });
      }
      notify();
    }
  }

  function unwrap(res) {
    if (res && res.ok === false) {
      var message = res.error || "HTTP " + res.status;
      if (res.json && typeof res.json === "object") {
        if (typeof res.json.message === "string") message = res.json.message;
        else if (typeof res.json._tag === "string") message = res.json._tag;
      }
      var failure = new Error(message);
      failure.status = res.status;
      failure.type = res.json && typeof res.json.type === "string" ? res.json.type : "";
      throw failure;
    }
    var payload = res ? res.json : undefined;
    if (
      payload &&
      typeof payload === "object" &&
      Object.prototype.hasOwnProperty.call(payload, "output")
    ) {
      payload = payload.output;
    }
    return payload;
  }

  function rpc(method, input) {
    var directory = shared.directory();
    var options = { server: "local" };
    if (directory) options.directory = directory;
    return Server.RpcAsync(shared.rpcId, method, input || {}, options).then(unwrap);
  }

  function ensureLoaded() {
    if (!loaded && !loading && !error) {
      task.defer(function () {
        if (!loaded && !loading && !error) loadSettings(false);
      });
    }
  }

  function ruleDefault(key) {
    if (schema && schema.rules && schema.rules[key] && schema.rules[key].default !== undefined) {
      return clone(schema.rules[key].default);
    }
    return clone(shared.defaultValue(key));
  }

  function serverSetting(key) {
    if (saved && saved.values && Object.prototype.hasOwnProperty.call(saved.values, key)) {
      if (saved.values[key] !== undefined) return saved.values[key];
    }
    return ruleDefault(key);
  }

  function currentSetting(key) {
    if (Object.prototype.hasOwnProperty.call(draft, key)) {
      var value = draft[key];
      if (value === null) return ruleDefault(key);
      return value;
    }
    return serverSetting(key);
  }

  function setDraft(key, value) {
    var current = serverSetting(key);
    if (value === undefined || value === null) {
      if (current === undefined) delete draft[key];
      else draft[key] = null;
    } else if (same(value, current)) {
      delete draft[key];
    } else {
      draft[key] = value;
    }
    notify();
  }

  function resetKey(key) {
    var rule = schema && schema.rules ? schema.rules[key] : undefined;
    var def = rule && rule.default !== undefined ? rule.default : shared.defaultValue(key);
    if (def === undefined) draft[key] = null;
    else setDraft(key, clone(def));
    notify();
  }

  function changedKeys() {
    return Object.keys(draft).filter(function (key) {
      return !same(draft[key] === null ? ruleDefault(key) : draft[key], serverSetting(key));
    });
  }

  function recordPatch(key, value) {
    if (!/(^|\.)(names|rowOrder|window)$/u.test(key)) return value;
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    var before = serverSetting(key);
    if (!before || typeof before !== "object" || Array.isArray(before)) before = {};
    var diff = {};
    var ids = Object.keys(value);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!same(value[id], before[id])) diff[id] = value[id];
    }
    var oldIds = Object.keys(before);
    for (var j = 0; j < oldIds.length; j++) {
      if (!Object.prototype.hasOwnProperty.call(value, oldIds[j])) diff[oldIds[j]] = null;
    }
    return diff;
  }

  function patchFor(keys) {
    var patch = {};
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var value = draft[key];
      if (value === null || value === undefined) {
        value = null;
      } else {
        value = recordPatch(key, value);
        if (
          value &&
          typeof value === "object" &&
          !Array.isArray(value) &&
          Object.keys(value).length === 0
        ) {
          continue;
        }
      }
      var parts = key.split(".");
      var group = patch;
      for (var p = 0; p < parts.length - 1; p++) {
        var part = parts[p];
        if (!group[part] || typeof group[part] !== "object" || Array.isArray(group[part])) {
          group[part] = {};
        }
        group = group[part];
      }
      group[parts[parts.length - 1]] = value;
    }
    return patch;
  }

  async function saveDraft() {
    if (saving) return;
    var keys = changedKeys();
    if (keys.length === 0) return;
    saving = true;
    saveError = "";
    notify();
    try {
      var out = await rpc("saveSettings", { patch: patchFor(keys) });
      if (!out || !out.ok) {
        var issues = out && out.issues ? out.issues : [];
        var text = "";
        for (var i = 0; i < issues.length; i++) {
          var issue = issues[i];
          var prefix = issue.key && issue.key.charAt(0) !== "$" ? issue.key + ": " : "";
          if (text) text += "; ";
          text += prefix + (issue.message || "");
        }
        saving = false;
        saveError = text || t("settings.saveFailed", { message: "No details" });
        notify();
        return;
      }
      draft = {};
      fieldErrors = {};
      saving = false;
      savedAt = Date.now();
      await loadSettings(true);
      shared.reloadAfterSettingsChange();
      notify();
    } catch (err) {
      saving = false;
      saveError = errorMessage(err);
      notify();
    }
  }

  function discardDraft() {
    draft = {};
    fieldErrors = {};
    saveError = "";
    notify();
  }

  async function instantSave(key, value) {
    try {
      var nested = {};
      var parts = key.split(".");
      var group = nested;
      for (var p = 0; p < parts.length - 1; p++) {
        var part = parts[p];
        if (!group[part] || typeof group[part] !== "object") group[part] = {};
        group = group[part];
      }
      group[parts[parts.length - 1]] = value;
      var out = await rpc("saveSettings", { patch: nested });
      if (!out || !out.ok) {
        var issues = out && out.issues ? out.issues : [];
        Toast.Error(
          t("settings.saveFailed", { message: issues[0] ? issues[0].message : "Unknown error" }),
          "",
        );
        return;
      }
      await loadSettings(true);
      shared.reloadAfterSettingsChange();
      notify();
    } catch (err) {
      Toast.Error(t("settings.saveFailed", { message: errorMessage(err) }), "");
    }
  }

  async function toggleCustom(entry, checked) {
    if (customSwitching) return;
    customSwitching = entry.id;
    notify();
    try {
      var switches = {};
      switches[entry.id] = { enabled: checked === true, fingerprint: entry.fingerprint };
      var out = await rpc("saveSettings", { patch: {}, customEnabled: switches });
      if (!out || !out.ok) {
        var issues = out && out.issues ? out.issues : [];
        Toast.Error(
          t("providers.switch", { name: entry.label }),
          issues[0] ? issues[0].message : "",
        );
      } else {
        await loadSettings(true);
        shared.reloadAfterSettingsChange();
      }
    } catch (err) {
      Toast.Error(t("providers.switch", { name: entry.label }), errorMessage(err));
    } finally {
      customSwitching = "";
      notify();
    }
  }

  async function downloadPrices() {
    if (pricesLoading) return;
    pricesLoading = true;
    notify();
    try {
      var out = await rpc("downloadPrices", {});
      if (out && out.ok) Toast.Success(t("settings.downloadPrices"), out.message || "");
      else Toast.Error(t("settings.downloadPrices"), (out && out.message) || "");
    } catch (err) {
      Toast.Error(t("settings.downloadPrices"), errorMessage(err));
    } finally {
      pricesLoading = false;
      notify();
    }
  }

  function ensurePluginExtras() {
    if (!notices && !noticesLoading) {
      noticesLoading = true;
      noticesError = "";
      task.spawn(async function () {
        try {
          var out = await rpc("noticeList", {});
          notices = out && Array.isArray(out.notices) ? out.notices : [];
          noticesError = "";
        } catch (err) {
          notices = [];
          noticesError = errorMessage(err);
        } finally {
          noticesLoading = false;
          notify();
        }
      });
    }
    if (!statusText && !statusLoading && !statusError) {
      statusLoading = true;
      task.spawn(async function () {
        try {
          var sessionID = shared.sessionID();
          var out = await rpc("status", sessionID ? { sessionID: sessionID } : {});
          statusText = String((out && out.text) || "");
          statusError = "";
        } catch (err) {
          statusError = errorMessage(err);
        } finally {
          statusLoading = false;
          notify();
        }
      });
    }
  }

  function copyText(text, label) {
    try {
      System.CopyText(String(text || ""));
      Toast.Success(t("settings.plugin.copied"), label || "");
    } catch {}
  }

  function setEditorText(entry, text) {
    var value = String(text === undefined || text === null ? "" : text);
    try {
      if (entry.editor.Text() === value) return;
      entry.programmatic = value;
      entry.editor.SetText(value);
    } catch {
      entry.programmatic = undefined;
    }
  }

  function editorFor(fieldKey, initial, onChange) {
    var entry = editors.get(fieldKey);
    if (!entry) {
      var editor = editorPool[editorPoolIndex];
      editorPoolIndex += 1;
      if (!editor) editor = ctx.CreateEditor("");
      entry = { editor: editor, onChange: onChange, connected: false, programmatic: undefined };
      editors.set(fieldKey, entry);
      setEditorText(entry, initial);
    }
    if (typeof onChange === "function") entry.onChange = onChange;
    if (!entry.connected) {
      entry.connected = true;
      var own = entry;
      own.editor.Changed.Connect(function (text) {
        var value = String(text);
        if (own.programmatic !== undefined) {
          var expected = own.programmatic;
          own.programmatic = undefined;
          if (value === expected) return;
        }
        if (typeof own.onChange === "function") own.onChange(value);
        notify();
      });
    }
    return entry.editor;
  }

  function syncEditor(fieldKey, text) {
    var entry = editors.get(fieldKey);
    if (!entry) return;
    var value = String(text === undefined || text === null ? "" : text);
    try {
      if (entry.editor.Text() !== value && !entry.editor.Focused()) setEditorText(entry, value);
    } catch {}
  }

  function setFieldError(fieldKey, message) {
    var current = fieldErrors[fieldKey];
    if (current === message) return;
    if (message) fieldErrors[fieldKey] = message;
    else delete fieldErrors[fieldKey];
    notify();
  }

  function editorControl(fieldKey, initial, onChange, options) {
    var opts = options || {};
    var editor = editorFor(fieldKey, initial, onChange);
    syncEditor(fieldKey, initial);
    var props = {
      key: fieldKey,
      editor: editor,
      w: opts.w || 120,
      size: "small",
    };
    if (opts.mono) props.mono = true;
    if (opts.placeholder !== undefined) props.placeholder = opts.placeholder;
    if (opts.invalid) props.invalid = true;
    if (opts.disabled) props.disabled = true;
    return ui.field(props);
  }

  function bindNumber(key, rule, text) {
    var trimmed = String(text || "").trim();
    if (rule.word && trimmed === rule.word) {
      setFieldError(key, "");
      setDraft(key, rule.word);
      return;
    }
    var parsed = typedNumber(rule, text);
    if (parsed === undefined) {
      if (!trimmed && !rule.nullable && rule.min === undefined) {
        setFieldError(key, "");
        setDraft(key, rule.default);
        return;
      }
      setFieldError(key, t("settings.invalid"));
      return;
    }
    setFieldError(key, "");
    setDraft(key, parsed);
  }

  function bindText(key, maxLength, text) {
    var value = String(text === undefined || text === null ? "" : text);
    if (maxLength !== undefined && value.length > maxLength) {
      setFieldError(key, t("settings.invalid"));
      return;
    }
    setFieldError(key, "");
    setDraft(key, value);
  }

  function bindColorText(key, text) {
    var value = String(text === undefined || text === null ? "" : text).trim();
    if (!/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/u.test(value)) {
      setFieldError(key + "#hex", t("settings.invalid"));
      return;
    }
    setFieldError(key + "#hex", "");
    setDraft(key, value.toLowerCase());
  }

  function applyPreset(name, choice) {
    var choices = PRESET_CHOICES[name];
    if (!choices || !choices[choice] || !schema) return;
    var values = choices[choice];
    var keys = Object.keys(values);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (schema.rules && Object.prototype.hasOwnProperty.call(schema.rules, key)) {
        setDraft(key, clone(values[key]));
      }
    }
    notify();
  }

  function presetNames(name) {
    return Object.keys(PRESET_CHOICES[name] || {});
  }

  function presetChoice(name) {
    var choices = PRESET_CHOICES[name] || {};
    var names = Object.keys(choices);
    for (var i = 0; i < names.length; i++) {
      var values = choices[names[i]];
      var keys = Object.keys(values);
      var match = true;
      for (var j = 0; j < keys.length; j++) {
        if (!same(currentSetting(keys[j]), values[keys[j]])) {
          match = false;
          break;
        }
      }
      if (match) return names[i];
    }
    return undefined;
  }

  function resetSection(sectionId) {
    if (!schema) return;
    var def;
    for (var i = 0; i < SECTIONS.length; i++) {
      if (SECTIONS[i].id === sectionId) {
        def = SECTIONS[i];
        break;
      }
    }
    if (!def) return;
    var keys = def.keys.slice();
    if (def.editor) {
      var rulesKeys = Object.keys(schema.rules || {});
      for (var k = 0; k < rulesKeys.length; k++) {
        var key = rulesKeys[k];
        if (key.indexOf(def.editor + ".") === 0 && key.slice(-6) !== ".names") keys.push(key);
      }
    }
    for (var r = 0; r < keys.length; r++) {
      var item = keys[r];
      if (item === "providers.off") continue;
      if (!schema.rules[item]) continue;
      resetKey(item);
    }
    notify();
  }

  function fileOnlyKeys() {
    var out = [];
    if (!schema || !schema.rules) return out;
    var keys = Object.keys(schema.rules);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var rule = schema.rules[key];
      if ((rule && rule.fileOnly === true) || key === "version") out.push(key);
    }
    return out;
  }

  function saveMessage() {
    if (savedAt && Date.now() - savedAt < 3000) return t("settings.saved");
    return "";
  }

  // --- view builders ------------------------------------------------------------------------

  function settingTitle(key) {
    var titleKey = "setting." + key;
    return t.has(titleKey) ? t.text(titleKey) : key;
  }

  function settingDescription(key, rule) {
    var key2 = "setting." + key + ".description";
    var desc = t.has(key2) ? t.text(key2) : undefined;
    if (TUI_ONLY[key]) desc = (desc ? desc + " · " : "") + t("settings.tuiOnly");
    if (rule && rule.fileOnly) desc = (desc ? desc + " · " : "") + t("settings.fileOnly");
    return desc;
  }

  function settingRow(view, key, rule, extra) {
    if (!rule) return null;
    var title = settingTitle(key);
    var desc = settingDescription(key, rule);
    var options = extra || {};
    var control;
    if (options.control) {
      control = options.control;
    } else if (rule.kind === "boolean") {
      control = ui.switch({
        key: key + "-switch",
        label: title,
        checked: currentSetting(key) === true,
        onChange: function (event) {
          var checked = event && event.checked === true;
          if (options.instant) instantSave(key, checked);
          else setDraft(key, checked);
        },
      });
    } else if (rule.kind === "choice") {
      var values = rule.values || [];
      var choices = [];
      for (var i = 0; i < values.length; i++) {
        choices.push({ value: values[i], label: optionLabel(t, key, values[i]) });
      }
      var current = currentSetting(key);
      var selected = String(current === undefined ? "" : current);
      var exists = false;
      for (var c = 0; c < choices.length; c++) if (choices[c].value === selected) exists = true;
      if (!exists && choices.length > 0) selected = choices[0].value;
      control = ui.select({
        key: key + "-select",
        value: selected,
        options: choices,
        w: 230,
        onChange: function (event) {
          var next = event ? event.value : selected;
          if (options.instant) instantSave(key, next);
          else setDraft(key, next);
        },
      });
    } else if (rule.kind === "number") {
      control = numberControl(key, rule);
    } else if (rule.kind === "color") {
      control = colorControl(key);
    } else if (rule.kind === "separator") {
      var invalid = fieldErrors[key];
      control = editorControl(
        key,
        currentSetting(key) === undefined ? "" : String(currentSetting(key)),
        function (next) {
          bindText(key, rule.maxLength, next);
        },
        {
          w: 110,
          invalid: Boolean(invalid),
          placeholder: rule.default !== undefined ? String(rule.default) : "",
        },
      );
      if (!invalid) {
        // No range hint for separators.
      } else {
        control = ui.col({ gap: 2, align: "end" }, [
          control,
          ui.text(t("settings.invalid"), { size: 10, color: "status-danger" }),
        ]);
      }
    } else {
      return null;
    }
    return ui.settingsRow(
      {
        key: "row-" + key,
        id: "quota-setting-" + key,
        title: title,
        description: desc,
      },
      control,
    );
  }

  function numberControl(key, rule) {
    var value = currentSetting(key);
    if (SUGGESTED[key]) {
      var list = SUGGESTED[key].slice();
      if (typeof value === "number" && list.indexOf(value) < 0) list.push(value);
      var options = [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        options.push({
          value: item === null ? "__null__" : String(item),
          label: optionLabel(t, key, item),
        });
      }
      var selected = value === null || value === undefined ? "__null__" : String(value);
      var exists = false;
      for (var o = 0; o < options.length; o++) if (options[o].value === selected) exists = true;
      if (!exists) options.push({ value: selected, label: selected });
      return ui.select({
        key: key + "-select",
        value: selected,
        options: options,
        w: 200,
        onChange: function (event) {
          var next =
            event && event.value === "__null__" ? null : Number(event ? event.value : value);
          setDraft(key, next);
        },
      });
    }
    var invalid = fieldErrors[key];
    var text = value === null || value === undefined ? "" : String(value);
    var input = editorControl(
      key,
      text,
      function (next) {
        bindNumber(key, rule, next);
      },
      { w: 110, invalid: Boolean(invalid) },
    );
    if (!invalid) {
      var hint = rangeWords(t, rule);
      if (!hint) return input;
      return ui.col({ gap: 2, align: "end" }, [
        input,
        ui.text(hint, { size: 10, color: "text-weaker" }),
      ]);
    }
    return ui.col({ gap: 2, align: "end" }, [
      input,
      ui.text(t("settings.invalid"), { size: 10, color: "status-danger" }),
    ]);
  }

  function colorControl(key) {
    var value = currentSetting(key);
    var options = colorOptions(t, key);
    var isHex = typeof value === "string" && value.charAt(0) === "#";
    var selected = "__theme__";
    if (isHex) selected = "__custom__";
    else if (value !== undefined && value !== null) {
      for (var i = 0; i < options.length; i++) {
        if (options[i].value === value) selected = options[i].value;
      }
    }
    var children = [
      ui.select({
        key: "mode",
        value: selected,
        options: options,
        w: 160,
        onChange: function (event) {
          var picked = event ? event.value : "__theme__";
          if (picked === "__theme__") setDraft(key, undefined);
          else if (picked === "__custom__") setDraft(key, "#89b4fa");
          else setDraft(key, picked);
        },
      }),
    ];
    if (isHex) {
      var hexKey = key + "#hex";
      var invalid = fieldErrors[hexKey];
      children.push(
        editorControl(
          hexKey,
          value,
          function (next) {
            bindColorText(key, next);
          },
          { w: 105, mono: true, placeholder: "#RRGGBB", invalid: Boolean(invalid) },
        ),
      );
    }
    return ui.row({ align: "center", gap: 6 }, children);
  }

  function presetRow(view, name) {
    var names = presetNames(name);
    if (names.length === 0) return null;
    var current = presetChoice(name);
    var buttons = [];
    for (var i = 0; i < names.length; i++) {
      var choice = names[i];
      var choiceLabelKey = "preset." + name + "." + choice;
      buttons.push(
        ui.button({
          key: "preset-" + name + "-" + choice,
          text: t.has(choiceLabelKey) ? t.text(choiceLabelKey) : choice,
          size: "small",
          variant: current === choice ? "primary" : "ghost",
          pressed: current === choice,
          onPress: function () {
            applyPreset(name, choice);
          },
        }),
      );
    }
    var presetLabelKey = "preset." + name;
    return ui.settingsRow(
      {
        key: "preset-row-" + name,
        id: "quota-setting-preset." + name,
        title: t.has(presetLabelKey) ? t.text(presetLabelKey) : name,
        description: t("preset.description"),
      },
      ui.row({ key: name + "-btns", gap: 4, wrap: true }, buttons),
    );
  }

  function providerState(id) {
    var snapshot = shared.snapshot();
    if (id === "custom") {
      var count = saved && Array.isArray(saved.custom) ? saved.custom.length : 0;
      return t(count === 1 ? "providers.defined.one" : "providers.defined.other", { count: count });
    }
    var found;
    if (snapshot && Array.isArray(snapshot.providers)) {
      for (var i = 0; i < snapshot.providers.length; i++) {
        if (snapshot.providers[i].providerId === id) {
          found = snapshot.providers[i];
          break;
        }
      }
    }
    if (!found) return t("providers.notFound");
    return t(found.error ? "providers.failing" : "providers.found");
  }

  function renderProvidersSection(view) {
    var rows = [];
    if (!saved) return rows;
    var off = currentSetting("providers.off") || [];
    var providers = (saved.providers || []).filter(function (provider) {
      return provider.id !== "custom";
    });
    for (var i = 0; i < providers.length; i++) {
      var provider = providers[i];
      var on = isTicked(off, provider.id);
      rows.push(
        ui.settingsRow(
          {
            key: "provider-" + provider.id,
            id: "quota-setting-provider." + provider.id,
            title: provider.label,
            description: providerState(provider.id),
          },
          ui.switch({
            key: "switch-" + provider.id,
            label: t("providers.switch", { name: provider.label }),
            checked: on,
            onChange: (function (id) {
              return function (event) {
                var current = currentSetting("providers.off") || [];
                setDraft("providers.off", withTick(current, id, event && event.checked === true));
              };
            })(provider.id),
          }),
        ),
      );
    }
    var out = [];
    if (rows.length > 0) {
      out.push(ui.settingsList({ key: "providers-builtin", title: t("providers.builtIn") }, rows));
    }
    var nested = [];
    for (var p = 0; p < providers.length; p++) {
      var info = providers[p];
      if (!isTicked(off, info.id)) continue;
      var keys = PROVIDER_KEYS[info.id] || [];
      for (var k = 0; k < keys.length; k++) {
        if (!schema.rules[keys[k]]) continue;
        var nestedRow = settingRow(view, keys[k], schema.rules[keys[k]], {});
        if (nestedRow) nested.push(nestedRow);
      }
    }
    if (nested.length > 0) {
      out.push(ui.settingsList({ key: "providers-nested", title: t("section.providers") }, nested));
    }
    var custom = saved.custom && Array.isArray(saved.custom) ? saved.custom : [];
    if (custom.length > 0) {
      var customRows = [];
      for (var c = 0; c < custom.length; c++) {
        var entry = custom[c];
        var request = entry.request;
        var description;
        if (request) {
          description = t("providers.custom.remote", {
            key: request.key || "",
            url: request.url || "",
          });
          if (request.insecure) description += " " + t("providers.custom.insecure");
        } else {
          description = t("providers.custom.local");
        }
        customRows.push(
          ui.settingsRow(
            {
              key: "custom-" + entry.id,
              id: "quota-setting-custom." + entry.id,
              title: entry.label,
              description: description,
            },
            ui.switch({
              key: "custom-switch-" + entry.id,
              label: t("providers.switch", { name: entry.label }),
              checked: entry.enabled === true,
              disabled: customSwitching === entry.id,
              onChange: (function (item) {
                return function (event) {
                  toggleCustom(item, event && event.checked === true);
                };
              })(entry),
            }),
          ),
        );
      }
      out.push(
        ui.settingsList({ key: "providers-custom", title: t("providers.custom") }, customRows),
      );
    }
    return out;
  }

  function surfaceGroups() {
    var snapshot = shared.snapshot();
    if (!snapshot || !Array.isArray(snapshot.providers)) return [];
    var out = [];
    for (var i = 0; i < snapshot.providers.length; i++) {
      var provider = snapshot.providers[i];
      out.push({
        providerId: provider.providerId,
        label: provider.label,
        rows: Array.isArray(provider.rows) ? provider.rows : [],
      });
    }
    return out;
  }

  function orderedProviderIds(surface, groups) {
    var explicit = currentSetting(surface + ".providerOrder") || [];
    var mapped = [];
    for (var i = 0; i < groups.length; i++) {
      var id = groups[i].providerId;
      var rank = explicit.indexOf(id) >= 0 ? explicit.indexOf(id) : explicit.length + i;
      mapped.push({ id: id, index: i, rank: rank });
    }
    mapped.sort(function (a, b) {
      return a.rank - b.rank || a.index - b.index;
    });
    var out = [];
    for (var j = 0; j < mapped.length; j++) out.push(mapped[j].id);
    return out;
  }

  function orderedRows(surface, providerId, rows) {
    var map = currentSetting(surface + ".rowOrder") || {};
    var explicit = Array.isArray(map[providerId]) ? map[providerId] : [];
    var mapped = [];
    for (var i = 0; i < rows.length; i++) {
      var id = rows[i].id;
      var rank = explicit.indexOf(id) >= 0 ? explicit.indexOf(id) : explicit.length + i;
      mapped.push({ row: rows[i], index: i, rank: rank });
    }
    mapped.sort(function (a, b) {
      return a.rank - b.rank || a.index - b.index;
    });
    var out = [];
    for (var j = 0; j < mapped.length; j++) out.push(mapped[j].row);
    return out;
  }

  function moveItem(list, id, delta) {
    var index = list.indexOf(id);
    if (index < 0) return list.slice();
    var target = Math.max(0, Math.min(list.length - 1, index + delta));
    if (target === index) return list.slice();
    var copy = list.slice();
    copy.splice(index, 1);
    copy.splice(target, 0, id);
    return copy;
  }

  function windowChoices() {
    var choices = [{ value: "__lowest__", label: t("settings.window.lowest") }];
    var keys = Object.keys(model.WINDOWS);
    for (var i = 0; i < keys.length; i++) {
      var id = keys[i];
      var info = model.WINDOWS[id];
      choices.push({ value: id, label: info.label + " (" + info.short + ")" });
    }
    return choices;
  }

  function renderTreeEditor(view, surface) {
    var groups = surfaceGroups();
    if (groups.length === 0) {
      return ui.text(t("editor.empty"), {
        key: "tree-empty-" + surface,
        size: 11,
        color: "text-weaker",
        pad: 4,
      });
    }
    var hasNames = surface === "sidebar" || surface === "toast";
    var hasWindow = surface === "collapsed" || surface === "statusLine";
    var cards = [];
    var choices = hasWindow ? windowChoices() : [];
    if (hasWindow) {
      var allWindows = currentSetting(surface + ".window") || {};
      var allValue = allWindows["*"] || "__lowest__";
      var allSelected = "__lowest__";
      for (var w = 0; w < choices.length; w++)
        if (choices[w].value === allValue) allSelected = allValue;
      cards.push(
        ui.settingsRow(
          {
            key: "tree-all-window-" + surface,
            id: "quota-setting-" + surface + ".window.all",
            title: t("editor.allProviders"),
            description: t("editor.allProvidersNote"),
          },
          ui.select({
            key: "tree-all-window-select-" + surface,
            value: allSelected,
            options: choices,
            w: 180,
            onChange: (function (surfaceName) {
              return function (event) {
                var map = Object.assign({}, currentSetting(surfaceName + ".window") || {});
                if (event && event.value !== "__lowest__") map["*"] = event.value;
                else delete map["*"];
                setDraft(surfaceName + ".window", map);
              };
            })(surface),
          }),
        ),
      );
    }
    var orderedIds = orderedProviderIds(surface, groups);
    for (var g = 0; g < groups.length; g++) {
      var group = groups[g];
      var providerId = group.providerId;
      var hidden = currentSetting(surface + ".hidden") || [];
      var providerHidden = hidden.indexOf(providerId) >= 0;
      var children = [];
      var providerActions = [
        ui.button({
          key: "p-up-" + providerId,
          text: "↑",
          label: t("editor.up", { name: group.label }),
          size: "small",
          variant: "ghost",
          disabled: orderedIds.indexOf(providerId) <= 0,
          onPress: (function (id) {
            return function () {
              setDraft(surface + ".providerOrder", moveItem(orderedIds, id, -1));
            };
          })(providerId),
        }),
        ui.button({
          key: "p-down-" + providerId,
          text: "↓",
          label: t("editor.down", { name: group.label }),
          size: "small",
          variant: "ghost",
          disabled: orderedIds.indexOf(providerId) >= orderedIds.length - 1,
          onPress: (function (id) {
            return function () {
              setDraft(surface + ".providerOrder", moveItem(orderedIds, id, 1));
            };
          })(providerId),
        }),
        ui.switch({
          key: "p-show-" + providerId,
          label: t(providerHidden ? "editor.show" : "editor.hide", { name: group.label }),
          checked: !providerHidden,
          onChange: (function (id) {
            return function (event) {
              var next = withTick(
                currentSetting(surface + ".hidden") || [],
                id,
                event && event.checked === true,
              );
              setDraft(surface + ".hidden", next);
            };
          })(providerId),
        }),
      ];
      children.push(
        ui.row(
          { key: "p-head-" + providerId, w: "full", align: "center", justify: "between", gap: 8 },
          [
            ui.text(group.label, {
              key: "name",
              size: 12,
              weight: "semibold",
              color: "text-strong",
              grow: 1,
              truncate: true,
            }),
            ui.row({ key: "actions", align: "center", gap: 4 }, providerActions),
          ],
        ),
      );
      if (hasWindow) {
        var windows = currentSetting(surface + ".window") || {};
        var picked = windows[providerId] || "__lowest__";
        var pickedValid = "__lowest__";
        for (var q = 0; q < choices.length; q++)
          if (choices[q].value === picked) pickedValid = picked;
        children.push(
          ui.row({ key: "p-window-" + providerId, w: "full", align: "center", gap: 8 }, [
            ui.text(t("editor.window", { name: group.label }), {
              key: "label",
              size: 11,
              color: "text-weak",
              grow: 1,
              truncate: true,
            }),
            ui.select({
              key: "p-window-select-" + providerId,
              value: pickedValid,
              options: choices,
              w: 190,
              onChange: (function (surfaceName, id) {
                return function (event) {
                  var map = Object.assign({}, currentSetting(surfaceName + ".window") || {});
                  if (event && event.value !== "__lowest__") map[id] = event.value;
                  else delete map[id];
                  setDraft(surfaceName + ".window", map);
                };
              })(surface, providerId),
            }),
          ]),
        );
      }
      var rows = orderedRows(surface, providerId, group.rows);
      var rowIds = [];
      for (var r = 0; r < rows.length; r++) rowIds.push(rows[r].id);
      for (var rr = 0; rr < rows.length; rr++) {
        var row = rows[rr];
        var rowHidden = hidden.indexOf(row.id) >= 0;
        var lineChildren = [
          ui.button({
            key: "r-up-" + row.id,
            text: "↑",
            label: t("editor.up", { name: row.label || row.id }),
            size: "small",
            variant: "ghost",
            disabled: rowIds.indexOf(row.id) <= 0,
            onPress: (function (surfaceName, owner, ids, id) {
              return function () {
                var map = Object.assign({}, currentSetting(surfaceName + ".rowOrder") || {});
                map[owner] = moveItem(ids, id, -1);
                setDraft(surfaceName + ".rowOrder", map);
              };
            })(surface, providerId, rowIds, row.id),
          }),
          ui.button({
            key: "r-down-" + row.id,
            text: "↓",
            label: t("editor.down", { name: row.label || row.id }),
            size: "small",
            variant: "ghost",
            disabled: rowIds.indexOf(row.id) >= rowIds.length - 1,
            onPress: (function (surfaceName, owner, ids, id) {
              return function () {
                var map = Object.assign({}, currentSetting(surfaceName + ".rowOrder") || {});
                map[owner] = moveItem(ids, id, 1);
                setDraft(surfaceName + ".rowOrder", map);
              };
            })(surface, providerId, rowIds, row.id),
          }),
          ui.switch({
            key: "r-show-" + surface + "-" + row.id,
            label: t(rowHidden ? "editor.show" : "editor.hide", { name: row.label || row.id }),
            checked: !rowHidden,
            onChange: (function (id) {
              return function (event) {
                var next = withTick(
                  currentSetting(surface + ".hidden") || [],
                  id,
                  event && event.checked === true,
                );
                setDraft(surface + ".hidden", next);
              };
            })(row.id),
          }),
          ui.text(row.label || row.id, {
            key: "orig",
            size: 11,
            color: "text-weak",
            grow: 1,
            truncate: true,
            help: row.id,
          }),
        ];
        if (hasNames) {
          var names = currentSetting(surface + ".names") || {};
          var displayName = names[row.id] !== undefined ? names[row.id] : row.label || row.id;
          lineChildren.push(
            ui.button({
              key: "r-rename-" + surface + "-" + row.id,
              text: "✎",
              label: t("editor.rename", { name: displayName }),
              size: "small",
              variant: "ghost",
              onPress: (function (surfaceName, id, initial, fallback) {
                return function () {
                  Dialog.PromptAsync({
                    title: t("editor.rename", { name: fallback }),
                    initial: initial || "",
                    placeholder: fallback,
                  }).then(
                    function (text) {
                      if (text === null || text === undefined) return;
                      var map = Object.assign({}, currentSetting(surfaceName + ".names") || {});
                      var trimmed = String(text).trim();
                      if (trimmed) map[id] = trimmed.slice(0, 40);
                      else delete map[id];
                      setDraft(surfaceName + ".names", map);
                    },
                    function () {},
                  );
                };
              })(surface, row.id, names[row.id] || "", row.label || row.id),
            }),
          );
        }
        children.push(
          ui.row(
            {
              key: "r-" + surface + "-" + row.id,
              w: "full",
              align: "center",
              gap: 6,
              pad: 4,
              wrap: true,
            },
            lineChildren,
          ),
        );
      }
      cards.push(
        ui.col(
          {
            key: "tree-provider-" + surface + "-" + providerId,
            w: "full",
            gap: 4,
            pad: 10,
            fill: "surface-1",
            border: "border-weak",
            radius: 8,
          },
          children,
        ),
      );
    }
    return ui.col({ key: "tree-" + surface, w: "full", gap: 8 }, cards);
  }

  function renderPluginExtras() {
    var rows = [];
    rows.push(
      ui.settingsRow(
        {
          key: "plugin-notices",
          id: "quota-setting-plugin.notices",
          title: t("settings.plugin.notices"),
          description: noticesLoading ? t("settings.plugin.checking") : noticesError || undefined,
        },
        ui.button({
          key: "reload-notices",
          text: t("settings.plugin.refresh"),
          size: "small",
          variant: "ghost",
          onPress: function () {
            notices = null;
            noticesError = "";
            notify();
            ensurePluginExtras();
          },
        }),
      ),
    );
    if (notices && notices.length === 0) {
      rows.push(
        ui.settingsRow(
          {
            key: "plugin-no-notices",
            id: "quota-setting-plugin.noNotices",
            title: t("settings.plugin.noNotices"),
          },
          ui.spacer({ key: "sp" }),
        ),
      );
    }
    if (notices && notices.length > 0) {
      for (var i = 0; i < notices.length; i++) {
        var notice = notices[i];
        var action = ui.spacer({ key: "sp" });
        if (notice.url) {
          action = ui.button({
            key: "open-notice-" + notice.id,
            text: t("settings.plugin.openLink"),
            size: "small",
            variant: "ghost",
            onPress: (function (url) {
              return function () {
                try {
                  System.OpenExternal(url);
                } catch {}
              };
            })(notice.url),
          });
        }
        rows.push(
          ui.settingsRow(
            {
              key: "notice-" + notice.id,
              id: "quota-setting-notice." + notice.id,
              title: notice.message || notice.id,
              description: notice.url || undefined,
            },
            action,
          ),
        );
      }
    }
    var out = [
      ui.settingsList({ key: "plugin-notices-list", title: t("settings.plugin.notices") }, rows),
    ];
    var statusChildren = [];
    var headerButtons = [
      ui.button({
        key: "refresh-status",
        text: t("settings.plugin.refresh"),
        size: "small",
        variant: "outline",
        loading: statusLoading,
        onPress: function () {
          statusText = "";
          statusError = "";
          notify();
          ensurePluginExtras();
        },
      }),
      ui.button({
        key: "copy-status",
        text: t("settings.plugin.copy"),
        size: "small",
        variant: "ghost",
        disabled: !statusText,
        onPress: function () {
          copyText(statusText, t("settings.plugin.setup"));
        },
      }),
    ];
    statusChildren.push(
      ui.row({ key: "status-head", w: "full", align: "center", justify: "between", gap: 8 }, [
        ui.text(t("settings.plugin.setup"), {
          key: "title",
          size: 12,
          weight: "semibold",
          color: "text-strong",
          grow: 1,
        }),
        ui.row({ key: "status-actions", gap: 6 }, headerButtons),
      ]),
    );
    if (statusError) {
      statusChildren.push(
        ui.text(statusError, { key: "status-err", size: 11, color: "status-danger", wrap: true }),
      );
    } else if (statusText) {
      statusChildren.push(
        ui.box(
          {
            key: "status-box",
            w: "full",
            maxH: 260,
            scrollY: true,
            fill: "surface-1",
            border: "border-weak",
            radius: 6,
            pad: 8,
          },
          [
            ui.text(statusText, {
              key: "status-code",
              size: 11,
              mono: true,
              wrap: true,
              selectable: true,
            }),
          ],
        ),
      );
    } else {
      statusChildren.push(
        ui.row({ key: "status-loading", align: "center", gap: 6 }, [
          ui.loader({ key: "loader", size: 12 }),
          ui.text(t("settings.plugin.checking"), { key: "txt", size: 11, color: "text-weak" }),
        ]),
      );
    }
    out.push(
      ui.col(
        {
          key: "plugin-status",
          w: "full",
          pad: 12,
          gap: 8,
          fill: "surface-1",
          border: "border-weak",
          radius: 8,
        },
        statusChildren,
      ),
    );
    return out;
  }

  function renderFileSection() {
    var rows = [];
    if (!schema) return rows;
    var keys = fileOnlyKeys();
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var rule = schema.rules[key] || {};
      var title = t.has("setting." + key) ? t.text("setting." + key) : key;
      var desc = t.has("setting." + key + ".description")
        ? t.text("setting." + key + ".description")
        : undefined;
      var valueText;
      if (key === "providers.custom") {
        var count = saved && Array.isArray(saved.custom) ? saved.custom.length : 0;
        valueText = t(count === 1 ? "providers.defined.one" : "providers.defined.other", {
          count: count,
        });
      } else if (key === "version") {
        valueText = String(rule.default !== undefined ? rule.default : 6);
      } else {
        valueText = JSON.stringify(rule.default !== undefined ? rule.default : null);
      }
      rows.push(
        ui.settingsRow(
          {
            key: "file-row-" + key,
            id: "quota-setting-file." + key,
            title: title,
            description: desc,
          },
          ui.text(valueText, { key: "value", size: 11, color: "text-weak", mono: true }),
        ),
      );
    }
    var out = [];
    if (rows.length > 0) {
      out.push(ui.settingsList({ key: "file-list", title: t("section.file") }, rows));
    }
    var path = schema.path || "settings.jsonc";
    out.push(
      ui.settingsList({ key: "file-path-list", title: t("section.file") }, [
        ui.settingsRow(
          {
            key: "settings-path",
            id: "quota-setting-file.path",
            title: "settings.jsonc",
            description: path,
          },
          ui.row({ key: "path-actions", gap: 6 }, [
            ui.button({
              key: "reveal-settings",
              text: t("file.reveal"),
              size: "small",
              variant: "outline",
              onPress: (function (target) {
                return function () {
                  try {
                    System.Reveal(target);
                  } catch {}
                };
              })(path),
            }),
            ui.button({
              key: "copy-settings-path",
              text: t("file.copyPath"),
              size: "small",
              variant: "ghost",
              onPress: (function (target) {
                return function () {
                  copyText(target, t("file.copyPath"));
                };
              })(path),
            }),
          ]),
        ),
      ]),
    );
    return out;
  }

  function renderOpenCodeSection() {
    return [
      ui.settingsList({ key: "opencode-list", title: t("section.opencode") }, [
        ui.settingsRow(
          {
            key: "opencode-panel",
            id: "quota-setting-opencode.panel",
            title: t("opencode.panel"),
            description: t("opencode.panel.description"),
          },
          ui.switch({
            key: "opencode-panel-switch",
            label: t("opencode.panel"),
            checked: shared.isPanelOpen(),
            onChange: function (event) {
              shared.setPanelOpen(event && event.checked === true);
            },
          }),
        ),
        ui.settingsRow(
          {
            key: "opencode-theme",
            id: "quota-setting-opencode.theme",
            title: t("opencode.theme"),
            description: t("opencode.theme.description"),
          },
          ui.button({
            key: "opencode-theme-btn",
            text: t("opencode.openSettings"),
            size: "small",
            variant: "outline",
            onPress: function () {
              try {
                Layout.OpenSettings();
              } catch {}
            },
          }),
        ),
      ]),
    ];
  }

  function renderSectionContent(view, def) {
    var blocks = [];
    var rules = schema.rules || {};
    if (def.id === "providers") {
      var providerBlocks = renderProvidersSection(view);
      for (var pb = 0; pb < providerBlocks.length; pb++) blocks.push(providerBlocks[pb]);
      var otherKeys = [];
      for (var pk = 0; pk < def.keys.length; pk++) {
        var pkey = def.keys[pk];
        if (pkey === "providers.off") continue;
        if (PROVIDER_KEYS.cursor.indexOf(pkey) >= 0) continue;
        if (PROVIDER_KEYS.opencode.indexOf(pkey) >= 0) continue;
        if (PROVIDER_KEYS.openai.indexOf(pkey) >= 0) continue;
        otherKeys.push(pkey);
      }
      var extraRows = [];
      for (var ok = 0; ok < otherKeys.length; ok++) {
        var row = settingRow(view, otherKeys[ok], rules[otherKeys[ok]], {});
        if (row) extraRows.push(row);
      }
      if (extraRows.length > 0) {
        blocks.push(
          ui.settingsList({ key: "providers-extra", title: t("section.providers") }, extraRows),
        );
      }
    } else {
      var cards = [];
      var card = [];
      var cardTitle;
      var pushCard = function () {
        if (card.length === 0) return;
        cards.push({ title: cardTitle, rows: card, key: "card-" + cards.length });
        card = [];
        cardTitle = undefined;
      };
      var nestedProviderKeys = [];
      var providerNames = Object.keys(PROVIDER_KEYS);
      for (var pn = 0; pn < providerNames.length; pn++) {
        var list = PROVIDER_KEYS[providerNames[pn]];
        for (var li = 0; li < list.length; li++) nestedProviderKeys.push(list[li]);
      }
      for (var i = 0; i < def.keys.length; i++) {
        var key = def.keys[i];
        var rule = rules[key];
        if (!rule) continue;
        if (key === "providers.off") continue;
        if (nestedProviderKeys.indexOf(key) >= 0) continue;
        if (SUBHEADINGS[key]) {
          pushCard();
          cardTitle = t.text(SUBHEADINGS[key]);
        }
        var control = settingRow(view, key, rule, { instant: def.instant === true });
        if (control) card.push(control);
      }
      pushCard();
      if (def.preset) {
        var preset = presetRow(view, def.preset);
        if (preset) {
          if (cards.length === 0) cards.push({ title: undefined, rows: [], key: "card-preset" });
          cards[0].rows.unshift(preset);
        }
      }
      for (var c = 0; c < cards.length; c++) {
        blocks.push(ui.settingsList({ key: cards[c].key, title: cards[c].title }, cards[c].rows));
      }
    }
    if (def.editor) {
      blocks.push(
        ui.col({ key: "editor-" + def.editor, w: "full", gap: 8, pad: 4 }, [
          ui.text(
            t.has("editor.summaryNames")
              ? t.text("editor.summaryNames")
              : t.has("editor.summaryWindow")
                ? t.text("editor.summaryWindow")
                : t.text("editor.summary"),
            { key: "tree-title", size: 12, weight: "semibold", color: "text-strong" },
          ),
          renderTreeEditor(view, def.editor),
        ]),
      );
    }
    if (def.id === "checking") {
      blocks.push(
        ui.settingsList({ key: "prices-list", title: t("section.checking") }, [
          ui.settingsRow(
            {
              key: "download-prices",
              id: "quota-setting-checking.downloadPrices",
              title: t("settings.downloadPrices"),
              description: t.has("setting.providers.pricing.source.description")
                ? t.text("setting.providers.pricing.source.description")
                : undefined,
            },
            ui.button({
              key: "download-prices-btn",
              text: t("settings.downloadPrices"),
              size: "small",
              variant: "outline",
              loading: pricesLoading,
              onPress: function () {
                downloadPrices();
              },
            }),
          ),
        ]),
      );
    }
    if (def.id === "plugin") {
      ensurePluginExtras();
      var extras = renderPluginExtras();
      for (var e = 0; e < extras.length; e++) blocks.push(extras[e]);
    }
    if (def.id === "file") {
      var files = renderFileSection();
      for (var f = 0; f < files.length; f++) blocks.push(files[f]);
    }
    if (def.id === "opencode") {
      var oc = renderOpenCodeSection();
      for (var o = 0; o < oc.length; o++) blocks.push(oc[o]);
    }
    return blocks;
  }

  function sectionById(id) {
    for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === id) return SECTIONS[i];
    return SECTIONS[0];
  }

  function sectionForTarget(target) {
    if (!target) return undefined;
    var i;
    if (target.indexOf("quota-section-") === 0) {
      return sectionById(target.slice("quota-section-".length));
    }
    if (target.indexOf("quota-setting-") === 0) {
      var key = target.slice("quota-setting-".length);
      for (i = 0; i < SECTIONS.length; i++) {
        if (SECTIONS[i].keys.indexOf(key) >= 0) return SECTIONS[i];
        if (key.indexOf(SECTIONS[i].id + ".") === 0) return SECTIONS[i];
        if (key === "plugin.notices" || key === "notice." || key.indexOf("notice.") === 0) {
          if (SECTIONS[i].id === "plugin") return SECTIONS[i];
        }
        if (key === "file.path" || key.indexOf("file.") === 0) {
          if (SECTIONS[i].id === "file") return SECTIONS[i];
        }
        if (key.indexOf("opencode.") === 0 && SECTIONS[i].id === "opencode") return SECTIONS[i];
      }
      if (key.indexOf("sidebar.") === 0) return sectionById("sidebar");
      if (key.indexOf("collapsed.") === 0) return sectionById("collapsed");
      if (key.indexOf("statusLine.") === 0) return sectionById("statusLine");
      if (key.indexOf("toast.") === 0) return sectionById("toast");
      if (key.indexOf("providers.") === 0) return sectionById("providers");
      if (key.indexOf("system.") === 0) return sectionById("plugin");
    }
    return undefined;
  }

  function renderPage(view) {
    if (!loaded) {
      if (error) {
        var message =
          errorKind === "unavailable"
            ? t("settings.unavailable")
            : t("settings.error", { message: error });
        return ui.col({ pad: 16, gap: 8 }, [
          ui.text(message, { size: 12, color: "status-danger", wrap: true }),
          ui.button({
            key: "settings-retry",
            text: t("panel.retry"),
            size: "small",
            variant: "ghost",
            onPress: function () {
              loadSettings(true);
            },
          }),
        ]);
      }
      return ui.col({ pad: 24, gap: 8, align: "center" }, [
        ui.loader({ key: "settings-loader", size: 16 }),
        ui.text(t("settings.loading"), { size: 12, color: "text-weak" }),
      ]);
    }
    var def = sectionById(section);
    var nodes = [
      ui.row({ key: "sec-head-row", w: "full", align: "center", gap: 8 }, [
        ui.button({
          key: "settings-section-toggle",
          text: t("settings.title") + (sectionPickerOpen ? "  ▴" : "  ▾"),
          size: "small",
          variant: "ghost",
          pressed: sectionPickerOpen,
          onPress: function () {
            sectionPickerOpen = !sectionPickerOpen;
            notify();
          },
        }),
        ui.text(t.text(def.title), {
          key: "sec-title",
          size: 15,
          weight: "semibold",
          color: "text-strong",
          wrap: true,
        }),
      ]),
    ];
    if (saveError) {
      nodes.push(
        ui.text(t("settings.saveFailed", { message: saveError }), {
          size: 11,
          color: "status-danger",
          wrap: true,
        }),
      );
    }
    var body = [];
    if (sectionPickerOpen) {
      body = sectionButtons(def);
    } else {
      if (def.description) {
        body.push(
          ui.text(t.text(def.description), {
            key: "desc",
            size: 11,
            color: "text-weak",
            wrap: true,
          }),
        );
      }
      body = body.concat(renderSectionContent(view, def));
      if (def.keys.length) {
        body.push(
          ui.row({ key: "section-footer", w: "full", pad: 8 }, [
            ui.button({
              key: "reset-" + def.id,
              text: t("settings.resetSection"),
              size: "small",
              variant: "ghost",
              disabled: saving,
              onPress: function () {
                resetSection(def.id);
              },
            }),
          ]),
        );
      }
    }
    return ui.col(
      {
        pad: 16,
        gap: sectionPickerOpen ? 4 : 12,
        w: "full",
        h: "full",
        shrink: true,
        scrollY: true,
      },
      nodes.concat(body),
    );
  }

  function sectionButtons(def) {
    var navButtons = [];
    for (var i = 0; i < SECTIONS.length; i++) {
      var item = SECTIONS[i];
      navButtons.push(
        ui.button({
          key: "nav-" + item.id,
          text: t.text(item.title),
          size: "small",
          variant: def.id === item.id ? "primary" : "ghost",
          pressed: def.id === item.id,
          onPress: (function (id) {
            return function () {
              section = id;
              sectionPickerOpen = false;
              if (id === "plugin") ensurePluginExtras();
              notify();
            };
          })(item.id),
        }),
      );
    }
    return navButtons;
  }

  function buildEntries() {
    var entries = [];
    var seen = {};
    function add(id, title, description, keywords) {
      if (seen[id]) return;
      seen[id] = true;
      entries.push({ id: id, title: title, description: description, keywords: keywords });
    }
    for (var i = 0; i < SECTIONS.length; i++) {
      var def = SECTIONS[i];
      var title = t.has(def.title) ? t.text(def.title) : def.id;
      var desc = def.description && t.has(def.description) ? t.text(def.description) : undefined;
      add("quota-section-" + def.id, title, desc, def.id + " " + title);
      for (var k = 0; k < def.keys.length; k++) {
        var key = def.keys[k];
        if (key === "providers.off") continue;
        if (!t.has("setting." + key)) continue;
        add(
          "quota-setting-" + key,
          t.text("setting." + key),
          t.has("setting." + key + ".description")
            ? t.text("setting." + key + ".description")
            : undefined,
          key + " " + t.text("setting." + key) + " " + title,
        );
      }
    }
    var extras = [
      ["quota-setting-file.providers.custom", "setting.providers.custom"],
      [
        "quota-setting-file.providers.anthropic.binaryPath",
        "setting.providers.anthropic.binaryPath",
      ],
      ["quota-setting-file.system.exportPath", "setting.system.exportPath"],
      ["quota-setting-plugin.notices", "settings.plugin.notices"],
      ["quota-setting-plugin.status", "settings.plugin.setup"],
      ["quota-setting-opencode.panel", "opencode.panel"],
      ["quota-setting-opencode.theme", "opencode.theme"],
    ];
    for (var e = 0; e < extras.length; e++) {
      if (t.has(extras[e][1])) {
        add(extras[e][0], t.text(extras[e][1]), undefined, extras[e][0]);
      }
    }
    return entries;
  }

  function spec() {
    return {
      id: "quota",
      title: t("settings.title"),
      description: "Quota, usage and cost in OpenCode",
      icon: "status",
      entries: buildEntries(),
      renderActions: function (view) {
        var changed = changedKeys();
        var dirty = changed.length > 0;
        var label = dirty
          ? t("settings.unsaved", { count: changed.length })
          : saveMessage() || t("settings.unsaved.none");
        return view.Memo(
          "quota-settings-actions",
          shared.version() + "|" + saving + "|" + changed.length + "|" + saveMessage(),
          function () {
            return ui.row({ key: "settings-actions", align: "center", gap: 8 }, [
              ui.text(label, {
                key: "unsaved-count",
                size: 11,
                color: dirty ? "status-warning" : "text-weak",
                wrap: true,
              }),
              ui.button({
                key: "discard",
                text: t("settings.discard"),
                size: "small",
                variant: "ghost",
                disabled: !dirty || saving,
                onPress: function () {
                  discardDraft();
                },
              }),
              ui.button({
                key: "save",
                text: t("settings.save"),
                size: "small",
                variant: "primary",
                disabled: !dirty || saving,
                loading: saving,
                onPress: function () {
                  saveDraft();
                },
              }),
            ]);
          },
        );
      },
      render: function (view, props) {
        ensureLoaded();
        var nextTarget = (props && props.target) || "";
        if (nextTarget !== lastTarget) {
          lastTarget = nextTarget;
          var target = sectionForTarget(nextTarget);
          if (target) {
            section = target.id;
            sectionPickerOpen = false;
            if (section === "plugin") ensurePluginExtras();
          }
        }
        var def = sectionById(section);
        if (def.id === "plugin") ensurePluginExtras();
        var version =
          shared.version() +
          "|" +
          (loaded ? "1" : "0") +
          "|" +
          (loading ? "1" : "0") +
          "|" +
          error +
          "|" +
          section +
          "|" +
          sectionPickerOpen +
          "|" +
          nextTarget +
          "|" +
          saving +
          "|" +
          saveError +
          "|" +
          changedKeys().length +
          "|" +
          savedAt +
          "|" +
          (notices ? notices.length : -1) +
          "|" +
          (noticesLoading ? "1" : "0") +
          "|" +
          statusText.length +
          "|" +
          (statusLoading ? "1" : "0") +
          "|" +
          (statusError || "") +
          "|" +
          (pricesLoading ? "1" : "0") +
          "|" +
          customSwitching;
        return view.Memo("quota-settings-page", version, function () {
          return renderPage(view);
        });
      },
    };
  }

  return {
    spec: spec,
    ensureLoaded: ensureLoaded,
  };
}

module.exports = { createSettingsController, SECTIONS };
