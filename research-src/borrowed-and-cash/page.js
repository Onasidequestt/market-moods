/* borrowed-and-cash page: reads ../data/borrowed-and-cash.json and draws everything. Uses MM from tools-shared/kit.js.
   Colors, one meaning each: pink = margin debt (borrowed), gray = the stock market's value, amber = customers' cash at
   brokers, green = all money market funds, blue = retail money funds, purple = all other money fund assets. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var C = { debt: "var(--c-hedge)", mkt: "var(--c-rest)", cash: "var(--c-pens)", mmf: "var(--c-funds)", retail: "var(--c-small)", inst: "var(--c-foreign)" };

  /* billions -> "$398 billion" / "$1.36 trillion" (short: "$398B" / "$1.36T") */
  function money(v, short, dec) {
    var a = Math.abs(v);
    if (a >= 1000) return "$" + MM.num(a / 1000, dec == null ? 2 : dec) + (short ? "T" : " trillion");
    return "$" + MM.num(a, a < 10 ? 1 : 0) + (short ? "B" : " billion");
  }
  function axisMoney(v) { return v === 0 ? "$0" : v >= 1000 ? "$" + +(v / 1000).toFixed(2) + "T" : "$" + MM.num(v, 0) + "B"; }
  function per(x) { return MM.num(x * 100, 0) + " cents"; }
  /* the last month with a market value (and so a ratio); the newest FINRA month can lack one if SPY failed */
  function lastR(D) { var r = D.m.ratio, k = r.length - 1; while (k >= 0 && r[k] == null) k--; return k; }
  /* low, high, average and count of ratio months from index a to b */
  function stats(r, a, b) { var lo = -1, hi = -1, sum = 0, n = 0; for (var i = a; i <= b; i++) { if (r[i] == null) continue; if (lo < 0 || r[i] < r[lo]) lo = i; if (hi < 0 || r[i] > r[hi]) hi = i; sum += r[i]; n++; } return { lo: lo, hi: hi, avg: sum / n, n: n }; }
  function mon(m) { return MM.month(m + "-01"); }
  function qName(q) { return ["the first", "the second", "the third", "the fourth"][+q.slice(-1) - 1] + " quarter of " + q.slice(0, 4); }
  function qEnd(q) { return ["Mar", "Jun", "Sep", "Dec"][+q.slice(-1) - 1] + " " + q.slice(0, 4); }
  function qMonth(q) { var n = +q.slice(-1) * 3; return q.slice(0, 4) + "-" + (n < 10 ? "0" : "") + n; }
  function yearTick(M) { return function (lab, i) { var y = +lab.slice(0, 4); return lab.slice(5, 7) === "01" && y % 5 === 0 ? String(y) : null; }; }
  function qTick(lab) { var y = +lab.slice(0, 4); return lab.slice(5) === "Q1" && y % 5 === 0 ? String(y) : null; }
  function argMax(a) { var k = -1; a.forEach(function (v, i) { if (v != null && (k < 0 || v > a[k])) k = i; }); return k; }
  function argMin(a) { var k = -1; a.forEach(function (v, i) { if (v != null && (k < 0 || v < a[k])) k = i; }); return k; }
  function yoy(a, i) { return i < 12 || a[i] == null || !a[i - 12] ? null : 100 * (a[i] / a[i - 12] - 1); }
  /* FRED series are stored by month ({"YYYY-MM": value}); always look up by date, never by position */
  function fredAt(F, m) { var v = F.v[m]; return v == null ? null : v; }
  function cpiLast(D) { return Object.keys(D.src.fred.cpi.v).sort().pop(); }
  function cpiAt(D, m) { var v = fredAt(D.src.fred.cpi, m); return v == null ? D.src.fred.cpi.v[cpiLast(D)] : v; }
  /* table rows; each cell carries its column name so the phone layout can stack a row into a card */
  function rows(tb, list) {
    var heads = [].map.call(tb.parentNode.querySelectorAll("thead th"), function (th) { return th.textContent; });
    tb.textContent = "";
    list.forEach(function (r) { tb.appendChild(h.apply(null, ["tr", null].concat(r.map(function (c, j) { return h("td", { cls: j ? "n" : "", "data-l": heads[j] || "", text: c }); })))); });
  }
  function pick(el, opts, cur, fn) {
    el.textContent = "";
    opts.forEach(function (p) {
      var b = h("button", { type: "button", "aria-pressed": p[0] === cur ? "true" : "false" }, p[1]);
      b.addEventListener("click", function () { pick(el, opts, p[0], fn); fn(p[0]); });
      el.appendChild(b);
    });
  }
  /* a dashed vertical line with a label at point i of an MM.line chart; redrawn whenever the chart redraws */
  function mark(box, o, i, label) {
    var base = box._mmDraw;
    function add() {
      var svg = box.querySelector("svg"); if (!svg) return;
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 260 : (o.height || 330), mL = o.mL || 52, mR = small ? 14 : (o.mR || 170), pw = w - mL - mR, x = mL + pw * i / (o.x.length - 1);
      svg.insertBefore(MM.s("line", { x1: x, x2: x, y1: 12, y2: ht - 26, "class": "bc-brk" }), svg.firstChild.nextSibling);
      var t = MM.s("text", { x: x + 5, y: 24, "class": "bc-brk-t" }); t.textContent = label; svg.appendChild(t);
    }
    box._mmDraw = function () { base(); add(); };
    add();
  }

  /* the y scale MM.line uses (same rules as kit.js), so marks can be drawn on top of a chart */
  function scaleOf(box, o) {
    var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 260 : (o.height || 330), mL = o.mL || 52, mR = small ? 14 : (o.mR || 170), pw = w - mL - mR, ph = ht - 38;
    var lo = Infinity, hi = -Infinity; o.series.forEach(function (q) { q.v.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; }); });
    if (o.pad != null) { lo = Math.min(lo, o.pad); hi = Math.max(hi, o.pad); }
    var T = MM.ticks(lo, hi, small ? 4 : 6), st = T.length > 1 ? T[1] - T[0] : 1; if (T[0] > lo) T.unshift(+(T[0] - st).toFixed(6)); if (T[T.length - 1] < hi) T.push(+(T[T.length - 1] + st).toFixed(6));
    lo = T[0]; hi = T[T.length - 1];
    return { X: function (i) { return mL + pw * i / (o.x.length - 1); }, Y: function (v) { return 12 + ph * (hi - v) / (hi - lo); } };
  }
  /* dots on series 0: filled where kind(i) === 1, hollow where kind(i) === 2 */
  function dots(box, o, kind) {
    var base = box._mmDraw;
    function add() {
      var svg = box.querySelector("svg"); if (!svg) return; var S = scaleOf(box, o), v = o.series[0].v;
      v.forEach(function (x, i) { var k = kind(i); if (k) svg.appendChild(MM.s("circle", { cx: S.X(i), cy: S.Y(x), r: k === 1 ? 2.8 : 3.4, "class": k === 1 ? "bc-dot" : "bc-est", style: k === 1 ? "fill:" + o.series[0].color : "stroke:" + o.series[0].color })); });
    }
    box._mmDraw = function () { base(); add(); };
    add();
  }

  /* ---- at a glance ---- */
  function glance(D) {
    var F = D.src.finra, M = D.m.months, L = M.length - 1, Z = D.src.z1, zq = Z.q.length - 1;
    var r = D.m.ratio, RL = lastR(D), b0 = Math.max(0, M.indexOf("2010-02")), S = stats(r, b0, RL);
    $("g-m").textContent = MM.pct(r[RL], 2);
    $("g-m-say").textContent = "is the size of margin debt next to the value of U.S. stocks at the end of " + mon(M[RL]) + ": customers owed their brokers " + money(F.debit[RL]) + ", and U.S. stocks were worth about " + money(D.m.mkt[RL], false, 1) + (D.m.exact[RL] ? "." : ", an estimate between the Fed’s quarterly counts.") + (RL < L ? " The market’s value for " + mon(M[L]) + " is not in yet." : "");
    $("g-m-delta").textContent = "Since " + mon(M[b0]) + ", under FINRA’s current rule, it has ranged from " + MM.pct(r[S.lo], 2) + " (" + mon(M[S.lo]) + ") to " + MM.pct(r[S.hi], 2) + " (" + mon(M[S.hi]) + ").";
    $("g-f").textContent = money(Z.mmf[zq], true);
    $("g-f-say").textContent = "in money market funds at the end of " + qEnd(Z.q[zq]) + ", equal to " + MM.pct(100 * Z.mmf[zq] / Z.mkt[zq], 1) + " of the value of U.S. stocks." + (fredAt(D.src.fred.retail, qMonth(Z.q[zq])) != null ? " Retail funds, those sold to individuals, held " + money(fredAt(D.src.fred.retail, qMonth(Z.q[zq])), true) + " of it." : "");
    var cash = F.credCash[L] + (F.credMargin[L] || 0);
    $("g-c").textContent = money(cash, true);
    $("g-c-say").textContent = "of customers’ own cash sat in brokerage accounts at the end of " + mon(M[L]) + ". Separately, customers owed " + money(F.debit[L], true) + " in margin debt. These are two totals; the customers holding the cash are not necessarily the ones who borrowed.";
    var st = $("stamp"); st.textContent = "";
    [["Margin figures to ", mon(M[L])], ["Fund and market totals to ", Z.q[zq]], ["FINRA publishes about three weeks after month end", ""]].forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
  }

  /* ---- Q1: margin debt against the market, then in dollars ---- */
  function borrowed(D) {
    var F = D.src.finra, M = D.m.months, n = M.length, L = n - 1, r = D.m.ratio, brk = M.indexOf("2010-02");
    var ok = r.map(function (v, i) { return v != null; }), first = ok.indexOf(true), RL = lastR(D);
    var X = M.slice(first, RL + 1), R = r.slice(first, RL + 1);
    var o = { x: X, series: [{ name: "Margin debt", color: C.debt, v: R }], pad: 0, mR: 150,
      fmt: function (v, axis) { return MM.pct(v, axis ? 1 : 2); }, xTick: yearTick(X), tipTitle: function (lab, i) { return mon(lab) + (D.m.exact[first + i] ? "" : " (market value estimated)"); },
      aria: "Margin debt as a share of the value of U.S. stocks, monthly since 1997. A table below has the numbers." };
    MM.line($("ratio"), o);
    if (brk - first > 0) mark($("ratio"), o, brk - first, "2010: new collection rule");
    var lastExact = D.m.exact.lastIndexOf(1);
    dots($("ratio"), o, function (i) { var j = first + i; return D.m.exact[j] ? 1 : j > lastExact ? 2 : 0; });
    var key = [[C.debt, "Margin debt, share of the market", 1], [C.debt, "Dot: a month the Fed counted the market’s value (quarter end); the line between dots uses estimates", 0]];
    if (lastExact < RL) key.push([C.debt, "Open circle: estimated, after the latest Fed count", 0]);
    MM.key($("ratio-key"), key);
    [].forEach.call($("ratio-key").querySelectorAll("li i"), function (el, k) { if (k === 1) el.className = "bc-k-dot"; if (k === 2) { el.className = "bc-k-est"; el.style.cssText = "border-color:" + C.debt; } });
    var b0 = Math.max(first, brk), S = stats(r, b0, RL), O = stats(r, first, b0 - 1), above = 0;
    for (var t = b0; t <= RL; t++) if (r[t] != null && r[t] > r[RL]) above++;
    $("ratio-read").textContent = "At the end of " + mon(M[RL]) + " margin debt was " + MM.pct(r[RL], 2) + " of the stock market’s value. Since " + mon(M[b0]) + ", under FINRA’s current rule, the average is " + MM.pct(S.avg, 2) + "; the highest was " + MM.pct(r[S.hi], 2) + " in " + mon(M[S.hi]) + " and the lowest " + MM.pct(r[S.lo], 2) + " in " + mon(M[S.lo]) + ". The share was higher than in " + mon(M[RL]) + " in " + above + " of those " + S.n + " months." + (O.n ? " In the longer record from " + mon(M[first]) + " to " + mon(M[b0 - 1]) + ", collected under older rules, it ranged from " + MM.pct(r[O.lo], 2) + " to " + MM.pct(r[O.hi], 2) + "." : "");
    var P = D.proxy, hz = Object.keys(P.err).map(Number).sort(function (a, b) { return a - b; });
    var errTxt = hz.map(function (k) { var e = P.err[k]; return "moved " + k + " months ahead and checked against the Fed’s count then, it was off by " + MM.pct(e[0], 1) + " on average over " + e[2] + " tries, and by at most " + MM.pct(e[1], 1); }).join("; ");
    $("ratio-how").textContent = "The Federal Reserve counts the value of all U.S. publicly traded stocks once a quarter. For months without a count (at most " + P.reach + " in a row in this data), this page moves the last count by the change in the price of an S&P 500 index fund. The Fed’s counts only allow checking that estimate at whole quarters: " + errTxt + ". Shorter stretches cannot be checked directly, so treat estimated months as a rough measure.";
    var tb = [];
    M.forEach(function (m, i) { if (r[i] != null && (m.slice(5) === "12" || i === L)) tb.unshift([mon(m), money(F.debit[i], true), "$" + MM.num(D.m.mkt[i] / 1000, 1) + "T" + (D.m.exact[i] ? "" : " (est.)"), MM.pct(r[i], 2)]); });
    rows($("ratio-tbl"), tb);

    /* dollars, as reported or in today's dollars */
    var last = cpiLast(D);
    function draw(k) {
      var v = F.debit.map(function (x, i) { return k === "real" ? x * cpiAt(D, last) / cpiAt(D, M[i]) : x; });
      var od = { x: M, series: [{ name: "Margin debt", color: C.debt, v: v }], pad: 0, mR: 150, fmt: function (x, axis) { return axis ? axisMoney(x) : money(x, true, 2); }, xTick: yearTick(M), tipTitle: function (lab) { return mon(lab); },
        aria: "Margin debt in dollars, monthly since 1997" + (k === "real" ? ", adjusted for inflation" : "") + ". A table below has the numbers." };
      MM.line($("usd"), od);
      if (brk > 0) mark($("usd"), od, brk, "2010: new collection rule");
      var hi2 = argMax(v), g = v[L] / v[0], RL = lastR(D), mg = (D.m.mkt[RL] / D.m.mkt[0]) * (k === "real" ? cpiAt(D, M[0]) / cpiAt(D, M[L]) : 1);
      $("usd-read").textContent = (k === "real" ? "In " + mon(last) + " dollars, removing the rise in consumer prices, " : "In dollars as reported, ") + "margin debt went from " + money(v[0]) + " in " + mon(M[0]) + " to " + money(v[L]) + " in " + mon(M[L]) + ", " + MM.num(g, 1) + " times as much. " + (hi2 === L ? "That is the highest in this series, which starts in 1997. " : "The highest in this series, which starts in 1997, was " + money(v[hi2]) + " in " + mon(M[hi2]) + ". ") + "Measured the same way" + (k === "real" ? ", also adjusted for inflation" : "") + ", the value of U.S. stocks grew " + MM.num(mg, 1) + " times to " + mon(M[RL]) + ", so the share in the first chart went only from " + MM.pct(D.m.ratio[0], 2) + " to " + MM.pct(D.m.ratio[RL], 2) + ". A high in dollars is not by itself a high share of the market." + (k === "real" && D.src.fred.cpi.filled.length ? " The consumer price index has no reading for " + D.src.fred.cpi.filled.map(mon).join(", ") + "; the month before is used." : "");
    }
    pick($("usd-pick"), [["nom", "Dollars as reported"], ["real", "Adjusted for inflation"]], "nom", draw); draw("nom");
  }

  /* ---- Q2: twelve-month change, margin debt next to the market ---- */
  function growth(D) {
    var F = D.src.finra, M = D.m.months, L = M.length - 1, a = [], b = [], X = [];
    M.forEach(function (m, i) { var x = yoy(F.debit, i), y = yoy(D.m.mkt, i); if (x != null && y != null) { a.push(x); b.push(y); X.push(m); } });
    MM.line($("yoy"), { x: X, series: [{ name: "Margin debt", color: C.debt, v: a }, { name: "Stock market value", color: C.mkt, v: b }], zero: 0, pad: 0, mR: 190,
      fmt: function (v, axis) { return axis ? (v > 0 ? "+" : v < 0 ? "−" : "") + MM.num(v, 0) + "%" : MM.signed(v, 1); }, xTick: yearTick(X), tipTitle: function (lab) { return "12 months to " + mon(lab); },
      aria: "Twelve-month percent change in margin debt and in the value of U.S. stocks, monthly. A table below has the numbers." });
    var same = 0, faster = 0, up = 0; a.forEach(function (v, i) { if (v * b[i] > 0) same++; if (b[i] > 0) { up++; if (v > b[i]) faster++; } });
    var k = a.length - 1;
    $("yoy-read").textContent = "In the 12 months to " + mon(X[k]) + ", margin debt changed by " + MM.signed(a[k], 1) + " and the value of U.S. stocks by " + MM.signed(b[k], 1) + ". Over the " + a.length + " twelve-month periods shown, the two moved in the same direction in " + same + " (" + MM.pct(100 * same / a.length, 0) + "). In the " + up + " periods when the market rose, margin debt grew faster than the market in " + faster + ". Rising prices make the same shares worth more, so they can back more borrowing, and falling prices shrink both.";
    var tb = []; X.forEach(function (m, i) { if (m.slice(5) === "12" || i === k) tb.unshift([mon(m), MM.signed(a[i], 1), MM.signed(b[i], 1)]); });
    rows($("yoy-tbl"), tb);
  }

  /* ---- Q3: money market funds ---- */
  function funds(D) {
    var Z = D.src.z1, Q = Z.q.filter(function (q) { return q >= "1997"; }), off = Z.q.indexOf(Q[0]), n = Q.length, L = n - 1;
    var mmf = Z.mmf.slice(off), mkt = Z.mkt.slice(off), sh = mmf.map(function (v, i) { return 100 * v / mkt[i]; });
    MM.line($("mmf"), { x: Q, series: [{ name: "Money market funds", color: C.mmf, v: sh }], pad: 0, mR: 190, fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: qTick, tipTitle: function (lab) { return "End of " + qEnd(lab); },
      aria: "Money market fund assets as a share of the value of U.S. stocks, quarterly since 1997. A table below has the numbers." });
    var hi = argMax(sh), lo = argMin(sh);
    $("mmf-read").textContent = "At the end of " + qEnd(Q[L]) + ", money market funds held " + money(mmf[L]) + ", equal to " + MM.pct(sh[L], 1) + " of the value of U.S. stocks. In dollars that is " + MM.num(mmf[L] / mmf[0], 1) + " times the 1997 level; against the stock market the share has ranged from " + MM.pct(sh[lo], 1) + " (" + qEnd(Q[lo]) + ") to " + MM.pct(sh[hi], 1) + " (" + qEnd(Q[hi]) + "). The share rises when stock prices fall, even if no money moves, because the market is the denominator.";
    rows($("mmf-tbl"), Q.map(function (q, i) { return [q, money(mmf[i], true), "$" + MM.num(mkt[i] / 1000, 1) + "T", MM.pct(sh[i], 1)]; }).filter(function (r, i) { return Q[i].slice(5) === "Q4" || i === L; }).reverse());

    /* who: retail funds vs everything else */
    var R = D.src.fred.retail, X = [], rv = [], ov = [];
    Q.forEach(function (q, i) { var v = fredAt(R, qMonth(q)); if (v != null) { X.push(q); rv.push(v); ov.push(mmf[i] - v); } });
    MM.line($("who"), { x: X, series: [{ name: "Retail funds", color: C.retail, v: rv }, { name: "Not in retail funds", color: C.inst, v: ov }], pad: 0, mR: 170, fmt: function (v, axis) { return axis ? axisMoney(v) : money(v, true, 2); }, xTick: qTick, tipTitle: function (lab) { return "End of " + qEnd(lab); },
      aria: "Money market fund assets split between retail funds and money not in retail funds, quarterly. A table below has the numbers." });
    MM.key($("who-key"), [[C.retail, "Retail funds: sold to individuals", 1], [C.inst, "Not in retail funds (mostly institutions): the Fed’s total minus retail funds", 1]]);
    var k = X.length - 1, rs = 100 * rv[k] / (rv[k] + ov[k]), rs0 = 100 * rv[0] / (rv[0] + ov[0]);
    $("who-read").textContent = "At the end of " + qEnd(X[k]) + ", retail funds held " + money(rv[k]) + ", " + MM.pct(rs, 0) + " of the Fed’s total; the amount not in retail funds came to " + money(ov[k]) + ". In " + qEnd(X[0]) + " the retail part was " + MM.pct(rs0, 0) + (X[0] < "2016" ? ", but that comparison crosses 2016, when new SEC money fund rules led funds to be reclassified between retail and institutional" : "") + ". The second line is the difference between two separate counts, so read it as a rough measure.";
    rows($("who-tbl"), X.map(function (q, i) { return [q, money(rv[i], true), money(ov[i], true), MM.pct(100 * rv[i] / (rv[i] + ov[i]), 0)]; }).filter(function (r, i) { return X[i].slice(5) === "Q4" || i === k; }).reverse());
  }

  /* ---- Q4: customers' cash at brokers next to what they owe ---- */
  function brokers(D) {
    var F = D.src.finra, M = D.m.months, L = M.length - 1, cash = F.credCash.map(function (v, i) { return v + (F.credMargin[i] || 0); });
    var o = { x: M, series: [{ name: "Borrowed", color: C.debt, v: F.debit }, { name: "Customers’ cash", color: C.cash, v: cash }], pad: 0, mR: 190, fmt: function (v, axis) { return axis ? axisMoney(v) : money(v, true, 2); }, xTick: yearTick(M), tipTitle: function (lab) { return mon(lab); },
      aria: "Margin debt and customers' free cash at brokers, monthly since 1997. A table below has the numbers." };
    MM.line($("brk"), o);
    var bi = M.indexOf("2010-02"); if (bi > 0) mark($("brk"), o, bi, "2010: new collection rule");
    MM.key($("brk-key"), [[C.debt, "Borrowed: margin debt owed to brokers", 1], [C.cash, "Customers’ cash: free credit balances in cash and margin accounts", 1]]);
    var rt = cash.map(function (v, i) { return v / F.debit[i]; }), s0 = Math.max(0, M.indexOf("2010-02")), rt2 = rt.map(function (v, i) { return i >= s0 ? v : null; }), hi = argMax(rt2), lo = argMin(rt2);
    $("brk-read").textContent = "At the end of " + mon(M[L]) + ", customers had " + money(cash[L]) + " of cash at their brokers and owed " + money(F.debit[L]) + ": " + per(rt[L]) + " of cash for every dollar borrowed. Since " + mon(M[s0]) + ", when FINRA’s current collection rule began, the figure has ranged from " + per(rt[lo]) + " (" + mon(M[lo]) + ") to " + per(rt[hi]) + " (" + mon(M[hi]) + "). These are totals across all customers: they cannot show whether the customers who hold the cash are the ones who owe the debt.";
    var tb = []; M.forEach(function (m, i) { if (m.slice(5) === "12" || i === L) tb.unshift([mon(m), money(F.debit[i], true), money(F.credCash[i], true), F.credMargin[i] == null ? "in cash column" : money(F.credMargin[i], true), per(rt[i])]); });
    rows($("brk-tbl"), tb);
  }

  MM.load("../data/borrowed-and-cash.json", [glance, borrowed, growth, funds, brokers]);
})();
