#!/usr/bin/env node
/* Builds research/tariffs.html. The page reads data/tariffs.json in the browser, so a data refresh
   (python3 research-src/tariffs/fetch.py) needs no rebuild. The hand-kept list of tariff actions (actions.json) is
   written into the page here: rebuild after every edit of actions.json, page.css, page.js or the text below. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const A = JSON.parse(rd("actions.json"));
const title = "Tariffs: What Is Being Charged, and What Has Changed";
const desc = "The tariff rate charged on U.S. imports as they enter, month by month, by country and by product; the tariffs in force today with their sources; refunds; and what has happened to imports, exports, prices and factories since. Built from Census Bureau, Treasury and Labor Department data. Not investment advice.";

const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const day = (d) => { const p = d.split("-"); return p.length === 3 ? `${MON[+p[1] - 1]} ${+p[2]}, ${p[0]}` : p.length === 2 ? `${MON[+p[1] - 1]} ${p[0]}` : d; };
const STATUS = { in_force: "In force", struck_down: "Struck down", expired: "Expired", refunds: "Being paid", paused: "Paused", proposed: "Proposed", scheduled: "Scheduled" };
const links = (ss) => ss.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join("");
for (const a of A.actions) { if (!A.laws[a.law_id]) throw new Error(`actions.json: ${a.id} has no known law_id`); if (!STATUS[a.status]) throw new Error(`actions.json: ${a.id} has an unknown status`); }
/* Does this note name a date still to come? Then a phone shows it on the closed card as well. */
const MONTHS12 = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const comingIn = (t) => [...t.matchAll(new RegExp(`(${MONTHS12.join("|")}) (\\d{1,2}), (\\d{4})`, "g"))].some((m) => `${m[3]}-${String(MONTHS12.indexOf(m[1]) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}` > A.checked);
const card = (a, wide) => `<article class="card tf-act tf-s-${a.status}${wide ? " tf-wide" : ""}" id="act-${esc(a.id)}">
  <div class="tf-act-a"><header><h4>${esc(a.name)}</h4><span class="tf-chip">${STATUS[a.status]}</span></header>
  ${a.rate ? `<p class="tf-rate">${esc(a.rate)}</p>` : ""}
  ${a.rate_note ? `<p class="tf-note${comingIn(a.rate_note) ? " tf-next" : ""}">${esc(a.rate_note)}</p>` : ""}${a.started && a.started > A.checked ? `<p class="tf-note tf-next tf-next-m">Starts ${day(a.started)}.</p>` : ""}</div>
  <div class="tf-act-b"><p class="tf-covers">${esc(a.covers)}</p>
  <p class="tf-status">${esc(a.status_text)}</p>
  <p class="tf-meta">${a.started ? `<span><b>${a.started > A.checked ? "Starts" : "Started"}</b> ${day(a.started)}</span>` : ""}${a.ended ? `<span><b>Ended</b> ${day(a.ended)}</span>` : ""}<span><b>Law</b> ${esc(A.laws[a.law_id].short)}</span></p></div>
  <details class="tf-src"><summary><span class="tf-sum-w">The law in plain words, and ${a.sources.length === 1 ? "the source" : `${a.sources.length} sources`}</span><span class="tf-sum-n">What it covers, the law, and ${a.sources.length === 1 ? "the source" : `${a.sources.length} sources`}</span></summary><p>${esc(A.laws[a.law_id].plain)}${a.law_note ? " " + esc(a.law_note) : ""}</p><ul>${links(a.sources)}</ul></details>
</article>`;
/* The card grid is laid out so that no row is left with a lone card: 12 cards fill rows of 2, 3 or 4; when the
   count is one more than a multiple of three the first card (the broadest action) takes a full row; two or four
   cards sit two to a row. If the list changes size, check the page at 1440, 1024 and 768 wide. */
const group = (g) => { const L = A.actions.filter((a) => a.group === g), n = L.length, lead = n === 1 || (n > 4 && n % 3 === 1);
  return `<div class="tf-acts${n === 2 || n === 4 ? " tf-acts-2" : ""}">${L.map((a, i) => card(a, lead && i === 0)).join("\n")}</div>`; };
