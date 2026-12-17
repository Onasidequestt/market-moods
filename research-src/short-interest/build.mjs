#!/usr/bin/env node
/* Builds research/short-interest.html. The page reads data/short-interest.json in the browser, so a data refresh
   (python3 research-src/short-interest/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Short Selling, Company by Company";
const desc = "How much of each S&P 500 company is sold short, how that has changed since 2017, and where short sellers, hedge funds' put options and heavy trading by individuals meet. Built from FINRA and SEC records. A record of positions, not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/short-interest.html">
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
  <h1>Short Selling, Company by Company</h1>
  <p class="deck">To sell a stock short, an investor borrows shares and sells them, planning to buy them back later. It pays if the price falls. Twice a month, brokers report every short position to FINRA, which regulates them. Here is that record for the S&amp;P 500.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#history" style="text-decoration:none"><span class="sm-lab">The middle S&amp;P 500 company</span><span class="sm-num" id="g-med"></span><p class="say" id="g-med-say"></p><p class="delta" id="g-med-delta"></p><span class="go" id="g-med-go">See the history &rsaquo;</span></a>
    <a class="card sm-tile" href="#most" style="text-decoration:none"><span class="sm-lab" id="g-top-lab"></span><span class="sm-num" id="g-top"></span><p class="say" id="g-top-say"></p><span class="go">See every company &rsaquo;</span></a>
    <a class="card sm-tile" href="#moves" style="text-decoration:none"><span class="sm-lab">Rose since the last report</span><span class="sm-num" id="g-meet"></span><p class="say" id="g-meet-say"></p><span class="go">See the biggest changes &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="most" aria-labelledby="h-most"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-most">Which big companies are most sold short?</h2>
  <p class="lede">Two ways to measure it. The first is the share of all the company&rsquo;s shares that are sold short. The second is &ldquo;days to cover&rdquo;: how many days of normal trading it would take for short sellers to buy back every share they owe. A short position is not always a bet against the company. Many are hedges, held to offset another position, such as a bond that converts into the stock.</p>
  <div class="card sm-panel sm-board si-board"><h3>Short interest, company by company</h3><p class="cap" id="board-cap"></p>
    <div class="si-tabs" id="board-tabs" role="group" aria-label="Measure"></div>
    <ol class="sm-rows" id="board"></ol>
    <button class="btn sm-all" type="button" id="board-all"></button>
    <p class="cap" id="board-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary id="board-miss-sum"></summary><p class="cap si-note" id="board-miss" style="margin-top:8px"></p></details></div>
</div></section>

<section class="sm-sec" id="moves" aria-labelledby="h-moves"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-moves">Where did short selling rise or fall the most?</h2>
  <p class="lede">The change in each company&rsquo;s short interest, measured in percentage points of all its shares. A move from 2% to 3% of all shares is one point. Both ends use the company&rsquo;s current share count, so a merger or buyback that changes the count does not move the figure.</p>
  <div class="card sm-panel"><h3>Biggest changes</h3><p class="cap" id="mv-cap"></p>
    <div class="si-tabs" id="mv-tabs" role="group" aria-label="Period"></div>
    <div class="si-moves">
      <div><h3 style="margin-top:18px">Rose the most</h3><ul class="si-mv" id="mv-up"></ul></div>
      <div><h3 style="margin-top:18px">Fell the most</h3><ul class="si-mv" id="mv-dn"></ul></div>
    </div>
    <p class="cap" id="mv-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">A jump can follow news such as a merger, where some traders sell one company short against the other, or a new convertible bond, whose buyers often sell the stock short as a hedge. The record does not say why.</p></div>
</div></section>

<section class="sm-sec" id="history" aria-labelledby="h-history"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-history">How has short selling across the S&amp;P 500 changed over time?</h2>
  <p class="lede">FINRA&rsquo;s public record goes back to the end of 2017. For each date we line up every company by the share of its shares sold short and read off the middle company and the point where the top tenth begins.</p>
  <div class="card sm-panel"><h3>Share of all shares sold short</h3><p class="cap" id="hist-cap"></p>
    <ul class="sm-key" id="hist-key"></ul>
    <div class="sm-chart" id="hist"></div>
    <p class="cap" id="hist-read" style="margin-top:14px"></p></div>
  <div class="card sm-panel"><h3>Days to cover</h3><p class="cap">Shares sold short divided by the average shares traded per day over the two report periods before each date. Using two periods smooths out a zigzag that comes from report periods of different lengths.</p>
    <ul class="sm-key" id="dtc-key"></ul>
    <div class="sm-chart" id="dtc"></div>
    <p class="cap" id="dtc-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">Days to cover rises when short positions grow and also when trading slows, so a quiet market alone can push it up.</p>
    <details class="sm-d"><summary>See the last 12 dates as a table</summary><div class="sm-scroll"><table class="sm-tbl" id="hist-tbl"></table></div></details></div>
</div></section>

<section class="sm-sec" id="meet" aria-labelledby="h-meet"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-meet">Where do short sellers, hedge funds&rsquo; put options and individual trading meet?</h2>
  <p class="lede">Two other tools on this site measure related things. <a href="who-trades.html">Who Is Trading</a> shows how much of each stock&rsquo;s trading goes through the five firms that fill many individual investors&rsquo; orders. <a href="smart-money.html">The smart money page</a> lists stocks where at least three tracked hedge funds hold put options, contracts that gain when a price falls, worth more than their call options and shares in the stock combined. Here the three records sit side by side.</p>
  <div class="card sm-panel" id="meet-panel"><h3>Short interest and individual trading, company by company</h3><p class="cap" id="meet-cap"></p>
    <p class="cap" style="margin-top:8px">How to read it: each dot is one company. Higher means more of its shares are sold short; further right means more of its trading went through the firms that fill individuals&rsquo; orders. On both axes each gridline is double the one before.</p>
    <div class="si-scatter" id="scatter"></div>
    <ul class="sm-key" id="meet-key"></ul>
    <p class="cap" id="meet-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">This is a record of positions, not a recommendation. Heavy short selling has come before falls in some stocks and before sharp rises in others, including times when many short sellers bought back shares at once. Neither record says which way a price will go.</p>
    <details class="sm-d" id="meet-d"><summary>See the companies in the shaded corner as a table</summary><div class="sm-scroll"><table class="sm-tbl" id="meet-tbl"></table></div></details></div>
  <div class="card sm-panel"><h3>The hedge funds&rsquo; put list, with short interest</h3><p class="cap" id="puts-cap"></p>
    <ul class="si-mv" id="puts"></ul></div>
</div></section>

<section class="sm-sec" id="find-sec" aria-labelledby="h-find"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-find">How has short selling in one company changed?</h2>
  <p class="lede">Search any S&amp;P 500 company to see its record over about the last two years.</p>
  <div class="card sm-panel"><h3 id="one-h"></h3><p class="cap" id="one-cap"></p>
    <label class="si-find">Find a company <input type="search" id="find" placeholder="Name or symbol" autocomplete="off" spellcheck="false"></label>
    <ul class="si-sugg" id="sugg" aria-label="Matching companies"></ul>
    <ul class="si-facts" id="one-facts"></ul>
    <div class="sm-chart" id="one" style="margin-top:14px"></div>
    <p class="cap" id="one-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See every date as a table</summary><div class="sm-scroll"><table class="sm-tbl" id="one-tbl"></table></div></details></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">The record counts short positions. It does not say who holds them, why, or when they will be closed. It is a record of positions, not a recommendation to buy or sell.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Who is short, and why. Brokers report totals by stock. A short position may be a bet on a fall or a hedge against something else.</li>
      <li>Timeliness. Positions are counted on two settlement dates a month and published about a week later.</li>
      <li>Float. The percent here is of all shares, not of the shares free to trade (the &ldquo;float&rdquo;), which has no free public source. Percent of float would be higher.</li>
      <li>Some companies. A percent is shown only when one SEC share count matches the listed shares. Companies whose filing cover page gives the count class by class (most have a second, unlisted class), and the few with two listed classes under one count, are left out. They still appear in days to cover.</li>
      <li>Daily short sale volume. FINRA also publishes daily files of short <em>sales</em> as a share of each day&rsquo;s off-exchange trading. That is a different number: most of it is market makers selling short for moments to fill buy orders. We do not use it here.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Shares sold short and average daily volume come from FINRA&rsquo;s consolidated short interest file, for every exchange.</li>
      <li>Percent of all shares: shares short divided by the most recent share count on the company&rsquo;s SEC filing cover page on or before each date. A date with a stock split in between is left blank.</li>
      <li>Days to cover: shares short divided by average daily volume. FINRA rounds anything under one day up to one; we do not. Over time we average the volume of two report periods.</li>
      <li>The S&amp;P 500 history uses one fixed set of companies on every date (the count is in the chart caption), so its line is not moved by companies entering or leaving the count. The share count is the latest on a filing cover page, up to about 400 days old.</li>
      <li>History uses today&rsquo;s S&amp;P 500 list for every date, so companies that left the index are not in the earlier figures.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.finra.org/finra-data/browse-catalog/equity-short-interest/data" target="_blank" rel="noopener">FINRA, equity short interest data</a>, through FINRA&rsquo;s Query API.</li>
      <li><a href="https://www.sec.gov/search-filings/edgar-application-programming-interfaces" target="_blank" rel="noopener">SEC, EDGAR XBRL data</a>, shares outstanding from filing cover pages.</li>
      <li><a href="https://www.finra.org/finra-data/browse-catalog/short-sale-volume-data" target="_blank" rel="noopener">FINRA, daily short sale volume</a>, the different record described above.</li>
      <li>This site&rsquo;s <a href="who-trades.html">Who Is Trading</a> and <a href="smart-money.html">smart money</a> pages for Question 4. The page refreshes itself twice a month.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a><a class="btn" href="smart-money.html">See where the smart money agrees &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by the firms and companies named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "short-interest.html"), html);
console.log("wrote research/short-interest.html", (html.length / 1024).toFixed(0) + " KB");
