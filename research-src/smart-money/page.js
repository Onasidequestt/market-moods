/* smart-money page: reads ../data/smart-money.json and draws everything. Names from the data go in with textContent only. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, attrs) {
    var e = document.createElement(tag), i, k, c;
    for (k in (attrs || {})) { if (k === "text") e.textContent = attrs[k]; else if (k === "cls") e.className = attrs[k]; else if (k === "style") e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); }
    for (i = 2; i < arguments.length; i++) { c = arguments[i]; if (c == null) continue; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return e;
  }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function day(d) { var p = d.split("-"); return MON[+p[1] - 1] + " " + (+p[2]) + ", " + p[0]; }
  function qtr(d, short) { var p = d.split("-"), q = Math.ceil(+p[1] / 3); return short ? "Q" + q + " ’" + p[0].slice(2) : "Q" + q + " " + p[0]; }
  function usd(v) { return v >= 1e12 ? "$" + (v / 1e12).toFixed(v >= 1e13 ? 0 : 1) + " trillion" : v >= 1e9 ? "$" + (v / 1e9).toFixed(v >= 1e10 ? 0 : 1) + " billion" : "$" + Math.round(v / 1e6) + " million"; }
  function pts(a, b) { var d = Math.round((a - b) * 10) / 10; return d === 0 ? "unchanged from" : (d > 0 ? "up " : "down ") + Math.abs(d).toFixed(1) + (Math.abs(d) === 1 ? " point from" : " points from"); }
  function signed(v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1) + "%"; }
  function list(a) { return a.join(", "); }

  /* one shared tooltip */
  var tip = h("div", { cls: "sm-tip", role: "status" }); document.body.appendChild(tip);
  function showTip(node, x, y) {
    tip.textContent = ""; tip.appendChild(node); tip.classList.add("on");
    var w = tip.offsetWidth, ht = tip.offsetHeight, L = Math.min(window.innerWidth - w - 8, Math.max(8, x + 14)), T = y - ht - 14; if (T < 8) T = y + 18;
    tip.style.left = L + "px"; tip.style.top = T + "px";
  }
  function hideTip() { tip.classList.remove("on"); }
  function tipOn(el, make) {
    el.addEventListener("pointermove", function (e) { showTip(make(), e.clientX, e.clientY); });
    el.addEventListener("pointerleave", hideTip);
    el.addEventListener("focus", function () { var r = el.getBoundingClientRect(); showTip(make(), r.left + r.width / 2, r.top); });
    el.addEventListener("blur", hideTip);
  }
  function tipBox(title) { var d = h("div"); d.appendChild(h("div", { cls: "t", text: title })); for (var i = 1; i < arguments.length; i++) d.appendChild(h("div", { text: arguments[i] })); return d; }

  /* a row that opens a detail block under it */
  function openRow(li, btn, fill) {
    btn.setAttribute("aria-expanded", "false");
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true", m = li.querySelector(".sm-more");
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      if (open) { if (m) m.remove(); } else { m = h("div", { cls: "sm-more" }); fill(m); li.appendChild(m); }
    });
  }
  function nameCell(s) { var n = h("span", { cls: "nm", text: s.name }); if (s.ticker) n.appendChild(h("em", { text: s.ticker })); return n; }

  function glance(D) {
    var f = D.f13, top = f.board[0], z = D.z1, hl = 100 * z.hedgeLong / z.total;
    $("g-share").textContent = Math.round(f.share) + "%";
    $("g-share-say").textContent = "of these funds’ top-ten spots are filled by the same " + 20 + " stocks.";
    $("g-share-delta").textContent = f.share.toFixed(1) + "% now, " + pts(f.share, f.prevShare) + " " + qtr(f.prevPeriod) + ".";
    $("g-top").textContent = ""; $("g-top").appendChild(document.createTextNode(String(top.top))); $("g-top").appendChild(h("small", { text: "of " + f.managers + " funds" }));
    $("g-top-say").textContent = "have " + top.name + " among their ten biggest stock positions. It is the most shared stock.";
    $("g-size").textContent = hl.toFixed(1) + "%";
    $("g-size-say").textContent = "of the stock the Federal Reserve counts is held by all U.S. hedge funds together: about $" + z.hedgeLong.toFixed(1) + " trillion of $" + Math.round(z.total) + " trillion. After the stocks they have sold short it is " + (100 * (z.hedgeLong - z.hedgeShort) / z.total).toFixed(1) + "%.";
    var st = $("stamp"); st.textContent = "";
    [["Fund holdings as of ", day(f.period)], ["Latest filing read ", day(f.filedThrough)], ["Futures as of ", day(D.cftc.weeks[D.cftc.weeks.length - 1].date)], ["Ownership as of ", z.period]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  function skyline(D) {
    var f = D.f13, box = $("sky"), fs = f.funds.slice().sort(function (a, b) { return b.pop - a.pop || a.name.localeCompare(b.name); });
    box.textContent = ""; var rws = fs.length > 100 ? 2 : 1; box.style.setProperty("--n", Math.ceil(fs.length / rws)); box.style.setProperty("--n2", Math.ceil(fs.length / rws / 2));
    fs.forEach(function (fd) {
      var n = Math.min(10, fd.positions), b = h("button", { type: "button", "aria-label": fd.name + ": " + fd.pop + " of its top " + n + " are among the 20 most shared stocks" });
      for (var r = 10; r >= 1; r--) b.appendChild(h("span", { cls: r <= fd.pop ? "on" : "", style: r > n ? "visibility:hidden" : "" }));
      tipOn(b, function () { return tipBox(fd.name, fd.pop + " of its top " + n + " positions are among the 20 most shared stocks.", "Largest: " + list(fd.top3) + "."); });
      box.appendChild(b);
    });
    $("sky-cap").textContent = "Each column is one fund and each square is one of its ten largest stock positions (" + f.slots + " squares in all). The " + f.popSlots + " lit squares are positions in the 20 most shared stocks. Funds are sorted from most to least like the crowd. A fund with fewer than ten stock positions has fewer squares.";
    var alone = fs.filter(function (x) { return x.pop === 0; }).length, deep = fs.filter(function (x) { return x.pop >= 5; }).length;
    $("sky-read").textContent = deep + " of the " + f.managers + " funds have at least half of their top ten in the shared 20. " + alone + " have none there at all. In total the funds’ top tens hold " + f.distinctTop + " different stocks.";
  }

  function trend(D) {
    var H = D.history, max = Math.max.apply(null, H.map(function (x) { return x.share; })), top = Math.ceil(max / 10) * 10, box = $("trend"), xs = $("trendx"), tb = $("trend-tbl");
    box.textContent = ""; xs.textContent = ""; tb.textContent = "";
    H.forEach(function (x, i) {
      var last = i === H.length - 1, b = h("button", { type: "button", cls: last ? "now" : "", "aria-label": qtr(x.period) + ": " + x.share + "%" });
      if (last || i === 0) b.appendChild(h("b", { text: x.share.toFixed(0) + "%" }));
      b.appendChild(h("i", { style: "height:" + (100 * x.share / top * 0.86).toFixed(1) + "%" }));
      tipOn(b, function () { return tipBox(qtr(x.period), x.share.toFixed(1) + "% of top-ten spots in the 20 most shared stocks.", x.managers + " funds read. Most shared: " + x.topName + " (" + x.topCount + " funds)."); });
      box.appendChild(b); xs.appendChild(h("span", { text: qtr(x.period, true) }));
      tb.appendChild(h("tr", null, h("td", { text: qtr(x.period) }), h("td", { cls: "n", text: x.share.toFixed(1) + "%" }), h("td", { cls: "n", text: String(x.managers) }), h("td", { text: x.topName + " (" + x.topCount + ")" })));
    });
    var lo = H.reduce(function (a, b) { return b.share < a.share ? b : a; }), hi = H.reduce(function (a, b) { return b.share > a.share ? b : a; });
    $("trend-read").textContent = "Over these " + H.length + " quarters the share has ranged from " + lo.share.toFixed(1) + "% (" + qtr(lo.period) + ") to " + hi.share.toFixed(1) + "% (" + qtr(hi.period) + "). The number of funds counted changes a little from quarter to quarter (" + Math.min.apply(null, H.map(function (x) { return x.managers; })) + " to " + Math.max.apply(null, H.map(function (x) { return x.managers; })) + ").";
  }

  function board(D) {
    var f = D.f13, ul = $("board"), max = f.board[0].top, showAll = false;
    function draw() {
      ul.textContent = "";
      f.board.slice(0, showAll ? f.board.length : 15).forEach(function (s, i) {
        var li = h("li"), btn = h("button", { type: "button", cls: "sm-row" });
        btn.appendChild(h("span", { cls: "rk", text: String(i + 1) })); btn.appendChild(nameCell(s));
        btn.appendChild(h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (100 * s.top / max * 0.86).toFixed(1) + "%" }), h("b", { text: String(s.top) })));
        btn.appendChild(h("span", { cls: "chev", "aria-hidden": "true", text: "›" }));
        btn.setAttribute("aria-label", s.name + ": in the top ten of " + s.top + " funds. Show which ones.");
        openRow(li, btn, function (m) {
          var d = s.top - s.prevTop;
          m.appendChild(h("p", null, h("b", { text: "In the top ten of " + s.top + " funds" }), " (" + (d === 0 ? "the same as" : (d > 0 ? d + " more than" : (-d) + " fewer than")) + " last quarter): " + list(s.who) + "."));
          m.appendChild(h("p", null, "Held in any size by " + s.holders + " of the " + f.managers + " funds, worth " + usd(s.value) + " together. Where it is a top-ten position it averages " + s.avgWeight + "% of that fund’s stocks."));
        });
        li.appendChild(btn); ul.appendChild(li);
      });
      $("board-all").textContent = showAll ? "Show the top 15 only" : "Show all " + f.board.length;
    }
    $("board-all").addEventListener("click", function () { showAll = !showAll; draw(); });
    $("board-cap").textContent = "Bar length is the number of funds, out of " + f.managers + ", that have the stock among their ten largest positions on " + day(f.period) + ". Select a row to see which funds.";
    draw();
  }

  function moves(D) {
    var f = D.f13, max = 1;
    f.bought.concat(f.sold).forEach(function (s) { max = Math.max(max, s.buyers, s.sellers); });
    function fill(id, rows) {
      var ul = $(id); ul.textContent = "";
      rows.slice(0, 10).forEach(function (s) {
        var li = h("li"), btn = h("button", { type: "button", cls: "sm-row" });
        btn.appendChild(nameCell(s));
        btn.appendChild(h("span", { cls: "sm-div" },
          h("span", { cls: "l" }, s.sellers ? h("b", { text: String(s.sellers) }) : null, s.sellers ? h("i", { style: "width:" + (78 * s.sellers / max).toFixed(1) + "%" }) : null),
          h("span", { cls: "r" }, s.buyers ? h("i", { style: "width:" + (78 * s.buyers / max).toFixed(1) + "%" }) : null, s.buyers ? h("b", { text: String(s.buyers) }) : null)));
        btn.appendChild(h("span", { cls: "chev", "aria-hidden": "true", text: "›" }));
        btn.setAttribute("aria-label", s.name + ": " + s.buyers + " funds bought or added, " + s.sellers + " sold or trimmed. Show which ones.");
        openRow(li, btn, function (m) {
          [["Opened a new position", s["new"]], ["Added to a position", s.add], ["Trimmed a position", s.cut], ["Sold out", s.exit]].forEach(function (p) { if (p[1].length) m.appendChild(h("p", null, h("b", { text: p[0] + " (" + p[1].length + "): " }), list(p[1]) + ".")); });
          if (s.fresh) m.appendChild(h("p", { text: "No fund on our list reported this stock the quarter before. It may be newly listed." }));
        });
        li.appendChild(btn); ul.appendChild(li);
      });
    }
    fill("bought", f.bought); fill("sold", f.sold);
    $("moves-cap").textContent = "Change between " + day(f.prevPeriod) + " and " + day(f.period) + ", among the " + f.managersBoth + " funds that reported both quarters. Only positions worth at least 0.5% of a fund’s stocks are counted. Select a row to see which funds."
      + (f.gone && f.gone.length ? " Left out because no fund on the list holds them any more, which usually means a takeover: " + list(f.gone) + "." : "");
  }

  function against(D) {
    var f = D.f13, rows = f.against || [], ul = $("against");
    if (!rows.length) { $("bets").hidden = true; return; }
    var max = rows[0].bettors; ul.textContent = "";
    rows.forEach(function (s, i) {
      var li = h("li"), btn = h("button", { type: "button", cls: "sm-row" });
      btn.appendChild(h("span", { cls: "rk", text: String(i + 1) })); btn.appendChild(nameCell(s));
      btn.appendChild(h("span", { cls: "sm-bar" }, h("i", { style: "background:var(--down);width:" + (100 * s.bettors / max * 0.6).toFixed(1) + "%" }), h("b", { text: String(s.bettors) }), h("small", { text: s.holders + " own it" })));
      btn.appendChild(h("span", { cls: "chev", "aria-hidden": "true", text: "›" }));
      btn.setAttribute("aria-label", s.name + ": " + s.bettors + " funds hold put options covering more than they own. " + s.holders + " funds own shares. Show which ones.");
      openRow(li, btn, function (m) {
        m.appendChild(h("p", null, h("b", { text: "Hold put options covering more than their shares (" + s.bettors + "): " }), list(s.who) + "."));
        m.appendChild(h("p", null, "Their put options cover " + usd(s.value) + " of the stock. " + (s.holders ? s.holders + " of the " + f.managers + " funds own shares of it" + (s.top ? ", and " + s.top + " have it in their top ten." : ".") : "No fund on the list owns shares of it.")));
        if (s.outside != null) m.appendChild(h("p", { text: "About " + Math.round(s.outside) + "% of the company’s shares are held outside the institutions that report to the SEC." }));
      });
      li.appendChild(btn); ul.appendChild(li);
    });
    var V = f.versus || [], vl = $("versus");
    if (!V.length) { $("versus-card").hidden = true; }
    else {
      vl.textContent = "";
      V.forEach(function (s, i) {
        var li = h("li"), btn = h("button", { type: "button", cls: "sm-row" });
        btn.appendChild(h("span", { cls: "rk", text: String(i + 1) })); btn.appendChild(nameCell(s));
        btn.appendChild(h("span", { cls: "sm-bar" }, h("i", { style: "background:var(--c-small);width:" + (s.outside * 0.6).toFixed(1) + "%" }), h("b", { text: Math.round(s.outside) + "%" }), h("small", { text: s.bettors + " funds against" })));
        btn.appendChild(h("span", { cls: "chev", "aria-hidden": "true", text: "›" }));
        btn.setAttribute("aria-label", s.name + ": about " + Math.round(s.outside) + "% held outside institutions, " + s.bettors + " funds betting against. Show which ones.");
        openRow(li, btn, function (m) {
          m.appendChild(h("p", null, h("b", { text: "Betting against it (" + s.bettors + "): " }), list(s.who) + "."));
          m.appendChild(h("p", { text: s.filers.toLocaleString("en-US") + " institutions report holding the other " + Math.round(100 - s.outside) + "%. " + (s.holders ? s.holders + " of our " + f.managers + " funds own shares." : "None of our funds own shares.") }));
        });
        li.appendChild(btn); vl.appendChild(li);
      });
      $("versus-cap").textContent = "Of the " + f.versusPool + " stocks that at least four funds bet against, these are the ones held least by institutions. Bar length is the share of the company held outside the " + (f.instFilers || 0).toLocaleString("en-US") + " institutions that reported holdings for " + day(f.instPeriod) + ": mostly individuals, plus company insiders and firms too small to report. The grey number is how many funds bet against it. An estimate was possible for " + f.versusKnown + " of the " + f.versusPool + ".";
    }
    $("against-cap").textContent = "Bar length is the number of funds, out of " + f.managers + ", whose put options on the stock on " + day(f.period) + " covered more of it than the shares and call options they held. Bets covering less than $1 million of stock are ignored. The grey number is how many funds own the shares. Select a row to see which funds.";
  }

  var OWN = [["Households, held directly", "--c-small", 0], ["Mutual funds and ETFs", "--c-funds", 0], ["Foreign investors", "--c-foreign", 0], ["Pension funds", "--c-pens", 1], ["Hedge funds", "--c-hedge", 0], ["Everyone else", "--c-rest", 0, "Everyone else, with insurers"]];
  function own(D) {
    var z = D.z1, g = {}, bar = $("own"), key = $("ownkey");
    z.groups.forEach(function (x) { g[x.name] = { value: x.value, pct: x.pct }; });
    g["Everyone else"] = { value: g["Everyone else"].value + g["Insurance companies"].value, pct: Math.round((g["Everyone else"].pct + g["Insurance companies"].pct) * 10) / 10 };
    bar.textContent = ""; key.textContent = "";
    OWN.forEach(function (o) {
      var x = g[o[0]], b = h("button", { type: "button", cls: o[2] ? "dk" : "", style: "flex:" + x.pct + " 0 0;background:var(" + o[1] + ")", "aria-label": o[0] + ": " + x.pct + "%, $" + x.value.toFixed(1) + " trillion" });
      if (x.pct >= 7) b.textContent = Math.round(x.pct) + "%";
      tipOn(b, function () { return tipBox(o[0], x.pct + "% of the total, $" + x.value.toFixed(1) + " trillion."); });
      bar.appendChild(b);
      key.appendChild(h("li", null, h("i", { style: "background:var(" + o[1] + ")" }), h("span", { text: o[3] || o[0] }), h("span", { cls: "v" }, h("b", { text: x.pct.toFixed(1) + "%" }), "  $" + x.value.toFixed(1) + "T")));
    });
    var hh = g["Households, held directly"], pub = z.total - z.closelyHeld, hhPub = hh.value - z.closelyHeld;
    $("own-cap").textContent = "All the corporate stock the Federal Reserve counts, $" + z.total.toFixed(0) + " trillion at the end of " + z.period + ", split by who holds it. That is the shares of U.S. companies plus foreign shares owned by Americans.";
    $("own-read").textContent = "The household slice includes about $" + z.closelyHeld.toFixed(1) + " trillion of shares in private companies, and the holdings of nonprofit groups. Leave the private companies out and households directly hold roughly " + Math.round(100 * hhPub / pub) + "% of the rest. Much of the mutual fund, ETF and pension money also belongs to households in the end.";
    var m = Math.max(z.hedgeLong, z.hedgeShort), ls = $("ls"); ls.textContent = "";
    [["Stocks they own", z.hedgeLong, ""], ["Stocks sold short (bets on a fall)", z.hedgeShort, "sh"]].forEach(function (p) {
      ls.appendChild(h("div", { cls: p[2] }, h("span", { text: p[0] }), h("span", { cls: "sm-bar" }, h("i", { style: "width:" + (82 * p[1] / m).toFixed(1) + "%" }), h("b", { text: "$" + p[1].toFixed(2) + " trillion" }))));
    });
    $("ls-read").textContent = "U.S. hedge funds hold $" + z.hedgeLong.toFixed(2) + " trillion of stock and have sold $" + z.hedgeShort.toFixed(2) + " trillion short, a net $" + (z.hedgeLong - z.hedgeShort).toFixed(2) + " trillion. The bar above uses the net figure, as the Federal Reserve does.";
  }

  var SER = [["hedge", "Hedge funds", "--c-hedge"], ["managers", "Asset managers", "--c-funds"], ["small", "Small traders", "--c-small"]];
  function futures(D) {
    var W = D.cftc.weeks, box = $("fut"), NS = "http://www.w3.org/2000/svg";
    function s(tag, a) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 260 : 320, mL = 40, mR = small ? 14 : 150, mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var lo = 0, hi = 0; W.forEach(function (x) { SER.forEach(function (q) { lo = Math.min(lo, x[q[0]]); hi = Math.max(hi, x[q[0]]); }); });
      lo = Math.floor(lo / 10) * 10; hi = Math.ceil(hi / 10) * 10;
      var X = function (i) { return mL + pw * i / (W.length - 1); }, Y = function (v) { return mT + ph * (hi - v) / (hi - lo); };
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Net position in S&P 500 futures by trader group, weekly. The table below has the numbers." }); box.appendChild(svg);
      for (var v = lo; v <= hi; v += 10) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === 0 ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%"; svg.appendChild(t); }
      var seen = {}; W.forEach(function (x, i) { var y = x.date.slice(0, 4); if (!seen[y] && i > 0 && x.date.slice(5, 7) === "01") { seen[y] = 1; var t = s("text", { x: X(i), y: ht - 6, "text-anchor": "middle" }); t.textContent = y; svg.appendChild(t); svg.appendChild(s("line", { x1: X(i), x2: X(i), y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); } });
      var last = W[W.length - 1], ends = SER.map(function (q) { return { q: q, y: Y(last[q[0]]) }; }).sort(function (a, b) { return a.y - b.y; });
      for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 17) ends[k].y = ends[k - 1].y + 17;
      SER.forEach(function (q) {
        var d = W.map(function (x, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(x[q[0]]).toFixed(1); }).join("");
        svg.appendChild(s("path", { d: d, "class": "ln", style: "stroke:var(" + q[2] + ")" }));
        svg.appendChild(s("circle", { cx: X(W.length - 1), cy: Y(last[q[0]]), r: 4.5, "class": "dot", style: "fill:var(" + q[2] + ")" }));
      });
      if (!small) ends.forEach(function (e) { var t = s("text", { x: mL + pw + 12, y: e.y + 4, "class": "end" }); t.textContent = e.q[1] + " " + signed(last[e.q[0]]); svg.appendChild(t); });
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), i = Math.round((e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * (W.length - 1)); i = Math.max(0, Math.min(W.length - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        var d = h("div"); d.appendChild(h("div", { cls: "t", text: "Week of " + day(W[i].date) }));
        SER.forEach(function (q) { d.appendChild(h("div", { cls: "r" }, h("i", { style: "background:var(" + q[2] + ")" }), q[1], h("b", { text: signed(W[i][q[0]]) }))); });
        showTip(d, e.clientX, r.top + mT * r.height / ht + 40);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); hideTip(); });
    }
    draw(); if (window.ResizeObserver) { var lastW = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; draw(); } }).observe(box); }
    var L = W[W.length - 1], word = function (v) { return v > 0 ? "net long by " + v.toFixed(1) + "%" : v < 0 ? "net short by " + Math.abs(v).toFixed(1) + "%" : "flat"; };
    $("fut-read").textContent = "In the week of " + day(L.date) + ", hedge funds were " + word(L.hedge) + " of all open contracts, small traders were " + word(L.small) + ", and asset managers were " + word(L.managers) + ".";
    var key = $("fut-key"); key.textContent = ""; SER.forEach(function (q) { key.appendChild(h("li", null, h("i", { cls: "ln", style: "background:var(" + q[2] + ")" }), q[1] + " " + signed(L[q[0]]))); });
    var tb = $("fut-tbl"); tb.textContent = ""; W.slice(-12).reverse().forEach(function (x) { tb.appendChild(h("tr", null, h("td", { text: day(x.date) }), h("td", { cls: "n", text: signed(x.hedge) }), h("td", { cls: "n", text: signed(x.managers) }), h("td", { cls: "n", text: signed(x.small) }))); });
  }

  function funds(D) {
    var f = D.f13, tb = $("funds-tbl"); tb.textContent = "";
    f.funds.slice().sort(function (a, b) { return b.value - a.value; }).forEach(function (x) {
      tb.appendChild(h("tr", null, h("td", { text: x.name }), h("td", { cls: "n", text: usd(x.value).replace(" trillion", "T").replace(" billion", "B").replace(" million", "M") }), h("td", { cls: "n", text: x.positions.toLocaleString("en-US") }), h("td", { cls: "n", text: x.top10pct.toFixed(0) + "%" }), h("td", { cls: "n", text: x.pop + " of " + Math.min(10, x.positions) }), h("td", { text: list(x.top3) })));
    });
    $("funds-sum").textContent = "See all " + f.managers + " funds and what each one holds most";
    $("funds-miss").textContent = f.missing.length ? f.missing.length + " more on our list reported fewer than three stock positions this quarter, so they are not counted: " + list(f.missing) + "." : "";
    $("n-funds").textContent = String(f.managers);
  }

  fetch("../data/smart-money.json", { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (D) {
    [glance, skyline, trend, board, moves, against, own, futures, funds].forEach(function (fn) { fn(D); });
    $("load").hidden = true; $("live").hidden = false; document.body.classList.add("sm-ready");
    futures(D);   // the chart needs its real width, known only once the page is shown
  }).catch(function (e) {
    var L = $("load"); L.textContent = "The numbers could not be loaded just now. Please reload the page in a minute."; if (window.console) console.error(e);
  });
})();
