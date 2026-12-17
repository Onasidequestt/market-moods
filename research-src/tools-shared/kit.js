/* Shared by the research tools (around-the-clock, who-trades): small DOM helpers, one tooltip, one line chart.
   Text from data goes in with textContent only. Styles for .sm-chart and .sm-tip live in smart-money/page.css. */
var MM = (function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg", MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function $(id) { return document.getElementById(id); }
  function h(tag, attrs) {
    var e = document.createElement(tag), i, k, c;
    for (k in (attrs || {})) { if (k === "text") e.textContent = attrs[k]; else if (k === "cls") e.className = attrs[k]; else if (k === "style") e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); }
    for (i = 2; i < arguments.length; i++) { c = arguments[i]; if (c == null) continue; e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return e;
  }
  function s(tag, a) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function day(d) { var p = d.split("-"); return MON[+p[1] - 1] + " " + (+p[2]) + ", " + p[0]; }
  function dayShort(d) { var p = d.split("-"); return MON[+p[1] - 1] + " " + (+p[2]); }
  function month(d) { var p = d.split("-"); return MON[+p[1] - 1] + " " + p[0]; }
  function num(v, dec) { return Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  function signed(v, dec) { dec = dec == null ? 1 : dec; var r = +v.toFixed(dec); return (r > 0 ? "+" : r < 0 ? "−" : "") + num(r, dec) + "%"; }
  function pct(v, dec) { return num(v, dec == null ? 1 : dec) + "%"; }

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
  function tipBox(title) { var d = h("div"); d.appendChild(h("div", { cls: "t", text: title })); for (var i = 1; i < arguments.length; i++) if (arguments[i] != null) d.appendChild(h("div", { text: arguments[i] })); return d; }
  function tipRows(title, rows) {   // rows: [[css colour, label, value text]]
    var d = h("div"); d.appendChild(h("div", { cls: "t", text: title }));
    rows.forEach(function (r) { d.appendChild(h("div", { cls: "r" }, h("i", { style: "background:" + r[0] }), r[1], h("b", { text: r[2] }))); });
    return d;
  }

  function ticks(lo, hi, want) {
    var span = hi - lo || 1, raw = span / (want || 5), mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), step = mag, out = [], v;
    [1, 2, 2.5, 5, 10].some(function (m) { step = m * mag; return span / step <= (want || 5) + 1; });
    for (v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }

  /* line(box, o): o.series = [{name, color, v:[numbers]}], o.x = labels (one per point), o.fmt(v) for axis and tooltip,
     o.xTick(label, i) -> text or null, o.tipTitle(label, i), o.aria, o.log (values are multiples, drawn on a ratio scale),
     o.zero (draw a baseline at this value), o.pad (include this value in the range). Redraws when the box changes width. */
  function line(box, o) {
    var n = o.x.length;
    function draw() {
      var w = Math.max(300, box.clientWidth), small = w < 560, ht = small ? 260 : (o.height || 330), mL = o.mL || 52, mR = small ? 14 : (o.mR || 170), mT = 12, mB = 26, pw = w - mL - mR, ph = ht - mT - mB;
      var lo = Infinity, hi = -Infinity; o.series.forEach(function (q) { q.v.forEach(function (v) { if (v < lo) lo = v; if (v > hi) hi = v; }); });
      if (o.pad != null) { lo = Math.min(lo, o.pad); hi = Math.max(hi, o.pad); }
      var T, f = o.log ? Math.log : function (v) { return v; };
      if (o.log) { T = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500].filter(function (t) { return t >= lo * 0.999 && t <= hi * 1.001; }); if (T.length < 2) T = [lo, hi]; lo = Math.min(lo, T[0]); hi = Math.max(hi, T[T.length - 1]) * 1.04; }
      else { T = ticks(lo, hi, small ? 4 : 6); var st = T.length > 1 ? T[1] - T[0] : 1; if (T[0] > lo) T.unshift(+(T[0] - st).toFixed(6)); if (T[T.length - 1] < hi) T.push(+(T[T.length - 1] + st).toFixed(6)); lo = T[0]; hi = T[T.length - 1]; }
      var X = function (i) { return mL + pw * i / (n - 1); }, Y = function (v) { return mT + ph * (f(hi) - f(v)) / (f(hi) - f(lo)); };
      box.textContent = ""; var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": o.aria || "" }); box.appendChild(svg);
      T.forEach(function (v) { svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: Y(v), y2: Y(v), "class": v === o.zero ? "zero" : "grid" })); var t = s("text", { x: mL - 8, y: Y(v) + 4, "text-anchor": "end" }); t.textContent = o.fmt(v, true); svg.appendChild(t); });
      var lastX = -99; o.x.forEach(function (lab, i) { var tx = o.xTick(lab, i); if (tx == null || X(i) - lastX < 44) return; lastX = X(i); var t = s("text", { x: X(i), y: ht - 6, "text-anchor": i === 0 ? "start" : "middle" }); t.textContent = tx; svg.appendChild(t); svg.appendChild(s("line", { x1: X(i), x2: X(i), y1: mT + ph, y2: mT + ph + 4, "class": "zero" })); });
      var ends = o.series.map(function (q) { return { q: q, y: Y(q.v[n - 1]) }; }).sort(function (a, b) { return a.y - b.y; });
      for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 17) ends[k].y = ends[k - 1].y + 17;
      o.series.forEach(function (q) {
        var d = q.v.map(function (v, i) { return (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); }).join("");
        svg.appendChild(s("path", { d: d, "class": "ln", style: "stroke:" + q.color }));
        svg.appendChild(s("circle", { cx: X(n - 1), cy: Y(q.v[n - 1]), r: 4.5, "class": "dot", style: "fill:" + q.color }));
      });
      if (!small) ends.forEach(function (e) { var t = s("text", { x: mL + pw + 12, y: e.y + 4, "class": "end" }); t.textContent = e.q.name + " " + o.fmt(e.q.v[n - 1]); svg.appendChild(t); });
      var cross = s("line", { y1: mT, y2: mT + ph, "class": "cross", visibility: "hidden" }); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: mT, width: pw, height: ph, fill: "transparent" }); svg.appendChild(hit);
      function at(e) {
        var r = svg.getBoundingClientRect(), i = Math.round((e.clientX - r.left - mL * r.width / w) / (pw * r.width / w) * (n - 1)); i = Math.max(0, Math.min(n - 1, i));
        cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); cross.setAttribute("visibility", "visible");
        showTip(tipRows(o.tipTitle(o.x[i], i), o.series.map(function (q) { return [q.color, q.name, o.fmt(q.v[i])]; })), e.clientX, r.top + mT * r.height / ht + 40);
      }
      hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at);
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); hideTip(); });
    }
    draw();
    if (window.ResizeObserver && !box._mmObs) { var lastW = box.clientWidth; box._mmObs = new ResizeObserver(function () { if (Math.abs(box.clientWidth - lastW) > 2) { lastW = box.clientWidth; box._mmDraw(); } }); box._mmObs.observe(box); }
    box._mmDraw = draw;
  }

  function key(el, items) { el.textContent = ""; items.forEach(function (q) { el.appendChild(h("li", null, h("i", { cls: q[2] ? "ln" : "", style: "background:" + q[0] }), q[1])); }); }
  function load(url, fns, after) {
    fetch(url, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (D) {
      $("load").hidden = true; $("live").hidden = false;   // charts need their real width, known only once the page is shown
      fns.forEach(function (fn) { fn(D); }); if (after) after(D);
    }).catch(function (e) { var L = $("load"); L.textContent = "The numbers could not be loaded just now. Please reload the page in a minute."; if (window.console) console.error(e); });
  }
  return { $: $, h: h, s: s, day: day, dayShort: dayShort, month: month, num: num, signed: signed, pct: pct, showTip: showTip, hideTip: hideTip, tipOn: tipOn, tipBox: tipBox, tipRows: tipRows, ticks: ticks, line: line, key: key, load: load };
})();
