/* pilots-and-planes page: reads ../data/pilots-and-planes.json and draws everything. Uses MM from tools-shared/kit.js.
   Every number on the page is one of three things: a figure published by the FAA (airmen workbook, general aviation survey, aerospace
   forecast, medical handbook, BasicMed report), a calculation from those figures that the page names (a share, a sum, a difference),
   or a result of the aging-out model in the data file, which is labelled a calculation each time it appears. Nothing is a forecast of
   ours; the FAA's own forecast is shown as the FAA's. Years come from the data file, never from this file.
   Colors: blue = pilots, amber = the earlier years or a comparison, teal = aircraft, grey = context. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var D, A, GA, FC, MD, M, SC = {}, Y0, AGEY, BN = ["14-15", "16-19", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65-69", "70-74", "75-79", "80+"];
  function num(v, d) { return MM.num(v, d == null ? 0 : d); }
  function pc(v, d) { return MM.num(v, d == null ? 0 : d) + "%"; }
  function r100(v) { return Math.round(v / 100) * 100; }
  function r1000(v) { return Math.round(v / 1000) * 1000; }
  function sum(a) { return a.reduce(function (t, v) { return t + v; }, 0); }
  function era(y) { var d = y % 10, dec = y - d; return (d <= 3 ? "early " : d <= 6 ? "mid-" : "late ") + dec + "s"; }
  function win(w) { return "about " + w[0] + " to " + w[1]; }
  function ageIx(lo) { return BN.indexOf(lo); }
  function PL(y) { return M.privateLike[String(y)]; }
  function cat(y, k) { return A.ages[String(y)][k]; }
  function pay(y) { return cat(y, "commercial").map(function (v, i) { return v + cat(y, "atp")[i]; }); }
  function from(arr, lo) { return sum(arr.slice(ageIx(lo))); }
  function li(ul, t) { ul.appendChild(h("li", { text: t })); }
  var BRK, IMAX;   // BRK: the year of the break in the FAA tables (from the data file); IMAX: last index the timeline charts draw
  function builtTxt(b) { return /^-\d+$/.test(b) ? b.slice(1) + " or earlier" : b.replace("-", " to "); }
  function ageTxt(a) { return a.replace(" and over", " or more"); }
  function chg(c) { return (c >= 0 ? "up " : "down ") + pc(Math.abs(100 * c), 0); }
  function rngTxt(vals) { var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals); return "about " + num(r100(lo)) + " to " + num(r100(hi)); }
  function inWin(arr, w) { return arr.slice(w[0] - Y0 - 1, w[1] - Y0); }   // stops[i] happens during year Y0+1+i
  function ii(a, y) { return a.years.indexOf(y); }
  function nice(max, want) {
    var mag = Math.pow(10, Math.floor(Math.log(max / want) / Math.LN10)), step = mag, m = [1, 2, 2.5, 5, 10], i, t = [], v;
    for (i = 0; i < m.length; i++) { step = m[i] * mag; if (max / step <= want) break; }
    for (v = 0; v <= max * 1.0001; v += step) t.push(+v.toFixed(6));
    return { t: t, top: t[t.length - 1] < max ? t[t.length - 1] + step : t[t.length - 1] };
  }
  function txt(svg, x, y, t, cls, anchor) { var e = s("text", { x: +x.toFixed(1), y: +y.toFixed(1), "class": cls || "" }); if (anchor) e.setAttribute("text-anchor", anchor); e.textContent = t; svg.appendChild(e); return e; }
  function kfmt(v) { return v === 0 ? "0" : (v >= 1000 ? num(v / 1000, v % 1000 ? 1 : 0).replace(/\.0$/, "") + "k" : String(v)); }

  /* ---------- resize-aware charts ---------- */
  var BOXES = [], pend = false;
  function redrawAll() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; BOXES.forEach(function (b) { b.fn(); }); }); }
  function reg(id, fn) {
    var box = $(id); BOXES.push({ box: box, fn: fn }); fn();
    if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; redrawAll(); } }).observe(box); }
  }
  function geom(box, hFull, hSmall, mT, mB, X0, X1) {
    var w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, g = { w: w, small: small, mL: small ? 40 : 54, mR: small ? 12 : 22, mT: mT, mB: mB };
    g.pw = w - g.mL - g.mR; g.ht = small ? hSmall : hFull; g.ph = g.ht - mT - mB;
    g.X = function (t) { return g.mL + g.pw * (t - X0) / (X1 - X0); }; g.X0 = X0; g.X1 = X1;
    return g;
  }
  function newSvg(box, g, aria) { var svg = s("svg", { viewBox: "0 0 " + g.w + " " + g.ht, width: g.w, height: g.ht, role: "img", "aria-label": aria || "" }); box.textContent = ""; box.appendChild(svg); return svg; }
  function yAxis(svg, g, top, want, fmt) {
    var Y = function (v) { return g.mT + g.ph * (1 - v / top); };
    nice(top, want).t.forEach(function (v) { var yy = Y(v); svg.appendChild(s("line", { x1: g.mL, x2: g.mL + g.pw, y1: yy, y2: yy, "class": v === 0 ? "zero" : "grid" })); txt(svg, g.mL - 7, yy + 4, fmt(v), "", "end"); });
    return Y;
  }
  function bandRect(svg, g, w, label) {
    var x0 = g.X(w[0] - 1), x1 = g.X(w[1]);
    svg.appendChild(s("rect", { x: x0, y: g.mT, width: x1 - x0, height: g.ph, "class": "pp-win" }));
    svg.appendChild(s("line", { x1: x0, x2: x1, y1: g.mT, y2: g.mT, "class": "pp-winline" }));
    if (label) { var wd = label.length * 6.4, anchor = x0 + wd > g.w - 4 ? "end" : "start"; txt(svg, anchor === "end" ? x1 : x0, g.mT - 7, label, "pp-wl", anchor); }
  }
  /* the shared year axis for the model charts: end of year t on the grid line for t */
  function yearTicks(svg, g) {
    var y0 = g.mT + g.ph, lastEnd = -99;
    for (var t = Math.ceil(g.X0 / 10) * 10; t <= g.X1; t += 10) {
      var xx = g.X(t); svg.appendChild(s("line", { x1: xx, x2: xx, y1: y0, y2: y0 + 5, "class": "zero" }));
      if (xx - 16 < lastEnd + 6 || xx + 16 > g.w) continue; lastEnd = xx + 16; txt(svg, xx, y0 + 18, String(t), "pp-yr", "middle");
    }
    var xs = g.X(g.X0); svg.appendChild(s("line", { x1: xs, x2: xs, y1: y0, y2: y0 + 5, "class": "zero" }));
    if (g.X(Math.ceil(g.X0 / 10) * 10) - xs > 40) txt(svg, xs, y0 + 18, String(g.X0), "pp-yr", "start");
  }
  function youngest(svg, g) {   // under the years: the age of the youngest person in the group that year
    var y0 = g.mT + g.ph; txt(svg, 2, y0 + 35, g.small ? "age" : "youngest", "pp-age", "start");
    for (var t = Math.ceil(g.X0 / 10) * 10; t <= g.X1; t += 10) { var xx = g.X(t); if (xx + 14 > g.w) continue; txt(svg, xx, y0 + 35, String(M.minAge + t - Y0), "pp-age", "middle"); }
  }

  /* ---------- readouts shared by the three timeline charts ---------- */
  var IDX = 0, ROS = [], CH = [], KEYBOXES = [];
  function setIdx(i) { IDX = Math.max(0, Math.min(IMAX, i)); CH.forEach(function (c) { c(IDX); }); ROS.forEach(function (f) { f(IDX); }); }
  function wire(box, svg, g, c) {
    var hit = s("rect", { x: g.mL, y: g.mT - 2, width: g.pw, height: g.ph + 4, fill: "transparent" }); svg.appendChild(hit);
    function idxOf(e) { var r = svg.getBoundingClientRect(), f = (e.clientX - r.left) * (g.w / r.width); return Math.round((f - g.mL) / g.pw * (g.X1 - g.X0)) - 0; }
    hit.addEventListener("pointermove", function (e) { setIdx(idxOf(e)); }); hit.addEventListener("pointerdown", function (e) { setIdx(idxOf(e)); });
    var mark = function (i) { var xx = g.X(Y0 + i); c.setAttribute("x1", xx); c.setAttribute("x2", xx); c.setAttribute("visibility", "visible"); };
    CH.push(mark); mark(IDX);
  }
  function crossLine(svg, g) { var c = s("line", { y1: g.mT - 2, y2: g.mT + g.ph, "class": "cross", visibility: "hidden" }); svg.appendChild(c); return c; }

  /* ---------- stamp, deck, tile ---------- */
  function stamp() {
    $("stamp").textContent = "Data: pilots, FAA U.S. Civil Airmen Statistics, " + A.asOf + "; aircraft, FAA General Aviation and Part 135 Activity Survey, calendar year " + GA.year + "; the FAA’s own forecast, Aerospace Forecast " + FC.fileYear + "; medical records, FAA handbook for " + MD.handbook.year + " and FAA report on BasicMed (" + MD.basicmed.issued + ").";
    var st = D.status || {}, names = { airmen: "pilot counts", ga: "aircraft survey", forecast: "FAA forecast" }, late = Object.keys(names).filter(function (k) { return st[k] && st[k] !== "ok"; }).map(function (k) { return names[k]; });
    if (late.length) $("stamp").textContent += " Not refreshed at the last check, so these show the last good numbers: " + late.join(", ") + ".";
  }
  function oldShare(y) { var p = PL(y); return 100 * from(p, "65-69") / sum(p); }
  function deck() {
    var t = A.totals, n = sum(A.ages[String(A.year)].total);
    $("deck").textContent = "The FAA counts " + num(n) + " active pilots by age. This follows the older ones.";
    $("hero-cap").textContent = window.innerWidth < 600 ? "People who fly for themselves (private, sport and recreational pilots), aged " + M.minAge + " or over at the end of " + A.year + ". Pilots stand in for owners, whose ages are not public." : "Private, sport and recreational pilots (the ones who fly for themselves) aged " + M.minAge + " or over at the end of " + A.year + ". Pilots stand in for aircraft owners, whose ages are not public. Newcomers are not added."
  }
  function tile() {
    var y = A.year, p = PL(y), tot = sum(p), old = from(p, "65-69");
    $("g-a").textContent = pc(oldShare(y), 0);
    $("g-a-say").textContent = "of the private, sport and recreational pilots the FAA counts as active are aged 65 or over (" + num(old) + " of " + num(tot) + ", " + A.asOf + "). “Active” is the FAA’s count: a certificate plus a valid medical for those who must have one. Sport and glider pilots need no FAA medical, so they stay in the count.";
    var p0 = PL(AGEY[0]), o0 = 100 * from(p0, "65-69") / sum(p0), pk = 0, pkY = AGEY[0];
    AGEY.forEach(function (yy) { var v = 100 * from(PL(yy), "65-69") / sum(PL(yy)); if (v > pk) { pk = v; pkY = yy; } });
    $("g-a-delta").textContent = "In " + AGEY[0] + " it was " + pc(o0, 0) + ". The FAA publishes pilots by age, not aircraft owners by age, so this is the closest public measure of who holds the certificate.";
  }

  /* ---------- the hero timeline ---------- */
  function hero() {
    var box = $("hero-chart"), S = SC.base, al = S.alive, sm = S.summary, N = al.length, X0 = Y0, X1 = sm.gone99 + 3, st = S.stops;
    var MS = [[.5, "Half gone", sm.half], [.75, "3 in 4 gone", sm.gone75], [.9, "9 in 10 gone", sm.gone90]];
    var inW = st.slice(sm.window[0] - Y0 - 1, sm.window[1] - Y0), lo = Math.min.apply(null, inW), hi = Math.max.apply(null, inW);
    var rng = "about " + num(r100(lo)) + " to " + num(r100(hi)) + " a year";
    function draw() {
      var g = geom(box, 400, 330, 16, 56, X0, X1), small = g.small, top = nice(al[0], 4).top, svg = newSvg(box, g, box.getAttribute("data-aria"));
      var Y = yAxis(svg, g, top, 4, function (v) { return v === 0 ? "0" : kfmt(v); });
      bandRect(svg, g, sm.window, null);
      var pts = []; for (var i = 0; i < N && Y0 + i <= X1; i++) pts.push([g.X(Y0 + i), Y(al[i])]);
      var ln = pts.map(function (q, k) { return (k ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join("");
      svg.appendChild(s("path", { d: ln + "L" + pts[pts.length - 1][0].toFixed(1) + " " + Y(0) + "L" + g.X(X0).toFixed(1) + " " + Y(0) + "Z", "class": "pp-area", style: "fill:var(--pp-a)" }));
      svg.appendChild(s("path", { d: ln, "class": "ln", style: "stroke:var(--pp-a)", "stroke-width": 3 }));
      // start label, inside the area
      var lx = g.mL + 8, ly = Y(0) - 40, lw = small ? 112 : 230;
      txt(svg, lx, ly, num(r100(al[0])) + (small ? "" : " pilots"), "pp-big"); txt(svg, lx, ly + 17, (small ? "aged " + M.minAge + "+, " : "aged " + M.minAge + " or over at the end of ") + Y0, "pp-sub");
      // milestones
      var LB = MS.map(function (m) {
        var k = m[2] - Y0, tx = g.X(m[2]), ty = Y(al[k]), l2 = "by the " + era(m[2]), w = Math.max(m[1].length * 7.6, l2.length * 6.3), edge = tx + 11 + w > g.mL + g.pw;
        return { m: m, tx: tx, ty: ty, lx: edge ? tx - 11 - w : tx + 11, edge: edge, w: w, dy: 0 };
      });
      if (!small) LB.forEach(function (o, i) {
        [0, 42, 84].some(function (dy) { o.dy = dy; var y1 = o.ty - dy - 36, y2 = o.ty - dy; return !LB.slice(0, i).some(function (p) { return o.lx < p.lx + p.w + 2 && p.lx < o.lx + o.w + 2 && y1 < p.ty - p.dy && p.ty - p.dy - 36 < y2; }); });
      });
      LB.forEach(function (o, n) {
        svg.appendChild(s("line", { x1: o.tx, x2: o.tx, y1: o.ty, y2: (o.tx < lx + lw && o.ty < ly - 22) ? ly - 22 : Y(0), "class": "pp-drop" }));
        if (small) { svg.appendChild(s("circle", { cx: o.tx, cy: o.ty, r: 10, "class": "pp-mk" })); txt(svg, o.tx, o.ty + 4.5, String(n + 1), "pp-num", "middle"); }
        else {
          svg.appendChild(s("circle", { cx: o.tx, cy: o.ty, r: 5.5, "class": "pp-mk" }));
          if (o.dy) svg.appendChild(s("line", { x1: o.tx, x2: o.tx, y1: o.ty, y2: o.ty - o.dy - 18, "class": "pp-drop" }));
          var ax = o.edge ? o.tx - 11 : o.lx;
          txt(svg, ax, o.ty - 22 - o.dy, o.m[1], "pp-ml", o.edge ? "end" : null); txt(svg, ax, o.ty - 6 - o.dy, "by the " + era(o.m[2]), "pp-mt", o.edge ? "end" : null);
        }
      });
      // the busiest years
      var bx = g.X(sm.window[0] - 1);
      if (small) { txt(svg, bx + 4, g.mT + 15, "Most stop each", "pp-wl"); txt(svg, bx + 4, g.mT + 30, "year: " + sm.window[0] + "–" + String(sm.window[1]).slice(2), "pp-wl"); }
      else { txt(svg, bx + 10, g.mT + 20, "Most stopping each year: " + win(sm.window), "pp-wl"); txt(svg, bx + 10, g.mT + 38, rng + " (a calculation)", "pp-wt"); }
      yearTicks(svg, g); youngest(svg, g);
      var c = crossLine(svg, g); wire(box, svg, g, c);
    }
    reg("hero-chart", draw);
    var ol = $("hero-list"); ol.textContent = "";
    MS.forEach(function (m) { ol.appendChild(h("li", null, h("span", null, h("b", { text: m[1] + " by the " + era(m[2]) }), " (end of " + m[2] + "; " + num(r100(al[m[2] - Y0])) + " left)"))); });
    $("hero-band").textContent = "Most stopping each year: " + win(sm.window) + " (a calculation), " + rng + ". It is the most from the latest count on, because every year the group is smaller.";
    box.setAttribute("data-aria", "Chart: private, sport and recreational pilots aged " + M.minAge + " or over at the end of " + Y0 + ", " + num(r100(al[0])) + " people, still counted as active each year. Half gone by the " + era(sm.half) + ", three in four by the " + era(sm.gone75) + ", nine in ten by the " + era(sm.gone90) + ". Most stopping each year: " + win(sm.window) + ".");
    var ro = $("hero-ro");
    function fill(i) {
      var y = Y0 + i; ro.textContent = "";
      [["Year", i === 0 ? "End of " + y + " (latest count)" : "End of " + y], ["Still counted as active", num(r100(al[i]))], ["Stopped during the year", i === 0 ? "n/a (the start)" : num(r100(st[i - 1]))], ["Share gone so far", pc(100 * (1 - al[i] / al[0]), 0)]].forEach(function (c) { ro.appendChild(h("div", null, h("span", { text: c[0] }), h("b", { text: c[1] }))); });
    }
    ROS.push(fill); fill(0);
  }

  /* ---------- Question 1: how many pilots, what kinds ---------- */
  function certs() {
    var y = A.year, ti = A.totals.years.indexOf(y), t = A.totals, tot = t.total[ti], av = A.avgAge, ai = av.years.indexOf(y);
    var rows = [
      ["Students", "student", t.student[ti], "Hold a student certificate. Since April 2016 these no longer expire, so the count builds up and includes people who stopped training long ago (see the note below)."],
      ["Fly for themselves", "self", self, "Private, sport and recreational pilots: they may carry passengers but may not be paid to fly. The FAA does not record who owns an aircraft."],
      ["Licensed to fly for pay: commercial", "commercial", t.commercial[ti], "Commercial pilots, including helicopter and glider pilots whose highest certificate is commercial."],
      ["Licensed to fly for pay: airline transport", "atp", t.atp[ti], "The highest certificate, needed to captain an airline aircraft."]
    ];
    // the four groups come from the age table so they add to the total
    var ages = A.ages[String(y)], gv = { student: sum(ages.student), self: sum(PL(y)), commercial: sum(ages.commercial), atp: sum(ages.atp) };
    var colr = { student: "var(--pp-d)", self: "var(--pp-a)", commercial: "var(--pp-b)", atp: "var(--pp-c)" };
    var box = $("cert-rows"); box.textContent = ""; var all = sum(ages.total) || tot;
    box.appendChild(h("div", { cls: "pp-rowh" }, h("span", { text: "Kind of certificate" }), h("span", { text: "Pilots" }), h("span", { text: "Share of all active pilots" })));
    var stk = h("div", { cls: "pp-stk", role: "img", "aria-label": "Share of active pilots by kind of certificate" });
    rows.forEach(function (r) {
      var v = gv[r[1]], k = r[1];
      box.appendChild(h("div", { cls: "pp-row" }, h("div", { cls: "pp-rn" }, h("b", { text: r[0] }), h("span", { text: r[3] })), h("div", { cls: "pp-rv" }, h("b", { text: num(v) }), h("span", { text: "average age " + num(av[k === "self" ? "private" : k][ai], 1) + (k === "self" ? " (private)" : "") })),
        h("div", { cls: "pp-bar1" }, h("i", { style: "width:" + (100 * v / all).toFixed(2) + "%;background:" + colr[k] }), h("b", { text: pc(100 * v / all, 0) }))));
    });
    box.appendChild(h("div", { cls: "pp-row tot" }, h("div", { cls: "pp-rn" }, h("b", { text: "All active pilots" }), h("span", { text: "Flight instructors (" + num(t.cfi[ti]) + ") and remote (drone) pilots (" + num(t.remote[ti]) + ") hold these certificates as well; the FAA does not add them in, so neither do we." })), h("div", { cls: "pp-rv" }, h("b", { text: num(all) })), h("div")));
    var pay2 = gv.commercial + gv.atp, rd = $("cert-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: "Of the " + num(all) + " pilots the FAA counts as active, " + num(pay2) + " (" + pc(100 * pay2 / all, 0) + ") are licensed to fly for pay, " + num(gv.self) + " (" + pc(100 * gv.self / all, 0) + ") fly for themselves, and " + num(gv.student) + " (" + pc(100 * gv.student / all, 0) + ") hold a student certificate." }));
    var s0 = t.student[0], sy = t.years[0];
    rd.appendChild(h("p", { text: "About the student count: the FAA says that since April 2016 new student certificates have no expiry date, which “generates a cumulative increase in the numbers”. Students were " + num(s0) + " in " + sy + " and " + num(t.student[ti]) + " in " + y + ". Treat it as certificates held, not as people currently learning to fly. Original student certificates issued in " + y + ": " + num(A.issued.student[A.issued.years.indexOf(y)]) + "." }));
    rd.appendChild(h("p", { text: "Commercial versus general aviation: pilots are counted by certificate, not by what they fly, so the FAA tables cannot split pilots into airline and general aviation. The aircraft side, below, does split general aviation aircraft by use." }));
    var wd = $("cert-def"); wd.textContent = A.definition;
  }

  /* the age spread */
  var AGE_GROUPS = [["self", "Fly for themselves", function (y) { return PL(y); }, "private, sport and recreational pilots"], ["pay", "Licensed to fly for pay", function (y) { return pay(y); }, "commercial and airline transport pilots"], ["student", "Students", function (y) { return cat(y, "student"); }, "student certificates"]];
  var AGE_SEL = 0;
  function ageChart() {
    var tabs = $("age-tabs"); tabs.textContent = "";
    AGE_GROUPS.forEach(function (gr, i) {
      var b = h("button", { type: "button", cls: "pp-tab", "aria-pressed": i === AGE_SEL ? "true" : "false", text: gr[1] });
      b.addEventListener("click", function () { AGE_SEL = i; Array.prototype.forEach.call(tabs.children, function (x, k) { x.setAttribute("aria-pressed", k === i ? "true" : "false"); }); drawAge(); ageText(); });
      tabs.appendChild(b);
    });
    var box = $("age-chart"); reg("age-chart", drawAge); ageText(); ageTable();
  }
  function ageVals(y) { return AGE_GROUPS[AGE_SEL][2](y); }
  function drawAge() {
    var box = $("age-chart"), y = A.year, y0 = AGEY[0], v = ageVals(y), c = ageVals(y0), gr = AGE_GROUPS[AGE_SEL];
    var w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, mL = small ? 40 : 54, mR = small ? 8 : 16, mT = 14, mB = 44, ht = small ? 270 : 340, pw = w - mL - mR, ph = ht - mT - mB, n = v.length, bw = pw / n;
    var top = nice(Math.max(Math.max.apply(null, v), Math.max.apply(null, c)) * 1.08, 5).top, Y = function (q) { return mT + ph * (1 - q / top); };
    var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Bar chart: " + gr[3] + " by age group at the end of " + y + ", with " + y0 + " shown for comparison." });
    box.textContent = ""; box.appendChild(svg);
    nice(top, 5).t.forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": t === 0 ? "zero" : "grid" })); txt(svg, mL - 7, Y(t) + 4, kfmt(t), "", "end"); });
    v.forEach(function (q, i) {
      var x = mL + i * bw, old = i >= ageIx("65-69");
      svg.appendChild(s("rect", { x: x + bw * .16, y: Y(q), width: bw * .68, height: Math.max(0, Y(0) - Y(q)), rx: 2, "class": "pp-bar" + (old ? " old" : "") }));
      var lab = BN[i]; if (bw < 46) lab = lab === "80+" ? "80+" : lab.slice(0, 2); if (bw < 22 && i % 2 === 1 && i < n - 1) lab = "";
      if (lab) txt(svg, x + bw / 2, Y(0) + 16, lab, "pp-ax", "middle");
    });
    var pts = c.map(function (q, i) { return (i ? "L" : "M") + (mL + (i + .5) * bw).toFixed(1) + " " + Y(q).toFixed(1); }).join("");
    svg.appendChild(s("path", { d: pts, "class": "ln pp-cmpln" })); c.forEach(function (q, i) { svg.appendChild(s("circle", { cx: mL + (i + .5) * bw, cy: Y(q), r: 3.2, "class": "pp-cmpdot" })); });
    txt(svg, mL + pw / 2, ht - 6, small ? "Age group, youngest age shown" : "Age group at the end of " + y + " (years)", "pp-axcap", "middle");
    v.forEach(function (q, i) {
      var r = s("rect", { x: mL + i * bw, y: mT, width: bw, height: ph, fill: "transparent", tabindex: "-1" }); svg.appendChild(r);
      MM.tipOn(r, function () { return MM.tipRows("Age " + BN[i].replace("-", " to ").replace("80+", "80 and over") + ", end of " + y, [["var(--pp-a)", String(y), num(q)], ["var(--ink-3)", String(y0), num(c[i])]]); });
    });
  }
  function ageText() {
    var y = A.year, y0 = AGEY[0], v = ageVals(y), c = ageVals(y0), gr = AGE_GROUPS[AGE_SEL], tot = sum(v), tot0 = sum(c), pk = v.indexOf(Math.max.apply(null, v)), pk0 = c.indexOf(Math.max.apply(null, c));
    var key = $("age-key"); MM.key(key, [["var(--pp-a)", "Bars: " + y, false], ["var(--ink-3)", "Dots and line: " + y0, true]]);
    var rd = $("age-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: "The biggest age group among " + gr[3] + " is " + BN[pk].replace("-", " to ").replace("80+", "80 and over") + " in " + y + ", with " + num(v[pk]) + " pilots; in " + y0 + " it was " + BN[pk0].replace("-", " to ").replace("80+", "80 and over") + ". " + pc(100 * from(v, "65-69") / tot, 0) + " are 65 or older in " + y + ", against " + pc(100 * from(c, "65-69") / tot0, 0) + " in " + y0 + ". " + pc(100 * sum(v.slice(0, ageIx("40-44"))) / tot, 0) + " are under 40, against " + pc(100 * sum(c.slice(0, ageIx("40-44"))) / tot0, 0) + "." }));
    var cnt = tot - tot0; rd.appendChild(h("p", { text: "Counts: " + num(tot0) + " in " + y0 + ", " + num(tot) + " in " + y + " (" + (cnt >= 0 ? "up " : "down ") + num(Math.abs(cnt)) + "). The first two groups cover fewer years of age (14 to 15, 16 to 19) and the last has no upper limit, so bars are not all five years wide." }));
  }
  function ageTable() {
    var tb = $("age-tbl"), y = A.year, y0 = AGEY[0], a = PL(y), a0 = PL(y0), b = pay(y), c = cat(y, "student"); tb.textContent = "";
    BN.forEach(function (l, i) { tb.appendChild(h("tr", { cls: i >= ageIx("65-69") ? "pp-hl" : "" }, h("td", { text: l.replace("-", " to ").replace("80+", "80 and over") }), h("td", { cls: "n", text: num(a[i]) }), h("td", { cls: "n", text: num(a0[i]) }), h("td", { cls: "n", text: num(b[i]) }), h("td", { cls: "n", text: num(c[i]) }))); });
    var hs = document.querySelectorAll("#age-tbl-head th.n"); hs[0].textContent = "Fly for themselves, " + y; hs[1].textContent = "Fly for themselves, " + y0; hs[2].textContent = "Licensed to fly for pay, " + y; hs[3].textContent = "Students, " + y;
  }

  function avgChart() {
    var av = A.avgAge, yrs = av.years, sers = [{ name: "Airline transport", color: "var(--pp-c)", v: av.atp }, { name: "Private", color: "var(--pp-a)", v: av.private }, { name: "Commercial", color: "var(--pp-b)", v: av.commercial }, { name: "All active pilots", color: "var(--pp-g)", v: av.total }];
    MM.line($("avg-chart"), { mR: 170, series: sers, x: yrs, fmt: function (v) { return num(v, 1); }, xTick: function (y, i) { return y % 5 === 0 || i === 0 ? String(y) : null; }, tipTitle: function (y) { return "Average age, end of " + y; }, aria: "Average age of active pilots by certificate, " + yrs[0] + " to " + yrs[yrs.length - 1], pad: 40, height: 300 });
    MM.key($("avg-key"), sers.map(function (q) { return [q.color, q.name, true]; }));
    var pv = av.private, pk = Math.max.apply(null, pv), pki = pv.indexOf(pk), last = pv[pv.length - 1], rd = $("avg-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: "The average private pilot was " + num(pk, 1) + " in " + yrs[pki] + " and is " + num(last, 1) + " in " + yrs[yrs.length - 1] + ". The average age of private pilots has fallen for " + (yrs.length - 1 - pki) + " years since, so the group as a whole did not simply get older. The airline transport average rose from " + num(av.atp[0], 1) + " in " + yrs[0] + " to " + num(av.atp[av.atp.length - 1], 1) + "." }));
    var u40 = function (yy) { var p = PL(yy); return 100 * sum(p.slice(0, ageIx("40-44"))) / sum(p); };
    var i10 = AGEY.indexOf(A.year - 10) >= 0 ? A.year - 10 : AGEY[0];
    rd.appendChild(h("p", { text: "One reason it can fall while individual pilots age: more young people took up flying. Private, sport and recreational pilots under 40 were " + pc(u40(i10), 0) + " of that group in " + i10 + " and are " + pc(u40(A.year), 0) + " in " + A.year + ". The average mixes the two ends, so it says little about the oldest pilots; the age chart above and the calculation below look at them directly." }));
  }

  function womenText() {
    var y = String(A.year), w = A.womenAges[y], pw = w.private.map(function (v, i) { return v + w.sport[i] + w.recreational[i]; }), a = PL(A.year), tb = $("wm-tbl"); tb.textContent = "";
    var tw = A.womenTotals, ti = tw.years.indexOf(A.year), tt = A.totals, tj = tt.years.indexOf(A.year);
    BN.forEach(function (l, i) { tb.appendChild(h("tr", null, h("td", { text: l.replace("-", " to ").replace("80+", "80 and over") }), h("td", { cls: "n", text: num(a[i]) }), h("td", { cls: "n", text: num(pw[i]) }), h("td", { cls: "n", text: a[i] ? pc(100 * pw[i] / a[i], 1) : "n/a" }))); });
    var rd = $("wm-read"); rd.textContent = "";
    var all = 100 * sum(pw) / sum(a), old = 100 * from(pw, "65-69") / from(a, "65-69"), old60 = 100 * from(pw, "60-64") / from(a, "60-64");
    rd.appendChild(h("p", { text: "Women hold " + pc(100 * tw.total[ti] / tt.total[tj], 0) + " of all active pilot certificates, but only " + pc(all, 1) + " of the private, sport and recreational ones, and " + pc(old, 1) + " of those held by people 65 and over. So the group in the theory is overwhelmingly men on this evidence: the FAA lists women separately and does not give a count of men, so “everyone else” is a fair reading but not a count of men." }));
    rd.appendChild(h("p", { text: "Nationality is not in these tables. The FAA counts certificate holders wherever they live: " + num(A.allTotal.total - A.usTotal.total) + " of the " + num(A.allTotal.total) + " active pilots have addresses outside the 50 states and U.S. areas, so “American” cannot be checked here." }));
  }

  /* ---------- Question 2: where ---------- */
  function where() {
    var st = A.states.slice().map(function (x) { return { n: x.name, self: x.private + x.misc, all: x.total, region: x.region }; }), us = A.usTotal, usSelf = us.private + us.misc;
    var byAll = st.slice().sort(function (a, b) { return b.all - a.all; }).slice(0, 10), bySelf = st.slice().sort(function (a, b) { return b.self - a.self; }).slice(0, 10);
    var ul = $("st-rows"); ul.textContent = "";
    var mx = bySelf[0].self;
    ul.appendChild(h("div", { cls: "pp-hb pp-hbh" }, h("span", { text: "State" }), h("span", { text: "Fly for themselves" }), h("b", { text: "Pilots" }), h("span", { cls: "c", text: "All active pilots" })));
    bySelf.forEach(function (x) { ul.appendChild(h("div", { cls: "pp-hb" }, h("span", { cls: "l", text: x.n }), h("span", { cls: "t" }, h("i", { style: "width:" + (100 * x.self / mx).toFixed(1) + "%" })), h("b", { text: num(x.self) }), h("span", { cls: "c", text: num(x.all) }))); });
    var t5 = sum(bySelf.slice(0, 5).map(function (x) { return x.self; })), rd = $("st-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: bySelf.slice(0, 5).map(function (x) { return x.n; }).join(", ") + " together hold " + num(t5) + " of the " + num(usSelf) + " private, sport and recreational pilots with a U.S. address (" + pc(100 * t5 / usSelf, 0) + "). Counts follow population, so large states lead; the table does not adjust for how many people live in each state." }));
    var top1 = byAll[0]; rd.appendChild(h("p", { text: top1.n + " has the most active pilots of all kinds (" + num(top1.all) + "). Counting by FAA region instead, the largest is the " + A.regions.slice().sort(function (a, b) { return b.total - a.total; })[0].name + " Region, with " + num(A.regions.slice().sort(function (a, b) { return b.total - a.total; })[0].total) + "." }));
    var tb = $("rg-tbl"); tb.textContent = "";
    A.regions.slice().sort(function (a, b) { return b.total - a.total; }).forEach(function (r) { tb.appendChild(h("tr", null, h("td", { text: r.name }), h("td", { cls: "n", text: num(r.total) }), h("td", { cls: "n", text: num(r.student) }), h("td", { cls: "n", text: num(r.private + r.misc) }), h("td", { cls: "n", text: num(r.commercial) }), h("td", { cls: "n", text: num(r.atp) }))); });
  }

  /* ---------- Question 3: the planes ---------- */
  var TYPE_ROWS = [["pistonSingle", "Single-engine piston airplanes"], ["pistonMulti", "Multi-engine piston airplanes"], ["turboprop", "Turboprop airplanes"], ["turbojet", "Jets"], ["rotorcraft", "Helicopters"], ["experimental", "Experimental and homebuilt"], ["lightSport", "Light-sport airplanes"], ["gliders", "Gliders"], ["balloons", "Balloons and airships"]];
  function fleet() {
    var T = GA.types, tot = T.all, box = $("fl-rows"); box.textContent = "";
    box.appendChild(h("div", { cls: "pp-rowh pp-rowh3" }, h("span", { text: "Kind of aircraft" }), h("span", { text: "Registered" }), h("span", { text: "Share the survey found active" })));
    TYPE_ROWS.concat([["all", "All aircraft"]]).forEach(function (r) {
      var v = T[r[0]]; if (!v) return; var tt = r[0] === "all";
      box.appendChild(h("div", { cls: "pp-row pp-row3" + (tt ? " tot" : "") }, h("div", { cls: "pp-rn" }, h("b", { text: r[1] })), h("div", { cls: "pp-rv" }, h("b", { text: num(v.registered) }), h("span", { text: num(v.active) + " active" })),
        h("div", { cls: "pp-bar1" }, h("i", { style: "width:" + v.percentActive + "%;background:var(--pp-t)" }), h("b", { text: pc(v.percentActive, 0) }))));
    });
    var P = GA.personal, rd = $("fl-read"); rd.textContent = ""; var piston = T.pistonSingle.registered + T.pistonMulti.registered;
    rd.appendChild(h("p", { text: "The FAA’s " + GA.year + " survey covers " + num(tot.registered) + " registered U.S. civil aircraft. It estimates " + num(r100(tot.active)) + " of them flew (" + pc(tot.percentActive, 0) + "), so about " + num(r100(tot.registered - tot.active)) + " did not. This is a sample survey, so every active figure is an estimate (the FAA gives the margin for each in its workbook)." }));
    rd.appendChild(h("p", { text: "Of the active aircraft, " + num(r100(P.all.personal)) + " (" + pc(100 * P.all.personal / P.all.active, 0) + ") were flown mainly for personal use. Among piston airplanes, " + pc(100 * P.pistonFixed.personal / P.pistonFixed.active, 0) + ". The FAA survey covers general aviation and on-demand charter; scheduled airline aircraft are not in it." }));
    var sr = GA.series, i0 = 0, il = sr.years.length - 1;
    rd.appendChild(h("p", { text: "The active piston airplane fleet was " + num(sr.pistonFixed[i0]) + " in " + sr.years[i0] + " and " + num(sr.pistonFixed[il]) + " in " + sr.years[il] + ". Active jets grew from " + num(sr.turbojet[i0]) + " to " + num(sr.turbojet[il]) + " over the same years. (No survey year appears for 2019 in this table.)" }));
  }
  var AGE_AC = 0;
  function aircraftAge() {
    var tabs = $("ac-tabs"); tabs.textContent = "";
    [["All aircraft", GA.ageAll], ["Single-engine piston airplanes", GA.ageSingle]].forEach(function (g, i) {
      var b = h("button", { type: "button", cls: "pp-tab", "aria-pressed": i === AGE_AC ? "true" : "false", text: g[0] });
      b.addEventListener("click", function () { AGE_AC = i; Array.prototype.forEach.call(tabs.children, function (x, k) { x.setAttribute("aria-pressed", k === i ? "true" : "false"); }); drawAc(); acText(); });
      tabs.appendChild(b);
    });
    reg("ac-chart", drawAc); acText();
    var tb = $("ac-tbl"); tb.textContent = "";
    GA.ageAll.forEach(function (r) { tb.appendChild(h("tr", null, h("td", { text: r.age === "Total All Aircraft" ? "Total" : ageTxt(r.age) + " years" }), h("td", { text: builtTxt(r.built) }), h("td", { cls: "n", text: num(r.registered) }), h("td", { cls: "n", text: num(r.active) }), h("td", { cls: "n", text: pc(r.percentActive, 0) }), h("td", { cls: "n", text: num(r.avgHours) }))); });
  }
  function acRows() { var a = AGE_AC ? GA.ageSingle : GA.ageAll; return a.slice(0, a.length - 1); }
  function drawAc() {
    var box = $("ac-chart"), rows = acRows(), w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, mL = small ? 40 : 54, mR = 10, mT = 12, mB = 46, ht = small ? 260 : 320, pw = w - mL - mR, ph = ht - mT - mB, n = rows.length, bw = pw / n;
    var top = nice(Math.max.apply(null, rows.map(function (r) { return r.registered; })) * 1.06, 5).top, Y = function (q) { return mT + ph * (1 - q / top); };
    var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Bar chart: registered and active aircraft by age of the aircraft, " + GA.year + "." });
    box.textContent = ""; box.appendChild(svg);
    nice(top, 5).t.forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": t === 0 ? "zero" : "grid" })); txt(svg, mL - 7, Y(t) + 4, kfmt(t), "", "end"); });
    rows.forEach(function (r, i) {
      var x = mL + i * bw; svg.appendChild(s("rect", { x: x + bw * .14, y: Y(r.registered), width: bw * .72, height: Math.max(0, Y(0) - Y(r.registered)), rx: 2, "class": "pp-bar2" }));
      svg.appendChild(s("rect", { x: x + bw * .14, y: Y(r.active), width: bw * .72, height: Math.max(0, Y(0) - Y(r.active)), rx: 2, "class": "pp-bar3" }));
      var lab = r.age.replace(" and over", "+").replace(" to ", "-"); if (bw < 40) lab = i % 2 === 0 ? lab.split("-")[0] + (lab.indexOf("+") > 0 ? "+" : "") : ""; if (lab) txt(svg, x + bw / 2, Y(0) + 15, lab.replace("+", "+"), "pp-ax", "middle");
      var hit = s("rect", { x: x, y: mT, width: bw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      MM.tipOn(hit, function () { return MM.tipRows(ageTxt(r.age) + " years old (built " + builtTxt(r.built) + ")", [["var(--pp-t2)", "Registered", num(r.registered)], ["var(--pp-t)", "Active", num(r.active) + " (" + pc(r.percentActive, 0) + ")"]]); });
    });
    txt(svg, mL + pw / 2, ht - 6, "Age of the aircraft in years", "pp-axcap", "middle");
  }
  function acText() {
    MM.key($("ac-key"), [["var(--pp-t2)", "Registered", false], ["var(--pp-t)", "Active in " + GA.year, false]]);
    var rows = acRows(), allr = AGE_AC ? GA.ageSingle : GA.ageAll, tot = allr[allr.length - 1].registered, run = 0, med = null, old = 0;
    rows.forEach(function (r) { if (med === null && run + r.registered >= tot / 2) med = r; run += r.registered; });
    var i40 = rows.findIndex(function (r) { return r.age.indexOf("40") === 0; });
    old = sum(rows.slice(i40).map(function (r) { return r.registered; }));
    var rd = $("ac-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: "The middle aircraft of the " + num(tot) + " registered " + (AGE_AC ? "single-engine piston airplanes" : "aircraft") + " falls in the " + med.age + " year group (built " + builtTxt(med.built) + "). " + pc(100 * old / tot, 0) + " are 40 years old or more, and the survey finds " + pc(100 * sum(rows.slice(i40).map(function (r) { return r.active; })) / sum(rows.slice(i40).map(function (r) { return r.registered; })), 0) + " of those active, against " + pc(100 * sum(rows.slice(0, i40).map(function (r) { return r.active; })) / sum(rows.slice(0, i40).map(function (r) { return r.registered; })), 0) + " of the younger ones." }));
    rd.appendChild(h("p", { text: "So the aircraft are aging too, not only the people. Age of aircraft is the one aging fact about the planes themselves that the FAA publishes. It says nothing about who owns them." }));
  }
  function useChart() {
    var u = GA.use, i = u.years.length - 1, tot = u.total[i], rows = [["Personal", u.personal[i]], ["Business, no paid crew", u.businessNoCrew[i]], ["Business, paid crew", u.businessCrew[i]], ["Instruction", u.instructional[i]]], rest = tot - sum(rows.map(function (r) { return r[1]; }));
    rows.push(["Everything else (farm work, aerial survey, medical, charter, other)", rest]);
    var box = $("use-rows"); box.textContent = ""; var mx = tot;
    rows.forEach(function (r, k) { box.appendChild(h("div", { cls: "pp-hb pp-hb3" }, h("span", { cls: "l", text: r[0] }), h("span", { cls: "t" }, h("i", { style: "width:" + (100 * r[1] / mx).toFixed(1) + "%;background:" + (k === 0 ? "var(--pp-t)" : "var(--ink-3)") })), h("b", { text: num(r[1] * 1000, 0) }))); });
    $("use-cap").textContent = "Active aircraft in " + GA.year + " by the main way each was used, from the survey (estimates; total " + num(tot * 1000) + ").";
  }

  /* ---------- Question 4: the pilot calculation ---------- */
  function breakJump() { return M.jumps.filter(function (j) { return j.to === BRK; })[0]; }
  function breakText() {
    var j = breakJump(), c = j.change, quiet = M.jumps.filter(function (x) { return x.to < BRK; }), qmax = 0, aft = M.jumps.filter(function (x) { return x.from >= BRK && x.from <= BRK + 1; }), hi = [];
    quiet.forEach(function (x) { Object.keys(x.change).forEach(function (k) { qmax = Math.max(qmax, Math.abs(x.change[k])); }); });
    aft.forEach(function (x) { ["70-74", "75-79", "80 and over"].forEach(function (k) { hi.push(x.change[k]); }); });
    return "Between the end-of-" + j.from + " and end-of-" + j.to + " tables, the count of private, sport and recreational pilots aged 55 to 59 went " + chg(c["55-59"]) + ", 60 to 64 " + chg(c["60-64"]) + ", 65 to 69 " + chg(c["65-69"]) + ", 70 to 74 " + chg(c["70-74"]) + ", 75 to 79 " + chg(c["75-79"]) + " and 80 and over " + chg(c["80 and over"]) + ". In the years before it, no age group over 55 changed by more than " + pc(100 * qmax, 0) + " in a year; in the two years after it, the groups aged 70 and over rose " + pc(100 * Math.min.apply(null, hi), 0) + " to " + pc(100 * Math.max.apply(null, hi), 0) + " a year.";
  }
  function retention() {
    var box = $("ret-chart"), lowers = M.lowers, lab = lowers.map(function (L) { return L + "-" + (L + 4); }).concat(["75+"]), n = lab.length, rec = M.retRecent, ear = M.retEarly;
    function draw() {
      var w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, mL = small ? 46 : 54, mR = small ? 10 : 20, mT = 14, mB = 44, ht = small ? 270 : 340, pw = w - mL - mR, ph = ht - mT - mB, bw = pw / n;
      var top = 1.2, Y = function (v) { return mT + ph * (1 - v / top); }, X = function (i) { return mL + (i + .5) * bw; };
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Line chart: share of private, sport and recreational pilots in each age group who are still counted as active in the group five years older, for the recent pairs of years and for the pairs before the break in the FAA tables." });
      box.textContent = ""; box.appendChild(svg);
      [0, .2, .4, .6, .8, 1, 1.2].forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": t === 0 ? "zero" : t === 1 ? "pp-one" : "grid" })); txt(svg, mL - 7, Y(t) + 4, Math.round(t * 100) + "%", "", "end"); });
      txt(svg, mL + pw - 4, Y(1) - 6, small ? "100% = no change" : "100% = same number as five years before", "pp-cl", "end");
      var lo = ageIx("50-54") - 2;   // shade the ages where newcomers no longer swamp the stoppers
      svg.appendChild(s("rect", { x: mL + (M.lowers.indexOf(M.minAge)) * bw, y: mT, width: n * bw - M.lowers.indexOf(M.minAge) * bw, height: ph, "class": "pp-win" }));
      txt(svg, mL + M.lowers.indexOf(M.minAge) * bw + 6, mT + 14, small ? "Rolled forward" : "The ages the calculation uses", "pp-wl");
      function path(arr, cls, wd) { return s("path", { d: arr.map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); }).join(""), "class": "ln " + cls, "stroke-width": wd }); }
      M.observed.forEach(function (o) { svg.appendChild(path(o.ret, o.to < BRK ? "pp-thinb" : M.pairsRecent.some(function (p) { return p[0] === o.from; }) ? "pp-thina" : "pp-thing", 1.2)); });
      svg.appendChild(path(ear, "pp-ear", 3)); svg.appendChild(path(rec, "pp-rec", 3.4));
      [[ear, "var(--pp-b)"], [rec, "var(--pp-a)"]].forEach(function (p) { p[0].forEach(function (v, i) { svg.appendChild(s("circle", { cx: X(i), cy: Y(v), r: 3.4, style: "fill:" + p[1], "class": "dot" })); }); });
      lab.forEach(function (l, i) { var t = l; if (bw < 40) t = i % 2 === 0 ? l.split("-")[0] + (l === "75+" ? "+" : "") : ""; if (t) txt(svg, X(i), Y(0) + 16, t, "pp-ax", "middle"); });
      txt(svg, mL + pw / 2, ht - 6, small ? "Age group at the start of the five years" : "Age group at the start of the five years (the same people are five years older at the end)", "pp-axcap", "middle");
      lab.forEach(function (l, i) {
        var r = s("rect", { x: mL + i * bw, y: mT, width: bw, height: ph, fill: "transparent" }); svg.appendChild(r);
        MM.tipOn(r, function () { return MM.tipRows("Aged " + l.replace("-", " to ").replace("75+", "75 and over") + " at the start", [["var(--pp-a)", "Pairs ending " + M.pairsRecent[0][1] + " to " + M.pairsRecent[M.pairsRecent.length - 1][1], pc(100 * rec[i], 0)], ["var(--pp-b)", "Pairs ending " + M.pairsEarly[0][1] + " to " + M.pairsEarly[M.pairsEarly.length - 1][1], pc(100 * ear[i], 0)]]); });
      });
    }
    reg("ret-chart", draw);
    var pr = M.pairsRecent.map(function (p) { return p[0] + "–" + p[1]; }).join(", "), pe = M.pairsEarly.map(function (p) { return p[0] + "–" + p[1]; }).join(", ");
    var RP = M.pairsRecent, EP = M.pairsEarly, brkTxt = breakText();
    MM.key($("ret-key"), [["var(--pp-a)", "Pairs ending " + RP[0][1] + " to " + RP[RP.length - 1][1] + " (pooled, used for the main calculation)", true], ["var(--pp-b)", "Pairs ending " + EP[0][1] + " to " + EP[EP.length - 1][1] + " (pooled, all before the break in the tables)", true], ["var(--ink-3)", "Thin lines: each single pair of years (grey: pairs that cross the break, not pooled)", true]]);
    var tb = $("ret-tbl"); tb.textContent = ""; $("ret-th1").textContent = "Pairs ending " + RP[0][1] + " to " + RP[RP.length - 1][1]; $("ret-th2").textContent = "Pairs ending " + EP[0][1] + " to " + EP[EP.length - 1][1];
    lab.forEach(function (l, i) { tb.appendChild(h("tr", null, h("td", { text: l.replace("-", " to ").replace("75+", "75 and over") }), h("td", { cls: "n", text: pc(100 * rec[i], 0) }), h("td", { cls: "n", text: pc(100 * ear[i], 0) }))); });
    var i50 = M.lowers.indexOf(50), i65 = M.lowers.indexOf(65), i70 = M.lowers.indexOf(70), rd = $("ret-read"); rd.textContent = "";
    var below90 = M.lowers.filter(function (L, i) { return L >= 50 && rec[i] < .9; })[0];
    rd.appendChild(h("p", { text: "How to read it: take every private, sport or recreational pilot the FAA counted in a given age group at the end of one year. Five years later, look at the group five years older. At 50 to 54, " + pc(100 * rec[i50], 0) + " are still counted in the recent pairs. At 65 to 69 it is " + pc(100 * rec[i65], 0) + ", at 70 to 74 " + pc(100 * rec[i70], 0) + ", and for people 75 and over " + pc(100 * rec[rec.length - 1], 0) + " are still counted as 80 and over. The share still counted first falls below 90% in the group aged " + below90 + " to " + (below90 + 4) + "." }));
    rd.appendChild(h("p", { text: "Two things this curve is not. Below about 50 the lines sit at or above 100%, because new pilots keep joining those age groups (and some move down from other certificates), so those ages say nothing about people stopping. And “no longer counted” is not the same as “stopped flying” or “died”: it includes moving to BasicMed, letting a medical lapse, moving up to a commercial certificate, and death. Sport pilots need no FAA medical and almost never leave the count, so they pull the lines up." }));
    rd.appendChild(h("p", { text: "The gap between the two sets of years is large: for 65 to 69 the share still counted five years later is " + pc(100 * ear[i65], 0) + " in the pairs ending " + EP[0][1] + " to " + EP[EP.length - 1][1] + " and " + pc(100 * rec[i65], 0) + " in the pairs ending " + RP[0][1] + " to " + RP[RP.length - 1][1] + ". Part of it, and we cannot say how much, comes from a break in the FAA’s own tables rather than from what pilots did. " + brkTxt + " The FAA does not say what changed. That is why the earlier pairs here stop before " + BRK + ", and why the gap should not be read as older pilots changing what they do. BasicMed began in May 2017; whether it matters is covered with the medical records below." }));
  }

  function stopsChart() {
    var box = $("stops-chart"), S = SC.base, st = S.stops, sm = S.summary, X0 = Y0, X1 = sm.gone99 + 3, ids = ["early", "plus2", "plus4"], cols = { early: "var(--pp-b)", plus2: "var(--pp-c)", plus4: "var(--pp-e)" };
    var lo = Math.min.apply(null, st.slice(sm.window[0] - Y0 - 1, sm.window[1] - Y0));
    function draw() {
      var g = geom(box, 260, 230, 22, 28, X0, X1), small = g.small, top = nice(Math.max.apply(null, SC.early.stops) * 1.04, 4).top, svg = newSvg(box, g, "Chart: how many of the older pilots counted at the end of " + Y0 + " stop being counted each year, with three other assumptions.");
      var Y = yAxis(svg, g, top, 4, function (v) { return v === 0 ? "0" : kfmt(v); });
      bandRect(svg, g, sm.window, small ? "Most stopping" : "Most stopping each year: " + win(sm.window));
      st.forEach(function (v, i) { var yy = Y0 + 1 + i; if (yy > X1) return; var x = g.X(yy - 1) + .7, w = Math.max(1, g.X(yy) - g.X(yy - 1) - 1.4); svg.appendChild(s("rect", { x: x, y: Y(v), width: w, height: Y(0) - Y(v), rx: 1, "class": "pp-bar" })); });
      ids.forEach(function (id) { var a = SC[id].stops.filter(function (v, i) { return Y0 + .5 + i <= X1; }), d = a.map(function (v, i) { return (i ? "L" : "M") + g.X(Y0 + .5 + i).toFixed(1) + " " + Y(v).toFixed(1); }).join(""); svg.appendChild(s("path", { d: d, "class": "ln", style: "stroke:" + cols[id], "stroke-width": 2.2, "stroke-dasharray": id === "early" ? "none" : "5 4" })); });
      yearTicks(svg, g); var c = crossLine(svg, g); wire(box, svg, g, c);
    }
    reg("stops-chart", draw);
    MM.key($("stops-key"), [["var(--pp-a)", "Bars: " + SC.base.label.toLowerCase() + " (the main calculation)", false], [cols.early, SC.early.label, true], [cols.plus2, "Pilots keep flying 2 years longer", true], [cols.plus4, "Pilots keep flying 4 years longer", true]]);
    var ro = $("stops-ro"); ROS.push(function (i) { var y = Y0 + i; ro.textContent = i === 0 ? "Move across the chart to read each year." : "During " + y + ", about " + num(r100(st[i - 1])) + " of the pilots aged " + M.minAge + " and over at the end of " + Y0 + " stop being counted (" + SC.base.label.toLowerCase() + "). " + SC.early.label + ": " + num(r100(SC.early.stops[i - 1])) + ". If they keep flying 4 years longer: " + num(r100(SC.plus4.stops[i - 1])) + "."; }); ROS[ROS.length - 1](0);
    $("stops-t").textContent = "How many stop being counted each year: " + rngTxt(inWin(st, sm.window)) + " through " + sm.window[1];
    var lt = ["plus2", "plus4"].map(function (id) { return SC[id].summary; });
    $("stops-c").textContent = "Bars: the pilots aged " + M.minAge + " and over at the end of " + Y0 + ", using the rates from the recent pairs. Lines: the other three assumptions. The group shrinks as it goes (no newcomers are added), so in the main calculation each year is smaller than the one before: the busiest years are at the start, and it is a window, not a peak to wait for. If pilots keep flying longer the highest year moves to " + lt[0].peakYear + " or " + lt[1].peakYear + ", at most " + pc(100 * Math.max(lt[0].peakStops / lt[0].firstYearStops, lt[1].peakStops / lt[1].firstYearStops) - 100, 0) + " above the first year.";
  }

  function behind() {
    var box = $("in-chart"), iy = A.issued.years, v = A.issued.privateAirplane, S = SC.base, base = S.stops[0], a1 = iy.indexOf(A.year);
    function draw() {
      var w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, mL = small ? 40 : 54, mR = small ? 10 : 20, mT = 16, mB = 28, ht = small ? 220 : 250, pw = w - mL - mR, ph = ht - mT - mB, n = iy.length, bw = pw / n;
      var top = nice(Math.max.apply(null, v) * 1.12, 4).top, Y = function (q) { return mT + ph * (1 - q / top); };
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Bar chart: new airplane private pilot certificates issued each year, with the calculated number of older pilots who would stop in the first year for comparison." });
      box.textContent = ""; box.appendChild(svg);
      nice(top, 4).t.forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": t === 0 ? "zero" : "grid" })); txt(svg, mL - 7, Y(t) + 4, kfmt(t), "", "end"); });
      v.forEach(function (q, i) { svg.appendChild(s("rect", { x: mL + i * bw + bw * .14, y: Y(q), width: bw * .72, height: Y(0) - Y(q), rx: 2, "class": "pp-bar" })); if ((i + .5) * bw >= 20 && ((n - 1 - i) % Math.ceil(34 / bw) === 0)) txt(svg, mL + (i + .5) * bw, Y(0) + 16, String(iy[i]), "pp-ax", "middle"); });
      svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(base), y2: Y(base), "class": "pp-ref" }));
      txt(svg, mL + 6, Y(base) - 6, small ? "Calc., first year: " + num(r100(base)) : "Calculation: older pilots who would stop in the first year, " + num(r100(base)), "pp-cl");
      v.forEach(function (q, i) { var r = s("rect", { x: mL + i * bw, y: mT, width: bw, height: ph, fill: "transparent" }); svg.appendChild(r); MM.tipOn(r, function () { return MM.tipRows(String(iy[i]), [["var(--pp-a)", "New airplane private certificates", num(q)]]); }); });
    }
    reg("in-chart", draw);
    var tt = A.totals, ti = tt.years.indexOf(A.year), pr = tt.private, net = pr[ti] - pr[ti - 1], rd = $("in-read"), yb = Math.max(0, iy.indexOf(A.year - 9)); rd.textContent = "";
    rd.appendChild(h("p", { text: "In " + A.year + " the FAA issued " + num(v[a1]) + " first airplane private pilot certificates, up from " + num(v[yb]) + " in " + iy[yb] + ". Over the same year the number of active airplane private pilots rose by " + num(net) + " (from " + num(pr[ti - 1]) + " to " + num(pr[ti]) + "). So on the order of " + num(r1000(v[a1] - net)) + " people left that count during the year (the two numbers are not measured the same way), through stopping, dying, or moving up to a commercial or airline certificate. People are coming and going all the time, across every age." }));
    rd.appendChild(h("p", { text: "Most new private pilots are young, and not all will buy a plane. The calculation above counts only the older pilots counted at the end of " + Y0 + " and adds no newcomers, so it cannot say whether the number of pilots, or of aircraft owners, will rise or fall." }));
  }

  function sensitivity() {
    var tb = $("sens-tbl"), ids = ["base", "early", "plus2", "plus4", "private", "from60", "from40"], rows = ids.map(function (id) { return SC[id]; }); tb.textContent = "";
    rows.forEach(function (x, k) {
      var sm = x.summary;
      tb.appendChild(h("tr", { cls: k ? "" : "pp-hl" }, h("td", { text: x.label + (x.id === "base" ? " (main calculation)" : "") }), h("td", { cls: "n", text: num(r100(sm.start)), "data-l": "Starting group" }), h("td", { cls: "n", text: "end of " + sm.half, "data-l": "Half gone by" }), h("td", { cls: "n", text: win(sm.window).replace("about ", ""), "data-l": "Most stopping each year" }), h("td", { cls: "n", text: num(r100(sm.firstYearStops)), "data-l": "Stop in the first year" })));
    });
    var halves = rows.map(function (x) { return x.summary.half; }), lo = Math.min.apply(null, halves), hi = Math.max.apply(null, halves);
    var first = rows.filter(function (x) { return x.summary.peakYear === Y0 + 1; }).length, rise = Math.max.apply(null, rows.map(function (x) { return x.summary.peakStops / x.summary.firstYearStops - 1; }));
    $("sens-say").textContent = "Across the " + rows.length + " rows, the year when half are gone ranges from " + lo + " to " + hi + ". The most stops come in the first year in " + first + " of the " + rows.length + " rows; in the others the highest year is at most " + pc(100 * rise, 0) + " above the first year, so none of these rows shows a surge arriving later.";
  }

  function forecast() {
    var P = FC.pilots.private, F = FC.aircraft.pistonFixed, y1 = FC.firstForecastYear, yl = FC.lastYear, last = y1 - 1;
    function at(o, y) { return o.values[o.years.indexOf(y)]; }
    var mid = last + 10, yrs = [last, last + 5, mid, last + 15, yl].filter(function (y, i, a) { return P.years.indexOf(y) >= 0 && F.years.indexOf(y) >= 0 && a.indexOf(y) === i; });
    var tb = $("fc-tbl"); tb.textContent = "";
    yrs.forEach(function (y) { tb.appendChild(h("tr", null, h("td", { text: y + (y <= last ? " (latest actual or estimate)" : " (forecast)") }), h("td", { cls: "n", text: num(at(P, y)) }), h("td", { cls: "n", text: num(at(F, y)) }))); });
    var rd = $("fc-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: "The FAA publishes its own projection each year. In the " + FC.fileYear + " Aerospace Forecast it expects active airplane private pilots to go from " + num(at(P, last)) + " in " + last + " to " + num(at(P, mid)) + " in " + mid + " and " + num(at(P, yl)) + " in " + yl + ", and the active piston airplane fleet from " + num(at(F, last)) + " to " + num(at(F, mid)) + " in " + mid + " and " + num(at(F, yl)) + " in " + yl + ". The FAA does not say in the workbook how it builds these numbers, and it has no forecast of how many planes are for sale." }));
    var chgP = 100 * (at(P, yl) / at(P, last) - 1), al = SC.base.alive, k = Math.min(al.length - 1, yl - Y0), gone = 100 * (1 - al[k] / al[0]);
    rd.appendChild(h("p", { text: "Where this and our calculation seem to point different ways: by " + yl + " our calculation has " + pc(gone, 0) + " of the pilots aged " + M.minAge + " and over at the end of " + Y0 + " no longer counted, while the FAA expects the total number of private pilots to stay close to flat (" + (chgP >= 0 ? "up " : "down ") + pc(Math.abs(chgP), 1) + " by " + yl + "). They can both be true, because ours leaves out newcomers and the FAA’s includes them. A flat total is consistent with newcomers replacing the pilots who stop, though the FAA does not say that is how it gets there. It also expects the piston fleet to hold nearly level (" + (at(F, yl) >= at(F, last) ? "up " : "down ") + pc(Math.abs(100 * (at(F, yl) / at(F, last) - 1)), 1) + " by " + yl + ")." }));
  }

  function medical() {
    var H = MD.handbook, t15 = H.table15, t18 = H.table18, t5 = H.table5, box = $("med-chart");
    var shares = t15.special.map(function (v, i) { return 100 * v / (v + t15.notSpecial[i]); }), n = shares.length;
    function draw() {
      var w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, mL = small ? 40 : 54, mR = 10, mT = 14, mB = 44, ht = small ? 240 : 290, pw = w - mL - mR, ph = ht - mT - mB, bw = pw / n;
      var top = nice(Math.max.apply(null, shares) * 1.12, 4).top, Y = function (q) { return mT + ph * (1 - q / top); };
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Bar chart: share of airmen with a medical certificate who needed a special issuance, by age at the exam." });
      box.textContent = ""; box.appendChild(svg);
      nice(top, 4).t.forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": t === 0 ? "zero" : "grid" })); txt(svg, mL - 7, Y(t) + 4, t + "%", "", "end"); });
      shares.forEach(function (q, i) {
        svg.appendChild(s("rect", { x: mL + i * bw + bw * .14, y: Y(q), width: bw * .72, height: Y(0) - Y(q), rx: 2, "class": "pp-bar" })); if (i % Math.ceil(32 / bw) === 0) txt(svg, mL + (i + .5) * bw, Y(q) - 5, num(q, 0) + "%", "pp-pl", "middle");
        var lab = t15.groups[i].replace(" and over", "+"); if (bw < 44) lab = i % 2 === 0 ? lab.split("-")[0].replace("+", "") + (lab.indexOf("+") > 0 ? "+" : "") : ""; if (lab) txt(svg, mL + (i + .5) * bw, Y(0) + 16, lab, "pp-ax", "middle");
        var r = s("rect", { x: mL + i * bw, y: mT, width: bw, height: ph, fill: "transparent" }); svg.appendChild(r); MM.tipOn(r, function () { return MM.tipRows("Aged " + t15.groups[i], [["var(--pp-a)", "Needed a special issuance", num(t15.special[i]) + " of " + num(t15.special[i] + t15.notSpecial[i])]]); });
      });
      txt(svg, mL + pw / 2, ht - 6, "Age at the medical exam", "pp-axcap", "middle");
    }
    reg("med-chart", draw);
    $("med-cap").textContent = "The worry is medical: older pilots lose their medical certificate. The FAA handbook for " + H.year + " says this much. Bars: share of airmen holding a medical, by age at the exam, who needed a special issuance.";
    var mt = $("med-tbl"); mt.textContent = "";
    t15.groups.forEach(function (gname, i) { mt.appendChild(h("tr", null, h("td", { text: gname.replace(" and over", " and over") }), h("td", { cls: "n", text: num(t15.special[i]) }), h("td", { cls: "n", text: num(t15.notSpecial[i]) }), h("td", { cls: "n", text: pc(shares[i], 1) }))); });
    var rd = $("med-read"); rd.textContent = "";
    var tc = t18.thirdClass, ch = 100 * (tc[tc.length - 1] / tc[0] - 1), t65 = t5.third[t5.third.length - 1], f65 = t5.first[t5.first.length - 1], s65 = t5.second[t5.second.length - 1];
    rd.appendChild(h("p", { text: "A special issuance is a medical certificate the FAA grants after a review of a condition that would otherwise disqualify. Among airmen holding a medical, " + pc(shares[0], 1) + " of those examined aged 16 to 19 needed one and " + pc(shares[n - 1], 0) + " of those 65 and over (" + H.title + ", Table 15, printed page 26). The handbook counts everyone with a current medical, airline pilots included, not only private pilots." }));
    rd.appendChild(h("p", { text: "Of the " + num(sum(t5.third.concat(t5.second, t5.first))) + " airmen with a current medical at the end of " + H.year + ", " + num(t65 + s65 + f65) + " were 65 or older (" + pc(100 * (t65 + s65 + f65) / sum(t5.third.concat(t5.second, t5.first)), 0) + "). The handbook gives no counts of denials by age, so “how many older pilots lose their medical” cannot be read from it." }));
    var bm = MD.basicmed, bl = $("bm-list"); bl.textContent = "";
    li(bl, "BasicMed, in force since May 2017, lets many private pilots fly without an FAA medical certificate. Whether it changed the FAA’s pilot counts is not known (see the last note in this list). The FAA’s 2023 report to Congress says " + num(bm.registrantsApr2020.value) + " airmen were registered for it by April 30, 2020, and that their median age is " + bm.medianAgeRegistrants.value + " (report pages " + bm.registrantsApr2020.page + " and " + bm.medianAgeRegistrants.page + ").");
    li(bl, "The same report: of " + num(bm.thirdClass2016.value) + " airmen holding a third-class medical in 2016, " + num(bm.stoppedBy2018.value) + " (" + pc(100 * bm.stoppedBy2018.value / bm.thirdClass2016.value, 1) + ") no longer held one in 2018. Of those, " + num(bm.tookCourse.value) + " (" + pc(100 * bm.tookCourse.value / bm.stoppedBy2018.value, 1) + ") had taken the BasicMed course. Those who took the course averaged " + num(bm.meanAgeMovedToBasicMed.value, 1) + " years old; the other airmen who left the third-class count averaged " + num(bm.meanAgeOtherStoppers.value, 1) + ", and some of them may have moved to a first or second class medical rather than stopped (page " + bm.stoppedBy2018.page + ").");
    li(bl, "The handbook’s count of third-class holders went from " + num(tc[0]) + " in " + t18.years[0] + " to " + num(tc[tc.length - 1]) + " in " + t18.years[t18.years.length - 1] + " (" + pc(Math.abs(ch), 1) + " lower, table 18, printed page 34). Fewer people hold a third-class medical, but the count of everyone holding a medical of any class went from " + num(t18.allClasses[0]) + " to " + num(t18.allClasses[t18.allClasses.length - 1]) + " over the same years, so this is not a fall in pilots holding a medical overall. The handbook does not say where the third-class holders went, and BasicMed is one of several possible places.");
    li(bl, "How the Civil Airmen Statistics treat BasicMed pilots: the workbook defines “active” as holding a certificate and a valid medical certificate and never mentions BasicMed. The FAA’s report to Congress counts a pilot as active if they hold a third-class medical or are registered for BasicMed. The two counts may not agree. The FAA does not say which one applies to the age tables above, so we do not know whether an older pilot who switched to BasicMed stayed in the counts or dropped out, and the tables above cannot show that BasicMed changed anything.");
  }

  function lists() {
    var S = SC.base.summary, b = SC.base.summary, t = $("q-th"); t.textContent = "";
    li(t, "The FAA counts " + num(r100(S.start)) + " private, sport and recreational pilots aged " + M.minAge + " or over, out of " + num(sum(PL(A.year))) + " of all ages. " + pc(oldShare(A.year), 0) + " of the group is 65 or older.");
    li(t, "From the FAA’s own tables, the share of older pilots still counted five years later falls steeply with age: about " + pc(100 * (1 - M.retRecent[M.lowers.indexOf(65)]), 0) + " of those aged 65 to 69 are no longer counted five years later in the recent pairs, and " + pc(100 * (1 - M.retRecent[M.lowers.indexOf(70)]), 0) + " at 70 to 74.");
    li(t, "Rolling the group counted at the end of " + Y0 + " forward on those rates, " + rngTxt(inWin(SC.base.stops, S.window)) + " a year stop being counted from " + S.window[0] + " to " + S.window[1] + ". Half of the group is gone by the end of " + S.half + ". There is no later surge in this calculation: it is highest at the start.");
    li(t, "The FAA expects the number of private pilots and of piston airplanes to stay about level to " + FC.lastYear + ".");
    var c = $("q-th-c"); c.textContent = "";
    li(c, "There is no public record of who owns aircraft, or how old they are. The FAA’s registry holds owner names and addresses, but its download refuses automated readers and has no birth dates. So the theory about owners cannot be tested; this page tests it for pilots.");
    li(c, "Pilots are not owners. Many pilots rent or share a plane, and some owners do not fly. Owners may be older than pilots as a whole, because owning costs more, but no official source we read says so.");
    li(c, "“No longer counted as active” is not “sells the plane”. A pilot who stops may keep the plane, give it to a child, or sell it, and the records say nothing about which.");
    li(c, "Whether more aircraft will be for sale is also a question of how many buyers there are, and how many aircraft are scrapped. Neither is measured here. No price is predicted.");
    li(c, "The FAA does not publish how many aircraft change hands each year in the files we can read, so there is no baseline to compare a future number with.");
  }

  /* ---------- Question 5: the aircraft illustration ---------- */
  function aircraft() {
    var AC = M.aircraft, v0 = AC.variants[0], v1 = AC.variants[1], box = $("ac2-chart"), sm0 = v0.summaryAll, sm1 = v1.summaryAll, S = SC.base.summary, X0 = Y0, X1 = sm0.gone99 + 3;
    function draw() {
      var g = geom(box, 280, 240, 22, 28, X0, X1), small = g.small, top = nice(Math.max.apply(null, v1.stopsAll) * 1.06, 4).top, svg = newSvg(box, g, "Chart: personal-use aircraft whose owner would have stopped flying each year, if owners had the age mix of pilots aged 50 and over, or 60 and over.");
      var Y = yAxis(svg, g, top, 4, function (v) { return v === 0 ? "0" : kfmt(v); });
      bandRect(svg, g, sm0.window, small ? "Most, if owners 50+" : "Most, if owners are like pilots 50+: " + win(sm0.window));
      v0.stopsAll.forEach(function (v, i) { var yy = Y0 + 1 + i; if (yy > X1) return; var x = g.X(yy - 1) + .7, w = Math.max(1, g.X(yy) - g.X(yy - 1) - 1.4); svg.appendChild(s("rect", { x: x, y: Y(v), width: w, height: Y(0) - Y(v), rx: 1, "class": "pp-bar pp-barT" })); });
      var d = v1.stopsAll.filter(function (v, i) { return Y0 + .5 + i <= X1; }).map(function (v, i) { return (i ? "L" : "M") + g.X(Y0 + .5 + i).toFixed(1) + " " + Y(v).toFixed(1); }).join(""); svg.appendChild(s("path", { d: d, "class": "ln", style: "stroke:var(--pp-b)", "stroke-width": 2.4 }));
      yearTicks(svg, g); var c = crossLine(svg, g); wire(box, svg, g, c);
    }
    reg("ac2-chart", draw);
    MM.key($("ac2-key"), [["var(--pp-t)", "Bars: owners have the age mix of pilots aged " + v0.minAge + " and over", false], ["var(--pp-b)", "Line: owners have the age mix of pilots aged " + v1.minAge + " and over", true]]);
    var ro = $("ac2-ro"); ROS.push(function (i) { var y = Y0 + i; ro.textContent = i === 0 ? "Move across the chart to read each year." : "During " + y + ": about " + num(r100(v0.stopsAll[i - 1])) + " personal-use aircraft (owners like pilots " + v0.minAge + "+) or " + num(r100(v1.stopsAll[i - 1])) + " (owners like pilots " + v1.minAge + "+) would have an owner who has stopped being counted as a pilot."; }); ROS[ROS.length - 1](0);
    var rd = $("ac2-read"); rd.textContent = "";
    rd.appendChild(h("p", { text: "This is an illustration, not a finding. The FAA has no record of owners’ ages, so we borrowed the pilots’ ages. The survey says " + num(AC.personalAll) + " aircraft are flown mainly for personal use, and the FAA counts " + num(AC.pilotsAllAges) + " private, sport and recreational pilots of all ages: " + num(AC.perPilot, 2) + " aircraft per pilot. We assume every pilot is as likely as any other to own an aircraft, which puts " + num(r100(v0.start)) + " of the aircraft with owners aged " + v0.minAge + " and over (" + num(r100(v1.start)) + " with owners aged " + v1.minAge + " and over), then apply the pilots’ own rates of dropping out of the count. On that borrowed assumption, " + rngTxt(inWin(v0.stopsAll, sm0.window)) + " of those aircraft a year, from " + sm0.window[0] + " to " + sm0.window[1] + ", would have an owner who has stopped being counted as a pilot, if owners are like pilots " + v0.minAge + " and over. If owners are like pilots " + v1.minAge + " and over: " + rngTxt(inWin(v1.stopsAll, sm1.window)) + " a year, from " + sm1.window[0] + " to " + sm1.window[1] + "." }));
    rd.appendChild(h("p", { text: "The shape is the pilots’ timeline from above, scaled by the aircraft per pilot. It shows how much the answer depends on the unknown (owner age), and nothing about whether any of those aircraft is sold." }));
    var tb = $("ac2-tbl"); tb.textContent = "";
    [[v0, sm0], [v1, sm1]].forEach(function (p) { tb.appendChild(h("tr", null, h("td", { text: "Owners have the age mix of pilots aged " + p[0].minAge + " and over" }), h("td", { cls: "n", text: rngTxt(inWin(p[0].stopsAll, p[1].window)).replace("about ", ""), "data-l": "Aircraft a year, in the busiest years" }), h("td", { cls: "n", text: win(p[1].window).replace("about ", ""), "data-l": "Most each year" }), h("td", { cls: "n", text: "end of " + p[1].half, "data-l": "Half of the aircraft by" }))); });
    var facts = $("ac2-facts"); facts.textContent = "";
    var T = GA.types.all, ag = GA.ageAll, tot = ag[ag.length - 1].registered, i40 = ag.findIndex(function (r) { return r.age.indexOf("40") === 0; });
    li(facts, num(T.registered) + " aircraft are registered and about " + num(r100(T.active)) + " flew in " + GA.year + ". About " + num(r100(T.registered - T.active)) + " are on the registry but not flying.");
    li(facts, pc(100 * sum(ag.slice(i40, ag.length - 1).map(function (r) { return r.registered; })) / tot, 0) + " of registered aircraft are 40 or more years old. The oldest group, built in " + builtTxt(ag[ag.length - 2].built) + ", is " + num(ag[ag.length - 2].registered) + " aircraft and only " + pc(ag[ag.length - 2].percentActive, 0) + " of them flew.");
    li(facts, "Of active aircraft, " + num(r100(GA.personal.all.personal)) + " were flown mainly for personal use, " + num(r100(GA.use.instructional[GA.use.years.length - 1] * 1000)) + " for instruction, and " + num(r100((GA.use.businessNoCrew[GA.use.years.length - 1] + GA.use.businessCrew[GA.use.years.length - 1]) * 1000)) + " for business.");
    li(facts, "Not known: how many are owned by individuals rather than companies, clubs or flying schools; how many change hands in a year; what an owner’s age is.");
  }

  /* ---------- method and sources ---------- */
  function method() {
    var u = $("q-unk"); u.textContent = "";
    ["How old aircraft owners are. No government record that we could read has it.", "How many people hold a pilot certificate but are not active. The FAA’s Civil Airmen Statistics count only active airmen (certificate plus valid medical); the file that lists everyone, on the FAA registry site, refuses automated readers, and we do not work around that.", "How many aircraft are owned by people rather than companies, how many are for sale, and how many are sold each year.", "Whether pilots who stop will sell, keep, give away or scrap their planes.", "How many people will take up flying, which depends on cost, jobs and interest. The calculation does not add any.", "Whether BasicMed pilots are in or out of the FAA’s age tables (see the medical section).", "Prices. This page makes no prediction about aircraft prices and gives no advice to buy or sell."].forEach(function (t) { li(u, t); });
    var M2 = M, ul = $("calc-list"); ul.textContent = "";
    function item(t, tag) { var e = h("li", null); if (tag) e.appendChild(h("b", { text: tag + " " })); e.appendChild(document.createTextNode(t)); ul.appendChild(e); }
    item("The FAA counts pilots by certificate and five-year age group at the end of each year (Tables 12 and 12a of the Civil Airmen Statistics). We use private, sport and recreational certificates, which are the ones people hold to fly for themselves. A pilot is counted once, under the highest certificate. The “private” count in Table 12 includes holders whose private certificate is for gliders or helicopters only (" + num(sum(cat(A.year, "private"))) + " in Table 12 against " + num(A.totals.private[A.totals.years.indexOf(A.year)]) + " airplane private pilots in Table 1).", "Counts.");
    item("For each five-year age group in one year, we divide the number in the group five years older in the year five years later by the number in the first group. These are the same people, five years older, so the ratio is the share still counted. The FAA has no table for 2024, so there is no pair ending 2024. For the oldest group, everyone aged 75 and over is 80 and over five years later, so that ratio is exact too. Ratios are pooled across the pairs by adding the counts, not by averaging percentages. “Recent” pairs end " + M2.pairsRecent[0][1] + " to " + M2.pairsRecent[M2.pairsRecent.length - 1][1] + " (" + M2.pairsRecent.length + " pairs). “Earlier” pairs end " + M2.pairsEarly[0][1] + " to " + M2.pairsEarly[M2.pairsEarly.length - 1][1] + " (" + M2.pairsEarly.length + " pairs, all before the break in the tables described under weak spots; the pair that crosses it is left out).", "Rates.");
    item("Each ratio is turned into a yearly rate (its fifth root) placed at the middle age of the five years, and the rates between those ages are joined with straight lines. The cohort starts with the FAA’s count for each age group, spread evenly over the five years of age; the open group “80 and over” is spread over ages 80 to 104 in the shape the rates themselves give. Each year every age keeps its share and ages one year. Steps of one year reproduce the five-year ratios they came from to within " + num(Math.max.apply(null, M2.repro.map(function (r) { return Math.abs(r.observed - r.stepped); })) * 100, 1) + " percentage points (" + M2.repro.map(function (r) { return r.lower + "–" + (r.lower + 4) + ": " + pc(100 * r.observed, 1) + " observed, " + pc(100 * r.stepped, 1) + " stepped"; }).join("; ") + ").", "Year by year.");
    item("The group is private, sport and recreational pilots aged " + M2.minAge + " or over at the end of " + M2.baseYear + ". The calculation adds no new pilots and no one moves between certificates. Rates never exceed 100% a year. Sport pilots are included, although they need no FAA medical and almost never leave the count; a variant with private certificates only is in the sensitivity table (half gone by the end of " + SC.private.summary.half + ", against " + SC.base.summary.half + "). The aircraft illustration scales the same result by the survey’s count of personal-use aircraft per pilot.", "Group.");
    item("The busiest years are every year at or above " + Math.round(100 * M2.bandFrac) + "% of the highest year. Here the highest year is the first, so the window starts at the first year after the latest count; the single highest year is not a headline.", "Busiest years.");
    var w = h("li", null, h("b", { text: "Weak spots. " }), ""); ul.appendChild(w); var wl = h("ul", { cls: "pp-sub-ul" }); w.appendChild(wl);
    function wk(t) { wl.appendChild(h("li", { text: t })); }
    wk("“No longer counted” mixes death, a lapsed medical, moving to BasicMed (which may or may not keep a pilot in the count), moving up to a commercial certificate, and plain stopping. They cannot be separated here.");
    wk("Returners and late starters are inside the ratios. At 50 and over they are probably few, but the FAA does not say, and they would make the share who stop look smaller than it is.");
    wk("A break in the FAA’s own tables. " + breakText() + " The FAA does not say what changed; it looks like a change in counting, not in aging. " + M2.pairsRecent.filter(function (p) { return p[0] <= BRK + 2; }).length + " of the " + M2.pairsRecent.length + " recent pairs start in " + BRK + ", " + (BRK + 1) + " or " + (BRK + 2) + ", while the counts were still adjusting, which may make the recent rates look more generous than they are. The earlier pairs end before the break; the pair that crosses it is left out.");
    wk("Sport pilots need no FAA medical and almost never leave the count; glider and helicopter-only holders are inside the “private” count. Both pull the rates up and slow the calculated exit. The private-only row in the sensitivity table shows the difference.");
    wk("Rates changed over time (see the retention chart), so the years ahead could look unlike the recent pairs. That is why the table shows other assumptions.");
    wk("Age is as of December 31, and the FAA’s counts are estimates. The age tables are rounded and the total differs by one or two from Table 1.");
    wk("The aircraft illustration needs an owner age that no public record gives, and treats every personal-use aircraft as having one owner.");
    var s2 = $("src-list"); s2.textContent = "";
    D.sources.forEach(function (x) { s2.appendChild(h("li", null, h("a", { href: x.url, target: "_blank", rel: "noopener", text: x.name }), ". " + x.terms)); });
  }

  MM.load("../data/pilots-and-planes.json", [function (data) {
    D = data; A = D.airmen; GA = D.ga; FC = D.forecast; MD = D.medical; M = D.model; Y0 = M.baseYear;
    M.scenarios.forEach(function (x) { SC[x.id] = x; }); BRK = M.breakYear; IMAX = SC.base.summary.gone99 + 3 - Y0; AGEY = Object.keys(A.ages).map(Number).sort(function (a, b) { return a - b; });
    stamp(); deck(); tile(); hero(); certs(); ageChart(); avgChart(); womenText(); where(); fleet(); aircraftAge(); useChart(); retention(); stopsChart(); behind(); sensitivity(); forecast(); medical(); lists(); aircraft(); method();
    var cd = $("calc-det"); if (window.innerWidth >= 900) cd.open = true;
    document.querySelectorAll('a[href="#calc"]').forEach(function (a) { a.addEventListener("click", function () { cd.open = true; }); });
    ["hero-chart", "stops-chart", "ac2-chart"].forEach(function (id) {
      var b = $(id); b.addEventListener("keydown", function (e) {
        var n = IMAX + 1;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") { e.preventDefault(); setIdx(e.key === "Home" ? 0 : e.key === "End" ? n - 1 : IDX + (e.key === "ArrowRight" ? 1 : -1)); }
      });
    });
  }]);
})();
