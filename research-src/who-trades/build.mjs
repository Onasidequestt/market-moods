#!/usr/bin/env node
/* Builds research/who-trades.html. The page reads data/who-trades.json in the browser, so a data refresh
   (python3 research-src/who-trades/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Who Is Trading: Individuals and Professionals";
const desc = "How much of U.S. stock trading passes through the firms that fill individual investors' orders, which big companies individuals trade most, and how hedge funds, asset managers and small traders are positioned in futures. Built from FINRA, Cboe and CFTC data. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/who-trades.html">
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
  <h1>Who Is Trading: Individuals and Professionals</h1>
  <p class="deck">No public record names the buyer and seller of each trade. Three records come close, and each one is free to read.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#places" style="text-decoration:none"><span class="sm-lab">Through the five firms</span><span class="sm-num" id="g-whole"></span><p class="say" id="g-whole-say"></p><p class="delta" id="g-whole-delta"></p><span class="go">See where trades take place &rsaquo;</span></a>
    <a class="card sm-tile" href="#stocks" style="text-decoration:none"><span class="sm-lab" id="g-top-lab"></span><span class="sm-num" id="g-top"></span><p class="say" id="g-top-say"></p><span class="go">See it stock by stock &rsaquo;</span></a>
    <a class="card sm-tile" href="#futures" style="text-decoration:none"><span class="sm-lab">Small traders, S&amp;P 500 futures</span><span class="sm-num" id="g-fut"></span><p class="say" id="g-fut-say"></p><span class="go">See every market &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="places" aria-labelledby="h-places"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-places">How much trading goes through the firms that fill individuals&rsquo; orders?</h2>
  <p class="lede">When you buy a stock through a phone app or an online broker, your order usually does not go to a stock exchange. The broker passes it to one of a handful of large trading firms, which fill it themselves. Those firms report how much they trade, so their share of all trading is a rough public measure of how much individuals trade.</p>
  <div class="card sm-panel"><h3>Where U.S. stock trading took place</h3><p class="cap" id="split-cap"></p>
    <div class="sm-own" id="split"></div>
    <ul class="sm-ownkey" id="splitkey"></ul>
    <p class="cap" id="split-read" style="margin-top:16px"></p></div>
  <div class="card sm-panel"><h3>The same split, week by week</h3><p class="cap">Share of the dollars traded each week.</p>
    <ul class="sm-key" id="flow-key"></ul>
    <div class="sm-chart" id="flow"></div>
    <p class="cap" id="flow-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">Read the blue line as an estimate, not a count. The five firms also trade for professional clients and for themselves, which makes the line too high. Some individual orders, such as orders to buy only at a set price, do reach the exchanges, which makes it too low. Nobody outside those firms knows how the two balance.</p>
    <details class="sm-d"><summary>See the last 12 weeks as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Week of</th><th class="n">Exchanges</th><th class="n">Dark pools</th><th class="n">The five firms</th><th class="n">Other dealers</th><th class="n">Dollars traded</th></tr></thead><tbody id="flow-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>The five firms</h3><p class="cap">Each one&rsquo;s share of all dollars traded in the latest week. These are the firms named on the order-routing reports that the large retail brokers must publish.</p>
    <div class="wt-bars" id="firms"></div></div>
</div></section>

<section class="sm-sec" id="stocks" aria-labelledby="h-stocks"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-stocks">Which big companies do individuals trade most?</h2>
  <p class="lede">The same record is published stock by stock. For each company in the S&amp;P 500 we take the shares that went through the five firms and divide by all the shares traded in that stock that week.</p>
  <div class="card sm-panel sm-board wt-board"><h3>Share of each stock&rsquo;s trading that went through the five firms</h3><p class="cap" id="board-cap"></p>
    <label class="wt-find">Find a company <input type="search" id="find" placeholder="Name or symbol" autocomplete="off" spellcheck="false"></label>
    <ol class="sm-rows" id="board"></ol>
    <button class="btn sm-all" type="button" id="board-all"></button>
    <p class="cap" id="board-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">This shows how much individuals trade a stock, not whether they were buying or selling. The firms report totals only. A high share also does not mean individuals set the price: for the largest companies, the rest of the market is still several times bigger.</p></div>
  <div class="card sm-panel"><h3>By type of company</h3><p class="cap">All the shares through the five firms in a sector, divided by all the shares traded in that sector.</p>
    <div class="wt-bars" id="sectors"></div>
    <p class="cap" id="sectors-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="futures" aria-labelledby="h-futures"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-futures">In futures, who is on which side?</h2>
  <p class="lede">Futures are the one market where a regulator sorts traders into groups and publishes each group&rsquo;s position every week. It shows how hedge funds, asset managers, dealers and small traders are positioned, in stocks, bonds, currencies and bitcoin.</p>
  <div class="card sm-panel"><h3>Net position of each group, market by market</h3><p class="cap" id="mkts-cap"></p>
    <ul class="sm-key" id="mkts-key"></ul>
    <div class="wt-axis" id="mkts-axis" aria-hidden="true"></div>
    <div class="wt-ends" aria-hidden="true"><span>&lsaquo; Net short</span><span>Net long &rsaquo;</span></div>
    <ul class="wt-mkts" id="mkts"></ul></div>
  <div class="card sm-panel"><h3 id="one-h"></h3><p class="cap">Weekly, about three years. Above zero is net long, below zero net short.</p>
    <ul class="sm-key" id="one-key"></ul>
    <div class="sm-chart" id="one"></div>
    <p class="cap" id="one-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">Read the groups with care. Hedge funds and dealers often hold futures as one half of a two-sided trade, so a net short does not mean they expect a fall. Asset managers are mostly pension and mutual funds that buy futures to stay invested. Small traders are accounts too small to be reported one by one, the closest public stand-in for individuals.</p>
    <details class="sm-d"><summary>See the last 12 weeks as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Week of</th><th class="n">Hedge funds</th><th class="n">Asset managers</th><th class="n">Dealers</th><th class="n">Small traders</th></tr></thead><tbody id="one-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Where small traders are a real share of the market</h3><p class="cap">Small traders&rsquo; share of all positions, long and short, in the standard contract and in the much smaller micro contract on the same thing.</p>
    <div class="wt-bars" id="micro"></div>
    <p class="cap" id="micro-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These records show how much each group trades and how it is positioned. None of them shows who moved a price on a given day. That would take every order with a name on it, and only the regulators see that.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Direction. The stock records are totals, with buying and selling added together. Day-by-day figures on whether individuals were net buyers are collected by a few data companies and sold, not published.</li>
      <li>Options, where individuals are very active. The public record there groups individuals with professional customers, so we leave it out.</li>
      <li>Timeliness. Large stocks are published two weeks after the week ends and all others four weeks after, so the newest week on this page is about a month old. Futures positions are a few days old when published.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Where trades take place: each exchange&rsquo;s and reporting facility&rsquo;s dollar volume from Cboe gives the total and the off-exchange part. FINRA&rsquo;s weekly files split the off-exchange part into dark pools and dealers, firm by firm. The two sources agree on the off-exchange total to within a few percent; weeks where they do not are left out.</li>
      <li>Stock by stock: shares through the five firms from FINRA, divided by all shares traded that week from Yahoo Finance. Companies with more than one share class are counted class by class.</li>
      <li>Futures: long contracts minus short contracts for each group, divided by all open contracts. Hedge funds are the group the CFTC calls leveraged funds; small traders are its non-reportable positions.</li>
      <li>Expiry weeks: stock-index futures expire on the third Friday of March, June, September and December. In the report for that week, the asset managers&rsquo; number in S&amp;P 500 and Nasdaq-100 futures, and the dealers&rsquo; number in S&amp;P 500 futures, jump for one week and return the next, as positions move from the expiring contract to the next one. We checked every market and group on this page; no other showed a pattern that regular. For those two markets, expiry weeks are marked with open circles and in the tables, the sentences use the latest other week, and comparisons with a group&rsquo;s own history leave expiry weeks out.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.finra.org/filing-reporting/otc-transparency" target="_blank" rel="noopener">FINRA, OTC Transparency data</a>, weekly trading by dark pool and by dealer.</li>
      <li><a href="https://www.cboe.com/us/equities/market_statistics/historical_market_volume/" target="_blank" rel="noopener">Cboe, U.S. equities historical market volume</a>.</li>
      <li><a href="https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm" target="_blank" rel="noopener">CFTC, Traders in Financial Futures</a>.</li>
      <li>Brokers&rsquo; order-routing reports under SEC Rule 606, for which firms fill individuals&rsquo; orders. The page refreshes itself each week.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="smart-money.html">See where the smart money agrees &rsaquo;</a><a class="btn" href="around-the-clock.html">See the market around the clock &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by the firms and companies named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "who-trades.html"), html);
console.log("wrote research/who-trades.html", (html.length / 1024).toFixed(0) + " KB");
