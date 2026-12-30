#!/usr/bin/env node
/* Builds research/first-print.html. The page reads data/first-print.json in the browser, so a data refresh
   (python3 research-src/first-print/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "First Number, Latest Number";
const desc = "The monthly jobs number and quarterly GDP growth are announced, then revised for months and years. See the figure as first announced beside the latest figure on record, how large the changes usually are, and how often a gain became a loss. Built from the Philadelphia Fed's record of every release. Not investment advice.";
const RT = "https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/";
const flipTable = (id, first) => `<div class="card sm-panel"><h3>${first}</h3><p class="cap" id="f-${id}-cap"></p><p class="fp-lag" id="f-${id}-lag"></p>
    <div class="sm-scroll"><table class="sm-tbl fp-tbl"><thead><tr><th scope="col">${id === "gdp" ? "Quarter" : "Month"}</th><th class="n" scope="col">First number${id === "gdp" ? " (from levels)" : ""}</th><th class="n" scope="col">Now in the source</th><th class="n" scope="col">Change</th></tr></thead><tbody id="f-${id}"></tbody></table></div>
    <details class="sm-d" id="f-${id}-more"><summary id="f-${id}-sum">See the earlier ones</summary><div class="sm-scroll"><table class="sm-tbl fp-tbl"><thead><tr><th scope="col">${id === "gdp" ? "Quarter" : "Month"}</th><th class="n" scope="col">First number${id === "gdp" ? " (from levels)" : ""}</th><th class="n" scope="col">Now in the source</th><th class="n" scope="col">Change</th></tr></thead><tbody id="f-${id}-all"></tbody></table></div></details></div>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/first-print.html">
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
  <h1>First Number, Latest Number</h1>
  <p class="deck">The big economic figures are announced once, then changed for months and years. Here is each one as first announced, beside the latest figure on record.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance fp-glance">
    <a class="card sm-tile lead" href="#first" style="text-decoration:none"><span class="sm-lab">Monthly jobs: typical change after the first number</span><span class="sm-num" id="g-rev"></span><p class="say" id="g-rev-say"></p><p class="delta" id="g-rev-delta"></p><span class="go">See every month &rsaquo;</span></a>
    <a class="card sm-tile" href="#flips" style="text-decoration:none"><span class="sm-lab">Jobs: gain became loss, or loss became gain</span><span class="sm-num" id="g-flip"></span><p class="say" id="g-flip-say"></p><p class="delta" id="g-flip-delta"></p><span class="go">See which months &rsaquo;</span></a>
    <a class="card sm-tile" href="#size" style="text-decoration:none"><span class="sm-lab">GDP growth: typical change</span><span class="sm-num" id="g-gdp"></span><p class="say" id="g-gdp-say"></p><span class="go">Compare the figures &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="first" aria-labelledby="h-first"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-first">What was announced, and what is the figure now?</h2>
  <p class="lede">Markets react on the day a figure such as the monthly jobs number comes out. That first number is an early estimate, made before all the records are in. The agency replaces it with a fuller count a month later, again a month after that, and again in yearly reviews. This is a normal part of measuring an economy. The chart shows what moved and by how much.</p>
  <p class="lede fp-how">Each mark is one month or one quarter. The open circle is the number first announced. The filled circle is the figure for that same period now in the source. The line between them is the change.</p>
  <div class="card sm-panel">
    <div class="fp-ctl">
      <div class="fp-seg" id="x-tabs" role="group"></div>
      <div class="fp-seg fp-seg2" id="x-range" role="group"></div>
    </div>
    <h3 id="x-h" class="fp-h" aria-live="polite"></h3>
    <p class="cap" id="x-what"></p>
    <p class="cap" id="x-unit"></p>
    <ul class="sm-key fp-key" id="x-key"></ul>
    <div class="sm-chart" id="x-chart"></div>
    <p class="fp-lag" id="x-lag"></p>
    <p class="fp-note" id="x-lev" hidden>About these GDP rates: the source works out each growth rate from the dollar levels published at the time. Rounded to one decimal, a rate here can differ by 0.1 from the rate in the Bureau of Economic Analysis&rsquo;s own news release.</p>
    <p class="fp-note" id="x-off" hidden></p>
    <p class="fp-note" id="x-unemp" hidden>Why only four months a year: the source keeps one edition of the unemployment rate per quarter, collected in the middle of February, May, August and November. The newest month in each edition, which is January, April, July or October, is shown there as first published. For the other eight months the first number cannot be read from this source, so they are left out instead of being guessed.</p>
    <p class="fp-note" id="x-gnp" hidden>Before 1992 the headline measure was GNP (gross national product), a close relative of GDP that counts output by U.S. residents wherever they are. The source uses GNP for those years and GDP after.</p>
    <div class="fp-read" id="x-read"></div>
    <p class="cap fp-src" id="x-src"></p>
    <details class="sm-d"><summary id="x-sum">See every period as a table</summary><p class="fp-lag" id="x-lag2"></p><div class="sm-scroll fp-tall" tabindex="0" role="region" aria-label="Table of every period shown"><table class="sm-tbl fp-tbl"><thead><tr id="x-th"></tr></thead><tbody id="x-tbl"></tbody></table></div></details>
  </div>
</div></section>

<section class="sm-sec" id="size" aria-labelledby="h-size"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-size">How big are the changes, and which way do they go?</h2>
  <p class="lede">The same count for each figure: how far the figure now in the source sits from the first number, and how often it is higher, lower or the same. The newest 12 months are left out here, because they have not yet been through a yearly review.</p>
  <div class="fp-seg fp-solo" id="c-span" role="group"></div>
  <div class="fp-cards" id="c-cards"></div>
  <p class="fp-readone" id="c-read"></p>
</div></section>

<section class="sm-sec" id="when" aria-labelledby="h-when"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-when">When does the change happen?</h2>
  <p class="lede">A figure gets a second and a third release in the two months after the first. After that it is changed only in larger reviews, usually once a year. The bars show the typical size of each step, for the same span of years chosen above.</p>
  <div class="card sm-panel"><h3>Typical size of each step</h3><p class="cap">The median change at each step, ignoring direction. The steps do not add up to the total, because later changes can undo earlier ones.</p>
    <div class="fp-stages" id="s-rows"></div>
    <p class="cap" id="s-read" style="margin-top:14px"></p>
    <p class="fp-note">Why the last step is large for jobs: once a year the Bureau of Labor Statistics lines the survey-based job count up with a near-complete count taken from employers&rsquo; unemployment insurance tax records. This is called the benchmark revision. It moves the level of jobs for many months at once, which is why this page compares month-to-month changes and not the total number of jobs. GDP has a similar yearly review, and every five years or so a larger one that also updates the base year used to take out inflation.</p></div>
</div></section>

<section class="sm-sec" id="flips" aria-labelledby="h-flips"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-flips">When did the direction change?</h2>
  <p class="lede">Most changes leave the direction as it was. These are the periods where the first number showed a gain and the figure now in the source shows a loss, or the other way around. Many are months where the first number was close to zero.</p>
  <div class="fp-two">
    ${flipTable("jobs", "Monthly job growth")}
    ${flipTable("gdp", "Quarterly GDP growth")}
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This is a record of what was first published and what the figure is now in the source. It shows how far early estimates have moved in the past. It does not say which way the next figure will be changed, and it says nothing about where prices will go.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>The figure now in the source is not final. Any figure on this page can still be changed in a later review. Recent periods have had less time to be changed than older ones, which is why the counts in Question 2 leave out the newest 12 months. Every count on the page also leaves out a period until the source has had two later editions of it, and a period with nothing later than its own first release is marked &ldquo;not yet revised&rdquo;, not &ldquo;no change&rdquo;.</li>
      <li id="n-asof"></li>
      <li>Some first numbers are blank. The source leaves a first, second or third release empty when a report came out late, was skipped, or was combined with a later one, as around the government shutdowns of 1995, 2013, 2018 and 2025. Those periods are marked &ldquo;not recorded&rdquo; and left out of every count. Nothing is filled in.</li>
      <li>GDP growth is worked out from levels. The source computes each growth rate from the dollar levels published at the time, and this page shows it to one decimal place. Now and then that differs by 0.1 from the rate in the agency&rsquo;s own news release. Changes, counts and medians are worked out before rounding, so a change can differ by 0.1 from the gap between the two rounded figures beside it.</li>
      <li>Old and new GDP are not measured the same way. Before 1992 the headline was GNP. Larger reviews change definitions and the base year, so part of the gap between a first number from decades ago and the figure now in the source reflects a change in method, not only new information.</li>
      <li>The unemployment rate can be compared for only four months of each year, for the reason given under its chart.</li>
      <li>A change in the figure is not an error in the usual sense. First numbers are built from the records that have arrived by the release date. Later ones add late records and yearly full counts.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>First, second and third numbers for jobs, GDP and housing starts are copied from the Philadelphia Fed&rsquo;s files of first-, second- and third-release values. It records every edition of each series as it was published, and reads the three releases from the three monthly editions that follow each period.</li>
      <li>Jobs: the change in total nonfarm payroll employment from the month before, seasonally adjusted, as that month&rsquo;s report gave it. The first number is that report&rsquo;s figure for the newest month.</li>
      <li>GDP: growth in real (inflation-adjusted) output from the quarter before, at an annual rate. The first number is the estimate the Bureau of Economic Analysis calls the advance estimate, published about a month after the quarter ends.</li>
      <li>Change is our arithmetic: the figure now in the source minus the first number. &ldquo;Typical&rdquo; is the median of those changes with the sign ignored. &ldquo;Direction changed&rdquo; counts periods where one value is above zero and the other below.</li>
      <li>We compared 16 first numbers for GDP with the Bureau of Economic Analysis&rsquo;s own advance-estimate news releases from 2019 to 2025, and they matched to one decimal place. We also compared 33 current monthly job changes with the Bureau of Labor Statistics&rsquo; published series: 31 matched, and the other two were months the Bureau had changed again after the source file was last updated.</li>
      <li>The Philadelphia Fed says it updates these files at the end of each month. The page reads them again each weekday and updates itself when a file changes.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${RT}real-time-data-set-for-macroeconomists" target="_blank" rel="noopener">Federal Reserve Bank of Philadelphia, Real-Time Data Set for Macroeconomists</a>, and its <a href="${RT}first-second-third" target="_blank" rel="noopener">first-, second- and third-release values</a>.</li>
      <li>Series used: <a href="${RT}employ" target="_blank" rel="noopener">nonfarm payroll employment</a>, <a href="${RT}routput" target="_blank" rel="noopener">real GNP/GDP</a>, <a href="${RT}ruc" target="_blank" rel="noopener">unemployment rate</a> and <a href="${RT}hstarts" target="_blank" rel="noopener">housing starts</a>.</li>
      <li>Background on the data set: Dean Croushore and Tom Stark, &ldquo;A Real-Time Data Set for Macroeconomists,&rdquo; Journal of Econometrics 105 (November 2001), pp. 111&ndash;30.</li>
      <li>The figures themselves are published by the <a href="https://www.bls.gov/ces/" target="_blank" rel="noopener">Bureau of Labor Statistics</a> (jobs, unemployment), the <a href="https://www.bea.gov/data/gdp/gross-domestic-product" target="_blank" rel="noopener">Bureau of Economic Analysis</a> (GDP) and the <a href="https://www.census.gov/construction/nrc/" target="_blank" rel="noopener">Census Bureau</a> (housing starts).</li>
      <li>On the yearly review of the job count: <a href="https://www.bls.gov/web/empsit/cesbmart.htm" target="_blank" rel="noopener">Bureau of Labor Statistics, benchmark article</a>.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="days-that-matter.html">Announcement Days</a>: how far stocks moved on the days the jobs and inflation reports came out.</li>
      <li><a href="fed-statement.html">What Changed in the Fed&rsquo;s Statement</a>: the words the Federal Reserve added and dropped after each meeting.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="days-that-matter.html">See announcement days &rsaquo;</a><a class="btn" href="fed-statement.html">See what changed in the Fed&rsquo;s statement &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of published figures, not a forecast. Independent research by Market Moods, not affiliated with or endorsed by the Federal Reserve Bank of Philadelphia or any government agency.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "first-print.html"), html);
console.log("wrote research/first-print.html", (html.length / 1024).toFixed(0) + " KB");