const count = (g) => A.actions.filter((a) => a.group === g).length;
const gh = (g, label) => `<h3 class="tf-gh" id="law-${g}">${label} <span>${count(g)}</span></h3>\n  ${group(g)}`;
for (const x of A.summary) {
  for (const id of x.needs || []) if (!A.actions.some((a) => a.id === id)) throw new Error(`actions.json summary: no action "${id}"`);
  if (x.count && A.actions.filter((a) => a.law_id === x.count.law_id && a.status === x.count.status).length !== x.count.n) throw new Error(`actions.json summary: "${x.text}" no longer matches the list (count changed): rewrite the sentence`);
}
const summary = A.summary.map((x) => `<li><a href="${esc(x.href)}">${esc(x.text)}</a></li>`).join("\n");
const lawWords = ["s232", "s301", "s122", "s338", "ieepa"].map((k) => `<li>${esc(A.laws[k].plain)}</li>`).join("\n      ");
const fold = (id, h, sub, inner) => `<details class="card sm-panel tf-fold" id="${id}"><summary><span class="tf-fold-t">${h}</span><span class="tf-fold-s">${sub}</span></summary>${inner}</details>`;
const abroad = A.abroad.map((a) => `<li><b>${esc(a.name)}.</b> ${esc(a.text)} <span class="tf-inl">${a.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a>`).join(", ")}</span></li>`).join("\n");
const estimates = A.estimates.map((e) => `<li><b>${esc(e.who)}, ${day(e.date)}.</b> ${esc(e.text)}${e.note ? " <i>" + esc(e.note) + "</i>" : ""} <span class="tf-inl"><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.label)}</a></span></li>`).join("\n");
const js = rd("..", "tools-shared", "kit.js") + "\nvar TF_MARKS = " + JSON.stringify(A.marks).replace(/</g, "\\u003c") + ", TF_CHECKED = " + JSON.stringify(day(A.checked)) + ";\n" + rd("page.js");
const tbl = (id, heads, label) => `<details class="sm-d"><summary>${label}</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr>${heads.map((x, i) => `<th${i ? ' class="n"' : ""}>${x}</th>`).join("")}</tr></thead><tbody id="${id}"></tbody></table></div></details>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/tariffs.html">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,400&display=swap">
<meta property="og:title" content="${esc(title)} | Market Moods Research">
<meta property="og:description" content="${esc(desc)}">
<meta name="description" content="${esc(desc)}">
<style>
${css}
</style>
</head>
<body class="js">
<a class="skip" href="#main">Skip to the charts</a>
<div class="glow" aria-hidden="true"></div>
${siteHeader(false)}
<main id="main">
<section class="sm-hero"><div class="wrap">
  <p class="eyebrow">Research tool</p>
  <h1>${esc(title)}</h1>
  <p class="deck">A tariff, also called a duty, is a tax charged on goods as they enter the country. This page shows how much is being charged, on what and from where, which tariffs are in force today, how much has been refunded, and what has happened to trade, prices and factories since.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card tf-load" id="load"><span>Reading the latest customs numbers</span>
    <svg viewBox="0 0 600 64" preserveAspectRatio="none" aria-hidden="true"><path class="tf-ld-grid" d="M0 63.5H600M0 42.5H600M0 21.5H600"/><path class="tf-ld-line" pathLength="1" d="M0 54 L70 53 L130 50 L190 51 L250 47 L300 46 L340 22 L390 12 L440 16 L480 30 L520 34 L560 33 L600 32"/></svg>
  </div>
</div></section>

<nav class="tf-nav" id="tf-nav" aria-label="On this page" hidden><div class="tf-nav-in"><a href="#top-now">Now</a><a href="#rate">Rate charged</a><a href="#law">In force today</a><a href="#money">Receipts and refunds</a><a href="#imports">Imports</a><a href="#exports">Exports</a><a href="#gap">Trade gap</a><a href="#prices">Prices</a><a href="#factories">Factories</a><a href="#estimates">Estimates</a><a href="#method">Method</a></div></nav>

