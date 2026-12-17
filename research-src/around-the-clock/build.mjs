#!/usr/bin/env node
/* Builds research/around-the-clock.html. The page reads data/around-the-clock.json in the browser, so a data refresh
   (python3 research-src/around-the-clock/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "The Market Around the Clock";
const desc = "Which hours of the day and night move U.S. stocks: Asia's hours, Europe's hours, the hour before the opening bell or the trading day itself. Two years hour by hour, and night against day since 1993. Not investment advice.";

/* the 24 hours from one 4pm close to the next: [css colour, hours long] */
const ribbon = [["--c-rest", 2], ["--c-hedge", 9], ["--c-foreign", 5], ["--c-pens", 1.5], ["--c-small", 6.5]];
const ticks = [[0, "4pm", ""], [2, "6pm", "opt"], [11, "3am", ""], [16, "8am", ""], [17.5, "9:30am", "opt"], [24, "4pm", ""]];
const wins = [
  ["--c-rest", "After the close", "4pm to 6pm", "The first two hours after the stock market shuts, when many U.S. companies report their earnings. We also count weekends and holidays here."],
  ["--c-hedge", "Asia hours", "6pm to 3am", "Evening and night in New York. Tokyo, Hong Kong, Shanghai and Sydney are at work."],
  ["--c-foreign", "Europe hours", "3am to 8am", "London, Frankfurt and Paris open at 3am New York time. Asia is closing."],
  ["--c-pens", "Before the bell", "8am to 9:30am", "Americans are back at their desks. Most U.S. economic reports come out at 8:30am."],
  ["--c-small", "U.S. trading day", "9:30am to 4pm", "The New York Stock Exchange and Nasdaq are open. This is when most shares change hands."],
];

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/around-the-clock.html">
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
  <p class="deck">The U.S. stock market is open six and a half hours a day. Prices keep moving for the other seventeen and a half. This page shows which hours did the moving.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#long" style="text-decoration:none"><span class="sm-lab">While the market was closed</span><span class="sm-num" id="g-night"></span><p class="say" id="g-night-say"></p><p class="delta" id="g-night-delta"></p><span class="go">See night against day &rsaquo;</span></a>
    <a class="card sm-tile" href="#windows" style="text-decoration:none"><span class="sm-lab" id="g-win-lab"></span><span class="sm-num" id="g-win"></span><p class="say" id="g-win-say"></p><span class="go">See all five windows &rsaquo;</span></a>
    <a class="card sm-tile" href="#tone" style="text-decoration:none"><span class="sm-lab">Does the night predict the day?</span><span class="sm-num" id="g-tone"></span><p class="say" id="g-tone-say"></p><span class="go">See what follows a big open &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="windows" aria-labelledby="h-windows"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-windows">Which part of the 24 hours moved the market?</h2>
  <p class="lede">We cut every trading day into five windows, from one 4pm close in New York to the next, and measure how far the S&amp;P 500 moved inside each one. Added together, the five windows are the whole day&rsquo;s move.</p>
  <div class="card sm-panel"><h3>The five windows, in New York time</h3><p class="cap">One full day, from the closing bell at 4pm to the next closing bell.</p>
    <div class="ac-ribbon" aria-hidden="true">${ribbon.map(r => `<span style="flex:${r[1]};background:var(${r[0]})"></span>`).join("")}</div>
    <div class="ac-ticks" aria-hidden="true">${ticks.map(t => `<span class="${t[2]}" style="left:${(100 * t[0] / 24).toFixed(2)}%">${t[1]}</span>`).join("")}</div>
    <ul class="ac-wins">${wins.map(w => `<li><i style="background:var(${w[0]})"></i><span><b>${esc(w[1])}</b><em>${esc(w[2])}</em></span><p>${esc(w[3])}</p></li>`).join("")}</ul></div>
  <div class="card sm-panel"><h3>Running total of each window</h3><p class="cap">What the market did inside each window, compounded day after day. A line that climbs means that window kept adding; a line that falls means it kept taking away.</p>
    <div class="ac-range" id="run-range" role="group" aria-label="How far back to show"><button type="button" data-n="0" aria-pressed="true">All</button><button type="button" data-n="250" aria-pressed="false">12 months</button><button type="button" data-n="63" aria-pressed="false">3 months</button></div>
    <ul class="sm-key" id="run-key"></ul>
    <div class="sm-chart" id="run"></div>
    <p class="cap" id="run-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the totals as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Window</th><th>New York time</th><th class="n">Total move</th><th class="n">Days it rose</th></tr></thead><tbody id="run-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>The last 30 trading days, window by window</h3><p class="cap">Each column is one day. Colored blocks above the line are windows where the market rose, blocks below are windows where it fell.</p>
    <div class="sm-chart" id="recent"></div>
    <p class="cap" id="recent-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See these days as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Day</th><th class="n">After the close</th><th class="n">Asia hours</th><th class="n">Europe hours</th><th class="n">Before the bell</th><th class="n">U.S. trading day</th><th class="n">Whole day</th></tr></thead><tbody id="recent-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="hours" aria-labelledby="h-hours"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-hours">Which hours are the busiest?</h2>
  <p class="lede">The running totals show direction. This shows activity: how far the price travels inside each hour of the clock, whichever way it goes.</p>
  <div class="card sm-panel"><h3>Average move inside each hour, New York time</h3><p class="cap">S&amp;P 500 futures, from 6pm one evening to 5pm the next. Taller means the price moved further in that hour, up or down. The market is shut from 5pm to 6pm. Point at a bar, or tap it, for its numbers.</p>
    <ul class="sm-key" id="hours-key"></ul>
    <div class="sm-trendbox"><div class="sm-trend ac-hours" id="hours-chart"></div><div class="sm-trendx" id="hoursx" aria-hidden="true"></div></div>
    <p class="cap" id="hours-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See every hour as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Hour</th><th>Window</th><th class="n">Average move</th><th class="n">Hours it rose</th><th class="n">All added together</th></tr></thead><tbody id="hours-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="long" aria-labelledby="h-long"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-long">Is the night&rsquo;s share a recent thing?</h2>
  <p class="lede">Hourly prices only reach back about two years. Daily opening and closing prices reach back to 1993, which is enough to split every day in two: the night (yesterday&rsquo;s close to this morning&rsquo;s open) and the day (open to close).</p>
  <div class="card sm-panel"><h3>$100 in the S&amp;P 500, held only at night or only by day</h3><p class="cap">SPY, the largest S&amp;P 500 fund, with dividends. The scale is in equal steps of growth, so the same slope means the same rate of gain anywhere on the chart.</p>
    <ul class="sm-key" id="long-key"></ul>
    <div class="sm-chart" id="long-chart"></div>
    <p class="cap" id="long-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">This is a measurement, not a way to make money. Buying at every close and selling at every open means about 500 trades a year, and the cost of all that trading would take a large part of the gain. Researchers have found the same pattern in other markets and still argue about why it exists.</p></div>
  <div class="card sm-panel"><h3>Year by year</h3><p class="cap">The night&rsquo;s move and the day&rsquo;s move for each calendar year.</p>
    <ul class="sm-key"><li><i style="background:var(--ac-night)"></i>Nights</li><li><i style="background:var(--ac-day)"></i>Days</li></ul>
    <div class="sm-chart" id="years"></div>
    <p class="cap" id="years-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the years as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Year</th><th class="n">Nights</th><th class="n">Days</th></tr></thead><tbody id="years-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>The same split for other indexes</h3><p class="cap">Each from the first day its fund traded. Smaller companies and technology stocks show the pattern more strongly.</p>
    <div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Index</th><th>Fund</th><th class="n">Nights, per year</th><th class="n">Days, per year</th><th class="n">Nights, in all</th><th class="n">Days, in all</th></tr></thead><tbody id="others-tbl"></tbody></table></div></div>
