#!/usr/bin/env node
/* Builds research/options-activity.html. The page reads data/options-activity.json in the browser, so a data refresh
   (python3 research-src/options-activity/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "How Many Options Change Hands";
const desc = "How many option contracts trade in the U.S. each day and how that has grown since 1973; the split between stock, fund and index options and between calls and puts; S&P 500 index options and same-day contracts; and option volume next to share volume. Built from OCC and Cboe data. Not investment advice.";
const tbl = (id, cols) => `<details class="sm-d"><summary>See it as a table</summary><div class="sm-scroll"><table class="sm-tbl oa-tbl"><thead><tr>${cols.map((c, i) => `<th${i ? ' class="n"' : ""}>${c}</th>`).join("")}</tr></thead><tbody id="${id}"></tbody></table></div></details>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/options-activity.html">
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
  <p class="deck">An option is a contract that gives its buyer the right to buy (a call) or sell (a put) a stock, fund or index at a set price until a set date. Here is the public record of how much of it trades.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#growth" style="text-decoration:none"><span class="sm-lab">Contracts on a typical day</span><span class="sm-num" id="g-adv"></span><p class="say" id="g-adv-say"></p><p class="delta" id="g-adv-delta"></p><span class="go">See the growth since 1973 &rsaquo;</span></a>
    <a class="card sm-tile" href="#sameday" style="text-decoration:none"><span class="sm-lab">S&amp;P 500 index options</span><span class="sm-num" id="g-spx"></span><p class="say" id="g-spx-say"></p><span class="go">See S&amp;P 500 index options &rsaquo;</span></a>
    <a class="card sm-tile" href="#shares" style="text-decoration:none"><span class="sm-lab">Options next to shares</span><span class="sm-num" id="g-sh"></span><p class="say" id="g-sh-say"></p><span class="go">See how this is counted &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="growth" aria-labelledby="h-growth"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-growth">How many option contracts trade on a typical day?</h2>
  <p class="lede">Every listed option trade in the U.S. is cleared by one company, the Options Clearing Corporation (OCC), which stands between buyer and seller. Its count covers every U.S. options exchange. One contract usually covers 100 shares, but a contract count is not a dollar amount: a contract that expires this afternoon and one that runs for two years each count as one.</p>
  <div class="card sm-panel"><h3>Average contracts per trading day, each year</h3><p class="cap">All U.S. options exchanges, in millions of contracts. The current year is lighter because it is not finished. Early years are too small to see at this scale; the table has every year.</p>
    <div class="oa-chart" id="years"></div>
    <p class="cap" id="years-read" style="margin-top:14px"></p>
    ${tbl("years-tbl", ["Year", "Per day", "Trading days", "Whole year"])}</div>
  <div class="card sm-panel"><h3>The last year, day by day</h3><p class="cap" id="days-cap"></p>
    <div class="sm-chart" id="days"></div>
    <p class="cap" id="days-read" style="margin-top:14px"></p>
    ${tbl("days-tbl", ["Day", "All options", "Stock and fund", "Index"])}</div>
</div></section>

<section class="sm-sec" id="mix" aria-labelledby="h-mix"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-mix">What is traded: stocks, funds or indexes, calls or puts?</h2>
  <p class="lede">Options on a single company&rsquo;s stock and options on an exchange-traded fund work the same way, and OCC counts them together. Index options are a different kind of contract: they are on a number, such as the S&amp;P 500, are settled in cash, and one contract is usually far larger.</p>
  <div class="card sm-panel"><h3>Stock and fund options, and index options</h3><p class="cap">Average contracts per trading day each month since 2008, all U.S. exchanges, in millions.</p>
    <ul class="sm-key" id="kind-key"></ul>
    <div class="sm-chart" id="kind"></div>
    <p class="cap" id="kind-read" style="margin-top:14px"></p>
    ${tbl("kind-tbl", ["Month", "Stock and fund", "Index", "Index share"])}</div>
  <div class="card sm-panel"><h3>Single stocks, funds and indexes on one exchange</h3><p class="cap">OCC does not split fund options from stock options. Cboe does, but only for its own main exchange, Cboe Options Exchange, which handles part of U.S. trading. Share of the contracts traded there each month since July 2012, when Cboe began counting the three apart. Fund options get their own color here because this is the only chart that separates them. The latest month is not finished.</p>
    <ul class="sm-key" id="cboe-key"></ul>
    <div class="sm-chart" id="cboe"></div>
    <p class="cap" id="cboe-read" style="margin-top:14px"></p>
    ${tbl("cboe-tbl", ["Month", "Single stock", "Fund", "Index", "Per day"])}</div>
  <div class="card sm-panel"><h3>Calls as a share of contracts</h3><p class="cap">Calls divided by calls plus puts each month since June 2017, the first full month OCC serves this split. All U.S. exchanges. Above the middle line, more calls traded than puts.</p>
    <ul class="sm-key" id="cp-key"></ul>
    <div class="sm-chart" id="cp"></div>
    <p class="cap" id="cp-read" style="margin-top:14px"></p>
    <p class="oa-note">Read this as a count, not a vote. Every contract has a buyer and a seller, so each call traded is also a call sold. Puts are bought both to bet on a fall and to protect shares already owned, the way insurance protects a house. The data cannot tell those apart, and it cannot tell whether a trade opened a new position or closed an old one. This is a record of activity, not a signal to buy or sell.</p>
    ${tbl("cp-tbl", ["Month", "Stock and fund: calls", "Stock and fund: puts", "Index: calls", "Index: puts"])}</div>
</div></section>

<section class="sm-sec" id="sameday" aria-labelledby="h-sameday"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-sameday">How much S&amp;P 500 option trading is in contracts that expire the same day?</h2>
  <p class="lede">S&amp;P 500 index options (SPX) trade only on Cboe Options Exchange; options on S&amp;P 500 futures trade elsewhere and are not counted here. For most of their history they expired once a month. Weekly expirations came later, and since 2022 there has been one every trading day, so on any day some contracts end at that afternoon&rsquo;s close. Traders call these &ldquo;zero days to expiration&rdquo; options.</p>
  <div class="card oa-fig"><span class="sm-num" id="z-num"></span><p id="z-say"></p>
    <p class="src">Source: <a href="https://www.cboe.com/tradable-products/0dte" target="_blank" rel="noopener">Cboe, 0DTE trading resources</a>. No public data says who trades these contracts, so we do not repeat claims about whether they are mostly individuals or professionals.</p></div>
  <div class="card sm-panel"><h3>S&amp;P 500 index options traded per day</h3><p class="cap">Average contracts per trading day each month since July 2012, all expirations together, on Cboe Options Exchange (the only place SPX options trade). The unfinished current month is left off. Standard and weekly contracts are included; the much smaller &ldquo;mini&rdquo; contract is not.</p>
    <div class="sm-chart" id="spx"></div>
    <p class="cap" id="spx-read" style="margin-top:14px"></p>
    ${tbl("spx-tbl", ["Month", "Per day", "Share of Cboe index options"])}</div>
</div></section>

<section class="sm-sec" id="shares" aria-labelledby="h-shares"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-shares">How does option trading compare with trading in the shares themselves?</h2>
  <p class="lede">One way to put the two side by side: count each stock or fund option contract as the 100 shares it covers, and set that against the shares that actually changed hands. It is a rough measure. Most options are never exercised, so the shares they stand for usually never change hands, and a contract far from today&rsquo;s price is counted the same as one close to it.</p>
  <div class="card sm-panel"><h3>Shares covered by stock and fund option contracts, as a share of shares traded</h3><p class="cap">Each finished month since 2010. Contracts from OCC (all U.S. options exchanges) times 100, against shares traded in U.S.-listed stocks and funds on every exchange and off-exchange venue (Cboe&rsquo;s market volume files). Index options are left out because they have no shares behind them.</p>
    <div class="sm-chart" id="ratio"></div>
    <p class="cap" id="ratio-read" style="margin-top:14px"></p>
    ${tbl("ratio-tbl", ["Month", "Shares in contracts, per day", "Shares traded, per day", "Ratio"])}</div>
</div></section>

<section class="sm-sec" id="busiest" aria-labelledby="h-busiest"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-busiest">Which were the busiest days on record?</h2>
  <p class="lede">OCC publishes day-by-day counts back to January 2008. Before that it publishes only yearly totals, so busy days such as the crash of October 1987 cannot be ranked here.</p>
  <div class="card sm-panel sm-board oa-days"><h3>The busiest days since 2008</h3><p class="cap" id="top-cap"></p>
    <ol class="sm-rows" id="top"></ol>
    <p class="cap" id="top-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are counts of contracts. They show how much options trading there is and of what kind. They do not show who traded, what the contracts were worth, or what anyone expected.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Who traded. Public records do not say whether a contract was traded by an individual or a professional, or whether it opened or closed a position.</li>
      <li>Dollars. A contract count treats a cheap contract that expires today the same as an expensive one that runs for two years.</li>
      <li>A history of same-day trading. Cboe states one figure on its website with no date and no history. Computing it ourselves would take a count of S&amp;P 500 volume by expiration date, which is not in Cboe&rsquo;s free daily files.</li>
      <li>Fund options across the whole market. OCC counts them with stock options; only Cboe&rsquo;s own exchange splits them out.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Two sources, never mixed in one line. OCC numbers cover every U.S. options exchange. Cboe numbers cover Cboe Options Exchange only, and each chart says which it uses.</li>
      <li>Contracts per day: contracts cleared in a year or month divided by the trading days in it. Years before 2008 come from OCC&rsquo;s yearly table; from 2008 they are summed from its daily file. OCC&rsquo;s &ldquo;index&rdquo; group also holds a small amount of currency options.</li>
      <li>Calls and puts: OCC&rsquo;s daily totals for stock and fund options and for index options, summed by month.</li>
      <li>Options next to shares: stock and fund option contracts per day times 100, divided by shares traded per day in the same month. It is rough: a few contracts cover other than 100 shares (mini contracts cover 10, and contracts adjusted after splits or mergers can differ), and the headline figure is the average of the last 12 finished months&rsquo; ratios.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.theocc.com/market-data/market-data-reports/volume-and-open-interest/historical-volume-statistics" target="_blank" rel="noopener">OCC, historical volume statistics</a> and <a href="https://www.theocc.com/market-data/market-data-reports/volume-and-open-interest/daily-volume" target="_blank" rel="noopener">daily volume</a>.</li>
      <li><a href="https://www.cboe.com/us/options/market_statistics/daily/" target="_blank" rel="noopener">Cboe, U.S. options daily market statistics</a>, and its <a href="https://www.cboe.com/us/options/market_statistics/historical_data/" target="_blank" rel="noopener">historical volume files</a>.</li>
      <li><a href="https://www.cboe.com/tradable-products/0dte" target="_blank" rel="noopener">Cboe, 0DTE trading resources</a>, for the same-day figure.</li>
      <li><a href="https://www.cboe.com/us/equities/market_statistics/historical_market_volume/" target="_blank" rel="noopener">Cboe, U.S. equities historical market volume</a>, for shares traded. The page refreshes itself after each trading day.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a><a class="btn" href="around-the-clock.html">See the market around the clock &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by OCC, Cboe or the other firms named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "options-activity.html"), html);
console.log("wrote research/options-activity.html", (html.length / 1024).toFixed(0) + " KB");