<div id="live" hidden>
<div class="wrap" id="top-now">
  <p class="tf-stale card" id="stale" hidden></p>
  <div class="sm-glance tf-glance">
    <a class="card sm-tile lead" href="#rate" style="text-decoration:none"><span class="sm-lab">Tariff rate charged at entry</span><span class="sm-num" id="g-rate"></span><p class="say" id="g-rate-say"></p><p class="delta" id="g-rate-delta"></p><span class="go">See it month by month &rsaquo;</span></a>
    <a class="card sm-tile" href="#money" style="text-decoration:none"><span class="sm-lab">Duties received, latest month</span><span class="sm-num" id="g-duty"></span><p class="say" id="g-duty-say"></p><span class="go">See receipts and refunds &rsaquo;</span></a>
    <a class="card sm-tile" href="#money" style="text-decoration:none"><span class="sm-lab">Refunds since March 2026</span><span class="sm-num" id="g-ref"></span><p class="say" id="g-ref-say"></p><span class="go">See the refunds &rsaquo;</span></a>
    <a class="card sm-tile" href="#imports" style="text-decoration:none"><span class="sm-lab">Goods imports against 2024</span><span class="sm-num" id="g-imp"></span><p class="say" id="g-imp-say"></p><p class="delta" id="g-imp-mix"></p><span class="go">See who gained and lost &rsaquo;</span></a>
  </div>
  <div class="card tf-now"><h2>What applies now</h2><ul>${summary}</ul><p>From the list of tariff actions below, last checked ${day(A.checked)}. <a href="#law">See the full list with sources &rsaquo;</a></p></div>
  <p class="tf-fair">This page measures what has happened since the tariffs changed. It does not show what the tariffs caused. Trade, prices and jobs also moved with interest rates, the dollar, the business cycle and decisions made abroad, and the numbers here cannot separate those.</p>
</div>

<section class="sm-sec" id="rate" aria-labelledby="h-rate"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-rate">What tariff rate is being charged?</h2>
  <p class="lede">An announced tariff rate and the rate charged across all imports are different things. Many goods are exempt, some enter under trade agreements, and the mix of goods and countries changes from month to month. The rate charged at entry is simple: the tariffs calculated on imports in a month, divided by the value of the goods imported that month. It is a Census Bureau estimate made as goods enter, before any refund.</p>
  <div class="card sm-panel"><h3>The tariff rate charged at entry on U.S. imports, month by month</h3><p class="cap">Tariffs calculated at entry divided by the value of imported goods, all countries and products. Not seasonally adjusted, which means the regular swings of the calendar year are left in. The numbered lines are tariff dates, listed below the chart.</p>
    <div class="sm-chart" id="rate-chart"></div>
    <ol class="tf-marks" id="rate-marks"></ol>
    <p class="cap tf-read" id="rate-read"></p>
    <p class="cap tf-read" id="rate-mix"></p>
    <p class="cap" id="rate-dutiable" style="margin-top:8px"></p>
    ${tbl("rate-tbl", ["Month", "Goods imported", "Tariffs charged", "Rate charged"], "See the last 14 months as a table")}</div>
  ${fold("duty-panel", "Tariffs charged each month, in dollars", "Billions of dollars, as calculated on each shipment at entry.", `
    <div class="sm-chart" id="duty-chart"></div>
    <p class="cap tf-read" id="duty-read"></p>`)}
  <div class="tf-two tf-lists">
  <div class="card sm-panel"><h3>The rate charged, by country</h3><p class="cap" id="cty-cap"></p>
    <ul class="sm-key"><li><i style="background:var(--c-small)"></i>Rate charged now</li><li><i class="tf-tick"></i>Average in 2024</li></ul>
    <div class="tf-list" id="cty-rate"></div>
    <p class="cap tf-read" id="cty-read"></p>
    ${tbl("cty-rate-tbl", ["Country", "Goods imported, 3 months", "Tariffs charged", "Rate charged", "Rate in 2024"], "See every country we track as a table")}</div>
  <div class="card sm-panel"><h3>The rate charged, by kind of product</h3><p class="cap" id="grp-cap"></p>
    <ul class="sm-key"><li><i style="background:var(--c-small)"></i>Rate charged now</li><li><i class="tf-tick"></i>Average in 2024</li></ul>
    <div class="tf-list" id="grp-rate"></div>
    <p class="cap tf-read" id="grp-read"></p>
    ${tbl("grp-rate-tbl", ["Product group", "Goods imported, 3 months", "Tariffs charged", "Rate charged", "Rate in 2024"], "See the groups as a table")}</div>
  </div>
</div></section>

