/* insiders page: reads ../data/insiders.json (and ../data/insiders/<TICKER>.json for one company). Uses MM from tools-shared/kit.js.
   Colors, one meaning each: green = purchases, gray = sales, purple = under a trading plan (Rule 10b5-1), blue = companies. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var BUY = "var(--c-funds)", SELL = "var(--c-rest)", PLAN = "var(--c-foreign)", COS = "var(--c-small)";
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function money(v) {
    if (v == null) return "–";
    var a = Math.abs(v);
    if (a >= 1e9) return "$" + MM.num(v / 1e9, a >= 1e10 ? 0 : 1) + " billion";
    if (a >= 1e6) return "$" + MM.num(v / 1e6, a >= 1e7 ? 0 : 1) + " million";
    if (a >= 1e3) return "$" + MM.num(Math.round(v / 1e3), 0) + ",000";
    return "$" + MM.num(v, 0);
  }
  function moneyShort(v) { var a = Math.abs(v); return a >= 1e9 ? "$" + MM.num(v / 1e9, 1) + "B" : a >= 1e6 ? "$" + MM.num(v / 1e6, a >= 1e8 ? 0 : 1) + "M" : a >= 1e3 ? "$" + MM.num(v / 1e3, 0) + "K" : "$" + MM.num(v, 0); }
  function plural(n, one, many) { return MM.num(n, 0) + " " + (n === 1 ? one : many); }
  function monthLong(m) { var p = m.split("-"); return MONTHS[+p[1] - 1] + " " + p[0]; }
  function between(a, b) { return a === b ? "on " + MM.day(a) : "between " + MM.day(a) + " and " + MM.day(b); }
  function span(a, b) { return a === b ? MM.day(a) : a.slice(0, 4) === b.slice(0, 4) ? MM.dayShort(a) + " to " + MM.day(b) : MM.day(a) + " to " + MM.day(b); }
  function days(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1; }
  /* ALL-CAPS names and titles from filings into normal capitalization; the order stays as filed */
  var KEEP = { LLC: 1, "L.L.C.": 1, LP: 1, "L.P.": 1, LLP: 1, II: 1, III: 1, IV: 1, AB: 1, AG: 1, SA: 1, NV: 1, PLC: 1, CEO: 1, CFO: 1, COO: 1, CTO: 1, EVP: 1, SVP: 1, VP: 1, "U/A": 1, "MS&AD": 1, US: 1 };
  function nice(n) {
    if (!n || n !== n.toUpperCase() || !/[A-Z]{3}/.test(n) || CORP.test(n)) return n;   // company and fund names stay as filed
    return n.split(" ").map(function (w) { return KEEP[w.replace(/,$/, "")] ? w : w.toLowerCase().replace(/(^|[\-'.(\/])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); }); }).join(" ");
  }
  var CORP = /\b(INC|CORP|CORPORATION|LLC|L\.L\.C|LP|L\.P|LTD|TRUST|CO|COMPANY|HOLDINGS?|FUNDS?|PARTNERS|FOUNDATION|CAPITAL|MANAGEMENT|INVESTMENTS?|GROUP|AB|AG|SA|NV|PLC|BANK|INSURANCE)\b/;
  function also(a) { return a ? "also reported by " + a.split("; ").map(nice).join(", ") : ""; }
  function jointly(jw) { return jw ? "filed jointly with " + jw.split("; ").map(nice).join(", ") : ""; }
  function edgar(acc, cik) { return "https://www.sec.gov/Archives/edgar/data/" + (cik || "") + "/" + acc.replace(/-/g, "") + "/"; }
  var D, CO = {}, GROUPS = [];

  function glance(d) {
    D = d; var T = D.totals;
    D.companies.forEach(function (c) { CO[c[0]] = c; (c[9] || []).forEach(function (x) { CO[x] = c; }); });
    GROUPS = D.clusters.filter(function (c) { return c.to >= D.since; });
    $("g-buy").textContent = MM.num(T.people, 0);
    $("g-buy-say").textContent = "insiders bought shares of their own S&P 500 company, at " + plural(T.coBought, "company", "companies") + ", in trades dated " + MM.day(D.since) + " to " + MM.day(D.asOf) + ". Of the " + money(T.vb) + " they paid, " + money(T.vbOD) + " came from officers and directors and " + money(T.vb - T.vbOD) + " from owners of more than 10%.";
    $("g-buy-delta").textContent = MM.num(T.peopleSold, 0) + " insiders sold over the same months. Selling is the usual case: officers are paid largely in stock.";
    var cos = {}; GROUPS.forEach(function (c) { cos[c.t] = 1; }); var nc = Object.keys(cos).length;
    $("g-clu").textContent = MM.num(nc, 0);
    $("g-clu-say").textContent = (nc === 1 ? "company" : "companies") + " had three or more different insiders buy within 90 days of each other in the last 12 months" + (GROUPS.length !== nc ? " (" + GROUPS.length + " such stretches in all, since some companies had more than one)." : ".");
    var pp = T.vs ? 100 * T.vsPlan / T.vs : 0;
    $("g-plan").textContent = MM.pct(pp, 0);
    $("g-plan-say").textContent = "at most, of the " + money(T.vs) + " insiders sold was marked as sold under a trading plan set up in advance. " + money(T.vsOD) + " of the sales were by officers and directors, the rest by 10% owners.";
    var st = $("stamp"); st.textContent = "";
    [["Filings through ", MM.day(D.asOf)], ["Trades since ", MM.day(D.since)], ["Monthly history from ", MM.month(Object.keys(D.monthly)[0] + "-01")]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: several insiders buying at once ---- */
  function clusters() {
    var C = GROUPS, list = $("clu"), all = false;
    function draw() {
      list.textContent = "";
      C.slice(0, all ? C.length : 8).forEach(function (c) {
        var li = h("li", { cls: "in-clu" });
        li.appendChild(h("div", { cls: "in-cluh" }, h("span", { cls: "nm", text: c.n }), h("em", { text: c.t })));
        if (c.oneDay) li.appendChild(h("span", { cls: "in-flag", text: "All bought on one day" }));
        var n = days(c.from, c.to), when = c.oneDay ? "on " + MM.day(c.from) : n <= 90 ? between(c.from, c.to) + ", within " + n + " days" : "in overlapping 90-day stretches " + between(c.from, c.to);
        li.appendChild(h("p", { cls: "in-meta", text: plural(c.people, "insider", "insiders") + " bought " + when + ", " + money(c.v) + " in all." }));
        var ul = h("ul", { cls: "in-who" });
        c.who.forEach(function (w) {
          var sub = [nice(w[1]), jointly(w[3]), also(w[6]), w[4] ? "under a trading plan" : ""].filter(Boolean).join(" · ");
          ul.appendChild(h("li", null, h("span", { cls: "p", text: nice(w[0]) }), h("span", { cls: "r", text: sub }), h("b", { text: w[5] && !w[2] ? "price not given" : money(w[2]) })));
        });
        if (c.people > c.who.length) ul.appendChild(h("li", { cls: "in-more", text: "and " + plural(c.people - c.who.length, "other", "others") }));
        li.appendChild(ul);
        var b = h("button", { type: "button", cls: "btn in-see", text: "See every trade at " + c.t }); b.addEventListener("click", function () { pick(c.t, true); });
        li.appendChild(b);
        list.appendChild(li);
      });
      if (!C.length) list.appendChild(h("li", { cls: "in-none", text: "No company had three or more insiders buy within 90 days in this period." }));
      $("clu-all").hidden = C.length <= 8; $("clu-all").textContent = all ? "Show the first 8" : "Show all " + C.length;
    }
    $("clu-all").addEventListener("click", function () { all = !all; draw(); });
    draw();
    var cos = {}, sec = {}; C.forEach(function (c) { if (!cos[c.t]) { cos[c.t] = 1; sec[c.sec] = (sec[c.sec] || 0) + 1; } });
    var nc = Object.keys(cos).length, one = C.filter(function (c) { return c.oneDay; }).length;
    var top = Object.keys(sec).sort(function (a, b) { return sec[b] - sec[a]; })[0], most = C.filter(function (c) { return !c.oneDay; }).sort(function (a, b) { return b.people - a.people || b.v - a.v; })[0];
    $("clu-read").textContent = C.length ? nc + " of the " + D.totals.companies + " companies had such a group." + (most ? " The largest was at " + most.n + ", where " + most.people + " insiders bought " + between(most.from, most.to) + "." : "") + (top && sec[top] > 1 ? " " + top + " had the most companies with a group: " + sec[top] + "." : "") + (one ? " " + plural(one, "group", "groups") + " bought all on one day; they are listed last." : "") : "";
    var tb = $("clu-tbl"); tb.textContent = "";
    C.forEach(function (c) { tb.appendChild(h("tr", null, h("td", { text: c.n + " (" + c.t + ")" }), h("td", { text: span(c.from, c.to) + (c.oneDay ? " (one day)" : "") }), h("td", { cls: "n", text: String(c.people) }), h("td", { cls: "n", text: money(c.v) }))); });
  }

  /* ---- Q2: largest buyers ---- */
  function largest() {
    var mode = "all";
    function when(r) { return r[8] === 1 ? (r[7] === r[0] ? "on " + MM.day(r[0]) : "from " + MM.day(r[7]) + " to " + MM.day(r[0])) : "in " + r[8] + " filings from " + MM.day(r[7]) + " to " + MM.day(r[0]); }
    function dollars(r) { return r[13] && !r[6] ? "not given" : (r[12] ? "about " : "") + moneyShort(r[6]) + (r[13] ? "+" : ""); }
    function draw() {
      var L = D.largest.filter(function (r) { return mode === "all" || r[14]; }), box = $("big"), max = L[0] ? L[0][6] : 1;
      box.textContent = "";
      L.slice(0, 15).forEach(function (r, i) {
        var row = h("div", { cls: "sm-row", tabindex: 0 });
        row.appendChild(h("span", { cls: "rk", text: String(i + 1) }));
        var nm = h("span", { cls: "nm", text: nice(r[3]) });
        nm.appendChild(h("em", { text: [nice(r[4]), r[2] + " (" + r[1] + ")", jointly(r[10]), also(r[15]), r[11] ? "under a trading plan" : ""].filter(Boolean).join(" · ") }));
        row.appendChild(nm);
        row.appendChild(h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (100 * r[6] / max).toFixed(1) + "%;background:" + BUY }), h("b", { text: dollars(r) })));
        MM.tipOn(row, function () { return MM.tipBox(nice(r[3]) + ", " + nice(r[4]), "Bought " + MM.num(r[5], 0) + " shares of " + r[2] + " for " + (r[13] ? "at least " : r[12] ? "about " : "") + money(r[6]) + ", " + when(r) + ".", r[10] || r[15] ? "This purchase was " + [jointly(r[10]), also(r[15])].filter(Boolean).join(" and ") + "." : null, r[11] ? "The filing says at least one purchase ran under a trading plan." : null); });
        box.appendChild(h("li", null, row));
      });
      $("big-mode").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-m") === mode ? "true" : "false"); });
    }
    $("big-mode").querySelectorAll("button").forEach(function (b) { b.addEventListener("click", function () { mode = b.getAttribute("data-m"); draw(); }); });
    draw();
    var L = D.largest, tb = $("big-tbl"); tb.textContent = "";
    L.forEach(function (r) { tb.appendChild(h("tr", null, h("td", { text: nice(r[3]) + (r[10] || r[15] ? " (" + [jointly(r[10]), also(r[15])].filter(Boolean).join("; ") + ")" : "") }), h("td", { text: nice(r[4]) + (r[11] ? ", trading plan" : "") }), h("td", { text: r[2] + " (" + r[1] + ")" }), h("td", { text: span(r[7], r[0]) }), h("td", { cls: "n", text: String(r[8]) }), h("td", { cls: "n", text: dollars(r) }))); });
    var top = L.slice(0, 15), own = top.filter(function (r) { return !r[14]; }).length, ins = L.filter(function (r) { return r[14]; })[0];
    $("big-cap").textContent = "Each bar adds up one buyer’s purchases at one company, trade dates from " + MM.day(D.since) + " to " + MM.day(D.asOf) + ".";
    $("big-read").textContent = L.length ? nice(L[0][3]) + " (" + nice(L[0][4]) + (L[0][10] ? ", " + jointly(L[0][10]) : "") + ") bought the most: " + money(L[0][6]) + " of " + L[0][2] + " " + when(L[0]) + ". " + (own ? own + " of the top 15 are owners of more than 10% who are not officers or directors, often investment firms, trusts or families." : "") + (ins && !L[0][14] ? " Among officers and directors, the largest buyer was " + nice(ins[3]) + " (" + nice(ins[4]) + ") at " + ins[2] + ", " + money(ins[6]) + "." : "") : "";
  }

  /* stacked monthly bars: series = [{name, color, v}], drawn bottom up */
  function bars(box, o) {
    function draw() {
      var n = o.x.length, w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 250 : 320, mL = 46, mR = 10, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var tot = o.x.map(function (_, i) { return o.series.reduce(function (a, q) { return a + q.v[i]; }, 0); }), T = MM.ticks(0, Math.max.apply(null, tot), small ? 4 : 5), hi = T[T.length - 1];
      if (hi < Math.max.apply(null, tot)) { hi += T[1] - T[0]; T.push(hi); }
      var bw = pw / n, Y = function (v) { return mT + ph * (1 - v / hi); };
      box.textContent = ""; var svg = MM.s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(MM.s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = MM.s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.num(v, 0); svg.appendChild(t); });
      o.x.forEach(function (m, i) {
        var base = 0, g = MM.s("g", { "class": "in-bar" });
        o.series.forEach(function (q) { var v = q.v[i]; g.appendChild(MM.s("rect", { x: (mL + i * bw + bw * 0.12).toFixed(1), width: (bw * 0.76).toFixed(1), y: Y(base + v).toFixed(1), height: Math.max(0, Y(base) - Y(base + v)).toFixed(1), style: "fill:" + q.color })); base += v; });
        var hit = MM.s("rect", { x: mL + i * bw, width: bw, y: mT, height: ph, fill: "transparent" }); g.appendChild(hit); svg.appendChild(g);
        if (i > 0 && m.slice(0, 4) !== o.x[i - 1].slice(0, 4)) { var t = MM.s("text", { x: mL + i * bw, y: ht - 6, "text-anchor": "middle" }); t.textContent = m.slice(0, 4); svg.appendChild(t); }
        hit.addEventListener("pointermove", function (e) { MM.showTip(MM.tipRows(monthLong(m), o.series.slice().reverse().map(function (q) { return [q.color, q.name, MM.num(q.v[i], 0)]; }).concat([["transparent", "All who sold", MM.num(tot[i], 0)]])), e.clientX, e.clientY); });
        hit.addEventListener("pointerleave", MM.hideTip);
      });
    }
    draw();
    if (window.ResizeObserver && !box._inObs) { var lw = box.clientWidth; box._inObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }); box._inObs.observe(box); }
  }

  /* ---- Q3: month by month ---- */
  function monthly() {
    var keys = Object.keys(D.monthly).sort().filter(function (m) { return m < D.asOf.slice(0, 7); });
    var M = keys.map(function (m) { return D.monthly[m]; }), x = keys.map(function (m) { return m + "-01"; }), last = keys[keys.length - 1];
    $("sells-cap").textContent = "Each person counts once per company per month, however many trades they made. " + monthLong(keys[0]) + " to " + monthLong(last) + "; " + monthLong(D.asOf.slice(0, 7)) + " is left out until the month is complete.";
    bars($("sells"), { x: keys, aria: "Insiders who sold each month, split by whether every sale was under a trading plan. The table below has every month.",
      series: [{ name: "At least one sale not under a plan", color: SELL, v: M.map(function (r) { return r[1] - r[2]; }) }, { name: "Every sale under a plan", color: PLAN, v: M.map(function (r) { return r[2]; }) }] });
    MM.key($("sells-key"), [[PLAN, "Sellers whose every sale that month was under a trading plan"], [SELL, "Sellers with at least one sale not under a plan"]]);
    var xt = function (lab, i) { return i > 0 && lab.slice(0, 4) !== x[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; };
    MM.line($("buys"), { x: x, series: [{ name: "Insiders", color: BUY, v: M.map(function (r) { return r[0]; }) }, { name: "Companies", color: COS, v: M.map(function (r) { return r[6]; }) }],
      pad: 0, mR: 150, fmt: function (v) { return MM.num(v, 0); }, xTick: xt, tipTitle: function (lab) { return monthLong(lab.slice(0, 7)); },
      aria: "Number of S&P 500 insiders who bought, and number of companies with at least one buyer, each month." });
    MM.key($("buys-key"), [[BUY, "Insiders who bought", 1], [COS, "Companies with at least one buyer", 1]]);
    var tb = $("mon-tbl"); tb.textContent = "";
    keys.slice().reverse().forEach(function (m) { var r = D.monthly[m]; tb.appendChild(h("tr", null, h("td", { text: monthLong(m) }), h("td", { cls: "n", text: MM.num(r[0], 0) }), h("td", { cls: "n", text: moneyShort(r[3]) }), h("td", { cls: "n", text: MM.num(r[1], 0) }), h("td", { cls: "n", text: MM.num(r[2], 0) }), h("td", { cls: "n", text: moneyShort(r[4]) }), h("td", { cls: "n", text: r[4] ? MM.pct(100 * r[5] / r[4], 0) : "–" }))); });
    var sb = 0, ss = 0; M.forEach(function (r) { sb += r[0]; ss += r[1]; });
    var hiB = keys[0], loB = keys[0]; keys.forEach(function (m) { if (D.monthly[m][0] > D.monthly[hiB][0]) hiB = m; if (D.monthly[m][0] < D.monthly[loB][0]) loB = m; });
    var lr = D.monthly[last];
    $("mon-read").textContent = "Over these " + keys.length + " months, for every insider who bought in a month, about " + MM.num(ss / Math.max(1, sb), 0) + " sold. In " + monthLong(last) + ", " + MM.num(lr[1], 0) + " sold, " + MM.num(lr[2], 0) + " of them only under a trading plan, and " + MM.num(lr[0], 0) + " bought.";
    $("buys-read").textContent = "Buying peaked in " + monthLong(hiB) + ", with " + MM.num(D.monthly[hiB][0], 0) + " insiders at " + MM.num(D.monthly[hiB][6], 0) + " companies, and was lowest in " + monthLong(loB) + ", with " + MM.num(D.monthly[loB][0], 0) + ".";
  }

  /* ---- Q4: one company ---- */
  var cur = null;
  function finder() {
    var inp = $("find"), sug = $("sug");
    function match(q) {
      q = q.trim().toLowerCase(); if (!q) return [];
      var rank = function (c) { var t = c[0].toLowerCase(), n = c[1].toLowerCase(); return t === q ? 0 : t.indexOf(q) === 0 ? 1 : n.indexOf(q) === 0 ? 2 : n.indexOf(q) >= 0 ? 3 : 9; };
      return D.companies.filter(function (c) { return rank(c) < 9; }).sort(function (a, b) { return rank(a) - rank(b) || (a[0] < b[0] ? -1 : 1); }).slice(0, 8);
    }
    function show() {
      var m = match(inp.value); sug.textContent = "";
      m.forEach(function (c) { var b = h("button", { type: "button" }, h("b", { text: c[0] }), " " + c[1]); b.addEventListener("click", function () { inp.value = ""; sug.textContent = ""; pick(c[0]); }); sug.appendChild(h("li", null, b)); });
      if (inp.value.trim() && !m.length) sug.appendChild(h("li", { cls: "in-none", text: "No S&P 500 company matches that." }));
    }
    inp.addEventListener("input", show);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { var m = match(inp.value); if (m[0]) { inp.value = ""; sug.textContent = ""; pick(m[0][0]); } else show(); } });
    pick(GROUPS[0] ? GROUPS[0].t : D.largest[0] ? D.largest[0][1] : D.companies[0][0]);
    var oneDay = {}; GROUPS.forEach(function (g) { if (g.oneDay) oneDay[g.t] = 1; }); GROUPS.forEach(function (g) { if (!g.oneDay) delete oneDay[g.t]; });
    var R = D.companies.filter(function (c) { return c[3] > 0; }).sort(function (a, b) { return (oneDay[a[0]] || 0) - (oneDay[b[0]] || 0) || b[3] - a[3] || b[5] - a[5]; }).slice(0, 10), box = $("most"); box.textContent = "";
    R.forEach(function (c) { var b = h("button", { type: "button", cls: "in-chip" }, c[0], h("small", { text: " " + c[3] + " " + (c[3] === 1 ? "buyer" : "buyers") })); b.addEventListener("click", function () { pick(c[0]); }); box.appendChild(b); });
  }
  function pick(t, scroll) {
    var c = CO[t]; if (!c) return; cur = c[0];
    if (scroll) $("lookup").scrollIntoView({ behavior: "smooth", block: "start" });
    $("co-h").textContent = c[1] + " (" + c[0] + ")";
    var b = c[3] ? plural(c[3], "insider", "insiders") + " bought (" + money(c[5]) + ")" : "No insider bought", s_ = c[4] ? plural(c[4], "insider", "insiders") + " sold (" + money(c[6]) + (c[7] ? ", up to " + c[7] + "% of it under a trading plan" : "") + ")" : "no insider sold";
    $("co-sum").textContent = (c[3] || c[4] ? b + "; " + s_ + "." : "No insider bought or sold.") + " Trades dated " + MM.day(D.since) + " to " + MM.day(D.asOf) + "." + (c[2] ? " Sector: " + c[2] + "." : "");
    var tb = $("co-tbl"), head = $("co-head"); tb.textContent = ""; head.hidden = false; tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "in-none", text: "Loading…" })));
    fetch("../data/insiders/" + encodeURIComponent(c[0]) + ".json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (F) {
      if (cur !== c[0]) return;
      tb.textContent = "";
      F.trades.slice(0, 60).forEach(function (r) {
        var pl = r[6], kind = (r[1] === "P" ? "Bought" : "Sold") + (pl ? ", plan" : "");
        var tag = h("span", { cls: "in-tag " + (pl ? "p" : r[1] === "P" ? "b" : "s"), text: kind });
        var a = h("a", { href: edgar(r[8], F.cik), target: "_blank", rel: "noopener", text: span(r[10] || r[0], r[0]), title: "Open the filing on SEC EDGAR" });
        var who = h("td", { text: nice(r[2]) }), note = [jointly(r[15]), also(r[19])].filter(Boolean).join("; "); if (note) who.appendChild(h("small", { cls: "in-jw", text: note }));
        tb.appendChild(h("tr", null, h("td", null, a), who, h("td", { text: nice(r[3]) }), h("td", null, tag), h("td", { cls: "n", text: MM.num(r[4], 0) }), h("td", { cls: "n", text: r[11] ? "not given" : (r[16] ? "about " : "") + money(r[5]) })));
      });
      head.hidden = !F.trades.length;
      if (!F.trades.length) tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "in-none", text: "No purchases or sales reported in these 12 months." })));
      $("co-more").textContent = F.trades.length > 60 ? "Showing the latest 60 of " + F.trades.length + " trades." : "";
    }).catch(function (e) { tb.textContent = ""; head.hidden = true; tb.appendChild(h("tr", null, h("td", { colspan: 6, cls: "in-none", text: "This company’s trades could not be loaded just now." }))); if (window.console) console.error(e); });
  }

  MM.load("../data/insiders.json", [glance, clusters, largest, monthly, finder]);
})();
