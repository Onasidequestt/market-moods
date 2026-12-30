/* interest-cover page: reads ../data/interest-cover.json and draws everything. Uses MM from tools-shared/kit.js.
   Every number on the page is a count, a share of a count, a median or a reported dollar figure from that file. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var C = { usd: "var(--ic-usd)", fix: "var(--ic-fix)", all: "var(--ic-all)", sp: "var(--ic-sp)", rest: "var(--ic-rest)", loss: "var(--ic-loss)", low: "var(--ic-low)", mid: "var(--ic-mid)", comfy: "var(--ic-comfy)", m3: "var(--ic-m3)", y10: "var(--ic-y10)" };
  var SEC_URL = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces", H15_URL = "https://www.federalreserve.gov/releases/h15/";
  var SIZE = ["Under $100 million in assets", "$100 million to $1 billion", "$1 billion to $10 billion", "$10 billion and over"];
  var SECT = { mine: "Mining, oil and gas", build: "Construction", drug: "Drugs and chemicals", tech: "Machinery, computers, electronics and instruments", mfg: "Other manufacturing",
    trans: "Transportation", comm: "Phone, cable and broadcasting", util: "Electric, gas and water utilities", trade: "Stores and wholesalers", soft: "Software and computer services",
    health: "Health services", serv: "Other services", other: "Farming and everything else" };
  var IC, R, Y, N, L, G, P;   // data, rates, years, count of years, index of the latest final year, groups, partial year or null

  function int(v) { return MM.num(v, 0); }
  function pct(v) { return MM.pct(v, 1); }
  function share(g, i) { return g.n[i] ? 100 * g.below[i] / g.n[i] : null; }
  function times(v) { return (v < 0 ? "−" : "") + MM.num(v, Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2) + "×"; }
  function yl(i) { return String(Y[i]) + (P === Y[i] ? "*" : ""); }
  function dollars(v) { return v >= 1e9 ? "$" + MM.num(v / 1e9, 0) + " billion" : v >= 1e6 ? "$" + MM.num(v / 1e6, 0) + " million" : "$" + int(v); }
  /* millions of dollars -> "$6.8 billion" / "$43 million" / "−$1.2 billion" */
  function money(m) {
    var a = Math.abs(m), neg = m < 0 ? "−" : "";
    if (a >= 999.95) return neg + "$" + MM.num(a / 1e3, a >= 99950 ? 0 : 1) + " billion";
    return neg + "$" + MM.num(a, a >= 99.95 ? 0 : 1) + " million";
  }
  function iMax(a, from) { var m = from || 0; a.forEach(function (v, i) { if (i >= (from || 0) && i <= L && v > a[m]) m = i; }); return m; }
  function iMin(a, from) { var m = from || 0; a.forEach(function (v, i) { if (i >= (from || 0) && i <= L && v < a[m]) m = i; }); return m; }
  function src(id, extra) {
    var p = $(id); p.textContent = "";
    p.appendChild(document.createTextNode("Source: "));
    p.appendChild(h("a", { href: SEC_URL, target: "_blank", rel: "noopener", text: "SEC EDGAR" }));
    p.appendChild(document.createTextNode(", figures tagged in company annual reports. Fiscal years ending through June " + (Y[L] + 1) + ". " + (extra || "Counts and shares are our arithmetic.")));
    return p;
  }
  function fy(i) { return "Fiscal years ending June 30, " + Y[i] + " to late June " + (Y[i] + 1); }
  function ratio(a, b) { return b ? 100 * a / b : null; }
  function median(a) { var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function tr(cells, cls) { var r = h("tr", cls ? { cls: cls } : null); cells.forEach(function (c, i) { r.appendChild(h("td", i ? { cls: "n", text: c } : { text: c })); }); return r; }
  function fill(id, rows) { var b = $(id); b.textContent = ""; rows.forEach(function (r) { b.appendChild(r); }); }

  function prep(D) {
    IC = D.ic; R = D.rates; Y = IC.years; N = Y.length; G = IC.groups; P = IC.partial || null; L = P ? N - 2 : N - 1;
  }

  function glance() {
    var a = G.all, F = IC.funnel, st = $("stamp"); st.textContent = "";
    [["Fiscal years ending through ", "June " + (Y[L] + 1)], ["Companies counted in " + Y[L] + ": ", int(a.n[L])], ["History from ", String(Y[0])], ["Refreshes once a month", ""]]
      .forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
    var s0 = G.sz0, s3 = G.sz3, sp = G.sp;
    $("g-a").textContent = pct(ratio(a.bi[L], a.ti[L]));
    $("g-a-say").textContent = "of the interest expense counted for " + Y[L] + " belongs to companies that earned less than their interest: " + money(a.bi[L]) + " of " + money(a.ti[L]) + ".";
    $("g-a-delta").textContent = "For " + Y[0] + " it was " + pct(ratio(a.bi[0], a.ti[0])) + ". Added together, the companies counted for " + Y[L] + " earned " + MM.num(a.to[L] / a.ti[L], 1) + " times their combined interest.";
    $("g-b").textContent = pct(share(a, L));
    $("g-b-say").textContent = "of the " + int(a.n[L]) + " companies counted for " + Y[L] + " (" + int(a.below[L]) + "). Size decides most of it: " + pct(share(s0, L)) + " of companies with under $100 million in assets (" + int(s0.below[L]) + " of " + int(s0.n[L]) + "), and " + pct(share(s3, L)) + " of those with $10 billion or more (" + int(s3.below[L]) + " of " + int(s3.n[L]) + ").";
    $("g-c").textContent = pct(share(sp, L));
    $("g-c-say").textContent = int(sp.below[L]) + " of the " + int(sp.n[L]) + " members counted for " + Y[L] + " earned less than their interest. A company below 1 can still pay its interest from cash, asset sales or new borrowing.";
    $("k-foreign").textContent = "For " + Y[L] + ", " + int(F.foreign[L]) + " of the " + int(a.n[L]) + " companies counted (" + pct(ratio(F.foreign[L], a.n[L])) + ") give an address outside the United States.";
    $("k-dec").textContent = "The label " + Y[L] + " means fiscal years ending from June 30, " + Y[L] + " to late June " + (Y[L] + 1) + "; " + int(F.dec[L]) + " of the " + int(a.n[L]) + " companies (" + pct(ratio(F.dec[L], a.n[L])) + ") end theirs in December.";
  }

  function count() {
    var a = G.all, s = G.sp, o = G.rest, F = IC.funnel, K = IC.const, n3 = L + 1, X3 = Y.slice(0, n3).map(String);
    /* years whose count of newly counted companies is well under the usual: later reports will still add to them */
    var nc = IC.newc, usual = median(nc.slice(1, Math.max(2, L - 1))), soft = [];
    for (var q = Math.max(1, L - 2); q <= L; q++) if (nc[q] < 0.6 * usual) soft.push(q);
    var xl = X3.map(function (t, i) { return soft.indexOf(i) >= 0 ? t + "†" : t; });
    var cnt = Y.slice(0, n3).map(function (_, i) { return share(a, i); }), usd = cnt.map(function (_, i) { return ratio(a.bi[i], a.ti[i]); }), fix = cnt.map(function (_, i) { return ratio(K.below[i], K.n); });
    var S3 = [{ name: "By count", color: C.all, v: cnt }, { name: "By dollars of interest", color: C.usd, v: usd }, { name: "Fixed set", color: C.fix, v: fix }];
    $("count-cap").textContent = "Share with a coverage ratio below 1, " + Y[0] + " to " + Y[L] + ": share of all companies counted, share of all interest expense counted, and share of the " + int(K.n) + " companies counted in every one of these years." + (soft.length ? " † Likely to change, see below." : "") + " Tap or move over the chart to read a year.";
    MM.key($("count-key"), [[C.all, "Share of companies, by count", true], [C.usd, "Share of interest expense, by dollars", true], [C.fix, "Share of the same " + int(K.n) + " companies every year", true]]);
    MM.line($("count-chart"), { series: S3, x: xl, fmt: function (v) { return pct(v); }, xTick: function (lab) { return lab; }, tipTitle: function (lab, i) { return fy(i); }, pad: 0, zero: 0,
      aria: "Line chart: share below 1 measured three ways, " + Y[0] + " to " + Y[L] + ". For " + Y[L] + ": by count " + pct(cnt[L]) + ", by dollars of interest " + pct(usd[L]) + ", fixed set of " + int(K.n) + " companies " + pct(fix[L]) + "." });
    var hi = iMax(cnt), uhi = iMax(usd), fhi = iMax(fix), say = $("count-say"); say.textContent = "";
    var lines = ["By count: " + int(a.below[L]) + " of the " + int(a.n[L]) + " companies counted for " + Y[L] + " (" + pct(cnt[L]) + ") had operating income below their interest expense. For " + Y[0] + " it was " + int(a.below[0]) + " of " + int(a.n[0]) + " (" + pct(cnt[0]) + "). The highest was " + pct(cnt[hi]) + " for " + Y[hi] + ".",
      "By dollars: those companies had " + money(a.bi[L]) + " of the " + money(a.ti[L]) + " of interest expense counted for " + Y[L] + " (" + pct(usd[L]) + "), against " + pct(usd[0]) + " for " + Y[0] + ". The highest was " + pct(usd[uhi]) + " for " + Y[uhi] + ". They held " + pct(ratio(a.ba[L], a.ta[L])) + " of the assets.",
      "Fixed set: of the " + int(K.n) + " companies counted in all " + n3 + " years, " + int(K.below[L]) + " (" + pct(fix[L]) + ") were below 1 for " + Y[L] + ", against " + int(K.below[0]) + " (" + pct(fix[0]) + ") for " + Y[0] + ". The highest was " + pct(fix[fhi]) + " for " + Y[fhi] + ".",
      "Added together, the companies counted for " + Y[L] + " had operating income of " + money(a.to[L]) + " and interest expense of " + money(a.ti[L]) + ": " + MM.num(a.to[L] / a.ti[L], 1) + " times."];
    var K2 = IC.const2, r0 = Y.indexOf(IC.recFrom);
    if (r0 >= 0 && K2 && K2.below[r0] != null) lines.push("A larger fixed set, the " + int(K2.n) + " companies counted in every year from " + IC.recFrom + " to " + Y[L] + ": " + pct(ratio(K2.below[r0], K2.n)) + " below 1 for " + IC.recFrom + " and " + pct(ratio(K2.below[L], K2.n)) + " for " + Y[L] + ".");
    lines.forEach(function (t) { say.appendChild(h("li", { text: t })); });
    /* back-filled years */
    var E = IC.exNew, fn = "", mid = nc.slice(1, Math.max(2, L - 1)), ex = [];
    for (var e = r0 + 1; e <= Math.min(r0 + 2, L); e++) if (r0 >= 0 && E.n[e]) ex.push("for " + Y[e] + " the count share is " + pct(ratio(E.below[e], E.n[e])) + " without them and " + pct(cnt[e]) + " with them");
    fn = "A company’s first annual reports also carry figures for the years just before it began filing, so each year keeps gaining companies for a few years after it ends. From " + Y[1] + " to " + Y[Math.max(1, L - 2)] + ", between " + int(Math.min.apply(null, mid)) + " and " + int(Math.max.apply(null, mid)) + " companies were counted for the first time each year.";
    if (soft.length) fn += " So far only " + soft.map(function (i) { return int(nc[i]) + " for " + Y[i]; }).join(" and ") + ". The figures for " + soft.map(function (i) { return Y[i]; }).join(" and ") + " (marked †) are likely to change as more reports arrive.";
    if (ex.length) fn += " Companies that joined later change earlier years too. Leaving out every company first counted in " + IC.recFrom + " or later, " + ex.join(", and ") + ".";
    $("fill-note").textContent = ""; $("fill-note").appendChild(h("b", { text: "Recent years are not settled. " })); $("fill-note").appendChild(document.createTextNode(fn));
    src("count-src", "Shares are our arithmetic.");
    fill("count-tbl", Y.slice(0, n3).map(function (y, i) {
      return tr([xl[i], int(a.n[i]), int(a.below[i]), pct(cnt[i]), money(a.bi[i]), money(a.ti[i]), pct(usd[i]), pct(ratio(a.ba[i], a.ta[i])), int(K.below[i]) + " of " + int(K.n), pct(fix[i]), i ? int(nc[i]) : "–"]); }));

    /* large companies and everyone else */
    var X = Y.map(function (y, i) { return yl(i); });
    var S = [{ name: "All companies", color: C.all, v: a.n.map(function (_, i) { return share(a, i); }) },
             { name: "S&P 500 members", color: C.sp, v: s.n.map(function (_, i) { return share(s, i); }) },
             { name: "Other companies", color: C.rest, v: o.n.map(function (_, i) { return share(o, i); }) }];
    MM.key($("grp-key"), S.map(function (q) { return [q.color, q.name, true]; }));
    MM.line($("grp-chart"), { series: S, x: X, height: 300, fmt: function (v) { return pct(v); }, xTick: function (lab) { return lab; }, tipTitle: function (lab, i) { return fy(i); }, pad: 0, zero: 0,
      aria: "Line chart: share of companies below 1 by count. All companies " + pct(S[0].v[L]) + ", S&P 500 members " + pct(S[1].v[L]) + ", others " + pct(S[2].v[L]) + " for " + Y[L] + "." });
    $("grp-read").textContent = "Among today’s S&P 500 members the share for " + Y[L] + " was " + pct(S[1].v[L]) + " (" + int(s.below[L]) + " of " + int(s.n[L]) + "). Among all other companies it was " + pct(S[2].v[L]) + " (" + int(o.below[L]) + " of " + int(o.n[L]) + "). The S&P 500 line uses today’s members in every year, so it leaves out companies that were members then and are not now.";
    src("grp-src", "Shares are our arithmetic.");

    /* rates on the same years, so the charts line up */
    var ri = Y.map(function (y) { return R.years.indexOf(y); }), ok = ri.every(function (i) { return i >= 0; }), rx = ok ? X : R.years.map(String), pick = function (k) { return ok ? ri.map(function (i) { return R[k][i]; }) : R[k]; };
    var RS = [{ name: "3-month Treasury", color: C.m3, v: pick("m3") }, { name: "10-year Treasury", color: C.y10, v: pick("y10") }];
    MM.key($("rate-key"), RS.map(function (q) { return [q.color, q.name + " yield, yearly average", true]; }));
    MM.line($("rate-chart"), { series: RS, x: rx, height: 230, fmt: function (v) { return MM.num(v, 2) + "%"; }, xTick: function (lab) { return lab; }, tipTitle: function (lab) { return "Calendar year " + String(lab).replace("*", ""); }, pad: 0, zero: 0,
      aria: "Line chart: average 3-month and 10-year Treasury yields by calendar year." });
    var rs = $("rate-say"), rl = [], rL = R.years.indexOf(Y[L]), rlo = R.y10.indexOf(Math.min.apply(null, R.y10)); rs.textContent = "";
    function m3(i) { var k = R.years.indexOf(Y[i]); return k < 0 ? null : R.m3[k]; }
    /* the run of years from the start with a 3-month yield under 0.25% */
    var z = -1; for (var t = 0; t <= L; t++) { var v3 = m3(t); if (v3 != null && v3 < 0.25) z = t; else break; }
    if (z > 0) rl.push("From " + Y[0] + " to " + Y[z] + " the 3-month yield averaged under 0.25% in every year. Over those years the count share went from " + pct(cnt[0]) + " to " + pct(cnt[z]) + " and the dollar share from " + pct(usd[0]) + " to " + pct(usd[z]) + ".");
    /* the largest rise in the 3-month yield over two years */
    var b = -1, br = 0; for (var u = 2; u <= L; u++) { if (m3(u) != null && m3(u - 2) != null && m3(u) - m3(u - 2) > br) { br = m3(u) - m3(u - 2); b = u; } }
    if (b > 0) rl.push("From " + Y[b - 2] + " to " + Y[b] + " the 3-month yield rose from " + MM.num(m3(b - 2), 2) + "% to " + MM.num(m3(b), 2) + "%, the largest two-year rise in this period. The count share went from " + pct(cnt[b - 2]) + " to " + pct(cnt[b]) + " and the dollar share from " + pct(usd[b - 2]) + " to " + pct(usd[b]) + ".");
    if (rL >= 0) rl.push("The 10-year Treasury yield averaged " + MM.num(R.y10[rL], 2) + "% in " + Y[L] + " and the 3-month yield " + MM.num(R.m3[rL], 2) + "%. The 10-year average was lowest in " + R.years[rlo] + ", at " + MM.num(R.y10[rlo], 2) + "%.");
    rl.forEach(function (x) { rs.appendChild(h("li", { text: x })); });
    var p = $("rate-src"); p.textContent = ""; p.appendChild(document.createTextNode("Source: "));
    p.appendChild(h("a", { href: H15_URL, target: "_blank", rel: "noopener", text: "Federal Reserve H.15" }));
    p.appendChild(document.createTextNode(", daily Treasury constant maturity yields, averaged by calendar year (our arithmetic), through " + R.years[R.years.length - 1] + "."));
    /* our own figures beside the published research */
    var i19 = Y.indexOf(2019), i20 = Y.indexOf(2020), i16 = Y.indexOf(2016);
    if (i19 >= 0 && i20 >= 0) $("res-a").textContent = "On this page, " + pct(ratio(a.loss[i19], a.n[i19])) + " of the companies counted for 2019 had a ratio below 0, and " + pct(ratio(a.loss[i20], a.n[i20])) + " for 2020.";
    if (i16 >= 2) $("res-c").textContent = "On this page, with SEC filers only and no age test, " + pct(ratio(a.streak[i16], a.n[i16])) + " of the companies counted for 2016 had been below 1 for three years in a row.";
  }

  /* the four groups of one year: operating loss, 0 to 1, 1 to 5, above 5 (counts) */
  function parts(g, i) { return [g.loss[i], g.below[i] - g.loss[i], g.n[i] - g.below[i] - g.comfy[i], g.comfy[i]]; }
  var PN = ["Operating loss (ratio below 0)", "0 to 1", "1 to 5", "Above 5"], PC = [C.loss, C.low, C.mid, C.comfy];
  function spreadText(i) { var a = G.all, p = parts(a, i); return yl(i) + ": of " + int(a.n[i]) + " companies, " + PN.map(function (n, k) { return (k ? n.toLowerCase() : "operating loss") + " " + int(p[k]) + " (" + pct(100 * p[k] / a.n[i]) + ")"; }).join(", ") + "."; }
  function spread() {
    var a = G.all, box = $("spread-chart"), xs = $("spread-x"); box.textContent = ""; xs.textContent = "";
    MM.key($("spread-key"), PN.map(function (n, k) { return [PC[k], n]; }));
    function show(i) { $("spread-read").textContent = spreadText(i); Array.prototype.forEach.call(box.children, function (b, k) { b.setAttribute("aria-pressed", k === i ? "true" : "false"); }); }
    Y.forEach(function (y, i) {
      var p = parts(a, i), b = h("button", { type: "button", cls: P === y ? "part" : "", "aria-label": spreadText(i) });
      p.forEach(function (v, k) { b.appendChild(h("i", { style: "height:" + (100 * v / a.n[i]).toFixed(3) + "%;background:" + PC[k] })); });
      b.addEventListener("click", function () { show(i); }); b.addEventListener("focus", function () { show(i); });
      MM.tipOn(b, function () { return MM.tipRows(yl(i) + ": " + int(a.n[i]) + " companies", p.map(function (v, k) { return [PC[k], PN[k], int(v) + " · " + pct(100 * v / a.n[i])]; }).reverse()); });
      box.appendChild(b); xs.appendChild(h("span", { text: N > 12 ? "’" + String(y).slice(2) + (P === y ? "*" : "") : yl(i) }));
    });
    show(L); src("spread-src");
    var S = [{ name: "All companies", color: C.all, v: G.all.med }, { name: "S&P 500 members", color: C.sp, v: G.sp.med }, { name: "Other companies", color: C.rest, v: G.rest.med }];
    MM.key($("med-key"), S.map(function (q) { return [q.color, q.name, true]; }));
    MM.line($("med-chart"), { series: S, x: Y.map(function (y, i) { return yl(i); }), height: 300, fmt: function (v, axis) { return axis ? MM.num(v, 0) + "×" : times(v); }, xTick: function (lab) { return lab; }, tipTitle: function (lab, i) { return "Median coverage ratio. " + fy(i); }, pad: 0, zero: 0,
      aria: "Line chart: median coverage ratio by year. All companies " + times(a.med[L]) + " in " + Y[L] + "." });
    var hi = iMax(a.med), lo = iMin(a.med);
    $("med-read").textContent = "For " + Y[L] + " the median company’s operating income was " + times(a.med[L]) + " its interest expense: " + times(G.sp.med[L]) + " among S&P 500 members and " + times(G.rest.med[L]) + " among the others. The median for all companies was highest for " + Y[hi] + " (" + times(a.med[hi]) + ") and lowest for " + Y[lo] + " (" + times(a.med[lo]) + "). " + pct(100 * a.comfy[L] / a.n[L]) + " of companies had a ratio above 5 for " + Y[L] + ", against " + pct(100 * a.comfy[0] / a.n[0]) + " for " + Y[0] + ".";
    src("med-src", "Medians are our arithmetic.");
    fill("spread-tbl", Y.map(function (y, i) { var p = parts(a, i); return tr([yl(i)].concat(p.map(function (v) { return int(v) + " · " + pct(100 * v / a.n[i]); }), [times(a.med[i]), times(G.sp.med[i]), times(G.rest.med[i])])); }));
  }

  function streak() {
    var a = G.all, box = $("streak-chart"), xs = $("streak-x"), from = 2, max = 0; box.textContent = ""; xs.textContent = "";
    a.streak.forEach(function (v) { if (v > max) max = v; });
    $("streak-cap").textContent = "Number of companies with a coverage ratio below 1 in that year and in each of the two years before it. The first three-year window ends in " + Y[from] + ".";
    for (var i = from; i < N; i++) (function (i) {
      var v = a.streak[i], sh = 100 * v / a.n[i], lab = Y[i - 2] + " to " + yl(i) + ": " + int(v) + " companies, " + pct(sh) + " of the " + int(a.n[i]) + " counted for " + Y[i];
      var b = h("button", { type: "button", cls: P === Y[i] ? "part" : "", "aria-label": lab }, h("b", { text: int(v) }), h("i", { style: "height:" + (100 * v / max).toFixed(2) + "%" }));
      MM.tipOn(b, function () { return MM.tipBox(Y[i - 2] + " to " + yl(i), int(v) + " companies below 1 in all three years", pct(sh) + " of the " + int(a.n[i]) + " counted for " + Y[i], "S&P 500 members: " + int(G.sp.streak[i]) + " · others: " + int(G.rest.streak[i])); });
      box.appendChild(b); xs.appendChild(h("span", { text: "’" + String(Y[i]).slice(2) + (P === Y[i] ? "*" : "") }));
    })(i);
    var hi = iMax(a.streak, from), lo = iMin(a.streak, from);
    $("streak-read").textContent = int(a.streak[L]) + " companies were below 1 in each of " + Y[L - 2] + ", " + Y[L - 1] + " and " + Y[L] + ": " + pct(100 * a.streak[L] / a.n[L]) + " of the companies counted for " + Y[L] + ". " + int(G.sp.streak[L]) + " of them are S&P 500 members. The count was highest for the three years ending " + Y[hi] + " (" + int(a.streak[hi]) + ") and lowest for those ending " + Y[lo] + " (" + int(a.streak[lo]) + "). A company that stops filing, is bought or goes private drops out of the count.";
    src("streak-src");
    var rows = []; for (var j = from; j < N; j++) rows.push(tr([yl(j), int(a.streak[j]), pct(100 * a.streak[j] / a.n[j]), int(G.sp.streak[j]), int(G.rest.streak[j])]));
    fill("streak-tbl", rows);
  }

  function row(name, g, i, sub) {
    var n = g.n[i], b = g.below[i], sh = n ? 100 * b / n : 0;
    var r = h("div", { cls: "ic-row" }, h("span", { cls: "ic-nm", text: name }),
      h("span", { cls: "ic-bar" }, h("i", { style: "--ic-w:" + (sh / 100).toFixed(4) }), n ? h("b", { text: pct(sh) }) : h("b", { text: "none counted" }), n ? h("em", { text: int(b) + " of " + int(n) }) : null));
    if (sub) r.appendChild(h("span", { cls: "ic-sub", text: sub }));
    return r;
  }
  function groups() {
    var rg = $("pick-range"); rg.min = 0; rg.max = N - 1; rg.value = L;
    function draw() {
      var i = +rg.value, a = G.all;
      $("pick-h").textContent = yl(i) + (P === Y[i] ? " (partial)" : "");
      $("pick-sub").textContent = int(a.below[i]) + " of " + int(a.n[i]) + " companies below 1 (" + pct(share(a, i)) + ")";
      $("pick-prev").disabled = i === 0; $("pick-next").disabled = i === N - 1;
      $("size-h").textContent = "By size of company, " + yl(i); $("sec-h").textContent = "By industry, " + yl(i);
      var sz = $("size-rows"); sz.textContent = "";
      SIZE.forEach(function (nm, k) { var g = G["sz" + k]; sz.appendChild(row(nm, g, i, g.n[i] ? "Median ratio " + times(g.med[i]) + " · " + int(g.comfy[i]) + " above 5" : null)); });
      var un = IC.funnel.noAssets[i]; src("size-src", (un ? int(un) + " of the companies counted for " + Y[i] + " have no total assets figure on the last day of their fiscal year and are in no band. " : "") + "Shares are our arithmetic.");
      var se = $("sec-rows"); se.textContent = "";
      Object.keys(SECT).map(function (k) { return { k: k, g: G["s_" + k] }; }).filter(function (q) { return q.g.n[i] > 0; })
        .sort(function (x, y) { return share(y.g, i) - share(x.g, i) || y.g.n[i] - x.g.n[i]; })
        .forEach(function (q) { var nn = IC.netSec[q.k][i]; se.appendChild(row(SECT[q.k], q.g, i, "Median ratio " + times(q.g.med[i]) + (nn ? " · " + int(nn) + " more report only a net figure" : ""))); });
      var cm = G.s_comm, cn = IC.netSec.comm[i];
      $("sec-note").textContent = ""; $("sec-note").appendChild(h("b", { text: "Read each row with its gap. " }));
      $("sec-note").appendChild(document.createTextNode("Companies that report interest only as a net figure are not counted, and the gap is larger in some industries. For " + Y[i] + " the phone, cable and broadcasting row counts " + int(cm.n[i]) + " companies and leaves out " + int(cn) + " for this reason. Across all industries " + int(IC.funnel.netOnly[i]) + " companies are left out this way; for " + int(IC.funnel.netNeg[i]) + " of them the net figure is a cost and for the rest it is income."));
      src("sec-src", "Industry groups are ours, from each company’s SIC code. Shares are our arithmetic.");
    }
    rg.addEventListener("input", draw);
    $("pick-prev").addEventListener("click", function () { if (+rg.value > 0) { rg.value = +rg.value - 1; draw(); } });
    $("pick-next").addEventListener("click", function () { if (+rg.value < N - 1) { rg.value = +rg.value + 1; draw(); } });
    draw();
  }

  function company() {
    var M = IC.sp.members, list = $("co-list"), inp = $("co-in"), CAP = 25, lab = function (m) { return m.n + " (" + m.s + ")"; };
    M.forEach(function (m) { list.appendChild(h("option", { value: lab(m) })); });
    $("co-n").textContent = int(M.length) + " companies in the list";
    function find(t) {
      t = t.trim().toLowerCase(); if (!t) return null;
      var hit = null;
      M.some(function (m) { if (lab(m).toLowerCase() === t || m.s.toLowerCase() === t) { hit = m; return true; } });
      if (!hit) M.some(function (m) { if (m.n.toLowerCase().indexOf(t) === 0) { hit = m; return true; } });
      if (!hit && t.length > 2) M.some(function (m) { if (m.n.toLowerCase().indexOf(t) >= 0) { hit = m; return true; } });
      return hit;
    }
    function show(m) {
      var box = $("co-rows"), top = 5; box.textContent = "";
      m.v.forEach(function (x) { if (x && x[2] != null && x[2] > top) top = x[2]; }); top = Math.min(top, CAP);
      $("co-h").textContent = m.n + " (" + m.s + ")" + (m.g ? " · " + m.g : "");
      $("co-cap").textContent = "Bar: coverage ratio, on a scale from 0 to " + MM.num(top, top % 1 ? 1 : 0) + ". The thin line marks a ratio of 1. A bar that reaches the end of the scale is cut off; the number beside it is the full ratio.";
      box.appendChild(h("div", { cls: "ic-cor ic-coh", "aria-hidden": "true" }, h("span", { text: "Year" }), h("span", { text: "Operating income" }), h("span", { text: "Interest expense" }), h("span", { text: "Coverage ratio" })));
      var B = m.b || [], BS = m.bs || [], hard = B.filter(function (_, k) { return !BS[k]; }), soft = B.filter(function (_, k) { return BS[k]; }), lastB = hard.length ? hard[hard.length - 1] : 0, yrs = [], both = 0;
      m.v.forEach(function (x, i) { if (i >= lastB && i <= L && x && x[2] != null) { both++; if (x[2] < 1) yrs.push(Y[i]); } });
      var btw = function (a) { return a.map(function (i) { return "between " + Y[i - 1] + " and " + Y[i]; }).join(" and "); };
      var sum = both ? "Below 1 in " + yrs.length + " of the " + both + " years " + (hard.length ? "from " + Y[lastB] + " on" : "shown") + " with both figures" + (yrs.length ? ": " + yrs.join(", ") + "." : ".") : "";
      if (hard.length) sum = "The interest figure changes by more than two and a half times " + btw(hard) + " while revenue stays about level, and the company’s figure moves to a different label at the same step. That points to a change in what is counted as interest, such as a lending arm’s interest moving in or out, though it can also be debt taken on or paid off. The years before and after are not measured the same way, so earlier years are left out of this tally. " + sum;
      if (soft.length) sum = "The interest figure changes by more than two and a half times " + btw(soft) + " while revenue stays about level. The label is the same on both sides, which fits debt taken on or paid off, so those years stay in the tally. " + sum;
      $("co-sum").textContent = sum;
      m.v.forEach(function (x, i) {
        var r = h("div", { cls: "ic-cor" + (B.indexOf(i) >= 0 ? " brk" : "") }, h("span", { cls: "y", text: yl(i) }));
        if (!x) { r.appendChild(h("span", { cls: "none", text: "No operating income figure for this year in the SEC’s data" })); box.appendChild(r); return; }
        r.appendChild(h("span", { cls: "v", "data-l": "Operating income", text: money(x[0]) }));
        if (x[1] == null) { r.appendChild(h("span", { cls: "none", text: "No interest expense figure under the four labels" })); box.appendChild(r); return; }
        r.appendChild(h("span", { cls: "v", "data-l": "Interest expense", text: money(x[1]) }));
        var w = Math.max(0, Math.min(x[2], top)) / top, cut = x[2] > top;
        r.appendChild(h("span", { cls: "ic-cb" + (x[2] < 1 ? " low" : "") + (cut ? " cut" : "") }, h("span", { cls: "t" }, h("i", { style: "--ic-w:" + w.toFixed(4) }), h("u", { style: "--ic-u:" + (1 / top).toFixed(4) })),
          h("b", { text: times(x[2]) }), x[2] < 0 ? h("em", { text: "operating loss" }) : x[2] < 1 ? h("em", { text: "below 1" }) : null, x[3] ? null : h("em", { text: "under a floor, not in the counts" })));
        if (B.indexOf(i) >= 0 && m.v[i - 1] && m.v[i - 1][1] != null) r.appendChild(h("span", { cls: "ic-flag", text: "Interest figure changed from " + money(m.v[i - 1][1]) + " to " + money(x[1]) + " with revenue about level. " + (BS[B.indexOf(i)] ? "Same label on both sides." : "The label changed too, so what is counted may have changed.") }));
        box.appendChild(r);
      });
      src("co-src", "Dollar figures are as tagged by the company, rounded here. The ratio is our arithmetic. A blank year can mean the company used a different label that year.");
    }
    function go() { var m = find(inp.value); if (m) show(m); }
    inp.addEventListener("change", go); inp.addEventListener("input", function () { var t = inp.value.toLowerCase(); if (M.some(function (m) { return lab(m).toLowerCase() === t; })) go(); });
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    /* start with the member that reported the largest interest expense in the latest year, or the one named in the address (#co=F) */
    var first = M[0], best = -1; M.forEach(function (m) { var x = m.v[L]; if (x && x[1] != null && x[1] > best) { best = x[1]; first = m; } });
    var want = /[#&]co=([A-Za-z.\-]{1,8})/.exec(location.hash || ""); if (want) first = find(want[1]) || first;
    inp.value = lab(first); show(first);
  }

  function method() {
    var F = IC.funnel, i = L, rule = IC.rule, mi = dollars(rule.minInt), mr = dollars(rule.minRev);
    $("fun-h").textContent = "Who was left out, step by step: " + Y[i];
    var rows = [["Companies with an operating income figure", F.op[i], ""], ["Finance, insurance and real estate (left out by industry code)", F.fin[i], "−"], ["No industry code on file", F.noSic[i], "−"], ["Same figures filed twice, by a parent and its subsidiary", F.dup[i], "−"],
      ["No interest expense figure under the four labels", F.noInt[i], "−"], ["Interest expense under " + mi, F.lowInt[i], "−"], ["No revenue figure", F.noRev[i], "−"], ["Revenue under " + mr, F.lowRev[i], "−"]];
    var b = $("fun-tbl"); b.textContent = "";
    rows.forEach(function (r) { b.appendChild(tr([r[0], (r[2] ? r[2] + " " : "") + int(r[1])])); });
    b.appendChild(tr(["Companies counted on this page", "= " + int(F.q[i])], "ic-tot"));
    $("fun-read").textContent = "Not in this table: at least " + int(F.noOp[i]) + " companies outside finance tagged an interest expense for " + Y[i] + " but no operating income figure, so no ratio can be worked out for them. That count comes from the SEC’s all-company files, which are not complete for recent years, so the true number is higher. Also, " + int(F.cashOnly[i]) + " companies with no interest expense figure did report cash paid for interest of at least " + mi + " and revenue of at least " + mr + ". Measured against that cash figure, " + int(F.cashBelow[i]) + " of them were below 1. Cash paid is a different measure, so they are not in the counts.";
    var nb = G.all.below[i] + F.netNegBelow[i], nn = G.all.n[i] + F.netNeg[i];
    $("net-read").textContent = "Net interest only: " + int(F.netOnly[i]) + " of the companies in the “no interest expense figure” row for " + Y[i] + " do report interest as one net figure (interest expense minus interest earned) of at least " + mi + " either way, with revenue of at least " + mr + ". " + int(F.netBig[i]) + " of them have $10 billion or more in assets, against " + int(G.sz3.n[i]) + " companies of that size in the counts. They are not counted, because a net figure is smaller than the interest expense. As a rough check only: " + int(F.netNeg[i]) + " of them report a net cost, and measured against that net cost " + int(F.netNegBelow[i]) + " were below 1. Adding them would make the count share " + pct(ratio(nb, nn)) + " (" + int(nb) + " of " + int(nn) + ") in place of " + pct(share(G.all, i)) + ".";

    $("sens-h").textContent = "How the count changes with the two floors: " + Y[i];
    var hd = $("sens-head"); hd.textContent = ""; var hr = h("tr", null, h("th", { text: "Interest expense of at least" }));
    rule.sRev.forEach(function (v) { hr.appendChild(h("th", { cls: "n", text: v ? "Revenue at least " + dollars(v) : "No revenue floor" })); }); hd.appendChild(hr);
    var lo = 101, hi = -1, sb = $("sens-tbl"); sb.textContent = "";
    rule.sInt.forEach(function (v, a) {
      var r = h("tr", null, h("td", { text: v > 1 ? dollars(v) : "Any amount above zero" }));
      rule.sRev.forEach(function (w, c) {
        var s = IC.sens[a][c], sh = 100 * s.below[i] / s.n[i]; if (sh < lo) lo = sh; if (sh > hi) hi = sh;
        var td = h("td", { cls: "n" + (v === rule.minInt && w === rule.minRev ? " ic-on" : "") }, h("b", { text: pct(sh) }), h("span", { text: int(s.below[i]) + " of " + int(s.n[i]) })); r.appendChild(td);
      }); sb.appendChild(r);
    });
    var sA = IC.sens[0][0], shA = 100 * sA.below[i] / sA.n[i];
    $("sens-read").textContent = "The outlined cell is the rule this page uses. Across these " + (rule.sInt.length * rule.sRev.length) + " combinations the share for " + Y[i] + " runs from " + pct(lo) + " to " + pct(hi) + ". With no floors at all, " + int(sA.n[i]) + " companies have both figures and " + pct(shA) + " are below 1; many of those are very small companies with little debt or no sales yet. The count is sensitive to the floors, so the level matters less than how it moves from year to year under one rule.";

    var T = IC.tags, names = rule.intTags, th = h("tr", null, h("th", { text: "Year" }));
    names.forEach(function (t) { th.appendChild(h("th", { cls: "n", text: t.replace(/([a-z])([A-Z])/g, "$1\u00ad$2") })); }); th.appendChild(h("th", { cls: "n", text: "Companies counted" }));
    $("tag-head").textContent = ""; $("tag-head").appendChild(th);
    fill("tag-tbl", Y.map(function (y, k) { return tr([yl(k)].concat(names.map(function (t) { return int(T[t][k]); }), [int(G.all.n[k])])); }));
    var t2 = "InterestExpenseNonoperating", f2 = -1; (T[t2] || []).some(function (v, k) { if (v > 0) { f2 = k; return true; } });
    $("tag-read").textContent = f2 < 0 ? "" : "Companies began moving from the label InterestExpense to " + t2 + " in their figures for " + Y[f2] + ". For " + Y[i] + ", " + int(T[t2][i]) + " of the " + int(G.all.n[i]) + " companies counted used the newer label and " + int(T.InterestExpense[i]) + " the older one.";
    var v0 = -1; IC.via.some(function (v, k) { if (v > 0) { v0 = k; return true; } });
    $("n-topup").textContent = "The SEC’s all-company files are not complete for recent years. Where a company has no total interest figure there but shows signs of having one (cash paid for interest, a debt-only interest figure, or an interest figure in an earlier year), the figure for the same fiscal year is read from that company’s own file at the SEC. " + (v0 < 0 ? "" : "This starts with " + Y[v0] + ". ") + "For " + Y[i] + " it supplied " + int(IC.via[i]) + " of the " + int(G.all.n[i]) + " interest figures.";
    $("n-dup").textContent = "A parent and its subsidiary sometimes both file the same figures. Where two filers have the same year end, operating income and interest expense, one is kept: " + int(F.dup[i]) + " dropped for " + Y[i] + ", " + int(F.dup[0]) + " for " + Y[0] + ". A pair whose figures differ at all is counted twice.";
    if (P) $("n-partial").textContent += " " + P + " is marked with * and is partial: so far about " + MM.pct(100 * IC.reported, 0) + " as many companies have reported as for " + (P - 1) + ". It is left out of the sentences and headline numbers on this page.";
  }

  MM.load("../data/interest-cover.json", [prep, glance, count, spread, streak, groups, company, method]);
})();
