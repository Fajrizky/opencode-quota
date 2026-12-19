"use strict";

const ui = require("@opencode/ui");
const model = require("./gui-model");

function selection(o) {
  if (!o.state.insights) o.state.insights = {};
  return o.state.insights;
}

function choose(o, field, value) {
  return function () {
    selection(o)[field] = value;
    o.bump();
  };
}

function control(o, key, label, onPress) {
  return {
    key: "insights-" + key,
    role: "button",
    label: label,
    help: label,
    focusable: true,
    hover: "surface-hover",
    press: "surface-press",
    hoverTransition: o.view.reducedMotion ? "instant" : 0.09,
    radius: 6,
    onPress: onPress,
  };
}

function detail(o, key, children) {
  var props = { key: key, gap: 6, w: "full" };
  if (!o.view.reducedMotion) {
    props.enter = "fade slide-up spring:0.19:0";
    props.layout = true;
  }
  return ui.col(props, children);
}

function body(nodes) {
  return ui.col({ pad: 14, gap: 10, w: "full" }, nodes);
}

function card(key, children) {
  return ui.col(
    {
      key: key,
      w: "full",
      gap: 9,
      pad: 12,
      radius: 8,
      fill: "surface-1",
      border: "border-weak",
    },
    children,
  );
}

function note(text) {
  return ui.text(text, { size: 11, color: "text-base", wrap: true });
}

function title(text) {
  return ui.text(text, { size: 12, weight: "semibold", color: "text-strong", wrap: true });
}

function pair(label, value) {
  return ui.row({ w: "full", align: "center", gap: 6 }, [
    ui.text(label, {
      size: 12,
      color: "text-base",
      grow: 1,
      truncate: true,
      noWrap: true,
      help: label,
    }),
    title(value),
  ]);
}

function meter(o, share, color) {
  return ui.box({ w: "full", h: 5, radius: 3, fill: "surface-3" }, [
    ui.box({
      w: Math.min(100, share * 100) + "%",
      h: 5,
      radius: 3,
      fill: color,
      layout: !o.view.reducedMotion,
    }),
  ]);
}

function dateKey(date) {
  var m = date.getMonth() + 1;
  var d = date.getDate();
  return date.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
}

function amount(o, mode, row) {
  if (mode === "tokens") return model.formatTokens(row.tokens);
  if (row.tokens > 0 && row.tokens === row.unpricedTokens) return o.t("usage.noPrice");
  return model.formatUsd(row.costUsd);
}

// Empty days are zero only within the server's explicit calendar. A provider's
// sparse model days must be projected onto that calendar, not onto UTC dates.
function calendar(o, view) {
  var report = o.report;
  var now = new Date(o.nowMs);
  var today = dateKey(now);
  var yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  var prior = dateKey(yesterday);
  var rows = [];
  var dates = new Map();
  var days = report.days || [];
  for (var i = 0; i < days.length; i++) {
    var date = days[i].date;
    if (date > today) continue;
    var row = o.providerId ? { date: date, tokens: 0, costUsd: 0, unpricedTokens: 0 } : days[i];
    rows.push(row);
    dates.set(date, row);
  }
  var missing = new Set();
  var models = report.models || [];
  for (var m = 0; m < models.length; m++) {
    var item = models[m];
    if (o.providerId && item.providerID !== o.providerId) continue;
    if ((!item.days || !item.days.length) && item.tokens) {
      if (o.providerId) return { rows: [] };
      missing.add(item.providerID);
    }
    if (!o.providerId) continue;
    var sparse = item.days || [];
    for (var j = 0; j < sparse.length; j++) {
      var day = sparse[j];
      var target = dates.get(day.date);
      if (!target) continue;
      target.tokens += day.tokens;
      target.costUsd += day.costUsd;
      if (day.priced === false) target.unpricedTokens += day.tokens;
    }
  }
  var rolling = report.range === "24h";
  var coversYesterday =
    !rolling && (report.sinceMs === undefined || report.sinceMs <= yesterday.getTime());
  return {
    rows: rows,
    today: rolling ? undefined : dates.get(today),
    yesterday: coversYesterday && dates.has(today) ? dates.get(prior) : undefined,
    series: view.chart.series.filter(function (series) {
      return !missing.has(series.providerID);
    }),
  };
}

