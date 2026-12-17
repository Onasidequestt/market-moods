/* narrow-market page: reads ../data/narrow-market.json and draws everything. Uses MM from tools-shared/kit.js. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var SIZE = "var(--nm-size)", EQ = "var(--nm-eq)", TOP = "var(--nm-top)", UP = "var(--nm-up)", DN = "var(--nm-dn)", REST = "var(--c-rest)";
  function pts(v, dec) { dec = dec == null ? 2 : dec; var r = +v.toFixed(dec); return (r > 0 ? "+" : r < 0 ? "−" : "") + MM.num(r, dec) + (Math.abs(r) === 1 ? " point" : " points"); }
  function w(v) { return MM.pct(v, v < 1 ? 2 : 1); }
  function yearOf(d) { return d.slice(0, 4); }
  function redraw(box, draw) { draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); } }
  function curYear(D) { var Y = D.years, c = Y[Y.length - 1]; return c[0] === +yearOf(D.ytd.to) ? c : null; }

  function glance(D) {
    var N = D.now, Y = D.ytd, c = curYear(D);
    $("g-top").textContent = MM.pct(N.top10, 1);
    $("g-top-say").textContent = "of the money in an S&P 500 index fund sits in its ten largest companies. The other " + (N.n - 10) + " companies share the rest. Counted equally, ten companies would be " + MM.pct(1000 / N.n, 0) + ".";
    $("g-eq-lab").textContent = yearOf(Y.to) + " so far, counted by size";
    $("g-eq").textContent = MM.signed(Y.spy, 1);
    $("g-eq-say").textContent = "Total return of SPY since the last close of " + (+yearOf(Y.to) - 1) + ". The same companies counted equally (RSP): " + MM.signed(Y.rsp, 1) + ".";
    var so = c ? " so far" : "";
    if (!c) c = D.years[D.years.length - 1];
    if (c) {
      $("g-beat-lab").textContent = "Beat the index in " + c[0] + so;
      $("g-beat").textContent = c[2] + " of " + c[1];
      $("g-beat-say").textContent = "of today’s companies had a higher total return than SPY’s " + MM.signed(c[3], 1) + ". The typical company: " + MM.signed(c[4], 1) + ". Today’s members only: companies removed from the index are missing, so this runs high.";
    }
    var st = $("stamp"); st.textContent = "";
    [["Weights as of ", MM.day(N.asOf)], ["Prices through ", MM.day(Y.to)], ["Fund record from ", MM.day(D.funds.from)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1 ---- */
  function top(D) {
    var N = D.now, T = N.top, max = T[0][2], rows = $("top-rows"), tb = $("top-tbl");
    $("top-cap").textContent = "Share of SPY’s money in each company, from State Street’s holdings file for " + MM.day(N.asOf) + ". The bar on top is the whole index: the ten largest, then the other " + (N.n - 10) + ".";
    var sp = $("top-split"); sp.textContent = "";
    sp.appendChild(h("span", { style: "flex:" + N.top10 + ";background:" + TOP }));
    sp.appendChild(h("span", { style: "flex:" + (100 - N.top10) + ";background:" + REST }));
    MM.key($("top-key"), [[TOP, "Ten largest companies: " + MM.pct(N.top10, 1)], [REST, "The other " + (N.n - 10) + ": " + MM.pct(100 - N.top10, 1)]]);
    rows.textContent = ""; tb.textContent = "";
    T.forEach(function (t, i) {
      var tick = t[0] + (t[3] ? " and " + t[3] : ""), li = h("li", { tabindex: 0 }), bar = h("span", { cls: "nm-bar" });
      bar.appendChild(h("i", { style: "left:0;width:" + (100 * t[2] / max).toFixed(1) + "%;background:" + TOP }));
      li.appendChild(h("span", { cls: "rk", text: String(i + 1) })); li.appendChild(h("span", { cls: "nmn" }, t[1], h("em", { text: tick })));
      li.appendChild(bar); li.appendChild(h("b", { text: MM.pct(t[2], 1) }));
      MM.tipOn(li, function () { return MM.tipBox(t[1], (t[3] ? "Two share classes, " + tick + ", added together. " : "") + "Weight in SPY: " + MM.pct(t[2], 2) + ".", "Of every $100 in the fund, about $" + t[2].toFixed(2) + " is in this company."); });
      rows.appendChild(li);
      tb.appendChild(h("tr", null, h("td", { text: t[1] }), h("td", { text: tick }), h("td", { cls: "n", text: MM.pct(t[2], 2) })));
    });
    tb.appendChild(h("tr", null, h("td", { text: "The ten together" }), h("td", { text: "" }), h("td", { cls: "n", text: MM.pct(N.top10, 2) })));
    $("top-read").textContent = "The largest company, " + T[0][1] + ", is " + MM.pct(N.top1, 1) + " of the index by itself. It takes the " + N.half + " largest companies to reach half the index; the other " + (N.n - N.half) + " make up the other half. The typical (median) company is " + MM.pct(N.median, 2) + " of the index. If all " + N.n + " were counted equally, each would be " + MM.pct(N.even, 2) + ".";
    var R = D.record, rt = $("rec-tbl"); rt.textContent = "";
    R.slice().reverse().slice(0, 30).forEach(function (r) { rt.appendChild(h("tr", null, h("td", { text: MM.day(r[0]) }), h("td", { cls: "n", "data-l": "Ten largest", text: MM.pct(r[1], 2) }), h("td", { cls: "n", "data-l": "Largest one", text: MM.pct(r[2], 2) }), h("td", { cls: "n", "data-l": "Companies", text: String(r[3]) }))); });
    var first = R[0], last = R[R.length - 1];
    $("rec-read").textContent = R.length < 2 ? "The record has one day so far, " + MM.day(first[0]) + ". It gains a row each trading day." :
      "Since " + MM.day(first[0]) + " (" + R.length + " days on record) the ten largest went from " + MM.pct(first[1], 1) + " to " + MM.pct(last[1], 1) + " of the index." + (R.length > 30 ? " The table shows the latest 30 days." : "");
  }

  /* ---- Q2 ---- */
  function equal(D) {
    var F = D.funds, M = F.months, x = [F.from.slice(0, 7)].concat(M.map(function (m) { return m[0]; }));
    var ser = [{ name: "Counted by size (SPY)", color: SIZE, v: [1] }, { name: "Counted equally (RSP)", color: EQ, v: [1] }];
    M.forEach(function (m) { ser[0].v.push(m[1]); ser[1].v.push(m[2]); });
    var money = function (v) { return "$" + MM.num(100 * v, 0); };
    $("eq-cap").textContent = "From " + MM.day(F.from) + ", RSP’s first day of trading, to " + MM.day(F.to) + ". Dividends are counted. The scale is in equal steps of growth, so the same slope means the same rate of gain anywhere on the chart.";
    MM.line($("eq-chart"), { x: x, series: ser, log: true, fmt: money, mR: 170, zero: 1,
      xTick: function (lab, i) { return i > 0 && lab.slice(5) === "01" && (+lab.slice(0, 4)) % 4 === 0 ? lab.slice(0, 4) : null; },
      tipTitle: function (lab, i) { return i ? "End of " + MM.month(lab + "-01") : "Start, " + MM.day(F.from); }, aria: "Growth of 100 dollars in SPY, counted by size, and RSP, counted equally, since 2003. The table below the next chart has the numbers by year." });
    MM.key($("eq-key"), [[SIZE, "Counted by size (SPY)", 1], [EQ, "Counted equally (RSP)", 1]]);
    var a = M[M.length - 1], yrs = (new Date(F.to) - new Date(F.from)) / (365.25 * 864e5), ann = function (g) { return 100 * (Math.pow(g, 1 / yrs) - 1); };
    /* who is ahead in the running total: within 2% of each other counts as level */
    function side(m) { var r = m[1] / m[2] - 1; return r > 0.02 ? 1 : r < -0.02 ? -1 : 0; }
    var lead = side(a), k; for (k = M.length - 1; k >= 0 && side(M[k]) === lead; k--);
    var gap = 100 * Math.abs(a[1] / a[2] - 1), since = k >= 0 ? MM.month(M[k + 1][0] + "-01") : MM.month(F.from);
    $("eq-read").textContent = "$100 counted by size grew to " + money(a[1]) + " (" + MM.signed(ann(a[1]), 1) + " a year); counted equally it grew to " + money(a[2]) + " (" + MM.signed(ann(a[2]), 1) + " a year). " + (lead === 0 ? "The two are about level now (within 2% of each other; the gap is " + MM.pct(gap, 1) + ")." : (lead > 0 ? "Counted by size" : "Counted equally") + " has been more than 2% ahead since " + since + "; the gap is now " + MM.pct(gap, 1) + ".");
    var Yr = F.years, box = $("yr-chart");
    MM.key($("yr-key"), [[SIZE, "Counted by size (SPY)"], [EQ, "Counted equally (RSP)"]]);
    redraw(box, function () {
      var wd = Math.max(300, box.clientWidth), ht = wd < 560 ? 230 : 270, mL = 44, mR = 6, mT = 10, mB = 24, pw = wd - mL - mR, ph = ht - mT - mB, lo = 0, hi = 0;
      Yr.forEach(function (y) { lo = Math.min(lo, y[1], y[2]); hi = Math.max(hi, y[1], y[2]); });
      var T = MM.ticks(lo, hi, 5), st = T[1] - T[0]; if (T[0] > lo) T.unshift(T[0] - st); if (T[T.length - 1] < hi) T.push(T[T.length - 1] + st); lo = T[0]; hi = T[T.length - 1];
      var Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = pw / Yr.length;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + wd + " " + ht, width: wd, height: ht, role: "img", "aria-label": "Total return of SPY and RSP in each calendar year. The table below has the numbers." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.signed(v, 0); svg.appendChild(t); });
      Yr.forEach(function (y, k) {
        var x0 = mL + bw * k, cw = Math.max(2, bw * 0.34);
        [[y[1], SIZE, bw * 0.12], [y[2], EQ, bw * 0.12 + cw + 1]].forEach(function (p) { svg.appendChild(s("rect", { x: (x0 + p[2]).toFixed(1), width: cw.toFixed(1), y: Y(Math.max(0, p[0])).toFixed(1), height: Math.max(0.8, Math.abs(Y(p[0]) - Y(0))).toFixed(1), style: "fill:" + p[1], rx: 1 })); });
        var so = k === Yr.length - 1 && +yearOf(F.to) === y[0] ? " so far" : "";
        var hit = s("rect", { x: x0, width: bw, y: mT, height: ph, fill: "transparent", tabindex: 0, role: "img", "aria-label": y[0] + so + ": by size " + MM.signed(y[1], 1) + ", equally " + MM.signed(y[2], 1) });
        MM.tipOn(hit, function () { return MM.tipRows(y[0] + so, [[SIZE, "Counted by size", MM.signed(y[1], 1)], [EQ, "Counted equally", MM.signed(y[2], 1)]]); });
        svg.appendChild(hit);
        if (y[0] % (wd < 560 ? 4 : 2) === 0) { var t = s("text", { x: x0 + bw / 2, y: ht - 6, "text-anchor": "middle" }); t.textContent = y[0]; svg.appendChild(t); }
      });
    });
    var full = Yr.filter(function (y) { return y[0] < +yearOf(F.to); }), sizeWon = full.filter(function (y) { return y[1] > y[2]; }), streak = 0;
    for (var i = full.length - 1; i >= 0 && (full[i][1] > full[i][2]) === (full[full.length - 1][1] > full[full.length - 1][2]); i--) streak++;
    var lastWon = full.length && full[full.length - 1][1] > full[full.length - 1][2];
    $("yr-read").textContent = !full.length ? "" : "Counted by size did better in " + sizeWon.length + " of " + full.length + " full years, and counted equally in " + (full.length - sizeWon.length) + ". " + (lastWon ? "Counted by size" : "Counted equally") + " has done better in each of the last " + streak + (streak === 1 ? " full year." : " full years.");
    var tb = $("yr-tbl"); tb.textContent = "";
    Yr.slice().reverse().forEach(function (y, k) { tb.appendChild(h("tr", null, h("td", { text: y[0] + (k === 0 && +yearOf(F.to) === y[0] ? " so far" : "") }), h("td", { cls: "n", "data-l": "By size (SPY)", text: MM.signed(y[1], 1) }), h("td", { cls: "n", "data-l": "Equally (RSP)", text: MM.signed(y[2], 1) }), h("td", { cls: "n", "data-l": "Difference", text: pts(y[1] - y[2], 1).replace(" points", " pts").replace(" point", " pt") }))); });
  }

  /* ---- Q3 ---- */
  function beat(D) {
    var Y = D.years, rows = $("beat-rows"), tb = $("beat-tbl"), now = +yearOf(D.ytd.to);
    $("beat-cap").textContent = "Today’s S&P 500 members that traded through the whole calendar year, each counted once. Total returns, from the last close of the year before to the last close of the year. The upright mark is half the companies. Today’s members only: companies removed from the index are missing, so these shares run high.";
    rows.textContent = ""; tb.textContent = "";
    Y.slice().reverse().forEach(function (y) {
      var share = 100 * y[2] / y[1], so = y[0] === now ? " so far" : "", li = h("li", { tabindex: 0 }), bar = h("span", { cls: "nm-bar" });
      bar.appendChild(h("i", { style: "left:0;width:" + share.toFixed(1) + "%;background:var(--nm-beat)" }));
      bar.appendChild(h("span", { cls: "mid", style: "left:calc(50% - 1px)" }));
      li.appendChild(h("span", { cls: "nmn", text: y[0] + so })); li.appendChild(h("span", { cls: "ct", text: y[2] + " of " + y[1] })); li.appendChild(bar); li.appendChild(h("b", { text: MM.pct(share, 0) }));
      MM.tipOn(li, function () { return MM.tipBox(y[0] + so, y[2] + " of " + y[1] + " companies had a higher total return than SPY.", "SPY: " + MM.signed(y[3], 1) + ". The typical company: " + MM.signed(y[4], 1) + ".", "Counted equally (RSP): " + MM.signed(rspFor(D, y[0]), 1) + "."); });
      rows.appendChild(li);
      tb.appendChild(h("tr", null, h("td", { text: y[0] + so }), h("td", { cls: "n", "data-l": "Companies", text: String(y[1]) }), h("td", { cls: "n", "data-l": "Beat SPY", text: y[2] + " (" + MM.pct(share, 0) + ")" }), h("td", { cls: "n", "data-l": "SPY", text: MM.signed(y[3], 1) }), h("td", { cls: "n", "data-l": "Typical company", text: MM.signed(y[4], 1) })));
    });
    var full = Y.filter(function (y) { return y[0] !== now; }), under = full.filter(function (y) { return y[2] * 2 < y[1]; }), recent = full.slice(-5), ru = recent.filter(function (y) { return y[2] * 2 < y[1]; }).length;
    $("beat-read").textContent = !full.length ? "" : "In " + under.length + " of " + full.length + " full years, fewer than half of these companies beat the index. In the last " + recent.length + " full years (" + recent[0][0] + " to " + recent[recent.length - 1][0] + "), that happened " + ru + (ru === 1 ? " time." : " times.") + (under.length ? " In those " + under.length + " years, counted by size (SPY) did better than counted equally (RSP) in " + under.filter(function (y) { return y[3] > rspFor(D, y[0]); }).length + "." : "");
    $("beat-warn").textContent = "A caution on the older years: only today’s members are counted. Companies that did badly were often removed from the index along the way, so they are missing here, and the share that beat the index is likely too high for those years. The number of companies falls as you go back (" + Y[0][1] + " in " + Y[0][0] + ") because some of today’s members were not yet listed. The SPY and RSP comparison above has no such gap.";
  }
  function rspFor(D, y) { var r = D.funds.years.filter(function (f) { return f[0] === y; })[0]; return r ? r[2] : 0; }

  /* ---- Q4 ---- */
  function made(D) {
    var Y = D.ytd, co = Y.co, yr = yearOf(Y.to), top10 = {}, i;
    Y.top10.forEach(function (t) { top10[t] = 1; });
    var restC = Y.sum - Y.top10c;
    $("made-cap").textContent = "Measured on price change alone, with dividends left out on both sides, because the S&P 500’s own number leaves dividends out. SPY’s price change from the last close of " + (+yr - 1) + " to " + MM.day(Y.to) + ": " + MM.signed(Y.spyPrice, 2) + ". (With dividends, its total return is " + MM.signed(Y.spy, 2) + ", the figure used in Question 2.) The ten largest are today’s ten largest, with their estimated share at the start of the year.";
    var rough = Math.abs(Y.remainder) > 0.15 * Math.abs(Y.spyPrice);
    var S = $("made-sums"); S.textContent = "";
    [[TOP, pts(Y.top10c), "from today’s ten largest companies, about " + MM.pct(Y.top10w0, 0) + " of the index when the year began"],
     [REST, pts(restC), "from the other " + (Y.n - 10) + " companies that traded all year, about " + MM.pct(100 - Y.top10w0, 0) + " of the index"],
     ["transparent;border:1px dashed var(--ink-3)", pts(Y.remainder), "not explained by the companies: share counts changed (buybacks and new shares), companies joined or left the index, SPY charges a small fee, and the start weights are estimates" + (rough ? ". This gap is more than 15% of the move, so treat the split as a rough estimate." : ".")]].forEach(function (p) {
      S.appendChild(h("li", null, h("b", { text: p[1] }), h("i", { style: "background:" + p[0] }), p[2]));
    });
    var shareTop = 100 * Y.top10c / Y.sum;
    $("made-read").textContent = "Of the " + pts(Y.sum, 1) + " that the companies explain, " + (Y.sum > 0 && Y.top10c > Y.sum ? "the ten largest added " + pts(Y.top10c, 1) + ", more than the whole of it. " : Y.sum > 0 && Y.top10c > 0 ? MM.pct(shareTop, 0) + " came from the ten largest. " : "the ten largest made " + pts(Y.top10c, 1) + ". ") + "Without the ten largest, the other companies counted by size changed in price by " + MM.signed(Y.rest, 1) + " this year (their own average, counted by size). For comparison, RSP, the equal-weight fund: " + MM.signed(Y.rsp, 1) + " (total return).";
    var ups = co.slice(0, 10), dns = co.slice(-10).reverse(), mx = Math.max(Math.abs(ups[0][5]), Math.abs(dns[0][5]));
    function list(el, arr, col) {
      el.textContent = "";
      arr.forEach(function (c, k) {
        var li = h("li", { tabindex: 0 }), bar = h("span", { cls: "nm-bar" }), big = top10[c[0]];
        bar.appendChild(h("i", { style: "left:0;width:" + Math.max(0.8, 100 * Math.abs(c[5]) / mx).toFixed(1) + "%;background:" + col }));
        li.appendChild(h("span", { cls: "rk", text: String(k + 1) })); li.appendChild(h("span", { cls: "nmn" }, c[1], h("em", { text: c[0] + (big ? ", one of the ten largest" : "") })));
        li.appendChild(bar); li.appendChild(h("b", { text: (c[5] > 0 ? "+" : c[5] < 0 ? "−" : "") + MM.num(c[5], 2) }));
        MM.tipOn(li, function () { return MM.tipBox(c[1] + " (" + c[0] + ")", "Weight at the start of " + yr + " (estimated): " + w(c[3]) + ". Today: " + w(c[2]) + ".", "Price change this year: " + MM.signed(c[4], 1) + ".", "Part of the index’s move: " + pts(c[5]) + "."); });
        el.appendChild(li);
      });
    }
    list($("made-up"), ups, UP); list($("made-dn"), dns, DN);
    /* every company, with search */
    var tb = $("all-tbl"), inp = $("find"), say = $("find-say");
    function row(c) { return h("tr", null, h("td", { text: c[1] + " (" + c[0] + ")" }), h("td", { cls: "n", "data-l": "Start weight", text: w(c[3]) }), h("td", { cls: "n", "data-l": "Price change", text: MM.signed(c[4], 1) }), h("td", { cls: "n", "data-l": "Points", text: (c[5] > 0 ? "+" : c[5] < 0 ? "−" : "") + MM.num(c[5], 3) })); }
    function show() {
      var q = inp.value.trim().toLowerCase(), out;
      var more = false;
      if (!q) out = co.slice(0, 25);
      else {
        var a = [], b = [], d = [];
        var x = [];
        co.forEach(function (c) { var t = c[0].toLowerCase(), n = c[1].toLowerCase(), t2 = t.replace("-", "."); if (t === q || t2 === q) x.push(c); else if (t.indexOf(q) === 0 || t2.indexOf(q) === 0) a.push(c); else if (n.indexOf(q) === 0) b.push(c); else if (n.indexOf(q) >= 0) d.push(c); });
        out = x.concat(a, b, d); more = out.length > 25; out = out.slice(0, 25);
      }
      tb.textContent = ""; out.forEach(function (c) { tb.appendChild(row(c)); });
      say.textContent = !q ? "Showing the 25 that added the most, of " + co.length + "." : out.length ? "Showing " + out.length + (more ? " (the first 25)" : "") + " for “" + inp.value.trim() + "”." : "No company matches “" + inp.value.trim() + "”. Try a ticker such as MSFT, or part of a name.";
    }
    inp.addEventListener("input", show); show();
      }

  function method(D) {
    var Y = D.ytd;
    $("m-w0").textContent = "A company’s weight at the start of the year is estimated from today’s weight: its share grows or shrinks with its own price change compared with everyone else’s. So today’s weight is divided by the company’s price change since the year began, and the results are scaled to 100%. Share buybacks and new shares are not seen this way. " + (Y.missing.length ? Y.missing.length + " of today’s companies (" + MM.pct(Y.missingW, 1) + " of the index today) did not trade for the whole year, so they have no start weight: " + Y.missing.join(", ") + "." : "");
  }

  function bdays(a, b) { var n = 0, d = new Date(a + "T12:00:00Z"), e = new Date(b + "T12:00:00Z"); while (d < e) { d.setUTCDate(d.getUTCDate() + 1); var w = d.getUTCDay(); if (w && w < 6) n++; } return n; }
  function stamps(D) {
    var ref = D.funds.to, Yl = D.years[D.years.length - 1];
    [["beat-stamp", Yl[7]], ["made-stamp", D.ytd.to]].forEach(function (p) {
      var el = $(p[0]), late = bdays(p[1], ref);
      el.textContent = "Company prices through " + MM.day(p[1]) + "." + (late > 3 ? " These numbers are " + late + " trading days behind the fund prices (" + MM.day(ref) + ") because the latest company prices could not be read. They will catch up on the next good run." : "");
      if (late > 3) el.classList.add("nm-late");
    });
  }

  MM.load("../data/narrow-market.json", [glance, top, equal, beat, made, method, stamps]);
})();
