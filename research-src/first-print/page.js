/* first-print page: reads ../data/first-print.json and draws everything. Uses MM from tools-shared/kit.js.
   A row is [period, first, second, third, now]; a blank is null and is never filled in. Jobs and housing starts arrive
   in thousands, GDP growth (three decimals) and the unemployment rate in percent, as fetch.py stores them. Every number
   on the page is one of those values, or simple arithmetic on them that the page names (a difference, a count, a
   median). Arithmetic is done on the stored values; rounding happens only when a number is shown.
   "now" is the newest edition the source has loaded, which can trail the agency. Two sets of rows are kept apart:
   unrev = the source holds nothing later than the period's own first release, so there is no change to speak of yet;
   young = fewer than two later editions. Neither is counted in any total, median or sentence. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var UP = "var(--fp-up)", DN = "var(--fp-dn)", SAME = "var(--fp-same)";
  function sg(v) { return v > 0 ? "+" : v < 0 ? "−" : ""; }
  function trim(x, max) { for (var d = 0; d < max; d++) if (Math.abs(x * Math.pow(10, d) - Math.round(x * Math.pow(10, d))) < 1e-6) break; return MM.num(x, d); }   // as few decimals as the value needs
  function big(k) { var a = Math.abs(k); return a >= 1000 ? trim(a / 1000, 2) + "M" : MM.num(a, 0) + "K"; }
  function pc(v) { return MM.num(v, v !== 0 && Math.abs(v) < 0.05 ? 2 : 1) + "%"; }             // one decimal; two only when one would show a non-zero value as 0.0
  function pts(d) { return d !== 0 && Math.abs(d) < 0.05 ? sg(d) + "under 0.1 pts" : sg(d) + MM.num(d, 1) + " pts"; }

  /* one entry per series: how to say its values. chg = the figure is itself a change, so its sign can flip.
     val = a value, dif = a signed change, num + uw = a size without sign ("55,000" + "jobs"), short = chart labels. */
  var S = {
    jobs: { tab: "Jobs", name: "Monthly job growth", low: "monthly job growth", agency: "Bureau of Labor Statistics", chg: true, per: "month", pers: "months",
      what: "The change in the number of jobs on U.S. payrolls outside farming from one month to the next, after adjusting for the usual seasonal swings. This is the headline number of the monthly jobs report.",
      unit: "Jobs added or lost in the month. On the scale, K means thousand and M means million.",
      val: function (v) { return sg(v) + MM.num(v * 1000, 0); }, axis: function (v) { return v === 0 ? "0" : sg(v) + big(v); }, short: function (v) { return sg(v) + big(v); },
      dif: function (d) { return sg(d) + MM.num(d * 1000, 0); }, num: function (d) { return MM.num(d * 1000, 0); }, uw: "jobs" },
    gdp: { tab: "GDP growth", name: "Quarterly GDP growth", low: "quarterly GDP growth", agency: "Bureau of Economic Analysis", chg: true, per: "quarter", pers: "quarters",
      what: "How fast the U.S. economy’s total output grew or shrank in a quarter (three months), after taking out inflation. It is stated as an annual rate: the growth a full year would show if every quarter matched this one. GDP means gross domestic product. Q1 is January through March, Q2 April through June, and so on.",
      unit: "Percent, at an annual rate, shown to one decimal. Changes are worked out before rounding.",
      val: function (v) { return sg(v) + pc(v); }, axis: function (v) { return v === 0 ? "0%" : sg(v) + trim(Math.abs(v), 1) + "%"; }, short: function (v) { return sg(v) + MM.num(v, 1) + "%"; },
      dif: pts, num: function (d) { return MM.num(d, 2); }, uw: "percentage points" },
    unemp: { tab: "Unemployment rate", name: "Unemployment rate", low: "the unemployment rate", agency: "Bureau of Labor Statistics", chg: false, per: "month", pers: "months",
      what: "The share of people in the labor force who do not have a job and are looking for one. It comes from a survey of households, not from employers’ payroll records.",
      unit: "Percent. Only January, April, July and October are shown: see the note under the chart.",
      val: function (v) { return MM.num(v, 1) + "%"; }, axis: function (v) { return trim(v, 1) + "%"; }, short: function (v) { return MM.num(v, 1) + "%"; },
      dif: pts, num: function (d) { return trim(d, 2); }, uw: "percentage points" },
    starts: { tab: "Housing starts", name: "Housing starts", low: "housing starts", agency: "Census Bureau", chg: false, per: "month", pers: "months",
      what: "The number of new homes on which building began in the month, stated as an annual rate: the count a full year would reach at that month’s pace, after seasonal adjustment.",
      unit: "Homes started, at an annual rate. On the scale, K means thousand and M means million.",
      val: function (v) { return MM.num(v * 1000, 0); }, axis: function (v) { return big(v); }, short: function (v) { return big(v); },
      dif: function (d) { return sg(d) + MM.num(d * 1000, 0); }, num: function (d) { return MM.num(d * 1000, 0); }, uw: "homes" }
  };
  var ORDER = ["jobs", "gdp", "unemp", "starts"], D, have = [], YOUNG = {}, UNREV = {};
  function mag(F, d) { return d === 0 ? "none" : F.num(d) + " " + F.uw; }

  function tOf(p) { var y = +p.slice(0, 4), r = p.slice(5); return r.charAt(0) === "Q" ? y + (+r.charAt(1) - 1) / 4 : y + (+r - 1) / 12; }
  function lab(p) { var r = p.slice(5); return r.charAt(0) === "Q" ? r + " " + p.slice(0, 4) : MONTH[+r - 1] + " " + p.slice(0, 4); }
  function labS(p) { var r = p.slice(5); return r.charAt(0) === "Q" ? r + " " + p.slice(0, 4) : MON[+r - 1] + " " + p.slice(0, 4); }
  function rd(x) { return Math.round(x * 1000) / 1000; }              // the stored precision; removes binary noise, not information
  function median(a) { if (!a.length) return null; var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : rd((b[m - 1] + b[m]) / 2); }
  function rev(r) { return rd(r[4] - r[1]); }                        // now minus first, in the series' own unit
  function flip(r) { return (r[1] > 0 && r[4] < 0) || (r[1] < 0 && r[4] > 0); }
  function plural(n, one, many) { return MM.num(n, 0) + " " + (n === 1 ? one : many); }
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  function rowsOf(id) { return D.series[id].rows; }
  function endT(id) { var R = rowsOf(id); return tOf(R[R.length - 1][0]); }
  function ok(id, r) { return r[1] != null && !YOUNG[id][r[0]]; }    // has a first number and at least two later editions
  /* countable rows between two points in time (t0 exclusive, t1 inclusive) */
  function pick(id, t0, t1) { return rowsOf(id).filter(function (r) { var t = tOf(r[0]); return ok(id, r) && t > t0 + 1e-6 && t <= t1 + 1e-6; }); }
  /* the "settled" set: the newest 12 months are left out, because they have not yet been through a yearly revision */
  function settled(id, years) { var e = endT(id) - 1; return pick(id, years ? e - years : -1, e); }
  function stats(rows) {
    var o = { n: rows.length, up: 0, dn: 0, same: 0, flips: [], maxUp: null, maxDn: null, nUp: 0, nDn: 0 };
    rows.forEach(function (r) {
      var d = rev(r); if (d > 0) o.up++; else if (d < 0) o.dn++; else o.same++;
      if (flip(r)) o.flips.push(r);
      if (d > 0) { if (!o.maxUp || d > rev(o.maxUp)) { o.maxUp = r; o.nUp = 1; } else if (d === rev(o.maxUp)) { o.maxUp = r; o.nUp++; } }   // on a tie the newest is kept and the tie is counted
      if (d < 0) { if (!o.maxDn || d < rev(o.maxDn)) { o.maxDn = r; o.nDn = 1; } else if (d === rev(o.maxDn)) { o.maxDn = r; o.nDn++; } }
    });
    o.med = median(rows.map(function (r) { return Math.abs(rev(r)); }));
    o.medFirst = median(rows.map(function (r) { return Math.abs(r[1]); }));
    return o;
  }
  function observe(box, draw) {
    if (window.ResizeObserver && !box._fpObs) { var lw = box.clientWidth; box._fpObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._fpDraw(); } }); box._fpObs.observe(box); }
    box._fpDraw = draw;
  }
  function span(rows) { return !rows.length ? "no periods" : labS(rows[0][0]) + " to " + labS(rows[rows.length - 1][0]); }
  function edName(e) { var m = /^RUC(\d\d)Q(\d)$/.exec(e || ""); if (!m) return "the latest quarter"; var y = +m[1]; return ["February", "May", "August", "November"][+m[2] - 1] + " " + (y >= 65 ? 1900 + y : 2000 + y); }
  function fileDate(id) { var e = D.series[id]; return id === "unemp" ? "collected in the middle of " + edName(e.edition) : "last updated " + e.updated; }
  /* the one sentence that goes under every chart and above every table */
  function lag(id) { var F = S[id]; return "The newest " + F.pers + " lag the agency. This source file was " + fileDate(id) + ", and the " + F.agency + " may have published newer figures since."; }

  function prep(data) {
    D = data; have = ORDER.filter(function (id) { return D.series[id] && D.series[id].rows && D.series[id].rows.length; });
    have.forEach(function (id) {
      var R = rowsOf(id), y = {}, u = {}, i;
      if (id === "unemp") { for (i = R.length - 1; i >= Math.max(0, R.length - 2); i--) y[R[i][0]] = 1; u[R[R.length - 1][0]] = 1; }   // one edition a quarter: the newest row is in the newest edition only
      else for (i = R.length - 1; i >= 0 && R[i][3] == null; i--) { y[R[i][0]] = 1; if (R[i][2] == null && R[i][1] === R[i][4]) u[R[i][0]] = 1; }   // the newest rows, still waiting for a third release
      YOUNG[id] = y; UNREV[id] = u;
    });
  }

  /* ---- the stamp and the three headline tiles ---- */
  function glance() {
    var st = $("stamp"), jr = rowsOf("jobs"); st.textContent = "";
    have.forEach(function (id) { st.appendChild(h("li", null, S[id].tab.replace(" growth", "") + (id === "unemp" ? " edition of mid-" : " file updated "), h("b", { text: id === "unemp" ? edName(D.series[id].edition) : D.series[id].updated }))); });
    st.appendChild(h("li", null, "History from ", h("b", { text: jr[0][0].slice(0, 4) })));
    var js = settled("jobs", 20), a = stats(js), gs = settled("gdp", 20), b = stats(gs);
    if (!a.n || !b.n) { document.querySelector(".fp-glance").hidden = true; return; }   // no settled first numbers: show the charts without the headline tiles
    $("g-rev").textContent = MM.num(a.med * 1000, 0);
    $("g-rev-say").textContent = "jobs: the typical gap between the first number for a month and the figure now in the source. Half of the " + a.n + " months from " + span(js) + " changed by more than this, half by less.";
    $("g-rev-delta").textContent = "For scale, the typical first number in those months was a change of " + MM.num(a.medFirst * 1000, 0) + " jobs, up or down. The figure now in the source is higher than the first number in " + a.up + " of the months and lower in " + a.dn + ".";
    $("g-flip").textContent = a.flips.length; $("g-flip").appendChild(h("small", { text: "of " + a.n + " months" }));
    $("g-flip-say").textContent = (a.flips.length ? "In " + plural(a.flips.length, "month", "months") + " of the same 20 years, a first number that showed jobs added now shows jobs lost, or the other way around. The most recent of them: " + lab(a.flips[a.flips.length - 1][0]) + ", first " + S.jobs.val(a.flips[a.flips.length - 1][1]) + ", now " + S.jobs.val(a.flips[a.flips.length - 1][4]) + "."
      : "In none of the months of the same 20 years did a first number that showed jobs added turn into jobs lost, or the other way around.");
    $("g-flip-delta").textContent = "The newest 12 months are left out of this count, because they have not yet been through a yearly review. The table this links to lists every month, including those.";
    $("g-gdp").textContent = S.gdp.num(b.med); $("g-gdp").appendChild(h("small", { text: "points" }));
    $("g-gdp-say").textContent = "The typical gap between the first estimate of a quarter’s GDP growth and the figure now in the source, in percentage points, over " + b.n + " quarters from " + span(gs) + " (Q1 is January through March, Q4 October through December). Growth changed between up and down in " + b.flips.length + " of them.";
  }

  /* ---- Question 1: the explorer ---- */
  var cur = "jobs", yrs = 5, RANGES = [[5, "5 years"], [10, "10 years"], [25, "25 years"], [0, "All years"]];
  function windowRows() { var R = rowsOf(cur), e = endT(cur); return yrs ? R.filter(function (r) { return tOf(r[0]) > e - yrs + 1e-6; }) : R; }
  function tipFor(id, r) {
    var F = S[id], d = h("div"), un = UNREV[id][r[0]]; d.appendChild(h("div", { cls: "t", text: lab(r[0]) }));
    function line(k, v, c) { d.appendChild(h("div", { cls: "r" }, h("i", { cls: c || "", style: c ? "" : "background:transparent" }), k, h("b", { text: v }))); }
    line("First number", r[1] == null ? "none recorded" : F.val(r[1]), "fp-t1");
    if (id !== "unemp") { line("Second", r[2] == null ? "–" : F.val(r[2])); line("Third", r[3] == null ? "–" : F.val(r[3])); }
    if (un) line("Now in the source", "not yet revised"); else { line("Now in the source", F.val(r[4]), "fp-t2"); if (r[1] != null) line("Change", rev(r) === 0 ? "none" : F.dif(rev(r))); }
    return d;
  }
  var pinned = false;
  document.addEventListener("pointerdown", function (e) { if (pinned && !(e.target.closest && e.target.closest("#x-chart"))) { pinned = false; MM.hideTip(); var c = document.querySelector("#x-chart .cross"); if (c) c.setAttribute("visibility", "hidden"); } });
  function drawChart() {
    var box = $("x-chart"), F = S[cur], id = cur, R = windowRows(), n = R.length, UN = UNREV[id];
    function draw() {
      var w = Math.max(280, box.clientWidth), small = w < 600, ht = small ? 310 : 420, mL = small ? 46 : 58, mR = small ? 8 : 16, mT = 16, mB = 30, pw = w - mL - mR, ph = ht - mT - mB;
      var gap = pw / n, dots = gap >= 2.8, vals = [];
      R.forEach(function (r) { if (r[1] != null) vals.push(r[1]); if (!UN[r[0]]) vals.push(r[4]); });
      var srt = vals.slice().sort(function (a, b) { return a - b; }), lo = srt[0], hi = srt[srt.length - 1], q1 = srt[Math.floor(srt.length * 0.1)], q9 = srt[Math.ceil(srt.length * 0.9) - 1], sp = (q9 - q1) || 1;
      var cLo = q1 - 2.5 * sp, cHi = q9 + 2.5 * sp, cutLo = srt.length >= 16 && lo < cLo, cutHi = srt.length >= 16 && hi > cHi;
      if (cutLo) lo = srt.filter(function (v) { return v >= cLo; })[0]; if (cutHi) { var keep = srt.filter(function (v) { return v <= cHi; }); hi = keep[keep.length - 1]; }
      var room = (hi - lo || 1) * 0.16; if (cutLo) lo -= room; if (cutHi) hi += room;     // air between the last value on the scale and the edge where the off-scale marks sit
      if (F.chg) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      var T = MM.ticks(lo, hi, small ? 4 : 6), stp = T.length > 1 ? T[1] - T[0] : 1;
      if (T[0] > lo) T.unshift(+(T[0] - stp).toFixed(6)); if (T[T.length - 1] < hi) T.push(+(T[T.length - 1] + stp).toFixed(6));
      lo = T[0]; hi = T[T.length - 1];
      /* a value the cut left out can still land inside the rounded scale, right at its edge, where its line would
         run into the off-scale mark of the next period. Add a step until the edge with marks has clear air. */
      for (var pass = 0; pass < 3; pass++) {
        var inside = srt.filter(function (v) { return v >= lo && v <= hi; }), air = (hi - lo) * 0.12, grew = false;
        if (cutLo && srt[0] < lo && inside[0] - lo < air) { lo = +(lo - stp).toFixed(6); T.unshift(lo); grew = true; }
        if (cutHi && srt[srt.length - 1] > hi && hi - inside[inside.length - 1] < air) { hi = +(hi + stp).toFixed(6); T.push(hi); grew = true; }
        if (!grew) break;
      }
      var X =function (i) { return mL + gap * (i + 0.5); }, Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, inY = function (v) { return v >= lo && v <= hi; };
      var off = [], miss = R.filter(function (r) { return r[1] == null; });
      R.forEach(function (r, i) { var v = UN[r[0]] ? r[1] : r[4], f = r[1] == null ? v : r[1]; if (!inY(f) || !inY(v)) off.push({ r: r, i: i, up: Math.max(f, v) > hi, ext: Math.max(f, v) > hi ? Math.max(f, v) : Math.min(f, v), first: inY(f) ? (Math.max(f, v) > hi ? Math.max(f, v) : Math.min(f, v)) : f }); });   // first = the value the label shows: the first number when that is the one off the scale
      box.textContent = "";
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": F.name + ": the first number announced and the figure now in the source for each of " + n + " " + F.pers + ", " + lab(R[0][0]) + " to " + lab(R[n - 1][0]) + ". The table below the chart has every value." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 && F.chg ? "zero fp-zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = F.axis(v); svg.appendChild(t); });
      var lastX = -99, every = n <= 72 ? 1 : n <= 140 ? 2 : n <= 330 ? 5 : 10;
      R.forEach(function (r, i) {
        var p = r[0], first = p.slice(5) === "01" || p.slice(5) === "Q1"; if (!first || +p.slice(0, 4) % every || X(i) - lastX < 40) return; lastX = X(i);
        var x = X(i) - gap / 2; svg.appendChild(s("line", { x1: x, x2: x, y1: mT + ph, y2: mT + ph + 5, "class": "zero" }));
        var t = s("text", { x: x + 3, y: ht - 8, "text-anchor": "start" }); t.textContent = p.slice(0, 4); svg.appendChild(t);
      });
      var rad = Math.max(1.3, Math.min(4.6, gap * 0.3)), lw = dots ? Math.max(1.4, Math.min(3, gap * 0.22)) : Math.max(1, Math.min(2, gap * 0.8)), ringW = Math.max(1, Math.min(1.8, rad * 0.45));
      var gLines = s("g", {}), gNow = s("g", {}), gFirst = s("g", {}), gOff = s("g", {}); svg.appendChild(gLines); svg.appendChild(gNow); svg.appendChild(gFirst); svg.appendChild(gOff);
      var anySame = false, anyUn = false;
      function ring(x, f, extra) { return s("circle", { cx: x, cy: Y(f), r: rad, "class": "fp-first" + (extra || ""), style: "stroke-width:" + ringW }); }
      R.forEach(function (r, i) {
        var x = X(i), f = r[1], v = r[4], c = f == null ? "var(--ink-3)" : v > f ? UP : v < f ? DN : SAME;
        if (f == null) { if (inY(v) && dots) gNow.appendChild(s("rect", { x: x - rad, y: Y(v) - rad, width: rad * 2, height: rad * 2, "class": "fp-none" })); else if (inY(v)) gNow.appendChild(s("line", { x1: x, x2: x, y1: Y(v) - 1.5, y2: Y(v) + 1.5, "class": "fp-nonel" })); return; }
        if (UN[r[0]]) { anyUn = true; if (!inY(f)) return; if (dots) gFirst.appendChild(ring(x, f, " fp-unrev")); else gNow.appendChild(s("line", { x1: x, x2: x, y1: Y(f) - 2, y2: Y(f) + 2, "class": "fp-unrevl" })); return; }
        if (!inY(f) || !inY(v)) {            // one or both ends are beyond the scale: a dashed stub toward the edge, never a full line
          if (inY(f) !== inY(v)) { var a = inY(f) ? f : v, e = Math.max(f, v) > hi ? hi : lo; gLines.appendChild(s("line", { x1: x, x2: x, y1: Y(a), y2: Y(e), style: "stroke:" + c + ";stroke-width:" + lw, "class": "fp-ln fp-dash" })); if (dots) { if (inY(f)) gFirst.appendChild(ring(x, f)); else gNow.appendChild(s("circle", { cx: x, cy: Y(v), r: rad, style: "fill:" + c, "class": "fp-now" })); } }
          return;
        }
        if (f === v) anySame = true;
        if (f !== v || !dots) gLines.appendChild(s("line", { x1: x, x2: x, y1: f === v ? Y(f) - 2 : Y(f), y2: f === v ? Y(v) + 2 : Y(v), style: "stroke:" + c + ";stroke-width:" + lw, "class": "fp-ln" }));
        if (dots) { gNow.appendChild(s("circle", { cx: x, cy: Y(v), r: rad, style: "fill:" + c, "class": "fp-now" })); gFirst.appendChild(ring(x, f)); }
      });
      /* off-scale periods: neighbours on the same side share one mark and one label, written on the chart */
      var groups = [];
      off.forEach(function (o) { var g = groups[groups.length - 1]; if (g && g.up === o.up && X(o.i) - X(g.items[g.items.length - 1].i) <= 34) g.items.push(o); else groups.push({ up: o.up, items: [o] }); });
      var lastEnd = { t: -1e9, b: -1e9 };
      groups.forEach(function (g) {
        var a = g.items[0], z = g.items[g.items.length - 1], x = (X(a.i) + X(z.i)) / 2, y = g.up ? mT + 1 : mT + ph - 1, k = g.up ? 1 : -1, ext = a.first;
        g.items.forEach(function (o) { if (g.up ? o.first > ext : o.first < ext) ext = o.first; });
        gOff.appendChild(s("path", { d: "M" + (x - 7) + " " + (y + 11 * k) + "L" + (x + 7) + " " + (y + 11 * k) + "L" + x + " " + y + "Z", "class": "fp-off" }));
        var p0 = a.r[0], p1 = z.r[0], name = g.items.length === 1 ? labS(p0) : (p0.slice(0, 4) === p1.slice(0, 4) ? labS(p0).replace(" " + p0.slice(0, 4), "") : labS(p0)) + "–" + labS(p1);
        var txt = name + ": " + (g.items.length === 1 ? "" : g.up ? "up to " : "down to ") + F.short(ext), tw = txt.length * 6.6 + 4, key = g.up ? "t" : "b";
        if (g.items.length > 1 && x + 12 + tw > mL + pw && x - 12 - tw < mL + 4) {     // the grouped label fits on neither side: name only the farthest period
          var far = g.items.filter(function (o) { return o.first === ext; })[0]; txt = labS(far.r[0]) + ": " + F.short(ext); tw = txt.length * 6.6 + 4;
        }
        var right = x + 12 + tw <= mL + pw, tx = right ? x + 12 : x - 12;
        if (!right && tx - tw < mL + 4) return;                                      // still no room inside the plot: the note under the chart lists it
        if ((right ? tx : tx - tw) < lastEnd[key] + 6) return;                       // no room beside the last label: the note under the chart still lists it
        lastEnd[key] = right ? tx + tw : tx;
        var t = s("text", { x: tx, y: g.up ? y + 11 : y - 2, "text-anchor": right ? "start" : "end", "class": "fp-offt" }); t.textContent = txt; gOff.appendChild(t);
      });
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: 0, width: pw, height: ht, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var b = svg.getBoundingClientRect(), i = Math.floor((e.clientX - b.left - mL * b.width / w) / (gap * b.width / w)); i = Math.max(0, Math.min(n - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        MM.showTip(tipFor(id, R[i]), e.clientX, b.top + mT * b.height / ht + 46);
        if (e.type === "pointerdown") pinned = e.pointerType !== "mouse";           // a tap keeps the box until the next tap somewhere else
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { if (pinned) return; cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
      /* the key says only what is on the chart */
      var key = $("x-key"); key.textContent = "";
      function k(cls, text) { key.appendChild(h("li", null, h("i", { cls: cls }), text)); }
      if (dots) { k("fp-k1", "First number announced"); k("fp-k2", "Figure now in the source"); }
      k("fp-kl fp-kup", dots ? "Now higher than the first number" : "Line from the first number up to the figure now"); k("fp-kl fp-kdn", dots ? "Now lower" : "Line from the first number down to the figure now");
      if (anySame) k(dots ? "fp-k2 fp-ksame" : "fp-kl fp-ksame fp-kshort", "No change");
      if (anyUn) k(dots ? "fp-k1 fp-kun" : "fp-kl fp-kunl fp-kshort", "First number only: not yet revised in the source");
      if (miss.length) k(dots ? "fp-k0" : "fp-k0 fp-k0l", "Figure now, no first number recorded");
      if (off.length) k("fp-koff", "Beyond the scale, labelled with its first number");
      var note = $("x-off");
      if (off.length) {
        var show = off.slice(0, 6).map(function (o) { var r = o.r; return lab(r[0]) + " (first " + (r[1] == null ? "not recorded" : F.val(r[1])) + ", now " + (UN[r[0]] ? "not yet revised" : F.val(r[4])) + ")"; });
        note.textContent = "Beyond the scale: " + show.join("; ") + (off.length > 6 ? "; and " + (off.length - 6) + " more, all in the table below" : "") + ". The scale is cut short so that the other " + F.pers + " stay readable. A triangle at the edge of the chart marks each of these.";
        note.hidden = false;
      } else note.hidden = true;
    }
    draw(); observe(box, draw);
  }
  function drawRead() {
    var F = S[cur], id = cur, R = windowRows(), W = R.filter(function (r) { return ok(id, r); }), st = stats(W), miss = R.filter(function (r) { return r[1] == null; }), yg = R.filter(function (r) { return r[1] != null && YOUNG[id][r[0]]; }), out = [];
    var ser = D.series[id];
    $("x-h").textContent = F.name + ": first number and figure now in the source, " + lab(R[0][0]) + " to " + lab(R[R.length - 1][0]);
    $("x-what").textContent = F.what;
    $("x-unit").textContent = F.unit;
    $("x-lag").textContent = lag(id); $("x-lag2").textContent = lag(id);
    if (W.length) out.push("Of the " + plural(W.length, F.per, F.pers) + " counted here, the figure now in the source is higher than the first number in " + st.up + ", lower in " + st.dn + " and the same in " + st.same + ". " + (st.med === 0 ? "There is typically no gap: at least half of them are unchanged." : "The typical gap is " + mag(F, st.med) + "."));
    var bigr = null, ties = 0; W.forEach(function (r) { var a = Math.abs(rev(r)); if (!bigr || a > Math.abs(rev(bigr))) { bigr = r; ties = 1; } else if (a === Math.abs(rev(bigr))) { bigr = r; ties++; } });
    if (bigr && rev(bigr) !== 0) out.push(ties > 1 ? "The largest change in this span, " + mag(F, Math.abs(rev(bigr))) + " up or down, is shared by " + ties + " " + F.pers + ". The most recent is " + lab(bigr[0]) + ": first announced as " + F.val(bigr[1]) + ", now " + F.val(bigr[4]) + "."
      : "The largest change in this span is " + lab(bigr[0]) + ": first announced as " + F.val(bigr[1]) + ", now " + F.val(bigr[4]) + ".");
    if (F.chg && W.length) out.push(st.flips.length ? "In " + plural(st.flips.length, F.per, F.pers) + " the direction changed between the first number and now: " + list(st.flips.slice(-4).map(function (r) { return labS(r[0]) + " (" + F.val(r[1]) + " then, " + F.val(r[4]) + " now)"; })) + (st.flips.length > 4 ? ", and " + (st.flips.length - 4) + " earlier" : "") + "." : "In none of them did a gain become a loss or a loss become a gain.");
    if (yg.length) out.push("Not counted: " + list(yg.map(function (r) { return labS(r[0]); })) + ". The source has had fewer than two later editions of " + (yg.length === 1 ? "it" : "them") + ", so there is little or no change to measure yet.");
    if (miss.length) out.push("No first number is recorded for " + (miss.length <= 6 ? list(miss.map(function (r) { return labS(r[0]); })) : plural(miss.length, F.per, F.pers)) + ". The source leaves these blank when a report came out late or not at all, for example around a government shutdown.");
    var box = $("x-read"); box.textContent = ""; out.forEach(function (t) { box.appendChild(h("p", { text: t })); });
    $("x-unemp").hidden = id !== "unemp"; $("x-gnp").hidden = !(id === "gdp" && tOf(R[0][0]) < 1992); $("x-lev").hidden = id !== "gdp";
    $("x-src").textContent = ""; $("x-src").appendChild(document.createTextNode("Source: " + F.agency + " figures as recorded in the Federal Reserve Bank of Philadelphia’s "));
    $("x-src").appendChild(h("a", { href: ser.page, target: "_blank", rel: "noopener", text: "Real-Time Data Set for Macroeconomists" }));
    $("x-src").appendChild(document.createTextNode(". First numbers through " + lab(R[R.length - 1][0]) + "; file " + fileDate(id) + "."));
    /* the table: newest first */
    var tb = $("x-tbl"), th = $("x-th"); tb.textContent = ""; th.textContent = "";
    var lev = id === "gdp" ? " (from levels)" : "", cols = id === "unemp" ? ["Month", "First number", "Now in the source", "Change"] : [F.per === "quarter" ? "Quarter" : "Month", "First number" + lev, "Second" + lev, "Third" + lev, "Now in the source", "Change"];
    cols.forEach(function (c, i) { th.appendChild(h("th", { cls: i ? "n" : "", scope: "col", text: c })); });
    for (var i = R.length - 1; i >= 0; i--) {
      var r = R[i], un = UNREV[id][r[0]], tr = h("tr", null, h("td", { text: labS(r[0]) }), h("td", { cls: "n", text: r[1] == null ? "not recorded" : F.val(r[1]) }));
      if (id !== "unemp") { tr.appendChild(h("td", { cls: "n", text: r[2] == null ? "–" : F.val(r[2]) })); tr.appendChild(h("td", { cls: "n", text: r[3] == null ? "–" : F.val(r[3]) })); }
      tr.appendChild(h("td", { cls: "n", text: un ? "–" : F.val(r[4]) })); tr.appendChild(h("td", { cls: "n", text: un ? "not yet revised" : r[1] == null ? "–" : rev(r) === 0 ? "none" : F.dif(rev(r)) }));
      tb.appendChild(tr);
    }
    $("x-sum").textContent = "See all " + R.length + " " + F.pers + " as a table";
  }
  function seg(box, items, get, set, label) {
    box.textContent = ""; box.setAttribute("aria-label", label);
    items.forEach(function (it) { var b = h("button", { type: "button", "aria-pressed": String(get() === it[0]), text: it[1] }); b.addEventListener("click", function () { set(it[0]); Array.prototype.forEach.call(box.children, function (c) { c.setAttribute("aria-pressed", String(c === b)); }); }); box.appendChild(b); });
  }
  function explorer() {
    function go() { pinned = false; MM.hideTip(); drawChart(); drawRead(); }
    seg($("x-tabs"), have.map(function (id) { return [id, S[id].tab]; }), function () { return cur; }, function (v) { cur = v; go(); }, "Choose a figure");
    seg($("x-range"), RANGES, function () { return yrs; }, function (v) { yrs = v; go(); }, "Choose how many years to show");
    go();
  }

  /* ---- Question 2: how big, which way ---- */
  var span2 = 20;
  function cards() {
    var box = $("c-cards"); box.textContent = "";
    have.forEach(function (id) {
      var F = S[id], R = settled(id, span2), st = stats(R), c = h("div", { cls: "card fp-card" });
      if (!st.n) return;                                            // nothing settled to count for this figure
      c.appendChild(h("span", { cls: "fp-cl", text: F.name }));
      c.appendChild(h("div", { cls: "fp-big" }, h("b", { text: st.med === 0 ? "none" : F.num(st.med) }), h("em", { text: st.med === 0 ? "" : F.uw })));
      c.appendChild(h("p", { cls: "fp-cs", text: "Typical gap between the first number and the figure now in the source (the median: half of the " + F.pers + " changed by more, half by less)." }));
      var bar = h("div", { cls: "fp-split", role: "img", "aria-label": "Now higher in " + st.up + ", unchanged in " + st.same + ", lower in " + st.dn + " of " + st.n + " " + F.pers });
      [[st.up, "fp-sup"], [st.same, "fp-ssame"], [st.dn, "fp-sdn"]].forEach(function (p) { if (p[0]) bar.appendChild(h("i", { cls: p[1], style: "flex:" + p[0] + " 1 0" })); });
      c.appendChild(bar);
      c.appendChild(h("ul", { cls: "fp-legend" }, h("li", null, h("i", { cls: "fp-sup" }), "Now higher ", h("b", { text: String(st.up) })), h("li", null, h("i", { cls: "fp-ssame" }), "Same ", h("b", { text: String(st.same) })), h("li", null, h("i", { cls: "fp-sdn" }), "Now lower ", h("b", { text: String(st.dn) }))));
      var dl = h("dl", { cls: "fp-facts" });
      function fact(k, v) { dl.appendChild(h("dt", { text: k })); dl.appendChild(h("dd", { text: v })); }
      function most(r, n) { return n > 1 ? F.dif(rev(r)) + ", in " + n + " " + F.pers + ". The most recent: " + lab(r[0]) + ", " + F.val(r[1]) + " first, " + F.val(r[4]) + " now" : lab(r[0]) + ": " + F.val(r[1]) + " first, " + F.val(r[4]) + " now"; }
      fact("Counted", st.n + " " + F.pers + ", " + span(R));
      if (F.chg) fact("Direction changed", st.flips.length + " of " + st.n + " (a gain became a loss, or a loss a gain)");
      if (st.maxUp) fact("Largest change upward", most(st.maxUp, st.nUp));
      if (st.maxDn) fact("Largest change downward", most(st.maxDn, st.nDn));
      c.appendChild(dl); box.appendChild(c);
    });
    var a = have.indexOf("jobs") >= 0 && stats(settled("jobs", span2)), u = have.indexOf("unemp") >= 0 && stats(settled("unemp", span2)), t = [];
    if (a && !a.n) a = null; if (u && !u.n) u = null;
    if (a) t.push("Over this span the monthly job figure now in the source differs from its first number in " + (a.n - a.same) + " of " + a.n + " months.");
    if (u) t.push("The unemployment rate is the contrast: it is unchanged in " + u.same + " of the " + u.n + " months that can be compared" + (u.med === 0 ? ", so its typical change is none." : ", and its typical change is " + mag(S.unemp, u.med) + "."));
    $("c-read").textContent = t.join(" ");
  }
  function compare() {
    seg($("c-span"), [[20, "Last 20 years"], [0, "All years"]], function () { return span2; }, function (v) { span2 = v; cards(); stages(); }, "Choose the span of years to count");
    cards();
  }

  /* ---- Question 3: when the change happens ---- */
  function stages() {
    var box = $("s-rows"), says = []; box.textContent = "";
    have.filter(function (id) { return id !== "unemp"; }).forEach(function (id) {
      var F = S[id], R = settled(id, span2).filter(function (r) { return r[2] != null && r[3] != null; });
      if (!R.length) return;
      var m = [median(R.map(function (r) { return Math.abs(rd(r[2] - r[1])); })), median(R.map(function (r) { return Math.abs(rd(r[3] - r[2])); })), median(R.map(function (r) { return Math.abs(rd(r[4] - r[3])); }))], mx = Math.max(m[0], m[1], m[2]) || 1;
      var g = h("div", { cls: "fp-stage" }, h("div", { cls: "fp-sh" }, h("b", { text: F.name }), h("span", { text: R.length + " " + F.pers + " with all three releases, " + span(R) })));
      [["First to second number", m[0]], ["Second to third", m[1]], ["Third number to the figure now", m[2]]].forEach(function (p, i) {
        g.appendChild(h("div", { cls: "fp-srow" }, h("span", { cls: "fp-sn", text: p[0] }), h("span", { cls: "fp-sbar" }, h("i", { cls: "fp-s" + i, style: "--fp-w:" + (p[1] / mx).toFixed(4) }), h("b", { text: mag(F, p[1]) }))));
      });
      box.appendChild(g);
      says.push("For " + F.low + ", the typical change from the first to the second number is " + mag(F, m[0]) + "; from the third number to the figure now in the source it is " + mag(F, m[2]) + ".");
    });
    $("s-read").textContent = says.slice(0, 2).join(" ");
  }

  /* ---- Question 4: when the direction changed ---- */
  function flips() {
    ["jobs", "gdp"].forEach(function (id) {
      var F = S[id], all = rowsOf(id).filter(function (r) { return r[1] != null && flip(r); }).reverse(), n = rowsOf(id).filter(function (r) { return r[1] != null; }).length;
      $("f-" + id + "-cap").textContent = all.length + " of " + MM.num(n, 0) + " " + F.pers + " since " + rowsOf(id)[0][0].slice(0, 4) + ". Newest first.";
      $("f-" + id + "-lag").textContent = lag(id) + (id === "gdp" ? " GDP rates here are worked out from the published dollar levels and can differ by 0.1 from the rate in the agency’s news release. Changes are worked out before rounding." : "");
      function fill(tb, rows) { tb.textContent = ""; rows.forEach(function (r) { tb.appendChild(h("tr", null, h("td", { text: labS(r[0]) }), h("td", { cls: "n", text: F.val(r[1]) }), h("td", { cls: "n", text: F.val(r[4]) }), h("td", { cls: "n", text: F.dif(rev(r)) }))); }); }
      fill($("f-" + id), all.slice(0, 8)); fill($("f-" + id + "-all"), all.slice(8));
      $("f-" + id + "-more").hidden = all.length <= 8; $("f-" + id + "-sum").textContent = "See the " + Math.max(0, all.length - 8) + " earlier ones";
    });
  }

  function notes() {
    var p = have.map(function (id) { return S[id].tab.toLowerCase().replace("gdp", "GDP") + ": " + fileDate(id); });
    $("n-asof").textContent = "“Figure now in the source” means the value in the newest edition the Philadelphia Fed has loaded (" + p.join("; ") + "). The agencies publish first; the Philadelphia Fed adds each report afterward. So for the newest months, an agency may already have published a later figure than the one shown here.";
  }

  MM.load("../data/first-print.json", [prep, glance, explorer, compare, stages, flips, notes]);
})();