function change(o, cal, mode) {
  if (!cal.today || !cal.yesterday) return "";
  if (mode === "cost" && (cal.today.unpricedTokens || cal.yesterday.unpricedTokens)) return "";
  var field = mode === "cost" ? "costUsd" : "tokens";
  var previous = cal.yesterday[field];
  if (!(previous > 0)) return "";
  var delta = cal.today[field] / previous - 1;
  var sign = delta === 0 ? "" : delta > 0 ? "+" : "−";
  return o.t("insights.change", { change: sign + model.formatShare(Math.abs(delta)) });
}

function link(o, id, label) {
  return ui.button({
    key: "insights-go-" + id,
    text: label,
    size: "small",
    variant: "ghost",
    onPress: function () {
      o.go(id);
    },
  });
}

function summary(o, view, cal, mode) {
  var label = o.t(mode === "cost" ? "usage.apiEstimate" : "usage.processedTokens");
  var period = {
    costUsd: view.costUsd,
    tokens: view.tokens.processed,
    unpricedTokens: view.unpricedShare === 1 ? view.tokens.processed : undefined,
  };
  var value = amount(o, mode, period);
  var props = control(o, "go-" + mode, label + " · " + value, function () {
    o.go(mode);
  });
  props.w = Math.floor((o.width - 38) / 2);
  props.fill = "surface-1";
  props.border = "border-weak";
  props.pad = 11;
  props.gap = 5;
  var children = [
    title(label + "  ›"),
    ui.text(value, { size: 21, weight: "bold", color: "text-strong", wrap: true }),
  ];
  if (cal.today) {
    children.push(ui.divider(), note(o.t("insights.today")), title(amount(o, mode, cal.today)));
    var diff = change(o, cal, mode);
    if (diff) children.push(note(diff));
    else if (cal.yesterday)
      children.push(note(o.t("insights.yesterday") + " · " + amount(o, mode, cal.yesterday)));
  }
  return ui.col(props, children);
}

function overview(o) {
  var t = o.t;
  var nodes = [];
  if (o.risk) nodes.push(o.risk);
  var links = [link(o, "limits", t("view.limits")), link(o, "agents", t("insights.agents"))];
  if (o.report) {
    var view = model.usageView(o.report, "tokens", o.providerId, o.snapshot);
    if (view.tokens.processed || view.requests) {
      var cal = calendar(o, view);
      nodes.push(
        title(t("insights.period")),
        ui.row({ gap: 10, w: "full" }, [
          summary(o, view, cal, "cost"),
          summary(o, view, cal, "tokens"),
        ]),
      );
      if (view.unpricedShare)
        nodes.push(note(t("usage.unpriced", { share: model.formatShare(view.unpricedShare) })));
      if (o.report.range === "24h") nodes.push(note(t("insights.rolling")));
      var top = ranking(o, "agent", "tokens").rows[0];
      if (top)
        nodes.push(
          card("insights-leader", [
            title(t("insights.agents") + " · " + t("view.tokens")),
            pair(top.name, model.formatTokens(top.tokens)),
          ]),
        );
      else if (!o.report.agents) nodes.push(note(t("insights.missing")));
    } else nodes.push(note(t("usage.empty")));
  }
  nodes.push(ui.row({ gap: 6 }, links));
  return body(nodes);
}

