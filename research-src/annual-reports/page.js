/* annual-reports page: reads ../data/annual-reports.json, and ../data/annual-reports/<TICKER>.json when a company is
   opened. Uses MM from tools-shared/kit.js. Text from data goes in with textContent only. */
(function () {
  "use strict";
  var $ = MM.$, h = MM.h;
  var C = { a: "var(--c-funds)", up: "var(--c-bar)" };
  var D, OK, CMP, RK, BY = {}, current = null;

  function median(v) { var s = v.slice().sort(function (a, b) { return a - b; }), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; }
  function plural(n, one, many) { return MM.num(n, 0) + " " + (n === 1 ? one : (many || one + "s")); }
  function growth(r) { return r.w[1] ? 100 * (r.w[0] / r.w[1] - 1) : 0; }
  function cut(t, n) { n = n || 240; if (t.length <= n) return t; var x = t.slice(0, n); return x.slice(0, x.lastIndexOf(" ")).replace(/[,;:.]$/, "") + "…"; }
  function byName(a, b) { return a.n.localeCompare(b.n); }
  function link(r, text) { return h("a", { href: r.url, target: "_blank", rel: "noopener", text: text }); }
  /* the held-out check: of the headings the program kept as new, how many were an older risk reworded or moved */
  function oneIn() { var c = D.checked, bad = c.kept - c.right; return bad > 0 ? Math.floor(c.kept / bad) : 0; }
  function caution() { var n = oneIn(); return "A program sorted these. " + (n ? "About 1 in " + n + " turns out to be an older risk reworded, split out or moved" : "Some may turn out to be older risks reworded or moved") + "; the link opens the filing."; }

  function prep(data) {
    D = data; OK = D.companies.filter(function (r) { return !r.fail; });
    CMP = OK.filter(function (r) { return !r.flag && !r.coarse; });
    RK = CMP.filter(function (r) { return r.rk; });
    D.companies.forEach(function (r) { BY[r.s] = r; });
  }

  function glance() {
    var withAdd = CMP.filter(function (r) { return r.a > 0; }).length;
    $("g-add").textContent = MM.num(withAdd, 0);
    $("g-add").appendChild(h("small", { text: "of " + MM.num(CMP.length, 0) }));
    $("g-add-say").textContent = "companies compared have at least one risk our program could not find in last year’s report.";
    var t = D.themes[0];
    $("g-theme-lab").textContent = "Top theme: " + t.label;
    $("g-theme").textContent = MM.num(t.added.length, 0);
    $("g-theme-say").textContent = "companies have such a new risk whose heading mentions " + t.label.toLowerCase() + ".";
    var m0 = median(OK.map(function (r) { return r.w[0]; })), m1 = median(OK.map(function (r) { return r.w[1]; }));
    $("g-len").textContent = MM.num(Math.round(m0 / 100) * 100, 0);
    $("g-len").appendChild(h("small", { text: "words" }));
    $("g-len-say").textContent = "is the median length of a company’s risk section this year, against " + MM.num(Math.round(m1 / 100) * 100, 0) + " in its report a year earlier.";
    $("caution").textContent = caution();
    var c = D.checked;
    $("m-check").textContent = "How often it is right: we tested the program on " + c.companies.length + " companies it had not been tuned on (" + c.companies.join(", ") + "). Before running it, we read both filings of each and marked every candidate heading as truly new or not. Of the " + c.kept + " headings the program kept as new, " + c.right + " were truly new (" + MM.pct(100 * c.right / c.kept, 0) + "); the other " + (c.kept - c.right) + " were an older risk reworded, or an introduction. It found " + c.right + " of the " + c.truly_new + " truly new risks and missed the rest: it misses real new risks more often than it lists wrong ones. Two of the ten (ARE, DECK) are now flagged and left out of the counts. An independent check on 16 other companies found 79 of 81 listed new risks truly new.";
    var cv = D.cover, el = $("cover"); el.textContent = "";
    el.appendChild(document.createTextNode("This page reads "));
    el.appendChild(h("b", { text: MM.num(cv.read, 0) + " of " + MM.num(cv.listed, 0) }));
    el.appendChild(document.createTextNode(" S&P 500 companies (a company with two classes of shares counts once) and compares " + MM.num(cv.compared, 0) + " of them. " +
      (cv.coarse ? plural(cv.coarse, "company has", "companies have") + " too few risk headings to compare. " : "") +
      (cv.flagged ? plural(cv.flagged, "company’s list", "companies’ lists") + " could not be read reliably. Both are listed under Question 2 and left out of every count. " : "") +
      (cv.failed ? plural(cv.failed, "report") + " could not be read and " + (cv.failed === 1 ? "is" : "are") + " listed under Method. " : "") +
      (cv.waiting ? MM.num(cv.waiting, 0) + " more are waiting to be read and will be added as the page updates." : "")));
    var last = OK.reduce(function (a, r) { return r.f > a ? r.f : a; }, "");
    var st = $("stamp"); st.textContent = "";
    [["Newest report filed ", MM.day(last)], ["Checked for new reports ", MM.day(D.generated_at.slice(0, 10))], ["Companies compared ", MM.num(cv.compared, 0)]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
  }

  /* ---- Q1: themes in new headings ---- */
  function companyList(items) {
    var ul = h("ul", { cls: "ar-list" });
    items.forEach(function (x) {
      var r = BY[x[0]], li = h("li"), who = h("span", { cls: "who" });
      who.appendChild(r ? link(r, r.n) : document.createTextNode(x[0]));
      who.appendChild(h("em", { text: x[0] }));
      li.appendChild(who); li.appendChild(h("q", { text: x[1] }));
      ul.appendChild(li);
    });
    return ul;
  }
  function themes() {
    var T = D.themes.filter(function (t) { return t.added.length; }), box = $("th"), open = null, max = Math.max.apply(null, T.map(function (t) { return t.added.length; })) || 1;
    box.textContent = "";
    T.forEach(function (t) {
      var b = h("button", { type: "button", cls: "ar-th", "aria-expanded": "false" });
      var nm = h("span", { cls: "nm" }, h("span", { cls: "chev", "aria-hidden": "true", text: "▸" }), t.label);
      var pair = h("span", { cls: "ar-pair" });
      pair.appendChild(h("span", null, h("i", { style: "width:" + (100 * t.added.length / max * 0.8).toFixed(1) + "%;background:" + C.a }), h("b", { text: String(t.added.length) }), h("small", { text: "companies" })));
      nm.appendChild(h("span", { cls: "ar-more", text: "See the companies ›" }));
      b.appendChild(nm); b.appendChild(pair);
      b.setAttribute("aria-label", t.label + ": " + t.added.length + " companies have a new risk on it. Open the list.");
      b.addEventListener("click", function () {
        var was = open === t.id; open = was ? null : t.id;
        Array.prototype.forEach.call(box.children, function (x) { x.setAttribute("aria-expanded", "false"); });
        var o = $("th-open"); o.textContent = "";
        if (was) { o.hidden = true; return; }
        b.setAttribute("aria-expanded", "true"); o.hidden = false;
        o.appendChild(h("h4", { text: t.label + ": " + plural(t.added.length, "company", "companies") }));
        o.appendChild(h("p", { cls: "cap", text: "Each company’s first new heading on the theme, in its own words. The company name links to the filing. " + caution() }));
        if (t.added.length) o.appendChild(companyList(t.added)); else o.appendChild(h("p", { cls: "cap", text: "None this year." }));
      });
      box.appendChild(b);
    });
    $("th-cap").textContent = "Out of " + MM.num(CMP.length, 0) + " companies compared. A company counts once per theme, however many new risks it wrote on it. Choose a theme to see the companies and their headings. A theme counts here only when the company had no heading on it last year, so long-standing themes such as cyber attacks and climate do not appear.";
    var t0 = T[0], t1 = T[1];
    $("th-read").textContent = "The theme found most often in new risks is " + t0.label.toLowerCase() + ", at " + plural(t0.added.length, "company", "companies") + ", then " + t1.label.toLowerCase() + ", at " + MM.num(t1.added.length, 0) + ".";
    var tb = $("th-tbl"); tb.textContent = "";
    T.forEach(function (t) { tb.appendChild(h("tr", null, h("td", { text: t.label }), h("td", { cls: "n", text: String(t.added.length) }), h("td", { text: t.terms.join(", ") }))); });
    var wb = $("wd-tbl"); wb.textContent = "";
    D.words.forEach(function (w) { wb.appendChild(h("tr", null, h("td", { text: w[0] }), h("td", { cls: "n", text: String(w[1]) }))); });
  }

  /* ---- Q2: most new risks ---- */
  function change() {
    var most = RK.filter(function (r) { return r.a > 0; }).sort(function (a, b) { return b.a - a.a || byName(a, b); }), list = $("ch"), all = false;
    var max = most.length ? most[0].a : 1;
    function draw() {
      var rows = most.slice(0, all ? most.length : 15); list.textContent = "";
      rows.forEach(function (r, i) {
        var rank = most.filter(function (x) { return x.a > r.a; }).length + 1;
        var li = h("li"), row = h("button", { type: "button", cls: "sm-row", "aria-label": r.n + ": " + plural(r.a, "new risk") + ". Open its risks." });
        row.appendChild(h("span", { cls: "rk", text: String(rank) }));
        var nm = h("span", { cls: "nm", text: r.n }); nm.appendChild(h("em", { text: r.s })); row.appendChild(nm);
        var bar = h("span", { cls: "sm-bar" });
        bar.appendChild(h("span", { cls: "ar-stack", style: "width:" + (80 * r.a / max).toFixed(1) + "%" }, h("span", { style: "flex:1 1 0;background:" + C.a })));
        bar.appendChild(h("b", { text: String(r.a) })); row.appendChild(bar);
        MM.tipOn(row, function () { return MM.tipBox(r.n + " (" + r.s + ")", plural(r.a, "new risk") + " in a list of " + MM.num(r.k[0], 0) + " (" + MM.num(r.k[1], 0) + " last year)."); });
        row.addEventListener("click", function () { show(r.s); $("find").scrollIntoView({ behavior: "smooth", block: "start" }); });
        li.appendChild(row); list.appendChild(li);
      });
      var extra = CMP.filter(function (r) { return r.a > 0 && !r.rk; }).length;
      $("ch-all").textContent = (all ? "Show the first 15" : "Show all " + most.length) + (extra ? " (" + extra + " more with fewer than 15 headings are not ranked)" : "");
      $("ch-all").hidden = most.length <= 15;
    }
    $("ch-all").addEventListener("click", function () { all = !all; draw(); });
    draw();
    var none = CMP.filter(function (r) { return r.a === 0; }).length, top = most[0];
    $("ch-cap").textContent = "Count of risks our program could not find in last year’s report. Only companies with at least 15 risks in both years, read cleanly, are ranked (" + MM.num(RK.length, 0) + "). Point at a row for the list sizes; choose it to read the headings.";
    $("ch-read").textContent = (top ? top.n + " has the most, with " + plural(top.a, "new risk") + ". " : "") + plural(none, "company", "companies") + " compared (" + MM.pct(100 * none / CMP.length, 0) + ") have none our program could find.";
    $("ch-note").textContent = "A long list of new risks often follows a merger, a spin-off or a new line of business, so read it as a prompt to look, not as a warning.";
    /* companies left out of the counts */
    var OUT = OK.filter(function (r) { return r.flag || r.coarse; }).sort(byName), rb = $("reorg"); rb.textContent = "";
    $("reorg-cap").textContent = OUT.length ? "These companies are left out of every count on this page. Some write only a handful of long headings, too few to compare; others rewrote their whole list or print headings broken across lines, so the program cannot read them reliably. Choose one for the reason and a link to its filing." : "Every company read could be compared.";
    OUT.forEach(function (r) { var b = h("button", { type: "button", text: r.n + " (" + r.s + ")" }); b.addEventListener("click", function () { show(r.s); $("find").scrollIntoView({ behavior: "smooth", block: "start" }); }); rb.appendChild(h("li", null, b)); });
    /* by sector */
    var sec = {}; CMP.forEach(function (r) { if (!r.sec) return; var x = sec[r.sec] || (sec[r.sec] = { n: 0, any: 0, a: 0 }); x.n++; x.any += r.a > 0 ? 1 : 0; x.a += r.a; });
    var S = Object.keys(sec).map(function (k) { var x = sec[k]; return [k, 100 * x.any / x.n, x]; }).sort(function (a, b) { return b[1] - a[1]; }), sb = $("sec"), tb = $("sec-tbl");
    sb.textContent = ""; tb.textContent = "";
    S.forEach(function (x) {
      sb.appendChild(h("div", null, h("span", { text: x[0] }), h("span", { cls: "ar-pair" }, h("span", null, h("i", { style: "width:" + (0.8 * x[1]).toFixed(1) + "%;background:" + C.a }), h("b", { text: MM.pct(x[1], 0) }), h("small", { text: "of " + x[2].n })))));
      tb.appendChild(h("tr", null, h("td", { text: x[0] }), h("td", { cls: "n", text: String(x[2].n) }), h("td", { cls: "n", text: MM.num(x[2].a / x[2].n, 1) }), h("td", { cls: "n", text: MM.pct(x[1], 0) })));
    });
    var hi = S[0], lo = S[S.length - 1];
    $("sec-read").textContent = "In " + hi[0] + ", " + MM.pct(hi[1], 0) + " of companies compared have at least one new risk; in " + lo[0] + ", " + MM.pct(lo[1], 0) + ". Sectors with only a few companies can move a lot from one update to the next.";
  }

  /* ---- Q3: one company ---- */
  var cache = {};
  function show(sym) {
    var r = BY[sym], box = $("co"); if (!r) return;
    current = sym;
    Array.prototype.forEach.call($("hits").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-s") === sym ? "true" : "false"); });
    box.textContent = "";
    box.appendChild(h("p", { cls: "sm-lab", text: [r.s, r.sec].filter(Boolean).join(" · ") }));
    box.appendChild(h("h3", { text: r.n }));
    if (r.fail) {
      box.appendChild(h("p", { cls: "meta", text: "We could not compare this company’s risk lists. " + r.fail + "." }));
      if (r.url) box.appendChild(h("p", { cls: "meta" }, link(r, "Read its latest annual report on sec.gov ›")));
      return;
    }
    var meta = h("p", { cls: "meta", text: "Annual report for the year ended " + MM.day(r.p[0]) + ", filed " + MM.day(r.f) + ", set against the one for the year ended " + MM.day(r.p[1]) + ". " + plural(r.k[0], "risk") + " this year, " + MM.num(r.k[1], 0) + " last year. Risk section: " + MM.num(r.w[0], 0) + " words, " + MM.num(r.w[1], 0) + " last year. " });
    meta.appendChild(link(r, "Read the filing on sec.gov ›"));
    box.appendChild(meta);
    if (r.flag) { box.appendChild(h("p", { cls: "meta ar-warn", text: r.flag + ". It is left out of every count on this page, and we do not list its headings. The filing link above opens the full text." })); return; }
    if (r.coarse) { box.appendChild(h("p", { cls: "meta ar-warn", text: "Too few headings to compare: this company groups its risks under a handful of long headings (" + MM.num(Math.min(r.k[0], r.k[1]), 0) + " in one of the two years), so a new risk is usually a new paragraph inside one of them. It is left out of every count on this page." })); return; }
    var counts = h("ul", { cls: "counts" });
    counts.appendChild(h("li", null, h("i", { style: "background:" + C.a }), "New this year", h("b", { text: String(r.a) })));
    box.appendChild(counts);
    var body = h("div", null, h("p", { cls: "none", text: "Reading the headings…" })); box.appendChild(body);
    function fill(x) {
      if (current !== sym) return;
      body.textContent = "";
      body.appendChild(h("h4", null, h("i", { style: "background:" + C.a }), "Risks our program could not find in last year’s report"));
      body.appendChild(h("p", { cls: "cap", text: caution() }));
      if (!x.added.length) body.appendChild(h("p", { cls: "none", text: "None found." }));
      else { var ul = h("ul", { cls: "ar-list" }); x.added.forEach(function (t) { ul.appendChild(h("li", null, h("q", { text: cut(t) }))); }); body.appendChild(ul); }
      [[x.dropped, "Not found this year (often reworded or merged into another risk)"], [x.rewritten, "Same subject, reworded or moved"]].forEach(function (p) {
        if (!p[0].length) return;
        var d = h("details", { cls: "sm-d" }, h("summary", { text: p[1] + ": " + p[0].length })), ul = h("ul", { cls: "ar-list" });
        p[0].forEach(function (t) { ul.appendChild(h("li", null, h("q", { text: cut(t) }))); });
        d.appendChild(ul); body.appendChild(d);
      });
      body.appendChild(h("p", { cls: "cap", style: "margin-top:16px", text: "Headings are quoted from the company’s filings. A new risk is the company’s own caution, written broadly because the law asks for it. It is not a prediction and not news that something has happened." }));
    }
    if (cache[sym]) fill(cache[sym]);
    else fetch("../data/annual-reports/" + encodeURIComponent(sym) + ".json", { cache: "no-store" }).then(function (q) { if (!q.ok) throw new Error(q.status); return q.json(); })
      .then(function (x) { cache[sym] = x; fill(x); })
      .catch(function () { body.textContent = ""; body.appendChild(h("p", { cls: "none", text: "The headings could not be loaded just now. Please try again in a minute." })); });
  }
  function find() {
    var all = D.companies.slice(), m = [];
    function hits(q) {
      var ul = $("hits"); ul.textContent = "";
      if (!q) { m = []; return; }
      m = all.filter(function (r) { return r.s.toLowerCase() === q || r.s.toLowerCase().indexOf(q) === 0 || r.n.toLowerCase().indexOf(q) >= 0; })
        .sort(function (a, b) { return (b.s.toLowerCase() === q) - (a.s.toLowerCase() === q) || (b.n.toLowerCase().indexOf(q) === 0) - (a.n.toLowerCase().indexOf(q) === 0) || byName(a, b); }).slice(0, 12);
      if (!m.length) {   // nothing matches: clear the card so it does not look like an answer
        current = null; $("co").textContent = "";
        ul.appendChild(h("li", { cls: "none", text: "No S&P 500 company matches “" + q + "”. Try a shorter name or the ticker symbol." })); return;
      }
      m.forEach(function (r) { var b = h("button", { type: "button", "data-s": r.s, "aria-pressed": r.s === current ? "true" : "false", text: r.n + " (" + r.s + ")" }); b.addEventListener("click", function () { show(r.s); }); ul.appendChild(h("li", null, b)); });
      var exact = m.filter(function (r) { return r.n.toLowerCase() === q; })[0];
      if (exact) show(exact.s);
    }
    $("q").addEventListener("input", function (e) { hits(e.target.value.trim().toLowerCase()); });
    $("q").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); if (m.length) show(m[0].s); } });
    var start = RK.filter(function (r) { return r.a > 0; })[0] || OK[0];
    show(start.s);
  }

  /* ---- Q4: length ---- */
  function length() {
    var R = OK.filter(function (r) { return r.w[1] > 0; }), G = R.map(growth), lo = -30, hi = 30, step = 5, bins = [];
    for (var x = lo; x < hi; x += step) bins.push({ a: x, b: x + step, n: 0 });
    var under = { a: -Infinity, b: lo, n: 0 }, over = { a: hi, b: Infinity, n: 0 };
    G.forEach(function (g) { if (g < lo) under.n++; else if (g >= hi) over.n++; else bins[Math.floor((g - lo) / step)].n++; });
    bins = [under].concat(bins, [over]);
    var box = $("hist");
    function draw() {
      var w = Math.max(300, box.clientWidth), ht = w < 560 ? 220 : 260, mL = 34, mB = 40, mT = 10, pw = w - mL - 6, ph = ht - mT - mB, n = bins.length, bw = pw / n, top = Math.max.apply(null, bins.map(function (b) { return b.n; })) || 1, TK = MM.ticks(0, top, 4); if (TK[TK.length - 1] < top) TK.push(TK[TK.length - 1] + (TK[1] - TK[0])); top = TK[TK.length - 1];
      box.textContent = "";
      var svg = MM.s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "How many companies’ risk sections grew or shrank, and by how much. The table below lists every company." });
      TK.forEach(function (v) { var y = mT + ph - ph * v / top; svg.appendChild(MM.s("line", { x1: mL, x2: mL + pw, y1: y, y2: y, "class": "grid", style: "stroke:var(--line)" })); var t = MM.s("text", { x: mL - 6, y: y + 4, "text-anchor": "end" }); t.textContent = String(v); svg.appendChild(t); });
      bins.forEach(function (b, i) {
        var bh = ph * b.n / top, rc = MM.s("rect", { x: mL + i * bw + 2, y: mT + ph - bh, width: Math.max(1, bw - 4), height: Math.max(0, bh), rx: 3, "class": "b" + (b.a >= 0 ? " up" : "") });
        var lab = b.a === -Infinity ? "Shrank more than " + (-lo) + "%" : b.b === Infinity ? "Grew more than " + hi + "%" : b.a >= 0 ? "Grew " + b.a + "% to " + b.b + "%" : "Shrank " + (-b.b) + "% to " + (-b.a) + "%";
        rc.addEventListener("pointermove", function (e) { MM.showTip(MM.tipBox(lab, plural(b.n, "company", "companies") + "."), e.clientX, e.clientY); });
        rc.addEventListener("pointerleave", MM.hideTip);
        svg.appendChild(rc);
        if (i === 0 || i === n - 1 || (b.a % 10 === 0 && b.a !== lo && w >= 560) || b.a === 0) {
          var tx = i === 0 ? "<−" + (-lo) + "%" : i === n - 1 ? ">+" + hi + "%" : (b.a > 0 ? "+" : b.a < 0 ? "−" : "") + Math.abs(b.a) + "%";
          var t = MM.s("text", { x: i === 0 || i === n - 1 ? mL + i * bw + bw / 2 : mL + i * bw, y: ht - 22, "text-anchor": "middle" }); t.textContent = tx; svg.appendChild(t);
        }
      });
      var t1 = MM.s("text", { x: mL, y: ht - 4, "text-anchor": "start" }); t1.textContent = "‹ Shorter than last year"; svg.appendChild(t1);
      var t2 = MM.s("text", { x: mL + pw, y: ht - 4, "text-anchor": "end" }); t2.textContent = "Longer than last year ›"; svg.appendChild(t2);
      box.appendChild(svg);
    }
    draw();
    if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box); }
    var grew = G.filter(function (g) { return g > 0.5; }).length, shrank = G.filter(function (g) { return g < -0.5; }).length;
    var sum0 = R.reduce(function (a, r) { return a + r.w[0]; }, 0), sum1 = R.reduce(function (a, r) { return a + r.w[1]; }, 0);
    $("ln-cap").textContent = "Number of companies, by the change in the word count of their risk section from one annual report to the next. " + MM.num(R.length, 0) + " companies.";
    var longest = R.reduce(function (a, r) { return r.w[0] > a.w[0] ? r : a; });
    $("ln-read").textContent = MM.num(grew, 0) + " companies’ sections got longer and " + MM.num(shrank, 0) + " got shorter. Added together they went from " + MM.num(sum1 / 1e6, 2) + " million words to " + MM.num(sum0 / 1e6, 2) + " million (" + MM.signed(100 * (sum0 / sum1 - 1), 1) + "). The median change was " + MM.signed(median(G), 1) + ". The longest section is " + longest.n + "’s, at " + MM.num(longest.w[0], 0) + " words.";
    var tb = $("ln-tbl"); tb.textContent = "";
    R.slice().sort(function (a, b) { return b.w[0] - a.w[0]; }).forEach(function (r) { tb.appendChild(h("tr", null, h("td", { text: r.n }), h("td", { cls: "n", text: MM.num(r.w[0], 0) }), h("td", { cls: "n", text: MM.num(r.w[1], 0) }), h("td", { cls: "n", text: MM.signed(growth(r), 0) }), h("td", { cls: "n", text: String(r.k[0]) }))); });
  }

  function fails() {
    var F = D.companies.filter(function (r) { return r.fail; }), tb = $("fail-tbl"); tb.textContent = "";
    $("fail-sum").textContent = "See the " + plural(F.length, "company", "companies") + " we could not read";
    F.forEach(function (r) { var td = h("td"); td.appendChild(r.url ? link(r, r.n) : document.createTextNode(r.n)); tb.appendChild(h("tr", null, td, h("td", { text: r.fail }))); });
  }

  MM.load("../data/annual-reports.json", [prep, glance, themes, change, find, length, fails]);
})();
