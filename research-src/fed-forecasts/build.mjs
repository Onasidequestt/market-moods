#!/usr/bin/env node
/* Builds research/fed-forecasts.html. The page reads data/fed-forecasts.json in the browser, so a data refresh
   (python3 research-src/fed-forecasts/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "The Fed’s Forecasts, and What Happened";
const desc = "Four times a year Federal Reserve officials publish where they expect interest rates, inflation, unemployment and growth to be. See every forecast since 2007 beside the result: how the forecast for any year changed as the year came closer, and how wide the gap was one and two years ahead. Built from the Fed’s own tables and official U.S. statistics. Not investment advice.";
const FED = "https://www.federalreserve.gov";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/fed-forecasts.html">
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
  <h1>The Fed&rsquo;s Forecasts, and What Happened</h1>
  <p class="deck">Four times a year Federal Reserve officials write down where they expect interest rates, inflation, unemployment and growth to be. Here is every forecast since 2007, beside the result.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <p class="ff-stale" id="ff-stale" hidden>One of the sources could not be read at the last update. The numbers from that source are the last ones we read successfully; the rest are current.</p>
  <div class="sm-glance" id="ff-glance">
    <a class="card sm-tile lead" href="#year" style="text-decoration:none"><span class="sm-lab" id="g-a-lab"></span><span class="sm-num" id="g-a"></span><p class="say" id="g-a-say"></p><p class="delta" id="g-a-delta"></p><span class="go" data-y0="See how the {y} forecast changed &rsaquo;"></span></a>
    <a class="card sm-tile" href="#year" style="text-decoration:none"><span class="sm-lab" id="g-b-lab"></span><span class="sm-num" id="g-b"></span><p class="say" id="g-b-say"></p><p class="delta" id="g-b-delta"></p><span class="go">See every round &rsaquo;</span></a>
    <a class="card sm-tile" href="#gaps" style="text-decoration:none"><span class="sm-lab" id="g-c-lab"></span><span class="sm-num" id="g-c"></span><p class="say" id="g-c-say"></p><p class="delta" id="g-c-delta"></p><span class="go">See the gaps year by year &rsaquo;</span></a>
  </div>
  <p class="ff-foot ff-rev">Results on this page are today&rsquo;s revised figures, not what was known at the time. Growth and inflation figures are revised, sometimes by a lot; where the Fed&rsquo;s own tables printed a first figure, the page shows it beside today&rsquo;s.</p>
  <aside class="card ff-know" aria-label="What these forecasts are">
    <p><b>What these forecasts are.</b> At four of its eight meetings a year, each of the Fed&rsquo;s top officials (up to 19 people) writes down what he or she expects for the next few years. The Fed publishes the results as the Summary of Economic Projections. They are each person&rsquo;s own view, assuming the Fed sets interest rates the way that person thinks best. They are not a plan, and the Fed does not vote on them.</p>
    <p><b>The number this page follows</b> is the median, the one in the middle when the forecasts are lined up from lowest to highest. A &ldquo;gap&rdquo; here is simply the result minus that forecast, in percentage points. It is a distance, not a grade. Before September 2015 the Fed printed no median. For those rounds the page uses the midpoint of the central tendency, which is our arithmetic and not the same thing, and marks it every time.</p>
  </aside>
</div>

<section class="sm-sec" id="year" aria-labelledby="h-year"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-year">How did the forecast for one year change as the year came closer?</h2>
  <p class="lede">The Fed starts forecasting a year about three years before it ends, then revises the forecast every three months. Pick a year to follow its forecast from the first round to the last, and see where the real number landed.</p>
  <div class="card ff-pick">
    <div class="ff-ctl" role="group" aria-label="Choose a year">
      <label for="ff-year">Year</label>
      <button type="button" id="ff-prev" aria-label="One year earlier">&lsaquo;</button>
      <select id="ff-year"></select>
      <button type="button" id="ff-next" aria-label="One year later">&rsaquo;</button>
    </div>
    <h3 id="ff-year-h" aria-live="polite"></h3>
    <p class="ff-lead" id="ff-year-say"></p>
  </div>
  <div class="ff-grid" id="ff-grid"></div>
  <div class="card ff-cell ff-read" id="ff-read">
    <h3>How to read these charts</h3>
    <ul>
      <li><svg viewBox="0 0 26 20" aria-hidden="true" class="sm-chart"><circle cx="13" cy="10" r="4" class="ff-pt"/></svg><span><b>Dot:</b> the median forecast at one round, placed at the date of that meeting.</span></li>
      <li><svg viewBox="0 0 26 20" aria-hidden="true" class="sm-chart"><circle cx="13" cy="10" r="4" class="ff-pt ff-hollow"/></svg><span><b>Hollow dot:</b> no median was published (before September 2015). The dot is the midpoint of the central tendency, our arithmetic. For the funds rate in 2012 to mid-2014 it is the middle dot of a chart drawn to the nearest quarter point. In those charts a dot at 0.25 stood for a target range of 0 to 0.25, so 0.25 beside a result of 0.125 is not a gap. The Fed&rsquo;s page for the December 2012 round is no longer online, so it has no dots here.</span></li>
      <li><svg viewBox="0 0 26 20" aria-hidden="true" class="sm-chart"><line x1="13" x2="13" y1="1" y2="19" class="ff-rng"/><line x1="13" x2="13" y1="6" y2="14" class="ff-ct"/></svg><span><b>Thick bar:</b> the central tendency, the span left when the three highest and three lowest forecasts are set aside. <b>Thin line:</b> the full range, lowest to highest.</span></li>
      <li><svg viewBox="0 0 26 20" aria-hidden="true" class="sm-chart"><line x1="0" x2="26" y1="10" y2="10" class="ff-act"/></svg><span><b>Dashed line:</b> the result for the year, today&rsquo;s figure. No dashed line means the result is not in yet.</span></li>
      <li><svg viewBox="0 0 26 20" aria-hidden="true" class="sm-chart"><rect x="9.5" y="6.5" width="7" height="7" class="ff-firstpt" transform="rotate(45 13 10)"/></svg><span><b>Hollow diamond:</b> the result as the Fed first printed it, in its first projection table after the year ended. Shown only where it differs from today&rsquo;s figure.</span></li>
    </ul>
    <p>The shaded strip is the year itself. The thin line joining the dots only guides the eye; the Fed gives no forecast between rounds. Each chart has its own scale. Tap or point at a chart to read a round, or use the arrow keys.</p>
  </div>
  <p class="ff-foot ff-src">Sources: forecasts, <a href="${FED}/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">Federal Reserve Board, Summary of Economic Projections</a>; growth and inflation results, <a href="https://www.bea.gov/data/gdp/gross-domestic-product" target="_blank" rel="noopener">Bureau of Economic Analysis</a>; unemployment, <a href="https://www.bls.gov/cps/" target="_blank" rel="noopener">Bureau of Labor Statistics</a>; funds rate, <a href="fed-statement.html">the Fed&rsquo;s statements</a>. <span id="ff-year-thru"></span> Results are today&rsquo;s revised figures.</p>
  <div class="card sm-panel">
    <h3>Every round for this year, as a table</h3><p class="cap">Median forecast at each round, or the midpoint of the central tendency where marked * (rounds before September 2015, which have no median). Percent. The date links to the Fed&rsquo;s own table.</p>
    <details class="sm-d"><summary>See the table</summary><p class="ff-swipe">Swipe the table sideways to see every column.</p><div class="sm-scroll" tabindex="0" role="region" aria-label="Every round for this year, table"><table class="sm-tbl ff-wide"><thead><tr><th>Round</th><th class="n">Inflation</th><th class="n">Without food, energy</th><th class="n">Unemployment</th><th class="n">Growth</th><th class="n">Funds rate</th></tr></thead><tbody id="ff-year-tbl"></tbody></table></div>
    <p class="ff-foot">* Midpoint of the central tendency (our arithmetic); the Fed published no median for that round. &dagger; Middle dot of a chart drawn to the nearest quarter point. Sources: Federal Reserve Board, Summary of Economic Projections; results from the Bureau of Economic Analysis, the Bureau of Labor Statistics and the Fed&rsquo;s statements. Results are today&rsquo;s revised figures unless the row says otherwise. <span id="ff-year-foot"></span></p></details>
  </div>
</div></section>

<section class="sm-sec" id="gaps" aria-labelledby="h-gaps"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-gaps">How far from the result were the forecasts made one and two years ahead?</h2>
  <p class="lede">Take the last forecast the Fed made in one year for the year after, and the one it made for the year after that. Then compare each with what happened. The gap is the result minus the forecast.</p>
  <div class="card sm-panel">
    <div class="ff-vars" id="ff-vars" role="group" aria-label="Choose what to compare"></div>
    <h3 id="ff-gap-h" style="margin-top:18px" aria-live="polite"></h3><p class="cap" id="ff-gap-cap"></p>
    <ul class="sm-key" id="ff-gap-key"></ul>
    <div class="sm-chart ff-chart" id="ff-gap" role="group"></div>
    <div class="ff-says"><p id="ff-gap-rev"></p><p id="ff-gap-say1"></p><p id="ff-gap-say2"></p><p class="ff-small" id="ff-gap-note"></p></div>
    <p class="ff-foot">Sources: forecasts, <a href="${FED}/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">Federal Reserve Board, Summary of Economic Projections</a>; results, Bureau of Economic Analysis, Bureau of Labor Statistics and the Fed&rsquo;s statements. <span id="ff-gap-thru"></span></p>
    <details class="sm-d"><summary>See every year as a table</summary><p class="ff-swipe">Swipe the table sideways to see every column.</p><div class="sm-scroll" tabindex="0" role="region" aria-label="Gap for every year, table"><table class="sm-tbl ff-wide ff-gapt"><thead><tr><th>Year</th><th class="n">Result today</th><th class="n">Result as first printed by the Fed</th><th class="n">Forecast, one year ahead</th><th class="n">Made in</th><th class="n">Gap</th><th class="n">Gap from first printed</th><th class="n">Forecast, two years ahead</th><th class="n">Made in</th><th class="n">Gap</th><th class="n">Gap from first printed</th></tr></thead><tbody id="ff-gap-tbl"></tbody></table></div>
    <p class="ff-foot">Percent; gaps in percentage points. &ldquo;Result today&rdquo; is today&rsquo;s revised figure, not what was known at the time. &ldquo;First printed&rdquo; is the Actual row of the Fed&rsquo;s first projection table after the year ended; the Fed&rsquo;s tables carry it from 2012 on, so earlier years are blank. * Midpoint of the central tendency (our arithmetic). <span id="ff-gap-foot"></span></p></details>
  </div>
  <div class="card sm-panel">
    <h3>All five, side by side</h3><p class="cap">For each kind of forecast: how many years the result came in higher or lower, and the size of the gap in percentage points. The figures describe the past. They are not a guide to the next forecast.</p>
    <p class="ff-swipe">Swipe the table sideways to see every column.</p><div class="sm-scroll" tabindex="0" role="region" aria-label="All five forecasts, table"><table class="sm-tbl ff-wide"><thead><tr><th>Forecast of</th><th>Made ahead</th><th class="n">Years counted</th><th class="n">Result higher</th><th class="n">Result lower</th><th class="n">Same</th><th class="n">Average gap, ignoring direction</th><th class="n">Same, median years only</th><th class="n">Average gap, with direction</th><th class="n">Widest gap</th></tr></thead><tbody id="ff-all"></tbody></table></div>
    <p class="ff-foot">&ldquo;With direction&rdquo;: gaps above and below zero offset each other; a plus sign means results were higher than forecasts on average. Results are today&rsquo;s revised figures, not what was known at the time. <span id="ff-all-mid"></span> Funds-rate rows begin with the forecast of December 2014.</p>
  </div>
</div></section>

<section class="sm-sec" id="now" aria-labelledby="h-now"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-now">What does the Fed expect now?</h2>
  <p class="lede">The latest round, as published. These years have no result yet, so there is nothing to compare them with: this is the forecast only.</p>
  <div class="card sm-panel">
    <h3 id="ff-now-h"></h3><p class="cap" id="ff-now-cap"></p>
    <p class="ff-swipe">Swipe the table sideways to see every year.</p><div class="sm-scroll" tabindex="0" role="region" aria-label="The latest projections, table"><table class="sm-tbl ff-now"><thead><tr id="ff-now-head"></tr></thead><tbody id="ff-now"></tbody></table></div>
    <p class="cap" id="ff-now-say" style="margin-top:14px"></p>
    <p class="ff-foot">Source: <a id="ff-now-src" href="${FED}/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">Federal Reserve Board, Summary of Economic Projections</a>. Funds-rate figures are the middle dot of the Fed&rsquo;s chart, which the Fed prints rounded to one decimal place. To read the words the Fed published at the same meeting, see <a href="fed-statement.html">What Changed in the Fed&rsquo;s Statement</a>.</p>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This page lines up what Fed officials expected with what the official statistics later recorded. It shows the size and direction of each gap. It does not say why a gap opened, whether a forecast was reasonable when it was made, or what the next gap will be.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>These are forecasts by individuals, not by the Fed as a body. The median belongs to no one person, and the officials change from year to year.</li>
      <li>Each official assumes the Fed will set interest rates the way he or she thinks best. So the funds-rate numbers are closer to a view of what should happen than to a prediction of what will.</li>
      <li>The world changes after a forecast is made. A wide gap for 2020 or 2022 records a pandemic and a burst of inflation that came after the forecasts were written. The page does not sort gaps into avoidable and unavoidable.</li>
      <li id="n-med"></li>
      <li id="n-rev"></li>
      <li>&ldquo;One year ahead&rdquo; means the last round of the year before: December since 2012, and October or November from 2007 to 2011. &ldquo;Two years ahead&rdquo; is the last round of the year before that.</li>
      <li>There were no projections in March 2020. The Fed cancelled that round when the pandemic began.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Forecasts are copied from table 1 of each Summary of Economic Projections: median, central tendency and range, as printed.</li>
      <li>Results are measured the way the Fed defines each forecast. Growth: real gross domestic product (GDP, the total output of the economy after inflation) in the fourth quarter, against the fourth quarter a year before. Inflation: the same comparison for the price index for personal consumption expenditures (PCE), the measure of consumer prices the Fed targets, and for that index without food and energy.</li>
      <li id="n-un"></li>
      <li>Federal funds rate: the rate banks charge each other overnight, which the Fed steers by setting a target range a quarter point wide. The result is the midpoint of the range in force on December 31, read from the Fed&rsquo;s statements. A range of 3.50% to 3.75% has a midpoint of 3.625%.</li>
      <li>For the funds rate we read the Fed&rsquo;s dot chart, where each official is one dot, and take the middle dot. With an even number of officials there is no single middle dot, so the figure is the average of the two in the middle, as the Fed does; that can fall between two eighths (3.4375, shown here as 3.44, where the Fed prints 3.4). This gives the exact figure (4.125) where table 1 prints a rounded one (4.1). Where the Fed prints a median, we check that the middle dot agrees with it. The dot chart began in January 2012.</li>
      <li>A gap is the result minus the forecast. For growth, inflation and unemployment the result is taken to one decimal place, and so is a printed median. A midpoint of the central tendency can carry two decimals (1.95), so a gap from a midpoint can too (0.75).</li>
      <li>&ldquo;Average gap, ignoring direction&rdquo; adds up the sizes of the gaps and divides by the number of years.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${FED}/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">Federal Reserve Board, meeting calendars</a>: the projection materials for each round since 2021. Earlier rounds are in the <a href="${FED}/monetarypolicy/fomc_historical_year.htm" target="_blank" rel="noopener">historical materials</a>, in the minutes of each meeting through 2012. The Fed&rsquo;s <a href="${FED}/monetarypolicy/fomc_projectionsfaqs.htm" target="_blank" rel="noopener">questions and answers on the projections</a>.</li>
      <li><a href="https://www.bea.gov/data/gdp/gross-domestic-product" target="_blank" rel="noopener">Bureau of Economic Analysis</a>, national income and product accounts: real GDP (table 1.1.6) and the PCE price indexes (table 2.3.4).</li>
      <li><a href="https://www.bls.gov/cps/" target="_blank" rel="noopener">Bureau of Labor Statistics</a>, Current Population Survey: the unemployment rate, seasonally adjusted (series LNS14000000). BLS.gov cannot vouch for the data or analyses derived from these data after the data have been retrieved from BLS.gov.</li>
      <li>Source for the forecasts and the funds rate: Board of Governors of the Federal Reserve System. The page refreshes itself after each round and each week.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="fed-statement.html">What Changed in the Fed&rsquo;s Statement</a>: the words the Fed publishes after each meeting, compared with the meeting before, with the rate decision and the vote.</li>
      <li><a href="days-that-matter.html">Announcement Days</a>: how the U.S. stock market moved on the days of the Fed&rsquo;s rate decision, the jobs report and the inflation report.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="fed-statement.html">See what changed in the Fed&rsquo;s statement &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of forecasts and results, not a prediction. Independent research by Market Moods, not affiliated with or endorsed by the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "fed-forecasts.html"), html);
console.log("wrote research/fed-forecasts.html", (html.length / 1024).toFixed(0) + " KB");
