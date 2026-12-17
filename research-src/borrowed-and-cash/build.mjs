#!/usr/bin/env node
/* Builds research/borrowed-and-cash.html. The page reads data/borrowed-and-cash.json in the browser, so a data refresh
   (python3 research-src/borrowed-and-cash/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Margin Debt and Money Market Funds";
const desc = "How much investors have borrowed from their brokers against their stocks, and how much sits in money market funds, since 1997, in dollars and against the value of the whole U.S. stock market. Built from FINRA and Federal Reserve data. Not investment advice.";
const A = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/borrowed-and-cash.html">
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
  <p class="deck">Two numbers that are often quoted and rarely shown plainly: the money investors have borrowed from their brokers against their stocks, and the money parked in cash-like funds. Each is shown in dollars and against the value of the whole U.S. stock market, so you can see whether a level is large or only the result of everything being bigger.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <p class="bc-note bc-top">Everything on this page is a record of how much was borrowed and how much was held. It is not a forecast and not a recommendation, and no level shown here says what prices will do next.</p>
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#ratio-sec" style="text-decoration:none"><span class="sm-lab">Margin debt, share of the market</span><span class="sm-num" id="g-m"></span><p class="say" id="g-m-say"></p><p class="delta" id="g-m-delta"></p><span class="go">See it since 1997 &rsaquo;</span></a>
    <a class="card sm-tile" href="#funds" style="text-decoration:none"><span class="sm-lab">Money market funds</span><span class="sm-num" id="g-f"></span><p class="say" id="g-f-say"></p><span class="go">See who holds it &rsaquo;</span></a>
    <a class="card sm-tile" href="#brokers" style="text-decoration:none"><span class="sm-lab">Customers&rsquo; cash at brokers</span><span class="sm-num" id="g-c"></span><p class="say" id="g-c-say"></p><span class="go">See it next to the borrowing &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="ratio-sec" aria-labelledby="h-ratio"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-ratio">How much have investors borrowed against their stocks?</h2>
  <p class="lede">Buying &ldquo;on margin&rdquo; means borrowing from your broker to buy securities, with the securities you hold as the pledge. The amount owed is called margin debt. Brokers report the total each month to FINRA, the body that oversees U.S. brokers. When stock prices rise, the same shares can back more borrowing, so margin debt tends to rise with the market. That is why this page leads with margin debt as a share of the market&rsquo;s value and shows the dollars second.</p>
  <div class="card sm-panel"><h3>Margin debt as a share of the value of U.S. stocks</h3><p class="cap">Monthly, end of month. Margin debt divided by the value of all U.S. publicly traded stocks.</p>
    <ul class="sm-key" id="ratio-key"></ul>
    <div class="sm-chart" id="ratio"></div>
    <p class="cap" id="ratio-read" style="margin-top:14px"></p>
    <p class="cap" id="ratio-how" style="margin-top:8px"></p>
    <details class="sm-d"><summary>See each year end as a table</summary><div class="sm-scroll"><table class="sm-tbl bc-tbl"><thead><tr><th>Month</th><th class="n">Margin debt</th><th class="n">Stock market value</th><th class="n">Share</th></tr></thead><tbody id="ratio-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Margin debt in dollars</h3><p class="cap">Monthly, end of month. &ldquo;Adjusted for inflation&rdquo; restates each month in today&rsquo;s dollars using the consumer price index.</p>
    <div class="bc-pick" id="usd-pick" role="group" aria-label="Choose dollars as reported or adjusted for inflation"></div>
    <ul class="sm-key"><li><i class="ln" style="background:var(--c-hedge)"></i>Margin debt</li></ul>
    <div class="sm-chart" id="usd"></div>
    <p class="cap" id="usd-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">The dashed line marks February 2010, when FINRA began collecting these figures from all its member firms under one rule (Rule 4521). Before that, the New York Stock Exchange and FINRA each gathered similar figures from their own members, so the earlier numbers are close but not exactly the same measure. The older, widely quoted NYSE margin debt series is a different count and is not joined on here.</p></div>
</div></section>

<section class="sm-sec" id="growth" aria-labelledby="h-growth"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-growth">How fast has borrowing grown or shrunk, next to the market itself?</h2>
  <p class="lede">The percent change over the previous 12 months, for margin debt and for the value of U.S. stocks. When the two lines move together, most of the change in borrowing is the market&rsquo;s own rise or fall.</p>
  <div class="card sm-panel"><h3>Change over 12 months</h3><p class="cap">Monthly. Above zero, higher than a year earlier; below zero, lower.</p>
    <ul class="sm-key"><li><i class="ln" style="background:var(--c-hedge)"></i>Margin debt</li><li><i class="ln" style="background:var(--c-rest)"></i>Stock market value</li></ul>
    <div class="sm-chart" id="yoy"></div>
    <p class="cap" id="yoy-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See each year end as a table</summary><div class="sm-scroll"><table class="sm-tbl bc-tbl"><thead><tr><th>12 months to</th><th class="n">Margin debt</th><th class="n">Stock market value</th></tr></thead><tbody id="yoy-tbl"></tbody></table></div></details>
</div>
</div></section>

<section class="sm-sec" id="funds" aria-labelledby="h-funds"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-funds">How much sits in money market funds, and whose money is it?</h2>
  <p class="lede">A money market fund is a fund that holds very short-term, low-risk loans such as Treasury bills, and is used much like a bank account. People often call this &ldquo;cash on the sidelines.&rdquo; The phrase misleads: every share bought is sold by someone else, so when one investor moves cash into stocks, the seller receives the same cash. Money cannot flow into the stock market as a whole; it only changes hands, apart from companies selling new shares or buying back their own.</p>
  <div class="card sm-panel"><h3>Money market fund assets as a share of the value of U.S. stocks</h3><p class="cap">Quarterly, end of quarter. Both figures are from the Federal Reserve&rsquo;s accounts of who owns what in the U.S. economy.</p>
    <ul class="sm-key"><li><i class="ln" style="background:var(--c-funds)"></i>Money market funds, share of the market</li></ul>
    <div class="sm-chart" id="mmf"></div>
    <p class="cap" id="mmf-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See each year end as a table</summary><div class="sm-scroll"><table class="sm-tbl bc-tbl"><thead><tr><th>Quarter</th><th class="n">Money market funds</th><th class="n">Stock market value</th><th class="n">Share</th></tr></thead><tbody id="mmf-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Retail funds and money not in retail funds, in dollars</h3><p class="cap">Quarterly. Retail funds are those sold to individuals, as counted by the Federal Reserve for its money supply figures. The second line is the Fed&rsquo;s total for all money market funds minus the retail part: money not in retail funds, mostly institutions&rsquo;.</p>
    <ul class="sm-key" id="who-key"></ul>
    <div class="sm-chart" id="who"></div>
    <p class="cap" id="who-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See each year end as a table</summary><div class="sm-scroll"><table class="sm-tbl bc-tbl"><thead><tr><th>Quarter</th><th class="n">Retail funds</th><th class="n">Not in retail funds</th><th class="n">Retail share</th></tr></thead><tbody id="who-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="brokers" aria-labelledby="h-brokers"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-brokers">How much cash do customers keep at their brokers, next to what they have borrowed?</h2>
  <p class="lede">Customers&rsquo; cash at brokers, which FINRA calls free credit balances, is money sitting uninvested in brokerage accounts that the customer can withdraw. It is a different thing from money market funds, which are separate funds. Both are shown here as reported by brokers to FINRA, in dollars.</p>
  <div class="card sm-panel"><h3>Borrowed and customers&rsquo; cash at brokers</h3><p class="cap">Monthly, end of month.</p>
    <ul class="sm-key" id="brk-key"></ul>
    <div class="sm-chart" id="brk"></div>
    <p class="cap" id="brk-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See each year end as a table</summary><div class="sm-scroll"><table class="sm-tbl bc-tbl"><thead><tr><th>Month</th><th class="n">Borrowed</th><th class="n">Cash, cash accounts (all customer cash before 2010)</th><th class="n">Cash, margin accounts</th><th class="n">Cash per $1 owed</th></tr></thead><tbody id="brk-tbl"></tbody></table></div></details>
    <p class="cap" style="margin-top:8px">Until January 2010 FINRA reported customers&rsquo; cash in cash accounts and in margin accounts as one number; the table shows it in the first column for those years.</p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are totals across all brokers and all funds. They show how much was borrowed and how much was held, not who did it or why. They are a record of activity, not a reading of what investors think and not a signal to buy or sell.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Other borrowing. Margin debt counts only loans in brokerage margin accounts. Investors also borrow through bank loans, options, futures and funds that borrow, none of which is here.</li>
      <li>Who borrowed. A few large accounts or many small ones look the same in a total.</li>
      <li>Timeliness. FINRA publishes each month about three weeks after it ends; the Federal Reserve&rsquo;s quarterly figures come out about ten weeks after the quarter.</li>
      <li>A clean split of fund owners. The Fed no longer publishes institutional fund totals on their own, so the amount not in retail funds is a difference between two counts and can include some individuals&rsquo; money.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Margin debt: FINRA&rsquo;s &ldquo;debit balances in customers&rsquo; securities margin accounts,&rdquo; end of month. Customers&rsquo; cash: its free credit balances in cash accounts plus in margin accounts.</li>
      <li>Value of the stock market: the Federal Reserve&rsquo;s market value of all U.S. publicly traded stocks, each quarter end. Months in between are estimates: the last quarter&rsquo;s value moved by the price change of the SPDR S&amp;P 500 ETF (SPY), a fund that tracks 500 large U.S. companies.</li>
      <li>Money market funds: the Federal Reserve&rsquo;s total financial assets of money market funds. Retail funds: the Fed&rsquo;s monthly retail money fund figure (not seasonally adjusted) for the last month of each quarter. That figure is a monthly average, while the total is an end-of-quarter count. Retail and institutional fund figures have a break in 2016, when new SEC money fund rules led funds to be reclassified, so the retail share before and after is not strictly comparable.</li>
      <li>Inflation: the consumer price index for all urban consumers from the Bureau of Labor Statistics.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li>${A("https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics", "FINRA, Margin Statistics")}, monthly since January 1997.</li>
      <li>${A("https://www.federalreserve.gov/releases/z1/", "Federal Reserve, Financial Accounts of the United States (Z.1)")}: public corporate equities (all domestic sectors) and money market funds&rsquo; total financial assets.</li>
      <li>${A("https://www.federalreserve.gov/releases/h6/", "Federal Reserve, Money Stock Measures (H.6)")}: retail money market funds, via ${A("https://fred.stlouisfed.org/series/RMFNS", "FRED")}.</li>
      <li>${A("https://fred.stlouisfed.org/series/CPIAUCSL", "Bureau of Labor Statistics consumer price index, via FRED")}.</li>
      <li>SPY month-end prices from Yahoo Finance, used only for the estimated months. The page refreshes itself each month.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="foreign-holders.html">See foreign investors in U.S. stocks &rsaquo;</a><a class="btn" href="who-trades.html">See who trades &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of borrowing and holdings, not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by FINRA or the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "borrowed-and-cash.html"), html);
console.log("wrote research/borrowed-and-cash.html", (html.length / 1024).toFixed(0) + " KB");
