/* tax-paid page: reads ../data/tax-paid.json and draws everything. Uses MM from tools-shared/kit.js.
   Company figures arrive in millions of dollars, the combined and sector sums in billions. Every share on the page is
   worked out here as tax divided by pre-tax profit from those figures. One color per figure, everywhere on the page. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var C = { paid: "var(--tp-paid)", exp: "var(--tp-exp)", pre: "var(--tp-pre)", stat: "var(--tp-stat)" };
  var MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var BANDS = [["r", "Net refund", "got more back than paid"], ["0", "Under 10%", ""], ["1", "10% to 20%", ""], ["2", "20% to 30%", ""], ["3", "30% to 40%", ""], ["4", "40% or more", ""]];
  var EDGAR = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces";
  var D, Y, N, L, LAST, WIN, W0, R, BY = {}, PR = [], ER = [], ST = [];

  /* millions of dollars -> "$2.26 trillion" / "$433 billion" / "$7 million" (short: T / B / M) */
  function money(m, short) {
    var a = Math.abs(m), neg = m < 0 ? "−" : "";
    if (a >= 999500) return neg + "$" + MM.num(a / 1e6, 2) + (short ? "T" : " trillion");
    if (a >= 999.5) return neg + "$" + MM.num(a / 1e3, a >= 99950 ? 0 : 1) + (short ? "B" : " billion");
    return neg + "$" + MM.num(a, a < 9.95 && a > 0 ? 1 : 0) + (short ? "M" : " million");
  }
  function pct(v, d) { return (v < 0 ? "−" : "") + MM.pct(v, d == null ? 1 : d); }
  function share(tax, pre) { return 100 * tax / pre; }
  function statOf(y) { var r = null; D.stat.forEach(function (p) { if (y >= p[0]) r = p[1]; }); return r; }
  function sum(a, i0, i1) { var t = 0; for (var i = i0; i <= i1; i++) t += a[i]; return t; }
  function plural(n, one, many) { return MM.num(n, 0) + " " + (n === 1 ? one : many); }
  function observe(box, draw) {
    if (window.ResizeObserver && !box._tpObs) { var lw = box.clientWidth; box._tpObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._tpDraw(); } }); box._tpObs.observe(box); }
    box._tpDraw = draw;
  }
  function src(id, extra) {
    var p = $(id); p.textContent = "";
    p.appendChild(document.createTextNode("Source: "));
    p.appendChild(h("a", { href: EDGAR, target: "_blank", rel: "noopener", text: "SEC EDGAR, company annual reports (Form 10-K)" }));
    p.appendChild(document.createTextNode(". Annual reports through " + LAST + ", read on " + MM.day(D.readET) + ". " + (extra || "Shares are our arithmetic.")));
  }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function ym(d) { return d ? MON[+d.slice(5, 7) - 1] + " " + d.slice(0, 4) : ""; }
  function years(a) { return a.length < 2 ? String(a[0]) : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  /* A tap keeps the tooltip until the next tap somewhere else; a mouse hides it on leaving the chart. */
  var STUCK = null, stuckAt = 0;
  function unstick() { if (STUCK) { STUCK(); STUCK = null; } }
  function leave(e, clear) { if (e.pointerType === "touch") { STUCK = clear; stuckAt = window.scrollY; return; } clear(); MM.hideTip(); }
  document.addEventListener("pointerdown", function (e) { if (STUCK && !(e.target.closest && e.target.closest(".tp-tap"))) { unstick(); MM.hideTip(); } }, true);
  window.addEventListener("scroll", function () { if (STUCK && Math.abs(window.scrollY - stuckAt) > 120) { unstick(); MM.hideTip(); } }, { passive: true });
  function keyItem(cls, color, label) { return h("li", null, h("i", { cls: cls, style: color ? "background:" + color : "" }), label); }

  function prep(d) {
    D = d; Y = D.years; N = Y.length; L = N - 1; LAST = D.last; WIN = D.win; W0 = LAST - WIN + 1; R = D.rows;
    R.forEach(function (r) {                      /* a row kept from an older file can be a year short: pad it */
      BY[r.s] = r; r.e = r.e || []; r.ok = r.ok || "";
      while (r.y.length < N) { r.y.push([null, null, null]); r.e.push(null); }
      while (r.ok.length < N) r.ok += "0";
    });
    PR = D.agg.paid.map(function (v, i) { return share(v, D.agg.pre[i]); });
    ER = D.agg.exp.map(function (v, i) { return share(v, D.agg.pre[i]); });
    ST = Y.map(statOf);
  }

  function glance() {
    var A = D.agg, st = $("stamp"); st.textContent = "";
    [["Annual reports through ", String(LAST)], ["Companies with figures: ", MM.num(D.withData, 0) + " of " + D.companies], ["Read from SEC filings on ", MM.day(D.readET)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
    $("g-paid-lab").textContent = "Income tax paid in cash, " + LAST;
    $("g-paid").textContent = pct(PR[L]);
    $("g-paid-say").textContent = "of pre-tax profit. " + MM.num(A.set, 0) + " large U.S. companies together paid " + money(A.paid[L] * 1e3) + " of income tax in cash in " + LAST + ", on " + money(A.pre[L] * 1e3) + " of profit before income tax.";
    $("g-paid-delta").textContent = "Paid to every government: U.S. federal, U.S. states and cities, and other countries. In " + Y[0] + " the same companies paid " + pct(PR[0]) + ".";
    $("g-exp").textContent = pct(ER[L]);
    $("g-exp-say").textContent = "is the income tax the same companies booked as an expense in their " + LAST + " accounts: " + money(A.exp[L] * 1e3) + ". Booked and paid differ because tax is often paid in a different year from the profit it relates to.";
    $("g-stat").textContent = pct(ST[L], 0);
    $("g-stat-say").textContent = "is the top U.S. federal rate on company profit" + (ST[0] !== ST[L] ? ". It was " + pct(ST[0], 0) + " through " + (D.stat[D.stat.length - 1][0] - 1) : "") + ". A reference line only: the two figures beside it also include state and foreign income tax.";
  }

  /* ---- Q1: all companies together, year by year ---- */
  function rate() {
    var box = $("rate"), A = D.agg, ic = -1, i;
    for (i = 1; i < N; i++) if (ST[i] !== ST[i - 1]) ic = i;
    $("rate-cap").textContent = MM.num(A.set, 0) + " companies of today’s S&P 500 that report all three figures in every year from " + Y[0] + " to " + LAST + ". Each point is that year’s tax for all of them, divided by that year’s pre-tax profit for all of them. Tap or move over the chart to read a year.";
    var key = $("rate-key"); key.textContent = "";
    key.appendChild(keyItem("ln", C.paid, "Income tax paid in cash: " + pct(PR[L]) + " in " + LAST));
    key.appendChild(keyItem("ln", C.exp, "Income tax booked in the accounts: " + pct(ER[L])));
    key.appendChild(keyItem("tp-dash", "", "Top U.S. federal rate in law: " + pct(ST[L], 0)));
    function draw() {
      var w = Math.max(280, box.clientWidth), small = w < 640, ht = small ? 300 : 390, mL = 38, mR = small ? 10 : 172, mT = 30, mB = 30, pw = w - mL - mR, ph = ht - mT - mB;
      var all = PR.concat(ER, ST), hi = Math.max(40, Math.ceil(Math.max.apply(null, all) / 10) * 10), lo = Math.min(0, Math.floor(Math.min.apply(null, all) / 10) * 10);
      var X = function (i) { return mL + pw * (i + 0.5) / N; }, XL = function (i) { return mL + pw * i / N; }, Yv = function (v) { return mT + ph * (hi - v) / (hi - lo); };
      box.textContent = "";
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Income tax paid in cash and income tax booked, each as a share of pre-tax profit, for " + A.set + " companies together, " + Y[0] + " to " + LAST + ", with the top federal rate as a stepped line. Cash paid was " + pct(PR[0]) + " in " + Y[0] + " and " + pct(PR[L]) + " in " + LAST + ". A table below has every year." });
      box.appendChild(svg);
      for (var v = lo; v <= hi; v += 10) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Yv(v), y2: Yv(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Yv(v) + 4, "text-anchor": "end" }); t.textContent = v + "%"; svg.appendChild(t); }
      var k = Math.max(1, Math.ceil((small ? 26 : 40) / (pw / N)));
      Y.forEach(function (y, i) { if ((L - i) % k) return; var tx = s("text", { x: X(i), y: ht - 8, "text-anchor": "middle" }); tx.textContent = small ? "’" + String(y).slice(2) : y; svg.appendChild(tx); svg.appendChild(s("line", { x1: X(i), x2: X(i), y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); });
      if (ic > 0) {
        svg.appendChild(s("line", { x1: XL(ic), x2: XL(ic), y1: mT - 8, y2: mT + ph, "class": "tp-law" }));
        var lt = s("text", { x: XL(ic), y: mT - 14, "text-anchor": "middle", "class": "tp-lab" }); lt.textContent = small ? Y[ic] + ": federal rate cut to " + pct(ST[ic], 0) : "Start of " + Y[ic] + ": federal rate cut from " + pct(ST[ic - 1], 0) + " to " + pct(ST[ic], 0);
        svg.appendChild(lt);
      }
      var d = "M" + XL(0).toFixed(1) + " " + Yv(ST[0]).toFixed(1);
      for (i = 1; i < N; i++) if (ST[i] !== ST[i - 1]) d += "H" + XL(i).toFixed(1) + "V" + Yv(ST[i]).toFixed(1);
      svg.appendChild(s("path", { d: d + "H" + XL(N).toFixed(1), "class": "tp-stat" }));
      [[ER, C.exp], [PR, C.paid]].forEach(function (q) {
        svg.appendChild(s("path", { d: q[0].map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Yv(v).toFixed(1); }).join(""), "class": "ln", style: "stroke:" + q[1] }));
        q[0].forEach(function (v, i) { svg.appendChild(s("circle", { cx: X(i).toFixed(1), cy: Yv(v).toFixed(1), r: i === L ? 4.5 : 3, "class": "tp-pt", style: "fill:" + q[1] })); });
      });
      if (!small) {
        var ends = [{ t: "Cash paid " + pct(PR[L]), y: Yv(PR[L]) }, { t: "Booked " + pct(ER[L]), y: Yv(ER[L]) }, { t: "Federal rate " + pct(ST[L], 0), y: Yv(ST[L]) }].sort(function (a, b) { return a.y - b.y; });
        for (i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 17) ends[i].y = ends[i - 1].y + 17;
        ends.forEach(function (e) { var t = s("text", { x: mL + pw + 10, y: e.y + 4, "class": "end" }); t.textContent = e.t; svg.appendChild(t); });
      }
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent", "class": "tp-tap" }); svg.appendChild(hit);
      function at(e) {
        unstick();
        var r = svg.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * N); i = Math.max(0, Math.min(L, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        var tip = MM.tipRows(String(Y[i]), [[C.paid, "Cash tax paid", pct(PR[i])], [C.exp, "Tax booked", pct(ER[i])], [C.stat, "Federal rate", pct(ST[i], 0)]]);
        tip.appendChild(h("div", { text: "Paid " + money(A.paid[i] * 1e3, true) + ", booked " + money(A.exp[i] * 1e3, true) + ", on " + money(A.pre[i] * 1e3, true) + " of pre-tax profit." }));
        MM.showTip(tip, e.clientX, r.top + mT * r.height / ht + 40);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function (e) { leave(e, function () { cross.setAttribute("visibility", "hidden"); }); });
    }
    draw(); observe(box, draw);
    var read = "";
    if (ic > 0) {
      var b = [share(sum(A.paid, 0, ic - 1), sum(A.pre, 0, ic - 1)), share(sum(A.exp, 0, ic - 1), sum(A.pre, 0, ic - 1))], a = [share(sum(A.paid, ic, L), sum(A.pre, ic, L)), share(sum(A.exp, ic, L), sum(A.pre, ic, L))];
      read = "From " + Y[0] + " to " + Y[ic - 1] + ", with the federal rate at " + pct(ST[0], 0) + ", these companies paid " + pct(b[0]) + " of their combined pre-tax profit in cash income tax and booked " + pct(b[1]) + ". From " + Y[ic] + " to " + LAST + ", with the rate at " + pct(ST[L], 0) + ", they paid " + pct(a[0]) + " and booked " + pct(a[1]) + ". ";
    }
    var below = 0, lo = 0, hi = 0; PR.forEach(function (v, i) { if (v < ER[i]) below++; if (v < PR[lo]) lo = i; if (v > PR[hi]) hi = i; });
    read += "Cash paid was lower than tax booked in " + below + " of the " + N + " years. The lowest year for cash paid was " + Y[lo] + " (" + pct(PR[lo]) + ") and the highest was " + Y[hi] + " (" + pct(PR[hi]) + "). A year when profit falls can show a high share, because much of the cash paid relates to earlier, better years.";
    $("rate-read").textContent = read;
    src("rate-src", "Shares are our arithmetic. Federal rate: Public Law 115-97.");
    var tb = $("rate-tbl"); tb.textContent = "";
    for (i = L; i >= 0; i--) tb.appendChild(h("tr", null, h("td", { text: String(Y[i]) }), h("td", { cls: "n", text: money(A.pre[i] * 1e3, true) }), h("td", { cls: "n", text: money(A.exp[i] * 1e3, true) }), h("td", { cls: "n", text: money(A.paid[i] * 1e3, true) }), h("td", { cls: "n", text: pct(ER[i]) }), h("td", { cls: "n", text: pct(PR[i]) }), h("td", { cls: "n", text: pct(ST[i], 0) })));
  }

  /* ---- Q2: the spread across companies ---- */
  function oneYear(r) { var v = r.y[L]; return v && v[0] != null && v[2] != null ? v : null; }
  function spread() {
    var mode = "b5", pickd = null, qtr = pct(100 * D.quarter, 0), p1 = pct(100 * (D.part1 || D.quarter), 0);
    $("sp-5").textContent = W0 + " to " + LAST + " together"; $("sp-1").textContent = LAST + " alone";
    function rateOf(r) { if (mode === "b5") return share(r.w[2], r.w[0]); var v = oneYear(r); return share(v[2], v[0]); }
    function preOf(r) { return mode === "b5" ? r.w[0] : oneYear(r)[0]; }
    function draw() {
      var cnt = {}, tot = 0, mx = 1, box = $("sp-bars"), period = mode === "b5" ? W0 + " to " + LAST + " added together" : LAST + " alone";
      R.forEach(function (r) { var b = r[mode] || "m"; cnt[b] = (cnt[b] || 0) + 1; });
      BANDS.forEach(function (b) { var c = cnt[b[0]] || 0; tot += c; if (c > mx) mx = c; });
      $("sp-5").setAttribute("aria-pressed", mode === "b5" ? "true" : "false"); $("sp-1").setAttribute("aria-pressed", mode === "b1" ? "true" : "false");
      $("sp-cap").textContent = mode === "b5"
        ? "Each company’s cash income tax for " + W0 + " to " + LAST + " added together, divided by its pre-tax profit for the same five years. " + MM.num(tot, 0) + " companies. Pick a column to list the companies in it."
        : "Each company’s cash income tax in " + LAST + " divided by its " + LAST + " pre-tax profit. " + MM.num(tot, 0) + " companies. A single year swings with refunds and timing, so a company can sit in a different column from one year to the next. Pick a column to list the companies in it.";
      box.textContent = "";
      BANDS.forEach(function (b, bi) {
        var c = cnt[b[0]] || 0, col = h("button", { type: "button", cls: "tp-col" + (b[0] === "r" ? " tp-ref" : ""), "aria-pressed": pickd === b[0] ? "true" : "false", "aria-label": b[1] + ": " + plural(c, "company", "companies") + ", " + pct(100 * c / tot, 0) + " of those counted. Show them." },
          h("div", { cls: "tp-colb" }, h("b", { text: String(c) }), h("i", { style: "--tp-h:" + (c / mx).toFixed(4) })), h("div", null, h("span", { text: b[1] }), h("em", { text: pct(100 * c / tot, 0) })));
        col.addEventListener("click", function () { pickd = pickd === b[0] ? null : b[0]; draw(); var again = box.children[bi]; if (again) again.focus({ preventScroll: true }); });
        box.appendChild(col);
      });
      var x = cnt.x || 0, m = cnt.m || 0;
      $("sp-out").textContent = "Left out: " + plural(x, "company", "companies") + " with no meaningful rate (" + (mode === "b5" ? "a loss over the five years, pre-tax profit under " + money(D.small) + " a year on average, or five-year profit under " + qtr + " of what the best of the five years would give if repeated" : "a loss in " + LAST + ", pre-tax profit under " + money(D.small) + ", or profit under " + p1 + " of the company’s best of the last five years") + "), and " + plural(m, "company", "companies") + " without all the figures" + (mode === "b5" ? " in every one of the five years" : " for " + LAST) + ". Percentages under the columns are shares of the " + MM.num(tot, 0) + " counted.";
      var low = (cnt.r || 0) + (cnt["0"] || 0), high = (cnt["3"] || 0) + (cnt["4"] || 0), mid = cnt["2"] || 0;
      $("sp-read").textContent = "For " + period + ": " + plural(mid, "company", "companies") + " (" + pct(100 * mid / tot, 0) + ") are in the 20% to 30% band, the one that holds the " + pct(ST[L], 0) + " federal rate. " + plural(low, "company", "companies") + " (" + pct(100 * low / tot, 0) + ") paid under 10% of pre-tax profit, " + (cnt.r ? "including " + cnt.r + " that got more income tax back than they paid" : "none of them with a net refund") + ". " + plural(high, "company", "companies") + " (" + pct(100 * high / tot, 0) + ") paid 30% or more.";
      var list = $("sp-list"); list.textContent = "";
      if (pickd) {
        var bd = BANDS.filter(function (b) { return b[0] === pickd; })[0], rows = R.filter(function (r) { return r[mode] === pickd; }).sort(function (a, b) { return preOf(b) - preOf(a); });
        list.appendChild(h("h4", { text: bd[1] + ": " + plural(rows.length, "company", "companies") + ", " + period }));
        list.appendChild(h("p", { text: rows.length ? "Largest pre-tax profit first. Each shows cash income tax as a share of pre-tax profit. Pick one to see its years below." + (pickd === "4" ? " A figure this high usually means cash paid relates to other years’ profit: a payment for an earlier, better year, a one-time tax paid in installments, or a large charge that cut this period’s profit in the accounts without cutting taxable profit." : "") : "No company is in this band." }));
        var chips = h("div", { cls: "tp-chips" });
        rows.forEach(function (r) { var bt = h("button", { type: "button", title: r.n, "aria-label": r.n + ", " + pct(rateOf(r)) }, r.s, h("em", { text: pct(rateOf(r)) })); bt.addEventListener("click", function () { showCo(r, true); }); chips.appendChild(bt); });
        list.appendChild(chips);
      }
    }
    $("sp-5").addEventListener("click", function () { mode = "b5"; draw(); }); $("sp-1").addEventListener("click", function () { mode = "b1"; draw(); });
    draw(); src("sp-src", "Shares and bands are our arithmetic.");
  }

  /* ---- Q3: by sector ---- */
  function sector() {
    var S = D.sectors.map(function (x) { return { x: x, rp: share(x.paid, x.pre), re: share(x.exp, x.pre), r1: share(x.paid1, x.pre1) }; }).sort(function (a, b) { return b.rp - a.rp; });
    var n = 0, mx = ST[L]; S.forEach(function (q) { n += q.x.n; mx = Math.max(mx, q.rp, q.re); }); mx = Math.ceil(mx / 5) * 5;
    $("sec-cap").textContent = "Fiscal years " + W0 + " to " + LAST + " added together. " + MM.num(n, 0) + " companies with all three figures in every one of those years. Bars are drawn on one scale, 0% to " + mx + "%.";
    var key = $("sec-key"); key.textContent = "";
    key.appendChild(keyItem("", C.paid, "Income tax paid in cash")); key.appendChild(keyItem("", C.exp, "Income tax booked")); key.appendChild(keyItem("tp-tick", "", "Top U.S. federal rate, " + pct(ST[L], 0)));
    var box = $("sec-rows"), tb = $("sec-tbl"); box.textContent = ""; tb.textContent = ""; $("sec-th1").textContent = "Paid, " + LAST + " alone";
    function w(v) { return "--tp-w:" + Math.max(0, Math.min(1, v / mx)).toFixed(4); }
    S.forEach(function (q) {
      var x = q.x, row = h("div", { cls: "tp-sec", tabindex: 0 },
        h("div", { cls: "tp-snm" }, x.sec, h("em", { text: plural(x.n, "company", "companies") })),
        h("div", { cls: "tp-sbars" }, h("span", { cls: "tp-at", style: "--tp-at:" + (ST[L] / mx).toFixed(4) }),
          h("div", { cls: "tp-sbar" }, h("span", { cls: "tp-trk" }, h("i", { style: w(q.rp) + ";background:" + C.paid })), h("span", { cls: "tp-val" }, h("b", { text: pct(q.rp) }), h("em", { text: "paid" }))),
          h("div", { cls: "tp-sbar" }, h("span", { cls: "tp-trk" }, h("i", { style: w(q.re) + ";background:" + C.exp })), h("span", { cls: "tp-val" }, h("b", { text: pct(q.re) }), h("em", { text: "booked" })))));
      MM.tipOn(row, function () { return MM.tipBox(x.sec + ", " + W0 + " to " + LAST, "Pre-tax profit " + money(x.pre * 1e3) + ".", "Cash income tax paid " + money(x.paid * 1e3) + " (" + pct(q.rp) + ").", "Income tax booked " + money(x.exp * 1e3) + " (" + pct(q.re) + ").", "In " + LAST + " alone: paid " + pct(q.r1) + "."); });
      box.appendChild(row);
      tb.appendChild(h("tr", null, h("td", { text: x.sec }), h("td", { cls: "n", text: String(x.n) }), h("td", { cls: "n", text: money(x.pre * 1e3, true) }), h("td", { cls: "n", text: money(x.exp * 1e3, true) }), h("td", { cls: "n", text: money(x.paid * 1e3, true) }), h("td", { cls: "n", text: pct(q.re) }), h("td", { cls: "n", text: pct(q.rp) }), h("td", { cls: "n", text: pct(q.r1) })));
    });
    var hi = S[0], lo = S[S.length - 1], under = S.filter(function (q) { return q.rp < q.re; }).length;
    $("sec-read").textContent = "Over these five years " + hi.x.sec + " paid the largest share of pre-tax profit in cash income tax (" + pct(hi.rp) + ") and " + lo.x.sec + " the smallest (" + pct(lo.rp) + "). In " + under + " of the " + S.length + " sectors, cash paid over the five years was lower than tax booked; in the other " + (S.length - under) + " it was higher. The dashed line marks the " + pct(ST[L], 0) + " federal rate for reference.";
    src("sec-src", "Sector sums and shares are our arithmetic.");
  }

  /* ---- Q4: one company ---- */
  var ALIAS = { GOOGLE: "GOOGL", ALPHABET: "GOOGL", FACEBOOK: "META", BERKSHIRE: "BRK-B", "BERKSHIRE HATHAWAY": "BRK-B", COKE: "KO", "COCA COLA": "KO", WALMART: "WMT", JPMORGAN: "JPM", "JP MORGAN": "JPM", EXXON: "XOM", GOLDMAN: "GS", PEPSI: "PEP", DISNEY: "DIS", CITI: "C", CITIGROUP: "C" };
  var showCo;
  function company() {
    var input = $("find"), dl = $("find-list"), out = $("co");
    R.forEach(function (r) { dl.appendChild(h("option", { value: r.s + " — " + r.n })); });
    function find(q) {
      q = q.trim().toUpperCase(); if (!q) return null;
      var t = q.split(" — ")[0].trim().replace(".", "-");
      if (ALIAS[t]) t = ALIAS[t];
      if (BY[t]) return BY[t];
      var by = function (f) { var m = R.filter(f)[0]; return m || null; };
      return by(function (r) { return r.s.indexOf(t) === 0; }) || by(function (r) { return r.n.toUpperCase().indexOf(t) === 0; }) || by(function (r) { return r.n.toUpperCase().indexOf(t) >= 0; });
    }
    function rateCell(tax, pre, ok) { return pre == null || tax == null ? "" : !ok ? "—" : pct(share(tax, pre)); }
    function show(r, jump) {
      out.textContent = "";
      if (!r) { out.appendChild(h("p", { cls: "tp-cosay", text: "No company in the S&P 500 list matches that. Try a symbol such as MSFT, or part of a name." })); return; }
      input.value = r.s + " — " + r.n;
      var early = r.fy && r.fy <= 6, lastEnd = r.e[L] || r.end;
      var have = Y.filter(function (y, i) { return r.y[i][0] != null || r.y[i][1] != null || r.y[i][2] != null; });
      out.appendChild(h("div", { cls: "tp-coh" }, h("strong", { text: r.n + " (" + r.s + ")" }), h("span", { text: r.sec + (r.fy ? ". Fiscal year ends in " + MONTH[r.fy - 1] : "") + "." + (early && lastEnd ? " Its year that ended in " + ym(lastEnd) + " is counted in " + LAST + ", the calendar year in which it began." : "") })));
      if (!have.length) { out.appendChild(h("p", { cls: "tp-cosay", text: "None of the three figures could be read from this company’s annual reports for " + Y[0] + " to " + LAST + ". It may be newly listed, or it may report these lines under its own labels, which this page does not read." })); if (jump) $("company").scrollIntoView(); return; }
      var cells = h("div", { cls: "tp-cells" }), wn = W0 + " to " + LAST;
      if (r.stale) out.appendChild(h("p", { cls: "tp-cosay", text: "This company’s filings could not be read in the latest refresh. The figures below are the ones from the refresh before." }));
      if (r.w) {
        var ok = !!r.ok5, best = 0, why5 = ""; for (var wi = L - WIN + 1; wi <= L; wi++) if (r.y[wi][0] != null && r.y[wi][0] > best) best = r.y[wi][0];
        if (!ok) why5 = r.w[0] < 0 ? "the five years together were a loss" : r.w[0] < D.small * WIN ? "pre-tax profit averaged under " + money(D.small) + " a year" : "the five years together (" + money(r.w[0]) + ") come to less than " + pct(100 * D.quarter, 0) + " of five times the best year (" + money(best) + "), which happens when large loss years sit next to good ones. Tax paid for the good years would then be divided by very little profit";
        cells.appendChild(h("div", { cls: "tp-cell" }, h("span", null, h("i", { style: "background:" + C.paid }), "Cash tax paid, " + wn), h("b", { cls: ok ? "" : "tp-none", text: ok ? pct(share(r.w[2], r.w[0])) : "No meaningful rate" }), h("em", { text: money(r.w[2]) + (r.w[2] < 0 ? " (a net refund)" : " paid") + (ok ? ", as a share of pre-tax profit" : "") })));
        cells.appendChild(h("div", { cls: "tp-cell" }, h("span", null, h("i", { style: "background:" + C.exp }), "Tax booked, " + wn), h("b", { cls: ok ? "" : "tp-none", text: ok ? pct(share(r.w[1], r.w[0])) : "No meaningful rate" }), h("em", { text: money(r.w[1]) + (r.w[1] < 0 ? " (a tax benefit)" : " booked") + (ok ? ", as a share of pre-tax profit" : "") })));
        cells.appendChild(h("div", { cls: "tp-cell" }, h("span", null, h("i", { style: "background:" + C.pre }), "Pre-tax profit, " + wn), h("b", { text: money(r.w[0], true) }), h("em", { text: ok ? "Five fiscal years added together." : r.w[0] < 0 ? "A loss over the five years, so no rate is worked out." : "Far below five times the company’s best year, so no rate is worked out." })));
        out.appendChild(cells);
        out.appendChild(h("p", { cls: "tp-cosay", text: (ok ? "" : "No five-year rate is shown for " + r.n + " because " + why5 + ". The dollars are below. ") + "Over " + wn + " " + r.n + " reported " + money(r.w[0]) + " of profit before income tax, " + (r.w[1] < 0 ? "booked a net income tax benefit of " + money(-r.w[1]) : "booked " + money(r.w[1]) + " of income tax") + " and " + (r.w[2] < 0 ? "received " + money(-r.w[2]) + " more income tax in cash than it paid. That counts every government it deals with, in the U.S. and abroad, and part of it relates to profit from other years." : "paid " + money(r.w[2]) + " in cash. The cash paid went to every government the company owes income tax to, in the U.S. and abroad, and part of it relates to profit from other years.") }));
        if (r.later) out.appendChild(h("p", { cls: "tp-cosay", text: r.n + " has already filed a later annual report, for its year ended " + ym(r.later) + ". It is not shown yet: the page stops at " + LAST + ", the latest year most companies have filed, so that every company is compared over the same years." }));
      } else {
        var missing = []; for (var y = W0; y <= LAST; y++) { var v = r.y[y - Y[0]]; if (!v || v[0] == null || v[1] == null || v[2] == null) missing.push(y); }
        out.appendChild(h("p", { cls: "tp-cosay", text: "No five-year figure: not all three figures could be read for " + missing.join(", ") + ". The years that could be read are below." }));
      }
      var box = h("div", { cls: "sm-chart" }), key = h("ul", { cls: "sm-key" });
      key.appendChild(keyItem("", C.pre, "Profit before income tax")); key.appendChild(keyItem("", C.exp, "Income tax booked")); key.appendChild(keyItem("", C.paid, "Income tax paid in cash"));
      out.appendChild(key); out.appendChild(box);
      function draw() {
        var w = Math.max(280, box.clientWidth || out.clientWidth), small = w < 640, ht = small ? 250 : 320, mL = 58, mR = 6, mT = 12, mB = 28, pw = w - mL - mR, ph = ht - mT - mB, lo = 0, hi = 0;
        r.y.forEach(function (v) { v.forEach(function (x) { if (x != null) { if (x < lo) lo = x; if (x > hi) hi = x; } }); });
        var T = MM.ticks(lo, hi, 4), st = T.length > 1 ? T[1] - T[0] : 1; if (T[0] > lo) T.unshift(+(T[0] - st).toFixed(6)); if (T[T.length - 1] < hi) T.push(+(T[T.length - 1] + st).toFixed(6)); lo = T[0]; hi = T[T.length - 1]; if (hi === lo) hi = lo + 1;
        var Yv = function (v) { return mT + ph * (hi - v) / (hi - lo); }, bw = pw / N;
        box.textContent = "";
        var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": r.n + ": profit before income tax, income tax booked and income tax paid in cash for each fiscal year counted in " + Y[0] + " to " + LAST + ", in dollars. The table below has the numbers." });
        box.appendChild(svg);
        T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Yv(v), y2: Yv(v), "class": Math.abs(v) < 1e-9 ? "zero" : "grid" })); var tx = s("text", { x: mL - 8, y: Yv(v) + 4, "text-anchor": "end" }); tx.textContent = v === 0 ? "$0" : money(v, true).replace(".0", ""); svg.appendChild(tx); });
        var k = Math.max(1, Math.ceil((small ? 26 : 40) / bw));
        function bar(v, x, wd, cls) { if (v == null) return; svg.appendChild(s("rect", { x: x.toFixed(1), width: Math.max(1, wd).toFixed(1), y: Yv(Math.max(0, v)).toFixed(1), height: Math.max(1, Math.abs(Yv(v) - Yv(0))).toFixed(1), rx: Math.min(2, wd / 3), "class": cls })); }
        Y.forEach(function (y, i) {
          var v = r.y[i], x0 = mL + bw * i, hot = s("rect", { x: x0.toFixed(1), y: mT, width: bw.toFixed(1), height: ph, "class": "tp-hot" });
          svg.appendChild(hot);
          bar(v[0], x0 + bw * 0.1, bw * 0.8, "tp-b-pre"); bar(v[1], x0 + bw * 0.2, bw * 0.27, "tp-b-exp"); bar(v[2], x0 + bw * 0.53, bw * 0.27, "tp-b-paid");
          if (!((L - i) % k)) { var tx = s("text", { x: x0 + bw / 2, y: ht - 8, "text-anchor": "middle" }); tx.textContent = small ? "’" + String(y).slice(2) : y; svg.appendChild(tx); }
          var hit = s("rect", { x: x0.toFixed(1), y: mT, width: bw.toFixed(1), height: ph + mB, fill: "transparent", "class": "tp-tap" });
          function tip(e) {
            unstick(); hot.setAttribute("class", "tp-hot on"); var rc = svg.getBoundingClientRect();
            var rows = [[C.pre, "Pre-tax profit", v[0] == null ? "not read" : money(v[0], true)], [C.exp, "Tax booked", v[1] == null ? "not read" : money(v[1], true)], [C.paid, "Cash tax paid", v[2] == null ? "not read" : money(v[2], true)]], t = MM.tipRows(r.e[i] ? "Year ended " + ym(r.e[i]) + " (counted in " + y + ")" : String(y), rows);
            if (v[0] != null && v[2] != null) t.appendChild(h("div", { text: r.ok.charAt(i) !== "1" ? "No meaningful rate: a loss, or profit too small." : "Paid " + pct(share(v[2], v[0])) + " of pre-tax profit" + (v[1] != null ? ", booked " + pct(share(v[1], v[0])) : "") + "." }));
            MM.showTip(t, e.clientX, rc.top + mT * rc.height / ht + 30);
          }
          hit.addEventListener("pointermove", tip); hit.addEventListener("pointerdown", tip);
          hit.addEventListener("pointerleave", function (e) { leave(e, function () { hot.setAttribute("class", "tp-hot"); }); });
          svg.appendChild(hit);
        });
      }
      draw(); observe(box, draw);
      var p = h("p", { cls: "tp-src" }); p.appendChild(document.createTextNode("Source: "));
      p.appendChild(h("a", { href: "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=" + r.cik + "&type=10-K", target: "_blank", rel: "noopener", text: r.n + "’s annual reports on SEC EDGAR" }));
      p.appendChild(document.createTextNode(". Dollars as reported" + (lastEnd ? "; latest fiscal year shown ended " + MM.day(lastEnd) : "") + ". Shares are our arithmetic."));
      out.appendChild(p);
      var tbl = h("table", { cls: "sm-tbl" }), hr = h("tr");
      ["Counted in", "Fiscal year ended", "Pre-tax profit", "Tax booked", "Cash tax paid", "Booked, share of profit", "Paid, share of profit"].forEach(function (x, i) { hr.appendChild(h("th", { cls: i > 1 ? "n" : "", text: x })); });
      tbl.appendChild(h("thead", null, hr)); var tb = h("tbody"); tbl.appendChild(tb);
      function cell(v) { return h("td", { cls: "n" + (v == null ? " tp-dash" : ""), text: v == null ? "not read" : money(v, true) }); }
      for (var i = L; i >= 0; i--) { var v = r.y[i]; tb.appendChild(h("tr", null, h("td", { text: String(Y[i]) }), h("td", { cls: "tp-nw", text: ym(r.e[i]) }), cell(v[0]), cell(v[1]), cell(v[2]), h("td", { cls: "n", text: rateCell(v[1], v[0], r.ok.charAt(i) === "1") }), h("td", { cls: "n", text: rateCell(v[2], v[0], r.ok.charAt(i) === "1") }))); }
      if (r.w) tb.appendChild(h("tr", null, h("td", { text: wn + " together" }), h("td"), cell(r.w[0]), cell(r.w[1]), cell(r.w[2]), h("td", { cls: "n", text: rateCell(r.w[1], r.w[0], r.ok5) }), h("td", { cls: "n", text: rateCell(r.w[2], r.w[0], r.ok5) })));
      out.appendChild(h("details", { cls: "sm-d", open: "" }, h("summary", { text: "The years as a table" }), h("div", { cls: "sm-scroll" }, tbl)));
      var notes = h("ul", { cls: "tp-conotes" });
      notes.appendChild(h("li", { text: "“Counted in” is the calendar year this page files the fiscal year under: the year it ended for year-ends from July to December, the year before for year-ends from January to June." }));
      notes.appendChild(h("li", { text: "A dash in a share column means no meaningful rate: pre-tax profit was a loss, under " + money(D.small) + ", or under " + pct(100 * (D.part1 || D.quarter), 0) + " of the company’s best of the five years ending then. For the five years together: a loss, under " + money(D.small) + " a year on average, or under " + pct(100 * D.quarter, 0) + " of five times the best year. “Not read” means the figure is not in the machine-readable part of the company’s annual reports under the standard labels this page reads." }));
      var odd = []; for (var oi = 0; oi < N; oi++) { var ov = r.y[oi]; if (r.ok.charAt(oi) === "1" && ov[0] != null && ((ov[2] != null && share(ov[2], ov[0]) > 100) || (ov[1] != null && share(ov[1], ov[0]) < -100))) odd.push(Y[oi]); }
      if (odd.length) notes.appendChild(h("li", { text: "For " + years(odd) + " the table shows a share over 100% or a large negative one. A single year can do that: cash paid often relates to other years’ profit (a payment for an earlier, better year, or a one-time tax paid in installments), and a large charge or a one-off tax benefit can move profit or tax booked in the accounts without moving taxable profit. It does not mean the company was taxed at that rate." }));
      if (r.sg) {
        var hand = {}; (D.signs || []).forEach(function (q) { if (q[0] === r.s && q[3] != null && String(q[4]).indexOf("hand-kept") === 0) hand[q[1]] = 1; });
        var ruled = r.sg.filter(function (q) { return q[1] && hand[q[0]]; }).map(function (q) { return q[0]; });
        if (ruled.length) notes.appendChild(h("li", { text: "For " + years(ruled) + " the sign of cash income tax was settled by reading the company’s annual reports, because its filings label the line in a way the automatic check cannot rely on. A positive figure is cash paid, a negative one is cash received." }));
        var turned = r.sg.filter(function (q) { return q[1] && !hand[q[0]]; }).map(function (q) { return q[0]; }), out0 = r.sg.filter(function (q) { return !q[1]; }).map(function (q) { return q[0]; });
        if (turned.length) notes.appendChild(h("li", { text: "For " + years(turned) + " the company’s annual reports give cash income tax with a plus sign in one filing and a minus sign in another. The page shows the reading that fits the company’s other filings and its current tax expense: a positive figure is cash paid, a negative one is cash received." }));
        if (out0.length) notes.appendChild(h("li", { text: "For " + years(out0) + " cash income tax is shown as “not read”: the company’s filings disagree on whether it was a payment or a refund, and nothing in them settles it." }));
      }
      if (r.rs) notes.appendChild(h("li", { text: "For " + years(r.rs) + " a later annual report gives a different cash-tax figure from the first one (more than 1% apart). The later figure is used." }));
      if (r.po) notes.appendChild(h("li", { text: "For " + LAST + " the company reports cash income tax by government but gives no single total in machine-readable form, so no total is shown here and the company is not in the " + LAST + " sums." }));
      if (r.g) notes.appendChild(h("li", { text: "For " + r.g.join(", ") + " the company tags income taxes paid before refunds, not net of refunds. That figure is used for those years, so cash paid may be overstated by any refunds received." }));
      if (r.alt) { var d = r.alt.filter(function (a) { return a[1] === "b"; }).length; if (d) notes.appendChild(h("li", { text: "In " + plural(d, "year", "years") + " the pre-tax profit used is the figure before the company’s share of profit from businesses it partly owns, because that is the one the company tags or the one that matches its own stated tax rate." })); }
      if (r.j) notes.appendChild(h("li", { text: "Who received the " + LAST + " cash: U.S. federal " + money(r.j[0]) + ", U.S. state and local " + money(r.j[1]) + ", the rest (mostly other countries) " + money(r.j[2]) + ". A negative amount is a net refund." }));
      out.appendChild(notes);
      if (jump) { $("company").scrollIntoView(); input.focus({ preventScroll: true }); }
    }
    showCo = show;
    function go() { if (input.value.trim()) show(find(input.value)); }
    input.addEventListener("focus", function () { input.select(); });
    input.addEventListener("change", go);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    input.addEventListener("input", function () { var t = input.value.split(" — ")[0].trim().toUpperCase(); if (BY[t] && input.value.indexOf(" — ") > 0) show(BY[t]); });
    var first = R.filter(function (r) { return r.w; }).sort(function (a, b) { return b.w[0] - a.w[0]; })[0] || R[0];
    show(first);
  }

  /* every company, five years together */
  function all() {
    var det = $("all-d"), tb = $("all-tbl"), sel = $("all-sec"), sort = "pre", dir = -1, built = false;
    var rows = R.filter(function (r) { return r.w; }), secs = {};
    rows.forEach(function (r) { secs[r.sec] = 1; r._ok = !!r.ok5; r._re = r._ok ? share(r.w[1], r.w[0]) : null; r._rp = r._ok ? share(r.w[2], r.w[0]) : null; });
    Object.keys(secs).sort().forEach(function (x) { sel.appendChild(h("option", { value: x, text: x })); });
    $("all-cap").textContent = MM.num(rows.length, 0) + " companies with all three figures in each year from " + W0 + " to " + LAST + ". Five years of tax divided by five years of pre-tax profit. The list opens sorted by pre-tax profit, largest first; pick a column heading to sort by it.";
    $("all-note").textContent = "A dash means no meaningful rate: the five years together were a loss, pre-tax profit averaged under " + money(D.small) + " a year, or the five years together came to less than " + pct(100 * D.quarter, 0) + " of five times the best year. The dollars are still shown, and the company sorts last. A very high share, such as 60% or more, does not mean the company was taxed at that rate. It usually means cash paid in these years relates to profit from other years, or that large charges cut profit in the accounts without cutting taxable profit. Pick a company’s name to see its years above.";
    function draw() {
      var val = function (r) { return sort === "n" ? r.n.toUpperCase() : sort === "pre" ? r.w[0] : sort === "re" ? r._re : r._rp; };
      var list = rows.filter(function (r) { return !sel.value || r.sec === sel.value; }).sort(function (a, b) {
        var x = val(a), y = val(b); if (x == null && y == null) return b.w[0] - a.w[0]; if (x == null) return 1; if (y == null) return -1;
        return x < y ? -dir : x > y ? dir : 0;
      });
      tb.textContent = "";
      list.forEach(function (r) {
        var bt = h("button", { type: "button", text: r.n }); bt.addEventListener("click", function () { showCo(r, true); });
        tb.appendChild(h("tr", null, h("td", null, bt, h("small", { text: r.s })), h("td", { text: r.sec }), h("td", { cls: "n", text: money(r.w[0], true) }), h("td", { cls: "n", text: money(r.w[1], true) }), h("td", { cls: "n", text: money(r.w[2], true) }), h("td", { cls: "n", text: r._ok ? pct(r._re) : "—" }), h("td", { cls: "n", text: r._ok ? pct(r._rp) : "—" })));
      });
      Array.prototype.forEach.call(det.querySelectorAll("th button"), function (b) { var on = b.getAttribute("data-k") === sort; b.setAttribute("aria-pressed", on ? "true" : "false"); if (on) b.setAttribute("data-dir", (sort === "n" ? -dir : dir) > 0 ? "up" : "down"); else b.removeAttribute("data-dir"); });
    }
    det.addEventListener("toggle", function () { if (det.open && !built) { built = true; draw(); } });
    sel.addEventListener("change", function () { if (built) draw(); });
    Array.prototype.forEach.call(det.querySelectorAll("th button"), function (b) {
      b.addEventListener("click", function () { var k = b.getAttribute("data-k"); if (k === sort) dir = -dir; else { sort = k; dir = k === "n" ? 1 : -1; } draw(); });
    });
  }

  /* ---- Q5: which governments ---- */
  function where() {
    var J = D.jur, box = $("jur-rows"), allPaid = 0, nPaid = 0;
    R.forEach(function (r) { var v = r.y[L]; if (v && v[2] != null) { allPaid += v[2]; nPaid++; } });
    $("jur-h").textContent = "Cash income tax paid in " + LAST + ", by who received it";
    if (!J || J.n < 100 || !(J.total > 0)) {
      $("jur-cap").textContent = "Too few of the " + LAST + " annual reports tag this split in a form this page can read, so no split is shown yet.";
      box.textContent = ""; $("jur-read").textContent = ""; $("jur-note").hidden = true; $("jur-src").textContent = ""; return;
    }
    $("jur-cap").textContent = MM.num(J.n, 0) + " companies whose " + LAST + " annual report gives the U.S. federal figure, the U.S. state and local figure and the total in machine-readable form. Together they paid " + money(J.total * 1e3) + ", which is " + pct(100 * J.total * 1e3 / allPaid, 0) + " of the " + money(allPaid) + " paid by all " + nPaid + " companies with a total for " + LAST + ".";
    var parts = [["U.S. federal government", J.fed, "var(--tp-j1)", ""], ["U.S. states and cities", J.state, "var(--tp-j2)", ""], ["The rest: mostly other countries", J.rest, "var(--tp-j3)", "Total paid minus the two lines above."]], mx = Math.max(J.fed, J.state, J.rest);
    box.textContent = "";
    parts.forEach(function (p) {
      box.appendChild(h("div", { cls: "tp-sec tp-jur" }, h("div", { cls: "tp-snm" }, p[0], p[3] ? h("em", { text: p[3] }) : null),
        h("div", { cls: "tp-sbars" }, h("div", { cls: "tp-sbar" }, h("span", { cls: "tp-trk" }, h("i", { style: "--tp-w:" + Math.max(0, p[1] / mx).toFixed(4) + ";background:" + p[2] })), h("span", { cls: "tp-val" }, h("b", { text: money(p[1] * 1e3, true) }), h("em", { text: pct(100 * p[1] / J.total) + " of the total" }))))));
    });
    $("jur-read").textContent = "Of the " + money(J.total * 1e3) + " these companies paid in " + LAST + ", " + pct(100 * J.fed / J.total, 0) + " went to the U.S. federal government and " + pct(100 * J.state / J.total, 0) + " to U.S. states and cities. The remaining " + pct(100 * J.rest / J.total, 0) + " is mostly income tax paid to other countries.";
    $("jur-note").textContent = "The last line is our subtraction, not a reported figure. Many companies list foreign tax country by country and give no foreign total: " + MM.num(J.n - J.withForeign, 0) + " of the " + MM.num(J.n, 0) + " here. The other " + MM.num(J.withForeign, 0) + " do give one, and for " + (J.off ? "all but " + J.off + " (left out)" : "every one of them") + " it matches the subtraction to within 2% of the total. " + MM.num(nPaid - J.n, 0) + " companies with a total are not in the split because the parts are not labeled in a form this page can read, so it is a large sample, not the whole list. This is the first year of the rule: there is no earlier year to compare with.";
    src("jur-src", "Split tagged under FASB Accounting Standards Update 2023-09. Percentages are our arithmetic.");
  }

  function notes() {
    var A = D.agg, K = D.checks, miss = 0, gross = 0, alt = 0, SG = D.signs || [], sgc = {}, sgo = 0, sgh = 0, sgr = 0;
    SG.forEach(function (q) { sgc[q[0]] = 1; var hand = String(q[4]).indexOf("hand-kept") === 0; if (q[3] == null) { if (hand) sgh++; else sgo++; } else if (hand) sgr++; });
    var outFix = R.filter(function (r) { return !r.fix && r.y[L][0] != null; }).sort(function (a, b) { return b.y[L][0] - a.y[L][0]; }).slice(0, 5).map(function (r) { return r.n.replace(/ \(The\)$/, "").replace(/ Inc\.?( \(Class [A-Z]\))?$/, ""); });
    R.forEach(function (r) { if (!oneYear(r)) miss++; if (r.g && r.g.indexOf(LAST) >= 0) gross++; if (r.alt) alt++; });
    $("n-small").textContent = "Here a rate for one year is worked out only when pre-tax profit is at least " + money(D.small) + " and at least " + pct(100 * (D.part1 || D.quarter), 0) + " of the company’s best year of the five ending then. A five-year rate needs at least " + money(D.small) + " a year on average and a five-year profit of at least " + pct(100 * D.quarter, 0) + " of five times the best year. A single loss year does not by itself remove the five-year rate. Otherwise the page shows the dollars and “no meaningful rate.”";
    $("n-fixed").textContent = "The year-by-year chart uses a fixed set: the " + MM.num(A.set, 0) + " companies with all three figures in every year from " + Y[0] + " to " + LAST + ", so the line does not move just because companies enter or leave the data. Companies with a loss stay in the sums. The set is not every company: " + MM.num(D.withData - A.set, 0) + " others have figures but lack one of the three in at least one of those years, because they listed later, changed how they report, or had a year that could not be read." + (outFix.length ? " The largest of them by " + LAST + " pre-tax profit are " + years(outFix) + "." : "") + " They are still in the spread, the sector sums and the company panels.";
    $("n-tags").textContent = "Checks: where a company reports more than one pre-tax profit figure, the one that agrees with its own stated tax rate is used (" + MM.num(K.agree, 0) + " company-years agreed within one percentage point; " + MM.num(K.disagree, 0) + " did not and use the standard figure). " + MM.num(gross, 0) + " companies report " + LAST + " taxes paid before refunds only; that figure is used and noted on the company’s panel.";
    $("n-signs").textContent = "Plus or minus: some companies label this line “cash paid” in one annual report and “cash received (paid)” in another, so the same year appears with opposite signs. That happened for " + plural(SG.length, "company-year", "company-years") + " at " + plural(Object.keys(sgc).length, "company", "companies") + ". Most were settled automatically, by checking which reading fits the company’s other filings and its current tax expense. " + (sgr ? plural(sgr, "was", "were") + " settled by a hand ruling after reading the reports. " : "") + (sgh ? plural(sgh, "year was", "years were") + " left out by a hand ruling because the reports contradict each other. " : "") + (sgo ? plural(sgo, "year", "years") + " could not be settled automatically and " + (sgo === 1 ? "is" : "are") + " left out. " : "") + "The company’s panel says where this applies.";
    $("n-later").textContent = "The page stops at " + LAST + ", the latest year that at least 85% of the companies have filed. " + plural(D.later || 0, "company", "companies") + " whose fiscal year ends earlier in the calendar, in September for example, have already filed a later annual report. It is held back until most others have filed, so every company is compared over the same years. The company’s panel says so where it applies.";
    $("n-miss").textContent = MM.num(miss, 0) + " of the " + D.companies + " companies have no " + LAST + " figure here. Most of them report cash taxes paid, or pre-tax profit, under their own labels or only in a note, which this page does not read. " + (D.partsOnly ? plural(D.partsOnly, "of them reports", "of them report") + " " + LAST + " cash tax by government (federal, state, foreign) but no single machine-readable total. Their parts are not added up here, because companies do not all list every part and a sum of some parts would understate the total. " : "") + "Nothing is estimated for them.";
    $("n-read").textContent = "Figures read on " + MM.day(D.readET) + "." + (D.stale ? " " + plural(D.stale, "company", "companies") + " could not be read this time and " + (D.stale === 1 ? "keeps" : "keep") + " the figures from the refresh before." : "") + " The page refreshes itself each week as new annual reports arrive.";
  }

  MM.load("../data/tax-paid.json", [prep, glance, rate, spread, sector, company, all, where, notes]);
})();
