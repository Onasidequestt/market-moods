/* daily-checkbook page: reads ../data/daily-checkbook.json and draws everything. Uses MM from tools-shared/kit.js.
   All values arrive in millions of dollars, as the Treasury publishes them. Group names and the line-to-group
   mapping come from the data file (research-src/daily-checkbook/fetch.py holds them); this file adds no numbers. */
/*eq-start*/
/* How a gap (or a surplus) was covered. g = money out - money in, net = debt sold - debt repaid, ch = change in the
   cash balance. The identity is g = net - ch. Returns the two terms in an order that reads as a true sum, for
   every mix of signs: |g| = first (+ or -) second. build.mjs tests this with made-up numbers on every build. */
function dcCover(g, net, ch) {
  var sg = g >= 0 ? 1 : -1, a = sg * net, b = -sg * ch;
  var A = { k: "debt", v: Math.abs(net), sign: a >= 0 ? 1 : -1, lab: net >= 0 ? "Borrowed, after repayments" : "Debt paid down, after new sales" };
  var B = { k: "cash", v: Math.abs(ch), sign: b >= 0 ? 1 : -1, lab: ch === 0 ? "No change in the cash balance" : ch < 0 ? "Taken from the cash balance" : "Added to the cash balance" };
  var t = A.sign >= B.sign ? [A, B] : [B, A];
  return { head: g >= 0 ? "gap" : "surplus", total: Math.abs(g), terms: t, lead: t[0].sign < 0 ? "−" : "", op: t[1].sign >= 0 ? "+" : "−", off: Math.abs(g) - (t[0].sign * t[0].v + t[1].sign * t[1].v) };
}
/*eq-end*/
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var WDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var C = { cin: "var(--dc-in)", cout: "var(--dc-out)", debt: "var(--dc-debt)", int: "var(--dc-int)", cus: "var(--dc-cus)", rest: "var(--c-rest)", disc: "var(--dc-discbg)", full: "var(--dc-intfull)" };
  var D, dd, Y, N, L, S, FY, F0, GN = { dep: {}, wd: {} }, PER = [], per = 0;

  /* millions of dollars -> "$1.36 trillion" / "$166.4 billion" / "$316 million" (short: T / B / M) */
  function money(m, short) {
    var a = Math.abs(m), neg = m < 0 ? "−" : "";
    if (a >= 999950) return neg + "$" + MM.num(a / 1e6, 2) + (short ? "T" : " trillion");
    if (a >= 999.5) return neg + "$" + MM.num(a / 1e3, 1) + (short ? "B" : " billion");
    return neg + "$" + MM.num(a, 0) + (short ? "M" : " million");
  }
  function bn(m, dec) { return (m < 0 ? "−" : "") + "$" + MM.num(m / 1e3, dec == null ? 0 : dec) + "B"; }
  /* axis labels: "$0", "$500B", "$1.5T"; anything else: money() */
  function axis(q) { var a = Math.abs(q); return q === 0 ? "$0" : (q < 0 ? "−" : "") + "$" + (a >= 1e6 ? String(+(a / 1e6).toFixed(2)) + "T" : String(+(a / 1e3).toFixed(1)) + "B"); }
  function fmt(q, ax) { return ax ? axis(q) : money(q, true); }
  function pct(v) { return MM.pct(v, 1); }
  function fyOf(d) { return +d.slice(0, 4) + (d.slice(5, 7) >= "10" ? 1 : 0); }
  function longDay(d) { var p = d.split("-"); return MONTHS[+p[1] - 1] + " " + (+p[2]) + ", " + p[0]; }
  function weekDay(d) { var p = d.split("-"); return WDAY[new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay()] + ", " + longDay(d); }
  function lower(t) { return /^(Medica|Social|Supplemental|Defense|Veterans|Federal Reserve|Postal|Education|Transportation|Homeland|Thrift|State|Agriculture|Energy|Housing)/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1); }
  function the(t) { return /^(Defense|Education|Transportation|State|Agriculture|Energy|Housing and Urban Development) Department|^Postal Service|^Thrift/.test(t) ? "the " + t : lower(t); }
  /* a group's name inside a sentence */
  function say(side, k) {
    if (k === "defense") return "the Defense Department lines";
    if (k === "unclass") return (side === "dep" ? "deposits" : "payments") + " the Treasury has not yet sorted (“Unclassified”)";
    if (k === "tsp") return "the Thrift Savings Plan";
    if (k === "interest") return "interest paid in cash";
    return the(GN[side][k]);
  }
  /* interest counted with the discount on Treasury bills sold (Table III-B). The discount is never part of money out. */
  function full(o) { return o.wd.interest + o.disc; }
  /* tooltips: MM.tipOn covers the mouse and the keyboard; a tap or click pins the tip until the next tap elsewhere */
  var pinned = null;
  function tipOn(el, make) {
    MM.tipOn(el, make);
    el.addEventListener("click", function () { var r = el.getBoundingClientRect(); MM.showTip(make(), r.left + Math.min(r.width / 2, 160), r.top); pinned = el; });
  }
  document.addEventListener("pointerdown", function (e) { if (pinned && !pinned.contains(e.target)) { pinned = null; MM.hideTip(); } }, true);
  /* one tab stop for a list of rows; the arrow keys, Home and End move inside it */
  function rove(box, label) {
    var rows = Array.prototype.slice.call(box.children).filter(function (r) { return r.hasAttribute("tabindex"); });
    box.setAttribute("role", "list"); if (label) box.setAttribute("aria-label", label + " Use the arrow keys to move through the rows.");
    rows.forEach(function (r, i) { r.setAttribute("tabindex", i ? "-1" : "0"); r.setAttribute("role", "listitem"); });
    if (box._dcRove) return; box._dcRove = true;
    box.addEventListener("keydown", function (e) {
      var rs = Array.prototype.slice.call(box.children).filter(function (r) { return r.hasAttribute("tabindex"); }), i = rs.indexOf(document.activeElement), j = i;
      if (i < 0) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") j = Math.min(rs.length - 1, i + 1); else if (e.key === "ArrowUp" || e.key === "ArrowLeft") j = Math.max(0, i - 1);
      else if (e.key === "Home") j = 0; else if (e.key === "End") j = rs.length - 1; else return;
      e.preventDefault(); rs.forEach(function (r, q) { r.setAttribute("tabindex", q === j ? "0" : "-1"); }); rs[j].focus();
    });
  }
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  /* "48 cents" or "$1.05" for each dollar of b */
  function perDollar(a, b) { var c = Math.round(100 * a / b); return c < 100 ? c + " cents" : "$" + (c / 100).toFixed(2); }
  function observe(box, draw) {
    if (window.ResizeObserver && !box._dcObs) { var lw = box.clientWidth; box._dcObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._dcDraw(); } }); box._dcObs.observe(box); }
    box._dcDraw = draw;
  }
  function srcLine(id, through) { $(id).textContent = "Data through " + longDay(through || D.through) + "."; }
  function keys(side) { return D.groups[side].map(function (g) { return g[0]; }); }

  /* one period's figures: cin / cout leave out debt sold and repaid */
  function snap(i) {
    var o = { cin: Y["in"][i] - Y.debtIn[i], cout: Y.out[i] - Y.debtOut[i], debtIn: Y.debtIn[i], debtOut: Y.debtOut[i], close: dd.close[i], open: D.fyOpen[String(fyOf(dd.d[i]))], disc: Y.billDisc[i], checks: Y.refundChecks[i], dep: {}, wd: {} };
    keys("dep").forEach(function (k) { o.dep[k] = Y.dep[k][i]; }); keys("wd").forEach(function (k) { o.wd[k] = Y.wd[k][i]; });
    return o;
  }
  function year(f) { var v = D.years[f]; return v ? { cin: v["in"] - v.debtIn, cout: v.out - v.debtOut, debtIn: v.debtIn, debtOut: v.debtOut, open: v.open, close: v.close, disc: v.billDisc, checks: v.refundChecks, dep: v.dep, wd: v.wd } : null; }

  function prep(X) {
    D = X; dd = D.days; Y = dd.ytd; N = dd.d.length; L = N - 1; FY = D.fy;
    D.groups.dep.forEach(function (g) { GN.dep[g[0]] = g[1]; }); D.groups.wd.forEach(function (g) { GN.wd[g[0]] = g[1]; });
    F0 = 0; while (F0 < L && fyOf(dd.d[F0]) !== FY) F0++;      // first statement day of the current fiscal year
    /* the same point last year: the last statement on or before the same calendar date one year earlier */
    var p = D.through.split("-"), tgt = (+p[0] - 1) + "-" + p[1] + "-" + (p[1] === "02" && p[2] === "29" ? "28" : p[2]); S = null;
    for (var i = 0; i < F0; i++) if (dd.d[i] <= tgt && fyOf(dd.d[i]) === FY - 1) S = i;
    PER = [{ id: "cur", label: "Fiscal " + FY + " so far", span: "October 1, " + (FY - 1) + " to " + longDay(D.through), v: snap(L), cmp: S == null ? null : snap(S),
      cmpName: S == null ? "" : "the same point a year earlier (October 1, " + (FY - 2) + " to " + longDay(dd.d[S]) + ")", cmpKey: "Same point a year earlier", through: D.through }];
    Object.keys(D.years).sort().reverse().forEach(function (f) {
      PER.push({ id: f, label: "Fiscal " + f, span: "October 1, " + (+f - 1) + " to September 30, " + f + ", the whole fiscal year", v: year(f), cmp: year(String(+f - 1)), cmpName: "fiscal " + (+f - 1), cmpKey: "Fiscal " + (+f - 1), through: D.years[f].end });
    });
  }

  function glance() {
    var st = $("stamp"), v = PER[0].v, c = PER[0].cmp, gap = v.cout - v.cin; st.textContent = "";
    [["Latest statement: ", longDay(D.through)], ["Fiscal " + FY + " began ", "October 1, " + (FY - 1)], ["A new statement each business day, about 4 p.m. Eastern", ""]].forEach(function (q) { st.appendChild(h("li", null, q[0], q[1] ? h("b", { text: q[1] }) : null)); });
    var days = Math.round((Date.now() - Date.parse(D.through + "T21:00:00Z")) / 864e5);
    if (days > 7) { $("stale").hidden = false; $("stale").textContent = "The latest statement on this page is for " + longDay(D.through) + ", " + days + " days ago. Newer statements have not been read yet, so the figures below stop at that date."; }
    $("g-gap-lab").textContent = (gap >= 0 ? "Paid out beyond what came in" : "Came in beyond what was paid out") + ", fiscal " + FY + " so far";
    $("g-gap").textContent = money(Math.abs(gap), true);
    $("g-gap-say").textContent = money(v.cout) + " went out and " + money(v.cin) + " came in between October 1, " + (FY - 1) + " and " + longDay(D.through) + ", not counting debt sold or repaid.";
    if (c) { var g2 = c.cout - c.cin; $("g-gap-delta").textContent = "At the same point a year earlier, " + (g2 >= 0 ? money(g2) + " more had gone out than had come in." : money(-g2) + " more had come in than had gone out."); }
    $("g-int-lab").textContent = "Interest on the debt, fiscal " + FY + " so far";
    $("g-int").textContent = money(full(v), true);
    $("g-int-a").textContent = money(v.wd.interest, true); $("g-int-b").textContent = money(v.disc, true);
    $("g-int-say").textContent = "Interest paid in cash, mostly on notes and bonds: " + money(v.wd.interest) + ". Counting the discount on Treasury bills as well: " + money(full(v)) + ". Bills are sold for less than they pay back, and the difference is the interest. Over the same days the Defense Department lines came to " + money(v.wd.defense) + " and Medicare to " + money(v.wd.medicare) + ".";
    var ch = v.close - v.open;
    $("g-bal").textContent = money(v.close, true);
    $("g-bal-say").textContent = "in the Treasury General Account at the close of " + longDay(D.through) + ", " + (ch === 0 ? "the same as" : money(Math.abs(ch)) + (ch > 0 ? " more than" : " less than")) + " when the fiscal year began.";
  }

  /* ---- ranked bars: rows = [{name, v, extra, extraName, cmp, color, sub}]; extra is a second, hatched part stacked on the bar ---- */
  function barRows(box, rows, total, P, what, label) {
    var max = 0; rows.forEach(function (r) { max = Math.max(max, r.v + (r.extra || 0), r.cmp || 0); }); box.textContent = "";
    rows.forEach(function (r) {
      var bar = h("span", { cls: "dc-bar" }, h("i", { cls: r.extra ? "dc-first" : "", style: "--dc-w:" + Math.max(0, r.v / max).toFixed(4) + ";background:" + r.color }));
      if (r.extra) bar.appendChild(h("i", { cls: "dc-x", style: "--dc-w:" + Math.max(0, r.extra / max).toFixed(4) }));
      if (r.cmp != null) bar.appendChild(h("u", { style: "--dc-t:" + Math.max(0, r.cmp / max).toFixed(4) }));
      var all = r.v + (r.extra || 0);
      var row = h("div", { cls: "dc-row" + (total ? "" : " dc-noshare"), tabindex: 0 }, h("span", { cls: "dc-nm", text: r.name }), bar, h("span", { cls: "dc-val" }, h("b", { text: money(all, true) }), total ? h("em", { text: pct(100 * r.v / total) }) : null));
      if (r.sub) row.appendChild(h("span", { cls: "dc-sub", text: r.sub }));
      tipOn(row, function () {
        return MM.tipBox(r.name, money(all) + ", " + P.label.replace(/^F/, "f") + (total ? ": " + pct(100 * r.v / total) + " of " + what + "." : "."),
          r.extra ? money(r.v) + " paid in cash and " + money(r.extra) + " " + r.extraName + "." : null,
          r.cmp != null ? money(r.cmp) + " in " + P.cmpName + (r.cmp > 0 ? ": " + MM.signed(100 * (all / r.cmp - 1)) + "." : ".") : null, r.tip || null);
      });
      box.appendChild(row);
    });
    rove(box, label);
  }
  function sideRows(side, P, color) {
    var oth = D.recent[side].filter(function (x) { return x[1] === "other"; }), big = oth.slice().sort(function (p, q) { return (q[2] || 0) - (p[2] || 0); })[0];
    var rows = keys(side).filter(function (k) { return k !== "other"; }).map(function (k) { return { k: k, name: GN[side][k], v: P.v[side][k], cmp: P.cmp ? P.cmp[side][k] : null, color: color }; });
    rows.sort(function (a, b) { return b.v - a.v; });
    rows.forEach(function (r) {
      if (r.k === "unclass") r.sub = "The Treasury’s own line for " + (side === "dep" ? "deposits" : "payments") + " it has not yet sorted onto an agency’s line.";
      if (r.k === "tsp") r.sub = side === "dep" ? "Federal workers’ retirement savings going into the plan." : "Federal workers’ retirement savings coming out of the plan, to be invested or paid to savers.";
      if (side === "wd" && r.k === "refunds") r.sub = "Direct deposit only. Refunds sent as paper checks: " + money(P.v.checks, true) + " issued, reported in another table (Table V) and not added to this row or to the total.";
      if (side === "wd" && r.k === "interest") r.sub = "Cash interest only. The discount on Treasury bills sold, " + money(P.v.disc, true) + ", is interest too. It is not a line of this table and is not in the total: see Question 2.";
      if (side === "dep" && r.k === "direct") r.sub = "Estimated and final payments people send in themselves. Includes self-employment tax.";
    });
    rows.push({ k: "other", name: (P.id === "cur" ? oth.length + " other lines" : "All other lines"), v: P.v[side].other, cmp: P.cmp ? P.cmp[side].other : null, color: C.rest,
      sub: (P.id === "cur" && big ? "The largest is “" + big[0] + "”, " + money(big[2], true) + ". " : "") + "Every line is listed at the end of this page." });
    return rows;
  }
  function flows() {
    var P = PER[per], inR = sideRows("dep", P, C.cin), outR = sideRows("wd", P, C.cout);
    Array.prototype.forEach.call($("per").children, function (b, i) { b.setAttribute("aria-pressed", i === per ? "true" : "false"); });
    $("per-span").textContent = P.label + ": " + P.span + ".";
    $("in-cap").textContent = money(P.v.cin) + " in all, not counting debt sold. Each bar is one group and its share of that total.";
    $("out-cap").textContent = money(P.v.cout) + " in all, not counting debt repaid. Each bar is one group and its share of that total.";
    ["in-key", "out-key"].forEach(function (id, i) {
      var k = $(id); k.textContent = ""; k.appendChild(h("li", null, h("i", { style: "background:" + (i ? C.cout : C.cin) }), P.label));
      if (P.cmp) k.appendChild(h("li", null, h("i", { cls: "dc-tick" }), P.cmpKey));
    });
    barRows($("in-rows"), inR, P.v.cin, P, "the money that came in", "Money that came in, by group, largest first."); barRows($("out-rows"), outR, P.v.cout, P, "the money that went out", "Money that went out, by group, largest first.");
    function top(rows, tot, sd) { return list(rows.slice(0, 3).map(function (r) { return say(sd, r.k) + " (" + pct(100 * r.v / tot) + ")"; })); }
    var wh = inR.filter(function (r) { return r.k === "withheld" || r.k === "direct" || r.k === "corporate"; }).reduce(function (a, r) { return a + r.v; }, 0);
    $("in-read").textContent = "The three largest sources were " + top(inR, P.v.cin, "dep") + ". Income and payroll taxes of all three kinds, withheld, paid directly and corporate, made up " + pct(100 * wh / P.v.cin) + " of the money that came in.";
    var big = outR.filter(function (r) { return r.k === "ss" || r.k === "medicare" || r.k === "medicaid"; }).reduce(function (a, r) { return a + r.v; }, 0);
    $("out-read").textContent = "The three largest groups of payments were " + top(outR, P.v.cout, "wd") + ". Social Security, Medicare and Medicaid together made up " + pct(100 * big / P.v.cout) + " of the money that went out, and interest paid in cash " + pct(100 * P.v.wd.interest / P.v.cout) + ".";
    srcLine("in-src", P.through); srcLine("out-src", P.through);
  }
  function periods() {
    var box = $("per"); box.textContent = "";
    PER.forEach(function (P, i) { var b = h("button", { type: "button", text: P.label }); b.addEventListener("click", function () { per = i; flows(); }); box.appendChild(b); });
    flows();
  }

  /* ---- Q2: interest beside other payments, and beside customs ---- */
  function interest() {
    var P = PER[0], v = P.v, c = P.cmp, ks = ["interest", "ss", "medicare", "medicaid", "defense"], F = full(v);
    function intRow(nm) { return { k: "interest", name: nm, v: v.wd.interest, extra: v.disc, extraName: "of discount on Treasury bills sold", cmp: c ? full(c) : null, color: C.int, sub: money(v.wd.interest, true) + " paid in cash + " + money(v.disc, true) + " discount on Treasury bills sold" }; }
    var rows = ks.map(function (k) { return k === "interest" ? intRow("Interest on the debt") : { k: k, name: GN.wd[k], v: v.wd[k], cmp: c ? c.wd[k] : null, color: C.rest }; }).sort(function (a, b) { return (b.v + (b.extra || 0)) - (a.v + (a.extra || 0)); });
    var cap = P.label + ", " + P.span + "." + (c ? " The mark on each bar is the same point a year earlier." : "");
    $("cmp-cap").textContent = cap; $("cus-cap").textContent = cap;
    var keyI = [[C.int, "Interest paid in cash, mostly on notes and bonds"], [C.disc, "Discount on Treasury bills sold (Table III-B; not a payment line, not in money out)"]];
    MM.key($("cmp-key"), keyI.concat([[C.rest, "Other payments"]])); MM.key($("cus-key"), [[C.cus, "Customs deposits"]].concat(keyI));
    if (c) [$("cmp-key"), $("cus-key")].forEach(function (k) { k.appendChild(h("li", null, h("i", { cls: "dc-tick" }), "Same point a year earlier")); });
    barRows($("cmp-rows"), rows, 0, P, "", "Interest beside four other payments, largest first.");
    var rank = rows.map(function (r) { return r.k; }).indexOf("interest"), ord = ["largest", "second largest", "third largest", "fourth largest", "smallest"];
    var cashRank = ks.map(function (k) { return v.wd[k]; }).sort(function (a, b) { return b - a; }).indexOf(v.wd.interest);
    $("cmp-read").textContent = "Interest paid in cash came to " + money(v.wd.interest) + ". The discount on Treasury bills sold came to " + money(v.disc) + ": bills are sold for less than they pay back, and the difference is the interest. Together that is " + money(F) + ", the " + ord[rank] + " of these five" + (cashRank !== rank ? " (cash interest alone would be the " + ord[cashRank] + ")" : "") + ". " +
      "For each dollar of Social Security benefits, " + perDollar(F, v.wd.ss) + " went to interest counted this way (" + perDollar(v.wd.interest, v.wd.ss) + " on cash interest alone). For each dollar on the Defense Department lines, " + perDollar(F, v.wd.defense) + " (" + perDollar(v.wd.interest, v.wd.defense) + "). For each dollar of Medicare, " + perDollar(F, v.wd.medicare) + " (" + perDollar(v.wd.interest, v.wd.medicare) + ")." +
      (c ? " At the same point a year earlier: " + money(c.wd.interest) + " in cash and " + money(c.disc) + " of bill discount, " + money(full(c)) + " together." : "");
    barRows($("cus-rows"), [{ name: GN.dep.customs + " (came in)", v: v.dep.customs, cmp: c ? c.dep.customs : null, color: C.cus }, intRow("Interest on the debt (cost)")], 0, P, "", "Customs deposits beside interest.");
    $("cus-read").textContent = "Customs deposits came to " + money(v.dep.customs) + ": " + perDollar(v.dep.customs, F) + " for each dollar of interest with the bill discount, or " + perDollar(v.dep.customs, v.wd.interest) + " for each dollar of cash interest alone." +
      (c ? " At the same point a year earlier customs deposits were " + money(c.dep.customs) + ": " + perDollar(c.dep.customs, full(c)) + " and " + perDollar(c.dep.customs, c.wd.interest) + "." : "");
    ["cmp-src", "cus-src", "run-src", "yr-src"].forEach(function (id) { srcLine(id); });
    /* running totals through the fiscal year */
    var x = dd.d.slice(F0), a = Y.wd.interest.slice(F0), b = Y.dep.customs.slice(F0), af = a.map(function (q, i) { return q + Y.billDisc[F0 + i]; });
    if (x.length < 2) $("run-panel").hidden = true;
    else {
      MM.key($("run-key"), [[C.full, "Interest with the bill discount: " + money(af[af.length - 1], true), 1], [C.int, "Interest paid in cash: " + money(a[a.length - 1], true), 1], [C.cus, "Customs deposits: " + money(b[b.length - 1], true), 1]]);
      MM.line($("run-chart"), { x: x, series: [{ name: "With bills", color: C.full, v: af }, { name: "Cash interest", color: C.int, v: a }, { name: "Customs", color: C.cus, v: b }], pad: 0, zero: 0, mR: 170, fmt: fmt, xTick: monthTick(x, $("run-chart"), 170), tipTitle: function (lab) { return "October 1 to " + MM.day(lab); },
        aria: "Running totals of interest and customs deposits since October 1, " + (FY - 1) + ". Interest paid in cash reaches " + money(a[a.length - 1]) + ", interest with the discount on Treasury bills " + money(af[af.length - 1]) + " and customs " + money(b[b.length - 1]) + " by " + longDay(D.through) + "." });
      var best = 0, bi = 1; for (var i = 1; i < a.length; i++) if (a[i] - a[i - 1] > best) { best = a[i] - a[i - 1]; bi = i; }
      $("run-read").textContent = "Customs deposits arrive a little every day. Cash interest is paid in lumps, because most Treasury notes and bonds pay interest on the 15th or the last day of a month. The largest single step so far this fiscal year was " + money(best) + " in the statement for " + longDay(x[bi]) + ". The bill discount is counted on the day a bill is sold, so the upper line climbs between those steps.";
    }
    /* fiscal year by fiscal year */
    var fys = Object.keys(D.years).sort(), head = h("tr", null, h("th", { text: "Line" }));
    fys.forEach(function (f) { head.appendChild(h("th", { cls: "n", text: "Fiscal " + f })); });
    if (c) head.appendChild(h("th", { cls: "n", text: "Fiscal " + (FY - 1) + " to " + MM.dayShort(dd.d[S]) })); head.appendChild(h("th", { cls: "n", text: "Fiscal " + FY + " to " + MM.dayShort(D.through) }));
    $("yr-head").textContent = ""; $("yr-head").appendChild(head);
    var tb = $("yr-tbl"); tb.textContent = "";
    function cell(o, q) { return q[0] === "x" ? (q[1] === "disc" ? o.disc : full(o)) : o[q[0]][q[1]]; }
    [["wd", "interest", "Interest paid in cash"], ["x", "disc", "Discount on Treasury bills sold (Table III-B)"], ["x", "full", "Interest with the bill discount"], ["wd", "ss"], ["wd", "medicare"], ["wd", "medicaid"], ["wd", "defense"], ["dep", "customs"]].forEach(function (q) {
      var tr = h("tr", { cls: q[1] === "full" ? "dc-tot" : "" }, h("td", { text: q[2] || GN[q[0]][q[1]] + (q[0] === "dep" ? " (came in)" : "") }));
      fys.forEach(function (f) { tr.appendChild(h("td", { cls: "n", text: money(cell(year(f), q), true) })); });
      if (c) tr.appendChild(h("td", { cls: "n", text: money(cell(c, q), true) })); tr.appendChild(h("td", { cls: "n", text: money(cell(v, q), true) }));
      tb.appendChild(tr);
    });
    $("yr-cap").textContent = "Whole fiscal years from fiscal " + fys[0] + ", then this fiscal year so far" + (c ? " beside the same point a year earlier" : "") + ". The last " + (c ? "two columns cover" : "column covers") + " part of a year only. The bill discount is not a payment line and is in no money-out total.";
    if (fys.length > 1) {
      var f0 = fys[0], f1 = fys[fys.length - 1], y0 = year(f0), y1 = year(f1);
      $("yr-read").textContent = "Interest with the bill discount was " + money(full(y0)) + " in fiscal " + f0 + " and " + money(full(y1)) + " in fiscal " + f1 + " (cash interest alone: " + money(y0.wd.interest) + " and " + money(y1.wd.interest) + "). The Defense Department lines were " + money(y0.wd.defense) + " and " + money(y1.wd.defense) + ". Customs deposits were " + money(y0.dep.customs) + " and " + money(y1.dep.customs) + ".";
    }
    var note = "What counts as interest here. The statement’s interest line, “Interest on Treasury Securities”, is interest paid in cash, mostly the twice-yearly payments on notes and bonds. Treasury bills pay no separate interest: they are sold for less than they pay back, and the difference is the interest. The Treasury reports that discount in Table III-B of the statement, counted on the day a bill is sold. It is not a withdrawal line of Table II, so it is in no money-out total on this page. We show it beside the interest line so that the comparisons do not leave out the cost of bills.";
    $("int-note").textContent = note; $("n-int").textContent = note.replace("What counts as interest here. ", "");
  }
  /* month labels for a daily axis. Works out, from the measured width of the labels, how many months to skip so that
     no two labels touch; the first label of each calendar year carries the year. */
  function monthTick(x, box, mR) {
    var keep = {};
    function plan() {
      var w = Math.max(300, box.clientWidth), small = w < 560, mL = 52, pw = w - mL - (small ? 14 : mR), n = x.length, c = [], i, out = {};
      var t = box.querySelector("svg text"), cv = monthTick.cv || (monthTick.cv = document.createElement("canvas").getContext("2d")), fs = t ? getComputedStyle(t) : null;
      if (cv && fs) cv.font = fs.fontWeight + " " + fs.fontSize + " " + fs.fontFamily;
      function width(lab) { var m = cv && fs ? cv.measureText(lab).width : 0; return Math.max(m, lab.length * 6.4) + 2; }
      for (i = 0; i < n; i++) if (!i || x[i - 1].slice(0, 7) !== x[i].slice(0, 7)) c.push(i);
      [1, 2, 3, 4, 6, 12, 24].some(function (k) {
        var right = -1e9, lastPx = -1e9, yr = "", ok = true; out = {};
        for (var j = 0; j < c.length && ok; j += k) {
          i = c[j]; var lab = MONTHS[+x[i].slice(5, 7) - 1].slice(0, 3), withYr = x[i].slice(0, 4) !== yr; if (withYr) lab += " " + x[i].slice(0, 4);
          var px = mL + pw * i / (n - 1), tw = width(lab), l = i === 0 ? px : px - tw / 2;
          if (l + tw > w - 2) continue;                                   // would run off the right edge: leave this one out
          if (l < right + 10 || px - lastPx < 44) { ok = false; break; }   // 44 px is the chart kit's own minimum
          out[i] = lab; right = l + tw; lastPx = px; if (withYr) yr = x[i].slice(0, 4);
        }
        return ok;
      });
      return out;
    }
    return function (lab, i) { if (i === 0) keep = plan(); return keep[i] == null ? null : keep[i]; };
  }

  /* ---- Q3: this year against the same point last year ---- */
  function versus() {
    var P = PER[0], v = P.v, c = P.cmp;
    if (!c) { $("versus").hidden = true; return; }
    $("vs-lede").textContent = "Fiscal " + FY + " through " + longDay(D.through) + ", beside fiscal " + (FY - 1) + " through " + longDay(dd.d[S]) + ". Groups are in order of the size of the change in dollars, with the row of other lines last.";
    function side(sd, boxId, color, capId, keyId, readId, tot, tot0, word) {
      var rows = keys(sd).map(function (k) { return { k: k, name: GN[sd][k], v: v[sd][k], c: c[sd][k] }; }).sort(function (a, b) { return (a.k === "other") - (b.k === "other") || Math.abs(b.v - b.c) - Math.abs(a.v - a.c); });
      var max = 0, box = $(boxId), SHOW = 8, more = null; rows.forEach(function (r) { max = Math.max(max, r.v, r.c); }); box.textContent = "";
      if (rows.length > SHOW + 2) { more = h("div", { cls: "dc-pairs" }); }
      rows.forEach(function (r, ri) {
        var ch = r.v - r.c, row = h("div", { cls: "dc-pair", tabindex: 0 }, h("span", { cls: "dc-nm", text: r.name }),
          h("span", { cls: "dc-ch" }, h("b", { text: (ch > 0 ? "+" : ch < 0 ? "−" : "") + money(Math.abs(ch), true).replace("−", "") }), r.c > 0 ? h("em", { text: MM.signed(100 * (r.v / r.c - 1)) }) : null),
          h("span", { cls: "dc-pb" }, h("i", { style: "--dc-w:" + Math.max(0, r.v / max).toFixed(4) + ";background:" + (r.k === "other" ? C.rest : color) }), h("b", { text: money(r.v, true) })),
          h("span", { cls: "dc-pb dc-was" }, h("i", { style: "--dc-w:" + Math.max(0, r.c / max).toFixed(4) }), h("b", { text: money(r.c, true) })));
        tipOn(row, function () { return MM.tipBox(r.name, "Fiscal " + FY + " to " + MM.day(D.through) + ": " + money(r.v) + ".", "Fiscal " + (FY - 1) + " to " + MM.day(dd.d[S]) + ": " + money(r.c) + ".", "Change: " + (ch >= 0 ? "+" : "−") + money(Math.abs(ch)).replace("−", "") + (r.c > 0 ? " (" + MM.signed(100 * (r.v / r.c - 1)) + ")." : ".")); });
        (more && ri >= SHOW ? more : box).appendChild(row);
      });
      var old = box.parentNode.querySelector("details.dc-more"); if (old) old.parentNode.removeChild(old);
      if (more) { var det = h("details", { cls: "sm-d dc-more" }, h("summary", { text: "See the other " + (rows.length - SHOW) + " groups" }), more); box.parentNode.insertBefore(det, box.nextSibling); rove(more, "The other groups."); }
      rove(box, "Money that " + word + ", this fiscal year beside the same point a year earlier.");
      $(capId).textContent = money(tot) + " " + word + " so far this fiscal year, against " + money(tot0) + " at the same point a year earlier: " + MM.signed(100 * (tot / tot0 - 1)) + ".";
      MM.key($(keyId), [[color, "Fiscal " + FY + " to " + MM.dayShort(D.through)], ["var(--dc-was)", "Fiscal " + (FY - 1) + " to " + MM.dayShort(dd.d[S])]]);
      var named = rows.filter(function (r) { return r.k !== "other"; }), up = named.filter(function (r) { return r.v > r.c; }), dn = named.filter(function (r) { return r.v < r.c; }).sort(function (a, b) { return (a.v - a.c) - (b.v - b.c); });
      var t = "";
      up.sort(function (a, b) { return (b.v - b.c) - (a.v - a.c); });
      if (up.length) t += "The largest rise was in " + say(sd, up[0].k) + ", up " + money(up[0].v - up[0].c) + (up[0].c > 0 ? " (" + MM.signed(100 * (up[0].v / up[0].c - 1)) + ")" : "") + ". ";
      if (dn.length) t += "The largest fall was in " + say(sd, dn[0].k) + ", down " + money(dn[0].c - dn[0].v) + (dn[0].c > 0 ? " (" + MM.signed(100 * (dn[0].v / dn[0].c - 1)) + ")" : "") + ". ";
      $(readId).textContent = t + up.length + " of the " + named.length + " named groups are higher than a year earlier and " + dn.length + " are lower." +
        (sd === "wd" ? " Two figures from other tables of the statement are not in this list or in the totals. The discount on Treasury bills sold, which is interest: " + money(v.disc) + ", against " + money(c.disc) + " a year earlier. Tax refunds sent as paper checks: " + money(v.checks) + ", against " + money(c.checks) + "." : "");
    }
    side("dep", "vs-in", C.cin, "vs-in-cap", "vs-in-key", "vs-in-read", v.cin, c.cin, "came in");
    side("wd", "vs-out", C.cout, "vs-out-cap", "vs-out-key", "vs-out-read", v.cout, c.cout, "went out");
    srcLine("vs-in-src"); srcLine("vs-out-src");
  }

  /* ---- Q4: the gap and how it was covered ---- */
  function gap() {
    var P = PER[0], v = P.v, x = dd.d.slice(F0), a = [], b = [], i;
    for (i = F0; i <= L; i++) { a.push(Y["in"][i] - Y.debtIn[i]); b.push(Y.out[i] - Y.debtOut[i]); }
    if (x.length < 2) $("cum-panel").hidden = true;
    else {
      MM.key($("cum-key"), [[C.cout, "Went out: " + money(v.cout, true), 1], [C.cin, "Came in: " + money(v.cin, true), 1]]);
      MM.line($("cum-chart"), { x: x, series: [{ name: "Went out", color: C.cout, v: b }, { name: "Came in", color: C.cin, v: a }], pad: 0, zero: 0, mR: 150, fmt: fmt, xTick: monthTick(x, $("cum-chart"), 150), tipTitle: function (lab) { return "October 1 to " + MM.day(lab); },
        aria: "Running totals of money that came in and money that went out since October 1, " + (FY - 1) + ", not counting debt. By " + longDay(D.through) + ", " + money(v.cout) + " had gone out and " + money(v.cin) + " had come in." });
      var g = v.cout - v.cin;
      $("cum-read").textContent = "By " + longDay(D.through) + ", " + money(v.cout) + " had gone out and " + money(v.cin) + " had come in. " + (g >= 0 ? "For each dollar that came in, $" + (v.cout / v.cin).toFixed(2) + " went out." : "For each dollar that went out, $" + (v.cin / v.cout).toFixed(2) + " came in.");
    }
    function cover(o) { return dcCover(o.cout - o.cin, o.debtIn - o.debtOut, o.close - o.open); }
    function coverSay(o) {
      var g = o.cout - o.cin, net = o.debtIn - o.debtOut, ch = o.close - o.open;
      return (g >= 0 ? money(g) + " more went out than came in. " : money(-g) + " more came in than went out. ") +
        (net >= 0 ? "The Treasury borrowed " + money(net) + " more than it repaid" : "The Treasury repaid " + money(-net) + " more debt than it sold") + ", and the cash balance " + (ch === 0 ? "did not change" : (ch < 0 ? "fell" : "rose") + " by " + money(Math.abs(ch))) + ".";
    }
    var k = cover(v), eq = $("eq"); eq.textContent = "";
    function tile(lab, val, sub, cls) { return h("div", { cls: "dc-t" + (cls ? " " + cls : "") }, h("span", { text: lab }), h("b", { text: val }), h("em", { text: sub })); }
    function op(t) { return h("span", { cls: "dc-op", "aria-hidden": "true", text: t }); }
    var subs = { debt: money(v.debtIn, true) + " of debt sold, " + money(v.debtOut, true) + " repaid", cash: money(v.open, true) + " on October 1, " + money(v.close, true) + " now" };
    eq.appendChild(tile(k.head === "gap" ? "The gap" : "The surplus of cash", money(k.total, true), k.head === "gap" ? money(v.cout, true) + " out, " + money(v.cin, true) + " in" : money(v.cin, true) + " in, " + money(v.cout, true) + " out", "dc-t-gap"));
    eq.appendChild(op("="));
    eq.appendChild(tile(k.terms[0].lab, k.lead + money(k.terms[0].v, true), subs[k.terms[0].k], "dc-t-" + k.terms[0].k));
    eq.appendChild(op(k.op));
    eq.appendChild(tile(k.terms[1].lab, money(k.terms[1].v, true), subs[k.terms[1].k], "dc-t-" + k.terms[1].k));
    $("eq-h").textContent = (k.head === "gap" ? "How the gap was covered, " : "Where the extra cash went, ") + P.label.replace(/^F/, "f");
    $("eq-cap").textContent = P.span.replace(/^O/, "From O").replace(" to ", " through ") + ". Money out minus money in equals net borrowing minus the change in the cash balance." + (k.off ? " The three figures here differ by " + money(Math.abs(k.off)) + " because the Treasury rounds each to the nearest million." : "");
    $("eq-read").textContent = coverSay(v);
    $("eq-roll").textContent = "Most debt sold replaces debt that comes due. Of the " + money(v.debtIn) + " raised by selling debt, " + money(Math.min(v.debtIn, v.debtOut)) + " (" + pct(100 * Math.min(v.debtIn, v.debtOut) / v.debtIn) + ") went to repay holders of maturing debt.";
    var fl = String(FY - 1), yv = year(fl);
    if (yv) $("eq-last").textContent = "In fiscal " + fl + " as a whole, " + money(yv.cout) + " went out and " + money(yv.cin) + " came in. " + coverSay(yv);
    srcLine("cum-src"); srcLine("eq-src");
  }

  /* ---- Q5: the cash balance ---- */
  function balance() {
    var x = dd.d, v = dd.close, hi = 0, lo = 0, i;
    for (i = 1; i < N; i++) { if (v[i] > v[hi]) hi = i; if (v[i] < v[lo]) lo = i; }
    MM.line($("bal-chart"), { x: x, series: [{ name: "Balance", color: C.cin, v: v }], pad: 0, zero: 0, mR: 130, fmt: fmt, xTick: monthTick(x, $("bal-chart"), 130), tipTitle: function (lab) { return "Close of " + MM.day(lab); },
      aria: "Closing balance of the Treasury General Account each business day from " + longDay(x[0]) + " to " + longDay(x[L]) + ". The latest balance is " + money(v[L]) + "." });
    $("bal-h").textContent = "Closing balance of the Treasury General Account, " + MONTHS[+x[0].slice(5, 7) - 1] + " " + x[0].slice(0, 4) + " to " + MONTHS[+x[L].slice(5, 7) - 1] + " " + x[L].slice(0, 4);
    var ch = v[L] - dd.open[L];
    $("bal-read").textContent = "The account held " + money(v[L]) + " at the close of " + longDay(x[L]) + ", " + (ch === 0 ? "unchanged from" : money(Math.abs(ch)) + (ch > 0 ? " more than" : " less than")) + " the day before. Since " + longDay(x[0]) + " the highest close was " + money(v[hi]) + " on " + longDay(x[hi]) + " and the lowest was " + money(v[lo]) + " on " + longDay(x[lo]) + ".";
    srcLine("bal-src");
  }

  /* ---- Q6: one day ---- */
  var sel = 0, R, off, drawCols;
  function dayFig(j) { var i = off + j; return { d: R.d[j], cin: dd["in"][i] - dd.debtIn[i], cout: dd.out[i] - dd.debtOut[i], debtIn: dd.debtIn[i], debtOut: dd.debtOut[i], open: dd.open[i], close: dd.close[i] }; }
  function oneDay() {
    R = D.recent; off = N - R.d.length; sel = R.d.length - 1;
    var box = $("cols"), n = R.d.length, F = []; for (var j = 0; j < n; j++) F.push(dayFig(j));
    MM.key($("cols-key"), [[C.cin, "Came in"], [C.cout, "Went out"]]);
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 220 : 260, mL = 46, mR = 6, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB, max = 0, lo = 0;
      F.forEach(function (f) { max = Math.max(max, f.cin, f.cout); lo = Math.min(lo, f.cin, f.cout); });
      var T = MM.ticks(lo, max, small ? 3 : 5), st = T.length > 1 ? T[1] - T[0] : 1; if (T[T.length - 1] < max) T.push(T[T.length - 1] + st); if (T[0] > lo) T.unshift(T[0] - st); max = T[T.length - 1]; lo = T[0];
      var Yp = function (q) { return mT + ph * (max - q) / (max - lo); }, slot = pw / n, bw = Math.max(2, Math.min(14, slot * 0.36));
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Money that came in and money that went out on each of the latest " + n + " business days, not counting debt. The text below reads the chosen day." }); box.appendChild(svg);
      T.forEach(function (q) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Yp(q), y2: Yp(q), "class": q === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Yp(q) + 4, "text-anchor": "end" }); t.textContent = axis(q); svg.appendChild(t); });
      var hl = s("rect", { y: mT - 4, width: slot, height: ph + 8, rx: 4, "class": "dc-hl" }); svg.appendChild(hl);
      var lastX = -99;
      F.forEach(function (f, j) {
        var cx = mL + slot * (j + 0.5);
        [[f.cin, C.cin, -bw - 0.5], [f.cout, C.cout, 0.5]].forEach(function (q) { var y0 = Yp(Math.max(0, q[0])), y1 = Yp(Math.min(0, q[0])); svg.appendChild(s("rect", { x: cx + q[2], y: y0, width: bw, height: Math.max(1, y1 - y0), rx: Math.min(2, bw / 2), style: "fill:" + q[1] })); });
        if (cx - lastX >= 46 && (j === 0 || j === n - 1 || (j % 5 === 0 && mL + slot * (n - 0.5) - cx >= 46))) { lastX = cx; var edge = j === n - 1 && cx + 24 > w - 2, t = s("text", { x: edge ? w - 2 : cx, y: ht - 7, "text-anchor": edge ? "end" : "middle" }); t.textContent = MM.dayShort(f.d); svg.appendChild(t); }
        var hit = s("rect", { x: mL + slot * j, y: mT - 4, width: slot, height: ph + 8, fill: "transparent", style: "cursor:pointer" }); svg.appendChild(hit);
        hit.addEventListener("pointermove", function (e) { MM.showTip(MM.tipRows(MM.day(f.d), [[C.cin, "Came in", money(f.cin, true)], [C.cout, "Went out", money(f.cout, true)]]), e.clientX, e.clientY); });
        hit.addEventListener("pointerleave", MM.hideTip);
        hit.addEventListener("click", function () { pick(j); });
      });
      draw.place = function () { hl.setAttribute("x", mL + slot * sel); }; draw.place();
    }
    drawCols = draw; draw(); observe(box, draw);
    var sl = $("day-sel"); sl.textContent = "";
    R.d.forEach(function (d, j) { sl.appendChild(h("option", { value: j, text: weekDay(d) })); });
    sl.addEventListener("change", function () { pick(+sl.value); });
    $("day-prev").addEventListener("click", function () { pick(Math.max(0, sel - 1)); });
    $("day-next").addEventListener("click", function () { pick(Math.min(n - 1, sel + 1)); });
    $("day-last").addEventListener("click", function () { pick(n - 1); });
    pick(sel); srcLine("day-src");
  }
  function pick(j) {
    sel = j; var n = R.d.length, f = dayFig(j); $("day-sel").value = j; if (drawCols && drawCols.place) drawCols.place();
    $("day-prev").disabled = j === 0; $("day-next").disabled = j === n - 1; $("day-last").disabled = j === n - 1;
    $("day-h").textContent = weekDay(f.d);
    var g = f.cout - f.cin;
    $("day-say").textContent = money(f.cin) + " came in and " + money(f.cout) + " went out, not counting debt: " + (g === 0 ? "the same amount each way." : money(Math.abs(g)) + (g > 0 ? " more out than in." : " more in than out."));
    function tops(side, olId) {
      var sum = {}, ol = $(olId); R[side].forEach(function (ln) { if (ln[1] !== "other") sum[ln[1]] = (sum[ln[1]] || 0) + ln[3][j]; });
      var a = Object.keys(sum).map(function (k) { return [k, sum[k]]; }).filter(function (q) { return q[1] > 0; }).sort(function (p, q) { return q[1] - p[1]; }).slice(0, 3); ol.textContent = "";
      a.forEach(function (q) { ol.appendChild(h("li", null, h("span", { text: GN[side][q[0]] }), h("b", { text: money(q[1], true) }))); });
      if (!a.length) ol.appendChild(h("li", null, h("span", { text: "No named group had a payment this day." })));
    }
    tops("wd", "day-out"); tops("dep", "day-in");
    var net = f.debtIn - f.debtOut;
    $("day-debt").textContent = "The Treasury also raised " + money(f.debtIn) + " by selling debt and paid " + money(f.debtOut) + " to holders of debt that came due: " + (net === 0 ? "no change in borrowing." : money(Math.abs(net)) + (net > 0 ? " of new borrowing, after repayments." : " of debt paid down, after new sales."));
    $("day-bal").textContent = "The account opened the day with " + money(f.open) + " and closed with " + money(f.close) + ".";
    /* every line of the day, largest first; three columns kept narrow enough for a phone */
    var tb = $("day-tbl"), rows = []; tb.textContent = "";
    R.dep.forEach(function (ln) { if (ln[3][j]) rows.push([ln[0], GN.dep[ln[1]], ln[3][j], null]); }); R.wd.forEach(function (ln) { if (ln[3][j]) rows.push([ln[0], GN.wd[ln[1]], null, ln[3][j]]); });
    rows.sort(function (p, q) { return Math.abs(q[2] || q[3]) - Math.abs(p[2] || p[3]); });
    rows.unshift(["Public Debt Cash Issues (Table IIIB)", "Debt sold", f.debtIn, null], ["Public Debt Cash Redemp. (Table IIIB)", "Debt repaid", null, f.debtOut]);
    rows.forEach(function (r) { tb.appendChild(h("tr", null, h("td", { text: r[0] }), h("td", { text: r[1] }), h("td", { cls: "n", text: r[2] == null ? "" : money(r[2], true) }), h("td", { cls: "n", text: r[3] == null ? "" : money(r[3], true) }))); });
    tb.appendChild(h("tr", { cls: "dc-tot" }, h("td", { text: "Treasury General Account total" }), h("td", null), h("td", { cls: "n", text: money(f.cin + f.debtIn, true) }), h("td", { cls: "n", text: money(f.cout + f.debtOut, true) })));
  }

  /* ---- method: the mapping, line by line ---- */
  function method() {
    var tb = $("map-tbl"), n = 0; tb.textContent = "";
    [["dep", "came in"], ["wd", "went out"]].forEach(function (q) {
      var order = keys(q[0]), lines = D.recent[q[0]].slice().sort(function (a, b) { return order.indexOf(a[1]) - order.indexOf(b[1]) || (b[2] || 0) - (a[2] || 0); });
      tb.appendChild(h("tr", { cls: "dc-tot" }, h("td", { text: "Money that " + q[1] }), h("td", null), h("td", { cls: "n", text: money(PER[0].v[q[0] === "dep" ? "cin" : "cout"], true) })));
      lines.forEach(function (ln) { n++; tb.appendChild(h("tr", null, h("td", { text: ln[0] }), h("td", { text: GN[q[0]][ln[1]] }), h("td", { cls: "n", text: ln[2] == null ? "not in the latest statement" : money(ln[2], true) }))); });
    });
    $("map-cap").textContent = n + " lines appeared in the latest " + D.recent.d.length + " statements. Names are the Treasury’s own. Amounts are the Treasury’s running totals for fiscal " + FY + " through " + longDay(D.through) + ". The two debt lines are not in this list.";
    var u = D.unmapped || [];
    $("n-new").textContent = u.length ? " Waiting for a look now: " + u.join("; ") + "." : "";
    var v = PER[0].v;
    $("n-ref").textContent = "Tax refunds. The refund group holds the two direct-deposit lines of Table II, " + money(v.wd.refunds) + " so far this fiscal year. Table II has no separate line for refunds mailed as paper checks. Table V of the statement reports refund checks issued: " + money(v.checks) + " over the same days, which is " + pct(100 * v.checks / (v.checks + v.wd.refunds)) + " of the two together. We show that figure next to the refund group and do not add it to any total, because Table II does not show on which line a check is counted when it is cashed.";
  }

  MM.load("../data/daily-checkbook.json", [prep, glance, periods, interest, versus, gap, balance, oneDay, method]);
})();