<section class="sm-sec" id="law" aria-labelledby="h-law"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-law">Which tariffs are in force today?</h2>
  <p class="lede">The main U.S. tariff actions, each read in its official source. Two words come up often. The &ldquo;normal duty&rdquo; is the rate in the regular U.S. tariff schedule, before any added tariff; where a rate is &ldquo;in all&rdquo; or &ldquo;topped up&rdquo;, the normal duty and the added tariff together come to that figure. An &ldquo;economy&rdquo; is a country or a territory that sets its own tariffs, such as the European Union or Taiwan. The picture changed several times in 2025 and 2026: a court ruling ended one set of tariffs, a temporary one replaced it and lapsed, and others were added under different laws.</p>
  <p class="tf-checked card"><b>List last checked: ${day(A.checked)}.</b> <span>The charts on this page refresh themselves. This list does not: a person reads the sources and updates it. Tariffs change often, so confirm the current rate with the linked source or with Customs before acting on it. Several rates have exemptions and special cases that a short list cannot carry.</span></p>
  ${gh("now", "In force")}
  ${gh("ended", "Ended")}
  ${gh("refunds", "Refunds being paid")}
  ${gh("waiting", "Paused, proposed or scheduled")}
  <div class="card sm-panel tf-abroad"><h3>Other countries&rsquo; tariffs on U.S. goods</h3><p class="cap">Only what an official source confirms. This is not a full list.</p><ul>${abroad}</ul></div>
</div></section>

<section class="sm-sec" id="money" aria-labelledby="h-money"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-money">How much reaches the Treasury, and how much is being refunded?</h2>
  <p class="lede">Importers pay tariffs to Customs, which deposits the money at the Treasury. After the Supreme Court ruled in February 2026 that the emergency-powers tariffs were not lawful, the government began paying that money back to the importers who had paid it.</p>
  <div class="card sm-panel"><h3>Customs duties at the Treasury, month by month</h3><p class="cap">Billions of dollars. The bar above zero is what the Treasury received. The hatched part was paid back as refunds that month; the solid part is what it kept. In a month when refunds were larger than receipts, the extra refund is drawn below zero.</p>
    <ul class="sm-key"><li><i style="background:var(--c-pens)"></i>Kept</li><li><i class="tf-hatchkey"></i>Refunded</li></ul>
    <div class="sm-chart" id="mts-chart"></div>
    <p class="cap tf-read" id="mts-read"></p>
    <p class="cap tf-read" id="mts-neg"></p>
    <p class="cap" id="dts-read" style="margin-top:8px"></p>
    <p class="cap" style="margin-top:8px"><span id="mts-gap"></span> They differ in what they cover as well as in timing. The Census Bureau describes its figure as an estimate that does &ldquo;not necessarily reflect amounts of duty paid&rdquo;; it <a href="https://www.census.gov/foreign-trade/guide/sec2.html" target="_blank" rel="noopener">leaves out</a> antidumping and countervailing duties (extra duties on goods found to be sold below a fair price or subsidized) and counts no duty where a rate is &ldquo;various or special&rdquo;. The Treasury counts cash as it is received, and importers who pay by monthly statement <a href="https://www.federalregister.gov/documents/2025/10/16/2025-19572/modification-of-the-national-customs-automation-program-test-regarding-periodic-monthly-statements" target="_blank" rel="noopener">may pay as late as the 15th working day of the following month</a>. The Treasury does not publish what its customs line includes item by item, and neither agency publishes a reconciliation. We have not made one.</p>
    <p class="cap" style="margin-top:8px">The Treasury&rsquo;s figures do not say which tariff a refund belongs to. Customs gave a court its own count of the emergency-powers refunds: see &ldquo;Refunds of the emergency-powers tariffs&rdquo; <a href="#act-refunds">in the list above</a>.</p>
    ${tbl("mts-tbl", ["Month", "Received", "Refunded", "Net (received minus refunded)"], "See the last 14 months as a table")}</div>
</div></section>

