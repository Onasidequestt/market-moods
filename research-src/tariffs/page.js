/* tariffs page: reads ../data/tariffs.json and draws everything. Uses MM from tools-shared/kit.js.
   TF_MARKS (the dated tariff steps drawn on the charts) is written into the page by build.mjs from actions.json.
   Money in the data file is in millions of dollars. Colors: blue = now / imports, grey = 2024, amber = duties,
   teal = exports, pink (hatched) = refunds. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var C = { now: "var(--c-small)", base: "var(--c-rest)", duty: "var(--c-pens)", exp: "var(--c-funds)", refund: "var(--c-hedge)", gap: "var(--c-foreign)", y25: "var(--c-pens)" };
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var BASE = "2024";

  /* millions of dollars -> "$29.3 billion" / "$850 million" (short: "$29.3B" / "$850M") */
  function money(v, short) {
    var a = Math.abs(v), sg = v < 0 ? "−\u2060" : "";      // a negative amount keeps its minus sign; the joiner keeps the sign on the same line as the number
    if (a >= 1e6) return sg + "$" + MM.num(a / 1e6, 2) + (short ? "T" : " trillion");
    if (a >= 1000) return sg + "$" + MM.num(a / 1000, a >= 100000 ? 0 : 1) + (short ? "B" : " billion");
    return sg + "$" + MM.num(a, 0) + (short ? "M" : " million");
  }
  function sm(k) { return k === 1 ? "the same month of " : "the same months of "; }
  function Sm(k) { return k === 1 ? "Same month of " : "Same months of "; }
  function smoney(v, short) { return (v > 0 ? "+" : "") + money(v, short); }
  function bn(v, d) { return (v < 0 ? "−" : "") + "$" + MM.num(Math.abs(v), d == null ? 1 : d) + "B"; }      // billions, for charts
  function r1(v) { return Math.round(v * 10) / 10; }
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  /* axis ticks in steps of 1, 2 or 5 (times a power of ten), with the decimals those steps need: no label is ever
     a rounded copy of another */
  function ticks(lo, hi, want) {
    var span = hi - lo || 1, mag = Math.pow(10, Math.floor(Math.log(span / want) / Math.LN10)), step = mag, out = [], i;
    [1, 2, 5, 10].some(function (m) { step = m * mag; return span / step <= want + .5; });
    for (i = Math.floor(lo / step + 1e-9); i <= Math.ceil(hi / step - 1e-9); i++) out.push(+(i * step).toFixed(8));
    return { t: out, dec: Math.max(0, -Math.floor(Math.log(step) / Math.LN10 + 1e-9)) };
  }
  function mon(m) { return MONTHS[+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
  function monS(m) { return MM.month(m + "-01"); }
  function pc(v, d) { return MM.pct(v, d == null ? 1 : d); }
  function spc(v, d) { return MM.signed(v, d == null ? 1 : d); }
  function pts(v) { var r = +v.toFixed(1); return (r > 0 ? "+" : r < 0 ? "−" : "") + MM.num(r, 1) + " pts"; }
  function sum(a, i0, i1) { var t = 0; for (var i = i0; i <= i1; i++) t += a[i] || 0; return t; }
  function span(a, b) { return a.slice(0, 4) === b.slice(0, 4) ? MONTHS[+a.slice(5) - 1] + " to " + mon(b) : mon(a) + " to " + mon(b); }
  function idxOf(M, m) { return M.indexOf(m); }
  function txt(id, t) { var e = $(id); if (e) e.textContent = t; }
  function fill(id, rows) { var b = $(id); b.textContent = ""; rows.forEach(function (r) { var tr = h("tr"); r.forEach(function (c, i) { tr.appendChild(h("td", { cls: i ? "n" : "", text: c })); }); b.appendChild(tr); }); }

  /* ---- one chart for the whole page ----
     plot(box, o): o.x = month labels; o.series = [{name, color, v:[number|null], kind:"line"|"bar"|"stack", hatch}]
     (bars: one series, or "stack" series piled up, negatives below zero); o.fmt(v, decimals): decimals is given for
     axis labels only; o.marks = [{m, t, no}] drawn as numbered dashed lines; o.zero; o.pad; o.xTick(label, i) ->
     text|null; o.tipTitle(label); o.tip(i) -> rows that replace the series rows; o.hasKey: the panel has its own
     key. Lines break at nulls. On a phone the end labels go and a key with the latest values is added instead. */
  var touchTip = 0, navUpd = null, byTouch = 0;
  function dropTip() { touchTip = 0; MM.hideTip(); var a = document.activeElement; if (a && a.classList && (a.classList.contains("tf-row") || a.classList.contains("tf-pair"))) a.blur(); }      // blur, so a second tap on the same row shows it again
  document.addEventListener("pointerdown", function (e) { byTouch = e.pointerType === "touch" ? 1 : 0; if (byTouch && !(e.target.closest && e.target.closest(".tf-row, .tf-pair, .sm-chart"))) dropTip(); }, true);
  document.addEventListener("keydown", function () { byTouch = 0; }, true);
  window.addEventListener("scroll", function () { if (byTouch || touchTip) dropTip(); }, { passive: true });
  /* a row or cell with a tooltip: hover and keyboard focus through the kit, and a tap shows it too */
  function tipRow(el, make) { MM.tipOn(el, make); el.addEventListener("click", function (e) { if (!byTouch) return; var r = el.getBoundingClientRect(); MM.showTip(make(), e.clientX || r.left + r.width / 2, r.top); touchTip = 1; }); }
  function plot(box, o) {
    var n = o.x.length;
    function draw() {
      var w = Math.max(240, box.clientWidth), small = w < 560, ht = small ? 250 : (o.height || 330), lines = o.series.filter(function (q) { return (q.kind || "line") === "line"; });
      var mL = o.mL || 52, mR = small || !lines.length || o.noEnd ? 12 : (o.mR || 150), mB = 26, pw = w - mL - mR;
      var lo = Infinity, hi = -Infinity, stacks = o.series.filter(function (q) { return q.kind === "stack"; }), i, k;
      o.series.forEach(function (q) { if (q.kind !== "stack") q.v.forEach(function (v) { if (v == null) return; if (v < lo) lo = v; if (v > hi) hi = v; }); });
      if (stacks.length) for (i = 0; i < n; i++) { var up = 0, dn = 0; stacks.forEach(function (q) { var v = q.v[i] || 0; if (v >= 0) up += v; else dn += v; }); if (up > hi) hi = up; if (dn < lo) lo = dn; }
      if (o.pad != null) { lo = Math.min(lo, o.pad); hi = Math.max(hi, o.pad); }
      var TK = ticks(lo, hi, small ? 4 : 6), T = TK.t; lo = T[0]; hi = T[T.length - 1];
      var bars = o.series.some(function (q) { return q.kind === "bar" || q.kind === "stack"; }), slot = pw / (bars ? n : n - 1);
      var X = function (i) { return bars ? mL + slot * (i + .5) : mL + slot * i; };
      // numbered date badges: each sits on its own line; badges that would touch go on a second or third row
      var mk = [], rowX = []; (o.marks || []).forEach(function (m) { var i = o.x.indexOf(m.m); if (i >= 0) mk.push({ m: m, x: bars ? X(i) - slot / 2 : X(i) }); });
      mk.forEach(function (p) { var r = 0; while (rowX[r] != null && p.x - rowX[r] < 19) r++; p.r = r; rowX[r] = p.x; });
      var mT = o.marks ? 23 + 19 * Math.max(0, rowX.length - 1) : 12, ph = ht - mT - mB, Y = function (v) { return mT + ph * (hi - v) / (hi - lo); };
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria || "" }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === o.zero ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end", "class": "tf-yt", "data-v": v }); t.textContent = o.fmt(v, TK.dec); svg.appendChild(t); });
      var lastX = -99; o.x.forEach(function (lab, i) { var tx = o.xTick(lab, i); if (tx == null || X(i) - lastX < (small ? 40 : 46)) return; lastX = X(i); var t = s("text", { x: X(i), y: ht - 6, "text-anchor": "middle" }); t.textContent = tx; svg.appendChild(t); svg.appendChild(s("line", { x1: X(i), x2: X(i), y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); });
      mk.forEach(function (p) {
        var cy = 10 + 19 * p.r, m = p.m;
        svg.appendChild(s("line", { x1: p.x, x2: p.x, y1: cy + 8.5, y2: mT + ph, "class": "tf-mark" }));
        var g = s("g", { "class": "tf-markn", tabindex: 0, role: "img", "aria-label": mon(m.m) + ": " + m.t }); g.appendChild(s("circle", { cx: p.x, cy: cy, r: 8.5 }));
        var t = s("text", { x: p.x, y: cy + 3.8, "text-anchor": "middle" }); t.textContent = String(m.no); g.appendChild(t); svg.appendChild(g);
        MM.tipOn(g, function () { return MM.tipBox(mon(m.m), m.t); });
      });
      var bw = Math.max(1, Math.min(26, slot * .72));
      if (stacks.length) for (i = 0; i < n; i++) { var yu = 0, yd = 0; stacks.forEach(function (q) { var v = q.v[i]; if (!v) return; var a = v >= 0 ? yu : yd, b = a + v; if (v >= 0) yu = b; else yd = b; svg.appendChild(s("rect", { x: X(i) - bw / 2, width: bw, y: Y(Math.max(a, b)), height: Math.max(.5, Math.abs(Y(a) - Y(b))), rx: Math.min(2, bw / 3), "class": "tf-col" + (q.hatch ? " tf-hatch" : ""), style: "--tfc:" + q.color })); }); }
      o.series.forEach(function (q) {
        if (q.kind === "bar") { q.v.forEach(function (v, i) { if (v == null) return; var z = Math.max(lo, Math.min(hi, o.zero || 0)); svg.appendChild(s("rect", { x: X(i) - bw / 2, width: bw, y: Y(Math.max(v, z)), height: Math.max(.5, Math.abs(Y(v) - Y(z))), rx: Math.min(2, bw / 3), "class": "tf-col", style: "--tfc:" + (q.colorAt ? q.colorAt(i) : q.color) })); }); return; }
        if (q.kind === "stack") return;
        var d = "", pen = false, lastI = -1; q.v.forEach(function (v, i) { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); pen = true; lastI = i; });
        svg.appendChild(s("path", { d: d, "class": "ln" + (q.thin ? " tf-thin" : ""), style: "stroke:" + q.color + (q.dash ? ";stroke-dasharray:5 4" : "") }));
        q._last = lastI; if (lastI >= 0) svg.appendChild(s("circle", { cx: X(lastI), cy: Y(q.v[lastI]), r: q.thin ? 3.5 : 4.5, "class": "dot", style: "fill:" + q.color }));
      });
      if (mR > 20) {
        var ends = lines.filter(function (q) { return q._last >= 0; }).map(function (q) { return { q: q, y: Y(q.v[q._last]), x: X(q._last) }; }).sort(function (a, b) { return a.y - b.y; });
        for (k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 16) ends[k].y = ends[k - 1].y + 16;
        for (k = ends.length - 1; k >= 0; k--) { if (ends[k].y > mT + ph + 2) ends[k].y = mT + ph + 2; if (k < ends.length - 1 && ends[k + 1].y - ends[k].y < 16) ends[k].y = ends[k + 1].y - 16; }
        ends.forEach(function (e) { var t = s("text", { x: Math.max(e.x, mL + pw) + 10, y: e.y + 4, "class": "end" }); t.textContent = e.q.name + " " + o.fmt(e.q.v[e.q._last]); svg.appendChild(t); });
      }
      // no room for end labels (a phone): every chart with more than one line gets a key with the latest values
      var key = box._tfKey, need = lines.length > 1 && mR <= 20 && !o.hasKey;
      if (need && !key) { key = box._tfKey = h("ul", { cls: "sm-key tf-autokey" }); box.parentNode.insertBefore(key, box); }
      if (key) { key.hidden = !need; if (need) MM.key(key, lines.map(function (q) { return [q.color, q.name + (q._last >= 0 ? " " + o.fmt(q.v[q._last]) : ""), true]; })); }
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * w / r.width, i = bars ? Math.floor((px - mL) / slot) : Math.round((px - mL) / slot); i = Math.max(0, Math.min(n - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        var rows = o.tip ? o.tip(i) : o.series.filter(function (q) { return q.v[i] != null; }).map(function (q) { return [q.color, q.name, o.fmt(q.v[i])]; });
        if (o.tipExtra) rows = rows.concat(o.tipExtra(i));
        MM.showTip(MM.tipRows(o.tipTitle ? o.tipTitle(o.x[i], i) : mon(o.x[i]), rows), e.clientX, r.top + mT * r.height / ht + 40);
        touchTip = e.pointerType === "touch" ? 1 : 0;
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      // a finger lifts straight after a tap: keep the values up until the next tap or scroll
      hit.addEventListener("pointerleave", function (e) { if (e.pointerType === "touch") return; cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
      hit.addEventListener("pointercancel", function () { cross.setAttribute("visibility", "hidden"); });
    }
    draw();
    if (window.ResizeObserver && !box._tfObs) { var lastW = box.clientWidth; box._tfObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; box._tfDraw(); } }); box._tfObs.observe(box); }
    box._tfDraw = draw;
  }
  function yearTick(every) { return function (m) { return m.slice(5) === "01" && (+m.slice(0, 4)) % (every || 1) === 0 ? m.slice(0, 4) : null; }; }
  function monthTick(m) { var k = +m.slice(5); return k === 1 ? m.slice(0, 4) : (k === 7 ? "Jul" : null); }
  function marks(from, to) { return TF_MARKS.map(function (m, i) { return { m: m.m, t: m.t, s: m.s, no: i + 1 }; }).filter(function (m) { return m.m >= from && m.m <= to; }); }
  function markKey(id, from, to) {
    var el = $(id); el.textContent = "";
    marks(from, to).forEach(function (m) { el.appendChild(h("li", null, h("b", { text: String(m.no) }), h("span", null, h("em", { text: monS(m.m) + ". " }), m.t + "."))); });
  }

  /* ---- ranked rows: a bar for now, a tick for the base year ---- */
  function rows(el, items, o) {   // items: [{n, now, base, sub, tip}]
    el.textContent = ""; var max = 0; items.forEach(function (r) { max = Math.max(max, r.now, r.base || 0); });
    items.forEach(function (r) {
      var bar = h("span", { cls: "tf-bar" }, h("i", { style: "width:" + (100 * r.now / max).toFixed(2) + "%;background:" + (r.color || o.color) }));
      if (r.base != null) bar.appendChild(h("u", { style: "left:" + (100 * r.base / max).toFixed(2) + "%", title: o.baseLabel + " " + o.fmt(r.base) }));
      var row = h("div", { cls: "tf-row" + (r.cls ? " " + r.cls : ""), tabindex: 0 }, h("span", { cls: "nm", text: r.n }), h("span", { cls: "tf-track" }, bar), h("span", { cls: "val" }, h("b", { text: o.fmt(r.now) }), r.base != null ? h("small", { text: o.was + " " + o.fmt(r.base) }) : null));
      if (r.tip) tipRow(row, r.tip); el.appendChild(row);
    });
  }
  /* diverging rows: change left (down) or right (up) of a centre line */
  function divRows(el, items, o) {   // items: [{n, v, sub, tip}]
    el.textContent = ""; var max = 0; items.forEach(function (r) { max = Math.max(max, Math.abs(r.v)); });
    items.forEach(function (r) {
      var wd = (100 * Math.abs(r.v) / max).toFixed(2) + "%", neg = r.v < 0;
      var row = h("div", { cls: "tf-row tf-drow", tabindex: 0 }, h("span", { cls: "nm", text: r.n }),
        h("span", { cls: "tf-div" }, h("span", { cls: "l" }, neg ? h("i", { cls: "tf-neg", style: "width:" + wd + ";--tfc:" + o.color }) : null), h("span", { cls: "r" }, neg ? null : h("i", { style: "width:" + wd + ";background:" + o.color }))),
        h("span", { cls: "val" }, h("b", { text: o.fmt(r.v) }), r.sub ? h("small", { text: r.sub }) : null));
      if (r.tip) tipRow(row, r.tip); el.appendChild(row);
    });
  }

  /* same months of two years: sums over January..month k for year y */
  function ytd(M, a, y, k) { var i0 = idxOf(M, y + "-01"), i1 = idxOf(M, y + "-" + ("0" + k).slice(-2)); return i0 < 0 || i1 < 0 ? null : sum(a, i0, i1); }

  function win(M, L) { return [Math.max(0, L - 2), L]; }
  /* The product group whose dollar change this year (against the same months of BASE) is the largest, with what
     the rest did and the rate charged with and without it. Nothing here is fixed in advance: it is whatever the
     files show. `big` = the group moved by more than half as much as all imports together. */
  function mix(T) {
    var M = T.months, L = M.length - 1, k = +M[L].slice(5), Y = M[L].slice(0, 4), g = T.imp.tot.gen, cur = ytd(M, g, Y, k), was = ytd(M, g, BASE, k), x = null, w = win(M, L);
    T.imp.grp.forEach(function (q) { var c = ytd(M, q.gen, Y, k), b = ytd(M, q.gen, BASE, k); if (!x || Math.abs(c - b) > Math.abs(x.c - x.b)) x = { q: q, n: q.n, c: c, b: b }; });
    x.cur = cur; x.was = was; x.ch = 100 * (x.c / x.b - 1); x.rest = 100 * ((cur - x.c) / (was - x.b) - 1); x.sc = 100 * x.c / cur; x.sb = 100 * x.b / was; x.all = 100 * (cur / was - 1);
    x.big = Math.abs(x.c - x.b) > .5 * Math.abs(cur - was);
    var con = sum(T.imp.tot.con, w[0], w[1]), dut = sum(T.imp.tot.dut, w[0], w[1]), gc = sum(x.q.con, w[0], w[1]), gd = sum(x.q.dut, w[0], w[1]);
    x.period = span(M[w[0]], M[w[1]]); x.rAll = 100 * dut / con; x.rG = 100 * gd / gc; x.rRest = 100 * (dut - gd) / (con - gc);
    x.subs = (T.imp.sub || []).filter(function (q) { return q.g === x.q.k; }).map(function (q) { return { n: q.n, c: ytd(M, q.gen, Y, k), b: ytd(M, q.gen, BASE, k) }; }).filter(function (q) { return q.c > 0 && q.b > 0; });
    return x;
  }

  /* ================= top of page ================= */
  function glance(D) {
    var T = D.trade, M = T.months, L = M.length - 1, it = T.imp.tot, rate = function (i) { return 100 * it.dut[i] / it.con[i]; };
    var b0 = idxOf(M, BASE + "-01"), b1 = idxOf(M, BASE + "-12"), base = 100 * sum(it.dut, b0, b1) / sum(it.con, b0, b1), now = rate(L);
    var pk = b1 + 1; for (var i = b1 + 1; i <= L; i++) if (rate(i) > rate(pk)) pk = i;
    txt("g-rate", pc(now, 1));
    txt("g-rate-say", "of the value of goods imported in " + mon(M[L]) + " was charged in tariffs as the goods entered: " + money(it.dut[L]) + " on " + money(it.con[L]) + " of goods. A Census Bureau estimate, before refunds.");
    txt("g-rate-delta", "The " + BASE + " average was " + pc(base, 1) + ". The highest month since then was " + mon(M[pk]) + ", at " + pc(rate(pk), 1) + ".");
    var mts = D.treasury.mts, tm = Object.keys(mts).sort(), tl = tm[tm.length - 1], g24 = 0, n24 = 0;
    tm.forEach(function (m) { if (m.slice(0, 4) === BASE) { g24 += mts[m][0]; n24++; } });
    txt("g-duty", money(mts[tl][0], true));
    txt("g-duty-say", "in customs duties reached the Treasury in " + mon(tl) + ", before refunds. In " + BASE + " an average month brought in " + money(g24 / n24) + ".");
    var rf = 0, r0 = "2026-03", cnt = 0; tm.forEach(function (m) { if (m >= r0) { rf += mts[m][1]; cnt++; } });
    var r24 = 0; tm.forEach(function (m) { if (m.slice(0, 4) === BASE) r24 += mts[m][1]; });
    txt("g-ref", money(rf, true));
    var rmin = Infinity, rmax = 0; tm.forEach(function (m) { if (m.slice(0, 4) === BASE) { rmin = Math.min(rmin, mts[m][1]); rmax = Math.max(rmax, mts[m][1]); } });
    txt("g-ref-say", "in customs refunds paid by the Treasury from March to " + mon(tl) + ", after the Supreme Court ruled against the emergency-powers tariffs. This counts every customs refund, routine ones included: in " + BASE + " those ran from " + money(rmin) + " to " + money(rmax) + " a month, " + money(r24) + " for the year.");
    var k = +M[L].slice(5), Y = M[L].slice(0, 4), cur = ytd(M, it.gen, Y, k), was = ytd(M, it.gen, BASE, k);
    txt("g-imp", spc(100 * (cur / was - 1), 1));
    txt("g-imp-say", "Goods imports in " + (k === 1 ? "January " + Y : "January to " + mon(M[L])) + ", against " + sm(k) + BASE + ": " + money(cur) + " against " + money(was) + ". Not adjusted for prices.");
    var mx = mix(T); txt("g-imp-mix", mx.big ? "One group accounts for most of this. " + mx.n + ": " + spc(mx.ch, 0) + ", from " + money(mx.b) + " to " + money(mx.c) + ". All other goods together: " + spc(mx.rest, 1) + "." : "");
    var nav = $("tf-nav"); if (nav) nav.hidden = false;
    var bl = D.bls, st = $("stamp"); st.textContent = "";
    [["Trade data to ", mon(M[L])], ["Treasury receipts to ", mon(tl)], ["Prices and jobs to ", mon(bl.months[bl.months.length - 1])], ["Tariff list checked ", TF_CHECKED]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
    var stale = D.stale || {}, keys = Object.keys(stale), NAMES = { trade: "the Census Bureau trade files", treasury: "the Treasury statements", bop: "the seasonally adjusted trade and factory series", bls: "the Bureau of Labor Statistics series" };
    if (keys.length) { var box = $("stale"); box.hidden = false; box.textContent = "On the last refresh we could not read " + keys.map(function (k) { return NAMES[k] + " (since " + MM.day(stale[k].since) + ")"; }).join(" or ") + ". Those numbers are the last ones published and may be behind. The other figures are current."; }
  }

  /* ================= 1. the rate charged at entry ================= */
  function rateSec(D) {
    var T = D.trade, M = T.months, L = M.length - 1, it = T.imp.tot, r = M.map(function (m, i) { return +(100 * it.dut[i] / it.con[i]).toFixed(2); });
    var b0 = idxOf(M, BASE + "-01"), b1 = idxOf(M, BASE + "-12"), base = 100 * sum(it.dut, b0, b1) / sum(it.con, b0, b1);
    plot($("rate-chart"), { x: M, series: [{ name: "Rate charged", color: C.now, v: r }], pad: 0, zero: 0, mR: 120, marks: marks(M[0], M[L]), fmt: function (v, d) { return pc(v, d == null ? 1 : d); }, xTick: yearTick(1),
      tipExtra: function (i) { return [["transparent", "Tariffs charged", money(it.dut[i])], ["transparent", "Goods imported", money(it.con[i])]]; }, aria: "The tariff rate charged at entry on U.S. imports, monthly since " + mon(M[0]) });
    markKey("rate-marks", M[0], M[L]);
    var y17 = 100 * sum(it.dut, 0, 11) / sum(it.con, 0, 11), i19 = idxOf(M, "2019-12"), pk = b1 + 1; for (var i = b1 + 1; i <= L; i++) if (r[i] > r[pk]) pk = i;
    txt("rate-read", "In " + M[0].slice(0, 4) + " importers were charged " + pc(y17, 1) + " of the value of what they brought in. After the 2018 and 2019 tariffs the rate was " + pc(r[i19], 1) + " in December 2019, and it averaged " + pc(base, 1) + " in " + BASE + ". It reached " + pc(r[pk], 1) + " in " + mon(M[pk]) + " and was " + pc(r[L], 1) + " in " + mon(M[L]) + ", the latest month.");
    var mx = mix(D.trade);
    var kk = +M[L].slice(5), ytdPer = (kk === 1 ? "January " : "January to " + MONTHS[kk - 1] + " ") + M[L].slice(0, 4);
    txt("rate-mix", mx.big ? "The mix of goods changed too. In " + ytdPer + ", " + mx.n.toLowerCase() + " made up " + pc(mx.sc, 1) + " of imports, against " + pc(mx.sb, 1) + " in " + sm(kk) + BASE + ". Over " + mx.period + ", that group was charged " + pc(mx.rG, 1) + ", all imports together " + pc(mx.rAll, 1) + ", and everything except that group " + pc(mx.rRest, 1) + "." : "");
    var dutiable = 100 * it.dv[L] / it.con[L], dut24 = 100 * sum(it.dv, b0, b1) / sum(it.con, b0, b1);
    txt("rate-dutiable", "Not every import is taxed. In " + mon(M[L]) + ", " + pc(dutiable, 0) + " of imports by value were charged any tariff at all, against " + pc(dut24, 0) + " in " + BASE + ". On those goods alone the rate was " + pc(100 * it.dut[L] / it.dv[L], 1) + ".");
    var rowsT = []; for (i = L; i > L - 14 && i >= 0; i--) rowsT.push([mon(M[i]), money(it.con[i]), money(it.dut[i]), pc(r[i], 2)]);
    fill("rate-tbl", rowsT);
    // dollars: Census calculated duty, stacked view is not needed; bars
    var j0 = idxOf(M, "2023-01");
    plot($("duty-chart"), { x: M.slice(j0), series: [{ name: "Tariffs charged", color: C.duty, kind: "bar", v: it.dut.slice(j0).map(function (v) { return +(v / 1000).toFixed(2); }) }], pad: 0, zero: 0, marks: marks(M[j0], M[L]), fmt: bn, xTick: monthTick, aria: "Tariffs charged on imports each month, billions of dollars" });
    var d24 = sum(it.dut, b0, b1) / 12;
    txt("duty-read", "Importers were charged " + money(it.dut[L]) + " in " + mon(M[L]) + ". An average month in " + BASE + " was " + money(d24) + ". These are the tariffs calculated on each shipment as it enters, as estimated by the Census Bureau. The cash that reaches the Treasury, and the refunds, are under question 3.");
  }

  function rateBy(D) {
    var T = D.trade, M = T.months, L = M.length - 1, w = win(M, L), b0 = idxOf(M, BASE + "-01"), b1 = idxOf(M, BASE + "-12");
    function calc(x) { var con = sum(x.con, w[0], w[1]); return { n: x.n, now: 100 * sum(x.dut, w[0], w[1]) / con, base: 100 * sum(x.dut, b0, b1) / sum(x.con, b0, b1), con: con, dut: sum(x.dut, w[0], w[1]), share: 100 * con / sum(T.imp.tot.con, w[0], w[1]) }; }
    var period = span(M[w[0]], M[w[1]]), o = { color: C.now, baseLabel: BASE + ":", was: BASE + ":", fmt: function (v) { return pc(v, 1); } };
    function tip(c) { return function () { return MM.tipBox(c.n, "Rate charged, " + period + ": " + pc(c.now, 1), "Average in " + BASE + ": " + pc(c.base, 1), "Tariffs charged: " + money(c.dut), "Goods imported: " + money(c.con) + " (" + pc(c.share, 1) + " of all imports)"); }; }
    var cs = T.imp.cty.filter(function (c) { return c.c !== "other"; }).map(calc).sort(function (a, b) { return b.con - a.con; }).slice(0, 15).sort(function (a, b) { return b.now - a.now; });
    cs.forEach(function (c) { c.tip = tip(c); }); rows($("cty-rate"), cs, o);
    txt("cty-cap", "The " + cs.length + " countries the United States imported the most from in " + period + ", ranked by the rate charged over those three months. The bar is the rate now; the small mark is the " + BASE + " average.");
    var all = T.imp.cty.map(calc).concat([calc(T.imp.eu)]), tot = calc({ n: "All countries", con: T.imp.tot.con, dut: T.imp.tot.dut });
    fill("cty-rate-tbl", all.slice(0, -1).sort(function (a, b) { return b.con - a.con; }).concat([tot, all[all.length - 1]]).map(function (c) { return [c.n, money(c.con), money(c.dut), pc(c.now, 1), pc(c.base, 1)]; }));
    var hi = cs[0], lo = cs[cs.length - 1], ch = cs.filter(function (c) { return c.n === "China"; })[0];
    txt("cty-read", "Among these countries the rate charged ran from " + pc(lo.now, 1) + " for goods from " + lo.n + " to " + pc(hi.now, 1) + " for goods from " + hi.n + (ch && ch !== hi ? ". Goods from China were charged " + pc(ch.now, 1) + ", against " + pc(ch.base, 1) + " in " + BASE : "") + ". The rate depends on what a country sells as much as on the tariff set for it: oil, medicines and goods that qualify under the trade agreement with Canada and Mexico often enter free.");
    var gs = T.imp.grp.map(calc).sort(function (a, b) { return b.now - a.now; }); gs.forEach(function (g) { g.tip = tip(g); if (/else/.test(g.n)) g.cls = "tf-rest"; });
    rows($("grp-rate"), gs, o);
    txt("grp-cap", "Every import, sorted into " + gs.length + " plain groups by its tariff code. Rate charged over " + period + "; the small mark is the " + BASE + " average.");
    fill("grp-rate-tbl", gs.concat([tot]).map(function (c) { return [c.n, money(c.con), money(c.dut), pc(c.now, 1), pc(c.base, 1)]; }));
    var top = gs[0], up = gs.slice().sort(function (a, b) { return (b.now - b.base) - (a.now - a.base); })[0];
    txt("grp-read", top.n + " were charged the highest rate, " + pc(top.now, 1) + (up !== top ? ". The largest rise since " + BASE + " was for " + up.n.toLowerCase() + ", from " + pc(up.base, 1) + " to " + pc(up.now, 1) : ", up from " + pc(top.base, 1) + " in " + BASE) + ". A group’s rate is an average: within it some goods are charged the full tariff and others enter free under an exemption or a trade agreement.");
  }

  /* ================= refunds and the Treasury ================= */
  function treasury(D) {
    var mts = D.treasury.mts, tm = Object.keys(mts).sort().filter(function (m) { return m >= "2024-01"; }), L = tm.length - 1;
    var B = function (v) { return +(v / 1000).toFixed(2); };
    /* One bar per month. Above zero: receipts, split into the part kept (solid) and the part refunded (hatched).
       When refunds were larger than receipts the whole bar is hatched and the extra is drawn below zero, so the
       hatched area is always the true refund and the solid area the true net when it is positive. */
    plot($("mts-chart"), { x: tm, series: [
        { name: "Kept", color: C.duty, kind: "stack", v: tm.map(function (m) { return B(Math.max(0, mts[m][2])); }) },
        { name: "Refunded", color: C.refund, kind: "stack", hatch: true, v: tm.map(function (m) { return B(Math.min(mts[m][1], mts[m][0])); }) },
        { name: "Refunded beyond receipts", color: C.refund, kind: "stack", hatch: true, v: tm.map(function (m) { return B(Math.min(0, mts[m][2])); }) }],
      pad: 0, zero: 0, marks: marks(tm[0], tm[L]), fmt: bn, xTick: monthTick,
      tip: function (i) { var r = mts[tm[i]], rows = [[C.duty, "Received", money(r[0])], [C.refund, "Refunded", money(r[1])], ["transparent", "Net (received minus refunded)", money(r[2])]]; if (r[2] < 0) rows.push(["transparent", "Refunds were larger than receipts", ""]); return rows; },
      aria: "Customs duties received by the Treasury each month and the refunds paid; in some months refunds were larger than receipts" });
    var rf = 0, gross = 0, first = null; tm.forEach(function (m) { if (m >= "2026-03") { rf += mts[m][1]; gross += mts[m][0]; if (!first) first = m; } });
    var pk = tm[0]; tm.forEach(function (m) { if (mts[m][1] > mts[pk][1]) pk = m; });
    var negs = tm.filter(function (m) { return mts[m][2] < 0; }), l = mts[tm[L]];
    txt("mts-read", "From " + mon(first) + " to " + mon(tm[L]) + " the Treasury received " + money(gross) + " in customs duties and paid back " + money(rf) + " in refunds, a net " + money(gross - rf) + ". The largest month for refunds was " + mon(pk) + ", at " + money(mts[pk][1]) + ". In " + mon(tm[L]) + " it received " + money(l[0]) + " and refunded " + money(l[1]) + (l[2] >= 0 ? ", keeping " + money(l[2]) + "." : ": refunds were larger than receipts by " + money(-l[2]) + "."));
    txt("mts-neg", negs.length ? "In " + (negs.length === 1 ? "one month" : negs.length + " months") + " refunds were larger than receipts, so the net was below zero: " + list(negs.map(function (m) { return money(mts[m][2]) + " in " + mon(m); })) + ". The chart draws that part below the zero line." : "");
    var T = D.trade, M = T.months, it = T.imp.tot, b0 = idxOf(M, BASE + "-01"), b1 = idxOf(M, BASE + "-12"), c24 = sum(it.dut, b0, b1) / 12, g24 = 0, n24 = 0, cm = M[M.length - 1];
    tm.forEach(function (m) { if (m.slice(0, 4) === BASE) { g24 += mts[m][0]; n24++; } });
    txt("mts-gap", "The two counts on this page are not the same thing. In " + BASE + " the Treasury received " + money(g24 / n24) + " a month in customs duties and the Census Bureau calculated " + money(c24) + " a month" + (mts[cm] ? "; in " + mon(cm) + " the figures were " + money(mts[cm][0]) + " and " + money(it.dut[M.length - 1]) : "") + ".");
    var d = D.treasury.dts; txt("dts-read", "Most recent daily figure: " + money(d.mtd) + " deposited so far in " + mon(d.date.slice(0, 7)) + ", through " + MM.day(d.date) + ". This daily line (“" + d.line.replace(/^DHS - /, "") + "”) also counts some taxes and fees collected at the border, and most of each month’s payments arrive on one day near the 22nd.");
    var out = []; for (var i = L; i > L - 14 && i >= 0; i--) out.push([mon(tm[i]), money(mts[tm[i]][0]), money(mts[tm[i]][1]), money(mts[tm[i]][2])]);
    fill("mts-tbl", out);
  }

  /* ================= imports and exports ================= */
  function overlay(box, M, a, color, what) {
    var L = M.length - 1, Y = +M[L].slice(0, 4), yrs = [BASE, String(Y - 1), String(Y)].filter(function (y, i, arr) { return arr.indexOf(y) === i; }), cols = [C.base, C.y25, color];
    if (yrs.length === 2) cols = [C.base, color];
    var x = MONTHS.map(function (m, i) { return "0000-" + ("0" + (i + 1)).slice(-2); });
    plot(box, { x: x, series: yrs.map(function (y, j) { return { name: y, color: cols[j], thin: j < yrs.length - 1, v: MONTHS.map(function (_, k) { var i = idxOf(M, y + "-" + ("0" + (k + 1)).slice(-2)); return i < 0 ? null : +(a[i] / 1000).toFixed(1); }) }; }),
      mR: 96, hasKey: true, fmt: bn, xTick: function (m) { return MONTHS[+m.slice(5) - 1].slice(0, 3); }, tipTitle: function (m) { return MONTHS[+m.slice(5) - 1]; }, aria: what + " by calendar month, " + yrs.join(", ") });
    return yrs;
  }
  function keyYears(id, yrs, color) { var cols = yrs.length === 2 ? [C.base, color] : [C.base, C.y25, color]; MM.key($(id), yrs.map(function (y, j) { return [cols[j], y, true]; })); }

  function imports(D) {
    var T = D.trade, M = T.months, L = M.length - 1, g = T.imp.tot.gen, k = +M[L].slice(5), Y = M[L].slice(0, 4), P = String(+Y - 1);
    var yrs = overlay($("imp-chart"), M, g, C.now, "Goods imports"); keyYears("imp-key", yrs, C.now); txt("imp-h", "Goods imports by month: " + list(yrs));
    var cur = ytd(M, g, Y, k), was = ytd(M, g, BASE, k), prev = ytd(M, g, P, k), q25 = ytd(M, g, "2025", 3), q24 = ytd(M, g, "2024", 3), rush = 100 * (q25 / q24 - 1);
    var per = k === 1 ? "January" : "January to " + MONTHS[k - 1];
    txt("imp-read", "In " + per + " " + Y + " the United States imported " + money(cur) + " of goods, " + spc(100 * (cur / was - 1), 1) + " against " + sm(k) + BASE + (P !== BASE ? " and " + spc(100 * (cur / prev - 1), 1) + " against " + P : "") + "." +
      (rush > 8 ? " Imports in January to March 2025, the three months before the tariffs of April 2025 began, were " + pc(rush, 0) + " above the same months of 2024." : ""));
    var mx = mix(T);
    txt("imp-mix", mx.big ? "One group accounts for most of the change. " + mx.n + " went from " + money(mx.b) + " to " + money(mx.c) + " (" + spc(mx.ch, 1) + "), and from " + pc(mx.sb, 1) + " of all imports to " + pc(mx.sc, 1) + "." + (mx.subs.length ? " Within it, " + list(mx.subs.map(function (q) { return q.n.toLowerCase() + " went from " + money(q.b) + " to " + money(q.c); })) + "." : "") + " All other goods together went from " + money(mx.was - mx.b) + " to " + money(mx.cur - mx.c) + " (" + spc(mx.rest, 1) + ")." : "");
    function row(x) { var c = ytd(M, x.gen, Y, k), b = ytd(M, x.gen, BASE, k); return { n: x.n, c: c, b: b, sc: 100 * c / cur, sb: 100 * b / was, v: r1(100 * c / cur) - r1(100 * b / was), ch: 100 * (c / b - 1) }; }      // v: the difference of the two shares as shown
    var cs = T.imp.cty.filter(function (c) { return c.c !== "other"; }).map(row).sort(function (a, b) { return b.b + b.c - a.b - a.c; }).slice(0, 15).sort(function (a, b) { return b.v - a.v; });
    cs.forEach(function (c) { c.sub = pc(c.sb, 1) + " → " + pc(c.sc, 1); c.tip = function () { return MM.tipBox(c.n, "Share of U.S. goods imports, " + per + " " + Y + ": " + pc(c.sc, 1), Sm(k) + BASE + ": " + pc(c.sb, 1), "Imports: " + money(c.c) + " against " + money(c.b) + " (" + spc(c.ch, 0) + ")"); }; });
    divRows($("imp-cty"), cs, { color: C.now, fmt: pts });
    txt("imp-cty-cap", "Each country’s share of all U.S. goods imports in " + per + " " + Y + ", minus its share in " + sm(k) + BASE + ", in percentage points. The " + cs.length + " largest sources. Bars to the right gained share; hatched bars to the left lost share.");
    var up = cs[0], dn = cs[cs.length - 1];
    txt("imp-cty-read", dn.n + " lost the most share: from " + pc(dn.sb, 1) + " of U.S. imports to " + pc(dn.sc, 1) + ". " + up.n + " gained the most: from " + pc(up.sb, 1) + " to " + pc(up.sc, 1) + ". Goods can be made in one country and shipped through another, and the import record shows only the country of origin declared at the border.");
    var allc = T.imp.cty.map(row).concat([row(T.imp.eu)]);
    fill("imp-cty-tbl", allc.slice(0, -1).sort(function (a, b) { return b.c - a.c; }).concat([{ n: "All countries", c: cur, b: was, sc: 100, sb: 100, ch: 100 * (cur / was - 1) }, allc[allc.length - 1]]).map(function (c) { return [c.n, money(c.c), money(c.b), spc(c.ch, 1), pc(c.sc, 1), pc(c.sb, 1)]; }));
    var gs = T.imp.grp.map(row).sort(function (a, b) { return b.ch - a.ch; });
    gs.forEach(function (c) { c.v = c.ch; c.sub = money(c.c, true); c.tip = function () { return MM.tipBox(c.n, per + " " + Y + ": " + money(c.c), Sm(k) + BASE + ": " + money(c.b), "Change: " + spc(c.ch, 1)); }; });
    divRows($("imp-grp"), gs, { color: C.now, fmt: function (v) { return spc(v, 0); } });
    txt("imp-grp-cap", "Imports by product group in " + per + " " + Y + ", percent change in dollar value against " + sm(k) + BASE + ". Not adjusted for prices.");
    fill("imp-grp-tbl", gs.concat([{ n: "All goods", c: cur, b: was, ch: 100 * (cur / was - 1) }]).map(function (c) { return [c.n, money(c.c), money(c.b), spc(c.ch, 1)]; }));
  }

  function exportsSec(D) {
    var T = D.trade, M = T.months, L = M.length - 1, e = T.exp.tot, k = +M[L].slice(5), Y = M[L].slice(0, 4), P = String(+Y - 1);
    var yrs = overlay($("exp-chart"), M, e, C.exp, "Goods exports"); keyYears("exp-key", yrs, C.exp); txt("exp-h", "Goods exports by month: " + list(yrs));
    var cur = ytd(M, e, Y, k), was = ytd(M, e, BASE, k), prev = ytd(M, e, P, k), per = k === 1 ? "January" : "January to " + MONTHS[k - 1];
    txt("exp-read", "In " + per + " " + Y + " the United States exported " + money(cur) + " of goods, " + spc(100 * (cur / was - 1), 1) + " against " + sm(k) + BASE + (P !== BASE ? " and " + spc(100 * (cur / prev - 1), 1) + " against " + P : "") + ". Not adjusted for prices.");
    function row(x) { var c = ytd(M, x.v, Y, k), b = ytd(M, x.v, BASE, k); return { n: x.n, c: c, b: b, v: 100 * (c / b - 1), d: c - b }; }
    var cs = T.exp.cty.filter(function (c) { return c.c !== "other"; }).map(row).sort(function (a, b) { return b.b + b.c - a.b - a.c; }).slice(0, 15).sort(function (a, b) { return b.v - a.v; });
    cs.forEach(function (c) { c.sub = money(c.c, true); c.tip = function () { return MM.tipBox(c.n, per + " " + Y + ": " + money(c.c), Sm(k) + BASE + ": " + money(c.b), "Change: " + spc(c.v, 1) + " (" + smoney(c.d) + ")"); }; });
    divRows($("exp-cty"), cs, { color: C.exp, fmt: function (v) { return spc(v, 0); } });
    txt("exp-cty-cap", "Exports to the " + cs.length + " largest buyers of U.S. goods in " + per + " " + Y + ", percent change in dollar value against " + sm(k) + BASE + ".");
    var eg = T.exp.grp.map(row).sort(function (a, b) { return b.d - a.d; }).slice(0, 2);
    txt("exp-cty-read", "By kind of product, the two largest rises were in " + list(eg.map(function (q) { return q.n.toLowerCase() + " (" + money(q.c) + " against " + money(q.b) + ")"; })) + ". Together they are " + pc(100 * (eg[0].d + eg[1].d) / (cur - was), 0) + " of the rise in all exports. The files used here do not show which countries bought which goods, except for China below.");
    var allc = T.exp.cty.map(row).concat([row(T.exp.eu)]);
    fill("exp-cty-tbl", allc.slice(0, -1).sort(function (a, b) { return b.c - a.c; }).concat([{ n: "All countries", c: cur, b: was, v: 100 * (cur / was - 1) }, allc[allc.length - 1]]).map(function (c) { return [c.n, money(c.c), money(c.b), spc(c.v, 1)]; }));
    // exports to China, by single good
    var X = T.exp.china, XM = X.months, xl = XM.length - 1, xk = +XM[xl].slice(5), xY = XM[xl].slice(0, 4), xper = (xk === 1 ? "January" : "January to " + MONTHS[xk - 1]);
    var goods = T.exp.goods.map(function (gd) { var c = ytd(XM, gd.china, xY, xk), b = ytd(XM, gd.china, BASE, xk), p = ytd(XM, gd.china, String(+xY - 1), xk); return { n: gd.n, c: c, b: b, p: p, d: c - b }; }).filter(function (gd) { return gd.b >= 200 || gd.c >= 200; }).sort(function (a, b) { return b.b - a.b; });
    var el = $("exp-china"); el.textContent = ""; var max = 0; goods.forEach(function (gd) { max = Math.max(max, gd.b, gd.c, gd.p || 0); });
    goods.forEach(function (gd) {
      var cell = h("div", { cls: "tf-pair", tabindex: 0 }, h("span", { cls: "nm", text: gd.n }), h("span", { cls: "tf-pairbars" }));
      tipRow(cell, function () { return MM.tipBox(gd.n + ", U.S. exports to China", xper + " " + xY + ": " + money(gd.c), String(+xY - 1) !== BASE ? xper + " " + (+xY - 1) + ": " + money(gd.p) : null, xper + " " + BASE + ": " + money(gd.b), gd.b ? "Change against " + BASE + ": " + spc(100 * (gd.c / gd.b - 1), 0) + " (" + smoney(gd.d) + ")" : null); });
      [[BASE, gd.b, C.base], [String(+xY - 1), gd.p, C.y25], [xY, gd.c, C.exp]].forEach(function (p, j, arr) { if (j === 1 && arr[0][0] === p[0]) return; cell.lastChild.appendChild(h("span", { cls: "tf-pb" }, h("small", { text: p[0] }), h("span", { cls: "tf-track" }, h("i", { style: "width:" + (100 * p[1] / max).toFixed(2) + "%;background:" + p[2] })), h("b", { text: money(p[1], true) }))); });
      el.appendChild(cell);
    });
    var ct = row({ n: "China", v: T.exp.cty.filter(function (c) { return c.n === "China"; })[0].v }), soy = goods.filter(function (gd) { return gd.n === "Soybeans"; })[0];
    txt("exp-china-cap", "Exports to China of goods followed here, " + xper + " of each year, in dollars. Goods with under $200 million in both years are left out.");
    txt("exp-china-read", "All U.S. goods exports to China came to " + money(ct.c) + " in " + xper + " " + xY + ", against " + money(ct.b) + " in " + sm(xk) + BASE + " (" + spc(ct.v, 0) + ")." + (soy ? " Soybeans: " + money(soy.c) + " against " + money(soy.b) + ". Most soybeans ship from October to February, so the early months of the year carry most of the weight." : ""));
    fill("exp-china-tbl", goods.map(function (gd) { return [gd.n, money(gd.c), money(gd.p), money(gd.b), gd.b ? spc(100 * (gd.c / gd.b - 1), 0) : "n/a"]; }));
  }

  /* ================= the goods gap ================= */
  function gap(D) {
    var b = D.bop, M = b.months, L = M.length - 1, v = b.bal.map(function (x) { return +(-x / 1000).toFixed(1); });
    plot($("gap-chart"), { x: M, series: [{ name: "Goods gap", color: C.gap, kind: "bar", v: v }], pad: 0, zero: 0, marks: marks(M[0], M[L]), fmt: bn, xTick: yearTick(M.length > 100 ? 2 : 1),
      tipExtra: function (i) { return [[C.now, "Imports", money(b.imp[i])], [C.exp, "Exports", money(b.exp[i])]]; }, aria: "The U.S. goods trade gap each month, billions of dollars, seasonally adjusted" });
    markKey("gap-marks", M[0], M[L]);
    var a24 = 0, n24 = 0, pk = 0; M.forEach(function (m, i) { if (m.slice(0, 4) === BASE) { a24 += v[i]; n24++; } if (v[i] > v[pk]) pk = i; });
    var l3 = (v[L] + v[L - 1] + v[L - 2]) / 3;
    txt("gap-read", "In " + mon(M[L]) + " the United States bought " + money(b.imp[L]) + " of goods from abroad and sold " + money(b.exp[L]) + ", a gap of " + money(-b.bal[L]) + ". The average of the last three months was $" + MM.num(l3, 1) + " billion; the " + BASE + " monthly average was $" + MM.num(a24 / n24, 1) + " billion. The widest month on record here was " + mon(M[pk]) + ", at $" + MM.num(v[pk], 1) + " billion.");
    var out = []; for (var i = L; i > L - 14 && i >= 0; i--) out.push([mon(M[i]), money(b.exp[i]), money(b.imp[i]), money(-b.bal[i])]);
    fill("gap-tbl", out);
  }

  /* ================= prices ================= */
  function rebase(a, i0) { return a.map(function (v) { return v == null || a[i0] == null ? null : +(100 * v / a[i0]).toFixed(2); }); }
  function lastIdx(a) { for (var i = a.length - 1; i >= 0; i--) if (a[i] != null) return i; return -1; }
  function prices(D) {
    var B = D.bls, M = B.months, S = B.series, i0 = idxOf(M, "2024-12"), idx = function (v, d) { return MM.num(v, d == null ? 1 : d); };
    var imp = [["imp_all", "All imports", C.now], ["imp_exfuel", "Without fuels", C.duty], ["imp_china", "From China", C.refund]].map(function (p) { return { name: p[1], color: p[2], v: rebase(S[p[0]], i0) }; });
    plot($("ip-chart"), { x: M, series: imp, mR: 150, pad: 100, zero: 100, marks: marks(M[0], M[M.length - 1]), fmt: idx, xTick: monthTick, aria: "Import price indexes, December 2024 = 100" });
    var li = lastIdx(S.imp_exfuel), lc = lastIdx(S.imp_china);
    var holes = M.filter(function (m, i) { return S.imp_all[i] == null && i > 0 && i < lastIdx(S.imp_all); });
    txt("ip-read", "These are the prices importers are billed, before any tariff is added, so the tariff itself is not in them. From December 2024 to " + mon(M[li]) + ", import prices without fuels changed by " + spc(imp[1].v[li] - 100, 1) + ". Prices of goods from China changed by " + spc(imp[2].v[lc] - 100, 1) + " to " + mon(M[lc]) + ". The dollar’s value against other currencies also moves these prices." + (holes.length ? " The lines break at " + list(holes.map(mon)) + ": no import price index was published for " + (holes.length === 1 ? "that month." : "those months.") : ""));
    var cats = [["cpi_all", "All consumer prices"], ["cpi_goods", "Goods without food and energy"], ["cpi_furniture", "Furniture and bedding"], ["cpi_appliances", "Appliances"], ["cpi_apparel", "Clothing"], ["cpi_toys", "Toys"], ["cpi_newcars", "New cars and trucks"]];
    var lcpi = lastIdx(S.cpi_all), items = cats.map(function (c) { var a = S[c[0]], l = lastIdx(a); return { n: c[1], v: 100 * (a[l] / a[i0] - 1), l: l, k: c[0], a: a }; });
    var all = items[0], sorted = items.slice(1).sort(function (a, b) { return b.v - a.v; });
    var lst = [all].concat(sorted); lst.forEach(function (c) { c.sub = c.l !== lcpi ? "to " + monS(M[c.l]) : ""; c.tip = function () { return MM.tipBox(c.n, "December 2024 to " + mon(M[c.l]) + ": " + spc(c.v, 1), "Index: " + MM.num(c.a[i0], 1) + " to " + MM.num(c.a[c.l], 1)); }; });
    divRows($("cpi-rows"), lst, { color: C.now, fmt: function (v) { return spc(v, 1); } });
    $("cpi-rows").firstChild.classList.add("tf-lead");
    txt("cpi-cap", "Change in consumer prices from December 2024 to " + mon(M[lcpi]) + ", seasonally adjusted. The first row is the price of everything households buy; the rest are goods that are largely imported.");
    plot($("cpi-chart"), { x: M, series: [{ name: "All prices", color: C.base, v: rebase(S.cpi_all, i0) }, { name: "Goods", color: C.now, v: rebase(S.cpi_goods, i0) }], mR: 130, pad: 100, zero: 100, marks: marks(M[0], M[M.length - 1]), fmt: idx, xTick: monthTick, aria: "Consumer price indexes, December 2024 = 100" });
    var gd = items[1], G = S.cpi_goods, g12 = gd.l >= 24 && G[gd.l - 12] != null && G[gd.l - 24] != null ? [100 * (G[gd.l] / G[gd.l - 12] - 1), 100 * (G[gd.l - 12] / G[gd.l - 24] - 1)] : null;
    txt("cpi-read", "From December 2024 to " + mon(M[gd.l]) + ", prices of goods other than food and energy changed by " + spc(gd.v, 1) + ", and all consumer prices by " + spc(all.v, 1) + "." + (g12 ? " Year against year: goods prices changed by " + spc(g12[0], 1) + " in the 12 months to " + mon(M[gd.l]) + " and by " + spc(g12[1], 1) + " in the 12 months before that." : "") + (S.cpi_all[idxOf(M, "2025-10")] == null ? " The line breaks at October 2025: no consumer price index was published for that month." : ""));
    markKey("price-marks", M[0], M[M.length - 1]);
    var out = [], order = ["imp_all", "imp_exfuel", "imp_china", "cpi_all", "cpi_goods", "cpi_furniture", "cpi_appliances", "cpi_apparel", "cpi_toys", "cpi_newcars"];
    for (var i = M.length - 1; i >= Math.max(0, M.length - 14); i--) out.push([monS(M[i])].concat(order.map(function (kk) { return S[kk][i] == null ? "n/a" : MM.num(S[kk][i], 1); })));
    fill("price-tbl", out);
  }

  /* ================= factories ================= */
  function factories(D) {
    var B = D.bls, M = B.months, J = B.series.mfg_jobs, lj = lastIdx(J), i0 = idxOf(M, "2024-12");
    plot($("job-chart"), { x: M, series: [{ name: "Jobs", color: C.now, v: J.map(function (v) { return v == null ? null : +(v / 1000).toFixed(3); }) }], noEnd: true, marks: marks(M[0], M[M.length - 1]), fmt: function (v, d) { return MM.num(v, d == null ? 2 : d) + "M"; }, xTick: monthTick, aria: "Manufacturing jobs, millions" });
    txt("job-read", "Factories employed " + MM.num(J[lj] / 1000, 2) + " million people in " + mon(M[lj]) + ", " + (J[lj] >= J[i0] ? MM.num(J[lj] - J[i0], 0) + ",000 more" : MM.num(J[i0] - J[lj], 0) + ",000 fewer") + " than in December 2024 (" + MM.num(J[i0] / 1000, 2) + " million). Seasonally adjusted.");
    var ip = D.bop.ip, IM = ip.months, lp = IM.length - 1, p0 = idxOf(IM, "2024-12");
    plot($("ip2-chart"), { x: IM, series: [{ name: "Output", color: C.exp, v: ip.v }], noEnd: true, marks: marks(IM[0], IM[lp]), fmt: function (v, d) { return MM.num(v, d == null ? 1 : d); }, xTick: monthTick, aria: "Factory output index, 2017 = 100" });
    txt("ip2-read", "Factory output stood at " + MM.num(ip.v[lp], 1) + " in " + mon(IM[lp]) + " on the Federal Reserve’s index (2017 = 100), " + spc(100 * (ip.v[lp] / ip.v[p0] - 1), 1) + " against December 2024. Seasonally adjusted.");
  }

  (function () {
    var nav = $("tf-nav"), top = $("tf-top"); if (!nav) return; var strip = nav.querySelector(".tf-nav-in") || nav;
    var links = [].slice.call(nav.querySelectorAll("a")), secs = links.map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); }), cur = null, wait = 0, lastY = window.scrollY, upShown = false;
    function upd() {
      wait = 0; var y = nav.getBoundingClientRect().bottom + 70, now = null;
      secs.forEach(function (sc, i) { if (sc && sc.offsetParent !== null && sc.getBoundingClientRect().top <= y) now = links[i]; });      // a hidden section has no place yet
      // the Top button: on a wide screen whenever the reader is far down; on a phone only while scrolling back up,
      // so it never sits over the text being read
      if (top) { var sy = window.scrollY, far = sy > 1400; if (window.innerWidth > 680) upShown = far; else if (!far || sy > lastY + 6) upShown = false; else if (sy < lastY - 6) upShown = true; lastY = sy; top.classList.toggle("on", upShown); }
      if (now === cur) return; if (cur) { cur.classList.remove("on"); cur.removeAttribute("aria-current"); }
      cur = now; if (cur) { cur.classList.add("on"); cur.setAttribute("aria-current", "true"); show(); }
    }
    /* bring the marked pill into view inside the strip (the strip scrolls sideways on a phone) */
    function show() { if (!cur || strip.scrollWidth <= strip.clientWidth) return; var a = strip.getBoundingClientRect(), b = cur.getBoundingClientRect(); strip.scrollLeft = Math.max(0, strip.scrollLeft + b.left - a.left - (a.width - b.width) / 2); }
    window.addEventListener("scroll", function () { if (!wait) wait = requestAnimationFrame(upd); }, { passive: true }); window.addEventListener("resize", function () { upd(); show(); }); upd(); navUpd = function () { upd(); show(); };
    // a link into a folded panel opens it
    function openHash() { var el = location.hash && document.getElementById(location.hash.slice(1)); for (; el; el = el.parentElement) if (el.tagName === "DETAILS") el.open = true; }
    window.addEventListener("hashchange", openHash); openHash();
  })();

  MM.load("../data/tariffs.json", [glance, rateSec, rateBy, treasury, imports, exportsSec, gap, prices, factories, function () { if (navUpd) navUpd(); }]);
})();
