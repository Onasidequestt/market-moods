/* fed-forecasts page: reads ../data/fed-forecasts.json and draws everything. Uses MM from tools-shared/kit.js.
   Every mark is one published number: a forecast as the Fed printed it, or an outcome worked out from BEA, BLS or the
   Fed's own statements in fetch.py. The only arithmetic done here is the midpoint of a central tendency (shown hollow
   and named as such) and the gap between an outcome and a forecast. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var V = [{ k: "pce", name: "Inflation", sub: "PCE price index, fourth quarter over fourth quarter", it: "inflation" },
           { k: "core", name: "Inflation without food and energy", sub: "Core PCE price index, fourth quarter over fourth quarter", it: "inflation without food and energy" },
           { k: "un", name: "Unemployment rate", sub: "Average of October, November and December", it: "the unemployment rate" },
           { k: "gdp", name: "Economic growth", sub: "Real GDP, fourth quarter over fourth quarter", it: "economic growth" },
           { k: "ffr", name: "Federal funds rate", sub: "Midpoint of the target range on the last day of the year", it: "the federal funds rate" }];
  var VK = {}; V.forEach(function (v) { VK[v.k] = v; });
  var MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var D, R, YEARS = [], Y0, YSOME, CUR = { year: null, v: "pce" };

  /* ---------- numbers ---------- */
  function fmt(v, min, max) {
    var t = Math.abs(v).toFixed(max == null ? 3 : max);
    while (t.indexOf(".") >= 0 && t.length - t.indexOf(".") - 1 > min && t.charAt(t.length - 1) === "0") t = t.slice(0, -1);
    if (t.charAt(t.length - 1) === ".") t = t.slice(0, -1);
    return (v < 0 && +t !== 0 ? "−" : "") + t;
  }
  /* Funds-rate figures are eighths of a point (3.625) and are shown exactly. The middle of an even number of dots can
     fall between two eighths (3.4375); that one is shown to two decimals. */
  function eighth(v) { return Math.abs(v * 8 - Math.round(v * 8)) < 1e-6; }
  function num(k, v) { return k === "ffr" ? fmt(v, 2, eighth(v) ? 3 : 2) : fmt(v, 1, 2); }
  function pc(k, v) { return num(k, v) + "%"; }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function pts(g) { var a = Math.abs(g); return a === 1 ? "point" : "points"; }
  function gapNum(k, g) { return k === "ffr" ? fmt(Math.abs(g), 2, eighth(g) ? 3 : 2) : fmt(Math.abs(g), 1, 3); }
  function gapSigned(k, g) { return (g > 0 ? "+" : g < 0 ? "−" : "") + gapNum(k, g); }
  function gapSay(k, g) { return g === 0 ? "the same as the forecast" : gapNum(k, g) + " " + pts(g) + (g > 0 ? " higher" : " lower") + " than the forecast"; }
  function monthOf(d) { return MONTH[+d.slice(5, 7) - 1] + " " + d.slice(0, 4); }
  function dayOf(d) { return MONTH[+d.slice(5, 7) - 1] + " " + (+d.slice(8, 10)) + ", " + d.slice(0, 4); }
  function T(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
  function span(a, b, k) { return a === b ? num(k, a) : num(k, a) + " to " + num(k, b); }

  /* ---------- data access ---------- */
  /* One forecast: {v, kind, ct:[lo,hi]|null, rng:[lo,hi]|null, printed}. kind: "median" as printed; "mid" = our midpoint
     of the central tendency (no median was published); "dot" = the middle dot of the Fed's chart; "dotq" = the same when
     the dots were drawn to the nearest quarter point (January 2012 to June 2014). */
  function fc(r, k, y) {
    var row = r.v[k] && r.v[k][y], m;
    if (k === "ffr") {
      m = r.dots && r.dots.mid[y];
      if (m) return { v: m[0], kind: r.dots.step === 0.125 ? "dot" : "dotq", ct: row ? [row[1], row[2]] : null, rng: [m[2], m[3]], printed: row ? row[0] : null, n: m[1] };
      if (row && row[0] != null) return { v: row[0], kind: "median", ct: [row[1], row[2]], rng: [row[3], row[4]] };
      return null;
    }
    if (!row) return null;
    if (row[0] != null) return { v: row[0], kind: "median", ct: [row[1], row[2]], rng: [row[3], row[4]] };
    return { v: r3((row[1] + row[2]) / 2), kind: "mid", ct: [row[1], row[2]], rng: [row[3], row[4]] };
  }
  /* The outcome for a year, or null when it is not published yet. */
  function actual(k, y) {
    var a;
    if (k === "ffr") { a = D.ffr.ffr[y]; return a ? { v: a[0], lo: a[1], hi: a[2] } : null; }
    if (k === "un") { a = D.bls.un[y]; return a ? { v: a[0], months: a[2] } : null; }
    a = D.bea[k][y]; return a ? { v: a[0] } : null;
  }
  function gap(k, f, a) { return r3(a.v - f.v); }
  /* The result for a year as the Fed first printed it: the "Actual" row of the first projection table published in
     the year after. Null when that table carries none (before 2012, and the funds rate, which is never revised). */
  function firstRep(k, y) {
    if (k === "ffr") return null;
    var r = null, n = String(+y + 1);
    R.some(function (x) { if (x.d.slice(0, 4) === n) { r = x; return true; } return false; });
    var v = r && r.act && r.act[k] ? r.act[k][y] : null;
    return v == null ? null : { v: v, r: r };
  }
  /* Unemployment for a year with a month the Bureau never published: says which months the average uses. */
  function unNote(y) {
    var a = actual("un", y), used = [], miss = [];
    if (!a || a.months >= 3) return "";
    [10, 11, 12].forEach(function (m) { ((D.bls.gaps || []).indexOf(y + "-" + m) >= 0 ? miss : used).push(MONTH[m - 1]); });
    return miss.length ? "average of " + used.join(" and ") + "; no " + miss.join(" or ") + " " + y + " rate was published" : "average of the " + a.months + " months published";
  }
  function cap1(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function lastResult(k) { var out = null; YEARS.forEach(function (y) { if (actual(k, y)) out = y; }); return out; }
  /* "Results run through 2025." or, when a source is behind, one year per variable. */
  function throughText() {
    var by = {}, order = [];
    V.forEach(function (v) { var y = lastResult(v.k) || "none"; if (!by[y]) { by[y] = []; order.push(y); } by[y].push(v.it); });
    if (order.length === 1) return order[0] === "none" ? "No results are in yet." : "Results run through " + order[0] + ".";
    return "Results run through " + order.map(function (y) { return (y === "none" ? "no year yet" : y) + " for " + by[y].join(", "); }).join("; through ") + ".";
  }
  function lastRoundOf(year) { var out = null; R.forEach(function (r) { if (r.d.slice(0, 4) === String(year)) out = r; }); return out; }
  /* The forecast for year y made at the last round of the year `back` years before, or null. Quarter-point dots are not used for gaps. */
  function ahead(k, y, back) {
    var r = lastRoundOf(+y - back), f = r && fc(r, k, String(y));
    return f && f.kind !== "dotq" ? { r: r, f: f } : null;
  }
  function kindWord(f) { return f.kind === "median" ? "Median" : f.kind === "mid" ? "Middle of the central tendency" : "Middle dot"; }
  function fcShort(k, f) { return pc(k, f.v) + (f.kind === "mid" ? " (midpoint)" : f.kind === "dotq" ? " (nearest quarter point)" : ""); }

  function prep(d) {
    D = d; R = D.sep.slice().sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var seen = {};
    R.forEach(function (r) { V.forEach(function (v) { Object.keys(r.v[v.k] || {}).forEach(function (y) { if (y !== "lr") seen[y] = 1; }); }); });
    YEARS = Object.keys(seen).sort();
    Y0 = null;
    YEARS.forEach(function (y) { if (V.every(function (v) { return actual(v.k, y); })) Y0 = y; });
    var some = null; YEARS.forEach(function (y) { if (V.some(function (v) { return actual(v.k, y); })) some = y; });
    YSOME = some; CUR.year = Y0 || some || R[R.length - 1].d.slice(0, 4);
  }

  /* ---------- tooltip that also works by touch and by keyboard ---------- */
  var held = null;
  function hold(box, node, x, y) { MM.showTip(node, x, y); held = box; }
  function release() { if (held) { MM.hideTip(); if (held._ffClear) held._ffClear(); held = null; } }
  document.addEventListener("pointerdown", function (e) { if (held && !held.contains(e.target)) release(); });
  window.addEventListener("scroll", function () { if (held) release(); }, { passive: true });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") release(); });
  function observe(box, draw) {
    if (window.ResizeObserver && !box._ffObs) { var lw = box.clientWidth; box._ffObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; release(); box._ffDraw(); } }); box._ffObs.observe(box); }
    box._ffDraw = draw;
  }
  /* Wires a chart: n items, at(i) -> {x, y} in svg units, tip(i) -> node, mark(i|null). Pointer, tap and arrow keys. */
  function wire(box, svg, w, ht, hit, n, at, tip, mark, pick, clear) {
    var cur = -1;
    function show(i, cx, cy) {
      cur = i; mark(i);
      var r = svg.getBoundingClientRect(), p = at(i);
      hold(box, tip(i), cx != null ? cx : r.left + p.x * r.width / w, cy != null ? cy : r.top + p.y * r.height / ht);
      if (clear && window.innerWidth < 640) {              /* narrow screen: keep the note off the bars and the key */
        var t = document.querySelector(".sm-tip.on"); if (!t) return;
        var th = t.offsetHeight, top = r.bottom + 6;
        if (top + th > window.innerHeight - 8) top = r.top - th - 6;
        if (top < 8) return;
        t.style.top = top + "px"; t.style.left = Math.max(8, Math.min(window.innerWidth - t.offsetWidth - 8, r.left + p.x * r.width / w - t.offsetWidth / 2)) + "px";
      }
    }
    function near(e) { var r = svg.getBoundingClientRect(); return pick((e.clientX - r.left) * w / r.width); }
    hit.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse") show(near(e), e.clientX, e.clientY); });
    hit.addEventListener("pointerdown", function (e) { show(near(e), e.clientX, e.clientY - 8); });
    hit.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") release(); });
    box._ffClear = function () { cur = -1; mark(null); };
    box.onkeydown = function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      show(e.key === "Home" ? 0 : e.key === "End" ? n - 1 : Math.max(0, Math.min(n - 1, cur < 0 ? (e.key === "ArrowLeft" ? n - 1 : 0) : cur + (e.key === "ArrowLeft" ? -1 : 1))));
    };
    box.onfocus = function () { if (cur < 0 && box.matches(":focus-visible")) show(n - 1); };
    box.onblur = function () { if (held === box) release(); };
  }

  /* ---------- the headline numbers ---------- */
  function glance() {
    var st = $("stamp"), L = R[R.length - 1]; st.textContent = "";
    [["Latest projections: ", dayOf(L.d)], Y0 ? ["Results in through ", Y0] : YSOME ? ["Results partly in for ", YSOME] : ["Results: ", "none in yet"], [R.length + " rounds of projections since ", monthOf(R[0].d)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
    if (D.stale && Object.keys(D.stale).length) $("ff-stale").hidden = false;
    if (!Y0) { $("ff-glance").hidden = true; return; }
    [["pce", "g-a"], ["un", "g-b"], ["ffr", "g-c"]].forEach(function (p) {
      var k = p[0], id = p[1], a = actual(k, Y0), one = ahead(k, Y0, 1), two = ahead(k, Y0, 2);
      $(id + "-lab").textContent = (k === "ffr" ? "Federal funds rate at the end of " : k === "un" ? "Unemployment rate, end of " : "Inflation in ") + Y0;
      $(id).textContent = pc(k, a.v);
      $(id).textContent += k === "un" && a.months < 3 ? " ‡" : "";
      $(id + "-say").textContent = one ? "A year earlier, in " + monthOf(one.r.d) + ", the Fed’s middle forecast was " + pc(k, one.f.v) + ". The result was " + gapSay(k, gap(k, one.f, a)) + "." : "The Fed made no forecast of this a year earlier.";
      $(id + "-delta").textContent = (two ? "Two years earlier, in " + monthOf(two.r.d) + ", the forecast was " + pc(k, two.f.v) + ". " : "") + (k === "ffr" ? "The target range was " + fmt(a.lo, 2, 2) + "% to " + fmt(a.hi, 2, 2) + "%." : k === "un" && a.months < 3 ? "‡ " + cap1(unNote(Y0)) + "." : "");
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-y0]"), function (e) { e.textContent = e.getAttribute("data-y0").replace("{y}", Y0); });
  }

  /* ---------- Q1: one year, round by round ---------- */
  function rowsFor(k, y) { var out = []; R.forEach(function (r) { var f = fc(r, k, y); if (f) out.push({ r: r, f: f }); }); return out; }

  function drawYear(box, k, y) {
    var P = rowsFor(k, y), A = actual(k, y), n = P.length;
    box.textContent = "";
    if (!n) { box.appendChild(h("p", { cls: "ff-none", text: k === "ffr" && +y < 2012 ? "The Fed began publishing funds-rate projections in January 2012. There is none for " + y + "." : "The Fed published no projection of this for " + y + "." })); box.removeAttribute("tabindex"); return; }
    var w = Math.max(240, box.clientWidth), ht = 216, mL = 36, mR = 10, mT = 10, mB = 24, pw = w - mL - mR, ph = ht - mT - mB;
    var t0 = Date.UTC(+P[0].r.d.slice(0, 4), 0, 1), t1 = Date.UTC(+y + 1, 0, 1), lo = Infinity, hi = -Infinity;
    P.forEach(function (p) { [p.f.v, p.f.rng && p.f.rng[0], p.f.rng && p.f.rng[1]].forEach(function (v) { if (v == null) return; if (v < lo) lo = v; if (v > hi) hi = v; }); });
    var F = A ? firstRep(k, y) : null; if (F && F.v === A.v) F = null;
    if (A) { lo = Math.min(lo, A.v); hi = Math.max(hi, A.v); }
    if (F) { lo = Math.min(lo, F.v); hi = Math.max(hi, F.v); }
    if (hi - lo < 0.4) { lo -= 0.2; hi += 0.2; }
    var tk = MM.ticks(lo, hi, 4), st = tk.length > 1 ? tk[1] - tk[0] : 1;
    if (tk[0] > lo) tk.unshift(+(tk[0] - st).toFixed(6)); if (tk[tk.length - 1] < hi) tk.push(+(tk[tk.length - 1] + st).toFixed(6));
    lo = tk[0]; hi = tk[tk.length - 1];
    var X = function (t) { return mL + pw * (t - t0) / (t1 - t0); }, Y = function (v) { return mT + ph * (hi - v) / (hi - lo); };
    var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, "aria-hidden": "true" }); box.appendChild(svg);
    svg.appendChild(s("rect", { x: X(Date.UTC(+y, 0, 1)), y: mT, width: X(t1) - X(Date.UTC(+y, 0, 1)), height: ph, "class": "ff-yr" }));
    tk.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 6, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = fmt(v, 0, 2); svg.appendChild(t); });
    for (var yy = +P[0].r.d.slice(0, 4); yy <= +y; yy++) {
      var xa = X(Date.UTC(yy, 0, 1)), xb = X(Date.UTC(yy + 1, 0, 1));
      svg.appendChild(s("line", { x1: xa, x2: xa, y1: mT + ph, y2: mT + ph + 4, "class": "zero" }));
      var tx = s("text", { x: (xa + xb) / 2, y: ht - 6, "text-anchor": "middle" }); tx.textContent = xb - xa < 40 ? "’" + String(yy).slice(2) : String(yy); svg.appendChild(tx);
    }
    P.forEach(function (p) { p.x = X(T(p.r.d)); p.y = Y(p.f.v); });
    if (A) svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(A.v), y2: Y(A.v), "class": "ff-act" }));
    svg.appendChild(s("path", { d: P.map(function (p, i) { return (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1); }).join(""), "class": "ff-join" }));
    P.forEach(function (p) {
      if (p.f.rng) svg.appendChild(s("line", { x1: p.x, x2: p.x, y1: Y(p.f.rng[1]), y2: Y(p.f.rng[0]), "class": "ff-rng" }));
      if (p.f.ct) svg.appendChild(s("line", { x1: p.x, x2: p.x, y1: Y(p.f.ct[1]) - 0.5, y2: Y(p.f.ct[0]) + 0.5, "class": "ff-ct" }));
    });
    P.forEach(function (p) { svg.appendChild(s("circle", { cx: p.x, cy: p.y, r: 3.6, "class": p.f.kind === "mid" || p.f.kind === "dotq" ? "ff-pt ff-hollow" : "ff-pt" })); });
    if (F) svg.appendChild(s("rect", { x: mL + pw - 3.5, y: Y(F.v) - 3.5, width: 7, height: 7, "class": "ff-firstpt", transform: "rotate(45 " + (mL + pw) + " " + Y(F.v) + ")" }));
    if (A) svg.appendChild(s("rect", { x: mL + pw - 4, y: Y(A.v) - 4, width: 8, height: 8, "class": "ff-actpt", transform: "rotate(45 " + (mL + pw) + " " + Y(A.v) + ")" }));
    var ring = s("circle", { r: 7, "class": "ff-ring", visibility: "hidden" }); svg.appendChild(ring);
    var hit = s("rect", { x: 0, y: 0, width: w, height: ht, fill: "transparent" }); svg.appendChild(hit);
    box.setAttribute("tabindex", "0");
    wire(box, svg, w, ht, hit, n, function (i) { return P[i]; }, function (i) {
      var p = P[i], f = p.f, lines = [];
      lines.push(kindWord(f) + ": " + pc(k, f.v) + (f.kind === "mid" ? " (no median was published)" : f.kind === "dot" && f.printed != null && num(k, f.v) !== num(k, f.printed) ? " (the Fed prints " + fmt(f.printed, 1, 1) + ")" : f.kind === "dotq" ? " (dots were drawn to the nearest quarter point; a dot at 0.25 stood for a target range of 0 to 0.25)" : f.kind === "dot" && !eighth(f.v) ? " (the average of the two middle dots)" : ""));
      if (f.ct) lines.push("Central tendency: " + span(f.ct[0], f.ct[1], k === "ffr" ? "x" : k));
      if (f.rng) lines.push("Range: " + span(f.rng[0], f.rng[1], k));
      lines.push(A ? "Result: " + pc(k, A.v) + (f.kind === "dotq" ? "" : ", " + gapSay(k, gap(k, f, A))) : "Result not in yet");
      if (A && k === "un" && A.months < 3) lines.push(cap1(unNote(y)));
      if (F) lines.push("First printed by the Fed, " + monthOf(F.r.d) + ": " + pc(k, F.v));
      return MM.tipBox.apply(null, ["Projections of " + dayOf(p.r.d)].concat(lines));
    }, function (i) { if (i == null) ring.setAttribute("visibility", "hidden"); else { ring.setAttribute("cx", P[i].x); ring.setAttribute("cy", P[i].y); ring.setAttribute("visibility", "visible"); } },
    function (x) { var b = 0; P.forEach(function (p, i) { if (Math.abs(p.x - x) < Math.abs(P[b].x - x)) b = i; }); return b; });
  }

  function yearView() {
    var y = CUR.year, grid = $("ff-grid"), sel = $("ff-year"), i = YEARS.indexOf(y);
    sel.value = y; $("ff-prev").disabled = i <= 0; $("ff-next").disabled = i >= YEARS.length - 1;
    $("ff-year-h").textContent = "The forecast for " + y + ", round by round";
    release();
    V.forEach(function (v) {
      var P = rowsFor(v.k, y), A = actual(v.k, y), box = $("ff-c-" + v.k), first = P[0], last = P[P.length - 1], say;
      $("ff-o-" + v.k).textContent = !P.length ? "" : A ? "Result " + pc(v.k, A.v) + (v.k === "un" && A.months < 3 ? " ‡" : "") : "Result not in yet";
      $("ff-o-" + v.k).className = "ff-out" + (A ? " in" : "");
      box.setAttribute("aria-label", v.name + ", forecasts for " + y + ". " + (P.length ? P.length + " rounds. Use the left and right arrow keys to read each one." : "No projections."));
      (function (k) { var draw = function () { drawYear(box, k, CUR.year); }; draw(); observe(box, draw); })(v.k);
      if (!P.length) say = "";
      else {
        say = "First forecast, " + monthOf(first.r.d) + ": " + fcShort(v.k, first.f) + ". " + (P.length > 1 ? "Last, " + monthOf(last.r.d) + ": " + fcShort(v.k, last.f) + ". " : "");
        say += A ? "Result: " + pc(v.k, A.v) + (v.k === "ffr" ? " (target range " + fmt(A.lo, 2, 2) + "% to " + fmt(A.hi, 2, 2) + "%)." : v.k === "un" && A.months < 3 ? " (" + unNote(y) + ")." : ".") : "The result is not in yet.";
        var F = A ? firstRep(v.k, y) : null;
        if (F) say += F.v === A.v ? " The Fed’s first table after the year ended (" + monthOf(F.r.d) + ") printed the same figure." : " That is today’s figure. The Fed’s first table after the year ended (" + monthOf(F.r.d) + ") printed " + pc(v.k, F.v) + "; the figure was revised later.";
        if (P.some(function (p) { return p.f.kind === "dotq"; })) say += " Through June 2014 the Fed drew its dots to the nearest quarter point, and a dot at 0.25 stood for a target range of 0 to 0.25. So 0.25 beside a result of 0.125 is not a gap.";
      }
      $("ff-sub-" + v.k).textContent = (v.k === "un" && A && A.months < 3 ? cap1(unNote(y)) : v.sub) + ". Percent.";
      $("ff-s-" + v.k).textContent = say;
    });
    /* what this shows, for the year */
    var G = [], out = $("ff-year-say"), none = V.every(function (v) { return !actual(v.k, y); });
    V.forEach(function (v) { var a = actual(v.k, y), o = ahead(v.k, y, 1); if (a && o) G.push({ v: v, a: a, o: o, g: gap(v.k, o.f, a) }); });
    if (none) {
      var bits = []; V.forEach(function (v) { var P = rowsFor(v.k, y); if (P.length > 1 && bits.length < 2 && (v.k === "pce" || v.k === "ffr")) bits.push("the middle forecast of " + v.it + (P[0].f.v === P[P.length - 1].f.v ? " was " + pc(v.k, P[0].f.v) + " in both " + monthOf(P[0].r.d) + " and " + monthOf(P[P.length - 1].r.d) : " has gone from " + pc(v.k, P[0].f.v) + " (" + monthOf(P[0].r.d) + ") to " + pc(v.k, P[P.length - 1].f.v) + " (" + monthOf(P[P.length - 1].r.d) + ")")); });
      out.textContent = "No result is in for " + y + " yet, so these charts show only how the forecast has moved." + (bits.length ? " So far, " + bits.join(", and ") + "." : "");
    } else if (G.length > 1) {
      G.sort(function (a, b) { return Math.abs(a.g) - Math.abs(b.g); });
      var c = G[0], f = G[G.length - 1];
      out.textContent = "For " + y + ", the forecasts made about a year ahead (" + monthOf(f.o.r.d) + ") were furthest from the result for " + f.v.it + ": forecast " + fcShort(f.v.k, f.o.f) + ", result " + pc(f.v.k, f.a.v) + ", a gap of " + gapNum(f.v.k, f.g) + " " + pts(f.g) + ". They were nearest for " + c.v.it + ": forecast " + fcShort(c.v.k, c.o.f) + ", result " + pc(c.v.k, c.a.v) + (c.g === 0 ? ", no gap." : ", a gap of " + gapNum(c.v.k, c.g) + " " + pts(c.g) + ".") + (V.some(function (v) { return !actual(v.k, y); }) ? " Some results for " + y + " are not in yet." : "");
    } else out.textContent = G.length ? "For " + y + ", only " + G[0].v.it + " has both a forecast made a year ahead and a result: forecast " + fcShort(G[0].v.k, G[0].o.f) + ", result " + pc(G[0].v.k, G[0].a.v) + "." : "For " + y + ", the Fed had not yet begun publishing these projections a year ahead.";
    /* every round, as a table */
    var tb = $("ff-year-tbl"); tb.textContent = "";
    R.forEach(function (r) {
      var cells = V.map(function (v) { return fc(r, v.k, y); });
      if (!cells.some(Boolean)) return;
      var tr = h("tr", null, h("td", null, h("a", { href: r.url, target: "_blank", rel: "noopener", text: MM.day(r.d) })));
      cells.forEach(function (f, j) { tr.appendChild(h("td", { cls: "n", text: f ? num(V[j].k, f.v) + (f.kind === "mid" ? " *" : f.kind === "dotq" ? " †" : "") : "" })); });
      tb.appendChild(tr);
    });
    var tr = h("tr", { cls: "ff-res" }, h("td", { text: "Result, today’s figures" })), anyF = false, mark = "";
    V.forEach(function (v) { var a = actual(v.k, y); if (v.k === "un" && a && a.months < 3) mark = "‡ " + y + " unemployment: " + unNote(y) + "."; tr.appendChild(h("td", { cls: "n", text: a ? num(v.k, a.v) + (v.k === "un" && a.months < 3 ? " ‡" : "") : "not in" })); });
    tb.appendChild(tr);
    var tf = h("tr", { cls: "ff-res ff-res2" }, h("td", { text: "Result as first printed by the Fed" }));
    V.forEach(function (v) { var f = actual(v.k, y) ? firstRep(v.k, y) : null; if (f) anyF = f; tf.appendChild(h("td", { cls: "n", text: f ? num(v.k, f.v) : "" })); });
    if (anyF) tb.appendChild(tf);
    $("ff-year-foot").textContent = (anyF ? "“First printed” is the Actual row of the Fed’s projection table of " + monthOf(anyF.r.d) + ", the first one after " + y + " ended. " : actual("pce", y) ? "The Fed’s tables carry no first-printed result for " + y + ". " : "") + mark;
    $("ff-year-thru").textContent = throughText();
  }

  function yearControls() {
    var sel = $("ff-year"); sel.textContent = "";
    YEARS.forEach(function (y) { sel.appendChild(h("option", { value: y, text: y + (V.every(function (v) { return !actual(v.k, y); }) ? " (no result yet)" : "") })); });
    function go(y) { if (YEARS.indexOf(y) < 0) return; CUR.year = y; yearView(); }
    sel.addEventListener("change", function () { go(sel.value); });
    $("ff-prev").addEventListener("click", function () { go(YEARS[YEARS.indexOf(CUR.year) - 1]); });
    $("ff-next").addEventListener("click", function () { go(YEARS[YEARS.indexOf(CUR.year) + 1]); });
    var cells = $("ff-grid");
    V.forEach(function (v) {
      cells.appendChild(h("div", { cls: "card ff-cell" },
        h("div", { cls: "ff-ch" }, h("h3", { text: v.name }), h("span", { cls: "ff-out", id: "ff-o-" + v.k })),
        h("p", { cls: "ff-sub", id: "ff-sub-" + v.k, text: v.sub + ". Percent." }),
        h("div", { cls: "sm-chart ff-chart", id: "ff-c-" + v.k, role: "group" }),
        h("p", { cls: "ff-say", id: "ff-s-" + v.k })));
    });
    cells.appendChild($("ff-read"));
    yearView();
  }

  /* ---------- Q2: the gaps ---------- */
  function gapRows(k) {
    var out = [];
    YEARS.forEach(function (y) {
      var a = actual(k, y); if (!a) return;
      var o = ahead(k, y, 1), t = ahead(k, y, 2); if (!o && !t) return;
      var F = firstRep(k, y);
      out.push({ y: y, a: a, one: o, two: t, g1: o ? gap(k, o.f, a) : null, g2: t ? gap(k, t.f, a) : null, F: F, h1: o && F ? gap(k, o.f, F) : null, h2: t && F ? gap(k, t.f, F) : null });
    });
    return out;
  }
  function stats(rows, key, fk) {
    var S = { n: 0, up: 0, down: 0, same: 0, abs: 0, sum: 0, max: null, mids: 0, first: null, last: null, midFirst: null, midLast: null, nm: 0, absm: 0, mFirst: null, mLast: null };
    rows.forEach(function (r) {
      var g = r[key]; if (g == null) return;
      S.n++; S.abs += Math.abs(g); S.sum += g; if (g > 0) S.up++; else if (g < 0) S.down++; else S.same++;
      if (!S.max || Math.abs(g) > Math.abs(S.max.g)) S.max = { g: g, y: r.y };
      if (r[fk].f.kind === "mid") { S.mids++; if (!S.midFirst) S.midFirst = r.y; S.midLast = r.y; }
      else { S.nm++; S.absm += Math.abs(g); if (!S.mFirst) S.mFirst = r.y; S.mLast = r.y; }
      if (!S.first) S.first = r.y; S.last = r.y;
    });
    if (S.n) { S.mae = S.abs / S.n; S.mean = S.sum / S.n; }
    if (S.nm) S.maem = S.absm / S.nm;
    return S;
  }
  function avg(k, x) { return Math.abs(x).toFixed(2); }
  function yrs(a, b) { return a === b ? a : a + " to " + b; }
  /* The same gaps measured against the result as the Fed first printed it, for the years that have one. */
  function bothWays(rows, key, hkey) {
    var B = { n: 0, now: 0, then: 0, first: null, last: null };
    rows.forEach(function (r) { if (r[key] == null || r[hkey] == null) return; B.n++; B.now += Math.abs(r[key]); B.then += Math.abs(r[hkey]); if (!B.first) B.first = r.y; B.last = r.y; });
    return B;
  }

  function drawGap(box, k) {
    var Rw = gapRows(k), n = Rw.length;
    box.textContent = "";
    if (!n) { box.appendChild(h("p", { cls: "ff-none", text: "No year has both a forecast and a result yet." })); return; }
    var w = Math.max(280, box.clientWidth), small = w < 560, ht = small ? 250 : 320, mL = 40, mR = 8, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB, lo = 0, hi = 0;
    Rw.forEach(function (r) { [r.g1, r.g2].forEach(function (g) { if (g == null) return; if (g < lo) lo = g; if (g > hi) hi = g; }); });
    if (hi - lo < 0.5) { hi += 0.25; lo -= 0.25; }
    var tk = MM.ticks(lo, hi, small ? 4 : 6), st = tk.length > 1 ? tk[1] - tk[0] : 1;
    if (tk[0] > lo) tk.unshift(+(tk[0] - st).toFixed(6)); if (tk[tk.length - 1] < hi) tk.push(+(tk[tk.length - 1] + st).toFixed(6));
    lo = tk[0]; hi = tk[tk.length - 1];
    var bw = pw / n, X = function (i) { return mL + bw * i; }, Y = function (v) { return mT + ph * (hi - v) / (hi - lo); };
    var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, "aria-hidden": "true" }); box.appendChild(svg);
    tk.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "ff-zero" : "grid" })); var t = s("text", { x: mL - 6, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = (v > 0 ? "+" : "") + fmt(v, 0, 2); svg.appendChild(t); });
    var band = s("rect", { y: mT, width: bw, height: ph, "class": "ff-band", visibility: "hidden" }); svg.appendChild(band);
    var every = bw < 26 ? 2 : 1, b = Math.max(3, Math.min(16, bw * 0.4)), g = Math.min(3, bw * 0.06);
    Rw.forEach(function (r, i) {
      var cx = X(i) + bw / 2;
      [[r.g2, r.two, "ff-b2", cx - g / 2 - b], [r.g1, r.one, "ff-b1", cx + g / 2]].forEach(function (q) {
        if (q[0] == null) return;
        var y0 = Y(0), y1 = Y(q[0]), top = Math.min(y0, y1), hh = Math.max(1.5, Math.abs(y1 - y0));
        if (q[0] === 0) top = y0 - 0.75;
        svg.appendChild(s("rect", { x: q[3] + 0.75, y: top, width: b - 1.5, height: hh, rx: 1, "class": q[2] + (q[1].f.kind === "mid" ? " ff-hollow" : "") }));
      });
      if ((n - 1 - i) % every === 0) { var t = s("text", { x: cx, y: ht - 7, "text-anchor": "middle" }); t.textContent = bw < 40 ? "’" + r.y.slice(2) : r.y; svg.appendChild(t); }
    });
    var hit = s("rect", { x: mL, y: 0, width: pw, height: ht, fill: "transparent" }); svg.appendChild(hit);
    box.setAttribute("tabindex", "0");
    wire(box, svg, w, ht, hit, n, function (i) { var r = Rw[i], gg = r.g1 != null ? r.g1 : r.g2; return { x: X(i) + bw / 2, y: Y(Math.max(0, gg)) }; }, function (i) {
      var r = Rw[i], d = h("div"); d.appendChild(h("div", { cls: "t", text: VK[k].name + ", " + r.y }));
      d.appendChild(h("div", { text: "Result: " + pc(k, r.a.v) + (k === "un" && r.a.months < 3 ? " (" + unNote(r.y) + ")" : k === "ffr" ? "" : ", today’s figure") }));
      if (r.F) d.appendChild(h("div", { text: "First printed by the Fed, " + monthOf(r.F.r.d) + ": " + pc(k, r.F.v) }));
      [[r.one, r.g1, "var(--ff-b1)"], [r.two, r.g2, "var(--ff-b2)"]].forEach(function (q) {
        if (!q[0]) return;
        d.appendChild(h("div", { cls: "r" }, h("i", { style: "background:" + q[2] }), "Forecast of " + monthOf(q[0].r.d) + ": " + fcShort(k, q[0].f), h("b", { text: gapSigned(k, q[1]) })));
      });
      return d;
    }, function (i) { if (i == null) band.setAttribute("visibility", "hidden"); else { band.setAttribute("x", X(i)); band.setAttribute("visibility", "visible"); } },
    function (x) { return Math.max(0, Math.min(n - 1, Math.floor((x - mL) / bw))); }, true);
  }

  function sayStats(k, S, label) {
    if (!S.n) return "";
    var t = label + ": in the " + S.n + " years from " + S.first + " to " + S.last + ", the result was higher than the forecast in " + S.up + ", lower in " + S.down + (S.same ? " and the same in " + S.same : "") + ". ";
    t += "The average gap, ignoring direction, was " + avg(k, S.mae) + " " + pts(+avg(k, S.mae)) + ". The widest was " + gapNum(k, S.max.g) + " " + pts(S.max.g) + ", for " + S.max.y + " (the result was " + (S.max.g > 0 ? "higher" : "lower") + ").";
    if (S.mids) t += " " + S.mids + " of these " + S.n + " forecasts (for " + yrs(S.midFirst, S.midLast) + ") are midpoints of the central tendency, not medians." + (S.nm ? " For the " + S.nm + " years with a published median (" + yrs(S.mFirst, S.mLast) + "), the average gap was " + avg(k, S.maem) + " " + pts(+avg(k, S.maem)) + "." : "");
    return t;
  }

  function gapView() {
    var k = CUR.v, v = VK[k], box = $("ff-gap"), Rw = gapRows(k), S1 = stats(Rw, "g1", "one"), S2 = stats(Rw, "g2", "two");
    Array.prototype.forEach.call($("ff-vars").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-k") === k ? "true" : "false"); });
    $("ff-gap-h").textContent = v.name + ": result minus forecast, year by year";
    $("ff-gap-cap").textContent = v.sub + (k === "un" && Rw.some(function (r) { return r.a.months < 3; }) ? " (see the note marked ‡ for " + Rw.filter(function (r) { return r.a.months < 3; }).map(function (r) { return r.y; }).join(", ") + ")" : "") + ". Each bar is one year’s result minus the Fed’s forecast for that year, in percentage points. Above zero: the result was higher than the forecast. Below zero: it was lower.";
    box.setAttribute("aria-label", v.name + ": gap between result and forecast for each year. Use the left and right arrow keys to read each year.");
    release();
    var draw = function () { drawGap(box, CUR.v); }; draw(); observe(box, draw);
    $("ff-gap-say1").textContent = sayStats(k, S1, "Forecasts made about one year ahead");
    $("ff-gap-say2").textContent = sayStats(k, S2, "Forecasts made about two years ahead");
    var B1 = bothWays(Rw, "g1", "h1"), B2 = bothWays(Rw, "g2", "h2"), rev = k === "ffr" ? "The funds-rate result is the target range the Fed set. It is not revised." : "Results are today’s revised figures, not what was known at the time.";
    if (B1.n || B2.n) {
      rev += " The Fed’s own tables print each year’s result soon after the year ends, for " + (B1.first || B2.first) + " and later. Measured against that first printed figure instead: ";
      rev += [[B1, "one year ahead"], [B2, "two years ahead"]].filter(function (q) { return q[0].n; }).map(function (q) { return q[1] + ", the average gap for " + yrs(q[0].first, q[0].last) + " (" + q[0].n + " years) was " + avg(k, q[0].then / q[0].n) + " " + pts(+avg(k, q[0].then / q[0].n)) + ", against " + avg(k, q[0].now / q[0].n) + " with today’s figures for the same years"; }).join("; ") + ".";
    }
    $("ff-gap-rev").textContent = rev;
    var note = [], un3 = Rw.filter(function (r) { return k === "un" && r.a.months < 3; });
    if (S1.mids || S2.mids) note.push("Hollow bars use the midpoint of the central tendency, because the Fed published no median before September 2015.");
    if (k === "ffr") note.push("Funds-rate gaps start with the forecast made in December 2014. Earlier dot charts were drawn to the nearest quarter point, so those rounds are left out here. The Fed’s page for the December 2012 round is no longer online, so it has no dots here.");
    un3.forEach(function (r) { note.push("‡ The " + r.y + " result is the " + unNote(r.y) + "."); });
    $("ff-gap-note").textContent = note.join(" ");
    $("ff-gap-thru").textContent = lastResult(k) ? "Results for " + v.it + " run through " + lastResult(k) + "." : "";
    $("ff-gap-foot").textContent = un3.map(function (r) { return "‡ " + r.y + ": " + unNote(r.y) + "."; }).join(" ");
    var tb = $("ff-gap-tbl"); tb.textContent = "";
    Rw.forEach(function (r) {
      tb.appendChild(h("tr", null, h("td", { text: r.y }), h("td", { cls: "n", text: num(k, r.a.v) + (k === "un" && r.a.months < 3 ? " ‡" : "") }), h("td", { cls: "n", text: r.F ? num(k, r.F.v) : "" }),
        h("td", { cls: "n", text: r.one ? num(k, r.one.f.v) + (r.one.f.kind === "mid" ? " *" : "") : "" }), h("td", { cls: "n", text: r.one ? monthOf(r.one.r.d) : "" }), h("td", { cls: "n", text: r.g1 == null ? "" : gapSigned(k, r.g1) }), h("td", { cls: "n", text: r.h1 == null ? "" : gapSigned(k, r.h1) }),
        h("td", { cls: "n", text: r.two ? num(k, r.two.f.v) + (r.two.f.kind === "mid" ? " *" : "") : "" }), h("td", { cls: "n", text: r.two ? monthOf(r.two.r.d) : "" }), h("td", { cls: "n", text: r.g2 == null ? "" : gapSigned(k, r.g2) }), h("td", { cls: "n", text: r.h2 == null ? "" : gapSigned(k, r.h2) })));
    });
  }

  function gapControls() {
    var bar = $("ff-vars");
    V.forEach(function (v) { var b = h("button", { type: "button", "data-k": v.k, "aria-pressed": "false", text: v.name }); b.addEventListener("click", function () { CUR.v = v.k; gapView(); }); bar.appendChild(b); });
    MM.key($("ff-gap-key"), [["var(--ff-b1)", "Forecast made about one year ahead (the last round of the year before)"], ["var(--ff-b2)", "Forecast made about two years ahead"]]);
    gapView();
    /* all five, side by side */
    var tb = $("ff-all"), midThru = { g1: null, g2: null }; tb.textContent = "";
    V.forEach(function (v) {
      var Rw = gapRows(v.k);
      [["g1", "one", "One year"], ["g2", "two", "Two years"]].forEach(function (q, j) {
        var S = stats(Rw, q[0], q[1]); if (!S.n) return;
        if (S.midLast && (!midThru[q[0]] || S.midLast > midThru[q[0]])) midThru[q[0]] = S.midLast;
        tb.appendChild(h("tr", { cls: j ? "" : "ff-first" }, h("td", { text: j ? "" : v.name }), h("td", { text: q[2] }), h("td", { cls: "n", text: S.first + " to " + S.last + " (" + S.n + ")" }),
          h("td", { cls: "n", text: String(S.up) }), h("td", { cls: "n", text: String(S.down) }), h("td", { cls: "n", text: String(S.same) }),
          h("td", { cls: "n", text: avg(v.k, S.mae) }), h("td", { cls: "n", text: !S.mids ? "same" : S.nm ? avg(v.k, S.maem) + " (" + yrs(S.mFirst, S.mLast) + ")" : "none" }), h("td", { cls: "n", text: (S.mean > 0 ? "+" : S.mean < 0 ? "−" : "") + avg(v.k, S.mean) }), h("td", { cls: "n", text: gapSigned(v.k, S.max.g) + " (" + S.max.y + ")" })));
      });
    });
    $("ff-all-mid").textContent = midThru.g1 || midThru.g2 ? [midThru.g1 ? "One-year rows through " + midThru.g1 : "", midThru.g2 ? (midThru.g1 ? "two-year" : "Two-year") + " rows through " + midThru.g2 : ""].filter(Boolean).join(" and ") + " use the midpoint of the central tendency for the four economic forecasts, because the Fed published no median then. “Median years only” leaves those years out; “same” means every year counted has a median or a middle dot." : "";
    if (!tb.firstChild) tb.appendChild(h("tr", null, h("td", { colspan: "10", text: "No year has both a forecast and a result yet." })));
  }

  /* ---------- Q3: the outlook now ---------- */
  function outlook() {
    var L = R[R.length - 1], P = R[R.length - 2], cols = Object.keys(L.v.gdp).filter(function (y) { return y !== "lr"; }).sort().concat(["lr"]);
    $("ff-now-h").textContent = "The projections of " + dayOf(L.d);
    $("ff-now-cap").textContent = "The large number is the median: half of the officials were at or above it, half at or below. Under it, the central tendency (the span left when the three highest and three lowest are set aside), and the median from the round before, " + monthOf(P.d) + ". Percent.";
    var hd = $("ff-now-head"); hd.textContent = ""; hd.appendChild(h("th", { text: "" }));
    cols.forEach(function (y) { hd.appendChild(h("th", { cls: "n", text: y === "lr" ? "Longer run" : y })); });
    var tb = $("ff-now"); tb.textContent = "";
    V.forEach(function (v) {
      var tr = h("tr", null, h("td", null, v.name, h("small", { text: v.sub })));
      cols.forEach(function (y) {
        var f = fc(L, v.k, y), p = fc(P, v.k, y), td = h("td", { cls: "n" });
        if (f) {
          td.appendChild(h("b", { text: num(v.k, f.v) }));
          if (f.ct) td.appendChild(h("span", { text: span(f.ct[0], f.ct[1], v.k === "ffr" ? "x" : v.k) }));
          td.appendChild(h("em", { text: p ? (p.v === f.v ? "unchanged" : "was " + num(v.k, p.v)) : "new this round" }));
        } else td.appendChild(h("span", { text: y === "lr" && v.k === "core" ? "not collected" : "" }));
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    var open = cols.filter(function (y) { return y !== "lr" && V.some(function (v) { return !actual(v.k, y); }); });
    $("ff-now-say").textContent = open.length ? "No result is in yet for " + (open.length > 1 ? open.slice(0, -1).join(", ") + " or " + open[open.length - 1] : open[0]) + ". A year’s result is known only after the year ends: the funds rate on the last day of December, unemployment in early January, and growth and inflation at the end of January, when the Bureau of Economic Analysis first reports the fourth quarter. The longer-run column is not a forecast for any year, so it never has a result." : "";
    var link = $("ff-now-src"); link.href = L.url;
  }

  function notes() {
    var gaps = (D.bls.gaps || []).filter(function (m) { return +m.slice(5) >= 10; }), firstMed = null, ms = [];
    R.forEach(function (r) { if (!firstMed && r.v.gdp[r.d.slice(0, 4)] && r.v.gdp[r.d.slice(0, 4)][0] != null) firstMed = r; });
    gaps.forEach(function (m) { ms.push(MONTH[+m.slice(5) - 1] + " " + m.slice(0, 4)); });
    $("n-un").textContent = "Unemployment: the average of the monthly rates for October, November and December, from the Bureau of Labor Statistics, rounded to one decimal place." + (ms.length ? " The Bureau published no rate for " + ms.join(" or ") + ", so that year’s figure is the average of the months it did publish, and it is marked ‡." : "");
    $("n-med").textContent = "The Fed has printed a median for every variable since " + (firstMed ? monthOf(firstMed.d) : "September 2015") + ". For earlier rounds it printed only the central tendency and the range. There, this page marks the midpoint of the central tendency with a hollow dot or bar and an asterisk. That midpoint is our arithmetic, not a number the Fed published, and it is not the same thing as a median.";
    var rv = [["gdp", "growth"], ["pce", "inflation"], ["un", "unemployment"]].map(function (q) {
      var n = 0, dif = 0, mx = null, first = null, last = null;
      YEARS.forEach(function (y) { var a = actual(q[0], y), f = a && firstRep(q[0], y); if (!f) return; n++; if (!first) first = y; last = y; var d = r3(a.v - f.v); if (d !== 0) dif++; if (!mx || Math.abs(d) > Math.abs(mx.d)) mx = { d: d, y: y, a: a.v, f: f.v }; });
      return n ? "Of the " + n + " " + q[1] + " results the Fed’s own tables printed just after the year ended (" + yrs(first, last) + "), " + dif + " are different today" + (dif ? ", by as much as " + fmt(Math.abs(mx.d), 1, 2) + " " + pts(mx.d) + " (" + mx.y + ": first printed " + pc(q[0], mx.f) + ", now " + pc(q[0], mx.a) + ")" : "") + "." : "";
    }).filter(Boolean);
    $("n-rev").textContent = "Growth and inflation results are the current figures from the Bureau of Economic Analysis, with data through " + D.bea.through + ". The Bureau revises them, sometimes years later. " + rv.join(" ") + " (The Bureau of Labor Statistics revises the unemployment rate each year too.) They can change again. “First printed” figures come only from the Actual row of the Fed’s own projection tables, which begins in January 2012; this page does not rebuild older first figures from anywhere else.";
  }

  /* The "swipe sideways" hint shows only while its table is wider than its box. */
  function swipeHints() {
    Array.prototype.forEach.call(document.querySelectorAll(".ff-swipe"), function (p) {
      var sc = p.nextElementSibling; p.className = "ff-swipe" + (sc && sc.scrollWidth > sc.clientWidth + 1 ? " on" : "");
    });
  }
  function hints() {
    swipeHints();
    window.addEventListener("resize", swipeHints);
    Array.prototype.forEach.call(document.querySelectorAll("details.sm-d"), function (d) { d.addEventListener("toggle", swipeHints); });
    $("ff-year").addEventListener("change", swipeHints);
    ["ff-prev", "ff-next", "ff-vars"].forEach(function (id) { $(id).addEventListener("click", swipeHints); });
  }
  MM.load("../data/fed-forecasts.json", [prep, glance, yearControls, gapControls, outlook, notes, hints]);
})();