<section class="sm-sec" id="imports" aria-labelledby="h-imports"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-imports">What has happened to imports?</h2>
  <p class="lede">Imports swing with the seasons, so each chart here compares the same months of different years. The comparison year is 2024, the last full year before the 2025 tariffs. All figures are in dollars and are not adjusted for prices.</p>
  <div class="card sm-panel"><h3 id="imp-h">Goods imports by month</h3><p class="cap">Billions of dollars, all countries. Not seasonally adjusted. The axis does not start at zero.</p>
    <ul class="sm-key" id="imp-key"></ul>
    <div class="sm-chart" id="imp-chart"></div>
    <p class="cap tf-read" id="imp-read"></p>
    <p class="cap tf-read" id="imp-mix"></p></div>
  <div class="card sm-panel"><h3>Who gained and who lost share of U.S. imports</h3><p class="cap" id="imp-cty-cap"></p>
    <div class="tf-list" id="imp-cty"></div>
    <p class="cap tf-read" id="imp-cty-read"></p>
    ${tbl("imp-cty-tbl", ["Country", "Imports this year", "Same months of 2024", "Change", "Share now", "Share in 2024"], "See every country we track as a table")}</div>
  ${fold("imp-grp-panel", "Imports by kind of product", "Every product group, change against the same part of 2024.", `<p class="cap" id="imp-grp-cap"></p>
    <div class="tf-list" id="imp-grp"></div>
    ${tbl("imp-grp-tbl", ["Product group", "Imports this year", "Same months of 2024", "Change"], "See the groups as a table")}`)}
</div></section>

<section class="sm-sec" id="exports" aria-labelledby="h-exports"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-exports">What has happened to exports?</h2>
  <p class="lede">Other countries answered some U.S. tariffs with tariffs of their own on American goods. Exports also depend on demand abroad, crop sizes, energy prices and the dollar.</p>
  <div class="card sm-panel"><h3 id="exp-h">Goods exports by month</h3><p class="cap">Billions of dollars, all countries. Not seasonally adjusted. The axis does not start at zero.</p>
    <ul class="sm-key" id="exp-key"></ul>
    <div class="sm-chart" id="exp-chart"></div>
    <p class="cap tf-read" id="exp-read"></p></div>
  ${fold("exp-cty-panel", "Exports by buyer country", "The largest buyers of U.S. goods, change against the same part of 2024.", `<p class="cap" id="exp-cty-cap"></p>
    <div class="tf-list" id="exp-cty"></div>
    <p class="cap tf-read" id="exp-cty-read"></p>
    ${tbl("exp-cty-tbl", ["Country", "Exports this year", "Same months of 2024", "Change"], "See every country we track as a table")}`)}
  <div class="card sm-panel"><h3>What the United States sells to China</h3><p class="cap" id="exp-china-cap"></p>
    <div class="tf-pairs" id="exp-china"></div>
    <p class="cap tf-read" id="exp-china-read"></p>
    ${tbl("exp-china-tbl", ["Good", "This year", "Last year", "2024", "Change against 2024"], "See these goods as a table")}</div>
</div></section>

<section class="sm-sec" id="gap" aria-labelledby="h-gap"><div class="wrap">
  <p class="q">Question 6</p>
  <h2 id="h-gap">What has happened to the trade gap in goods?</h2>
  <p class="lede">The goods trade gap is the value of goods the country imports minus the value of goods it exports. Services, such as travel and software, are not counted here.</p>
  <div class="card sm-panel"><h3>The goods trade gap, month by month</h3><p class="cap">Imports minus exports of goods, billions of dollars, seasonally adjusted (the regular swings of the calendar year taken out). A taller bar is a wider gap.</p>
    <div class="sm-chart" id="gap-chart"></div>
    <p class="cap tf-read" id="gap-read"></p>
    <details class="sm-d tf-in"><summary>What the numbered lines mean</summary><ol class="tf-marks" id="gap-marks"></ol></details>
    ${tbl("gap-tbl", ["Month", "Goods exports", "Goods imports", "Gap"], "See the last 14 months as a table")}</div>
</div></section>