function dayButton(o, day, peak, selected, field) {
  var text = day.date + " · " + amount(o, o.mode, day);
  var props = control(o, "day-" + day.date, text, choose(o, "day", day.date));
  props.w = Math.floor((o.width - 84) / 7);
  props.h = 29;
  props.center = true;
  props.border = selected ? "accent" : "border-weak";
  props.borderWidth = selected ? 2 : 1;
  props.selected = selected;
  var share = peak ? day[field] / peak : 0;
  return ui.box(props, [
    ui.box({
      w: "full",
      h: "full",
      radius: 5,
      fill: "accent",
      opacity: share ? 0.08 + 0.28 * Math.sqrt(share) : 0,
    }),
    ui.text(day.date.slice(-2), {
      size: 11,
      weight: selected ? "bold" : "medium",
      color: "text-strong",
    }),
  ]);
}

function spark(values, color) {
  var max = 0;
  for (var i = 0; i < values.length; i++) max = Math.max(max, values[i]);
  var bars = values.map(function (v) {
    return ui.box({
      w: 3,
      h: v && max ? Math.max(3, Math.round((22 * v) / max)) : 2,
      radius: 1,
      fill: v ? color : "border-weak",
    });
  });
  return ui.row({ gap: 1, h: 22, align: "end" }, bars);
}

function activity(o, view, cal) {
  var t = o.t;
  var rows = cal.rows;
  if (!rows.length) return [note(t("insights.days"))];
  var field = o.mode === "cost" ? "costUsd" : "tokens";
  var peak = 0;
  var index = rows.length - 1;
  var picked = selection(o).day;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].date === picked) index = i;
    peak = Math.max(peak, rows[i][field]);
  }
  // Page from the newest date so the most recent four weeks stay together.
  var end = rows.length - Math.floor((rows.length - index - 1) / 28) * 28;
  var start = Math.max(0, end - 28);
  var current = rows[index];
  var heading = [
    ui.text(rows[start].date + " – " + rows[end - 1].date, {
      size: 11,
      grow: 1,
      color: "text-base",
    }),
  ];
  if (start)
    heading.push(
      ui.button({
        key: "insights-prev",
        text: "‹",
        label: t("insights.earlier"),
        help: t("insights.earlier"),
        size: "small",
        onPress: choose(o, "day", rows[start - 1].date),
      }),
    );
  if (end < rows.length)
    heading.push(
      ui.button({
        key: "insights-next",
        text: "›",
        label: t("insights.later"),
        help: t("insights.later"),
        size: "small",
        onPress: choose(o, "day", rows[end].date),
      }),
    );
  var nodes = [ui.row({ gap: 4, align: "center", w: "full" }, heading)];
  for (var j = start; j < end; j += 7) {
    var cells = [];
    for (var d = j; d < Math.min(j + 7, end); d++) {
      cells.push(dayButton(o, rows[d], peak, d === index, field));
    }
    nodes.push(ui.row({ gap: 4 }, cells));
  }
  nodes.push(
    detail(o, "insights-value-" + current.date, [
      pair(
        current.date,
        amount(o, "cost", current) +
          "  ·  " +
          model.formatCount(current.tokens) +
          " " +
          t("view.tokens"),
      ),
    ]),
  );
  if (o.report.range === "24h") nodes.push(note(t("insights.rolling")));
  else if (cal.today) nodes.push(note(t("insights.partial")));
  var diff = change(o, cal, o.mode);
  if (diff) nodes.push(title(diff));
  if (cal.series.length) nodes.push(ui.divider(), title(t("insights.providers")));
  for (var s = 0; s < cal.series.length; s++) {
    var series = cal.series[s];
    var name = model.usageProviderName(series.providerID, o.report, o.snapshot);
    var values = series.values.slice(start, end);
    var sum = 0;
    for (var v = 0; v < values.length; v++) sum += values[v];
    var value = o.mode === "cost" ? model.formatUsd(sum) : model.formatTokens(sum);
    if (o.mode === "cost" && !sum) {
      for (var p = 0; p < view.providers.length; p++) {
        var provider = view.providers[p];
        if (provider.providerID === series.providerID && provider.unpricedTokens > 0) {
          value = provider.unpricedTokens === provider.tokens ? t("usage.noPrice") : "—";
        }
      }
    }
    var color =
      ["accent", "status-info", "status-success", "status-warning", "status-danger"][
        series.color
      ] || "text-weak";
    nodes.push(
      ui.row({ gap: 8, align: "center", w: "full" }, [
        ui.text(name, {
          size: 12,
          color: "text-base",
          truncate: true,
          grow: 1,
          noWrap: true,
          help: name,
        }),
        spark(values, color),
        title(value),
      ]),
    );
  }
  return nodes;
}

