/* Market Moods research: chart drawing for the Buffett Letters page. Pure string builders (SVG markup in,
   no DOM), so the build script can draw the default charts into the page and the browser can redraw them. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BuffettCharts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var INK = "#f4ecf7", INK2 = "rgba(244,236,247,.72)", GRID = "rgba(244,236,247,.12)", BG = "#0a0610";
  var COLORS = ["#338ced", "#d28e05", "#e24d8b"], DASH = ["", "7 4", "2 4"];
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function money(v) { return (v < 0 ? "−$" : "$") + Math.round(Math.abs(v)).toLocaleString("en-US"); }
  function short(v) {
    var a = Math.abs(v), s = v < 0 ? "−$" : "$";
    if (a >= 1e12) return s + (a / 1e12).toFixed(a >= 1e13 ? 0 : 1) + "T";
    if (a >= 1e9) return s + (a / 1e9).toFixed(a >= 1e10 ? 0 : 1) + "B";
    if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 0 : 2) + "M";
    if (a >= 1e3) return s + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + "K";
    return s + a.toFixed(0);
  }
  function pct(v, d) { return (v * 100).toFixed(d === undefined ? 1 : d).replace(/\.0+$/, "") + "%"; }
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  /* geometry shared by the drawing and the hover layer */
  function lineGeom(w, h, series) {
    var narrow = w < 480, m = { l: 52, r: narrow ? 66 : 150, t: 14, b: 30 };
    var n = series[0].values.length - 1, max = 0;
    series.forEach(function (s) { s.values.forEach(function (v) { if (v > max) max = v; }); });
    max = niceMax(max);
    var pw = Math.max(10, w - m.l - m.r), ph = h - m.t - m.b;
    return { m: m, n: n, max: max, narrow: narrow, pw: pw, ph: ph,
      x: function (i) { return m.l + (n ? i / n : 0) * pw; }, y: function (v) { return m.t + ph - (v / max) * ph; } };
  }
  /* series: [{name, values[]}], up to three. opts.band = shade between series 0 and 1, with a label. */
  function lineChart(w, h, series, opts) {
    opts = opts || {};
    var g = lineGeom(w, h, series), o = [], i;
    o.push('<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + esc(opts.label || "Line chart") + '">');
    for (i = 0; i <= 4; i++) {
      var v = g.max * i / 4, yy = g.y(v);
      o.push('<line x1="' + g.m.l + '" x2="' + (g.m.l + g.pw) + '" y1="' + yy + '" y2="' + yy + '" stroke="' + (i ? GRID : INK2) + '" stroke-width="1"/>');
      o.push('<text x="' + (g.m.l - 8) + '" y="' + (yy + 4) + '" text-anchor="end">' + short(v) + "</text>");
    }
    var ticks = g.n <= 10 ? g.n : 5;
    for (i = 0; i <= ticks; i++) {
      var yr = Math.round(g.n * i / ticks);
      o.push('<text x="' + g.x(yr) + '" y="' + (h - 8) + '" text-anchor="' + (i === 0 ? "start" : i === ticks ? "end" : "middle") + '">' + (i === 0 ? "Year 0" : yr) + "</text>");
    }
    var path = function (vals) { return vals.map(function (v, k) { return (k ? "L" : "M") + g.x(k).toFixed(1) + " " + g.y(v).toFixed(1); }).join(""); };
    if (opts.band && series.length > 1) {
      var back = series[1].values.map(function (v, k) { return "L" + g.x(k).toFixed(1) + " " + g.y(v).toFixed(1); }).reverse().join("");
      o.push('<path d="' + path(series[0].values) + back + 'Z" fill="' + INK + '" fill-opacity=".09"/>');
    }
    var ends = series.map(function (s, k) { return { k: k, y: g.y(s.values[g.n]), s: s }; }).sort(function (a, b) { return a.y - b.y; });
    for (i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 30) ends[i].y = ends[i - 1].y + 30;
    var over = ends.length ? ends[ends.length - 1].y - (h - g.m.b) : 0;
    if (over > 0) ends.forEach(function (e) { e.y -= over; });
    series.forEach(function (s, k) {
      o.push('<path d="' + path(s.values) + '" fill="none" stroke="' + COLORS[k] + '" stroke-width="2"' + (DASH[k] ? ' stroke-dasharray="' + DASH[k] + '"' : "") + ' stroke-linejoin="round"/>');
      o.push('<circle cx="' + g.x(g.n) + '" cy="' + g.y(s.values[g.n]) + '" r="4" fill="' + COLORS[k] + '" stroke="' + BG + '" stroke-width="2"/>');
    });
    ends.forEach(function (e) {
      var x = g.x(g.n) + 10;
      if (g.narrow) o.push('<text class="lbl" x="' + x + '" y="' + (e.y + 4) + '">' + short(e.s.values[g.n]) + "</text>");
      else o.push('<text class="lbl" x="' + x + '" y="' + (e.y - 2) + '">' + esc(e.s.name) + '</text><text x="' + x + '" y="' + (e.y + 13) + '">' + money(e.s.values[g.n]) + "</text>");
    });
    if (opts.band && series.length > 1 && g.n > 1) {
      var mid = Math.round(g.n * 0.8), ym = (g.y(series[0].values[mid]) + g.y(series[1].values[mid])) / 2;
      if (Math.abs(g.y(series[0].values[mid]) - g.y(series[1].values[mid])) > 18) o.push('<text class="lbl" x="' + (g.x(mid) - 6) + '" y="' + (ym + 4) + '" text-anchor="end">' + esc(opts.band) + "</text>");
    }
    o.push('<g class="hov"></g></svg>');
    return o.join("");
  }
  /* 7.3: estimated value beside implied price, with a parity line at the value */
  function valueBars(w, h, V, P) {
    var m = { l: 52, r: 16, t: 26, b: 34 }, max = niceMax(Math.max(V, P) * 1.08), pw = w - m.l - m.r, ph = h - m.t - m.b;
    var y = function (v) { return m.t + ph - (v / max) * ph; }, bw = Math.min(110, pw * 0.26), o = [], i;
    var x1 = m.l + pw * 0.3 - bw / 2, x2 = m.l + pw * 0.7 - bw / 2;
    o.push('<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Bar chart comparing estimated value with implied price">');
    o.push('<defs><pattern id="hx" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="' + COLORS[1] + '"/><line x1="0" y1="0" x2="0" y2="6" stroke="' + BG + '" stroke-width="2"/></pattern></defs>');
    for (i = 0; i <= 4; i++) { var v = max * i / 4; o.push('<line x1="' + m.l + '" x2="' + (w - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (i ? GRID : INK2) + '"/><text x="' + (m.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + short(v) + "</text>"); }
    var bar = function (x, v, fill) { var t = y(v), hh = m.t + ph - t, r = Math.min(4, hh); return '<path d="M' + x + " " + (m.t + ph) + "V" + (t + r) + "q0 -" + r + " " + r + " -" + r + "h" + (bw - 2 * r) + "q" + r + " 0 " + r + " " + r + "V" + (m.t + ph) + 'Z" fill="' + fill + '"/>'; };
    o.push(bar(x1, V, COLORS[0]) + bar(x2, P, "url(#hx)"));
    o.push('<line x1="' + m.l + '" x2="' + (w - m.r) + '" y1="' + y(V) + '" y2="' + y(V) + '" stroke="' + INK + '" stroke-width="1.5" stroke-dasharray="6 4"/>');
    o.push('<text class="lbl" x="' + (w - m.r) + '" y="' + (y(V) - 7) + '" text-anchor="end">Parity (S = 1.00)</text>');
    o.push('<text class="lbl" x="' + (x1 + bw / 2) + '" y="' + (Math.min(y(V), y(P)) - 26 < m.t ? y(V) + 18 : y(V) - 26) + '" text-anchor="middle"></text>');
    o.push('<text class="lbl" x="' + (x1 + bw / 2) + '" y="' + (h - 12) + '" text-anchor="middle">Estimated value ' + money(V) + "</text>");
    o.push('<text class="lbl" x="' + (x2 + bw / 2) + '" y="' + (h - 12) + '" text-anchor="middle">Implied price ' + money(P) + "</text>");
    o.push("</svg>");
    return o.join("");
  }
  /* 7.4: two horizontal bars on one shared scale */
  function yieldBars(w, rows) {
    var h = 150, m = { l: 96, r: 70, t: 10, b: 26 }, max = 0, o = [], pw = w - m.l - m.r;
    rows.forEach(function (r) { if (r.value !== null && r.value > max) max = r.value; });
    max = niceMax(max || 1);
    o.push('<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Bar chart of simple incremental earnings yield for two companies">');
    for (var i = 0; i <= 4; i++) { var x = m.l + pw * i / 4; o.push('<line x1="' + x + '" x2="' + x + '" y1="' + m.t + '" y2="' + (h - m.b) + '" stroke="' + (i ? GRID : INK2) + '"/><text x="' + x + '" y="' + (h - 8) + '" text-anchor="middle">' + pct(max * i / 4, 0) + "</text>"); }
    rows.forEach(function (r, k) {
      var y = m.t + 14 + k * 50, bw = r.value === null ? 0 : Math.max(0, r.value / max * pw), rr = Math.min(4, bw);
      o.push('<text class="lbl" x="' + (m.l - 10) + '" y="' + (y + 19) + '" text-anchor="end">' + esc(r.name) + "</text>");
      if (bw > 0) o.push('<path d="M' + m.l + " " + y + "h" + (bw - rr) + "q" + rr + " 0 " + rr + " " + rr + "v" + (28 - 2 * rr) + "q0 " + rr + " -" + rr + " " + rr + "H" + m.l + 'Z" fill="' + (k ? "url(#hy)" : COLORS[0]) + '"/>');
      o.push('<text class="lbl" x="' + (m.l + bw + 8) + '" y="' + (y + 19) + '">' + (r.value === null ? "n/a" : pct(r.value)) + "</text>");
    });
    o.push('<defs><pattern id="hy" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="' + COLORS[1] + '"/><line x1="0" y1="0" x2="0" y2="6" stroke="' + BG + '" stroke-width="2"/></pattern></defs></svg>');
    return o.join("");
  }
  return { lineChart: lineChart, lineGeom: lineGeom, valueBars: valueBars, yieldBars: yieldBars, money: money, short: short, pct: pct, COLORS: COLORS, DASH: DASH, esc: esc };
});
