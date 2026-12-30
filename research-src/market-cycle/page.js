/* market-cycle page: reads ../data/market-cycle.json and draws everything. Uses MM from tools-shared/kit.js.
   Colors, one meaning each: purple = bear markets (falls of 20% or more), light gray band = NBER recessions,
   blue = the current run, teal / amber / pink = the three price states (rising / sideways / pulled back),
   ink (white in dark mode, black in light) = a condition present, and the count of them. Dashed vertical lines = bull-market peaks. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, S = MM.s;
  var C = { bear: "var(--c-foreign)", cur: "var(--c-small)", r: "var(--mc-rise)", s: "var(--c-pens)", f: "var(--c-hedge)", on: "var(--ink)", line: "var(--ink-2)", past: "var(--ink-3)" };
  var STN = { r: "Rising", s: "Sideways", f: "Pulled back" };
  var STD = { r: "within 10% of its highest close of the past 12 months, and that high was set in the last 3 months",
              s: "within 10% of its highest close of the past 12 months, but that high was set more than 3 months ago",
              f: "10% or more below its highest close of the past 12 months" };
  var COND = {
    curve: { unit: "pts", th: 0, val: "10-year yield minus 3-month bill yield, points",
      rule: "The 10-year Treasury yield is below the 3-month Treasury bill yield (monthly averages). This is called an inverted yield curve: short-term borrowing costs more than long-term.", src: "GS10 minus TB3MS" },
    jobs: { unit: "pts", th: 0.5, val: "rise in unemployment from its 12-month low, points",
      rule: "The unemployment rate’s 3-month average is 0.5 point or more above its lowest 3-month average of the previous 12 months. This is the rule economist Claudia Sahm proposed for spotting recessions, applied here to today’s revised figures.", src: "UNRATE" },
    fed: { unit: "pts", th: 1, val: "change in the federal funds rate over 12 months, points",
      rule: "The federal funds rate, the overnight lending rate the Federal Reserve steers, is 1 point or more higher than 12 months earlier.", src: "FEDFUNDS" },
    spread: { unit: "pts", th: 0.45, val: "change in the credit spread over 12 months, points",
      rule: "The credit spread, the extra yield that bonds of large U.S. companies pay over U.S. Treasury bonds with the same payments (the Federal Reserve Board’s “GZ” spread), is 0.45 point or more wider than 12 months earlier. A wider spread means lenders ask more to lend to companies. The bar is 0.45 point because an earlier version of this page used Moody’s Baa bond series with a bar of 0.5 point, which was met in 18% of months from 1974 to 2026; 0.45 point is met in the same share of months on the Board’s series. Its record starts in 1973, later than the other six conditions in the count, so the count below begins later too. Margin debt, which is not in the count, starts later still, in 1997.", src: "GZ spread" },
    cape: { unit: "x", th: null, val: "Shiller CAPE",
      rule: "Shiller’s CAPE, the index price divided by the average of the last 10 years of earnings (both adjusted for inflation), is in the highest fifth of all its monthly readings from 1881 up to that month. It measures how expensive stocks are. It has been a poor guide to timing: prices have stayed expensive for years.", src: "Shiller CAPE" },
    trend: { unit: "%", th: 0, val: "month-end close against its 10-month average, %",
      rule: "The S&P 500’s month-end close is below the average of its last 10 month-end closes.", src: "S&P 500" },
    permits: { unit: "%", th: -20, val: "building permits, 3-month average, change over 12 months, %",
      rule: "New homes authorized by building permits, 3-month average, are 20% or more below the level a year earlier. Housing tends to turn early in a slowdown.", src: "PERMIT" },
    margin: { unit: "%", th: 30, val: "margin debt, change over 12 months, %",
      rule: "Margin debt, the money investors have borrowed from brokers against their stocks, is 30% or more higher than 12 months earlier. Its record starts in 1997, so it covers few peaks and is left out of the count in Question 5.", src: "FINRA" }
  };

  var PART = null, LAST = null;      /* the month still in progress (if any) and the last close's date */
  function mon(m) { return m === PART ? MM.month(m + "-01") + " so far, through " + MM.dayShort(LAST) : MM.month(m + "-01"); }
  function stale() { return Math.floor((Date.now() - Date.parse(LAST + "T21:00:00Z")) / 864e5) > 5; }
  function yrs(d) { return d < 61 ? d + " days" : d < 365 ? MM.num(d / 30.44, 0) + " months" : MM.num(d / 365.25, 1) + " years"; }
  function sg(v, dec) { return MM.signed(v, dec == null ? 1 : dec); }
  function med(a) { var b = a.slice().sort(function (x, y) { return x - y; }), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; }
  function ord(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function rows(tb, list, cls) {
    var heads = [].map.call(tb.parentNode.querySelectorAll("thead th"), function (th) { return th.textContent; });
    tb.textContent = "";
    list.forEach(function (r) { tb.appendChild(h.apply(null, ["tr", cls ? { cls: cls(r) || "" } : null].concat(r.map(function (c, j) { return h("td", { cls: j ? "n" : "", "data-l": heads[j] || "", text: c }); })))); });
  }
  function pick(el, opts, cur, fn) {
    el.textContent = "";
    opts.forEach(function (p) {
      var b = h("button", { type: "button", "aria-pressed": p[0] === cur ? "true" : "false" }, p[1]);
      b.addEventListener("click", function () { pick(el, opts, p[0], fn); fn(p[0]); });
      el.appendChild(b);
    });
  }
  function done(D) { var a = D.src.spx.bulls.filter(function (b) { return !b.cut; }); return a; }

  /* ---- a monthly time chart: lines (null breaks the line), shaded spans, peak lines, a dashed threshold and a strip
     of "present" months under the plot. o: x, series [{name, color, v}], log, bands [[a, b, color, opacity]],
     vlines [i], th, strip [0/1/null], fmt(v, axis), tip(i) -> extra lines, aria, height. ---- */
  function chart(box, o) {
    var n = o.x.length;
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, stripH = o.strip ? 14 : 0, ht = (small ? 230 : (o.height || 300)) + stripH;
      var mL = o.mL || (small ? 40 : 52), mR = 12, mT = 10, mB = 26 + stripH, pw = w - mL - mR, ph = ht - mT - mB;
      var lo = Infinity, hi = -Infinity;
      o.series.forEach(function (q) { q.v.forEach(function (v) { if (v == null) return; if (v < lo) lo = v; if (v > hi) hi = v; }); });
      if (o.th != null) { lo = Math.min(lo, o.th); hi = Math.max(hi, o.th); }
      if (o.pad != null) { lo = Math.min(lo, o.pad); hi = Math.max(hi, o.pad); }
      var T, f = o.log ? Math.log : function (v) { return v; };
      if (o.log) { T = [];
        for (var p = 0; p < 6; p++) [1, 3].forEach(function (m) { var t = m * Math.pow(10, p); if (t >= lo * 0.9 && t <= hi * 1.1) T.push(t); });
        T.sort(function (a, b) { return a - b; }); lo = Math.min(lo, T[0]) * 0.92; hi = Math.max(hi, T[T.length - 1]) * 1.04; }
      else { T = MM.ticks(lo, hi, small ? 4 : 5); var st = T.length > 1 ? T[1] - T[0] : 1; if (T[0] > lo) T.unshift(+(T[0] - st).toFixed(6)); if (T[T.length - 1] < hi) T.push(+(T[T.length - 1] + st).toFixed(6)); lo = T[0]; hi = T[T.length - 1]; }
      var X = function (i) { return mL + pw * i / (n - 1); }, Y = function (v) { return mT + ph * (f(hi) - f(v)) / (f(hi) - f(lo)); };
      box.textContent = "";
      var svg = S("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria || "" }); box.appendChild(svg);
      (o.bands || []).forEach(function (b) { svg.appendChild(S("rect", { x: X(b[0]) - pw / (n - 1) / 2, y: mT, width: Math.max(1, X(b[1]) - X(b[0]) + pw / (n - 1)), height: ph, style: "fill:" + b[2] + ";opacity:" + (b[3] || 0.16) })); });
      T.forEach(function (v) { svg.appendChild(S("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": "grid" })); var t = S("text", { x: mL - 7, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = o.fmt(v, true); svg.appendChild(t); });
      var step = small ? 20 : 10, lastX = -99;
      o.x.forEach(function (lab, i) { var y = +lab.slice(0, 4); if (lab.slice(5) !== "01" || y % step || X(i) - lastX < 40) return; lastX = X(i); var t = S("text", { x: X(i), y: mT + ph + 16, "text-anchor": "middle" }); t.textContent = String(y); svg.appendChild(t); });
      (o.vlines || []).forEach(function (i) { svg.appendChild(S("line", { x1: X(i), x2: X(i), y1: mT, y2: mT + ph, "class": "mc-pk" })); });
      if (o.th != null) svg.appendChild(S("line", { x1: mL, x2: mL + pw, y1: Y(o.th), y2: Y(o.th), "class": "mc-th" }));
      o.series.forEach(function (q) {
        var d = "", pen = false;
        q.v.forEach(function (v, i) { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); pen = true; });
        svg.appendChild(S("path", { d: d, "class": "ln", style: "stroke:" + q.color + ";stroke-width:" + (q.width || 1.6) }));
      });
      if (o.strip) {
        var y0 = mT + ph + 22, bw = Math.max(1, pw / (n - 1));
        svg.appendChild(S("rect", { x: mL, y: y0, width: pw, height: 8, "class": "mc-strip0" }));
        o.strip.forEach(function (v, i) { if (v === 1) svg.appendChild(S("rect", { x: X(i) - bw / 2, y: y0, width: bw + 0.4, height: 8, style: "fill:" + C.on })); });
      }
      var cross = S("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = S("rect", { x: mL, y: mT, width: pw, height: ph + stripH, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), i = Math.round((e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * (n - 1)); i = Math.max(0, Math.min(n - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        var box2 = MM.tipRows(mon(o.x[i]), o.series.map(function (q) { return [q.color, q.name, q.v[i] == null ? "no reading" : o.fmt(q.v[i])]; }));
        (o.tip ? o.tip(i) : []).forEach(function (t) { if (t) box2.appendChild(h("div", { text: t })); });
        MM.showTip(box2, e.clientX, r.top + 50);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
    }
    draw();
    if (window.ResizeObserver && !box._mcObs) { var lastW = box.clientWidth; box._mcObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }); box._mcObs.observe(box); }
  }

  /* spans of consecutive months where test(i) holds, as [a, b] */
  function spans(n, test) { var out = [], a = -1; for (var i = 0; i <= n; i++) { var t = i < n && test(i); if (t && a < 0) a = i; if (!t && a >= 0) { out.push([a, i - 1]); a = -1; } } return out; }
  function recBands(A, color) { return spans(A.months.length, function (i) { return A.rec[i] === "1"; }).map(function (s) { return [s[0], s[1], color || "var(--ink-3)", 0.13]; }); }
  function peakIdx(D) { var ix = {}; D.a.months.forEach(function (m, i) { ix[m] = i; }); return D.src.spx.bulls.map(function (b) { return ix[b.e.slice(0, 7)]; }).filter(function (i) { return i != null; }); }
  function chance(diff, se) { return Math.abs(diff) > 2 * se; }

  /* ---- glance and the summary ---- */
  function glance(D) {
    var P = D.src.spx, cur = P.cur, B = done(D), A = D.a, now = P.now;
    PART = P.partial; LAST = P.last;
    var byLen = B.filter(function (b) { return b.d > cur.d; }).length + 1, byGain = B.filter(function (b) { return b.g > cur.g; }).length + 1;
    var ended = B.filter(function (b) { return b.d < cur.d; }).length;
    if (stale()) { $("stale").hidden = false; $("stale").textContent = "The latest S&P 500 close here is from " + MM.day(P.last) + ". The data has not been refreshed since, so every figure below is as of that date."; }
    var when = stale() ? "on " + MM.day(P.last) : "now";
    if (cur.kind === "bull") {
      $("g-run").textContent = sg(cur.g); $("g-run-lab").textContent = "The current bull market, so far";
      $("g-run-say").textContent = "since the low of " + MM.day(cur.s) + ", " + yrs(cur.d) + " ago. Price only, dividends not included. Among " + B.length + " completed bull markets since 1928, " + (byGain - 1) + " gained more and " + (byLen - 1) + " lasted longer.";
    } else {
      $("g-run").textContent = sg(cur.g); $("g-run-lab").textContent = "The current bear market, so far";
      $("g-run-say").textContent = "from the bull-market high of " + MM.day(cur.s) + ", " + yrs(cur.d) + " ago. Price only, dividends not included. The low so far was " + sg(cur.lowG) + " on " + MM.day(cur.low) + ".";
    }
    $("g-off").textContent = sg(now.off12);
    var off = now.off12 >= 0 ? "at the highest close of the past 12 months, set on " + MM.day(now.hi12) + "." : "below the highest close of the past 12 months (" + MM.day(now.hi12) + ").";
    var deep = cur.kind === "bull" ? (now.state === "f"
      ? " By the 20% rule this is a pullback inside a bull market, not a bear market: a bear market needs a 20% fall, and the deepest so far in this run is " + sg(cur.dd) + "."
      : " State: " + STN[now.state].toLowerCase() + ". The deepest fall so far in this bull market is " + sg(cur.dd) + ", short of the 20% that defines a bear market.")
      : " By the 20% rule the index is in a bear market.";
    $("g-off-say").textContent = off + deep;
    var T = A.tally, L = A.months.indexOf(A.tallyLast), k = A.tallyKeys.length, tp = A.tallyPeaks.map(function (p) { return p[1]; });
    $("g-n").textContent = T[L] + " of " + k;
    $("g-n-say").textContent = "conditions present in the 12 months to " + mon(A.tallyLast) + ", from a list of " + k + " often watched before market peaks. At the " + tp.length + " past peaks this can be checked for, the count ranged from " + Math.min.apply(null, tp) + " to " + Math.max.apply(null, tp) + ".";
    var st = $("stamp"); st.textContent = "";
    [["S&P 500 to ", MM.day(P.last)], ["Economic figures to ", MM.month(A.asof.jobs + "-01")], ["A record, not a forecast", ""]].forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
    /* where it sits */
    $("sum-h").textContent = stale() ? "Where the index sat on " + MM.day(P.last) : "Where today sits";
    var hb = A.tallyBull, nb = hb.reduce(function (a, b) { return a + b; }, 0), same = tp.filter(function (x) { return x === T[L]; }).length;
    var lines = [
      cur.kind === "bull" ? "Age and size: the current bull market is " + yrs(cur.d) + " old and " + sg(cur.g) + " from its low. " + ended + " of the " + B.length + " completed bull markets had already ended by this age; " + (byGain - 1) + " gained more in all." : "Age and size: the index is in a bear market, " + yrs(cur.d) + " from its high, " + sg(cur.g) + " so far.",
      "Distance from the high: " + sg(now.off12) + " from the highest close of the past 12 months. State: " + STN[now.state].toLowerCase() + ".",
      "Conditions: " + T[L] + " of " + k + " present, a count seen before " + same + " of " + tp.length + " past peaks and in " + MM.pct(nb ? 100 * hb[T[L]] / nb : 0, 0) + " of ordinary bull-market months" + (T[L] > 0 && T[L] < k ? "; " + T[L] + " or more appeared at " + tp.filter(function (x) { return x >= T[L]; }).length + " of " + tp.length + " peaks and in " + MM.pct(nb ? 100 * hb.slice(T[L]).reduce(function (a, b) { return a + b; }, 0) / nb : 0, 0) + " of ordinary months." : ".")];
    var ul = $("sum"); ul.textContent = ""; lines.forEach(function (t) { ul.appendChild(h("li", { text: t })); });
  }

  /* ---- Q2: every bull and bear ---- */
  function cycles(D) {
    var P = D.src.spx, M = P.months, ix = {}; M.forEach(function (m, i) { ix[m] = i; });
    var bands = P.bears.map(function (b) { return [ix[b.s.slice(0, 7)], ix[b.e.slice(0, 7)], C.bear, 0.22]; });
    if (P.cur.kind === "bear") bands.push([ix[P.cur.s.slice(0, 7)], M.length - 1, C.bear, 0.22]);
    var curA = ix[P.cur.s.slice(0, 7)];
    chart($("cyc"), { x: M, log: true, bands: bands, series: [{ name: "S&P 500", color: C.line, v: P.close.map(function (v, i) { return P.cur.kind === "bull" && i >= curA ? null : v; }) }, { name: "Current run", color: C.cur, width: 2.2, v: P.close.map(function (v, i) { return i >= curA ? v : null; }) }],
      fmt: function (v, axis) { return axis ? MM.num(v, 0) : MM.num(v, v < 100 ? 2 : 0); }, height: 340,
      tip: function (i) { var m = M[i], b = P.bears.filter(function (x) { return x.s.slice(0, 7) <= m && x.e.slice(0, 7) >= m; })[0]; return [b ? "In a bear market: " + MM.day(b.s) + " to " + MM.day(b.e) : null]; },
      aria: "S&P 500 month-end closes since 1928 on a ratio scale, with bear markets shaded. A table below lists every bull and bear market." });
    MM.key($("cyc-key"), [[C.line, "S&P 500, month-end close (each step up the side is the same percentage gain)", 1], [C.cur, "The current run, from " + MM.day(P.cur.s), 1], [C.bear, "Bear market", 0]]);
    $("cyc-key").querySelectorAll("li i")[2].style.opacity = "0.45";
    var B = done(D), R = P.bears;
    var bl = B.map(function (b) { return b.d; }), bg = B.map(function (b) { return b.g; }), rl = R.map(function (b) { return b.d; }), rg = R.map(function (b) { return b.g; });
    var dec = {}; R.forEach(function (b) { var d = b.s.slice(0, 3) + "0s"; dec[d] = (dec[d] || 0) + 1; });
    var mxd = Math.max.apply(null, Object.keys(dec).map(function (k) { return dec[k]; })), tops = Object.keys(dec).filter(function (k) { return dec[k] === mxd; }).sort();
    var deepest = R.slice().sort(function (a, b) { return a.g - b.g; })[0], longest = B.slice().sort(function (a, b) { return b.d - a.d; })[0], shortest = B.slice().sort(function (a, b) { return a.d - b.d; })[0];
    var nral = R.reduce(function (a, b) { return a + b.ral.length; }, 0);
    $("cyc-read").textContent = "By these rules the S&P 500 has had " + R.length + " completed bear markets since 1928 and " + B.length + " completed bull markets (the run under way in 1928 is left out, since it began before the data). The median bull market lasted " + yrs(med(bl)) + " and gained " + sg(med(bg), 0) + "; the median bear market lasted " + yrs(med(rl)) + " and fell " + sg(med(rg), 0) + ". The deepest fall was " + sg(deepest.g) + ", from " + MM.month(deepest.s) + " to " + MM.month(deepest.e) + ". The longest bull market ran " + yrs(longest.d) + " (" + MM.month(longest.s) + " to " + MM.month(longest.e) + "); the shortest, " + yrs(shortest.d) + " (" + MM.month(shortest.s) + " to " + MM.month(shortest.e) + "). " + (tops.length === 1 ? "The decade with the most bear markets was the " + tops[0] + ", with " + mxd + "." : "The decades with the most bear markets, " + mxd + " each, were the " + tops.slice(0, -1).join(", ") + " and " + tops[tops.length - 1] + ".");
    var near = []; P.bulls.concat([P.cur]).forEach(function (b) { (b.corr || []).forEach(function (c) { if (c[2] <= -19) near.push(c); }); });
    var shortB = B.filter(function (b) { return b.d < 183; });
    var shortTxt = shortB.length ? "The short bull markets of " + shortB.map(function (b) { return MM.month(b.s) + " to " + MM.month(b.e) + " (" + sg(b.g) + ", " + yrs(b.d) + ")"; }).join(" and ") + " count as bull markets because the index never again closed below the lows they started from. " : "";
    var allR = []; R.forEach(function (b) { b.ral.forEach(function (r) { allR.push(r); }); }); allR.sort(function (a, b) { return b[2] - a[2]; });
    var bigTxt = allR.length ? "The largest rise folded into a bear market was " + sg(allR[0][2]) + ", from " + MM.month(allR[0][0]) + " to " + MM.month(allR[0][1]) + "; some lists count rises like it as bull markets. " : "";
    var cu = P.cur, hind = cu.kind === "bull" ? (cu.passed ? "A rise can only be judged a rally after the fact. The current run passed the previous bull-market high of " + MM.num(cu.prevHiPx, 2) + " (" + MM.month(cu.prevHi) + ") in " + MM.month(cu.passed) + ", so this rule cannot reclassify it." : "A rise can only be judged a rally after the fact. The current run is still below the previous bull-market high of " + MM.num(cu.prevHiPx, 2) + " (" + MM.month(cu.prevHi) + "), so it could still be folded into the bear market before it if the index makes a lower low.") : "";
    $("cyc-quirk").textContent = "The rules are mechanical, and they have quirks. They use closing prices, so a fall that crossed 20% only during a trading day does not count. " + (near.length ? "These falls stopped just short of 20% and count only as corrections: " + near.map(function (c) { return MM.month(c[0]) + " to " + MM.month(c[1]) + " (" + sg(c[2]) + ")"; }).join("; ") + ". " : "") + (nral ? "The rally rule folded " + nral + " rises of 20% or more into the bear markets around them; the table below lists them. " : "") + shortTxt + bigTxt + "Other counts use other rules, so their lists differ slightly. " + hind;
    var list = []; P.bulls.forEach(function (b, k) { list.push(["Bull", MM.day(b.s) + (b.cut ? " (data start)" : ""), MM.day(b.e), yrs(b.d), sg(b.g)]); if (R[k]) list.push(["Bear", MM.day(R[k].s), MM.day(R[k].e), yrs(R[k].d), sg(R[k].g) + (R[k].ral.length ? " (" + R[k].ral.length + (R[k].ral.length === 1 ? " rally" : " rallies") + " inside)" : "")]); });
    list.push([P.cur.kind === "bull" ? "Bull, current" : "Bear, current", MM.day(P.cur.s), "under way", yrs(P.cur.d), sg(P.cur.g) + " so far"]);
    rows($("cyc-tbl"), list.reverse(), function (r) { return r[0].indexOf("Bear") === 0 ? "mc-bear" : r[0].indexOf("current") > 0 ? "mc-cur" : ""; });
    var rl2 = []; R.concat(P.cur.kind === "bear" ? [P.cur] : []).forEach(function (b) { (b.ral || []).forEach(function (r) { rl2.push([MM.day(r[0]), MM.day(r[1]), sg(r[2]), MM.month(b.s) + " bear market"]); }); });
    rows($("ral-tbl"), rl2.reverse());
    rows($("strict-tbl"), P.strict.slice().reverse().map(function (x) { return [x[0] === "p" ? "Bull" : "Bear", MM.day(x[1]) + (x[1] === P.first ? " (data start)" : ""), MM.day(x[2]), yrs(x[3]), sg(x[4])]; }), function (r) { return r[0] === "Bear" ? "mc-bear" : ""; });
    $("strict-n").textContent = P.strict.filter(function (x) { return x[0] === "t"; }).length;
    var cl = []; P.bulls.concat([P.cur]).forEach(function (b) { (b.corr || []).forEach(function (c) { cl.push([MM.day(c[0]), MM.day(c[1]), sg(c[2]), c[3] ? MM.day(c[3]) : "not yet"]); }); });
    $("cor-n").textContent = cl.length;
    rows($("cor-tbl"), cl.reverse());
  }

  /* ---- Q1: every bull market from its low, and the current run among them ---- */
  function overlay(D) {
    var P = D.src.spx, M = P.months, ix = {}, cur = P.cur, B = done(D); M.forEach(function (m, i) { ix[m] = i; });
    function path(b, endD, endV) {
      var a = ix[b.s.slice(0, 7)], e = b.e ? ix[b.e.slice(0, 7)] : M.length - 1, pts = [[0, 100]];
      for (var i = a + 1; i < e; i++) pts.push([(i - a) / 12, 100 * P.close[i] / b.lp]);
      pts.push([endD / 365.25, endV]); return pts;
    }
    var runs = B.map(function (b) { return { b: b, p: path(b, b.d, 100 * b.hp / b.lp) }; });
    var cp = cur.kind === "bull" ? path(cur, cur.d, 100 * (1 + cur.g / 100)) : null;
    if (cp) cp[cp.length - 1][0] = cur.d / 365.25;
    var box = $("ov");
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 270 : 370, mL = small ? 46 : 56, mR = 14, mT = 20, mB = 30, pw = w - mL - mR, ph = ht - mT - mB;
      var xmax = Math.max.apply(null, B.map(function (b) { return b.d / 365.25; }).concat(cp ? [cur.d / 365.25] : [])), ymax = Math.max.apply(null, runs.map(function (r) { return 100 * r.b.hp / r.b.lp; }).concat(cp ? [100 + cur.g] : []));
      var lo = Math.log(90), hi = Math.log(ymax * 1.06), X = function (x) { return mL + pw * x / xmax; }, Y = function (v) { return mT + ph * (hi - Math.log(v)) / (hi - lo); };
      box.textContent = ""; var svg = S("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Every completed bull market since 1928 drawn from its low, indexed to 100, against years since the low, with the current run highlighted. The table below has each run at the current run's age." }); box.appendChild(svg);
      [0, 50, 100, 200, 300, 500, 700, 1000].forEach(function (g) { var v = 100 + g; if (v > ymax * 1.06) return; svg.appendChild(S("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": g ? "grid" : "zero" })); var t = S("text", { x: mL - 7, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = "+" + g + "%"; svg.appendChild(t); });
      for (var x = 0; x <= xmax; x += small ? 4 : 2) { var t = S("text", { x: X(x), y: mT + ph + 18, "text-anchor": "middle" }); t.textContent = x + (x ? "" : " yrs"); svg.appendChild(t); }
      var hits = [];
      runs.forEach(function (r) {
        var d = r.p.map(function (q, i) { return (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1); }).join("");
        var ln = S("path", { d: d, "class": "ln", style: "stroke:" + C.past + ";stroke-width:1.2;opacity:.75" }); svg.appendChild(ln);
        var e = r.p[r.p.length - 1]; svg.appendChild(S("circle", { cx: X(e[0]), cy: Y(e[1]), r: 2.4, style: "fill:" + C.past }));
        hits.push([S("path", { d: d, "class": "mc-hit" }), ln, r]);
      });
      /* name the biggest runs at their end dots, nudged apart so labels never overlap */
      var big = runs.slice().sort(function (a, b) { return b.b.g - a.b.g; }).slice(0, small ? 3 : 4).map(function (r) { var e = r.p[r.p.length - 1]; return { r: r, x: X(e[0]), y: Y(e[1]) }; }).sort(function (a, b) { return a.y - b.y; });
      big.forEach(function (o) { o.y = Math.max(o.y, 22); });                  /* keep labels inside the frame */
      for (var q = 1; q < big.length; q++) if (big[q].y - big[q - 1].y < 15) big[q].y = big[q - 1].y + 15;
      big.forEach(function (o) { var t = S("text", { x: o.x - 6, y: o.y - 6, "text-anchor": "end", "class": "mc-lab" }); t.textContent = (small ? o.r.b.s.slice(0, 4) + "–" + o.r.b.e.slice(0, 4) : MM.month(o.r.b.s) + " to " + MM.month(o.r.b.e)) + ", " + sg(o.r.b.g, 0); svg.appendChild(t); });
      if (cp) { svg.appendChild(S("path", { d: cp.map(function (q, i) { return (i ? "L" : "M") + X(q[0]).toFixed(1) + " " + Y(q[1]).toFixed(1); }).join(""), "class": "ln", style: "stroke:" + C.cur + ";stroke-width:2.6" })); var e2 = cp[cp.length - 1]; svg.appendChild(S("circle", { cx: X(e2[0]), cy: Y(e2[1]), r: 4.5, "class": "dot", style: "fill:" + C.cur })); svg.appendChild(S("line", { x1: X(e2[0]), x2: X(e2[0]), y1: mT, y2: mT + ph, "class": "mc-pk" })); }
      hits.forEach(function (x) {
        svg.appendChild(x[0]); var b = x[2].b;
        var make = function () { return MM.tipBox(MM.month(b.s) + " to " + MM.month(b.e) + ", " + sg(b.g, 0), "Lasted " + yrs(b.d) + ", price only"); };
        x[0].addEventListener("pointermove", function (ev) { x[1].style.opacity = "1"; x[1].style.strokeWidth = "2.4"; MM.showTip(make(), ev.clientX, ev.clientY); });
        x[0].addEventListener("pointerdown", function (ev) { MM.showTip(make(), ev.clientX, ev.clientY); });
        x[0].addEventListener("pointerleave", function () { x[1].style.opacity = ".75"; x[1].style.strokeWidth = "1.2"; MM.hideTip(); });
      });
    }
    draw();
    if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box); }
    MM.key($("ov-key"), [[C.past, "A completed bull market, from its low to its peak (dot); point at a line to name it", 1], [C.cur, cur.kind === "bull" ? "The current run, from " + MM.day(cur.s) : "No current bull market: the index is in a bear market", 1]]);
    var byLen = B.filter(function (b) { return b.d > cur.d; }).length + 1, byGain = B.filter(function (b) { return b.g > cur.g; }).length + 1, ended = B.filter(function (b) { return b.d < cur.d; }).length;
    $("ov-read").textContent = cur.kind === "bull" ? "The current run is " + yrs(cur.d) + " old and " + sg(cur.g) + " from its low. Among the " + B.length + " completed bull markets it would rank " + ord(byLen) + " by age and " + ord(byGain) + " by gain so far. By this age, " + ended + " of them had already ended; " + (B.length - ended) + " were still going. The chart uses a ratio scale: each step up the side is the same percentage gain." : "The index is in a bear market by this page’s rules, so there is no current run to draw.";
    /* the same point in past cycles */
    var k = Math.round(cur.d / 30.44), tb = [];
    if (cur.kind === "bull") B.forEach(function (b) {
      var a = ix[b.s.slice(0, 7)];
      if (b.d <= cur.d) { tb.push([MM.month(b.s) + " to " + MM.month(b.e), "had ended", "ended after " + yrs(b.d) + " at " + sg(b.g)]); return; }
      var g = 100 * (P.close[a + k] / b.lp - 1), more = 100 * (b.hp / P.close[a + k] - 1);
      tb.push([MM.month(b.s) + " to " + MM.month(b.e), sg(g), "ran " + yrs(b.d - cur.d) + " longer, " + (more >= 0 ? "rising " + sg(more) + " more to its peak" : "ending " + sg(more) + " below that point, at " + sg(b.g)) ]);
    });
    rows($("same-tbl"), tb.reverse()); $("same").hidden = cur.kind !== "bull";
    $("same-cap").textContent = cur.kind === "bull" ? "Each completed bull market at " + yrs(cur.d) + " after its low, the current run’s age. Gains at that age use the month-end close nearest to it. A record of past runs, not a forecast of this one." : "";
  }

  /* ---- Q2: today's run among past bull markets ---- */
  function today(D) {
    var P = D.src.spx, cur = P.cur, B = done(D);
    function draw(k) {
      var list = B.map(function (b) { return { s: b.s, e: b.e, d: b.d, g: b.g, c: false }; });
      if (cur.kind === "bull") list.push({ s: cur.s, e: null, d: cur.d, g: cur.g, c: true });
      list.sort(function (a, b) { return k === "d" ? b.d - a.d : b.g - a.g; });
      var mx = Math.max.apply(null, list.map(function (x) { return k === "d" ? x.d : x.g; })), ul = $("rank-list"); ul.textContent = "";
      list.forEach(function (x, i) {
        var v = k === "d" ? x.d : x.g;
        ul.appendChild(h("li", { cls: x.c ? "cur" : "" }, h("span", { cls: "rk", text: String(i + 1) }), h("span", { cls: "nmn", text: x.c ? "Current run, from " + MM.month(x.s) : MM.month(x.s) + " to " + MM.month(x.e) }),
          h("span", { cls: "mc-bar" }, h("i", { style: "width:" + (100 * v / mx).toFixed(1) + "%;background:" + (x.c ? C.cur : C.past) })), h("b", { text: k === "d" ? yrs(v) : sg(v, 0) })));
      });
    }
    pick($("rank-pick"), [["g", "By gain"], ["d", "By length"]], "g", draw); draw("g");
    var byLen = B.filter(function (b) { return b.d > cur.d; }).length + 1, byGain = B.filter(function (b) { return b.g > cur.g; }).length + 1;
    var longer = B.filter(function (b) { return b.d >= cur.d; }), bigger = B.filter(function (b) { return b.g >= cur.g; });
    $("rank-read").textContent = cur.kind === "bull"
      ? "The current run began at the low of " + MM.day(cur.s) + ". So far it has lasted " + yrs(cur.d) + " and gained " + sg(cur.g) + ", which would place it " + ord(byLen) + " by length and " + ord(byGain) + " by gain among " + (B.length + 1) + " runs, counting itself. " + longer.length + " of the " + B.length + " completed bull markets lasted at least this long, and " + bigger.length + " gained at least this much. Its highest close so far was " + MM.num(cur.hiPx, 2) + " on " + MM.day(cur.high) + "; on " + MM.day(P.last) + " it closed " + sg(cur.off) + " from that high. A run’s place on this list says nothing about how long it will last: past runs ended at every age."
      : "The index is in a bear market by this page’s rules, so there is no current bull market to rank. The list shows the completed bull markets.";
    var cc = cur.corr || [];
    $("rank-corr").textContent = cur.kind === "bull" ? (cc.length ? "Inside this run the index has fallen 10% or more from a high " + cc.length + (cc.length === 1 ? " time" : " times") + ": " + cc.map(function (c) { return MM.month(c[0]) + " to " + MM.month(c[1]) + " (" + sg(c[2]) + (c[3] ? "" : ", not yet regained") + ")"; }).join("; ") + ". A fall of 10% to 20% is called a correction; the run continues unless the fall reaches 20%." : "Inside this run the index has not fallen 10% or more from a high.") : "";
  }

  /* ---- Q3: rising, sideways, falling ---- */
  function state(D) {
    var P = D.src.spx, M = P.months, st = P.state, n = M.length, F = D.a.fwd;
    var bands = [];
    ["r", "s", "f"].forEach(function (k) { spans(n, function (i) { return st[i] === k; }).forEach(function (s) { bands.push([s[0], s[1], C[k], 0.3]); }); });
    chart($("st"), { x: M, log: true, bands: bands, series: [{ name: "S&P 500", color: "var(--ink)", v: P.close }], height: 300,
      fmt: function (v, axis) { return axis ? MM.num(v, 0) : MM.num(v, v < 100 ? 2 : 0); }, tip: function (i) { return ["State at month end: " + STN[st[i]].toLowerCase()]; },
      aria: "S&P 500 since 1928 with each month colored by its price state: rising, sideways or pulled back. A table below has the numbers." });
    MM.key($("st-key"), [[C.r, "Rising", 0], [C.s, "Sideways", 0], [C.f, STN.f, 0], ["var(--ink)", "S&P 500, month-end close (ratio scale)", 1]]);
    var cnt = { r: 0, s: 0, f: 0 }; for (var i = 0; i < n; i++) cnt[st[i]]++;
    var ul = $("st-sums"); ul.textContent = "";
    ["r", "s", "f"].forEach(function (k) {
      var f = F[k];
      ul.appendChild(h("li", null, h("b", { text: MM.pct(100 * cnt[k] / n, 0) }), h("i", { style: "background:" + C[k] }), STN[k] + ": " + STD[k] + ". Share of all months since " + MM.month(M[0] + "-01") + "." + (f ? " In the next 12 months the index rose in " + MM.pct(f.up, 0) + " of cases, by " + sg(f.mean) + " on average." : "")));
    });
    var A = F.all, txt = [];
    ["r", "s", "f"].forEach(function (k) { var f = F[k]; if (!f) return; var d = f.mean - A.mean; txt.push(STN[k].toLowerCase() + " " + sg(f.mean) + (chance(d, f.se) ? " (a gap larger than chance would usually give)" : "")); });
    var any = ["r", "s", "f"].some(function (k) { return F[k] && chance(F[k].mean - A.mean, F[k].se); });
    $("st-read").textContent = "On " + MM.day(P.last) + " the index’s state was “" + STN[P.now.state].toLowerCase() + "” (" + sg(P.now.off12) + " from its 12-month high). Across all " + A.n + " month ends with a full year after them, the index moved " + sg(A.mean) + " on average over the next 12 months and rose in " + MM.pct(A.up, 0) + " of them. By state: " + txt.join("; ") + ". " + (any ? "" : "The gaps between states are small; differences this small can be chance. ") + (F.f ? "Pulled-back months include sharp rebounds as well as deeper falls: after them the index rose in " + MM.pct(F.f.up, 0) + " of cases over the next 12 months, against " + MM.pct(A.up, 0) + " of all months. " : "") + "Prices only; dividends would add to every figure.";
    rows($("st-tbl"), ["r", "s", "f", "all"].map(function (k) { var f = F[k]; return [k === "all" ? "All months" : STN[k], k === "all" ? "100%" : MM.pct(100 * cnt[k] / n, 0), f ? MM.num(f.n, 0) : "–", f ? sg(f.mean) : "–", f ? sg(f.med) : "–", f ? MM.pct(f.up, 0) : "–", f ? "±" + MM.num(f.se, 1) : "–"]; }));
  }

  /* ---- Q4: conditions ---- */
  function conds(D) {
    var A = D.a, M = A.months, pk = peakIdx(D), tb = [], wrap = $("cd-panels"); wrap.textContent = "";
    A.cond.forEach(function (c, n) {
      var k = c[0], name = c[1], st = A.stats[k], meta = COND[k], v = A.v[k], fl = A.f[k];
      var first = v.findIndex(function (x) { return x != null; }), X = M.slice(first), V = v.slice(first), F = fl.slice(first);
      var li = M.indexOf(A.asof[k]), nowOn = A.w[k][M.length - 1], q = st.other ? st.otherOn / st.other : 0, p = st.n ? st.hit / st.n : 0, se = Math.sqrt(q * (1 - q) / Math.max(1, st.n));
      tb.push([name, st.hit + " of " + st.n, MM.pct(100 * q, 0), nowOn ? "Yes" : "No", mon(A.asof[k])]);
      var fmt = function (x, axis) { return meta.unit === "%" ? (axis ? (x < 0 ? "−" : "") + MM.num(x, 0) + "%" : sg(x)) : meta.unit === "x" ? MM.num(x, axis ? 0 : 1) : (axis ? (x < 0 ? "−" : "") + MM.num(x, Math.abs(x) < 1 && x !== 0 ? 1 : 0) : (x > 0 ? "+" : x < 0 ? "−" : "") + MM.num(x, 2)); };
      var box = h("div", { cls: "sm-chart" }), read = h("p", { cls: "cap mc-read" }), tbody = h("tbody");
      var panel = h("div", { cls: "card sm-panel", id: "cd-" + k },
        h("h3", { text: (n + 1) + ". " + name }), h("p", { cls: "cap", text: meta.rule }),
        h("ul", { cls: "sm-key" }, h("li", null, h("i", { cls: "ln", style: "background:" + C.line }), meta.val.charAt(0).toUpperCase() + meta.val.slice(1)),
          meta.th != null ? h("li", null, h("i", { cls: "mc-k-th" }), "Threshold") : null, h("li", null, h("i", { style: "background:" + C.on }), "Strip: condition present that month"),
          h("li", null, h("i", { cls: "mc-k-pk" }), "Bull-market peak"), h("li", null, h("i", { cls: "mc-k-rec" }), "Recession")),
        box, read,
        h("details", { cls: "sm-d" }, h("summary", { text: "See each peak" }), h("div", { cls: "sm-scroll" }, h("table", { cls: "sm-tbl mc-tbl" }, h("thead", null, h("tr", null, h("th", { text: "Peak" }), h("th", { cls: "n", text: "Present in the 12 months before the peak month" }))), tbody))));
      wrap.appendChild(panel);
      chart(box, { x: X, series: [{ name: name, color: C.line, v: V }], th: meta.th, strip: F, bands: recBands({ months: X, rec: A.rec.slice(first) }), vlines: pk.filter(function (i) { return i >= first; }).map(function (i) { return i - first; }),
        fmt: fmt, height: 220, tip: function (i) { return [F[i] == null ? null : F[i] ? "Condition present" : "Condition not present"]; }, aria: name + ": " + meta.val + ", monthly since " + mon(X[0]) + ", with bull-market peaks and recessions marked. The table below lists each peak." });
      var diff = p - q;
      read.textContent = "Latest reading, " + mon(A.asof[k]) + ": " + fmt(v[li]) + ", " + (fl[li] ? "present" : "not present") + (nowOn && !fl[li] ? " (but present at some point in the past 12 months)" : "") + ". It was present in the 12 months before the month of " + st.hit + " of the " + st.n + " bull-market peaks since its record allows (" + MM.pct(100 * p, 0) + "), and in " + MM.pct(100 * q, 0) + " of the " + MM.num(st.other, 0) + " other months of completed bull markets, when no peak followed within a year. " + (st.n < 5 ? "With so few peaks, the comparison means little." : chance(diff, se) ? (diff > 0 ? "Before peaks it was present more often than in other months, by more than chance alone would usually give." : "Before peaks it was present less often than in other months, by more than chance alone would usually give.") : "A difference this small can be chance.");
      st.peaks.slice().reverse().forEach(function (x) { tbody.appendChild(h("tr", null, h("td", { "data-l": "Peak", text: mon(x[0]) }), h("td", { cls: "n", "data-l": "Present in the 12 months before the peak month", text: x[1] ? "Yes" : "No" }))); });
    });
    rows($("cd-tbl"), tb);
    var on = A.cond.filter(function (c) { return A.w[c[0]][M.length - 1]; }).map(function (c) { return c[1]; });
    var tk = A.tallyKeys, nm = function (k) { return A.cond.filter(function (c) { return c[0] === k; })[0][1]; };
    var diffK = tk.filter(function (k) { var st = A.stats[k], q = st.other ? st.otherOn / st.other : 0, p = st.n ? st.hit / st.n : 0; return st.n >= 5 && chance(p - q, Math.sqrt(q * (1 - q) / st.n)); });
    var every = A.cond.filter(function (c) { var st = A.stats[c[0]]; return st.n && st.hit === st.n; }).map(function (c) { return c[1]; });
    var often = A.cond.filter(function (c) { var st = A.stats[c[0]]; return st.other && st.otherOn / st.other >= 1 / 3; }).map(function (c) { return c[1]; });
    var rare = A.cond.filter(function (c) { var st = A.stats[c[0]]; return st.other && st.otherOn / st.other < 1 / 3; }).map(function (c) { return c[1]; });
    $("cd-read").textContent = (on.length ? "In the latest 12 months these were present: " + on.join("; ") + ". " : "None of these conditions was present in the latest 12 months. ") +
      (every.length ? "Present before every peak its record covers: " + every.join("; ") + ". " : "None came before every peak its record covers. ") +
      (often.length ? "Present in a third or more of ordinary bull-market months, so often a false alarm: " + often.join("; ") + ". " : "") +
      (rare.length ? "Present in fewer than a third of those months: " + rare.join("; ") + ". " : "") +
      (tk.length - diffK.length) + " of the " + tk.length + " long-record conditions look about the same before peaks as at other times, within two standard errors" + (diffK.length ? "; the ones that differ by more: " + diffK.map(nm).join("; ") + "." : ".");
  }

  /* ---- Q5: the count ---- */
  function count(D) {
    var A = D.a, M = A.months, T = A.tally, first = T.findIndex(function (x) { return x != null; }), X = M.slice(first), V = T.slice(first), K = A.tallyKeys.length, pk = peakIdx(D);
    chart($("tl"), { x: X, series: [{ name: "Conditions present", color: C.on, v: V, width: 1.8 }], pad: 0, th: null, bands: recBands({ months: X, rec: A.rec.slice(first) }), vlines: pk.filter(function (i) { return i >= first; }).map(function (i) { return i - first; }), height: 260,
      fmt: function (v, axis) { return axis ? MM.num(v, 0) : MM.num(v, 0) + " of " + K; }, aria: "How many of the " + K + " conditions were present in the prior 12 months, each month since " + mon(X[0]) + ". The table below has the numbers." });
    MM.key($("tl-key"), [[C.on, "Conditions present in the 12 months up to that month, of " + K, 1], ["", "Bull-market peak", 0], ["", "Recession", 0]]);
    var ks = $("tl-key").querySelectorAll("li i"); ks[1].className = "mc-k-pk"; ks[2].className = "mc-k-rec";
    var L = M.indexOf(A.tallyLast), now = T[L], tp = A.tallyPeaks.map(function (p) { return p[1]; }), hb = A.tallyBull, nb = hb.reduce(function (a, b) { return a + b; }, 0);
    var atLeast = 0; for (var j = now; j < hb.length; j++) atLeast += hb[j];
    var pAt = tp.filter(function (x) { return x >= now; }).length;
    var mb = 0, c = 0; for (j = 0; j < hb.length; j++) { c += hb[j]; if (c >= nb / 2) { mb = j; break; } }
    var eqP = tp.filter(function (x) { return x === now; }).length, eqB = nb ? 100 * hb[now] / nb : 0;
    $("tl-read").textContent = "In the 12 months to " + mon(A.tallyLast) + ", " + now + " of the " + K + " conditions were present. At the " + tp.length + " bull-market peaks since " + mon(X[0]) + ", the count ranged from " + Math.min.apply(null, tp) + " to " + Math.max.apply(null, tp) + " (median " + med(tp) + "). In the " + MM.num(nb, 0) + " other months of completed bull markets, the median was " + mb + ". A count of exactly " + now + " appeared at " + eqP + " of the " + tp.length + " peaks and in " + MM.pct(eqB, 0) + " of the other months" +
      (eqP && hb[now] ? ": it has come both before peaks and in bull markets that kept going." : eqP ? ": only before peaks, and there are few of them." : hb[now] ? ": only in bull markets that kept going." : ": neither before a peak nor in an ordinary bull-market month.");
    MM.key($("tl-dkey"), [["var(--ink-2)", "Top bar: share of past peaks with that count", 0], ["var(--ink-3)", "Bottom bar: share of other bull-market months", 0]]);
    var ul = $("tl-dist"); ul.textContent = "";
    for (j = 0; j <= K; j++) {
      var a = tp.filter(function (x) { return x === j; }).length, pa = tp.length ? 100 * a / tp.length : 0, pb = nb ? 100 * hb[j] / nb : 0;
      ul.appendChild(h("li", { cls: j === now ? "now" : "" }, h("span", { cls: "mc-k", text: j + (j === now ? " (latest)" : "") }),
        h("span", { cls: "mc-pair" }, h("span", { cls: "mc-bar" }, h("i", { style: "width:" + pa.toFixed(1) + "%;background:var(--ink-2)" })), h("span", { cls: "mc-bar" }, h("i", { style: "width:" + pb.toFixed(1) + "%;background:var(--ink-3);opacity:.6" }))),
        h("b", { text: a + " of " + tp.length + " peaks" }), h("b", { cls: "o", text: MM.pct(pb, 0) + " of other months" })));
    }
    rows($("tl-tbl"), A.tallyPeaks.slice().reverse().map(function (p) { return [mon(p[0]), p[1] + " of " + K, A.tallyKeys.filter(function (k) { return A.w[k][M.indexOf(p[0]) - 1]; }).map(function (k) { return A.cond.filter(function (c) { return c[0] === k; })[0][1]; }).join("; ") || "none"]; }));
  }

  MM.load("../data/market-cycle.json", [glance, overlay, today, cycles, state, conds, count]);
})();
