/* foreign-holders page: reads ../data/foreign-holders.json and draws everything. Uses MM from tools-shared/kit.js.
   Colors: blue = U.S. stocks, amber = Treasuries, everywhere on the page. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  var ASSET = { s: { name: "U.S. stocks", color: "var(--c-small)", net: "sNet", pos: "sPos", val: "sVal", cn: "sn", cp: "s" },
                t: { name: "Treasuries", color: "var(--c-pens)", net: "tNet", pos: "tPos", val: "tVal", cn: "tn", cp: "t" } };

  /* money in billions of dollars -> "$398 billion" / "$9.3 trillion" (short: "$398B" / "$9.3T") */
  function money(v, short) {
    var a = Math.abs(v);
    if (Math.round(a * 10) === 0) return "$0";
    if (a >= 1000) return "$" + MM.num(a / 1000, 1) + (short ? "T" : " trillion");
    return "$" + MM.num(a, a < 10 ? 1 : 0) + (short ? "B" : " billion");
  }
  function smoney(v, short) { var r = Math.round(v * 10) / 10; return (r > 0 ? "+" : r < 0 ? "−" : "") + money(v, short); }
  var SHOW = { "China, Mainland": "China (mainland)", "Korea, South": "South Korea" }, THE = /^(United Kingdom|Cayman Islands|Netherlands|United Arab Emirates|Bahamas|British Virgin Islands|Philippines)$/;
  function nm(n) { return SHOW[n] || n; }
  function the(n) { return (THE.test(n) ? "the " : "") + nm(n); }
  function qName(q) { return ["the first", "the second", "the third", "the fourth"][+q.slice(-1) - 1] + " quarter of " + q.slice(0, 4); }
  function mon(m) { return MM.month(m + "-01"); }
  function sum12(a) { return a.slice(-12).reduce(function (x, y) { return x + y; }, 0); }
  function chip(c) { return c.fc ? h("span", { cls: "fh-chip", title: "A financial center: much of what is recorded here can belong to people and funds based elsewhere.", text: "financial center" }) : null; }
  function toggle(el, cur, fn) {
    el.textContent = "";
    [["s", "U.S. stocks"], ["t", "Treasuries"]].forEach(function (p) {
      var b = h("button", { type: "button", "aria-pressed": p[0] === cur ? "true" : "false" }, h("i", { style: "background:" + ASSET[p[0]].color }), p[1]);
      b.addEventListener("click", function () { cur = p[0]; toggle(el, cur, fn); fn(cur); });
      el.appendChild(b);
    });
  }

  function glance(D) {
    var T = D.tic, M = T.months, L = M.length - 1, tot = T.total, z = D.z1, debt = D.debt[M[L]];
    var tsh = 100 * tot.tPos[L] / debt;
    $("g-t").textContent = MM.pct(tsh, 1);
    $("g-t-say").textContent = "of the U.S. government’s marketable debt was held by investors outside the United States at the end of " + mon(M[L]) + ": " + money(tot.tPos[L]) + " of " + money(debt) + ".";
    $("g-t-delta").textContent = "Foreign governments and central banks held " + money(tot.tOff[L]) + " of it, " + MM.pct(100 * tot.tOff[L] / tot.tPos[L], 0) + " of the foreign total.";
    $("g-s").textContent = MM.pct(z.stocks[z.stocks.length - 1], 1);
    $("g-s-say").textContent = "of the U.S. stock market was held by foreign investors in " + qName(z.q[z.q.length - 1]) + ": " + money(z.sF * 1000) + " of " + money(z.sAll * 1000) + ", by the Federal Reserve’s count.";
    var sn = sum12(tot.sNet), tn = sum12(tot.tNet);
    $("g-n").textContent = smoney(sn, true);
    $("g-n-say").textContent = (sn >= 0 ? "more U.S. stocks bought than sold" : "more U.S. stocks sold than bought") + " by foreign investors in the 12 months to " + mon(M[L]) + ". For Treasuries the figure was " + smoney(tn, true) + ".";
    var st = $("stamp"); st.textContent = "";
    [["Holdings and trades to ", mon(M[L])], ["Stock market share to ", z.q[z.q.length - 1]], ["Published about six weeks after month end", ""]].forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
  }

  /* ---- Q1: the share over time ---- */
  function share(D) {
    var z = D.z1, x = z.q, n = x.length;
    MM.line($("share-chart"), { x: x, series: [{ name: "Treasuries", color: ASSET.t.color, v: z.treas }, { name: "U.S. stocks", color: ASSET.s.color, v: z.stocks }], pad: 0, mR: 150,
      fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: function (lab, i) { var y = +lab.slice(0, 4); return lab.slice(5) === "Q1" && y % 10 === 0 ? String(y) : null; },
      tipTitle: function (lab) { return lab; }, aria: "Share of U.S. Treasuries and of U.S. stocks held by foreign investors, quarterly since 1960. A table below has the year-end numbers." });
    var peak = 0; z.treas.forEach(function (v, i) { if (v > z.treas[peak]) peak = i; });
    var speak = 0; z.stocks.forEach(function (v, i) { if (v > z.stocks[speak]) speak = i; });
    var y20 = x.indexOf("2000 Q4");
    $("share-read").textContent = "Foreign investors held " + MM.pct(z.treas[0], 1) + " of Treasuries in " + qName(x[0]) + " and " + MM.pct(z.treas[n - 1], 1) + " in " + qName(x[n - 1]) + ". Their share peaked at " + MM.pct(z.treas[peak], 1) + " in " + qName(x[peak]) + ". Their share of U.S. stocks was " + MM.pct(z.stocks[0], 1) + " in 1960" + (y20 >= 0 ? ", " + MM.pct(z.stocks[y20], 1) + " at the end of 2000" : "") + " and " + MM.pct(z.stocks[n - 1], 1) + " now" + (speak === n - 1 ? ", the highest on record." : "; the high was " + MM.pct(z.stocks[speak], 1) + " in " + qName(x[speak]) + ".");
    var tb = $("share-tbl"); tb.textContent = "";
    x.forEach(function (q, i) { if (q.slice(5) === "Q4" && +q.slice(0, 4) % 5 === 0 || i === n - 1) tb.insertBefore(h("tr", null, h("td", { text: q }), h("td", { cls: "n", text: MM.pct(z.stocks[i], 1) }), h("td", { cls: "n", text: MM.pct(z.treas[i], 1) })), tb.firstChild); });
    /* governments vs private holders of Treasuries */
    var T = D.tic, M = T.months, L = M.length - 1, off = T.total.tOff, all = T.total.tPos, priv = all.map(function (v, i) { return v - off[i]; });
    MM.line($("who"), { x: M, series: [{ name: "Everyone else", color: "var(--c-rest)", v: priv.map(function (v) { return v / 1000; }) }, { name: "Governments", color: "var(--c-funds)", v: off.map(function (v) { return v / 1000; }) }], pad: 0, mR: 170,
      fmt: function (v, axis) { return "$" + MM.num(v, axis ? 0 : 2) + "T"; }, xTick: function (lab, i) { return i > 0 && lab.slice(0, 4) !== M[i - 1].slice(0, 4) ? lab.slice(0, 4) : null; },
      tipTitle: function (lab) { return mon(lab); }, aria: "Foreign holdings of Treasuries split between governments and private investors, monthly. A table below has recent months." });
    MM.key($("who-key"), [["var(--c-funds)", "Foreign governments and central banks", 1], ["var(--c-rest)", "Everyone else abroad (private investors and international organizations)", 1]]);
    var o0 = 100 * off[0] / all[0], o1 = 100 * off[L] / all[L];
    $("who-read").textContent = "Governments and central banks held " + MM.pct(o1, 0) + " of the Treasuries owned abroad in " + mon(M[L]) + ", against " + MM.pct(o0, 0) + " in " + mon(M[0]) + ". Holdings of everyone else abroad went from " + money(priv[0]) + " to " + money(priv[L]) + (Math.abs(off[L] / off[0] - 1) < 0.03 ? ", while government holdings stayed near " + money(off[L]) + "." : "; government holdings went from " + money(off[0]) + " to " + money(off[L]) + ".");
    var wb = $("who-tbl"); wb.textContent = "";
    M.slice(-12).reverse().forEach(function (m) { var i = M.indexOf(m); wb.appendChild(h("tr", null, h("td", { text: mon(m) }), h("td", { cls: "n", text: money(off[i], true) }), h("td", { cls: "n", text: money(priv[i], true) }), h("td", { cls: "n", text: money(all[i], true) }), h("td", { cls: "n", text: MM.pct(100 * all[i] / D.debt[m], 1) }))); });
  }

  /* ---- Q2: who holds the most ---- */
  function holders(D) {
    var C = D.tic.countries, M = D.tic.months, L = M.length - 1;
    function draw(k) {
      var A = ASSET[k], tot = D.tic.total[A.pos][L], rows = C.filter(function (c) { return c[A.cp] != null; }).sort(function (a, b) { return b[A.cp] - a[A.cp]; }).slice(0, 15), max = rows[0][A.cp], box = $("top");
      box.textContent = "";
      rows.forEach(function (c, i) {
        var row = h("div", { cls: "fh-row", tabindex: 0 }, h("span", { cls: "rk", text: String(i + 1) }), h("span", { cls: "nm" }, h("span", { text: nm(c.n) }), chip(c)),
          h("span", { cls: "fh-bar" }, h("i", { style: "width:" + (100 * c[A.cp] / max).toFixed(1) + "%;background:" + A.color }), h("b", { text: money(c[A.cp], true) })));
        MM.tipOn(row, function () { return MM.tipBox(nm(c.n), money(c[A.cp]) + " of " + A.name + " held in accounts recorded in " + the(c.n) + ", end of " + mon(M[L]) + ".", MM.pct(100 * c[A.cp] / tot, 1) + " of everything held abroad." + (c.fc ? " A financial center: much of this can belong to investors based elsewhere." : "")); });
        box.appendChild(row);
      });
      $("top-cap").textContent = "The 15 largest, end of " + mon(M[L]) + ". All foreign holdings of " + A.name + ": " + money(tot) + (k === "s" ? ", of which " + money(D.tic.total.sFund[L]) + " is shares of U.S. funds. This is more than the Federal Reserve’s figure at the top of the page because it counts those fund shares and is a month later." : ".");
      var fcN = rows.filter(function (c) { return c.fc; }), fcSum = fcN.reduce(function (a, c) { return a + c[A.cp]; }, 0);
      $("top-read").textContent = the(rows[0].n).replace(/^t/, "T") + " heads the list with " + money(rows[0][A.cp]) + ", " + MM.pct(100 * rows[0][A.cp] / tot, 0) + " of the foreign total. " + fcN.length + " of the top 15 are financial centers, holding " + money(fcSum) + " between them, " + MM.pct(100 * fcSum / tot, 0) + " of the total.";
      var tb = $("top-tbl"); tb.textContent = "";
      rows.forEach(function (c) { tb.appendChild(h("tr", null, h("td", { text: nm(c.n) }), h("td", { cls: "n", text: money(c[A.cp], true) }), h("td", { cls: "n", text: MM.pct(100 * c[A.cp] / tot, 1) }), h("td", { text: c.fc ? "Yes" : "" }))); });
    }
    toggle($("top-pick"), "t", draw); draw("t");
    /* the largest holders of Treasuries since 2002 */
    var F = D.mfh, Y = F.years, COL = { "Japan": "var(--c-hedge)", "China, Mainland": "var(--c-foreign)", "United Kingdom": "var(--fh-uk)", "Belgium": "var(--fh-be)" }, names = Object.keys(COL);
    MM.line($("mfh"), { x: Y, series: names.map(function (n) { return { name: n === "China, Mainland" ? "China" : n, color: COL[n], v: F.series[n] }; }), pad: 0, mR: 150,
      fmt: function (v) { return money(v, true); }, xTick: function (lab, i) { return +lab % 4 === 2 || i === Y.length - 1 ? lab : null; },
      tipTitle: function (lab) { return "End of " + lab; }, aria: "Treasuries held in Japan, China, the United Kingdom and Belgium at the end of each year since 2002. A table below has the numbers." });
    MM.key($("mfh-key"), names.map(function (n) { return [COL[n], (n === "China, Mainland" ? "China (mainland)" : n) + ", " + Y[Y.length - 1] + ": " + money(F.series[n][Y.length - 1], true), 1]; }));
    var j = F.series["Japan"], c = F.series["China, Mainland"], cm = 0; c.forEach(function (v, i) { if (v > c[cm]) cm = i; });
    var cNow = (C.filter(function (x) { return x.n === "China, Mainland"; })[0] || {}).t;
    /* years in which China held more than each of the other countries shown */
    var led = Y.filter(function (y, i) { return names.every(function (n) { return n === "China, Mainland" || c[i] > F.series[n][i]; }); }).map(Number), runs = [];
    led.forEach(function (y) { var r = runs[runs.length - 1]; if (r && y === r[1] + 1) r[1] = y; else runs.push([y, y]); });
    var runTxt = runs.map(function (r) { return r[0] === r[1] ? String(r[0]) : r[0] + " to " + r[1]; }).map(function (t, k) { return k ? (t.indexOf(" to ") > 0 ? "from " + t : "in " + t) : t; }), runStr = runTxt.length > 1 ? runTxt.slice(0, -1).join(", ") + " and " + runTxt[runTxt.length - 1] : runTxt[0];
    $("mfh-read").textContent = (led.length ? "Of the four countries shown, accounts in mainland China held the most Treasuries at the end of every year from " + runStr + (Y.every(function (y, i) { return led.indexOf(+y) >= 0 || names.every(function (n) { return n === "Japan" || j[i] > F.series[n][i]; }); }) ? "; Japan held the most in every other year" : "") + ". China’s holdings peaked at " : "China’s holdings peaked at ") + money(c[cm]) + " at the end of " + Y[cm] + (cNow != null ? "; by " + mon(M[L]) + " accounts there held " + money(cNow) : "") + ". Belgium is home to a large firm that keeps securities for clients all over the world, and some of China’s holdings are widely thought to be kept there, so the China and Belgium lines are best read together.";
    var tb = $("mfh-tbl"); tb.textContent = "";
    Y.slice().reverse().forEach(function (y) { var i = Y.indexOf(y); tb.appendChild(h("tr", null, h("td", { text: y }), h("td", { cls: "n", text: money(j[i], true) }), h("td", { cls: "n", text: money(c[i], true) }), h("td", { cls: "n", text: money(F.series["United Kingdom"][i], true) }), h("td", { cls: "n", text: money(F.series["Belgium"][i], true) }), h("td", { cls: "n", text: money(F.series["Grand Total"][i], true) }))); });
  }

  /* ---- Q3: month by month, net buying ---- */
  function cols(box, M, v, color, aria) {
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 240 : 300, mL = 58, mR = 12, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB, n = v.length;
      var lo = Math.min(0, Math.min.apply(null, v)), hi = Math.max(0, Math.max.apply(null, v)), T = MM.ticks(lo, hi, small ? 4 : 6), st = T[1] - T[0];
      if (T[0] > lo) T.unshift(T[0] - st); if (T[T.length - 1] < hi) T.push(T[T.length - 1] + st); lo = T[0]; hi = T[T.length - 1];
      var Y = function (x) { return mT + ph * (hi - x) / (hi - lo); }, bw = pw / n;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": aria }); box.appendChild(svg);
      var pid = "fhs-" + box.id, pat = s("pattern", { id: pid, width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }); pat.appendChild(s("rect", { width: 5, height: 8, style: "fill:" + color })); svg.appendChild(s("defs", {})).appendChild(pat);
      T.forEach(function (t) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(t), y2: Y(t), "class": t === 0 ? "zero" : "grid" })); var tx = s("text", { x: mL - 8, y: Y(t) + 4, "text-anchor": "end" }); tx.textContent = (t < 0 ? "−" : "") + "$" + MM.num(t, 0) + "B"; svg.appendChild(tx); });
      var lastX = -99;
      M.forEach(function (m, i) {
        var x = mL + i * bw, y0 = Y(0), y1 = Y(v[i]), r = s("rect", { x: (x + bw * 0.14).toFixed(1), width: Math.max(1, bw * 0.72).toFixed(1), y: Math.min(y0, y1).toFixed(1), height: Math.max(1, Math.abs(y1 - y0)).toFixed(1), rx: 1.5, "class": "fh-col" + (v[i] < 0 ? " neg" : ""), style: v[i] < 0 ? "fill:url(#" + pid + ");stroke:" + color + ";stroke-width:1.5" : "fill:" + color, tabindex: 0 });
        r.appendChild(s("title", {})).textContent = mon(m) + ": " + smoney(v[i]);
        MM.tipOn(r, function () { return MM.tipBox(mon(m), v[i] >= 0 ? "Net buyers: " + money(v[i]) + " more bought than sold." : "Net sellers: " + money(v[i]) + " more sold than bought."); });
        svg.appendChild(r);
        if ((m.slice(5) === "01" || i === 0) && x - lastX > 40 && (i > 0 || +M[0].slice(5) < 10)) { lastX = x; var tx = s("text", { x: x, y: ht - 6 }); tx.textContent = m.slice(0, 4); svg.appendChild(tx); }
      });
    }
    draw();
    if (window.ResizeObserver && !box._fhObs) { var lw = box.clientWidth; box._fhObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._fhDraw(); } }); box._fhObs.observe(box); }
    box._fhDraw = draw;
  }
  function flows(D) {
    var T = D.tic, M = T.months, L = M.length - 1;
    function draw(k) {
      var A = ASSET[k], v = T.total[A.net], pos = T.total[A.pos], val = T.total[A.val];
      $("flow-h").textContent = "Foreign net buying of " + A.name + ", month by month";
      cols($("flow"), M, v, A.color, "Foreign investors’ net purchases of " + A.name + " each month, in billions of dollars. Above zero they bought more than they sold. A table below has the numbers.");
      var buys = v.filter(function (x) { return x > 0; }).length, big = 0, low = 0; v.forEach(function (x, i) { if (x > v[big]) big = i; if (x < v[low]) low = i; });
      var s12 = sum12(v), sell12 = v.slice(-12).filter(function (x) { return x < 0; }).length;
      $("flow-read").textContent = "Foreign investors were net buyers of " + A.name + " in " + buys + " of the " + v.length + " months since " + mon(M[0]) + ", and net sellers in " + sell12 + " of the last 12. The biggest month of buying was " + mon(M[big]) + ", " + money(v[big]) + (v[low] < 0 ? "; the biggest month of selling was " + mon(M[low]) + ", " + money(v[low]) + "." : ".") + " Over the last 12 months the total was " + smoney(s12) + ".";
      var ch = pos[L] - pos[L - 12], val12 = sum12(val), other = ch - s12 - val12, items = [["Net buying and selling", s12], [k === "s" ? "Price changes" : "Price changes (notes and bonds)", val12], ["Other adjustments", other]], mx = Math.max.apply(null, items.map(function (x) { return Math.abs(x[1]); })) || 1;
      $("why-cap").textContent = "Foreign holdings of " + A.name + " went from " + money(pos[L - 12]) + " at the end of " + mon(M[L - 12]) + " to " + money(pos[L]) + " at the end of " + mon(M[L]) + ", a change of " + smoney(ch) + ". The Treasury Department splits that change three ways:";
      var wb = $("why"); wb.textContent = "";
      items.forEach(function (it) {
        var neg = it[1] < 0, wpc = (100 * Math.abs(it[1]) / mx).toFixed(1) + "%";
        wb.appendChild(h("div", null, h("span", { text: it[0] }), h("span", { cls: "fh-div" }, h("span", { cls: "l" }, neg ? h("i", { style: "width:" + wpc + ";background:" + A.color }) : null), h("span", { cls: "r" }, !neg ? h("i", { style: "width:" + wpc + ";background:" + A.color }) : null), h("b", { text: smoney(it[1], true) }))));
      });
      var close = Math.abs(Math.abs(val12) - Math.abs(s12)) <= 0.15 * Math.max(Math.abs(val12), Math.abs(s12));
      $("why-read").textContent = close ? "Over this year, buying and selling and price changes were about the same size" + (val12 * s12 < 0 ? ", and they nearly canceled out: " + (val12 < 0 ? "prices fell while foreign investors kept buying." : "prices rose while foreign investors kept selling.") : ".") : Math.abs(val12) > Math.abs(s12) ? "Over this year, price changes moved foreign holdings more than buying and selling did. A rise in holdings is not by itself a sign that foreigners were buying." : "Over this year, buying and selling moved foreign holdings more than price changes did.";
      var tb = $("flow-tbl"); tb.textContent = "";
      M.slice(-12).reverse().forEach(function (m) { var i = M.indexOf(m); tb.appendChild(h("tr", null, h("td", { text: mon(m) }), h("td", { cls: "n", text: smoney(v[i], true) }), h("td", { cls: "n", text: smoney(val[i], true) }), h("td", { cls: "n", text: money(pos[i], true) }))); });
      $("flow-th-val").textContent = k === "s" ? "Price change" : "Price change, notes and bonds";
    }
    toggle($("flow-pick"), "s", draw); draw("s");
  }

  /* ---- Q4: who added and who sold, last 12 months ---- */
  function movers(D) {
    var T = D.tic, M = T.months, L = M.length - 1;
    function draw(k) {
      var A = ASSET[k], C = T.countries.map(function (c) { return { c: c, v: sum12(c[A.cn]) }; }), up = C.slice().sort(function (a, b) { return b.v - a.v; }).filter(function (x) { return x.v > 0; }).slice(0, 8), dn = C.slice().sort(function (a, b) { return a.v - b.v; }).filter(function (x) { return x.v < 0; }).slice(0, 8);
      var mx = Math.max.apply(null, up.concat(dn).map(function (x) { return Math.abs(x.v); })) || 1;
      function list(el, rows) {
        el.textContent = "";
        rows.forEach(function (x) {
          var row = h("div", { cls: "fh-row fh-mv", tabindex: 0 }, h("span", { cls: "nm" }, h("span", { text: nm(x.c.n) }), chip(x.c)), h("span", { cls: "fh-bar" }, h("i", { cls: x.v < 0 ? "fh-sold" : "", style: "width:" + (100 * Math.abs(x.v) / mx).toFixed(1) + "%;--fh-c:" + A.color + (x.v < 0 ? "" : ";background:" + A.color) }), h("b", { text: smoney(x.v, true) })));
          MM.tipOn(row, function () { return MM.tipBox(nm(x.c.n), (x.v >= 0 ? "Bought " : "Sold ") + money(x.v) + " more " + A.name + " than " + (x.v >= 0 ? "it sold" : "it bought") + " in the 12 months to " + mon(M[L]) + ".", "Recorded by where the account is kept, which can differ from where the owner is based."); });
          el.appendChild(row);
        });
        if (!rows.length) el.appendChild(h("p", { cls: "cap", text: "None in this period." }));
      }
      list($("buy"), up); list($("sell"), dn);
      $("mv-cap").textContent = "Net purchases of " + A.name + ", " + mon(M[L - 11]) + " to " + mon(M[L]) + ", added up by the country where the account is kept.";
      var tot = sum12(T.total[A.net]);
      $("mv-read").textContent = (up[0] ? "Accounts in " + the(up[0].c.n) + " added the most, " + money(up[0].v) : "") + (dn[0] ? "; accounts in " + the(dn[0].c.n) + " sold the most, " + money(dn[0].v) : "") + ". All foreign investors together: " + smoney(tot) + "; the " + (up.length + dn.length) + " countries listed add up to " + smoney(up.concat(dn).reduce(function (a, x) { return a + x.v; }, 0)) + ", and all other countries and international organizations make up the rest. This is a record of what was bought and sold, not a recommendation.";
      var tb = $("mv-tbl"); tb.textContent = "";
      up.concat(dn).forEach(function (x) { tb.appendChild(h("tr", null, h("td", { text: nm(x.c.n) }), h("td", { cls: "n", text: smoney(x.v, true) }), h("td", { cls: "n", text: x.c[A.cp] != null ? money(x.c[A.cp], true) : "" }), h("td", { text: x.c.fc ? "Yes" : "" }))); });
    }
    toggle($("mv-pick"), "s", draw); draw("s");
  }

  MM.load("../data/foreign-holders.json", [glance, share, holders, flows, movers]);
})();
