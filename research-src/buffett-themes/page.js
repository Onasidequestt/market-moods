(function () {
  "use strict";
  var D = window.BT, $ = function (i) { return document.getElementById(i); };
  var fam = {}; D.families.forEach(function (f) { fam[f.id] = f; });
  var byId = {}; D.themes.forEach(function (t) { byId[t.id] = t; });
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cite(id) { var y = id.slice(1, 5); return id.charAt(0) === "P" ? y + ", to partners" : y; }
  function money(v) { return v >= 1e9 ? "$" + (v / 1e9).toFixed(1) + "bn" : v >= 1e6 ? "$" + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + "m" : "$" + Math.round(v).toLocaleString("en-US"); }
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- what-if: 24 imaginary savers ---------- */
  var NACC = 24, MAXY = 50, START = 10000, seed = 20241957;
  function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
  function gauss() { var u = 0, v = 0; while (!u) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * v); }
  var PATHS = []; for (var a = 0; a < NACC; a++) { var p = []; for (var y = 0; y < MAXY; y++) p.push(Math.max(-0.45, Math.min(0.55, 0.10 + 0.17 * gauss()))); PATHS.push(p); }
  var PRESET = { letters: { hold: true, cost: 0.1, lev: 1, yrs: 40 }, busy: { hold: false, cost: 2, lev: 1, yrs: 40 }, debt: { hold: true, cost: 0.5, lev: 2.5, yrs: 40 } };
  var S = Object.assign({}, PRESET.letters);
  function run(s) {
    var out = [];
    for (var a = 0; a < NACC; a++) {
      var v = START, line = [v], inMkt = true, dead = false, peak = v, dd = 0;
      for (var y = 0; y < s.yrs; y++) {
        var r = PATHS[a][y];
        if (dead) v = 0;
        else if (inMkt) { var g = s.lev * r - (s.lev - 1) * 0.05 - s.cost / 100; if (1 + g <= 0.08) { v = 0; dead = true; } else v *= 1 + g; if (!s.hold && r < -0.15) inMkt = false; }
        else { v *= 1.03; if (r > 0.15) inMkt = true; }
        peak = Math.max(peak, v); dd = Math.max(dd, 1 - v / peak); line.push(v);
      }
      out.push({ line: line, end: v, dd: dd, dead: dead });
    }
    return out;
  }
  function med(xs) { var s = xs.slice().sort(function (a, b) { return a - b; }), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  var eq = $("eq"), cx = eq.getContext("2d"), anim = 0;
  function css(v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); }
  function draw(res, frac) {
    var dpr = window.devicePixelRatio || 1, W = eq.clientWidth, H = eq.clientHeight; eq.width = W * dpr; eq.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    var m = { l: 62, r: 22, t: 8, b: 24 }, n = S.yrs, lo = Math.log(2500), hi = Math.log(Math.max(4e4, Math.max.apply(null, res.map(function (r) { return Math.max.apply(null, r.line); })) * 1.15));
    var X = function (i) { return m.l + (W - m.l - m.r) * i / n; }, Y = function (v) { return m.t + (H - m.t - m.b) * (1 - (Math.log(Math.max(v, 2500)) - lo) / (hi - lo)); };
    cx.font = "12px " + css("--font"); cx.fillStyle = css("--muted"); cx.strokeStyle = css("--line"); cx.lineWidth = 1; cx.textAlign = "right"; cx.textBaseline = "middle";
    for (var g = 2500; g < Math.exp(hi); g *= 4) { cx.beginPath(); cx.moveTo(m.l, Y(g)); cx.lineTo(W - m.r, Y(g)); cx.stroke(); cx.fillText(money(g), m.l - 6, Y(g)); }
    cx.textAlign = "center"; cx.textBaseline = "top"; for (var t = 0; t <= n; t += 10) cx.fillText(t ? "yr " + t : "start", X(t), H - m.b + 6);
    var upto = Math.max(1, Math.round(n * frac));
    function path(line, col, w, al) { cx.beginPath(); for (var i = 0; i <= upto; i++) { var x = X(i), y = Y(line[i]); i ? cx.lineTo(x, y) : cx.moveTo(x, y); } cx.strokeStyle = col; cx.lineWidth = w; cx.globalAlpha = al; cx.stroke(); cx.globalAlpha = 1; }
    res.forEach(function (r) { path(r.line, r.end >= START ? css("--good") : css("--bad"), 1.3, 0.55); });
    var mid = []; for (var i = 0; i <= n; i++) mid.push(med(res.map(function (r) { return r.line[i]; }))); path(mid, css("--ink"), 2.6, 1);
  }
  function play(res) { cancelAnimationFrame(anim); if (reduce) return draw(res, 1); var t0 = performance.now(); (function step(now) { var f = Math.min(1, (now - t0) / 900); draw(res, f); if (f < 1) anim = requestAnimationFrame(step); })(t0); }
  var last = null;
  function sim(animate) {
    var res = run(S), base = run({ hold: true, cost: 0, lev: 1, yrs: S.yrs }), end = med(res.map(function (r) { return r.end; })), b = med(base.map(function (r) { return r.end; }));
    var kept = end / b, dd = med(res.map(function (r) { return r.dd; })), dead = res.filter(function (r) { return r.dead; }).length;
    $("tEnd").textContent = money(end); $("tEnd").className = end >= START ? "up" : "down";
    $("tKept").textContent = Math.round(kept * 100) + "%"; $("tKept").className = kept >= 0.9 ? "up" : kept < 0.5 ? "down" : "";
    $("tDrop").textContent = "−" + Math.round(dd * 100) + "%"; $("tDead").textContent = dead + " of " + NACC; $("tDead").className = dead ? "down" : "up";
    var ang = -90 + 180 * Math.min(2, kept) / 2; $("needle").style.transform = "rotate(" + ang + "deg)";
    var cls = kept < 0.5 ? "b" : kept < 0.9 ? "m" : "g"; $("dialValue").textContent = Math.round(kept * 100) + "% kept"; $("dialValue").className = "dial-value " + cls;
    $("dialNote").textContent = kept > 1.02 ? "More than the plain result, bought with borrowed money. Check the wiped-out row." : kept >= 0.9 ? "Nearly all of what the businesses earned reached the owner." : "The rest went to costs, to time out of the market, or both.";
    $("gfill").style.setProperty("--w", Math.round(dd * 100) + "%"); $("gauge").className = "gauge" + (dd > 0.5 ? " red" : dd > 0.3 ? " amber" : ""); $("gtext").textContent = "The typical account fell " + Math.round(dd * 100) + "% from a high at some point. Sitting through that is part of the method.";
    $("run").innerHTML = res.map(function (r) { return '<i class="' + (r.dead ? "on" : "") + '"></i>'; }).join(""); $("runText").textContent = dead ? dead + " of 24 accounts lost everything in a bad year. No later return can repair a zero." : "No account was wiped out.";
    $("mini").textContent = (S.hold ? "Holds through every drop" : "Sells after a bad year") + " · " + S.cost.toFixed(1) + "% a year in costs · " + (S.lev === 1 ? "no borrowing" : S.lev + "× with borrowed money") + " · " + S.yrs + " years";
    var lt = med(run(Object.assign({}, PRESET.letters, { yrs: S.yrs })).map(function (r) { return r.end; })), diff = end / lt - 1;
    $("delta").textContent = Math.abs(diff) < 0.005 ? "This is the letters' way." : (diff > 0 ? "+" : "−") + Math.abs(Math.round(diff * 100)) + "% against the letters' way (" + money(lt) + ")"; $("delta").className = "delta " + (diff >= -0.005 ? "up" : "down"); $("now").className = "now" + (diff < -0.1 || dead ? " neg" : "");
    $("oC").textContent = S.cost.toFixed(1) + "% a year"; $("oL").textContent = S.lev === 1 ? "none" : S.lev + "×"; $("oY").textContent = S.yrs + " years";
    $("hold").checked = S.hold; $("C").value = S.cost; $("L").value = S.lev; $("Y").value = S.yrs;
    var which = Object.keys(PRESET).filter(function (k) { var p = PRESET[k]; return p.hold === S.hold && p.cost === S.cost && p.lev === S.lev && p.yrs === S.yrs; })[0];
    [].forEach.call(document.querySelectorAll("[data-preset]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.preset === which)); });
    last = res; animate ? play(res) : draw(res, 1);
  }
  $("hold").addEventListener("change", function () { S.hold = this.checked; sim(false); });
  [["C", "cost"], ["L", "lev"], ["Y", "yrs"]].forEach(function (p) { $(p[0]).addEventListener("input", function () { S[p[1]] = +this.value; sim(false); }); });
  [].forEach.call(document.querySelectorAll("[data-preset]"), function (b) { b.addEventListener("click", function () { S = Object.assign({}, PRESET[b.dataset.preset]); sim(true); }); });
  $("replay").addEventListener("click", function () { play(last); });
  addEventListener("resize", function () { if (last) draw(last, 1); });
  document.addEventListener("mm-theme", function () { if (last) draw(last, 1); });
  sim(true);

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
