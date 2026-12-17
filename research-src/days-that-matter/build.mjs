#!/usr/bin/env node
/* Builds research/days-that-matter.html. The page reads data/days-that-matter.json in the browser, so a data refresh
   (python3 research-src/days-that-matter/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Announcement Days";
const desc = "How the U.S. stock market moved on the days of the Federal Reserve's rate decision, the monthly jobs report and the monthly inflation report, against ordinary days, since 1994. Dates from the official calendars. Not investment advice.";

/* [colour, name, who, when] for the three kinds of day */
const kinds = [
  ["--dm-fed", "Fed decision days", "Federal Reserve", "The last day of each of the eight scheduled meetings a year of the Federal Open Market Committee, the group that sets the Fed’s key interest rate. The decision has come out at 2pm New York time since 2013. Before that the time varied: often 2:15pm, and 12:30pm at meetings with a press conference in 2011 and 2012."],
  ["--dm-jobs", "Jobs report days", "Bureau of Labor Statistics", "The monthly Employment Situation report: how many jobs were added and the unemployment rate. Out at 8:30am, an hour before the stock market opens, usually on the first Friday of the month."],
  ["--dm-cpi", "Inflation report days", "Bureau of Labor Statistics", "The monthly Consumer Price Index: how fast the prices people pay are rising. Out at 8:30am, usually in the second week of the month."],
];

