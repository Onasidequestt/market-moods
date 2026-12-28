#!/usr/bin/env node
/* Builds research/fed-statement.html. The page reads data/fed-statement.json in the browser, so a data refresh
   (python3 research-src/fed-statement/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "What Changed in the Fed’s Statement";
const desc = "After each interest-rate meeting the Federal Reserve publishes a short statement. See exactly which words were added and which were dropped since the meeting before, with the rate decision and the vote, for every statement since 1994. Built from the Fed’s own published text. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/fed-statement.html">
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
<a class="skip" href="#main">Skip to the statement</a>
<div class="glow" aria-hidden="true"></div>
${siteHeader(false)}
<main id="main">
<section class="sm-hero"><div class="wrap">
  <p class="eyebrow">Research tool</p>
  <h1>What Changed in the Fed&rsquo;s Statement</h1>
  <p class="deck">The exact words the Federal Reserve added and dropped after each interest-rate meeting, next to the rate decision and the vote.</p>
  <p class="fs-intro">The Federal Open Market Committee, or FOMC, is the group inside the Federal Reserve that sets U.S. interest rates. It meets eight times a year on a set schedule, and now and then in between. After a meeting it publishes a short statement. Most of the wording is carried over from the meeting before, so the few words that change are what people look for. This page lines the statements up and marks those words.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the statements are"></ul>
  <noscript><p class="sm-load card">This page compares the statements in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the statements<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<section class="sm-sec" id="latest" aria-labelledby="h-latest" style="margin-top:34px"><div class="wrap">
  <p class="q">Statement by statement</p>
  <h2 id="h-latest">What was added and what was dropped</h2>
  <p class="lede">The page opens on the latest statement, compared with the one before it. Pick any other statement to see its changes, or choose two statements of your own to compare.</p>
  <div class="card fs-bar">
    <label>Statement<select id="pick" aria-label="Choose a statement"></select></label>
    <label>Compared with<select id="pick-vs" aria-label="Choose the earlier statement to compare with"></select></label>
    <div class="fs-step"><button class="btn" type="button" id="prev">&lsaquo; Earlier</button><button class="btn" type="button" id="next">Later &rsaquo;</button><button class="btn" type="button" id="latest-btn">Latest</button></div>
  </div>
  <div class="fs-when"><h3 id="m-date"></h3><span id="m-kind"></span></div>
  <div class="sm-glance fs-glance">
    <div class="card sm-tile"><span class="sm-lab">Rate decision</span><span class="sm-num" id="g-rate"></span><p class="say" id="g-rate-say"></p><p class="delta" id="g-rate-delta"></p></div>
    <div class="card sm-tile"><span class="sm-lab">Vote, for and against</span><span class="sm-num" id="g-vote"></span><p class="say" id="g-vote-say"></p></div>
    <div class="card sm-tile"><span class="sm-lab">New wording</span><span class="sm-num" id="g-new"></span><p class="say" id="g-new-say"></p></div>
  </div>
  <div class="card sm-panel">
    <h3>The statement, with its changes marked</h3>
    <p class="cap">The rate in question is the federal funds rate: what banks charge each other for overnight loans. The Fed sets a target for it, and other borrowing costs tend to follow.</p>
    <div class="fs-tools">
      <ul class="fs-key" aria-label="How changes are marked"><li><ins class="fs-add">Underlined</ins>&nbsp;= added in the later statement</li><li><del class="fs-del">Struck through</del>&nbsp;= dropped from the earlier one</li></ul>
      <div class="fs-seg" id="view" role="group" aria-label="Choose a layout"><button type="button" data-v="two">Side by side</button><button type="button" data-v="one">One text</button></div>
    </div>
    <div class="fs-head" id="diff-head"><span id="dh-a"></span><span id="dh-b"></span></div>
    <div class="fs-diff" id="diff"></div>
    <p class="fs-sum"><span id="vs-note"></span><span id="diff-sum"></span></p>
    <div class="fs-vote" id="vote-wrap"><h4>The vote, in the Fed&rsquo;s words</h4><div id="vote"></div></div>
    <p class="fs-src" id="src"></p>
  </div>
</div></section>

<section class="sm-sec" id="time" aria-labelledby="h-time"><div class="wrap">
  <p class="q">Through time</p>
  <h2 id="h-time">How the statement has changed over the years</h2>
  <p class="lede">Each column is one statement, so a year with more statements takes more room. Move across the charts to read a statement&rsquo;s numbers. Click a column to jump to its changes above. On a phone, tap a column, then press &ldquo;Show its changes&rdquo; under the charts.</p>
  <div class="card sm-panel">
    <h3>Rate, new wording, length, votes against and subjects, statement by statement</h3>
    <p class="cap">New wording is measured against the statement before. The subject strips count a short list of plain words, given under Method below.</p>
    <div class="fs-tools">
      <ul class="sm-key fs-key2" style="margin:0"><li><i class="ln" style="background:var(--c-small)"></i>Rate target (a band since December 2008)</li><li><i class="fs-tri"></i>Unscheduled meeting</li><li><i style="background:var(--c-pens)"></i>New words</li><li><i style="background:var(--c-rest)"></i>Length</li><li><i style="background:var(--c-hedge)"></i>Votes against</li><li><i style="background:var(--c-foreign)"></i>Mentions</li></ul>
      <div class="fs-seg" id="tl-range" role="group" aria-label="Choose how many years to show"><button type="button" data-r="all">All years</button><button type="button" data-r="20">20 years</button><button type="button" data-r="10">10 years</button></div>
    </div>
    <div class="sm-chart fs-tl" id="tl"></div>
    <p class="fs-read" id="tl-read" aria-live="polite"></p>
    <p class="cap" id="tl-say" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">The share of new words counts every word that is not carried over in place from the statement before. A statement that only swaps a date or a name scores low. One that is rewritten from the top scores high. The count says how much changed, not what the change means.</p>
    <details class="sm-d"><summary>See every statement as a table</summary><p class="fs-swipe">Swipe sideways to see every column.</p><div class="sm-scroll"><table class="sm-tbl fs-all"><thead><tr><th>Released</th><th>Meeting</th><th class="n">Rate target</th><th class="n">Change, points</th><th class="n">Vote</th><th class="n">New words</th><th class="n">Words</th><th>Source</th></tr></thead><tbody id="all-tbl"></tbody></table></div></details>
  </div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This page shows which words changed. It does not say what the Fed meant by a change, and it does not rate a statement in any way. For that, read the statement itself. Every one is linked.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What is here</h3><ul>
      <li>All <span id="n-all"></span> statements the Fed lists with its meetings, from <span id="first-day"></span> on. Before 2000 the Fed&rsquo;s site lists a statement for only some meetings. From 2000 on there is one for every scheduled meeting that was held.</li>
      <li>Unscheduled meetings are marked. A statement from one is compared like any other when it sets the rate, as on March 3, March 15 and March 23, 2020.</li>
      <li><span id="n-other"></span> unscheduled announcements were narrow notices, not policy statements: cash for markets and a short note on market strains in August 2007, joint notices with other central banks in March 2008 and May 2010, and Treasury bill purchases in October 2019. You can open them from the list, but they are left out of the charts and are skipped when choosing the statement to compare with.</li>
      <li>Not included: the separate &ldquo;implementation note&rdquo;, the statement on longer-run goals, meeting minutes, and other press releases.</li></ul></div>
    <div class="card note"><h3>How the comparison is made</h3><ul>
      <li>Each statement is split into sentences. A sentence is matched with a sentence in the other statement when at least half of their words line up in the same order. Inside a matched pair, the words that differ are marked. A sentence with no match is marked whole.</li>
      <li>A sentence that moved to a new place can show as dropped in one spot and added in another.</li>
      <li>The list of who voted is kept apart from the comparison, since the voting members change each year. It is shown in full under the text.</li>
      <li>The rate target and the vote count are read from the statement&rsquo;s own words. The change in the rate is the target minus the target in the statement before. Where the target is a range, the top of the range is used, so the move in December 2008 from 1.00% to a range of 0% to 0.25% counts as 0.75.</li>
      <li>Seven statements from 1995 to 1998 give the rate only roughly (&ldquo;from about 6 percent to about 5-3/4 percent&rdquo;). Those words are quoted, and no number is charted.</li>
      <li>Plain typing differences are evened out so they do not show as changes: curly and straight quote marks, and the special hyphen the Fed uses in &ldquo;3&#8209;1/2&rdquo;.</li>
      <li>Subject words counted, in any letter case. Inflation and prices: inflation, inflationary, disinflation, deflation, prices, and price (but not in &ldquo;price stability&rdquo;, the name of the goal). Jobs: employment, unemployment, labor, job, jobs, payroll, payrolls, hiring, workforce. Growth: growth, economic activity, economic expansion, recovery, output. Risks and uncertainty: risk, risks, uncertain, uncertainty, uncertainties. Balance sheet: balance sheet, securities, purchases, holdings, and words starting with reinvest.</li></ul></div>
    <div class="card note"><h3>Source</h3><ul>
      <li><a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener">Board of Governors of the Federal Reserve System, FOMC meeting calendars and statements</a>, and its <a href="https://www.federalreserve.gov/monetarypolicy/fomc_historical_year.htm" target="_blank" rel="noopener">historical materials by year</a>. Each statement on this page links to its original.</li>
      <li>The Federal Reserve Board states that information on its website is in the public domain unless marked otherwise, and asks that it be cited as the source (<a href="https://www.federalreserve.gov/disclaimer.htm" target="_blank" rel="noopener">its notice</a>).</li>
      <li>Statements come out at 2:00 p.m. Eastern time on the last day of a meeting. This page checks for a new one that afternoon and again in the evening, reads the latest three again on each check in case of a correction, and reads everything again once a week.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="days-that-matter.html">See the days that matter &rsaquo;</a><a class="btn" href="around-the-clock.html">See the market around the clock &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of the Federal Reserve&rsquo;s published words, not a reading of what they mean. Independent research by Market Moods, not affiliated with or endorsed by the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "fed-statement.html"), html);
console.log("wrote research/fed-statement.html", (html.length / 1024).toFixed(0) + " KB");
