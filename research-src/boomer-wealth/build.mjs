#!/usr/bin/env node
/* Builds research/boomer-wealth.html. The page reads data/boomer-wealth.json in the browser, so a data refresh
   (python3 research-src/boomer-wealth/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "The Baby Boomer Wealth Timeline";
const desc = "How much of U.S. household wealth the baby boom generation holds, in homes, stocks, cash, bonds, pensions and businesses, and a year-by-year calculation of when that generation passes on and when its wealth and homes move to someone else. A calculation from public records, not a forecast. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/boomer-wealth.html">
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
  <h1>The Baby Boomer Wealth Timeline</h1>
  <p class="deck" id="deck">Baby boomers, born 1946 to 1964, hold a large share of what U.S. households own. Here is what they own, and a calculation from public records of when the generation passes on.</p>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="card sm-panel bw-hero">
    <h2 class="bw-h2">How many boomers are still alive, year by year</h2>
    <div class="sm-chart bw-ch" id="hero-chart" tabindex="0" role="group" aria-label="Timeline chart. Use the left and right arrow keys to move through the years."></div>
    <ol class="bw-list" id="hero-list" aria-label="The four milestones on the chart"></ol>
    <p class="bw-bandtxt" id="hero-band"></p>
    <p class="bw-hint">Move across the chart, or tap a year, to read its numbers. Under each year are the ages of everyone born 1946 to 1964 on that July 1. Each chart below marks its own busiest years; deaths, wealth and homes differ a little.</p>
    <div class="bw-ro" id="hero-ro" aria-live="polite"></div>
    <p class="bw-assume"><b>What this assumes.</b> A calculation from public records, not a forecast. Boomers are counted by age and moved forward with the Census Bureau&rsquo;s projected death rates. The Fed&rsquo;s boomer net worth is split equally. A home passes on when the last person in the household dies. Gifts, moves to care, spending, growth and prices are left out. <a href="#calc">How this is calculated &rsaquo;</a></p>
    <p class="bw-stamp" id="stamp"></p>
  </div>
  <div class="sm-glance bw-glance">
    <a class="card sm-tile lead" href="#own" style="text-decoration:none"><span class="sm-lab">Share of U.S. household net worth held by boomers</span><span class="sm-num" id="g-a"></span><p class="say" id="g-a-say"></p><p class="delta" id="g-a-delta"></p><span class="go">See what they own &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="timeline" aria-labelledby="h-tl"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-tl">When do the deaths, the wealth and the homes move?</h2>
  <p class="lede">Three charts on the same years as the chart above. Each shades its own busiest years. Blue is people, teal is wealth, violet is homes. A model year runs July to June.</p>
  <div class="card sm-panel bw-p"><h3 id="p1-t"></h3><p class="cap" id="p1-c"></p>
    <div class="sm-chart bw-ch" id="p1-chart" tabindex="0" role="group" aria-label="Deaths chart. Use the left and right arrow keys to move through the years."></div><p class="bw-ro1" id="p1-ro" aria-live="polite"></p></div>
  <div class="card sm-panel bw-p"><h3 id="p2-t"></h3><p class="cap" id="p2-c"></p>
    <div class="sm-chart bw-ch" id="p2-chart" tabindex="0" role="group" aria-label="Wealth chart. Use the left and right arrow keys to move through the years."></div><p class="bw-ro1" id="p2-ro" aria-live="polite"></p></div>
  <div class="card sm-panel bw-p"><h3 id="p3-t"></h3><p class="cap" id="p3-c"></p>
    <div class="sm-chart bw-ch" id="p3-chart" tabindex="0" role="group" aria-label="Homes chart. Use the left and right arrow keys to move through the years."></div>
    <div class="sm-chart bw-ch bw-strip" id="p3b-chart" role="img"></div><p class="bw-ro1" id="p3-ro" aria-live="polite"></p>
    <p class="cap bw-base" id="p3-base"></p></div>
  <div class="card sm-panel"><h3>How much the assumptions matter</h3><p class="cap" id="sens-say"></p>
    <div class="sm-scroll"><table class="sm-tbl bw-tbl bw-wrap"><thead><tr><th scope="col">If we change this</th><th class="n" scope="col">Half gone by</th><th class="n" scope="col">Busiest years for wealth</th><th class="n" scope="col">Half the homes passed on by</th></tr></thead><tbody id="sens-tbl"></tbody></table></div></div>
  <div class="card sm-panel">
    <p class="cap bw-src" style="margin-top:0">Sources: <a href="https://www.federalreserve.gov/releases/z1/dataviz/dfa/" target="_blank" rel="noopener">Federal Reserve, Distributional Financial Accounts</a>; <a href="https://www.census.gov/data/tables/time-series/demo/popest/2020s-national-detail.html" target="_blank" rel="noopener">Census Bureau population estimates</a>; <a href="https://www.census.gov/data/datasets/2023/demo/popproj/2023-popproj.html" target="_blank" rel="noopener">Census Bureau 2023 National Population Projections</a>; <a href="https://www.census.gov/housing/hvs/data/histtabs.html" target="_blank" rel="noopener">Census Bureau Housing Vacancy Survey</a>. Our calculation.</p>
    <details class="sm-d"><summary>Read the numbers in words, and see every year as a table</summary><div class="bw-read" id="tl-read"></div><div class="sm-scroll bw-tall" tabindex="0" role="region" aria-label="Table of every model year"><table class="sm-tbl bw-tbl"><thead><tr><th scope="col">Model year</th><th class="n" scope="col">Boomers alive on July 1 (millions)</th><th class="n" scope="col">Deaths in the year (thousands)</th><th class="n" scope="col">Wealth at each death ($ trillion)</th><th class="n" scope="col">Wealth at last death in household ($ trillion)</th><th class="n" scope="col">Homes passing on (thousands)</th></tr></thead><tbody id="tl-tbl"></tbody></table></div></details>
  </div>
</div></section>

<section class="sm-sec" id="own" aria-labelledby="h-own"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-own">What do boomers own, and how much of each kind?</h2>
  <p class="lede">The Federal Reserve estimates wealth for each generation, split by kind of asset. Each row shows what boomers hold, in trillions of dollars, and then who holds all of that kind of asset in the country, split by birth year.</p>
  <div class="card sm-panel">
    <ul class="sm-key" id="own-key"></ul>
    <div id="own-rows" class="bw-gk"></div>
    <p class="cap" id="own-chk" style="margin-top:14px"></p>
    <div class="bw-read" id="own-read"></div>
    <details class="sm-d"><summary>What each kind of asset includes</summary><ul class="bw-notes" id="own-notes"></ul></details>
    <p class="cap bw-src">Source: <a href="https://www.federalreserve.gov/releases/z1/dataviz/dfa/" target="_blank" rel="noopener">Federal Reserve, Distributional Financial Accounts</a>, generation tables, latest quarter. The Fed groups people by the birth year of the household&rsquo;s reference person. Dollars as published, not adjusted.</p>
  </div>
</div></section>

<section class="sm-sec" id="since" aria-labelledby="h-since"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-since">How has the boomer share changed since 1989?</h2>
  <div class="card sm-panel"><h3>Share held by baby boomers</h3><p class="cap">Percent of the U.S. household total for each measure, each quarter since the third quarter of 1989, when boomers were 25 to 43.</p>
    <ul class="sm-key" id="h-key"></ul><div class="sm-chart" id="h-chart" role="group" aria-label="Line chart"></div>
    <div class="bw-read" id="h-read"></div>
    <details class="sm-d" id="a-det"><summary>Why the line climbs, and the same history by age group</summary><div class="bw-read" id="h-more"></div><h3 style="margin-top:18px">Share of net worth held by each age group</h3><p class="cap">Share of net worth held by each age group, as of each date.</p><ul class="sm-key" id="a-key"></ul><div class="sm-chart" id="a-chart" role="group" aria-label="Line chart"></div></details>
    <p class="cap bw-src">Source: <a href="https://www.federalreserve.gov/releases/z1/dataviz/dfa/" target="_blank" rel="noopener">Federal Reserve, Distributional Financial Accounts</a>, generation and age tables. Shares are our arithmetic on the Fed&rsquo;s dollar levels.</p>
  </div>
</div></section>

<section class="sm-sec" id="homes" aria-labelledby="h-homes"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-homes">Worry 1: heirs will not want the homes, so prices fall</h2>
  <p class="lede">This page treats it as an open question and does not predict prices. Here is what the records show, and what they leave out.</p>
  <div class="bw-two">
    <div class="card sm-panel"><h3>People by age</h3><p class="cap">One bar per year of age. Blue bars are the ages of boomers. The two paler bars (60 and 79) are half boomers, because each age holds half of two birth years.</p>
      <div class="sm-chart bw-ch" id="ho-chart" role="group" aria-label="Chart of people by age"></div>
      <p class="cap bw-src">Source: <a href="https://www.census.gov/data/tables/time-series/demo/popest/2020s-national-detail.html" target="_blank" rel="noopener">Census Bureau, population estimates by single year of age</a>.</p></div>
    <div class="card sm-panel"><div class="bw-read" id="ho-read" style="margin-top:0"></div>
      <details class="sm-d"><summary>Show households and owners by age of householder</summary><p class="cap" id="ho-note"></p><p class="cap">Millions of people and households. Shaded rows are the age groups that hold the boomers (75 and over also holds people born earlier). &ldquo;Own&rdquo; is owner households as a share of all households in the group. The first row counts people aged 15 to 24.</p>
      <div class="sm-scroll"><table class="sm-tbl bw-tbl"><thead><tr><th scope="col">Age of householder</th><th class="n" scope="col">People</th><th class="n" scope="col">House&shy;holds</th><th class="n" scope="col">Owners</th><th class="n" scope="col">Own</th></tr></thead><tbody id="ho-tbl"></tbody></table></div>
      <p class="cap bw-src">Source: <a href="https://www.census.gov/housing/hvs/data/histtabs.html" target="_blank" rel="noopener">Census Bureau, Housing Vacancy Survey, Table 12</a>; people from the population estimate.</p></details></div>
  </div>
  <div class="bw-lists">
    <div class="card bw-yes"><h3>What the records show</h3><ul id="q-home"></ul></div>
    <div class="card bw-limit"><h3>What the records leave out</h3><ul id="q-home-c"></ul></div>
  </div>
</div></section>

<section class="sm-sec" id="business" aria-labelledby="h-biz"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-biz">Worry 2: many boomer-owned businesses will close</h2>
  <p class="lede">Also an open question here, with no prediction of closings. The Census Bureau&rsquo;s Annual Business Survey asks owners of firms with paid employees how old they are. The Federal Reserve&rsquo;s Survey of Consumer Finances asks families whether they own a business.</p>
  <div class="bw-two">
    <div class="card sm-panel"><h3>Owners of employer firms, by age</h3><p class="cap">Share of owners who gave an age. Blue bars are 55 and over. One count per owner.</p>
      <div class="sm-chart" id="bz-bars" style="margin-top:12px"></div>
      <p class="cap bw-src">Source: <a href="https://www.census.gov/data/tables/2025/econ/abs/2025-abs-characteristics-of-owners.html" target="_blank" rel="noopener">Census Bureau, Annual Business Survey, characteristics of business owners</a> (2024 survey, 2023 data).</p></div>
    <div class="card sm-panel"><div class="bw-read" id="bz-read" style="margin-top:0"></div>
      <details class="sm-d"><summary>Show families that own, by age of the head</summary><p class="cap">Percent of families in each age group. Shaded rows are the age groups that hold the boomers.</p>
      <div class="sm-scroll"><table class="sm-tbl bw-tbl"><thead><tr><th scope="col">Age</th><th class="n" scope="col">Own a business</th><th class="n" scope="col">Own a home</th><th class="n" scope="col">Own other housing</th></tr></thead><tbody id="bz-scf"></tbody></table></div>
      <p class="cap bw-src">Source: <a href="https://www.federalreserve.gov/econres/scfindex.htm" target="_blank" rel="noopener">Federal Reserve, Survey of Consumer Finances</a>, bulletin Table 9. &ldquo;Other housing&rdquo; is other residential property.</p></details>
      <details class="sm-d"><summary>Show every sector as a table</summary><div class="sm-scroll bw-tall" tabindex="0" role="region" aria-label="Owner ages by sector"><table class="sm-tbl bw-tbl"><thead><tr><th scope="col">Sector</th><th class="n" scope="col">Owners who gave an age (thousands)</th><th class="n" scope="col">Aged 65 and over</th><th class="n" scope="col">Aged 55 and over</th></tr></thead><tbody id="bz-tbl"></tbody></table></div></details></div>
  </div>
  <div class="bw-lists">
    <div class="card bw-yes"><h3>What the records show</h3><ul id="q-biz"></ul></div>
    <div class="card bw-limit"><h3>What the records leave out</h3><ul id="q-biz-c"></ul></div>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What no one can know, and how this is calculated</h2>
  <div class="bw-lists"><div class="card bw-unk"><h3>What no one can know from these numbers</h3><ul id="q-unk"></ul></div></div>
  <div class="card bw-calc" id="calc"><details id="calc-det"><summary class="bw-sum">How this is calculated, and the weak spots</summary><ul id="calc-list" style="margin-top:12px"></ul></details></div>
  <div class="card bw-calc"><details><summary class="bw-sum">Sources, and what we could not use</summary><ul id="src-list" style="margin-top:12px"></ul>
    <ul><li>Not used: the Social Security Administration&rsquo;s life tables, because its website refuses automated readers (it answers &ldquo;Access Denied&rdquo;, even for its robots.txt file), and the National Center for Health Statistics life tables, because the CDC file server&rsquo;s robots.txt disallows automated reading. We used the Census Bureau&rsquo;s projected survival ratios instead.</li>
    <li>Not found: a government count of what heirs do with inherited homes or businesses, and a count of employees at firms by owner age. The Survey of Consumer Finances records inheritances received, but only in its microdata files, which this page does not read. Census new-home completions and business formation counts were not read.</li>
    <li>The wealth figures are estimates. The Fed builds them from its national balance sheet and from the Survey of Consumer Finances, and revises them. The Census population figures are estimates too.</li></ul></details></div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="who-owns.html">See who owns U.S. stocks &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A calculation from public records, not a forecast. Independent research by Market Moods, not affiliated with or endorsed by the Federal Reserve or the U.S. Census Bureau.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "boomer-wealth.html"), html);
console.log("wrote research/boomer-wealth.html", (html.length / 1024).toFixed(0) + " KB");
