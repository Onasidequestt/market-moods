/* who-trades page: reads ../data/who-trades.json and draws everything. Uses MM from tools-shared/kit.js. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var PLACE = [["exch", "Stock exchanges", "var(--c-rest)"], ["dark", "Dark pools", "var(--c-foreign)"], ["whole", "Firms that fill individuals’ orders", "var(--c-small)"], ["other", "Other dealers", "var(--c-pens)"]];
  var GROUP = [[1, "Hedge funds", "var(--c-hedge)"], [2, "Asset managers", "var(--c-funds)"], [3, "Dealers", "var(--c-pens)"], [4, "Small traders", "var(--c-small)"]];
  /* Futures expiry weeks. Stock-index futures expire on the third Friday of March, June, September and December; a CFTC report
     dated 0 to 4 days before that Friday is an expiry week. Measured on this file's three years (11 complete cases each): the
     S&P 500 asset-manager number moved -2.5 to -7.0 points that week (typical week 0.8) and came back the next week 11 times of 11,
     S&P 500 dealers +1.3 to +7.8 and back 11 of 11, Nasdaq-100 asset managers -1.4 to -8.9 and back 11 of 11. No other market or
     group showed a pattern that clear, so only these markets are treated: their sentences, rows and history comparisons use the
     latest week that is not an expiry week, and their charts and tables mark expiry weeks. */
  var EXPIRY = { sp500: [2, 3], nasdaq: [2] };
  function thirdFri(y, m) { var d = new Date(Date.UTC(y, m - 1, 15)); d.setUTCDate(15 + (5 - d.getUTCDay() + 7) % 7); return d; }
  function isExp(s) { var y = +s.slice(0, 4), m = +s.slice(5, 7); if (m % 3) return false; var d = (thirdFri(y, m) - Date.UTC(y, m - 1, +s.slice(8, 10))) / 864e5; return d >= 0 && d <= 4; }
  function hit(m, s) { return !!EXPIRY[m.id] && isExp(s); }
  function ref(m) { var W = m.weeks; for (var i = W.length - 1; i >= 0; i--) if (!hit(m, W[i][0])) return W[i]; return W[W.length - 1]; }
  function names(m) { return (EXPIRY[m.id] || []).map(function (g) { return GROUP[g - 1][1].toLowerCase() + "’"; }).join(" and "); }
  function leftOut(m, s, who) { return "The week of " + MM.day(s) + " is left out: it is the week futures contracts expire, when " + who + " numbers swing for one week and then return."; }
  function side(v) { return v > 0 ? "net long by " + v.toFixed(1) + "%" : v < 0 ? "net short by " + Math.abs(v).toFixed(1) + "%" : "flat"; }

  function glance(D) {
    var W = D.flow.weeks, L = W[W.length - 1], lo = W.reduce(function (a, b) { return b.whole < a.whole ? b : a; }), hi = W.reduce(function (a, b) { return b.whole > a.whole ? b : a; });
    $("g-whole").textContent = MM.pct(L.whole, 1);
    $("g-whole-say").textContent = "of the dollars traded in U.S. stocks in the week of " + MM.day(L.week) + " went through five firms that fill many individual investors’ orders. They trade for professionals too, so read it as a rough measure.";
    $("g-whole-delta").textContent = "Since " + MM.month(W[0].week) + " it has ranged from " + MM.pct(lo.whole, 1) + " to " + MM.pct(hi.whole, 1) + ".";
    var top = D.stocks.rows[0];
    $("g-top").textContent = MM.pct(top.pct, 0);
    $("g-top-lab").textContent = top.n;
    $("g-top-say").textContent = "of its shares traded went through those firms, the most of any S&P 500 company that week. Across all of them: " + MM.pct(D.stocks.all, 1) + ".";
    var m0 = D.futures.markets[0], sp = m0.weeks, raw = sp[sp.length - 1], last = ref(m0);
    $("g-fut").textContent = MM.signed(last[4], 1);
    $("g-fut-say").textContent = "Small traders are " + side(last[4]) + " of all open S&P 500 futures contracts. Hedge funds are " + side(last[1]) + "." +
      (last !== raw ? " Week of " + MM.day(last[0]) + ". " + leftOut(m0, raw[0], "some groups’") : "");
    var st = $("stamp"); st.textContent = "";
    [["Where trades happen, week of ", MM.day(L.week)], ["Stock by stock, week of ", MM.day(D.stocks.week)], ["Futures as of ", MM.day(D.futures.asOf)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: where a trade takes place ---- */
  function places(D) {
    var W = D.flow.weeks, L = W[W.length - 1], box = $("split"), key = $("splitkey");
    box.textContent = ""; key.textContent = "";
    PLACE.forEach(function (p) {
      var b = h("button", { type: "button", style: "flex:" + L[p[0]] + " 1 0;background:" + p[2], "aria-label": p[1] + ": " + MM.pct(L[p[0]], 1) }, L[p[0]] >= 9 ? MM.pct(L[p[0]], 0) : null);
      MM.tipOn(b, function () { return MM.tipBox(p[1], MM.pct(L[p[0]], 1) + " of the dollars traded, week of " + MM.day(L.week) + "."); });
      box.appendChild(b);
      key.appendChild(h("li", null, h("i", { style: "background:" + p[2] }), h("span", { text: p[1] }), h("b", { text: MM.pct(L[p[0]], 1) })));
    });
    $("split-cap").textContent = "Share of the dollars traded in all U.S.-listed stocks and funds, week of " + MM.day(L.week) + ": about $" + MM.num(L.total / 1000, 1) + " trillion changed hands.";
    $("split-read").textContent = "Stock exchanges handled " + MM.pct(L.exch, 0) + " of trading. The rest was matched privately: " + MM.pct(L.dark, 0) + " in dark pools, where large investors trade without showing their orders, " + MM.pct(L.whole, 0) + " at the five firms that fill individuals’ orders, and " + MM.pct(L.other, 0) + " at other dealers, mostly banks and trading firms.";
    var x = W.map(function (w) { return w.week; });
    MM.line($("flow"), { x: x, series: PLACE.map(function (p) { return { name: p[1].replace("Firms that fill individuals’ orders", "The five firms"), color: p[2], v: W.map(function (w) { return w[p[0]]; }) }; }), pad: 0, mR: 190,
      fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: function (lab, i) { return i > 0 && lab.slice(0, 4) !== x[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; },
      tipTitle: function (lab) { return "Week of " + MM.day(lab); }, aria: "Share of U.S. stock trading by where it took place, weekly. The table below has recent weeks." });
    MM.key($("flow-key"), PLACE.map(function (p) { return [p[2], p[1], 1]; }));
    var first = W[0], hi = W.reduce(function (a, b) { return b.whole > a.whole ? b : a; });
    $("flow-read").textContent = "The exchanges’ share has gone from " + MM.pct(first.exch, 0) + " in " + MM.month(first.week) + " to " + MM.pct(L.exch, 0) + " now, and dark pools’ from " + MM.pct(first.dark, 0) + " to " + MM.pct(L.dark, 0) + ". The five firms’ share peaked at " + MM.pct(hi.whole, 1) + " in the week of " + MM.day(hi.week) + ".";
    var tb = $("flow-tbl"); tb.textContent = "";
    W.slice(-12).reverse().forEach(function (w) { tb.appendChild(h("tr", null, h("td", { text: MM.day(w.week) }), h("td", { cls: "n", text: MM.pct(w.exch, 1) }), h("td", { cls: "n", text: MM.pct(w.dark, 1) }), h("td", { cls: "n", text: MM.pct(w.whole, 1) }), h("td", { cls: "n", text: MM.pct(w.other, 1) }), h("td", { cls: "n", text: "$" + MM.num(w.total / 1000, 1) + "T" }))); });
    var fr = $("firms"); fr.textContent = "";
    var F = Object.keys(L.firms).map(function (k) { return [k, L.firms[k]]; }).sort(function (a, b) { return b[1] - a[1]; }), max = F[0][1];
    F.forEach(function (f) { fr.appendChild(h("div", null, h("span", { text: f[0] }), h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (100 * f[1] / max).toFixed(1) + "%;background:var(--c-small)" }), h("b", { text: MM.pct(f[1], 1) })))); });
  }

  /* ---- Q2: stock by stock ---- */
  function stocks(D) {
    var S = D.stocks, R = S.rows, max = R[0].pct, list = $("board"), all = false, q = "";
    R.forEach(function (r, i) { r.rank = i + 1; });
    function draw() {
      list.textContent = "";
      var rows = q ? R.filter(function (r) { return r.s.toLowerCase().indexOf(q) === 0 || r.n.toLowerCase().indexOf(q) >= 0; }).slice(0, 40) : R.slice(0, all ? R.length : 15);
      rows.forEach(function (r) {
        var li = h("li"), row = h("div", { cls: "sm-row", tabindex: 0 });
        row.appendChild(h("span", { cls: "rk", text: String(r.rank) }));
        var nm = h("span", { cls: "nm", text: r.n }); nm.appendChild(h("em", { text: r.s })); row.appendChild(nm);
        row.appendChild(h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (100 * r.pct / max).toFixed(1) + "%" }), h("b", { text: MM.pct(r.pct, 1) })));
        MM.tipOn(row, function () { return MM.tipBox(r.n + " (" + r.s + ")", MM.num(r.sh / 1e6, r.sh < 1e7 ? 2 : 1) + " million of the " + MM.num(r.vol / 1e6, r.vol < 1e7 ? 2 : 1) + " million shares traded that week went through the five firms.", "Rank " + r.rank + " of " + R.length + (r.sec ? ". " + r.sec + "." : ".")); });
        li.appendChild(row); list.appendChild(li);
      });
      if (!rows.length) list.appendChild(h("li", { cls: "wt-none", text: "No S&P 500 company matches that." }));
      $("board-all").hidden = !!q; $("board-all").textContent = all ? "Show the top 15" : "Show all " + R.length;
    }
    $("board-all").addEventListener("click", function () { all = !all; draw(); });
    $("find").addEventListener("input", function (e) { q = e.target.value.trim().toLowerCase(); draw(); });
    draw();
    var mid = R[Math.floor(R.length / 2)], lastR = R[R.length - 1];
    $("board-cap").textContent = "Shares that went through the five firms, as a share of all shares traded in that stock. Week of " + MM.day(S.week) + ", " + R.length + " S&P 500 companies.";
    $("board-read").textContent = "For the typical company it was " + MM.pct(mid.pct, 1) + "; across all of them together, " + MM.pct(S.all, 1) + ". The range runs from " + MM.pct(R[0].pct, 0) + " for " + R[0].n + " down to " + MM.pct(lastR.pct, 1) + " for " + lastR.n + ".";
    /* by sector: shares through the firms / all shares, per sector */
    var sec = {}; R.forEach(function (r) { if (!r.sec) return; var x = sec[r.sec] || (sec[r.sec] = [0, 0, 0]); x[0] += r.sh; x[1] += r.vol; x[2]++; });
    var SR = Object.keys(sec).map(function (k) { return [k, 100 * sec[k][0] / sec[k][1], sec[k][2]]; }).sort(function (a, b) { return b[1] - a[1]; }), smax = SR[0][1], sb = $("sectors"); sb.textContent = "";
    SR.forEach(function (x) { sb.appendChild(h("div", null, h("span", { text: x[0] }), h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (100 * x[1] / smax).toFixed(1) + "%;background:var(--c-small)" }), h("b", { text: MM.pct(x[1], 1) })))); });
    $("sectors-read").textContent = SR[0][0] + " stocks had the largest share handled by the five firms, " + MM.pct(SR[0][1], 1) + ", and " + SR[SR.length - 1][0] + " the smallest, " + MM.pct(SR[SR.length - 1][1], 1) + ".";
  }

  /* ---- Q3: futures, market by market ---- */
  function futures(D) {
    var M = D.futures.markets, box = $("mkts"), sel = 0, ext = 0;
    M.forEach(function (m) { var L = ref(m); for (var i = 1; i < 5; i++) ext = Math.max(ext, Math.abs(L[i])); });
    ext = Math.ceil(ext / 10) * 10;
    var X = function (v) { return (50 + 50 * v / ext).toFixed(2) + "%"; };
    $("mkts-axis").textContent = ""; [-ext, -ext / 2, 0, ext / 2, ext].forEach(function (v) { $("mkts-axis").appendChild(h("span", { style: "left:" + X(v), text: v === 0 ? "0" : MM.signed(v, 0) })); });
    function drawRows() {
      box.textContent = ""; var grp = "";
      M.forEach(function (m, k) {
        var L = ref(m), li = h("li");
        if (m.group !== grp) { grp = m.group; box.appendChild(h("li", { cls: "wt-grp", text: grp })); }
        var b = h("button", { type: "button", cls: "wt-mkt", "aria-pressed": k === sel ? "true" : "false", "aria-label": m.name + ": hedge funds " + side(L[1]) + ", asset managers " + side(L[2]) + ", dealers " + side(L[3]) + ", small traders " + side(L[4]) });
        var tr = h("span", { cls: "wt-track" }); tr.appendChild(h("u", { style: "left:50%" }));
        GROUP.forEach(function (g) { tr.appendChild(h("i", { style: "left:" + X(L[g[0]]) + ";background:" + g[2] })); });
        b.appendChild(h("span", { cls: "nm", text: m.name })); b.appendChild(tr);
        MM.tipOn(b, function () { return MM.tipRows(m.name + ", " + MM.day(L[0]), GROUP.map(function (g) { return [g[2], g[1], MM.signed(L[g[0]], 1)]; })); });
        b.addEventListener("click", function () { sel = k; drawRows(); drawOne(); });
        li.appendChild(b); box.appendChild(li);
      });
    }
    function drawOne() {
      var m = M[sel], W = m.weeks, x = W.map(function (w) { return w[0]; }), raw = W[W.length - 1], L = ref(m), ex = !!EXPIRY[m.id];
      var N = W.filter(function (w) { return !hit(m, w[0]); });
      $("one-h").textContent = m.name + " futures: net position of each group, week by week";
      MM.line($("one"), { x: x, series: GROUP.map(function (g) { return { name: g[1], color: g[2], v: W.map(function (w) { return w[g[0]]; }) }; }), zero: 0, pad: 0, mR: 180,
        fmt: function (v, axis) { return MM.signed(v, axis ? 0 : 1); }, xTick: function (lab, i) { return i > 0 && lab.slice(0, 4) !== x[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; },
        tipTitle: function (lab) { return "Week of " + MM.day(lab) + (hit(m, lab) ? ", futures expiry week" : ""); }, aria: "Net position of each group of traders in " + m.name + " futures, weekly, about three years. The table below has recent weeks." });
      var box1 = $("one"), draw0 = box1._mmDraw;
      function mark() {   // open circles on expiry weeks, for the groups whose number swings in those weeks
        if (!ex) return;
        var svg = box1.querySelector("svg"), P = svg.querySelectorAll("path.ln");
        EXPIRY[m.id].forEach(function (g) {
          var pts = P[g - 1].getAttribute("d").slice(1).split("L").map(function (q) { return q.split(" ").map(Number); });
          W.forEach(function (w, i) { if (hit(m, w[0])) svg.appendChild(MM.s("circle", { cx: pts[i][0], cy: pts[i][1], r: 4, "class": "wt-exp", style: "stroke:" + GROUP[g - 1][2] })); });
        });
      }
      box1._mmDraw = function () { draw0(); mark(); }; mark();
      var ky = $("one-key"); MM.key(ky, GROUP.map(function (g) { return [g[2], g[1], 1]; }));
      if (ex) ky.appendChild(h("li", null, h("i", { cls: "wt-open" }), "Futures expiry week"));
      function where(i) { var v = N.map(function (w) { return w[i]; }), below = v.filter(function (z) { return z < L[i]; }).length; return Math.round(100 * below / (v.length - 1)); }
      function rank(p) { return p >= 99 ? "further toward net long than in any other week" : p <= 1 ? "further toward net short than in any other week" : "higher than in " + p + "% of weeks"; }
      var hp = where(1), sp = where(4);
      $("one-read").textContent = (L !== raw ? leftOut(m, raw[0], "the " + names(m)) + " " : "") + "In the week of " + MM.day(L[0]) + ", hedge funds were " + side(L[1]) + " of all open contracts, asset managers " + side(L[2]) + ", dealers " + side(L[3]) + " and small traders " + side(L[4]) + ". Set against their own last three years" + (ex ? ", leaving out expiry weeks" : "") + ", hedge funds’ position is " + rank(hp) + ", and small traders’ is " + rank(sp) + ".";
      var tb = $("one-tbl"); tb.textContent = "";
      W.slice(-12).reverse().forEach(function (w) { var tr = h("tr", null, h("td", { text: MM.day(w[0]) }, hit(m, w[0]) ? h("small", { cls: "wt-tag", text: "expiry week" }) : null)); for (var i = 1; i < 5; i++) tr.appendChild(h("td", { cls: "n", text: MM.signed(w[i], 1) })); tb.appendChild(tr); });
    }
    drawRows(); drawOne();
    MM.key($("mkts-key"), GROUP.map(function (g) { return [g[2], g[1]]; }));
    $("mkts-cap").textContent = "Contracts held long minus contracts held short, as a share of all open contracts in that market. Right of the center line, the group holds more contracts that gain when the price rises than contracts that gain when it falls. Left of it, the reverse. This is how each group is placed, not what it expects. Week of " + MM.day(D.futures.asOf) + "." +
      (function (A) { return A.length ? " " + A.map(function (m) { return m.name; }).join(" and ") + (A.length > 1 ? " show" : " shows") + " the week of " + MM.day(ref(A[0])[0]) + ". " + leftOut(A[0], D.futures.asOf, "some groups’") : ""; })(M.filter(function (m) { return ref(m) !== m.weeks[m.weeks.length - 1]; })) +
      " Point at a row for its numbers, and choose a market to see its history below.";
    /* where small traders are: full-size contract vs the micro */
    var mb = $("micro"); mb.textContent = "";
    M.filter(function (m) { return m.microSmallShare != null; }).forEach(function (m) {
      [["standard contract", m.smallShare, "var(--c-rest)"], ["micro contract", m.microSmallShare, "var(--c-small)"]].forEach(function (p, j) {
        mb.appendChild(h("div", null, h("span", { text: j ? "" : m.name }), h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (2 * p[1]).toFixed(1) + "%;background:" + p[2] }), h("b", { text: MM.pct(p[1], 1) }), h("small", { text: p[0] }))));
      });
    });
    var s0 = M[0];
    $("micro-read").textContent = "Small traders hold " + MM.pct(s0.smallShare, 0) + " of the positions in the standard S&P 500 contract and " + MM.pct(s0.microSmallShare, 0) + " in the micro contract, which is one tenth the size. The micro market is where individuals are a real share of the trading, and it is a small market next to the standard one.";
  }

  MM.load("../data/who-trades.json", [glance, places, stocks, futures]);
})();
