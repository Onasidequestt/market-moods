#!/usr/bin/env node
/* Builds research/hours-of-work.html. The page reads data/hours-of-work.json in the browser, so a data refresh
   (python3 research-src/hours-of-work/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Prices in Hours of Work";
const desc = "What everyday things cost in hours of work at the average U.S. wage, from 1980 to now: gasoline, eggs, milk, ground beef, bread, electricity, rent, a new house and a year of college. Built from official U.S. government price and wage figures. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/hours-of-work.html">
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
  <h1>Prices in Hours of Work</h1>
  <p class="deck">A dollar in 1980 is not a dollar today, so dollar prices are hard to compare across years. An hour of work is easier. This page divides each price by an hourly wage, then and now.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <p class="hw-stale card" id="stale" hidden></p>
  <div class="hw-yardbox" role="group" aria-label="Choose the wage to measure against">
    <span>Measure against</span>
    <div class="hw-yard"><button type="button" data-y="avg" aria-pressed="true">The average hourly wage</button><button type="button" data-y="min" aria-pressed="false">The federal minimum wage</button></div>
  </div>
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#list" style="text-decoration:none"><span class="sm-lab">Less work time than at the start</span><span class="sm-num hw-num" id="g-n"></span><p class="say" id="g-n-say"></p><p class="delta" id="g-n-delta"></p><span class="go">See every item &rsaquo;</span></a>
    <a class="card sm-tile" href="#path" style="text-decoration:none"><span class="sm-lab" id="g-lo-lab"></span><span class="sm-num hw-num" id="g-lo"></span><p class="say" id="g-lo-say"></p><span class="go">See the path in between &rsaquo;</span></a>
    <a class="card sm-tile" href="#path" style="text-decoration:none"><span class="sm-lab" id="g-hi-lab"></span><span class="sm-num hw-num" id="g-hi"></span><p class="say" id="g-hi-say"></p><span class="go">See the path in between &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="list" aria-labelledby="h-list"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-list">What takes less work time than it used to, and what takes more?</h2>
  <p class="lede">Each row is one thing with an official dollar price. The price is divided by the hourly wage of the same months, which gives the time a worker at that wage would need to earn it. &ldquo;Then&rdquo; is the first year of the record, 1980 where the record goes back that far. &ldquo;Now&rdquo; is the latest year of figures.</p>
  <div class="card sm-panel"><h3 id="rows-h">Work time then and now</h3><p class="cap">Sorted from the largest fall to the largest rise, each measured over the item&rsquo;s own record. Select a row to see its path year by year.</p>
    <ul class="sm-key hw-legend" aria-label="Key">
      <li><i class="then"></i>Work time then. Drawn the same length in every row.</li>
      <li><i class="less"></i>Now, less than then</li>
      <li><i class="more"></i>Now, more than then</li>
      <li>The thin line is the path in between, each on its own scale.</li>
    </ul>
    <div class="hw-rows" id="rows"></div>
    <p class="cap" id="rows-read" style="margin-top:14px"></p>
    <p class="hw-src">Bar lengths compare each item with its own start; they do not compare one item with another. Sources: <a href="https://www.bls.gov/ces/" target="_blank" rel="noopener">Bureau of Labor Statistics, Current Employment Statistics</a> (wage) and <a href="https://www.bls.gov/cpi/factsheets/average-prices.htm" target="_blank" rel="noopener">Average Price Data</a> (store prices and electricity); <a href="https://www.census.gov/housing/hvs/data/histtabs.html" target="_blank" rel="noopener">Census Bureau, Housing Vacancy Survey</a> (rent); <a href="https://www.census.gov/construction/nrs/data/series.html" target="_blank" rel="noopener">Census Bureau and HUD, New Residential Sales</a> (new houses); <a href="https://nces.ed.gov/programs/digest/" target="_blank" rel="noopener">National Center for Education Statistics, Digest of Education Statistics</a> (college); <a href="https://www.dol.gov/agencies/whd/minimum-wage/history/chart" target="_blank" rel="noopener">Department of Labor</a> (minimum wage). <span id="rows-thru"></span></p>
    <details class="sm-d"><summary>See the figures as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Item</th><th>Then</th><th class="n">Price</th><th class="n">Wage</th><th class="n">Work time</th><th>Now</th><th class="n">Price</th><th class="n">Wage</th><th class="n">Work time</th><th class="n">Change</th></tr></thead><tbody id="rows-tbl"></tbody></table></div></details></div>
  <aside class="card hw-know" aria-labelledby="h-know">
    <h2 id="h-know">Whose hour is this?</h2>
    <p><b>The wage here is an average, before taxes.</b> It is the average hourly pay of production and nonsupervisory employees at private employers, about four in five private-sector workers, as measured by the Bureau of Labor Statistics. It leaves out managers, benefits such as health insurance, and tips in some jobs. <b>No single wage stands for everyone.</b> Someone paid less needs more hours than shown, someone paid more needs fewer, and pay in each trade and each town has moved at its own speed. The switch at the top of the page swaps in the federal minimum wage as a second yardstick.</p>
  </aside>
</div></section>

<section class="sm-sec" id="path" aria-labelledby="h-path"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-path">What happened in between?</h2>
  <p class="lede">Two end points hide the road between them. Pick an item to see its work time for every month, quarter or school year the source has published.</p>
  <div class="card sm-panel"><h3 id="path-h">Work time</h3><p class="cap" id="path-cap"></p>
    <div class="hw-chips" id="chips" role="group" aria-label="Choose an item"></div>
    <ul class="sm-key" id="path-key"></ul>
    <div class="sm-chart" id="chart"></div>
    <p class="cap" id="path-read" style="margin-top:14px" aria-live="polite"></p>
    <p class="hw-note" id="path-note"></p>
    <p class="hw-src" id="path-src"></p>
    <details class="sm-d"><summary>See every fifth year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Period</th><th class="n">Price</th><th class="n">Wage, an hour</th><th class="n">Work time</th></tr></thead><tbody id="path-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="wages" aria-labelledby="h-wages"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-wages">What happened to the yardstick itself?</h2>
  <p class="lede">Every figure above depends on the wage it is divided by. Here are the two wages on their own, in the dollars of each month.</p>
  <div class="card sm-panel"><h3>Average hourly wage and federal minimum wage, dollars an hour</h3><p class="cap">The average is for production and nonsupervisory employees at private employers, before taxes, adjusted for the time of year. The minimum wage is the federal rate in force on the first day of each month; many states set a higher one.</p>
    <ul class="sm-key" id="wage-key"></ul>
    <div class="sm-chart" id="wage"></div>
    <p class="cap" id="wage-read" style="margin-top:14px"></p>
    <p class="hw-src">Sources: <a href="https://www.bls.gov/ces/" target="_blank" rel="noopener">Bureau of Labor Statistics, Current Employment Statistics</a> (series CES0500000008); <a href="https://www.dol.gov/agencies/whd/minimum-wage/history/chart" target="_blank" rel="noopener">Department of Labor, history of federal minimum wage rates</a>. <span id="wage-thru"></span></p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This page shows how many hours of pay, at one stated wage, equal one stated price. It does not show how well off any person or household is, and it says nothing about where prices or wages will go.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>The wage is before taxes. Income and payroll taxes have changed since 1980, so take-home pay for an hour has not moved exactly in step with the figure used here.</li>
      <li>The wage is an average for about four in five private-sector workers. It leaves out supervisors and managers, government workers, the self-employed, and benefits such as health insurance and retirement contributions, which are a larger part of pay than in 1980.</li>
      <li>An average moves when the mix of jobs changes, even if nobody gets a raise. In spring 2020 many lower-paid jobs were lost and the average jumped; it eased back as those jobs returned.</li>
      <li>Things change. A new house sold today is larger on average and built to different standards than one sold in 1980. Gasoline, eggs and electricity are close to the same thing they were; a house or a year of college is not. The page compares prices, not what you get for them.</li>
      <li>The prices are national averages or medians. Rent, houses and electricity cost very different amounts from one place to another.</li>
      <li>Rent here is what landlords ask for empty homes, not what current tenants pay. College prices are published prices before financial aid. House prices leave out the interest on a mortgage.</li>
      <li>Not every record starts in 1980. Milk starts in 1995, rent in 1988 and ground beef in 1984, so each item is compared with its own start.</li>
      <li>Ten items are not a cost of living. Health care, child care, cars, phones, clothes and much else are not here, because no official dollar price series was found for them that could be used on this page.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Work time is a price divided by an hourly wage. A $3.00 item at a $30.00 wage is 0.1 hours, or 6 minutes.</li>
      <li>Store prices and electricity are monthly; each is divided by the wage of the same month. Rent and house prices are quarterly; each is divided by the plain average of the wage in the quarter&rsquo;s three months. College prices are for a school year; each is divided by the average wage from July of the first year to June of the second.</li>
      <li>&ldquo;Then&rdquo; is the first 12 months (or four quarters, or school year) of the record. &ldquo;Now&rdquo; is the latest 12 months (or four quarters, or school year). Each is the average price over that stretch divided by the average wage over the same stretch. At least 9 of the 12 months must have a price.</li>
      <li>Nothing is estimated. Where the source published no price for a month, the month is left out and the line shows a gap. The federal shutdown of October 2025 left such a gap in several store prices.</li>
      <li>With the minimum wage, each month uses the federal rate in force on its first day.</li>
      <li>&ldquo;40-hour weeks&rdquo; and &ldquo;years of 40-hour weeks&rdquo; are the same hours divided by 40 or by 2,080 (52 weeks of 40 hours).</li>
      <li>The agencies revise their figures, so numbers here can change after a refresh.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.bls.gov/ces/" target="_blank" rel="noopener">Bureau of Labor Statistics, Current Employment Statistics</a>: average hourly earnings of production and nonsupervisory employees, total private (CES0500000008).</li>
      <li><a href="https://www.bls.gov/cpi/factsheets/average-prices.htm" target="_blank" rel="noopener">Bureau of Labor Statistics, Average Price Data</a>, U.S. city average: gasoline (APU000074714), eggs (APU0000708111), milk (APU0000709112), ground beef (APU0000703112), white bread (APU0000702111), electricity (APU000072610).</li>
      <li><a href="https://www.census.gov/housing/hvs/data/histtabs.html" target="_blank" rel="noopener">Census Bureau, Housing Vacancy Survey</a>, historical table 11A: median asking rent, United States.</li>
      <li><a href="https://www.census.gov/construction/nrs/data/series.html" target="_blank" rel="noopener">Census Bureau and Department of Housing and Urban Development, New Residential Sales</a>, table Q6: median sales price of new houses sold, United States.</li>
      <li><a href="https://nces.ed.gov/programs/digest/" target="_blank" rel="noopener">National Center for Education Statistics, Digest of Education Statistics</a>, table 330.10: public four-year institutions, current dollars.</li>
      <li><a href="https://www.dol.gov/agencies/whd/minimum-wage/history/chart" target="_blank" rel="noopener">Department of Labor, Wage and Hour Division</a>: history of federal minimum wage rates.</li>
      <li>All are works of the U.S. government. The page refreshes itself after each release.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="tariffs.html">Tariffs: What Is Charged and What Has Changed</a>: import prices and consumer prices for goods that tariffs touch.</li>
      <li><a href="market-cycle.html">Market Cycles Since 1928</a>: where today sits in the long record of the stock market.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="tariffs.html">See tariffs and prices &rsaquo;</a><a class="btn" href="who-owns.html">See who owns the stock market &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment or financial advice. A record of published prices and wages, not a forecast. Independent research by Market Moods, not affiliated with or endorsed by the Bureau of Labor Statistics, the Census Bureau, the Department of Education or the Department of Labor.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "hours-of-work.html"), html);
console.log("wrote research/hours-of-work.html", (html.length / 1024).toFixed(0) + " KB");
