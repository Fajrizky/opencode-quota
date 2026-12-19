"use strict";

const ui = require("@opencode/ui");
const model = require("./gui-model");
const sorts = ["remaining", "usage", "reset"];
const minute = 60000;

function finite(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function preferences(o) {
  if (o.state.health) return o.state.health;
  var data;
  try {
    data = JSON.parse(o.prefs.Get()) || {};
  } catch {
    data = {};
  }
  o.state.health = {
    compact: data.compact === true,
    sort: sorts.indexOf(data.sort) >= 0 ? data.sort : "default",
    pinned: new Set(
      Array.isArray(data.pinned)
        ? data.pinned.filter(function (id) {
            return typeof id === "string" && /^[a-zA-Z0-9._-]+$/.test(id);
          })
        : [],
    ),
    folded: new Set(),
  };
  return o.state.health;
}

function save(o, prefs) {
  try {
    o.prefs.Set(
      JSON.stringify({
        compact: prefs.compact,
        sort: prefs.sort,
        pinned: Array.from(prefs.pinned),
      }),
    );
  } catch {
    // Keep controls usable in a read-only window.
  }
  o.bump();
}

function toggle(set, id) {
  if (set.has(id)) set.delete(id);
  else set.add(id);
}

function color(settings, role) {
  var choice = settings.colors[role] || model.ROLE_THEME[role];
  if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(choice)) return ui.hex(choice);
  var tones = {
    green: "status-success",
    yellow: "status-warning",
    red: "status-danger",
    blue: "status-info",
    accent: "accent",
    muted: "text-weak",
    text: role === "provider" ? "text-strong" : "text-base",
  };
  return tones[choice] || tones[model.ROLE_THEME[role]] || "text-base";
}

function status(provider, now) {
  var error = provider.error;
  if (!error) {
    if (!finite(provider.okAtMs) || provider.okAtMs > now) return "unknown";
    return now - provider.okAtMs <= 5 * minute ? "connected" : "stale";
  }
  if (error.code === "rate_limited" || error.status === 429) return "rateLimited";
  if (error.code === "login_expired") return "expired";
  if (error.code === "offline") return "offline";
  if (error.code === "network") return "unreachable";
  if (error.code === "timeout") return "timeout";
  if (error.code === "not_configured") return "notConfigured";
  if (error.code === "no_plan") return "noPlan";
  return "unknown";
}

// Anchor usage at the last observation, not the ticking UI clock.
function forecast(row, raw, provider, now) {
  var observed = provider.okAtMs;
  var left = row.percent;
  var end = row.resetsAtMs;
  if (
    !raw ||
    status(provider, now) !== "connected" ||
    !finite(left) ||
    left < 0 ||
    left >= 100 ||
    end <= now
  )
    return;
  if (left === 0) return { level: "critical" };
  var info = model.WINDOWS[raw.window];
  var start = raw.windowStartedAt ? Date.parse(raw.windowStartedAt) : end - (info && info.lengthMs);
  var elapsed = observed - start;
  if (!finite(start) || !finite(end) || elapsed < Math.max(5 * minute, (end - start) * 0.1)) return;
  var runsOut = observed + (elapsed * left) / (100 - left);
  if (runsOut >= end) return { level: "onTrack" };
  return {
    level: left <= 10 || runsOut - now <= 30 * minute ? "critical" : "atRisk",
    until: runsOut - now,
  };
}

