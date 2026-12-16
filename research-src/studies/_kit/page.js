(function () {
  "use strict";
  var D = window.MT, $ = function (i) { return document.getElementById(i); };
  var fam = {}; D.families.forEach(function (f) { fam[f.id] = f; });
  var byId = {}; D.themes.forEach(function (t) { byId[t.id] = t; });
  var title = {}; D.letters.forEach(function (l) { title[l.id] = l.title; });
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cite(id) { var t = title[id].replace(/^"|"$/g, ""), y = id.slice(1, 5); return D.cite === "year" ? y : D.cite === "title" ? t : t + ", " + y; }
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var N = D.totals.letters, W1 = D.doc[0], W2 = D.doc[1];

  /* ---------- memos per year ---------- */
  var yb = $("years"), ysel = D.yearsel, ymax = Math.max.apply(null, D.years.map(function (y) { return y.memos.length; }));
  function yearsDraw() {
    yb.style.setProperty("--n", D.years.length); $("yearax").style.setProperty("--n", D.years.length);
    yb.innerHTML = D.years.map(function (y) { var n = y.memos.length; return '<button type="button" data-y="' + y.year + '" aria-pressed="' + (y.year === ysel) + '" aria-label="' + y.year + ": " + n + (n === 1 ? " " + W1 : " " + W2) + '" title="' + y.year + ": " + n + (n === 1 ? " " + W1 : " " + W2) + '"><b>' + n + '</b><i style="height:' + (n / ymax * 86).toFixed(1) + '%"></i></button>'; }).join("");
    $("yearax").innerHTML = D.years.map(function (y) { return "<span>" + (y.year % 5 === 0 ? "’" + String(y.year).slice(2) : "") + "</span>"; }).join("");
    var y = D.years.filter(function (x) { return x.year === ysel; })[0];
    $("ytitle").textContent = y.year + ": " + y.memos.length + (y.memos.length === 1 ? " " + W1 : " " + W2);
    $("ylist").innerHTML = y.memos.map(function (m) { var tt = esc(m.title.replace(/^"|"$/g, "")); return "<li>" + (m.src ? '<a href="' + esc(m.src) + '" target="_blank" rel="noopener">' + tt + "</a>" : tt) + " <small>" + m.date.slice(5).replace("-", "/") + "</small></li>"; }).join("");
  }
  yb.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; ysel = +b.dataset.y; yearsDraw(); });
  yearsDraw();

  /* ---------- theme grid and detail ---------- */
  var grid = $("grid"), detail = $("detail"), open = null;
  function strip(t) { return '<div class="strip lg" style="--n:' + N + ";--c:var(" + fam[t.family].color + ')" role="img" aria-label="Appears in ' + t.n + " of " + N + ' ' + W2 + '">' + t.bits.split("").map(function (b, i) { return '<i class="' + (b === "1" ? "on" : "") + '" title="' + esc(cite(D.letters[i].id)) + '"></i>'; }).join("") + '</div><div class="stripkey"><span>' + D.totals.first + "</span><span>one bar per " + W1 + ", in order</span><span>" + D.totals.last + "</span></div>"; }
  function gridDraw() {
    var h = '<div class="h" style="text-align:left">Idea</div>' + D.eras.map(function (e) { return '<div class="h">' + e.label + "</div>"; }).join("") + '<div class="h">' + W2 + "</div>";
    D.families.forEach(function (f) {
      var ts = D.themes.filter(function (t) { return t.family === f.id; }); if (!ts.length) return;
      h += '<div class="fam" style="--c:var(' + f.color + ')">' + esc(f.label) + "</div>";
      ts.forEach(function (t) { h += '<button type="button" class="nm" style="--c:var(' + f.color + ')" data-t="' + t.id + '" aria-pressed="' + (open === t.id) + '">' + esc(t.label) + "</button>" + t.era.map(function (e) { return '<div class="cell" style="--c:var(' + f.color + ");--a:" + Math.round(e[1] ? 85 * e[0] / e[1] : 0) + '" title="' + e[0] + " of " + e[1] + " " + W2 + '">' + e[0] + "/" + e[1] + "</div>"; }).join("") + '<div class="tot" style="--c:var(' + f.color + ')">' + t.n + "</div>"; });
    });
    grid.style.setProperty("--e", D.eras.length); grid.innerHTML = h;
  }
  function show(id, scroll) {
    var t = byId[id]; if (!t) return; open = id; gridDraw();
    var best = 0, worst = 0; t.era.forEach(function (e, i) { var s = e[0] / e[1]; if (s > t.era[best][0] / t.era[best][1]) best = i; if (s < t.era[worst][0] / t.era[worst][1]) worst = i; });
    detail.style.setProperty("--c", "var(" + fam[t.family].color + ")"); detail.className = "panel pop"; detail.hidden = false;
    detail.innerHTML = '<p class="kicker"><i></i>' + esc(fam[t.family].label) + "</p><h3>" + esc(t.label) + "</h3><p>" + esc(t.say) + "</p>" +
      '<dl class="nums"><div><dt>Where it appears</dt><dd>' + t.n + " of " + N + "</dd></div><div><dt>Most often in</dt><dd>" + D.eras[best].label + " (" + t.era[best][0] + "/" + t.era[best][1] + ")</dd></div><div><dt>Least often in</dt><dd>" + D.eras[worst].label + " (" + t.era[worst][0] + "/" + t.era[worst][1] + ")</dd></div></dl>" + strip(t) +
      t.quotes.map(function (q) { return '<p class="voice"><q>' + esc(q.text) + "</q> <cite>" + esc(cite(q.letter)) + "</cite></p>"; }).join("");
    if (scroll) detail.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
  }
  grid.addEventListener("click", function (e) { var b = e.target.closest("button[data-t]"); if (b) show(b.dataset.t, true); });
  document.addEventListener("click", function (e) { var a = e.target.closest("a[data-t]"); if (a) { e.preventDefault(); show(a.dataset.t, false); $("explore").scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); } });
  gridDraw(); show(D.themes[0].id, false);
})();
