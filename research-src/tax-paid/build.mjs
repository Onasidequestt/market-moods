#!/usr/bin/env node
/* Builds research/tax-paid.html. The page reads data/tax-paid.json in the browser, so a data refresh
   (python3 research-src/tax-paid/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "The Tax Rate Companies Pay";
const desc = "The income tax large U.S. companies paid in cash, as a share of their profit before tax, next to the tax they booked in their accounts and the U.S. federal rate. Year by year, by sector and company by company, from their annual reports to the SEC. Not investment or tax advice.";
const EDGAR = "https://www.sec.gov/search-filings/edgar-application-programming-interfaces";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/tax-paid.html">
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
  <h1>The Tax Rate Companies Pay</h1>
  <p class="deck">The income tax large U.S. companies paid in cash, as a share of their profit before tax, next to the tax they booked in their accounts and the U.S. federal rate.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#h-time" style="text-decoration:none"><span class="sm-lab" id="g-paid-lab">Income tax paid in cash</span><span class="sm-num" id="g-paid"></span><p class="say" id="g-paid-say"></p><p class="delta" id="g-paid-delta"></p><span class="go">See every year since 2012 &rsaquo;</span></a>
    <a class="card sm-tile" href="#h-time" style="text-decoration:none"><span class="sm-lab">Income tax booked in the accounts</span><span class="sm-num" id="g-exp"></span><p class="say" id="g-exp-say"></p><span class="go">See the two side by side &rsaquo;</span></a>
    <a class="card sm-tile" href="#method" style="text-decoration:none"><span class="sm-lab">U.S. federal rate set in law</span><span class="sm-num" id="g-stat"></span><p class="say" id="g-stat-say"></p><span class="go">Why this is only a reference line &rsaquo;</span></a>
  </div>
  <aside class="card tp-know" aria-labelledby="h-know">
    <h2 id="h-know">Three things to know before reading the numbers</h2>
    <ol>
      <li><b>Cash paid covers every government.</b>It is income tax paid to the U.S. federal government, to U.S. states and cities, and to foreign countries, added together. The 21% federal rate is one part of that. It is drawn as a reference line, not as a test the other figures should pass.</li>
      <li><b>Cash paid this year is not the tax on this year&rsquo;s profit.</b>Tax is often paid in a different year from the profit it relates to. Refunds, credits, losses from earlier years and payments spread over several years all move cash between years.</li>
      <li><b>One year can swing a long way.</b>A refund or a weak year can push a single company&rsquo;s figure below zero or far above 100%. For any single company this page leads with five years added together.</li>
    </ol>
    <p>A low figure is not a sign that something is wrong, and a high one is not either. <a href="#method">More on what this can and cannot show &rsaquo;</a></p>
  </aside>
</div>

<section class="sm-sec" id="time" aria-labelledby="h-time"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-time">What share of their profit do large companies pay in income tax?</h2>
  <p class="lede">Take the companies of the S&amp;P 500, a list of about 500 of the largest U.S. companies. Add up the income tax they paid in cash in a year, and divide by their combined profit before income tax. Do the same with the tax expense in their accounts. The law changed the federal rate from 35% to 21% at the start of 2018.</p>
  <div class="card sm-panel"><h3 id="rate-h">Income tax as a share of pre-tax profit, all companies together</h3><p class="cap" id="rate-cap"></p>
    <ul class="sm-key" id="rate-key"></ul>
    <div class="sm-chart" id="rate"></div>
    <p class="cap" id="rate-read" style="margin-top:14px"></p>
    <p class="tp-src" id="rate-src"></p>
    <details class="sm-d"><summary>See every year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Year</th><th class="n">Pre-tax profit</th><th class="n">Tax booked</th><th class="n">Cash tax paid</th><th class="n">Booked, share of profit</th><th class="n">Paid, share of profit</th><th class="n">Federal rate</th></tr></thead><tbody id="rate-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="spread" aria-labelledby="h-spread"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-spread">How far apart are the companies?</h2>
  <p class="lede">The combined figure hides a wide spread. Here each company is counted once and placed in a band by the cash income tax it paid as a share of its own pre-tax profit.</p>
  <div class="card sm-panel"><h3 id="sp-h">Companies by share of pre-tax profit paid in cash income tax</h3><p class="cap" id="sp-cap"></p>
    <div class="tp-seg" role="group" aria-label="Choose the period"><button type="button" id="sp-5" aria-pressed="true"></button><button type="button" id="sp-1" aria-pressed="false"></button></div>
    <div class="tp-hist" id="sp-bars"></div>
    <p class="cap" id="sp-out" style="margin-top:14px"></p>
    <p class="cap" id="sp-read"></p>
    <div class="tp-band" id="sp-list" aria-live="polite"></div>
    <p class="tp-src" id="sp-src"></p></div>
</div></section>

<section class="sm-sec" id="sector" aria-labelledby="h-sector"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-sector">Does it differ by kind of business?</h2>
  <p class="lede">The same sum, sector by sector, over five years: cash income tax paid by every company in the sector, divided by their combined pre-tax profit. Companies with a loss stay in the sum, so one large loss lowers the sector&rsquo;s profit.</p>
  <div class="card sm-panel"><h3 id="sec-h">Income tax as a share of pre-tax profit, by sector</h3><p class="cap" id="sec-cap"></p>
    <ul class="sm-key" id="sec-key"></ul>
    <div class="tp-secs" id="sec-rows"></div>
    <p class="cap" id="sec-read" style="margin-top:14px"></p>
    <p class="tp-note">Two sectors work differently under the law. Most companies in Real Estate here are real estate investment trusts. A trust that pays out nearly all of its profit to shareholders pays little or no income tax itself; the shareholders pay tax on what they receive. Utilities build large plants and networks, and the tax rules for that spending, together with energy tax credits that can be sold for cash, show up in these filings as very low cash tax and, in some years, net refunds.</p>
    <p class="tp-note" id="sec-hc">Health Care paid far more in cash than it booked, and the companies&rsquo; own annual reports give reasons that have to do with timing and one-off charges, not with a higher tax rate. The large drug makers were still paying installments of the 2017 one-time tax on profits held abroad, booked years ago: the last ones fell due in 2025 and 2026. From 2022 U.S. tax rules made companies deduct research costs over several years, while the accounts count them at once, so tax was paid sooner than it was booked. A 2025 law brought back the immediate deduction for research done in the U.S. And when a company buys a drug still in development, the cost can cut profit in the accounts with no matching tax deduction: one such charge at Bristol Myers Squibb in 2024 was $12.1 billion. One more thing lifts the figure: Johnson &amp; Johnson&rsquo;s pre-tax profit for 2021 and 2022 is restated to leave out Kenvue, the consumer business it split off in 2023, while the cash tax it paid in those years still includes Kenvue.</p>
    <p class="tp-src" id="sec-src"></p>
    <details class="sm-d"><summary>See the sectors as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Sector</th><th class="n">Companies</th><th class="n">Pre-tax profit, 5 years</th><th class="n">Tax booked</th><th class="n">Cash tax paid</th><th class="n">Booked, share</th><th class="n">Paid, share</th><th class="n" id="sec-th1">Paid, latest year</th></tr></thead><tbody id="sec-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="company" aria-labelledby="h-company"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-company">What did one company report?</h2>
  <p class="lede">Pick a company to see three figures from each of its annual reports: profit before income tax, the income tax booked in its accounts, and the income tax it paid in cash. The five-year figure adds the years together, because single years swing with timing and refunds.</p>
  <div class="card sm-panel">
    <label class="tp-find">Find a company <input type="search" id="find" list="find-list" placeholder="Name or symbol" autocomplete="off" spellcheck="false"></label>
    <datalist id="find-list"></datalist>
    <div id="co" aria-live="polite"></div>
  </div>
  <div class="card sm-panel"><h3>Every company, five years together</h3><p class="cap" id="all-cap"></p>
    <details class="sm-d tp-alld" id="all-d"><summary>Open the full list</summary>
      <label class="tp-find">Sector <select id="all-sec"><option value="">All sectors</option></select></label>
      <div class="sm-scroll"><table class="sm-tbl tp-all"><thead><tr>
        <th><button type="button" data-k="n">Company</button></th><th>Sector</th>
        <th class="n"><button type="button" data-k="pre" aria-pressed="true">Pre-tax profit</button></th>
        <th class="n">Tax booked</th><th class="n">Cash tax paid</th>
        <th class="n"><button type="button" data-k="re">Booked, share</button></th>
        <th class="n"><button type="button" data-k="rp">Paid, share</button></th></tr></thead><tbody id="all-tbl"></tbody></table></div>
      <p class="cap" id="all-note" style="margin-top:12px"></p></details></div>
</div></section>

<section class="sm-sec" id="where" aria-labelledby="h-where"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-where">Which governments received the cash?</h2>
  <p class="lede">Until recently an annual report gave one total for income tax paid. A new accounting rule asks companies to split it: U.S. federal, U.S. state and local, and foreign. The first annual reports under the rule are in.</p>
  <div class="card sm-panel" id="jur-panel"><h3 id="jur-h">Cash income tax paid, by who received it</h3><p class="cap" id="jur-cap"></p>
    <div class="tp-secs" id="jur-rows"></div>
    <p class="cap" id="jur-read" style="margin-top:14px"></p>
    <p class="tp-note" id="jur-note"></p>
    <p class="tp-src" id="jur-src"></p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are figures that companies report in their annual reports to the Securities and Exchange Commission (SEC). They show how much income tax was paid in cash and how much was booked. They do not show a company&rsquo;s tax return, which is private, and they cannot tell you why a figure is high or low. Low cash tax is usually the result of timing rules and credits written into the law.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>Cash paid covers all countries and all levels of government: U.S. federal, state and local, and foreign. Comparing it with the 21% federal rate is not a like-for-like test. A company that earns most of its profit abroad pays most of its tax abroad, at other countries&rsquo; rates.</li>
      <li>Cash paid in a year often relates to profit from other years. Estimated payments, final payments for the year before, and refunds all cross year-ends.</li>
      <li>Deferred taxes: tax rules and accounting rules count profit differently. Equipment, for example, can often be deducted faster for tax than it is written off in the accounts. The tax is booked now and paid later, or the other way around.</li>
      <li>The 2017 law charged a one-time tax on profits that companies had held abroad. Companies booked it at once, mostly in 2017, and could pay it in installments over eight years. So tax booked jumps in 2017, and cash paid in the years after includes those installments.</li>
      <li>When employees are paid in shares, the company&rsquo;s tax deduction depends on the share price on the day the shares are handed over. After a large rise in the share price the deduction can be much larger than the cost in the accounts.</li>
      <li>Losses from earlier years can be set against later profit, so a company coming out of losing years can pay little tax for a time.</li>
      <li>Why cash paid can run well above tax booked, as in Health Care: installments of the 2017 one-time tax were paid in cash years after they were booked; from 2022 research costs had to be deducted over several years for U.S. tax, so the tax came first and the deduction later (a 2025 law brought back the immediate deduction for U.S. research); the cost of buying an unfinished drug or other research can reduce profit in the accounts without reducing taxable profit; and a tax benefit booked when an audit closes or a reserve is released lowers tax booked without any cash coming back that year.</li>
      <li>A negative figure for cash paid is a net refund: the company got more income tax back than it paid that year. Cash received from selling energy tax credits can appear here too.</li>
      <li>A company with a loss or a very small profit has no meaningful rate. Dividing by a number close to zero gives figures like 900% or &minus;300% that say nothing. <span id="n-small"></span></li>
      <li>This is the S&amp;P 500 as it stands today, looked at backward. Companies that left the list, were bought or went out of business are not in the earlier years.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Three figures per company and fiscal year, from the machine-readable part of its annual report (Form 10-K), where the company labels each number with a standard tag: income taxes paid in cash, net of refunds; profit before income taxes; and income tax expense. Only full-year figures are used. Where reports give the same year twice, the most exact figure is used if they are within 1% (one may be rounded); if they differ by more, the later report has restated the year and the later figure is used.</li>
      <li>Shares are our arithmetic: tax divided by pre-tax profit. &ldquo;Booked, share of profit&rdquo; is close to what companies call their effective tax rate, but it is worked out here from the two dollar figures, not copied from the report.</li>
      <li id="n-fixed"></li>
      <li>The spread and the sector figures use every company with all three figures in each of the five years. The five-year share is five years of tax divided by five years of profit, not an average of five yearly rates.</li>
      <li>Companies&rsquo; fiscal years do not all end in December, so each one is filed under a calendar year. A fiscal year that ends in July to December is counted in the calendar year it ends in. One that ends in January to June is counted in the calendar year before, the one in which it began. A year ending in January has almost all of its months there; a year ending in June has exactly half. So Microsoft&rsquo;s year that ended in June 2026, which Microsoft calls fiscal 2026, is counted in 2025 here, and so are Walmart&rsquo;s and Nvidia&rsquo;s years that ended in January 2026. The company panel shows each year&rsquo;s end date. For a year that straddled January 1, 2018, the law set a blended federal rate.</li>
      <li id="n-later"></li>
      <li id="n-tags"></li>
      <li id="n-signs"></li>
      <li id="n-miss"></li>
      <li>The federal rate line is the top rate in the law: 35% for tax years that began before 2018, 21% after. Before 2018 the 35% rate applied to taxable income above $10 million, with lower rates on the first dollars.</li>
      <li>Sectors are the ones this site uses for the S&amp;P 500 everywhere. Dollar figures are as reported, not adjusted for inflation.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${EDGAR}" target="_blank" rel="noopener">SEC, EDGAR XBRL data</a>: each company&rsquo;s tagged annual-report figures (&ldquo;company facts&rdquo;), read from data.sec.gov. Public information from a U.S. government agency.</li>
      <li><a href="https://www.congress.gov/bill/115th-congress/house-bill/1" target="_blank" rel="noopener">Public Law 115-97</a> (the 2017 tax law): the 21% rate for tax years beginning after December 31, 2017, and the one-time tax on profits held abroad.</li>
      <li><a href="https://www.fasb.org" target="_blank" rel="noopener">Financial Accounting Standards Board</a>, Accounting Standards Update 2023-09, Improvements to Income Tax Disclosures: the rule behind the split of taxes paid by government.</li>
      <li id="n-read">The page refreshes itself each week as new annual reports arrive.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="buybacks.html">Companies Buying Their Own Shares</a>: what the same companies spend on buybacks and dividends, from the same filings.</li>
      <li><a href="daily-checkbook.html">The Government&rsquo;s Daily Checkbook</a>: what the U.S. Treasury collects and pays out each day, including corporate income tax.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="buybacks.html">See companies buying their own shares &rsaquo;</a><a class="btn" href="daily-checkbook.html">See the government&rsquo;s daily checkbook &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment, tax or legal advice. A record of what companies reported, not a judgment of any company. Independent research by Market Moods, not affiliated with or endorsed by the SEC.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "tax-paid.html"), html);
console.log("wrote research/tax-paid.html", (html.length / 1024).toFixed(0) + " KB");
