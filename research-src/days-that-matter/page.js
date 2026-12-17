/* days-that-matter page: reads ../data/days-that-matter.json and draws everything. Uses MM from tools-shared/kit.js. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var K = { fed: ["Fed decision days", "var(--dm-fed)", "Fed rate decision", "Fed"], jobs: ["Jobs report days", "var(--dm-jobs)", "Jobs report", "jobs"],
            cpi: ["Inflation report days", "var(--dm-cpi)", "Inflation report", "inflation"], any: ["All announcement days", "var(--ink-2)", "Any of the three", "announcement"],
            ord: ["Ordinary days", "var(--dm-ord)", "Ordinary", "ordinary"] };
  var TYPES = ["fed", "jobs", "cpi"], PRE = "var(--dm-pre)", DAYC = "var(--dm-day)";
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function p2(v) { return MM.pct(v, 2); }
  function yrs(a, b) { return a === b ? String(a) : a + "–" + b; }
  function differs(a, b) { return !!(a.se && b.se) && Math.abs(a.m - b.m) >= 2 * Math.sqrt(a.se * a.se + b.se * b.se); }
  function hourName(hh) { return (hh % 12 || 12) + (hh < 12 ? "am" : "pm"); }
  function refMonth(r) { var p = r.split("-"); return MON[+p[1] - 1] + " " + p[0]; }
  function row(cells, labels) {   /* table row; data-label lets phones stack each row into a card */
    var tr = h("tr");
    cells.forEach(function (c, i) { var td = h("td", { cls: c[1] ? "n" : "" }); if (typeof c[0] === "string") td.textContent = c[0]; else td.appendChild(c[0]); td.setAttribute("data-label", labels[i]); tr.appendChild(td); });
    return tr;
  }
  function heads(tb) { return Array.prototype.map.call(tb.parentNode.querySelectorAll("thead th"), function (t) { return t.textContent; }); }
  function swatch(k) { return h("span", { cls: "dm-tag" }, h("i", { style: "background:" + K[k][1] }), K[k][2]); }
  function chance(d) { return d ? "Unlikely: the gap is large" : "Possibly: the gap is small"; }
  function fill(k, w) { return "width:" + w + "%;" + (k === "ord" ? "background:transparent;box-shadow:inset 0 0 0 1.5px " + K.ord[1] : "background:" + K[k][1]); }

  function glance(D) {
    var S = D.stats, best = null;
    $("g-share").textContent = MM.pct(D.share.move, 1);
    $("g-share-say").textContent = "of the market’s up-and-down movement since " + D.from.slice(0, 4) + " came on the " + MM.num(D.anyDays, 0) + " announcement days, which are " + MM.pct(D.share.days, 1) + " of all trading days.";
    $("g-share-delta").textContent = "Movement is every day’s move added up, falls counted the same as rises. The S&P 500 index, close to close.";
    TYPES.forEach(function (k) { var r = S[k][0].size.m / S.ord[0].size.m; if (!best || r > best[1]) best = [k, r]; });
    var b = S[best[0]][0], o = S.ord[0];
    $("g-size-lab").textContent = K[best[0]][0];
    $("g-size").textContent = (best[1] >= 1 ? "+" : "−") + MM.num(Math.abs(100 * (best[1] - 1)), 0) + "%";
    $("g-size-say").textContent = "larger moves than ordinary days on average: " + p2(b.size.m) + " against " + p2(o.size.m) + ", over " + MM.num(b.size.n, 0) + " " + K[best[0]][3] + " days since " + D.from.slice(0, 4) + ". The largest gap of the three kinds" + (b.sizeDiff ? "" : ", and even it could be chance") + "." + (function () { var o2 = TYPES.filter(function (k) { return k !== best[0]; }), ch = o2.filter(function (k) { return !S[k][0].sizeDiff; }); return ch.length === o2.length ? " For " + o2.map(function (k) { return K[k][3]; }).join(" and ") + " days the gap is within chance." : ""; })();
    var n = D.next[0];
    if (n) { $("g-next").textContent = MM.day(n.d); $("g-next-say").textContent = K[n.type][2] + ", " + n.time + " New York time, from the official calendar."; }
    else { $("g-next").textContent = "Not yet set"; $("g-next-say").textContent = "The official calendars list no coming dates just now."; }
    var st = $("stamp"); st.textContent = "";
    [["Prices to ", MM.day(D.to)], ["Daily record from ", MM.day(D.from)], ["Hourly record from ", MM.day(D.hourly.from)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: size ---- */
  function size(D) {
    var S = D.stats, P = [[D.stats.ord[0].from, D.stats.ord[0].to]].concat(D.periods), sel = 0, box = $("size-rows"), rg = $("size-range");
    P.forEach(function (p, i) { var b = h("button", { type: "button", "aria-pressed": i === 0 ? "true" : "false", text: i === 0 ? "All years" : yrs(p[0], p[1]) }); b.addEventListener("click", function () { sel = i; Array.prototype.forEach.call(rg.children, function (o, j) { o.setAttribute("aria-pressed", j === i ? "true" : "false"); }); draw(); }); rg.appendChild(b); });
    function draw() {
      var o = S.ord[sel], max = 0, ks = TYPES.concat(["any", "ord"]);
      ks.forEach(function (k) { max = Math.max(max, S[k][sel].size.m); });
      box.textContent = "";
      ks.forEach(function (k) {
        var p = S[k][sel], li = h("li", { tabindex: 0 }), bar = h("span", { cls: "dm-bar" });
        bar.appendChild(h("i", { style: fill(k, (100 * p.size.m / max / 1.08).toFixed(1)) }));
        if (k !== "ord") bar.appendChild(h("s", { style: "left:" + (100 * o.size.m / max / 1.08).toFixed(1) + "%" }));
        var vd = k === "ord" ? "The baseline" : p.sizeDiff ? (p.size.m > o.size.m ? "Larger than ordinary days, beyond chance" : "Smaller than ordinary days, beyond chance") : "About the same as ordinary days; the gap can be chance";
        li.appendChild(h("span", { cls: "nm" }, h("i", { style: "background:" + K[k][1] }), K[k][0]));
        li.appendChild(h("span", { cls: "ct", text: MM.num(p.size.n, 0) + " days" }));
        li.appendChild(bar); li.appendChild(h("b", { cls: "v", text: p2(p.size.m) }));
        li.appendChild(h("span", { cls: "vd" + (p.sizeDiff ? " yes" : ""), text: vd }));
        MM.tipOn(li, function () { return MM.tipBox(K[k][0] + ", " + yrs(p.from, p.to), MM.num(p.size.n, 0) + " days. Average move " + p2(p.size.m) + " (give or take " + p2(2 * p.size.se) + ").", k === "ord" ? null : "Ordinary days: " + p2(o.size.m) + ".", "Days that moved 1% or more: " + MM.pct(p.big, 0) + "."); });
        box.appendChild(li);
      });
      var ranked = TYPES.slice().sort(function (a, b) { return S[b][sel].size.m - S[a][sel].size.m; }), top = S[ranked[0]][sel];
      var same = TYPES.filter(function (k) { return !S[k][sel].sizeDiff; }).map(function (k) { return K[k][3]; });
      $("size-read").textContent = "In " + yrs(o.from, o.to) + ", " + K[ranked[0]][3] + " days moved the most: " + p2(top.size.m) + " on average, against " + p2(o.size.m) + " on ordinary days" + (top.sizeDiff ? ", a gap larger than chance would usually give." : ", but the gap is small enough to be chance.") +
        (same.length ? " For " + (same.length === 1 ? same[0] + " days" : same.slice(0, -1).join(", ") + " and " + same[same.length - 1] + " days") + " the difference from ordinary days is within what chance could give." : " All three kinds differ from ordinary days by more than chance would usually give.");
      $("size-cap").textContent = "The S&P 500 index, previous close to close, " + yrs(o.from, o.to) + ". The upright line across each bar is the ordinary-day average. Choose a decade to see whether it has changed.";
    }
    draw();
    var tb = $("size-tbl"), L = heads(tb);
    TYPES.concat(["any", "ord"]).forEach(function (k) {
      S[k].forEach(function (p, i) { var o = S.ord[i]; tb.appendChild(row([[K[k][0]], [yrs(p.from, p.to)], [MM.num(p.size.n, 0), 1], [p2(p.size.m), 1], [p2(o.size.m), 1], [MM.pct(p.big, 0), 1], [k === "ord" ? "Baseline" : chance(p.sizeDiff)]], L)); });
    });
  }

  function dots(D) {
    var box = $("dots"), sp = D.spread[0], rowsK = TYPES, per = {};
    rowsK.forEach(function (k) { per[k] = D.dots.filter(function (d) { return d[1].split("+").indexOf(k) >= 0; }).map(function (d) { return { d: d[0], v: Math.abs(d[2]) / 100, t: d[1] }; }); });
    var CAP = 6;
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, mL = small ? 8 : 150, mR = 14, mT = small ? 26 : 8, rh = small ? 92 : 78, mB = 28, ht = mT + rh * 3 + mB + (small ? 2 * 20 : 0);
      var pw = w - mL - mR, X = function (v) { return mL + pw * Math.sqrt(Math.min(v, CAP) / CAP); };
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Each announcement day since 1994 as a dot, placed by the size of its move, with the range of ordinary days behind. The table below has the numbers." }); box.appendChild(svg);
      var pts = [];
      rowsK.forEach(function (k, r) {
        var y0 = mT + r * (rh + (small ? 20 : 0)), cy = y0 + rh / 2;
        svg.appendChild(s("rect", { x: X(sp.p10), width: X(sp.p90) - X(sp.p10), y: y0 + 6, height: rh - 12, rx: 6, "class": "dm-band" }));
        svg.appendChild(s("line", { x1: X(sp.p50), x2: X(sp.p50), y1: y0 + 6, y2: y0 + rh - 6, "class": "dm-med" }));
        var lab = s("text", { x: small ? mL : mL - 14, y: small ? y0 - 6 : cy + 4, "text-anchor": small ? "start" : "end", "class": "dm-lab" }); lab.textContent = K[k][0]; svg.appendChild(lab);
        per[k].forEach(function (p, i) {
          var j = Math.sin((i + 1) * 12.9898 + r * 78.233) * 43758.5453; j = j - Math.floor(j);
          var cx = X(p.v), cyy = cy + (j - 0.5) * (rh - 24);
          svg.appendChild(s("circle", { cx: cx.toFixed(1), cy: cyy.toFixed(1), r: small ? 2.2 : 2.8, "class": "dm-dot", style: "fill:" + K[k][1] + ";fill-opacity:.62" }));
          pts.push([cx, cyy, p, k]);
        });
        var m = per[k].reduce(function (t, p) { return t + p.v; }, 0) / per[k].length;
        svg.appendChild(s("line", { x1: X(m), x2: X(m), y1: cy - rh / 2 + 4, y2: cy + rh / 2 - 4, "class": "dm-mean" }));
      });
      var yb = ht - mB;
      (small ? [0, 1, 2, 3, 6] : [0, 0.5, 1, 2, 3, 4, 6]).forEach(function (v) {
        svg.appendChild(s("line", { x1: X(v), x2: X(v), y1: yb, y2: yb + 4, "class": "zero" }));
        var t = s("text", { x: X(v), y: ht - 8, "text-anchor": v === 0 ? "start" : v === CAP ? "end" : "middle" }); t.textContent = v === CAP ? "6% or more" : v + "%"; svg.appendChild(t);
      });
      svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: yb, y2: yb, "class": "zero" }));
      var hit = s("rect", { x: 0, y: 0, width: w, height: yb, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * w / r.width, y = (e.clientY - r.top) * ht / r.height, best = null, bd = 144;
        pts.forEach(function (p) { var d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (d < bd) { bd = d; best = p; } });
        if (!best) { MM.hideTip(); return; }
        var p = best[2], kinds = TYPES.filter(function (k) { return p.t.split("+").indexOf(k) >= 0; }).map(function (k) { return K[k][2]; }).join(" and ");
        MM.showTip(MM.tipBox(MM.day(p.d), kinds + ".", "The market moved " + p2(p.v) + ", up or down."), e.clientX, e.clientY);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at); hit.addEventListener("pointerleave", MM.hideTip);
    }
    draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); }
    function q(a, f) { var v = a.map(function (p) { return p.v; }).sort(function (x, y) { return x - y; }); return v[Math.min(v.length - 1, Math.floor(f * v.length))]; }
    var tb = $("dots-tbl"), L = heads(tb);
    rowsK.forEach(function (k) { tb.appendChild(row([[K[k][0]], [MM.num(per[k].length, 0), 1], [p2(q(per[k], 0.1)), 1], [p2(q(per[k], 0.5)), 1], [p2(q(per[k], 0.9)), 1]], L)); });
    tb.appendChild(row([[K.ord[0]], [MM.num(sp.n, 0), 1], [p2(sp.p10), 1], [p2(sp.p50), 1], [p2(sp.p90), 1]], L));
    var quiet = rowsK.map(function (k) { return [k, per[k].filter(function (p) { return p.v < sp.p50; }).length / per[k].length]; });
    $("dots-read").textContent = "A typical ordinary day moved " + p2(sp.p50) + ". " + quiet.map(function (x) { return MM.pct(100 * x[1], 0) + " of " + K[x[0]][3] + " days"; }).join(", ").replace(/, ([^,]*)$/, " and $1") + " moved less than that. Each kind of day has quiet days and a few very large ones, which pull the average up.";
  }

  /* ---- Q2: when ---- */
  function when(D) {
    var S = D.stats, o = S.ord[0], max = 0, box = $("when-rows");
    MM.key($("when-key"), [[PRE, "Before the bell: previous close to the open"], [DAYC, "Trading day: open to close"], ["var(--ink)", "Upright line: ordinary days"]]);
    TYPES.concat(["ord"]).forEach(function (k) { max = Math.max(max, S[k][0].on.m, S[k][0].dy.m); });
    TYPES.concat(["ord"]).forEach(function (k) {
      var p = S[k][0], li = h("li", { tabindex: 0 }), two = h("span", { cls: "dm-two" });
      [["on", PRE], ["dy", DAYC]].forEach(function (c) {
        var bar = h("span", { cls: "dm-bar" }); bar.appendChild(h("i", { style: "width:" + (100 * p[c[0]].m / max / 1.05).toFixed(1) + "%;background:" + c[1] }));
        if (k !== "ord") bar.appendChild(h("s", { style: "left:" + (100 * o[c[0]].m / max / 1.05).toFixed(1) + "%" }));
        two.appendChild(h("span", null, bar, h("b", { text: p2(p[c[0]].m) })));
      });
      li.appendChild(h("span", { cls: "nm" }, h("i", { style: "background:" + K[k][1] }), K[k][0]));
      li.appendChild(h("span", { cls: "ct", text: MM.num(p.on.n, 0) + " days" }));
      li.appendChild(two);
      li.appendChild(h("span", { cls: "vd", text: k === "ord" ? "The baseline" : "Before the bell " + (p.onDiff ? (p.on.m > o.on.m ? "larger" : "smaller") + " than ordinary, beyond chance" : "about ordinary") + "; trading day " + (p.dyDiff ? (p.dy.m > o.dy.m ? "larger" : "smaller") + ", beyond chance" : "about ordinary") + "." }));
      MM.tipOn(li, function () { return MM.tipBox(K[k][0] + ", " + yrs(p.from, p.to), "Before the bell: " + p2(p.on.m) + (k === "ord" ? "" : " (ordinary " + p2(o.on.m) + ")"), "Trading day: " + p2(p.dy.m) + (k === "ord" ? "" : " (ordinary " + p2(o.dy.m) + ")"), MM.num(p.size.n, 0) + " days."); });
      box.appendChild(li);
    });
    var j = S.jobs[0], c = S.cpi[0], f = S.fed[0];
    $("when-left").textContent = "Day counts here leave out " + D.noSplit.length + " days on which Yahoo’s record of SPY has no usable opening price (it is only a copy of the close); those days still count everywhere else on the page.";
    $("when-read").textContent = "On jobs days the move before the bell averaged " + p2(j.on.m) + " and on inflation days " + p2(c.on.m) + ", against " + p2(o.on.m) + " on ordinary days: " + (j.onDiff && c.onDiff ? "both larger than chance would usually give, which fits reports that come out at 8:30am." : j.onDiff || c.onDiff ? "only the " + (j.onDiff ? "jobs" : "inflation") + " gap is larger than chance would usually give." : "gaps small enough to be chance.") +
      " On Fed days the trading-day move averaged " + p2(f.dy.m) + " against " + p2(o.dy.m) + (f.dyDiff ? ", a gap beyond chance." : ", a gap small enough to be chance.");
    var tb = $("when-tbl"), L = heads(tb);
    TYPES.concat(["ord"]).forEach(function (k) { S[k].forEach(function (p, i) { tb.appendChild(row([[K[k][0] + ", " + yrs(p.from, p.to)], [MM.num(p.on.n, 0), 1], [p2(p.on.m), 1], [p2(S.ord[i].on.m), 1], [p2(p.dy.m), 1], [p2(S.ord[i].dy.m), 1]], L)); }); });
  }

  function hours(D) {
    var H = D.hourly, P = H.profile, ks = TYPES.concat(["ord"]), x = H.hours.map(function (hh) { return hourName(hh); });
    function val(k, i) { var v = P[k].hours[i].m; return v == null ? 0 : v; }
    var ser = ks.map(function (k) { return { name: K[k][0].replace(" days", ""), color: K[k][1], v: H.hours.map(function (_, i) { return val(k, i); }) }; });
    var hb = $("hours");
    MM.line(hb, { x: x, series: ser, zero: 0, pad: 0, mR: 20, fmt: function (v, axis) { return v.toFixed(axis ? 1 : 2) + "%"; },
      xTick: function (lab, i) { return H.hours[i] % 3 === 0 ? lab : null; }, tipTitle: function (lab, i) { return lab + " to " + hourName((H.hours[i] + 1) % 24) + ", New York time"; },
      aria: "Average size of the move in each hour of the day for S&P 500 futures, on Fed days, jobs days, inflation days and ordinary days. The table below has the numbers." });
    /* the shared chart labels each line's last point; here the last point is just the 4pm hour, so drop those labels */
    var orig = hb._mmDraw; hb._mmDraw = function () {
      orig(); Array.prototype.forEach.call(hb.querySelectorAll("text.end"), function (t) { t.remove(); });
      /* mark the report hour and the Fed hour; positions follow kit.js line(): mL 52, mR 14 on phones else ours, top 12 */
      var svg = hb.querySelector("svg"); if (!svg) return;
      var w = +svg.getAttribute("width"), ht = +svg.getAttribute("height"), mL = 52, mR = w < 560 ? 14 : 20, pw = w - mL - mR, n = H.hours.length;
      (w < 560 ? [[8, "8:30 reports"], [14, "2pm Fed"]] : [[8, "8am hour: reports at 8:30"], [14, "2pm hour: Fed"]]).forEach(function (m) {
        var i = H.hours.indexOf(m[0]); if (i < 0) return;
        var x0 = mL + pw * i / (n - 1);
        svg.insertBefore(s("line", { x1: x0, x2: x0, y1: 12, y2: ht - 26, "class": "dm-hmark" }), svg.firstChild);
        var end = w < 560 || x0 > w - 150, t = s("text", { x: end ? x0 - 4 : x0 + 4, y: 24, "text-anchor": end ? "end" : "start", "class": "dm-hlab" }); t.textContent = m[1]; svg.appendChild(t);
      });
    }; hb._mmDraw();
    MM.key($("hours-key"), ks.map(function (k) { return [K[k][1], K[k][0].replace(" days", "") + " (" + P[k].days + " days)", 1]; }));
    $("hours-cap").textContent = "S&P 500 futures, which trade almost around the clock, " + MM.day(H.from) + " to " + MM.day(H.to) + ". Each line is the average size of the move inside each hour, up or down, from 6pm the evening before to 5pm. Hourly prices only reach back this far, and each kind has only a couple of dozen days, so single hours are rough.";
    var i8 = H.hours.indexOf(8), i14 = H.hours.indexOf(14), o8 = P.ord.hours[i8], o14 = P.ord.hours[i14];
    function cmp(k, i, oh) { var e = P[k].hours[i]; return p2(e.m) + " on " + K[k][3] + " days against " + p2(oh.m) + " on ordinary days" + (differs(e, oh) ? "" : " (a gap that could be chance)"); }
    $("hours-read").textContent = "In the 8am hour, when the reports come out at 8:30, the futures moved " + cmp("jobs", i8, o8) + ", and " + cmp("cpi", i8, o8) + ". In the 2pm hour, when the Fed announces, they moved " + cmp("fed", i14, o14) + ".";
    var tb = $("hours-tbl"), L = heads(tb);
    H.hours.forEach(function (hh, i) { tb.appendChild(row([[hourName(hh) + " to " + hourName((hh + 1) % 24)]].concat(ks.map(function (k) { var v = P[k].hours[i]; return [v.m == null ? "–" : p2(v.m), 1]; })), L)); });
    $("m-hours").textContent = "The hourly chart covers only " + MM.day(H.from) + " to " + MM.day(H.to) + ": Yahoo serves about two years of hourly futures prices, and the record grows by a day after each trading day. An hour in which the futures switch from one contract to the next is left out.";
  }

  /* ---- Q3: Fed-day drift ---- */
  function drift(D) {
    var R = D.drift, box = $("drift-rows"), max = 0;
    R.forEach(function (r) { max = Math.max(max, Math.abs(r.fed.m), Math.abs(r.ord.m)); });
    R.forEach(function (r) {
      [["fed", r.fed], ["ord", r.ord]].forEach(function (q) {
        var li = h("li", { tabindex: 0 }), bar = h("span", { cls: "dm-bar" });
        bar.appendChild(h("i", { style: fill(q[0], (100 * Math.abs(q[1].m) / max / 1.08).toFixed(1)) }));
        li.appendChild(h("span", { cls: "nm" }, h("i", { style: "background:" + K[q[0]][1] }), K[q[0]][0] + ", " + yrs(r.from, r.to)));
        li.appendChild(h("span", { cls: "ct", text: MM.num(q[1].n, 0) + " days" }));
        li.appendChild(bar); li.appendChild(h("b", { cls: "v", text: MM.signed(q[1].m, 2) }));
        li.appendChild(h("span", { cls: "vd" + (q[0] === "fed" && r.diff ? " yes" : ""), text: q[0] === "fed" ? (r.diff ? "Higher than ordinary days, beyond chance" : "The gap from ordinary days can be chance") : "The baseline" }));
        MM.tipOn(li, function () { return MM.tipBox(K[q[0]][0] + ", " + yrs(r.from, r.to), "Average move " + MM.signed(q[1].m, 2) + ", give or take " + p2(2 * q[1].se) + ".", MM.num(q[1].n, 0) + " days."); });
        box.appendChild(li);
      });
    });
    var a = R[0], b = R[1];
    $("drift-read").textContent = "In " + yrs(a.from, a.to) + ", the period of the published study, Fed days averaged " + MM.signed(a.fed.m, 2) + " against " + MM.signed(a.ord.m, 2) + " on ordinary days" + (a.diff ? ", a gap larger than chance would usually give. " : ", a gap that could be chance. ") +
      "In " + yrs(b.from, b.to) + " they averaged " + MM.signed(b.fed.m, 2) + " against " + MM.signed(b.ord.m, 2) + (b.diff ? ", still a gap beyond chance." : ", a gap small enough to be chance.");
    var F = D.hourly.fed, i14 = D.hourly.hours.indexOf(14), o14 = D.hourly.profile.ord.hours[i14];
    $("drift-hour").textContent = "The hourly record (" + F.pre.n + " Fed days since " + MM.month(D.hourly.from) + ") can measure up to 2pm: from 6pm the evening before to 2pm, futures moved " + MM.signed(F.pre.m, 2) + " on average on Fed days, against " + MM.signed(F.ordPre.m, 2) + " over the same hours of ordinary days" + (differs(F.pre, F.ordPre) ? ", a gap beyond chance." : "; with so few days, that gap could easily be chance.") +
      " In the 2pm hour itself the move averaged " + p2(F.absAnn.m) + " in size, against " + p2(o14.m) + " in that hour on ordinary days.";
    var tb = $("drift-tbl"), L = heads(tb);
    R.forEach(function (r) { tb.appendChild(row([[yrs(r.from, r.to)], [MM.num(r.fed.n, 0), 1], [MM.signed(r.fed.m, 2), 1], [MM.signed(r.ord.m, 2), 1], [chance(r.diff)]], L)); });
  }

  /* ---- Q4: years ---- */
  function years(D) {
    var Y = D.years, box = $("years-chart");
    $("years-lede").textContent = "Of the " + MM.num(D.days, 0) + " trading days since " + D.from.slice(0, 4) + ", " + MM.num(D.anyDays, 0) + " (" + MM.pct(D.share.days, 1) + ") carried at least one of these announcements. If they were like other days, they would carry about the same share of the year’s up-and-down movement. Here is what they carried.";
    MM.key($("years-key"), [["var(--ink-2)", "Announcement days’ share of the movement"], ["var(--ink)", "Their share of the trading days", 1]]);
    function draw() {
      var w = Math.max(300, box.clientWidth), ht = w < 560 ? 230 : 270, mL = 44, mR = 6, mT = 10, mB = 24, pw = w - mL - mR, ph = ht - mT - mB, hi = 0;
      Y.forEach(function (y) { hi = Math.max(hi, y.move, 100 * y.ev / y.days); });
      var T = MM.ticks(0, hi, 5); if (T[T.length - 1] < hi) T.push(T[T.length - 1] + (T[1] - T[0])); hi = T[T.length - 1];
      var Yp = function (v) { return mT + ph * (hi - v) / hi; }, bw = pw / Y.length;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "For each year, the share of the market's total movement that came on announcement days, against their share of trading days. The table below has the numbers." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Yp(v), y2: Yp(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Yp(v) + 4, "text-anchor": "end" }); t.textContent = v + "%"; svg.appendChild(t); });
      Y.forEach(function (y, k) {
        var x0 = mL + bw * k, cw = Math.max(2, bw * 0.62), ds = 100 * y.ev / y.days;
        svg.appendChild(s("rect", { x: (x0 + bw * 0.19).toFixed(1), width: cw.toFixed(1), y: Yp(y.move).toFixed(1), height: Math.max(0.8, Yp(0) - Yp(y.move)).toFixed(1), "class": "dm-ybar", rx: 1 }));
        svg.appendChild(s("line", { x1: (x0 + bw * 0.08).toFixed(1), x2: (x0 + bw * 0.92).toFixed(1), y1: Yp(ds).toFixed(1), y2: Yp(ds).toFixed(1), "class": "dm-ytick" }));
        var hit = s("rect", { x: x0, width: bw, y: mT, height: ph, fill: "transparent", tabindex: 0, role: "img", "aria-label": y.y + ": " + MM.pct(y.move, 1) + " of the movement on " + y.ev + " of " + y.days + " days" });
        MM.tipOn(hit, function () { return MM.tipBox(y.y + (y.part ? " so far" : ""), y.ev + " announcement days of " + y.days + " (" + MM.pct(ds, 1) + ").", "They carried " + MM.pct(y.move, 1) + " of the year’s movement.", "The year’s change: " + MM.signed(y.net, 1) + "; on announcement days " + MM.signed(y.netEv, 1) + ", on all other days " + MM.signed(y.netRest, 1) + "."); });
        svg.appendChild(hit);
        if (y.y % 5 === 0) { var t = s("text", { x: x0 + bw / 2, y: ht - 6, "text-anchor": "middle" }); t.textContent = y.y; svg.appendChild(t); }
      });
    }
    draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); }
    var full = Y.filter(function (y) { return !y.part; }), more = full.filter(function (y) { return y.move > 100 * y.ev / y.days; }).length;
    var hiY = full.slice().sort(function (a, b) { return b.move - a.move; })[0];
    $("years-read").textContent = "In " + more + " of " + full.length + " full years, announcement days carried more of the movement than their share of the days. Over the whole record they carried " + MM.pct(D.share.move, 1) + " of it on " + MM.pct(D.share.days, 1) + " of the days, a small edge of " + MM.num(D.share.move - D.share.days, 1) + " percentage points. The highest year was " + hiY.y + ", at " + MM.pct(hiY.move, 1) + ".";
    var ev = 1, rest = 1, negEv = 0;
    Y.forEach(function (y) { ev *= 1 + y.netEv / 100; rest *= 1 + y.netRest / 100; if (!y.part && y.netEv < 0) negEv++; });
    $("net-read").textContent = "The net change is another matter. Added up since " + Y[0].y + ", the announcement days came to " + MM.signed(100 * (ev - 1), 0) + " and all other days, which are far more numerous, to " + MM.signed(100 * (rest - 1), 0) + ". Day for day, announcement days averaged " + MM.signed(D.stats.any[0].net.m, 2) + " against " + MM.signed(D.stats.ord[0].net.m, 2) + " for ordinary days" + (D.stats.any[0].netDiff ? ", a gap beyond chance" : ", a gap small enough to be chance") + ". Announcement days lost ground in " + negEv + " of " + full.length + " full years. This is a record, not a way to trade: it leaves out costs and says nothing about the next announcement.";
    var tb = $("years-tbl"), L = heads(tb);
    Y.slice().reverse().forEach(function (y) { tb.appendChild(row([[y.y + (y.part ? " so far" : "")], [y.ev + " of " + y.days, 1], [MM.pct(y.move, 1), 1], [MM.signed(y.net, 1), 1], [MM.signed(y.netEv, 1), 1], [MM.signed(y.netRest, 1), 1]], L)); });
  }

  /* ---- Q5: the record days ---- */
  function top(D) {
    var tb = $("top-tbl"), L = heads(tb), cnt = { fed: 0, jobs: 0, cpi: 0 };
    D.top.forEach(function (t) {
      var cell = h("span");
      t.events.forEach(function (e) {
        cnt[e.type]++;
        var lab = K[e.type][2] + (e.ref ? " (" + refMonth(e.ref) + ")" : "") + (e.released !== t.d ? ", released " + MM.dayShort(e.released) + " while the market was shut" : "");
        var tag = h("span", { cls: "dm-tag" }, h("i", { style: "background:" + K[e.type][1] }));
        tag.appendChild(e.url ? h("a", { href: e.url, target: "_blank", rel: "noopener", text: lab }) : document.createTextNode(lab));
        cell.appendChild(tag);
      });
      tb.appendChild(row([[MM.day(t.d)], [cell], [MM.signed(t.cc, 2), 1]], L));
    });
    var c = D.counts;
    $("top-read").textContent = "Of these " + D.top.length + ": " + cnt.jobs + " jobs days, " + cnt.cpi + " inflation days and " + cnt.fed + " Fed days (a day with two announcements counts for both). Across all announcement days the mix is " + c.jobs + " jobs, " + c.cpi + " inflation and " + c.fed + " Fed." + (function () { var by = {}; D.top.forEach(function (t) { var y = t.d.slice(0, 4); by[y] = (by[y] || 0) + 1; }); var ys = Object.keys(by).filter(function (y) { return by[y] > 1; }).sort(); return ys.length ? " Years with more than one of them: " + ys.map(function (y) { return y + " (" + by[y] + ")"; }).join(", ") + "." : ""; })();
    var ot = $("over-tbl"), OL = heads(ot);
    if (!D.overlaps.length) ot.appendChild(row([["None so far"], ["0", 1], ["", 1]], OL));
    D.overlaps.forEach(function (o) { ot.appendChild(row([[o.types.split("+").map(function (k) { return K[k][2]; }).map(function (x, i) { return i ? x.toLowerCase() : x; }).join(" and ")], [String(o.n), 1], [MM.day(o.last), 1]], OL)); });
  }

  /* ---- Q6: coming dates ---- */
  function next(D) {
    var tb = $("next-tbl"), L = heads(tb);
    D.next.slice(0, 14).forEach(function (n) { tb.appendChild(row([[MM.day(n.d)], [swatch(n.type)], [n.time]], L)); });
    $("next-cap").textContent = D.next.length ? "The next " + Math.min(14, D.next.length) + " dates published by the Fed and the BLS, as read on " + MM.day(D.read_on || D.generated_at.slice(0, 10)) + " (New York date)" + "." : "The official calendars list no coming dates just now.";
  }

  function method(D) {
    var sh = D.shifted.filter(function (x) { return x[1] !== "fedx"; });
    $("m-shift").textContent = sh.length + " reports came out on a day the stock market was shut (" + sh.filter(function (x) { return x[1] === "jobs"; }).length + " jobs reports and " + sh.filter(function (x) { return x[1] === "cpi"; }).length + " inflation reports, mostly on Good Friday). Each counts on the next trading day, the first chance prices had to react.";
    $("m-split").textContent = "On " + D.noSplit.length + " days Yahoo’s record of SPY gives an opening price that is only a copy of the close, although prices moved during the day. For those days the whole day’s move is used, but the split into before the bell and trading day is left out.";
    var S = D.stats, nComp = (TYPES.length + 1) * S.ord.length * 4 + D.drift.length, minN = Infinity, minK = "";
    TYPES.forEach(function (k) { S[k].slice(1).forEach(function (p) { if (p.size.n < minN) { minN = p.size.n; minK = K[k][3]; } }); });
    $("m-groups").textContent = "Years are grouped into decades; the latest group runs to today. The smallest group is " + minN + " " + minK + " days, so a decade’s figures wobble more than the all-years figures.";
    $("m-many").textContent = "The page tests about " + nComp + " gaps against ordinary days. With that many, one or two can pass the two-standard-error rule by luck alone.";
    $("m-fedx").textContent = D.counts.fedx + " unscheduled Fed announcements since " + D.from.slice(0, 4) + ", such as the emergency rate cuts of 2001, 2008 and March 2020, were on no calendar. Those days are left out of both groups. Other unplanned Fed news, such as speeches or announcements not listed on the Fed’s meeting calendars, stays in the ordinary days.";
    var src = D.eventSources, word = function (k) { return src[k] === "live" ? "read from the official page" : src[k]; };
    $("m-src").textContent = "On the latest run, Fed dates were " + word("fed") + ", jobs dates " + word("jobs") + " and inflation dates " + word("cpi") + ". If a page cannot be read, the last dates read are kept, and failing that a copy kept with the page’s code.";
  }

  MM.load("../data/days-that-matter.json", [glance, size, dots, when, hours, drift, years, top, next, method]);
})();