function analytics(o) {
  var t = o.t;
  if (!o.report) return card("insights-analytics", [note(t("insights.days"))]);
  var view = model.usageView(o.report, o.mode, o.providerId, o.snapshot);
  if (!view.tokens.processed && !view.requests)
    return card("insights-analytics", [note(t("usage.empty"))]);
  var nodes = [title(t("insights.activity") + " · " + t("view." + o.mode))].concat(
    activity(o, view, calendar(o, view)),
  );
  var input = view.tokens.cachedInput + view.tokens.uncachedInput;
  var ratio = input ? view.tokens.cachedInput / input : undefined;
  nodes.push(ui.divider(), pair(t("insights.cache"), input ? model.formatShare(ratio) : "—"));
  if (input) nodes.push(meter(o, ratio, "status-success"));
  var savings = o.report.totals && o.report.totals.cacheSavingsUsd;
  if (o.providerId) nodes.push(note(t("insights.scope")));
  else
    nodes.push(
      pair(
        t("insights.saved"),
        typeof savings === "number" && view.unpricedShare !== 1 ? model.formatUsd(savings) : "—",
      ),
    );
  if (view.unpricedShare) nodes.push(note(t("insights.priced")));
  return card("insights-analytics", nodes);
}

function bucket(id, name) {
  return {
    id: id,
    name: name,
    tokens: 0,
    costUsd: 0,
    requests: 0,
    input: 0,
    cache: 0,
    output: 0,
    unpricedTokens: 0,
    children: { index: new Map(), list: [] },
    roles: new Map(),
  };
}

function group(groups, id, name) {
  if (!groups.index.has(id)) {
    var row = bucket(id, name);
    groups.index.set(id, row);
    groups.list.push(row);
  }
  return groups.index.get(id);
}

function addRole(row, entry) {
  if (!row.roles.has(entry.role)) row.roles.set(entry.role, bucket(entry.role, entry.role));
  add(row.roles.get(entry.role), entry);
}

function add(row, entry) {
  row.tokens += entry.tokens.processed;
  row.costUsd += entry.costUsd;
  row.unpricedTokens += entry.unpricedTokens;
  row.cache += entry.tokens.cachedInput;
  row.input += entry.tokens.uncachedInput;
  row.output += entry.tokens.output;
  row.requests += entry.requests;
}

function ordered(groups, field) {
  return groups.list.sort(function (a, b) {
    return (
      b[field] - a[field] || b.tokens - a.tokens || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    );
  });
}

function ranking(o, by, mode) {
  var entries = o.report.agents || [];
  var total = bucket("total", "");
  var field = mode === "tokens" ? "tokens" : "costUsd";
  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    if (o.providerId && o.providerId !== entry.providerID) continue;
    var agent = entry.agent || o.t("insights.unknown");
    var id = entry.providerID + "/" + entry.modelID;
    var name =
      entry.modelID + " · " + model.usageProviderName(entry.providerID, o.report, o.snapshot);
    var models = by === "model";
    var row = group(total.children, models ? id : agent, models ? name : agent);
    add(total, entry);
    add(row, entry);
    add(group(row.children, models ? agent : id, models ? agent : name), entry);
    addRole(total, entry);
    addRole(row, entry);
  }
  return { rows: ordered(total.children, field), total: total, field: field };
}

function split(o, row, mode) {
  var parts = ["parent", "child"].map(function (role) {
    var value = row.roles.get(role) || bucket(role, role);
    return o.t("insights." + role) + "  " + amount(o, mode, value);
  });
  return note(parts.join("     ·     "));
}

