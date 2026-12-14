/* Market Moods research: the four classroom models on the Buffett Letters page.
   Pure functions, no DOM, so the same file runs in the page and in the node tests
   (research-src/buffett/check.mjs). Rates are decimals (0.08 = 8%). Every function returns
   null instead of NaN/Infinity when an input is missing, not finite or out of its domain. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.BuffettLab = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var ok = function () { for (var i = 0; i < arguments.length; i++) if (typeof arguments[i] !== "number" || !isFinite(arguments[i])) return false; return true; };
  var fin = function (x) { return ok(x) ? x : null; };

  /* 7.1  FV = P * (1 + r)^n */
  function futureValue(P, r, n) {
    if (!ok(P, r, n) || P < 0 || n < 0 || r <= -1) return null;
    return fin(P * Math.pow(1 + r, n));
  }
  /* balance at the end of each year 0..n */
  function growthPath(P, r, n) {
    if (futureValue(P, r, n) === null) return null;
    var out = [], years = Math.floor(n);
    for (var y = 0; y <= years; y++) out.push(P * Math.pow(1 + r, y));
    return out;
  }
  /* 7.2  gross = P(1+r)^n ; net = P(1+r-f)^n ; lost = gross - net.  f is a flat cut in the return. */
  function friction(P, r, f, n) {
    if (!ok(P, r, f, n) || f < 0) return null;
    var gross = futureValue(P, r, n), net = futureValue(P, r - f, n);
    if (gross === null || net === null) return null;
    return { gross: gross, net: net, lost: gross - net, lostShare: gross > 0 ? (gross - net) / gross : null };
  }
  /* 7.2 alternative, kept separate on purpose: a fee charged each year as a share of assets.
     net = P * ((1 + r) * (1 - fee))^n */
  function frictionAssetFee(P, r, fee, n) {
    if (!ok(P, r, fee, n) || fee < 0 || fee >= 1) return null;
    var gross = futureValue(P, r, n), g = (1 + r) * (1 - fee) - 1, net = futureValue(P, g, n);
    if (gross === null || net === null) return null;
    return { gross: gross, net: net, lost: gross - net, lostShare: gross > 0 ? (gross - net) / gross : null };
  }
  /* 7.3  P = V * S.  S is a valuation multiplier, not a measured sentiment. */
  function impliedPrice(V, S) {
    if (!ok(V, S) || V <= 0 || S < 0) return null;
    var price = V * S, pct = S - 1;
    return { price: price, divergence: pct, state: Math.abs(pct) < 1e-9 ? "parity" : pct > 0 ? "premium" : "discount" };
  }
  function multiplier(P, V) {
    if (!ok(P, V) || V <= 0 || P < 0) return null;
    return P / V;
  }
  /* 7.4  simple incremental earnings yield = added annual earnings / added invested capital */
  function incrementalYield(addedEarnings, addedCapital) {
    if (!ok(addedEarnings, addedCapital) || addedCapital <= 0) return null;
    return addedEarnings / addedCapital;
  }
  /* optional panel: approximate owner earnings */
  function ownerEarnings(reported, noncash, maintenanceCapex, workingCapital) {
    if (!ok(reported, noncash, maintenanceCapex, workingCapital)) return null;
    return reported + noncash - maintenanceCapex - workingCapital;
  }
  /* read a form value: returns a finite number inside [min, max] or null */
  function parseInput(text, min, max) {
    if (text === null || text === undefined) return null;
    var s = String(text).replace(/[$,%\s]/g, "");
    if (s === "" || !/^-?\d*\.?\d+$/.test(s)) return null;
    var v = Number(s);
    if (!isFinite(v) || v < min || v > max) return null;
    return v;
  }
  return { futureValue: futureValue, growthPath: growthPath, friction: friction, frictionAssetFee: frictionAssetFee,
    impliedPrice: impliedPrice, multiplier: multiplier, incrementalYield: incrementalYield, ownerEarnings: ownerEarnings, parseInput: parseInput };
});
