/* Wall Street voices: reads ../data/wall-street-voices.json (refreshed daily on the Mac mini by update.py + assemble.py; hand-kept blocks carry their own dates) and draws everything. Uses MM from kit.js.
   Own classes: ws-* (plus wq-* and mt-* from base.css). Text from data goes in with textContent only.
   One colour, one meaning: teal = points up / Buy, orange = points down / Sell, grey = mixed / Hold, violet = a number someone
   forecast or targeted, gold = a price traders paid, ink = what actually happened, faint ink = a count of documents. */
(function () {
  "use strict";
  var $ = MM.$, s = MM.s;
  function h() {   // MM.h, also taking arrays of children
    var a = Array.prototype.slice.call(arguments), out = [a[0], a[1]];
    a.slice(2).forEach(function (c) { if (Array.isArray(c)) out.push.apply(out, c); else out.push(c); });
    return MM.h.apply(null, out);
  }
  var UP = "var(--mt-u)", SU = "var(--mt-su)", DN = "var(--mt-d)", SD = "var(--mt-sd)", MX = "var(--wq-mix)";
  var SAY = "var(--ws-say)", SRV = "var(--c-bar)", ODD = "var(--ws-odds)", INK = "var(--ink)", CNT = "var(--ws-cnt)";
  var COL = { up: { ordinary: UP, strong: SU }, down: { ordinary: DN, strong: SD }, mixed: { ordinary: MX, strong: MX } };
  var WORD = { up: "up", down: "down", mixed: "mixed or neutral" };
  var D, SPX, SPXD, T, O, PRIM;

  /* ---------- small helpers ---------- */
  function median(v) { v = v.slice().sort(function (a, b) { return a - b; }); var m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }
  function link(u, t) { return h("a", { href: u, rel: "noopener", text: t }); }
  function n2(v) { return Number(v).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 }); }
  function neg(v, txt) { return (v < 0 ? "−" : "") + txt; }
  function when(d) {   // any of the date shapes in the file
    if (!d) return "date not shown";
    if (/^\d{4}-\d{2}-\d{2}/.test(d)) return MM.day(d.slice(0, 10));
    if (/^\d{4}-\d{2}$/.test(d)) return MM.month(d);
    var q = /^(\d{4}) ?Q(\d)$/.exec(d); if (q) return "Q" + q[2] + " " + q[1];
    return d;
  }
  var GLOSS = [[/soft landing/i, "soft landing", "the economy slows without a recession"], [/hard landing/i, "hard landing", "a slowdown that ends in a recession"],
    [/overweight/i, "overweight", "holding more than the usual share"], [/underweight/i, "underweight", "holding less than the usual share"],
    [/equal-weight/i, "equal-weight", "every company in the index given the same weight"], [/hyperscaler/i, "hyperscalers", "the biggest cloud-computing companies"],
    [/upstream/i, "AI upstream names", "makers of the chips, power and parts AI runs on"], [/Russell 2000/, "Russell 2000", "an index of about 2,000 smaller U.S. companies"],
    [/small[- ]cap|small\/mid|SMID/i, "small caps", "smaller companies"], [/mid[- ]cap/i, "mid caps", "medium-sized companies"], [/\bPCE\b/, "PCE", "the government's consumer price measure the Fed aims at; core leaves out food and energy"],
    [/bear market/i, "bear market", "a fall of at least 20% from the record close"], [/terminal rate/i, "terminal rate", "the peak the rate is expected to reach"], [/Goldilocks/, "Goldilocks", "growth that is neither too hot nor too cold"]];
  function gloss(text) {   // a short plain-words line for finance terms found in a quote or label, or null
    var f = GLOSS.filter(function (g) { return g[0].test(text || ""); }); if (!f.length) return null;
    return h("small", { cls: "ws-gl", text: "In plain words: " + f.map(function (g) { return g[1] + " means " + g[2]; }).join("; ") + "." });
  }
  function pctOf(a, b) { return MM.signed(100 * (a / b - 1), 1); }
  function ofN(a, b) { return a + " of " + b; }
  function ptxt(el, t) { el.textContent = t; return el; }
  function table(id, head, rows, numCols) {
    var tb = $(id); tb.textContent = ""; numCols = numCols || [];
    tb.appendChild(h("tr", null, head.map(function (x, i) { return h("th", { cls: numCols.indexOf(i) >= 0 ? "n" : "", text: x }); })));
    rows.forEach(function (r) { tb.appendChild(h("tr", null, r.map(function (x, i) { var td = h("td", { cls: numCols.indexOf(i) >= 0 ? "n" : "" }); if (x && x.nodeType) td.appendChild(x); else td.textContent = x == null ? "" : String(x); return td; }))); });
  }
  function on(box, draw) { draw(); if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box); } }
  function stat(lab, big, small) { return h("div", { cls: "ws-fact" }, h("span", { cls: "sm-lab", text: lab }), h("b", { text: big }), small ? h("small", { text: small }) : null); }
  function pill(color, text, ns) { return h("span", { cls: "ws-pill" + (ns ? " ws-ns" : "") }, h("i", { style: "background:" + color, "aria-hidden": "true" }), text); }
  function ns() { return pill("transparent", "not stated", true); }
  function hbar(rows, o) {   // rows: {lab, v, max, color, text, mark, tip}
    var box = h("div", { cls: "ws-hbars" });
    rows.forEach(function (r) {
      var t = h("div", { cls: "ws-t" }, h("i", { style: "width:" + Math.max(0, 100 * r.v / r.max) + "%;background:" + r.color }));
      if (r.mark != null) t.appendChild(h("u", { style: "left:" + 100 * r.mark / r.max + "%" }));
      box.appendChild(h("div", { cls: "ws-hb" }, h("span", { cls: "ws-l", text: r.lab }), t, h("span", { cls: "ws-v", text: r.text })));
    });
    return box;
  }
  function pbars(el, rows) {   // probability-style rows: {lab, v (0-100), color, mark, thin, tip}
    el.textContent = "";
    rows.forEach(function (r) {
      var t = h("div", { cls: "ws-t" }, h("i", { style: "width:" + Math.max(0, Math.min(100, r.v)) + "%;background:" + r.color }));
      if (r.mark != null) t.appendChild(h("u", { style: "left:" + r.mark + "%" }));
      var row = h("div", { cls: "ws-pb" + (r.thin ? " thin" : ""), tabindex: 0, "aria-label": r.lab + ": " + MM.pct(r.v, 1) }, h("span", { cls: "ws-l", text: r.lab }), t, h("span", { cls: "ws-v", text: MM.pct(r.v, r.dec == null ? 1 : r.dec) }));
      if (r.tip) MM.tipOn(row, r.tip);
      el.appendChild(row);
    });
  }

  /* xy(box, o): lines over shared labels, allowing gaps (null) and a ratio scale. o.series [{name, color, v, dots}], o.x, o.fmt,
     o.xTick(label, i), o.tipTitle(label, i), o.log + o.ticks, o.shade [bool per point], o.zero, o.aria, o.height */
  function xy(box, o) {
    var n = o.x.length;
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 250 : (o.height || 300), mL = o.mL || 56, mR = small ? 10 : 22, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var vals = []; o.series.forEach(function (q) { q.v.forEach(function (v) { if (v != null) vals.push(v); }); });
      var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), Tk, f = o.log ? Math.log : function (v) { return v; };
      if (o.pad != null) { lo = Math.min(lo, o.pad); hi = Math.max(hi, o.pad); }
      if (o.log) { Tk = o.ticks.filter(function (t) { return t >= lo / 1.6 && t <= hi * 1.6; }); lo = Math.min(lo, Tk[0]); hi = Math.max(hi, Tk[Tk.length - 1]); }
      else { Tk = MM.ticks(lo, hi, small ? 4 : 5); var st = Tk.length > 1 ? Tk[1] - Tk[0] : 1; if (Tk[0] > lo) Tk.unshift(+(Tk[0] - st).toFixed(6)); if (Tk[Tk.length - 1] < hi) Tk.push(+(Tk[Tk.length - 1] + st).toFixed(6)); lo = Tk[0]; hi = Tk[Tk.length - 1]; }
      var X = function (i) { return mL + pw * i / (n - 1); }, Y = function (v) { return mT + ph * (f(hi) - f(v)) / (f(hi) - f(lo)); };
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria || "" }); box.appendChild(svg);
      if (o.shade) { var bw = pw / (n - 1); o.shade.forEach(function (on_, i) { if (on_) svg.appendChild(s("rect", { x: X(i) - bw / 2, y: mT, width: bw, height: ph, "class": "ws-shade" })); }); }
      Tk.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === o.zero ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = o.fmt(v, true); svg.appendChild(t); });
      var lastX = -99; o.x.forEach(function (lab, i) { var tx = o.xTick(lab, i, small); if (tx == null || X(i) - lastX < 46) return; lastX = X(i); var t = s("text", { x: X(i), y: ht - 6, "text-anchor": i === 0 ? "start" : "middle" }); t.textContent = tx; svg.appendChild(t); svg.appendChild(s("line", { x1: X(i), x2: X(i), y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); });
      o.series.forEach(function (q) {
        var d = "", pen = false;
        q.v.forEach(function (v, i) { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); pen = true; });
        svg.appendChild(s("path", { d: d, "class": "ln", style: "stroke:" + q.color + (q.thin ? ";stroke-width:1.5" : "") }));
        if (q.dots) q.v.forEach(function (v, i) { if (v != null) svg.appendChild(s("circle", { cx: X(i), cy: Y(v), r: small ? 2 : 2.6, style: "fill:" + q.color })); });
        if (q.rings) q.v.forEach(function (v, i) { if (v != null && q.rings[i]) svg.appendChild(s("circle", { cx: X(i), cy: Y(v), r: small ? 3.5 : 4.5, "class": "ws-ring", style: "stroke:" + q.color })); });
      });
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), i = Math.round((e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * (n - 1)); i = Math.max(0, Math.min(n - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        MM.showTip(MM.tipRows(o.tipTitle(o.x[i], i), o.series.map(function (q) { return [q.color, q.name, q.v[i] == null ? "not yet" : o.fmt(q.v[i])]; })), e.clientX, r.top + 40);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
    }
    on(box, draw);
  }

  /* rng(box, o): one column per item, a band from lo to hi plus marks. o.items [{lo, hi, marks:[{v, color, shape:"dot"|"ring"}]}],
     o.band (colour), o.fmt, o.xTick(item, i, small), o.tip(item), o.zero, o.aria, o.height */
  function rng(box, o) {
    var I = o.items, n = I.length;
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 260 : (o.height || 300), mL = 56, mR = 8, mT = 12, mB = 28, pw = w - mL - mR, ph = ht - mT - mB;
      var vals = []; I.forEach(function (it) { if (it.lo != null) vals.push(it.lo, it.hi); it.marks.forEach(function (m) { vals.push(m.v); }); });
      if (o.zero != null) vals.push(o.zero);
      var Tk = MM.ticks(Math.min.apply(null, vals), Math.max.apply(null, vals), small ? 4 : 5), st = Tk[1] - Tk[0];
      if (Tk[0] > Math.min.apply(null, vals)) Tk.unshift(+(Tk[0] - st).toFixed(6)); if (Tk[Tk.length - 1] < Math.max.apply(null, vals)) Tk.push(+(Tk[Tk.length - 1] + st).toFixed(6));
      var lo = Tk[0], hi = Tk[Tk.length - 1], X = function (i) { return mL + pw * (i + 0.5) / n; }, Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = Math.max(3, Math.min(30, pw / n * 0.5));
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria || "" }); box.appendChild(svg);
      Tk.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === o.zero ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = o.fmt(v, true); svg.appendChild(t); });
      var lastX = -99;
      I.forEach(function (it, i) {
        if (it.lo != null) svg.appendChild(s("rect", { x: X(i) - bw / 2, y: Y(it.hi), width: bw, height: Math.max(2, Y(it.lo) - Y(it.hi)), rx: Math.min(4, bw / 3), style: "fill:" + o.band + ";opacity:.38" }));
        it.marks.forEach(function (m) {
          var r = Math.max(2.5, Math.min(6, bw / 3));
          svg.appendChild(m.shape === "ring" ? s("circle", { cx: X(i), cy: Y(m.v), r: r, style: "fill:none;stroke-width:2;stroke:" + m.color }) : m.shape === "bar" ? s("line", { x1: X(i) - bw / 2 - 3, x2: X(i) + bw / 2 + 3, y1: Y(m.v), y2: Y(m.v), style: "stroke-width:3;stroke:" + m.color }) : s("circle", { cx: X(i), cy: Y(m.v), r: r, style: "fill:" + m.color }));
        });
        var tx = o.xTick(it, i, small); if (tx != null && X(i) - lastX >= 40) { lastX = X(i); var t = s("text", { x: X(i), y: ht - 8, "text-anchor": "middle" }); t.textContent = tx; svg.appendChild(t); }
        var hitR = s("rect", { x: X(i) - pw / n / 2, y: mT, width: pw / n, height: ph, fill: "transparent", tabindex: 0, "class": "hit" }); svg.appendChild(hitR);
        MM.tipOn(hitR, function () { return o.tip(it); });
      });
    }
    on(box, draw);
  }

  /* ---------- top ---------- */
  function prep(x) {
    D = x; SPX = D.spx.close; SPXD = D.spx.date; O = D.outlooks;
    PRIM = O.records.filter(function (r) { return r.type === "primary"; });
    var tg = D.board.strategists.map(function (r) { return r.target; }), mid = median(tg);
    T = { n: tg.length, mid: mid, lo: Math.min.apply(null, tg), hi: Math.max.apply(null, tg), above: tg.filter(function (v) { return v > SPX; }).length };
  }
  function dirs() { var c = { up: 0, mixed: 0, down: 0, ns: 0 }; PRIM.forEach(function (r) { var d = r.stocks && r.stocks.direction; c[d || "ns"]++; }); return c; }
  function hikes() { return O.records.filter(function (r) { return r.fed && r.fed.hikes_in_2027 != null; }); }
  function fedAny() { return O.records.filter(function (r) { return r.fed; }); }
  function fedDocs() { return fedAny().filter(function (r) { return r.type === "primary"; }); }
  function cutsN() { return D.outlooks.cuts.count_expecting_cuts; }
  function noCut() { var n = fedDocs().length; return cutsN() === 0 ? "None of the " + n + " documents that discuss the Fed expects a cut" : cutsN() + " of the " + n + " documents that discuss the Fed expect a cut"; }
  function moneyRow(id) { return D.money.rows.filter(function (r) { return r.measureId === id; })[0]; }
  function meas(id) { return D.money.measures.filter(function (m) { return m.id === id; })[0]; }
  function survey(k) { return D.surveys.filter(function (x) { return x.key === k; })[0]; }

  function lastRefresh() { var B = D.blocks, m = ""; Object.keys(B).forEach(function (k) { if (B[k].how === "daily" && B[k].checked > m) m = B[k].checked; }); return m; }
  var DAILY = [["onair", "the on-air clip titles"], ["money", "the money rows"], ["odds", "the Polymarket prices"], ["spx", "the S&P 500 close"]];
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function stamp() {
    var el = $("stamp"), B = D.blocks; el.textContent = "";
    [["Latest refresh: ", MM.day(lastRefresh()), ""],
     ["S&P 500 close used on this page: ", MM.num(SPX, 2), " on " + MM.day(SPXD)],
     ["Outlooks and forecasts kept by hand, as of ", MM.day(B.outlooks.as_of), ""],
     ["Each block shows its own dates", "", ""]].forEach(function (q) { el.appendChild(h("li", null, q[0], q[1] ? h("b", { text: q[1] }) : null, q[2])); });
    fresh(); asofs();
  }
  function freshText() {
    var B = D.blocks;
    var ok = DAILY.filter(function (p) { return !B[p[0]].stale; }), old = DAILY.filter(function (p) { return B[p[0]].stale; });
    var t0 = (ok.length ? "Checked every day: " + list(ok.map(function (p) { return p[1]; })) + " (last checked " + MM.day(ok.map(function (p) { return B[p[0]].checked; }).sort()[0]) + "). " : "") +
      old.map(function (p) { return "Not refreshed since " + MM.day(B[p[0]].checked < B[p[0]].as_of.slice(0, 10) ? B[p[0]].checked : B[p[0]].as_of.slice(0, 10)) + ": " + p[1] + ". "; }).join("");
    return [t0,
      "Kept by hand, each with its own date: the firms' outlooks (opened by " + MM.day(B.outlooks.as_of) + "), the strategists' targets (" + MM.day(B.board.as_of) + "), the economists' surveys (" + MM.day(B.econ.as_of) +
      "), FactSet's analyst figures (issue of " + MM.day(B.analysts.as_of) + "), the AAII poll (week to " + MM.day(B.aaii.as_of) + "), the fund manager survey (" + MM.day(B.bofa.as_of) + ") and the headline counts (to " + MM.day(B.headlines.as_of) + ")."];
  }
  function fresh() { var t = freshText(), el = $("fresh"); el.textContent = ""; el.appendChild(h("b", { text: "What refreshes. " })); el.appendChild(document.createTextNode(t[0] + t[1])); }
  function asofs() {
    var B = D.blocks, A = D.onair;
    function tag(id, parts) { var el = $("asof-" + id); if (!el) return; el.textContent = ""; parts.forEach(function (p) { el.appendChild(h("span", { cls: p[1] ? "ws-auto" : "", text: p[0] })); }); }
    function auto(b, text) { return b.stale ? [text + " · not refreshed since " + MM.day(b.checked < b.as_of.slice(0, 10) ? b.checked : b.as_of.slice(0, 10)), false] : [text + " · checked " + MM.day(b.checked), true]; }
    var hand = function (lab, d) { return [lab + " " + MM.day(d) + " · kept by hand", false]; };
    tag("outlooks", [hand("As of", B.outlooks.as_of)]);
    tag("money", [auto(B.money, "Oldest source data " + MM.day(B.money.as_of.slice(0, 10)) + " · each row shows its own date")]);
    tag("econ", [hand("As of", B.econ.as_of)]);
    tag("analysts", [hand("FactSet issue of", B.analysts.as_of)]);
    tag("board", [hand("As of", B.board.as_of)]);
    tag("odds", [auto(B.odds, "Prices read " + MM.day(B.odds.as_of))]);
    tag("surveys", [hand("AAII: week to", B.aaii.as_of), hand("Bank of America:", B.bofa.as_of)]);
    tag("onair", [auto(B.onair, "Clips of " + MM.dayShort(A.d0) + " to " + MM.day(A.d1) + (A.feeds_failed && A.feeds_n ? " · " + (A.feeds_n - A.feeds_failed) + " of " + A.feeds_n + " feeds answered on " + MM.day(A.fetched) : ""))]);
    tag("heads", [hand("To", B.headlines.as_of)]);
  }
  function tiles() {
    var c = dirs(), hk = hikes(), F = D.analysts.latest, L = D.forecasters.livingston.latest, fd = fedDocs(), hv = hk.map(function (r) { return r.fed.hikes_in_2027; });
    var med = L.sp500.median_forecasts.filter(function (m) { return m.horizon.indexOf("12") === 0; })[0];
    var box = $("tiles"); box.textContent = "";
    [["lead", "#outlooks", "Firm outlooks pointing U.S. stocks up in 2027", c.up + " of " + PRIM.length,
      c.mixed + " mixed and " + c.ns + " with no stated direction for U.S. stocks.", "See every firm"],
     ["", "#fed", "Outlooks that discuss the Fed and expect a rate cut in 2027", cutsN() + " of " + fd.length,
      noCut() + ". " + hk.length + " give a count of rate increases in 2027, from " + Math.min.apply(null, hv) + " to " + Math.max.apply(null, hv) + ".", "See the Fed views"],
     ["", "#analysts", "Company analysts' combined 12-month target", MM.num(F.bottom_up_target_price, 0),
      MM.signed(F.upside_pct, 1) + " from " + MM.num(F.index_close_used, 2) + ", the " + MM.dayShort(D.analysts.close_date) + " close FactSet used. " + MM.pct(F.ratings.buy_pct, 1) + " of " + MM.num(F.ratings.total, 0) + " ratings are Buy.", "See the analysts"],
     ["", "#econ", "Economists' median S&P 500 level for the end of 2027", MM.num(med.level, 0),
      MM.signed(med.change_from_base_pct, 1) + " from the Livingston Survey's own base of " + MM.num(L.sp500.base_level, 2) + ". " + L.panel + ".", "See the forecasters"]
    ].forEach(function (q) {
      box.appendChild(h("a", { cls: "card sm-tile " + q[0], href: q[1] }, h("span", { cls: "sm-lab", text: q[2] }), h("span", { cls: "sm-num", text: q[3] }), h("p", { cls: "say", text: q[4] }), h("span", { cls: "go", text: q[5] + " ›" })));
    });
  }
  function glance() {
    var c = dirs(), F = D.analysts.latest, L = D.forecasters.livingston.latest, b = survey("bofa"), a = survey("aaii"), V = named();
    var med = L.sp500.median_forecasts.filter(function (m) { return m.horizon.indexOf("12") === 0; })[0];
    var mg = moneyRow("cftc_sp500_managers"), hf = moneyRow("cftc_sp500_hedge"), ins = moneyRow("insiders_net"), rec = D.odds.polymarket.markets.us_recession_by_end_2027;
    var STEP = { 1: "Written and signed", 2: "Money moved", 3: "Surveyed and published numbers", 4: "Odds with money behind them", 5: "Investor polls", 6: "Spoken on air" };
    var up = V.filter(function (x) { return x.dir === "up"; }).length, dn = V.filter(function (x) { return x.dir === "down"; }).length;
    var G = $("glance"); G.textContent = "";
    [["1", "Firms' written outlooks", "U.S. stocks in 2027", c.up + " of " + PRIM.length + " point up", c.mixed + " mixed, " + c.ns + " not stated. " + noCut() + " in 2027.", "#outlooks"],
     ["2", "What the money did", "S&P 500 futures, change over about three months", "Asset managers " + mg.direction + "; leveraged funds " + hf.direction, "Contract-expiry weeks left out; compared up to " + MM.day(mg.cmpDate) + ". Company insiders: " + ins.direction + ".", "#money"],
     ["3", "Economists", "S&P 500 at the end of 2027", "Median " + MM.num(med.level, 0), "Livingston Survey, " + MM.month(L.released.slice(0, 7)) + ": " + MM.signed(med.change_from_base_pct, 1) + " from its own base", "#econ"],
     ["3", "Company analysts", "Where their targets add up to", MM.num(F.bottom_up_target_price, 0) + " in 12 months", "FactSet: " + MM.signed(F.upside_pct, 1) + " from its " + MM.num(F.index_close_used, 2) + " close; " + MM.pct(F.ratings.buy_pct, 1) + " of ratings Buy", "#analysts"],
     ["3", "Strategists' targets", "S&P 500 at the end of 2027", "Middle " + MM.num(T.mid, 0), T.above + " of " + T.n + " firms above the " + MM.dayShort(SPXD) + " close; range " + MM.num(T.lo, 0) + " to " + MM.num(T.hi, 0), "#board"],
     ["4", "Prediction-market traders", "U.S. recession by the end of 2027", MM.num(100 * rec.options[0].yes_price, 1) + "% Yes price", "Polymarket, read " + MM.day(rec.read) + "; a price, not a forecast by this page", "#odds"],
     ["5", "Fund managers", "How they held stocks in the " + MM.month(b.date.slice(0, 7)) + " survey", "Net " + b.rows[0][1] + " overweight", "Share holding more stocks than usual minus share holding fewer. Bank of America survey, " + MM.day(b.date) + " (" + b.rows[0][2] + ")", "#surveys"],
     ["5", "Individual investors", "Stocks in six months", a.rows[0][1] + " higher, " + a.rows[2][1] + " lower", "AAII, week to " + MM.day(a.date), "#surveys"],
     ["6", "Guests on air", "Direction calls in clip titles", up + " up, " + dn + " down, " + (V.length - up - dn) + " mixed", "Of " + V.length + " named calls, read by an AI model", "#onair"]
    ].forEach(function (q) {
      G.appendChild(h("a", { cls: "ws-col", href: q[5] }, h("span", { cls: "ws-rank", text: "Step " + q[0] + " · " + STEP[q[0]] }), h("span", { cls: "sm-lab", text: q[1] }), h("small", { text: q[2] }), h("b", { text: q[3] }), h("small", { text: q[4] })));
    });
    $("glance-cap").textContent = G.children.length + " groups, " + G.children.length + " different questions. Read across; nothing here is added together or averaged into one reading. Several groups can share a step of the evidence order.";
  }

  /* ---------- 1: written outlooks ---------- */
  function fmtVal(o, suffix, dec) {
    if (!o) return null;
    if (o.range) return (dec ? n2(o.range[0]) + "–" + n2(o.range[1]) : MM.num(o.range[0], 0) + "–" + MM.num(o.range[1], 0)) + suffix;
    if (o.value == null) return "";
    return (dec ? n2(o.value) : MM.num(o.value, 0)) + suffix;
  }
  function cell(label, content, r) { var c = h("div", { cls: "ws-gc" }, h("span", { cls: "ws-cl", text: label })); if (content) c.appendChild(content); else c.appendChild(r && r.type !== "primary" ? pill("transparent", "no document opened", true) : ns()); return c; }
  function fedText(f) {
    if (!f) return null;
    if (f.hikes_in_2027 == null) return h("span", null, f.end_2027_rate ? "no count for 2027" : "rate increases named", h("small", { text: f.end_2027_rate ? "rate " + f.end_2027_rate.replace(/^([\d.\-]+)/, "$1%") : "no count given" }));
    var k = f.hikes_in_2027; return h("span", null, incWord(k), f.end_2027_rate ? h("small", { text: "rate " + f.end_2027_rate.replace(/^([\d.\-]+)/, "$1%") }) : null);
  }
  var Y10K = { end: "end of 2027", average: "2027 average", range: "range for 2027" };
  function incWord(k) { return k === 0 ? "no rate increases in 2027" : k + " rate increase" + (k > 1 ? "s" : "") + " in 2027"; }
  function outlooks() {
    var c = dirs(), firms = {}; PRIM.forEach(function (r) { firms[r.firm] = 1; });
    var AR = O.records.filter(function (r) { return r.type !== "primary"; });
    var dates = O.records.map(function (r) { return r.pub; }).filter(function (d) { return d && d.length === 10; }).sort();
    var multi = Object.keys(firms).filter(function (f) { return PRIM.filter(function (r) { return r.firm === f; }).length > 1; });
    $("ol-lede").textContent = "A firm's yearly outlook is the strongest record on this page: written, dated and published under its name. We opened " + PRIM.length + " outlook documents from " + Object.keys(firms).length + " firms" + (multi.length ? " (" + multi.join(" and ") + " each publish several, from different arms, and their views differ)" : "") + ", dated " + MM.dayShort(dates[0]) + " to " + MM.day(dates[dates.length - 1]) + " where a date is shown, plus press reports of the targets of " + AR.map(function (r) { return r.short; }).join(" and ") + ", whose own notes we could not open.";
    $("ol-cap").textContent = "Source: each firm's own outlook page or document, opened by " + MM.day(O.as_of) + "; open a row for its words and link. Units of the same firm sit together (↳); documents with no direction and no number are folded at the foot. † marks a value as reported by a news outlet, not seen in the firm's own document. A blank field says “not stated”: the document gives no figure for it.";
    MM.key($("ol-key"), [[UP, "Points up"], [SU, "Points up, strong wording"], [MX, "Mixed"], [SAY, "A stated number (charts below)"], ["transparent", "Not stated: the document gives no figure"]]);
    var nsk = $("ol-key").lastChild; if (nsk && nsk.querySelector("i")) nsk.querySelector("i").className = "ws-nsk";
    var sp = $("ol-split"); sp.textContent = "";
    var bar = h("div", { cls: "ws-bar", role: "img", "aria-label": "Stock view in " + PRIM.length + " documents: " + c.up + " up, " + c.mixed + " mixed, " + c.ns + " not stated" });
    [[c.up, UP, ""], [c.mixed, MX, ""], [c.down, DN, ""], [c.ns, "transparent", "ws-nsb"]].forEach(function (q) { if (q[0]) bar.appendChild(h("i", { cls: q[2], style: "width:" + 100 * q[0] / PRIM.length + "%;background:" + q[1], text: String(q[0]) })); });
    sp.appendChild(bar);
    sp.appendChild(h("p", { text: "Stock view in the " + PRIM.length + " documents: " + c.up + " point up, " + c.mixed + " mixed, " + c.down + " down, " + c.ns + " state no direction for U.S. stocks." }));
    var G = $("ol-grid"); G.textContent = "";
    G.appendChild(h("div", { cls: "ws-ghead", role: "row" }, ["Firm", "U.S. stocks", "S&P 500, end of 2027", "U.S. growth 2027", "Fed in 2027", "10-year yield in 2027", ""].map(function (t) { return h("span", { role: "columnheader", text: t }); })));
    var quiet = O.records.filter(function (r) { return !r.shown; }), fold = null;
    O.records.forEach(function (r, i) {
      var st = r.stocks && r.stocks.direction, tg = r.target;
      var stockC = st ? pill(COL[st] ? COL[st][r.stocks.strength === "strong" ? "strong" : "ordinary"] : MX, st === "up" ? (r.stocks.strength === "strong" ? "Up, strong wording" : "Up") : st === "mixed" ? "Mixed" : "Down") : null;
      var tgC = tg ? h("span", null, fmtVal(tg, ""), tg.as_reported_by ? h("sup", { cls: "ws-ar", text: "†" }) : null, tg.document_value ? h("small", { text: "own page: " + MM.num(tg.document_value, 0) }) : tg.range ? h("small", { text: "a range" }) : (tg.note ? h("small", { text: /twelve-month/i.test(tg.note) ? "a 12-month target" : "" }) : null)) : null;
      var gdp = r.gdp && r.gdp.value != null ? h("span", null, (r.gdp.approx ? "about " : "") + fmtVal(r.gdp, "%", 1), r.gdp.approx ? h("small", { text: "approximate, " + r.gdp.approx }) : null) : null;
      var y10 = r.y10 ? (r.y10.value != null ? h("span", null, r.y10.kind === "average" ? n2(r.y10.value) + "%" : fmtVal(r.y10, "%", 1), h("small", { text: Y10K[r.y10.kind] + (r.y10.kind === "average" && r.y10.range ? "; range " + n2(r.y10.range[0]) + "–" + n2(r.y10.range[1]) + "%" : "") })) : h("span", null, "in words only", h("small", { text: "no point figure" }))) : null;
      var sum = h("summary", { role: "row" }, h("div", { cls: "ws-gf" }, h("b", { text: r.short }), h("small", { text: r.type === "primary" ? when(r.pub) : "press report only" })),
        cell("U.S. stocks", stockC, r), cell("S&P 500, end 2027", tgC, r), cell("Growth 2027", gdp, r), cell("Fed in 2027", fedText(r.fed), r), cell("10-year in 2027", y10, r));
      var body = h("div", { cls: "ws-gbody" }), L = h("div"), R = h("div");
      function q(text, by) { if (text) L.appendChild(h("blockquote", null, "“" + text + "”", by ? h("small", { text: by }) : null, gloss(text))); }
      q(r.theme, "The outlook's main theme"); if (r.stocks && r.stocks.quote && r.stocks.quote !== r.theme) q(r.stocks.quote, st ? "On U.S. stocks" : "On stocks (no direction for U.S. stocks stated)");
      if (r.global) q(r.global.quote, "On stocks worldwide, not a U.S. view: " + r.global.direction);
      if (r.stock_note && !st) L.appendChild(h("p", { cls: "ws-note", text: r.stock_note }));
      (r.other_q || []).forEach(function (x) { q(x.text, x.by); });
      if (r.global_note) L.appendChild(h("p", { cls: "ws-note", text: r.global_note }));
      if (tg) q(tg.quote, tg.as_reported_by ? "Target, as reported by " + tg.as_reported_by : "Target");
      if (tg && tg.quote_document) q(tg.quote_document, "The firm's own outlook page");
      if (r.fed && r.fed.quote) q(r.fed.quote, "On the Fed"); if (r.rec && r.rec.quote) q(r.rec.quote, "On recession" + (r.rec.value != null ? ": " + r.rec.value + "% odds" : ""));
      if (r.y10 && r.y10.quote) q(r.y10.quote, "On the 10-year yield");
      [["Leans toward", r.favors], ["Cautious on", r.cautious], ["Risks named", r.risks]].forEach(function (p) { if (p[1] && p[1].length) R.appendChild(h("p", null, h("b", { text: p[0] + ": " }), p[1].join(", "), gloss(p[1].join(", ")))); });
      if (r.epsg && r.epsg.value != null) R.appendChild(h("p", null, h("b", { text: "Earnings growth 2027: " }), r.epsg.value + "%" + (r.epsg.note ? " (" + r.epsg.note + ")" : "")));
      if (r.eps && r.eps.value != null) R.appendChild(h("p", null, h("b", { text: "Earnings per share 2027: " }), "$" + r.eps.value + (r.eps.as_reported_by ? " (as reported by " + r.eps.as_reported_by + ")" : "")));
      if (r.authors && r.authors.length) R.appendChild(h("p", null, h("b", { text: "Named in the document: " }), r.authors.join(", ")));
      R.appendChild(h("p", null, h("b", { text: r.unit + ": " }), link(r.link, r.title || "the source")));
      if (tg && tg.link && tg.link !== r.link) R.appendChild(h("p", null, h("b", { text: "Target source: " }), link(tg.link, tg.as_reported_by || "report")));
      (r.pages || []).forEach(function (pg) { R.appendChild(h("p", null, h("b", { text: "Same outlook, another chapter (" + pg.holds + "): " }), link(pg.link, pg.title))); });
      if (r.also) R.appendChild(h("p", null, h("b", { text: "Also in the firm's own written article, with " + r.also.supports + ": " }), link(r.also.link, r.also.title), " (“" + r.also.quotes.join("”; “") + "”)"));
      body.appendChild(L); body.appendChild(R);
      var prev = O.records[i - 1], row = h("details", { cls: "ws-grow" + (prev && prev.firm === r.firm && prev.shown === r.shown ? " ws-same" : "") }, sum, body);
      if (r.shown) G.appendChild(row);
      else {
        if (!fold) fold = h("div", { cls: "ws-gfold", role: "rowgroup" });
        fold.appendChild(row);
      }
    });
    if (fold) G.appendChild(h("details", { cls: "sm-d ws-quiet" }, h("summary", { text: "Show " + quiet.length + " more documents that state no U.S. stock direction and no number in these columns" }), fold));
    // phones: show the first 8 rows, the rest behind a button (the CSS hides .ws-late only at phone width)
    var oldMore = G.parentNode.querySelector(".ws-more"); if (oldMore) oldMore.parentNode.removeChild(oldMore);
    var shownRows = G.querySelectorAll(":scope > .ws-grow");
    if (shownRows.length > 8) {
      Array.prototype.forEach.call(shownRows, function (el, i) { if (i >= 8) el.classList.add("ws-late"); });
      G.classList.add("ws-cut");
      var more = h("button", { type: "button", cls: "ws-more", "aria-expanded": "false", "aria-controls": "ol-grid", text: "Show all " + shownRows.length + " firm rows" });
      more.addEventListener("click", function () { var open = G.classList.toggle("ws-cut") === false; more.setAttribute("aria-expanded", open ? "true" : "false"); more.textContent = open ? "Show fewer rows" : "Show all " + shownRows.length + " firm rows"; });
      G.parentNode.insertBefore(more, G.nextSibling);
    }
    var tv = O.records.filter(function (r) { return r.target; }).map(function (r) { return r.target.value; });
    var ar = O.records.filter(function (r) { return r.target && r.target.as_reported_by; }).map(function (r) { return r.target.value; }), ow = O.records.filter(function (r) { return r.target && !r.target.as_reported_by; }).map(function (r) { return r.target.value; });
    function span(v) { return "middle " + MM.num(median(v), 0) + ", range " + MM.num(Math.min.apply(null, v), 0) + " to " + MM.num(Math.max.apply(null, v), 0); }
    $("ol-read").textContent = "Of the " + (PRIM.length - c.ns) + " documents that state a direction for U.S. stocks, " + c.up + " point up. The " + tv.length + " S&P 500 targets run from " + MM.num(Math.min.apply(null, tv), 0) + " to " + MM.num(Math.max.apply(null, tv), 0) + " (middle " + MM.num(median(tv), 0) + "), against the " + MM.day(SPXD) + " close of " + MM.num(SPX, 2) + ": " + ow.length + " seen in the firms' own documents (" + span(ow) + ") and " + ar.length + " as reported by the press (†; " + span(ar) + "). " + quiet.length + " documents state no U.S. stock direction and no number in these columns; they are folded at the foot of the table. A direction word is the firm's own; we did not grade how sure it sounds beyond marking strong wording.";

    // Fed: no cuts
    var F = fedAny().filter(function (r) { return r.type === "primary"; }), HK = hikes(), hv = HK.map(function (r) { return r.fed.hikes_in_2027; }), noCount = F.filter(function (r) { return r.fed.hikes_in_2027 == null; });
    $("cuts-h").textContent = noCut() + " in 2027";
    $("cuts-cap").textContent = "What each document says about the federal funds rate (the Fed's main interest rate) in calendar 2027: how many rate increases (hikes) it expects that year. The Dec 9, 2026 increase, already made, is not counted. Most documents were written before that meeting, so their own words may count it; where a document's increases run across December 2026 and early 2027 without saying which fall in 2027, it is listed by the rate it expects instead and left out of the count. " + (PRIM.length - F.length) + " of the " + PRIM.length + " documents say nothing about the Fed.";
    var HB = $("hikes"); HB.textContent = "";
    HB.appendChild(h("div", { cls: "ws-hk ws-none" }, h("h4", null, h("b", { text: String(cutsN()) }), "expect cuts"), h("ul", null, h("li", { text: cutsN() === 0 ? "No document's main case has a cut" : "" }))));
    var ks = hv.filter(function (v, i) { return hv.indexOf(v) === i; }).sort();
    ks.forEach(function (k) {
      var g = HK.filter(function (r) { return r.fed.hikes_in_2027 === k; });
      HB.appendChild(h("div", { cls: "ws-hk" }, h("h4", null, h("b", { text: String(g.length) }), incWord(k)), h("ul", null, g.map(function (r) { return h("li", { text: r.short }); }))));
    });
    HB.style.setProperty("--hk-n", String(HB.children.length));   // one column per count tile, so the row fills the panel
    if (noCount.length) HB.appendChild(h("div", { cls: "ws-hk ws-hkw" }, h("h4", null, h("b", { text: String(noCount.length) }), "discuss the Fed, no 2027 count"), h("ul", null, noCount.map(function (r) { return h("li", null, r.short, r.fed.end_2027_rate ? h("small", { text: " rate " + r.fed.end_2027_rate.replace(/^([\d.\-]+)/, "$1%") }) : null); }))));
    var recs = O.recession;
    $("cuts-read").textContent = noCut() + " in 2027 in its main case. " + HK.length + " give a count of rate increases in 2027, from " + Math.min.apply(null, hv) + " to " + Math.max.apply(null, hv) + " (middle " + median(hv) + "); " + noCount.length + " more discuss the Fed without a count for 2027. The only mention of a cut in the documents' quoted words is conditional, from BlackRock: “" + D.outlooks.cuts.quote_blackrock + "” On recession, " + recs.stated_odds.map(function (x) { return x.source.split(" / ")[1] + " puts the odds at " + x.value_pct + "%"; }).join("; ") + ", and " + recs.no_recession_base_case.length + " documents say a recession is not their main case.";
    var fq = $("fed-q"); fq.textContent = "";
    F.forEach(function (r) { fq.appendChild(h("li", null, h("b", { text: r.short + ": " }), "“" + r.fed.quote + "” ", link(r.link, "source"))); });

    // number strips
    var SB = $("ol-strips"); SB.textContent = "";
    function strip(title, sub, pick, fmt, opts) {
      var R = O.records.filter(function (r) { var o = pick(r); return o && o.value != null; }).map(function (r) { var o = pick(r); return { r: r, v: o.value, lo: o.range ? o.range[0] : null, hi: o.range ? o.range[1] : null, ar: !!o.as_reported_by, ap: o.approx, kind: o.kind }; })
        .sort(function (a, b) { return b.v - a.v; });
      var all = []; R.forEach(function (x) { all.push(x.v); if (x.lo != null) all.push(x.lo, x.hi); }); if (opts.ref != null) all.push(opts.ref);
      var tk = MM.ticks(Math.min.apply(null, all), Math.max.apply(null, all), 4), st = tk[1] - tk[0];
      if (tk[0] > Math.min.apply(null, all)) tk.unshift(+(tk[0] - st).toFixed(6)); if (tk[tk.length - 1] < Math.max.apply(null, all)) tk.push(+(tk[tk.length - 1] + st).toFixed(6));
      var lo = tk[0], hi = tk[tk.length - 1], P = function (v) { return 100 * (v - lo) / (hi - lo); }, md = median(R.map(function (x) { return x.v; }));
      var box = h("div", { cls: "ws-strip" }, h("h4", { text: title }), h("p", { text: sub + " " + (opts.midLab || "Middle") + " " + fmt(md) + (opts.ref != null ? "; solid line: " + opts.refLab : "") + "." }));
      var rowsBox = h("div", { cls: "ws-srows" });   // on phones the reference lines are drawn once across all rows (see page.css)
      rowsBox.appendChild(h("u", { cls: "ws-ovl", style: "left:" + P(md) + "%", "aria-hidden": "true" })); if (opts.ref != null) rowsBox.appendChild(h("s", { cls: "ws-ovl", style: "left:" + P(opts.ref) + "%", "aria-hidden": "true" }));
      box.appendChild(rowsBox);
      R.forEach(function (x) {
        var t = h("span", { cls: "ws-trk" });
        t.appendChild(h("u", { style: "left:" + P(md) + "%" })); if (opts.ref != null) t.appendChild(h("s", { style: "left:" + P(opts.ref) + "%" }));
        if (x.lo != null) t.appendChild(h("em", { style: "left:" + P(x.lo) + "%;width:" + (P(x.hi) - P(x.lo)) + "%" }));
        t.appendChild(h("i", { style: "left:" + P(x.v) + "%" }));
        var row = h("div", { cls: "ws-srow", tabindex: 0 }, h("span", { cls: "ws-l", text: x.r.short }), t, h("span", { cls: "ws-v", text: (x.ap ? "about " : "") + (x.kind === "average" ? fmt(x.v) + " avg." : x.lo != null ? fmt(x.lo) + "–" + fmt(x.hi) : fmt(x.v)) + (x.kind === "end" ? " end" : "") + (x.ar ? " †" : "") }));
        MM.tipOn(row, function () { return MM.tipBox(x.r.unit, title + ": " + (x.kind === "average" ? "average " + fmt(x.v) + (x.lo != null ? ", range " + fmt(x.lo) + " to " + fmt(x.hi) : "") : x.lo != null ? fmt(x.lo) + " to " + fmt(x.hi) + " (middle " + fmt(x.v) + ")" : fmt(x.v)) + (x.kind ? " · " + Y10K[x.kind] : ""), x.ar ? "As reported by a news outlet" : x.ap ? "Approximate, " + x.ap : "From the firm's own document"); });
        rowsBox.appendChild(row);
      });
      var ax = h("div", { cls: "ws-saxis", "aria-hidden": "true" }); tk.forEach(function (v, k) { ax.appendChild(h("span", { style: "left:" + P(v) + "%" + (k === 0 ? ";transform:none" : k === tk.length - 1 ? ";transform:translateX(-100%)" : ""), text: fmt(v) })); }); box.appendChild(ax);
      SB.appendChild(box); return R;
    }
    var r1 = strip("S&P 500 at the end of 2027", "Index level.", function (r) { return r.target; }, function (v) { return MM.num(v, 0); }, { ref: SPX, refLab: MM.dayShort(SPXD) + " close, " + MM.num(SPX, 0) });
    var r2 = strip("U.S. economic growth in 2027", "Real GDP, percent; definitions differ slightly by firm.", function (r) { return r.gdp; }, function (v) { return n2(v) + "%"; }, {});
    var YK = O.records.filter(function (r) { return r.y10 && r.y10.value != null; }), yc = function (k) { return YK.filter(function (r) { return r.y10.kind === k; }).length; };
    var r3 = strip("10-year Treasury yield in 2027", "Percent. The firms give different kinds of figure: " + yc("end") + " a point for the end of 2027 (“end”), " + yc("range") + " a range for the year (bar, dot at its midpoint) and " + yc("average") + " an average for the year (“avg.”, its range shown as a bar). They are not the same measure, so read them side by side.", function (r) { return r.y10; }, function (v) { return n2(v) + "%"; }, { midLab: "Middle of the " + YK.length + " figures, counting each range by its midpoint:" });
    var rows = []; [["S&P 500 end 2027", r1, function (v) { return MM.num(v, 0); }], ["Growth 2027", r2, function (v) { return n2(v) + "%"; }], ["10-year in 2027", r3, function (v) { return n2(v) + "%"; }]].forEach(function (g) {
      g[1].forEach(function (x) { rows.push([g[0], x.r.unit, (x.ap ? "about " : "") + (x.kind === "average" ? "average " + g[2](x.v) + (x.lo != null ? " (range " + g[2](x.lo) + " to " + g[2](x.hi) + ")" : "") : x.lo != null ? g[2](x.lo) + " to " + g[2](x.hi) : g[2](x.v)) + (x.kind ? ", " + Y10K[x.kind] : ""), x.ar ? "as reported" : x.ap ? "approximate, " + x.ap : "own document"]); });
    });
    table("ol-num-tbl", ["Field", "Firm", "Value", "Seen in"], rows);

    // ranked lists
    var N = PRIM.length, K = $("ol-ranks"); K.textContent = "";
    $("rk-cap").textContent = "How many of the " + N + " documents name each item. Labels are the collector's own short categories, mapped from each document's words; open a firm above for the exact wording.";
    var trows = [];
    [["Risks named", O.risks], ["Areas they lean toward", O.favored], ["Areas they are cautious on", O.cautious]].forEach(function (g) {
      var top = g[1].filter(function (x, i) { return x[1] >= 2 && i < 8; }), rest = g[1].slice(top.length), rmax = rest.length ? rest[0][1] : 0;
      var col = h("div", null, h("h4", { text: g[0] }));
      col.appendChild(hbar(top.map(function (x) { return { lab: x[0], v: x[1], max: N, color: CNT, text: x[1] + " of " + N }; })));
      if (rest.length) col.appendChild(h("details", { cls: "sm-d ws-moreD" }, h("summary", { text: "Show " + rest.length + " more, each named by " + (rmax === 1 ? "one document" : rmax + " or fewer") }),
        hbar(rest.map(function (x) { return { lab: x[0], v: x[1], max: N, color: CNT, text: x[1] + " of " + N }; })), gloss(rest.map(function (x) { return x[0]; }).join(", "))));
      K.appendChild(col); g[1].forEach(function (x) { trows.push([g[0], x[0], x[1] + " of " + N]); });
    });
    table("ol-rank-tbl", ["List", "Item", "Documents"], trows, [2]);
    var dl = $("ol-dis"); dl.textContent = "";
    O.disagree.forEach(function (x) { dl.appendChild(h("li", null, h("b", { text: x.topic }), x.detail)); });
  }

  /* ---------- 2: what the money did ---------- */
  var MF = {
    cftc_sp500_managers: function (v) { return neg(v, MM.num(v, 1) + "%"); }, cftc_sp500_hedge: function (v) { return neg(v, MM.num(v, 1) + "%"); },
    buybacks: function (v) { return "$" + MM.num(v, 1) + " billion"; },
    insiders_net: function (v) { return neg(v, "$" + MM.num(v, 2) + " billion"); }, opt_pc_equity: function (v) { return MM.num(v, 2) + " puts per call"; }
  };
  var MA = {
    cftc_sp500_managers: function (v) { return neg(v, MM.num(v, 0) + "%"); }, cftc_sp500_hedge: function (v) { return neg(v, MM.num(v, 0) + "%"); },
    buybacks: function (v) { return "$" + MM.num(v, 0) + "B"; },
    insiders_net: function (v) { return neg(v, "$" + MM.num(v, 0) + "B"); }, opt_pc_equity: function (v) { return MM.num(v, 2); }
  };
  var LINE = {
    cftc_sp500_managers: "Big investors such as mutual and pension funds: S&P 500 futures held to gain if the index rises (long) minus those held to gain if it falls (short), as a share of all open contracts.",
    cftc_sp500_hedge: "Hedge funds and other traders who borrow to trade, the same measure. Below zero means more short than long.",
    buybacks: "Cash a fixed set of S&P 500 companies spent buying back their own shares each quarter.",
    insiders_net: "Company officers and directors: dollars of their own company's stock bought minus sold on the open market, each month.",
    opt_pc_equity: "Put options (which pay if a stock falls) traded for each call option (which pays if it rises), on single stocks and funds, each month."
  };
  var UNIT = { cftc_sp500_managers: "net long minus net short (contracts that gain if the index rises, minus those that gain if it falls), as a percent of open interest (all contracts outstanding); below zero means net short",
    cftc_sp500_hedge: "net long minus net short, as a percent of open interest (all contracts outstanding); below zero means net short (more contracts that gain if the index falls)" };
  function changeText(r, f) {
    var c = r.comparedWith, m, at = when(r.latestDate);
    if (c === "expiry-adjusted") return "Average of the 4 weeks to " + MM.day(r.nowWeeks[3]) + ": " + f(r.valueNow) + ", against " + f(r.valueThen) + " for the 4 weeks to " + MM.day(r.thenWeeks[3]) + ". Expiry weeks are left out of both.";
    if ((m = /^(\d+)-week average ending (\d+) weeks earlier/.exec(c))) return "Average of the last " + m[1] + " weeks: " + f(r.valueNow) + ", against " + f(r.valueThen) + " for the " + m[1] + " weeks ending " + m[2] + " weeks earlier.";
    if ((m = /^average of the (\d+) months before/.exec(c))) return "Average of the last " + m[1] + " months: " + f(r.valueNow) + ", against " + f(r.valueThen) + " for the " + m[1] + " months before.";
    if ((m = /^previous quarter \((.+)\)/.exec(c))) return at + ": " + f(r.valueNow) + ", against " + f(r.valueThen) + " in the previous quarter (" + when(m[1]) + ").";
    if ((m = /^(\d+) months earlier(?: \((.+)\))?/.exec(c))) return at + ": " + f(r.valueNow) + ", against " + f(r.valueThen) + " " + m[1] + " months earlier" + (m[2] ? " (" + when(m[2]) + ")" : "") + ".";
    return at + ": " + f(r.valueNow) + ", against " + f(r.valueThen) + " (" + c + ").";
  }
  function cap1(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function money() {
    var R = D.money.rows;
    $("mo-lede").textContent = "Words cost nothing; positions cost money if they turn out wrong. Here is what " + R.length + " groups did over about three months, each from its own official record and each with its own most recent date. A direction word describes only the change in the number. It is not a call on what comes next.";
    var mg = moneyRow("cftc_sp500_managers");
    $("mo-cap").textContent = "Rule for the direction words: " + D.money.directionRule.replace("one standard deviation", "one standard deviation (the typical distance of a reading from its average)").replace(" Each row states its exact rule.", "") + " For the two futures rows: contract-expiry weeks (the weeks of the third Friday of March, June, September and December) are left out of both rows, so the two are compared on the same weeks. The swing in those weeks is clear for asset managers (their number dips in the expiry week and recovers the next; dealers' number moves the other way, up and then back), not for leveraged funds. The reading compared is the one from " + MM.day(mg.cmpDate) + ", the last before the " + MM.day(mg.latestDate) + " expiry-week reading. The strip shows where the reading used sits in the history held for that measure: left is the lowest reading, right the highest.";
    var G = $("svd"); G.textContent = "";
    G.appendChild(h("div", { cls: "ws-shead", role: "row" }, ["Group", "What is measured", "Reading used", "Change over about three months", "Where it sits in its own history"].map(function (t) { return h("span", { role: "columnheader", text: t }); })));
    R.forEach(function (r) {
      var m = meas(r.measureId), f = MF[r.measureId], X = r.comparedWith === "expiry-adjusted", P = X ? { value: r.percentile, n: r.pctN, from: r.pctFrom } : m.percentile, dir = r.direction || (r.change > 0 ? "more puts per call" : r.change < 0 ? "fewer puts per call" : "about unchanged");
      var pos = h("div", null, h("span", { cls: "ws-cl", text: "In its own history" }), h("div", { cls: "ws-pos", role: "img", "aria-label": P.value + "% of readings at or below the reading used" }, h("i", { style: "left:" + P.value + "%" })),
        h("div", { cls: "ws-posl" }, h("span", { text: "lowest" }), h("span", { text: "highest" })),
        h("small", { text: P.value + "% of " + P.n + " " + (m.freq.split(" ")[0]) + " readings since " + when(P.from) + (X ? ", expiry weeks left out," : "") + " were at or below this." }));
      G.appendChild(h("div", { cls: "ws-srow2", role: "row" },
        h("div", null, h("b", { cls: "ws-g", text: r.group }), r.src && r.src.late ? h("small", { cls: "ws-late", text: "Source file last updated " + MM.day(r.src.date) + "; not refreshed since." }) : null),
        h("div", null, h("span", { cls: "ws-cl", text: "Measure" }), m.title, h("small", { text: LINE[r.measureId] })),
        h("div", null, h("span", { cls: "ws-cl", text: "Reading used" }), h("span", { cls: "ws-big", text: f(X ? r.cmpValue : r.latest) }), h("small", { text: X ? MM.day(r.cmpDate) + ". The " + MM.day(r.latestDate) + " reading, " + f(r.latest) + ", fell in a contract-expiry week and is left out." : when(r.latestDate) })),
        h("div", null, h("span", { cls: "ws-cl", text: "Change" }), h("span", { cls: "ws-dir", text: dir }), h("small", { text: changeText(r, f) + (r.note ? " " + r.note : "") })),
        pos));
    });
    var named_ = R.filter(function (r) { return r.direction; });
    $("mo-read").textContent = "Over about three months: " + named_.map(function (r) { return r.group.toLowerCase().replace(/^s&p/, "S&P") + ", " + r.direction; }).join("; ") + ". For futures, “less short than before” means the group still bets on a fall more than a rise, but by less. Futures positions show bets on the index, not the groups' stock holdings. Company insiders' net figure is below zero in nearly every month, so “selling less” means the figure rose.";
    // small multiples
    var box = $("mult"); box.textContent = "";
    D.money.measures.forEach(function (m) {
      var last = m.latest.date, S = m.series.filter(function (p) { return p[0] <= last; }), id = "mc-" + m.id, tid = "mt-" + m.id;
      var card = h("div", { cls: "card" }, h("h4", { text: m.title }), h("p", { cls: "cap", text: LINE[m.id] + " Unit: " + (UNIT[m.id] || m.unit) + ". " + cap1(m.freq) + "." }), h("div", { cls: "sm-chart", id: id }),
        h("details", { cls: "sm-d" }, h("summary", { text: "See the " + S.length + " readings as a table" }), h("div", { cls: "sm-scroll" }, h("table", { cls: "sm-tbl", id: tid }))));
      if (m.seriesNote) card.insertBefore(h("p", { cls: "cap", text: "The chart shows the last " + S.length + " readings; the history strip above uses all " + m.percentile.n + " since " + when(m.percentile.from) + "." }), card.querySelector(".sm-chart"));
      var EX = m.expiry || [], isX = S.map(function (p) { return EX.indexOf(p[0]) >= 0; });
      if (EX.length) card.insertBefore(h("p", { cls: "cap", text: "Open circles mark the " + EX.length + " contract-expiry weeks. " + (m.id === "cftc_sp500_managers" ? "Each quarter, in the week futures contracts expire, this number dips and recovers; those weeks are left out of the comparisons above. " : "This number shows no clear swing in those weeks; they are still left out of the comparisons above, so both futures rows use the same weeks. ") + "The last reading, " + MM.day(S[S.length - 1][0]) + ", is one of them." }), card.querySelector(".sm-chart"));
      box.appendChild(card);
      var lowZero = Math.min.apply(null, S.map(function (p) { return p[1]; })) < 0;
      xy($(id), { x: S.map(function (p) { return p[0]; }), series: [{ name: "Reading", color: INK, v: S.map(function (p) { return p[1]; }), rings: EX.length ? isX : null }], zero: lowZero ? 0 : undefined, pad: lowZero ? 0 : undefined,
        fmt: function (v, ax) { return ax ? MA[m.id](v) : MF[m.id](v); }, height: 230, mL: 58,
        xTick: function (l, i) { var y = l.slice(0, 4); return (i > 0 && y !== S[i - 1][0].slice(0, 4)) || (i === 0 && (l.slice(5, 7) === "01" || /Q1$/.test(l))) ? y : null; }, tipTitle: function (l, i) { return when(l) + (isX[i] ? " (contract-expiry week)" : ""); }, aria: m.title + ", " + S.length + " readings" + (EX.length ? ", contract-expiry weeks marked" : "") });
      table(tid, EX.length ? ["Date", "Value", "Expiry week"] : ["Date", "Value"], S.slice().reverse().map(function (p) { return EX.length ? [when(p[0]), MF[m.id](p[1]), EX.indexOf(p[0]) >= 0 ? "yes, left out" : ""] : [when(p[0]), MF[m.id](p[1])]; }), [1]);
    });
    var hl = $("mo-hidden"); hl.textContent = "";
    D.money.hidden.forEach(function (x) { hl.appendChild(h("li", null, h("b", { text: x[0] + ": " }), x[1])); });
  }

  /* ---------- 3: economists and forecasters ---------- */
  function econ() {
    var F = D.forecasters, L = F.livingston.latest, LS = L.sp500, med = LS.median_forecasts;
    $("ec-lede").textContent = "Economists and professional forecasters answer the same questions on a fixed schedule, so their numbers can be set against earlier years. Most are run by the Federal Reserve system; the CFO Survey is run by Duke University with two Reserve Banks, and NABE is an association of business economists. None of the numbers is a forecast by this page.";
    $("lv-h").textContent = L.survey + ": where economists put the S&P 500";
    $("lv-sum").textContent = "See every median in the " + L.survey;
    $("lv-src").textContent = F.livingston.name + ". " + L.who_is_asked + ". " + L.panel + "; " + L.stat + ". Released " + MM.day(L.released) + ".";
    var m12 = med.filter(function (m) { return m.horizon.indexOf("12") === 0; })[0], m24 = med.filter(function (m) { return m.horizon.indexOf("24") === 0; })[0], cv = LS.computed_vs_latest_close;
    var fx = $("lv-facts"); fx.textContent = "";
    fx.appendChild(stat("Median for " + MM.day(m12.date), MM.num(m12.level, 2), MM.signed(m12.change_from_base_pct, 1) + " from the survey's own base of " + MM.num(LS.base_level, 2) + ", the last level known when the questions went out on " + MM.day(L.questionnaire_sent) + "."));
    fx.appendChild(stat("Same median, against " + MM.dayShort(SPXD) + " close", pctOf(m12.level, SPX), "Computed here, not by the survey, against the " + MM.day(SPXD) + " close of " + MM.num(SPX, 2) + "."));
    fx.appendChild(stat("June 2026 survey's median for end-2027", MM.num(LS.previous_survey_june_2026.dec_2027, 2), "From a base of " + MM.num(LS.previous_survey_june_2026.base_level, 2) + ". The December survey raised it by " + MM.num(m12.level - LS.previous_survey_june_2026.dec_2027, 0) + " points."));
    fx.appendChild(stat("Median for " + MM.day(m24.date), MM.num(m24.level, 2), MM.signed(m24.change_from_base_pct, 1) + " from the same base."));
    var G = L.gdp_real, U = L.unemployment_pct, C = L.cpi_inflation_pct, Yd = L.yield_10y_pct, B = L.tbill_3m_pct;
    table("lv-tbl", ["Measure", "Median", "Earlier survey"], med.map(function (m) { return ["S&P 500 on " + MM.day(m.date), MM.num(m.level, 2) + " (" + MM.signed(m.change_from_base_pct, 1) + " from base)", m.date.slice(0, 7) === "2027-12" ? MM.num(LS.previous_survey_june_2026.dec_2027, 2) : m.date.slice(0, 7) === "2027-06" ? MM.num(LS.previous_survey_june_2026.jun_2027, 2) : m.date.slice(0, 7) === "2026-12" ? MM.num(LS.previous_survey_june_2026.dec_2026, 2) : ""]; }).concat([
      ["Real GDP growth, 2026 to 2027 (annual)", G.annual_2026_to_2027 + "%", ""], ["Real GDP growth, first half of 2027 (annual rate)", G.h1_2027_annualized + "%", G.previous_h1_2027 + "%"],
      ["Unemployment rate, Dec 2027", U.dec_2027 + "%", ""], ["Consumer price inflation, 2027 average", C.annual_avg_2027 + "%", C.previous_2027 + "%"],
      ["10-year Treasury yield, Dec 2027", n2(Yd.dec_2027) + "%", n2(Yd.previous.dec_2027) + "%"], ["3-month Treasury bill, Dec 2027", n2(B.dec_2027) + "%", ""]]), [1, 2]);
    // history
    var H = F.livingston.rows;
    $("lvh-cap").textContent = "Each pair is one survey: the median forecast for the S&P 500 a year later, and the month-end close the index actually reached in that month (Market Moods market data). Surveys since " + when(F.livingston.first) + ", when the question moved to the S&P 500. Ratio scale, so equal steps are equal percent changes.";
    MM.key($("lvh-key"), [[SRV, "Median forecast, 12 months ahead"], [INK, "Level reached in the target month", 1]]);
    xy($("lvh"), { x: H.map(function (r) { return r.target_month_end; }), series: [{ name: "Median forecast", color: SRV, v: H.map(function (r) { return r.median_12m; }), dots: true, thin: true }, { name: "Level reached", color: INK, v: H.map(function (r) { return r.level_at_target; }) }],
      log: true, ticks: [250, 500, 1000, 2000, 4000, 8000, 16000], fmt: function (v) { return MM.num(v, 0); }, xTick: function (l, i, sm) { var y = +l.slice(0, 4); return l.slice(5) === "12" && y % (sm ? 10 : 5) === 0 ? String(y) : null; },
      tipTitle: function (l, i) { return "Survey of " + when(H[i].survey) + ", for " + when(l); }, aria: "Livingston Survey median 12-month S&P 500 forecasts against the level reached, since " + F.livingston.first, height: 320 });
    var done = H.filter(function (r) { return r.level_at_target != null; }), ab = done.filter(function (r) { return r.level_at_target > r.median_12m; }).length, be = done.filter(function (r) { return r.level_at_target < r.median_12m; }).length;
    var gaps = done.map(function (r) { return Math.abs(100 * (r.level_at_target / r.median_12m - 1)); });
    $("lvh-read").textContent = "Of the " + done.length + " surveys since " + when(F.livingston.first) + " whose target month has passed, the level reached was above the median forecast in " + ab + " and below it in " + be + ". The typical distance between the two, either way, was " + MM.pct(median(gaps), 1) + ". This is a record of the group's numbers, not a test of any person. " + (H.length - done.length) + " surveys are still open, including the " + L.survey + ".";
    table("lvh-tbl", ["Survey", "Base level", "Median for 12 months later", "Target month", "Level reached", "Reached vs median"], H.slice().reverse().map(function (r) {
      return [when(r.survey), MM.num(r.base, 2), MM.num(r.median_12m, 2), when(r.target_month_end), r.level_at_target == null ? "not yet" : MM.num(r.level_at_target, 2), r.level_at_target == null ? "" : pctOf(r.level_at_target, r.median_12m)];
    }), [1, 2, 4, 5]);
    // SPF
    var SP = F.spf.latest, PD = SP.probability_of_decline_in_real_gdp_pct, prev = PD.previous_survey;
    $("spf-cap").textContent = F.spf.name + ", " + SP.survey + " (" + SP.panel + "), released " + MM.day(SP.released) + ". The average chance the forecasters give that real GDP (the economy's output after inflation) shrinks in each quarter. The upright tick is the previous survey's figure for the same quarter.";
    var qs = Object.keys(PD).filter(function (k) { return /^q\d{4}Q\d$/.test(k); }).sort();
    pbars($("spf-bars"), qs.map(function (k) { var lab = "Q" + k.slice(6) + " " + k.slice(1, 5); return { lab: lab, v: PD[k], color: SRV, mark: prev[k], tip: function () { return MM.tipBox(lab, "Chance of a decline: " + MM.pct(PD[k], 1), prev[k] != null ? "Previous survey: " + MM.pct(prev[k], 1) : "Not asked in the previous survey"); } }; }));
    var SR = F.spf.rows;
    MM.key($("spfh-key"), [[SRV, "Chance of a decline in the next quarter (survey average)"], ["var(--ws-shade)", "A recession quarter, as dated by the National Bureau of Economic Research (NBER), shaded"]]);
    xy($("spfh"), { x: SR.map(function (r) { return r[0] + "Q" + r[1]; }), series: [{ name: "Chance of a decline", color: SRV, v: SR.map(function (r) { return r[2]; }) }], shade: SR.map(function (r) { return r[3] === 1; }), pad: 0,
      fmt: function (v) { return MM.pct(v, 0); }, xTick: function (l, i, sm) { var y = +l.slice(0, 4); return l.slice(4) === "Q1" && y % (sm ? 20 : 10) === 0 ? String(y) : null; }, tipTitle: function (l) { return when(l) + (SR[0] ? "" : ""); },
      aria: "Survey of Professional Forecasters chance of a decline in real GDP, by quarter asked about, since " + SR[0][0], height: 240 });
    var hiR = SR.reduce(function (a, r) { return r[2] > a[2] ? r : a; }), mdn = median(SR.map(function (r) { return r[2]; })), lastR = SR[SR.length - 1];
    $("spf-read").textContent = "For " + "Q" + lastR[1] + " " + lastR[0] + ", the quarter after this survey, the average chance of a decline is " + MM.pct(lastR[2], 1) + ", against a middle of " + MM.pct(mdn, 1) + " for every quarter since " + SR[0][0] + " and a high of " + MM.pct(hiR[2], 1) + " (Q" + hiR[1] + " " + hiR[0] + "). The chart is aligned to the quarter being asked about, not the survey date. The same forecasters' median for 2027 growth is " + SP.real_gdp_growth_pct.annual_avg_2027 + "% (annual average), with unemployment at " + SP.unemployment_pct.annual_avg_2027 + "%.";
    table("spf-tbl", ["Quarter asked about", "Chance of a decline", "Recession quarter"], SR.slice().reverse().map(function (r) { return ["Q" + r[1] + " " + r[0], MM.pct(r[2], 1), r[3] === 1 ? "yes" : ""]; }), [1]);
    // SEP
    var SE = F.sep.latest, FF = SE.federal_funds_rate_end_of_year_pct;
    $("sep-cap").textContent = F.sep.name + ", " + SE.meeting.replace("FOMC", "meeting of the FOMC (the Fed's rate-setting committee)") + ", released " + MM.day(SE.released) + ". " + SE.participants + "; " + SE.stat + ".";
    table("sep-tbl", ["Median", "2026", "2027", "2028", "Longer run", "2027, Sept."], [
      ["Fed funds rate, end of year", FF.y2026 + "%", FF.y2027 + "%", FF.y2028 + "%", FF.longer_run + "%", FF.september_2027 + "%"],
      ["Real GDP growth", SE.real_gdp_q4q4_pct.y2026 + "%", SE.real_gdp_q4q4_pct.y2027 + "%", SE.real_gdp_q4q4_pct.y2028 + "%", "", SE.real_gdp_q4q4_pct.september_2027 + "%"],
      ["Unemployment rate", SE.unemployment_q4_pct.y2026 + "%", SE.unemployment_q4_pct.y2027 + "%", "", "", SE.unemployment_q4_pct.september_2027 + "%"],
      ["PCE inflation (the consumer price measure the Fed aims at)", SE.pce_inflation_pct.y2026 + "%", SE.pce_inflation_pct.y2027 + "%", "", "", SE.pce_inflation_pct.september_2027 + "%"],
      ["Core PCE inflation (leaving out food and energy)", SE.core_pce_pct.y2026 + "%", SE.core_pce_pct.y2027 + "%", "", "", SE.core_pce_pct.september_2027 + "%"]], [1, 2, 3, 4, 5]);
    $("sep-read").textContent = "The officials' median puts the funds rate at " + FF.y2027 + "% at the end of 2027, " + (FF.y2027 > FF.y2026 ? "higher than" : FF.y2027 < FF.y2026 ? "lower than" : "the same as") + " the " + FF.y2026 + "% they see for the end of 2026; in September the 2027 median was " + FF.september_2027 + "%. Their 2027 range runs " + FF.range_2027 + "%.";
    // SME
    var SM = F.sme.latest, BD = SM.fed_funds_probability_end_2027_pct, mod = SM.fed_funds_modal_forecast_pct, RP = SM.us_recession_probability_pct;
    $("sme-cap").textContent = SM.survey + " survey. " + SM.panel + ". " + SM.who_is_asked + ". The bars: the average chance respondents give to each range for the funds rate at the end of 2027. " + SM.note;
    var bk = Object.keys(BD.bands), top = bk.reduce(function (a, k) { return BD.bands[k] > BD.bands[a] ? k : a; });
    pbars($("sme-bars"), bk.map(function (k) { return { lab: k.replace("<=", "≤ ").replace(">=", "≥ ") + "%", v: BD.bands[k], color: SRV, dec: 0 }; }));
    $("sme-read").textContent = "The most likely range is " + top.replace(">=", "at or above ").replace("<=", "at or below ") + "% (" + BD.bands[top] + "% average chance). The middle respondent's most likely funds rate for the end of 2027 is " + n2(mod.end_2027_q4[1]) + "%, against " + n2(parseFloat(mod.current_midpoint_after_oct_meeting)) + "% after the October meeting. The middle chance of a U.S. recession within six months: " + RP.in_6_months.median + "%.";
    table("sme-tbl", ["Median (25th to 75th percentile)", "Value"], [
      ["Funds rate, end of 2027 (midpoint)", n2(mod.end_2027_q4[1]) + "% (" + n2(mod.end_2027_q4[0]) + " to " + n2(mod.end_2027_q4[2]) + ")"],
      ["Funds rate, end of 2028", n2(mod.end_2028_q4[1]) + "% (" + n2(mod.end_2028_q4[0]) + " to " + n2(mod.end_2028_q4[2]) + ")"],
      ["Chance of a U.S. recession within 6 months", RP.in_6_months.median + "% (" + RP.in_6_months.p25 + " to " + RP.in_6_months.p75 + ")"],
      ["Real GDP growth 2027", SM.real_gdp_q4q4_pct.y2027.median + "%"], ["Core PCE inflation 2027", SM.core_pce_q4q4_pct.y2027 + "%"], ["Questions on stocks", SM.stock_questions]]);
    // CFO
    var CF = F.cfo.latest, E = CF.sp500_expected_annual_return_pct, R12 = E.next_12_months, R10 = E.next_10_years, CR = F.cfo.rows;
    $("cfo-cap").textContent = F.cfo.name + ", " + CF.survey + " (asked " + CF.fielded.split(" to ").map(when).join(" to ") + ", released " + MM.day(CF.released) + "). " + CF.who_is_asked + ". The band runs from the worst case (a 1-in-10 chance of doing worse) to the best case (a 1-in-10 chance of doing better); the dot is the most likely return. Averages across respondents.";
    MM.key($("cfo-key"), [[SRV, "Worst to best case"], [SRV, "Most likely return", 1]]);
    rng($("cfo"), { items: CR.map(function (r) { return { x: r[0] + "Q" + r[1], lo: r[2], hi: r[4], marks: [{ v: r[3], color: SRV }], r: r }; }), band: SRV, zero: 0, fmt: function (v) { return neg(v, MM.num(v, 0) + "%"); }, height: 260,
      xTick: function (it, i, sm) { return it.r[1] === 1 && (!sm || it.r[0] % 2 === 0) ? String(it.r[0]) : null; }, tip: function (it) { return MM.tipBox("Q" + it.r[1] + " " + it.r[0], "Most likely: " + neg(it.r[3], MM.num(it.r[3], 1)) + "%", "Worst case: " + neg(it.r[2], MM.num(it.r[2], 1)) + "%", "Best case: " + neg(it.r[4], MM.num(it.r[4], 1)) + "%"); },
      aria: "CFO Survey expected S&P 500 return over 12 months, worst, most likely and best case, by quarter" });
    $("cfo-read").textContent = "For the next 12 months, the finance chiefs' most likely S&P 500 return is " + R12.most_likely + "%, with a worst case of " + neg(R12.worst_1_in_10_below, MM.num(R12.worst_1_in_10_below, 1)) + "% and a best case of " + R12.best_1_in_10_above + "% (" + MM.num(R12.n, 0) + " answers). A quarter earlier the most likely return was " + E.q3_2026.next_12_months[1] + "%. Over ten years they expect " + R10.most_likely + "% a year. They put the chance of the economy shrinking over the next four quarters at " + CF.real_gdp_next_4_quarters.probability_of_negative_growth_pct + "%.";
    table("cfo-tbl", ["Quarter", "Worst case", "Most likely", "Best case", "10 years, most likely"], CR.slice().reverse().map(function (r) { return ["Q" + r[1] + " " + r[0], neg(r[2], MM.num(r[2], 1)) + "%", r[3] + "%", r[4] + "%", r[6] + "%"]; }), [1, 2, 3, 4]);
    // NABE
    var NB = F.nabe.latest; $("nabe-h").textContent = F.nabe.name + ", " + NB.survey;
    var nb = $("nabe"); nb.textContent = "";
    nb.appendChild(h("p", { cls: "cap", text: NB.panel + ", asked " + NB.fielded.split(" to ").map(when).join(" to ") + ", released " + MM.day(NB.released) + ". " + NB.stock_forecast }));
    nb.appendChild(h("p", { cls: "ws-q", text: "“" + NB.quotes[1] + "”" }));
    nb.appendChild(h("p", { cls: "cap" }, "Source: ", link(NB.link, "NABE Outlook Survey summary")));
  }

  /* ---------- 4: company analysts ---------- */
  function analysts() {
    var A = D.analysts, F = A.latest, Y = A.year_ago, RT = F.ratings;
    $("an-lede").textContent = "Thousands of analysts each set a 12-month price target and a rating for the companies they cover. FactSet adds up the middle (median) target of every S&P 500 company into one index level, called the bottom-up target. It is a sum of company-by-company views, not a call on the index by anyone. Figures from FactSet's Earnings Insight of " + MM.day(F.issue_date) + ".";
    var fx = $("an-facts"); fx.textContent = "";
    fx.appendChild(stat("Bottom-up target, 12 months out", MM.num(F.bottom_up_target_price, 2), "For about December 2027, in FactSet's words “in 12 months”."));
    fx.appendChild(stat("Against FactSet's own close", MM.signed(F.upside_pct, 1), "From the close FactSet used, " + MM.num(F.index_close_used, 2) + " on " + MM.day(D.analysts.close_date) + "."));
    fx.appendChild(stat("S&P 500 since then", MM.num(SPX, 2), "Close on " + MM.day(SPXD) + " (Market Moods market data), after the issue. The percent above uses FactSet's base only."));
    fx.appendChild(stat("Earnings growth analysts expect", MM.pct(F.cy2027_eps_growth_pct, 1), "For calendar 2027, after " + MM.pct(F.cy2026_eps_growth_pct, 1) + " for 2026."));
    $("rt-cap").textContent = "All ratings on S&P 500 stocks, as FactSet counts them, this year and a year earlier.";
    MM.key($("rt-key"), [[UP, "Buy"], [MX, "Hold"], [DN, "Sell"]]);
    var rb = $("rt"); rb.textContent = "";
    [[F.issue_date, RT], [Y.issue_date, Y.ratings]].forEach(function (q) {
      var bar = h("div", { cls: "ws-bar", role: "img", "aria-label": "Buy " + q[1].buy_pct + "%, Hold " + q[1].hold_pct + "%, Sell " + q[1].sell_pct + "%" });
      [[q[1].buy_pct, UP], [q[1].hold_pct, MX], [q[1].sell_pct, DN]].forEach(function (p) { bar.appendChild(h("i", { style: "width:" + p[0] + "%;background:" + p[1], text: p[0] >= 8 ? MM.pct(p[0], 1) : "" })); });
      rb.appendChild(h("div", { cls: "ws-split" }, h("p", { text: "Issue of " + MM.day(q[0]) + ": " + MM.num(q[1].total, 0) + " ratings" }), bar));
    });
    $("rt-read").textContent = MM.pct(RT.buy_pct, 1) + " of ratings are Buy and " + MM.pct(RT.sell_pct, 1) + " Sell, against " + MM.pct(Y.ratings.buy_pct, 1) + " and " + MM.pct(Y.ratings.sell_pct, 1) + " a year earlier. Sell ratings are rare in every year, so the useful reading is the change in the Buy share.";
    table("rt-tbl", ["Issue", "Ratings", "Buy", "Hold", "Sell"], [[F.issue_date, RT], [Y.issue_date, Y.ratings]].map(function (q) { return [MM.day(q[0]), MM.num(q[1].total, 0), MM.pct(q[1].buy_pct, 1), MM.pct(q[1].hold_pct, 1), MM.pct(q[1].sell_pct, 1)]; }), [1, 2, 3, 4]);
    var hi = F.sectors_highest_buy_pct, lo = F.sector_lowest_buy_pct, secs = Object.keys(hi).map(function (k) { return [k, hi[k]]; }).concat(Object.keys(lo).map(function (k) { return [k, lo[k]]; }));
    $("sec-cap").textContent = "FactSet names the " + Object.keys(hi).length + " sectors with the highest Buy share and the " + (Object.keys(lo).length === 1 ? "one" : Object.keys(lo).length) + " with the lowest; the others are not given. The upright line is the Buy share of all ratings, " + MM.pct(RT.buy_pct, 1) + ".";
    var sb = $("sec"); sb.textContent = ""; sb.appendChild(hbar(secs.map(function (x) { return { lab: x[0], v: x[1], max: 100, color: UP, text: x[1] + "%", mark: RT.buy_pct }; })));
    $("sec-read").textContent = secs[0][0] + " has the highest Buy share (" + secs[0][1] + "%) and " + secs[secs.length - 1][0] + " the lowest (" + secs[secs.length - 1][1] + "%).";
    $("pe-cap").textContent = "Price-to-earnings (P/E): the index price divided by a year of company earnings per share, so a P/E of 20 means paying $20 for each $1 of yearly earnings. “Forward” uses the earnings analysts expect over the next 12 months; “trailing” uses the past 12 months.";
    var pe = $("pe"), mx; pe.textContent = ""; mx = Math.max(F.trailing_12m_pe, Y.forward_pe) * 1.1;
    pe.appendChild(hbar([["Forward P/E, " + MM.day(F.issue_date) + " (FactSet)", F.forward_12m_pe], ["Forward P/E, LSEG, next 4 quarters (" + MM.dayShort(F.issue_date) + " week)", A.lseg.forward_four_quarter_pe], ["5-year average (FactSet)", F.pe_5yr_avg], ["10-year average (FactSet)", F.pe_10yr_avg], ["Forward P/E a year ago (FactSet, " + MM.dayShort(Y.issue_date) + ", " + Y.issue_date.slice(0, 4) + ")", Y.forward_pe], ["Trailing P/E, " + MM.day(F.issue_date) + " (FactSet)", F.trailing_12m_pe]]
      .map(function (x) { return { lab: x[0], v: x[1], max: mx, color: INK, text: MM.num(x[1], 1) }; })));
    $("pe-read").textContent = "The forward P/E of " + MM.num(F.forward_12m_pe, 1) + " is " + (F.forward_12m_pe < F.pe_5yr_avg ? "below" : "above") + " its 5-year average of " + MM.num(F.pe_5yr_avg, 1) + " and " + (F.forward_12m_pe < F.pe_10yr_avg ? "below" : "above") + " its 10-year average of " + MM.num(F.pe_10yr_avg, 1) + "; a year ago it was " + MM.num(Y.forward_pe, 1) + ". A lower P/E means the index costs less per dollar of expected earnings; it says nothing on its own about what happens next.";
    var SOY = A.start_of_year.filter(function (x) { return x.year === +F.issue_date.slice(0, 4); })[0], R20 = A.record20;
    $("ya-cap").textContent = "The same FactSet figures from the issue of " + MM.day(Y.issue_date) + ", and the record FactSet itself publishes.";
    table("ya-tbl", ["", MM.dayShort(Y.issue_date) + ", " + Y.issue_date.slice(0, 4), MM.dayShort(F.issue_date) + ", " + F.issue_date.slice(0, 4)], [
      ["Bottom-up target, 12 months out", MM.num(Y.bottom_up_target, 2), MM.num(F.bottom_up_target_price, 2)], ["Close FactSet used", MM.num(Y.index_close_used, 2), MM.num(F.index_close_used, 2)],
      ["Target against that close", MM.signed(Y.upside_pct, 1), MM.signed(F.upside_pct, 1)], ["Buy share", MM.pct(Y.ratings.buy_pct, 1), MM.pct(RT.buy_pct, 1)], ["Forward P/E", MM.num(Y.forward_pe, 1), MM.num(F.forward_12m_pe, 1)]], [1, 2]);
    $("ya-read").textContent = "At Dec 31, " + (SOY.year - 1) + ", the bottom-up target for a year later was " + MM.num(SOY.target_dec31_prior, 2) + ". In FactSet's words, based on its " + MM.num(F.index_close_used, 2) + " close, “analysts overestimated the price of the index by " + MM.pct(SOY.over_pct, 1) + "” so far for " + SOY.year + ". FactSet's own count for " + R20.from + " to " + R20.to + ": the index finished the year below the start-of-year target in " + R20.close_below + " of " + R20.years + " years and above it in " + R20.close_above + ", with an average difference of " + MM.pct(R20.avg_diff_pct, 1) + ".";
  }

  /* ---------- 5: strategists ---------- */
  function board() {
    var R = D.board.strategists.slice().sort(function (a, b) { return b.target - a.target || (a.firm < b.firm ? -1 : 1); });
    $("board-lede").textContent = "Each firm's chief stock strategist publishes one number for where the S&P 500 will close at the end of 2027. Here are " + T.n + " of them, from news roundups we opened (CNBC, TKer, Business Insider). The middle target is " + MM.num(T.mid, 0) + ", " + MM.signed(100 * (T.mid / SPX - 1), 1) + " from the " + MM.day(SPXD) + " close of " + MM.num(SPX, 2) + ".";
    $("board-src").textContent = "Sources: news roundups we opened (CNBC, TKer, and Business Insider as carried by Yahoo Finance), which report the firms' notes; each row links to its own. † Morgan Stanley's 8,700 is a 12-month target. ‡ See the note under the table. S&P 500 close: Market Moods market data.";
    $("board-h").textContent = "Every published year-end 2027 target, against the S&P 500's " + MM.day(SPXD) + " close";
    MM.key($("board-key"), [[UP, "A target above the " + MM.day(SPXD) + " close"], [DN, "A target below the " + MM.day(SPXD) + " close"], ["var(--ink)", "S&P 500 close, " + MM.dayShort(SPXD), 1], ["var(--ink-3)", "Middle target", 1]]);
    var box = $("strip");
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, rowH = small ? 34 : 24, mL = small ? 8 : 230, mR = small ? 8 : 60, mT = 24, ht = mT + R.length * rowH + (small ? 0 : 26);
      var lo = Math.min(SPX, T.lo) * 0.985, hi = T.hi * 1.01, pw = w - mL - mR, X = function (v) { return mL + pw * (v - lo) / (hi - lo); };
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Year-end 2027 S&P 500 targets of " + T.n + " firms against the " + MM.day(SPXD) + " close" }); box.appendChild(svg);
      MM.ticks(lo, hi, small ? 4 : 7).forEach(function (v) { if (v < lo || v > hi) return; svg.appendChild(s("line", { x1: X(v), x2: X(v), y1: mT - 6, y2: ht - (small ? 0 : 22), "class": "grid" })); if (!small) { var t = s("text", { x: X(v), y: ht - 6, "text-anchor": "middle" }); t.textContent = MM.num(v, 0); svg.appendChild(t); } });
      [[SPX, MM.dayShort(SPXD) + " " + MM.num(SPX, 0), "zero"], [T.mid, "Middle " + MM.num(T.mid, 0), "wq-mid"]].forEach(function (q, k) {
        svg.appendChild(s("line", { x1: X(q[0]), x2: X(q[0]), y1: mT - 8, y2: mT + R.length * rowH, "class": q[2] }));
        var right = small ? !k : !!k, t = s("text", { x: X(q[0]) + (right ? 4 : -4), y: 12, "text-anchor": right ? "start" : "end", "class": "end" }); t.textContent = q[1]; svg.appendChild(t);
      });
      R.forEach(function (r, i) {
        var y = mT + i * rowH + rowH / 2 + (small ? 6 : 0), c = r.target > SPX ? UP : DN;
        svg.appendChild(s("line", { x1: X(SPX), x2: X(r.target), y1: y, y2: y, style: "stroke:" + c + ";stroke-width:2;opacity:.55" }));
        var dot = s("circle", { cx: X(r.target), cy: y, r: small ? 5 : 6, style: "fill:" + c, tabindex: 0 }); svg.appendChild(dot);
        if (!small) { var lab = s("text", { x: mL - 12, y: y + 4, "text-anchor": "end" }); lab.textContent = r.firm; svg.appendChild(lab); var t3 = s("text", { x: X(r.target) + 10, y: y + 4 }); t3.textContent = MM.num(r.target, 0) + (r.twelve_month ? " † 12-month" : "") + (r.note ? " ‡" : ""); svg.appendChild(t3); }
        else { var t2 = s("text", { x: X(SPX) + 6, y: y - 7, "class": "wq-sm" }); t2.textContent = r.firm.replace(" Investment Institute", " Inv. Inst.").replace(" Securities", " Sec.").replace(" Capital Markets", "") + "  " + MM.num(r.target, 0) + (r.twelve_month ? " † 12-month" : "") + (r.note ? " ‡" : ""); svg.appendChild(t2); }
        MM.tipOn(dot, function () { return MM.tipBox(r.firm, "Target " + MM.num(r.target, 0) + " (" + MM.signed(100 * (r.target / SPX - 1), 1) + " from the " + MM.dayShort(SPXD) + " close)", r.who ? "Strategist: " + r.who : null, "Set " + MM.day(r.set)); });
      });
    }
    on(box, draw);
    $("board-read").textContent = T.above + " of " + T.n + " targets sit above the " + MM.dayShort(SPXD) + " close. They run from " + MM.num(T.lo, 0) + " (" + MM.signed(100 * (T.lo / SPX - 1), 1) + ") to " + MM.num(T.hi, 0) + " (" + MM.signed(100 * (T.hi / SPX - 1), 1) + "). Strategists at large firms rarely publish a target below the index, so the useful reading is how far apart the firms are, not whether they point up.";
    var tb = $("board-tbl"); tb.textContent = "";
    tb.appendChild(h("tr", null, h("th", { text: "Firm" }), h("th", { text: "Strategist" }), h("th", { cls: "n", text: "Target" }), h("th", { cls: "n", text: "From " + MM.dayShort(SPXD) + " close" }), h("th", { text: "Set" }), h("th", { text: "Source" })));
    R.forEach(function (r) {
      tb.appendChild(h("tr", null, h("td", { text: r.firm + (r.twelve_month ? " †" : "") + (r.note ? " ‡" : "") }), h("td", { text: r.who || "not named in the source" }), h("td", { cls: "n", text: MM.num(r.target, 0) + (r.from ? " (was " + MM.num(r.from, 0) + ")" : "") }),
        h("td", { cls: "n", text: MM.signed(100 * (r.target / SPX - 1), 1) }), h("td", { text: MM.dayShort(r.set) + (r.date_note ? "*" : "") }), h("td", null, link(r.src, r.src_name))));
    });
    var P = D.board.prior, C = D.board.context, ctx = $("board-ctx"); ctx.textContent = "";
    ctx.appendChild(document.createTextNode("A year ago, for the end of " + P.year + ", the targets ran from " + MM.num(P.lo, 0) + " to " + MM.num(P.hi, 0) + " (")); ctx.appendChild(link(C[0].src, C[0].src_name));
    ctx.appendChild(document.createTextNode("), and the CNBC survey's expectation was " + MM.num(P.mid, 0) + " (")); ctx.appendChild(link(C[1].src, C[1].src_name));
    ctx.appendChild(document.createTextNode("). * Date of the report; the note's own date is not given. † A 12-month target, in Morgan Stanley's words, not stated as end-2027."));
    R.filter(function (r) { return r.note; }).forEach(function (r) { ctx.appendChild(document.createTextNode(" ‡ " + r.firm + ": " + r.note)); });
    // reconcile with the outlooks block
    var rc = D.board.recon, ul = $("recon"); ul.textContent = "";
    var same = rc.filter(function (x) { return x.board != null && x.board === x.outlook; }), diff = rc.filter(function (x) { return x.board != null && x.board !== x.outlook; }), only = rc.filter(function (x) { return x.board == null; });
    function rec_(x) { return O.records.filter(function (q) { return q.unit === x.unit; })[0]; }
    function bsrc(x) { return D.board.strategists.filter(function (b) { return b.firm === x.board_firm; })[0].src_name.split(",")[0]; }
    same = same.filter(function (x) { return x.doc == null; });
    var pr = same.filter(function (x) { return rec_(x).target.as_reported_by; }), own = same.filter(function (x) { return pr.indexOf(x) < 0; });
    if (pr.length) ul.appendChild(h("li", null, h("b", { text: "Both blocks from press reports: " }), pr.map(function (x) { return x.board_firm + " " + MM.num(x.board, 0); }).join(" and ") + ". The outlooks block takes " + (pr.length > 1 ? "both" : "it") + " from " + rec_(pr[0]).target.as_reported_by + " and the board from " + pr.map(bsrc).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(" and ") + ". Neither figure was seen in the firm's own document, so the match is not an independent check."));
    if (own.length) ul.appendChild(h("li", null, h("b", { text: "Board figure matches the firm's own document: " }), own.map(function (x) { var t = rec_(x).target; return x.board_firm + " " + MM.num(x.board, 0) + (t.range ? " (the middle of its own " + MM.num(t.range[0], 0) + " to " + MM.num(t.range[1], 0) + " range)" : ""); }).join(", ") + "."));
    rc.filter(function (x) { return x.doc != null; }).forEach(function (x) { ul.appendChild(h("li", null, h("b", { text: x.board_firm + ": " }), "both blocks show " + MM.num(x.outlook, 0) + ", the later figure (" + O.records.filter(function (q) { return q.unit === x.unit; })[0].target.quote + ", as reported by " + O.records.filter(function (q) { return q.unit === x.unit; })[0].target.as_reported_by + "). The firm's own outlook page still shows " + MM.num(x.doc, 0) + "; that older figure is not used.")); });
    diff.forEach(function (x) { ul.appendChild(h("li", null, h("b", { text: x.board_firm + ": " }), "board " + MM.num(x.board, 0) + ", outlook " + MM.num(x.outlook, 0) + ".")); });
    only.forEach(function (x) {
      var sib = D.board.strategists.filter(function (b) { return b.firm === x.firm; })[0], r = O.records.filter(function (q) { return q.unit === x.unit; })[0];
      ul.appendChild(h("li", null, h("b", { text: r.short + ": " }), MM.num(x.outlook, 0) + (r.target.range ? " (middle of its " + MM.num(r.target.range[0], 0) + " to " + MM.num(r.target.range[1], 0) + " range)" : "") + (r.target.as_reported_by ? ", as reported" : ", from its own document") + ". " +
        (sib ? "A separate arm of " + x.firm + ", whose research desk's " + MM.num(sib.target, 0) + " is on the board; shown only in the outlooks block." : "Not in the roundups the board draws on, so shown only in the outlooks block.")));
    });
    history_();
  }
  function history_() {
    var Hs = D.board.history, items = Hs.map(function (y) {
      var lo = y.lo != null ? y.lo : T.lo, hi = y.hi != null ? y.hi : T.hi, mids = y.year === 2027 ? [{ v: T.mid, kind: "middle", who: "this page's board" }].concat(y.mids) : y.mids;
      var mk = mids.map(function (m) { return { v: m.v, color: SRV, shape: "bar" }; });
      if (y.then) mk.push({ v: y.then.v, color: INK, shape: "ring" });
      var close = y.close != null ? { v: y.close, lab: "Year-end close (Dec " + y.year + " month-end)" } : y.year === +SPXD.slice(0, 4) ? { v: SPX, lab: "Close on " + MM.day(SPXD) + " (year not over)" } : null;
      if (close) mk.push({ v: close.v, color: INK, shape: "dot" });
      return { y: y, lo: lo, hi: hi, mids: mids, close: close, marks: mk };
    });
    $("th-cap").textContent = "For each year: the range of strategists' targets published the December before, survey middles where a source states them, the index level on the day the range was published (where the source gives it), and where the index closed that year (Market Moods month-end closes). The roundups behind each year differ; each is named in the table.";
    MM.key($("th-key"), [[SAY, "Range of published targets"], [SRV, "A survey's middle (median or average)", 1], [INK, "Index when the range was published (ring)"], [INK, "Year-end close (dot)"]]);
    (function () { var li = $("th-key").children; if (li[2]) li[2].querySelector("i").className = "ws-ringk"; if (li[3]) li[3].querySelector("i").className = "ws-dotk"; })();
    rng($("th"), { items: items, band: SAY, fmt: function (v) { return MM.num(v, 0); }, height: 300, xTick: function (it) { return String(it.y.year); },
      tip: function (it) { return MM.tipBox("Targets for the end of " + it.y.year, "Range " + MM.num(it.lo, 0) + " to " + MM.num(it.hi, 0), it.mids.length ? it.mids.map(function (m) { return m.kind + " " + MM.num(m.v, 0); }).join(", ") : "No middle stated", it.y.then ? "Index then: " + MM.num(it.y.then.v, 2) + " (" + MM.dayShort(it.y.then.d) + ")" : null, it.close ? it.close.lab + ": " + MM.num(it.close.v, 2) : "Year not over"); },
      aria: "Strategists' year-end S&P 500 target ranges and the year-end close, " + Hs[0].year + " to " + Hs[Hs.length - 1].year });
    var past = items.filter(function (it) { return it.y.close != null; }), ab = past.filter(function (it) { return it.close.v > it.hi; }).length, be = past.filter(function (it) { return it.close.v < it.lo; }).length, cur = items.filter(function (it) { return it.y.close == null && it.close; })[0];
    $("th-read").textContent = "For " + past[0].y.year + " to " + past[past.length - 1].y.year + ", the year-end close finished above the top of the published range in " + ab + " of " + past.length + " years, inside it in " + (past.length - ab - be) + ", and below the bottom in " + be + ". " +
      (cur ? cur.y.year + " is not over: the " + MM.dayShort(SPXD) + " close of " + MM.num(SPX, 2) + " sits " + (SPX > cur.hi ? "above" : SPX < cur.lo ? "below" : "inside") + " that year's range of " + MM.num(cur.lo, 0) + " to " + MM.num(cur.hi, 0) + ". " : "") + "A record of where the group's numbers fell, not a score of any firm.";
    table("th-tbl", ["Target year", "Range", "Range source", "Middle stated", "Index when published", "Close"], items.map(function (it) {
      var src = h("span", null, it.y.range_src.url.charAt(0) === "#" ? it.y.range_src.name : link(it.y.range_src.url, it.y.range_src.name));
      var mids = h("span"); it.mids.forEach(function (m, k) { if (k) mids.appendChild(document.createTextNode("; ")); mids.appendChild(document.createTextNode(MM.num(m.v, 0) + " (" + m.kind + ", ")); mids.appendChild(m.url ? link(m.url, m.who) : document.createTextNode(m.who)); mids.appendChild(document.createTextNode(")")); });
      return [String(it.y.year), MM.num(it.lo, 0) + " to " + MM.num(it.hi, 0), src, it.mids.length ? mids : "none stated", it.y.then ? MM.num(it.y.then.v, 2) + " (" + MM.day(it.y.then.d) + ", " + it.y.then.src + ")" : "not stated", it.close ? MM.num(it.close.v, 2) + (it.y.close == null ? " (" + MM.dayShort(SPXD) + ", year not over)" : "") : "year not over"];
    }));
    var hd = $("th-hidden"); hd.textContent = ""; D.board.hidden.forEach(function (t) { hd.appendChild(h("li", { text: t })); });
  }

  /* ---------- 6: odds ---------- */
  function odds() {
    var PM = D.odds.polymarket, K = D.odds.kalshi;
    $("od-lede").textContent = "On prediction markets people put money on yes-or-no questions. The price of Yes, from 0 to 100 cents, is read as the chance traders give it. Prices are read once a day; the ones below were read on " + MM.day(D.blocks.odds.as_of) + ", and they move all the time. Faint rows are questions with very little trading, so their prices say little. " + PM.not_found.replace(/\d{4}-\d{2}-\d{2}/g, function (d) { return MM.day(d); });
    var box = $("pm"); box.textContent = "";
    var F = D.forecasters, SR = F.spf.rows, lastR = SR[SR.length - 1], CF = F.cfo.latest, SM = F.sme.latest;
    ["us_recession_by_end_2027", "sp500_close_end_2026", "fed_rate_cuts_2027", "sp500_bear_market_by"].forEach(function (k) {
      var m = PM.markets[k]; if (!m) return;
      var bars = h("div", { cls: "ws-pbars" }), rd = MM.day(m.read), all = m.options.every(function (o) { return o.settles; });
      var stl = function (d) { return "settles " + MM.day(d) + "; price as of " + rd; };
      var card = h("div", { cls: "card" }, h("h3", { text: m.title + (all ? " (" + stl(m.options[0].settles) + ")" : "") }),
        h("p", { cls: "cap", text: "Polymarket. Read " + rd + (m.price_changed !== m.read ? "; prices unchanged since " + MM.day(m.price_changed) : "") + ". Closes " + MM.day(m.end.slice(0, 10)) + "." + (k === "sp500_bear_market_by" ? " A bear market here means a close at least 20% below the record close." : "") }), bars,
        m.res_quote ? h("p", { cls: "cap ws-res" }, h("b", { text: "How it is settled, in Polymarket's words: " }), "“" + m.res_quote + "”") : h("p", { cls: "cap ws-res" }, h("b", { text: "How it is settled, in short: " }), m.res_short),
        h("p", { cls: "cap" }, "Source: ", link(m.link, "the market on Polymarket")));
      pbars(bars, m.options.map(function (o) {
        var lab = o.question + (o.settles && !all ? " (" + stl(o.settles) + ")" : "");
        return { lab: lab, v: 100 * o.yes_price, color: ODD, thin: o.volume_usd < 1000, tip: function () { return MM.tipBox(o.question, "Yes price: " + MM.num(100 * o.yes_price, 1) + " cents", o.folded ? "The sum of " + o.folded + " separate questions, 4 to 12 or more cuts, each thinly traded" : "Best bid " + MM.num(100 * o.best_bid, 1) + ", best ask " + MM.num(100 * o.best_ask, 1)); } };
      }));
      if (k === "us_recession_by_end_2027") card.insertBefore(h("div", { cls: "ws-also" }, h("b", { text: "Other recession numbers on this page, each a different question and time window:" }), h("ul", null,
        h("li", { text: "Professional forecasters: " + MM.pct(lastR[2], 1) + " average chance that output shrinks in Q" + lastR[1] + " " + lastR[0] + " (Question 3)." }),
        h("li", { text: "Company finance chiefs: " + CF.real_gdp_next_4_quarters.probability_of_negative_growth_pct + "% chance the economy shrinks over the next four quarters (Question 3)." }),
        h("li", { text: "New York Fed survey: middle answer " + SM.us_recession_probability_pct.in_6_months.median + "% chance of a U.S. recession within six months, " + SM.survey + " (Question 3)." }))), card.lastChild);
      box.appendChild(card);
    });
    $("ks-why").textContent = "Kalshi lists markets on the same questions. " + K.reason;
    var ul = $("ks"); ul.textContent = ""; K.markets_that_exist.forEach(function (m) { ul.appendChild(h("li", null, link(m.link, m.question))); });
  }

  /* ---------- 7: surveys  ---------- */
  function surveys() {
    var box = $("survey-cards"); box.textContent = "";
    D.surveys.forEach(function (q) {
      var c = h("div", { cls: "card wq-survey" }, h("h3", { text: q.name }), h("p", { cls: "cap", text: q.who + ". Published " + MM.day(q.date) + "." }));
      var tbl = h("table", { cls: "sm-tbl" });
      q.rows.forEach(function (r) { tbl.appendChild(h("tr", null, h("td", { text: r[0] }), h("td", { cls: "n" }, h("b", { text: r[1] })), h("td", { cls: "wq-dim", text: r[2] }))); });
      c.appendChild(tbl);
      var gl = gloss(q.rows.map(function (r) { return r[0]; }).join(", ")); if (gl) c.appendChild(gl);
      if (q.key === "aaii") {
        var bar = h("div", { cls: "wq-bar", role: "img", "aria-label": q.rows.map(function (r) { return r[0] + " " + r[1]; }).join(", ") });
        [[UP, q.rows[0][1]], [MX, q.rows[1][1]], [DN, q.rows[2][1]]].forEach(function (p) { bar.appendChild(h("i", { style: "width:" + parseFloat(p[1]) + "%;background:" + p[0] })); });
        c.appendChild(bar);
      }
      c.appendChild(h("p", { cls: "mt-read cap", text: q.read }));
      if (q.terms) c.appendChild(h("p", { cls: "cap wq-dim", text: q.terms }));
      c.appendChild(h("p", { cls: "cap" }, "Source: ", link(q.src, q.src_name)));
      box.appendChild(c);
    });
    var ul = $("survey-not"); ul.textContent = "";
    D.surveys_not_used.forEach(function (r) { ul.appendChild(h("li", null, h("b", { text: r[0] + ": " }), r[1])); });
  }

  /* ---------- 8: on air (compact) ---------- */
  function named() { return D.onair.calls.filter(function (c) { return c.kind === "view" && c.who; }); }
  function onair() {
    var A = D.onair, K = A.calls, V = named();
    $("air-lede").textContent = "The weakest spoken record, kept short. We keep the clips of the last " + A.window + " days from the channels' official YouTube uploads and show playlists: " + MM.num(A.n, 0) + " clip titles from " + A.channels + " channels, " + MM.dayShort(A.d0) + " to " + MM.day(A.d1) + (A.unread ? " (" + A.unread + " more not yet read)" : "") + ". " + K.length + " were about the direction of U.S. stocks or a large part of them; " + V.length + " of those named the person making the call.";
    $("air-src").textContent = "Source: YouTube's public feeds for each channel and show, read every day. Reading: an AI model running on our own computer, from titles and descriptions only, with a strict two-step rule that misses some calls (see Method).";
    MM.key($("air-key"), [[SU, "Up, strong words"], [UP, "Up"], [MX, "Mixed or neutral"], [DN, "Down"], [SD, "Down, strong words"]]);
    var box = $("air-count"); box.textContent = "";
    [["Named guests' calls", V], ["Calls with no named speaker", K.filter(function (c) { return c.kind === "view" && !c.who; })], ["Reports of what the market did", K.filter(function (c) { return c.kind === "report"; })]].forEach(function (g) {
      var row = h("div", { cls: "mt-trow" }, h("div", { cls: "mt-tlab" }, h("b", { text: String(g[1].length) }), g[0]));
      var sq = h("div", { cls: "mt-sq wq-sq" });
      [["up", "strong"], ["up", "ordinary"], ["mixed", "ordinary"], ["mixed", "strong"], ["down", "ordinary"], ["down", "strong"]].forEach(function (k) {
        g[1].filter(function (c) { return c.dir === k[0] && c.str === k[1]; }).forEach(function (c) { var i = h("i", { style: "background:" + COL[c.dir][c.str], tabindex: 0 }); MM.tipOn(i, function () { return MM.tipBox(c.who || c.ch, "Clip title: " + c.t, WORD[c.dir] + (c.str === "strong" ? ", strong words" : "")); }); sq.appendChild(i); });
      });
      row.appendChild(sq); box.appendChild(row);
    });
    var up = V.filter(function (c) { return c.dir === "up"; }).length, dn = V.filter(function (c) { return c.dir === "down"; }).length;
    var R = K.filter(function (c) { return c.kind === "report"; }), ru = R.filter(function (c) { return c.dir === "up"; }).length, rd = R.filter(function (c) { return c.dir === "down"; }).length, rm = R.length - ru - rd;
    $("air-read").textContent = "Of " + V.length + " calls by named guests, " + up + " pointed up, " + dn + " down and " + (V.length - up - dn) + " mixed or neutral; " + V.filter(function (c) { return /2027/.test(c.tf); }).length + " named a 2027 time frame." + (A.set_aside.length ? " " + A.set_aside.length + " earlier titles first read as named calls were set aside because the title does not say which way stocks are going (see Method)." : "") + " The " + R.length + " reports of what the market did split " + ru + " up, " + rd + " down and " + rm + " mixed. The other " + MM.num(A.n - K.length, 0) + " clips were about other subjects or a single company.";
    var P = {}; V.forEach(function (c) { (P[c.who] = P[c.who] || { firm: c.firm, items: [] }).items.push(c); });
    var ul = $("who"); ul.textContent = "";
    Object.keys(P).sort(function (a, b) { return P[b].items.length - P[a].items.length || (a < b ? -1 : 1); }).forEach(function (n) {
      var li = h("li", null, h("div", { cls: "wq-whoname" }, h("b", { text: n }), h("small", { text: P[n].firm })));
      var inner = h("ul", null);
      P[n].items.forEach(function (c) {
        inner.appendChild(h("li", null, h("i", { cls: "wq-pip", style: "background:" + COL[c.dir][c.str], "aria-hidden": "true" }),
          h("span", null, h("span", { cls: "ws-ct", text: "Clip title: " }), link(c.u, c.t), h("small", { text: WORD[c.dir] + (c.str === "strong" ? ", strong words" : "") + (c.tf ? " · " + (c.tf === "now" ? "near term" : c.tf) : "") + " · " + (c.show || c.ch) + " · " + MM.dayShort(c.d) }))));
      });
      li.appendChild(inner); ul.appendChild(li);
    });
    var SR = A.shows.filter(function (r) { return r.k; }).sort(function (a, b) { return b.k - a.k || b.n - a.n; }), quiet = A.shows.filter(function (r) { return !r.k; });
    table("show-tbl", ["Channel", "Show", "Clips read", "Market calls", "Named calls"], SR.map(function (r) { return [r.ch, r.show, r.n, r.k, r.v]; }), [2, 3, 4]);
    $("show-quiet").textContent = "Another " + quiet.length + " shows and channels (" + MM.num(quiet.reduce(function (a, r) { return a + r.n; }, 0), 0) + " clips) had no market calls.";
    var TRx = D.transcripts;
    $("tr").textContent = "Reading what guests actually said would be stronger than reading clip titles. We found the audio feeds of " + TRx.feeds + " shows from " + TRx.networks.join(", ") + ". Every feed answered, but each network's own terms forbid automated download, scraping or text and data mining of its content, so no episode was downloaded, transcribed or read. The calls above come from titles only.";
  }

  /* ---------- 9: headlines  ---------- */
  function headlines() {
    var W = D.headlines.weeks.filter(function (w) { return w[2][0] + w[2][1] + w[2][2] + w[2][3] > 0; });
    var sh = W.map(function (w) { var t = w[2], n = t[0] + t[1] + t[2] + t[3]; return 100 * (t[0] + t[1]) / n; });
    $("hl-cap").textContent = "Each point is seven days, " + MM.dayShort(W[0][0]) + " to " + MM.day(W[W.length - 1][1]) + ". In the seven days to " + MM.day(W[W.length - 1][1]) + ", " + MM.pct(sh[sh.length - 1], 0) + " pointed up.";
    MM.line($("hl"), { x: W.map(function (w) { return w[1]; }), series: [{ name: "Pointing up", color: UP, v: sh }], zero: 50, pad: 50, mR: 150, height: 220,
      fmt: function (v) { return MM.pct(v, 0); }, xTick: function (l, i) { return i % 4 === 0 ? MM.dayShort(l) : null; }, tipTitle: function (l, i) { return MM.dayShort(W[i][0]) + " to " + MM.dayShort(l); }, aria: "Weekly share of direction headlines pointing up" });
    table("hl-tbl", ["Seven days to", "Pointing up", "Direction headlines"], W.slice().reverse().map(function (w, i) { var t = w[2]; return [MM.day(w[1]), MM.pct(sh[sh.length - 1 - i], 0), MM.num(t[0] + t[1] + t[2] + t[3], 0)]; }), [1, 2]);
    var H = D.headlines;
    $("ft-src").textContent = "The outlets' own public RSS feeds, on record since " + MM.day(H.feed_start) + ". Word-list counts; too few for shares yet.";
    table("ft-tbl", ["Outlet", "Up", "Down", "No direction"], Object.keys(H.feed_table).sort(function (a, b) { var x = H.feed_table[a], y = H.feed_table[b]; return y.reduce(function (p, q) { return p + q; }) - x.reduce(function (p, q) { return p + q; }); }).map(function (k) {
      var t = H.feed_table[k]; return [H.feed_names[k] || k, t[0] + t[1], t[2] + t[3], t[4]];
    }), [1, 2, 3]);
  }

  /* ---------- method ---------- */
  function method() {
    var c = dirs(), F = D.forecasters;
    var parts = [
      ["Written outlooks", "the " + PRIM.length + " outlook documents opened, quoted field by field. Cannot show: views in client-only or registration-only reports (Schwab, Citi and others could not be opened; for UBS only a summary page was read), or how sure a firm is beyond its wording. Firms that publish no number for a field show “not stated”."],
      ["What the money did", "official records of positions and flows: CFTC futures positions, SEC buyback and insider filings, OCC options volumes, recomputed every day from the files Market Moods' other tools keep current, so each row moves on when its source publishes. FINRA margin debt and ICI money fund assets were collected but are not shown: their terms restrict republishing, and permission was not asked. Contract-expiry weeks are left out of both futures rows so the two are compared on the same weeks; the expiry-week swing is clear for asset managers (and dealers, not shown), not for leveraged funds. Cannot show: why anyone acted, or the groups' stock holdings. Futures can be hedges against stocks held elsewhere."],
      ["Economists and forecasters", "the most recent round of each survey published by " + MM.day(D.blocks.econ.as_of) + ", kept by hand, in its own terms, and the Livingston and Survey of Professional Forecasters histories from the Philadelphia Fed's files. The Livingston history pairs each median with the month-end close in Market Moods market data."],
      ["Company analysts", "FactSet's free weekly Earnings Insight. The bottom-up target adds up the median target of each company; it is not one person's call on the index. Its percent uses FactSet's own close."],
      ["Strategists' targets", "a board of " + T.n + " firms, each entered by hand from news roundups we opened (CNBC, TKer, Business Insider), and a history from " + D.board.history[0].year + " that uses only levels confirmed from an opened page."],
      ["Odds", "Polymarket prices read once a day through its documented public data service, each with the time it was read. A market that has closed is dropped. Thin markets are faint. Kalshi is linked, not shown."],
      ["Investor polls", "AAII's week to " + MM.day(D.blocks.aaii.as_of) + " and the Bank of America survey of " + MM.day(D.blocks.bofa.as_of) + ", both kept by hand (AAII's site does not allow automated reading, so this page does not read it by machine); each with its own question and date; only public figures are shown."],
      ["On air", "clip titles and descriptions from the channels' public YouTube feeds, read every day by an AI model on our own computer. The feeds list only each channel's latest uploads, so on a busy day some clips are never seen. The wording shown is the channel's title for each clip, not a transcript of what the guest said."],
      ["Headlines", "word-list counts of online headlines from GDELT (a wide set of news sites) and the big outlets' own public RSS feeds, grouped into seven-day periods."]];
    var ul = $("m-parts"); ul.textContent = "";
    parts.forEach(function (p) { ul.appendChild(h("li", null, h("b", { text: p[0] + ": " }), p[1])); });
    ul.appendChild(h("li", null, h("b", { text: "Three S&P 500 closes appear, each labeled with its date: " }), MM.num(D.analysts.latest.index_close_used, 2) + " on " + MM.day(D.analysts.close_date) + " (FactSet's base); " + MM.num(F.livingston.latest.sp500.base_level, 2) + " (the Livingston Survey's own base, the last level known on " + MM.day(F.livingston.latest.questionnaire_sent) + "); and " + MM.num(SPX, 2) + " on " + MM.day(SPXD) + " (Market Moods market data), used everywhere else."));
    var ai = $("ai"), A = D.onair, AC = A.accuracy; ai.textContent = "";
    ai.appendChild(h("p", { text: "The clip titles are read by an AI model running on our own computer (an open-weight Qwen model on the Mac that builds this page), not by a cloud service and not by a word list. It reads each title in two steps. First it marks whether the title itself says which way U.S. stocks as a whole, or a large part of them, moved or will move, and copies the exact words that say so. Then a second, stricter check keeps a reading only if those words are about U.S. stocks (not one company and not another country's market), the title plainly states a direction, and both steps agree on which way. A speaker is named only if the title or its description names them, and the quoted words must appear letter for letter in the title. The model makes no judgment of whether a call is right." }));
    ai.appendChild(h("p", { text: "How well it works: we ran the same two steps on " + AC.titles + " earlier clip titles whose labels were set before the test; " + AC.real_calls + " of them were real market calls. The model kept " + AC.kept + " of the " + AC.real_calls + " and added " + AC.extra + " that was not a call. So it misses some calls and under-counts, but it rarely adds one that is not there. With the first step alone it found " + AC.first_alone_kept + " of the " + AC.real_calls + " but added " + AC.first_alone_extra + " that were not calls, mostly headlines about one company or about another country's stocks; that is why the second check is used." }));
    ai.appendChild(h("p", { text: "No person checks each new reading. Each clip is read once, when it first appears in a feed, and the reading is kept. If the model is not running, new clips wait and are left out of every count until they are read." + (A.local_read ? " In the " + A.window + " days shown, the model read " + MM.num(A.local_read, 0) + " clips; its checks set aside " + A.local_set_aside + " that the first step had marked as calls." : "") }));
    var k = A.check, cb = $("check-body"); cb.textContent = "";
    if (A.dec_in_window) {
      var sa = h("ul", { cls: "ws-plain" }); A.set_aside.forEach(function (x) { sa.appendChild(h("li", null, "“" + x[0] + "”: ", x[1] + ".")); });
      cb.appendChild(h("p", { text: "Clips published up to Dec 18, 2026 (" + MM.num(A.dec_in_window, 0) + " of those shown) were read earlier, once, by a different AI model, Claude, a cloud service, under the same rule; those readings are kept as they were. A second Claude pass re-read every named call" + (A.set_aside.length ? ", and " + A.set_aside.length + " titles marked as named calls were set aside as not market calls because the title does not say which way U.S. stocks are going; every count on this page leaves them out:" : ".") }));
      if (A.set_aside.length) cb.appendChild(sa);
      cb.appendChild(h("p", { text: "For those earlier readings, " + k.n + " titles were drawn at random (seed " + k.seed + ") and read a second time without looking at the first labels; the two readings agreed on whether a title was a market call for " + k.agree_call + " of " + k.n + ". That is the model checking itself, a weak test." }));
    }
    cb.appendChild(h("p", { text: "The outlook fields and the risk and favored-area labels were entered from the documents' own words; every label in the grid carries its quote and link so it can be checked." }));
    var tu = $("m-terms"); tu.textContent = "";
    tu.appendChild(h("li", null, h("b", { text: "FINRA and ICI: " }), "their terms restrict republishing their figures, and permission was not asked, so margin debt and money fund assets are not shown."));
    tu.appendChild(h("li", null, h("b", { text: "Polymarket: " }), D.odds.polymarket.terms));
    tu.appendChild(h("li", null, h("b", { text: "Kalshi: " }), D.odds.kalshi.reason));
    tu.appendChild(h("li", null, h("b", { text: "AAII: " }), "see the AAII card under Question 7."));
    var ot = {}; O.sources.forEach(function (x) { if (x.terms) ot[x.terms] = 1; }); Object.keys(ot).slice(0, 1).forEach(function (t) { tu.appendChild(h("li", null, h("b", { text: "Firm outlook pages: " }), t)); });
    var fn = F.notes.filter(function (t) { return /terms/i.test(t); }); fn.forEach(function (t) { tu.appendChild(h("li", null, h("b", { text: "Federal Reserve surveys: " }), t)); });
    tu.appendChild(h("li", null, h("b", { text: "FactSet: " }), "a free public report; quoted briefly with credit and a link."));
    tu.appendChild(h("li", null, h("b", { text: "Business TV audio: " }), "the networks' own terms forbid automated download, scraping or data mining of their content, so none was downloaded."));
    var mf = $("m-fresh"), ft = freshText(); mf.textContent = "";
    mf.appendChild(h("li", { text: ft[0] + "A part whose source fails keeps its last good numbers and its own date." }));
    mf.appendChild(h("li", { text: ft[1] + " Firms revise targets and surveys publish new rounds on their own schedules, so a hand-kept part can be behind; its date says how far." }));
    mf.appendChild(h("li", { text: "Once a week we check whether the firm outlook pages and target reports linked here have changed. A change goes on a list for a person to review; nothing on this page changes until that review." }));
    var mh = $("m-hidden"); mh.textContent = "";
    mh.appendChild(h("li", null, h("b", { text: "Money measures: " }), "margin debt, money fund assets, stock fund flows and others are listed with their reasons under ", h("a", { href: "#mo-hidden-h", text: "Collected but not shown" }), " in Question 2."));
    mh.appendChild(h("li", null, h("b", { text: "A one-year S&P 500 range from options prices: " }), "considered and dropped. The VIX measures the swings options traders price over the next 30 days only; stretching it to a full year is not sound."));
    mh.appendChild(h("li", null, h("b", { text: "Market-implied Fed path (CME FedWatch): " }), D.odds.cme.reason));
    mh.appendChild(h("li", null, h("b", { text: "Kalshi prices: " }), "read during discovery, then discarded under its terms."));
    D.board.hidden.forEach(function (t) { mh.appendChild(h("li", { text: t })); });
    F.not_included.forEach(function (t) { mh.appendChild(h("li", { text: t })); });
    mh.appendChild(h("li", null, h("b", { text: "Show transcripts: " }), "none read; see Question 8."));
    // sources
    var src = $("sources"), seen = {}; src.textContent = "";
    function add(u, t) { if (!u || !/^https?:/.test(u) || seen[u]) return; seen[u] = 1; src.appendChild(h("li", null, link(u, t))); }
    O.records.forEach(function (r) { add(r.link, r.unit + ": " + (r.title || "outlook")); if (r.target && r.target.link) add(r.target.link, r.target.as_reported_by || "Press report"); });
    D.money.sources.forEach(function (x) { add(x.url, x.name); });
    var L = F.livingston.latest; add(L.link, L.survey); add(L.pdf, L.survey + " (PDF)"); add(F.livingston.file_url, "Livingston Survey historical data");
    add(F.spf.latest.link, "Survey of Professional Forecasters, " + F.spf.latest.survey); add(F.spf.latest.pdf, "Survey of Professional Forecasters (PDF)"); add(F.spf.page, "Anxious Index (Philadelphia Fed)");
    add(F.sme.latest.link, "New York Fed Survey of Market Expectations"); add(F.sme.latest.results_pdf, "SME results, " + F.sme.latest.survey + " (PDF)");
    add(F.sep.latest.link, "Summary of Economic Projections, " + F.sep.latest.meeting); add(F.cfo.latest.link, "The CFO Survey, " + F.cfo.latest.survey); add(F.cfo.file_url, "CFO Survey historical data");
    add(F.nabe.latest.link, "NABE Outlook Survey, " + F.nabe.latest.survey);
    Object.keys(D.odds.polymarket.markets).forEach(function (k) { var m = D.odds.polymarket.markets[k]; add(m.link, "Polymarket: " + m.title); });
    D.odds.kalshi.markets_that_exist.forEach(function (m) { add(m.link, "Kalshi: " + m.question); });
    D.analysts.sources.filter(function (x) { return !/Meridian|Wikipedia/.test(x.name); }).forEach(function (x) { add(x.url, x.name); });   // those two fed only values this page does not show
    D.board.strategists.forEach(function (r) { add(r.src, r.src_name); }); D.board.context.forEach(function (r) { add(r.src, r.src_name); });
    D.board.history.forEach(function (y) { add(y.range_src.url, y.range_src.name); y.mids.forEach(function (m) { add(m.url, m.who); }); });
    D.surveys.forEach(function (q) { add(q.src, q.src_name); });
    src.appendChild(h("li", { text: "YouTube: each channel's and show's public list of uploads, read every day; last read " + MM.day(D.onair.fetched) + "." }));
    src.appendChild(h("li", { text: "Headline counts: GDELT and the outlets' public RSS feeds, word-list counts made by Market Moods." }));
    src.appendChild(h("li", { text: "S&P 500 closes: Market Moods market data (daily and month-end closes, from Yahoo Finance)." }));
  }

  function cards() {
    ["board-tbl", "show-tbl", "ft-tbl", "hl-tbl", "ol-num-tbl", "ol-rank-tbl", "lv-tbl", "lvh-tbl", "spf-tbl", "sep-tbl", "sme-tbl", "cfo-tbl", "rt-tbl", "ya-tbl", "th-tbl"].concat(D.money.measures.map(function (m) { return "mt-" + m.id; })).forEach(function (id) {
      var tb = $(id); if (!tb) return; var rows = tb.querySelectorAll("tr"); if (!rows.length) return;
      var heads = Array.prototype.map.call(rows[0].children, function (c) { return c.textContent; });
      tb.classList.add("mt-cards");
      Array.prototype.forEach.call(rows, function (r, i) { if (i) Array.prototype.forEach.call(r.children, function (c, k) { c.setAttribute("data-label", heads[k]); if (!c.textContent.trim()) c.classList.add("ws-empty"); }); });
    });
  }

  MM.load("../data/wall-street-voices.json", [prep, stamp, tiles, glance, outlooks, money, econ, analysts, board, odds, surveys, onair, headlines, method], cards);
})();
