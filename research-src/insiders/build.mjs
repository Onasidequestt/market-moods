#!/usr/bin/env node
/* Builds research/insiders.html. The page reads data/insiders.json in the browser, so a data refresh
   (python3 research-src/insiders/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "When Insiders Buy and Sell";
const desc = "Where the officers, directors and large owners of S&P 500 companies bought or sold their own company’s stock, where several insiders bought at once, and how buying and selling compare month by month. Built from SEC Form 4 filings. A record, not a recommendation.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/insiders.html">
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
  <h1>When Insiders Buy and Sell</h1>
  <p class="deck">The people who run a company must tell the SEC within two business days when they buy or sell its stock. This page reads those reports for every S&amp;P 500 company and shows who bought, who sold, and how much.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest filings<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#months" style="text-decoration:none"><span class="sm-lab">People who bought, last 12 months</span><span class="sm-num" id="g-buy"></span><p class="say" id="g-buy-say"></p><p class="delta" id="g-buy-delta"></p><span class="go">See it month by month &rsaquo;</span></a>
    <a class="card sm-tile" href="#groups" style="text-decoration:none"><span class="sm-lab">Companies where three or more bought</span><span class="sm-num" id="g-clu"></span><p class="say" id="g-clu-say"></p><span class="go">See the companies &rsaquo;</span></a>
    <a class="card sm-tile" href="#months" style="text-decoration:none"><span class="sm-lab">Sales marked as planned</span><span class="sm-num" id="g-plan"></span><p class="say" id="g-plan-say"></p><span class="go">See buying and selling &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="groups" aria-labelledby="h-groups"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-groups">Where did several insiders buy at the same time?</h2>
  <p class="lede">An insider is an officer, a director, or an owner of more than 10% of a company. Most of what they report is pay in stock, or stock handed back to cover tax. This page counts only what they report as a purchase or a sale, usually on the stock market, sometimes in a private or block trade. Purchases the filing calls automatic, such as reinvested dividends, are left out. Here are the companies where three or more different insiders bought within 90 days of each other.</p>
  <div class="card sm-panel"><h3>Three or more insiders buying within 90 days</h3><p class="cap">Latest first; groups whose purchases all fell on one day come last. Each card shows one stretch of buying, with the dollars each person paid.</p>
    <ul class="in-clus" id="clu"></ul>
    <button class="btn sm-all" type="button" id="clu-all"></button>
    <p class="cap" id="clu-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">This is a record of what insiders did, not a recommendation. A filing does not state why anyone bought, and a purchase is no promise of a good result. Some purchases ran under a trading plan set up months earlier; they are marked. Purchases on a single day by several directors can be a company program rather than separate choices.</p>
    <details class="sm-d"><summary>See every group as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Company</th><th>Purchases between</th><th class="n">Insiders</th><th class="n">Dollars</th></tr></thead><tbody id="clu-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="largest" aria-labelledby="h-largest"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-largest">Who bought the most, and how much?</h2>
  <p class="lede">The insiders who paid the most for their own company&rsquo;s stock in the last 12 months. Names and roles are as given in the filings. Large owners, such as investment firms, often buy the most, so you can also see officers and directors alone. When a company or fund files together with the people who control it, the company or fund is named as the buyer.</p>
  <div class="card sm-panel sm-board in-big"><h3>The 15 largest buyers</h3><p class="cap" id="big-cap"></p>
    <div class="in-seg" id="big-mode" role="group" aria-label="Which insiders to show"><button type="button" data-m="all">All insiders</button><button type="button" data-m="od">Officers and directors only</button></div>
    <ol class="sm-rows" id="big"></ol>
    <p class="cap" id="big-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">A 10% owner can be a person, a family trust or an investment firm. A joint report counts once. “About” marks dollars estimated from the price range in a footnote; a “+” means some shares had no price and are left out of the dollars.</p>
    <details class="sm-d"><summary>See the 40 largest buyers as a table</summary><div class="sm-scroll"><table class="sm-tbl in-tbl"><thead><tr><th>Insider</th><th>Role</th><th>Company</th><th>Trade dates</th><th class="n">Purchases</th><th class="n">Dollars</th></tr></thead><tbody id="big-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="months" aria-labelledby="h-months"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-months">Across the S&amp;P 500, how many insiders bought and how many sold each month?</h2>
  <p class="lede">Selling is far more common than buying, and it is routine: officers are paid largely in stock. The filings do not state a reason for a sale. Many sales run on a trading plan, instructions written months ahead under SEC Rule 10b5-1 that sell on a schedule. Some companies also report shares sold to cover tax on vested stock as ordinary sales, and those are counted here.</p>
  <div class="card sm-panel"><h3>Insiders who sold, month by month</h3><p class="cap" id="sells-cap"></p>
    <ul class="sm-key" id="sells-key"></ul>
    <div class="sm-chart" id="sells"></div>
    <p class="cap" id="mon-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">The peaks fall a few weeks after companies report quarterly results, when most companies let insiders trade. The plan box on the form only exists since April 2023, and it covers the whole filing, so a filing with one planned sale marks all its sales. Before then, plans show only when a footnote names them, so earlier months likely show fewer planned sellers than there were. Read the purple part as a rough measure.</p>
    <details class="sm-d"><summary>See every month as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Month</th><th class="n">Bought</th><th class="n">Dollars</th><th class="n">Sold</th><th class="n">Only by plan</th><th class="n">Dollars</th><th class="n">Sale dollars marked planned</th></tr></thead><tbody id="mon-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Insiders who bought, month by month</h3><p class="cap">Insiders who bought, and the number of companies where at least one did.</p>
    <ul class="sm-key" id="buys-key"></ul>
    <div class="sm-chart" id="buys"></div>
    <p class="cap" id="buys-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="lookup" aria-labelledby="h-lookup"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-lookup">What have insiders done at one company?</h2>
  <p class="lede">Every purchase and sale reported at one S&amp;P 500 company in the last 12 months, newest first, with a link to each filing.</p>
  <div class="card sm-panel">
    <label class="in-find">Find a company <input type="search" id="find" placeholder="Name or symbol" autocomplete="off" spellcheck="false"></label>
    <ul class="in-sug" id="sug"></ul>
    <p class="cap" style="margin-top:12px">Or pick one of the companies with the most insiders buying:</p>
    <div class="in-chips" id="most"></div>
    <div class="in-co" aria-live="polite"><h4 id="co-h"></h4><p class="cap" id="co-sum"></p>
      <div class="sm-scroll"><table class="sm-tbl"><thead id="co-head"><tr><th>Trade dates</th><th>Insider</th><th>Role</th><th>Trade</th><th class="n">Shares</th><th class="n">Dollars</th></tr></thead><tbody id="co-tbl"></tbody></table></div>
      <p class="cap" id="co-more" style="margin-top:10px"></p>
      <p class="cap" style="margin-top:6px">“Plan” means the filing marks the trade as made under a Rule 10b5-1 trading plan. Dollars are shares times the price the filing gives; a filing that spreads one day’s trades over many prices gives their average. “About” marks a price taken from a footnote’s price range.</p></div>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are the insiders’ own reports to the SEC. They show what was bought and sold, by whom and at what price. They do not show why.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is missing</h3><ul>
      <li>Everything other than purchases and sales of common stock: grants, option exercises, gifts, shares withheld for tax, and trades in options or preferred stock. Purchases a footnote calls automatic (reinvested dividends, employee stock purchase plans, shares taken in place of a cash retainer or fees) are left out too; ones the filing does not label that way are still counted.</li>
      <li>The reason for a trade. The filings do not state one.</li>
      <li>Insiders of companies outside the S&amp;P 500, and large investors who are not insiders. Funds report their holdings separately each quarter.</li>
      <li>Very late or misfiled reports. A trade reported late appears under its trade date once it is filed, except in months more than 13 months old, which are not recomputed. Prices are as filed. A price far from the other prices filed for the same stock that month is treated as a typing error: the trade still counts, its dollars do not.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Only Form 4 rows with transaction code P (purchase on the market or in a private deal) or S (sale, the same) of common stock count. Of the dollars, most of the buying and part of the selling is by owners of more than 10%, often in large block trades; the headline splits them from officers and directors.</li>
      <li>Several rows of one kind in one filing add up to one trade, dated from its first to its last day. A trade reported jointly by several owners, in one filing or in several identical ones that name a common owner, counts once. It is shown under the company or fund if one is named, otherwise under an officer or director. Related filers who each report the same trade (a fund and its manager, a trust and the company that holds for it, spouses with shared holdings) count once too, shown under the company or fund with “also reported by” naming the others; they are matched only when the filings report the same holdings after the trade, so people who each sell identical amounts on the same day from their own holdings stay separate. Purchases or sales between a person and their own trust or accounts (a move of shares the person already controlled, by substitution, a matching purchase and sale of the same shares at the same price in one filing, or shares contributed to an exchange fund for units of the fund) are left out; a sale a footnote says was made in the market stays in, whatever trust the shares came from. People’s names keep the filed order with capitals adjusted; company and fund names are shown as filed. When a fund or 10% owner reports as one trade the total of two or more same-day trades already shown for the same company, such as a parent of family partnerships that each report their own sale, that total is left out. An amended filing (4/A) replaces the earlier report for the same person, company and period. “People” counts each reporting owner once, across companies.</li>
      <li>A trade is marked as planned when the filing ticks the Rule 10b5-1 box or a footnote on it names the rule. The box covers the whole filing and exists only since April 2023, so the planned share of sales is an upper bound in recent years and relies on footnotes before. A row with no price takes the midpoint of a price range in its footnote when there is one; otherwise its dollars are left out.</li>
      <li>“Three or more bought” means three or more different people buying at one company within any 90-day span; overlapping spans join into one group, so a group can run longer than 90 days. A company can have more than one group in a year.</li>
      <li>Filings up to the end of the newest quarterly SEC file come from that file. Newer filings are read one by one from EDGAR. The page refreshes itself each weekday.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets" target="_blank" rel="noopener">SEC, Insider Transactions Data Sets</a>, every Form 3, 4 and 5, one file per quarter.</li>
      <li><a href="https://www.sec.gov/Archives/edgar/daily-index/" target="_blank" rel="noopener">SEC EDGAR daily indexes</a> and the Form 4 filings they list, for the weeks since.</li>
      <li><a href="https://www.sec.gov/files/company_tickers.json" target="_blank" rel="noopener">SEC company tickers</a>, to match each company to its filings.</li>
      <li><a href="https://www.sec.gov/files/forms-3-4-5.pdf" target="_blank" rel="noopener">SEC, Forms 3, 4 and 5 explained</a>, including the transaction codes.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="smart-money.html">See where the smart money agrees &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by the firms, companies and people named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "insiders.html"), html);
console.log("wrote research/insiders.html", (html.length / 1024).toFixed(0) + " KB");
