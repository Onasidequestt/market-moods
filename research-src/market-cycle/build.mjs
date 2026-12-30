#!/usr/bin/env node
/* Builds research/market-cycle.html. The page reads data/market-cycle.json in the browser, so a data refresh
   (python3 research-src/market-cycle/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Market Cycles Since 1928: Where Today Sits";
const desc = "Every S&P 500 bull and bear market since 1928 by one plain rule, where the current run stands among them, and how often eight conditions watched before market peaks showed up before peaks and in bull markets that kept going. A record, not a forecast. Not investment advice.";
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
<link rel="canonical" href="https://marketmoods.io/research/market-cycle.html">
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
  <h1>Market Cycles Since 1928:<br> Where Today Sits</h1>
  <p class="deck">Every rise and fall of the S&amp;P 500 since 1928, measured by one plain rule, and where the current run sits among them. Then eight conditions that are often watched before market peaks: how often each one showed up before past peaks, how often it showed up when no peak followed, and which are present today. Every cycle was different. This page shows the record and leaves the conclusion to you.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <p class="mc-note mc-stale" id="stale" hidden></p>
  <p class="mc-note">This is a record of what happened before, not a prediction. A small number of past cycles, each with its own causes, cannot say what comes next, and none of the figures here is a signal to buy or sell.</p>
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#today" style="text-decoration:none"><span class="sm-lab" id="g-run-lab">The current run, so far</span><span class="sm-num" id="g-run"></span><p class="say" id="g-run-say"></p><span class="go">Compare it with past bull markets &rsaquo;</span></a>
    <a class="card sm-tile" href="#state" style="text-decoration:none"><span class="sm-lab">From the 12-month high</span><span class="sm-num" id="g-off"></span><p class="say" id="g-off-say"></p><span class="go">See what followed each state &rsaquo;</span></a>
    <a class="card sm-tile" href="#count" style="text-decoration:none"><span class="sm-lab">Conditions present</span><span class="sm-num" id="g-n"></span><p class="say" id="g-n-say"></p><span class="go">See the count over time &rsaquo;</span></a>
  </div>
  <div class="card mc-sum"><h2 id="sum-h">Where today sits</h2><ul id="sum"></ul><p class="cap">Built from the record below each time the data updates. A record, not a forecast.</p></div>
</div>

<section class="sm-sec" id="today" aria-labelledby="h-today"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-today">How does the current run compare with every past bull market?</h2>
  <p class="lede">Every completed bull market since 1928, each started at 100 on the day of its low, drawn against the years since that low. The current run is drawn the same way. It is not finished, so its numbers are only &ldquo;so far.&rdquo; How the bull and bear markets are dated is set out in Question 2.</p>
  <div class="card sm-panel"><h3>Every bull market from its low</h3><p class="cap">Month-end closes, price only (dividends not included). The side is a ratio scale: each step up the side is the same percentage gain.</p>
    <ul class="sm-key" id="ov-key"></ul>
    <div class="sm-chart" id="ov"></div>
    <p class="cap mc-read" id="ov-read"></p>
    <details class="sm-d" id="same" open><summary>The same point in past cycles</summary><p class="cap" id="same-cap"></p><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>Bull market</th><th class="n">Gain at this age</th><th class="n">What it did after that</th></tr></thead><tbody id="same-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>Bull markets ranked</h3><p class="cap">Gain from the low to the peak, price only. Length in calendar time. Blue is the current run.</p>
    <div class="mc-pick" id="rank-pick" role="group" aria-label="Rank by gain or by length"></div>
    <ol class="mc-rows" id="rank-list"></ol>
    <p class="cap mc-read" id="rank-read"></p>
    <p class="cap mc-read" id="rank-corr"></p></div>
</div></section>

<section class="sm-sec" id="cycles" aria-labelledby="h-cycles"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-cycles">What did every past bull and bear market look like?</h2>
  <p class="lede">One rule, applied the same way to every day since December 1927. A <b>bear market</b> is a fall of 20% or more in the S&amp;P 500 from a closing high; it runs from that high to the lowest close before the index rises 20% again. A <b>bull market</b> runs from that low to the next high that is followed by a 20% fall. One rule is added so that famous declines are not cut in pieces: a rise of 20% or more that never gets back above the previous bull-market high, and is followed by a lower low, is a <b>rally inside the same bear market</b>, not a new bull market. A bear market&rsquo;s low is the lowest close between the two bull-market highs around it. A fall of 10% to 20% is called a <b>correction</b>, and the bull market goes on. The S&amp;P 500 is an index of 500 large U.S. companies; before March 1957 the index had 90.</p>
  <div class="card sm-panel"><h3>The S&amp;P 500 since 1928, with every bear market shaded</h3><p class="cap">Month-end closes, price only. The rule itself runs on daily closes.</p>
    <ul class="sm-key" id="cyc-key"></ul>
    <div class="sm-chart" id="cyc"></div>
    <p class="cap mc-read" id="cyc-read"></p>
    <p class="cap mc-read" id="cyc-quirk"></p>
    <details class="sm-d"><summary>See every bull and bear market as a table</summary><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>Kind</th><th class="n">Start</th><th class="n">End</th><th class="n">Length</th><th class="n">Change</th></tr></thead><tbody id="cyc-tbl"></tbody></table></div></details>
    <details class="sm-d"><summary>See the rallies inside bear markets</summary><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>Rally from the low of</th><th class="n">To the high of</th><th class="n">Rise</th><th class="n">Inside</th></tr></thead><tbody id="ral-tbl"></tbody></table></div></details>
    <details class="sm-d"><summary>See the same history by the bare 20% rule (<span id="strict-n"></span> bear markets)</summary><p class="cap">Without the rally rule, every 20% rise counts as a new bull market, so long declines split into several bear markets with short &ldquo;bull markets&rdquo; between them.</p><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>Kind</th><th class="n">Start</th><th class="n">End</th><th class="n">Length</th><th class="n">Change</th></tr></thead><tbody id="strict-tbl"></tbody></table></div></details>
    <details class="sm-d"><summary>See all <span id="cor-n"></span> corrections inside bull markets</summary><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>From the high of</th><th class="n">To the low of</th><th class="n">Fall</th><th class="n">High regained</th></tr></thead><tbody id="cor-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="state" aria-labelledby="h-state"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-state">Rising, sideways or pulled back: what came next?</h2>
  <p class="lede">Bull and bear markets can only be dated after the fact. This simpler rule can be read on any day. It compares the latest close with the highest close of the past 12 months. <b>Rising</b>: within 10% of that high, and the high was set in the last 3 months. <b>Sideways</b>: within 10%, but no new 12-month high for more than 3 months. <b>Pulled back</b>: 10% or more below it. A pullback can happen inside a bull market; only a 20% fall makes a bear market. The same rule colors every month since 1928.</p>
  <div class="card sm-panel"><h3>Each month&rsquo;s state</h3><p class="cap">Colored by the state at each month end.</p>
    <ul class="sm-key" id="st-key"></ul>
    <div class="sm-chart" id="st"></div>
    <ul class="mc-sums" id="st-sums"></ul>
    <p class="cap mc-read" id="st-read"></p>
    <details class="sm-d"><summary>See the numbers as a table</summary><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>State at month end</th><th class="n">Share of months</th><th class="n">Months with a year after</th><th class="n">Average change, next 12 months</th><th class="n">Median change</th><th class="n">Share that rose</th><th class="n">Standard error of the average</th></tr></thead><tbody id="st-tbl"></tbody></table></div>
    <p class="cap">The 12-month windows overlap, so neighboring months are not independent. The standard error counts only one month in twelve as a separate case. A gap from the all-months average is called larger than chance would usually give only when it is more than two standard errors.</p></details></div>
</div></section>

<section class="sm-sec" id="conds" aria-labelledby="h-conds"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-conds">Which conditions showed up before past peaks, and how often without one?</h2>
  <p class="lede">Eight conditions that are widely watched near the end of bull markets, each with a simple round threshold chosen once and not adjusted to fit the past. For each, the page checks two things: was it present at any point in the 12 months before the month of each bull-market peak, and how often was it present in other months of bull markets, when no peak followed within a year? The second number is the false-alarm rate. A condition that is common in both is not telling much.</p>
  <div class="card sm-panel"><h3>The eight conditions at a glance</h3><p class="cap">&ldquo;Before peaks&rdquo;: present at some point in the 12 months ending the month before a peak, out of the peaks its record covers. &ldquo;Other bull-market months&rdquo;: the share of the remaining months of completed bull markets in which it was present at some point in the prior 12 months. The current run is left out of both, because its end is not known.</p>
    <div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>Condition</th><th class="n">Before peaks</th><th class="n">Other bull-market months</th><th class="n">In the latest 12 months</th><th class="n">Latest reading</th></tr></thead><tbody id="cd-tbl"></tbody></table></div>
    <p class="cap mc-read" id="cd-read"></p></div>
  <div id="cd-panels"></div>
</div></section>

<section class="sm-sec" id="count" aria-labelledby="h-count"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-count">How many conditions are present now, and what did that count look like before?</h2>
  <p class="lede">A count of the seven conditions with long records (all but margin debt), each month, from the first month all seven can be measured. A condition counts if it was present at any point in the 12 months up to that month. The count is a tally, not a score: the conditions are not weighted and the count is not a forecast.</p>
  <div class="card sm-panel"><h3>Conditions present, each month</h3><p class="cap">For the latest months, a condition whose figure is not yet published keeps its latest reading, at most three months old.</p>
    <ul class="sm-key" id="tl-key"></ul>
    <div class="sm-chart" id="tl"></div>
    <p class="cap mc-read" id="tl-read"></p></div>
  <div class="card sm-panel"><h3>The count at past peaks and in other bull-market months</h3><p class="cap">Top bar: share of past peaks with that count. Bottom bar: share of other months of completed bull markets with that count.</p>
    <ul class="sm-key" id="tl-dkey"></ul>
    <ul class="mc-dist" id="tl-dist"></ul>
    <details class="sm-d"><summary>See the count at each peak</summary><div class="sm-scroll"><table class="sm-tbl mc-tbl"><thead><tr><th>Peak</th><th class="n">Count</th><th class="n">Conditions present</th></tr></thead><tbody id="tl-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This page counts and dates what the index did and lines up other public figures next to it. It is a record of market activity and of the economy around it. It does not say where the market is headed, and it is not a recommendation.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What it cannot show</h3><ul>
      <li>A small sample. Bull-market peaks are few, and the conditions with shorter records cover fewer still. A share built from so few cases can move a lot with one more.</li>
      <li>Hindsight. These conditions are on the list because people noticed them near past peaks. Any list chosen that way will look better on the past than it does on the future.</li>
      <li>Every cycle was different: a war, an oil shock, a pandemic, a housing crash. The same reading can mean different things in different years.</li>
      <li>Revised data. Unemployment, building permits and earnings are revised after they are first published. This page uses today&rsquo;s revised figures, which is not what anyone could see at the time.</li>
      <li>Price only. The S&amp;P 500 figures leave out dividends, so they understate what holders earned, most of all before 1980 when dividends were larger.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Bull and bear markets: daily S&amp;P 500 closes since 30 December 1927, turning points found by the 20% rule and the rally rule above. The first run is cut by the start of the data and is left out of rankings and medians. Lengths are calendar days.</li>
      <li>Peaks: the last day of each completed bull market. A condition is &ldquo;before a peak&rdquo; if it was present in any of the 12 months ending the month before the peak&rsquo;s month, so nothing from the peak month itself is used.</li>
      <li>Rallies: a rise of 20% or more that stays below the bull-market high the decline began from, and is followed by a lower close than the rally&rsquo;s start before any later rally tops it, is folded into the bear market.</li>
      <li>The index: the S&amp;P 500 had 90 stocks until March 1957 and 500 since; Yahoo&rsquo;s series joins the two.</li>
      <li>The month in progress uses the latest close so far, and is labeled as partial.</li>
      <li>Conditions are read monthly. Interest rates are monthly averages, and the credit spread is the Federal Reserve Board&rsquo;s own figure for the month (an unweighted average of the spreads of the company bonds in its sample that month); the index uses month-end closes. Valuation compares each month&rsquo;s CAPE only with readings up to that month, so no later data is used.</li>
      <li>Months with no published figure inside a series (unemployment for October 2025, during the federal shutdown) carry the month before.</li>
      <li>Recessions are the months the National Bureau of Economic Research dates as recessions, announced months or years after they begin.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li>S&amp;P 500 daily closes from Yahoo Finance (index symbol ^GSPC).</li>
      <li>${A("https://shillerdata.com/", "Robert Shiller, online data")}: monthly CAPE since 1881.</li>
      <li>From the ${A("https://www.federalreserve.gov/releases/h15/", "Federal Reserve, Selected Interest Rates (H.15)")}: the 10-year Treasury yield, the 3-month Treasury bill and the federal funds rate (monthly). From the ${A("https://www.census.gov/construction/bps/", "Census Bureau, Building Permits Survey")}: new private housing units authorized. From the ${A("https://www.bls.gov/cps/", "Bureau of Labor Statistics")}: the unemployment rate. From the ${A("https://www.nber.org/research/data/us-business-cycle-expansions-and-contractions", "National Bureau of Economic Research")}: recession months. From the ${A("https://www.federalreserve.gov/econres/notes/feds-notes/updating-the-recession-risk-and-the-excess-bond-premium-20161006.html", "Federal Reserve Board")}: the monthly credit spread of Gilchrist and Zakrajsek (the average extra yield of a large sample of U.S. company bonds over Treasuries with the same payments), since 1973.</li>
      <li>${A("https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics", "FINRA, Margin Statistics")}, as used on <a href="borrowed-and-cash.html">this site&rsquo;s margin debt page</a>.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="narrow-market.html">See how narrow the market is &rsaquo;</a><a class="btn" href="borrowed-and-cash.html">See margin debt and money funds &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of past market cycles, not a forecast and not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by S&amp;P Dow Jones Indices, Robert Shiller, the Federal Reserve, NBER or FINRA.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "market-cycle.html"), html);
console.log("wrote research/market-cycle.html", (html.length / 1024).toFixed(0) + " KB");
