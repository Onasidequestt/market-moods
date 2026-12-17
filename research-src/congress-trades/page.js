/* congress-trades page: reads ../data/congress-trades.json, and ../data/congress-trades/m/<id>.json or c/<TICKER>.json
   for one member or one company. Uses MM from tools-shared/kit.js.
   Colors, one meaning each: green = bought, gray = sold, blue = House, amber = Senate, purple = kinds of asset. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var BUY = "var(--c-funds)", SELL = "var(--c-rest)", HOUSE = "var(--c-small)", SEN = "var(--c-pens)";
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia", PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands" };
  var LAGS = ["30 days or less", "31 to 45 days", "46 to 90 days", "91 days to a year", "More than a year"];
  var KINDS = { sp500: "Stocks of S&P 500 companies", stock: "Other stocks and stock-like funds, or a symbol that could not be matched", option: "Options", fund: "Funds (mutual funds and ETFs)", bond: "Bonds, including city, state and U.S. government bonds", cash: "Cash and money-market funds", other: "Everything else (private companies, crypto, real estate funds, untagged assets)" };
  function plural(n, one, many) { return MM.num(n, 0) + " " + (n === 1 ? one : many); }
  function monthLong(m) { var p = m.split("-"); return MONTHS[+p[1] - 1] + " " + p[0]; }
  function dollars(v) { var a = Math.abs(v); return a >= 1e9 ? "$" + MM.num(v / 1e9, 1) + " billion" : a >= 1e6 ? "$" + MM.num(v / 1e6, a >= 1e8 ? 0 : 1) + " million" : "$" + MM.num(v, 0); }
  function range(lo, hi) { return hi == null ? "over $" + MM.num(lo - 1, 0) : lo === hi ? "$" + MM.num(lo, 0) + " (exact)" : "$" + MM.num(lo, 0) + " to $" + MM.num(hi, 0); }
  function chamber(ch) { return ch === "H" ? "House" : ch === "S" ? "Senate" : "House and Senate"; }
  function where(ch, d) {
    var st = STATES[d.slice(0, 2)] || d.slice(0, 2);
    if (ch === "S") return "Senate, " + st;
    if (ch === "HS") return "House and Senate, " + st;
    var n = d.slice(2); return "House, " + st + (n ? (+n === 0 ? ", at large" : ", district " + (+n)) : "");
  }
  function kindWord(ty) { return ty === "b" ? "Bought" : ty === "s" ? "Sold" : "Exchanged"; }
  function tag(ty) { return h("span", { cls: "ct-tag " + ty, text: kindWord(ty) }); }
  function share(a, b) { return b ? 100 * a / b : 0; }
  var D, MEM = {}, CO = {};
  function coName(n) {   /* "Home Depot (The)" -> "Home Depot"; "Lilly (Eli)" -> "Eli Lilly"; "(Class A)" stays */
    var m = /^(.*\S)\s+\(([A-Z][\w.&'-]*)\)$/.exec(n || "");
    if (!m) return n; if (m[2] === "The") return m[1]; if (/^Class$/.test(m[2])) return n; return m[2] + " " + m[1];
  }
  function memName(m) { return m[10] ? m[1] + " (filed as " + m[10] + ")" : m[1]; }

  function glance(d) {
    D = d; var W = D.w12, cov = D.coverage;
    D.companies.forEach(function (c) { c[1] = coName(c[1]); });
    D.members.forEach(function (m) { MEM[m[0]] = m; });
    $("g-tr").textContent = MM.num(W.trades, 0);
    $("g-tr-say").textContent = "trades reported by " + plural(W.members, "member", "members") + " of Congress (" + MM.num(W.H, 0) + " in the House, " + MM.num(W.S, 0) + " in the Senate), with trade dates from " + MM.day(D.from) + " to " + MM.day(D.asOf) + ".";
    $("g-tr-delta").textContent = MM.pct(share(W.spouse, W.trades), 0) + " were listed as a spouse’s, a joint or a dependent child’s.";
    var top = D.companies[0];
    $("g-co").textContent = top ? top[0] : "–";
    $("g-co-say").textContent = top ? top[1] + " was traded by the most members: " + plural(top[3], "member", "members") + ", " + plural(top[4], "trade", "trades") + " (" + MM.num(top[5], 0) + " bought, " + MM.num(top[6], 0) + " sold)." : "";
    var tH = sum(D.lag.H), tS = sum(D.lag.S || [0]);
    $("g-lag").textContent = MM.pct(share(D.lag.H[0] + D.lag.H[1], tH), 0) + " · " + MM.pct(share(D.lag.S[0] + D.lag.S[1], tS), 0);
    $("g-lag-say").textContent = "of House trades and of Senate trades were reported within 45 days. Unlike the other two tiles, this counts trades by the date their report was filed, " + MM.day(D.from) + " to " + MM.day(D.asOf) + ", so that late reports are included.";
    $("g-paper").textContent = paperLine(); $("m-paper").textContent = paperLine();
    var st = $("stamp"); st.textContent = "";
    [["Reports filed through ", MM.day(D.asOf)], ["House reports read since ", MM.day(cov.H.first)], ["Senate reports read since ", cov.S ? MM.day(cov.S.first) : "not yet"]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
    var nr = (cov.H.paper || 0) + (cov.S ? cov.S.paper || 0 : 0);
    $("cover").textContent = (cov.S && cov.S.read ? "Both chambers are covered. " : "Only House reports have been read so far; Senate counts are missing from this page. ") + "Of " + MM.num(cov.H.filings, 0) + " House reports, " + MM.num(cov.H.read, 0) + " were read; " + MM.num(cov.H.paper || 0, 0) + " were filed on paper and are listed but not read. Of " + MM.num(cov.S ? cov.S.filings : 0, 0) + " Senate reports, " + MM.num(cov.S ? cov.S.read : 0, 0) + " were read and " + MM.num(cov.S ? cov.S.paper || 0 : 0, 0) + " were filed on paper. Reports filed on paper are left out of every count below (" + plural(nr, "report", "reports") + " in all).";
  }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
  function paperLine() {
    var c = D.coverage, n = (c.H.paper || 0) + (c.S ? c.S.paper || 0 : 0), t = c.H.filings + (c.S ? c.S.filings : 0);
    return MM.num(n, 0) + " of " + MM.num(t, 0) + " reports (" + MM.pct(share(n, t), 0) + ") were filed on paper and are not read here; a member who files on paper may be missing from this page or undercounted.";
  }

  /* ---- Q1: companies ---- */
  function companies() {
    var C = D.companies, box = $("cos"), max = 1, n = 20;
    C.slice(0, n).forEach(function (c) { if (c[4] > max) max = c[4]; });
    box.textContent = "";
    C.slice(0, n).forEach(function (c, i) {
      var row = h("div", { cls: "sm-row", tabindex: 0 });
      row.appendChild(h("span", { cls: "rk", text: String(i + 1) }));
      var nm = h("span", { cls: "nm", text: c[1] }); nm.appendChild(h("em", { text: c[0] + " · " + plural(c[3], "member", "members") }));
      row.appendChild(nm);
      row.appendChild(h("span", { cls: "sm-bar ct-split" }, h("i", { style: "width:" + (100 * c[5] / max).toFixed(1) + "%;background:" + BUY }), h("i", { style: "width:" + (100 * c[6] / max).toFixed(1) + "%;background:" + SELL }), h("b", { text: plural(c[4], "trade", "trades") })));
      MM.tipOn(row, function () { return MM.tipRows(c[1] + " (" + c[0] + ")", [[BUY, "Purchases", MM.num(c[5], 0) + " by " + plural(c[7], "member", "members")], [SELL, "Sales", MM.num(c[6], 0) + " by " + plural(c[8], "member", "members")], [HOUSE, "House members", MM.num(c[12], 0)], [SEN, "Senators", MM.num(c[13], 0)], ["transparent", "Amounts, low to high", dollars(c[9]) + " to " + dollars(c[10]) + (c[11] ? "+" : "")]]); });
      row.addEventListener("click", function () { pickCo(c[0], true); });
      row.addEventListener("keydown", function (e) { if (e.key === "Enter") pickCo(c[0], true); });
      box.appendChild(h("li", null, row));
    });
    MM.key($("cos-key"), [[BUY, "Purchases"], [SELL, "Sales"]]);
    $("cos-cap").textContent = "Ranked by the number of different members who traded the company, trade dates " + MM.day(D.from) + " to " + MM.day(D.asOf) + ". Bars count trades. Select a company to see every trade.";
    var tb = $("cos-tbl"); tb.textContent = "";
    C.slice(0, 100).forEach(function (c) { tb.appendChild(h("tr", null, h("td", { text: c[1] + " (" + c[0] + ")" }), h("td", { cls: "n", text: MM.num(c[3], 0) }), h("td", { cls: "n", text: MM.num(c[5], 0) }), h("td", { cls: "n", text: MM.num(c[6], 0) }), h("td", { cls: "n", text: MM.num(c[12], 0) + " / " + MM.num(c[13], 0) }), h("td", { cls: "n", text: dollars(c[9]) + " to " + dollars(c[10]) + (c[11] ? "+" : "") }))); });
    var b = 0, s_ = 0; C.forEach(function (c) { b += c[5]; s_ += c[6]; });
    var K = D.kinds, tot = 0; Object.keys(K).forEach(function (k) { tot += K[k]; });
    var top = C[0];
    $("cos-read").textContent = top ? "Members reported trades in " + plural(C.length, "S&P 500 company", "S&P 500 companies") + " over these 12 months: " + MM.num(b, 0) + " purchases and " + MM.num(s_, 0) + " sales. " + top[1] + " had the most members trading it (" + MM.num(top[3], 0) + "). " + MM.pct(share(K.sp500 || 0, tot), 0) + " of all reported trades were in S&P 500 stocks; the rest are below." : "";
    var ol = $("kinds"); ol.textContent = ""; var kmax = 0;
    Object.keys(KINDS).forEach(function (k) { if ((K[k] || 0) > kmax) kmax = K[k]; });
    Object.keys(KINDS).forEach(function (k) {
      var v = K[k] || 0; if (!v) return;
      ol.appendChild(h("li", { cls: "ct-kind" }, h("span", { cls: "l", text: KINDS[k] }), h("span", { cls: "v" }, h("i", { style: "width:" + (100 * v / Math.max(1, kmax)).toFixed(1) + "%" }), h("b", { text: MM.num(v, 0) + " (" + MM.pct(share(v, tot), 0) + ")" }))));
    });
  }

  /* stacked monthly bars: series = [{name, color, v}], bottom up; months in `soft` are drawn faint */
  function bars(box, o) {
    function draw() {
      var n = o.x.length, w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 250 : 320, mL = 46, mR = 10, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var tot = o.x.map(function (_, i) { return o.series.reduce(function (a, q) { return a + q.v[i]; }, 0); }), T = MM.ticks(0, Math.max.apply(null, tot), small ? 4 : 5), hi = T[T.length - 1];
      if (hi < Math.max.apply(null, tot)) { hi += T[1] - T[0]; T.push(hi); }
      var bw = pw / n, Y = function (v) { return mT + ph * (1 - v / hi); };
      box.textContent = ""; var svg = MM.s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(MM.s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = MM.s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.num(v, 0); svg.appendChild(t); });
      o.x.forEach(function (m, i) {
        var base = 0, g = MM.s("g", { "class": "ct-bar" + (o.soft[i] ? " soft" : "") });
        o.series.forEach(function (q) { var v = q.v[i]; g.appendChild(MM.s("rect", { x: (mL + i * bw + bw * 0.12).toFixed(1), width: (bw * 0.76).toFixed(1), y: Y(base + v).toFixed(1), height: Math.max(0, Y(base) - Y(base + v)).toFixed(1), style: "fill:" + q.color })); base += v; });
        var hit = MM.s("rect", { x: mL + i * bw, width: bw, y: mT, height: ph, fill: "transparent" }); g.appendChild(hit); svg.appendChild(g);
        if (i > 0 && m.slice(0, 4) !== o.x[i - 1].slice(0, 4)) { var t = MM.s("text", { x: mL + i * bw, y: ht - 6, "text-anchor": "middle" }); t.textContent = small ? "’" + m.slice(2, 4) : m.slice(0, 4); svg.appendChild(t); }
        hit.addEventListener("pointermove", function (e) { MM.showTip(MM.tipRows(monthLong(m) + (o.soft[i] ? " (reports still arriving)" : ""), o.series.slice().reverse().map(function (q) { return [q.color, q.name, MM.num(q.v[i], 0)]; }).concat([["transparent", "All trades", MM.num(tot[i], 0)]])), e.clientX, e.clientY); });
        hit.addEventListener("pointerleave", MM.hideTip);
      });
    }
    draw();
    if (window.ResizeObserver && !box._ctObs) { var lw = box.clientWidth; box._ctObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }); box._ctObs.observe(box); }
  }

  /* ---- Q2: month by month ---- */
  function monthly() {
    var keys = Object.keys(D.monthly).sort().filter(function (m) { return m <= D.asOf.slice(0, 7); });
    var cut = new Date(Date.parse(D.asOf) - 45 * 864e5).toISOString().slice(0, 7);   // months whose trades may still be reported
    var soft = keys.map(function (m) { return m >= cut; }), M = keys.map(function (m) { return D.monthly[m]; });
    bars($("mon"), { x: keys, soft: soft, aria: "Trades reported each month by House members and by senators, by trade date. The table below has every month.",
      series: [{ name: "House", color: HOUSE, v: M.map(function (r) { return r[0]; }) }, { name: "Senate", color: SEN, v: M.map(function (r) { return r[1]; }) }] });
    MM.key($("mon-key"), [[HOUSE, "Trades by House members"], [SEN, "Trades by senators"]]);
    var x = keys.map(function (m) { return m + "-01"; }), xt = function (lab, i) { return i > 0 && lab.slice(0, 4) !== x[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; };
    var nf = soft.indexOf(true) < 0 ? keys.length : soft.indexOf(true), xf = x.slice(0, nf), Mf = M.slice(0, nf);
    MM.line($("who"), { x: xf, series: [{ name: "House", color: HOUSE, v: Mf.map(function (r) { return r[2]; }) }, { name: "Senate", color: SEN, v: Mf.map(function (r) { return r[3]; }) }], pad: 0, mR: 130,
      fmt: function (v) { return MM.num(v, 0); }, xTick: function (lab, i) { return i > 0 && lab.slice(0, 4) !== xf[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; }, tipTitle: function (lab) { return monthLong(lab.slice(0, 7)); }, aria: "Number of House members and senators who reported at least one trade, each month." });
    MM.key($("who-key"), [[HOUSE, "House members with at least one trade", 1], [SEN, "Senators with at least one trade", 1]]);
    var firm = keys.filter(function (m, i) { return !soft[i]; });
    $("mon-cap").textContent = "Trades by the month they were made, " + monthLong(keys[0]) + " to " + monthLong(keys[keys.length - 1]) + ". Faint bars are months whose reports can still arrive: members have 45 days to report.";
    var tb = $("mon-tbl"); tb.textContent = "";
    keys.slice().reverse().forEach(function (m, j) { var r = D.monthly[m]; tb.appendChild(h("tr", null, h("td", { text: monthLong(m) + (soft[keys.length - 1 - j] ? " (still arriving)" : "") }), h("td", { cls: "n", text: MM.num(r[0], 0) }), h("td", { cls: "n", text: MM.num(r[1], 0) }), h("td", { cls: "n", text: MM.num(r[2], 0) }), h("td", { cls: "n", text: MM.num(r[3], 0) }), h("td", { cls: "n", text: MM.num(r[4], 0) }), h("td", { cls: "n", text: MM.num(r[5], 0) }))); });
    var hiM = firm[0], loM = firm[0], sumT = 0;
    firm.forEach(function (m) { var r = D.monthly[m], t = r[0] + r[1]; sumT += t; if (t > D.monthly[hiM][0] + D.monthly[hiM][1]) hiM = m; if (t < D.monthly[loM][0] + D.monthly[loM][1]) loM = m; });
    var by = {}; firm.forEach(function (m) { var y = m.slice(0, 4); by[y] = by[y] || [0, 0]; by[y][0] += D.monthly[m][0] + D.monthly[m][1]; by[y][1]++; });
    var ys = Object.keys(by).filter(function (y) { return by[y][1] === 12; });
    $("mon-read").textContent = firm.length ? "Across the " + firm.length + " complete months, members reported about " + MM.num(sumT / firm.length, 0) + " trades a month. The busiest month was " + monthLong(hiM) + " (" + MM.num(D.monthly[hiM][0] + D.monthly[hiM][1], 0) + "); the quietest was " + monthLong(loM) + " (" + MM.num(D.monthly[loM][0] + D.monthly[loM][1], 0) + ")." + (ys.length > 1 ? " Full years: " + ys.map(function (y) { return y + ", " + MM.num(by[y][0], 0); }).join("; ") + "." : "") + " A few members who trade often make up a large part of each month’s count, so the bars move with them." : "";
    var lastF = D.monthly[firm[firm.length - 1]];
    $("who-read").textContent = lastF ? "In " + monthLong(firm[firm.length - 1]) + ", " + MM.num(lastF[2], 0) + " House members and " + MM.num(lastF[3], 0) + " senators reported at least one trade. The House has 435 voting seats and the Senate 100, so expect the House line to sit higher." : "";
  }

  /* ---- Q3: days to report ---- */
  function lag() {
    var box = $("lag"); box.textContent = "";
    var tH = D.lag.H.reduce(function (a, b) { return a + b; }, 0), tS = D.lag.S ? D.lag.S.reduce(function (a, b) { return a + b; }, 0) : 0;
    LAGS.forEach(function (lab, i) {
      var pH = share(D.lag.H[i], tH), pS = share(D.lag.S ? D.lag.S[i] : 0, tS);
      var li = h("li", { cls: "ct-lag", tabindex: 0 }, h("span", { cls: "l", text: lab }),
        h("span", { cls: "v" }, h("span", { cls: "ct-pair" }, h("i", { style: "width:" + pH.toFixed(1) + "%;background:" + HOUSE }), h("b", { text: MM.pct(pH, 0) })), h("span", { cls: "ct-pair" }, h("i", { style: "width:" + pS.toFixed(1) + "%;background:" + SEN }), h("b", { text: MM.pct(pS, 0) }))));
      MM.tipOn(li, function () { return MM.tipRows(lab + " after the trade", [[HOUSE, "House trades", MM.num(D.lag.H[i], 0) + " (" + MM.pct(pH, 1) + ")"], [SEN, "Senate trades", MM.num(D.lag.S ? D.lag.S[i] : 0, 0) + " (" + MM.pct(pS, 1) + ")"]]); });
      box.appendChild(li);
    });
    MM.key($("lag-key"), [[HOUSE, "Share of House trades"], [SEN, "Share of Senate trades"]]);
    var tb = $("lag-tbl"); tb.textContent = "";
    LAGS.forEach(function (lab, i) { tb.appendChild(h("tr", null, h("td", { text: lab }), h("td", { cls: "n", text: MM.num(D.lag.H[i], 0) }), h("td", { cls: "n", text: MM.pct(share(D.lag.H[i], tH), 1) }), h("td", { cls: "n", text: MM.num(D.lag.S ? D.lag.S[i] : 0, 0) }), h("td", { cls: "n", text: MM.pct(share(D.lag.S ? D.lag.S[i] : 0, tS), 1) }))); });
    $("lag-cap").textContent = "Trades in reports filed " + MM.day(D.from) + " to " + MM.day(D.asOf) + ": " + MM.num(tH, 0) + " House and " + MM.num(tS, 0) + " Senate trades. Days are counted from the trade date to the date the report was filed.";
    var late = function (L, t) { return share(L[2] + L[3] + L[4], t); };
    var a = late(D.lag.H, tH), b = D.lag.S ? late(D.lag.S, tS) : 0;
    var p = (a * tH + b * tS) / Math.max(1, tH + tS) / 100, se = Math.sqrt(p * (1 - p) * (1 / Math.max(1, tH) + 1 / Math.max(1, tS))) * 100, close = Math.abs(a - b) < 2 * se;
    var T = D.lagTop && D.lagTop.S, extra = "";
    if (T && tS && T[0] / tS >= 0.1) {
      var wo = share(D.lag.S[2] + D.lag.S[3] + D.lag.S[4] - T[0], tS - T[1]);
      extra = " One Senate report" + (T[2] ? ", its filer’s first in this record," : "") + " lists " + plural(T[0], "trade", "trades") + " made more than 45 days before it was filed: " + MM.pct(share(T[1], tS), 0) + " of all Senate trades counted here. Without that report, " + MM.pct(wo, 0) + " of Senate trades came more than 45 days after the trade.";
    }
    $("lag-read").textContent = "Half of House trades were reported within " + plural(D.lagMedian.H, "day", "days") + " and half of Senate trades within " + plural(D.lagMedian.S, "day", "days") + ". " + MM.pct(a, 0) + " of House trades and " + MM.pct(b, 0) + " of Senate trades came more than 45 days after the trade" + (close ? "; a difference this small can be chance." : ".") + extra + " A report that lists many old trades at once can move these shares a lot.";
  }

  /* ---- search helper: never writes into the input while it has focus ---- */
  function finder(inp, sug, list, label, onPick, none) {
    function match(q) {
      q = q.trim().toLowerCase(); if (!q) return [];
      var rank = function (it) { var k = it.key.toLowerCase(), n = it.name.toLowerCase(); return k === q ? 0 : k.indexOf(q) === 0 ? 1 : n.indexOf(q) === 0 ? 2 : n.split(/[\s,.(]+/).some(function (w) { return w.indexOf(q) === 0; }) ? 3 : n.indexOf(q) >= 0 ? 4 : 9; };
      return list.filter(function (it) { return rank(it) < 9; }).sort(function (a, b) { return rank(a) - rank(b) || (a.name < b.name ? -1 : 1); }).slice(0, 8);
    }
    function go(it) { sug.textContent = ""; inp.blur(); inp.value = ""; onPick(it.id, false); }
    function show() {
      var m = match(inp.value); sug.textContent = "";
      m.forEach(function (it) { var b = h("button", { type: "button" }, h("b", { text: it.key }), it.name.indexOf(it.key) === 0 ? it.name.slice(it.key.length) : " " + it.name); b.addEventListener("click", function () { go(it); }); sug.appendChild(h("li", null, b)); });
      if (inp.value.trim() && !m.length) sug.appendChild(h("li", { cls: "ct-none", text: none }));
    }
    inp.addEventListener("input", show);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { var m = match(inp.value); if (m[0]) go(m[0]); else show(); } });
  }

  /* ---- Q4: one member ---- */
  var curM = null;
  function members() {
    var list = D.members.filter(function (m) { return m[5] > 0; }).map(function (m) { return { id: m[0], key: m[1], name: memName(m) + ", " + where(m[2], m[4]) }; });
    finder($("mfind"), $("msug"), list, "member", pickM, "No member with reported trades matches that. Try a last name or a state.");
    $("m-count").textContent = MM.num(list.length, 0) + " members of Congress have reported trades that were read here since " + D.firstYear + ". Type a name or a state to see one.";
  }
  function tradeTable(tb, head, rows, cols, empty) {
    tb.textContent = ""; head.hidden = !rows.length;
    rows.forEach(function (r) { tb.appendChild(h.apply(null, ["tr", null].concat(cols(r)))); });
    if (!rows.length) tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "ct-none", text: empty })));
  }
  function pickM(id, scroll) {
    var m = MEM[id]; if (!m) return; curM = id;
    if (scroll) $("member").scrollIntoView({ behavior: "smooth", block: "start" });
    $("m-one").hidden = false;
    $("m-h").textContent = memName(m); $("m-sub").textContent = where(m[2], m[4]);
    $("m-sum").textContent = plural(m[5], "trade", "trades") + " reported since " + D.firstYear + ", " + MM.num(m[6], 0) + " of them in the last 12 months, in " + plural(m[8], "report", "reports") + "." + (m[9] ? " " + plural(m[9], "report was", "reports were") + " filed on paper and not read; open them from the list in the Method section." : "");
    var tb = $("m-tbl"); tb.textContent = ""; tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "ct-none", text: "Loading…" })));
    fetch("../data/congress-trades/m/" + encodeURIComponent(id) + ".json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (F) {
      if (curM !== id) return;
      var T = F.trades, own = {}, n = 30; T.forEach(function (r) { own[r[2]] = (own[r[2]] || 0) + 1; });
      $("m-own").textContent = "Whose account: " + ["Self", "Spouse", "Joint", "Dependent child"].filter(function (k) { return own[k]; }).map(function (k) { var q = share(own[k], T.length); return (k === "Self" ? "Self (the member)" : k.toLowerCase()) + " " + MM.num(own[k], 0) + " (" + (q < 1 ? "under 1%" : MM.pct(q, 0)) + ")"; }).join(", ") + ".";
      function draw() { var show = T.slice(0, n);
      tradeTable(tb, $("m-head"), show, function (r) {
        var a = h("td", null, h("span", { cls: "ct-an", text: r[3] }));
        if (r[10]) a.appendChild(h("small", { cls: "ct-sub", text: "S&P 500: " + r[10] }));
        return [h("td", null, h("a", { href: r[9], target: "_blank", rel: "noopener", title: "Open the official report", text: MM.day(r[0]) }), h("small", { cls: "ct-sub", text: "reported " + MM.day(r[1]) }), r[12] ? h("small", { cls: "ct-sub ct-bad", text: "date as written on the report; likely a typing error" }) : null), a, h("td", { text: r[2] }), h("td", null, tag(r[6])), h("td", { cls: "n", text: range(r[7], r[8]) })];
      }, "No trades were read from this member’s reports.");
      more($("m-more"), show.length, T.length, function () { n += 30; draw(); }); }
      draw();
    }).catch(function (e) { tb.textContent = ""; tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "ct-none", text: "This member’s trades could not be loaded just now." }))); if (window.console) console.error(e); });
  }

  function more(box, shown, total, fn) {
    box.textContent = "";
    if (total <= shown) return;
    box.appendChild(document.createTextNode("Showing the latest " + MM.num(shown, 0) + " of " + MM.num(total, 0) + " trades. "));
    var b = h("button", { type: "button", cls: "btn ct-more", text: "Show " + Math.min(30, total - shown) + " more" }); b.addEventListener("click", fn); box.appendChild(b);
  }

  /* ---- Q5: one company ---- */
  var curC = null;
  function companyFind() {
    var have = {}; D.coFiles.forEach(function (t) { have[t] = 1; });
    D.companies.forEach(function (c) { CO[c[0]] = c[1]; });
    fetch("../data/companies.json", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (J) {
      J.companies.forEach(function (c) { if (have[c.s] && !CO[c.s]) CO[c.s] = coName(c.n); });
    }).catch(function () {}).then(function () {
      var list = D.coFiles.map(function (t) { return { id: t, key: t, name: CO[t] || t }; });
      finder($("cfind"), $("csug"), list, "company", pickCo, "No S&P 500 company with reported trades matches that.");
      $("c-note").textContent = "This covers trades whose report called the asset a stock and gave a ticker symbol matching a company now in the S&P 500. Of " + MM.num(D.stockTrades, 0) + " stock trades read since " + D.firstYear + ", " + MM.num(D.unmatchedStock, 0) + " could not be matched: a company outside the S&P 500, a symbol missing or mistyped, or a name that does not agree with the symbol. Those appear only in each member’s list.";
    });
    var box = $("cmost"); box.textContent = "";
    D.companies.slice(0, 10).forEach(function (c) { var b = h("button", { type: "button", cls: "ct-chip" }, c[0], h("small", { text: " " + plural(c[3], "member", "members") })); b.addEventListener("click", function () { pickCo(c[0]); }); box.appendChild(b); });
    if (D.companies[0]) pickCo(D.companies[0][0]);
  }
  function pickCo(t, scroll) {
    curC = t;
    if (scroll) $("company").scrollIntoView({ behavior: "smooth", block: "start" });
    $("c-h").textContent = (CO[t] || t) + " (" + t + ")";
    var tb = $("c-tbl"); tb.textContent = ""; tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "ct-none", text: "Loading…" })));
    fetch("../data/congress-trades/c/" + encodeURIComponent(t) + ".json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (F) {
      if (curC !== t) return;
      $("c-h").textContent = coName(F.n) + " (" + F.t + ")";
      var T = F.trades, ppl = {}, rec = {}; T.forEach(function (r) { ppl[r[2]] = 1; if (r[0] > D.since && !r[12]) rec[r[2]] = 1; });
      $("c-sum").textContent = plural(T.length, "trade", "trades") + " by " + plural(Object.keys(ppl).length, "member", "members") + " since " + D.firstYear + "; " + plural(Object.keys(rec).length, "member", "members") + " in the last 12 months.";
      var n = 30; function draw() { var show = T.slice(0, n);
      tradeTable(tb, $("c-head"), show, function (r) {
        var who = h("td", null, h("button", { type: "button", cls: "ct-link", text: r[3] })); who.firstChild.addEventListener("click", function () { pickM(r[2], true); });
        who.appendChild(h("small", { cls: "ct-sub", text: where(r[4], r[5]) }));
        return [h("td", null, h("a", { href: r[10], target: "_blank", rel: "noopener", title: "Open the official report", text: MM.day(r[0]) }), h("small", { cls: "ct-sub", text: "reported " + MM.day(r[1]) }), r[12] ? h("small", { cls: "ct-sub ct-bad", text: "date as written on the report; likely a typing error" }) : null), who, h("td", { text: r[6] }), h("td", null, tag(r[7])), h("td", { cls: "n", text: range(r[8], r[9]) })];
      }, "No member reported a trade in this company.");
      more($("c-more"), show.length, T.length, function () { n += 30; draw(); }); }
      draw();
    }).catch(function (e) { tb.textContent = ""; tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "ct-none", text: "No member reported a trade in this company since " + D.firstYear + "." }))); $("c-sum").textContent = ""; if (window.console && e.message !== "404") console.error(e); });
  }

  /* ---- reports not read ---- */
  function notRead() {
    var L = D.notRead, ul = $("paper"); ul.textContent = "";
    L.forEach(function (r) { ul.appendChild(h("li", null, h("a", { href: r[4], target: "_blank", rel: "noopener", text: r[1] }), " · " + chamber(r[2]) + ", " + (STATES[r[3]] || r[3]) + " · filed " + MM.day(r[0]) + (r[5] === "paper" ? "" : r[5] === "missing" ? " · file not found on the site" : " · typed, but its table could not be read"))); });
    $("paper-sum").textContent = "See the " + plural(L.length, "report", "reports") + " that were not read";
    var c = D.coverage, rows = (c.H.rowsNotRead || 0) + (c.S ? c.S.rowsNotRead || 0 : 0);
    $("m-counts").textContent = "Reports read: House " + MM.num(c.H.read, 0) + " of " + MM.num(c.H.filings, 0) + ", Senate " + MM.num(c.S ? c.S.read : 0, 0) + " of " + MM.num(c.S ? c.S.filings : 0, 0) + ". Lines in read reports that lacked a date, type or amount and were skipped: " + MM.num(rows, 0) + ". Trades with a date after the filing date or before 2012 (typing errors on the report): " + MM.num(D.badDates, 0) + ", kept in the lookups but left out of the counts. Trades listed again in a later report and counted once: " + MM.num(D.dupes, 0) + ".";
  }

  MM.load("../data/congress-trades.json", [glance, companies, monthly, lag, members, companyFind, notRead]);
})();
