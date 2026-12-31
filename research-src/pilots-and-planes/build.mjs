#!/usr/bin/env node
/* Builds research/pilots-and-planes.html. The page reads data/pilots-and-planes.json in the browser, so a data refresh
   (python3 research-src/pilots-and-planes/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Pilots and Planes: Who Flies, How Old They Are, and When They Stop";
const desc = "How many pilots the FAA counts, how old they are, where they live, how many general aviation aircraft there are and how old they are, and a calculation of when the older pilots in the latest FAA count stop being counted as active. The FAA has no record of aircraft owners' ages, so pilots stand in for them and the page says so. A calculation from public records, not a forecast. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/pilots-and-planes.html">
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
  <h1>Pilots and Planes: Who Flies, How Old They Are, and When They Stop</h1>
  <p class="deck" id="deck">The FAA counts every active pilot in the country by age. This follows the older ones forward, using the FAA&rsquo;s own tables.</p>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="card sm-panel pp-hero">
    <h2 class="pp-h2">How many older pilots are still counted as active, year by year</h2>
    <p class="cap" id="hero-cap"></p>
    <div class="sm-chart pp-ch" id="hero-chart" tabindex="0" role="group" aria-label="Timeline chart. Use the left and right arrow keys to move through the years."></div>
    <ol class="pp-list" id="hero-list" aria-label="The three milestones on the chart"></ol>
    <p class="pp-bandtxt" id="hero-band"></p>
    <p class="pp-hint">Move across the chart, or tap a year, to read its numbers. Under each year is the age of the youngest person in the group that year. The shaded years are the ones with the most pilots stopping.</p>
    <div class="pp-ro" id="hero-ro" aria-live="polite"></div>
    <p class="pp-assume"><b>What this assumes.</b> A calculation from public records, not a forecast. Pilots are grouped by age as the FAA counts them. The group includes sport pilots, who need no FAA medical and almost never leave the count; the sensitivity table shows private certificates only. Each group is moved forward with the share of that age group the FAA still counted five years later, seen in recent years. &ldquo;No longer counted&rdquo; means stopped flying, died, moved to a different kind of medical rule, or moved up to a higher certificate. No new pilots are added. No one is assumed to sell a plane. <a href="#calc">How this is calculated &rsaquo;</a></p>
    <p class="pp-stamp" id="stamp"></p>
  </div>
  <div class="sm-glance pp-glance">
    <a class="card sm-tile lead" href="#age" style="text-decoration:none"><span class="sm-lab">Share of pilots who fly for themselves who are 65 or older</span><span class="sm-num" id="g-a"></span><p class="say" id="g-a-say"></p><p class="delta" id="g-a-delta"></p><span class="go">See the ages &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="pilots" aria-labelledby="h-pilots"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-pilots">How many pilots are there, and what kind?</h2>
  <p class="lede">The FAA publishes a count of &ldquo;active&rdquo; pilots each year. Each pilot is counted once, under the highest certificate held.</p>
  <div class="card sm-panel">
    <div id="cert-rows" class="pp-gk"></div>
    <div class="pp-read" id="cert-read"></div>
    <div class="pp-note"><b>What &ldquo;active&rdquo; means.</b> <span id="cert-def"></span> The FAA does not publish, in these tables, how many people hold a certificate but are not active, so that number is not on this page.</div>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Tables 1, 12 and 13, at the end of the latest year.</p>
  </div>
  <div class="card sm-panel" id="age"><h3>Pilots by age</h3><p class="cap">One bar for each age group, at the end of the latest year. The dots and line show the same group in the earliest year the FAA table is read for. Darker bars are 65 and over.</p>
    <div class="pp-tabs" id="age-tabs" role="group" aria-label="Choose a group of pilots"></div>
    <ul class="sm-key" id="age-key"></ul>
    <div class="sm-chart pp-ch" id="age-chart"></div>
    <div class="pp-read" id="age-read"></div>
    <details class="sm-d"><summary>Show the numbers as a table</summary><div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead id="age-tbl-head"><tr><th scope="col">Age</th><th class="n" scope="col">Fly for themselves, latest</th><th class="n" scope="col">Fly for themselves, earliest</th><th class="n" scope="col">Licensed to fly for pay</th><th class="n" scope="col">Students</th></tr></thead><tbody id="age-tbl"></tbody></table></div></details>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Table 12 (estimated active pilot certificates by category and age group).</p>
  </div>
  <div class="card sm-panel"><h3>Average age over time</h3><p class="cap">Average age of active pilots, by certificate, at the end of each year.</p>
    <ul class="sm-key" id="avg-key"></ul><div class="sm-chart pp-ch" id="avg-chart" role="group" aria-label="Line chart"></div>
    <div class="pp-read" id="avg-read"></div>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Table 13. The FAA notes that rule changes in 2010 and 2016 changed how long student certificates stay valid, which affects the student and all-pilot lines.</p>
  </div>
  <div class="card sm-panel"><h3>Women and men</h3><p class="cap">The theory says the owners are older men. The FAA lists women separately.</p>
    <div class="pp-read" id="wm-read"></div>
    <details class="sm-d"><summary>Show women among pilots who fly for themselves, by age</summary><div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead><tr><th scope="col">Age</th><th class="n" scope="col">All</th><th class="n" scope="col">Women</th><th class="n" scope="col">Women&rsquo;s share</th></tr></thead><tbody id="wm-tbl"></tbody></table></div></details>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Tables 2 and 12a.</p>
  </div>
</div></section>

<section class="sm-sec" id="where" aria-labelledby="h-where"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-where">Where do they live?</h2>
  <div class="card sm-panel"><h3>Ten states with the most pilots who fly for themselves</h3><p class="cap">Private, sport and recreational pilots, by the state of the pilot&rsquo;s address.</p>
    <div id="st-rows" class="pp-hbs"></div><div class="pp-read" id="st-read"></div>
    <details class="sm-d"><summary>Show the FAA regions as a table</summary><div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead><tr><th scope="col">FAA region</th><th class="n" scope="col">All active pilots</th><th class="n" scope="col">Students</th><th class="n" scope="col">Fly for themselves</th><th class="n" scope="col">Commercial</th><th class="n" scope="col">Airline transport</th></tr></thead><tbody id="rg-tbl"></tbody></table></div></details>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Table 5.</p>
  </div>
</div></section>

<section class="sm-sec" id="planes" aria-labelledby="h-planes"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-planes">How many general aviation aircraft are there, and how old?</h2>
  <p class="lede">&ldquo;General aviation&rdquo; means everything that flies except the airlines and the military: small planes, helicopters, business jets, gliders and homebuilt aircraft. The FAA asks a sample of owners each year whether their aircraft flew.</p>
  <div class="card sm-panel"><h3>Registered and flying</h3><p class="cap">Every aircraft the survey covers, by kind. The bar shows the share the survey found active.</p>
    <div id="fl-rows" class="pp-gk"></div><div class="pp-read" id="fl-read"></div>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/general_aviation" target="_blank" rel="noopener">FAA, General Aviation and Part 135 Activity Survey</a>, Tables 1.1, 2.1 and 3.1. Estimates from a sample; the FAA gives the margin of error for each.</p>
  </div>
  <div class="card sm-panel"><h3>How old the aircraft are</h3><p class="cap">Registered aircraft by years since they were built. The darker bar is the part that was active.</p>
    <div class="pp-tabs" id="ac-tabs" role="group" aria-label="Choose a group of aircraft"></div>
    <ul class="sm-key" id="ac-key"></ul><div class="sm-chart pp-ch" id="ac-chart"></div><div class="pp-read" id="ac-read"></div>
    <details class="sm-d"><summary>Show the numbers as a table</summary><div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead><tr><th scope="col">Age of aircraft</th><th scope="col">Built</th><th class="n" scope="col">Registered</th><th class="n" scope="col">Active</th><th class="n" scope="col">Share active</th><th class="n" scope="col">Average hours flown</th></tr></thead><tbody id="ac-tbl"></tbody></table></div></details>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/general_aviation" target="_blank" rel="noopener">FAA, General Aviation and Part 135 Activity Survey</a>, Table 2.4 (all aircraft) and 2.4a (single-engine piston airplanes).</p>
  </div>
  <div class="card sm-panel"><h3>What the aircraft are used for</h3><p class="cap" id="use-cap"></p>
    <div id="use-rows" class="pp-hbs"></div>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/general_aviation" target="_blank" rel="noopener">FAA, General Aviation and Part 135 Activity Survey</a>, Table 1.2. &ldquo;Personal&rdquo; is the survey&rsquo;s own category for aircraft flown mainly for personal reasons.</p>
  </div>
</div></section>

<section class="sm-sec" id="theory" aria-labelledby="h-theory"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-theory">Will older pilots soon stop flying, and will many planes come up for sale?</h2>
  <p class="lede">This page treats it as an open question and predicts nothing. Here is what the records show, and what they leave out. The first part is about the pilots; the aircraft come after.</p>
  <div class="card sm-panel"><h3>How many stay in the count as they get older</h3><p class="cap">For each age group, the share of pilots still counted in the group five years older. 100% would mean no one dropped out and no one joined.</p>
    <ul class="sm-key" id="ret-key"></ul><div class="sm-chart pp-ch" id="ret-chart"></div><div class="pp-read" id="ret-read"></div>
    <details class="sm-d"><summary>Show the numbers as a table</summary><div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead><tr><th scope="col">Age group at the start</th><th class="n" scope="col" id="ret-th1"></th><th class="n" scope="col" id="ret-th2"></th></tr></thead><tbody id="ret-tbl"></tbody></table></div></details>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Table 12, one year compared with the year five years later. Our arithmetic. There is no table for 2024, so pairs ending 2024 are missing.</p>
  </div>
  <div class="card sm-panel pp-p"><h3 id="stops-t"></h3><p class="cap" id="stops-c"></p>
    <ul class="sm-key" id="stops-key"></ul><div class="sm-chart pp-ch" id="stops-chart" tabindex="0" role="group" aria-label="Chart of stops per year. Use the left and right arrow keys to move through the years."></div><p class="pp-ro1" id="stops-ro" aria-live="polite"></p></div>
  <div class="card sm-panel"><h3>And who is coming in behind them?</h3><p class="cap">Bars: new airplane private pilot certificates the FAA issued each calendar year (first-time certificates, any age). The dashed line is the calculation above, for one year.</p>
    <div class="sm-chart pp-ch" id="in-chart"></div><div class="pp-read" id="in-read"></div>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a>, Tables 1 and 17.</p></div>
  <div class="card sm-panel"><h3>How much the assumptions matter</h3><p class="cap" id="sens-say"></p>
    <div class="sm-scroll"><table class="sm-tbl pp-tbl pp-wrap"><thead><tr><th scope="col">If we change this</th><th class="n" scope="col">Starting group</th><th class="n" scope="col">Half gone by</th><th class="n" scope="col">Most stopping each year</th><th class="n" scope="col">Stop in the first year</th></tr></thead><tbody id="sens-tbl"></tbody></table></div></div>
  <div class="card sm-panel"><h3>What the FAA itself projects</h3><p class="cap">The FAA&rsquo;s own forecast, not ours: active airplane private pilots and active piston airplanes.</p>
    <div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead><tr><th scope="col">Year</th><th class="n" scope="col">Private pilots (airplane)</th><th class="n" scope="col">Piston airplanes (active)</th></tr></thead><tbody id="fc-tbl"></tbody></table></div>
    <div class="pp-read" id="fc-read"></div>
    <p class="cap pp-src">Source: <a href="https://www.faa.gov/data_research/aviation/aerospace_forecasts" target="_blank" rel="noopener">FAA Aerospace Forecast</a>, general aviation tables 28 and 30. Private pilots here are airplane private pilots only, so they differ a little from the age table, which also counts helicopter and glider holders.</p></div>
  <div class="card sm-panel"><h3>The medical question</h3><p class="cap" id="med-cap"></p>
    <div class="sm-chart pp-ch" id="med-chart"></div><div class="pp-read" id="med-read"></div>
    <details class="sm-d"><summary>Show the numbers as a table</summary><div class="sm-scroll"><table class="sm-tbl pp-tbl"><thead><tr><th scope="col">Age at the exam</th><th class="n" scope="col">Special issuance</th><th class="n" scope="col">No special issuance</th><th class="n" scope="col">Share needing one</th></tr></thead><tbody id="med-tbl"></tbody></table></div></details>
    <ul class="pp-notes" id="bm-list"></ul>
    <p class="cap pp-src">Sources: <a href="https://www.faa.gov/data_research/research/med_humanfacs/oamtechreports" target="_blank" rel="noopener">FAA, Aerospace Medical Certification Statistical Handbook</a> and <a href="https://www.faa.gov/sites/faa.gov/files/PL_114-190_Sec_2307_Effects_Regulatory_Changes_to_Medical_Certification_Certain_Small_Aircraft_Pilots.pdf" target="_blank" rel="noopener">FAA report to Congress on BasicMed</a>. Numbers read by hand from the PDFs.</p></div>
  <div class="pp-lists">
    <div class="card pp-yes"><h3>What the records show</h3><ul id="q-th"></ul></div>
    <div class="card pp-limit"><h3>What the records leave out</h3><ul id="q-th-c"></ul></div>
  </div>
</div></section>

<section class="sm-sec" id="aircraft" aria-labelledby="h-aircraft"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-aircraft">If owners aged like pilots, when would planes change hands?</h2>
  <p class="lede">An illustration, and it needs a fact no public record gives: how old aircraft owners are. We borrow the pilots&rsquo; ages and say so. It shows how much the answer depends on the missing fact. It is not a finding about owners.</p>
  <div class="card sm-panel pp-p"><h3>Personal-use aircraft whose owner would have stopped being counted as a pilot (illustration)</h3><p class="cap">The pilots&rsquo; calculation scaled to the number of personal-use aircraft. Assumes any pilot is as likely as any other to own an aircraft; owner ages are not public.</p>
    <ul class="sm-key" id="ac2-key"></ul><div class="sm-chart pp-ch" id="ac2-chart" tabindex="0" role="group" aria-label="Chart of aircraft per year. Use the left and right arrow keys to move through the years."></div><p class="pp-ro1" id="ac2-ro" aria-live="polite"></p>
    <div class="pp-read" id="ac2-read"></div>
    <div class="sm-scroll"><table class="sm-tbl pp-tbl pp-wrap"><thead><tr><th scope="col">If owners are like</th><th class="n" scope="col">Aircraft a year, busiest years</th><th class="n" scope="col">Most each year</th><th class="n" scope="col">Half of the aircraft by</th></tr></thead><tbody id="ac2-tbl"></tbody></table></div>
    <p class="cap pp-src">Sources: <a href="https://www.faa.gov/data_research/aviation_data_statistics/general_aviation" target="_blank" rel="noopener">FAA, General Aviation and Part 135 Activity Survey</a> (aircraft) and <a href="https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics" target="_blank" rel="noopener">FAA, U.S. Civil Airmen Statistics</a> (pilot ages). Our calculation.</p></div>
  <div class="pp-lists">
    <div class="card pp-yes"><h3>What the records do show about the aircraft</h3><ul id="ac2-facts"></ul></div>
    <div class="card pp-unk"><h3>What no one can know from these numbers</h3><ul id="q-unk"></ul></div>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">How this is calculated, and what we could not use</h2>
  <div class="card pp-calc" id="calc"><details id="calc-det"><summary class="pp-sum">How this is calculated, and the weak spots</summary><ul id="calc-list" style="margin-top:12px"></ul></details></div>
  <div class="card pp-calc"><details><summary class="pp-sum">Sources, and what we could not use</summary><ul id="src-list" style="margin-top:12px"></ul>
    <ul><li>Not used: the FAA aircraft registry and airmen registry downloads at registry.faa.gov. They refuse automated readers (&ldquo;403&rdquo;), and this page does not disguise its reader to get around that. They are where a count of all certificate holders, and owner names, would be found. Neither has owner birth dates.</li>
    <li>Not used: the National Transportation Safety Board&rsquo;s accident database. It records the age of pilots and whether the flight was personal, but only in Microsoft Access files, which this page&rsquo;s reader cannot open, and it covers accident pilots only, not owners.</li>
    <li>Not used: surveys of aircraft owners by aviation associations. Their terms are not ours to republish. We make no claim about owner age from them.</li>
    <li>The pilot counts are estimates from FAA records, and the aircraft figures come from a sample survey. Both are revised.</li></ul></details></div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="boomer-wealth.html">See the baby boomer wealth timeline &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A calculation from public records, not a forecast. Independent research by Market Moods, not affiliated with or endorsed by the Federal Aviation Administration.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "pilots-and-planes.html"), html);
console.log("wrote research/pilots-and-planes.html", (html.length / 1024).toFixed(0) + " KB");
