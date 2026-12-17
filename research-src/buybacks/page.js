/* buybacks page: reads ../data/buybacks.json and draws everything. Uses MM from tools-shared/kit.js.
   Text from data goes in with textContent only. Money in the file is in millions of dollars. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var BUY = "var(--c-hedge)", DIV = "var(--c-small)";
  var QM = ["Jan–Mar", "Apr–Jun", "Jul–Sep", "Oct–Dec"];
  function ql(k) { return QM[+k[5] - 1] + " " + k.slice(0, 4); }
  function money(m, dec) {
    if (m == null) return "–";
    var a = Math.abs(m), sg = m < 0 ? "−" : "";
    if (a >= 1e6) return sg + "$" + MM.num(a / 1e6, 2) + " trillion";
    if (a >= 1000) return sg + "$" + MM.num(a / 1000, dec == null ? (a >= 1e4 ? 1 : 2) : dec) + " billion";
    if (a >= 1) return sg + "$" + MM.num(a, 0) + " million";
    if (a === 0) return "$0";
    return sg + "$" + MM.num(a * 1000, 0) + " thousand";
  }
  function moneyShort(m) { if (m == null) return "–"; if (m === 0) return "$0"; var a = Math.abs(m); return a >= 1000 ? "$" + MM.num(m / 1000, a >= 1e4 ? 0 : 1) + "B" : "$" + MM.num(m, 0) + "M"; }
  function usd(v) { return money(v / 1e6); }
  function nm(n) { return n.replace(/\s*\(The\)$/, "").replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Co\.|plc|Ltd\.?)$/i, ""); }
  function shares(n) { return n >= 1e9 ? MM.num(n / 1e9, 2) + " billion" : MM.num(n / 1e6, 1) + " million"; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function median(v) { v = v.slice().sort(function (a, b) { return a - b; }); var m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }
  function tbl(id, head, rows, stack) {
    var t = $(id); t.textContent = ""; if (stack) t.classList.add("bb-stack");
    var th = h("tr"); head.forEach(function (x, i) { th.appendChild(h("th", { cls: i ? "n" : "", text: x })); }); t.appendChild(h("thead", null, th));
    var tb = h("tbody"); rows.forEach(function (r) { var tr = h("tr"); r.forEach(function (x, i) { tr.appendChild(h("td", { cls: i ? "n" : "", text: x, "data-h": head[i] })); }); tb.appendChild(tr); }); t.appendChild(tb);
  }
  function tabs(el, items, on) {
    el.textContent = "";
    items.forEach(function (t, i) { var b = h("button", { type: "button", "aria-pressed": i ? "false" : "true", text: t }); b.addEventListener("click", function () { [].forEach.call(el.children, function (c, j) { c.setAttribute("aria-pressed", j === i ? "true" : "false"); }); on(i); }); el.appendChild(b); });
    on(0);
  }
  function nameEl(r, tag) { var e = h("span", { cls: "nm", text: r.n }); e.appendChild(h("em", { text: r.s })); return e; }

  var D, R, byS = {}, H, last4;
  function qEnd(k) { return k.slice(0, 4) + ["-03-31", "-06-30", "-09-30", "-12-31"][+k[5] - 1]; }
  function prevQ(k) { var y = +k.slice(0, 4), q = +k[5] - 1; return q ? y + "Q" + q : (y - 1) + "Q4"; }
  var WHY = { stop: "its filings stopped tagging its buyback line after it had bought back in most quarters; we cannot tell whether it stopped buying, so later quarters are left blank rather than counted as zero",
    late: "the SEC’s data file for it does not yet include a cash-flow statement for the latest quarter", gap: "one of its latest four quarters could not be built from its tagged filings" };
  var SHWHY = { short: "Fewer than five years of share counts on file", none: "No share count on file", stale: "No recent share count on file", "break": "A jump in the count that is not a stock split (often a merger) breaks the record" };

  function glance() {
    var X = R.filter(function (r) { return r.b4 != null; }), tot = 0, div = 0, nd = 0;
    X.forEach(function (r) { tot += r.b4; if (r.d4 != null) { div += r.d4; nd++; } });
    var mt = money(tot, 2).split(" "); $("g-tot").textContent = mt[0]; if (mt[1]) $("g-tot").appendChild(h("small", { text: mt[1] }));
    var late = X.filter(function (r) { return r.b4e < qEnd(D.lastQ); }).length;
    $("g-tot-say").textContent = "paid for their own shares by the " + X.length + " S&P 500 companies with complete data, each over its own latest four quarters (" + (late ? late + " of them end in " + ql(prevQ(D.lastQ)) + ", the rest in " + ql(D.lastQ) + " or later" : "through " + ql(D.lastQ)) + "). Over the same quarters they paid " + money(div, 0) + " in dividends. " + plural(R.length - X.length, "more company is", "more companies are") + " not counted; see the list under Question 1.";
    var A = D.agg, n = A.buy.length, a = 0, b = 0;
    for (var i = n - 4; i < n; i++) a += A.buy[i];
    for (i = n - 8; i < n - 4; i++) b += A.buy[i];
    $("g-tot-delta").textContent = "For the fixed set of " + A.set + " companies tracked since 2015, buybacks in the last four quarters were " + MM.pct(Math.abs(100 * (a - b) / b), 0) + (a >= b ? " higher" : " lower") + " than in the four before.";
    var top = X[0];
    $("g-top").textContent = money(top.b4, 1);
    $("g-top-say").textContent = nm(top.n) + " (" + top.s + ") paid this for its own shares in its last four quarters, " + MM.pct(100 * top.b4 / top.cap, 1) + " of its market value today.";
    var S = R.filter(function (r) { return r.sh5 != null; }), down = S.filter(function (r) { return r.sh5 < 0; }).length;
    $("g-sh").textContent = down + " of " + S.length;
    $("g-sh-say").textContent = "companies with a five-year record have fewer shares than five years earlier. The middle company’s count changed " + MM.signed(median(S.map(function (r) { return r.sh5; })), 1) + ".";
    var st = $("stamp"); st.textContent = "";
    st.appendChild(h("li", null, "Quarters through ", h("b", { text: ql(D.lastQ) })));
    st.appendChild(h("li", null, "Filings read ", h("b", { text: MM.day(D.readET || D.generated_at.slice(0, 10)) })));
    if (D.insiders && D.insiders.asOf) st.appendChild(h("li", null, "Insider trades through ", h("b", { text: MM.day(D.insiders.asOf) })));
  }

  /* ---- Q1 ---- */
  function board() {
    var list = $("board"), all = false, mode = 0, X0 = R.filter(function (r) { return r.b4 != null && r.b4 > 0; });
    function rows() { return mode ? X0.filter(function (r) { return r.cap > 0; }).sort(function (a, b) { return b.b4 / b.cap - a.b4 / a.cap; }) : X0; }
    function draw() {
      var X = rows(), v = function (r) { return mode ? 100 * r.b4 / r.cap : r.b4; }, max = v(X[0]), show = X.slice(0, all ? X.length : 15);
      list.textContent = "";
      show.forEach(function (r, i) {
        var row = h("div", { cls: "sm-row", tabindex: 0 });
        row.appendChild(h("span", { cls: "rk", text: String(i + 1) }));
        row.appendChild(nameEl(r));
        row.appendChild(h("span", { cls: "sm-bar" }, h("span", { cls: "bb-trk" }, h("i", { style: "width:" + Math.max(0.3, 100 * v(r) / max).toFixed(1) + "%" })), h("b", { text: mode ? MM.pct(v(r), 1) : money(r.b4) }),
          h("small", { text: mode ? money(r.b4) : MM.pct(100 * r.b4 / r.cap, 1) + " of market value" })));
        MM.tipOn(row, function () { return MM.tipBox(r.n + " (" + r.s + ")", money(r.b4) + " paid for its own shares in its last four quarters.", r.d4 != null ? money(r.d4) + " paid in dividends." : null, "Market value today " + money(r.cap) + ".", r.sec || null); });
        list.appendChild(h("li", null, row));
      });
      $("board-all").textContent = all ? "Show the top 15" : "Show all " + X.length;
      $("board-cap").textContent = (mode ? "Buybacks in each company’s own latest four quarters as a share of the company’s market value on " + MM.day(String(D.capAt).slice(0, 10)) + ". " : "Cash paid for the company’s own shares in its own latest four quarters (most end in " + ql(D.lastQ) + "). ") + X.length + " companies that bought any.";
    }
    $("board-all").addEventListener("click", function () { all = !all; draw(); });
    tabs($("board-tabs"), ["Dollars", "Share of market value"], function (i) { mode = i; draw(); });
    var tot = X0.reduce(function (a, r) { return a + r.b4; }, 0), top10 = X0.slice(0, 10).reduce(function (a, r) { return a + r.b4; }, 0);
    var pm = median(X0.filter(function (r) { return r.cap > 0; }).map(function (r) { return 100 * r.b4 / r.cap; }));
    var known = R.filter(function (r) { return r.b4 != null; }), none = known.length - X0.length;
    $("board-read").textContent = "The ten biggest buyers paid " + MM.pct(100 * top10 / tot, 0) + " of the " + money(tot, 0) + " total. For the middle company that bought any, the last four quarters came to " + MM.pct(pm, 1) + " of its market value. " + plural(none, "company", "companies") + " with a full year on file bought none.";
    var miss = R.filter(function (r) { return r.b4 == null; });
    $("board-miss-sum").textContent = miss.length + " companies are not ranked. See which, and why";
    var why = $("board-miss"); why.textContent = "";
    ["stop", "late", "gap"].forEach(function (k) { var L = miss.filter(function (r) { return (r.b4why || "gap") === k; }); if (L.length) why.appendChild(h("span", { style: "display:block;margin-top:6px", text: L.map(function (r) { return nm(r.n) + " (" + r.s + ")"; }).join(", ") + ": " + WHY[k] + "." })); });
    // zeros as filed: big past buyers now at zero
    var Z = R.filter(function (r) { if (r.b4 !== 0 || !r.q) return false; var p = 0, ok = true; r.q.slice(-8, -4).forEach(function (q) { if (q[0] == null) ok = false; else p += q[0]; }); r._p4 = p; return ok && p >= 5000; }).sort(function (a, b) { return b._p4 - a._p4; });
    $("board-zero").textContent = "A zero means the company’s own filings report no money spent on its shares, not a gap in the data." + (Z.length ? " Some large past buyers are now at zero as filed: " + Z.map(function (r) { return nm(r.n) + " (" + money(r._p4) + " in the four quarters before)"; }).join(", ") + "." : "");
  }

  /* ---- Q2 ---- */
  function history() {
    var A = D.agg, Q = D.quarters, n = Q.length;
    MM.line($("hist"), { x: Q, series: [{ name: "Buybacks", color: BUY, v: A.buy }, { name: "Dividends", color: DIV, v: A.div }], pad: 0, mR: 170,
      fmt: function (v, axis) { return "$" + MM.num(v, axis ? 0 : 1) + "B"; }, xTick: function (lab, i) { return lab.slice(4) === "Q1" ? lab.slice(0, 4) : null; },
      tipTitle: function (lab) { return ql(lab); }, aria: "Buybacks and dividends per quarter for a fixed set of S&P 500 companies since " + ql(Q[0]) + ". The table below has every quarter." });
    MM.key($("hist-key"), [[BUY, "Buybacks", 1], [DIV, "Dividends", 1]]);
    $("hist-cap").textContent = "The same " + A.set + " companies in every quarter: today’s S&P 500 members with a cash-flow statement on file for every quarter from " + ql(Q[0]) + " to " + ql(Q[n - 1]) + ". Companies that joined the market more recently, or have a gap, are left out of this chart.";
    function yr(k) { var t = 0; for (var i = k - 3; i <= k; i++) t += A.buy[i]; return t; }
    var hi = 0; for (var i = 1; i < n; i++) if (A.buy[i] > A.buy[hi]) hi = i;
    var lo = 0; for (i = 1; i < n; i++) if (A.buy[i] < A.buy[lo]) lo = i;
    var ratio = 0, cnt = 0; for (i = 0; i < n; i++) if (A.buy[i] > A.div[i]) cnt++;
    $("hist-read").textContent = "The largest quarter was " + ql(Q[hi]) + " at $" + MM.num(A.buy[hi], 1) + " billion; the smallest was " + ql(Q[lo]) + " at $" + MM.num(A.buy[lo], 1) + " billion. Buybacks were larger than dividends in " + cnt + " of " + n + " quarters. For these " + A.set + " companies, the last four quarters came to $" + MM.num(yr(n - 1), 0) + " billion" + (n >= 24 ? ", against $" + MM.num(yr(n - 21), 0) + " billion in the four quarters to " + ql(Q[n - 21]) + " (not adjusted for inflation)." : ".");
    var rows = []; for (i = n - 1; i >= 0; i--) rows.push([ql(Q[i]), "$" + MM.num(A.buy[i], 1) + "B", "$" + MM.num(A.div[i], 1) + "B"]);
    tbl("hist-tbl", ["Quarter", "Buybacks", "Dividends"], rows);
  }

  /* ---- Q3 ---- */
  function shrink() {
    var S = R.filter(function (r) { return r.sh5 != null; });
    function line(r) {
      var t = r.shThen, w = r.shNow, bits = shares(t[1]) + " on " + MM.day(t[0]) + " to " + shares(w[1]) + " on " + MM.day(w[0]);
      if (r.b20 != null) bits += ". Spent " + money(r.b20) + " on buybacks over the last five years (" + MM.pct(100 * r.b20 / r.cap, 0) + " of today’s market value)";
      return bits + ".";
    }
    function draw(k) {
      var X = S.slice().sort(function (a, b) { return k ? b.sh5 - a.sh5 : a.sh5 - b.sh5; }).slice(0, 10), ul = $("sh-list"); ul.textContent = "";
      X.forEach(function (r) { var e = nameEl(r); e.appendChild(h("small", { text: line(r) })); ul.appendChild(h("li", null, e, h("b", { cls: r.sh5 < 0 ? "bb-dn" : "bb-up", text: MM.signed(r.sh5, 1) }))); });
    }
    tabs($("sh-tabs"), ["Shrank the most", "Grew the most"], draw);
    var down = S.filter(function (r) { return r.sh5 < 0; }), d10 = S.filter(function (r) { return r.sh5 <= -10; }).length, up = S.filter(function (r) { return r.sh5 > 0; }).length;
    $("sh-cap").textContent = "Change in the number of shares outstanding between the count nearest five years before the latest one and the latest. " + S.length + " companies with a usable five-year record. A count can also grow from a merger paid in shares, or from new shares sold to raise money.";
    $("sh-read").textContent = down.length + " of " + S.length + " companies have fewer shares than five years earlier; " + d10 + " have at least 10% fewer. " + up + " have more. The middle company’s count changed " + MM.signed(median(S.map(function (r) { return r.sh5; })), 1) + ".";
    tbl("sh-tbl", ["Company", "Five-year change", "Shares then", "Shares now", "Buybacks, five years"], S.slice().sort(function (a, b) { return a.sh5 - b.sh5; }).map(function (r) {
      return [r.n + " (" + r.s + ")", MM.signed(r.sh5, 1), shares(r.shThen[1]), shares(r.shNow[1]), r.b20 != null ? money(r.b20) : "–"]; }), true);
    // heavy buyers, flat count
    var F0 = S.filter(function (r) { return r.b20 != null && r.cap > 0 && 100 * r.b20 / r.cap >= 10 && r.sh5 > -2; }).sort(function (a, b) { return b.b20 / b.cap - a.b20 / a.cap; });
    var F = F0.filter(function (r) { return r.sh5 < 20; }), M20 = F0.filter(function (r) { return r.sh5 >= 20; });
    var heavy = S.filter(function (r) { return r.b20 != null && r.cap > 0 && 100 * r.b20 / r.cap >= 10; });
    $("flat-cap").textContent = "Companies that spent at least 10% of today’s market value on buybacks over five years, yet whose share count fell by less than 2% or rose by less than 20%. Stock pay is the cash-flow line for pay given in shares, a rough measure of the new shares handed out.";
    var ul = $("flat"); ul.textContent = "";
    F.slice(0, 10).forEach(function (r) {
      var e = nameEl(r), sb = r.s20, ok = sb != null;
      e.appendChild(h("small", { text: "Spent " + money(r.b20) + " on buybacks over five years (" + MM.pct(100 * r.b20 / r.cap, 0) + " of market value)" + (ok && sb > 0 ? "; stock pay over the same quarters " + money(sb) : "") + "." }));
      ul.appendChild(h("li", null, e, h("b", { cls: r.sh5 < 0 ? "bb-dn" : "bb-up", text: MM.signed(r.sh5, 1) })));
    });
    if (!F.length) ul.appendChild(h("li", { cls: "bb-note", text: "No company fits both tests right now." }));
    $("flat-m").textContent = M20.length ? "Left out as likely a merger or a share sale, so not comparable (count up 20% or more): " + M20.map(function (r) { return nm(r.n) + " " + MM.signed(r.sh5, 1); }).join(", ") + "." : "";
    $("flat-read").textContent = F.length + " of the " + heavy.length + " heavy buyers kept a roughly flat or slightly rising count. Among all " + heavy.length + ", the middle company’s count changed " + MM.signed(median(heavy.map(function (r) { return r.sh5; })), 1) + ". A merger paid in shares can also hold a count up.";
  }

  /* ---- Q4 ---- */
  function insiders() {
    var X = [];
    R.forEach(function (r) { if (r.ins && r.ins.length) { var q = r.ins[r.ins.length - 1]; if (q[3] != null) X.push({ r: r, q: q }); } });
    if (X.length < 50) { $("ins-read").textContent = "The insider record could not be matched just now."; return; }
    var B = X.filter(function (x) { return x.q[3] > 0; }), N = X.filter(function (x) { return x.q[3] === 0; });
    function share(G, f) { return G.length ? G.filter(f).length / G.length : 0; }
    var sold = function (x) { return x.q[4] > 0; }, bought = function (x) { return x.q[7] > 0; };
    var pB = share(B, sold), pN = share(N, sold), se = Math.sqrt(pB * (1 - pB) / Math.max(1, B.length) + pN * (1 - pN) / Math.max(1, N.length));
    var bS = B.filter(sold), soldV = 0, planV = 0; bS.forEach(function (x) { soldV += x.q[5]; planV += x.q[6]; });
    var bB = B.filter(bought);
    var f = $("ins-facts"); f.textContent = "";
    [["Companies that bought back", String(B.length), "of " + X.length + " with both records"], ["…and had insiders selling", String(bS.length), MM.pct(100 * pB, 0) + " of them"], ["Insiders sold, those companies", usd(soldV), MM.pct(soldV ? 100 * planV / soldV : 0, 0) + " under pre-set plans"], ["…and had insiders buying", String(bB.length), MM.pct(100 * share(B, bought), 0) + " of them"]]
      .forEach(function (a) { f.appendChild(h("li", null, a[0], h("b", { text: a[1] }), h("small", { text: a[2] }))); });
    var qs = {}; X.forEach(function (x) { qs[x.q[0]] = (qs[x.q[0]] || 0) + 1; });
    var qk = Object.keys(qs).sort(function (a, b) { return qs[b] - qs[a]; });
    $("ins-cap").textContent = "For each company, its latest fiscal quarter that falls wholly inside the insider record (" + MM.day(D.insiders.since) + " to " + MM.day(D.insiders.asOf) + "). For most companies that is " + ql(qk[0]) + ". Open-market sales and purchases only; shares received as pay, gifts and option exercises are not counted.";
    // the same comparison within thirds by market value
    var caps = X.map(function (x) { return x.r.cap; }).sort(function (a, b) { return a - b; }), c1 = caps[Math.floor(caps.length / 3)], c2 = caps[Math.floor(2 * caps.length / 3)];
    var thirds = [["smallest", function (x) { return x.r.cap < c1; }], ["middle", function (x) { return x.r.cap >= c1 && x.r.cap < c2; }], ["largest", function (x) { return x.r.cap >= c2; }]].map(function (t) {
      var b = B.filter(t[1]), nn = N.filter(t[1]), a1 = share(b, sold), a2 = share(nn, sold), e2 = Math.sqrt(a1 * (1 - a1) / Math.max(1, b.length) + a2 * (1 - a2) / Math.max(1, nn.length));
      return { name: t[0], a1: a1, a2: a2, nb: b.length, nn: nn.length, sig: Math.abs(a1 - a2) >= 2 * e2 }; });
    var diff = Math.abs(pB - pN) < 2 * se ? "about the same; a difference this small can be chance" : pB > pN ? "a lower share" : "a higher share";
    $("ins-read").textContent = "Among companies that bought back shares, " + MM.pct(100 * pB, 0) + " also had at least one insider selling in that quarter. Among the " + N.length + " that bought none, " + MM.pct(100 * pN, 0) + " did: " + diff + ". Split into thirds by market value: " + thirds.map(function (t) { return "in the " + t.name + " third, " + MM.pct(100 * t.a1, 0) + " of " + t.nb + " buyers against " + MM.pct(100 * t.a2, 0) + " of " + t.nn + " non-buyers" + (t.sig ? "" : " (a gap this small can be chance)"); }).join("; ") + "." + (thirds.some(function (t) { return t.sig; }) ? "" : " Within each third the gap could be chance, so much of the overall difference goes with company size: larger companies both buy back more often and have more executives paid in stock.") + " Insider selling is common at companies of every kind, because so much of executives’ pay comes in stock.";
    var top = B.slice().sort(function (a, b) { return b.q[3] - a.q[3]; }).slice(0, 10), ul = $("ins-list"); ul.textContent = "";
    function said(x) {
      var q = x.q, t = "In its quarter from " + MM.day(q[1]) + " to " + MM.day(q[2]) + " the company spent " + money(q[3]) + " on its own shares. ";
      t += q[4] ? plural(q[4], "insider", "insiders") + (q[9] ? " (" + (q[9] === q[4] ? (q[9] === 1 ? "a firm or fund that is a large owner" : "all firms or funds that are large owners") : q[9] + " of them " + (q[9] === 1 ? "a firm or fund that is a large owner" : "firms or funds that are large owners")) + ")" : "") + " sold " + usd(q[5]) + " in the market, " + MM.pct(q[5] ? 100 * q[6] / q[5] : 0, 0) + " of it under pre-set plans" : "No insider sold in the market";
      t += q[7] ? "; " + plural(q[7], "insider", "insiders") + " bought " + usd(q[8]) + "." : "; none bought.";
      return t;
    }
    top.forEach(function (x) { var e = nameEl(x.r); e.appendChild(h("small", { text: said(x) })); ul.appendChild(h("li", null, e, h("b", { text: moneyShort(x.q[3]) }))); });
    tbl("ins-tbl", ["Company", "Quarter", "Buybacks", "Insiders selling", "Sold", "Under plans", "Insiders buying", "Bought"], X.slice().sort(function (a, b) { return b.q[3] - a.q[3]; }).map(function (x) {
      var q = x.q; return [x.r.n + " (" + x.r.s + ")", MM.dayShort(q[1]) + " – " + MM.day(q[2]), money(q[3]), String(q[4]), q[4] ? usd(q[5]) : "–", q[5] ? MM.pct(100 * q[6] / q[5], 0) : "–", String(q[7]), q[7] ? usd(q[8]) : "–"]; }), true);
  }

  /* ---- Q5 ---- */
  function cols(box, r) {
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 230 : 280, mL = 56, mR = 8, mT = 10, mB = 26, pw = w - mL - mR, ph = ht - mT - mB, n = H.length;
      var hi = 0; r.q.forEach(function (q) { if (q[0] > hi) hi = q[0]; if (q[1] > hi) hi = q[1]; }); if (!hi) hi = 1;
      var T = MM.ticks(0, hi, 4); hi = T[T.length - 1] < hi ? hi : T[T.length - 1];
      var Y = function (v) { return mT + ph - ph * v / hi; }, cw = pw / n, bw = Math.max(2, cw * 0.36);
      box.textContent = "";
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": r.n + ": buybacks and dividends per quarter for five years. The table below has every quarter." }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v ? "grid" : "zero" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = moneyShort(v); svg.appendChild(t); });
      H.forEach(function (k, i) {
        var x = mL + cw * i, q = r.q[i];
        if (q[0] == null && q[1] == null) { var g = s("text", { x: x + cw / 2, y: Y(0) - 4, "text-anchor": "middle", "class": "gap" }); g.textContent = "–"; svg.appendChild(g); }
        if (q[0] != null) svg.appendChild(s("rect", { x: x + cw / 2 - bw, y: Y(q[0]), width: bw, height: Math.max(0, Y(0) - Y(q[0])), "class": "b" }));
        if (q[1] != null) svg.appendChild(s("rect", { x: x + cw / 2, y: Y(q[1]), width: bw, height: Math.max(0, Y(0) - Y(q[1])), "class": "d" }));
        if (k.slice(4) === "Q1") { var t = s("text", { x: x + cw / 2, y: ht - 6, "text-anchor": "middle" }); t.textContent = k.slice(0, 4); svg.appendChild(t); }
        var hit = s("rect", { x: x, y: mT, width: cw, height: ph, "class": "hit" }); svg.appendChild(hit);
        MM.tipOn(hit, function () { return MM.tipRows(ql(k), [[BUY, "Buybacks", money(q[0])], [DIV, "Dividends", money(q[1])]]); });
      });
    }
    draw();
    if (window.ResizeObserver && !box._bbObs) { var lw = box.clientWidth; box._bbObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._bbDraw(); } }); box._bbObs.observe(box); }
    box._bbDraw = draw;
  }
  function lookup() {
    var inp = $("find"), sug = $("sugg"), cur = null;
    function show(r) {
      cur = r; $("one-h").textContent = r.n + " (" + r.s + (r.also ? ", " + r.also.join(", ") : "") + ")";
      var M = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      $("one-cap").textContent = (r.sec ? r.sec + ". " : "") + (r.fy ? "Fiscal year ends in " + M[r.fy - 1] + ". " : "") + "Market value " + money(r.cap) + ".";
      var f = $("one-facts"); f.textContent = "";
      var bw = r.b4 == null ? "Not counted: " + WHY[r.b4why || "gap"] + "." : r.b4 === 0 ? "Zero as filed." : null;
      [["Buybacks, own latest four quarters", r.b4 != null ? money(r.b4) : "Not available", bw], ["Dividends, same quarters", r.d4 != null ? money(r.d4) : "Not available", r.d4 == null ? "Not all four quarters on file." : null],
       ["Share count, five-year change", r.sh5 != null ? MM.signed(r.sh5, 1) : "Not available", r.sh5 == null ? (SHWHY[r.shWhy] || "No usable count") + "." : null], ["Stock pay, same quarters", r.s4 != null ? money(r.s4) : "Not available", r.s4 == null ? "Not tagged for all four quarters." : null]]
        .forEach(function (x) { f.appendChild(h("li", null, x[0], h("b", { text: x[1] }), x[2] ? h("small", { text: x[2] }) : null)); });
      MM.key($("one-key"), [[BUY, "Buybacks"], [DIV, "Dividends"]]);
      cols($("one"), r);
      var b5 = r.b20, parts = [];
      parts.push(b5 != null ? nm(r.n) + " paid " + money(b5) + " for its own shares over these five years." : "Some of " + nm(r.n) + "’s quarters could not be built from its filings, so there is no five-year total.");
      if (r.sh5 != null) parts.push("Its share count went from " + shares(r.shThen[1]) + " (" + MM.day(r.shThen[0]) + ") to " + shares(r.shNow[1]) + " (" + MM.day(r.shNow[0]) + ").");
      else parts.push((SHWHY[r.shWhy] || "No usable share count") + ", so no five-year change is shown.");
      var I = r.ins || [];
      if (I.length) { var L = I[I.length - 1]; parts.push("In its quarter to " + MM.day(L[2]) + ", " + (L[4] ? plural(L[4], "insider", "insiders") + " sold " + usd(L[5]) + " in the market (" + MM.pct(L[5] ? 100 * L[6] / L[5] : 0, 0) + " under pre-set plans)" : "no insider sold in the market") + (L[7] ? " and " + plural(L[7], "insider", "insiders") + " bought " + usd(L[8]) + "." : " and none bought.")); }
      var un = (r.notes || []).filter(function (x) { return x[0] === "unplaced"; }).map(function (x) { return MM.day(x[1]); });
      if (un.length) parts.push("Its fiscal " + (un.length === 1 ? "quarter ending " + un[0] + " shares a calendar quarter with another of its quarters, so the chart leaves it out" : "quarters ending " + un.join(", ") + " each share a calendar quarter with another of its quarters, so the chart leaves them out") + "; the four-quarter totals above include them.");
      (r.notes || []).forEach(function (x) {
        if (x[0] === "unplaced") return;
        else parts.push("It changed its fiscal year: the filings have a " + Math.round((new Date(x[2]) - new Date(x[1])) / 2629800000) + "-month transition period from " + MM.day(x[1]) + " to " + MM.day(x[2]) + ", which is not split into quarters, so that span is blank here.");
      });
      $("one-read").textContent = parts.join(" ");
      var insBy = {}; I.forEach(function (q) { insBy[q[0]] = q; });
      var rows = []; for (var i = H.length - 1; i >= 0; i--) { var q = r.q[i], iq = insBy[H[i]]; rows.push([ql(H[i]), money(q[0]), money(q[1]), money(q[2]), r.sc[i] != null ? shares(r.sc[i] * 1e6) : "–", iq ? (iq[4] ? plural(iq[4], "seller", "sellers") + ", " + usd(iq[5]) : "none sold") + (iq[7] ? "; " + plural(iq[7], "buyer", "buyers") + ", " + usd(iq[8]) : "") : "–"]); }
      tbl("one-tbl", ["Calendar quarter", "Buybacks", "Dividends", "Cash from operations", "Shares at quarter end", "Insiders, same quarter"], rows, true);
      suggest();
    }
    function suggest() {
      var q = inp.value.trim().toLowerCase(), X;
      if (!q) X = R.slice(0, 6);
      else {
        var tk = function (r) { return [r.s].concat(r.also || []).map(function (t) { return t.toLowerCase(); }); };
        var a0 = R.filter(function (r) { return tk(r).indexOf(q) >= 0; });
        var a = a0.concat(R.filter(function (r) { return a0.indexOf(r) < 0 && tk(r).some(function (t) { return t.indexOf(q) === 0; }); }));
        var b = R.filter(function (r) { return a.indexOf(r) < 0 && r.n.toLowerCase().indexOf(q) === 0; });
        var c = R.filter(function (r) { return a.indexOf(r) < 0 && b.indexOf(r) < 0 && r.n.toLowerCase().indexOf(q) > 0; });
        X = a.concat(b, c);
      }
      sug.textContent = "";
      X.slice(0, 8).forEach(function (r) { var b = h("button", { type: "button", "aria-pressed": r === cur ? "true" : "false", text: r.n + " · " + r.s }); b.addEventListener("click", function () { show(r); }); sug.appendChild(h("li", null, b)); });
      if (!X.length) sug.appendChild(h("li", { cls: "bb-note", text: "No S&P 500 company matches that. Try a symbol such as AAPL or part of a name." }));
    }
    inp.addEventListener("input", suggest);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = sug.querySelector("button"); if (b) b.click(); } });
    show(byS.AAPL || R[0]);
  }

  MM.load("../data/buybacks.json", [function (d) {
    D = d; R = D.rows; H = D.hq; R.forEach(function (r) { byS[r.s] = r; });
    [glance, board, history, shrink, insiders, lookup].forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } });
  }]);
})();