function metrics(o, row) {
  return note(
    o.t("usage.uncachedInput") +
      " " +
      model.formatTokens(row.input) +
      " · " +
      o.t("usage.cachedInput") +
      " " +
      model.formatTokens(row.cache) +
      " · " +
      o.t("usage.output") +
      " " +
      model.formatTokens(row.output) +
      " · " +
      o.t("usage.requests") +
      " " +
      model.formatCount(row.requests),
  );
}

function rankRow(o, result, row, by, mode, index) {
  var id = "rank-" + by + "-" + row.id;
  var open = selection(o).open === id;
  var value = amount(o, mode, row);
  var props = control(o, id, row.name + " · " + value, choose(o, "open", open ? undefined : id));
  props.selected = open;
  props.w = "full";
  props.gap = 6;
  props.pad = 7;
  props.layout = !o.view.reducedMotion;
  var max = result.rows[0][result.field];
  var summary = [pair((open ? "▾  " : "▸  ") + (index + 1) + ".  " + row.name, value)];
  if (max) summary.push(meter(o, row[result.field] / max, "accent"));
  var nodes = [ui.col(props, summary)];
  if (open) {
    var details = [
      title(row.name),
      pair(o.t("usage.processedTokens"), model.formatCount(row.tokens)),
      pair(o.t("usage.apiEstimate"), amount(o, "cost", row)),
      metrics(o, row),
      split(o, row, mode),
    ];
    if (row.unpricedTokens)
      details.push(
        note(o.t("usage.unpriced", { share: model.formatShare(row.unpricedTokens / row.tokens) })),
      );
    var children = ordered(row.children, result.field);
    for (var i = 0; i < children.length; i++) {
      var item = children[i];
      details.push(
        ui.divider(),
        title(item.name),
        note(
          amount(o, "cost", item) +
            " · " +
            model.formatCount(item.tokens) +
            " " +
            o.t("view.tokens"),
        ),
        metrics(o, item),
      );
    }
    nodes.push(detail(o, "insights-detail-" + id, details));
  }
  return ui.col(
    { key: "insights-group-" + id, gap: 6, w: "full", layout: !o.view.reducedMotion },
    nodes,
  );
}

function toggle(o, field, id, label, selected) {
  return ui.button({
    key: "insights-" + id,
    size: "small",
    text: label,
    pressed: selected,
    variant: selected ? "primary" : "ghost",
    onPress: choose(o, field, id),
  });
}

function agents(o) {
  var t = o.t;
  if (!o.report || !Array.isArray(o.report.agents)) return body([note(t("insights.missing"))]);
  var state = selection(o);
  var by = state.by || "agent";
  var mode = state.mode || "tokens";
  var result = ranking(o, by, mode);
  if (!result.rows.length) return body([note(t("usage.empty"))]);
  var total = result.total;
  var controls = ui.row({ gap: 6, wrap: true, w: "full", justify: "between" }, [
    ui.row({ gap: 2 }, [
      toggle(o, "by", "agent", t("insights.agent"), by === "agent"),
      toggle(o, "by", "model", t("insights.model"), by === "model"),
    ]),
    ui.row({ gap: 2 }, [
      toggle(o, "mode", "tokens", t("view.tokens"), mode === "tokens"),
      toggle(o, "mode", "cost", t("view.cost"), mode === "cost"),
    ]),
  ]);
  var stats = [
    pair(t("usage.processedTokens"), model.formatCount(total.tokens)),
    pair(t("usage.apiEstimate"), amount(o, "cost", total)),
    metrics(o, total),
    ui.divider(),
    split(o, total, mode),
  ];
  if (total.unpricedTokens)
    stats.push(
      note(t("usage.unpriced", { share: model.formatShare(total.unpricedTokens / total.tokens) })),
    );
  var rows = result.rows.map(function (row, i) {
    return rankRow(o, result, row, by, mode, i);
  });
  return body([controls, card("insights-total", stats), card("insights-ranking", rows)]);
}

module.exports = { overview: overview, agents: agents, analytics: analytics };
