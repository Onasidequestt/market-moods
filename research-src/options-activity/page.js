/* options-activity page: reads ../data/options-activity.json and draws everything. Uses MM from tools-shared/kit.js.
   Colors: blue = all options (OCC); green = stock and fund options; amber = index options; purple = fund options on
   Cboe; pink = single-stock options on Cboe; grey = shares. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, S = MM.s;
  var C = { all: "var(--c-small)", eq: "var(--c-funds)", ix: "var(--c-pens)", fund: "var(--c-foreign)", stock: "var(--c-hedge)", sh: "var(--c-rest)" };
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function mil(v, dec) { return MM.num(v / 1e6, dec == null ? 1 : dec) + " million"; }
  function monthLong(m) { return MON[+m.slice(5, 7) - 1] + " " + m.slice(0, 4); }
  function yearTick(x) { return function (lab, i) { return i > 0 && lab.slice(0, 4) !== x[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; }; }
  function times(a, b) { var r = a / b; return r >= 10 ? MM.num(r, 0) + " times" : MM.num(r, 1) + " times"; }
  function last(a) { return a[a.length - 1]; }
  /* tables: each cell carries its column name (data-l) so phones can show a row as a labeled card */
  function fillTable(id, rows) {
    var tb = $(id), heads = [].map.call(tb.parentNode.querySelectorAll("thead th"), function (t) { return t.textContent; }); tb.textContent = "";
    rows.forEach(function (r) { var tr = h("tr"); r.forEach(function (c, i) { tr.appendChild(h("td", { cls: i ? "n" : null, "data-l": heads[i] || "", text: c })); }); tb.appendChild(tr); });
  }
  var CUR = "";   // the month of the newest OCC day; that month is not finished
  function tm(m) { return MM.month(m + "-01") + (m === CUR ? " (so far)" : ""); }
  function ml(m) { return monthLong(m) + (m === CUR ? " so far" : ""); }
  /* the year to headline: the current one once it has 20 trading days, else the last full year */
  function headYear(Y) { var L = last(Y); return L.partial && L.days < 20 ? Y[Y.length - 2] : L; }
  function spxYear(B, end) { var r = B.filter(function (x) { return x[0] < end; }).slice(-12), sp = 0, d = 0; r.forEach(function (x) { sp += x[5]; d += x[1]; }); return { from: r[0][0], to: last(r)[0], v: sp / d }; }

  /* years: OCC annual table before 2008, OCC months summed from 2008. adv = options contracts per trading day. */
  function years(D) {
    var out = D.annual.rows.map(function (r) { return { y: r[0], days: r[1], eq: r[2], ix: r[3] }; }), by = {};
    D.occ.rows.forEach(function (r) { var y = +r[0].slice(0, 4), x = by[y] || (by[y] = { y: y, days: 0, eq: 0, ix: 0, months: 0 }); x.days += r[1]; x.eq += r[2]; x.ix += r[3]; x.months++; });
    Object.keys(by).sort().forEach(function (y) { out.push(by[y]); });
    out.forEach(function (x) { x.adv = (x.eq + x.ix) / x.days; });
    var L = last(out), a = D.occ.asOf; L.partial = L.y === +a.slice(0, 4) && a.slice(5) < "12-29";
    return out;
  }
  function months(D) { return D.occ.rows.map(function (r) { return { m: r[0], days: r[1], eq: r[2] / r[1], ix: r[3] / r[1], adv: (r[2] + r[3]) / r[1] }; }); }
  /* the latest 12 complete months of a month table, summed */
  function last12(rows, cur) { var done = rows.filter(function (r) { return r[0] < cur; }); return done.slice(-12); }

  /* vertical bars: items [{lab, v, color, title, body}] */
  function bars(box, items, o) {
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 240 : 300, mL = 46, mR = 8, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var hi = 0; items.forEach(function (it) { hi = Math.max(hi, it.v); });
      var T = MM.ticks(0, hi, small ? 4 : 5); if (last(T) < hi) T.push(T[T.length - 1] + (T[1] - T[0])); hi = last(T);
      var n = items.length, bw = pw / n, Y = function (v) { return mT + ph * (1 - v / hi); };
      box.textContent = ""; var svg = S("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(S("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = S("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = o.fmt(v); svg.appendChild(t); });
      var lastX = -99;
      items.forEach(function (it, i) {
        var x = mL + i * bw, r = S("rect", { x: (x + bw * 0.14).toFixed(1), y: Y(it.v).toFixed(1), width: Math.max(1, bw * 0.72).toFixed(1), height: Math.max(0.5, Y(0) - Y(it.v)).toFixed(1), rx: Math.min(3, bw * 0.2).toFixed(1), style: "fill:" + it.color + (it.faint ? ";opacity:.55" : "") });
        svg.appendChild(r);
        var lab = o.tick(it, i); if (lab != null && x + bw / 2 - lastX >= (small ? 40 : 46)) { lastX = x + bw / 2; var t = S("text", { x: x + bw / 2, y: ht - 6, "text-anchor": "middle" }); t.textContent = lab; svg.appendChild(t); }
        var hit = S("rect", { x: x, y: mT, width: bw, height: ph, fill: "transparent" }); svg.appendChild(hit);
        hit.addEventListener("pointermove", function (e) { MM.showTip(MM.tipBox(it.title, it.body), e.clientX, e.clientY); });
        hit.addEventListener("pointerdown", function (e) { MM.showTip(MM.tipBox(it.title, it.body), e.clientX, e.clientY); });
        hit.addEventListener("pointerleave", MM.hideTip);
      });
    }
    draw();
    if (window.ResizeObserver && !box._oaObs) { var lw = box.clientWidth; box._oaObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }); box._oaObs.observe(box); }
  }

  function glance(D) {
    CUR = D.occ.asOf.slice(0, 7);
    var Y = years(D), L = headYear(Y), y2000 = Y.filter(function (x) { return x.y === 2000; })[0], y2008 = Y.filter(function (x) { return x.y === 2008; })[0];
    $("g-adv").textContent = MM.num(L.adv / 1e6, 1); $("g-adv").appendChild(h("small", { text: "million" }));
    $("g-adv-say").textContent = "option contracts changed hands on the average trading day in " + L.y + (L.partial ? " so far" : "") + ", across every U.S. options exchange.";
    $("g-adv-delta").textContent = "That is " + times(L.adv, y2000.adv) + " the daily average of 2000 and " + times(L.adv, y2008.adv) + " that of 2008." + (L !== last(Y) ? " " + last(Y).y + " has " + last(Y).days + " trading days so far." : "");
    var B = D.cboe.rows, now = spxYear(B, CUR), y5 = String(+CUR.slice(0, 4) - 5) + CUR.slice(4), then = spxYear(B, y5);
    $("g-spx").textContent = MM.num(now.v / 1e6, 1); $("g-spx").appendChild(h("small", { text: "million" }));
    $("g-spx-say").textContent = "S&P 500 index option contracts a day on Cboe Options Exchange over the 12 months to " + monthLong(now.to) + ". Five years earlier the figure was " + mil(then.v) + ", so it is " + times(now.v, then.v) + " as many.";
    var r12 = ratio(D).filter(function (q) { return q.m < CUR; }).slice(-12), avg = r12.reduce(function (a, b) { return a + b.r; }, 0) / r12.length;
    $("g-sh").textContent = MM.pct(avg, 0);
    $("g-sh-say").textContent = "Stock and fund option contracts, counted as 100 shares each, equal this share of the shares traded: the average of the 12 monthly ratios to " + monthLong(last(r12).m) + ".";
    var st = $("stamp"); st.textContent = "";
    [["Contracts, all exchanges, through ", MM.day(D.occ.asOf)], ["Calls and puts through ", monthLong(last(D.cp.rows)[0])], ["Cboe Options Exchange through ", monthLong(last(D.cboe.rows)[0])]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: how many contracts, and growth ---- */
  function growth(D) {
    var Y = years(D), L = headYear(Y);
    bars($("years"), Y.map(function (x) {
      return { lab: String(x.y), v: x.adv / 1e6, color: C.all, faint: x.partial, title: x.y + (x.partial ? " so far" : ""), body: mil(x.adv, 2) + " contracts a day on average, over " + x.days + " trading days." };
    }), { fmt: function (v) { return MM.num(v, 0) + "M"; }, tick: function (it, i) { return it.lab % 10 === 0 || i === 0 ? it.lab : null; }, aria: "Average option contracts traded per day, each year since 1973. The table below has every year." });
    var peakDone = Y.filter(function (x) { return !x.partial; }).reduce(function (a, b) { return b.adv > a.adv ? b : a; });
    var y2010 = Y.filter(function (x) { return x.y === 2010; })[0], y2019 = Y.filter(function (x) { return x.y === 2019; })[0], since = 100 * (L.adv - y2019.adv) / (L.adv - Y[0].adv);
    $("years-read").textContent = "Listed options began trading in April 1973; that year the average was " + MM.num(Y[0].adv, 0) + " contracts a day. In " + L.y + (L.partial ? " so far" : "") + " the average is " + mil(L.adv) + " a day. Volume was " + mil(y2010.adv) + " a day in 2010 and " + mil(y2019.adv) + " in 2019: " + MM.pct(since, 0) + " of the rise in the daily average since 1973 came after 2019." + (L.partial && L.adv > peakDone.adv ? " " + L.y + " so far is above every full year on record." : " The busiest full year so far was " + peakDone.y + ", at " + mil(peakDone.adv) + " a day.");
    fillTable("years-tbl", Y.slice().reverse().map(function (x) { return [String(x.y) + (x.partial ? " (so far)" : ""), mil(x.adv, 2), MM.num(x.days, 0), MM.num((x.eq + x.ix) / 1e6, 0) + " million"]; }));
    /* the last year, day by day */
    var R = D.occ.recent, x = R.map(function (r) { return r[0]; }), tot = R.map(function (r) { return (r[1] + r[2]) / 1e6; });
    var avg = tot.reduce(function (a, b) { return a + b; }, 0) / tot.length, lo = R[tot.indexOf(Math.min.apply(null, tot))], hi = R[tot.indexOf(Math.max.apply(null, tot))];
    MM.line($("days"), { x: x, series: [{ name: "All options", color: C.all, v: tot }], mR: 150,
      fmt: function (v, axis) { return MM.num(v, axis ? 0 : 1) + "M"; }, xTick: function (lab, i) { return i > 0 && lab.slice(5, 7) !== x[i - 1].slice(5, 7) && +lab.slice(5, 7) % 3 === 1 ? MM.month(lab) : null; },
      tipTitle: function (lab) { return MM.day(lab); }, aria: "Option contracts traded each day over the last year. The table below has the last 15 days." });
    $("days-cap").textContent = "Contracts traded each trading day, " + MM.day(x[0]) + " to " + MM.day(last(x)) + ", in millions.";
    $("days-read").textContent = "Over these " + R.length + " trading days the average was " + MM.num(avg, 1) + " million contracts. The busiest was " + MM.day(hi[0]) + ", with " + mil(hi[1] + hi[2]) + ".";
    fillTable("days-tbl", R.slice(-15).reverse().map(function (r) { return [MM.day(r[0]), mil(r[1] + r[2], 2), mil(r[1], 2), mil(r[2], 2)]; }));
  }

  /* ---- Q2: what is traded ---- */
  function mix(D) {
    var M = months(D), x = M.map(function (m) { return m.m; }), cur = D.occ.asOf.slice(0, 7);
    MM.line($("kind"), { x: x, series: [{ name: "Stock and fund options", color: C.eq, v: M.map(function (m) { return m.eq / 1e6; }) }, { name: "Index options", color: C.ix, v: M.map(function (m) { return m.ix / 1e6; }) }], pad: 0, mR: 220,
      fmt: function (v, axis) { return MM.num(v, axis ? 0 : 1) + "M"; }, xTick: yearTick(x), tipTitle: function (lab) { return ml(lab); }, aria: "Average option contracts per day each month since 2008, stock and fund options and index options, all U.S. exchanges." });
    MM.key($("kind-key"), [[C.eq, "Stock and fund options", 1], [C.ix, "Index options", 1]]);
    var a = last12(D.occ.rows, cur), f = D.occ.rows.slice(0, 12);
    function ixShare(rows) { var e = 0, i = 0; rows.forEach(function (r) { e += r[2]; i += r[3]; }); return 100 * i / (e + i); }
    $("kind-read").textContent = "Over the 12 months to " + monthLong(last(a)[0]) + ", index options were " + MM.pct(ixShare(a), 1) + " of all contracts, against " + MM.pct(ixShare(f), 1) + " in 2008; stock and fund options were the other " + MM.pct(100 - ixShare(a), 1) + ". An index contract is usually much larger, so the count understates how much money index options cover.";
    fillTable("kind-tbl", M.slice(-12).reverse().map(function (m) { return [tm(m.m), mil(m.eq, 2), mil(m.ix, 2), MM.pct(100 * m.ix / m.adv, 1)]; }));

    /* Cboe Options Exchange alone: single stocks, funds, indexes */
    var B = D.cboe.rows, bx = B.map(function (r) { return r[0]; }), sh = function (r, k) { return 100 * r[k] / (r[2] + r[3] + r[4]); };
    MM.line($("cboe"), { x: bx, series: [{ name: "Index options", color: C.ix, v: B.map(function (r) { return sh(r, 4); }) }, { name: "Fund options", color: C.fund, v: B.map(function (r) { return sh(r, 3); }) }, { name: "Single-stock options", color: C.stock, v: B.map(function (r) { return sh(r, 2); }) }], pad: 0, mR: 200,
      fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: yearTick(bx), tipTitle: function (lab) { return ml(lab) + ", Cboe Options Exchange"; }, aria: "Share of contracts on Cboe Options Exchange by kind, monthly since July 2012." });
    MM.key($("cboe-key"), [[C.ix, "Index options", 1], [C.fund, "Fund options", 1], [C.stock, "Single-stock options", 1]]);
    var bl = last(B), b0 = B[0];
    $("cboe-read").textContent = "In " + ml(bl[0]) + ", index options were " + MM.pct(sh(bl, 4), 0) + " of the contracts on this one exchange, fund options " + MM.pct(sh(bl, 3), 0) + " and single-stock options " + MM.pct(sh(bl, 2), 0) + ". In " + monthLong(b0[0]) + " the three were " + MM.pct(sh(b0, 4), 0) + ", " + MM.pct(sh(b0, 3), 0) + " and " + MM.pct(sh(b0, 2), 0) + ". This exchange is the only home of the S&P 500 index options, so it leans toward index options far more than the market as a whole.";
    fillTable("cboe-tbl", B.slice(-12).reverse().map(function (r) { return [tm(r[0]), MM.pct(sh(r, 2), 1), MM.pct(sh(r, 3), 1), MM.pct(sh(r, 4), 1), mil((r[2] + r[3] + r[4]) / r[1], 2)]; }));

    /* calls and puts, OCC */
    var P = D.cp.rows, px = P.map(function (r) { return r[0]; });
    function cs(c, p) { return 100 * c / (c + p); }
    MM.line($("cp"), { x: px, series: [{ name: "Stock and fund options", color: C.eq, v: P.map(function (r) { return cs(r[2], r[3]); }) }, { name: "Index options", color: C.ix, v: P.map(function (r) { return cs(r[4], r[5]); }) }], zero: 50, pad: 50, mR: 220,
      fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: yearTick(px), tipTitle: function (lab) { return "Calls as a share of contracts, " + monthLong(lab); }, aria: "Calls as a share of all contracts each month since June 2017, stock and fund options and index options, all U.S. exchanges." });
    MM.key($("cp-key"), [[C.eq, "Stock and fund options", 1], [C.ix, "Index options", 1]]);
    var p12 = last12(P, cur), s = [0, 0, 0, 0]; p12.forEach(function (r) { for (var k = 0; k < 4; k++) s[k] += r[2 + k]; });
    var eqR = P.map(function (r) { return cs(r[2], r[3]); }), ixR = P.map(function (r) { return cs(r[4], r[5]); });
    $("cp-read").textContent = "Over the 12 months to " + monthLong(last(p12)[0]) + ", calls were " + MM.pct(cs(s[0], s[1]), 0) + " of stock and fund option contracts and " + MM.pct(cs(s[2], s[3]), 0) + " of index option contracts. Since " + monthLong(px[0]) + " the monthly figure has ranged from " + MM.pct(Math.min.apply(null, eqR), 0) + " to " + MM.pct(Math.max.apply(null, eqR), 0) + " for stock and fund options and from " + MM.pct(Math.min.apply(null, ixR), 0) + " to " + MM.pct(Math.max.apply(null, ixR), 0) + " for index options.";
    fillTable("cp-tbl", P.slice(-12).reverse().map(function (r) { return [tm(r[0]), MM.pct(cs(r[2], r[3]), 1), MM.pct(100 - cs(r[2], r[3]), 1), MM.pct(cs(r[4], r[5]), 1), MM.pct(100 - cs(r[4], r[5]), 1)]; }));
  }

  /* ---- Q3: S&P 500 index options and same-day contracts ---- */
  function spx(D) {
    var z = D.zdte;
    $("z-num").textContent = MM.pct(z.pct, 0);
    $("z-say").textContent = "of S&P 500 index option volume is in contracts that expire on the day they trade. This is Cboe’s own statement on its product page, undated, read on " + MM.day(z.read) + ". Cboe does not say which period it covers and publishes no history of it, so we cannot chart it or check it.";
    var B = D.cboe.rows.filter(function (r) { return r[0] < CUR; }), x = B.map(function (r) { return r[0]; }), v = B.map(function (r) { return r[5] / r[1] / 1e6; });
    MM.line($("spx"), { x: x, series: [{ name: "S&P 500 index options", color: C.ix, v: v }], pad: 0, mR: 190,
      fmt: function (q, axis) { return MM.num(q, axis ? 1 : 2) + "M"; }, xTick: yearTick(x), tipTitle: function (lab) { return ml(lab); }, aria: "Average S&P 500 index option contracts per day on Cboe, monthly since July 2012." });
    var L = last(B), f = B[0], y22 = B.filter(function (r) { return r[0] === "2022-01"; })[0], c12 = last12(B, D.occ.asOf.slice(0, 7)), sp = 0, ix = 0;
    c12.forEach(function (r) { sp += r[5]; ix += r[4]; });
    $("spx-read").textContent = "S&P 500 index options averaged " + mil(L[5] / L[1], 2) + " contracts a day in " + ml(L[0]) + ", against " + mil(y22[5] / y22[1], 2) + " in January 2022 and " + mil(f[5] / f[1], 2) + " in " + monthLong(f[0]) + ". Over the 12 months to " + monthLong(last(c12)[0]) + " they were " + MM.pct(100 * sp / ix, 0) + " of all index option contracts on Cboe Options Exchange.";
    fillTable("spx-tbl", B.slice(-12).reverse().map(function (r) { return [tm(r[0]), mil(r[5] / r[1], 2), MM.pct(100 * r[5] / r[4], 1)]; }));
  }

  /* ---- Q4: options and shares ---- */
  function ratio(D) {
    var sh = {}; D.shares.rows.forEach(function (r) { sh[r[0]] = r[2] / r[1]; });
    return D.occ.rows.filter(function (r) { return sh[r[0]]; }).map(function (r) { var o = 100 * r[2] / r[1]; return { m: r[0], o: o, s: sh[r[0]], r: 100 * o / sh[r[0]] }; });
  }
  function shares(D) {
    var R = ratio(D).filter(function (q) { return q.m < CUR; }), x = R.map(function (q) { return q.m; });
    MM.line($("ratio"), { x: x, series: [{ name: "Shares in option contracts", color: C.eq, v: R.map(function (q) { return q.r; }) }], pad: 0, mR: 210,
      fmt: function (v, axis) { return MM.pct(v, 0); }, xTick: yearTick(x), tipTitle: function (lab) { return ml(lab); }, aria: "Shares represented by stock and fund option contracts as a share of shares traded, monthly since 2010." });
    var done = R.filter(function (q) { return q.m < CUR; }), L = last(done), f = R[0], hi = R.reduce(function (a, b) { return b.r > a.r ? b : a; });
    $("ratio-read").textContent = "In " + monthLong(L.m) + ", stock and fund option contracts stood for " + MM.num(L.o / 1e9, 1) + " billion shares a day, against " + MM.num(L.s / 1e9, 1) + " billion shares actually traded: " + MM.pct(L.r, 0) + ". In " + monthLong(f.m) + " it was " + MM.pct(f.r, 0) + ". The highest month was " + monthLong(hi.m) + ", at " + MM.pct(hi.r, 0) + ".";
    fillTable("ratio-tbl", R.slice(-12).reverse().map(function (q) { return [tm(q.m), MM.num(q.o / 1e9, 2) + " billion", MM.num(q.s / 1e9, 2) + " billion", MM.pct(q.r, 0)]; }));
  }

  /* ---- Q5: busiest days ---- */
  function busiest(D) {
    var T = D.occ.top, max = T[0][1] + T[0][2], list = $("top"); list.textContent = "";
    T.forEach(function (r, i) {
      var t = r[1] + r[2], li = h("li"), row = h("div", { cls: "sm-row oa-day", tabindex: 0 });
      row.appendChild(h("span", { cls: "rk", text: String(i + 1) }));
      row.appendChild(h("span", { cls: "nm", text: MM.day(r[0]) }));
      row.appendChild(h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (100 * t / max).toFixed(1) + "%;background:" + C.all }), h("b", { text: mil(t) })));
      MM.tipOn(row, function () { return MM.tipBox(MM.day(r[0]), mil(r[1], 2) + " stock and fund option contracts and " + mil(r[2], 2) + " index option contracts."); });
      li.appendChild(row); list.appendChild(li);
    });
    var yrs = {}; T.forEach(function (r) { yrs[r[0].slice(0, 4)] = (yrs[r[0].slice(0, 4)] || 0) + 1; });
    var ys = Object.keys(yrs).sort(), rec = D.occ.recent, avg = rec.reduce(function (a, r) { return a + r[1] + r[2]; }, 0) / rec.length;
    var ly = +D.occ.asOf.slice(0, 4), inTwo = T.filter(function (r) { return +r[0].slice(0, 4) >= ly - 1; }).length, fri = 0, third = 0;
    /* monthly expiration: the third Friday, or the Thursday before it when that Friday is a market holiday (not an OCC trading day) */
    var open = {}; rec.forEach(function (r) { open[r[0]] = 1; });
    T.forEach(function (r) {
      var p = r[0].split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), wd = d.getUTCDay(), dd = +p[2];
      if (wd === 5) { fri++; if (dd >= 15 && dd <= 21) third++; }
      else if (wd === 4 && dd >= 14 && dd <= 20) { var f = new Date(d.getTime() + 864e5).toISOString().slice(0, 10); if (f >= rec[0][0] && f <= D.occ.asOf && !open[f]) third++; }
    });
    $("top-read").textContent = "Raw counts mostly reflect growth: " + inTwo + " of the " + T.length + " busiest days since 2008 fell in " + (ly - 1) + " or " + ly + ". " + fri + " of the " + T.length + " were Fridays, and " + third + " were monthly expiration days (the third Friday, or the day before when that Friday is a market holiday). The busiest, " + MM.day(T[0][0]) + ", saw " + MM.num(100 * max / avg - 100, 0) + "% more contracts than the average day of the last year.";
    $("top-cap").textContent = "Option contracts traded on the " + T.length + " busiest days in OCC’s daily record, which begins in January 2008. All U.S. exchanges.";
  }

  MM.load("../data/options-activity.json", [glance, growth, mix, spx, shares, busiest]);
})();
