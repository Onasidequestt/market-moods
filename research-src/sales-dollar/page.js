/* sales-dollar page: reads ../data/sales-dollar.json and draws everything. Uses MM from tools-shared/kit.js.
   Every row of numbers is [sales, running costs, R&D, depreciation, interest, income tax, profit, other, dividends,
   buybacks, capital spending] in millions of dollars. Parts 1 to 7 add up to sales exactly. One color per part.
   Research, depreciation and interest are null where a company does not report the line or the figure is held out
   (its amount is then inside running costs); null prints as "n/a" or "held", never as 0. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var P = [
    { i: 1, name: "Costs of goods, staff and running the business", short: "Running costs", c: "var(--sd-run)",
      sub: "What the companies paid suppliers and staff, plus rent, shipping, marketing and every other cost of the year, less other income such as interest earned on cash. Filings do not separate staff pay from other costs for most companies, so this page cannot either." },
    { i: 2, name: "Research and development", short: "Research", c: "var(--sd-rd)", sub: "" },
    { i: 3, name: "Depreciation", short: "Depreciation", c: "var(--sd-da)",
      sub: "" },
    { i: 4, name: "Interest to lenders", short: "Interest", c: "var(--sd-int)", sub: "" },
    { i: 5, name: "Income taxes", short: "Income taxes", c: "var(--sd-tax)",
      sub: "Income tax expense for the year, to all governments, U.S. and foreign. It is the amount charged against the year’s profit, which can differ from the cash paid in the year. Sales taxes and payroll taxes are not in it." },
    { i: 6, name: "Profit", short: "Profit", c: "var(--sd-ni)",
      sub: "Net income: what is left for the companies’ shareholders after every cost, interest and income tax." },
    { i: 7, name: "Other costs and items", short: "Other items", c: "var(--sd-oth)",
      sub: "The remainder that makes the parts add up to exactly one dollar: the share of profit that belongs to outside partners in subsidiaries, the results of businesses sold or closed during the year, and profit from companies that are part-owned." }];
  var D, Y, ROWS, BY = {}, NORD = 0;

  /* millions of dollars -> "$15.44 trillion" / "$713.2 billion" / "$8 million" (short: T / B / M) */
  function money(m, short) {
    var a = Math.abs(m), neg = m < 0 ? "−" : "";
    if (a === 0) return "$0";
    if (a >= 999950) return neg + "$" + MM.num(a / 1e6, 2) + (short ? "T" : " trillion");
    if (a >= 999.5) return neg + "$" + MM.num(a / 1e3, a >= 99950 ? 0 : 1) + (short ? "B" : " billion");
    return neg + "$" + MM.num(a, 0) + (short ? "M" : " million");
  }
  /* cents out of one dollar of sales: "76.4¢", "−2.1¢", "under 0.1¢", "about 0¢" for a hair below zero, "$1.23" once past a dollar */
  function ct(v, R) {
    if (v == null || !R) return "n/a";
    var c = 100 * v / R, a = Math.abs(c), neg = c < 0 ? "−" : "";
    if (v === 0) return "0¢";
    if (a >= 99.95) return neg + "$" + MM.num(a / 100, 2);
    if (a < 0.05) return neg ? "about 0¢" : "under 0.1¢";       /* a hair below zero reads as about zero, not as "minus under" */
    return neg + MM.num(a, 1) + "¢";
  }
  function fy(y) { return "fiscal " + y; }
  function observe(box, draw) {
    if (window.ResizeObserver && !box._sdObs) { var lw = box.clientWidth; box._sdObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._sdDraw(); } }); box._sdObs.observe(box); }
    box._sdDraw = draw;
  }
  function plural(n, one, many) { return MM.num(n, 0) + " " + (n === 1 ? one : many); }

  /* One dollar as a bar. Parts above zero are stacked left to right. When a part is below zero (a loss, a tax credit)
     the parts above zero add up to more than a dollar: the bar then shows them all and a mark sits at the $1 point. */
  function bar(v, small, label) {
    var R = v[0], pos = 0, wrap = h("div", { cls: "sd-bar" + (small ? " sm" : ""), role: "img", "aria-label": label + ": " + P.map(function (p) { return p.short + " " + ct(v[p.i], R); }).join(", ") + "." });
    P.forEach(function (p) { if (v[p.i] > 0) pos += v[p.i]; });
    P.forEach(function (p) {
      if (!(v[p.i] > 0)) return;
      wrap.appendChild(h("span", { style: "flex:" + (100 * v[p.i] / pos).toFixed(3) + " 1 0;background:" + p.c }, h("b", { text: ct(v[p.i], R) })));
    });
    var mark = null;
    if (pos > R * 1.0005) {
      wrap.appendChild(h("u", { style: "left:" + (100 * R / pos).toFixed(3) + "%" }));
      mark = h("i", { style: "left:" + (100 * R / pos).toFixed(3) + "%", title: "One dollar of sales" }); wrap.appendChild(mark);
    }
    /* a label shows only when it fits its segment and the one-dollar mark does not cut through it */
    function fit() {
      var mx = mark ? wrap.clientWidth * R / pos : null;      /* offsets, not screen boxes: the segments grow in with a transform */
      Array.prototype.forEach.call(wrap.children, function (sg) {
        var b = sg.firstChild; if (!b || sg.tagName !== "SPAN") return; b.style.visibility = "hidden";
        var ok = b.offsetWidth + (small ? 10 : 14) <= sg.clientWidth, x0 = sg.offsetLeft + b.offsetLeft;
        if (ok && mx != null && mx > x0 - 5 && mx < x0 + b.offsetWidth + 5) ok = false;
        b.style.visibility = ok ? "visible" : "hidden";
      });
    }
    setTimeout(fit, 0); observe(wrap, fit);
    wrap._over = pos > R * 1.0005 ? pos / R : 0;
    return wrap;
  }
  function scale(b) {
    var sc = h("div", { cls: "sd-scale", "aria-hidden": "true" }, h("span", { style: "left:0", text: "0¢" }));
    if (b._over) { sc.appendChild(h("span", { cls: "r", style: "left:" + (100 / b._over).toFixed(3) + "%", text: "$1 of sales" })); }
    else sc.appendChild(h("span", { cls: "r", style: "left:100%", text: "$1.00" }));
    return sc;
  }
  function tipParts(title, v, extra) {
    var d = MM.tipRows(title, P.map(function (p) { return [p.c, p.short, ct(v[p.i], v[0])]; }));
    if (extra) d.appendChild(h("div", { text: extra }));
    return d;
  }

  function prep(data) {
    D = data; Y = String(D.year); ROWS = D.rows.filter(function (r) { return r.y[Y]; });
    D.rows.forEach(function (r) { BY[r.s] = r; });
    var N = D.now, c = D.cov;
    var k = N.all.k, n = N.all.n, S = N.all.v[0];
    NORD = 100 * (S - k[3]) / S;                 /* share of sales at companies that report no research line */
    P[1].sub = "Counted only where a company reports it as its own line: " + k[0] + " of the " + n + " companies do. The other " + (n - k[0]) + " make " + MM.pct(NORD, 0) + " of the sales. For them research is either zero or sits inside running costs under another name.";
    P[2].sub = "Each company’s own depreciation and amortization line: the year’s share of the cost of buildings, equipment, software and purchased brands and patents bought in earlier years. It can hold other things a company puts on that line, such as leased vehicles at Ford and General Motors or video content at Amazon. No cash leaves the company for it this year; the cash left when the things were bought. " +
      (n - k[1] ? plural(n - k[1], "company tags", "companies tag") + " no standard line for it (" + MM.pct(100 * (S - k[4]) / S, 1) + " of sales); theirs sits inside running costs." : "");
    P[3].sub = "Interest expense on money the companies borrowed. " + N.int[0] + " companies report it as its own line" + (N.held[2] ? ", and for " + N.held[2] + " of them the figure is held out this year (see Question 5)" : "") + ". For " + N.int[1] + " the cash interest they report paying is used instead. " + N.int[2] + " report neither. Interest that is not reported or is held out sits inside running costs.";
    Array.prototype.forEach.call(document.querySelectorAll(".sd-thru"), function (e) { e.textContent = "Data through fiscal " + D.year + ". Data last changed " + MM.day(D.readET) + "."; });
    var st = $("stamp"); st.textContent = "";
    [["Fiscal year ", String(D.year)], [plural(N.all.n, "company", "companies") + " in the S&P 500", ""], ["Data last changed ", MM.day(D.readET)]].forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
  }

  /* ---- the lead: one dollar ---- */
  function lead() {
    var N = D.now, v = N.all.v, R = v[0], c = D.cov, H = D.hist, f0 = H.fixed[0].v, f1 = H.fixed[H.fixed.length - 1].v;
    $("lead-big").textContent = "Out of each dollar of sales in " + fy(D.year) + ", " + ct(v[1], R) + " went to running costs. Everything but profit came to " + ct(R - v[6], R) + ", and " + ct(v[6], R) + " was left as profit.";
    var b = bar(v, false, "One dollar of sales at " + N.all.n + " large U.S. companies, " + fy(D.year));
    var box = $("lead-bar"); box.textContent = ""; box.appendChild(b); box.appendChild(scale(b));
    MM.key($("lead-key"), P.map(function (p) { return [p.c, p.short + " " + ct(v[p.i], R)]; }));
    var says = $("lead-says"); says.textContent = "";
    [ "The " + N.all.n + " companies reported " + money(R) + " of sales. " + money(v[1]) + " of it, " + ct(v[1], R) + " of each dollar, paid for goods, staff and running the business. Research reported as its own line took " + ct(v[2], R) + "; " + MM.pct(NORD, 0) + " of the sales come from companies that report no research line. Depreciation took " + ct(v[3], R) + ".",
      "Lenders received " + ct(v[4], R) + " of each dollar as interest. Income taxes took " + ct(v[5], R) + ". Profit was " + ct(v[6], R) + ", or " + money(v[6]) + " in all.",
      "For the " + H.fixed[0].n + " companies with a full record since " + H.since + ", profit was " + ct(f0[6], f0[0]) + " of each sales dollar in " + fy(H.since) + " and " + ct(f1[6], f1[0]) + " in " + fy(D.year) + ". Income taxes went from " + ct(f0[5], f0[0]) + " to " + ct(f1[5], f1[0]) + "."
    ].forEach(function (t) { says.appendChild(h("li", { text: t })); });
    var cv = $("lead-cover"), nl = c.eligible - c.ok, ns = c.leftNoSales; cv.textContent = "";
    cv.appendChild(document.createTextNode("Coverage: " + N.all.n + " of the " + c.list + " companies in the S&P 500. " + c.leftOutBySector + " banks, insurers, other financial companies and real estate trusts are left out by rule, because they do not have sales in the ordinary sense. Of the other " + c.eligible + ", " + plural(c.eligible - c.ok, "company", "companies") + " did not pass the checks for " + fy(D.year) + " and " + (nl === 1 ? "is" : "are") + " left out. " +
      (ns ? ns + " of those " + nl + " " + (ns === 1 ? "has" : "have") + " no sales figure in the SEC data, so the share of all sales that is covered cannot be stated. " + (nl - ns > 0 ? "The other " + (nl - ns) + " tagged " + money(c.leftSales) + " of sales, against " + money(c.okSales) + " for the " + N.all.n + " that are in. " : "") :
        (nl ? "They tagged " + money(c.leftSales) + " of sales, against " + money(c.okSales) + " for the " + N.all.n + " that are in. " : ""))));
    cv.appendChild(h("a", { href: "#method", text: "How the checks work ›" }));
  }

  /* ---- Q1: the parts, one by one ---- */
  function parts() {
    var N = D.now, v = N.all.v, R = v[0], box = $("rows"), max = 0; box.textContent = "";
    P.forEach(function (p) { if (Math.abs(v[p.i]) > max) max = Math.abs(v[p.i]); });
    $("parts-cap").textContent = "All " + N.all.n + " companies added together, " + fy(D.year) + ". Sales: " + money(R) + ". Each part in cents out of one dollar of sales, and in dollars. The seven parts add up to exactly one dollar.";
    P.forEach(function (p) {
      var x = v[p.i], row = h("div", { cls: "sd-row", tabindex: 0 },
        h("span", { cls: "sd-nm" }, h("i", { style: "background:" + p.c }), p.name),
        h("span", { cls: "sd-val" }, h("i", { cls: x < 0 ? "neg" : "", style: "--sd-w:" + (Math.abs(x) / max).toFixed(4) + ";background:" + p.c }), h("b", { text: ct(x, R) }), h("em", { text: money(x, true) })),
        h("span", { cls: "sd-sub", text: p.sub }));
      MM.tipOn(row, function () { return MM.tipBox(p.name, ct(x, R) + " of each dollar of sales.", money(x) + " of " + money(R) + "."); });
      box.appendChild(row);
    });
    var tb = $("parts-tbl"), sum = 0; tb.textContent = "";
    P.forEach(function (p) { sum += v[p.i]; tb.appendChild(h("tr", null, h("td", null, h("span", { cls: "sd-dot", style: "background:" + p.c }), p.name), h("td", { cls: "n", text: "$" + MM.num(v[p.i], 0) + (v[p.i] < 0 ? " (below zero)" : "") }), h("td", { cls: "n", text: ct(v[p.i], R) }))); });
    tb.appendChild(h("tr", { cls: "sd-tot" }, h("td", { text: "Sales" }), h("td", { cls: "n", text: "$" + MM.num(sum, 0) }), h("td", { cls: "n", text: "$1.00" })));
  }

  /* ---- Q2: what happens to the profit ---- */
  function cash() {
    var N = D.now, c = N.all.cash, R = c[1], da = 0, box = $("cash"); box.textContent = "";
    var nr = N.held[3] + N.held[4];
    ROWS.forEach(function (r) { var v = r.y[Y]; if (v[8] != null && v[9] != null && v[10] != null) da += v[3] || 0; });
    var items = [["Profit", c[2], "background:var(--sd-ni)", "", "Net income, as in the bar above."],
      ["Dividends paid to shareholders", c[3], "", "sd-n0", "Cash paid out to the owners of the shares."],
      ["Buying back the company’s own shares", c[4], "", "sd-n1", "Cash spent buying the company’s shares on the market. This returns cash to the shareholders who sell and leaves fewer shares outstanding."],
      ["Capital spending", c[5], "", "sd-n2", "Cash spent on buildings, equipment and other long-lived property. It is paid out of the cash the business brings in, not out of profit alone. Compare it with depreciation, the charge for such spending in earlier years."],
      ["Depreciation, for comparison", da, "background:var(--sd-da)", "", "The same line as in the bar above, for these " + c[0] + " companies."]];
    var max = 0; items.forEach(function (p) { if (p[1] > max) max = p[1]; });
    $("cash-cap").textContent = "The " + c[0] + " companies whose filings give all three payments, " + fy(D.year) + ". The other " + (N.all.n - c[0]) + " are left out of this chart" + (nr ? "; " + nr + " of them because a dividend or buyback line the company tagged the year before is not reported this year" : "") + ". Cents out of one dollar of their sales (" + money(R) + "). These lines are not parts of one whole and are not meant to add up.";
    items.forEach(function (p) {
      var row = h("div", { cls: "sd-row", tabindex: 0 }, h("span", { cls: "sd-nm", text: p[0] }),
        h("span", { cls: "sd-val" }, h("i", { cls: p[3], style: "--sd-w:" + (p[1] / max).toFixed(4) + (p[2] ? ";" + p[2] : "") }), h("b", { text: ct(p[1], R) }), h("em", { text: money(p[1], true) })),
        h("span", { cls: "sd-sub", style: "padding-left:0", text: p[4] }));
      MM.tipOn(row, function () { return MM.tipBox(p[0], ct(p[1], R) + " of each dollar of sales.", money(p[1]) + "."); });
      box.appendChild(row);
    });
    var paid = c[3] + c[4], kept = c[2] - paid;
    $("cash-read").textContent = "Out of " + ct(c[2], R) + " of profit per dollar of sales, the companies paid " + ct(c[3], R) + " in dividends and spent " + ct(c[4], R) + " buying back their own shares. Together that equals " + MM.pct(100 * paid / c[2], 0) + " of profit. " +
      (kept >= 0 ? "The remaining " + ct(kept, R) + " stayed in the companies." : "Dividends and buybacks together were " + ct(-kept, R) + " more than profit.") +
      " Capital spending was " + ct(c[5], R) + ", against " + ct(da, R) + " of depreciation.";
  }

  /* ---- Q3: year by year ---- */
  function years() {
    var H = D.hist, F = H.fixed, x = [], i, small = [2, 3, 4, 5, 6];
    for (i = H.since; i <= D.year; i++) x.push(String(i));
    var S = small.map(function (k) { var p = P[k - 1]; return { name: p.short, color: p.c, v: F.map(function (f) { return 100 * f.v[k] / f.v[0]; }) }; });
    MM.line($("hist"), { x: x, series: S, pad: 0, mR: 176, fmt: function (v, axis) { return MM.num(v, axis ? 0 : 1) + "¢"; }, xTick: function (lab) { return lab; }, tipTitle: function (lab) { return "Fiscal " + lab; },
      aria: "Cents of each sales dollar that went to research, depreciation, interest, income taxes and profit, each fiscal year from " + H.since + " to " + D.year + ", for a fixed set of " + F[0].n + " companies. A table below has the numbers." });
    MM.key($("hist-key"), small.map(function (k) { var p = P[k - 1], f = F[F.length - 1]; return [p.c, p.short + " " + ct(f.v[k], f.v[0]), 1]; }));
    $("hist-cap").textContent = "The same " + F[0].n + " companies in every year: the ones that pass both checks in every fiscal year from " + H.since + " to " + D.year + ". These are today’s S&P 500 members followed backward, not the index as it stood in each year: companies that left the index, failed or were bought are not in it. Cents out of one dollar of sales. Running costs, the largest part, are in the table below and in the sentence under the chart.";
    var a = F[0].v, b = F[F.length - 1].v, lo = 0, hi = 0;
    F.forEach(function (f, j) { var m = f.v[6] / f.v[0]; if (m < F[lo].v[6] / F[lo].v[0]) lo = j; if (m > F[hi].v[6] / F[hi].v[0]) hi = j; });
    $("hist-read").textContent = "Running costs took " + ct(a[1], a[0]) + " of each dollar in " + fy(H.since) + " and " + ct(b[1], b[0]) + " in " + fy(D.year) + ". Research went from " + ct(a[2], a[0]) + " to " + ct(b[2], b[0]) + ", depreciation from " + ct(a[3], a[0]) + " to " + ct(b[3], b[0]) + ", interest from " + ct(a[4], a[0]) + " to " + ct(b[4], b[0]) + " and income taxes from " + ct(a[5], a[0]) + " to " + ct(b[5], b[0]) +
      ". Profit was lowest in " + fy(x[lo]) + " at " + ct(F[lo].v[6], F[lo].v[0]) + " and highest in " + fy(x[hi]) + " at " + ct(F[hi].v[6], F[hi].v[0]) + ".";
    var tb = $("hist-tbl"); tb.textContent = "";
    F.forEach(function (f, j) {
      var tr = h("tr", null, h("td", { text: x[j] }));
      P.forEach(function (p) { tr.appendChild(h("td", { cls: "n", text: ct(f.v[p.i], f.v[0]) })); });
      tr.appendChild(h("td", { cls: "n", text: money(f.v[0], true) }));
      var any = H.any[H.years.indexOf(+x[j])];
      tr.appendChild(h("td", { cls: "n", text: any.n + " · " + ct(any.v[6], any.v[0]) }));
      tb.insertBefore(tr, tb.firstChild);
    });
  }

  /* ---- Q4: sector by sector ---- */
  function sectors() {
    var N = D.now, box = $("secs"), names = Object.keys(N.sec).filter(function (s) { return N.sec[s].n > 0; }); box.textContent = "";
    names.sort(function (a, b) { return N.sec[b].v[1] / N.sec[b].v[0] - N.sec[a].v[1] / N.sec[a].v[0]; });
    function row(name, q, cls) {
      var r = h("div", { cls: "sd-sec" + (cls || ""), tabindex: 0 }, h("span", { cls: "sd-sn" }, name, h("small", { text: plural(q.n, "company", "companies") + " · " + money(q.v[0], true) + " of sales" })), bar(q.v, true, name));
      MM.tipOn(r, function () { return tipParts(name, q.v, plural(q.n, "company", "companies") + ", " + money(q.v[0]) + " of sales."); });
      box.appendChild(r);
    }
    row("All " + N.all.n + " companies", N.all, " all");
    names.forEach(function (s) { row(s, N.sec[s]); });
    MM.key($("secs-key"), P.map(function (p) { return [p.c, p.short]; }));
    var hi = N.sec[names[0]], lo = N.sec[names[names.length - 1]], pr = names.slice().sort(function (a, b) { return N.sec[b].v[6] / N.sec[b].v[0] - N.sec[a].v[6] / N.sec[a].v[0]; }), dep = names.slice().sort(function (a, b) { return N.sec[b].v[3] / N.sec[b].v[0] - N.sec[a].v[3] / N.sec[a].v[0]; }), rdS = names.slice().sort(function (a, b) { return N.sec[b].v[2] / N.sec[b].v[0] - N.sec[a].v[2] / N.sec[a].v[0]; });
    var pt = N.sec[pr[0]], pb = N.sec[pr[pr.length - 1]], dp = N.sec[dep[0]], rs = N.sec[rdS[0]];
    $("secs-read").textContent = "Running costs took the most in " + names[0] + ", " + ct(hi.v[1], hi.v[0]) + " of each dollar, and the least in " + names[names.length - 1] + ", " + ct(lo.v[1], lo.v[0]) + ". Profit per dollar of sales was highest in " + pr[0] + " at " + ct(pt.v[6], pt.v[0]) + " and lowest in " + pr[pr.length - 1] + " at " + ct(pb.v[6], pb.v[0]) +
      ". " + dep[0] + " had the most depreciation, " + ct(dp.v[3], dp.v[0]) + ", and " + rdS[0] + " the most research, " + ct(rs.v[2], rs.v[0]) + ".";
    $("secs-rd").textContent = "Research is counted only where a company reports it as its own line. Companies with " + MM.pct(NORD, 0) + " of the sales here report no such line. The largest case is Amazon: its annual report has one line called technology and infrastructure, " + $("secs-rd").getAttribute("data-amzn") + ", which also holds the running costs of its data centers, so none of it is counted as research here.";
    var tb = $("secs-tbl"); tb.textContent = "";
    function trow(name, q, cls) { var tr = h("tr", cls ? { cls: cls } : null, h("td", { text: name })); P.forEach(function (p) { tr.appendChild(h("td", { cls: "n", text: ct(q.v[p.i], q.v[0]) })); }); tr.appendChild(h("td", { cls: "n", text: String(q.n) })); tr.appendChild(h("td", { cls: "n", text: money(q.v[0], true) })); tb.appendChild(tr); }
    names.forEach(function (s) { trow(s, N.sec[s]); }); trow("All companies", N.all, "sd-tot");
  }

  /* ---- Q5: one company ---- */
  function company(slot, sym) {
    var r = BY[sym], out = $("co-" + slot), v = r.y[Y], R = v[0], sec = D.now.sec[r.sec]; out.textContent = "";
    out.appendChild(h("h3", { cls: "sd-ch" }, r.n, h("small", { text: r.s })));
    out.appendChild(h("p", { cls: "sd-cm", text: r.sec + ". Year ended " + MM.day(r.end) + ", counted as " + fy(D.year) + ". Sales: " + money(R) + "." }));
    var b = bar(v, false, "One dollar of sales at " + r.n + ", " + fy(D.year)); out.appendChild(b); out.appendChild(scale(b));
    var cells = h("div", { cls: "sd-cells" });
    var HK = { 2: "rd", 3: "da", 4: "int" }, hold = r.hold || {}, hy = hold[Y] || [], ip = r.ip || [];
    function gone(w, y, i) { return w[i] == null ? ((hold[y] || []).indexOf(HK[i]) >= 0 ? "held" : "n/a") : ""; }
    P.forEach(function (p) {
      var g = gone(v, Y, p.i);
      cells.appendChild(h("div", { cls: "sd-cell" }, h("span", { cls: "sd-cn" }, h("i", { style: "background:" + p.c }), p.short), h("b", { text: g || ct(v[p.i], R) }), h("em", { text: g === "held" ? "held out, see below" : g ? "not reported" : money(v[p.i], true) })));
    });
    out.appendChild(cells);
    var loss = v[6] < 0, over = b._over, posSum = 0;
    P.forEach(function (p) { if (v[p.i] > 0) posSum += v[p.i]; });
    if (over) out.insertBefore(h("p", { cls: "sd-over", text: (loss ? "Loss: " + ct(-v[6], R) + " for each dollar of sales. " : "") + "The parts above zero add up to " + ct(posSum, R) + ". The striped stretch past the $1 mark is what sales did not cover." }), cells);
    out.appendChild(h("p", { cls: "sd-say", text: (loss ? r.n + " reported a loss of " + ct(-v[6], R) + " per dollar of sales: its costs, interest and taxes came to more than its sales, so the bar runs past the one-dollar mark." :
      r.n + " kept " + ct(v[6], R) + " of each dollar of sales as profit, after " + ct(v[1], R) + " of running costs" + (over ? ". One part is below zero, so the others add up to more than a dollar and the bar runs past the one-dollar mark." : ".")) +
      " Across the " + sec.n + " " + r.sec + " companies here, profit was " + ct(sec.v[6], sec.v[0]) + " and running costs " + ct(sec.v[1], sec.v[0]) + "." }));
    out.appendChild(h("h4", { cls: "sd-h4", text: "Paid out and invested, per dollar of sales" }));
    var c3 = h("div", { cls: "sd-cells three" });
    [["Dividends", v[8], "div"], ["Share buybacks", v[9], "buy"], ["Capital spending", v[10], ""]].forEach(function (p) { c3.appendChild(h("div", { cls: "sd-cell" }, h("span", { cls: "sd-cn", text: p[0] }), h("b", { text: p[1] == null ? "n/a" : ct(p[1], R) }), h("em", { text: p[1] == null ? (hy.indexOf(p[2]) >= 0 ? "not reported" : "not tagged") : money(p[1], true) }))); });
    out.appendChild(c3);
    var fl = h("ul", { cls: "sd-flags" });
    function flag(t) { fl.appendChild(h("li", { text: t })); }
    flag(r.how === "t" ? "Sales figure confirmed against a cost total or profit line in the same annual report." : "Sales figure used as the annual report tags it. The report’s cost lines do not form a total it could be tested against.");
    if (hy.indexOf("int") >= 0) flag("Interest is held out for " + fy(D.year) + ". The figure tagged is less than 40% of the level in the years around it while sales were steady, which points to a narrower tag, not a real change. It is shown as “held” and its amount sits inside running costs.");
    else if (r.ih === "p") flag("No interest expense is tagged, so interest is the cash interest the company reports paying.");
    else if (!r.ih) flag("No interest line is tagged. Any interest sits inside running costs.");
    if (hy.indexOf("rd") >= 0) flag("Research is held out for " + fy(D.year) + ": the figure tagged is less than 40% of the level in the years around it while sales were steady. It is shown as “held” and its amount sits inside running costs.");
    else if (v[2] == null) flag("No research and development line is tagged. Any such spending sits inside running costs.");
    if (hy.indexOf("da") >= 0) flag("Depreciation is held out for " + fy(D.year) + ": the figure tagged is far below the level in the years around it while sales were steady. It is shown as “held” and its amount sits inside running costs.");
    else if (v[3] == null) flag("No standard depreciation line is tagged. Depreciation sits inside running costs.");
    else if (r.dh === "s") flag("Depreciation is the sum of two lines the report tags: depreciation, and amortization of purchased brands, patents and the like.");
    else if (r.dh === "a") flag("Depreciation is the sum of two lines the report tags: a depreciation line, and amortization of purchased brands, patents and the like.");
    else if (r.dh === "d") flag("Depreciation is the depreciation line alone. No amortization line is tagged.");
    if (hy.indexOf("div") >= 0) flag("No dividend line is tagged for " + fy(D.year) + " although one was the year before, so dividends are shown as not reported, not as zero.");
    if (hy.indexOf("buy") >= 0) flag("No buyback line is tagged for " + fy(D.year) + " although one was the year before, so buybacks are shown as not reported, not as zero.");
    if (r.pd) flag("Profit before tax is not tagged. It is taken as net income plus income tax.");
    if (r.nh) flag(r.nh === "common" ? "Profit is net income available to common shareholders, the figure the report tags." : r.nh === "pl" ? "Profit is net income including any share that belongs to outside partners. The report tags no separate figure for the company’s own shareholders." : "Profit is net income less the share that belongs to outside partners, from the two figures the report tags.");
    out.appendChild(fl);
    var ys = Object.keys(r.y).sort(), tb = h("tbody"), hd = h("tr", null, h("th", { text: "Fiscal year" })), anyHeld = false, anyNa = false, anyPaid = false, heldY = {};
    P.forEach(function (p) { hd.appendChild(h("th", { cls: "n", text: p.short })); }); hd.appendChild(h("th", { cls: "n", text: "Sales" }));
    ys.reverse().forEach(function (y) {
      var w = r.y[y], tr = h("tr", null, h("td", { text: y }));
      P.forEach(function (p) {
        var g = gone(w, y, p.i), paid = p.i === 4 && !g && ip.indexOf(+y) >= 0;
        if (g === "held") { anyHeld = true; (heldY[p.short] = heldY[p.short] || []).unshift(y); } else if (g) anyNa = true; if (paid) anyPaid = true;
        tr.appendChild(h("td", { cls: "n" + (g ? " sd-na" : ""), text: g || (ct(w[p.i], w[0]) + (paid ? " †" : "")) }));
      });
      tr.appendChild(h("td", { cls: "n", text: money(w[0], true) })); tb.appendChild(tr);
    });
    var det = h("details", { cls: "sm-d" }, h("summary", { text: "See every year for " + r.n }), h("div", { cls: "sm-scroll" }, h("table", { cls: "sm-tbl sd-t" }, h("thead", null, hd), tb)));
    var foot = [];
    if (anyNa) foot.push("n/a: the company tagged no standard line for it that year; the amount sits inside running costs.");
    if (anyHeld) foot.push("held (" + Object.keys(heldY).map(function (k) { return k.toLowerCase() + " " + heldY[k].join(", "); }).join("; ") + "): a figure was tagged but it is far below the level in the years around it or the year after it (less than 40%) while sales were steady, which points to a narrower tag; it is not shown and its amount sits inside running costs.");
    if (anyPaid) foot.push("† cash interest paid, used where no interest expense is tagged.");
    if (foot.length) det.appendChild(h("p", { cls: "sd-src", text: foot.join(" ") }));
    var bad = Object.keys(r.bad || {}).sort();
    if (bad.length) det.appendChild(h("p", { cls: "sd-src", text: "Left out because a check did not pass: " + bad.map(function (y) { return y + " (" + D.why[r.bad[y]] + ")"; }).join("; ") + "." }));
    out.appendChild(det);
  }
  function pickers() {
    var secs = {}, names;
    ROWS.forEach(function (r) { (secs[r.sec] = secs[r.sec] || []).push(r); });
    names = Object.keys(secs).sort();
    var bySales = ROWS.slice().sort(function (a, b) { return b.y[Y][0] - a.y[Y][0]; });
    [["a", "KR", 0], ["b", "MSFT", 1]].forEach(function (q) {
      var sel = $("sel-" + q[0]); sel.textContent = "";
      names.forEach(function (s) {
        var og = h("optgroup", { label: s });
        secs[s].slice().sort(function (a, b) { return a.n.localeCompare(b.n); }).forEach(function (r) { og.appendChild(h("option", { value: r.s, text: r.n + " (" + r.s + ")" })); });
        sel.appendChild(og);
      });
      var start = BY[q[1]] && BY[q[1]].y[Y] ? q[1] : bySales[q[2]].s;
      sel.value = start; company(q[0], start);
      sel.addEventListener("change", function () { company(q[0], sel.value); });
    });
  }

  /* ---- method ---- */
  function notes() {
    var N = D.now, c = D.cov, H = D.hist, tb = $("left-tbl"); tb.textContent = "";
    D.left.forEach(function (x) { tb.appendChild(h("tr", null, h("td", { text: x[1] + " (" + x[0] + ")" }), h("td", { text: x[2] }), h("td", { text: D.why[x[3]] || x[3] }), h("td", { cls: "n", text: x[4] ? money(x[4], true) : "none tagged" }))); });
    $("left-sum").textContent = "See the " + plural(D.left.length, "company", "companies") + " left out of " + fy(D.year) + ", and why";
    $("n-fy").textContent = "Fiscal " + D.year + " means a company’s financial year that ended between June " + D.year + " and May " + (D.year + 1) + ". Most end in December " + D.year + ". A retailer whose year ended in January " + (D.year + 1) + " is in fiscal " + D.year + ".";
    $("n-test").textContent = "Check 1, sales against costs. The sales figure is compared with the cost totals and profit lines in the same annual report, for example sales minus cost of sales equals gross profit. " + N.tested + " of the " + N.all.n + " sales figures agree with such a line to within " + MM.num(100 * D.tol, 1) + "% of sales. For the other " + (N.all.n - N.tested) + " the report tags one sales figure and its cost lines do not form a total that can be tested, so the figure is used as tagged. Where a report carries two different sales figures and neither can be confirmed, the year is left out.";
    $("n-bottom").textContent = "Check 2, profit. Profit before tax, minus income tax, must equal net income, after the items the report tags between them, to within " + MM.num(100 * D.tol, 1) + "% of sales. For " + plural(N.preDerived, "company", "companies") + " the report tags no profit before tax, and it is taken as net income plus income tax.";
    $("n-fixed").textContent = "The year-by-year chart uses a fixed set of " + H.fixed[0].n + " companies that pass both checks in every fiscal year from " + H.since + " to " + D.year + ". These are companies in the S&P 500 today, followed backward. Companies that left the index, failed or were bought are not in it, so it is not a history of the index. The last column of the table under that chart gives the count and profit for every company that passed in each year.";
    $("n-list").textContent = "The company list and its sectors are the S&P 500 members as this site keeps them, last checked " + MM.day(D.listAt) + ". Two share classes of one company count once: " + c.list + " companies.";
  }

  MM.load("../data/sales-dollar.json", [prep, lead, parts, cash, years, sectors, pickers, notes]);
})();
