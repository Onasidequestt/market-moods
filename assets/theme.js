/* theme.js — light / dark for every Market Moods page. Loaded in <head> so the saved choice applies before first
   paint. Dark is the default; the choice is remembered on this device. Pages style light mode under
   :root[data-theme="light"]. Any button with [data-theme-toggle] flips it. */
(function () {
  var KEY = "mm-theme", root = document.documentElement;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply(t) {
    if (t === "light") root.setAttribute("data-theme", "light"); else root.removeAttribute("data-theme");
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute("content", t === "light" ? "#f7f3ee" : "#0a0610");
    var bs = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < bs.length; i++) {
      var to = t === "light" ? "dark" : "light";
      bs[i].setAttribute("aria-label", "Switch to " + to + " mode"); bs[i].setAttribute("title", "Switch to " + to + " mode");
      bs[i].innerHTML = '<span aria-hidden="true">' + (t === "light" ? "\u263E" : "\u2600\uFE0E") + '</span><span class="tl"> ' + (t === "light" ? "Dark" : "Light") + "</span>";
    }
  }
  function current() { return root.getAttribute("data-theme") === "light" ? "light" : "dark"; }
  apply(saved() === "light" ? "light" : "dark");
  function ready() {
    apply(current());
    document.addEventListener("click", function (ev) {
      var b = ev.target.closest ? ev.target.closest("[data-theme-toggle]") : null; if (!b) return;
      var t = current() === "light" ? "dark" : "light";
      try { localStorage.setItem(KEY, t); } catch (e) {}
      apply(t);
      try { document.dispatchEvent(new CustomEvent("mm-theme", { detail: t })); } catch (e) {}
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready); else ready();
  window.addEventListener("storage", function (e) { if (e.key === KEY) apply(e.newValue === "light" ? "light" : "dark"); });
})();