const tbl = (id, cols) => `<details class="sm-d"><summary>See the numbers as a table</summary><div class="dm-tw"><table class="sm-tbl dm-tbl"><thead><tr>${cols.map(c => `<th${c[1] ? ' class="n"' : ""}>${c[0]}</th>`).join("")}</tr></thead><tbody id="${id}"></tbody></table></div></details>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/days-that-matter.html">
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
  <p class="deck">A few announcements each month are set on the calendar long in advance: the Federal Reserve&rsquo;s interest-rate decision, the jobs report and the inflation report. This page shows how far U.S. stocks moved on those days, and when in the day, next to ordinary days.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#years" style="text-decoration:none"><span class="sm-lab">Share of all the movement</span><span class="sm-num" id="g-share"></span><p class="say" id="g-share-say"></p><p class="delta" id="g-share-delta"></p><span class="go">See it year by year &rsaquo;</span></a>
    <a class="card sm-tile" href="#size" style="text-decoration:none"><span class="sm-lab" id="g-size-lab"></span><span class="sm-num" id="g-size"></span><p class="say" id="g-size-say"></p><span class="go">Compare the three &rsaquo;</span></a>
    <a class="card sm-tile" href="#next" style="text-decoration:none"><span class="sm-lab">Next on the calendar</span><span class="sm-num dm-next" id="g-next"></span><p class="say" id="g-next-say"></p><span class="go">See the coming dates &rsaquo;</span></a>
  </div>
  <div class="card sm-panel"><h3>The three kinds of day</h3><p class="cap">Each is on a published calendar months ahead. Everything else is an ordinary day here, including days with other news.</p>
    <ul class="dm-kinds">${kinds.map(k => `<li><i style="background:var(${k[0]})"></i><span><b>${esc(k[1])}</b><em>${esc(k[2])}</em></span><p>${esc(k[3])}</p></li>`).join("")}<li><i style="background:var(--dm-ord)"></i><span><b>Ordinary days</b><em>for comparison</em></span><p>Every other trading day. Days of unscheduled Fed announcements are left out of both groups.</p></li></ul></div>
</div>

<section class="sm-sec" id="size" aria-labelledby="h-size"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-size">Does the market move further on these days?</h2>
  <p class="lede">We measure each day&rsquo;s move from the previous close to that day&rsquo;s close, and count a fall the same as a rise: a day that fell 1% and a day that rose 1% are both a 1% move. Then we average.</p>
  <div class="card sm-panel"><h3>Average size of the day&rsquo;s move</h3><p class="cap" id="size-cap"></p>
    <div class="dm-range" id="size-range" role="group" aria-label="Which years"></div>
    <ul class="dm-rows" id="size-rows"></ul>
    <p class="cap dm-read" id="size-read"></p>
    ${tbl("size-tbl", [["Kind of day"], ["Years"], ["Days", 1], ["Average move", 1], ["Ordinary days", 1], ["Moved 1% or more", 1], ["Could chance explain it?"]])}</div>
  <div class="card sm-panel"><h3>Every announcement day as a dot</h3><p class="cap">An average can hide that many of these days are quiet. Each dot is one day since 1994, placed by the size of its move. The scale is stretched at the small end (a square-root scale) so the many quiet days do not pile on top of each other. The grey band is where the middle 80% of ordinary days fall, and the thin line inside it is the typical ordinary day. The thick line on each row is that row&rsquo;s average.</p>
    <div class="sm-chart" id="dots"></div>
    <p class="cap dm-read" id="dots-read"></p>
    ${tbl("dots-tbl", [["Kind of day"], ["Days", 1], ["Quietest 10% under", 1], ["Typical (median)", 1], ["Busiest 10% over", 1]])}</div>
</div></section>

<section class="sm-sec" id="when" aria-labelledby="h-when"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-when">When in the day does the move happen?</h2>
  <p class="lede">The jobs and inflation reports come out at 8:30am, before the stock market opens at 9:30. The Fed speaks at 2pm, in the middle of trading. If the news moves prices, the move should show up at those times.</p>
  <div class="card sm-panel"><h3>Before the opening bell, and during the trading day, since 1994</h3><p class="cap">Average size of the move from the previous close to the opening price (before the bell), and from the open to the close (the trading day). This split uses SPY, the largest fund that tracks the S&amp;P 500, because Yahoo&rsquo;s record of the index has no trustworthy opening price; the fund&rsquo;s figures can differ slightly from the index&rsquo;s. The upright line across each bar is the same measure on ordinary days.</p>
    <ul class="sm-key" id="when-key"></ul>
    <ul class="dm-rows dm-pair" id="when-rows"></ul>
    <p class="cap dm-read" id="when-read"></p>
    <p class="cap dm-read" id="when-left"></p>
    ${tbl("when-tbl", [["Kind of day"], ["Days", 1], ["Before the bell", 1], ["Ordinary", 1], ["Trading day", 1], ["Ordinary", 1]])}</div>
  <div class="card sm-panel"><h3>Hour by hour, the recent record</h3><p class="cap" id="hours-cap"></p>
    <ul class="sm-key" id="hours-key"></ul>
    <div class="sm-chart" id="hours"></div>
    <p class="cap dm-read" id="hours-read"></p>
    ${tbl("hours-tbl", [["Hour, New York time"], ["Fed days", 1], ["Jobs days", 1], ["Inflation days", 1], ["Ordinary", 1]])}</div>
</div></section>

<section class="sm-sec" id="drift" aria-labelledby="h-drift"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-drift">Did stocks tend to rise on Fed days?</h2>
  <p class="lede">Economists at the Federal Reserve Bank of New York found that from 1994 to 2011 the S&amp;P 500 tended to rise in the 24 hours before the Fed&rsquo;s afternoon announcement. That is a published finding for that period. Here is what our record shows for it and for the years since.</p>
  <div class="card sm-panel"><h3>Average move on Fed decision days, up counted as plus and down as minus</h3><p class="cap">From the previous close to the close of the Fed day. This is not the same window the researchers used (they measured to 2pm), so it is a rough check, not a repeat of their study.</p>
    <ul class="dm-rows" id="drift-rows"></ul>
    <p class="cap dm-read" id="drift-read"></p>
    <p class="cap dm-read" id="drift-hour"></p>
    ${tbl("drift-tbl", [["Years"], ["Fed days", 1], ["Average, Fed days", 1], ["Average, ordinary days", 1], ["Could chance explain it?"]])}
    <p class="cap" style="margin-top:12px">This is a record of the past, not a recommendation. A pattern that held in one period can fade once it is widely known.</p></div>
</div></section>

<section class="sm-sec" id="years" aria-labelledby="h-years"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-years">How much of each year&rsquo;s movement fell on these few days?</h2>
  <p class="lede" id="years-lede"></p>
  <div class="card sm-panel"><h3>Share of the year&rsquo;s total movement on announcement days</h3><p class="cap">Movement is every day&rsquo;s move added up, falls counted the same as rises. The bar is the announcement days&rsquo; share of it. The short line is their share of the year&rsquo;s trading days: a bar above its line means those days moved more than their number alone would give them.</p>
    <ul class="sm-key" id="years-key"></ul>
    <div class="sm-chart" id="years-chart"></div>
    <p class="cap dm-read" id="years-read"></p>
    <p class="cap dm-read" id="net-read"></p>
    ${tbl("years-tbl", [["Year"], ["Announcement days", 1], ["Their share of the movement", 1], ["Whole year&rsquo;s change", 1], ["On announcement days", 1], ["On all other days", 1]])}</div>
</div></section>

<section class="sm-sec" id="top" aria-labelledby="h-top"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-top">Which announcement days moved the most?</h2>
  <p class="lede">The twenty biggest one-day moves on announcement days since 1994. A big move on one of these days does not mean the announcement caused it: the day&rsquo;s move includes every other piece of news that day. Each link opens the official release.</p>
  <div class="card sm-panel"><h3>The biggest moves, largest first</h3><p class="cap">The S&amp;P 500 index, previous close to close.</p>
    <div class="dm-tw"><table class="sm-tbl dm-tbl dm-top"><thead><tr><th>Day</th><th>Announcement</th><th class="n">The day&rsquo;s move</th></tr></thead><tbody id="top-tbl"></tbody></table></div>
    <p class="cap dm-read" id="top-read"></p></div>
  <div class="card sm-panel"><h3>Days with two announcements</h3><p class="cap">Counted once in every total on this page, and in each kind&rsquo;s own row.</p>
    <div class="dm-tw"><table class="sm-tbl dm-tbl"><thead><tr><th>Announcements</th><th class="n">Days</th><th class="n">Most recent</th></tr></thead><tbody id="over-tbl"></tbody></table></div></div>
</div></section>

<section class="sm-sec" id="next" aria-labelledby="h-next"><div class="wrap">
  <p class="q">Question 6</p>
  <h2 id="h-next">When are the next ones?</h2>
  <p class="lede">From the official calendars of the Federal Reserve and the Bureau of Labor Statistics. Dates can move, as they did during government shutdowns. This list says nothing about what the next announcements will do.</p>
  <div class="card sm-panel"><h3>Coming announcement days</h3><p class="cap" id="next-cap"></p>
    <div class="dm-tw"><table class="sm-tbl dm-tbl"><thead><tr><th>Day</th><th>Announcement</th><th>Time, New York</th></tr></thead><tbody id="next-tbl"></tbody></table></div></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This page compares days. It cannot say why a day moved. A jobs day that fell 5% may have fallen on other news entirely, and an ordinary day may carry news just as big as any of these.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What it cannot show</h3><ul>
      <li>Ordinary days still have news: company earnings, other government reports (such as GDP, which this page does not track), events abroad. They are &ldquo;ordinary&rdquo; only in having none of these three announcements.</li>
      <li>We do not know what the market expected. A report can match forecasts and move nothing, or surprise and move a lot. The size of the surprise is not in this record.</li>
      <li>&ldquo;Could chance explain it?&rdquo; uses a rough rule: a gap smaller than two standard errors (a measure of how much an average wobbles from sample to sample) could easily be luck. Daily moves have more extreme days than that rule assumes, so treat a borderline result as borderline.</li>
      <li id="m-many"></li>
      <li id="m-hours"></li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Every daily move is the S&amp;P 500 index&rsquo;s close-to-close change. Only the split into before the bell and the trading day uses SPY, the fund that tracks the index, because the index has no trustworthy opening price in this record. The hourly view uses S&amp;P 500 futures.</li>
      <li id="m-shift"></li>
      <li id="m-split"></li>
      <li id="m-fedx"></li>
      <li>Fed decision days are the last day of each scheduled meeting. Until 1999 the Fed issued a statement only when it changed policy; the meeting day is counted either way.</li>
      <li id="m-groups"></li>
      <li id="m-src"></li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li>Fed meeting dates: <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">Federal Reserve, FOMC meeting calendars</a> and its historical pages for each year.</li>
      <li>Release dates: <a href="https://www.bls.gov/bls/news-release/empsit.htm" target="_blank" rel="noopener">BLS archive of Employment Situation releases</a> and <a href="https://www.bls.gov/bls/news-release/cpi.htm" target="_blank" rel="noopener">of Consumer Price Index releases</a>. Coming dates: the BLS schedules for <a href="https://www.bls.gov/schedule/news_release/empsit.htm" target="_blank" rel="noopener">jobs</a> and <a href="https://www.bls.gov/schedule/news_release/cpi.htm" target="_blank" rel="noopener">inflation</a>.</li>
      <li>Statement times: <a href="https://www.federalreserve.gov/newsevents/pressreleases/monetary20130313a.htm" target="_blank" rel="noopener">the Fed&rsquo;s 2013 notice moving them to 2pm</a>.</li>
      <li>Prices: Yahoo Finance, S&amp;P 500 index daily, SPY daily opens and closes, and E-mini S&amp;P 500 futures hourly, the same feed as <a href="around-the-clock.html">The Market Around the Clock</a>.</li>
      <li>The published finding on Fed days: <a href="https://www.newyorkfed.org/research/staff_reports/sr512" target="_blank" rel="noopener">Lucca and Moench, &ldquo;The Pre-FOMC Announcement Drift,&rdquo; Federal Reserve Bank of New York</a>.</li>
      <li>The page refreshes itself after each trading day and picks up newly published dates on its own.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="around-the-clock.html">See the market around the clock &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Past patterns in prices do not promise future ones. Independent research by Market Moods.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "days-that-matter.html"), html);
console.log("wrote research/days-that-matter.html", (html.length / 1024).toFixed(0) + " KB");
