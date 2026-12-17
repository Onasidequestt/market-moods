#!/usr/bin/env node
/* Builds research/congress-trades.html. The page reads data/congress-trades.json in the browser, so a data refresh
   (python3 research-src/congress-trades/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "What Members of Congress Report Trading";
const desc = "The stock trades that members of the U.S. House and Senate report under the STOCK Act: which companies they bought and sold most, how much they trade month by month, how long reports take, and every reported trade by member and by company, with links to the official reports. A record, not a recommendation.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/congress-trades.html">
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
${siteHeader(false, false)}
<main id="main">
<section class="sm-hero"><div class="wrap">
  <p class="eyebrow">Research tool</p>
  <h1>What Members of Congress Report Trading</h1>
  <p class="deck">Members of the House and Senate must report trades in stocks, bonds and other securities by themselves, their spouses and their dependent children within 45 days. This page reads those public reports from both chambers and shows what was traded, how often, and how long the reports took.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <p class="ct-cover" id="cover"></p>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest reports<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#months" style="text-decoration:none"><span class="sm-lab">Trades reported, last 12 months</span><span class="sm-num" id="g-tr"></span><p class="say" id="g-tr-say"></p><p class="delta" id="g-tr-delta"></p><span class="go">See it month by month &rsaquo;</span></a>
    <a class="card sm-tile" href="#companies" style="text-decoration:none"><span class="sm-lab">Company traded by the most members</span><span class="sm-num" id="g-co"></span><p class="say" id="g-co-say"></p><span class="go">See the companies &rsaquo;</span></a>
    <a class="card sm-tile" href="#timing" style="text-decoration:none"><span class="sm-lab">Reported within 45 days, House · Senate</span><span class="sm-num" id="g-lag"></span><p class="say" id="g-lag-say"></p><span class="go">See how long reports take &rsaquo;</span></a>
  </div>
  <p class="ct-cover" id="g-paper"></p>
</div>

<section class="sm-sec" id="companies" aria-labelledby="h-companies"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-companies">Which companies did members buy and sell most in the last 12 months?</h2>
  <p class="lede">Each report lists the asset, the date, whether it was a purchase or a sale, and the amount as a range, such as $1,001 to $15,000. The exact amount is not reported, so this page counts trades and the members who made them. Many trades are a spouse’s, or are made by a financial adviser in a managed account; the report does not say who decided.</p>
  <div class="card sm-panel sm-board ct-cos"><h3>S&amp;P 500 companies traded by the most members</h3><p class="cap" id="cos-cap"></p>
    <ul class="sm-key" id="cos-key"></ul>
    <ol class="sm-rows" id="cos"></ol>
    <p class="cap" id="cos-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">This is a record of what members reported, not a recommendation. A report does not say why a trade was made, and a trade is no sign that a stock will rise or fall.</p>
    <details class="sm-d"><summary>See the 100 companies with the most members trading as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Company</th><th class="n">Members</th><th class="n">Purchases</th><th class="n">Sales</th><th class="n">House / Senate members</th><th class="n">Amounts, low to high</th></tr></thead><tbody id="cos-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Everything members reported trading, last 12 months</h3><p class="cap">Number of trades by kind of asset. A trade counts toward an S&amp;P 500 company only when the report calls it a stock and gives a ticker symbol that matches the company’s name.</p>
    <ul class="ct-kinds" id="kinds"></ul></div>
</div></section>

<section class="sm-sec" id="months" aria-labelledby="h-months"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-months">How much do members trade, month by month?</h2>
  <p class="lede">Every reported trade, counted in the month it was made. This includes stocks, funds, bonds, options and everything else on the reports. One line on a report is one trade.</p>
  <div class="card sm-panel"><h3>Trades reported, by month of the trade</h3><p class="cap" id="mon-cap"></p>
    <ul class="sm-key" id="mon-key"></ul>
    <div class="sm-chart" id="mon"></div>
    <p class="cap" id="mon-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See every month as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Month</th><th class="n">House trades</th><th class="n">Senate trades</th><th class="n">House members trading</th><th class="n">Senators trading</th><th class="n">Purchases</th><th class="n">Sales</th></tr></thead><tbody id="mon-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Members who reported at least one trade, by month</h3><p class="cap">Each member counts once a month, however many trades they reported.</p>
    <ul class="sm-key" id="who-key"></ul>
    <div class="sm-chart" id="who"></div>
    <p class="cap" id="who-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="timing" aria-labelledby="h-timing"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-timing">How long after a trade do reports arrive?</h2>
  <p class="lede">The STOCK Act gives members 30 days from learning of a trade, and no more than 45 days from the trade itself, to report it. Here are the days from each trade to the day its report was filed.</p>
  <div class="card sm-panel"><h3>Days from trade to report</h3><p class="cap" id="lag-cap"></p>
    <ul class="sm-key" id="lag-key"></ul>
    <ul class="ct-lags" id="lag"></ul>
    <p class="cap" id="lag-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">A report filed after 45 days is not by itself proof of a broken rule. A member may learn of a trade late, for example one made by an adviser or a spouse; the 30-day clock starts then. Late reports carry a $200 fee, which the ethics committees can waive, and the record shown here does not say whether a fee was paid or waived.</p>
    <details class="sm-d"><summary>See the counts as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Days from trade to report</th><th class="n">House trades</th><th class="n">Share</th><th class="n">Senate trades</th><th class="n">Share</th></tr></thead><tbody id="lag-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="member" aria-labelledby="h-member"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-member">What has one member reported?</h2>
  <p class="lede">Every trade read from one member’s reports since 2021, newest first. Names are shown without titles such as “Hon.” or “Mrs.”; a member who served in both the House and the Senate appears once. Each date links to the official report.</p>
  <div class="card sm-panel">
    <label class="ct-find">Find a member <input type="search" id="mfind" placeholder="Name or state" autocomplete="off" spellcheck="false"></label>
    <ul class="ct-sug" id="msug"></ul>
    <p class="cap" id="m-count" style="margin-top:12px"></p>
    <p class="cap" id="m-paper" style="margin-top:6px"></p>
    <div class="ct-one" id="m-one" aria-live="polite" hidden><h4 id="m-h"></h4><p class="ct-where" id="m-sub"></p><p class="cap" id="m-sum"></p><p class="cap" id="m-own"></p>
      <p class="cap ct-stand">Many members’ trades are made by an adviser or inside a managed account or trust. The reports do not say who decided.</p>
      <div class="sm-scroll"><table class="sm-tbl"><thead id="m-head"><tr><th>Trade date</th><th>Asset, as reported</th><th>Owner</th><th>Trade</th><th class="n">Amount range</th></tr></thead><tbody id="m-tbl"></tbody></table></div>
      <p class="cap" id="m-more" style="margin-top:10px"></p>
      <p class="cap" style="margin-top:6px">Owner is whose account the report puts the trade in: the member (Self), a spouse, a joint account, or a dependent child. A count of trades says nothing about skill or results; this page does not track gains or losses.</p></div>
  </div>
</div></section>

<section class="sm-sec" id="company" aria-labelledby="h-company"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-company">Who reported trading one company?</h2>
  <p class="lede">Every trade in one S&amp;P 500 company’s stock read from members’ reports since 2021, newest first.</p>
  <div class="card sm-panel">
    <label class="ct-find">Find a company <input type="search" id="cfind" placeholder="Name or symbol" autocomplete="off" spellcheck="false"></label>
    <ul class="ct-sug" id="csug"></ul>
    <p class="cap" id="c-note" style="margin-top:10px"></p>
    <p class="cap" style="margin-top:12px">Or pick one of the companies traded by the most members in the last 12 months:</p>
    <div class="ct-chips" id="cmost"></div>
    <div class="ct-one" aria-live="polite"><h4 id="c-h"></h4><p class="cap" id="c-sum"></p>
      <div class="sm-scroll"><table class="sm-tbl"><thead id="c-head"><tr><th>Trade date</th><th>Member</th><th>Owner</th><th>Trade</th><th class="n">Amount range</th></tr></thead><tbody id="c-tbl"></tbody></table></div>
      <p class="cap" id="c-more" style="margin-top:10px"></p></div>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are the members’ own reports, as filed with the Clerk of the House and the Secretary of the Senate. They show what was traded, when, and in what range of dollars. They do not show why, who made the decision, or how it turned out.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Exact amounts. Reports give only a range. Totals on this page are a low and a high bound; a range with no top, such as “over $50,000,000”, adds only its low end, marked “+”. A few filers give an exact amount instead of a range; it is used as given.</li>
      <li>Reports filed on paper. They are scanned images and are not read; they are listed below with links, and left out of every count. No trade is guessed.</li>
      <li>Who decided. Many trades are a spouse’s, or are made by an adviser or in a managed account. The report does not say.</li>
      <li>Gains, losses and motives. This page does not compare trades with later prices, and nothing here suggests that any trade used information that was not public.</li>
      <li>Ticker symbols are typed in by the filer and are sometimes missing or wrong. A trade counts toward an S&amp;P 500 company only when the symbol and the company name agree; the rest are counted under other assets. Companies are today’s S&amp;P 500 list, so a company that left the index is counted under other stocks.</li>
      <li>Some older House reports print small capital letters that come out in mixed case, so a few asset names read oddly, such as “HlTH”. They are shown as read.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>House: every Periodic Transaction Report in the Clerk’s yearly index since 2021. Typed reports are read line by line from the PDF, using the position of each column. Senate: every Periodic Transaction Report by a senator on the Senate’s eFD site since 2021, read from its table.</li>
      <li>A trade is one line on a report. Purchases and sales are counted; exchanges are shown in the lookups but not counted as either. “Sold” includes partial sales.</li>
      <li>Names are shown without titles (Hon., Mrs., Dr.) and with suffixes such as Jr. at the end. Spellings of one person’s name that differ between reports, or between the House and the Senate, are joined when the last name and state match and the first names share a word or an initial; every join is listed in the source code’s merges file and was read by hand.</li>
      <li>Reports can be amended. When a later report by the same member lists the same trade again (same date, asset, owner, type and range), it counts once, from the earliest report.</li>
      <li>Days to report run from the trade date to the date the report was filed. Trades whose date falls after the filing date, or before 2012, are typing errors on the report: kept in the lookups, left out of the counts.</li>
      <li>The last 12 months are trade dates up to the newest report read. Recent months fill in as reports arrive. The page refreshes itself each weekday.</li></ul>
      <p class="cap" id="m-counts"></p>
      <details class="sm-d"><summary id="paper-sum">See the reports that were not read</summary><ul class="ct-paper" id="paper"></ul></details></div>
    <div class="card note"><h3>Sources and terms of use</h3><ul>
      <li><a href="https://disclosures-clerk.house.gov/FinancialDisclosure" target="_blank" rel="noopener">Clerk of the U.S. House, Financial Disclosure Reports</a>: the yearly index of filings and each report as a PDF.</li>
      <li><a href="https://efdsearch.senate.gov/search/" target="_blank" rel="noopener">U.S. Senate, Electronic Financial Disclosures (eFD)</a>: each senator’s Periodic Transaction Reports.</li>
      <li><a href="https://www.govinfo.gov/app/details/PLAW-112publ105" target="_blank" rel="noopener">STOCK Act of 2012 (Public Law 112-105)</a>, which set the 45-day rule.</li>
      <li>Both sites quote the law on how the reports may be used. <a href="https://www.govinfo.gov/link/uscode/5/13107?type=usc&amp;year=mostrecent&amp;link-type=html" target="_blank" rel="noopener">5 U.S.C. § 13107(c)(1)</a> reads:</li></ul>
      <p class="ct-terms">“It shall be unlawful for any person to obtain or use a report— (A) for any unlawful purpose; (B) for any commercial purpose, other than by news and communications media for dissemination to the general public; (C) for determining or establishing the credit rating of any individual; or (D) for use, directly or indirectly, in the solicitation of money for any political, charitable, or other purpose.”</p>
      <p class="cap">This page is free, carries no advertising and shows the record to the general public for education. Do not use these reports, or this page, for any of the purposes above.</p></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="insiders.html">See when company insiders buy and sell &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by the U.S. House, the U.S. Senate, or the people and companies named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "congress-trades.html"), html);
console.log("wrote research/congress-trades.html", (html.length / 1024).toFixed(0) + " KB");
