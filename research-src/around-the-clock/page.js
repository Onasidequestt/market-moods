/* around-the-clock page: reads ../data/around-the-clock.json and draws everything. Uses MM from tools-shared/kit.js. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var WIN = [["after", "After the close", "var(--c-rest)", "4pm to 6pm, and weekends"], ["asia", "Asia hours", "var(--c-hedge)", "6pm to 3am"], ["europe", "Europe hours", "var(--c-foreign)", "3am to 8am"],
             ["pre", "Before the bell", "var(--c-pens)", "8am to 9:30am"], ["us", "U.S. trading day", "var(--c-small)", "9:30am to 4pm"]];
  var NIGHT = "var(--ac-night)", DAY = "var(--ac-day)", BOTH = "var(--ink-3)";
  function grow(bp) { return 100 * (Math.exp(bp / 10000) - 1); }
  function hourName(hh) { return (hh % 12 || 12) + (hh < 12 ? "am" : "pm"); }
  function winOfHour(hh) { return hh >= 18 || hh < 3 ? 1 : hh < 8 ? 2 : hh === 8 ? 3 : hh < 16 ? 4 : 0; }
  function big(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + MM.num(v, Math.abs(v) >= 100 ? 0 : 1) + "%"; }

  var WHOLE = ["whole", "Night, not divided", "var(--ink-3)"];   /* a night whose hourly record had a gap: counted whole */
  function totals(days) { var t = [0, 0, 0, 0, 0, 0]; days.forEach(function (x) { for (var i = 0; i < 6; i++) t[i] += x[i + 1]; }); return t; }
  function nightOf(d) { return d[1] + d[2] + d[3] + d[4] + d[6]; }

  function glance(D) {
    var L = D.long, c = D.clock, t = totals(c.days), best = 0, i;
    $("g-night").textContent = big(L.night);
    $("g-night-say").textContent = "Growth of the S&P 500 fund SPY from each day’s close to the next morning’s open, compounded since " + L.from.slice(0, 4) + ".";
    $("g-night-delta").textContent = "From the open to the close, over the same " + MM.num(L.days, 0) + " days: " + big(L.day) + ". A measurement, not a way to make money: trading costs would take much of it.";
    for (i = 1; i < 4; i++) if (t[i] > t[best]) best = i;
    $("g-win").textContent = big(grow(t[best]));
    $("g-win-lab").textContent = WIN[best][1];
    $("g-win-say").textContent = "The window that added the most since " + MM.month(c.from) + ". The U.S. trading day itself: " + big(grow(t[4])) + ".";
    $("g-tone").textContent = MM.pct(c.follow.nightDay.same, 0);
    $("g-tone-say").textContent = "of the last " + c.follow.nightDay.n + " days, the U.S. trading day moved the same way as the night before it. A coin toss is 50%.";
    var st = $("stamp"); st.textContent = "";
    [["Hourly record ", MM.day(c.from) + " to " + MM.day(c.to)], ["Long record ", MM.day(L.from) + " to " + MM.day(L.to)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: running totals + the last 30 days ---- */
  function running(D) {
    var all = D.clock.days, range = 0, box = $("run");
    function draw() {
      var days = range ? all.slice(-range) : all, cum = [0, 0, 0, 0, 0], ser = WIN.map(function (w) { return { name: w[1], color: w[2], v: [0] }; }), x = ["start"];
      days.forEach(function (d) { x.push(d[0]); for (var i = 0; i < 5; i++) { cum[i] += d[i + 1]; ser[i].v.push(grow(cum[i])); } });
      var short = range && range <= 130;
      MM.line(box, { x: x, series: ser, zero: 0, pad: 0, fmt: function (v, axis) { return MM.signed(v, axis ? 0 : 1); }, mR: 190,
        xTick: function (lab, i) { if (i < 2) return null; var p = x[i - 1]; if (short || range) return lab.slice(0, 7) !== p.slice(0, 7) ? MM.month(lab).slice(0, 3) + (lab.slice(5, 7) === "01" ? " " + lab.slice(0, 4) : "") : null; return lab.slice(0, 4) !== p.slice(0, 4) ? lab.slice(0, 4) : lab.slice(5, 7) === "07" && p.slice(5, 7) !== "07" ? "Jul" : null; },
        tipTitle: function (lab, i) { return i ? "Through " + MM.day(lab) : "Start"; }, aria: "Running total of the market’s move inside each of five windows of the day. The table below has the totals." });
      var t = totals(days), tb = $("run-tbl"); tb.textContent = "";
      WIN.forEach(function (w, i) {
        var base = i < 4 ? days.filter(function (d) { return !d[6]; }) : days, up = base.filter(function (d) { return d[i + 1] > 0; }).length;
        tb.appendChild(h("tr", null, h("td", { text: w[1] }), h("td", { text: w[3] }), h("td", { cls: "n", text: MM.signed(grow(t[i]), 1) }), h("td", { cls: "n", text: MM.pct(100 * up / base.length, 0) })));
      });
      var sum = t[0] + t[1] + t[2] + t[3] + t[4] + t[5], gaps = days.filter(function (d) { return d[6]; }).length;
      if (gaps) tb.appendChild(h("tr", null, h("td", { text: "Nights not divided" }), h("td", { text: gaps + " nights, 4pm to 9:30am" }), h("td", { cls: "n", text: MM.signed(grow(t[5]), 1) }), h("td", { cls: "n", text: MM.pct(100 * days.filter(function (d) { return d[6] > 0; }).length / gaps, 0) })));
      tb.appendChild(h("tr", null, h("td", { text: "Everything together" }), h("td", { text: "one close to the next" }), h("td", { cls: "n", text: MM.signed(grow(sum), 1) }), h("td", { cls: "n", text: MM.pct(100 * days.filter(function (d) { return nightOf(d) + d[5] > 0; }).length / days.length, 0) })));
      var night = sum - t[4];
      $("run-read").textContent = "Over these " + days.length + " trading days the market moved " + MM.signed(grow(sum), 1) + " in all. Everything outside U.S. trading hours came to " + MM.signed(grow(night), 1) + ", and the U.S. trading day to " + MM.signed(grow(t[4]), 1) + ". Each line is what you would have had if you had held stocks only during that window." + (gaps ? " On " + gaps + " nights the hourly record had a gap, so the night could not be divided among the four overnight windows. Those nights (" + MM.signed(grow(t[5]), 1) + " together) are in the totals but not in the four overnight lines." : "");
    }
    var btns = $("run-range").querySelectorAll("button");
    Array.prototype.forEach.call(btns, function (b) { b.addEventListener("click", function () { range = +b.getAttribute("data-n"); Array.prototype.forEach.call(btns, function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); }); draw(); }); });
    draw();
    MM.key($("run-key"), WIN.map(function (w) { return [w[2], w[1] + " (" + w[3] + ")", 1]; }));
  }

  function recent(D) {
    var days = D.clock.days.slice(-30), box = $("recent");
    function draw() {
      var w = Math.max(300, box.clientWidth), ht = w < 560 ? 230 : 280, mL = 44, mR = 8, mT = 10, mB = 24, pw = w - mL - mR, ph = ht - mT - mB, top = 0, bot = 0;
      days.forEach(function (d) { var p = 0, n = 0; for (var i = 1; i < 7; i++) { if (d[i] > 0) p += d[i]; else n += d[i]; } top = Math.max(top, p); bot = Math.min(bot, n); });
      var T = MM.ticks(bot / 100, top / 100, 5), st = T[1] - T[0]; if (T[0] > bot / 100) T.unshift(T[0] - st); if (T[T.length - 1] < top / 100) T.push(T[T.length - 1] + st);
      var lo = T[0], hi = T[T.length - 1], Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = pw / days.length;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Each of the last 30 trading days, split into the five windows. The table below has the numbers." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": Math.abs(v) < 1e-9 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.signed(v, st < 1 ? 1 : 0); svg.appendChild(t); });
      days.forEach(function (d, k) {
        var x = mL + bw * k + bw * 0.14, cw = bw * 0.72, up = 0, dn = 0, g = s("g", {});
        for (var i = 1; i < 7; i++) { var v = d[i] / 100; if (!v) continue; var y0 = v > 0 ? up : dn, y1 = y0 + v; if (v > 0) up = y1; else dn = y1; g.appendChild(s("rect", { x: x.toFixed(1), width: cw.toFixed(1), y: Y(Math.max(y0, y1)).toFixed(1), height: Math.max(0.6, Math.abs(Y(y0) - Y(y1))).toFixed(1), style: "fill:" + (WIN[i - 1] || WHOLE)[2], rx: 1 })); }
        var all = (nightOf(d) + d[5]) / 100;
        g.appendChild(s("rect", { x: (x - 1).toFixed(1), width: (cw + 2).toFixed(1), y: (Y(all) - 1).toFixed(1), height: 2, "class": "ac-net" }));
        var hit = s("rect", { x: mL + bw * k, width: bw, y: mT, height: ph, fill: "transparent", tabindex: 0, role: "img", "aria-label": MM.day(d[0]) + ": " + MM.signed(grow(all * 100), 2) + " in all" });
        MM.tipOn(hit, function () { return MM.tipRows(MM.day(d[0]), (d[6] ? [[WHOLE[2], "The night (hourly record has a gap)", MM.signed(grow(d[6]), 2)], [WIN[4][2], WIN[4][1], MM.signed(grow(d[5]), 2)]] : WIN.map(function (wn, i) { return [wn[2], wn[1], MM.signed(grow(d[i + 1]), 2)]; })).concat([["var(--ink)", "The whole day", MM.signed(grow(all * 100), 2)]])); });
        svg.appendChild(g); svg.appendChild(hit);
        if (k % 5 === 2) { var t = s("text", { x: x + cw / 2, y: ht - 6, "text-anchor": "middle" }); t.textContent = MM.dayShort(d[0]); svg.appendChild(t); }
      });
    }
    draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); }
    var tb = $("recent-tbl"); tb.textContent = "";
    days.slice().reverse().forEach(function (d) { var tr = h("tr", null, h("td", { text: MM.day(d[0]) })); for (var i = 1; i < 6; i++) tr.appendChild(h("td", { cls: "n", text: d[6] && i < 5 ? (i === 1 ? "whole night " + MM.signed(grow(d[6]), 2) : "") : MM.signed(grow(d[i]), 2) })); tr.appendChild(h("td", { cls: "n", text: MM.signed(grow(nightOf(d) + d[5]), 2) })); tb.appendChild(tr); });
    var nightLed = days.filter(function (d) { return Math.abs(nightOf(d)) > Math.abs(d[5]); }).length, gaps = days.filter(function (d) { return d[6]; }).length;
    $("recent-read").textContent = "On " + nightLed + " of these " + days.length + " days, more of the day’s move came before the opening bell than after it. The white mark on each column is where the whole day ended up." + (gaps ? " A light grey block is a night whose hourly record had a gap, shown whole." : "");
  }

  /* ---- Q2: hour by hour ---- */
  function hours(D) {
    var H = D.clock.hours, box = $("hours-chart"), xs = $("hoursx"), max = Math.max.apply(null, H.map(function (x) { return x.size; }));
    box.textContent = ""; xs.textContent = "";
    H.forEach(function (x) {
      var wn = WIN[winOfHour(x.hour)], b = h("button", { type: "button", "aria-label": hourName(x.hour) + " to " + hourName((x.hour + 1) % 24) + ": average move " + x.size.toFixed(2) + "%" });
      b.appendChild(h("i", { style: "height:" + (100 * x.size / max).toFixed(1) + "%;background:" + wn[2] }));
      MM.tipOn(b, function () { return MM.tipBox(hourName(x.hour) + " to " + hourName((x.hour + 1) % 24) + " New York time", "Average move inside this hour: " + x.size.toFixed(2) + "%, up or down.", "The price rose in " + x.up.toFixed(0) + "% of these hours.", "All " + x.n + " of them added together: " + MM.signed(x.net, 1) + ".", x.hour === 9 ? "The stock market opens half an hour into this one." : x.hour === 8 ? "U.S. economic reports usually come out at 8:30am." : null); });
      box.appendChild(b); xs.appendChild(h("span", { text: x.hour % 3 === 0 ? hourName(x.hour) : "" }));
    });
    var by = function (a, b) { return b.size - a.size; }, top = H.slice().sort(by), quiet = top[top.length - 1], us = H.filter(function (x) { return x.hour >= 10 && x.hour < 16; }), on = H.filter(function (x) { return x.hour >= 18 || x.hour < 8; });
    var avg = function (a) { return a.reduce(function (t, x) { return t + x.size; }, 0) / a.length; };
    $("hours-read").textContent = "The busiest hour is " + hourName(top[0].hour) + " to " + hourName(top[0].hour + 1) + ", when the price moves " + top[0].size.toFixed(2) + "% on average, and the quietest is " + hourName(quiet.hour) + " to " + hourName((quiet.hour + 1) % 24) + " at " + quiet.size.toFixed(2) + "%. An average hour of the U.S. trading day moves the price about " + (avg(us) / avg(on)).toFixed(1) + " times as far as an average overnight hour. The night moves less per hour, but there are more hours of it.";
    MM.key($("hours-key"), [1, 2, 3, 4, 0].map(function (i) { return [WIN[i][2], WIN[i][1]]; }));
    var tb = $("hours-tbl"); tb.textContent = "";
    H.forEach(function (x) { tb.appendChild(h("tr", null, h("td", { text: hourName(x.hour) + " to " + hourName((x.hour + 1) % 24) }), h("td", { text: WIN[winOfHour(x.hour)][1] }), h("td", { cls: "n", text: x.size.toFixed(2) + "%" }), h("td", { cls: "n", text: x.up.toFixed(0) + "%" }), h("td", { cls: "n", text: MM.signed(x.net, 1) }))); });
  }

  /* ---- Q3: the long view ---- */
  function longView(D) {
    var L = D.long, M = L.months, x = [L.from.slice(0, 7)].concat(M.map(function (m) { return m[0]; }));
    var ser = [{ name: "Nights only", color: NIGHT, v: [1] }, { name: "Days only", color: DAY, v: [1] }, { name: "Held all the time", color: BOTH, v: [1] }];
    M.forEach(function (m) { ser[0].v.push(Math.exp(m[1] / 10000)); ser[1].v.push(Math.exp(m[2] / 10000)); ser[2].v.push(Math.exp((m[1] + m[2]) / 10000)); });
    var money = function (v) { return "$" + MM.num(100 * v, 0); };
    MM.line($("long-chart"), { x: x, series: ser, log: true, fmt: money, mR: 190, zero: 1,
      xTick: function (lab, i) { return i > 0 && lab.slice(5) === "01" && (+lab.slice(0, 4)) % 5 === 0 ? lab.slice(0, 4) : null; },
      tipTitle: function (lab, i) { return i ? "End of " + MM.month(lab + "-01") : "Start, " + MM.month(lab + "-01"); }, aria: "Growth of 100 dollars in SPY held only overnight, only during the day, and all the time, since 1993. The table below has the numbers by year." });
    MM.key($("long-key"), [[NIGHT, "Nights only: bought at each close, sold at the next open", 1], [DAY, "Days only: bought at each open, sold at that day’s close", 1], [BOTH, "Held all the time", 1]]);
    $("long-read").textContent = "$100 held only overnight since " + MM.month(L.from) + " grew to $" + MM.num(100 + L.night, 0) + ". The same $100 held only during trading hours became $" + MM.num(100 + L.day, 0) + ". Held all the time it became $" + MM.num(100 + L.both, 0) + ". That is about " + L.nightYr.toFixed(1) + "% a year for the nights and " + L.dayYr.toFixed(1) + "% a year for the days. Nights ended higher " + L.nightUp.toFixed(0) + "% of the time and days " + L.dayUp.toFixed(0) + "%.";
    /* year by year: two columns per year */
    var Yr = L.years, box = $("years");
    function draw() {
      var w = Math.max(300, box.clientWidth), ht = w < 560 ? 230 : 270, mL = 44, mR = 6, mT = 10, mB = 24, pw = w - mL - mR, ph = ht - mT - mB, lo = 0, hi = 0;
      Yr.forEach(function (y) { lo = Math.min(lo, y[1], y[2]); hi = Math.max(hi, y[1], y[2]); });
      var T = MM.ticks(lo, hi, 5), st = T[1] - T[0]; if (T[0] > lo) T.unshift(T[0] - st); if (T[T.length - 1] < hi) T.push(T[T.length - 1] + st); lo = T[0]; hi = T[T.length - 1];
      var Y = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = pw / Yr.length;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Overnight and daytime moves of SPY, year by year. The table below has the numbers." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = MM.signed(v, 0); svg.appendChild(t); });
      Yr.forEach(function (y, k) {
        var x0 = mL + bw * k, cw = Math.max(2, bw * 0.34);
        [[y[1], NIGHT, bw * 0.12], [y[2], DAY, bw * 0.12 + cw + 1]].forEach(function (p) { svg.appendChild(s("rect", { x: (x0 + p[2]).toFixed(1), width: cw.toFixed(1), y: Y(Math.max(0, p[0])).toFixed(1), height: Math.max(0.8, Math.abs(Y(p[0]) - Y(0))).toFixed(1), style: "fill:" + p[1], rx: 1 })); });
        var hit = s("rect", { x: x0, width: bw, y: mT, height: ph, fill: "transparent", tabindex: 0, role: "img", "aria-label": y[0] + ": nights " + MM.signed(y[1], 1) + ", days " + MM.signed(y[2], 1) });
        MM.tipOn(hit, function () { return MM.tipRows(String(y[0]) + (k === Yr.length - 1 ? " so far" : ""), [[NIGHT, "Nights", MM.signed(y[1], 1)], [DAY, "Days", MM.signed(y[2], 1)]]); });
        svg.appendChild(hit);
        if (y[0] % 5 === 0) { var t = s("text", { x: x0 + bw / 2, y: ht - 6, "text-anchor": "middle" }); t.textContent = y[0]; svg.appendChild(t); }
      });
    }
    draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); }
    var full = Yr.slice(1, -1), nightWon = full.filter(function (y) { return y[1] > y[2]; }).length, nightDown = full.filter(function (y) { return y[1] < 0; }).length;
    $("years-read").textContent = "The nights beat the days in " + nightWon + " of " + full.length + " full years, and the nights lost ground in " + nightDown + " of them. It is a long-run tendency, not a rule for any one year.";
    var tb = $("years-tbl"); tb.textContent = "";
    Yr.slice().reverse().forEach(function (y, k) { tb.appendChild(h("tr", null, h("td", { text: y[0] + (k === 0 ? " so far" : "") }), h("td", { cls: "n", text: MM.signed(y[1], 1) }), h("td", { cls: "n", text: MM.signed(y[2], 1) }))); });
    var ot = $("others-tbl"); ot.textContent = "";
    [{ symbol: "SPY", name: "S&P 500", from: L.from, nightYr: L.nightYr, dayYr: L.dayYr, night: L.night, day: L.day }].concat(D.others).forEach(function (o) {
      ot.appendChild(h("tr", null, h("td", { text: o.name }), h("td", { text: o.symbol + ", since " + o.from.slice(0, 4) }), h("td", { cls: "n", text: MM.signed(o.nightYr, 1) }), h("td", { cls: "n", text: MM.signed(o.dayYr, 1) }), h("td", { cls: "n", text: big(o.night) }), h("td", { cls: "n", text: big(o.day) })));
    });
  }

  /* ---- Q4: does the night set the tone ---- */
  function tone(D) {
    var B = D.long.buckets, box = $("tone-rows"), c = D.clock;
    function name(b) { var f = function (v) { return Math.abs(v) + "%"; }; return b.lo == null ? "Opened down " + f(b.hi) + " or more" : b.hi == null ? "Opened up " + f(b.lo) + " or more" : b.lo < 0 && b.hi > 0 ? "Opened about flat (within " + f(b.hi) + ")" : b.lo < 0 ? "Opened down " + f(b.hi) + " to " + f(b.lo) : "Opened up " + f(b.lo) + " to " + f(b.hi); }
    box.textContent = "";
    B.forEach(function (b) {
      var row = h("li", { tabindex: 0 }), bar = h("span", { cls: "ac-bar" });
      bar.appendChild(h("i", { style: "width:" + b.dayUp + "%;background:var(--c-rest)" }));
      row.appendChild(h("span", { cls: "nm", text: name(b) })); row.appendChild(h("span", { cls: "ct", text: MM.num(b.n, 0) + " days" })); row.appendChild(bar); row.appendChild(h("b", { text: b.dayUp.toFixed(0) + "%" }));
      MM.tipOn(row, function () { return MM.tipBox(name(b), MM.num(b.n, 0) + " days since " + D.long.from.slice(0, 4) + ".", "The trading day that followed ended higher than it opened on " + b.dayUp.toFixed(1) + "% of them.", "Typical move from open to close (the median): " + MM.signed(b.median, 2) + "; on average " + MM.signed(b.mean, 2) + "."); });
      box.appendChild(row);
    });
    var first = B[0], last = B[B.length - 1];
    $("tone-read").textContent = "After the " + MM.num(last.n, 0) + " mornings that opened up 1% or more, the day went on to end higher than it opened " + last.dayUp.toFixed(0) + "% of the time. After the " + MM.num(first.n, 0) + " mornings that opened down 1% or more, the day still rose " + first.dayUp.toFixed(0) + "% of the time. A weak opening has not meant a weak day.";
    $("tone-now").textContent = "In the hourly record (" + MM.month(c.from) + " on): Europe’s hours moved the same way as Asia’s on " + c.follow.asiaEurope.same.toFixed(0) + "% of " + c.follow.asiaEurope.n + " days, and the U.S. trading day moved the same way as the whole night before it on " + c.follow.nightDay.same.toFixed(0) + "% of " + c.follow.nightDay.n + ".";
  }

  function method(D) {
    var c = D.clock, all = c.days.length, out = c.days.filter(function (d) { return d[6]; }).length;
    $("m-skip").textContent = "On " + out + " of the " + all + " days in the hourly record the night is counted whole instead of in four windows, because an overnight price was missing or because the futures record stepped from one contract to the next that day (it does so four times a year). The U.S. trading day and the day’s total are exact on every day.";
  }

  MM.load("../data/around-the-clock.json", [glance, running, recent, hours, longView, tone, method]);
})();
