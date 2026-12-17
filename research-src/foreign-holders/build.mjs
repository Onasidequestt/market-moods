#!/usr/bin/env node
/* Builds research/foreign-holders.html. The page reads data/foreign-holders.json in the browser, so a data refresh
   (python3 research-src/foreign-holders/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Foreign Investors in U.S. Stocks and Treasuries";
const desc = "How much of the U.S. stock market and of U.S. government debt is held by investors abroad, which countries hold the most, and whether they have been buying or selling, month by month. Built from U.S. Treasury and Federal Reserve data. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/foreign-holders.html">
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
  <h1>Foreign Investors in U.S. Stocks and Treasuries</h1>
  <p class="deck">How much of the U.S. stock market and of U.S. government debt is held abroad, where it is held, and whether foreign investors have been buying or selling, month by month.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#share" style="text-decoration:none"><span class="sm-lab">Treasuries held abroad</span><span class="sm-num" id="g-t"></span><p class="say" id="g-t-say"></p><p class="delta" id="g-t-delta"></p><span class="go">See it over time &rsaquo;</span></a>
    <a class="card sm-tile" href="#share" style="text-decoration:none"><span class="sm-lab">U.S. stocks held abroad</span><span class="sm-num" id="g-s"></span><p class="say" id="g-s-say"></p><span class="go">See the share since 1960 &rsaquo;</span></a>
    <a class="card sm-tile" href="#flows" style="text-decoration:none"><span class="sm-lab">Net buying, U.S. stocks</span><span class="sm-num" id="g-n"></span><p class="say" id="g-n-say"></p><span class="go">See it month by month &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="share-sec" aria-labelledby="h-share"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-share">How much of U.S. stocks and government debt do foreign investors hold?</h2>
  <p class="lede">A Treasury is a bond the U.S. government sells to borrow money. Investors outside the United States, from central banks to pension funds to individuals, hold a large part of these bonds and a smaller part of U.S. company shares.</p>
  <div class="card sm-panel" id="share"><h3>Share held by foreign investors, since 1960</h3><p class="cap">Quarterly. Foreign holdings divided by all U.S. stocks, or by all marketable Treasury debt (the bills, notes and bonds that can be bought and sold, including those the Fed holds). From the Federal Reserve&rsquo;s accounts of who owns what in the U.S. economy.</p>
    <ul class="sm-key" id="share-key"><li><i class="ln" style="background:var(--c-pens)"></i>Treasuries</li><li><i class="ln" style="background:var(--c-small)"></i>U.S. stocks</li></ul>
    <div class="sm-chart" id="share-chart"></div>
    <p class="cap" id="share-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">The Fed&rsquo;s quarterly Treasury share differs a little from the monthly figure at the top of the page, which divides the Treasury Department&rsquo;s own count of foreign holdings by its count of marketable debt held by the public. Both are rough measures: foreign holdings are valued at market prices, the debt at face value.</p>
    <details class="sm-d"><summary>See every fifth year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Quarter</th><th class="n">U.S. stocks</th><th class="n">Treasuries</th></tr></thead><tbody id="share-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Who abroad holds the Treasuries: governments or private investors</h3><p class="cap">Monthly, trillions of dollars. Governments includes central banks and government funds.</p>
    <ul class="sm-key" id="who-key"></ul>
    <div class="sm-chart" id="who"></div>
    <p class="cap" id="who-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the last 12 months as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Month</th><th class="n">Governments</th><th class="n">Everyone else</th><th class="n">All foreign</th><th class="n">Share of the debt</th></tr></thead><tbody id="who-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="holders" aria-labelledby="h-holders"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-holders">Which countries hold the most?</h2>
  <p class="lede">The Treasury Department counts holdings by the country where the account is kept, not by the country of the person or fund that owns them. A Japanese pension fund that holds its bonds through a bank in London shows up as the United Kingdom. So the financial centers on this list, places where much of the world keeps its accounts or runs its funds, can look bigger than what their own residents own, and some other countries can look smaller.</p>
  <div class="card sm-panel"><h3>Largest holders, by where the account is kept</h3><p class="cap" id="top-cap"></p>
    <div class="fh-pick" id="top-pick" role="group" aria-label="Choose stocks or Treasuries"></div>
    <div class="fh-list" id="top"></div>
    <p class="cap" id="top-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the list as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Country</th><th class="n">Held</th><th class="n">Share of foreign total</th><th>Financial center</th></tr></thead><tbody id="top-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>The largest holders of Treasuries since 2002</h3><p class="cap">Holdings at the end of each year, in dollars.</p>
    <ul class="sm-key" id="mfh-key"></ul>
    <div class="sm-chart" id="mfh"></div>
    <p class="cap" id="mfh-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">The Treasury Department revises these figures once a year with a full survey, and some years show a break where the method changed, such as the United Kingdom at the end of 2011.</p>
    <details class="sm-d"><summary>See the years as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Year end</th><th class="n">Japan</th><th class="n">China</th><th class="n">United Kingdom</th><th class="n">Belgium</th><th class="n">All foreign</th></tr></thead><tbody id="mfh-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="flows" aria-labelledby="h-flows"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-flows">Month by month, were foreign investors buying or selling?</h2>
  <p class="lede">A change in holdings mixes two things: buying and selling, and the rise or fall of prices on what is already held. The Treasury Department reports them separately. The bars below show only net purchases: what foreign investors bought from U.S. residents minus what they sold to them, with price changes left out.</p>
  <div class="card sm-panel"><h3 id="flow-h"></h3><p class="cap">Billions of dollars. Above zero, foreign investors bought more than they sold that month; below zero, they sold more.</p>
    <div class="fh-pick" id="flow-pick" role="group" aria-label="Choose stocks or Treasuries"></div>
    <div class="sm-chart fh-chart" id="flow" style="margin-top:12px"></div>
    <p class="cap" id="flow-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the last 12 months as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Month</th><th class="n">Net purchases</th><th class="n" id="flow-th-val">Price change</th><th class="n">Held at month end</th></tr></thead><tbody id="flow-tbl"></tbody></table></div></details>
    <p class="fh-note">These are monthly totals. They cannot show who traded on a given day or night, or whether foreign investors moved prices while U.S. markets were closed. For when prices move, hour by hour, see <a href="around-the-clock.html">The Market Around the Clock</a>.</p></div>
  <div class="card sm-panel"><h3>Buying or prices: what changed the holdings over the last 12 months</h3><p class="cap" id="why-cap"></p>
    <div class="fh-why" id="why"></div>
    <p class="cap" id="why-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">Other adjustments are the part of the change that buying and price changes do not explain. The Treasury Department&rsquo;s yearly survey and late reports can reset the figures. Treasury bills mature within a year and are counted at close to face value, so for Treasuries the price change covers notes and bonds only.</p></div>
</div></section>

<section class="sm-sec" id="movers" aria-labelledby="h-movers"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-movers">Who added and who sold the most over the last 12 months?</h2>
  <p class="lede">The same net purchases, added up country by country. Keep the account rule in mind: buying recorded in the Cayman Islands or the United Kingdom can be by funds and investors based elsewhere.</p>
  <div class="card sm-panel"><h3>Net purchases by country, last 12 months</h3><p class="cap" id="mv-cap"></p>
    <div class="fh-pick" id="mv-pick" role="group" aria-label="Choose stocks or Treasuries"></div>
    <div class="fh-two"><div><h4>Bought the most</h4><div class="fh-list" id="buy"></div></div><div><h4>Sold the most</h4><div class="fh-list" id="sell"></div></div></div>
    <p class="cap" id="mv-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See these countries as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Country</th><th class="n">Net purchases, 12 months</th><th class="n">Held now</th><th>Financial center</th></tr></thead><tbody id="mv-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These records show what foreign investors hold and what they bought and sold over each month. They cannot show who traded on a given night or who moved a price. That would take every trade with a name on it, which is not published.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>The final owner. Holdings and trades are recorded by the country where the account is kept. Financial centers such as the Cayman Islands, Luxembourg, Ireland, Belgium and the United Kingdom can look bigger than they are, and countries whose investors hold through them can look smaller.</li>
      <li>Timeliness. The Treasury Department publishes each month&rsquo;s figures about six weeks after it ends. The Federal Reserve&rsquo;s quarterly figures come out about ten weeks after the quarter.</li>
      <li>Timing within the month. A month&rsquo;s net purchases say nothing about which days or hours the trades took place.</li>
      <li>Older trades by country. The Treasury Department&rsquo;s current monthly tables carry net purchases from early 2023; holdings by country go back to 2020.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Foreign share of Treasuries, monthly: all foreign holdings of Treasury bills, notes and bonds (the Treasury Department&rsquo;s Major Foreign Holders total) divided by total marketable Treasury debt held by the public at the same month end. Holdings are at market value, the debt at face value, so read it as a rough measure.</li>
      <li>Foreign share since 1960: the Federal Reserve&rsquo;s holdings of the rest of the world divided by all U.S. corporate stock, and by all marketable Treasury debt.</li>
      <li>U.S. stocks by country include shares of U.S. funds. Net purchases are the Treasury Department&rsquo;s &ldquo;net U.S. sales to foreigners&rdquo;: purchases by foreigners minus their sales, with price changes reported separately.</li>
      <li>Financial centers marked on this page: places that mainly keep accounts or run funds for investors elsewhere. The list is ours, for reading the charts.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://home.treasury.gov/data/treasury-international-capital-tic-system" target="_blank" rel="noopener">U.S. Treasury, Treasury International Capital (TIC) system</a>: monthly tables of <a href="https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table1.txt" target="_blank" rel="noopener">U.S. securities held by foreign residents</a> and <a href="https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table3.txt" target="_blank" rel="noopener">Treasuries held by foreign residents</a>, by country.</li>
      <li><a href="https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table5.txt" target="_blank" rel="noopener">Major Foreign Holders of Treasury Securities</a> and its <a href="https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/mfhhis01.txt" target="_blank" rel="noopener">history file</a>.</li>
      <li><a href="https://fiscaldata.treasury.gov/datasets/monthly-statement-public-debt/" target="_blank" rel="noopener">U.S. Treasury, Monthly Statement of the Public Debt</a>.</li>
      <li><a href="https://www.federalreserve.gov/releases/z1/" target="_blank" rel="noopener">Federal Reserve, Financial Accounts of the United States (Z.1)</a>. The page refreshes itself each month.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="around-the-clock.html">See the market around the clock &rsaquo;</a><a class="btn" href="smart-money.html">See where the smart money agrees &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of holdings and trades, not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by the U.S. Treasury or the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "foreign-holders.html"), html);
console.log("wrote research/foreign-holders.html", (html.length / 1024).toFixed(0) + " KB");
