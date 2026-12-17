#!/usr/bin/env node
/* Builds research/annual-reports.html. The page reads data/annual-reports.json (and data/annual-reports/<TICKER>.json
   when a company is opened) in the browser, so a data refresh (python3 research-src/annual-reports/fetch.py) needs
   no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "What Companies Now Say Could Go Wrong";
const desc = "Every S&P 500 company lists its risks in its annual report to the SEC. We compare this year's list with last year's and show the risks a program could not find in last year's report. Built from SEC filings. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/annual-reports.html">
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
  <p class="deck">Every year each large U.S. company must list what it thinks could go wrong, in its annual report to the SEC (the Form 10-K), in a part called &ldquo;Item 1A. Risk Factors&rdquo;. The list is long and changes little from year to year. We put this year&rsquo;s next to last year&rsquo;s and show the risks that look new.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#themes" style="text-decoration:none"><span class="sm-lab">Have at least one new risk</span><span class="sm-num" id="g-add"></span><p class="say" id="g-add-say"></p><span class="go">See what they added &rsaquo;</span></a>
    <a class="card sm-tile" href="#themes" style="text-decoration:none"><span class="sm-lab" id="g-theme-lab"></span><span class="sm-num" id="g-theme"></span><p class="say" id="g-theme-say"></p><span class="go">See every theme &rsaquo;</span></a>
    <a class="card sm-tile" href="#length" style="text-decoration:none"><span class="sm-lab">Typical risk section</span><span class="sm-num" id="g-len"></span><p class="say" id="g-len-say"></p><span class="go">See how long they are &rsaquo;</span></a>
  </div>
  <p class="ar-caution" id="caution"></p>
  <p class="ar-cover card" id="cover"></p>
</div>

<section class="sm-sec" id="themes" aria-labelledby="h-themes"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-themes">Which risks are companies adding this year?</h2>
  <p class="lede">Each risk in the list starts with a one-sentence heading. We took every heading our program marked as new and counted how many companies used a few plain words in them, such as &ldquo;artificial intelligence&rdquo; or &ldquo;tariffs&rdquo;. A new risk is the company&rsquo;s own caution, written broadly because the law asks for it. It is not a forecast, and it is not news that something has happened.</p>
  <div class="card sm-panel"><h3>Companies with a new risk on each theme</h3><p class="cap" id="th-cap"></p>
    <div class="ar-themes" id="th"></div>
    <p class="cap" id="th-read" style="margin-top:14px"></p>
    <div class="ar-open" id="th-open" hidden></div>
    <details class="sm-d"><summary>See the counts as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Theme</th><th class="n">Companies</th><th>Words we looked for</th></tr></thead><tbody id="th-tbl"></tbody></table></div></details>
    <details class="sm-d"><summary>See the words that turn up most in new headings</summary><p class="cap">Words found in a company&rsquo;s new headings and not in its other changed headings, counted once per company. This is the list we chose the themes from.</p><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Word</th><th class="n">Companies</th></tr></thead><tbody id="wd-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="change" aria-labelledby="h-change"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-change">Which companies list the most new risks?</h2>
  <p class="lede">For each company we count the risks our program could not find in last year&rsquo;s report. We rank only companies with at least 15 risks in both years whose headings it could read cleanly; with fewer headings, one new paragraph can look like a new risk or be missed.</p>
  <div class="card sm-panel sm-board ar-board"><h3>Risks our program could not find in last year&rsquo;s report</h3><p class="cap" id="ch-cap"></p>
    <p class="cap" id="ch-note"></p>
    <ol class="sm-rows" id="ch"></ol>
    <button class="btn sm-all" type="button" id="ch-all"></button>
    <p class="cap" id="ch-read" style="margin-top:14px"></p></div>
  <div class="card sm-panel"><h3>Companies left out of the counts</h3><p class="cap" id="reorg-cap"></p>
    <ul class="ar-hits" id="reorg"></ul></div>
  <div class="card sm-panel"><h3>By type of company</h3><p class="cap">Share of the companies compared in each sector that have at least one new risk.</p>
    <div class="ar-bars" id="sec"></div>
    <p class="cap" id="sec-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the sectors as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Sector</th><th class="n">Companies</th><th class="n">New risks, average</th><th class="n">At least one</th></tr></thead><tbody id="sec-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="find" aria-labelledby="h-find"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-find">What is new for one company?</h2>
  <p class="lede">Type a name or a ticker symbol and choose the company. You will see the headings of the risks our program could not find in last year&rsquo;s report, in the company&rsquo;s own words, with a link to the filing.</p>
  <div class="card sm-panel"><label class="ar-find">Find a company <input type="search" id="q" placeholder="Name or symbol" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
    <ul class="ar-hits" id="hits"></ul>
    <div class="ar-co" id="co" aria-live="polite"></div></div>
</div></section>

<section class="sm-sec" id="length" aria-labelledby="h-length"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-length">How long are these sections, and are they growing?</h2>
  <p class="lede">We count the words in each company&rsquo;s risk section in both years. A longer section is not a sign of more danger: it can mean more detail on the same risks.</p>
  <div class="card sm-panel"><h3>Change in length from last year&rsquo;s report</h3><p class="cap" id="ln-cap"></p>
    <div class="ar-hist" id="hist"></div>
    <p class="cap" id="ln-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See the longest and shortest sections</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Company</th><th class="n">Words this year</th><th class="n">Last year</th><th class="n">Change</th><th class="n">Risks</th></tr></thead><tbody id="ln-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">This is a record of what companies wrote, sorted by a computer program that compares text. It is not a judgment of how risky a company is, and not a recommendation to buy or sell anything.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What the program can get wrong</h3><ul>
      <li>It compares words, not meaning. A risk kept in the same words but with one important number changed is not new.</li>
      <li id="m-check"></li>
      <li>&ldquo;Not found this year&rdquo; and &ldquo;reworded&rdquo; are not reliable, so they are not counted anywhere on the page. A company often merges two risks into one, splits one into several, or rewrites a heading so much that the program cannot pair it with last year&rsquo;s; it then looks as if a risk was dropped when it was not. In an earlier check, about half the risks listed as dropped were still there in other words. They are shown only inside each company&rsquo;s card, closed by default.</li>
      <li>The program prefers to miss a new risk rather than list an old one, so a company with &ldquo;none found&rdquo; may still have one: often a new risk that reuses words from last year&rsquo;s text.</li>
      <li>Companies with too few headings, a rewritten whole list, or headings broken across lines are not compared (Question 2). Companies whose reports we could not read are listed below, with the reason.</li>
      <li>&ldquo;This year&rdquo; means each company&rsquo;s latest annual report, so the dates differ.</li></ul>
      <details class="sm-d"><summary id="fail-sum">Companies we could not read</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Company</th><th>Why</th></tr></thead><tbody id="fail-tbl"></tbody></table></div></details></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>For each company we take its two latest annual reports (Form 10-K) from the SEC and cut out the part called &ldquo;Item 1A. Risk Factors&rdquo;.</li>
      <li>We split it into single risks at each heading, a sentence set in bold, italic, underline, larger type or color. Introductions, summary lists, sub-titles and page headers are left out.</li>
      <li>Each risk this year is paired with last year&rsquo;s closest risk, by how alike the headings are and how many words and three-word phrases the texts share. A risk with no partner whose phrases mostly appear elsewhere in last year&rsquo;s section is treated as moved, not new.</li>
      <li>What is left must pass a stricter test to count as <b>new</b>. With the company&rsquo;s own name and &ldquo;we&rdquo;, &ldquo;us&rdquo; and &ldquo;our&rdquo; treated alike, and stock words such as &ldquo;adversely affect our business&rdquo; ignored: its heading must not share most of its subject words with any heading of last year or the opening of that risk&rsquo;s text; its text must not be drawn mostly from one risk of last year (a risk split out of a bigger one); and no heading of last year may already name the same theme, such as artificial intelligence or tariffs.</li>
      <li>Headings that the program cut in the middle of a sentence are never quoted.</li>
      <li>Themes: a new heading counts toward a theme when it contains one of the words listed in the table above, as a whole word.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.sec.gov/edgar/search/" target="_blank" rel="noopener">SEC EDGAR</a>, each company&rsquo;s annual report on Form 10-K. Every company on this page links to its own filing.</li>
      <li><a href="https://www.sec.gov/search-filings/edgar-application-programming-interfaces" target="_blank" rel="noopener">SEC EDGAR data API</a>, for each company&rsquo;s list of filings.</li>
      <li><a href="https://www.sec.gov/about/forms/form10-k.pdf" target="_blank" rel="noopener">Form 10-K instructions</a>, including what Item 1A must contain.</li>
      <li>The page checks for new reports every day. Headings are quoted from the companies&rsquo; public filings.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="smart-money.html">See where the smart money agrees &rsaquo;</a><a class="btn" href="who-trades.html">See who is trading &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by the firms and companies named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "annual-reports.html"), html);
console.log("wrote research/annual-reports.html", (html.length / 1024).toFixed(0) + " KB");
