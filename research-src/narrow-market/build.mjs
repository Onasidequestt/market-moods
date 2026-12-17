#!/usr/bin/env node
/* Builds research/narrow-market.html. The page reads data/narrow-market.json in the browser, so a data refresh
   (python3 research-src/narrow-market/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "A Few Giants and the S&P 500";
const desc = "How much of the S&P 500 sits in its ten largest companies, how the index has done counted by size against counted equally since 2003, how many of its companies beat it each year, and which companies made this year's move. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/narrow-market.html">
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
  <p class="deck">The S&amp;P 500 counts each company by its size, so a few very large companies can carry much of the index. This page shows how much of the index they are, and how much of its move they made.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#top" style="text-decoration:none"><span class="sm-lab">In ten companies</span><span class="sm-num" id="g-top"></span><p class="say" id="g-top-say"></p><span class="go">See the ten &rsaquo;</span></a>
    <a class="card sm-tile" href="#equal" style="text-decoration:none"><span class="sm-lab" id="g-eq-lab"></span><span class="sm-num" id="g-eq"></span><p class="say" id="g-eq-say"></p><span class="go">See every year since 2004 &rsaquo;</span></a>
    <a class="card sm-tile" href="#beat" style="text-decoration:none"><span class="sm-lab" id="g-beat-lab"></span><span class="sm-num" id="g-beat"></span><p class="say" id="g-beat-say"></p><span class="go">See each year &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="top" aria-labelledby="h-top"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-top">How much of the index sits in its ten largest companies?</h2>
  <p class="lede">An index fund that follows the S&amp;P 500 puts each dollar into the companies in proportion to their market value (the price of a share times the number of shares). A company worth twice as much gets twice the money. That share of the money is the company&rsquo;s <em>weight</em>.</p>
  <div class="card sm-panel"><h3>The ten largest companies, by weight today</h3><p class="cap" id="top-cap"></p>
    <div class="nm-split" id="top-split" aria-hidden="true"></div>
    <ul class="sm-key" id="top-key"></ul>
    <ul class="nm-rows" id="top-rows"></ul>
    <p class="cap" id="top-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the ten as a table</summary><div class="sm-scroll"><table class="sm-tbl nm-tbl"><thead><tr><th>Company</th><th>Ticker</th><th class="n">Weight</th></tr></thead><tbody id="top-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>The share of the ten largest, day by day</h3><p class="cap">There is no free official record of past index weights. So this page keeps its own: each trading day it saves the share of the ten largest companies from that day&rsquo;s holdings file. The record starts on the day this page was first built and grows from there.</p>
    <div class="sm-scroll"><table class="sm-tbl nm-tbl nm-stack"><thead><tr><th>Holdings as of</th><th class="n">Ten largest</th><th class="n">Largest one</th><th class="n">Companies</th></tr></thead><tbody id="rec-tbl"></tbody></table></div>
    <p class="cap" id="rec-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="equal" aria-labelledby="h-equal"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-equal">Counted by size or counted equally: how have the two done?</h2>
  <p class="lede">The same 500 companies can be counted a second way: the same amount of money in each one, put back to equal every three months. Two funds hold the index each way. SPY counts by size, like the index itself. RSP, the Invesco S&amp;P 500 Equal Weight fund, counts every company the same. When the giants do better than the typical company, SPY pulls ahead. When they do worse, RSP does.</p>
  <div class="card sm-panel"><h3>$100 in each fund</h3><p class="cap" id="eq-cap"></p>
    <ul class="sm-key" id="eq-key"></ul>
    <div class="sm-chart" id="eq-chart"></div>
    <p class="cap" id="eq-read" style="margin-top:14px"></p></div>
  <div class="card sm-panel"><h3>Year by year</h3><p class="cap">Each fund&rsquo;s total return in each calendar year, with dividends counted. Point at a year, or tap it, for its numbers.</p>
    <ul class="sm-key" id="yr-key"></ul>
    <div class="sm-chart" id="yr-chart"></div>
    <p class="cap" id="yr-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the years as a table</summary><div class="sm-scroll"><table class="sm-tbl nm-tbl nm-stack"><thead><tr><th>Year</th><th class="n">Counted by size (SPY)</th><th class="n">Counted equally (RSP)</th><th class="n">Difference</th></tr></thead><tbody id="yr-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="beat" aria-labelledby="h-beat"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-beat">In each year, how many of the companies beat the index?</h2>
  <p class="lede">An index counted by size can rise while most of its companies trail it, if the largest ones rise the most. For a related view of single stocks, see <a href="after-earnings.html">What Happens After Earnings</a>.</p>
  <div class="card sm-panel"><h3>Share of companies whose total return beat SPY&rsquo;s</h3><p class="cap" id="beat-cap"></p><p class="cap" id="beat-stamp"></p>
    <div class="nm-head" aria-hidden="true"><span>Year</span><span>Companies</span><span>Share that beat the index</span><span></span></div>
    <ul class="nm-rows nm-yr" id="beat-rows"></ul>
    <p class="cap" id="beat-read" style="margin-top:14px"></p>
    <p class="cap" id="beat-warn" style="margin-top:8px"></p>
    <details class="sm-d"><summary>See the years as a table</summary><div class="sm-scroll"><table class="sm-tbl nm-tbl nm-stack"><thead><tr><th>Year</th><th class="n">Companies</th><th class="n">Beat SPY</th><th class="n">SPY</th><th class="n">Typical company</th></tr></thead><tbody id="beat-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="made" aria-labelledby="h-made"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-made">Which companies made this year&rsquo;s move?</h2>
  <p class="lede">A company&rsquo;s part in the index&rsquo;s move is its weight at the start of the year times its own price change. A company that is 5% of the index and rises 20% adds about one point (5% of 20%) to the index.</p>
  <div class="card sm-panel"><h3>The index&rsquo;s price change this year, split in three</h3><p class="cap" id="made-cap"></p><p class="cap" id="made-stamp"></p>
    <ul class="nm-sums" id="made-sums"></ul>
    <p class="cap" id="made-read" style="margin-top:14px"></p></div>
  <div class="nm-two">
    <div class="card sm-panel"><h3>Added the most</h3><p class="cap">Points of the index&rsquo;s price change this year.</p><ul class="nm-rows" id="made-up"></ul></div>
    <div class="card sm-panel"><h3>Took the most away</h3><p class="cap">Points of the index&rsquo;s price change this year.</p><ul class="nm-rows" id="made-dn"></ul></div>
  </div>
  <div class="card sm-panel"><h3>Every company</h3><p class="cap">Type a ticker or a name. The list starts with the companies that added the most.</p>
    <div class="nm-find"><input id="find" aria-label="Find a company" type="search" placeholder="Ticker or name, e.g. AAPL" autocomplete="off" spellcheck="false"><p id="find-say" role="status"></p></div>
    <div class="sm-scroll"><table class="sm-tbl nm-tbl nm-stack"><thead><tr><th>Company</th><th class="n">Weight at start (est.)</th><th class="n">Price change this year</th><th class="n">Points added</th></tr></thead><tbody id="all-tbl"></tbody></table></div></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This is a record of how the index is built and what moved it. It says nothing about what comes next, and it is not a recommendation to buy or sell anything.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What it cannot show</h3><ul>
      <li>Past weights. No free official history of S&amp;P 500 weights exists, so the ten-largest share has a record only from the day this page began saving it.</li>
      <li>Companies that left the index. Question 3 uses today&rsquo;s members. Companies that shrank, failed or were bought out were removed along the way and are missing, so for past years the count of companies that beat the index is too high. The further back, the larger the gap. The SPY against RSP comparison in Question 2 has no such problem: both funds held the index of their day.</li>
      <li>Exact start-of-year weights. They are estimated (see below), and share counts change during the year, so the parts of Question 4 do not add up exactly to SPY&rsquo;s price change. The gap is shown. Question 4 uses price change without dividends; Questions 2 and 3 use total return with dividends.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Weights are SPY&rsquo;s, from State Street&rsquo;s daily holdings file. SPY holds the index&rsquo;s companies in the index&rsquo;s proportions. Cash in the fund is left out and the rest is scaled to 100%. Companies with two kinds of shares in the index count once: Alphabet (GOOGL and GOOG), Fox (FOXA and FOX) and News Corp (NWSA and NWS).</li>
      <li>Returns are total returns: price change plus dividends, from Yahoo&rsquo;s dividend-adjusted closing prices. A year runs from the last close of the year before to the last close of the year, the same days for every company and for SPY. A company counts in a year only if it traded on both end days and on nearly every day between.</li>
      <li id="m-w0"></li>
      <li>The typical company is the median: half the companies did better, half did worse.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy" target="_blank" rel="noopener">State Street: SPY fund page and daily holdings</a>.</li>
      <li>Invesco S&amp;P 500 Equal Weight ETF: <a href="https://finance.yahoo.com/quote/RSP/" target="_blank" rel="noopener">RSP on Yahoo Finance</a>.</li>
      <li>Yahoo Finance: daily prices and dividends for SPY, RSP and each company. The same feed the rest of Market Moods reads.</li>
      <li>The page refreshes itself after each trading day.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="after-earnings.html">What happens after earnings &rsaquo;</a><a class="btn" href="smart-money.html">See who owns the market &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Past patterns in prices do not promise future ones. Independent research by Market Moods.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "narrow-market.html"), html);
console.log("wrote research/narrow-market.html", (html.length / 1024).toFixed(0) + " KB");
