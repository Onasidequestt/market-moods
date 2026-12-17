/* ai-boom page: reads ../data/ai-boom.json and draws everything. Uses MM from tools-shared/kit.js.
   Text from data goes in with textContent only. Company money in the file is in millions of dollars per quarter;
   market values in billions; BEA in millions at an annual rate; Census in billions at an annual rate. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var SHORT = { chips: "Chips", servers: "Servers and networking", dc: "Data center buildings", power: "Power" };
  var COL = { spend: "var(--ab-spend)", chips: "var(--ab-chips)", servers: "var(--ab-servers)", dc: "var(--ab-dc)", power: "var(--ab-power)", other: "var(--ab-other)" };
  var QM = ["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function ql(k) { return QM[+k[5] - 1] + " " + k.slice(0, 4); }
  function qs(k) { return "Q" + k[5] + " " + k.slice(0, 4); }
  function ml(m) { return MON[+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
  function money(m, dec) {   // m in millions
    if (m == null) return "–";
    var a = Math.abs(m), sg = m < 0 ? "−" : "";
    if (a >= 1e6) return sg + "$" + MM.num(a / 1e6, dec == null ? 2 : dec) + " trillion";
    if (a >= 1000) return sg + "$" + MM.num(a / 1000, dec == null ? (a >= 1e5 ? 0 : 1) : dec) + " billion";
    return sg + "$" + MM.num(a, 0) + " million";
  }
  function bil(b, dec) { return money(b * 1000, dec); }
  function int(n) { return Math.round(n).toLocaleString("en-US"); }
  function words(n) { return n >= 1e9 ? MM.num(n / 1e9, 1) + " billion" : n >= 1e6 ? MM.num(n / 1e6, n >= 1e7 ? 1 : 2) + " million" : int(n); }
  function nm(n) { return n.replace(/\s*\(The\)$/, "").replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Co\.|plc|Ltd\.?|Incorporated|Company)$/i, ""); }
  function day(d) { return MM.day(d); }
  function tbl(id, head, rows, stack) {
    var t = $(id); t.textContent = ""; if (stack) t.classList.add("ab-stack");
    var th = h("tr"); head.forEach(function (x, i) { th.appendChild(h("th", { cls: i ? "n" : "", text: x })); }); t.appendChild(h("thead", null, th));
    var tb = h("tbody"); rows.forEach(function (r) { var tr = h("tr"); r.forEach(function (x, i) { tr.appendChild(h("td", { cls: i ? "n" : "", text: x == null ? "–" : String(x), "data-h": head[i] })); }); tb.appendChild(tr); }); t.appendChild(tb);
  }
  function bars(el, items, max) {   // items: [label, sub, value, color, text]
    el.textContent = "";
    items.forEach(function (it) {
      var w = Math.max(0.3, 100 * it[2] / max);
      el.appendChild(h("li", null, h("span", { cls: "t" }, it[0], it[1] ? h("small", { text: it[1] }) : null),
        h("span", { cls: "r" }, h("i", { style: "width:" + (w * 0.78).toFixed(2) + "%;background:" + it[3] }), h("b", { text: it[4] }))));
    });
  }
  function facts(el, items) { el.textContent = ""; items.forEach(function (f) { el.appendChild(h("li", null, f[0], h("b", { text: f[1] }), f[2] ? h("small", { text: f[2] }) : null)); }); }
  function pct(v, d) { return MM.pct(v, d == null ? 1 : d); }

  var D, Q, R, byS = {}, L = {}, LAY, ALL, allBy = {};
  function ttm(arr, i) { if (i < 3) return null; var t = 0; for (var k = i - 3; k <= i; k++) { if (arr[k] == null) return null; t += arr[k]; } return t; }
  function group(layer, line) {   // per-quarter sum over a layer's companies; null when any is missing
    var rows = R.filter(function (r) { return r.layer === layer && !r.ref; });
    return Q.map(function (q, i) { var t = 0; for (var j = 0; j < rows.length; j++) { var v = rows[j][line][i]; if (v == null) return null; t += v; } return t; });
  }
  function last4(r, line) {      // a company's latest four calendar quarters ending at lastQ or the one before
    for (var e = Q.length - 1; e >= Q.length - 2; e--) { var v = ttm(r[line], e); if (v != null) return [v, Q[e]]; }
    return [null, null];
  }
  function lastIdx(arr) { for (var i = arr.length - 1; i >= 0; i--) if (arr[i] != null) return i; return -1; }
  var MONF = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function fEnd(r, q) {   // the month a company's own quarter ends, for calendar quarter q (fiscal years can end off the calendar quarter)
    var qm = 3 * +q[5], y = +q.slice(0, 4), f = r && r.period ? +r.period.slice(5, 7) : 12, c = [qm, qm - 1, qm + 1];
    for (var i = 0; i < 3; i++) { var m = c[i], yy = y; if (((m - f) % 3 + 3) % 3) continue; if (m > 12) { m -= 12; yy++; } return { m: m, y: yy, std: i === 0 }; }
    return { m: qm, y: y, std: true };
  }
  function endName(e) { return MONF[e.m - 1] + " " + e.y; }
  function except(rows, line, target) {   // one short note: whose "latest four quarters" do not end where the headline says
    var off = [], late = [];
    rows.forEach(function (r) {
      var x = last4(r, line); if (!x[1]) return; var e = fEnd(r, x[1]), s2 = nm(r.n) + " to " + MON[e.m - 1] + " " + e.y;
      if (x[1] !== target) late.push(s2); else if (!e.std) off.push(s2);
    });
    var out = [];
    if (off.length) out.push("fiscal years off the calendar: " + off.join(", "));
    if (late.length) out.push("latest quarter not yet filed: " + late.join(", "));
    return out.length ? " Exceptions, " + out.join("; ") + "." : "";
  }
  var NUMW = ["no", "one", "two", "three", "four", "five"];

  function stamp() {
    var el = $("stamp");
    [["Company filings through ", ql(D.sec.lastQ)], ["GDP through ", qs(D.bea.q.t[D.bea.q.t.length - 1])], ["Construction through ", ml(D.census.m[D.census.m.length - 1])], ["Market values as of ", day(D.capAt)]]
      .forEach(function (x) { el.appendChild(h("li", { text: x[0] + x[1] })); });
  }

  // ---------- glance ----------
  var SP, SPI;     // spender capex per quarter, index of the latest complete four
  function glance() {
    SP = group("spend", "capex"); SPI = lastIdx(SP.map(function (v, i) { return ttm(SP, i); }));
    var now = ttm(SP, SPI), yr = ttm(SP, SPI - 4);
    var t = money(now).split(" "); $("g-cap").textContent = t[0]; $("g-cap").appendChild(h("small", { text: t[1] }));
    $("g-cap-say").textContent = "by Microsoft, Alphabet, Amazon, Meta and Oracle in the four quarters to " + ql(Q[SPI]) + ", " + (now >= yr ? "up " : "down ") + pct(Math.abs(100 * (now / yr - 1)), 0) + " from " + money(yr) + " a year earlier. Whole-company figures, from their filings." + except(R.filter(function (r) { return r.layer === "spend"; }), "capex", Q[SPI]);
    var G = D.mkt.gain, ai = 0; for (var k in G.layers) ai += G.layers[k];
    $("g-gain").textContent = pct(100 * ai / G.total, 0);
    $("g-gain-say").textContent = "of the " + bil(G.total) + " in market value the S&P 500 added from the end of November 2022 to " + day(D.capAt) + " came from the " + R.filter(function (r) { return !r.ref; }).length + " listed AI companies. An estimate covering " + D.mkt.set + " of today's " + D.mkt.of + " members, using today's membership (see Method).";
    heroCmp();
    var mx = 0; SP.forEach(function (v, i) { var x = ttm(SP, i); if (x != null && x > mx) mx = x; });
    $("deck-what").textContent = now >= mx ? "spending more than ever before" : "spending " + money(now) + " a year";
    var c = D.census, n = c.m.length - 1, i0 = c.m.indexOf((+c.m[n].slice(0, 4) - 1) + c.m[n].slice(4));
    t = bil(c.dc[n]).split(" "); $("g-dc").textContent = t[0]; $("g-dc").appendChild(h("small", { text: t[1] + " a year" }));
    $("g-dc-say").textContent = "the pace of spending on data center construction in " + ml(c.m[n]) + (c.prelim.indexOf(c.m[n]) >= 0 ? " (first estimate)" : "") + ", Census Bureau, seasonally adjusted annual rate" + (i0 >= 0 ? "; " + bil(c.dc[i0]) + " a year earlier" : "") + "; " + bil(c.dc[0]) + " in " + ml(c.m[0]) + ".";
  }

  // ---------- 1. flow ----------
  function flow() {
    var left = R.filter(function (r) { return r.layer === "spend"; }).map(function (r) { var v = last4(r, "capex"); return { r: r, v: v[0], q: v[1] }; }).filter(function (x) { return x.v; }).sort(function (a, b) { return b.v - a.v; });
    var right = LAY.filter(function (l) { return l.id !== "spend"; }).map(function (l) {
      var cs = R.filter(function (r) { return r.layer === l.id && !r.ref; }).map(function (r) { var v = last4(r, "rev"); return { r: r, v: v[0] }; });
      return { l: l, v: cs.reduce(function (a, c) { return a + (c.v || 0); }, 0), cs: cs, miss: cs.filter(function (c) { return c.v == null; }) };
    });
    var LT = left.reduce(function (a, x) { return a + x.v; }, 0), RT = right.reduce(function (a, x) { return a + x.v; }, 0);
    $("flow-cap").textContent = "Capital spending by each spender over its latest four quarters, and the total revenue of the listed suppliers over the same span (whole companies), on one dollar scale. Most figures run to " + ql(Q[SPI]) + "." + except(R.filter(function (r) { return !r.ref; }).map(function (r) { return r.layer === "spend" ? r : Object.assign({}, r, { capex: r.rev }); }), "capex", Q[SPI]);
    var box = $("flow");
    function draw() {
      box.textContent = "";
      var W = Math.max(300, box.clientWidth);
      if (W < 640) { return stacked(); }
      var mT = 26, gapPx = 8, Hh = 460, x0 = 150, nw = 16, x3 = W - 215, scale = (Hh - gapPx * Math.max(left.length, right.length)) / Math.max(LT, RT);
      var svg = s("svg", { viewBox: "0 0 " + W + " " + (Hh + mT + 34), role: "img", "aria-label": "Capital spending by five companies on the left, total sales of supplier layers on the right; the links between them are not reported." });
      box.appendChild(svg);
      function tx(x, y, t, cls, anchor) { var e = s("text", { x: x, y: y, "text-anchor": anchor || "start", "class": cls || "" }); e.textContent = t; svg.appendChild(e); return e; }
      tx(x0 + nw, 14, "Capital spending", "h", "end"); tx(x3, 14, "Supplier sales", "h", "start");
      var y = mT, lh = LT * scale, pL = x0 + nw + 60, pR = x3 - 60, midY = mT;
      // pool: the spent dollars, unattributed
      var PW = 26, poolL = s("rect", { x: pL, y: midY, width: PW, height: lh + gapPx * (left.length - 1), "class": "gap", rx: 6 }); svg.appendChild(poolL);
      var poolR = s("rect", { x: pR - PW, y: midY, width: PW, height: RT * scale + gapPx * (right.length - 1), "class": "gap", rx: 6 }); svg.appendChild(poolR);
      var mx = (pL + pR) / 2, cy0 = mT + Math.max(lh, RT * scale) / 2;
      svg.appendChild(s("line", { x1: mx, x2: mx, y1: mT - 8, y2: cy0 - 44, "class": "gapline" }));
      svg.appendChild(s("line", { x1: mx, x2: mx, y1: cy0 + 42, y2: mT + Math.max(lh, RT * scale) + gapPx * 4, "class": "gapline" }));
      tx(mx, cy0 - 26, "Who paid whom", "b", "middle"); tx(mx, cy0 - 8, "is not reported,", "", "middle"); tx(mx, cy0 + 10, "so no flows", "", "middle"); tx(mx, cy0 + 28, "are drawn here", "", "middle");
      tx(pL + PW / 2, mT + lh + gapPx * left.length + 18, "Spent: " + money(LT), "b", "middle"); tx(pR - PW / 2, mT + RT * scale + gapPx * right.length + 18, "Sold: " + money(RT), "b", "middle");
      var yy = midY;
      left.forEach(function (x) {
        var hgt = x.v * scale;
        var node = s("rect", { x: x0, y: y, width: nw, height: hgt, rx: 2, "class": "node", tabindex: "0", style: "fill:" + COL.spend }); svg.appendChild(node);
        var band = s("path", { d: "M" + (x0 + nw) + " " + y + " C" + (pL - 30) + " " + y + "," + (pL - 30) + " " + yy + "," + pL + " " + yy + " L" + pL + " " + (yy + hgt) + " C" + (pL - 30) + " " + (yy + hgt) + "," + (pL - 30) + " " + (y + hgt) + "," + (x0 + nw) + " " + (y + hgt) + "Z", "class": "band", style: "fill:" + COL.spend });
        svg.appendChild(band);
        tx(x0 - 8, y + hgt / 2 + 4, nm(x.r.n), "b", "end"); tx(x0 - 8, y + hgt / 2 + 19, money(x.v), "", "end");
        MM.tipOn(node, function () { return MM.tipBox(x.r.n, "Capital spending, four quarters to " + ql(x.q) + ": " + money(x.v), "Whole company, worldwide"); });
        y += hgt + gapPx; yy += hgt + gapPx;
      });
      y = mT; yy = mT; var rx0 = pR;
      right.forEach(function (x) {
        var hgt = x.v * scale, c = COL[x.l.id];
        var band = s("path", { d: "M" + rx0 + " " + yy + " C" + (x3 - 20) + " " + yy + "," + (x3 - 20) + " " + y + "," + x3 + " " + y + " L" + x3 + " " + (y + hgt) + " C" + (x3 - 20) + " " + (y + hgt) + "," + (x3 - 20) + " " + (yy + hgt) + "," + rx0 + " " + (yy + hgt) + "Z", "class": "band", style: "fill:" + c });
        svg.appendChild(band);
        var node = s("rect", { x: x3, y: y, width: nw, height: Math.max(2, hgt), rx: 2, "class": "node", tabindex: "0", style: "fill:" + c }); svg.appendChild(node);
        tx(x3 + nw + 8, y + Math.max(hgt, 14) / 2 + 0, SHORT[x.l.id], "b"); tx(x3 + nw + 8, y + Math.max(hgt, 14) / 2 + 15, money(x.v) + (x.miss.length ? " *" : ""));
        MM.tipOn(node, function () { return MM.tipRows(x.l.name + ": sales, latest four quarters", x.cs.map(function (c2) { return [c, nm(c2.r.n), c2.v == null ? "not available" : money(c2.v)]; })); });
        y += Math.max(hgt, 22) + gapPx; yy += hgt + gapPx;
      });
    }
    function stacked() {
      var wrap = h("div", { cls: "ab-stackbar" }), M = Math.max(LT, RT);
      function one(title, items, tot) {
        wrap.appendChild(h("p", { cls: "lab", text: title + ": " + money(tot) }));
        var b = h("div", { cls: "ab-sbar", style: "width:" + (100 * tot / M).toFixed(1) + "%" });
        items.forEach(function (it) { b.appendChild(h("i", { style: "width:" + (100 * it[1] / tot).toFixed(2) + "%;background:" + it[2] + ";opacity:" + it[3] })); });
        wrap.appendChild(b);
        var ul = h("ul"); items.forEach(function (it) { ul.appendChild(h("li", null, h("i", { style: "background:" + it[2] + ";opacity:" + it[3] }), it[0], h("b", { text: money(it[1]) }))); }); wrap.appendChild(ul);
      }
      one("Capital spending, five spenders", left.map(function (x, i) { return [nm(x.r.n), x.v, COL.spend, 1 - i * 0.14]; }), LT);
      wrap.appendChild(h("p", { cls: "ab-gapnote", text: "Between these two bars: who paid whom is not reported." }));
      one("Sales of the supplier layers", right.map(function (x) { return [x.l.name, x.v, COL[x.l.id], 1]; }), RT);
      box.appendChild(wrap);
    }
    draw();
    var lw = box.clientWidth; if (window.ResizeObserver) new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box);
    var miss = []; right.forEach(function (x) { x.miss.forEach(function (c) { miss.push(nm(c.r.n)); }); });
    var nv = R.filter(function (r) { return r.s === "NVDA"; })[0], nvv = nv ? last4(nv, "rev")[0] : null, chips = right.filter(function (x) { return x.l.id === "chips"; })[0];
    $("flow-gap").textContent = "The open middle is deliberate. Spenders buy from many more companies than are listed here (and pay for land, buildings and labor), and the suppliers also sell to many other customers. " + (miss.length ? "* Not counted because their latest quarters are not yet in tagged filings: " + miss.join(", ") + "." : "");
    $("flow-read").textContent = "The five spenders' capital spending, " + money(LT) + ", is " + (LT > RT ? "more than" : "about " + pct(100 * LT / RT, 0) + " of") + " the combined sales of every listed supplier (" + money(RT) + "). " + (nv && chips ? "Nvidia alone had " + money(nvv) + " of sales, " + pct(100 * nvv / chips.v, 0) + " of the chip layer." : "");
    var rows = []; left.forEach(function (x) { rows.push(["Spender: " + x.r.n, "Capital spending", money(x.v), ql(x.q)]); });
    right.forEach(function (x) { x.cs.forEach(function (c) { var q = last4(c.r, "rev")[1]; rows.push([x.l.name + ": " + c.r.n, "Revenue (whole company)", money(c.v), q ? ql(q) : "not available"]); }); });
    tbl("flow-tbl", ["Company", "Measure", "Latest four quarters", "Ending"], rows, true);
    // coming back
    var rev = group("spend", "rev"), ri = lastIdx(rev.map(function (v, i) { return ttm(rev, i); })), rn = ttm(rev, ri), ry = ttm(rev, ri - 4);
    var rpo = 0, rpoN = [], cutoff = (+D.sec.lastQ.slice(0, 4) - 1) + "-" + ["03", "06", "09", "12"][+D.sec.lastQ[5] - 1] + "-01";
    R.filter(function (r) { return r.layer === "spend"; }).forEach(function (r) { var p = r.rpo[r.rpo.length - 1]; if (p && p[0] >= cutoff) { rpo += p[1]; rpoN.push(nm(r.n)); } });
    facts($("back"), [["Revenue, five spenders, four quarters to " + ql(Q[ri]), money(rn), (rn >= ry ? "Up " : "Down ") + pct(Math.abs(100 * (rn / ry - 1)), 0) + " from a year earlier (" + money(ry) + ")"],
      ["Added revenue in a year", money(rn - ry), "Against " + money(ttm(SP, SPI) - ttm(SP, SPI - 4)) + " more capital spending over the same span"],
      ["Contracted, not yet delivered, " + NUMW[rpoN.length] + " of the five", money(rpo), rpoN.join(", ") + ", latest filings; the others do not tag this figure"]]);
    $("back-read").textContent = "Revenue is for the whole companies, including search ads, online shopping and software. Only some is from AI or cloud services, and the filings do not split it out in tagged form." + except(R.filter(function (r) { return r.layer === "spend"; }), "rev", Q[ri]);
    tbl("back-tbl", ["Company", "Revenue, last 4 quarters", "Year before", "Contracted, not delivered", "As of"], R.filter(function (r) { return r.layer === "spend"; }).map(function (r) {
      var i = lastIdx(r.rev.map(function (v, k) { return ttm(r.rev, k); })), p = r.rpo[r.rpo.length - 1];
      return [r.n, money(ttm(r.rev, i)), money(ttm(r.rev, i - 4)), p && p[0] >= cutoff ? money(p[1]) : "not tagged recently", p && p[0] >= cutoff ? day(p[0]) : ""];
    }), true);
  }

  // ---------- 2. paying ----------
  function pay() {
    var lines = [["ocf", "Cash from operations", "var(--ab-ocf)"], ["capex", "Capital spending", COL.spend], ["ret", "Buybacks and dividends", "var(--ab-ret)"], ["debt", "New long-term debt", "var(--ab-debt)"], ["iss", "New shares sold", "var(--ab-stock)"]];
    var g = { ocf: group("spend", "ocf"), capex: SP, buy: group("spend", "buy"), div: group("spend", "div"), debt: group("spend", "debt"), stock: group("spend", "stock"), pref: group("spend", "pref") };
    g.iss = Q.map(function (q, i) { return g.stock[i] == null || g.pref[i] == null ? null : g.stock[i] + g.pref[i]; });
    g.ret = Q.map(function (q, i) { return g.buy[i] == null || g.div[i] == null ? null : g.buy[i] + g.div[i]; });
    var idx = []; Q.forEach(function (q, i) { if (lines.every(function (l) { return ttm(g[l[0]], i) != null; })) idx.push(i); });
    var ser = lines.map(function (l) { return { name: l[1], color: l[2], v: idx.map(function (i) { return ttm(g[l[0]], i) / 1000; }) }; });
    MM.key($("pay-key"), lines.map(function (l) { return [l[2], l[1], true]; }));
    $("pay-cap").textContent = "Microsoft, Alphabet, Amazon, Meta and Oracle together, each point the sum of four quarters, " + ql(Q[idx[0]]) + " to " + ql(Q[idx[idx.length - 1]]) + ".";
    MM.line($("pay-chart"), { series: ser, x: idx.map(function (i) { return Q[i]; }), fmt: function (v) { return "$" + MM.num(v, 0) + "B"; }, xTick: function (k) { return k[5] === "1" ? k.slice(0, 4) : null; }, tipTitle: function (k) { return "Four quarters to " + ql(k); }, aria: "Cash from operations, capital spending, buybacks and dividends, new debt and new shares sold for the five spenders", pad: 0 });
    var n = idx[idx.length - 1], o = ttm(g.ocf, n), c = ttm(SP, n), r = ttm(g.ret, n), d = ttm(g.debt, n), ns = ttm(g.iss, n);
    var noBuy = R.filter(function (x) { return x.layer === "spend" && ttm(x.buy, n) === 0; }).map(function (x) { return nm(x.n); }), bigIss = R.filter(function (x) { return x.layer === "spend" && (ttm(x.stock, n) || 0) + (ttm(x.pref, n) || 0) > 1000; });
    var first = idx[0], c0 = ttm(SP, first), r0 = ttm(g.ret, first);
    $("pay-read").textContent = "In the four quarters to " + ql(Q[n]) + ", capital spending took " + pct(100 * c / o, 0) + " of the cash their businesses brought in (" + money(c) + " of " + money(o) + "), and buybacks and dividends another " + money(r) + ". They raised " + money(d) + " in new long-term debt and " + money(ns) + " by selling new shares" + (bigIss.length ? " (" + bigIss.map(function (x) { return nm(x.n) + " " + money((ttm(x.stock, n) || 0) + (ttm(x.pref, n) || 0)); }).join(", ") + ")" : "") + "." + (noBuy.length ? " " + noBuy.join(" and ") + " bought back no shares in these four quarters (their filings show none)." : "") + " In the four quarters to " + ql(Q[first]) + ", capital spending was " + money(c0) + " and buybacks and dividends " + money(r0) + ": capital spending is now " + (c / r).toFixed(1) + " times what goes back to shareholders, against " + (c0 / r0).toFixed(1) + " times then." + except(R.filter(function (x) { return x.layer === "spend"; }), "capex", Q[n]);
    tbl("pay-tbl", ["Four quarters to", "Cash from operations", "Capital spending", "Buybacks + dividends", "New long-term debt", "New shares sold"], idx.slice().reverse().map(function (i) { return [ql(Q[i]), money(ttm(g.ocf, i)), money(ttm(SP, i)), money(ttm(g.ret, i)), money(ttm(g.debt, i)), money(ttm(g.iss, i))]; }), true);
    // debt and commitments
    var F = D.facts.commit, items = [], max = 0, trows = [];
    R.filter(function (r) { return r.layer === "spend"; }).forEach(function (r) {
      var dt = r.ltd[r.ltd.length - 1], cm = F.filter(function (f) { return f.s === r.s; })[0], fl = last4(r, "flease")[0];
      if (dt) { items.push([nm(r.n) + ": long-term debt", "including any part due within a year, as of " + day(dt[0]), dt[1], "var(--ab-debt)", money(dt[1])]); max = Math.max(max, dt[1]); }
      if (cm) { items.push([nm(r.n) + ": leases signed, not yet started", cm.text + ", as of " + day(cm.date), cm.v * 1000, COL.spend, money(cm.v * 1000)]); max = Math.max(max, cm.v * 1000); }
      trows.push([r.n, dt ? money(dt[1]) : "–", dt ? day(dt[0]) : "", cm ? money(cm.v * 1000) : "not found", fl ? money(fl) : "not tagged"]);
    });
    bars($("commit"), items, max);
    var dmix = []; R.filter(function (r) { return r.layer === "spend"; }).forEach(function (r) { var dt = r.ltd[r.ltd.length - 1], cm = F.filter(function (f) { return f.s === r.s; })[0]; if (dt && cm && dt[0] !== cm.date) dmix.push(nm(r.n) + "'s debt is as of " + day(dt[0]) + " (its latest tagged figure) and its leases as of " + day(cm.date)); });
    var tl = F.reduce(function (a, f) { return a + f.v * 1000; }, 0), td = R.filter(function (r) { return r.layer === "spend"; }).reduce(function (a, r) { var x = r.ltd[r.ltd.length - 1]; return a + (x ? x[1] : 0); }, 0);
    $("commit-read").textContent = "Together the five list " + money(tl) + " of leases signed but not yet started, against " + money(td) + " of long-term debt on their balance sheets (the largest debt total each tags, which includes any part due within a year). A lease not yet started is a promise to pay rent for years; it is not counted as debt until the building is handed over. Lease figures are quoted from the filings named in Sources and are updated by hand." + (dmix.length ? " Dates differ: " + dmix.join("; ") + "." : "");
    tbl("commit-tbl", ["Company", "Long-term debt, incl. part due within a year", "As of", "Leases not yet started", "Equipment via finance leases, last 4 quarters"], trows, true);
    var ul = $("priv"); ul.textContent = "";
    (D.facts["private"] || []).forEach(function (f) {
      ul.appendChild(h("li", { cls: "priv" }, h("span", { cls: "ab-tag", text: "Not from its filings" }), f.text, h("small", null, "Source: " + f.via + " " + f.form + " for the period ended " + day(f.date) + ". ", h("a", { href: f.url, target: "_blank", rel: "noopener", text: "Read the filing" }))));
    });
  }

  // small chart: xs numeric (years or month index), vs numbers or null (gaps stay gaps), its own scale from zero
  function mini(box, o) {
    function draw() {
      box.textContent = ""; var w = Math.max(240, box.clientWidth), ht = o.h || 150, mL = 44, mR = 10, mT = 10, mB = 22, pw = w - mL - mR, ph = ht - mT - mB;
      var x0 = o.xs[0], x1 = o.xs[o.xs.length - 1], hi = 0; o.vs.forEach(function (v) { if (v != null && v > hi) hi = v; });
      var T = MM.ticks(0, hi || 1, 3); hi = Math.max(hi, T[T.length - 1]);
      var X = function (x) { return mL + pw * (x - x0) / ((x1 - x0) || 1); }, Y = function (v) { return mT + ph * (1 - v / hi); };
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var tx = s("text", { x: mL - 6, y: Y(v) + 4, "text-anchor": "end" }); tx.textContent = o.fmt(v, true); svg.appendChild(tx); });
      (o.ticks || [x0, x1]).forEach(function (x, i, A) { var tx = s("text", { x: X(x), y: ht - 6, "text-anchor": i === 0 ? "start" : i === A.length - 1 ? "end" : "middle" }); tx.textContent = o.xl(x); svg.appendChild(tx); });
      var d = "", pen = false; o.xs.forEach(function (x, i) { var v = o.vs[i]; if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + X(x).toFixed(1) + " " + Y(v).toFixed(1); pen = true; });
      svg.appendChild(s("path", { d: d, "class": "ln", style: "fill:none;stroke-width:2;stroke:" + o.color }));
      o.xs.forEach(function (x, i) { var v = o.vs[i]; if (v != null && o.vs[i - 1] == null && o.vs[i + 1] == null) svg.appendChild(s("circle", { cx: X(x), cy: Y(v), r: 2.5, style: "fill:" + o.color })); });
      if (o.mark) o.mark.forEach(function (m) { svg.appendChild(s("circle", { cx: X(m[0]), cy: Y(m[1]), r: 3.5, style: "fill:" + o.color })); });
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), x = x0 + (x1 - x0) * ((e.clientX - r.left) * w / r.width - mL) / pw, bi = 0;
        o.xs.forEach(function (xx, i) { if (Math.abs(xx - x) < Math.abs(o.xs[bi] - x)) bi = i; });
        cross.setAttribute("x1", X(o.xs[bi])); cross.setAttribute("x2", X(o.xs[bi])); cross.setAttribute("visibility", "visible");
        MM.tipOn && showT(o.xl(o.xs[bi], true), o.vs[bi] == null ? "no figure" : o.fmt(o.vs[bi]), e);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); var tp = document.querySelector(".sm-tip"); if (tp) tp.classList.remove("on"); });
    }
    function showT(a, b, e) { var tp = document.querySelector(".sm-tip"); if (!tp) return; tp.textContent = ""; tp.appendChild(MM.tipBox(a, b)); tp.classList.add("on"); tp.style.left = Math.min(window.innerWidth - tp.offsetWidth - 8, e.clientX + 14) + "px"; tp.style.top = Math.max(8, e.clientY - tp.offsetHeight - 14) + "px"; }
    draw(); var lw = box.clientWidth; if (window.ResizeObserver) new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box);
  }

  // ---------- 3. market ----------
  function market() {
    var M = D.mkt, ids = LAY.map(function (l) { return l.id; });
    var ser = ids.map(function (id) { return { name: LAY.filter(function (l) { return l.id === id; })[0].short, color: COL[id], v: M.layers[id].map(function (v, i) { return 100 * v / M.total[i]; }) }; });
    var all = { name: "All listed", color: "var(--ink)", v: M.total.map(function (t, i) { var a = 0; ids.forEach(function (id) { a += M.layers[id][i]; }); return 100 * a / t; }) };
    MM.key($("mkt-key"), [[all.color, "All listed AI companies", true]]);
    $("mkt-cap").textContent = "Estimated month-end market values of " + M.set + " of " + M.of + " current S&P 500 companies (those with a price in every month), " + ml(M.months[0]) + " to " + ml(M.months[M.months.length - 1]) + ". The latest month is partial.";
    var mb = $("mkt-small"); mb.textContent = "";
    ser.forEach(function (x) {
      var cell = h("li", { cls: "ab-mini" }), ch = h("div"); cell.appendChild(h("h4", null, h("i", { cls: "ab-dot", style: "background:" + x.color }), x.name + ": " + pct(x.v[0]) + " to " + pct(x.v[x.v.length - 1]))); cell.appendChild(ch); mb.appendChild(cell);
      mini(ch, { xs: M.months.map(function (m, i) { return i; }), vs: x.v, color: x.color, fmt: function (v) { return MM.num(v, v < 1 && v % 0.1 > 1e-9 ? 2 : v < 10 && v % 1 ? 1 : 0) + "%"; }, xl: function (i) { return ml(M.months[i]); }, aria: x.name + " share of S&P 500 market value by month", h: 140 });
    });
    MM.line($("mkt-chart"), { series: [all], x: M.months, fmt: function (v) { return MM.num(v, v < 10 && v % 1 ? 1 : 0) + "%"; }, xTick: function (m) { return m.slice(5) === "01" ? m.slice(0, 4) : null; }, tipTitle: function (m) { return ml(m); }, aria: "Share of S&P 500 market value held by the listed AI companies, by layer", pad: 0 });
    var n = M.months.length - 1;
    $("mkt-read").textContent = "The listed companies held " + pct(all.v[0], 0) + " of the index's market value at the end of November 2022 and " + pct(all.v[n], 0) + " in " + ml(M.months[n]) + " (month to date). The chip layer went from " + pct(ser[1].v[0]) + " to " + pct(ser[1].v[n]) + "." + (M.missing && M.missing.length ? " Left out for lack of a full price history: " + M.missing.join(", ") + "." : "");
    tbl("mkt-tbl", ["Month", "All listed"].concat(ser.map(function (x) { return x.name; })), M.months.map(function (m, i) { return [ml(m), pct(all.v[i])].concat(ser.map(function (x) { return pct(x.v[i]); })); }).reverse());
    var G = M.gain, lay = {}; R.forEach(function (r) { lay[r.s] = r.layer; });
    $("gain-cap").textContent = "Change in estimated market value from the end of November 2022 to " + day(D.capAt) + ", the twelve largest. Colored bars are on the AI list; gray are not.";
    var mx = G.top[0][1];
    bars($("gain"), G.top.map(function (t) { var a = allBy[t[0]]; return [a ? nm(a[1]) : t[0], lay[t[0]] ? LAY.filter(function (l) { return l.id === lay[t[0]]; })[0].name : "Not on the list", t[1], COL[lay[t[0]] || "other"], "+" + bil(t[1])]; }), mx);
    var ai = 0; for (var k in G.layers) ai += G.layers[k];
    $("gain-read").textContent = "The whole index added about " + bil(G.total) + " in value; the listed AI companies added " + bil(ai) + ", or " + pct(100 * ai / G.total, 0) + ", while holding " + pct(all.v[0], 0) + " of its value at the start. Rough measure: values before today are estimated from prices (see Method).";
  }

  // ---------- 4. scale ----------
  var A, B;
  function finder(inp, sug, pick) {
    var hits = [], cur = -1;
    function choose(r) { sug.textContent = ""; inp.value = nm(r[1]); hits = []; cur = -1; pick(r); }
    inp.addEventListener("focus", function () { inp.select(); });
    function mark() { Array.prototype.forEach.call(sug.querySelectorAll("button"), function (b, i) { b.setAttribute("aria-selected", i === cur ? "true" : "false"); b.classList.toggle("on", i === cur); }); }
    function show() {
      var q = inp.value.trim().toLowerCase(); sug.textContent = ""; hits = []; cur = -1; if (!q) return;
      var t = ALL.filter(function (r) { return r[0].toLowerCase().indexOf(q) === 0; }), n = ALL.filter(function (r) { return t.indexOf(r) < 0 && r[1].toLowerCase().indexOf(q) === 0; }), x = ALL.filter(function (r) { return t.indexOf(r) < 0 && n.indexOf(r) < 0 && r[1].toLowerCase().indexOf(q) > 0; });
      hits = t.concat(n, x).slice(0, 8);
      if (!hits.length) { sug.appendChild(h("li", { cls: "cap", text: "No S&P 500 company matches that." })); return; }
      hits.forEach(function (r) { var b = h("button", { type: "button", role: "option", text: nm(r[1]) + " (" + r[0] + ")" }); b.addEventListener("click", function () { choose(r); }); sug.appendChild(h("li", null, b)); });
      cur = 0; mark();
    }
    inp.setAttribute("aria-autocomplete", "list"); sug.setAttribute("role", "listbox");
    inp.addEventListener("input", show);
    inp.addEventListener("keydown", function (e) {
      if (!hits.length) { if (e.key === "Enter") e.preventDefault(); return; }
      if (e.key === "ArrowDown") { e.preventDefault(); cur = (cur + 1) % hits.length; mark(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); cur = (cur - 1 + hits.length) % hits.length; mark(); }
      else if (e.key === "Enter") { e.preventDefault(); choose(hits[Math.max(0, cur)]); }
      else if (e.key === "Escape") { sug.textContent = ""; hits = []; cur = -1; }
    });
  }
  var CITY;
  function nearest(pop) {
    var best = null; CITY.forEach(function (c) { var d = Math.abs(Math.log(c[1] / pop)); if (!best || d < best[0]) best = [d, c]; }); return best[1];
  }
  function cssv(c) { return getComputedStyle(document.documentElement).getPropertyValue(c.slice(4, -1)).trim() || "#888"; }
  function uniq() {   // one entry per company (Alphabet has two share classes), largest first
    var seen = {}, out = []; ALL.forEach(function (r) { if (seen[r[1]] || !(r[3] > 0)) return; seen[r[1]] = 1; out.push(r); }); return out.sort(function (a, b) { return b[3] - a[3]; });
  }
  function rankOf(r) { var U = uniq(), n = 0; for (var i = 0; i < U.length; i++) if (U[i][3] > r[3]) n++; return [n + 1, U.length]; }
  function smallest(v) { var U = uniq().reverse(), acc = 0, n = 0; for (var i = 0; i < U.length; i++) { if (acc + U[i][3] > v) break; acc += U[i][3]; n++; } return n; }
  function ord(n) { var s2 = ["th", "st", "nd", "rd"], v = n % 100; return n + (s2[(v - 20) % 10] || s2[v] || s2[0]); }
  // one shared field of dots, same size for both companies: the first company's dots, then the second's
  // one shared field of dots, same size for both companies; on narrow screens each dot stands for more people so the field stays short
  function crowdField(cv, pa, pb, ca, cb) {
    var W = Math.max(200, cv.parentNode.clientWidth), dpr = window.devicePixelRatio || 1, maxH = W < 640 ? 300 : 460, cell = W < 640 ? 5 : 6;
    var cols = Math.floor(W / cell); cell = W / cols;
    var units = [1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000], per = units[units.length - 1];
    for (var u = 0; u < units.length; u++) { var na0 = pa / units[u], nb0 = pb / units[u]; if ((Math.ceil(Math.ceil(na0) / cols) + 1 + Math.ceil(Math.ceil(nb0) / cols)) * cell <= maxH) { per = units[u]; break; } }
    var na = pa / per, nb = pb / per, Hc = (Math.ceil(Math.ceil(na) / cols) + 1 + Math.ceil(Math.ceil(nb) / cols)) * cell;
    cv.width = W * dpr; cv.height = Hc * dpr; cv.style.height = Hc + "px";
    var x = cv.getContext("2d"); x.scale(dpr, dpr); var r = Math.max(0.7, cell * 0.36);
    function run(n, row0, col) {
      x.fillStyle = col; var fl = Math.floor(n);
      for (var i = 0; i < Math.ceil(n); i++) { x.globalAlpha = i < fl ? 1 : Math.max(0.25, n - fl); x.beginPath(); x.arc((i % cols + 0.5) * cell, (row0 + Math.floor(i / cols) + 0.5) * cell, r, 0, 6.2832); x.fill(); }
      return row0 + Math.ceil(Math.ceil(n) / cols);
    }
    var next = run(na, 0, ca); run(nb, next + 1, cb); x.globalAlpha = 1;
    return per;
  }
  // "how many fit": the bigger company's square, tiled with squares the size of the smaller one (area-true)
  // "how many fit": N whole squares the size of the smaller company in a near-square grid, one partial tile for the
  // remainder, over the larger company's own area-true square drawn as an outline
  function fitSquares(box, a, b, ratio) {
    box.textContent = "";
    var W = Math.max(260, box.clientWidth), full = Math.floor(ratio + 1e-9), frac = ratio - full, n = full + (frac > 0.02 ? 1 : 0);
    var cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), gap = cols > 40 ? 0 : 2, side = Math.min(380, W - 4);
    var bs = (side - gap * (cols - 1)) / cols, S = bs * Math.sqrt(ratio), Ht = Math.max(rows * (bs + gap), S) + 30;
    var lab = MM.num(ratio, ratio < 100 ? 1 : 0) + " " + nm(b[1]) + (ratio >= 1.95 ? "s" : "") + " fit in " + nm(a[1]);
    var svg = s("svg", { viewBox: "0 0 " + W + " " + Ht, role: "img", "aria-label": lab }); box.appendChild(svg);
    var ca = COL[lay(a[0])], cb = COL[lay(b[0])];
    if (bs < 2) {
      svg.setAttribute("viewBox", "0 0 " + W + " " + (Math.min(side, 300) + 30));
      svg.appendChild(s("rect", { x: 0.5, y: 0.5, width: Math.min(side, 300), height: Math.min(side, 300), style: "fill:none;stroke-width:1.5;stroke:" + ca }));
      var sb = Math.min(side, 300) / Math.sqrt(ratio); svg.appendChild(s("rect", { x: 1, y: 1, width: Math.max(1, sb), height: Math.max(1, sb), style: "fill:" + cb }));
      var t0 = s("text", { x: 0, y: Math.min(side, 300) + 20 }); t0.textContent = "Too many to draw: " + MM.num(ratio, 0) + " fit"; svg.appendChild(t0); return;
    }
    for (var k = 0; k < n; k++) {
      var cx = (k % cols) * (bs + gap), cy = Math.floor(k / cols) * (bs + gap), w2 = k < full ? bs : bs * frac;
      svg.appendChild(s("rect", { x: cx, y: cy, width: w2, height: bs, rx: bs > 8 ? 2 : 0, style: "fill:" + cb + (k < full ? "" : ";opacity:.6") }));
    }
    svg.appendChild(s("rect", { x: 0.75, y: 0.75, width: S - 1.5, height: S - 1.5, style: "fill:none;stroke-width:1.5;stroke-dasharray:5 4;stroke:" + ca }));
    var t1 = s("text", { x: 0, y: Ht - 8 }); t1.textContent = lab; svg.appendChild(t1);
  }
  function compare() {
    var a = A, b = B; if (!a || !b) return;
    if (document.activeElement !== $("pa")) $("pa").value = nm(A[1]); if (document.activeElement !== $("pb")) $("pb").value = nm(B[1]);
    if (a[3] < b[3]) { var t = a; a = b; b = t; }
    var ratio = a[3] / b[3], ca = cssv(COL[lay(a[0])]), cb = cssv(COL[lay(b[0])] === COL[lay(a[0])] ? "var(--ab-other)" : COL[lay(b[0])]);
    $("cmp-h").textContent = nm(a[1]) + " is worth " + (ratio >= 1.05 ? MM.num(ratio, ratio < 10 ? 1 : 0) + " times" : "about the same as") + " " + nm(b[1]);
    var ra = rankOf(a), rb = rankOf(b);
    $("cmp-rank").textContent = nm(a[1]) + " ranks " + ord(ra[0]) + " of the S&P 500's " + ra[1] + " companies by market value" + (ra[0] < ra[1] - 1 ? " and is worth as much as the " + smallest(a[3]) + " smallest together" : "") + ". " + nm(b[1]) + " ranks " + ord(rb[0]) + (smallest(b[3]) > 1 ? ", worth as much as the " + smallest(b[3]) + " smallest together" : "") + ". Market values as of " + day(D.capAt) + ".";
    // crowds
    var pa = a[3] * 1000, pb = b[3] * 1000, ka = nearest(pa), kb = nearest(pb);
    function cityLine(r, p, c) { var rel = p / c[1]; return nm(r[1]) + ": " + words(p) + " people, " + (rel > 1.15 ? MM.num(rel, 1) + " times the population of " : rel < 0.87 ? "about " + pct(100 * rel, 0) + " of the population of " : "about the population of ") + c[0]; }
    var big = $("crowd-big"); big.textContent = "";
    [[a, pa, ka, ca], [b, pb, kb, cb]].forEach(function (x) { big.appendChild(h("p", null, h("i", { cls: "ab-dot", style: "background:" + x[3] }), cityLine(x[0], x[1], x[2]))); });
    var cv = $("crowd-cv"); cv.setAttribute("aria-label", "One field of dots: " + "dots for " + nm(a[1]) + " then for " + nm(b[1]) + ", same dot size");
    requestAnimationFrame(function () { var per = crowdField(cv, pa, pb, ca, cb); $("crowd-cap").textContent = "Each dot is " + int(per) + " people and each person $1 million of market value; both companies are drawn with the same dot size in one field" + (per > 1000 ? " (more people per dot on narrow screens, so the field stays short)" : "") + ". City populations: Census Bureau estimates for July 1, " + D.cities.year + "."; });
    fitSquares($("sq"), a, b, ratio);
    // more ways to see it
    var S2 = {}; (D.facts.scale || []).forEach(function (x) { S2[x.id] = x; });
    var us = D.cities.us, inc = S2.income, nt = S2.note, rows = [];
    if (us) rows.push(["Per U.S. resident", "$" + int(a[3] * 1e9 / us), nm(b[1]) + ": $" + int(b[3] * 1e9 / us) + ". " + int(us) + " residents, Census Bureau, July 1, " + D.cities.year]);
    if (inc) rows.push(["In median household incomes", words(a[3] * 1e9 / inc.v), "Households' full-year income at the 2024 median of $" + int(inc.v) + "; " + nm(b[1]) + ": " + words(b[3] * 1e9 / inc.v)]);
    if (nt) rows.push(["Weight in $100 bills", int(a[3] * 1e9 / 100 * nt.v / 1e6) + " metric tons", "About one gram a note (BEP); " + nm(b[1]) + ": " + int(b[3] * 1e9 / 100 * nt.v / 1e6) + " tons"]);
    function yrs(dollars) { var y = dollars / 31557600; return y >= 1 ? int(y) + " years" : MM.num(dollars / 86400, 0) + " days"; }
    rows.push(["Counting $1 a second", yrs(a[3] * 1e9), "Day and night without stopping; " + nm(b[1]) + ": " + yrs(b[3] * 1e9)]);
    facts($("time"), rows);
    Array.prototype.forEach.call(document.querySelectorAll("#quick .ab-chip"), function (c) { c.setAttribute("aria-pressed", c._p && ((c._p[0] === A[0] && c._p[1] === B[0]) || (c._p[1] === A[0] && c._p[0] === B[0])) ? "true" : "false"); });
  }
  function heroCmp() {
    var a = allBy.NVDA, b = allBy.MDT, box = $("hero-cmp"); if (!a || !b || !box) return;
    var ratio = a[3] / b[3];
    $("hero-cmp-t").textContent = "Nvidia's market value is " + MM.num(ratio, 0) + " times Medtronic's: " + bil(a[3]) + " against " + bil(b[3]) + ".";
    var W = 170, S = 120, bs = S / Math.sqrt(ratio), svg = s("svg", { viewBox: "0 0 " + W + " " + S, role: "img", "aria-label": "Two squares sized by market value: Nvidia's large, Medtronic's small" });
    svg.appendChild(s("rect", { x: 0, y: 0, width: S, height: S, rx: 3, style: "fill:" + COL.chips }));
    svg.appendChild(s("rect", { x: S + 10, y: S - bs, width: bs, height: bs, rx: 1, style: "fill:var(--ab-other)" }));
    $("hero-cmp-sq").appendChild(svg);
  }
  function lay(sym) { var r = byS[sym]; return r ? r.layer : "other"; }
  function scale() {
    CITY = D.cities.list;
    A = allBy.NVDA; B = allBy.MDT;
    finder($("pa"), $("sa"), function (r) { A = r; compare(); }); finder($("pb"), $("sb"), function (r) { B = r; compare(); });
    var q = $("quick");
    [["NVDA", "MDT"], ["NVDA", "TGT"], ["MSFT", "TGT"]].forEach(function (p) {
      if (!allBy[p[0]] || !allBy[p[1]]) return;
      var b = h("button", { type: "button", cls: "ab-chip", text: nm(allBy[p[0]][1]) + " and " + nm(allBy[p[1]][1]) }); b._p = p; b.addEventListener("click", function () { A = allBy[p[0]]; B = allBy[p[1]]; compare(); }); q.appendChild(b);
    });
    var U = uniq(), m = U[U.length >> 1];
    if (m && allBy.NVDA) { var b2 = h("button", { type: "button", cls: "ab-chip", text: "Nvidia and the middle-sized S&P 500 company (" + nm(m[1]) + ")" }); b2._p = ["NVDA", m[0]]; b2.addEventListener("click", function () { A = allBy.NVDA; B = m; compare(); }); q.appendChild(b2); }
    compare();
    var lw = $("crowd-cv").parentNode.clientWidth; if (window.ResizeObserver) new ResizeObserver(function () { var w = $("crowd-cv").parentNode.clientWidth; if (Math.abs(w - lw) > 2) { lw = w; compare(); } }).observe($("crowd-cv").parentNode);
    tiles();
    anchors();
  }
  function tiles() {
    var box = $("tiles"), items = uniq().map(function (r) { return { r: r, v: r[3] }; });
    var tot = items.reduce(function (a, x) { return a + x.v; }, 0), ai = items.filter(function (x) { return byS[x.r[0]]; }).reduce(function (a, x) { return a + x.v; }, 0);
    $("tiles-cap").textContent = "Each tile's area is in proportion to the company's market value on " + day(D.capAt) + ". Colored tiles are on the AI list, by layer; gray tiles are every other company. Hover or tap a tile to see the company.";
    MM.key($("tiles-key"), LAY.map(function (l) { return [COL[l.id], l.name]; }).concat([[COL.other, "Not on the list"]]));
    var out = $("tiles-pick");
    function say(x) { out.textContent = x.r[1] + " (" + x.r[0] + "): market value " + bil(x.v) + ", " + pct(100 * x.v / tot, 2) + " of the S&P 500, ranked " + ord(rankOf(x.r)[0]) + "."; }
    function draw() {
      box.textContent = ""; var W = Math.max(300, box.clientWidth), H = Math.round(W * (W < 640 ? 1.1 : 0.55));
      var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "The S&P 500 as tiles sized by market value; the AI list is colored" }); box.appendChild(svg);
      squarify(items, 0, 0, W, H, tot, function (x, rx, ry, rw, rh) {
        var oth = !byS[x.r[0]], c = COL[lay(x.r[0])], rect = s("rect", { x: rx, y: ry, width: Math.max(0, rw), height: Math.max(0, rh), "class": oth ? "oth" : "", style: "fill:" + c });
        if (rw * rh > 600) rect.setAttribute("tabindex", "0");
        svg.appendChild(rect);
        MM.tipOn(rect, function () { return MM.tipBox(x.r[1] + " (" + x.r[0] + ")", "Market value " + bil(x.v), pct(100 * x.v / tot, 2) + " of the S&P 500"); });
        rect.addEventListener("pointerdown", function () { say(x); }); rect.addEventListener("focus", function () { say(x); });
        if (rw > 48 && rh > 22) { var t = s("text", { x: rx + 5, y: ry + 15, "class": oth ? "oth" : "on" }); t.textContent = x.r[0]; svg.appendChild(t); }
      });
    }
    draw(); var lw = box.clientWidth; if (window.ResizeObserver) new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box);
    out.textContent = "Tap or hover a tile to see the company and its value.";
    $("tiles-read").textContent = "The colored tiles cover " + pct(100 * ai / tot, 0) + " of the index's total value of " + bil(tot) + ". " + (allBy.NVDA ? "Nvidia's tile alone is worth as much as the " + smallest(allBy.NVDA[3]) + " smallest companies in the index put together." : "");
  }
  function squarify(items, x, y, w, h0, tot, cb) {   // squarified treemap
    var rest = items.slice(), X = x, Y = y, W = w, H = h0, T = tot;
    while (rest.length) {
      var side = Math.min(W, H), row = [], sum = 0, best = Infinity;
      for (var i = 0; i < rest.length; i++) {
        var s2 = sum + rest[i].v, a2 = s2 / T * W * H, thick = a2 / side, worst = 0;
        row.concat([rest[i]]).forEach(function (it) { var len = (it.v / T * W * H) / thick, r = Math.max(len / thick, thick / len); if (r > worst) worst = r; });
        if (worst > best && row.length) break;
        row.push(rest[i]); sum = s2; best = worst;
      }
      rest = rest.slice(row.length);
      var area = sum / T * W * H, th = area / side, off = 0;
      row.forEach(function (it) { var len = (it.v / T * W * H) / th; if (W >= H) cb(it, X, Y + off, th, len); else cb(it, X + off, Y, len, th); off += len; });
      if (W >= H) { X += th; W -= th; } else { Y += th; H -= th; }
      T -= sum;
    }
  }
  function anchors() {
    var b = D.bea.q, n = b.t.length - 1, cap = ttm(SP, SPI);
    var A2 = [["The five spenders' capital spending, four quarters to " + ql(Q[SPI]), "Company filings, worldwide, whole companies", cap, COL.spend]];
    D.facts.anchors.forEach(function (a) { if (a.id === "apollo") return; A2.push([a.label, a.text + ". " + a.src, a.v * 1000, COL.other]); });
    A2.push(["What Americans spend on gasoline and other energy goods in a year", "BEA, annual rate in " + qs(b.t[n]), b.DGOERC[n], COL.other]);
    A2.push(["What Americans spend on new cars and trucks in a year", "BEA, annual rate in " + qs(b.t[n]), b.DNMVRC[n], COL.other]);
    A2.push(["U.S. national defense spending in a year", "BEA, federal defense consumption and investment, annual rate in " + qs(b.t[n]), b.A824RC[n], COL.other]);
    A2.sort(function (x, y) { return y[2] - x[2]; });
    var mx = A2[0][2];
    bars($("anch"), A2.map(function (x) { return [x[0], x[1], x[2], x[3], money(x[2])]; }), mx);
    $("anch-cap").textContent = "All in current dollars, as published by each source.";
    var ap = D.facts.anchors.filter(function (a) { return a.id === "apollo"; })[0];
    $("anch-read").textContent = "One year of the five companies' capital spending is " + MM.num(cap / b.DGOERC[n], 1) + " times what Americans spend on gasoline and other energy goods in a year. For history: the whole Apollo program cost " + bil(ap.v) + " from 1960 to 1973, in the dollars of those years, not adjusted for inflation (" + ap.src + "); it is left off the chart because its dollars are not comparable.";
  }

  // ---------- 5. economy ----------
  var GDPQ;
  function economy() {
    var b = D.bea.q, gi = {}; b.t.forEach(function (t, i) { gi[t] = i; });
    var idx = []; Q.forEach(function (q, i) { if (ttm(SP, i) != null && gi[q] != null && gi[q] >= 3) idx.push(i); });
    function g4(code, q) { var k = gi[q]; return (b[code][k] + b[code][k - 1] + b[code][k - 2] + b[code][k - 3]) / 4; }
    var s1 = idx.map(function (i) { return 100 * ttm(SP, i) / g4("A191RC", Q[i]); });
    var s2 = idx.map(function (i) { var k = gi[Q[i]]; return 100 * (b.Y034RC[k] + b.B985RC[k]) / b.A191RC[k]; });
    MM.key($("gdp-key"), [[COL.spend, "Five companies' capital spending", true], ["var(--ab-bea)", "U.S. business investment in information processing equipment and software (BEA)", true]]);
    $("gdp-cap").textContent = "Company line: four-quarter capital spending divided by U.S. GDP over the same four quarters. BEA line: the quarter's annual rate divided by GDP's. " + ql(Q[idx[0]]) + " to " + ql(Q[idx[idx.length - 1]]) + ".";
    MM.line($("gdp-chart"), { series: [{ name: "Five companies", color: COL.spend, v: s1 }, { name: "Equipment + software", color: "var(--ab-bea)", v: s2 }], x: idx.map(function (i) { return Q[i]; }), fmt: function (v) { return MM.num(v, 1) + "%"; }, xTick: function (k) { return k[5] === "1" ? k.slice(0, 4) : null; }, tipTitle: function (k) { return ql(k); }, aria: "Capital spending and business investment as a share of GDP", pad: 0 });
    var n = idx.length - 1;
    $("gdp-read").textContent = "The five companies' capital spending equals " + pct(s1[n]) + " of U.S. GDP (" + pct(s1[0]) + " in the four quarters to " + ql(Q[idx[0]]) + "). Business investment in information processing equipment and software is " + pct(s2[n]) + " of GDP. The two overlap only in part: much of the companies' spending is abroad, and the BEA figure covers every business.";
    tbl("gdp-tbl", ["Quarter", "Five companies, % of GDP", "Equipment + software, % of GDP"], idx.map(function (i, j) { return [ql(Q[i]), pct(s1[j], 2), pct(s2[j], 2)]; }).reverse());
    // contributions
    var K = b.t.length, from = Math.max(0, K - 12), T = b.t.slice(from);
    var ip = b.Y034RY.slice(from), sw = b.B985RY.slice(from), gg = b.A191RL.slice(from);
    MM.key($("ctr-key"), [["var(--ab-bea)", "Information processing equipment"], ["var(--ab-sw)", "Software"], ["var(--ink)", "Real GDP growth (line)", true]]);
    $("ctr-cap").textContent = "BEA's published contributions to the growth of real (inflation-adjusted) GDP, percentage points at an annual rate, " + qs(T[0]) + " to " + qs(T[T.length - 1]) + ".";
    cols($("ctr"), T, [ip, sw], ["var(--ab-bea)", "var(--ab-sw)"], gg);
    var a4 = 0, s4 = 0, g4s = 0; for (var i = K - 4; i < K; i++) { a4 += b.Y034RY[i]; s4 += b.B985RY[i]; g4s += b.A191RL[i]; }
    $("ctr-read").textContent = "Over the last four quarters, real GDP grew at an average annual rate of " + MM.num(g4s / 4, 1) + "%, and these two categories contributed an average of " + MM.num((a4 + s4) / 4, 2) + " percentage points of it, or " + pct(100 * (a4 + s4) / g4s, 0) + ". BEA counts all U.S. business spending of these types, not only AI. Imported equipment is subtracted elsewhere in the accounts (under imports), so this is not a net figure. Data center buildings are not in these two lines; BEA reports them only in annual tables.";
    tbl("ctr-tbl", ["Quarter", "Real GDP growth", "Info. processing equipment", "Software"], T.map(function (t, j) { return [qs(t), MM.num(gg[j], 1) + "%", MM.num(ip[j], 2), MM.num(sw[j], 2)]; }).reverse());
    // what-if
    var cap = ttm(SP, SPI), y22 = 0, ok = true; Q.forEach(function (q, i) { if (q.slice(0, 4) === "2022") { if (SP[i] == null) ok = false; else y22 += SP[i]; } });
    var gdp = g4("A191RC", Q[SPI]), nr = g4("A008RC", Q[SPI]), rng = $("cut");
    var pre = $("cut-presets"), y22c = ok ? Math.round(100 * (y22 / cap - 1)) : null;
    [[-50, "Down half"], [-25, "Down 25%"], [0, "Latest four quarters"], [25, "Up 25%"]].concat(ok && y22c >= -50 ? [[y22c, "Same as calendar 2022"]] : []).forEach(function (p) {
      var bt = h("button", { type: "button", cls: "ab-chip", text: p[1] }); bt._v = p[0]; bt.addEventListener("click", function () { rng.value = p[0]; upd(p[0]); }); pre.appendChild(bt);
    });
    function upd(v) {
      v = Math.max(-50, Math.min(50, +v)); var gap = cap * v / 100, nv = cap + gap, sg = gap >= 0 ? "+" : "−";
      $("cut-lab").textContent = (v === 0 ? "The latest four quarters: " + money(cap) : "Capital spending " + (v > 0 ? "higher" : "lower") + " by " + Math.abs(v) + "%: " + money(nv) + " instead of " + money(cap)) + (ok && Math.abs(nv - y22) / y22 < 0.03 ? " (about the calendar 2022 total, " + money(y22) + ")" : "");
      Array.prototype.forEach.call(pre.querySelectorAll(".ab-chip"), function (b) { b.setAttribute("aria-pressed", b._v === v ? "true" : "false"); });
      var o = $("cut-out"); o.textContent = "";
      [["Change in dollars, per year", v === 0 ? "$0" : sg + money(Math.abs(gap)), "At the latest four quarters' pace, " + money(cap)], ["As a share of U.S. GDP", (v === 0 ? "" : sg) + pct(Math.abs(100 * gap / gdp), 2), "GDP over the same four quarters: " + money(gdp)], ["As a share of U.S. business investment", (v === 0 ? "" : sg) + pct(Math.abs(100 * gap / nr), 1), "Nonresidential fixed investment, BEA: " + money(nr)]]
        .forEach(function (x) { o.appendChild(h("div", null, x[0], h("b", { text: x[1] }), x[2])); });
    }
    rng.addEventListener("input", function () { upd(rng.value); }); upd(rng.value);
  }
  function cols(box, X, stacks, colors, line) {
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 240 : 300, mL = 40, mR = 10, mT = 10, mB = 26, pw = w - mL - mR, ph = ht - mT - mB, n = X.length;
      var hi = 0, lo = 0; X.forEach(function (x, i) { var p = 0, q = 0; stacks.forEach(function (st) { if (st[i] > 0) p += st[i]; else q += st[i]; }); hi = Math.max(hi, p, line[i]); lo = Math.min(lo, q, line[i]); });
      var T = MM.ticks(lo, hi, 5); lo = Math.min(lo, T[0]); hi = Math.max(hi, T[T.length - 1]);
      var Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = pw / n;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Contributions to real GDP growth by quarter" }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 6, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.num(v, 1); svg.appendChild(t); });
      X.forEach(function (x, i) {
        var p = 0, q = 0, cx = mL + bw * i + bw * 0.2;
        stacks.forEach(function (st, k) { var v = st[i], y0 = v >= 0 ? p : q, y1 = y0 + v; svg.appendChild(s("rect", { x: cx, y: Y(Math.max(y0, y1)), width: bw * 0.6, height: Math.abs(Y(y0) - Y(y1)), style: "fill:" + colors[k] })); if (v >= 0) p = y1; else q = y1; });
        if (!small || i % 2 === 0) { var t = s("text", { x: cx + bw * 0.3, y: ht - 8, "text-anchor": "middle" }); t.textContent = (small ? "" : "Q" + x[5] + " ") + "’" + x.slice(2, 4); svg.appendChild(t); }
        var hit = s("rect", { x: mL + bw * i, y: mT, width: bw, height: ph, "class": "hit", tabindex: "0" }); svg.appendChild(hit);
        MM.tipOn(hit, function () { return MM.tipRows(qs(x), [["var(--ink)", "Real GDP growth", MM.num(line[i], 1) + "%"], [colors[0], "Info. processing equipment", MM.num(stacks[0][i], 2) + " pts"], [colors[1], "Software", MM.num(stacks[1][i], 2) + " pts"]]); });
      });
      svg.appendChild(s("path", { d: X.map(function (x, i) { return (i ? "L" : "M") + (mL + bw * (i + 0.5)).toFixed(1) + " " + Y(line[i]).toFixed(1); }).join(""), style: "fill:none;stroke:var(--ink);stroke-width:2" }));
      X.forEach(function (x, i) { svg.appendChild(s("circle", { cx: mL + bw * (i + 0.5), cy: Y(line[i]), r: 3, style: "fill:var(--ink)" })); });
    }
    draw(); var lw = box.clientWidth; if (window.ResizeObserver) new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box);
  }

  // ---------- 6. physical ----------
  function physical() {
    var c = D.census, keys = [["dc", "Data centers", COL.dc], ["office", "Offices, other than data centers", COL.other], ["elec", "Electric power", COL.power], ["chipsMfg", "Chip and electronics plants", "var(--ab-fab)"]];
    var start = 0; keys.forEach(function (k) { c[k[0]].forEach(function (v, i) { if (v == null) start = Math.max(start, i + 1); }); });
    var X = c.m.slice(start);
    MM.key($("cons-key"), keys.map(function (k) { return [k[2], k[1], true]; }));
    $("cons-cap").textContent = "Value of private construction put in place each month, seasonally adjusted and stated at an annual rate, " + ml(X[0]) + " to " + ml(X[X.length - 1]) + ". Recent months are early estimates and are revised. Census Bureau.";
    MM.line($("cons-chart"), { series: keys.map(function (k) { return { name: k[1].split(",")[0], color: k[2], v: c[k[0]].slice(start) }; }), x: X, fmt: function (v) { return "$" + MM.num(v, 0) + "B"; }, xTick: function (m) { return m.slice(5) === "01" ? m.slice(0, 4) : null; }, tipTitle: ml, aria: "Construction spending on data centers, offices, power and electronics factories", pad: 0 });
    var n = c.m.length - 1, i0 = 0;
    $("cons-read").textContent = "Spending on data center construction ran at " + bil(c.dc[n]) + " a year in " + ml(c.m[n]) + ", " + MM.num(c.dc[n] / c.dc[i0], 0) + " times the pace in " + ml(c.m[i0]) + " (" + bil(c.dc[i0]) + "). Other office construction ran at " + bil(c.office[n]) + ". Data centers are " + (c.dc[n] > c.office[n] ? "now larger than" : "now " + pct(100 * c.dc[n] / c.office[n], 0) + " of") + " the rest of office building.";
    tbl("cons-tbl", ["Month"].concat(keys.map(function (k) { return k[1]; })), X.map(function (m, j) { var i = start + j; return [ml(m)].concat(keys.map(function (k) { return c[k[0]][i] == null ? "–" : "$" + MM.num(c[k[0]][i], 1) + "B"; })); }).reverse());
    var e = D.eia, a = e.ann, r = e.roll, last = a[a.length - 1], first = a[0];
    $("elec-cap").textContent = "U.S. electricity sold to end users, in billions of kilowatt-hours (EIA Electric Power Monthly, table 5.1). Data centers are counted mostly in the commercial sector; EIA does not publish a monthly data center figure.";
    facts($("elec"), [["Commercial sector, 12 months to " + e.rollTo + " " + r[1][0], MM.num(r[1][1], 0) + " billion kWh", (r[1][1] >= r[0][1] ? "Up " : "Down ") + pct(Math.abs(100 * (r[1][1] / r[0][1] - 1))) + " from the 12 months before"],
      ["Commercial sector, " + first[0] + " to " + last[0], (last[1] >= first[1] ? "+" : "−") + pct(Math.abs(100 * (last[1] / first[1] - 1))), MM.num(first[1], 0) + " to " + MM.num(last[1], 0) + " billion kWh a year"],
      ["Net change in generating capacity, 12 months to the end of " + eiaEnd(e.addTitle), (e.addAll >= 0 ? "+" : "−") + MM.num(Math.abs(e.addAll) / 1000, 1) + " gigawatts", "Utility-scale summer capacity, additions minus retirements, EIA table 6.1 (past 12 months column)"]]);
    var mx = Math.max.apply(null, e.add.map(function (x) { return Math.abs(x[1]); }));
    bars($("elec-bars"), e.add.filter(function (x) { return x[1] > 0; }).map(function (x) { return [x[0].replace(" Subtotal", ""), "Net increase, 12 months to the end of " + eiaEnd(e.addTitle), x[1], COL.power, MM.num(x[1] / 1000, 1) + " GW"]; }), mx);
    $("elec-read").textContent = "Commercial electricity sales grew " + pct(100 * (last[1] / first[1] - 1)) + " from " + first[0] + " to " + last[0] + ", against " + pct(100 * (last[2] / first[2] - 1)) + " for all sectors. Data centers are one of several reasons; EIA's sales figures do not separate them.";
    tbl("elec-tbl", ["Year", "Commercial (billion kWh)", "All sectors (billion kWh)"], a.map(function (x) { return [String(x[0]), MM.num(x[1], 0), MM.num(x[2], 0)]; }).reverse());
  }

  function eiaEnd(title) { var m = String(title).match(/([A-Z][a-z]+) (\d{4})\s*$/); return m ? m[1] + " " + m[2] : "the latest month"; }

  // ---------- 7. depend ----------
  function depend() {
    var ul = $("dep"); ul.textContent = "";
    D.facts.depend.forEach(function (f) { ul.appendChild(h("li", null, f.text, h("small", null, h("q", { text: f.quote }), " " + f.who + ", " + f.form + ", period ended " + day(f.date) + ". ", h("a", { href: f.url, target: "_blank", rel: "noopener", text: "Read the filing" })))); });
    var cutoff = (+D.sec.lastQ.slice(0, 4) - 1) + "-" + ["03", "06", "09", "12"][+D.sec.lastQ[5] - 1] + "-01";
    var items = R.filter(function (r) { return !r.ref && r.rpo.length && r.rpo[r.rpo.length - 1][0] >= cutoff; }).map(function (r) { var p = r.rpo[r.rpo.length - 1], rv = last4(r, "rev")[0]; return [nm(r.n), "As of " + day(p[0]) + (rv ? "; " + (p[1] / rv >= 0.1 ? MM.num(p[1] / rv, 1) + " years" : MM.num(12 * p[1] / rv, 1) + " months") + " of its current revenue" : ""), p[1], COL[r.layer], money(p[1])]; }).sort(function (a, b) { return b[2] - a[2]; });
    bars($("rpo"), items, items[0][2]);
    var o = R.filter(function (r) { return r.s === "ORCL"; })[0];
    $("rpo-read").textContent = "Contracted revenue is a promise, not cash: contracts can be changed or cancelled under their own terms. " + (o && o.rpo.length ? "Oracle's figure, " + money(o.rpo[o.rpo.length - 1][1]) + ", compares with " + money(last4(o, "rev")[0]) + " of revenue in its latest four quarters." : "");
  }

  // ---------- 8. history ----------
  function history() {
    var a = D.bea.a, ser = [["C281RC", "Aircraft", "var(--ab-air)"], ["C275RC", "Communication equipment", "var(--ab-comm)"], ["IPS", "All information processing equipment and software", "var(--ab-bea)"], ["LA001282", "Data center buildings", COL.dc]];
    var lastY = a.t.length - 1; while (a.Y034RC[lastY] == null) lastY--;
    var X0 = a.t.indexOf(1946), X = a.t.slice(X0, lastY + 1);
    function val(code, j) { var i = j + X0, g = a.A191RC[i]; if (code === "IPS") return a.Y034RC[i] == null ? null : 100 * (a.Y034RC[i] + (a.B985RC[i] || 0)) / g; return a[code][i] == null ? null : 100 * a[code][i] / g; }
    var S2 = ser.filter(function (x) { return x[0] !== "LA001282"; }).map(function (x) { return { name: x[1].split(" and ")[0].replace("All information processing equipment", "Computers, servers + software"), color: x[2], v: X.map(function (t, i) { var v = val(x[0], i); return v == null ? 0 : v; }) }; });
    MM.key($("hist-key"), ser.filter(function (x) { return x[0] !== "LA001282"; }).map(function (x) { return [x[2], x[1], true]; }));
    $("hist-cap").textContent = "Private nonresidential investment by type, current dollars, divided by GDP, " + X[0] + " to " + X[X.length - 1] + ". BEA fixed-investment tables. The chart starts in 1946, when BEA's series for all information processing equipment begins; software is counted from 1959.";
    MM.line($("hist-chart"), { series: S2, x: X.map(String), fmt: function (v) { return MM.num(v, v < 1 && v > 0 ? 1 : 1) + "%"; }, xTick: function (y) { return +y % 10 === 0 ? y : null; }, tipTitle: function (y) { return y; }, aria: "Investment in aircraft, communication equipment, and computers and software as a share of GDP since 1946", pad: 0 });
    function peak(code, from, to) { var best = null; X.forEach(function (t, i) { if (t >= from && t <= to) { var v = val(code, i); if (v != null && (!best || v > best[1])) best = [t, v]; } }); return best; }
    var air29 = 100 * a.C281RC[a.t.indexOf(1929)] / a.A191RC[a.t.indexOf(1929)], airP = peak("C281RC", 1946, 1975), comP = peak("C275RC", 1990, 2005), ipsP = peak("IPS", 1990, 2005), ipsN = val("IPS", lastY - X0), dcN = val("LA001282", lastY - X0), comN = val("C275RC", lastY - X0);
    var hf = $("hist-figs"); hf.textContent = "";
    [["Aircraft, 1929 (BEA's first year, before the chart starts)", pct(air29, 2)], ["Aircraft, postwar high, " + airP[0], pct(airP[1], 2)], ["Communication equipment, high, " + comP[0], pct(comP[1], 2)], ["Communication equipment, " + a.t[lastY], pct(comN, 2)], ["Computers, servers and software, " + ipsP[0], pct(ipsP[1], 1)], ["Computers, servers and software, " + a.t[lastY], pct(ipsN, 1)]].concat(dcN != null ? [["Data center buildings, " + a.t[lastY], pct(dcN, 2)]] : [])
      .forEach(function (x) { hf.appendChild(h("li", null, x[0], h("b", { text: x[1] }))); });
    $("hist-read").textContent = "Each figure is a share of U.S. GDP in that year. These lines measure all U.S. business spending of each type, not only the companies on this page.";
    tbl("hist-tbl", ["Year", "Aircraft", "Communication equipment", "Computers, servers + software", "Data center buildings"], X.map(function (t, i) { return [String(t)].concat(ser.map(function (x) { var v = val(x[0], i); return v == null ? "–" : pct(v, 2); })); }).reverse());
    hsus();
    var ul = $("eras"); ul.textContent = "";
    var figs = { air: "Aircraft: " + pct(air29, 2) + " of GDP in 1929; postwar high " + pct(airP[1], 2) + " (" + airP[0] + ").", comm: "Communication equipment: peak " + pct(comP[1], 2) + " of GDP (" + comP[0] + "); " + pct(comN, 2) + " in " + a.t[lastY] + ".", ipe: "Computers, servers and software: " + pct(ipsN, 1) + " of GDP in " + a.t[lastY] + "." };
    D.facts.history.forEach(function (e) {
      var li = h("li", null, h("h4", { text: e.era }));
      if (e.fig && figs[e.fig]) li.appendChild(h("p", null, h("b", { text: figs[e.fig] })));
      li.appendChild(h("p", { text: e.text }));
      if (e.quote) li.appendChild(h("p", null, h("q", { text: e.quote })));
      if (e.url) li.appendChild(h("a", { href: e.url, target: "_blank", rel: "noopener", text: "Source" }));
      ul.appendChild(li);
    });
  }

  function hsus() {
    var H = D.hsus; if (!H) return;
    var box = $("hsus"), e = D.eia, c = D.census, n = c.m.length - 1; box.textContent = "";
    var today = { electricity_net_production: "Today: " + MM.num(e.roll[1][2], 0) + " billion kWh sold to end users in the 12 months to " + e.rollTo + " " + e.roll[1][0] + " (EIA), about " + MM.num(e.roll[1][2] * 1000 / H.series.filter(function (x) { return x.id === "electricity_net_production"; })[0].rows.slice(-1)[0][1], 1) + " times the 1970 production figure. Sales and production are not the same measure.",
      railroad_miles_built: "Today's build-out has no count in miles. Its nearest physical record on this page is construction: data center building ran at " + bil(c.dc[n]) + " a year in " + ml(c.m[n]) + " (Census, Question 6).",
      aircraft_total: "No count of AI equipment by the unit is published. The nearest physical record on this page: " + MM.num(e.addAll / 1000, 1) + " gigawatts of net new generating capacity in 12 months (EIA, Question 6).",
      airline_rpm_domestic: "No published usage measure for AI services is free to republish, so none is shown.",
      electricity_dwellings_pct: null };
    H.series.forEach(function (x) {
      var li = h("li", { cls: "ab-mini" }), ch = h("div"), first = x.rows[0][0], last = x.rows[x.rows.length - 1][0], ys = [], vs = [], m = {};
      x.rows.forEach(function (r) { m[r[0]] = r[1]; }); for (var y = first; y <= last; y++) { ys.push(y); vs.push(m[y] == null ? null : m[y]); }
      var pk = x.rows.reduce(function (a, r) { return r[1] > a[1] ? r : a; }, x.rows[0]);
      li.appendChild(h("h4", { text: x.name + ", " + first + " to " + last }));
      li.appendChild(h("p", { cls: "cap", text: "In " + x.unit + ". Highest: " + MM.num(pk[1], pk[1] < 100 && pk[1] % 1 ? 1 : 0) + " in " + pk[0] + ". " + x.note }));
      li.appendChild(ch);
      li.appendChild(h("p", { cls: "src" }, x.series + ", " + x.page + ". ", h("a", { href: x.url, target: "_blank", rel: "noopener", text: "Read the table" })));
      if (today[x.id]) li.appendChild(h("p", { cls: "now", text: today[x.id] }));
      box.appendChild(li);
      var step = last - first > 60 ? 20 : 10, tk = [first]; for (var t2 = Math.ceil((first + 1) / step) * step; t2 <= last - step * 0.75; t2 += step) if (t2 - first >= step * 0.75) tk.push(t2); tk.push(last);
      mini(ch, { xs: ys, vs: vs, color: "var(--ab-hist)", fmt: function (v, ax) { return v >= 1e6 ? MM.num(v / 1e6, 1) + "M" : v >= 1e3 ? MM.num(v / 1e3, v >= 1e4 ? 0 : 1) + "k" : MM.num(v, 0); }, xl: function (y) { return String(y); }, ticks: tk, aria: x.name + " by year, " + first + " to " + last, h: 150 });
    });
    $("hsus-cap").textContent = H.source + ", read from the scanned tables. Each chart has its own scale and its own units; the eras differ, so these sit side by side rather than on one axis. Years with no figure in the source are left as gaps.";
  }

  // ---------- 9. lookup ----------
  function lookup() {
    function show(r) {
      var L2 = byS[r[0]];
      $("one-h").textContent = r[1] + " (" + r[0] + ")";
      var f = [["Market value", bil(r[3]), "As of " + day(D.capAt)], ["Capital spending, last 4 quarters", money(r[4]), r[6] ? "To " + ql(r[6]) : "Not available in tagged filings"], ["Revenue, last 4 quarters", money(r[5]), r[2]]];
      if (L2) {
        var lv = LAY.filter(function (l) { return l.id === L2.layer; })[0], tot = 0;
        ALL.forEach(function (x) { if (byS[x[0]] && byS[x[0]].layer === L2.layer) tot += x[3]; });
        f.push(["Layer", lv.name, pct(100 * r[3] / tot, 0) + " of the layer's market value"]);
        var w = $("one-why"); w.textContent = "Why it is on the list: " + L2.why + " ";
        if (L2.src) w.appendChild(h("a", { href: L2.src, target: "_blank", rel: "noopener", text: "Read the " + (L2.form || "filing") + (L2.period ? " for the period ended " + day(L2.period) : "") }));
      } else $("one-why").textContent = "Not on the AI list. Its figures are shown for scale.";
      facts($("one"), f);
    }
    finder($("pc"), $("sc"), show);
    show(allBy.NVDA || ALL[0]);
    tbl("list-tbl", ["Company", "Layer", "Market value", "Capital spending, 4 qtrs", "Revenue, 4 qtrs"], R.map(function (r) {
      var a = allBy[r.s]; return [r.n + (r.ref ? " (reference only)" : ""), LAY.filter(function (l) { return l.id === r.layer; })[0].name, a ? bil(a[3]) : "not in S&P 500", a ? money(a[4]) : "–", a ? money(a[5]) : "–"];
    }), true);
    $("rule").textContent = D.rule;
    var ul = $("layers-list"); LAY.forEach(function (l) { ul.appendChild(h("li", null, h("span", { cls: "ab-dot", style: "background:" + COL[l.id] }), l.name + ": " + R.filter(function (r) { return r.layer === l.id; }).map(function (r) { return nm(r.n || r.s); }).join(", ") + ".")); });
  }

  // ---------- 10. more ----------
  function more() {
    var sp = D.sec.sp, X = []; var q0 = Q.indexOf(sp.from);
    for (var i = 0; i < sp.all.length; i++) X.push(Q[q0 + i]);
    var idx = []; for (i = 3; i < X.length; i++) idx.push(i);
    function t4(a, i) { return a[i] + a[i - 1] + a[i - 2] + a[i - 3]; }
    var share = idx.map(function (i) { return 100 * t4(sp.five, i) / t4(sp.all, i); });
    MM.key($("sp-key"), [[COL.spend, "Five spenders' share", true]]);
    $("sp-cap").textContent = "A fixed set of " + sp.set + " S&P 500 companies whose filings give capital spending in every quarter since " + ql(sp.from) + " (" + sp.fiveIn + " of the five spenders are in the set). Four-quarter totals.";
    MM.line($("sp-chart"), { series: [{ name: "Five spenders", color: COL.spend, v: share }], x: idx.map(function (i) { return X[i]; }), fmt: function (v) { return MM.num(v, 0) + "%"; }, xTick: function (k) { return k[5] === "1" ? k.slice(0, 4) : null; }, tipTitle: function (k) { return "Four quarters to " + ql(k); }, aria: "Five spenders' share of S&P 500 capital spending", pad: 0 });
    var n = idx.length - 1;
    $("sp-read").textContent = "In the four quarters to " + ql(X[idx[n]]) + ", the five made " + pct(share[n], 0) + " of the capital spending of these " + sp.set + " companies (" + bil(t4(sp.five, idx[n])) + " of " + bil(t4(sp.all, idx[n])) + "), up from " + pct(share[0], 0) + " in the four quarters to " + ql(X[idx[0]]) + ".";
    tbl("sp-tbl", ["Four quarters to", "Five spenders", "All " + sp.set, "Share"], idx.map(function (i, j) { return [ql(X[i]), bil(t4(sp.five, i)), bil(t4(sp.all, i)), pct(share[j], 0)]; }).reverse());
  }

  function sources() {
    var ul = $("sources");
    [["SEC, EDGAR XBRL company facts", "https://www.sec.gov/search-filings/edgar-application-programming-interfaces", "each company's tagged 10-K and 10-Q figures. Free to reuse."],
     ["Bureau of Economic Analysis, National Data (NIPA) files", "https://apps.bea.gov/iTable/?reqid=19&step=2&isuri=1&categories=survey", "GDP, investment by type, contributions to growth, data center structures, consumer spending."],
     ["Census Bureau, Construction Spending (C30)", "https://www.census.gov/construction/c30/c30index.html", "private construction by type, monthly."],
     ["Census Bureau, city and town population estimates", "https://www.census.gov/data/tables/time-series/demo/popest/2020s-total-cities-and-towns.html", "July 1, " + D.cities.year + " estimates."],
     ["U.S. Energy Information Administration, Electric Power Monthly", "https://www.eia.gov/electricity/monthly/", "tables 5.1 and 6.1. Source: U.S. Energy Information Administration."],
     ["Yahoo Finance", "https://finance.yahoo.com/", "month-end share prices, used only to estimate past market values."],
     ["This site's S&P 500 list", "./", "company names, sectors and current market values."]].forEach(function (x) {
      ul.appendChild(h("li", null, h("a", { href: x[1], target: "_blank", rel: "noopener", text: x[0] }), ": " + x[2]));
    });
    var seen = {}, fl = [];
    D.facts.depend.concat(D.facts["private"], D.facts.commit, D.facts.said || []).forEach(function (f) {
      if (seen[f.url]) return; seen[f.url] = 1;
      var form = (f.form || (/10-q|-\d{8}\.htm$/i.test(f.url) ? "10-Q" : "filing")).replace(/ \(.*\)$/, ""), q = f.date ? QM[Math.floor((+f.date.slice(5, 7) - 1) / 3)] + " " + f.date.slice(0, 4) : "";
      if (/orcl-20261130/.test(f.url)) form = "10-Q";
      fl.push(h("a", { href: f.url, target: "_blank", rel: "noopener", text: (f.via || f.who) + " " + form + ", period ended " + day(f.date) }));
    });
    var li = h("li", null, "Filings quoted on this page: "); fl.forEach(function (a, k) { if (k) li.appendChild(document.createTextNode("; ")); li.appendChild(a); }); li.appendChild(document.createTextNode(". Each company's latest 10-K, for why it is on the list, is linked in Question 9.")); ul.appendChild(li);
    D.facts.anchors.concat(D.facts.scale || []).forEach(function (a) { ul.appendChild(h("li", null, h("a", { href: a.url, target: "_blank", rel: "noopener", text: a.src }), ": " + a.label + ".")); });
    if (D.hsus) ul.appendChild(h("li", null, h("a", { href: D.hsus.series[0].url.replace(/#.*$/, ""), target: "_blank", rel: "noopener", text: D.hsus.source }), ": " + D.hsus.series.map(function (x) { return x.series; }).join(", ") + " (chapters Q and S), used in Question 8."));
    D.facts.history.forEach(function (e) { if (e.url && !seen[e.url] && !/bea\.gov/.test(e.url)) { seen[e.url] = 1; ul.appendChild(h("li", null, h("a", { href: e.url, target: "_blank", rel: "noopener", text: e.era }), ": quoted in Question 8.")); } });
  }

  MM.load("../data/ai-boom.json", [function (d) {
    D = d; Q = d.sec.quarters; R = d.sec.rows; LAY = d.layers; ALL = d.sec.all;
    R.forEach(function (r) { byS[r.s] = r; }); if (byS.GOOGL) byS.GOOG = byS.GOOGL;
    ALL.forEach(function (r) { allBy[r[0]] = r; });
  }, stamp, glance, flow, pay, market, scale, economy, physical, depend, history, lookup, more, sources]);
})();