</div></section>

<section class="sm-sec" id="tone" aria-labelledby="h-tone"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-tone">Does the overnight move predict the day?</h2>
  <p class="lede">The night decides where the market opens. Whether the day then carries on in the same direction is a separate question. The record says: only weakly, and most clearly after the biggest jumps up.</p>
  <div class="card sm-panel"><h3>After each kind of opening, how often did the day end higher than it opened?</h3><p class="cap">Every trading day since 1993, grouped by how far the S&amp;P 500 fund opened from the previous close. The white mark is 50%, a coin toss.</p>
    <div class="ac-tonehead" aria-hidden="true"><span>How the day opened</span><span>Days</span><span>Days that then rose</span><span></span></div>
    <ul class="ac-tone" id="tone-rows"></ul>
    <p class="cap" id="tone-read" style="margin-top:14px"></p>
    <p class="cap" id="tone-now" style="margin-top:8px"></p></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">&ldquo;Asia hours&rdquo; means the hours when Asia&rsquo;s markets are open. It does not mean investors in Asia made the move. The record shows when prices changed, not who was trading.</p>
  <div class="sm-notes">
    <div class="card note"><h3>Who is trading at night</h3><ul>
      <li>Overnight prices come from S&amp;P 500 futures, contracts traded electronically in Chicago almost 24 hours a day from Sunday evening to Friday afternoon. Traders around the world can reach them, and U.S. firms trade them at night too.</li>
      <li>Much of what moves the night is American news: company earnings after 4pm and government reports at 8:30am. News from abroad matters most when it is large.</li>
      <li>Investors outside the U.S. do own a large share of U.S. stocks. <a href="smart-money.html#size">Who owns the market</a> shows how much.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>The whole day and the U.S. trading day come from SPY&rsquo;s opening and closing prices, with dividends added back. The three windows before 8am come from futures prices on the hour. Before the bell is what remains of SPY&rsquo;s overnight move after those three, which makes it the least exact of the five.</li>
      <li>Window times are fixed in New York time all year. Europe and the U.S. change their clocks on different dates, so for a few weeks a year Europe opens an hour off from our 3am line.</li>
      <li id="m-skip"></li>
      <li>Moves are added the way growth compounds, so the windows of a day multiply out to that day&rsquo;s move exactly.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li>Yahoo Finance: daily prices and dividends for SPY, QQQ, DIA and IWM; hourly prices for E-mini S&amp;P 500 futures. The same feed the rest of Market Moods reads.</li>
      <li>Research on the pattern: <a href="https://www.newyorkfed.org/research/staff_reports/sr917" target="_blank" rel="noopener">Federal Reserve Bank of New York, &ldquo;The Overnight Drift&rdquo;</a>.</li>
      <li>The page refreshes itself after each trading day.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a><a class="btn" href="../index.html">See the markets move &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Past patterns in prices do not promise future ones. Independent research by Market Moods.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "around-the-clock.html"), html);
console.log("wrote research/around-the-clock.html", (html.length / 1024).toFixed(0) + " KB");