<section class="sm-sec" id="prices" aria-labelledby="h-prices"><div class="wrap">
  <p class="q">Question 7</p>
  <h2 id="h-prices">What has happened to prices?</h2>
  <p class="lede">Two measures from the Labor Department. Import prices are the prices importers are billed for goods from abroad, before any tariff is added. Consumer prices are what households pay in the store. All lines are set to 100 in December 2024.</p>
  <div class="card sm-panel"><h3>Import prices, before tariffs</h3><p class="cap">Index, December 2024 = 100. Not seasonally adjusted. The axis does not start at zero.</p>
    <div class="sm-chart" id="ip-chart"></div>
    <p class="cap tf-read" id="ip-read"></p></div>
  <div class="card sm-panel"><h3>Consumer prices for goods that are largely imported</h3><p class="cap" id="cpi-cap"></p>
    <div class="tf-list" id="cpi-rows"></div>
    <p class="cap tf-read" id="cpi-read"></p>
    <details class="sm-d tf-in"><summary>What the numbered lines mean</summary><ol class="tf-marks" id="price-marks"></ol></details>
    <details class="sm-d tf-in"><summary>See the two price lines month by month</summary><p class="cap">Index, December 2024 = 100, seasonally adjusted. The axis does not start at zero.</p><div class="sm-chart" id="cpi-chart" style="margin-top:10px"></div></details>
    ${tbl("price-tbl", ["Month", "Import prices", "Without fuels", "From China", "All consumer prices", "Goods", "Furniture", "Appliances", "Clothing", "Toys", "New cars"], "See the index values as a table")}</div>
</div></section>

<section class="sm-sec" id="factories" aria-labelledby="h-factories"><div class="wrap">
  <p class="q">Question 8</p>
  <h2 id="h-factories">What has happened in factories?</h2>
  <p class="lede">Two plain measures of U.S. manufacturing since the start of 2024: how many people factories employ, and how much they produce.</p>
  <div class="tf-two">
    <div class="card sm-panel"><h3>Manufacturing jobs</h3><p class="cap">Millions of jobs, seasonally adjusted. The axis does not start at zero.</p><div class="sm-chart" id="job-chart"></div><p class="cap tf-read" id="job-read"></p></div>
    <div class="card sm-panel"><h3>Factory output</h3><p class="cap">Federal Reserve index, 2017 = 100, seasonally adjusted. The axis does not start at zero.</p><div class="sm-chart" id="ip2-chart"></div><p class="cap tf-read" id="ip2-read"></p></div>
  </div>
</div></section>
</div>