function cardsOf(o, display) {
  var providers = new Map();
  var snapshot = o.snapshot;
  (snapshot.providers || []).forEach(function (provider) {
    providers.set(provider.providerId, provider);
  });
  var selected = o.providerId && providers.has(o.providerId) ? o.providerId : undefined;
  var cards = model.limitCards(snapshot, display, o.nowMs, selected);
  // An external provider without rows has no group yet, but can still be retried.
  providers.forEach(function (p, id) {
    if (id.indexOf("ext-") !== 0 || (p.rows && p.rows.length) || (selected && id !== selected))
      return;
    if (
      display.words.onlyCurrentModel &&
      snapshot.currentModelProviderIds &&
      snapshot.currentModelProviderIds.indexOf(id) < 0
    )
      return;
    cards.push({ providerId: id, rows: [] });
  });
  var counts = new Map();
  cards.forEach(function (card) {
    var id = card.providerId;
    var p = providers.get(id);
    card.provider = p;
    card.name = p.label;
    card.status = status(p, o.nowMs);
    card.nextReset = Infinity;
    var index = counts.get(id) || 0;
    card.ordinal = index + 1;
    counts.set(id, index + 1);
    // Group ids may contain account labels. Keep them out of the UI tree and store.
    card.key = "limits-card-" + id + (index ? "-" + index : "");
    var rows = new Map();
    (p.rows || []).forEach(function (raw) {
      if (raw.account === card.account || card.id === "quota-providers") rows.set(raw.id, raw);
    });
    card.rows.forEach(function (row) {
      var raw = rows.get(row.id);
      if (raw && raw.text !== undefined && p.error && !finite(row.percent)) row.value = "—";
      if (!finite(row.percent)) return;
      if (!card.primary || row.percent < card.primary.percent) card.primary = row;
      if (row.resetsAtMs > o.nowMs) card.nextReset = Math.min(card.nextReset, row.resetsAtMs);
      row.forecast = forecast(row, raw, p, o.nowMs);
    });
  });
  cards.forEach(function (card) {
    if (counts.get(card.providerId) > 1) {
      card.name += " · " + card.ordinal;
    }
  });
  return cards;
}

function action(o, key, text, onPress, pressed, disabled) {
  return ui.button({
    key: "health-" + key,
    text: text,
    size: "small",
    variant: pressed ? "primary" : "ghost",
    pressed: pressed,
    disabled: !!disabled,
    help: key.indexOf("sort-") === 0 ? o.t("health.sortHelp") : text,
    onPress: function () {
      if (!disabled) onPress();
    },
  });
}

function note(text, tone) {
  return ui.text(text, { size: 11, color: tone || "text-weak", wrap: true });
}

function panel(o, key, children) {
  return ui.col(
    {
      key: key,
      fill: "surface-1",
      border: "border-weak",
      radius: 8,
      pad: 12,
      gap: 10,
      w: "full",
      layout: !o.view.reducedMotion,
    },
    children,
  );
}

function prediction(o, row) {
  var f = row.forecast;
  if (!f) return note(o.t("health.insufficient"));
  var text = o.t("health." + f.level);
  if (f.until > 0)
    text += " · " + o.t("health.outIn", { time: model.formatDuration(f.until, "short") });
  else if (f.until !== undefined) text += " · " + o.t("health.recheck");
  return note(
    text,
    f.level === "critical"
      ? "status-danger"
      : f.level === "atRisk"
        ? "status-warning"
        : "status-success",
  );
}

function limitRowNode(o, settings, row, primary, width, compact) {
  var motion = !o.view.reducedMotion;
  var heading = [
    ui.text(row.name, {
      size: 12,
      weight: "semibold",
      color: "text-base",
      grow: 1,
      truncate: true,
    }),
  ];
  if (row.level === "low" || row.level === "warning")
    heading.push(ui.text("⚠", { size: 13, color: "text-strong" }));
  var big = primary && !compact;
  var style = { size: big ? 24 : 13, weight: big ? "bold" : "semibold", color: "text-strong" };
  var value;
  if (finite(row.percent) && typeof ui.metric === "function") {
    style.text = row.value;
    style.value = model.shownPercent(settings.words, row.percent);
    style.animate = motion;
    value = ui.metric(style);
  } else value = ui.text(row.value || "—", style);
  if (!big) heading.push(value);
  var out = [ui.row({ gap: 6, w: "full", align: "center", wrap: true }, heading)];
  if (big) out.push(value);
  if (finite(row.percent)) {
    var pct = model.clampPercent(row.percent);
    out.push(
      ui.box({ h: 6, w: "full", fill: "surface-3", radius: 3 }, [
        ui.box({
          h: 6,
          w: model.shownPercent(settings.words, pct) + "%",
          fill: color(settings, model.barLevel(settings.colors, pct, row.paceLevel)),
          radius: 3,
          layout: motion,
        }),
      ]),
    );
    if (row.reset)
      out.push(
        note(
          row.resetsAtMs > o.nowMs
            ? o.t("limits.resetsIn", { time: row.reset })
            : o.t("health.resetDue"),
          "text-base",
        ),
      );
    if (!compact || primary) out.push(prediction(o, row));
  }
  return ui.col(
    {
      key: (primary ? "limits-primary-" : "limits-secondary-") + row.id,
      gap: 5,
      w: width,
      layout: motion,
    },
    out,
  );
}

