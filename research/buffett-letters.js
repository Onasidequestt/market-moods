/* Market Moods research: behaviour for the Buffett Letters page.
   The page is complete without this file (all text, sources and default results are in the HTML).
   This adds selection, search, filters, the calculators and the reading-progress bar. No network calls. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var Lab = window.BuffettLab, Ch = window.BuffettCharts;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---- reading progress + current section in the rail ---- */
  var bar = $("#bar"), queued = false, rail = $$("nav.rail a"), secs = rail.map(function (a) { return $(a.getAttribute("href")); });
  function onScroll() {
    queued = false;
    var max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, scrollY / max) : 0) + ")";
    var cur = 0;
    secs.forEach(function (s, i) { if (s && s.getBoundingClientRect().top <= 120) cur = i; });
    rail.forEach(function (a, i) {
      if (i === cur) { if (a.getAttribute("aria-current") !== "true") { a.setAttribute("aria-current", "true"); var ol = a.closest("ol"); ol.scrollLeft = Math.max(0, a.offsetLeft - ol.clientWidth / 2 + a.offsetWidth / 2); } }
      else a.removeAttribute("aria-current");
    });
  }
  addEventListener("scroll", function () { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener("resize", onScroll); onScroll();

  /* ---- atlas: select a theme ---- */
  var graph = $("#graph"), panelBody = $("#panelBody"), panel = $("#panel"), cards = $$("details.th"), selected = null;
  var EMPTY = panelBody.innerHTML;
  function wide() { return matchMedia("(min-width: 901px)").matches; }
  function select(id, opts) {
    opts = opts || {};
    var card = id && document.getElementById("th-" + id);
    if (!card) id = null;
    selected = id;
    $$("a.node", graph).forEach(function (n) { if (n.dataset.theme === id) n.setAttribute("aria-current", "true"); else n.removeAttribute("aria-current"); n.classList.remove("on"); });
    $$(".edge", graph).forEach(function (e) {
      var on = id && (e.dataset.from === id || e.dataset.to === id);
      e.classList.toggle("on", !!on);
      if (on) { var other = e.dataset.from === id ? e.dataset.to : e.dataset.from; var n = $('a.node[data-theme="' + other + '"]', graph); if (n) n.classList.add("on"); }
    });
    graph.classList.toggle("has-sel", !!id);
    cards.forEach(function (c) { c.classList.toggle("sel", c.dataset.theme === id); });
    if (id) {
      var body = $(".thBody", card);
      panelBody.innerHTML = '<h3>' + $("summary", card).innerHTML.replace(/<small>.*?<\/small>/, "") + "</h3>" + body.outerHTML;
      panelBody.firstChild.insertAdjacentHTML("beforebegin", '<p class="count" style="margin:8px 0 0">' + card.dataset.theme + " · " + card.closest(".domain").querySelector("h3 span").textContent + "</p>");
      panel.scrollTop = 0;
      if (!wide() || opts.open) card.open = true;
    } else panelBody.innerHTML = EMPTY;
    if (!opts.silent) {
      var u = new URL(location.href);
      if (id) u.searchParams.set("theme", id); else u.searchParams.delete("theme");
      if (opts.hash !== undefined) u.hash = opts.hash;
      history.replaceState(null, "", u);
    }
    if (opts.focus && id) {
      if (wide()) { $("#atlas").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); panel.focus({ preventScroll: true }); }
      else { card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); $("summary", card).focus({ preventScroll: true }); }
    }
  }
  /* any link or node carrying data-theme selects that theme */
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest ? ev.target.closest("a[data-theme]") : null;
    if (!a) return;
    ev.preventDefault();
    var inGraph = !!a.closest("#graph");
    select(a.dataset.theme, { focus: !inGraph || ev.detail === 0, hash: "atlas" });
  });
  $$("a.node", graph).forEach(function (n) { n.addEventListener("keydown", function (ev) { if (ev.key === " ") { ev.preventDefault(); select(n.dataset.theme, { focus: true, hash: "atlas" }); } }); });
  cards.forEach(function (c) { c.addEventListener("toggle", function () { if (c.open && selected !== c.dataset.theme) select(c.dataset.theme); }); });

  /* ---- atlas: search across themes, subthemes, mechanisms and years ---- */
  var q = $("#q"), qCount = $("#qCount"), qTl = $("#qTimeline");
  var index = cards.map(function (c) { return { id: c.dataset.theme, card: c, text: c.textContent.toLowerCase() }; });
  var entries = $$(".entry").map(function (e) { return { el: e, era: e.closest(".era"), text: e.textContent.toLowerCase(), years: $(".yr", e).textContent, label: $("h4", e).textContent }; });
  function yearIn(span, y) { var m = span.match(/(\d{4})(?:[–-](\d{2,4}))?/); if (!m) return false; var a = +m[1], b = m[2] ? (m[2].length === 2 ? +(m[1].slice(0, 2) + m[2]) : +m[2]) : a; return y >= a && y <= b; }
  function search() {
    var term = q.value.trim().toLowerCase(), n = 0, isYear = /^(19|20)\d{2}$/.test(term);
    index.forEach(function (it) {
      var hit = !term || it.text.indexOf(term) !== -1;
      it.card.hidden = !hit; if (hit) n++;
      var node = $('a.node[data-theme="' + it.id + '"]', graph); if (node) node.classList.toggle("miss", !hit);
    });
    $$(".domain").forEach(function (d) { d.hidden = !$$("details.th", d).some(function (c) { return !c.hidden; }); });
    var tl = term ? entries.filter(function (e) { return isYear ? yearIn(e.years, +term) : e.text.indexOf(term) !== -1; }) : [];
    if (term && tl.length) {
      qTl.hidden = false;
      qTl.innerHTML = '<p class="count" style="margin:14px 0 6px">In the timeline:</p><ul class="tags">' + tl.slice(0, 12).map(function (e) { return '<li><a class="tag" href="#' + e.era.id + '">' + e.years + " · " + e.label.replace(/</g, "&lt;") + "</a></li>"; }).join("") + "</ul>";
    } else { qTl.hidden = true; qTl.innerHTML = ""; }
    qCount.textContent = !term ? "" : n + (n === 1 ? " theme" : " themes") + " and " + tl.length + (tl.length === 1 ? " timeline entry" : " timeline entries") + " match “" + q.value.trim() + "”";
  }
  q.addEventListener("input", search);
  $("#reset").addEventListener("click", function () { q.value = ""; search(); cards.forEach(function (c) { c.open = false; }); select(null); q.focus(); });

  /* ---- mechanism diagrams: switch view ---- */
  $$("figure[data-fig]").forEach(function (fig) {
    var btns = $$(".seg button", fig), vs = $$(".variant", fig);
    if (!btns.length) return;
    function show(id) { btns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === id)); }); vs.forEach(function (v) { v.hidden = v.dataset.v !== id; }); }
    btns.forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.v); }); });
    show(btns[0].dataset.v);
  });

  /* ---- timeline: era and theme filter ---- */
  var eraBtns = $$(".axis button"), eras = $$(".era"), tlTheme = $("#tlTheme"), tlCount = $("#tlCount"), era = null;
  function timeline() {
    var th = tlTheme.value, shown = 0;
    eras.forEach(function (s) {
      var n = 0;
      $$(".entry", s).forEach(function (e) { var ok = !th || e.dataset.themes.split(" ").indexOf(th) !== -1; e.hidden = !ok; if (ok) n++; });
      s.hidden = (era && s.dataset.era !== era) || n === 0;
      if (!s.hidden) shown += n;
    });
    eraBtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.era === era)); });
    tlCount.textContent = (th || era) ? (shown ? shown + (shown === 1 ? " entry shown" : " entries shown") : "No entries match this era and theme. Choose “Show all eras” to start again.") : "";
  }
  eraBtns.forEach(function (b) { b.addEventListener("click", function () { era = era === b.dataset.era ? null : b.dataset.era; timeline(); }); });
  tlTheme.addEventListener("change", timeline);
  $("#tlReset").addEventListener("click", function () { era = null; tlTheme.value = ""; timeline(); });
  /* a link to a hidden era (from search or the essay) clears the filter first */
  addEventListener("hashchange", function () { var t = document.getElementById(location.hash.slice(1)); if (t && t.hidden && t.classList.contains("era")) { era = null; tlTheme.value = ""; timeline(); t.scrollIntoView(); } });

  /* ---- source registry filter ---- */
  var srcQ = $("#srcQ"), srcC = $("#srcC"), srcS = $("#srcS"), srcRows = $$("#srcT tbody tr"), srcCount = $("#srcCount");
  function sources() {
    var t = srcQ.value.trim().toLowerCase(), n = 0;
    srcRows.forEach(function (r) { var ok = (!t || r.textContent.toLowerCase().indexOf(t) !== -1) && (!srcC.value || r.dataset.c === srcC.value) && (!srcS.value || r.dataset.s === srcS.value); r.hidden = !ok; if (ok) n++; });
    srcCount.textContent = n + " of " + srcRows.length + " sources";
  }
  [srcQ, srcC, srcS].forEach(function (e) { e.addEventListener("input", sources); });
  $("#srcReset").addEventListener("click", function () { srcQ.value = ""; srcC.value = ""; srcS.value = ""; sources(); });
  sources();

  /* ---- laboratory ---- */
  var money = Ch.money, pct = Ch.pct;
  var SW = function (k) { return '<i class="sw" style="border-color:' + Ch.COLORS[k] + ";border-top-style:" + ["solid", "dashed", "dotted"][k] + '"></i>'; };
  function read(id) { var el = document.getElementById(id), v = Lab.parseInput(el.value, +el.dataset.min, +el.dataset.max); el.setAttribute("aria-invalid", String(v === null)); return v; }
  function rangeText(id) { var el = document.getElementById(id), lab = $('label[for="' + id + '"] b') || { textContent: el.getAttribute("aria-label") }; return lab.textContent + " must be a number from " + (+el.dataset.min).toLocaleString("en-US") + " to " + (+el.dataset.max).toLocaleString("en-US") + "."; }
  function fail(lab, ids) { var bad = ids.filter(function (id) { return document.getElementById(id).getAttribute("aria-invalid") === "true"; }); $("#" + lab + "-err").textContent = bad.length ? rangeText(bad[0]) + " The results below are from the last valid inputs." : ""; return bad.length > 0; }
  function chartBox(lab) { return $("#lab-" + lab + " [data-chart]"); }
  function width(box) { return Math.max(300, Math.round(box.clientWidth || 640)); }
  function hover(box, series, w, h) {
    var g = Ch.lineGeom(w, h, series), svg = $("svg", box), layer = $(".hov", svg), tip = $(".tip", box);
    if (!tip) { tip = document.createElement("div"); tip.className = "tip"; tip.hidden = true; box.appendChild(tip); }
    function at(i) {
      var x = g.x(i), s = '<line x1="' + x + '" x2="' + x + '" y1="' + g.m.t + '" y2="' + (g.m.t + g.ph) + '" stroke="rgba(244,236,247,.45)"/>';
      series.forEach(function (sr, k) { s += '<circle cx="' + x + '" cy="' + g.y(sr.values[i]) + '" r="4.5" fill="' + Ch.COLORS[k] + '" stroke="#0a0610" stroke-width="2"/>'; });
      layer.innerHTML = s;
      tip.innerHTML = "<b>Year " + i + "</b>" + series.map(function (sr, k) { return '<br><i style="border-color:' + Ch.COLORS[k] + '"></i>' + Ch.esc(sr.name) + ": <b>" + money(sr.values[i]) + "</b>"; }).join("");
      tip.hidden = false;
      var px = x / w * box.clientWidth, left = px + 14; if (left + tip.offsetWidth > box.clientWidth) left = px - tip.offsetWidth - 14;
      tip.style.left = Math.max(0, left) + "px"; tip.style.top = "8px";
    }
    function move(ev) { var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * w; at(Math.max(0, Math.min(g.n, Math.round((x - g.m.l) / g.pw * g.n)))); }
    svg.addEventListener("pointermove", move); svg.addEventListener("pointerdown", move);
    svg.addEventListener("pointerleave", function () { layer.innerHTML = ""; tip.hidden = true; });
  }
  var labs = {
    compound: { ids: ["c-P", "c-r0", "c-r1", "c-r2", "c-n"], run: function () {
      var P = read("c-P"), r = [read("c-r0"), read("c-r1"), read("c-r2")], n = read("c-n");
      if (fail("compound", this.ids)) return;
      n = Math.round(n);
      var series = r.map(function (x) { return { name: pct(x / 100) + " a year", values: Lab.growthPath(P, x / 100, n) }; }), box = chartBox("compound"), w = width(box), h = w < 480 ? 280 : 320;
      box.innerHTML = Ch.lineChart(w, h, series, { label: "Growth of " + money(P) + " over " + n + " years at " + r.join("%, ") + "% a year" }); hover(box, series, w, h);
      var ends = series.map(function (s) { return s.values[n]; }), low = Math.min.apply(null, ends);
      $("#lab-compound [data-rows]").innerHTML = series.map(function (s, k) { return "<tr><td>" + SW(k) + pct(r[k] / 100) + '</td><td class="n">' + money(ends[k]) + '</td><td class="n">' + (ends[k] > low ? "+" + money(ends[k] - low) : "–") + "</td></tr>"; }).join("");
    } },
    friction: { ids: ["f-P", "f-r", "f-f", "f-n"], run: function () {
      var P = read("f-P"), r = read("f-r"), f = read("f-f"), n = read("f-n");
      if (fail("friction", this.ids)) return;
      n = Math.round(n);
      var res = Lab.friction(P, r / 100, f / 100, n), alt = Lab.frictionAssetFee(P, r / 100, f / 100, n);
      var series = [{ name: "Before costs", values: Lab.growthPath(P, r / 100, n) }, { name: "After costs", values: Lab.growthPath(P, (r - f) / 100, n) }], box = chartBox("friction"), w = width(box), h = w < 480 ? 280 : 320;
      box.innerHTML = Ch.lineChart(w, h, series, { band: "Lost to costs", label: "Growth of " + money(P) + " over " + n + " years before and after a " + f + " point annual cost" }); hover(box, series, w, h);
      $("#lab-friction [data-rows]").innerHTML = '<tr><th scope="row">' + SW(0) + 'Before costs</th><td class="n">' + money(res.gross) + '</td></tr><tr><th scope="row">' + SW(1) + 'After costs</th><td class="n">' + money(res.net) + '</td></tr><tr><th scope="row">Ending wealth lost to costs</th><td class="n">' + money(res.lost) + " (" + (res.lostShare === null ? "n/a" : pct(res.lostShare)) + ')</td></tr><tr><th scope="row">Separate formulation: fee of f charged on assets each year</th><td class="n">' + money(alt.net) + "</td></tr>";
    } },
    divergence: { ids: ["d-V", "d-S"], run: function () {
      var V = read("d-V"), S = read("d-S");
      if (fail("divergence", this.ids)) return;
      var res = Lab.impliedPrice(V, S), box = chartBox("divergence"), w = width(box);
      box.innerHTML = Ch.valueBars(w, w < 480 ? 260 : 300, V, res.price);
      $("#lab-divergence [data-rows]").innerHTML = '<tr><th scope="row">Implied price P</th><td class="n">' + money(res.price) + '</td></tr><tr><th scope="row">Divergence from estimated value</th><td class="n">' + (res.state === "parity" ? "0% (parity)" : (res.divergence > 0 ? "+" : "−") + pct(Math.abs(res.divergence)) + " (" + res.state + ")") + "</td></tr>";
    } },
    capital: { ids: ["k-eA", "k-cA", "k-eB", "k-cB"], run: function () {
      var eA = read("k-eA"), cA = read("k-cA"), eB = read("k-eB"), cB = read("k-cB");
      if (fail("capital", this.ids)) return;
      var yA = Lab.incrementalYield(eA, cA), yB = Lab.incrementalYield(eB, cB), box = chartBox("capital");
      box.innerHTML = Ch.yieldBars(width(box), [{ name: "Company A", value: yA }, { name: "Company B", value: yB }]);
      var row = function (nm, e, c, y) { return "<tr><td>" + nm + '</td><td class="n">' + money(e) + '</td><td class="n">' + money(c) + '</td><td class="n">' + (y === null ? "Not defined: added capital is zero" : pct(y)) + "</td></tr>"; };
      $("#lab-capital [data-rows]").innerHTML = row("A", eA, cA, yA) + row("B", eB, cB, yB);
    } },
    owner: { ids: ["o-e", "o-n", "o-m", "o-w"], run: function () {
      var v = this.ids.map(read);
      if (fail("owner", this.ids)) return;
      $("[data-owner]").textContent = money(Lab.ownerEarnings(v[0], v[1], v[2], v[3]));
    } }
  };
  Object.keys(labs).forEach(function (name) {
    var lab = labs[name], defaults = {};
    lab.ids.forEach(function (id) {
      var el = document.getElementById(id), rg = document.getElementById(id + "-r");
      defaults[id] = el.value;
      el.addEventListener("input", function () { if (rg && Lab.parseInput(el.value, +el.dataset.min, +el.dataset.max) !== null) rg.value = el.value; lab.run(); });
      if (rg) rg.addEventListener("input", function () { el.value = rg.value; lab.run(); });
    });
    var rb = $('[data-reset="' + name + '"]');
    if (rb) rb.addEventListener("click", function () { lab.ids.forEach(function (id) { var el = document.getElementById(id), rg = document.getElementById(id + "-r"); el.value = defaults[id]; if (rg) rg.value = defaults[id]; }); lab.run(); });
    lab.run();
  });
  var rz; addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { ["compound", "friction", "divergence", "capital"].forEach(function (n) { labs[n].run(); }); }, 150); });

  /* ---- restore a shared theme link ---- */
  var start = new URL(location.href).searchParams.get("theme");
  if (start && /^T\d\d$/.test(start)) select(start, { silent: true });
})();
