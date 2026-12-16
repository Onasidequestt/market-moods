(function () {
  "use strict";
  var D = window.BT, $ = function (i) { return document.getElementById(i); };
  var fam = {}; D.families.forEach(function (f) { fam[f.id] = f; });
  var byId = {}; D.themes.forEach(function (t) { byId[t.id] = t; });
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cite(id) { var y = id.slice(1, 5); return id.charAt(0) === "P" ? y + ", to partners" : y; }
  function money(v) { return v >= 1e9 ? "$" + (v / 1e9).toFixed(1) + "bn" : v >= 1e6 ? "$" + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + "m" : "$" + Math.round(v).toLocaleString("en-US"); }
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- compounding table ---------- */
  var RATES = [20, 15, 12, 10, 8, 6, 4], YEARS = [10, 20, 30, 40, 50], heat = $("heat"), sel = { r: 10, y: 30 };
  function mult(r, y) { return Math.pow(1 + r / 100, y); }
  function fmtX(x) { return x >= 1000 ? Math.round(x).toLocaleString("en-US") + "×" : x >= 100 ? Math.round(x) + "×" : x.toFixed(1) + "×"; }
  function heatDraw() {
    var h = ""; RATES.forEach(function (r) { h += '<div class="yl">' + r + "%</div>"; YEARS.forEach(function (y) { var x = mult(r, y), a = Math.min(100, 8 + 92 * Math.log(x) / Math.log(mult(20, 50)) * 1.6); h += '<button type="button" style="--a:' + a.toFixed(0) + '" data-r="' + r + '" data-y="' + y + '" aria-pressed="' + (r === sel.r && y === sel.y) + '" aria-label="' + r + " percent a year for " + y + " years: " + fmtX(x) + '">' + fmtX(x) + "</button>"; }); });
    h += "<div></div>" + YEARS.map(function (y) { return '<div class="xl">' + y + " yrs</div>"; }).join("") + '<div class="ax">Years left alone</div>'; heat.innerHTML = h;
    var x = mult(sel.r, sel.y), x2 = mult(sel.r - 2, sel.y);
    $("selLabel").textContent = sel.r + "% a year for " + sel.y + " years"; $("net").textContent = fmtX(x);
    $("eqn").textContent = "$10,000 becomes " + money(10000 * x); $("beText").textContent = "Take two points a year off for fees and trading and it becomes " + money(10000 * x2) + ": " + Math.round((1 - x2 / x) * 100) + "% less, from a cost that looks small every single year.";
  }
  heat.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; sel = { r: +b.dataset.r, y: +b.dataset.y }; heatDraw(); });
  heatDraw();

  /* ---------- theme grid and detail ---------- */
  var grid = $("grid"), detail = $("detail"), open = null;
  function strip(t, lg) { return '<div class="strip' + (lg ? " lg" : "") + '" style="--c:var(' + fam[t.family].color + ')" role="img" aria-label="Appears in ' + t.n + " of " + D.totals.letters + ' letters">' + t.bits.split("").map(function (b, i) { return '<i class="' + (b === "1" ? "on" : "") + '" title="' + cite(D.letters[i].id) + '"></i>'; }).join("") + '</div><div class="stripkey"><span>1957</span><span>partnership → Berkshire, 1970</span><span>2024</span></div>'; }
  function gridDraw() {
    var h = '<div class="h" style="text-align:left">Idea</div>' + D.eras.map(function (e) { return '<div class="h">' + e.label + "</div>"; }).join("") + '<div class="h">Letters</div>';
    D.families.forEach(function (f) {
      var ts = D.themes.filter(function (t) { return t.family === f.id; }); if (!ts.length) return;
      h += '<div class="fam" style="--c:var(' + f.color + ')">' + esc(f.label) + "</div>";
      ts.forEach(function (t) { h += '<button type="button" class="nm" style="--c:var(' + f.color + ')" data-t="' + t.id + '" aria-pressed="' + (open === t.id) + '">' + esc(t.label) + "</button>" + t.era.map(function (e) { return '<div class="cell" style="--c:var(' + f.color + ");--a:" + Math.round(e[1] ? 85 * e[0] / e[1] : 0) + '" title="' + e[0] + " of " + e[1] + ' letters">' + e[0] + "/" + e[1] + "</div>"; }).join("") + '<div class="tot" style="--c:var(' + f.color + ')">' + t.n + "</div>"; });
    });
    grid.innerHTML = h;
  }
  function show(id, scroll) {
    var t = byId[id]; if (!t) return; open = id; gridDraw();
    var best = 0, worst = 0; t.era.forEach(function (e, i) { var s = e[0] / e[1]; if (s > t.era[best][0] / t.era[best][1]) best = i; if (s < t.era[worst][0] / t.era[worst][1]) worst = i; });
    detail.style.setProperty("--c", "var(" + fam[t.family].color + ")"); detail.className = "panel pop"; detail.hidden = false;
    detail.innerHTML = '<p class="kicker"><i></i>' + esc(fam[t.family].label) + "</p><h3>" + esc(t.label) + "</h3><p>" + esc(t.say) + "</p>" +
      '<dl class="nums"><div><dt>Letters that touch on it</dt><dd>' + t.n + " of " + D.totals.letters + "</dd></div><div><dt>Thinnest in</dt><dd>" + D.eras[worst].label + " (" + t.era[worst][0] + "/" + t.era[worst][1] + ")</dd></div><div><dt>Passing mentions counted</dt><dd>" + t.mentions.toLocaleString("en-US") + "</dd></div></dl>" + strip(t, true) +
      t.quotes.map(function (q) { return '<p class="voice"><q>' + esc(q.text) + "</q> <cite>" + cite(q.letter) + "</cite></p>"; }).join("");
    if (scroll) detail.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
  }
  grid.addEventListener("click", function (e) { var b = e.target.closest("button[data-t]"); if (b) show(b.dataset.t, true); });
  document.addEventListener("click", function (e) { var a = e.target.closest("a[data-t]"); if (a) { e.preventDefault(); show(a.dataset.t, false); $("explore").scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); } });
  gridDraw(); show("crowd", false);
})();