<section class="sm-sec" id="estimates" aria-labelledby="h-est"><div class="wrap">
  <p class="q">Estimates</p>
  <h2 id="h-est">What the Federal Reserve and its researchers have said about prices</h2>
  <p class="lede">Everything above is a measurement. The three items below are different: they are estimates of what the tariffs did to consumer prices, made with models and assumptions. They cover prices only, not trade or jobs. Each is quoted with its date and its own caution, and none is ours.</p>
  <div class="card sm-panel tf-abroad"><ul>${estimates}</ul>
    <p class="cap" style="margin-top:12px">The Congressional Budget Office also publishes estimates of what tariffs mean for the federal budget, at <a href="https://www.cbo.gov/topics/trade" target="_blank" rel="noopener">cbo.gov</a>.</p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are counts of what crossed the border, what was charged and what things cost. They show what happened and when. They do not show why.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Cause. A change after a tariff date is not proof the tariff caused it. Nothing on this page is a forecast.</li>
      <li>Timeliness. Trade figures come out about five weeks after the month ends. Price and job figures come out two to six weeks after.</li>
      <li>Revisions. The Census Bureau revises recent months, and all of the prior year each June. This page picks the revisions up.</li>
      <li>Who bears the cost. The tariff is paid by the importer. These records do not show how much is passed on to shoppers or back to the foreign seller.</li>
      <li>Price changes. Trade values are in dollars of the day, so a rise can be higher prices, more goods, or both.</li>
      <li>Small packages. Shipments worth $800 or less entered free of duty until August 29, 2025, and low-value shipments are counted less fully in the trade data.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.census.gov/foreign-trade/data/dataproducts.html" target="_blank" rel="noopener">U.S. Census Bureau, monthly merchandise trade files</a> (imports and exports by country and by tariff code), the data behind its monthly <a href="https://www.census.gov/foreign-trade/Press-Release/current_press_release/index.html" target="_blank" rel="noopener">trade release</a>.</li>
      <li><a href="https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/" target="_blank" rel="noopener">U.S. Treasury, Monthly Treasury Statement</a> and <a href="https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/" target="_blank" rel="noopener">Daily Treasury Statement</a>.</li>
      <li><a href="https://www.bls.gov/mxp/" target="_blank" rel="noopener">Bureau of Labor Statistics, import price indexes</a>, <a href="https://www.bls.gov/cpi/" target="_blank" rel="noopener">consumer price index</a> and <a href="https://www.bls.gov/ces/" target="_blank" rel="noopener">payroll jobs</a>. BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.</li>
      <li>Seasonally adjusted goods trade (Census Bureau and Bureau of Economic Analysis) and the <a href="https://www.federalreserve.gov/releases/g17/" target="_blank" rel="noopener">Federal Reserve&rsquo;s factory output index</a>, read from the <a href="https://www.census.gov/foreign-trade/statistics/historical/exhibit_history.xlsx" target="_blank" rel="noopener">Census Bureau&rsquo;s historical exhibit</a> and the <a href="https://www.federalreserve.gov/datadownload/" target="_blank" rel="noopener">Federal Reserve&rsquo;s Data Download Program</a>.</li>
      <li>Tariff actions: the Federal Register, court opinions and agency pages linked beside each item. The page refreshes its numbers twice a week.</li></ul></div>
    <details class="card note tf-notefold"><summary><h3>How the numbers are made</h3></summary><ul>
      <li>The rate charged at entry: &ldquo;calculated duty&rdquo; divided by the customs value of &ldquo;imports for consumption&rdquo; (goods cleared through Customs in the month), from the Census Bureau&rsquo;s monthly files. The <a href="https://www.census.gov/foreign-trade/reference/definitions/index.html" target="_blank" rel="noopener">Census Bureau says</a>: &ldquo;Estimates of calculated duty do not necessarily reflect amounts of duty paid and should, therefore, be used with caution.&rdquo; Refunds and later corrections are not taken out, and antidumping and countervailing duties are not included.</li>
      <li>Import and export values: &ldquo;general imports&rdquo; and &ldquo;total exports&rdquo; from the same files, not seasonally adjusted. Countries are the country of origin for imports and of destination for exports.</li>
      <li>Product groups: we sort all tariff codes into plain groups by their first digits. Electronics and computers, for example, is chapter 85 plus computers and their parts (8471 and 8473). The groups add up to the total.</li>
      <li>Treasury receipts: the &ldquo;Customs Duties&rdquo; line of the Monthly Treasury Statement: gross receipts, refunds, and net. These are cash amounts: money is counted in the month it reaches or leaves the Treasury, not the month the goods arrived. They differ from the duty calculated at entry in coverage as well as timing; see the note under the receipts chart.</li>
      <li>The trade gap: goods exports and imports on a balance-of-payments basis, seasonally adjusted, from the Census Bureau and the Bureau of Economic Analysis.</li>
      <li>Prices: Bureau of Labor Statistics import price indexes (not seasonally adjusted) and consumer price indexes for all urban consumers (seasonally adjusted), set to 100 in December 2024.</li></ul></details>
    <details class="card note tf-notefold"><summary><h3>Words used on this page</h3></summary><ul>
      <li>Tariff and duty mean the same thing here: a tax on imported goods, paid by the importer.</li>
      <li>Seasonally adjusted: the regular swings of the calendar year have been taken out, so one month can be compared with the next. Where a chart is not adjusted, we compare the same months of different years.</li>
      <li>General imports: everything that arrives in the country. Imports for consumption: goods that cleared Customs in the month. Tariffs are counted on the second.</li>
      <li>Balance-of-payments basis: the customs count of trade, adjusted by the government statisticians to fit the country&rsquo;s international accounts. The trade gap chart uses it.</li>
      <li>Normal duty: the rate in the regular U.S. tariff schedule, before any added tariff.</li>
      <li>Economy: a country or a territory that sets its own tariffs.</li>
      ${lawWords}</ul></details>
  </div>
</div></section>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="foreign-holders.html">See foreign investors in U.S. stocks and Treasuries &rsaquo;</a></div></div></div>
<a class="tf-top" id="tf-top" href="#main" aria-label="Back to the top of the page">&uarr; Top</a>
</main>
<footer>Educational analysis, not investment advice or legal advice. A record of trade, tariffs and prices, not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by the U.S. Census Bureau, the Treasury, the Bureau of Labor Statistics or the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "tariffs.html"), html);
console.log("wrote research/tariffs.html", (html.length / 1024).toFixed(0) + " KB");
