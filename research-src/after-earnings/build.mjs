#!/usr/bin/env node
/* Builds research/after-earnings.html. The page reads data/after-earnings.json in the browser, so a data refresh
   (python3 research-src/after-earnings/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "What Happens After Earnings";
const desc = "How far S&P 500 stocks jumped at the first opening bell after each quarterly earnings report, and whether they kept going or came back over the next days and weeks. About three years of reports. A record, not investment advice.";
const hz = [[1, "Next day"], [5, "Next week"], [20, "Next month"], [60, "Next 3 months"]];

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/after-earnings.html">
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
  <p class="deck">Four times a year every company reports its results, almost always while the stock market is closed. The next morning the stock often opens far from where it closed. This page shows how far, and what the stock did in the weeks after.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#size" style="text-decoration:none"><span class="sm-lab">A typical earnings jump</span><span class="sm-num" id="g-size"></span><p class="say" id="g-size-say"></p><p class="delta" id="g-size-delta"></p><span class="go">See all the jumps &rsaquo;</span></a>
    <a class="card sm-tile" href="#after" style="text-decoration:none"><span class="sm-lab" id="g-cont-lab"></span><span class="sm-num" id="g-cont"></span><p class="say" id="g-cont-say"></p><span class="go">See what came next &rsaquo;</span></a>
    <a class="card sm-tile" href="#recent" style="text-decoration:none"><span class="sm-lab">Biggest jump, last 90 days</span><span class="sm-num" id="g-top"></span><p class="say" id="g-top-say"></p><span class="go">See the recent reports &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="size" aria-labelledby="h-size"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-size">How big is a typical earnings jump?</h2>
  <p class="lede">The <b>jump</b> is the gap between the stock&rsquo;s last closing price before the report and its first opening price after it. The report comes out outside the regular trading session, so the opening price is the first price set by the whole market after the news. (Some shares change hands earlier, before the open and after the close, in thinner trading; this page does not count those.)</p>
  <div class="card sm-panel"><h3>Every report, by the size of its jump</h3><p class="cap" id="hist-cap"></p>
    <ul class="sm-key"><li><i class="ae-up"></i>Opened higher</li><li><i class="ae-down"></i>Opened lower</li></ul>
    <div class="sm-chart ae-hist" id="hist"></div>
    <p class="cap" id="hist-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the counts as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Jump at the open</th><th class="n">Reports</th><th class="n">Share</th></tr></thead><tbody id="hist-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel ae-sec"><h3>The typical jump, sector by sector</h3><p class="cap">The middle value of each sector&rsquo;s jumps, up or down. Half of the reports moved the stock more than this, half less.</p>
    <ul class="sm-rows" id="sec-rows"></ul>
    <p class="cap" id="sec-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the sectors as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Sector</th><th class="n">Reports</th><th class="n">Typical jump</th><th class="n">Opened higher</th><th class="n">Jumps of 10% or more</th></tr></thead><tbody id="sec-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="after" aria-labelledby="h-after"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-after">After a big jump, did the stock keep going or come back?</h2>
  <p class="lede">We start the clock at the close of the first trading day after the report, once the first reaction is over, and follow each stock from there. To keep a rising or falling market from looking like a stock&rsquo;s own move, every number in this section is <b>market-adjusted</b>: the stock&rsquo;s move minus the move of SPY, the largest S&amp;P 500 fund, over the same days.</p>
  <div class="card sm-panel"><h3>What came next, grouped by the size of the jump</h3><p class="cap">The bar is the middle value of the market-adjusted moves in each group. &ldquo;Kept going&rdquo; counts the stocks that went on in the direction of their jump. Under it is the share of <i>all</i> reports that moved that way over the same days, whatever their jump: that is what you would see anyway, so compare the two. Pale rows have fewer than 50 reports: read little into them.</p>
    <div class="ae-hz" id="hz" role="group" aria-label="How long after the first day">${hz.map((x, i) => `<button type="button" data-k="${x[0]}" aria-pressed="${x[0] === 20}">${x[1]}</button>`).join("")}</div>
    <div class="ae-grphead" aria-hidden="true"><span>Jump at the open</span><span>Reports</span><span>Typical later move, against the market</span><span>Kept going</span></div>
    <p class="ae-phonehead" aria-hidden="true">Bars: typical later move, against the market. Right: share that kept going.</p>
    <ul class="ae-grp" id="grp"></ul>
    <p class="cap" id="grp-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">This is an average of many past reports, not a forecast for the next one. Single stocks often move far against the average, and trading costs are not counted. A record, not a recommendation.</p>
    <details class="sm-d"><summary>See the groups as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Jump at the open</th><th class="n">Reports</th><th class="n">Rest of the first day</th><th class="n">Later move, middle value</th><th class="n">Later move, average</th><th class="n">Kept going</th><th class="n">All reports, same way</th></tr></thead><tbody id="grp-tbl"></tbody></table></div><p class="cap" style="margin-top:8px">&ldquo;Rest of the first day&rdquo; is the move from the first opening price to that day&rsquo;s close, not market-adjusted. The later moves are market-adjusted and start from that close.</p></details></div>
</div></section>

<section class="sm-sec" id="recent" aria-labelledby="h-recent"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-recent">Which recent reports brought the biggest jumps?</h2>
  <p class="lede" id="recent-lede">The largest moves at the opening bell in the last 90 days, and what each stock has done against the market since its first trading day closed.</p>
  <div class="ae-two">
    <div class="card sm-panel"><h3>Biggest jumps up</h3><ul class="ae-top" id="top-up"></ul></div>
    <div class="card sm-panel"><h3>Biggest drops</h3><ul class="ae-top" id="top-down"></ul></div>
  </div>
  <p class="cap" id="recent-read" style="margin-top:14px"></p>
  <details class="sm-d"><summary>See the 40 biggest recent jumps as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Company</th><th>Opening after the report</th><th class="n">Jump</th><th class="n">First day</th><th class="n">Since, against the market</th></tr></thead><tbody id="recent-tbl"></tbody></table></div></details>
</div></section>

<section class="sm-sec" id="find-sec" aria-labelledby="h-find"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-find">How has one company&rsquo;s stock met its reports?</h2>
  <p class="lede">Pick a company to see its last eight reports. Which company reports next cannot be told from these filings, so this is a record of the past only.</p>
  <div class="card sm-panel">
    <label class="ae-find">Find a company <input type="search" id="find" list="find-list" placeholder="Name or symbol" autocomplete="off" spellcheck="false"></label>
    <datalist id="find-list"></datalist>
    <div class="ae-picks" id="picks" aria-label="Some companies to try"></div>
    <div class="ae-co" id="co" aria-live="polite"></div>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">The numbers show how prices moved after past reports. They do not show why, and they say nothing reliable about how any one stock will meet its next report.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What it cannot show</h3><ul>
      <li>The company list is the S&amp;P 500 as it stands today, with each company&rsquo;s reports of about the last three years. Companies that left the index in that time are missing, and companies that started trading or were spun off recently have fewer reports.</li>
      <li>The page does not know what the company reported or what analysts expected. A jump up can follow weak results and a drop can follow strong ones.</li>
      <li>Shares also trade before 9:30am and after 4pm, in thinner trading. Those trades are left out: the jump runs to the official opening price.</li>
      <li>Trading costs, taxes and the price you could really have got are not counted.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Companies must file a form called an 8-K with the SEC, marked &ldquo;Item 2.02 Results of Operations and Financial Condition&rdquo;, when they release results. Its acceptance time, in New York time, is our guide to when the news came out. Filed before 9:30am, or on a weekend, means the next opening bell is the first reaction.</li>
      <li id="m-rules"></li>
      <li id="m-overlap"></li>
      <li>Prices are adjusted for stock splits and dividends, so neither shows up as a move.</li>
      <li>Market-adjusted means the stock&rsquo;s percentage move minus SPY&rsquo;s over the same trading days. The jump and the first day are not market-adjusted: the market&rsquo;s own overnight move is small next to them.</li>
      <li>&ldquo;Middle value&rdquo; is the median: half the reports above it, half below. It is less pulled about by a few extreme moves than the average.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li>Report dates and times: <a href="https://www.sec.gov/search-filings/edgar-application-programming-interfaces" target="_blank" rel="noopener">SEC EDGAR</a> company filings, read from data.sec.gov.</li>
      <li>Daily opening and closing prices, splits and dividends: Yahoo Finance&rsquo;s chart feed, which is unofficial (Yahoo does not publish it as a service); the same feed the rest of Market Moods reads.</li>
      <li>Why so much of the market&rsquo;s movement happens while it is closed: <a href="around-the-clock.html">The Market Around the Clock</a>.</li>
      <li>The page refreshes itself after each trading day.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="around-the-clock.html">See the market around the clock &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Past patterns in prices do not promise future ones. Independent research by Market Moods.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "after-earnings.html"), html);
console.log("wrote research/after-earnings.html", (html.length / 1024).toFixed(0) + " KB");