function limitCardNode(o, settings, card, prefs) {
  var id = card.providerId;
  var provider = card.provider;
  var t = o.t;
  var pinned = prefs.pinned.has(id);
  var folded = prefs.folded.has(card.key);
  var pending = provider.refreshing || (o.state.pending && o.state.pending[id]);
  var retry = provider.error && provider.error.retryAtMs;
  var waiting = finite(retry) && retry > o.nowMs;
  var latency = o.state.latency && o.state.latency[id];
  var header = [
    ui.text(card.name, {
      size: 13,
      weight: "semibold",
      color: color(settings, "provider"),
      grow: 1,
      truncate: true,
    }),
  ];
  if (folded && card.primary)
    header.push(ui.text(card.primary.value, { weight: "semibold", size: 13 }));
  header.push(
    action(
      o,
      "pin-" + card.key,
      t(pinned ? "health.unpin" : "health.pin"),
      function () {
        toggle(prefs.pinned, id);
        save(o, prefs);
      },
      pinned,
    ),
  );
  header.push(
    action(o, "fold-" + card.key, t(folded ? "health.expand" : "health.collapse"), function () {
      toggle(prefs.folded, card.key);
      o.bump();
    }),
  );
  var children = [ui.row({ gap: 4, align: "center", w: "full" }, header)];
  var facts = [
    note(
      t("health." + card.status),
      provider.error
        ? color(settings, "error")
        : card.status === "connected"
          ? "status-success"
          : "text-weak",
    ),
  ];
  if (waiting)
    facts.push(
      note(
        t("health.retry", { time: model.formatDuration(retry - o.nowMs, "compact") }),
        "status-warning",
      ),
    );
  if (card.current) facts.push(note(t("limits.current")));
  if (card.checked && finite(provider.okAtMs) && provider.okAtMs <= o.nowMs)
    facts.push(note(t("health.success", { time: card.checked })));
  if (finite(latency) && latency >= 0)
    facts.push(note(t("health.duration", { ms: Math.round(latency) })));
  if (!folded) {
    var primary = card.primary;
    var wide = !prefs.compact && o.width >= 540 && !!primary && card.rows.length > 1;
    var periods = [];
    if (primary)
      periods.push(
        limitRowNode(
          o,
          settings,
          primary,
          true,
          wide ? Math.floor((o.width - 62) * 0.4) : "full",
          prefs.compact,
        ),
      );
    var others = [];
    card.rows.forEach(function (row) {
      if (row !== primary)
        others.push(limitRowNode(o, settings, row, false, "full", prefs.compact));
    });
    if (others.length)
      periods.push(ui.col({ gap: 10, grow: wide ? 1 : 0, w: wide ? undefined : "full" }, others));
    var props = {
      key: "limits-periods",
      gap: 10,
      w: "full",
      enter: o.view.reducedMotion ? "none" : "fade slide-up spring:0.2",
      layout: !o.view.reducedMotion,
    };
    if (periods.length) children.push(wide ? ui.row(props, periods) : ui.col(props, periods));
    else children.push(note(t("panel.notChecked")));
  }
  children.push(
    ui.row({ gap: 8, align: "center", w: "full" }, [
      ui.row({ gap: 6, wrap: true, grow: 1, align: "center" }, facts),
      action(
        o,
        "refresh-" + card.key,
        t(pending ? "health.refreshing" : "health.refresh"),
        function () {
          o.refresh(id);
        },
        undefined,
        pending || waiting,
      ),
    ]),
  );
  return panel(o, card.key, children);
}

