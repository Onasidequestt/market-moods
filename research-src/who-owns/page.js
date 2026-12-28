/* who-owns page: reads ../data/who-owns.json and draws everything. Uses MM from tools-shared/kit.js.
   All values arrive in millions of dollars, as the Fed publishes them. One color per holder group, everywhere on the page. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h, s = MM.s;
  /* bottom-to-top order of the stacked chart; the palette order is checked for color-blind separation between neighbours */
  var G = [{ k: "hh", name: "Households and nonprofits", short: "Households", c: "var(--wo-hh)" },
           { k: "mf", name: "Mutual funds", short: "Mutual funds", c: "var(--wo-mf)" },
           { k: "etf", name: "Exchange-traded funds (ETFs)", short: "ETFs", c: "var(--wo-etf)" },
           { k: "pen", name: "Pensions and retirement funds", short: "Pensions", c: "var(--wo-pen)" },
           { k: "ins", name: "Insurers", short: "Insurers", c: "var(--wo-ins)" },
           { k: "row", name: "Foreign investors", short: "Foreign investors", c: "var(--wo-row)" },
           { k: "other", name: "Everyone else", short: "Everyone else", c: "var(--wo-other)" }];
  /* Fed table F51.1.s: series -> [line number, plain name] */
  var LINE = { LM153064105: [36, "Households and nonprofit organizations"], LM103064103: [37, "Companies outside finance (shares of other companies)"], LM313064105: [38, "Federal government"],
    LM213064103: [39, "State and local governments"], FL713064103: [40, "Federal Reserve"], LM763064103: [41, "U.S. banks"], FL753064103: [42, "U.S. offices of foreign banks"],
    LM513064105: [43, "Property and casualty insurers"], LM543064105: [44, "Life insurers"], LM573064105: [45, "Private pension funds"], LM343064105: [46, "Federal government pension funds"],
    LM223064145: [47, "State and local government pension funds"], LM653064100: [48, "Mutual funds"], LM553064103: [49, "Closed-end funds"], LM563064100: [50, "Exchange-traded funds"],
    LM453064103: [51, "Business development companies (funds that lend to and invest in smaller companies)"], LM463064105: [52, "Interval and tender offer funds (funds that let investors cash out only at set times)"], LM623064105: [53, "Hedge funds based in the U.S."], LM443064100: [54, "Private debt funds"],
    LM663064105: [55, "Brokers and dealers"], FL503064105: [56, "Other financial businesses"], LM263064105: [57, "Foreign investors"] };
  var SHORT = { LM573064105: "Private", LM223064145: "State and local government", LM343064105: "Federal government", LM543064105: "Life", LM513064105: "Property and casualty",
    LM103064103: "Companies holding other companies’ shares", LM623064105: "U.S.-based hedge funds", LM313064105: "Federal government", LM663064105: "Brokers and dealers", LM443064100: "Private debt funds",
    LM463064105: "Interval funds", LM213064103: "State and local governments", LM553064103: "Closed-end funds", LM763064103: "Banks", LM453064103: "Business development companies" };
  var SUB = { pen: ["LM573064105", "LM223064145", "LM343064105"], ins: ["LM543064105", "LM513064105"] };
  var QEND = { Q1: "March", Q2: "June", Q3: "September", Q4: "December" };

  /* millions of dollars -> "$52.9 trillion" / "$868 billion" / "$7 million" (short: T / B / M) */
  function money(m, short) {
    var a = Math.abs(m), neg = m < 0 ? "−" : "";
    if (a >= 999950) return neg + "$" + MM.num(a / 1e6, a >= 99.95e6 ? 0 : 1) + (short ? "T" : " trillion");
    if (a >= 999.5) return neg + "$" + MM.num(a / 1e3, a >= 9950 ? 0 : 1) + (short ? "B" : " billion");
    return neg + "$" + MM.num(a, 0) + (short ? "M" : " million");
  }
  function pct(v) { return MM.pct(v, 1); }
  /* a share for display: "none" when the Fed's figure is zero, "under 0.1%" when it is there but rounds to 0.0% */
  function shr(p, v, tight) { return v === 0 ? "none" : p < 0.05 ? (tight ? "<0.1%" : "under 0.1%") : pct(p); }
  function barW(r) { return "--wo-w:" + Math.max(0, r).toFixed(4); }
  function when(q) { return q.slice(5) === "Q4" ? "the end of " + q.slice(0, 4) : "the end of " + QEND[q.slice(5)] + " " + q.slice(0, 4); }
  function When(q) { return when(q).replace(/^t/, "T"); }
  function tOf(q) { return +q.slice(0, 4) + (+q.slice(6)) / 4; }
  function iMin(a) { var m = 0; a.forEach(function (v, i) { if (v < a[m]) m = i; }); return m; }
  function iMax(a) { var m = 0; a.forEach(function (v, i) { if (v > a[m]) m = i; }); return m; }
  function observe(box, draw) {
    if (window.ResizeObserver && !box._woObs) { var lw = box.clientWidth; box._woObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; box._woDraw(); } }); box._woObs.observe(box); }
    box._woDraw = draw;
  }
  var Z, Q, N, L, T, SH = {};   // data, period labels, count, last index, totals, share of the total per group (percent)

  function prep(D) {
    Z = D.z1; Q = Z.q; N = Q.length; L = N - 1; T = Z.total;
    G.forEach(function (g) { SH[g.k] = Z.groups[g.k].map(function (v, i) { return 100 * v / T[i]; }); });
    SH.funds = SH.mf.map(function (v, i) { return v + SH.etf[i]; });
    SH.both = Z.hh.both.map(function (v, i) { return 100 * v / T[i]; });
  }

  function glance() {
    var st = $("stamp"); st.textContent = "";
    [["Holdings at ", when(Q[L])], ["History from ", "1945"], ["The Fed publishes each quarter about ten weeks after it ends", ""]].forEach(function (p) { st.appendChild(h("li", null, p[0], p[1] ? h("b", { text: p[1] }) : null)); });
    $("g-hh").textContent = pct(SH.hh[L]);
    $("g-hh-say").textContent = "of all the shares in the Fed’s count were held directly by households and nonprofits at " + when(Q[L]) + ": " + money(Z.groups.hh[L]) + " of " + money(T[L]) + ".";
    $("g-hh-delta").textContent = "Shares of exchange-traded funds that a household owns count as held directly. At " + when(Q[0]) + " the figure was " + pct(SH.hh[0]) + ". Counting shares held through mutual funds and retirement accounts as well, it is " + pct(SH.both[L]) + " now.";
    $("g-f").textContent = pct(SH.funds[L]);
    $("g-f-say").textContent = "was held by mutual funds (" + pct(SH.mf[L]) + ") and exchange-traded funds (" + pct(SH.etf[L]) + "). In " + Q[0].slice(0, 4) + " funds held " + pct(SH.funds[0]) + ".";
    $("g-f-delta").textContent = "This counts the stocks inside the funds. It overlaps with the household figure: the shares of an exchange-traded fund are counted again under whoever owns them.";
    $("g-r").textContent = pct(SH.row[L]);
    $("g-r-say").textContent = "was held by investors outside the United States, " + money(Z.groups.row[L]) + ". In " + Q[0].slice(0, 4) + " it was " + pct(SH.row[0]) + ".";
  }

  /* ---- Q1: today's split ---- */
  function today() {
    var gr = Z.groups, P = Z.parts, whole = $("whole"), rows = $("rows"), max = 0;
    G.forEach(function (g) { if (gr[g.k][L] > max) max = gr[g.k][L]; });
    $("today-h").textContent = "Who held the shares at " + when(Q[L]);
    $("today-cap").textContent = "All corporate shares in the Fed’s count: " + money(T[L]) + ". Each group’s dollar value and its share of that total. The seven groups add up to the total.";
    whole.textContent = ""; rows.textContent = "";
    function sub(g) {
      var ids = SUB[g.k], tail = "";
      if (g.k === "other") {
        var all = Object.keys(P).filter(function (id) { return SUB.pen.indexOf(id) < 0 && SUB.ins.indexOf(id) < 0 && P[id][L] !== 0; }).sort(function (a, b) { return P[b][L] - P[a][L]; });
        ids = all.slice(0, 3); if (all.length > 3) tail = ", and " + (all.length - 3) + " smaller kinds of holder (listed in the table below)";
      }
      if (g.k === "hh") return "Shares held directly, including shares of exchange-traded funds that households own. Partly a leftover figure: see the three notes above.";
      if (g.k === "row") return "Investors outside the United States. Only holdings below 10% of a company are counted here; the Fed counts a larger stake as direct investment, meaning part-ownership of the business.";
      if (g.k === "mf") return "The stocks inside ordinary mutual funds, whoever owns the fund.";
      if (g.k === "etf") return "The stocks inside funds that trade on an exchange. The fund shares themselves are counted under whoever owns them.";
      return ids.map(function (id) { return SHORT[id] + " " + money(P[id][L], true); }).join(" · ") + tail + ".";
    }
    G.forEach(function (g) {
      var v = gr[g.k][L], p = SH[g.k][L];
      var seg = h("span", { style: "flex:" + Math.max(p, 0.6).toFixed(2) + " 1 0;background:" + g.c, title: g.name + ": " + pct(p) }, h("b", { text: pct(p) }));
      whole.appendChild(seg);
      var row = h("div", { cls: "wo-row", tabindex: 0 },
        h("span", { cls: "wo-nm" }, h("i", { style: "background:" + g.c }), g.name),
        h("span", { cls: "wo-bar" }, h("i", { style: barW(v / max) + ";background:" + g.c }), h("b", { text: money(v, true) }), h("em", { text: pct(p) })),
        h("span", { cls: "wo-sub", text: sub(g) }));
      MM.tipOn(row, function () { return MM.tipBox(g.name, money(v) + " at " + when(Q[L]) + ".", pct(p) + " of the " + money(T[L]) + " total."); });
      rows.appendChild(row);
    });
    function fit() { Array.prototype.forEach.call(whole.children, function (sg) { var b = sg.firstChild; b.style.visibility = "hidden"; b.style.visibility = b.offsetWidth + 16 <= sg.clientWidth ? "visible" : "hidden"; }); }
    fit(); observe(whole, fit);
    var top = G.slice().sort(function (a, b) { return gr[b.k][L] - gr[a.k][L]; });
    $("today-read").textContent = top[0].name + " are the largest group with " + pct(SH[top[0].k][L]) + ", followed by " + top[1].name.toLowerCase() + " (" + pct(SH[top[1].k][L]) + ") and " + top[2].name.toLowerCase() + " (" + pct(SH[top[2].k][L]) + "). Mutual funds and exchange-traded funds together hold " + pct(SH.funds[L]) + ".";
    /* every line of the table */
    var tb = $("today-tbl"), ids = Object.keys(LINE).sort(function (a, b) { return LINE[a][0] - LINE[b][0]; }), sum = 0; tb.textContent = "";
    function val(id) { return id === "LM153064105" ? gr.hh[L] : id === "LM653064100" ? gr.mf[L] : id === "LM563064100" ? gr.etf[L] : id === "LM263064105" ? gr.row[L] : P[id][L]; }
    function grp(id) { return id === "LM153064105" ? G[0] : id === "LM653064100" ? G[1] : id === "LM563064100" ? G[2] : id === "LM263064105" ? G[5] : SUB.pen.indexOf(id) >= 0 ? G[3] : SUB.ins.indexOf(id) >= 0 ? G[4] : G[6]; }
    ids.forEach(function (id) { var v = val(id); sum += v; tb.appendChild(h("tr", null, h("td", { text: LINE[id][1] }), h("td", null, h("span", { cls: "wo-dot", style: "background:" + grp(id).c }), grp(id).short), h("td", { cls: "n", text: v === 0 ? "$0" : money(v, true) }), h("td", { cls: "n", text: pct(100 * v / T[L]) }), h("td", { cls: "n wo-id", text: LINE[id][0] + " · " + id }))); });
    tb.appendChild(h("tr", { cls: "wo-tot" }, h("td", { text: "All holders" }), h("td", null), h("td", { cls: "n", text: money(sum, true) }), h("td", { cls: "n", text: pct(100 * sum / T[L]) }), h("td", { cls: "n wo-id", text: "35 · LM893064105" })));
    /* what the total is made of */
    var M = Z.memo, parts = [["Shares of U.S. companies that trade publicly", M.pub, "Includes shares of exchange-traded funds, closed-end funds and real estate investment trusts."], ["Shares of privately owned U.S. corporations", M.closely, "The Fed calls these closely held. They do not trade on an exchange; the Fed estimates their value."], ["Foreign shares owned by U.S. residents", M.foreignIssues, "In the Fed’s words: holdings of foreign corporate equities and investment fund shares by U.S. residents. Includes depositary receipts, which are foreign shares repackaged to trade on a U.S. exchange."]], mx = Math.max(M.pub, M.closely, M.foreignIssues), mk = $("make");
    mk.textContent = "";
    parts.forEach(function (p, i) { mk.appendChild(h("div", { cls: "wo-row wo-mk" }, h("span", { cls: "wo-nm", text: p[0] }), h("span", { cls: "wo-bar" }, h("i", { cls: "wo-n" + i, style: barW(p[1] / mx) }), h("b", { text: money(p[1], true) }), h("em", { text: pct(100 * p[1] / T[L]) })), h("span", { cls: "wo-sub", text: p[2] }))); });
    var us = M.pub + M.closely;
    $("make-read").textContent = "These three parts add up to the " + money(T[L]) + " total. Foreign investors hold only the first two kinds, so measured against U.S. shares alone (" + money(us) + ") their share would be " + pct(100 * gr.row[L] / us) + " instead of " + pct(SH.row[L]) + ". This page uses the Fed’s full total throughout, the same base as our page on foreign investors.";
  }

  /* ---- Q2: the split through time ---- */
  var sel = 0, drawSplit;
  function split() {
    var box = $("split"), t0 = tOf(Q[0]), t1 = tOf(Q[L]), cum = [], run = new Array(N).fill(0);
    G.forEach(function (g) { var lo = run.slice(); run = run.map(function (v, i) { return v + SH[g.k][i]; }); cum.push({ g: g, lo: lo, hi: run.slice() }); });
    MM.key($("split-key"), G.map(function (g) { return [g.c, g.short + " " + pct(SH[g.k][L])]; }));
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 640, ht = small ? 320 : 440, mL = 40, mR = small ? 8 : 204, mT = 14, mB = 28, pw = w - mL - mR, ph = ht - mT - mB;
      var X = function (i) { return mL + pw * (tOf(Q[i]) - t0) / (t1 - t0); }, Y = function (p) { return mT + ph * (1 - Math.min(100, Math.max(0, p)) / 100); };
      $("split-key").hidden = !small;
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Share of all corporate shares held by each of seven groups, from 1945 to " + Q[L].slice(0, 4) + ". Households fall from " + pct(SH.hh[0]) + " to " + pct(SH.hh[L]) + ". A table below has the numbers for every fifth year." }); box.appendChild(svg);
      cum.forEach(function (c) {
        var d = "", i; for (i = 0; i < N; i++) d += (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(c.hi[i]).toFixed(1);
        for (i = N - 1; i >= 0; i--) d += "L" + X(i).toFixed(1) + " " + Y(c.lo[i]).toFixed(1);
        svg.appendChild(s("path", { d: d + "Z", "class": "wo-band", style: "fill:" + c.g.c }));
      });
      [0, 25, 50, 75, 100].forEach(function (v) { if (v > 0 && v < 100) svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": "wo-g" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = v + "%"; svg.appendChild(t); });
      for (var y = 1950; y <= t1; y += small ? 20 : 10) { var x = mL + pw * (y - t0) / (t1 - t0); svg.appendChild(s("line", { x1: x, x2: x, y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); var tx = s("text", { x: x, y: ht - 8, "text-anchor": "middle" }); tx.textContent = y; svg.appendChild(tx); }
      if (!small) {   // direct labels at the right edge, nudged apart where bands are thin
        var labs = cum.map(function (c) { return { c: c, y0: Y((c.lo[L] + c.hi[L]) / 2) }; }).sort(function (a, b) { return a.y0 - b.y0; }), k;
        labs.forEach(function (l) { l.y = l.y0; });
        for (k = 1; k < labs.length; k++) if (labs[k].y - labs[k - 1].y < 19) labs[k].y = labs[k - 1].y + 19;
        var over = labs[labs.length - 1].y - (mT + ph - 2); if (over > 0) { labs[labs.length - 1].y -= over; for (k = labs.length - 2; k >= 0; k--) if (labs[k + 1].y - labs[k].y < 19) labs[k].y = labs[k + 1].y - 19; }
        labs.forEach(function (l) {
          var x = mL + pw;
          svg.appendChild(s("path", { d: "M" + (x + 2) + " " + l.y0.toFixed(1) + "L" + (x + 10) + " " + l.y.toFixed(1) + "L" + (x + 14) + " " + l.y.toFixed(1), "class": "wo-lead" }));
          svg.appendChild(s("rect", { x: x + 17, y: l.y - 5, width: 10, height: 10, rx: 2.5, style: "fill:" + l.c.g.c }));
          var t = s("text", { x: x + 32, y: l.y + 4, "class": "end" }); t.textContent = l.c.g.short + " " + pct(SH[l.c.g.k][L]); svg.appendChild(t);
        });
      }
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var pin = s("g", { "class": "wo-pin" }); pin.appendChild(s("line", { y1: mT - 4, y2: mT + ph })); pin.appendChild(s("circle", { cy: mT - 6, r: 4.5 })); svg.appendChild(pin);
      function place() { pin.setAttribute("transform", "translate(" + X(sel).toFixed(1) + " 0)"); }
      place(); draw.place = place;
      var hit = s("rect", { x: mL, y: mT - 10, width: pw, height: ph + 10, fill: "transparent", style: "cursor:pointer" }); svg.appendChild(hit);
      function idx(e) { var r = svg.getBoundingClientRect(), t = t0 + (e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * (t1 - t0), best = 0, bd = 1e9; for (var i = 0; i < N; i++) { var dd = Math.abs(tOf(Q[i]) - t); if (dd < bd) { bd = dd; best = i; } } return best; }
      hit.addEventListener("pointermove", function (e) {
        var i = idx(e), r = svg.getBoundingClientRect(); cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        MM.showTip(MM.tipRows(When(Q[i]), G.slice().reverse().map(function (g) { return [g.c, g.short, shr(SH[g.k][i], Z.groups[g.k][i])]; })), e.clientX, r.top + mT * r.height / ht + 60);
      });
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
      hit.addEventListener("click", function (e) { pick(idx(e)); });
    }
    drawSplit = draw; draw(); observe(box, draw);
    /* the period picker */
    var rng = $("pick-range"); rng.max = L; rng.addEventListener("input", function () { pick(+rng.value); });
    $("pick-prev").addEventListener("click", function () { pick(Math.max(0, sel - 1)); });
    $("pick-next").addEventListener("click", function () { pick(Math.min(L, sel + 1)); });
    var jump = $("pick-jump"); jump.textContent = "";
    ["1945 Q4", "1965 Q4", "1985 Q4", "2000 Q4", "2008 Q4", Q[L]].forEach(function (q) { var i = Q.indexOf(q); if (i < 0) return; var b = h("button", { type: "button", "data-i": i, text: i === L ? "Latest" : q.slice(0, 4) }); b.addEventListener("click", function () { pick(i); }); jump.appendChild(b); });
    pick(L);
  }
  function pick(i) {
    sel = i; $("pick-range").value = i; if (drawSplit && drawSplit.place) drawSplit.place();
    var yearly = Z.annualUntil && Q.indexOf(Z.annualUntil) >= i;
    $("pick-range").setAttribute("aria-valuetext", When(Q[i]));
    $("pick-h").textContent = When(Q[i]);
    $("pick-tot").textContent = "All shares: " + money(T[i]) + (yearly ? ". One figure a year until " + Z.annualUntil.slice(0, 4) + "." : ".");
    Array.prototype.forEach.call($("pick-jump").children, function (b) { b.setAttribute("aria-pressed", +b.getAttribute("data-i") === i ? "true" : "false"); });
    var out = $("pick-out"); out.textContent = "";
    G.forEach(function (g) { var v = Z.groups[g.k][i]; out.appendChild(h("div", { cls: "wo-cell" }, h("span", { cls: "wo-cn" }, h("i", { style: "background:" + g.c }), g.short), h("b", { text: shr(SH[g.k][i], v) }), h("em", { text: v === 0 ? "" : money(v, true) }))); });
  }

  function spark(v, color) {
    var w = 220, ht = 46, lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), t0 = tOf(Q[0]), t1 = tOf(Q[L]);
    var X = function (i) { return 4 + (w - 8) * (tOf(Q[i]) - t0) / (t1 - t0); }, Y = function (x) { return 5 + (ht - 10) * (hi - x) / ((hi - lo) || 1); };
    var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, "class": "wo-spark", "aria-hidden": "true", preserveAspectRatio: "none" });
    svg.appendChild(s("path", { d: v.map(function (x, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(x).toFixed(1); }).join(""), style: "stroke:" + color }));
    return svg;
  }
  function shifts() {
    var box = $("shifts"), y0 = Q[0].slice(0, 4); box.textContent = "";
    function card(title, color, v, text, link) {
      var c = h("div", { cls: "card wo-shift" }, h("span", { cls: "wo-sl" }, h("i", { style: "background:" + color }), title),
        h("div", { cls: "wo-then" }, h("span", null, h("em", { text: y0 }), h("b", { text: shr(v[0], 1, true) })), h("span", { cls: "wo-arrow", "aria-hidden": "true", text: "→" }), h("span", null, h("em", { text: "Now" }), h("b", { text: pct(v[L]) }))),
        spark(v, color), h("p", { text: text }));
      if (link) c.appendChild(h("a", { href: link[0], text: link[1] }));
      box.appendChild(c);
    }
    var lo = iMin(SH.hh), fp = iMax(SH.funds), mp = iMax(SH.mf), e0 = Z.groups.etf.findIndex(function (v) { return v > 0; }), pp = iMax(SH.pen), rp = iMax(SH.row);
    var hf0 = Z.parts.LM623064105.findIndex(function (v) { return v > 0; });
    card("Households and nonprofits, held directly", G[0].c, SH.hh, "Households and nonprofits held " + pct(SH.hh[0]) + " of all shares directly at " + when(Q[0]) + ". The low was " + pct(SH.hh[lo]) + " at " + when(Q[lo]) + (lo === hf0 ? ", the quarter in which hedge funds first got their own line in the Fed’s table" : "") + ". The latest figure is " + pct(SH.hh[L]) + ".");
    card("Mutual funds and ETFs", G[1].c, SH.funds, "Funds held " + pct(SH.funds[0]) + " in " + y0 + ". Mutual funds peaked at " + pct(SH.mf[mp]) + " at " + when(Q[mp]) + " and hold " + pct(SH.mf[L]) + " now. Exchange-traded funds first appear in " + Q[e0].slice(0, 4) + " and hold " + pct(SH.etf[L]) + ". Together they " + (fp === L ? "are at their highest share on record." : "peaked at " + pct(SH.funds[fp]) + " at " + when(Q[fp]) + "."));
    card("Pension funds", G[3].c, SH.pen, "Pension funds held " + money(Z.groups.pen[0]) + " of shares in " + y0 + ", under 0.1% of the total. Their share peaked at " + pct(SH.pen[pp]) + " at " + when(Q[pp]) + " and is " + pct(SH.pen[L]) + " now.");
    card("Foreign investors", G[5].c, SH.row, "Investors outside the United States held " + pct(SH.row[0]) + " in " + y0 + " and " + pct(SH.row[L]) + " now" + (rp === L ? ", the highest on record." : ". The high was " + pct(SH.row[rp]) + " at " + when(Q[rp]) + "."), ["foreign-holders.html", "Which countries, and are they buying or selling ›"]);
    var tb = $("split-tbl"); tb.textContent = "";
    Q.forEach(function (q, i) { if (!(q.slice(5) === "Q4" && +q.slice(0, 4) % 5 === 0) && i !== L) return; var tr = h("tr", null, h("td", { text: q })); G.forEach(function (g) { tr.appendChild(h("td", { cls: "n", text: shr(SH[g.k][i], Z.groups[g.k][i]) })); }); tr.appendChild(h("td", { cls: "n", text: money(T[i], true) })); tb.insertBefore(tr, tb.firstChild); });
  }

  /* ---- Q3: households counted two ways ---- */
  function house() {
    var a = Q.indexOf(Z.annualUntil); if (a < 0) a = 0;   // line charts start where the quarterly figures start
    var x = Q.slice(a), H = Z.hh, both = SH.both, dir = SH.hh, xt = function (lab) { var y = +lab.slice(0, 4); return lab.slice(5) === "Q1" && y % 10 === 0 ? String(y) : null; };
    var S1 = [{ name: "Directly and through funds", color: "var(--wo-both)", v: both.slice(a) }, { name: "Held directly", color: G[0].c, v: dir.slice(a) }];
    MM.line($("hh-share"), { x: x, series: S1, pad: 0, mR: 240, fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: xt, tipTitle: function (lab) { return When(lab); },
      aria: "Households’ share of all corporate shares, counted two ways, quarterly since " + x[0].slice(0, 4) + ". A table below has the numbers." });
    MM.key($("hh-share-key"), [["var(--wo-both)", "Held directly, plus through mutual funds and retirement accounts: " + pct(both[L]), 1], [G[0].c, "Held directly: " + pct(dir[L]), 1]]);
    var lo = iMin(both), y87 = Q.indexOf("1987 Q4"), since = both.slice(y87 < 0 ? 0 : y87);
    $("hh-share-read").textContent = "Counted directly, households’ share fell from " + pct(dir[0]) + " in 1945 to " + pct(dir[L]) + ". Counted both ways, it fell far less: from " + pct(both[0]) + " to " + pct(both[L]) + "." + (y87 >= 0 ? " Since the end of 1987 the wider measure has stayed between " + pct(Math.min.apply(null, since)) + " and " + pct(Math.max.apply(null, since)) + "." : "") + " Much of what households once held in their own names they now hold through funds and retirement plans.";
    var I = H.latest, items = [["Mutual funds", I.indMF], ["Private retirement plans where the saver bears the gains and losses, such as a 401(k)", I.indPriv], ["Life insurers: variable life insurance and annuities, whose value moves with the investments inside them", I.indLife], ["Thrift Savings Plan, the federal government’s retirement savings plan for its employees", I.indFed], ["State and local government retirement plans", I.indSL]], mx = I.indMF, box = $("ind");
    items.forEach(function (p) { if (p[1] > mx) mx = p[1]; }); box.textContent = "";
    items.forEach(function (p) { box.appendChild(h("div", { cls: "wo-row wo-mk" }, h("span", { cls: "wo-nm", text: p[0] }), h("span", { cls: "wo-bar" }, h("i", { style: barW(p[1] / mx) + ";background:var(--wo-both)" }), h("b", { text: money(p[1], true) }), h("em", { text: pct(100 * p[1] / I.ind) })))); });
    $("ind-cap").textContent = "At " + when(Q[L]) + " households held " + money(Z.groups.hh[L]) + " directly and " + money(I.ind) + " through the five routes below, " + money(H.both[L]) + " in all. Percentages are shares of the " + money(I.ind) + ".";
    /* stocks as a share of household financial assets */
    var dfa = Z.groups.hh.map(function (v, i) { return 100 * v / H.fa[i]; }), p = H.pctFA;
    MM.line($("hh-fa"), { x: x, series: [{ name: "Directly and through funds", color: "var(--wo-both)", v: p.slice(a) }, { name: "Held directly", color: G[0].c, v: dfa.slice(a) }], pad: 0, mR: 240, fmt: function (v, axis) { return MM.pct(v, axis ? 0 : 1); }, xTick: xt, tipTitle: function (lab) { return When(lab); },
      aria: "Stocks as a share of households’ financial assets, counted two ways, quarterly since " + x[0].slice(0, 4) + ". A table below has the numbers." });
    MM.key($("hh-fa-key"), [["var(--wo-both)", "Stocks held directly and through funds: " + pct(p[L]) + " of financial assets", 1], [G[0].c, "Stocks held directly: " + pct(dfa[L]), 1]]);
    var pl = iMin(p), ph = iMax(p);
    $("hh-fa-read").textContent = "Stocks, held directly and through funds, made up " + pct(p[L]) + " of households’ financial assets at " + when(Q[L]) + (ph === L ? ", the highest on record." : ". The high was " + pct(p[ph]) + " at " + when(Q[ph]) + ".") + " The low was " + pct(p[pl]) + " at " + when(Q[pl]) + ". In 1945 the figure was " + pct(p[0]) + ". The share moves with stock prices as well as with what households buy and sell.";
    var tb = $("hh-tbl"); tb.textContent = "";
    Q.forEach(function (q, i) { if (!(q.slice(5) === "Q4" && +q.slice(0, 4) % 5 === 0) && i !== L) return; tb.insertBefore(h("tr", null, h("td", { text: q }), h("td", { cls: "n", text: pct(dir[i]) }), h("td", { cls: "n", text: pct(both[i]) }), h("td", { cls: "n", text: pct(dfa[i]) }), h("td", { cls: "n", text: pct(p[i]) })), tb.firstChild); });
  }

  function notes() {
    var P = Z.parts, hf = P.LM623064105, i = hf.findIndex(function (v) { return v > 0; });
    $("n-hedge").textContent = i > 0 ? "Hedge funds based in the U.S. have their own line in the Fed’s table only from " + when(Q[i]) + " (" + money(hf[L]) + " now, inside “everyone else” on this page). Before that the table has no line for them. In that quarter the household share steps down from " + pct(SH.hh[i - 1]) + " to " + pct(SH.hh[i]) + "." : "";
    $("n-year").textContent = Z.annualUntil ? "The Fed gives one figure a year, for the end of December, from 1945 to " + Z.annualUntil.slice(0, 4) + ", and a figure every quarter after that. The stacked chart places each figure at its true date. The line charts start at the end of " + Z.annualUntil.slice(0, 4) + "." : "";
  }

  MM.load("../data/who-owns.json", [prep, glance, today, split, shifts, house, notes]);
})();
