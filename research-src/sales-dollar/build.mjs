#!/usr/bin/env node
/* Builds research/sales-dollar.html. The page reads data/sales-dollar.json in the browser, so a data refresh
   (python3 research-src/sales-dollar/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Where a Dollar of Sales Goes";
const desc = "Each dollar of sales at large U.S. companies, split into costs, research, depreciation, interest, income taxes and profit, from their annual reports to the SEC. By year since 2010, by sector, and for any one company. Not investment advice.";
const SEC = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces";
const partsHead = `<th class="n">Running costs</th><th class="n">Research</th><th class="n">Depreciation</th><th class="n">Interest</th><th class="n">Income taxes</th><th class="n">Profit</th><th class="n">Other items</th>`;
// The one figure on the page that is typed in by hand, because Amazon tags the line with a tag of its own that the SEC
// company-facts file does not carry. From the income statement in Amazon's annual report for 2025 (filed 2026-02-06):
// "Technology and infrastructure" 108,521 ($ millions). Update it by hand when a newer annual report is used.
const AMZN = "$108.5 billion in 2025";
const AMZN_URL = "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000004/amzn-20251231.htm";
const srcLine = `<p class="sd-src">Source: annual reports (Form 10-K) filed with the U.S. Securities and Exchange Commission, read through the <a href="${SEC}" target="_blank" rel="noopener">SEC&rsquo;s EDGAR data service</a>. Shares and sums are our arithmetic. <span class="sd-thru"></span></p>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/sales-dollar.html">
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
  <h1>Where a Dollar of Sales Goes</h1>
  <p class="deck">Take every dollar that large U.S. companies bring in from customers. Their annual reports show how much of it goes to costs, lenders and income taxes, and how much is left as profit.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="card sd-lead" aria-labelledby="h-lead">
    <h2 id="h-lead">One dollar of sales, all companies together</h2>
    <p class="sd-big" id="lead-big"></p>
    <div id="lead-bar"></div>
    <ul class="sm-key" id="lead-key"></ul>
    <ul class="sd-says" id="lead-says"></ul>
    <p class="sd-cover" id="lead-cover"></p>
    ${srcLine}
  </div>
</div>

<section class="sm-sec" id="parts" aria-labelledby="h-parts"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-parts">What is in each part of the dollar?</h2>
  <p class="lede">Sales are the money a company takes in from customers in a year. Its annual report then lists what was charged against that money. This page sorts those lines into seven parts.</p>
  <div class="card sm-panel"><h3>The seven parts</h3><p class="cap" id="parts-cap"></p>
    <div class="sd-rows" id="rows"></div>
    <details class="sm-d"><summary>See the seven parts as a table, in millions of dollars</summary><div class="sm-scroll"><table class="sm-tbl sd-t"><thead><tr><th>Part</th><th class="n">Millions of dollars</th><th class="n">Per dollar of sales</th></tr></thead><tbody id="parts-tbl"></tbody></table></div></details>
    ${srcLine}</div>
</div></section>

<section class="sm-sec" id="profit" aria-labelledby="h-profit"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-profit">What happens to the profit?</h2>
  <p class="lede">Profit belongs to the shareholders. A company can pay it out as dividends, use it to buy back its own shares, or keep it in the business. The cash-flow statement in each annual report shows the payments. It also shows capital spending: cash spent on buildings, equipment and other property that lasts for years.</p>
  <div class="card sm-panel"><h3>Profit, payments to shareholders and capital spending</h3><p class="cap" id="cash-cap"></p>
    <div class="sd-rows" id="cash"></div>
    <p class="sd-read" id="cash-read"></p>
    <p class="sd-note">Dividends and buybacks are paid in cash during the year, and a company can pay out more than it earned that year by using cash it already had or by borrowing. So these lines can add up to more than profit.</p>
    ${srcLine}</div>
</div></section>

<section class="sm-sec" id="years" aria-labelledby="h-years"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-years">How has the split changed since 2010?</h2>
  <p class="lede">Companies began tagging the numbers in their reports for computers around 2009 and 2010, so the record starts there. To compare one year with another like for like, this chart follows the same companies throughout.</p>
  <div class="card sm-panel"><h3>The smaller parts of the dollar, year by year</h3><p class="cap" id="hist-cap"></p>
    <ul class="sm-key" id="hist-key"></ul>
    <div class="sm-chart" id="hist"></div>
    <p class="sd-read" id="hist-read"></p>
    <details class="sm-d"><summary>See every year as a table</summary><div class="sm-scroll"><table class="sm-tbl sd-t"><thead><tr><th>Fiscal year</th>${partsHead}<th class="n">Sales, fixed set</th><th class="n">Every company that passed: count &middot; profit</th></tr></thead><tbody id="hist-tbl"></tbody></table></div></details>
    ${srcLine}</div>
</div></section>

<section class="sm-sec" id="sectors" aria-labelledby="h-sectors"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-sectors">How does the dollar differ from one kind of business to another?</h2>
  <p class="lede">A grocer buys goods and sells them for a little more, so most of its sales dollar goes straight back out to suppliers. A software company has few goods to buy and spends on research instead. Each bar below is one dollar of sales for one sector, a standard grouping of companies by line of business.</p>
  <div class="card sm-panel"><h3>One dollar of sales in each sector</h3><p class="cap">Sorted from the largest share of running costs to the smallest. Each bar is a full dollar. Tap or hover a bar to read every part.</p>
    <ul class="sm-key" id="secs-key"></ul>
    <div class="sd-secs" id="secs"></div>
    <p class="sd-read" id="secs-read"></p>
    <p class="sd-note"><span id="secs-rd" data-amzn="${AMZN}"></span> <a href="${AMZN_URL}" target="_blank" rel="noopener">Amazon&rsquo;s annual report for 2025 &rsaquo;</a></p>
    <details class="sm-d"><summary>See the sectors as a table</summary><div class="sm-scroll"><table class="sm-tbl sd-t"><thead><tr><th>Sector</th>${partsHead}<th class="n">Companies</th><th class="n">Sales</th></tr></thead><tbody id="secs-tbl"></tbody></table></div></details>
    ${srcLine}</div>
</div></section>

<section class="sm-sec" id="company" aria-labelledby="h-company"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-company">What does one company&rsquo;s dollar look like?</h2>
  <p class="lede">Pick any company to see its own dollar, and a second one to set beside it. The page opens on a grocer and a software company.</p>
  <div class="sd-pick2">
    <div class="card sd-co"><label for="sel-a">First company</label><select id="sel-a"></select><div id="co-a" aria-live="polite"></div></div>
    <div class="card sd-co"><label for="sel-b">Second company</label><select id="sel-b"></select><div id="co-b" aria-live="polite"></div></div>
  </div>
  <div class="wrap-src">${srcLine}</div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are the companies&rsquo; own figures from their annual reports, added together. They show where the sales dollar went in the accounts. They do not show who was paid how much inside the largest part, and they say nothing about where share prices will go.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>Staff pay is not shown on its own. U.S. accounting rules do not require a company to report its total pay, and most do not. Pay sits inside running costs together with goods bought from suppliers, rent, shipping, marketing and everything else.</li>
      <li>Running costs are measured by subtraction: sales, minus profit before tax, minus interest, research and depreciation. Other income, such as interest a company earns on its cash or a gain on selling a factory, lowers this part. A one-time loss raises it.</li>
      <li>Banks, insurers, other financial companies and real estate trusts are left out. A bank&rsquo;s income is mostly interest and an insurer&rsquo;s is premiums; neither has sales and cost of sales in the ordinary sense. Some companies that stay in, such as carmakers, own a lending arm, and its interest costs are part of their figures.</li>
      <li>Sales here are worldwide, and so are costs and taxes. These are U.S.-listed companies, not the U.S. economy.</li>
      <li>For the large oil companies the sales figure is the top line their reports tag, &ldquo;total revenues and other income&rdquo;. It includes income from part-owned companies and other items beside sales to customers.</li>
      <li>One company&rsquo;s cost is often another&rsquo;s sales. A dollar spent at a supplier on this list is counted again as that supplier&rsquo;s sales. So the total is not a measure of the economy&rsquo;s output.</li>
      <li>Companies restate past years, usually only the last two or three, after selling or spinning off a business. The latest figure filed for each year is used, so a company&rsquo;s older years can include a business that its newer years leave out. A merger can also make one company&rsquo;s record jump.</li>
      <li>Some companies label a line with a tag of their own instead of a standard one, and this page reads only standard tags. Such a line shows as &ldquo;n/a, not reported&rdquo; here, never as zero, and its amount sits inside running costs.</li>
      <li>Research, depreciation and interest can each be tagged in more than one way, and a company can tag a part of the line beside the whole. The largest figure tagged for the year is used. For depreciation that is the largest of the company&rsquo;s depreciation-and-amortization totals, or its depreciation plus its amortization of purchased brands and patents where that is more. A figure read this way can still be below the true line when part of it carries a tag of the company&rsquo;s own.</li>
      <li>Held figures. A company can use a narrower tag in one year than in the years around it: Ford&rsquo;s interest for 2014 to 2016 is tagged for the car business alone, without its lending arm. A research, depreciation or interest figure is held out, shown as &ldquo;held&rdquo; and left inside running costs, when it is less than 40% of the level in the years on both sides of it for up to three years in a row, or for up to three years at the start or end of the record where the tag also changed, while sales stayed within one and a half times those years and the gap is at least half a cent per dollar of sales. Interest is not held when the cash interest the company reports paying agrees with it. A lower level that lasts longer is taken as real. The rule can miss a narrow tag and can hold a real drop; held years are marked in each company&rsquo;s table.</li>
      <li>Depreciation is each company&rsquo;s own line and can overlap slightly with research, because the wear on a laboratory is part of both lines. Where that happens running costs are lower by the same amount; the total is unchanged.</li>
      <li>Buybacks and dividends: a payment line that is absent from a filed cash-flow statement counts as zero, unless the company tagged an amount on that line the year before. Then it is shown as not reported and the company is left out of the payments chart. Where the cash line is absent but the report shows $100 million or more of shares bought back elsewhere, the figure is treated as unknown and the company is also left out of that chart.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Every figure is a number a company tagged in an annual report (Form 10-K) for a full financial year of 350 to 380 days. Quarterly figures are not used. Where a later report gives a new figure for the same year, the later one is used.</li>
      <li id="n-fy"></li>
      <li id="n-test"></li>
      <li id="n-bottom"></li>
      <li>A company-year that fails a check is left out and counted. Nothing is estimated, carried forward or filled in.</li>
      <li>The parts always add up to sales exactly, because the last part, other costs and items, is the remainder: profit before tax, minus income tax, minus net income. Amounts are kept in whole millions of dollars, and this part also takes the rounding, at most $3 million a company.</li>
      <li>Sector and all-company bars are sums of dollars, then divided. A large company moves them more than a small one.</li>
      <li id="n-fixed"></li>
      <li id="n-list"></li></ul>
      <details class="sm-d"><summary id="left-sum">See the companies left out</summary><div class="sm-scroll"><table class="sm-tbl sd-t"><thead><tr><th>Company</th><th>Sector</th><th>Why</th><th class="n">Sales as tagged</th></tr></thead><tbody id="left-tbl"></tbody></table></div></details></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${SEC}" target="_blank" rel="noopener">U.S. Securities and Exchange Commission, EDGAR data service</a>: the &ldquo;company facts&rdquo; file for each company, which holds every number tagged in its filings. Public information, free to reuse.</li>
      <li>The tags read for each part, in order of preference, and the exact tests, are listed in the notes kept with this page&rsquo;s code.</li>
      <li>The page checks for new annual reports every week. Most arrive between late January and March.</li>
      <li>Source: U.S. Securities and Exchange Commission. Market Moods is not affiliated with or endorsed by the SEC.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="buybacks.html">Companies Buying Their Own Shares</a>: buybacks and dividends quarter by quarter, company by company.</li>
      <li><a href="ai-boom.html">The AI Build-Out, Measured</a>: capital spending by the largest technology companies.</li>
      <li><a href="annual-reports.html">Annual reports</a>: what companies say in their yearly filings.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="buybacks.html">See companies buying their own shares &rsaquo;</a><a class="btn" href="who-owns.html">See who owns the stock market &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of what companies reported, not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by the U.S. Securities and Exchange Commission.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "sales-dollar.html"), html);
console.log("wrote research/sales-dollar.html", (html.length / 1024).toFixed(0) + " KB");
