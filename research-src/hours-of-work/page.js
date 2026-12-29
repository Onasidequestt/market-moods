/* hours-of-work page: reads ../data/hours-of-work.json and draws everything. Uses MM from tools-shared/kit.js.
   Work time = a dollar price divided by an hourly wage. Nothing is smoothed or filled in: a period the source did
   not publish is a gap. Two colors only: less work time than at the start of the record, and more. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var LESS = "var(--hw-less)", MORE = "var(--hw-more)", SAME = "var(--ink-3)";
  /* the items, in the order of the picker */
  var ITEMS = [
    { k: "gas", word: "gasoline", name: "A gallon of gasoline", short: "Gasoline", sub: "Unleaded regular, average of U.S. cities", src: "bls" },
    { k: "eggs", word: "eggs", name: "A dozen eggs", short: "Eggs", sub: "Grade A, large, average of U.S. cities", src: "bls" },
    { k: "milk", word: "milk", name: "A gallon of milk", short: "Milk", sub: "Fresh, whole, average of U.S. cities", src: "bls" },
    { k: "beef", word: "ground beef", name: "A pound of ground beef", short: "Ground beef", sub: "100% ground beef, average of U.S. cities", src: "bls" },
    { k: "bread", word: "bread", name: "A pound of white bread", short: "Bread", sub: "White pan bread, average of U.S. cities", src: "bls" },
    { k: "elec", word: "electricity", name: "A kilowatt-hour of electricity", short: "Electricity", sub: "Home electricity, average of U.S. cities", src: "bls" },
    { k: "rent", word: "rent", name: "A month of rent", short: "Rent", sub: "Median asking rent of homes that are vacant and for rent", src: "hvs" },
    { k: "home", word: "a new house", name: "A new house", short: "New house", sub: "Median sales price of new houses sold, land included", src: "nrs" },
    { k: "tuition", word: "college tuition", name: "A year of tuition at a public four-year college", short: "College tuition", sub: "Average tuition and required fees, before any financial aid", src: "nces" },
    { k: "college", word: "college with room and board", name: "A year at a public four-year college, with room and board", short: "College with room and board", sub: "Average tuition, fees, room and board, before any financial aid", src: "nces" }];
  var SRC = {
    bls: ["Bureau of Labor Statistics, Average Price Data", "https://www.bls.gov/cpi/factsheets/average-prices.htm"],
    hvs: ["Census Bureau, Housing Vacancy Survey, table 11A", "https://www.census.gov/housing/hvs/data/histtabs.html"],
    nrs: ["Census Bureau and HUD, New Residential Sales, table Q6", "https://www.census.gov/construction/nrs/data/series.html"],
    nces: ["National Center for Education Statistics, Digest of Education Statistics, table 330.10", null] };
  var YARD = { avg: { name: "the average hourly wage", Name: "The average hourly wage", short: "Average hourly wage" }, min: { name: "the federal minimum wage", Name: "The federal minimum wage", short: "Federal minimum wage" } };
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var D, W = {}, MN = {}, months = [], yard = "avg", sel = "gas", R = {}, T0 = 1980, T1 = 2027;

  /* ---- periods ---- */
  function ym(y, m) { return y + "-" + (m < 10 ? "0" : "") + m; }
  function nextLab(lab, f) {
    if (f === "A") return lab + 1;
    var y = +lab.slice(0, 4);
    if (f === "Q") { var q = +lab.slice(6); return q < 4 ? y + "-Q" + (q + 1) : (y + 1) + "-Q1"; }
    var m = +lab.slice(5); return m < 12 ? ym(y, m + 1) : ym(y + 1, 1);
  }
  /* the months a period covers: a month, the three months of a quarter, or July to June of a school year */
  function monthsOf(lab, f) {
    var y, out = [], i;
    if (f === "M") return [lab];
    if (f === "Q") { y = +lab.slice(0, 4); var q = +lab.slice(6); for (i = 1; i <= 3; i++) out.push(ym(y, (q - 1) * 3 + i)); return out; }
    for (i = 7; i <= 12; i++) out.push(ym(lab, i));
    for (i = 1; i <= 6; i++) out.push(ym(lab + 1, i));
    return out;
  }
  function tOf(lab, f) { return f === "A" ? lab + 1 : f === "Q" ? +lab.slice(0, 4) + (+lab.slice(6) - 0.5) / 4 : +lab.slice(0, 4) + (+lab.slice(5) - 0.5) / 12; }
  function school(y) { var e = (y + 1) % 100; return y + "-" + (e < 10 ? "0" : "") + e; }
  function perName(lab, f) { return f === "A" ? "School year " + school(lab) : f === "Q" ? "Q" + lab.slice(6) + " " + lab.slice(0, 4) : MON[+lab.slice(5) - 1] + " " + lab.slice(0, 4); }
  function perIn(lab, f) { return f === "A" ? "the " + school(lab) + " school year" : perName(lab, f); }
  /* a run of periods in words: "1980", "Dec 2025 to Nov 2026", "Q4 2025 to Q3 2026", "the 2023-24 school year" */
  function span(a, b, f) {
    if (f === "A") return "the " + school(a) + " school year";
    if (f === "Q") return a.slice(6) === "1" && b.slice(6) === "4" && a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) : perName(a, f) + " to " + perName(b, f);
    return a.slice(5) === "01" && b.slice(5) === "12" && a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) : perName(a, f) + " to " + perName(b, f);
  }
  /* the wage for a period: the month's wage, or the plain average of the months the period covers (null if one is missing) */
  function wageOf(lab, f, which) {
    var src = which === "min" ? MN : W, ms = monthsOf(lab, f), sum = 0, i;
    for (i = 0; i < ms.length; i++) { if (src[ms[i]] == null) return null; sum += src[ms[i]]; }
    return sum / ms.length;
  }

  /* ---- words and numbers ---- */
  function money(v) { return "$" + MM.num(v, v < 1 ? 3 : v < 100 ? 2 : 0); }
  /* hours -> "29 seconds" / "10.3 minutes" / "45.2 hours" / "11,968 hours" */
  function work(hr, tight) {
    if (hr == null) return "no figure";
    var sec = hr * 3600, min = hr * 60;
    if (min < 0.9995) return MM.num(sec, 0) + (tight ? " sec" : " seconds");
    if (hr < 0.99995) return MM.num(min, 1) + (tight ? " min" : " minutes");
    return MM.num(hr, hr < 99.95 ? 1 : 0) + (tight ? " hr" : " hours");
  }
  /* long stretches also in 40-hour weeks or years (2,080 hours = 52 weeks of 40 hours) */
  function also(hr) { return hr >= 2080 ? MM.num(hr / 2080, 1) + " years of 40-hour weeks" : hr >= 40 ? MM.num(hr / 40, 1) + " weeks of 40 hours" : ""; }
  function chg(r) {   // r = now / then
    var p = (r - 1) * 100;
    if (Math.abs(p) < 0.5) return "about the same";
    return r >= 2 ? MM.num(r, 1) + " times the work time" : MM.num(Math.abs(p), 0) + "% " + (p < 0 ? "less" : "more") + " work time";
  }
  function chgShort(r) { var p = (r - 1) * 100; return Math.abs(p) < 0.5 ? "0%" : r >= 2 ? "×" + MM.num(r, 1) : (p < 0 ? "−" : "+") + MM.num(Math.abs(p), 0) + "%"; }
  function col(r) { return Math.abs(r - 1) < 0.005 ? SAME : r < 1 ? LESS : MORE; }
  /* decimals a tick label needs so that it shows the tick's true value (a 0.25 step needs two) */
  function stepDec(T) { var st = T.length > 1 ? Math.abs(T[1] - T[0]) : 1, d = 0; while (d < 4 && Math.abs(st * Math.pow(10, d) - Math.round(st * Math.pow(10, d))) > 1e-6) d++; return d; }
  var MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  /* the wage behind a then/now figure, in words. With the minimum wage, a window that spans a change is an average: say so and give the rates. */
  function wageWords(win, f, inner) {
    if (yard !== "min") return "a wage of " + money(win.wage) + " an hour";
    var seq = [], lab = win.a, guard = 0;
    for (;;) { monthsOf(lab, f).forEach(function (m) { var r = MN[m]; if (r != null && (!seq.length || seq[seq.length - 1][0] !== r)) seq.push([r, m]); }); if (lab === win.b || ++guard > 40) break; lab = nextLab(lab, f); }
    if (seq.length < 2) return "a minimum wage of " + money(win.wage) + " an hour";
    var parts = seq.map(function (q, i) { return i ? "then " + money(q[0]) + " from " + MONTH[+q[1].slice(5) - 1] + " " + q[1].slice(0, 4) : money(q[0]); }).join(", ");
    return "an average minimum wage of " + money(win.wage) + " an hour" + (inner ? ": " + parts : " (" + parts + ")");
  }
  function lower(str) { return str.charAt(0).toLowerCase() + str.slice(1); }
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }

  /* ---- everything computed for one yardstick ---- */
  function window_(pts, from, n, need) {   // n periods starting at index `from` of the label run
    var ps = pts.slice(from, from + n).filter(function (p) { return p.p != null && p.w != null; });
    if (ps.length < need) return null;
    var sp = 0, sw = 0; ps.forEach(function (p) { sp += p.p; sw += p.w; });
    return { a: pts[from].lab, b: pts[Math.min(pts.length, from + n) - 1].lab, n: ps.length, price: sp / ps.length, wage: sw / ps.length, hr: sp / sw };
  }
  function compute(which) {
    var out = {};
    ITEMS.forEach(function (it) {
      var raw = D.items[it.k]; if (!raw || !raw.v || !raw.v.length) return;
      var f = raw.f, lab = raw.start, pts = [], n = f === "M" ? 12 : f === "Q" ? 4 : 1, need = f === "M" ? 9 : f === "Q" ? 3 : 1;
      raw.v.forEach(function (p) { var w = wageOf(lab, f, which); pts.push({ lab: lab, t: tOf(lab, f), p: p, w: w, h: p != null && w != null ? p / w : null }); lab = nextLab(lab, f); });
      while (pts.length && pts[pts.length - 1].h == null) pts.pop();
      if (pts.length < n * 2) return;
      var then = window_(pts, 0, n, need), now = window_(pts, pts.length - n, n, need); if (!then || !now) return;
      var good = pts.filter(function (p) { return p.h != null; }), lo = good[0], hi = good[0];
      good.forEach(function (p) { if (p.h < lo.h) lo = p; if (p.h > hi.h) hi = p; });
      out[it.k] = { it: it, f: f, pts: pts, good: good, then: then, now: now, r: now.hr / then.hr, lo: lo, hi: hi, last: good[good.length - 1] };
    });
    return out;
  }
  /* tuition is inside "tuition with room and board": when both rows are shown, college is in the tally twice. Say so. */
  function twice(res) { return res.tuition && res.college ? "College is in that count twice: tuition alone, and tuition with room and board (" + chgShort(res.tuition.r) + " and " + chgShort(res.college.r) + ")." : ""; }
  function have(res) { return ITEMS.filter(function (it) { return res[it.k]; }).map(function (it) { return res[it.k]; }); }
  function tally(res) { var a = have(res); return { all: a, less: a.filter(function (x) { return x.r < 0.995; }), more: a.filter(function (x) { return x.r > 1.005; }) }; }

  function prep(d) {
    D = d; var lab = d.wage.start;
    d.wage.v.forEach(function (v) { if (v != null) W[lab] = v; months.push(lab); lab = nextLab(lab, "M"); });
    months.forEach(function (m) { var day = m + "-01", cur = null; d.min.forEach(function (r) { if (r[0] <= day) cur = r[1]; }); if (cur != null) MN[m] = cur; });
    T0 = +months[0].slice(0, 4); T1 = tOf(months[months.length - 1], "M") + 1 / 24;
    R = { avg: compute("avg"), min: compute("min") };
    if (!R.avg[sel]) sel = (have(R.avg)[0] || { it: { k: sel } }).it.k;
  }

  function stamp() {
    var st = $("stamp"), it = D.items, lastM = months[months.length - 1]; st.textContent = "";
    function end(k) { var r = R.avg[k]; return r ? perIn(r.last.lab, r.f) : null; }
    var store = ITEMS.filter(function (i) { return i.src === "bls" && R.avg[i.k]; }).map(function (i) { return R.avg[i.k]; }), behind = store.filter(function (x) { return x.last.lab < lastM; });
    var newest = store.reduce(function (m, x) { return x.last.lab > m ? x.last.lab : m; }, "");
    var pills = behind.length || !store.length ? [["Wages through ", perName(lastM, "M")]].concat(store.length ? [["Store prices through ", perName(newest, "M") + (behind.filter(function (x) { return x.last.lab < newest; }).length ? " (" + list(behind.filter(function (x) { return x.last.lab < newest; }).map(function (x) { return x.it.word + " through " + perName(x.last.lab, "M"); })) + ")" : "")]] : []) : [["Wages and store prices through ", perName(lastM, "M")]];
    var thru = pills.map(function (p) { return lower(p[0]) + p[1]; }).concat([end("rent") ? "rent through " + end("rent") : null, end("home") ? "new houses through " + end("home") : null, end("tuition") ? "college through " + end("tuition") : null].filter(Boolean));
    $("rows-thru").textContent = "Data: " + list(thru) + "."; $("wage-thru").textContent = "Data through " + perName(lastM, "M") + ".";
    pills.concat([["Rent through ", end("rent")], ["New houses through ", end("home")], ["College through ", end("tuition")]]).forEach(function (p) { if (p[1]) st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
    var keys = Object.keys(D.stale || {}), NAMES = { bls: "the Bureau of Labor Statistics wage and price series", rent: "the Census Bureau rent table", home: "the Census Bureau new house prices", nces: "the college price table" };
    if (keys.length) { var box = $("stale"); box.hidden = false; box.textContent = "On the last refresh we could not read " + list(keys.map(function (k) { return (NAMES[k] || k) + " (since " + MM.day(D.stale[k].since) + ")"; })) + ". Those numbers are the last ones published and may be behind. The other figures are current."; }
  }

  /* ---- the three headline tiles ---- */
  function glance() {
    var res = R[yard], t = tally(res), a = t.all.slice().sort(function (x, y) { return x.r - y.r; });
    if (!a.length) return;
    $("g-n").textContent = t.less.length + " of " + a.length;
    $("g-n-say").textContent = "things on this page take less work time now than at the start of their record, measured against " + YARD[yard].name + ". " + (t.more.length ? t.more.length + " take" + (t.more.length === 1 ? "s" : "") + " more." : "None takes more.") + (twice(res) ? " " + twice(res) : "");
    var o = tally(R[yard === "avg" ? "min" : "avg"]);
    $("g-n-delta").textContent = "Measured against " + YARD[yard === "avg" ? "min" : "avg"].name + " instead: " + o.less.length + (o.less.length === 1 ? " takes" : " take") + " less, " + o.more.length + (o.more.length === 1 ? " takes" : " take") + " more.";
    function tile(id, x, lab) {
      $(id + "-lab").textContent = lab; $(id).textContent = chgShort(x.r); $(id).style.color = col(x.r);
      $(id + "-say").textContent = x.it.name + ": " + work(x.then.hr) + " of work in " + span(x.then.a, x.then.b, x.f) + ", " + work(x.now.hr) + " in " + span(x.now.a, x.now.b, x.f) + ".";
    }
    tile("g-lo", a[0], (a[0].r < 1 ? "Largest fall in work time" : "Smallest rise in work time") + ", over each item’s own record");
    tile("g-hi", a[a.length - 1], (a[a.length - 1].r > 1 ? "Largest rise in work time" : "Smallest fall in work time") + ", over each item’s own record");
  }

  /* ---- the list: then against now ---- */
  function spark(x) {
    var w = 132, ht = 34, lo = x.lo.h, hi = x.hi.h, X = function (t) { return 2 + (w - 4) * (t - T0) / (T1 - T0); }, Y = function (v) { return 4 + (ht - 8) * (hi - v) / ((hi - lo) || 1); };
    var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, "class": "hw-spark", "aria-hidden": "true", preserveAspectRatio: "none" }), d = "", pen = false;
    x.pts.forEach(function (p) { if (p.h == null) { pen = false; return; } d += (pen ? "L" : "M") + X(p.t).toFixed(1) + " " + Y(p.h).toFixed(1); pen = true; });
    svg.appendChild(s("path", { d: d, style: "stroke:" + col(x.r) }));
    return svg;
  }
  function rows() {
    var res = R[yard], a = have(res).sort(function (x, y) { return x.r - y.r; }), box = $("rows"), max = 1; box.textContent = "";
    a.forEach(function (x) { if (x.r > max) max = x.r; });
    $("rows-h").textContent = "Work time then and now, at " + YARD[yard].name;
    a.forEach(function (x) {
      var c = col(x.r), al = also(x.now.hr);
      var row = h("div", { cls: "hw-row", tabindex: 0, role: "button", "aria-label": x.it.name + ": " + work(x.then.hr) + " of work in " + span(x.then.a, x.then.b, x.f) + ", " + work(x.now.hr) + " in " + span(x.now.a, x.now.b, x.f) + ", " + chg(x.r) + ". Show the path in between." },
        h("span", { cls: "hw-nm" }, h("b", { text: x.it.name }), h("em", { text: x.it.sub })),
        h("span", { cls: "hw-sp" }, spark(x)),
        h("span", { cls: "hw-bars" },
          h("span", { cls: "hw-bar then" }, h("i", { style: "--hw-w:" + (1 / max).toFixed(4) }), h("em", { text: work(x.then.hr, true) + " · " + span(x.then.a, x.then.b, x.f).replace(/^the /, "") })),
          h("span", { cls: "hw-bar now" }, h("i", { style: "--hw-w:" + (x.r / max).toFixed(4) + ";background:" + c }), h("em", null, h("b", { text: work(x.now.hr, true) }), " · " + span(x.now.a, x.now.b, x.f).replace(/^the /, "")))),
        h("span", { cls: "hw-chg", style: "color:" + c, text: chgShort(x.r) }),
        h("span", { cls: "hw-sub", text: "Then: " + money(x.then.price) + " at " + wageWords(x.then, x.f) + ". Now: " + money(x.now.price) + " at " + wageWords(x.now, x.f).replace(/^a (minimum )?wage of /, "").replace(/ an hour$/, "") + "." + (al ? " Now equal to " + al + "." : "") }));
      function go() { pick(x.it.k); var t = $("path"); if (t.scrollIntoView) t.scrollIntoView({ behavior: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }
      row.addEventListener("click", go);
      row.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      box.appendChild(row);
    });
    var t = tally(res), txt = "Measured against " + YARD[yard].name + ", ";
    txt += t.less.length ? list(t.less.map(function (x) { return x.it.word; })) + " take" + (t.less.length === 1 ? "s" : "") + " less work time than at the start of " + (t.less.length === 1 ? "its" : "their") + " record" : "nothing here takes less work time than at the start of its record";
    txt += t.more.length ? ". " + list(t.more.map(function (x) { return x.it.word; })).replace(/^./, function (ch) { return ch.toUpperCase(); }) + " take" + (t.more.length === 1 ? "s" : "") + " more." : ".";
    if (twice(res)) txt += " " + twice(res);
    var late = a.filter(function (x) { return x.f !== "A" && +String(x.then.a).slice(0, 4) > T0; }).sort(function (x, y) { return String(x.then.a) < String(y.then.a) ? -1 : 1; });
    if (late.length) txt += " Not every record starts in " + T0 + ": " + list(late.map(function (x) { return x.it.word.replace(/^a /, "") + " starts in " + String(x.then.a).slice(0, 4); })) + ", so compare each item with its own start, not with the others.";
    $("rows-read").textContent = txt;
    /* the same figures as a table */
    var tb = $("rows-tbl"); tb.textContent = "";
    a.forEach(function (x) {
      tb.appendChild(h("tr", null, h("td", { text: x.it.name }),
        h("td", { text: span(x.then.a, x.then.b, x.f).replace(/^the /, "") }), h("td", { cls: "n", text: money(x.then.price) }), h("td", { cls: "n", text: money(x.then.wage) }), h("td", { cls: "n", text: work(x.then.hr, true) }),
        h("td", { text: span(x.now.a, x.now.b, x.f).replace(/^the /, "") }), h("td", { cls: "n", text: money(x.now.price) }), h("td", { cls: "n", text: money(x.now.wage) }), h("td", { cls: "n", text: work(x.now.hr, true) }),
        h("td", { cls: "n", text: chgShort(x.r) })));
    });
  }

  /* ---- one item's path ---- */
  function chips() {
    var box = $("chips"); box.textContent = "";
    have(R[yard]).forEach(function (x) { var b = h("button", { type: "button", "data-k": x.it.k, "aria-pressed": x.it.k === sel ? "true" : "false", text: x.it.short }); b.addEventListener("click", function () { pick(x.it.k); }); box.appendChild(b); });
  }
  function unit(x) {   // one unit for a whole chart, from its largest value
    var m = x.hi.h;
    return m * 60 < 1.5 ? { k: 3600, name: "seconds", dec: 0 } : m < 1.5 ? { k: 60, name: "minutes", dec: 1 } : { k: 1, name: "hours", dec: m < 100 ? 1 : 0 };
  }
  function path() {
    var x = R[yard][sel]; if (!x) return;
    var box = $("chart"), u = unit(x), c = col(x.r), src = SRC[x.it.src], url = x.it.src === "nces" ? D.digest.url : src[1];
    $("path-h").textContent = x.it.name + ": work time at " + YARD[yard].name;
    $("path-cap").textContent = x.it.sub + ". Each point is the price in one " + (x.f === "M" ? "month" : x.f === "Q" ? "quarter (three months)" : "school year") + " divided by " + YARD[yard].name + (x.f === "M" ? " in that month" : " averaged over the same months") + ", in " + u.name + " of work.";
    MM.key($("path-key"), [[c, "Work time for " + lower(x.it.name) + ", in " + u.name + (x.r < 0.995 ? " (less than at the start)" : x.r > 1.005 ? " (more than at the start)" : ""), 1]]);
    function draw() {
      var w = Math.max(280, box.clientWidth), small = w < 560, ht = small ? 260 : 360, mL = 52, mR = small ? 14 : 28, mT = 30, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var top = x.hi.h * u.k, T = MM.ticks(0, top, small ? 4 : 6); if (T[T.length - 1] < top) T.push(+(T[T.length - 1] + (T[1] - T[0])).toFixed(6)); var hi = T[T.length - 1], td = stepDec(T);
      var X = function (t) { return mL + pw * (t - T0) / (T1 - T0); }, Y = function (v) { return mT + ph * (1 - v * u.k / hi); };
      box.textContent = "";
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": x.it.name + ", work time at " + YARD[yard].name + ", " + perName(x.good[0].lab, x.f) + " to " + perName(x.last.lab, x.f) + ". " + work(x.then.hr) + " at the start, " + work(x.now.hr) + " now. The table below has figures for every fifth year." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v / u.k), y2: Y(v / u.k), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v / u.k) + 4, "text-anchor": "end", "data-v": v }); t.textContent = MM.num(v, td); svg.appendChild(t); });
      var ut = s("text", { x: 4, y: 12, "class": "hw-unit" }); ut.textContent = u.name.charAt(0).toUpperCase() + u.name.slice(1) + " of work"; svg.appendChild(ut);
      for (var y = T0; y <= T1; y += small ? 10 : 5) { var xx = X(y); svg.appendChild(s("line", { x1: xx, x2: xx, y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); var tx = s("text", { x: xx, y: ht - 6, "text-anchor": "middle" }); tx.textContent = y; svg.appendChild(tx); }
      var d = "", pen = false; x.pts.forEach(function (p) { if (p.h == null) { pen = false; return; } d += (pen ? "L" : "M") + X(p.t).toFixed(1) + " " + Y(p.h).toFixed(1); pen = true; });
      svg.appendChild(s("path", { d: d, "class": "ln", style: "stroke:" + c }));
      svg.appendChild(s("circle", { cx: X(x.last.t), cy: Y(x.last.h), r: 4.5, "class": "dot", style: "fill:" + c }));
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }), mark = s("circle", { r: 4, "class": "dot", style: "fill:" + c, visibility: "hidden" }); svg.appendChild(cross); svg.appendChild(mark);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), t = T0 + (e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * (T1 - T0), best = x.good[0], bd = 1e9;
        x.good.forEach(function (p) { var dd = Math.abs(p.t - t); if (dd < bd) { bd = dd; best = p; } });
        cross.setAttribute("x1", X(best.t)); cross.setAttribute("x2", X(best.t)); cross.setAttribute("visibility", "visible");
        mark.setAttribute("cx", X(best.t)); mark.setAttribute("cy", Y(best.h)); mark.setAttribute("visibility", "visible");
        MM.showTip(MM.tipBox(perName(best.lab, x.f), work(best.h) + " of work", "Price " + money(best.p), YARD[yard].short + " " + money(best.w) + " an hour"), e.clientX, r.top + mT * r.height / ht + 46);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); mark.setAttribute("visibility", "hidden"); MM.hideTip(); });
    }
    draw();
    if (window.ResizeObserver && !box._hwObs) { var lw = box.clientWidth; box._hwObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._hwDraw(); } }); box._hwObs.observe(box); }
    box._hwDraw = draw;
    var gaps = x.pts.filter(function (p) { return p.p == null; }).map(function (p) { return perName(p.lab, x.f); });
    $("path-read").textContent = work(x.then.hr).replace(/^./, function (ch) { return ch.toUpperCase(); }) + " of work in " + span(x.then.a, x.then.b, x.f) + " (" + money(x.then.price) + " at " + wageWords(x.then, x.f, true) + ") and " + work(x.now.hr) + " in " + span(x.now.a, x.now.b, x.f) + " (" + money(x.now.price) + " at " + wageWords(x.now, x.f, true) + "): " + chg(x.r) + ". The most in the record was " + work(x.hi.h) + " in " + perIn(x.hi.lab, x.f) + "; the least was " + work(x.lo.h) + " in " + perIn(x.lo.lab, x.f) + "." + (gaps.length ? " The source published no price for " + (gaps.length > 4 ? list(gaps.slice(0, 3).concat([(gaps.length - 3) + " other " + (x.f === "M" ? "months" : "periods")])) : list(gaps)) + "; the line has a gap there." : "");
    $("path-note").textContent = NOTE[x.it.k] || "";
    var sl = $("path-src"); sl.textContent = ""; sl.appendChild(document.createTextNode("Sources: price from "));
    sl.appendChild(url ? h("a", { href: url, target: "_blank", rel: "noopener", text: src[0] + (x.it.src === "nces" ? ", " + D.digest.year + " edition" : "") }) : document.createTextNode(src[0]));
    sl.appendChild(document.createTextNode(D.items[x.it.k].id ? " (series " + D.items[x.it.k].id + ")" : ""));
    sl.appendChild(document.createTextNode("; " + (yard === "avg" ? "wage from the Bureau of Labor Statistics (series " + D.wage.id + ")" : "minimum wage from the Department of Labor") + ". Data through " + perIn(x.last.lab, x.f) + "."));
    /* every fifth year as a table */
    var tb = $("path-tbl"); tb.textContent = "";
    x.good.forEach(function (p, i) {
      var y = +String(p.lab).slice(0, 4), first = x.f === "A" || (x.f === "Q" ? p.lab.slice(6) === "1" : p.lab.slice(5) === "01");
      if (!((first && y % 5 === 0) || i === 0 || i === x.good.length - 1)) return;
      tb.appendChild(h("tr", null, h("td", { text: perName(p.lab, x.f) }), h("td", { cls: "n", text: money(p.p) }), h("td", { cls: "n", text: money(p.w) }), h("td", { cls: "n", text: work(p.h, true) })));
    });
    Array.prototype.forEach.call($("chips").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-k") === sel ? "true" : "false"); });
  }
  var NOTE = {
    gas: "The price is for regular unleaded at the pump, taxes included. How much gasoline a household needs has changed too: cars now go farther on a gallon than they did in 1980.",
    eggs: "Egg prices jump when flocks are lost to bird flu, so single months can sit far from the long-run level.",
    milk: "The Bureau of Labor Statistics has published this gallon price only since July 1995.",
    beef: "The Bureau of Labor Statistics has published this price only since January 1984.",
    bread: "The price is per pound. A store loaf is often a little more than a pound.",
    elec: "This is the price of one unit of electricity, not a monthly bill. A bill also depends on how much a home uses.",
    rent: "This is the rent asked for homes that are empty and on the market, half asking more and half less. It is not what sitting tenants pay, and the mix of homes on offer changes over time. The record starts in 1988. The Census Bureau changed how it counts in 1989, 1993 and 2002, so the years on either side of those dates are not exactly comparable. The survey was not taken in October 2025, so the last quarter of 2025 rests on two months.",
    home: "This is the price of the middle new house actually sold in each quarter, not of one fixed house. New houses today are larger on average and built to different standards than in 1980, and the price includes the land. Most buyers borrow, so the monthly cost also depends on interest rates, which this page does not show.",
    tuition: "These are average published prices for a full-time student paying the in-state or in-district rate, before grants and scholarships. Many students pay less than the published price. The table runs about two years behind.",
    college: "These are average published prices for a full-time student living on campus and paying the in-state or in-district rate, before grants and scholarships. Many students pay less. Meal plans were counted differently before 1986-87, so earlier years are not fully comparable." };

  function pick(k) { if (!R[yard][k]) return; sel = k; path(); }

  /* ---- the yardstick itself ---- */
  function wages() {
    var av = months.map(function (m) { return W[m]; }), mn = months.map(function (m) { return MN[m]; }), L = months.length - 1;
    if (av.some(function (v) { return v == null; }) || mn.some(function (v) { return v == null; })) { $("wage-read").textContent = "The wage series has a gap, so this chart is not drawn."; return; }
    MM.line($("wage"), { x: months, series: [{ name: "Average hourly wage", color: "var(--hw-avg)", v: av }, { name: "Federal minimum wage", color: "var(--hw-min)", v: mn }], pad: 0, mR: 230,
      fmt: function (v, axis) { return "$" + MM.num(v, axis ? (Math.abs(v - Math.round(v)) < 1e-6 ? 0 : Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? 1 : 2) : 2); }, xTick: function (lab) { var y = +lab.slice(0, 4); return lab.slice(5) === "01" && y % 5 === 0 ? String(y) : null; }, tipTitle: function (lab) { return perName(lab, "M"); },
      aria: "Average hourly wage and federal minimum wage, dollars an hour, monthly from " + perName(months[0], "M") + " to " + perName(months[L], "M") + "." });
    MM.key($("wage-key"), [["var(--hw-avg)", "Average hourly wage, production and nonsupervisory workers: " + money(av[L]) + " an hour", 1], ["var(--hw-min)", "Federal minimum wage: " + money(mn[L]) + " an hour", 1]]);
    var lastChange = D.min[D.min.length - 1], p = lastChange[0].split("-");
    $("wage-read").textContent = "The average hourly wage was " + money(av[0]) + " in " + perName(months[0], "M") + " and " + money(av[L]) + " in " + perName(months[L], "M") + ", " + MM.num(av[L] / av[0], 1) + " times as many dollars. The federal minimum wage went from " + money(mn[0]) + " to " + money(mn[L]) + ", " + MM.num(mn[L] / mn[0], 1) + " times. It was " + MM.pct(100 * mn[0] / av[0], 0) + " of the average wage at the start and is " + MM.pct(100 * mn[L] / av[L], 0) + " of it now. It last changed on " + MON[+p[1] - 1] + " " + (+p[2]) + ", " + p[0] + ". These are dollars of the day, not adjusted for prices; the rest of this page is what does that, one item at a time.";
  }

  function toggle() {
    Array.prototype.forEach.call(document.querySelectorAll(".hw-yard button"), function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-y") === yard ? "true" : "false");
      if (b._hw) return; b._hw = true;
      b.addEventListener("click", function () { var y = b.getAttribute("data-y"); if (y === yard) return; yard = y; toggle(); glance(); rows(); chips(); if (!R[yard][sel]) sel = have(R[yard])[0].it.k; path(); });
    });
  }

  MM.load("../data/hours-of-work.json", [prep, stamp, toggle, glance, rows, chips, path, wages]);
})();
