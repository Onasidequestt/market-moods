#!/usr/bin/env node
/* Builds research/interest-cover.html. The page reads data/interest-cover.json in the browser, so a data refresh
   (python3 research-src/interest-cover/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Companies That Earn Less Than Their Interest";
const desc = "How many companies that file annual reports with the SEC earn less from their business in a year than the interest on their debt, since 2011: by count, by dollars of interest, for a fixed set of companies, for the S&P 500, by size and by industry. Not investment advice.";
const SEC = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces";
const H15 = "https://www.federalreserve.gov/releases/h15/";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/interest-cover.html">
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
  <h1>Companies That Earn Less Than Their Interest</h1>
  <p class="deck">How many companies earn less from their business in a year than the interest on their debt, and how much of the interest they owe, from the annual reports filed with the SEC.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#h-count" style="text-decoration:none"><span class="sm-lab">Share of the interest, by dollars</span><span class="sm-num" id="g-a"></span><p class="say" id="g-a-say"></p><p class="delta" id="g-a-delta"></p><span class="go">See three ways to measure it &rsaquo;</span></a>
    <a class="card sm-tile" href="#h-groups" style="text-decoration:none"><span class="sm-lab">Share of companies, by count</span><span class="sm-num" id="g-b"></span><p class="say" id="g-b-say"></p><span class="go">See sizes and industries &rsaquo;</span></a>
    <a class="card sm-tile" href="#h-one" style="text-decoration:none"><span class="sm-lab">Today&rsquo;s S&amp;P 500 members</span><span class="sm-num" id="g-c"></span><p class="say" id="g-c-say"></p><span class="go">Look up one company &rsaquo;</span></a>
  </div>
  <aside class="card ic-know" aria-labelledby="h-know">
    <h2 id="h-know">How to read this page</h2>
    <ol>
      <li><b>The measure.</b>Operating income is what a company earns from its business before interest and income tax. Divide it by the year&rsquo;s interest expense and you get the coverage ratio. A ratio below 1 means the business earned less than the interest. Below 0 means the business itself ran at a loss.</li>
      <li><b>Below 1 is not a failure to pay.</b>A company below 1 can still pay its interest from cash it holds, by selling assets or by borrowing more. One year below 1 is not a missed payment. Operating income is counted after write-downs (lowering the recorded value of something the company owns), so a single large write-down can put a profitable company below 1 for a year. A growing company with a small interest bill and an accounting loss is below 1 too.</li>
      <li><b>Who is counted.</b>Companies that file annual reports with the SEC, are not in finance, insurance or real estate, and report an interest expense of at least $1 million and revenue of at least $10 million. <span id="k-foreign"></span></li>
      <li><b>Most companies are small, and the set changes.</b>A count treats a company with $2 million of interest the same as one with $2 billion, and the list of companies is different every year. So this page shows the share three ways: by count, by dollars of interest, and for one fixed set of companies. <span id="k-dec"></span></li>
    </ol>
    <p><a href="#method">Exactly who is left out, and how many &rsaquo;</a></p>
  </aside>
</div>

<section class="sm-sec" id="count" aria-labelledby="h-count"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-count">How large is the group that earns less than its interest?</h2>
  <p class="lede">The answer depends on how you measure. Counting companies gives a large share, because most companies that file are small and small companies are below 1 far more often. Measured by dollars of interest, the share is much smaller. Following one fixed set of companies removes the effect of companies joining and leaving the list.</p>
  <div class="card sm-panel"><h3>Share below 1, measured three ways</h3><p class="cap" id="count-cap"></p>
    <ul class="sm-key" id="count-key"></ul>
    <div class="sm-chart" id="count-chart"></div>
    <ul class="ic-say" id="count-say"></ul>
    <p class="ic-note"><b>Why the three lines differ.</b> The count line follows whoever filed that year, and small companies dominate it. The dollar line gives each company the weight of its interest bill, so it follows the large borrowers. The fixed-set line holds the companies constant, but it keeps only companies that lasted the whole period, and those are steadier than average. The share for a typical company lies between the count line and the fixed-set line.</p>
    <p class="ic-note" id="fill-note"></p>
    <p class="ic-src" id="count-src"></p>
    <details class="sm-d"><summary>See every year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Year</th><th class="n">Companies counted</th><th class="n">Below 1</th><th class="n">Share by count</th><th class="n">Interest of companies below 1</th><th class="n">All interest counted</th><th class="n">Share by dollars</th><th class="n">Share of assets</th><th class="n">Fixed set below 1</th><th class="n">Share</th><th class="n">First counted this year</th></tr></thead><tbody id="count-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Large companies and everyone else</h3><p class="cap">Share of each group with a coverage ratio below 1, by count. The S&amp;P 500 group is today&rsquo;s members traced back through every year.</p>
    <ul class="sm-key" id="grp-key"></ul>
    <div class="sm-chart" id="grp-chart"></div>
    <p class="cap ic-read" id="grp-read"></p>
    <p class="ic-src" id="grp-src"></p></div>
  <div class="card sm-panel"><h3>Interest rates over the same years</h3><p class="cap">Shown for context. Average of the daily yields in each calendar year on U.S. Treasury securities: 3-month bills, which follow the Federal Reserve&rsquo;s short-term rate closely, and 10-year notes. A yield is the yearly return a lender earns. This page does not test whether one line moves the other. Much company debt carries a fixed rate that was set in an earlier year, so a change in rates reaches interest bills slowly.</p>
    <ul class="sm-key" id="rate-key"></ul>
    <div class="sm-chart" id="rate-chart"></div>
    <ul class="ic-say" id="rate-say"></ul>
    <p class="ic-src" id="rate-src"></p></div>
  <div class="card sm-panel"><h3>How this compares with published research</h3><p class="cap">Other studies use different company lists, different measures of earnings and extra tests, so their numbers are not the same thing as the numbers here. They are a check on the general size.</p>
    <ul class="ic-res">
      <li><a href="https://www.federalreserve.gov/econres/notes/feds-notes/interest-coverage-ratios-assessing-vulnerabilities-in-nonfinancial-corporate-credit-20201203.html" target="_blank" rel="noopener">Federal Reserve staff, &ldquo;Interest Coverage Ratios: Assessing Vulnerabilities in Nonfinancial Corporate Credit&rdquo; (December 2020)</a>. For U.S. public companies outside finance with at least $500,000 of interest and some debt, about 19% had a ratio below 0 in early 2019 and about 23% in 2020. The authors write that the share of debt below their thresholds &ldquo;has shown a broad secular decline&rdquo; while the share of firms &ldquo;has trended upwards since 2011&rdquo;. <span id="res-a"></span></li>
      <li><a href="https://www.federalreserve.gov/econres/notes/feds-notes/us-zombie-firms-how-many-and-how-consequential-20210730.html" target="_blank" rel="noopener">Federal Reserve staff note of July 2021 on U.S. companies that fail three tests at once</a>. The three tests are a ratio below 1, debt above the middle company&rsquo;s, and sales that fell over three years after inflation. With all three, the authors find &ldquo;roughly 10 percent of public firms&rdquo; between 2015 and 2019. This page applies only the first test.</li>
      <li><a href="https://www.bis.org/publ/qtrpdf/r_qt1809g.htm" target="_blank" rel="noopener">Bank for International Settlements, Quarterly Review article of September 2018 on companies below 1 for years</a>. Across listed companies in 14 advanced economies, about 12% in 2016 had a ratio below 1 for at least three years in a row and were at least 10 years old. <span id="res-c"></span></li>
    </ul></div>
</div></section>

<section class="sm-sec" id="spread" aria-labelledby="h-spread"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-spread">What does the whole spread look like?</h2>
  <p class="lede">The weak end is one part of the picture. Each column below splits the companies counted in a year into four groups by coverage ratio, from an operating loss to a ratio above 5, where operating income is more than five times the interest.</p>
  <div class="card sm-panel"><h3>Companies by coverage ratio, each year</h3><p class="cap">Share of the companies counted that year. Each column adds up to 100%. Tap, click or tab to a column to read its numbers.</p>
    <ul class="sm-key" id="spread-key"></ul>
    <div class="ic-cols" id="spread-chart" role="group" aria-label="Companies by coverage ratio, each year"></div>
    <div class="ic-colx" id="spread-x" aria-hidden="true"></div>
    <p class="cap ic-read" id="spread-read" aria-live="polite"></p>
    <p class="ic-src" id="spread-src"></p></div>
  <div class="card sm-panel"><h3>The middle company&rsquo;s coverage ratio</h3><p class="cap">The median: half of the companies in the group had a higher ratio that year and half had a lower one. A value of 3 means operating income was three times the interest expense.</p>
    <ul class="sm-key" id="med-key"></ul>
    <div class="sm-chart" id="med-chart"></div>
    <p class="cap ic-read" id="med-read"></p>
    <p class="ic-src" id="med-src"></p>
    <details class="sm-d"><summary>See every year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Year</th><th class="n">Operating loss</th><th class="n">0 to 1</th><th class="n">1 to 5</th><th class="n">Above 5</th><th class="n">Median, all</th><th class="n">Median, S&amp;P 500</th><th class="n">Median, others</th></tr></thead><tbody id="spread-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="streak" aria-labelledby="h-streak"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-streak">How many stay below 1 for three years in a row?</h2>
  <p class="lede">One weak year can be a one-time event. This count keeps only the companies that were counted in three straight years and had a ratio below 1 in every one of them. Researchers sometimes call such a company a &ldquo;zombie&rdquo;; many studies add further tests, such as the age of the company, which this page does not. Three years below 1 is still not a failure to pay.</p>
  <div class="card sm-panel"><h3>Companies below 1 in three straight years</h3><p class="cap" id="streak-cap"></p><p class="cap ic-touch">On a small screen, tap a column to read its count.</p>
    <div class="ic-bars" id="streak-chart" role="group" aria-label="Companies below 1 in three straight years"></div>
    <div class="ic-colx" id="streak-x" aria-hidden="true"></div>
    <p class="cap ic-read" id="streak-read"></p>
    <p class="ic-src" id="streak-src"></p>
    <details class="sm-d"><summary>See every year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Three years ending</th><th class="n">All companies</th><th class="n">Share of that year&rsquo;s companies</th><th class="n">S&amp;P 500</th><th class="n">Others</th></tr></thead><tbody id="streak-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="groups" aria-labelledby="h-groups"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-groups">Which sizes and industries?</h2>
  <p class="lede">The same count, split two ways: by the size of the company, measured by total assets (everything it owns) at the end of its fiscal year, and by industry, using the code each company has on file with the SEC. Pick a year to compare.</p>
  <div class="ic-pick card" role="group" aria-label="Choose a year">
    <div class="ic-ph"><strong id="pick-h" aria-live="polite"></strong><span id="pick-sub"></span></div>
    <div class="ic-ctl"><button type="button" id="pick-prev" aria-label="One year earlier">&lsaquo;</button><input type="range" id="pick-range" min="0" max="1" step="1" value="0" aria-label="Choose a year"><button type="button" id="pick-next" aria-label="One year later">&rsaquo;</button></div>
  </div>
  <div class="card sm-panel"><h3 id="size-h">By size of company</h3><p class="cap">Bar: share of the group&rsquo;s companies with a ratio below 1. Dollar bands are not adjusted for inflation.</p>
    <div class="ic-rows" id="size-rows"></div>
    <p class="ic-src" id="size-src"></p></div>
  <div class="card sm-panel"><h3 id="sec-h">By industry</h3><p class="cap">Bar: share of the industry&rsquo;s companies with a ratio below 1. Sorted from the highest share to the lowest in the year shown. An industry with few companies moves a lot from one company. Stores and wholesalers include restaurants; utilities include waste and sanitary services.</p>
    <div class="ic-rows" id="sec-rows"></div>
    <p class="ic-note" id="sec-note"></p>
    <p class="ic-src" id="sec-src"></p></div>
</div></section>

<section class="sm-sec" id="one" aria-labelledby="h-one"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-one">What does one large company look like?</h2>
  <p class="lede">Pick a member of today&rsquo;s S&amp;P 500 to see its own operating income, interest expense and coverage ratio in each year, as tagged in its annual reports. Banks, insurers and real estate companies are not in the list, and neither are companies that do not report these two figures under the standard labels. A year below 1 here can follow a one-time write-down, or belong to a growing company with a small interest bill.</p>
  <div class="card sm-panel">
    <div class="ic-find"><label for="co-in">Company or ticker</label><input type="text" id="co-in" list="co-list" autocomplete="off" spellcheck="false" placeholder="Type a name or ticker"><datalist id="co-list"></datalist><span id="co-n"></span></div>
    <h3 id="co-h" class="ic-h3b" aria-live="polite"></h3><p class="cap" id="co-cap"></p><p class="cap ic-read" id="co-sum"></p>
    <div class="ic-co" id="co-rows"></div>
    <p class="ic-src" id="co-src"></p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are counts of figures that companies tagged in their own annual reports. They show how operating income compared with interest expense in a year. They do not show whether a company paid its lenders, how much cash it holds, or when its debt comes due, and they say nothing about what happens next.</p>
  <div class="card sm-panel"><h3 id="fun-h">Who was left out, step by step</h3><p class="cap">Every company with an operating income figure in the SEC&rsquo;s data for the year, and what happened to it.</p>
    <div class="sm-scroll"><table class="sm-tbl ic-fun"><tbody id="fun-tbl"></tbody></table></div>
    <p class="cap ic-read" id="fun-read"></p>
    <p class="cap ic-read" id="net-read"></p></div>
  <div class="card sm-panel"><h3 id="sens-h">How the count changes with the two floors</h3><p class="cap">The page counts a company only if its interest expense is at least $1 million and its revenue at least $10 million. Here is the same count with other floors. Each cell: companies below 1, of companies counted, and the share.</p>
    <div class="sm-scroll"><table class="sm-tbl ic-sens"><thead id="sens-head"></thead><tbody id="sens-tbl"></tbody></table></div>
    <p class="cap ic-read" id="sens-read"></p></div>
  <div class="card sm-panel"><h3>Where the interest figure came from</h3><p class="cap">Companies label interest expense in several ways. For each company the page takes the first of these four labels, in the order shown, that has a figure above zero for the fiscal year: three labels for total interest, then one for interest on debt only. The table counts the companies on the page by the label used.</p>
    <div class="sm-scroll"><table class="sm-tbl"><thead id="tag-head"></thead><tbody id="tag-tbl"></tbody></table></div>
    <p class="cap ic-read" id="tag-read"></p></div>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>Finance, insurance and real estate companies are left out, by industry code (SIC 6000 to 6799): banks, lenders, brokers, insurers, real estate companies and investment trusts. For a bank, interest paid is a cost of doing business, like goods for a shop, not a sign of how heavy its debt is.</li>
      <li>A company is counted only if it reports operating income under the standard label. Many do not, and they are left out.</li>
      <li>Companies that report interest only as one net figure, interest expense minus interest earned, are left out as well. Some are very large. The count is given under the table above.</li>
      <li>A carmaker or equipment maker with its own lending arm may put the lending arm&rsquo;s interest in the same figure as its own. Ford&rsquo;s tagged interest falls from $7.6 billion for 2023 to $1.1 billion for 2024 for this reason. The company view marks such jumps; the yearly counts take the figures as tagged.</li>
      <li id="n-dup"></li>
      <li>The set of companies changes every year. Companies list, merge, go private and stop filing. A company&rsquo;s first reports also carry figures for the years just before it listed, so a year keeps gaining companies for several years. A change in the count share can come from who is in the set as much as from how companies did.</li>
      <li>Today&rsquo;s S&amp;P 500 members are traced back through every year, including years before they joined the index. Companies that left the index are in the &ldquo;others&rdquo; group.</li>
      <li>Operating income is after depreciation and after one-time charges such as writing down the value of an asset. A large write-down can push a company below 1 for a year even when its cash earnings cover the interest.</li>
      <li>When a company later restates a year, the SEC&rsquo;s data keeps the most recently filed figure. A company that sold or spun off a business can show past years without that business.</li>
      <li>The interest figure is the expense in the income statement, before any interest the company earned on its own cash. Interest that is added to the cost of a building project instead of expensed is not in it.</li>
      <li>The $1 million and $10 million floors and the size bands are in plain dollars, not adjusted for inflation, so slightly more small companies pass them in later years.</li>
      <li id="n-partial">A year is shown as final from October of the following year, when every fiscal year in it is past its filing deadline. Late and corrected reports can still change a past year a little.</li>
      <li>Quarterly counts are not shown. Most companies do not report the fourth quarter on its own, so the SEC&rsquo;s data for that quarter is far from complete.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Operating income is the figure tagged OperatingIncomeLoss. Coverage ratio = operating income divided by interest expense for the same fiscal year. Counts, shares and medians are our arithmetic on those figures.</li>
      <li>Interest expense: the first of InterestExpense, InterestExpenseNonoperating, InterestAndDebtExpense and InterestExpenseDebt with a figure above zero. Cash paid for interest is a different measure and is not used.</li>
      <li>Share by dollars: the interest expense of the companies below 1, divided by the interest expense of all companies counted that year. Fixed set: the companies counted in every final year shown.</li>
      <li id="n-topup"></li>
      <li>Revenue: the largest figure under eleven standard revenue labels for the same fiscal year. It is used only for the $10 million floor.</li>
      <li>Size: total assets (the figure tagged Assets) at the end of the fiscal year. A company with no such figure on that date is in the totals but in no size band.</li>
      <li>Industry: the Standard Industrial Classification code on the company&rsquo;s latest filing, grouped into thirteen plain industries (the names are ours). A company whose code changed is placed by its latest code in every year.</li>
      <li>Three years in a row: the company met the floors and had a ratio below 1 in that year and in each of the two before it. The share divides by the companies counted in the last of the three years.</li>
      <li>Interest rates: the Federal Reserve&rsquo;s daily Treasury yields at constant maturity, averaged over each calendar year (our arithmetic). Company years that end in mid-year overlap two calendar years.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${SEC}" target="_blank" rel="noopener">U.S. Securities and Exchange Commission, EDGAR XBRL data</a>: the &ldquo;frames&rdquo; and &ldquo;company concept&rdquo; files, built from the figures companies tag in their annual reports.</li>
      <li><a href="https://www.sec.gov/data-research/sec-markets-data/financial-statement-data-sets" target="_blank" rel="noopener">SEC, Financial Statement Data Sets</a> and <a href="https://www.sec.gov/search-filings/standard-industrial-classification-sic-code-list" target="_blank" rel="noopener">SIC code list</a>: each company&rsquo;s industry code.</li>
      <li><a href="${H15}" target="_blank" rel="noopener">Board of Governors of the Federal Reserve System, Selected Interest Rates (H.15)</a>: Treasury yields at constant maturity.</li>
      <li>S&amp;P 500 members: this site&rsquo;s list, taken from Wikipedia&rsquo;s list of S&amp;P 500 companies.</li>
      <li>The page refreshes itself once a month.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="borrowed-and-cash.html">Margin Debt and Money Market Funds</a>: how much investors have borrowed to buy stocks, and how much sits in cash funds.</li>
      <li><a href="buybacks.html">Companies Buying Their Own Shares</a>: what S&amp;P 500 companies spend on buybacks, quarter by quarter.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="borrowed-and-cash.html">See margin debt and cash funds &rsaquo;</a><a class="btn" href="buybacks.html">See companies buying their own shares &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A count of reported figures, not a rating of any company. Independent research by Market Moods, not affiliated with or endorsed by the SEC or the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "interest-cover.html"), html);
console.log("wrote research/interest-cover.html", (html.length / 1024).toFixed(0) + " KB");