function limits(o) {
  var display = model.displayOf(o.snapshot);
  var settings = model.settingsOf(o.snapshot);
  var cards = cardsOf(o, display);
  var prefs = preferences(o);
  var nodes = [];
  if (!cards.length)
    nodes.push(ui.text(o.t("limits.none"), { size: 12, color: "text-weak", py: 8 }));
  else {
    var controls = [
      action(o, "density", o.t(prefs.compact ? "health.detailed" : "health.compact"), function () {
        prefs.compact = !prefs.compact;
        save(o, prefs);
      }),
    ];
    sorts.forEach(function (sort) {
      controls.push(
        action(
          o,
          "sort-" + sort,
          o.t("health." + sort),
          function () {
            prefs.sort = prefs.sort === sort ? "default" : sort;
            save(o, prefs);
          },
          prefs.sort === sort,
        ),
      );
    });
    nodes.push(
      ui.row({ key: "health-controls", gap: 4, w: "full", wrap: true, align: "center" }, controls),
    );
    cards.sort(function (a, b) {
      var pin = Number(prefs.pinned.has(b.providerId)) - Number(prefs.pinned.has(a.providerId));
      if (pin || prefs.sort === "default") return pin;
      if (prefs.sort === "reset")
        return a.nextReset === b.nextReset ? 0 : a.nextReset - b.nextReset;
      if (!a.primary || !b.primary) return Number(!!b.primary) - Number(!!a.primary);
      return (a.primary.percent - b.primary.percent) * (prefs.sort === "usage" ? 1 : -1);
    });
    cards.forEach(function (card) {
      nodes.push(limitCardNode(o, settings, card, prefs));
    });
    if (!prefs.compact) nodes.push(note(o.t("health.assumption")));
  }
  var strip = model.sessionStrip(o.snapshot, display.words);
  if (strip) {
    var parts = ["input", "cached", "output"].map(function (field) {
      return ui.col({ key: "limits-session-" + field, gap: 2, w: "32%" }, [
        ui.text(strip[field], { size: 17, weight: "semibold", color: "text-strong" }),
        ui.text(o.t("limits." + field), { size: 11, color: "text-base" }),
      ]);
    });
    nodes.push(
      panel(o, "limits-session", [
        ui.text(o.t(strip.tree ? "limits.sessionTree" : "limits.session"), {
          size: 12,
          weight: "semibold",
          color: "text-base",
        }),
        ui.row({ w: "full", justify: "between" }, parts),
      ]),
    );
  }
  return ui.col({ pad: 14, gap: 10, w: "full" }, nodes);
}

function summary(o) {
  var cards = o.snapshot ? cardsOf(o, model.displayOf(o.snapshot)) : [];
  var picked;
  var row;
  var best = -1;
  var ranks = { critical: 4, atRisk: 3, onTrack: 1 };
  cards.forEach(function (card) {
    card.rows.forEach(function (item) {
      if (!finite(item.percent)) return;
      var rank = item.forecast ? ranks[item.forecast.level] : item.percent <= 10 ? 2 : 0;
      var earlier =
        rank === best && rank >= 3 && item.forecast.until !== row.forecast.until
          ? (item.forecast.until || 0) < (row.forecast.until || 0)
          : rank === best && item.percent < row.percent;
      if (rank > best || earlier) {
        picked = card;
        row = item;
        best = rank;
      }
    });
  });
  var children = [
    ui.row({ gap: 8, w: "full", align: "center" }, [
      ui.text(picked ? picked.name : o.t("health.title"), {
        size: 14,
        weight: "semibold",
        grow: 1,
        truncate: true,
      }),
      action(o, "open", o.t("view.limits"), function () {
        o.go("limits");
      }),
    ]),
  ];
  if (picked) {
    children.push(limitRowNode(o, model.settingsOf(o.snapshot), row, true, "full", false));
    if (picked.status !== "connected") children.push(note(o.t("health." + picked.status)));
    if (row.forecast && row.percent > 0) children.push(note(o.t("health.assumption")));
    if (picked.current && best >= 3) {
      var alternative = cards.find(function (card) {
        return (
          card.providerId !== picked.providerId &&
          card.current &&
          card.status === "connected" &&
          card.primary &&
          card.primary.percent > 20 &&
          card.rows.every(function (item) {
            return item.forecast && item.forecast.level === "onTrack";
          })
        );
      });
      if (alternative)
        children.push(
          note(o.t("health.alternative", { name: alternative.name }), "status-success"),
        );
    }
  } else children.push(note(o.t(cards.length ? "health.insufficient" : "limits.none")));
  return panel(o, "health-summary", children);
}

module.exports = { limits: limits, summary: summary };
