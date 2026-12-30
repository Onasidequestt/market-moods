/* after-earnings page: reads ../data/after-earnings.json and draws everything. Uses MM from tools-shared/kit.js.
   Event row: [yyyymmdd of the first reaction day, "b" before the open | "a" after the close, jump, first day,
   stock after 1/5/20/60 days, SPY after 1/5/20/60 days], basis points, null = window still open. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var KS = [1, 5, 20, 60], KNAME = { 1: "next day", 5: "next week (5 trading days)", 20: "next month (20 trading days)", 60: "next 3 months (60 trading days)" };
  var UP = "var(--up)", DOWN = "var(--down)";
  var GROUPS = [[null, -1000, "Dropped 10% or more"], [-1000, -500, "Dropped 5% to 10%"], [-500, -200, "Dropped 2% to 5%"], [-200, 200, "Moved less than 2%"],
                [200, 500, "Rose 2% to 5%"], [500, 1000, "Rose 5% to 10%"], [1000, null, "Rose 10% or more"]];
  var FEW = 50, ALL = [], D;

  function back(d, n) { var t = new Date(d + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - n); return t.toISOString().slice(0, 10); }
  /* the one wording used everywhere: "Reported Nov 4 after the close · first open Nov 5" */
  function relText(e, yr) {
    var f = yr ? MM.day : MM.dayShort;
    if (e.how === "w") return "Reported Saturday " + f(e.rel) + " · first open " + f(e.d);
    if (e.how === "d") return "Results out by the open on " + f(e.d);
    return "Reported " + f(e.rel) + " " + when(e) + (e.rel === e.d ? ", first open that morning" : " · first open " + f(e.d));
  }
  function iso(n) { n = String(n); return n.slice(0, 4) + "-" + n.slice(4, 6) + "-" + n.slice(6, 8); }
  function pc(bp) { return bp / 100; }
  function sg(bp, dec) { return MM.signed(bp / 100, dec == null ? 1 : dec); }
  function med(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function mean(a) { return a.length ? a.reduce(function (t, x) { return t + x; }, 0) / a.length : null; }
  function when(e) { return e.tm === "b" ? "before the open" : "after the close"; }
  function opening(e) { return e.tm === "b" ? "Same morning" : "Next morning"; }
  function adj(e, k) { var i = KS.indexOf(k); return e.s[i] == null || e.m[i] == null ? null : e.s[i] - e.m[i]; }
  function rest(e) { return Math.round(10000 * ((1 + e.d1 / 10000) / (1 + e.j / 10000) - 1)); }
  function inGroup(g, j) { return (g[0] == null || j >= g[0]) && (g[1] == null || j < g[1]); }
  function cls(bp) { return bp > 0 ? "ae-pos" : bp < 0 ? "ae-neg" : ""; }
  function base(k, dir) { var v = ALL.map(function (e) { return adj(e, k); }).filter(function (x) { return x != null; }); return { n: v.length, share: 100 * v.filter(function (x) { return x * dir > 0; }).length / v.length, med: med(v) }; }
  /* p, b in percent; n = reports behind p. A gap under two standard errors is called chance. */
  function vs(p, b, n) { var d = p - b, se = 100 * Math.sqrt(b / 100 * (1 - b / 100) / n); return Math.abs(d) < 2 * se ? "about the same; a difference this small can be chance" : MM.num(Math.abs(d), 0) + " points " + (d > 0 ? "more" : "less") + " often than for all reports"; }
  function latest(e) { for (var i = 3; i >= 0; i--) if (adj(e, KS[i]) != null) return [KS[i], adj(e, KS[i])]; return null; }

  function prep(data) {
    D = data; ALL = [];
    Object.keys(D.co).forEach(function (t) {
      var c = D.co[t];
      c[2].forEach(function (r) { ALL.push({ t: t, n: c[0], sec: D.sectors[c[1]], d: iso(r[0]), rel: back(iso(r[0]), r[12] || 0), tm: r[1], j: r[2], d1: r[3], s: r.slice(4, 8), m: r.slice(8, 12), how: r[13] }); });
    });
  }

  function glance() {
    var abs = ALL.map(function (e) { return Math.abs(e.j); }), m = med(abs);
    $("g-size").textContent = MM.pct(pc(m), 1);
    $("g-size-say").textContent = "Half of the " + MM.num(ALL.length, 0) + " reports since " + MM.month(D.from_) + " moved the stock at least this far, up or down, between the last close before the report and the first opening price after it.";
    $("g-size-delta").textContent = "On an ordinary night the S&P 500 fund SPY moved about " + MM.pct(pc(D.spyNight), 2) + " over the same years.";
    var big = ALL.filter(function (e) { return Math.abs(e.j) >= 500 && adj(e, 20) != null; }), kept = big.filter(function (e) { return e.j * adj(e, 20) > 0; }).length;
    var bu = base(20, 1), bd = base(20, -1), expect = big.reduce(function (t, e) { return t + (e.j > 0 ? bu.share : bd.share); }, 0) / big.length, kp = 100 * kept / big.length;
    $("g-cont-lab").textContent = "Did big jumps keep going?";
    $("g-cont").textContent = MM.pct(kp, 0);
    $("g-cont-say").textContent = "of " + MM.num(big.length, 0) + " jumps of 5% or more went on the same way, against the market, in the 20 trading days after the first day. Among all reports, " + MM.pct(expect, 0) + " moved that way too: " + vs(kp, expect, big.length) + ".";
    var rec = recentList(), top = rec[0];
    $("g-top").textContent = sg(top.j, 1); $("g-top").className = "sm-num " + cls(top.j);
    $("g-top-say").textContent = top.n + " (" + top.t + "). " + relText(top, true) + ".";
    var st = $("stamp"); st.textContent = "";
    [["Reports ", MM.num(ALL.length, 0)], ["Companies ", MM.num(Object.keys(D.co).length, 0)], ["Prices through ", MM.day(D.to_)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: histogram and sectors ---- */
  function hist() {
    var lo = -15, hi = 15, bins = [];
    for (var b = lo - 1; b <= hi; b++) bins.push({ a: b, n: 0 });   /* bins[0] = below lo, last = hi and above */
    ALL.forEach(function (e) { var v = e.j / 100, i = v < lo ? 0 : v >= hi ? bins.length - 1 : Math.floor(v) - lo + 1; bins[i].n++; });
    function lab(i) { return i === 0 ? "Down " + -lo + "% or more" : i === bins.length - 1 ? "Up " + hi + "% or more" : bins[i].a < 0 ? "Down " + -(bins[i].a + 1) + "% to " + -bins[i].a + "%" : "Up " + bins[i].a + "% to " + (bins[i].a + 1) + "%"; }
    var box = $("hist");
    function draw() {
      var w = Math.max(300, box.clientWidth), ht = w < 560 ? 220 : 280, mL = 46, mR = 6, mT = 10, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var max = Math.max.apply(null, bins.map(function (x) { return x.n; })), T = MM.ticks(0, max, 4), top = T[T.length - 1] < max ? T[T.length - 1] + (T[1] - T[0]) : T[T.length - 1];
      if (T[T.length - 1] < top) T.push(top);
      var Y = function (v) { return mT + ph * (1 - v / top); }, bw = pw / bins.length;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Number of reports by the size of the jump at the open, in steps of one percent. The table below has the counts." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.num(v, 0); svg.appendChild(t); });
      bins.forEach(function (x, i) {
        var up = i === bins.length - 1 || (i > 0 && x.a >= 0), r = s("rect", { x: (mL + bw * i + bw * 0.1).toFixed(1), width: (bw * 0.8).toFixed(1), y: Y(x.n).toFixed(1), height: Math.max(0.5, Y(0) - Y(x.n)).toFixed(1), rx: 1.5, "class": "b " + (up ? "ae-up" : "ae-down"), tabindex: 0, role: "img", "aria-label": lab(i) + ": " + x.n + " reports" });
        MM.tipOn(r, function () { return MM.tipBox(lab(i), MM.num(x.n, 0) + " reports, " + MM.pct(100 * x.n / ALL.length, 1) + " of all."); });
        svg.appendChild(r);
        var a = i === 0 ? lo : i === bins.length - 1 ? hi : x.a;
        if ((i > 1 && i < bins.length - 2 && x.a % 5 === 0) || i === 0 || i === bins.length - 1) {
          var tx = i === 0 ? "≤" + MM.signed(lo, 0) : i === bins.length - 1 ? "≥" + MM.signed(hi, 0) : MM.signed(a, 0).replace("+0%", "0%");
          if (w < 560 && i > 0 && i < bins.length - 1 && x.a !== 0) return;
          var t = s("text", { x: (mL + bw * i + (i === 0 || i === bins.length - 1 ? bw / 2 : 0)).toFixed(1), y: ht - 6, "text-anchor": i === 0 ? "start" : i === bins.length - 1 ? "end" : "middle" });
          if (i === 0) t.setAttribute("x", mL); if (i === bins.length - 1) t.setAttribute("x", mL + pw);
          t.textContent = tx; svg.appendChild(t);
        }
      });
    }
    draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); }
    $("hist-cap").textContent = "All " + MM.num(ALL.length, 0) + " reports since " + MM.month(D.from_) + ", counted in steps of one percent. Point at a bar, or tap it, for its count.";
    var tb = $("hist-tbl"); tb.textContent = "";
    bins.forEach(function (x, i) { tb.appendChild(h("tr", null, h("td", { text: lab(i) }), h("td", { cls: "n", text: MM.num(x.n, 0) }), h("td", { cls: "n", text: MM.pct(100 * x.n / ALL.length, 1) }))); });
    var n5 = ALL.filter(function (e) { return Math.abs(e.j) >= 500; }).length, n10 = ALL.filter(function (e) { return Math.abs(e.j) >= 1000; }).length, up = ALL.filter(function (e) { return e.j > 0; }).length;
    var bm = med(ALL.filter(function (e) { return e.tm === "b"; }).map(function (e) { return Math.abs(e.j); })), am = med(ALL.filter(function (e) { return e.tm === "a"; }).map(function (e) { return Math.abs(e.j); }));
    $("hist-read").textContent = MM.pct(100 * n5 / ALL.length, 0) + " of reports moved the stock 5% or more at the open, and " + MM.pct(100 * n10 / ALL.length, 0) + " moved it 10% or more. " + MM.pct(100 * up / ALL.length, 0) + " opened higher. Reports released after the close brought a typical jump of " + MM.pct(pc(am), 1) + "; those released before the open, " + MM.pct(pc(bm), 1) + ".";
  }

  function sectors() {
    var rows = D.sectors.map(function (name) {
      var ev = ALL.filter(function (e) { return e.sec === name; }), a = ev.map(function (e) { return Math.abs(e.j); });
      return { name: name, n: ev.length, m: med(a), up: ev.filter(function (e) { return e.j > 0; }).length, ten: a.filter(function (x) { return x >= 1000; }).length };
    }).filter(function (r) { return r.n; }).sort(function (a, b) { return b.m - a.m; });
    var max = rows[0].m, ul = $("sec-rows"), tb = $("sec-tbl"); ul.textContent = ""; tb.textContent = "";
    rows.forEach(function (r) {
      var li = h("li"), row = h("div", { cls: "sm-row" }), bar = h("span", { cls: "sm-bar" });
      bar.appendChild(h("i", { style: "width:" + (88 * r.m / max).toFixed(1) + "%" })); bar.appendChild(h("b", { text: MM.pct(pc(r.m), 1) }));
      row.appendChild(h("span", { cls: "nm", text: r.name })); row.appendChild(bar); row.appendChild(h("span", { cls: "ct", text: MM.num(r.n, 0) + " reports" }));
      li.appendChild(row); ul.appendChild(li);
      tb.appendChild(h("tr", null, h("td", { text: r.name }), h("td", { cls: "n", text: MM.num(r.n, 0) }), h("td", { cls: "n", text: MM.pct(pc(r.m), 1) }), h("td", { cls: "n", text: MM.pct(100 * r.up / r.n, 0) }), h("td", { cls: "n", text: MM.pct(100 * r.ten / r.n, 0) })));
    });
    var a = rows[0], z = rows[rows.length - 1];
    $("sec-read").textContent = a.name + " had the largest typical jump, " + MM.pct(pc(a.m), 1) + ", about " + (a.m / z.m).toFixed(1) + " times that of " + z.name + " at " + MM.pct(pc(z.m), 1) + ".";
  }

  /* ---- Q2: what came next ---- */
  function after() {
    var k = 20, btns = $("hz").querySelectorAll("button");
    function draw() {
      var stats = GROUPS.map(function (g) {
        var ev = ALL.filter(function (e) { return inGroup(g, e.j) && adj(e, k) != null; }), v = ev.map(function (e) { return adj(e, k); });
        var dir = g[0] != null && g[0] >= 200 ? 1 : g[1] != null && g[1] <= -200 ? -1 : 0;
        return { g: g, n: ev.length, med: med(v), mean: mean(v), dir: dir, kept: dir ? ev.filter(function (e) { return adj(e, k) * dir > 0; }).length : null, rest: med(ev.map(rest)), base: dir ? base(k, dir).share : null };
      });
      var span = Math.max.apply(null, stats.map(function (x) { return Math.abs(x.med || 0); })) || 1, ul = $("grp"), tb = $("grp-tbl"); ul.textContent = ""; tb.textContent = "";
      stats.forEach(function (x) {
        var few = x.n < FEW, li = h("li", { tabindex: 0, cls: few ? "few" : "" }), dv = h("span", { cls: "ae-dv" }), l = h("span", { cls: "l" }), r = h("span", { cls: "r" });
        var wpc = (82 * Math.abs(x.med || 0) / span).toFixed(1) + "%", bar = h("i", { cls: x.med >= 0 ? "ae-up" : "ae-down", style: "width:" + wpc }), lab = h("b", { text: x.med == null ? "" : sg(x.med, 1) });
        if (x.med >= 0) { r.appendChild(bar); r.appendChild(lab); } else { l.appendChild(lab); l.appendChild(bar); }
        dv.appendChild(l); dv.appendChild(r);
        var cont = h("span", { cls: "cont", text: x.dir && x.n ? MM.pct(100 * x.kept / x.n, 0) : "–" });
        cont.appendChild(h("small", { text: x.dir ? "all reports: " + MM.pct(x.base, 0) : "no direction" }));
        li.appendChild(h("span", { cls: "nm", text: x.g[2] })); li.appendChild(h("span", { cls: "ct", text: MM.num(x.n, 0) + (x.n === 1 ? " report" : " reports") + (few ? ", few" : "") })); li.appendChild(dv); li.appendChild(cont);
        MM.tipOn(li, function () { return MM.tipBox(x.g[2] + " at the open", MM.num(x.n, 0) + " reports with a full " + KNAME[k] + " after the first day.", x.n ? "Market-adjusted move over the " + KNAME[k] + ": middle value " + sg(x.med, 2) + ", average " + sg(x.mean, 2) + "." : null, x.dir && x.n ? MM.pct(100 * x.kept / x.n, 0) + " went on " + (x.dir > 0 ? "rising" : "falling") + " against the market; among all reports, " + MM.pct(x.base, 0) + " did." : null, few ? "Few reports: one or two stocks can swing this row." : null); });
        ul.appendChild(li);
        tb.appendChild(h("tr", null, h("td", { text: x.g[2] }), h("td", { cls: "n", text: MM.num(x.n, 0) }), h("td", { cls: "n", text: x.n ? sg(x.rest, 2) : "–" }), h("td", { cls: "n", text: x.n ? sg(x.med, 2) : "–" }), h("td", { cls: "n", text: x.n ? sg(x.mean, 2) : "–" }), h("td", { cls: "n", text: x.dir && x.n ? MM.pct(100 * x.kept / x.n, 0) : "–" }), h("td", { cls: "n", text: x.dir ? MM.pct(x.base, 0) : "–" })));
      });
      function pool(dir) {
        var ev = ALL.filter(function (e) { return e.j * dir >= 500 && adj(e, k) != null; });
        return { n: ev.length, kept: 100 * ev.filter(function (e) { return adj(e, k) * dir > 0; }).length / ev.length, base: base(k, dir) };
      }
      var u = pool(1), d = pool(-1), all = base(k, 1);
      function say(p, word, dir) { return "Of the " + MM.num(p.n, 0) + " jumps " + word + " of 5% or more, " + MM.pct(p.kept, 0) + " kept " + (dir > 0 ? "rising" : "falling") + " against the market over the " + KNAME[k] + ", against " + MM.pct(p.base.share, 0) + " of all reports: " + vs(p.kept, p.base.share, p.n) + ". "; }
      $("grp-read").textContent = say(u, "up", 1) + say(d, "down", -1) + "Across all reports, the middle stock moved " + sg(all.med, 1) + " against SPY over the same days. SPY gives the biggest companies the most weight, and in these years the biggest companies rose more than the typical one, so the typical stock tended to trail it.";
    }
    Array.prototype.forEach.call(btns, function (b) { b.addEventListener("click", function () { k = +b.getAttribute("data-k"); Array.prototype.forEach.call(btns, function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); }); draw(); }); });
    draw();
  }

  /* ---- Q3: recent ---- */
  function recentList() {
    var to = new Date(D.to_ + "T12:00:00Z"), cut = new Date(to.getTime() - 90 * 864e5).toISOString().slice(0, 10);
    return ALL.filter(function (e) { return e.d >= cut; }).sort(function (a, b) { return Math.abs(b.j) - Math.abs(a.j); });
  }
  function since(e) { var l = latest(e); return l ? sg(l[1], 1) + " over " + (l[0] === 1 ? "1 trading day" : l[0] + " trading days") + " after the first day" : "too soon to tell"; }
  function recent() {
    var rec = recentList();
    function fill(id, list) {
      var ul = $(id); ul.textContent = "";
      list.slice(0, 8).forEach(function (e) {
        var li = h("li"), nm = h("span", { cls: "nm", text: e.n }); nm.appendChild(h("em", { text: e.t }));
        li.appendChild(nm); li.appendChild(h("span", { cls: "j " + cls(e.j), text: sg(e.j, 1) }));
        li.appendChild(h("span", { cls: "sub", text: relText(e) }));
        li.appendChild(h("span", { cls: "af", text: "since: " + since(e) }));
        ul.appendChild(li);
      });
    }
    fill("top-up", rec.filter(function (e) { return e.j > 0; })); fill("top-down", rec.filter(function (e) { return e.j < 0; }));
    var tb = $("recent-tbl"); tb.textContent = "";
    rec.slice(0, 40).forEach(function (e) { var l = latest(e); tb.appendChild(h("tr", null, h("td", { text: e.n + " (" + e.t + ")" }), h("td", { text: relText(e, true) }), h("td", { cls: "n", text: sg(e.j, 1) }), h("td", { cls: "n", text: sg(e.d1, 1) }), h("td", { cls: "n" + (l ? "" : " ae-na"), text: l ? sg(l[1], 1) + " (" + l[0] + "d)" : "too soon" }))); });
    var big = rec.filter(function (e) { return Math.abs(e.j) >= 1000; }).length;
    $("recent-lede").textContent = "The largest moves at the opening bell among the " + MM.num(rec.length, 0) + " reports of the last 90 days, and what each stock has done against the market since its first trading day closed.";
    $("recent-read").textContent = big + " of these " + MM.num(rec.length, 0) + " recent reports moved the stock 10% or more at the open. “First open” is the first opening bell after the report. “Since” is market-adjusted and starts at that day’s close; it is a record, not a recommendation.";
  }

  /* ---- Q4: one company ---- */
  var ALIAS = { GOOGLE: "GOOGL", ALPHABET: "GOOGL", FACEBOOK: "META", "BERKSHIRE": "BRK-B", "BERKSHIRE HATHAWAY": "BRK-B", COKE: "KO", "COCA COLA": "KO", "COCA-COLA": "KO", WALMART: "WMT", "WAL-MART": "WMT", JPMORGAN: "JPM", "JP MORGAN": "JPM", EXXON: "XOM", GOLDMAN: "GS", "MORGAN STANLEY": "MS", PEPSI: "PEP", "HOME DEPOT": "HD", DISNEY: "DIS", NETFLIX: "NFLX", TESLA: "TSLA", AMAZON: "AMZN", APPLE: "AAPL", MICROSOFT: "MSFT", NVIDIA: "NVDA", BOEING: "BA", CITI: "C", CITIGROUP: "C", SCHWAB: "SCHW" };
  function lookup() {
    var tick = Object.keys(D.co), dl = $("find-list"), input = $("find"), out = $("co");
    tick.forEach(function (t) { dl.appendChild(h("option", { value: t + " — " + D.co[t][0] })); });
    function find(q) {
      q = q.trim().toUpperCase(); if (!q) return null;
      var t = q.split(" — ")[0].trim().replace(".", "-");
      if (ALIAS[t]) t = ALIAS[t];
      if (D.co[t]) return t;
      q = t;
      var by = function (f) { return tick.filter(f)[0]; };
      return by(function (x) { return x.indexOf(q) === 0; }) || by(function (x) { return D.co[x][0].toUpperCase().indexOf(q) === 0; }) || by(function (x) { return D.co[x][0].toUpperCase().indexOf(q) >= 0; }) || null;
    }
    function show(t) {
      out.textContent = "";
      if (!t) { out.appendChild(h("p", { cls: "ae-none", text: "No company in the S&P 500 list matches that. Try a symbol such as MSFT, or part of a name." })); return; }
      var c = D.co[t], ev = ALL.filter(function (e) { return e.t === t; }).slice(-8).reverse(), all = ALL.filter(function (e) { return e.t === t; });
      var mine = med(all.map(function (e) { return Math.abs(e.j); })), secm = med(ALL.filter(function (e) { return e.sec === D.sectors[c[1]]; }).map(function (e) { return Math.abs(e.j); }));
      var hd = h("h4", { text: c[0] }); hd.appendChild(h("em", { text: t })); out.appendChild(hd);
      var nr = all.length + (all.length === 1 ? " report" : " reports");
      out.appendChild(h("p", { cls: "cap", text: D.sectors[c[1]] + ". " + nr + " found since " + MM.month(D.from_) + ". The typical jump was " + MM.pct(pc(mine), 1) + ", against " + MM.pct(pc(secm), 1) + " for its sector. Most often it reported " + (all.filter(function (e) { return e.tm === "a"; }).length * 2 >= all.length ? "after the close." : "before the open.") }));
      if (all.length < 10) out.appendChild(h("p", { cls: "cap", text: "Fewer reports than most: the company may have started trading, been spun off, or moved to a new parent company in these years, or some of its results filings could not be found. Read little into so few." }));
      out.appendChild(h("p", { cls: "cap", text: "The chart runs from oldest on the left to newest on the right; the table lists the newest first." }));
      /* columns: the jump at each of the last reports, oldest on the left */
      var box = h("div", { cls: "sm-chart ae-cols" }); out.appendChild(box);
      var row = ev.slice().reverse();
      (function draw() {
        var w = Math.max(280, out.clientWidth || 600), ht = w < 560 ? 170 : 200, mL = 46, mR = 6, mT = 18, mB = 24, pw = w - mL - mR, ph = ht - mT - mB;
        var lo = Math.min(0, Math.min.apply(null, row.map(function (e) { return e.j; }))) / 100, hi = Math.max(0, Math.max.apply(null, row.map(function (e) { return e.j; }))) / 100;
        var T = MM.ticks(lo, hi, 4), st = T.length > 1 ? T[1] - T[0] : 1; if (T[0] > lo) T.unshift(T[0] - st); if (T[T.length - 1] < hi) T.push(T[T.length - 1] + st); lo = T[0]; hi = T[T.length - 1]; if (hi === lo) hi = lo + 1;
        var Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = pw / Math.max(row.length, 4);
        var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Jump at the open after each of " + c[0] + "’s last " + row.length + " reports. The table below has the numbers." });
        T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": Math.abs(v) < 1e-9 ? "zero" : "grid" })); var tx = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); tx.textContent = MM.signed(v, st < 1 ? 1 : 0); svg.appendChild(tx); });
        row.forEach(function (e, i) {
          var v = e.j / 100, x = mL + bw * i + bw * 0.2, r = s("rect", { x: x.toFixed(1), width: (bw * 0.6).toFixed(1), y: Y(Math.max(0, v)).toFixed(1), height: Math.max(1, Math.abs(Y(v) - Y(0))).toFixed(1), rx: 2, "class": e.j >= 0 ? "ae-up" : "ae-down", tabindex: 0, role: "img", "aria-label": MM.day(e.d) + ": " + sg(e.j, 1) });
          MM.tipOn(r, function () { return MM.tipBox(relText(e, true), "Jump at the open: " + sg(e.j, 1) + ". First day: " + sg(e.d1, 1) + ".", "Since, against the market: " + since(e) + "."); });
          svg.appendChild(r);
          if (w >= 560) { var lb = s("text", { x: (x + bw * 0.3).toFixed(1), y: (v >= 0 ? Y(v) - 5 : Y(v) + 14).toFixed(1), "text-anchor": "middle" }); lb.textContent = sg(e.j, 1); svg.appendChild(lb); }
          var dt = s("text", { x: (x + bw * 0.3).toFixed(1), y: ht - 6, "text-anchor": "middle" }); dt.textContent = MM.month(e.d).replace(" 20", " ’"); if (w >= 560 || (row.length - 1 - i) % 2 === 0) svg.appendChild(dt);
        });
        box.appendChild(svg);
      })();
      var HD = ["Report", "Jump at the first open", "First day", "Next week*", "Next month*", "Next 3 months*"];
      var tbl = h("table", { cls: "sm-tbl ae-ctbl" }), th = h("tr");
      HD.forEach(function (x, i) { th.appendChild(h("th", { cls: i ? "n" : "", text: x })); });
      tbl.appendChild(h("thead", null, th)); var tb = h("tbody"); tbl.appendChild(tb);
      ev.forEach(function (e) {
        var tr = h("tr", null, h("td", { cls: "rp", text: relText(e, true) }), h("td", { cls: "n " + cls(e.j), "data-l": "Jump", text: sg(e.j, 1) }), h("td", { cls: "n", "data-l": HD[2], text: sg(e.d1, 1) }));
        [5, 20, 60].forEach(function (k, i) { var v = adj(e, k); tr.appendChild(h("td", { cls: "n" + (v == null ? " ae-na" : ""), "data-l": HD[3 + i], text: v == null ? "not yet" : sg(v, 1) })); });
        tb.appendChild(tr);
      });
      out.appendChild(h("div", { cls: "sm-scroll" }, tbl));
      out.appendChild(h("p", { cls: "cap", text: "* Market-adjusted: the stock’s move from the first day’s close, minus SPY’s move over the same trading days. The jump and the first day are not market-adjusted. Past reactions say little about the next one." }));
    }
    function go() { var t = find(input.value); if (input.value.trim()) show(t); }
    input.addEventListener("change", go);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    input.addEventListener("input", function () { var t = input.value.split(" — ")[0].trim().toUpperCase(); if (D.co[t] && input.value.indexOf(" — ") > 0) show(t); });
    var picks = $("picks"), first = ["AAPL", "NVDA", "JPM", "WMT", "BRK-B", "TSLA"].filter(function (t) { return D.co[t]; });
    first.forEach(function (t) { var b = h("button", { type: "button", text: t }); b.addEventListener("click", function () { input.value = t + " — " + D.co[t][0]; show(t); }); picks.appendChild(b); });
    show(first[0] || tick[0]);
  }

  function method() {
    var c = D.check;
    $("m-overlap").textContent = "Windows can overlap: two companies that reported in the same week share most of their next month, so the reports are not fully independent of each other, and the true uncertainty is larger than the counts suggest.";
    $("m-rules").textContent = "The filing time is when the 8-K reached the SEC, not always when the news came out: many companies release results first and file later. So: " + MM.num(c.inSession, 0) + " filings made between 9:30am and 3:45pm are counted as released before that morning’s open (the news was out before the close; banks often file around 10am). A filing at 3:45pm or later counts as after the close, unless most of that company’s such filings show the bigger opening gap that same morning, as with Charles Schwab, which files around 4:15pm after a morning release (" + MM.num(c.lateFilers, 0) + " reports). A release made during trading hours would be mis-timed; these are rare. Berkshire Hathaway publishes on a Saturday and files days later, so its reports count from the Saturday. When a company filed more than once within 45 days (early figures, such as Tesla’s quarterly delivery counts, then the full results), one is kept: the one that falls at the same time of year as the company’s other reports, then a plain results filing over one that also announces a deal or a vote, then the last. Results come about a quarter apart, so of two filings under 50 days apart the earlier is dropped unless only it fits the yearly rhythm. " + MM.num(c.dup, 0) + " of " + MM.num(c.filings, 0) + " filings were dropped this way. A few quarters are missing because the company did not tag its results filing as item 2.02." + (c.noprice ? " Another " + MM.num(c.noprice, 0) + " lacked prices." : "") + " Checked against the known dates of " + D.verify.n + " reports by " + D.verify.companies + " well-known companies (banks, retailers, Berkshire Hathaway, technology and energy companies): " + D.verify.ok + " matched." + (D.verify.n > D.verify.ok ? " " + D.verify.note : "");
  }

  MM.load("../data/after-earnings.json", [function (d) { d.from_ = iso(d.from); d.to_ = iso(d.to); prep(d); }, glance, hist, sectors, after, recent, lookup, method]);
})();
