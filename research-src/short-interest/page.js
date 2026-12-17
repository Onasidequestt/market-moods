/* short-interest page: reads ../data/short-interest.json (and, for Question 4, who-trades.json and smart-money.json)
   and draws everything. Uses MM from tools-shared/kit.js. Text from data goes in with textContent only. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var PINK = "var(--c-hedge)", BLUE = "var(--c-small)", AMBER = "var(--c-pens)", GREEN = "var(--c-funds)", GREY = "var(--c-rest)";
  function mil(v) { return v >= 1e9 ? MM.num(v / 1e9, 2) + " billion" : v >= 1e7 ? MM.num(v / 1e6, 1) + " million" : v >= 1e6 ? MM.num(v / 1e6, 2) + " million" : MM.num(v, 0); }
  function nm(n) { return n.replace(/\s*\(The\)$/, "").replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Co\.|plc|Ltd\.?)$/i, ""); }
  function poss(n) { n = nm(n); return /\)$/.test(n) ? null : /s$/.test(n) ? n + "’" : n + "’s"; }
  function axd(v) { return Number.isInteger(v) ? 0 : Number.isInteger(+(v * 10).toFixed(6)) ? 1 : 2; }
  function pts(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + MM.num(v, 2) + " pts"; }
  function days(v) { return MM.num(v, 1) + (Math.abs(v - 1) < 0.05 ? " day" : " days"); }
  function yearAgo(dates) { var t = new Date(dates[dates.length - 1] + "T00:00:00Z"); t.setUTCFullYear(t.getUTCFullYear() - 1); var iso = t.toISOString().slice(0, 10), k = 0; dates.forEach(function (d, i) { if (d <= iso) k = i; }); return k; }
  function pctile(v, p) { v = v.slice().sort(function (a, b) { return a - b; }); var k = (v.length - 1) * p, f = Math.floor(k); return f + 1 >= v.length ? v[f] : v[f] + (v[f + 1] - v[f]) * (k - f); }
  function tbl(id, head, rows) {
    var t = $(id); t.textContent = "";
    var th = h("tr"); head.forEach(function (x, i) { th.appendChild(h("th", { cls: i ? "n" : "", text: x })); }); t.appendChild(h("thead", null, th));
    var tb = h("tbody"); rows.forEach(function (r) { var tr = h("tr"); r.forEach(function (x, i) { tr.appendChild(h("td", { cls: i ? "n" : "", text: x })); }); tb.appendChild(tr); }); t.appendChild(tb);
  }
  function tabs(el, items, on) {
    var cur = 0; el.textContent = "";
    items.forEach(function (t, i) { var b = h("button", { type: "button", "aria-pressed": i ? "false" : "true", text: t }); b.addEventListener("click", function () { cur = i; [].forEach.call(el.children, function (c, j) { c.setAttribute("aria-pressed", j === i ? "true" : "false"); }); on(i); }); el.appendChild(b); });
    on(0);
  }

  var D, W, S, R, byS = {}, withP;

  function glance() {
    var A = D.agg, n = D.dates.length, ya = yearAgo(D.dates), med = A.med[n - 1], top = withP[0];
    $("g-med").textContent = MM.pct(med, 2);
    $("g-med-say").textContent = "of all its shares were sold short for the middle company on " + MM.day(D.asOf) + ", among the " + A.set + " S&P 500 companies with a full record since " + MM.month(A.from) + ". Half had more, half had less.";
    var was = A.med[ya]; if (was != null) $("g-med-go").textContent = "See it since " + A.from.slice(0, 4) + " ›"; $("g-med-delta").textContent = "A year earlier, on " + MM.day(D.dates[ya]) + ", it was " + MM.pct(was, 2) + ". In the top tenth of companies it is now " + MM.pct(A.p90[n - 1], 1) + " or more.";
    $("g-top-lab").textContent = "Most sold short";
    $("g-top").textContent = MM.pct(top.pct, 1);
    $("g-top-say").textContent = (poss(top.n) ? "of " + poss(top.n) + " shares" : "of the shares of " + nm(top.n)) + " were sold short, the most of any S&P 500 company with a share count on file. It would take " + days(top.dtc) + " of normal trading to buy them all back.";
    var X1 = withP.filter(function (r) { return r.p1 != null; }), nu = X1.filter(function (r) { return r.p1 > 0; }).length;
    $("g-meet").textContent = nu + " of " + X1.length;
    $("g-meet-say").textContent = "ranked companies had more of their shares sold short on " + MM.day(D.asOf) + " than on " + MM.day(D.prev) + ", the report before.";
    var st = $("stamp"); st.textContent = "";
    [["Short positions as of ", MM.day(D.asOf)], ["Published by FINRA about a week later", null]].forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
    if (W) st.appendChild(h("li", null, "Individual trading, week of ", h("b", { text: MM.day(W.week) })));
    if (S) st.appendChild(h("li", null, "Hedge funds’ puts as of ", h("b", { text: MM.day(S.period) })));
  }

  /* ---- Q1: the board ---- */
  function board() {
    var list = $("board"), all = false, mode = 0;
    function rows() { return mode ? R.filter(function (r) { return r.dtc != null; }).sort(function (a, b) { return b.dtc - a.dtc; }) : withP; }
    function draw() {
      var X = rows(), max = mode ? X[0].dtc : X[0].pct, show = X.slice(0, all ? X.length : 15);
      list.textContent = "";
      show.forEach(function (r, i) {
        var v = mode ? r.dtc : r.pct, row = h("div", { cls: "sm-row", tabindex: 0 });
        row.appendChild(h("span", { cls: "rk", text: String(i + 1) }));
        var nm = h("span", { cls: "nm", text: r.n }); nm.appendChild(h("em", { text: r.s })); row.appendChild(nm);
        row.appendChild(h("span", { cls: "sm-bar" }, h("span", { cls: "si-trk" }, h("i", { style: "width:" + (100 * v / max).toFixed(1) + "%" })), h("b", { text: mode ? days(v) : MM.pct(v, 2) }),
          h("small", { text: mode ? (r.pct != null ? MM.pct(r.pct, 1) + " of shares" : "") : days(r.dtc) + " to cover" })));
        MM.tipOn(row, function () { return MM.tipBox(r.n + " (" + r.s + ")", mil(r.sh) + " shares sold short" + (r.pct != null ? ", " + MM.pct(r.pct, 2) + " of all its shares." : "."), "About " + mil(r.adv) + " shares traded on an average day, so " + days(r.dtc) + " to cover.", r.sec || null); });
        list.appendChild(h("li", null, row));
      });
      $("board-all").textContent = all ? "Show the top 15" : "Show all " + X.length;
      $("board-cap").textContent = mode ? "Shares sold short divided by the average number of shares traded per day over the two weeks before " + MM.day(D.asOf) + ". " + X.length + " S&P 500 companies."
        : "Shares sold short as a share of all the company’s shares, " + MM.day(D.asOf) + ". " + X.length + " S&P 500 companies with a share count on file.";
    }
    $("board-all").addEventListener("click", function () { all = !all; draw(); });
    tabs($("board-tabs"), ["Percent of shares", "Days to cover"], function (i) { mode = i; draw(); });
    var med = pctile(withP.map(function (r) { return r.pct; }), 0.5), over5 = withP.filter(function (r) { return r.pct >= 5; }).length, dd = R.filter(function (r) { return r.dtc != null; }), md = pctile(dd.map(function (r) { return r.dtc; }), 0.5);
    $("board-read").textContent = "Among all " + withP.length + " ranked companies, for the middle one " + MM.pct(med, 2) + " of its shares were sold short and it would take " + days(md) + " of normal trading (over the last report period) to buy them back. " + over5 + " of " + withP.length + " companies had 5% or more of their shares sold short.";
    var miss = R.filter(function (r) { return r.pct == null; });
    var cls = miss.filter(function (r) { return r.why === "classes"; }).map(function (r) { return r.s; });
    $("board-miss-sum").textContent = miss.length + " companies are not ranked by percent. See which, and why";
    $("board-miss").textContent = miss.length ? "Not ranked by percent: " + miss.map(function (r) { return r.s; }).join(", ") + ". " + (cls.length ? cls.join(", ") + " list two share classes under one company, and the SEC count covers both. " : "") + "The others give their share count class by class on the SEC filing cover page (most have a second class of shares that is not listed) or give no count, so it cannot be matched to the listed shares. They still appear in the days-to-cover list." : "";
  }

  /* ---- Q2: biggest moves ---- */
  function moves() {
    function draw(k) {
      var key = k ? "p3" : "p1", rel = k ? "c3" : "c1", from = k ? D.back : D.prev, X = withP.filter(function (r) { return r[key] != null; });
      var up = X.slice().sort(function (a, b) { return b[key] - a[key]; }).slice(0, 8), dn = X.slice().sort(function (a, b) { return a[key] - b[key]; }).slice(0, 8);
      [["up", up, "si-up"], ["dn", dn, "si-down"]].forEach(function (g) {
        var ul = $("mv-" + g[0]); ul.textContent = "";
        g[1].forEach(function (r) {
          var nm = h("span", { cls: "nm", text: r.n }); nm.appendChild(h("em", { text: r.s }));
          nm.appendChild(h("small", { text: "now " + MM.pct(r.pct, 2) + " of all shares" + (r[rel] != null ? "; shares sold short " + MM.signed(r[rel], 0) : "") }));
          ul.appendChild(h("li", null, nm, h("b", { cls: g[2], text: pts(r[key]) })));
        });
      });
      var nu = X.filter(function (r) { return r[key] > 0; }).length, nd = X.filter(function (r) { return r[key] < 0; }).length;
      $("mv-cap").textContent = "Change in the share of all shares sold short, from " + MM.day(from) + " to " + MM.day(D.asOf) + ", in percentage points of the current share count. A company with a stock split in between is left out.";
      $("mv-read").textContent = "Short interest rose at " + nu + " companies and fell at " + nd + ". The largest rise was " + nm(up[0].n) + ", " + pts(up[0][key]) + "; the largest fall was " + nm(dn[0].n) + ", " + pts(dn[0][key]) + ".";
    }
    tabs($("mv-tabs"), ["Last report", "Three months"], draw);
  }

  /* ---- Q3: across the S&P 500, over time ---- */
  function history() {
    var A = D.agg, x = D.dates, n = x.length, idx = [];
    for (var i = 0; i < n; i++) if (A.med[i] != null) idx.push(i);
    var xs = idx.map(function (i) { return x[i]; }), yr = function (lab, i) { return i > 0 && lab.slice(0, 4) !== xs[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; };
    MM.line($("hist"), { x: xs, series: [{ name: "Top tenth starts at", color: PINK, v: idx.map(function (i) { return A.p90[i]; }) }, { name: "Middle company", color: GREY, v: idx.map(function (i) { return A.med[i]; }) }],
      pad: 0, mR: 190, fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 2); }, xTick: yr, tipTitle: function (lab) { return MM.day(lab); },
      aria: "Share of all shares sold short for the middle S&P 500 company and the line where the top tenth starts, twice a month since " + MM.month(xs[0]) + ". The table below has recent dates." });
    MM.key($("hist-key"), [[PINK, "Where the top tenth of companies starts", 1], [GREY, "The middle company", 1]]);
    var lo = idx.reduce(function (a, b) { return A.med[b] < A.med[a] ? b : a; }), hi = idx.reduce(function (a, b) { return A.med[b] > A.med[a] ? b : a; }), L = idx[idx.length - 1];
    $("hist-cap").textContent = "Twice a month since " + MM.month(A.from) + ", the same " + A.set + " companies on every date: today’s S&P 500 members with a share count on file for the whole period. A company drops out only on a date right after a stock split.";
    $("hist-read").textContent = "Since " + MM.month(xs[0]) + ", the middle company’s short interest has ranged from " + MM.pct(A.med[lo], 2) + " (" + MM.day(x[lo]) + ") to " + MM.pct(A.med[hi], 2) + " (" + MM.day(x[hi]) + "). On " + MM.day(x[L]) + " it was " + MM.pct(A.med[L], 2) + ".";
    var dx = []; for (i = 0; i < n; i++) if (A.agg[i] != null) dx.push(i);
    var xd = dx.map(function (i) { return x[i]; });
    MM.line($("dtc"), { x: xd, series: [{ name: "All together", color: PINK, v: dx.map(function (i) { return A.agg[i]; }) }, { name: "Middle company", color: GREY, v: dx.map(function (i) { return A.dtc[i]; }) }],
      pad: 0, mR: 180, fmt: function (v, axis) { return axis ? MM.num(v, 0) : MM.num(v, 2); }, xTick: function (lab, i) { return i > 0 && lab.slice(0, 4) !== xd[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; }, tipTitle: function (lab) { return MM.day(lab) + ", days to cover"; },
      aria: "Days to cover for all S&P 500 companies together and for the middle company, twice a month. The table below has recent dates." });
    MM.key($("dtc-key"), [[PINK, "All companies together: all shares short ÷ all daily trading", 1], [GREY, "The middle company", 1]]);
    var dL = dx[dx.length - 1], dh = dx.reduce(function (a, b) { return A.agg[b] > A.agg[a] ? b : a; });
    $("dtc-read").textContent = "Taken together, the companies’ short positions equaled " + days(A.agg[dL]) + " of their normal trading on " + MM.day(x[dL]) + ".";
    var rows = []; for (i = n - 1; i >= Math.max(0, n - 12); i--) rows.push([MM.day(x[i]), A.med[i] != null ? MM.pct(A.med[i], 2) : "–", A.p90[i] != null ? MM.pct(A.p90[i], 2) : "–", A.agg[i] != null ? MM.num(A.agg[i], 2) : "–", A.dtc[i] != null ? MM.num(A.dtc[i], 2) : "–"]);
    tbl("hist-tbl", ["Settlement date", "Middle company", "Top tenth starts at", "Days to cover, all", "Days to cover, middle"], rows);
  }

  /* ---- Q4: where the three records meet ---- */
  function meet() {
    var wt = {}, put = {}, pts4 = [];
    if (W) W.rows.forEach(function (r) { wt[r.s] = r.pct; });
    if (S) S.against.forEach(function (a) { if (a.ticker) put[a.ticker.replace(".", "-")] = a; });
    withP.forEach(function (r) { if (wt[r.s] != null && wt[r.s] > 0) pts4.push({ r: r, x: wt[r.s], y: r.pct, put: !!put[r.s] }); });
    if (!W || pts4.length < 50) { $("meet-panel").hidden = true; $("meet-read").textContent = "The record of trading through the five firms could not be loaded just now, so this chart is not shown."; return; }
    var cx = pctile(pts4.map(function (p) { return p.x; }), 0.8), cy = pctile(pts4.map(function (p) { return p.y; }), 0.8);
    pts4.forEach(function (p) { p.in = p.x >= cx && p.y >= cy; });
    var zone = pts4.filter(function (p) { return p.in; }).sort(function (a, b) { return b.y - a.y; });
    var box = $("scatter");
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 330 : 440, mL = 46, mR = small ? 10 : 24, mT = 28, mB = 40, pw = w - mL - mR, ph = ht - mT - mB;
      var xT = [1, 2, 4, 8, 16, 32, 64], yT = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
      var xlo = Math.min.apply(null, pts4.map(function (p) { return p.x; })) * 0.9, xhi = Math.max.apply(null, pts4.map(function (p) { return p.x; })) * 1.1;
      var ylo = Math.min.apply(null, pts4.map(function (p) { return p.y; })) * 0.9, yhi = Math.max.apply(null, pts4.map(function (p) { return p.y; })) * 1.1;
      var X = function (v) { return mL + pw * (Math.log(v) - Math.log(xlo)) / (Math.log(xhi) - Math.log(xlo)); }, Y = function (v) { return mT + ph * (Math.log(yhi) - Math.log(v)) / (Math.log(yhi) - Math.log(ylo)); };
      box.textContent = "";
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Each dot is one S&P 500 company: across, the share of its trading that went through the five firms that fill many individuals’ orders; up, the share of its shares sold short. Both scales are ratio scales. The table below lists the companies in the shaded corner." });
      box.appendChild(svg);
      svg.appendChild(s("rect", { x: X(cx), y: mT, width: mL + pw - X(cx), height: Y(cy) - mT, "class": "zone" }));
      xT.filter(function (t) { return t >= xlo && t <= xhi; }).forEach(function (t) { svg.appendChild(s("line", { x1: X(t), x2: X(t), y1: mT, y2: mT + ph, "class": "grid" })); var tx = s("text", { x: X(t), y: mT + ph + 16, "text-anchor": "middle" }); tx.textContent = t + "%"; svg.appendChild(tx); });
      yT.filter(function (t) { return t >= ylo && t <= yhi; }).forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": "grid" })); var tx = s("text", { x: mL - 7, y: Y(t) + 4, "text-anchor": "end" }); tx.textContent = t + "%"; svg.appendChild(tx); });
      svg.appendChild(s("line", { x1: X(cx), x2: X(cx), y1: mT, y2: mT + ph, "class": "cut" })); svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(cy), y2: Y(cy), "class": "cut" }));
      var ax = s("text", { x: mL + pw, y: ht - 4, "text-anchor": "end", "class": "ax" }); ax.textContent = "Share of trading through the five firms →"; svg.appendChild(ax);
      var ay = s("text", { x: mL, y: 12, "class": "ax" }); ay.textContent = "↑ Share of all shares sold short"; svg.appendChild(ay);
      pts4.forEach(function (p) {
        var c = s("circle", { cx: X(p.x), cy: Y(p.y), r: (p.in ? 4.6 : 3.4) * (small ? 0.8 : 1), "class": "pt" + (p.in ? " in" : ""), tabindex: -1 });
        svg.appendChild(c);
        if (p.put) svg.appendChild(s("circle", { cx: X(p.x), cy: Y(p.y), r: 8, "class": "put" }));
        MM.tipOn(c, function () { return MM.tipBox(p.r.n + " (" + p.r.s + ")", MM.pct(p.y, 2) + " of all shares sold short.", MM.pct(p.x, 1) + " of its trading went through the five firms.", p.put ? "Several tracked hedge funds held put options on it worth more than their shares." : null); });
      });
      var placed = [];
      if (!small) zone.forEach(function (p) {
        var lx = X(p.x) + 8, ly = Y(p.y) - 7, wd = 8 * p.r.s.length;
        if (lx + wd > mL + pw) lx = X(p.x) - 8 - wd;
        if (placed.some(function (q) { return Math.abs(q[1] - ly) < 14 && lx < q[0] + q[2] + 4 && q[0] < lx + wd + 4; })) return;
        placed.push([lx, ly, wd]); var t = s("text", { x: lx, y: ly, "class": "lab" }); t.textContent = p.r.s; svg.appendChild(t);
      });
    }
    draw();
    if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box); }
    MM.key($("meet-key"), [[PINK, "One S&P 500 company"], [AMBER, "Ringed: on the tracked hedge funds’ put list" + (S ? ", quarter ending " + MM.day(S.period) : "")], ["var(--track)", "Shaded: top fifth on both measures"]]);
    $("meet-cap").textContent = "Short interest on " + MM.day(D.asOf) + "; trading through the five firms in the week of " + MM.day(W.week) + (S ? "; hedge funds’ put options from their filings for the quarter ending " + MM.day(S.period) : "") + ". " + pts4.length + " companies on both records.";
    var zput = zone.filter(function (p) { return p.put; }).length, allput = S ? S.against.length : 0, expct = Math.round(0.04 * pts4.length), putIn = withP.filter(function (r) { return put[r.s]; });
    $("meet-read").textContent = zone.length + " companies are in the top fifth on both: at least " + MM.pct(cy, 1) + " of their shares sold short and at least " + MM.pct(cx, 1) + " of their trading through the five firms. If the two measures had nothing to do with each other, about " + expct + " would land there by chance. " +
      (S ? (zput ? zput + " of them " + (zput === 1 ? "is" : "are") + " also on the hedge funds’ put list." : "None of them is on the hedge funds’ put list.") + " That list has " + allput + " stocks; " + putIn.length + " of them are S&P 500 companies with a share count on file." : "");
    var rows = zone.map(function (p) { return [p.r.n + " (" + p.r.s + ")", MM.pct(p.y, 2), days(p.r.dtc), MM.pct(p.x, 1), p.put ? "Yes" : ""]; });
    tbl("meet-tbl", ["Company", "Sold short", "Days to cover", "Through the five firms", "On the put list"], rows);
    if (window.innerWidth < 560) $("meet-d").open = true;
    $("puts-cap").textContent = S ? "Stocks where at least three of the tracked hedge funds each held put options (at least $1 million) worth more than their call options and shares in the same stock combined, from filings for the quarter ending " + MM.day(S.period) + ". For S&P 500 companies, the share of all shares sold short on " + MM.day(D.asOf) + ", or days to cover where no share count is on file." : "";
    var pl = $("puts"); pl.textContent = "";
    if (S) S.against.forEach(function (a) {
      var r = byS[(a.ticker || "").replace(".", "-")];
      var nm = h("span", { cls: "nm", text: a.name }); if (a.ticker) nm.appendChild(h("em", { text: a.ticker }));
      nm.appendChild(h("small", { text: a.bettors + " tracked funds held more in puts than in calls and shares combined" + (r && wt[r.s] != null ? "; " + MM.pct(wt[r.s], 1) + " of trading through the five firms" : "") }));
      pl.appendChild(h("li", null, nm, h("b", { text: r ? (r.pct != null ? MM.pct(r.pct, 2) + " short" : days(r.dtc) + " to cover") : "not in the S&P 500" })));
    });
  }

  /* ---- Q5: find a company ---- */
  function lookup() {
    var inp = $("find"), sug = $("sugg"), cur = null;
    function show(r) {
      cur = r; $("one-h").textContent = r.n + " (" + r.s + ")";
      var f = $("one-facts"); f.textContent = "";
      [["Of all shares, " + MM.dayShort(D.asOf), r.pct != null ? MM.pct(r.pct, 2) : "Not available"], ["Shares sold short", mil(r.sh)], ["Days to cover, last period", r.dtc != null ? MM.num(r.dtc, 1) : "–"],
       ["Shares short, change over three months", r.c3 != null ? MM.signed(r.c3, 0) : "–"]].forEach(function (x) { f.appendChild(h("li", null, x[0], h("b", { text: x[1] }))); });
      if (r.pct == null) f.firstChild.appendChild(h("small", { cls: "si-note", text: r.why === "classes" ? "Two share classes listed under one count." : "No SEC share count for the listed class." }));
      var H = D.hdates, P = r.h.map(function (q) { return q[0]; }), Q = r.h.map(function (q) { return q[1]; }), useP = P.filter(function (v) { return v != null; }).length > H.length / 2;
      var keep = []; H.forEach(function (d, i) { if ((useP ? P[i] : Q[i]) != null) keep.push(i); });
      var x = keep.map(function (i) { return H[i]; });
      MM.line($("one"), { x: x, series: [{ name: useP ? "Of all shares" : "Days to cover", color: PINK, v: keep.map(function (i) { return useP ? P[i] : Q[i]; }) }], pad: 0, mR: 150,
        fmt: function (v, axis) { return useP ? MM.pct(v, axis ? axd(v) : 2) : MM.num(v, axis ? axd(v) : 1); }, xTick: function (lab, i) { return i > 0 && lab.slice(5, 7) !== x[i - 1].slice(5, 7) && /^(01|04|07|10)$/.test(lab.slice(5, 7)) ? MM.month(lab) : null; },
        tipTitle: function (lab) { return MM.day(lab); }, aria: r.n + ": short interest twice a month for about two years. The table below has every date." });
      $("one-cap").textContent = useP ? "Shares sold short as a share of all the company’s shares, twice a month." : "This company has more than one class of shares or no single share count on file, so the chart shows days to cover instead.";
      var v = keep.map(function (i) { return useP ? P[i] : Q[i]; }), lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), last = v[v.length - 1], fmt = useP ? function (z) { return MM.pct(z, 2); } : days;
      $("one-read").textContent = "Over these two years " + (poss(r.n) ? poss(r.n) + " short interest" : "short interest in " + nm(r.n)) + " ran from " + fmt(lo) + " to " + fmt(hi) + (useP ? " of all shares" : "") + ". On " + MM.day(D.asOf) + " it was " + fmt(last) + (last >= hi * 0.98 ? ", near its highest of the two years." : last <= lo * 1.02 ? ", near its lowest of the two years." : ".") + " Rank by percent of shares: " + (r.pct != null ? (withP.indexOf(r) + 1) + " of " + withP.length + " (1 = most sold short)." : "not ranked.");
      var rows = []; for (var i = H.length - 1; i >= 0; i--) rows.push([MM.day(H[i]), P[i] != null ? MM.pct(P[i], 2) : "–", Q[i] != null ? MM.num(Q[i], 2) : "–"]);
      tbl("one-tbl", ["Settlement date", "Of all shares", "Days to cover"], rows);
      suggest();
    }
    function suggest() {
      var q = inp.value.trim().toLowerCase(), X = q ? R.filter(function (r) { return r.s.toLowerCase().indexOf(q) === 0 || r.n.toLowerCase().indexOf(q) >= 0; }) : withP.slice(0, 6);
      sug.textContent = "";
      X.slice(0, 8).forEach(function (r) { var b = h("button", { type: "button", "aria-pressed": r === cur ? "true" : "false", text: r.n + " · " + r.s }); b.addEventListener("click", function () { show(r); }); sug.appendChild(h("li", null, b)); });
      if (!X.length) sug.appendChild(h("li", { cls: "si-note", text: "No S&P 500 company matches that." }));
    }
    inp.addEventListener("input", suggest);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { var b = sug.querySelector("button"); if (b) b.click(); } });
    show(byS.AAPL || R[0]);
  }

  function start(main, wt, sm) {
    D = main; W = wt && wt.stocks && wt.stocks.rows ? wt.stocks : null; S = sm && sm.f13 && sm.f13.against ? sm.f13 : null; R = D.rows;
    R.forEach(function (r) { byS[r.s] = r; });
    withP = R.filter(function (r) { return r.pct != null; }).sort(function (a, b) { return b.pct - a.pct; });
    $("load").hidden = true; $("live").hidden = false;
    [glance, board, moves, history, meet, lookup].forEach(function (fn) { try { fn(); } catch (e) { if (window.console) console.error(e); } });
  }
  function grab(u) { return fetch(u, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  Promise.all([grab("../data/short-interest.json"), grab("../data/who-trades.json").catch(function () { return null; }), grab("../data/smart-money.json").catch(function () { return null; })])
    .then(function (a) { start(a[0], a[1], a[2]); })
    .catch(function (e) { $("load").textContent = "The numbers could not be loaded just now. Please reload the page in a minute."; if (window.console) console.error(e); });
})();
