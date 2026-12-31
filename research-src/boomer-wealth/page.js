/* boomer-wealth page: reads ../data/boomer-wealth.json and draws everything. Uses MM from tools-shared/kit.js.
   Every number on the page is one of three things: a figure published by the Federal Reserve or the Census Bureau (DFA, population,
   housing, business owners, Survey of Consumer Finances, projected population and deaths), a calculation from those figures that the
   page names (a share, a sum, a difference), or a result of the model in the data file, which is labelled as a calculation each time
   it appears. Nothing is a forecast. Dates come from the data file (M.baseYear, M.wealthQuarter), never from this file.
   Money in the DFA is in millions of dollars as published; it is shown in trillions. Model years run July 1 to June 30 and are
   named for the year they start. Colours: blue = people, teal = wealth, violet = homes; grey = context from the Census Bureau. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var GENS = ["Silent", "BabyBoom", "GenX", "Millennial"];
  var GNAME = { Silent: "Born before 1946", BabyBoom: "Baby boomers (1946 to 1964)", GenX: "Generation X (1965 to 1980)", Millennial: "Millennials and younger (1981 on)" };
  var GCOL = { Silent: "var(--bw-s)", BabyBoom: "var(--bw-b)", GenX: "var(--bw-x)", Millennial: "var(--bw-m)" };
  var D, G, Q, L, M, SM, CX, SER;
  function T(musd, d) { return "$" + MM.num(musd / 1e6, d == null ? 1 : d) + " trillion"; }
  function Tn(musd, d) { return MM.num(musd / 1e6, d == null ? 1 : d); }
  function Mi(v, d) { return MM.num(v / 1e6, d == null ? 1 : d) + " million"; }
  function pc(v, d) { return MM.num(v, d == null ? 0 : d) + "%"; }
  function mid(y) { return "mid-" + (y + 1); }                                  // the end of the model year that starts in y
  function per(y) { return y + "–" + String(y + 1).slice(2); }             // 2044-45
  function span(a, b) { return "July " + a + " to June " + (b + 1); }
  function era(y) { var d = y % 10, dec = y - d; return (d <= 3 ? "early " : d <= 6 ? "mid-" : "late ") + dec + "s"; }
  function eraEnd(y) { return era(y + 1); }                                   // "gone by the ..." for a model year that ends in June of y + 1
  function decade(y) { return (y - y % 10) + "s"; }
  function win(w) { return "about " + w[0] + " to " + (w[1] + 1); }
  function mil1(v) { var r = Math.round(v / 1e5) / 10; return (r === Math.round(r) ? String(Math.round(r)) : MM.num(r, 1)); }
  function sum(k, i) { return GENS.reduce(function (t, g) { return t + G[g][k][i]; }, 0); }
  function share(g, k, i) { return 100 * G[g][k][i] / sum(k, i); }
  function qlabel(q) { return q.replace(":Q", " Q"); }
  function qwords(q) { return ["first", "second", "third", "fourth"][+q.slice(6) - 1] + " quarter of " + q.slice(0, 4); }
  function monthYear(d) { return d.replace(/ \d+, /, " "); }                   // "July 1, 2026" -> "July 2026"
  function inWin(arr, w) { var lo = Infinity, hi = -Infinity; for (var y = w[0]; y <= w[1]; y++) { var v = at(arr, y); if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
  function bandRange() { var a = inWin(SER.wInd, SM.bandWindow), b = inWin(SER.wHh, SM.bandWindow), lo = Math.min(a[0], b[0]) / 1e6, hi = Math.max(a[1], b[1]) / 1e6; return "$" + MM.num(lo, 1) + " to $" + MM.num(hi, 1) + " trillion"; }
  function homesLine() { var r = inWin(SER.homes, SM.homes.window); return win(SM.homes.window) + ", " + mil1(r[0]) + " million or more homes a year"; }
  function nearPct() { var m = 0; [SER.deaths, SER.wInd, SER.wHh, SER.homes].forEach(function (a) { var p = a.indexOf(Math.max.apply(null, a)), nb = Math.min(p > 0 ? a[p - 1] : a[p], p + 1 < a.length ? a[p + 1] : a[p]); m = Math.max(m, 1 - nb / a[p]); }); return Math.max(1, Math.ceil(m * 100)); }
  function lab(svg, g, x, y, t, cls, anchor) {   // a label that stays inside the plot: clamp so it cannot run over the axis or off the right edge
    var wd = t.length * 6.9, a = anchor || "start";
    if (a === "end") { if (x - wd < g.mL + 12) x = g.mL + 12 + wd; } else if (a === "start") { if (x + wd > g.w - g.mR) x = g.w - g.mR - wd; }
    return txt(svg, x, y, t, cls, a);
  }
  function at(arr, y) { return arr[SER.year.indexOf(y)]; }

  /* one entry per kind of asset: how to read it from a generation's arrays */
  var KINDS = [
    { id: "home", name: "Homes and land", note: "Owner-occupied real estate at market value, including vacant land and mobile homes.", f: function (g, i) { return G[g].realEstate[i]; } },
    { id: "stock", name: "Corporate shares and mutual funds", note: "Shares in corporations, listed or privately held, and mutual fund shares, held outside retirement plans; the Fed also puts shares of hedge funds and private debt funds in this line. Shares inside retirement plans are counted under retirement.", f: function (g, i) { return G[g].equities[i]; } },
    { id: "ret", name: "401(k)-type retirement plans and annuities", note: "The Fed’s “defined contribution pension entitlements”: what is held in plans where the worker owns an account, plus annuities bought from insurers.", f: function (g, i) { return G[g].dc[i]; } },
    { id: "db", name: "Traditional pensions", note: "Benefits promised by employers and governments (“defined benefit” plans), valued by the Fed as wealth.", f: function (g, i) { return G[g].db[i]; } },
    { id: "biz", name: "Unincorporated business and rental property", note: "The Fed’s “proprietors’ equity in noncorporate business”: businesses a household owns directly, plus real estate it rents out to others. Shares in privately held corporations are not here; they sit in the corporate shares line.", f: function (g, i) { return G[g].business[i]; } },
    { id: "cash", name: "Cash: bank deposits and money funds", note: "Checking and savings deposits, currency, short-term investments and money market fund shares.", f: function (g, i) { return G[g].deposits[i] + G[g].mmf[i]; } },
    { id: "bond", name: "Bonds", note: "Treasury, agency and municipal securities and other debt securities held directly.", f: function (g, i) { return G[g].bonds[i]; } },
    { id: "dur", name: "Vehicles, furniture and other durable goods", note: "Cars, appliances, furniture and similar goods, at current cost.", f: function (g, i) { return G[g].durables[i]; } },
    { id: "oth", name: "Everything else", note: "Life insurance reserves, money owed to the household, and miscellaneous assets.", f: function (g, i) { return G[g].lifeIns[i] + G[g].loansOwed[i] + G[g].miscAssets[i]; } }
  ];

  /* ---------- stamp, deck, tiles ---------- */
  var FEDNOTE = "The Fed’s wealth figures for quarters after its latest Survey of Consumer Finances are, in its words, “extrapolated using temporal disaggregation models” until the next survey.";
  function stamp() {
    var parts = [["Wealth", "Federal Reserve, through " + qlabel(D.dfa.asOf)], ["people", "Census Bureau, " + D.pop.asOf], ["death rates", "Census Bureau 2023 projections"], ["homes", "Census Bureau, " + D.hvs.year + (D.hvs.partialYear ? " (11 months)" : "")], ["businesses", "Census Bureau, " + D.abs.dataYear + " data"]];
    $("stamp").textContent = "Data: " + parts.map(function (x) { return x[0].toLowerCase() + " " + x[1]; }).join("; ") + ". " + FEDNOTE;
  }
  function boomersAtCount() { return M.start.personsAtCount; }
  function deck() {
    var sh = share("BabyBoom", "netWorth", L);
    $("deck").textContent = "Baby boomers hold " + pc(sh, 0) + " of U.S. household net worth. On the Census Bureau’s projected death rates, half of them are gone by the " + eraEnd(SM.halfGone) + ". Wealth passing on is busiest in " + win(SM.bandWindow) + " (" + bandRange() + " a year, depending on how it is counted), and homes in " + win(SM.homes.window) + ".";
  }
  function tiles() {
    var sh = share("BabyBoom", "netWorth", L), nw = G.BabyBoom.netWorth[L], pshare = 100 * boomersAtCount() / D.pop.total;
    $("g-a").textContent = pc(sh, 0);
    $("g-a-say").textContent = "of all the net worth of U.S. households is held by baby boomers: " + T(nw) + " of " + T(sum("netWorth", L)) + " (" + qwords(D.dfa.asOf) + "). Net worth means everything owned minus debts. " + FEDNOTE;
    $("g-a-delta").textContent = "They are about " + pc(pshare, 0) + " of the people living in the U.S. (" + Mi(boomersAtCount()) + " of " + Mi(D.pop.total, 0) + ", counted by age in the Census Bureau’s " + D.pop.asOf + " estimate).";
  }

  /* ---------- shared time axis and readouts ---------- */
  var X0, X1, N, CH = [], IDX = -1, ROS = [];
  function geom(box, hFull, hSmall, mT, mB) {
    var w = Math.max(280, Math.floor(box.clientWidth)), small = w < 600, g = { w: w, small: small, mL: small ? 38 : 54, mR: small ? 12 : 22, mT: mT, mB: mB };
    g.pw = w - g.mL - g.mR; g.ht = small ? hSmall : hFull; g.ph = g.ht - mT - mB;
    g.X = function (t) { return g.mL + g.pw * (t - X0) / (X1 - X0); };
    return g;
  }
  function txt(svg, x, y, t, cls, anchor) { var e = s("text", { x: x.toFixed ? +x.toFixed(1) : x, y: +y.toFixed(1), "class": cls || "" }); if (anchor) e.setAttribute("text-anchor", anchor); e.textContent = t; svg.appendChild(e); return e; }
  function niceTicks(max, want) {
    var mag = Math.pow(10, Math.floor(Math.log(max / want) / Math.LN10)), step = mag, m = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < m.length; i++) { step = m[i] * mag; if (max / step <= want) break; }
    var t = []; for (var v = 0; v <= max * 1.0001; v += step) t.push(+v.toFixed(6)); return t;
  }
  function yAxis(svg, g, max, want, fmt, top) {       // draws gridlines up to the top of the plot; returns Y
    var Y = function (v) { return g.mT + g.ph * (1 - v / top); };
    niceTicks(top, want).forEach(function (v) { var yy = Y(v); svg.appendChild(s("line", { x1: g.mL, x2: g.mL + g.pw, y1: yy, y2: yy, "class": v === 0 ? "zero" : "grid" })); txt(svg, g.mL - 7, yy + 4, fmt(v), "", "end"); });
    return Y;
  }
  function xTicks(svg, g, o) {
    var y0 = g.mT + g.ph, start = o.startLabel || (g.small ? String(M.baseYear) : monthYear(M.baseDate)), hw = g.small ? 16 : 15, lastEnd = g.mL + start.length * (g.small ? 6.9 : 7.3);
    txt(svg, g.mL, y0 + 18, start, "bw-yr", "start");
    if (o.ages) { txt(svg, g.mL - 7, y0 + 35, "aged", "bw-age", "end"); txt(svg, g.mL, y0 + 35, ages(X0, g), "bw-age", "start"); }
    svg.appendChild(s("line", { x1: g.mL, x2: g.mL, y1: y0, y2: y0 + 5, "class": "zero" }));
    for (var t = Math.ceil((X0 + 1) / 10) * 10; t <= X1; t += 10) {
      var xx = g.X(t); svg.appendChild(s("line", { x1: xx, x2: xx, y1: y0, y2: y0 + 5, "class": "zero" }));
      if (xx - hw < lastEnd + 8 || xx + hw > g.w) continue; lastEnd = xx + hw;
      txt(svg, xx, y0 + 18, String(t), "bw-yr", "middle");
      if (o.ages && ages(t, g)) txt(svg, xx, y0 + 35, ages(t, g), "bw-age", "middle");
    }
  }
  function ages(t, g) { var old = t - 1946, young = Math.max(t - 1965, 0); return old > 100 ? Math.min(young, 100) + "+" : young + "–" + old; }
  function bandRect(svg, g, w, label, o) {            // the shaded busiest years of one chart, with its label above the plot
    var x0 = g.X(w[0]), x1 = g.X(Math.min(w[1] + 1, X1));
    svg.appendChild(s("rect", { x: x0, y: g.mT, width: x1 - x0, height: g.ph, "class": "bw-win" }));
    svg.appendChild(s("line", { x1: x0, x2: x1, y1: g.mT, y2: g.mT, "class": "bw-winline" }));
    if (label) { var wd = label.length * 6.4, anchor = x0 + wd > g.w - 4 ? "end" : "start"; txt(svg, anchor === "end" ? x1 : x0, g.mT - 7, label, "bw-wl", anchor); }
  }
  function cross(svg, g, bottom) { var c = s("line", { y1: g.mT - 2, y2: bottom, "class": "cross", visibility: "hidden" }); svg.appendChild(c); return c; }
  function wire(box, svg, g, c, extra) {
    var hit = s("rect", { x: g.mL, y: g.mT - 2, width: g.pw, height: g.ph + 4, fill: "transparent" }); svg.appendChild(hit);
    function idxOf(e) { var r = svg.getBoundingClientRect(), f = (e.clientX - r.left) * (g.w / r.width); return Math.max(0, Math.min(N - 1, Math.floor((f - g.mL) / g.pw * (X1 - X0)))); }
    hit.addEventListener("pointermove", function (e) { setIdx(idxOf(e)); });
    hit.addEventListener("pointerdown", function (e) { setIdx(idxOf(e)); });
    var ch = { box: box, mark: function (i) { var xx = g.X(SER.year[i] + 0.5); c.setAttribute("x1", xx); c.setAttribute("x2", xx); c.setAttribute("visibility", "visible"); if (extra) extra(i, xx); }, hide: function () { c.setAttribute("visibility", "hidden"); } };
    CH.push(ch); if (IDX >= 0) ch.mark(IDX);
  }
  function setIdx(i) { IDX = i; CH.forEach(function (c) { c.mark(i); }); ROS.forEach(function (f) { f(i); }); }
  var BOXES = [], pend = false;
  function redrawAll() { if (pend) return; pend = true; requestAnimationFrame(function () { pend = false; CH = []; BOXES.forEach(function (b) { b.fn(); }); }); }
  function reg(boxId, fn) {
    var box = $(boxId); BOXES.push({ box: box, fn: fn }); fn();
    if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; redrawAll(); } }).observe(box); }
  }
  function yearsText(i) { return "July " + SER.year[i] + " to June " + (SER.year[i] + 1); }

  /* ---------- the hero timeline: boomers still alive ---------- */
  function hero() {
    var box = $("hero-chart"), alive = SER.alive, dth = SER.deaths, endV = alive[N - 1] - dth[N - 1];
    var MS = [[0.5, "Half gone", SM.halfGone], [0.75, "3 in 4 gone", SM.gone75], [0.9, "9 in 10 gone", SM.gone90], [0.99, "Almost all gone", SM.gone99]];
    function draw() {
      var g = geom(box, 410, 340, 16, 56), small = g.small, yTop = 80;
      var svg = s("svg", { viewBox: "0 0 " + g.w + " " + g.ht, width: g.w, height: g.ht, role: "img", "aria-label": box.getAttribute("data-aria") || "" });
      box.textContent = ""; box.appendChild(svg);
      // decade bands
      for (var d = 2030; d < X1; d += 20) { var xa = g.X(Math.max(d, X0)), xb = g.X(Math.min(d + 10, X1)); svg.appendChild(s("rect", { x: xa, y: g.mT, width: Math.max(0, xb - xa), height: g.ph, "class": "bw-dec" })); }
      var Y = yAxis(svg, g, 80, 4, function (v) { return v === 0 ? "0" : v + "M"; }, yTop);
      bandRect(svg, g, SM.bandWindow, null);
      // the curve
      var pts = alive.map(function (v, i) { return [g.X(SER.year[i]), Y(v / 1e6)]; }); pts.push([g.X(X1), Y(endV / 1e6)]);
      var ln = pts.map(function (q, i) { return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join("");
      svg.appendChild(s("path", { d: ln + "L" + g.X(X1).toFixed(1) + " " + Y(0) + "L" + g.X(X0).toFixed(1) + " " + Y(0) + "Z", "class": "bw-area", style: "fill:var(--bw-b)" }));
      svg.appendChild(s("path", { d: ln, "class": "ln", style: "stroke:var(--bw-b)", "stroke-width": 3 }));
      // the first label, inside the area, under the start of the curve
      var lw = small ? 100 : 150, lx = g.mL + 8, cy = 0;
      pts.forEach(function (q, i) { if (i && q[0] >= lx + lw && !cy) { var p = pts[i - 1]; cy = p[1] + (q[1] - p[1]) * (lx + lw - p[0]) / (q[0] - p[0]); } });
      var ly = Math.min(Y(0) - 22, Math.max(Y(alive[0] / 1e6) + 40, cy + 34));
      txt(svg, lx, ly, small ? Mi(alive[0], 1) : Mi(alive[0], 1) + " alive", "bw-big");
      txt(svg, lx, ly + 17, (small ? "alive in " : "in ") + monthYear(M.baseDate), "bw-sub");
      // the story, written on the curve
      var LB = MS.map(function (m) {
        var k = m[2] - SER.year[0], tx = g.X(m[2] + 1), v = (k + 1 < N ? alive[k + 1] : endV) / 1e6, l2 = "by the " + eraEnd(m[2]);
        var w = Math.max(m[1].length * 7.6, l2.length * 6.3), edge = tx + 11 + w > g.mL + g.pw;
        return { m: m, tx: tx, ty: Y(v), lx: edge ? tx - 11 - w : tx + 11, edge: edge, w: w, l2: l2, dy: 0 };
      });
      if (!small) LB.forEach(function (o, i) {      // place left to right; if a label would touch an earlier one, lift it
        [0, 42, 84, 126].some(function (dy) {
          o.dy = dy; var y1 = o.ty - dy - 36, y2 = o.ty - dy;
          return !LB.slice(0, i).some(function (p) { return o.lx < p.lx + p.w + 2 && p.lx < o.lx + o.w + 2 && y1 < p.ty - p.dy && p.ty - p.dy - 36 < y2; });
        });
      });
      LB.forEach(function (o, n) {
        svg.appendChild(s("line", { x1: o.tx, x2: o.tx, y1: o.ty, y2: Y(0), "class": "bw-drop" }));
        if (small) {
          svg.appendChild(s("circle", { cx: o.tx, cy: o.ty, r: 10, "class": "bw-mk" }));
          txt(svg, o.tx, o.ty + 4.5, String(n + 1), "bw-num", "middle");
        } else {
          svg.appendChild(s("circle", { cx: o.tx, cy: o.ty, r: 5.5, "class": "bw-mk" }));
          if (o.dy) svg.appendChild(s("line", { x1: o.tx, x2: o.tx, y1: o.ty, y2: o.ty - o.dy - 18, "class": "bw-drop" }));
          var edge = o.edge, ax = edge ? o.tx - 11 : o.lx;
          txt(svg, ax, o.ty - 22 - o.dy, o.m[1], "bw-ml", edge ? "end" : null);
          txt(svg, ax, o.ty - 6 - o.dy, o.l2, "bw-mt", edge ? "end" : null);
        }
      });
      // the busiest years, in words and dollars
      var bx = g.X(SM.bandWindow[0]), bx1 = g.X(SM.bandWindow[1] + 1);
      if (small) { txt(svg, bx + 4, g.mT + 15, "Busiest years", "bw-wl"); txt(svg, bx + 4, g.mT + 30, "for wealth", "bw-wl"); txt(svg, bx + 4, g.mT + 45, SM.bandWindow[0] + "–" + String(SM.bandWindow[1] + 1).slice(2), "bw-wt"); }
      else {
        txt(svg, bx + 10, g.mT + 20, "Busiest years for wealth: " + win(SM.bandWindow), "bw-wl");
        txt(svg, bx + 10, g.mT + 38, "roughly " + bandRange() + " a year,", "bw-wt");
        txt(svg, bx + 10, g.mT + 54, "depending on how it is counted", "bw-wt");
        var hl = homesLine();
        if (g.w < 1000) { var k = hl.indexOf(", "); txt(svg, bx + 10, g.mT + 74, "Homes: " + hl.slice(0, k + 1), "bw-wt"); txt(svg, bx + 10, g.mT + 90, hl.slice(k + 2), "bw-wt"); }
        else txt(svg, bx + 10, g.mT + 74, "Homes: " + hl, "bw-wt");
      }
      xTicks(svg, g, { ages: true });
      var c = cross(svg, g, g.mT + g.ph); wire(box, svg, g, c);
    }
    reg("hero-chart", draw);
    // the numbered list for phones
    var ol = $("hero-list"); ol.textContent = "";
    MS.forEach(function (m, n) { ol.appendChild(h("li", null, h("span", null, h("b", { text: m[1] + " by the " + eraEnd(m[2]) }), " (" + mid(m[2]) + "; " + Mi(m[2] - SER.year[0] + 1 < N ? alive[m[2] - SER.year[0] + 1] : endV, 0) + " left)"))); });
    $("hero-band").textContent = "Busiest years for wealth passing on: " + win(SM.bandWindow) + " (a calculation), roughly " + bandRange() + " a year depending on how it is counted. Homes: " + homesLine() + ".";
    box.setAttribute("data-aria", "Chart: boomers still alive, from " + Mi(alive[0], 1) + " in " + monthYear(M.baseDate) + ". Half gone by the " + eraEnd(SM.halfGone) + ", three in four by the " + eraEnd(SM.gone75) + ", nine in ten by the " + eraEnd(SM.gone90) + ", almost all by the " + eraEnd(SM.gone99) + ". Busiest years for wealth passing on, " + win(SM.bandWindow) + "; for homes, " + win(SM.homes.window) + ".");
    // readout for the hero
    var ro = $("hero-ro");
    function fill(i) {
      ro.textContent = "";
      var cells = [["Model year", yearsText(i).replace("July ", "Jul ").replace("June ", "Jun ")], ["Boomers alive on July 1", Mi(SER.alive[i], 1)], ["Deaths in the year", MM.num(SER.deaths[i] / 1e6, 2) + " million"], ["Wealth passing on", "$" + MM.num(Math.min(SER.wInd[i], SER.wHh[i]) / 1e6, 1) + " to $" + MM.num(Math.max(SER.wInd[i], SER.wHh[i]) / 1e6, 1) + " trillion"], ["Homes passing on", MM.num(SER.homes[i] / 1e3, 0) + " thousand"]];
      cells.forEach(function (c) { ro.appendChild(h("div", null, h("span", { text: c[0] }), h("b", { text: c[1] }))); });
    }
    ROS.push(fill); fill(0);
  }

  /* ---------- the three panels ---------- */
  function panelTitle(id, t, cap) { $(id + "-t").textContent = t; $(id + "-c").textContent = cap; }
  function deathsPanel() {
    var box = $("p1-chart"), dth = SER.deaths, all = CX.allDeaths, pk = dth.indexOf(Math.max.apply(null, dth)), pkYear = SER.year[pk];
    var share = 100 * dth[pk] / all[pk];
    panelTitle("p1", "Deaths: boomer deaths peak near " + Mi(SM.peakDeathsN, 1) + " a year, in the " + era(pkYear + 1),
      "Blue bars: boomers who die each year (our calculation). Grey line: all deaths in the U.S., from the Census Bureau’s own projection, for scale. At the peak, boomers would be about " + Math.round(share) + " in every 100 deaths; in " + monthYear(M.baseDate) + " about " + Math.round(100 * dth[0] / all[0]) + " in every 100.");
    function draw() {
      var g = geom(box, 210, 190, 24, 26), small = g.small, top = Math.max.apply(null, all) / 1e6 * 1.1;
      var svg = s("svg", { viewBox: "0 0 " + g.w + " " + g.ht, width: g.w, height: g.ht, role: "img", "aria-label": "Chart: boomer deaths each year compared with all U.S. deaths in the Census Bureau projection." });
      box.textContent = ""; box.appendChild(svg);
      var Y = yAxis(svg, g, Math.max.apply(null, all) / 1e6, 4, function (v) { return v === 0 ? "0" : v + "M"; }, top);
      bandRect(svg, g, SM.deathsWindow, small ? "Busiest years" : "Busiest years: " + win(SM.deathsWindow));
      dth.forEach(function (v, i) { var x = g.X(SER.year[i]) + 0.7, w = Math.max(1, g.X(SER.year[i] + 1) - g.X(SER.year[i]) - 1.4), yy = Y(v / 1e6); svg.appendChild(s("rect", { x: x, y: yy, width: w, height: Y(0) - yy, "class": "bw-bar" + (i === pk ? " pk" : ""), rx: 1 })); });
      var ln = all.map(function (v, i) { return (i ? "L" : "M") + g.X(SER.year[i] + 0.5).toFixed(1) + " " + Y(v / 1e6).toFixed(1); }).join("");
      svg.appendChild(s("path", { d: ln, "class": "ln bw-ctx" }));
      txt(svg, g.mL + g.pw, Y(all[N - 1] / 1e6) + (small ? -8 : 18), small ? "All U.S. deaths" : "All U.S. deaths, Census projection", "bw-cl", "end");
      txt(svg, g.X(pkYear + 0.5), Y(dth[pk] / 1e6) - 8, Mi(dth[pk], 1) + " boomers", "bw-pl", "middle");
      xTicks(svg, g, {});
      var c = cross(svg, g, g.mT + g.ph); wire(box, svg, g, c);
    }
    reg("p1-chart", draw);
    var ro = $("p1-ro"); ROS.push(function (i) { ro.textContent = yearsText(i) + ": " + MM.num(SER.deaths[i] / 1e6, 2) + " million boomers die. All U.S. deaths in the projection: " + MM.num(CX.allDeaths[i] / 1e6, 2) + " million."; }); ROS[ROS.length - 1](0);
  }
  function wealthPanel() {
    var box = $("p2-chart"), a = SER.wInd, b = SER.wHh, hi = Math.max(SM.wInd.peakValue, SM.wHh.peakValue) / 1e6;
    var d1 = decade(SM.wInd.peak), d2 = decade(SM.wHh.peak);
    var lo2 = Math.min(SM.wInd.peakValue, SM.wHh.peakValue), hi2 = Math.max(SM.wInd.peakValue, SM.wHh.peakValue);
    panelTitle("p2", "Wealth: about $" + MM.num(lo2 / 1e6, 1) + " to $" + MM.num(hi2 / 1e6, 1) + " trillion a year passes on at the peak, in the " + (d1 === d2 ? d1 : d1 + " and " + d2),
      "Teal lines: the Fed’s " + T(M.wealthNetWorthMusd) + " of boomer net worth, split equally and released over time (our calculation). The two lines count it two ways. Dollars of the " + qwords(M.wealthQuarter) + ", with no growth.");
    function draw() {
      var g = geom(box, 240, 210, 24, 26), small = g.small, top = hi * 1.3;
      var svg = s("svg", { viewBox: "0 0 " + g.w + " " + g.ht, width: g.w, height: g.ht, role: "img", "aria-label": "Chart: wealth passing on each year, counted two ways." });
      box.textContent = ""; box.appendChild(svg);
      var Y = yAxis(svg, g, hi, 4, function (v) { return v === 0 ? "$0" : "$" + v + "T"; }, top);
      bandRect(svg, g, SM.bandWindow, small ? "Busiest years" : "Busiest years: " + win(SM.bandWindow));
      var up = [], lo = []; for (var j = 0; j < N; j++) { var u = a[j] / 1e6, v = b[j] / 1e6, xx = g.X(SER.year[j] + 0.5); up.push([xx, Y(Math.max(u, v))]); lo.push([xx, Y(Math.min(u, v))]); }
      svg.appendChild(s("path", { d: up.map(function (q, i) { return (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join("") + lo.slice().reverse().map(function (q) { return "L" + q[0].toFixed(1) + " " + q[1].toFixed(1); }).join("") + "Z", "class": "bw-fill-w" }));
      function path(arr) { return arr.map(function (v, i) { return (i ? "L" : "M") + g.X(SER.year[i] + 0.5).toFixed(1) + " " + Y(v / 1e6).toFixed(1); }).join(""); }
      svg.appendChild(s("path", { d: path(a), "class": "ln", style: "stroke:var(--bw-w)", "stroke-width": 2.6 }));
      svg.appendChild(s("path", { d: path(b), "class": "ln", style: "stroke:var(--bw-w)", "stroke-width": 2.6, "stroke-dasharray": "7 5" }));
      var pa = SM.wInd.peak, pb = SM.wHh.peak;
      lab(svg, g, g.X(pa + 0.5) - 8, Y(SM.wInd.peakValue / 1e6) - 8, small ? "at each death" : "if it passes at each death", "bw-pl", "end");
      lab(svg, g, g.X(pb + 0.5) + 8, Y(SM.wHh.peakValue / 1e6) - (small ? 24 : 8), small ? "last spouse’s death" : "if it passes when the last spouse dies", "bw-pl", "start");
      xTicks(svg, g, {});
      var c = cross(svg, g, g.mT + g.ph); wire(box, svg, g, c);
    }
    reg("p2-chart", draw);
    var ro = $("p2-ro"); ROS.push(function (i) { ro.textContent = yearsText(i) + ": $" + MM.num(SER.wInd[i] / 1e6, 2) + " trillion if released at each death; $" + MM.num(SER.wHh[i] / 1e6, 2) + " trillion if released when the last person in a household dies."; }); ROS[ROS.length - 1](0);
  }
  function homesPanel() {
    var box = $("p3-chart"), hm = SER.homes, pkY = SM.homes.peak, p25 = CX.p2544;
    panelTitle("p3", "Homes: the busiest year is about " + MM.num(SM.homes.peakValue / 1e6, 1) + " million boomer-owned homes, in the " + era(pkY + 1),
      "Violet: owner households whose householder is a boomer, counted as passing on when the last person in the household dies (our calculation). Grey: people aged 25 to 44 in the Census Bureau’s projection, for scale.");
    function draw() {
      var g = geom(box, 210, 190, 24, 26), small = g.small, top = Math.max.apply(null, hm) / 1e6 * 1.32;
      var svg = s("svg", { viewBox: "0 0 " + g.w + " " + g.ht, width: g.w, height: g.ht, role: "img", "aria-label": "Chart: boomer-owned homes passing on each year." });
      box.textContent = ""; box.appendChild(svg);
      var Y = yAxis(svg, g, Math.max.apply(null, hm) / 1e6, 4, function (v) { return v === 0 ? "0" : MM.num(v, 1) + "M"; }, top);
      bandRect(svg, g, SM.homes.window, small ? "Busiest years" : "Busiest years: " + win(SM.homes.window));
      var ln = hm.map(function (v, i) { return (i ? "L" : "M") + g.X(SER.year[i] + 0.5).toFixed(1) + " " + Y(v / 1e6).toFixed(1); }).join("");
      svg.appendChild(s("path", { d: ln + "L" + g.X(SER.year[N - 1] + 0.5).toFixed(1) + " " + Y(0) + "L" + g.X(SER.year[0] + 0.5).toFixed(1) + " " + Y(0) + "Z", "class": "bw-area", style: "fill:var(--bw-h)" }));
      svg.appendChild(s("path", { d: ln, "class": "ln", style: "stroke:var(--bw-h)", "stroke-width": 2.6 }));
      txt(svg, g.X(pkY + 0.5), Y(SM.homes.peakValue / 1e6) - 8, "about " + MM.num(SM.homes.peakValue / 1e6, 1) + " million", "bw-pl", "middle");
      xTicks(svg, g, {});
      var c = cross(svg, g, g.mT + g.ph); wire(box, svg, g, c);
    }
    reg("p3-chart", draw);
    // the buyer-age strip
    var b2 = $("p3b-chart");
    function drawB() {
      var gs = b2.clientWidth < 600, g = geom(b2, 92, 124, gs ? 52 : 20, 8), top = 125, svg = s("svg", { viewBox: "0 0 " + g.w + " " + g.ht, width: g.w, height: g.ht, role: "img", "aria-label": "Chart: people aged 25 to 44 in the Census Bureau projection." });
      b2.textContent = ""; b2.appendChild(svg);
      var Y = function (v) { return g.mT + g.ph * (1 - v / top); };
      [0, 50, 100].forEach(function (v) { svg.appendChild(s("line", { x1: g.mL, x2: g.mL + g.pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); txt(svg, g.mL - 7, Y(v) + 4, v === 0 ? "0" : v + "M", "", "end"); });
      var ln = p25.map(function (v, i) { return (i ? "L" : "M") + g.X(SER.year[i] + 0.5).toFixed(1) + " " + Y(v / 1e6).toFixed(1); }).join("");
      svg.appendChild(s("path", { d: ln, "class": "ln bw-ctx", "stroke-width": 2.4 }));
      var pk = SER.year.indexOf(pkY);
      svg.appendChild(s("circle", { cx: g.X(pkY + 0.5), cy: Y(p25[pk] / 1e6), r: 4, "class": "bw-ctxdot" }));
      if (gs) { txt(svg, g.mL + 2, g.mT - 24, "People aged 25 to 44, projected:", "bw-cl"); txt(svg, g.mL + 2, g.mT - 7, MM.num(p25[0] / 1e6, 1) + "M in " + SER.year[0] + ", " + MM.num(p25[pk] / 1e6, 1) + "M in " + pkY, "bw-cl"); }
      else txt(svg, g.mL + 4, g.mT - 6, "People aged 25 to 44, projected: " + Mi(p25[0], 1) + " in " + SER.year[0] + ", " + Mi(p25[pk], 1) + " in " + pkY, "bw-cl");
    }
    reg("p3b-chart", drawB);
    var ro = $("p3-ro"); ROS.push(function (i) { ro.textContent = yearsText(i) + ": " + MM.num(SER.homes[i] / 1e3, 0) + " thousand boomer-owned homes pass on. People aged 25 to 44 in " + SER.year[i] + ", projected: " + Mi(CX.p2544[i], 1) + "."; }); ROS[ROS.length - 1](0);
    var bl = $("p3-base"); bl.textContent = "How does this compare with today? We cannot say for homes: no government file we found counts how many homes pass to heirs each year at present, so there is no baseline to draw. We can for deaths. The Census Bureau projects " + Mi(CX.allDeaths[0], 1) + " deaths of all Americans in the year to June " + (SER.year[0] + 1) + ", " + Mi(CX.age80up[0], 1) + " of them people aged 80 and over. For scale, all U.S. deaths in that projection rise from " + Mi(CX.allDeaths[0], 2) + " a year now to " + Mi(CX.allDeaths[SER.year.indexOf(SM.peakDeaths)], 2) + " in the year boomer deaths peak (" + per(SM.peakDeaths) + "). The charts above show the boomers’ part of it."
  }

  /* ---------- what this assumes, and how much it matters ---------- */
  function assumes() {
    var tb = $("sens-tbl"); tb.textContent = "";
    M.sensitivity.forEach(function (v, i) {
      tb.appendChild(h("tr", { cls: i ? "" : "bw-hl" }, h("td", { text: v.label }), h("td", { cls: "n", text: mid(v.halfGone), "data-l": "Half gone by" }), h("td", { cls: "n", text: win(v.band).replace("about ", ""), "data-l": "Wealth busiest years" }), h("td", { cls: "n", text: mid(v.homesQ50), "data-l": "Half the homes by" })));
    });
    var base = M.sensitivity[0], mx = M.sensitivity.reduce(function (t, v) { return Math.max(t, Math.abs(v.band[0] - base.band[0]), Math.abs(v.band[1] - base.band[1]), Math.abs(v.halfGone - base.halfGone), Math.abs(v.homesQ50 - base.homesQ50)); }, 0);
    $("sens-say").textContent = "Reasonable changes to the assumptions move the timing by up to " + mx + " years, and living longer moves it later. So read these as a range of years, not a forecast. A single peak year is not meaningful: the years right before and after each peak are within " + nearPct() + "% of it.";
  }

  /* ---------- the written reading of the timeline ---------- */
  function timelineText() {
    var b = SM.wInd, c = SM.wHh, hm = SM.homes, st = M.start;
    var rd = $("tl-read"); rd.textContent = "";
    function p(t) { var i = t.indexOf(". "); rd.appendChild(h("p", null, h("b", { text: t.slice(0, i + 2) }), t.slice(i + 2))); }
    p("People. On the Census Bureau’s projected death rates, half of the " + Mi(st.persons, 1) + " boomers alive in " + monthYear(M.baseDate) + " are gone by " + mid(SM.halfGone) + ". Three in four are gone by " + mid(SM.gone75) + ", nine in ten by " + mid(SM.gone90) + " and 99 in 100 by " + mid(SM.gone99) + ". The most deaths in one year, about " + Mi(SM.peakDeathsN, 1) + ", come in " + per(SM.peakDeaths) + ", but the years around it are almost as busy: every year from " + SM.deathsWindow[0] + " to " + (SM.deathsWindow[1] + 1) + " has at least four-fifths as many.");
    p("Wealth. The Fed counts " + T(M.wealthNetWorthMusd) + " of net worth for boomers. If it were released in step with deaths, with each person holding an equal share, the yearly amount would peak at about " + T(b.peakValue, 1) + " in " + per(b.peak) + ". If a household’s wealth were released only when the last person in it dies, the peak would come later, about " + T(c.peakValue, 1) + " in " + per(c.peak) + ". Half has moved by " + mid(b.q50) + " on the first count and by " + mid(c.q50) + " on the second.");
    p("Homes. The Census Bureau counts about " + MM.num(M.ownerEstimate.ownerHouseholds / 1000, 1) + " million owner households whose householder is a boomer (our estimate, see below). If each home is counted as released when its household ends, the model’s highest year is about " + MM.num(hm.peakValue / 1e6, 1) + " million homes, in " + per(hm.peak) + ", and the busiest years run " + span(hm.window[0], hm.window[1]) + ". Half of these homes have been released by " + mid(hm.q50) + ".");
    var tb = $("tl-tbl"); tb.textContent = "";
    for (var i = 0; i < SER.year.length; i++) tb.appendChild(h("tr", null, h("td", { text: span(SER.year[i], SER.year[i]) }), h("td", { cls: "n", text: MM.num(SER.alive[i] / 1e6, 2) }), h("td", { cls: "n", text: MM.num(SER.deaths[i] / 1e3, 0) }),
      h("td", { cls: "n", text: MM.num(SER.wInd[i] / 1e6, 2) }), h("td", { cls: "n", text: MM.num(SER.wHh[i] / 1e6, 2) }), h("td", { cls: "n", text: MM.num(SER.homes[i] / 1e3, 0) })));
  }

  /* ---------- what they own ---------- */
  function owns() {
    var wrap = $("own-rows"); wrap.textContent = "";
    var tA = G.BabyBoom.assets[L];
    var rows = KINDS.map(function (k) { return { k: k, v: k.f("BabyBoom", L), all: GENS.reduce(function (t, g) { return t + k.f(g, L); }, 0) }; });
    var chk = rows.reduce(function (t, r) { return t + r.v; }, 0); // pieces add to the total assets of boomers
    rows.sort(function (a, b) { return b.v - a.v; });
    function bar(get) {
      var tot = GENS.reduce(function (t, g) { return t + get(g); }, 0), b = h("div", { cls: "bw-stk", role: "img" });
      var parts = GENS.map(function (g) { return GNAME[g] + " " + pc(100 * get(g) / tot, 0); }); b.setAttribute("aria-label", parts.join(", "));
      GENS.forEach(function (g) { var pcs = 100 * get(g) / tot; var sg = h("span", { cls: "bw-g " + (g === "BabyBoom" ? "bw-bb" : ""), style: "width:" + pcs + "%;background:" + GCOL[g], title: GNAME[g] + ": " + pc(pcs, 1) }); if (pcs >= 7) sg.appendChild(h("b", { text: pc(pcs, 0) })); b.appendChild(sg); });
      return b;
    }
    function row(name, note, v, ofAssets, getter, cls) {
      return h("div", { cls: "bw-row " + (cls || "") }, h("div", { cls: "bw-rn" }, h("b", { text: name }), note ? h("span", { text: note }) : null),
        h("div", { cls: "bw-rv" }, h("b", { text: "$" + Tn(v, 1) + "T" }), ofAssets == null ? null : h("span", { text: pc(ofAssets, 0) + " of their assets" })), bar(getter));
    }
    wrap.appendChild(h("div", { cls: "bw-rowh" }, h("span", { text: "Kind of asset" }), h("span", { text: "Boomers hold" }), h("span", { text: "Who holds all of it, by birth year" })));
    wrap.appendChild(row("Net worth", "Everything owned minus all debts", G.BabyBoom.netWorth[L], null, function (g) { return G[g].netWorth[L]; }, "tot"));
    wrap.appendChild(row("Total assets", "Before subtracting debts", tA, 100, function (g) { return G[g].assets[L]; }, "tot"));
    var sa = h("button", { cls: "bw-showall", type: "button", text: "Show all kinds of asset and debts" }); sa.addEventListener("click", function () { var o = wrap.classList.toggle("bw-open"); sa.textContent = o ? "Show fewer" : "Show all kinds of asset and debts"; }); 
    rows.forEach(function (r, ri) { if (ri === 5) wrap.appendChild(sa); wrap.appendChild(row(r.k.name, null, r.v, 100 * r.v / tA, function (g) { return r.k.f(g, L); }, ri >= 5 ? "bw-more" : "")); });
    var nl = $("own-notes"); nl.textContent = ""; KINDS.forEach(function (k) { nl.appendChild(h("li", null, h("b", { text: k.name + ". " }), k.note)); });
    wrap.appendChild(row("Debts: all", "Mortgages, credit cards, student and car loans, and others", G.BabyBoom.liabilities[L], null, function (g) { return G[g].liabilities[L]; }, "debt bw-more"));
    wrap.appendChild(row("Home mortgages owed", "The part of debts that is mortgages", G.BabyBoom.mortgages[L], null, function (g) { return G[g].mortgages[L]; }, "debt bw-more"));
    $("own-chk").textContent = "The kinds above add up to the Fed’s total for boomer assets (" + T(tA) + "): " + T(chk) + " from adding the pieces, within rounding.";
    var key = $("own-key"); key.textContent = "";
    GENS.forEach(function (g) { key.appendChild(h("li", null, h("i", { style: "background:" + GCOL[g] }), GNAME[g])); });
    var home = share("BabyBoom", "realEstate", L), biz = share("BabyBoom", "business", L), stock = share("BabyBoom", "equities", L), cash = 100 * (G.BabyBoom.deposits[L] + G.BabyBoom.mmf[L]) / (sum("deposits", L) + sum("mmf", L)), bond = share("BabyBoom", "bonds", L), db = share("BabyBoom", "db", L), dc = share("BabyBoom", "dc", L);
    var rd = $("own-read"); rd.textContent = "";
    function p(t) { rd.appendChild(h("p", { text: t })); }
    p("Boomers hold " + pc(home, 0) + " of the value of owner-occupied homes and land, " + pc(stock, 0) + " of corporate shares and mutual funds held outside retirement plans, " + pc(cash, 0) + " of cash and money funds, " + pc(bond, 0) + " of directly held bonds, " + pc(biz, 0) + " of unincorporated business and rental property, " + pc(dc, 0) + " of 401(k)-type plans and annuities, and " + pc(db, 0) + " of traditional pensions. Their largest single kind of asset is " + rows[0].k.name.toLowerCase() + " (" + T(rows[0].v) + ", " + pc(100 * rows[0].v / tA, 0) + " of their assets).");
    p("Averages hide a wide spread. The Fed publishes these figures for the whole generation, so this page cannot say how many boomers hold the wealth. For all U.S. households, the top 10% hold " + pc(D.dfa.concentration.top10, 0) + " of net worth and the bottom half holds " + pc(D.dfa.concentration.bottom50, 1) + " (the Fed’s wealth-group file; it does not split these groups by generation).");
  }

  /* ---------- since 1989 ---------- */
  function history() {
    var n = Q.length, x = Q.slice();
    function ser(name, color, k) { return { name: name, color: color, v: x.map(function (q, i) { return share("BabyBoom", k, i); }) }; }
    var series = [ser("Corporate shares", "var(--bw-x)", "equities"), ser("Unincorporated business", "var(--bw-h)", "business"), ser("Net worth", "var(--bw-b)", "netWorth"), ser("Homes", "var(--bw-m)", "realEstate")];
    function xt(q, i) { return q.slice(5) === "Q1" && +q.slice(0, 4) % 5 === 0 ? q.slice(0, 4) : (i === 0 ? q.slice(0, 4) : null); }
    MM.line($("h-chart"), { mR: 235, series: series, x: x, fmt: function (v) { return MM.num(v, 0) + "%"; }, xTick: xt, tipTitle: function (q) { return qlabel(q) + ": share held by boomers"; }, aria: "Boomer share of net worth, homes, corporate shares and unincorporated business, 1989 to " + D.dfa.asOf, zero: 0, pad: 0 });
    MM.key($("h-key"), series.map(function (q) { return [q.color, q.name, true]; }));
    var ages = D.dfa.ages, tn = function (c, i) { return 100 * ages[c].netWorth[i] / (ages.age70plus.netWorth[i] + ages.age55to69.netWorth[i] + ages.age40to54.netWorth[i] + ages.ageunder40.netWorth[i]); };
    var s2 = [["age70plus", "Age 70 and over", "var(--bw-s)"], ["age55to69", "Age 55 to 69", "var(--bw-b)"], ["age40to54", "Age 40 to 54", "var(--bw-x)"], ["ageunder40", "Under 40", "var(--bw-m)"]].map(function (a) { return { name: a[1], color: a[2], v: x.map(function (q, i) { return tn(a[0], i); }) }; });
    var done = false, det = $("a-det");
    det.addEventListener("toggle", function () {
      if (!det.open || done) return; done = true;
      MM.line($("a-chart"), { series: s2, x: x, fmt: function (v) { return MM.num(v, 0) + "%"; }, xTick: xt, tipTitle: function (q) { return qlabel(q) + ": share of net worth by age"; }, aria: "Share of household net worth held by each age group, 1989 to " + D.dfa.asOf, zero: 0, pad: 0 });
      MM.key($("a-key"), s2.map(function (q) { return [q.color, q.name, true]; }));
    });
    var f = function (v) { return pc(v, 0); }, nwF = series[2].v[0], nwL = series[2].v[n - 1], hf = series[3].v[0], hl = series[3].v[n - 1], pk = Math.max.apply(null, series[2].v), pki = series[2].v.indexOf(pk);
    var rd = $("h-read"); rd.textContent = ""; var more = $("h-more"); more.textContent = "";
    function p(t) { rd.appendChild(h("p", { text: t })); }
    function p2(t) { more.appendChild(h("p", { text: t })); }
    p("In " + qlabel(Q[0]) + " boomers held " + f(nwF) + " of household net worth and " + f(hf) + " of the value of homes. Today they hold " + f(nwL) + " and " + f(hl) + ". Their share of net worth was highest in " + qlabel(Q[pki]) + ", at " + f(pk) + ".");
    p2("Why the line climbs: the generation is defined by birth year, so it aged into its peak earning and saving years. In " + Q[0].slice(0, 4) + " the oldest boomers were 43 and the youngest were 25. People that age have little wealth yet. The second chart, which does not depend on birth year, shows people aged 70 and over holding " + f(s2[0].v[0]) + " of net worth in " + Q[0].slice(0, 4) + " and " + f(s2[0].v[n - 1]) + " now. The dollars are not adjusted for inflation, so a share is the right way to compare dates.");
    p2("A note on the latest quarters: the Fed’s wealth-by-group figures after the third quarter of 2025 are extrapolated from its models, until the next Survey of Consumer Finances; the Fed says so on its announcements page.");
  }

  /* ---------- housing ---------- */
  function housing() {
    var H = D.hvs, P = D.pop, tot = function (a) { return P.male[a] + P.female[a]; };
    var bands = H.bands, E = M.ownerEstimate, ownAll = H.owners, bo = E.ownerHouseholds;
    function pop(lo, hi) { var t = 0; for (var a = lo; a <= hi; a++) t += tot(a); return t; }
    var B = [[15, 24], [25, 29], [30, 34], [35, 39], [40, 44], [45, 49], [50, 54], [55, 59], [60, 64], [65, 69], [70, 74], [75, 100]];
    var tb = $("ho-tbl"); tb.textContent = "";
    bands.forEach(function (b, i) {
      var pp = pop(B[i][0], B[i][1]), boom = (i >= 8);
      tb.appendChild(h("tr", { cls: boom ? "bw-hl" : "" }, h("td", { text: b.label.replace("Less than 25 years", "15 to 24").replace(" years and over", " and over").replace(" years", "") }), h("td", { cls: "n", text: MM.num(pp / 1e6, 1) }), h("td", { cls: "n", text: MM.num(b.total / 1e3, 1) }), h("td", { cls: "n", text: MM.num(b.owners / 1e3, 1) }), h("td", { cls: "n", text: pc(100 * b.owners / b.total, 0) })));
    });
    var box = $("ho-chart"), maxp = 0; for (var a = 0; a <= 100; a++) maxp = Math.max(maxp, tot(a));
    function draw() {
      var w = Math.max(280, box.clientWidth), small = w < 560, mL = small ? 40 : 54, mR = 8, mT = 10, mB = 46, ht = small ? 230 : 270, pw = w - mL - mR, ph = ht - mT - mB, X = function (a) { return mL + pw * a / 101; };
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "People by single year of age, " + P.asOf + ". Ages 60 to 79 are shaded as boomers." });
      box.textContent = ""; box.appendChild(svg);
      var tk = MM.ticks(0, maxp / 1e6, 4), top = tk[tk.length - 1]; if (top < maxp / 1e6) { tk.push(tk[tk.length - 1] + tk[1] - tk[0]); top = tk[tk.length - 1]; }
      var Y = function (v) { return mT + ph * (1 - v / 1e6 / top); };
      tk.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v * 1e6), y2: Y(v * 1e6), "class": v === 0 ? "zero" : "grid" })); txt(svg, mL - 7, Y(v * 1e6) + 4, MM.num(v, 1) + "M", "", "end"); });
      for (var a2 = 0; a2 <= 100; a2++) {
        var v = tot(a2), cls = (a2 >= 61 && a2 <= 78) ? "bw-pb" : (a2 === 60 || a2 === 79) ? "bw-pb half" : "bw-pn";
        svg.appendChild(s("rect", { x: X(a2) + .3, y: Y(v), width: Math.max(1, X(1) - X(0) - .6), height: Y(0) - Y(v), "class": cls }));
      }
      [0, 20, 40, 60, 80, 100].forEach(function (a3) { txt(svg, X(a3) + (X(1) - X(0)) / 2, ht - 24, a3 === 100 ? "100+" : String(a3), "", "middle"); });
      txt(svg, mL + pw / 2, ht - 6, "Age on " + P.asOf, "bw-axcap", "middle");
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function atx(e) { var r = svg.getBoundingClientRect(), f = (e.clientX - r.left) * (w / r.width), a4 = Math.max(0, Math.min(100, Math.floor((f - mL) / pw * 101)));
        MM.showTip(MM.tipRows((a4 === 100 ? "Age 100 and over" : "Age " + a4), [["var(--bw-b)", "Men", MM.num(P.male[a4] / 1e3, 0) + " thousand"], ["var(--bw-b)", "Women", MM.num(P.female[a4] / 1e3, 0) + " thousand"]]), e.clientX, r.top + 40); }
      hit.addEventListener("pointermove", atx); hit.addEventListener("pointerdown", atx); hit.addEventListener("pointerleave", MM.hideTip);
    }
    reg("ho-chart", draw);
    var u45 = bands.slice(0, 5).reduce(function (t, b) { return t + b.owners; }, 0), pk = SER.year.indexOf(SM.homes.peak);
    var reShare = share("BabyBoom", "realEstate", L);
    var rd = $("ho-read"); rd.textContent = "";
    function p(t) { rd.appendChild(h("p", { text: t })); }
    p("The Fed puts " + T(G.BabyBoom.realEstate[L]) + " of owner-occupied real estate in boomers’ hands: " + pc(reShare, 0) + " of the household total. The Census Bureau counts " + MM.num(ownAll / 1e3, 1) + " million owner-occupied households in " + H.year + ". Applying the boomer share of each age band to its owner households gives about " + MM.num(bo / 1e3, 1) + " million owner households with a boomer householder, " + pc(100 * bo / ownAll, 0) + " of all owner households (our estimate; it moves with how the bands are split).");
    p("Who is in the younger age groups: the Census Bureau projects " + Mi(CX.p2544[0], 1) + " people aged 25 to 44 in " + SER.year[0] + " and " + Mi(CX.p2544[pk], 1) + " in " + SM.homes.peak + ", the year our model puts the most boomer homes passing on. Today it counts " + MM.num(u45 / 1e3, 1) + " million owner households with a householder under 45. These are counts of people and households. They do not say how many will buy, or what they can pay.");
    p("How many homes are released, by our calculation: the model’s highest year is about " + MM.num(SM.homes.peakValue / 1e6, 1) + " million boomer-owned homes (" + pc(100 * SM.homes.peakValue / ownAll / 1000, 1) + " of today’s owner households), in " + per(SM.homes.peak) + ", counting a home as released when the last person in the household dies. This leaves out homes sold earlier for any reason, and second homes.");
    $("ho-note").textContent = H.partialYear ? "Note on the Census figures: " + H.note : "";
  }

  /* ---------- business ---------- */
  function business() {
    var A = D.abs, rep = A.reporting, ages = A.ages, nr = A.notReported;
    var box = $("bz-bars"); box.textContent = "";
    var mx = Math.max.apply(null, ages.map(function (a) { return a.owners; }));
    ages.forEach(function (a) {
      var pcx = 100 * a.owners / rep, older = (a.code === "ED" || a.code === "EE");
      box.appendChild(h("div", { cls: "bw-hb" }, h("span", { cls: "l", text: a.label.replace("65 or over", "65 and over") }), h("span", { cls: "t" }, h("i", { cls: older ? "o" : "", style: "width:" + (100 * a.owners / mx) + "%" })), h("b", { text: pc(pcx, 1) }), h("span", { cls: "c", text: MM.num(a.owners / 1e3, 0) + " thousand" })));
    });
    var e55 = ages[4].owners + ages[5].owners;
    var sec = A.sectors.filter(function (x) { return x.reporting >= 8000 && x.age65up != null && x.age55to64 != null; }).map(function (x) { return { l: x.label, n: x.reporting, a: 100 * x.age65up / x.reporting, b: 100 * (x.age65up + x.age55to64) / x.reporting }; });
    var tb = $("bz-tbl"); tb.textContent = "";
    sec.slice().sort(function (a, b) { return b.a - a.a; }).forEach(function (x) { tb.appendChild(h("tr", null, h("td", { text: x.l }), h("td", { cls: "n", text: MM.num(x.n / 1e3, 0) }), h("td", { cls: "n", text: pc(x.a, 1) }), h("td", { cls: "n", text: pc(x.b, 1) }))); });
    var hi = sec.slice().sort(function (a, b) { return b.a - a.a; }), lo = hi[hi.length - 1];
    var scf = D.scf.rows, sg = ["55–64", "65–74", "75 or more"], st = $("bz-scf"); st.textContent = "";
    ["Less than 35", "35–44", "45–54", "55–64", "65–74", "75 or more"].forEach(function (k) {
      st.appendChild(h("tr", { cls: sg.indexOf(k) >= 0 ? "bw-hl" : "" }, h("td", { text: k === "Less than 35" ? "Under 35" : k.replace("75 or more", "75 and over") }), h("td", { cls: "n", text: pc(scf[k].business, 1) }), h("td", { cls: "n", text: pc(scf[k].home, 1) }), h("td", { cls: "n", text: pc(scf[k].otherHome, 1) })));
    });
    st.appendChild(h("tr", null, h("td", { text: "All families" }), h("td", { cls: "n", text: pc(scf["All families"].business, 1) }), h("td", { cls: "n", text: pc(scf["All families"].home, 1) }), h("td", { cls: "n", text: pc(scf["All families"].otherHome, 1) })));
    var rd = $("bz-read"); rd.textContent = "";
    function p(t) { rd.appendChild(h("p", { text: t })); }
    p("Of the " + Mi(rep, 2) + " owners of employer firms (firms with at least one paid employee) who gave an age in the " + A.surveyYear + " Annual Business Survey (asked about " + A.dataYear + "), " + pc(100 * ages[5].owners / rep, 0) + " are 65 or over and " + pc(100 * e55 / rep, 0) + " are 55 or over. Another " + Mi(nr, 2) + " owners did not give an age, so these shares describe only those who did. The age groups are not birth years: in " + A.dataYear + " the 55 to 64 group includes people born after 1964, and the 65 and over group includes people born before 1946.");
    p("By sector, the share of owners aged 65 or over runs from " + pc(lo.a, 0) + " (" + lo.l.toLowerCase() + ") to " + pc(hi[0].a, 0) + " (" + hi[0].l.toLowerCase() + "), among sectors with at least 8,000 owners who gave an age. The full list is in the table below.");
    p("In the " + D.scf.year + " Survey of Consumer Finances, a snapshot of different families at one date, " + pc(scf["55–64"].business, 1) + " of families headed by someone 55 to 64, " + pc(scf["65–74"].business, 1) + " of those 65 to 74, and " + pc(scf["75 or more"].business, 1) + " of those 75 and over hold equity in a business of their own, against " + pc(scf["35–44"].business, 1) + " of those 35 to 44. This compares different families, not the same families as they age.");
  }

  /* ---------- the two worries ---------- */
  function twoQuestions() {
    var home = share("BabyBoom", "realEstate", L), tA = G.BabyBoom.assets[L], ho = 100 * G.BabyBoom.realEstate[L] / tA, bo = D.hvs.owners, pk = SER.year.indexOf(SM.homes.peak);
    var q = $("q-home"); q.textContent = "";
    function li(ul, t) { ul.appendChild(h("li", { text: t })); }
    li(q, "Boomers hold " + pc(home, 0) + " of owner-occupied home value, and our estimate is " + pc(100 * M.ownerEstimate.ownerHouseholds / bo, 0) + " of owner households. Their householders are " + (M.baseYear - 1965) + " to " + (M.baseYear - 1946) + ", so over the coming decades these homes pass out of boomers’ hands one way or another. On the Census Bureau’s projected death rates, the busiest years for homes whose last boomer owner has died are " + win(SM.homes.window) + ".");
    li(q, "Census projects " + Mi(CX.p2544[0], 1) + " people aged 25 to 44 in " + SER.year[0] + " and " + Mi(CX.p2544[pk], 1) + " in " + SM.homes.peak + ", and about " + Mi(M.start.persons, 1) + " boomers in " + monthYear(M.baseDate) + ".");
    li(q, "Homes and land are " + pc(ho, 0) + " of boomer assets. Corporate shares, retirement plans, pensions, unincorporated business and cash together are " + pc(100 * (G.BabyBoom.equities[L] + G.BabyBoom.dc[L] + G.BabyBoom.db[L] + G.BabyBoom.business[L] + G.BabyBoom.deposits[L] + G.BabyBoom.mmf[L]) / tA, 0) + ".");
    var c = $("q-home-c"); c.textContent = "";
    li(c, "These records say how many boomer-owned homes there are and when the owners will have died. They do not say what heirs do with a home: keep it, rent it, or sell it, and no government count of that turned up in the sources we searched.");
    li(c, "Moves to a care home or a smaller place happen while the owner is alive and can put a home on the market earlier than these years. Nothing in the data measures how common that is.");
    li(c, "No source here says what happens to prices. Prices depend on interest rates, how many homes are built, where people move, and who is buying, none of which this page measures. We make no price prediction.");
    var b = $("q-biz"); b.textContent = "";
    li(b, pc(100 * (D.abs.ages[4].owners + D.abs.ages[5].owners) / D.abs.reporting, 0) + " of owners of employer firms who gave an age are 55 or over, and " + pc(100 * D.abs.ages[5].owners / D.abs.reporting, 0) + " are 65 or over (the age groups mix birth years, as noted above).");
    li(b, "In the " + D.scf.year + " Survey of Consumer Finances, a one-year snapshot of different families, " + pc(D.scf.rows["55–64"].business, 0) + " of families aged 55 to 64 hold business equity and " + pc(D.scf.rows["75 or more"].business, 0) + " of those 75 and over do.");
    var d = $("q-biz-c"); d.textContent = "";
    li(d, "An owner’s age is not a plan to close. A business can be sold, handed to a child, bought by employees or merged. These records do not count any of those outcomes, and we found no government record of them.");
    li(d, "The owner counts are of people, not firms. A firm with two owners counts twice, and " + pc(100 * D.abs.notReported / (D.abs.reporting + D.abs.notReported), 0) + " of owners did not give an age, so the shares above may not describe all owners.");
    li(d, "The files we read do not give the number of employees at firms by owner age, so the page cannot say how many jobs depend on older owners. We did not read the Census Bureau’s business formation or closure counts.");
    var u = $("q-unk"); u.textContent = "";
    ["What heirs will choose to do with homes, businesses and other assets.", "How many boomers will move or sell while alive, and when.", "How long people will live. We use the Census Bureau’s projected rates, which already assume gains in life expectancy; actual rates could be higher or lower.", "How much of the wealth will be spent on care, or given away, before death.", "How home prices and business values will move. The dollar amounts here are the Fed’s latest, with no growth."].forEach(function (t) { li(u, t); });
  }

  function calc() {
    var st = M.start, E = M.ownerEstimate, ul = $("calc-list"); ul.textContent = ""; var cc = M.crossCheck, ec = M.estimateCheck;
    function li(t, tag) { var e = h("li", null); if (tag) e.appendChild(h("b", { text: tag + " " })); e.appendChild(document.createTextNode(t)); ul.appendChild(e); }
    li("People born 1946 to 1964, counted by age from the Census Bureau’s " + D.pop.asOf + " estimate: ages 61 to 78 in full, and half of ages 60 and 79, because each age on that date holds half of two birth years. That is " + Mi(st.personsAtCount, 2) + " people. The Fed’s wealth figure is for the " + qwords(M.wealthQuarter) + ", so we move the count forward to " + M.baseDate + " with the Census survival ratios: " + Mi(st.persons, 2) + " people (" + Mi(st.men, 1) + " men, " + Mi(st.women, 1) + " women), aged " + (M.baseYear - 1965) + " to " + (M.baseYear - 1946) + ". Counting the boundary ages whole instead of half moves the timeline by up to a year (table above).", "Starting point.");
    li("For each single year of age, men and women separately, we use the Census Bureau’s projected survival ratio for each future year (2023 National Population Projections, table A4). It is the share of people of that age and sex who are alive a year later; these ratios already include the Census Bureau’s own assumption that people keep living a little longer. Ages 100 and over use the 100-and-over ratio. No one is added: births and migration do not change this group. These are projections, not observed life tables.", "Death rates.");
    li("A model year runs July 1 to June 30 and is named for the year it starts. “" + per(M.baseYear + 18) + "” means July " + (M.baseYear + 18) + " to June " + (M.baseYear + 19) + ". “" + mid(M.baseYear + 18) + "” means June 30, " + (M.baseYear + 19) + ".", "Dates.");
    li("The Fed’s boomer net worth (" + T(M.wealthNetWorthMusd) + ", " + qwords(M.wealthQuarter) + ") divided equally among the " + Mi(st.persons, 1) + " people, each person’s share released in the year that person dies. No growth, inflation or spending down.", "Wealth, count 1 (each death).");
    li("The Fed’s count of " + Mi(st.households, 2) + " boomer households. Each holds an equal share of the same total, released in the year the last person in it dies. To split households into couples and single people we use arithmetic on two published counts: couples = people minus households = " + Mi(st.couples, 1) + ", single people = " + Mi(st.singles, 1) + ". Spouses are assumed to be the same age, one man and one woman, with independent death rates.", "Wealth, count 2 (household).");
    li("Owner households from the Census Bureau’s Housing Vacancy Survey, " + D.hvs.year + ", for the age bands 60 to 64, 65 to 69, 70 to 74 and 75 and over, each multiplied by the share of people in that band born 1946 to 1964: " + MM.num(E.ownerHouseholds / 1e3, 1) + " million owner households. We move that count forward with the people count and release each home when its household ends (count 2). Owners are assumed to die at the same rates as everyone else.", "Homes.");
    li("The busiest years are the model years whose amount is at least " + Math.round(100 * SM.bandFrac) + "% of the highest year. Because the years right before and after each peak are within " + nearPct() + "% of it, the single peak year is not meaningful and the page leads with these windows.", "Busiest years.");
    var cpl = 100 * 2 * st.couples / st.persons;
    var w = h("li", null, h("b", { text: "Weak spots, and which way each one likely pushes the result. " }), "");
    ul.appendChild(w); var wl = h("ul", { cls: "bw-sub-ul" }); w.appendChild(wl);
    function wk(t) { wl.appendChild(h("li", { text: t })); }
    wk("Equal wealth per person. Wealth is not equal: for all U.S. households the top 10% hold " + pc(D.dfa.concentration.top10, 0) + " of net worth, and wealthier people tend to live longer. That likely pushes both wealth lines later; the table above shows what two or four years of extra life does. No number for boomers alone is published.");
    wk("The Fed assigns a household’s wealth to the birth year of one person in it, while we count people by their own birth year. A boomer householder with a younger spouse is in the Fed’s boomer wealth but only partly in our headcount. The effect is small and its direction is not known.");
    wk("Couples = people minus households. That puts " + pc(cpl, 0) + " of boomers in couples. The Fed’s " + Mi(st.households, 1) + " boomer households is more than the " + Mi(E.allHouseholds * 1000, 1) + " we get from the Census Bureau’s household table, so the Fed’s count may be inflated by multi-generation or shared households, which likely overstates couples and pushes the household line later.");
    wk("Spouses the same age, independent deaths. Wives are usually a little younger than husbands, which pushes the household line later. A spouse’s death raises the survivor’s risk, which pushes it earlier. We do not know the net.");
    wk("Spending down, gifts and the cost of care make the dollars that pass on smaller and earlier than shown. Nothing here measures them.");
    wk("Boundary ages: counting ages 60 and 79 as half is exact on average; the alternatives in the table above move the timeline by up to a year.");
    wk("The 2023 business-owner age groups are not birth years (55 to 64 includes people born after 1964; 65 and over includes people born before 1946).");
    wk("Survival check. The projection file’s own population aged 60 to 79 in 2025, moved forward five years with these ratios, comes to " + Mi(cc.ours, 2) + " people; the same file projects " + Mi(cc.census, 2) + " aged 65 to 84 in 2030, a difference of " + MM.num(cc.pctDiff, 2) + "%. (That test caught a one-year slip in an earlier version of this page.) Our starting counts come from the newer population estimate, which is " + MM.num(ec.pctDiff, 1) + "% higher for these ages than the projection file’s own 2025 base; the projection file was built on older data.");
    li("Investment returns, inflation, taxes, gifts, moves to care, home prices, the sale or closing of businesses, and migration.", "Left out on purpose.");
  }

  function sources() {
    var ul = $("src-list"); ul.textContent = "";
    D.sources.forEach(function (x) { ul.appendChild(h("li", null, h("a", { href: x.url, target: "_blank", rel: "noopener", text: x.name }), ". " + x.terms)); });
  }

  MM.load("../data/boomer-wealth.json", [function (data) {
    D = data; G = D.dfa.gens; Q = D.dfa.quarters; L = Q.length - 1; M = D.model; SM = M.summary; SER = M.series; CX = M.context;
    N = SER.year.length; X0 = SER.year[0]; X1 = SER.year[N - 1] + 1;
    stamp(); deck(); tiles(); timelineText(); assumes(); hero(); deathsPanel(); wealthPanel(); homesPanel(); owns(); history(); housing(); business(); twoQuestions(); calc(); sources();
    var cd = $("calc-det"); if (window.innerWidth >= 900) cd.open = true;
    document.querySelectorAll('a[href="#calc"]').forEach(function (a) { a.addEventListener("click", function () { cd.open = true; }); });
    ["hero-chart", "p1-chart", "p2-chart", "p3-chart"].forEach(function (id) {
      var b = $(id); b.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") { e.preventDefault(); setIdx(e.key === "Home" ? 0 : e.key === "End" ? N - 1 : Math.max(0, Math.min(N - 1, IDX + (e.key === "ArrowRight" ? 1 : -1)))); }
      });
    });
  }]);
})();
