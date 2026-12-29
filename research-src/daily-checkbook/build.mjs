#!/usr/bin/env node
/* Builds research/daily-checkbook.html. The page reads data/daily-checkbook.json in the browser, so a data refresh
   (python3 research-src/daily-checkbook/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "The Government's Daily Checkbook";
const desc = "What came into the U.S. government's main bank account and what went out, from the Treasury's daily statement: taxes, tariffs, Social Security, Medicare, defense, interest on the debt, the gap between the two, the cash balance day by day and how much was borrowed. Not investment advice.";
const DTS = "https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/";
const tbl = (id, heads, label) => `<details class="sm-d"><summary>${label}</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr>${heads.map((x, i) => `<th${i ? ' class="n"' : ""}>${x}</th>`).join("")}</tr></thead><tbody id="${id}"></tbody></table></div></details>`;
const src = (id) => `<p class="dc-src">Source: <a href="${DTS}" target="_blank" rel="noopener">U.S. Treasury, Daily Treasury Statement</a>. <span id="${id}"></span></p>`;

/* the equation tiles: every mix of signs must read as a true sum (made-up numbers, in millions) */
{
  const cover = new Function(js.slice(js.indexOf("/*eq-start*/"), js.indexOf("/*eq-end*/")) + "; return dcCover;")();
  const t = (g, net, ch, want) => {
    const k = cover(g, net, ch), got = [k.head, k.terms[0].k, k.lead, k.op, k.terms[1].k].join(" "), sum = k.terms[0].sign * k.terms[0].v + k.terms[1].sign * k.terms[1].v;
    if (got !== want || sum !== k.total || k.off !== 0 || k.terms.some((q) => q.v < 0)) throw new Error(`equation tiles wrong for ${g}, ${net}, ${ch}: ${got} (sum ${sum}, total ${k.total})`);
    return k;
  };
  t(648187, 541470, -106717, "gap debt  + cash");          // gap, borrowed, cash drawn down
  t(1684247, 1777468, 93221, "gap debt  − cash");          // gap, borrowed more than the gap, cash added
  t(100, -50, -150, "gap cash  − debt");                   // gap with debt paid down: all of it, and more, came from cash
  t(-100, 50, 150, "surplus cash  − debt");                // surplus with net borrowing: both went into cash
  t(-100, -80, 20, "surplus debt  + cash");                // surplus: debt paid down and cash added
  t(-100, -130, -30, "surplus debt  − cash");              // surplus: more debt paid down than the surplus, cash drawn down
  t(0, 25, 25, "gap debt  − cash"); t(500, 500, 0, "gap debt  + cash");
  const labs = (g, net, ch) => cover(g, net, ch).terms.map((q) => q.lab).join(" | ");
  if (labs(100, -50, -150) !== "Taken from the cash balance | Debt paid down, after new sales" || labs(-100, 50, 150) !== "Added to the cash balance | Borrowed, after repayments" || labs(500, 500, 0) !== "Borrowed, after repayments | No change in the cash balance") throw new Error("equation tile labels wrong");
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/daily-checkbook.html">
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
  <h1>The Government&rsquo;s Daily Checkbook</h1>
  <p class="deck">Every business day the U.S. Treasury publishes what came into the government&rsquo;s main bank account and what went out, line by line. This page adds it up: where the money came from, where it went, and how the gap between the two was covered.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card dc-load" id="load"><span>Reading the latest statement</span>
    <svg viewBox="0 0 600 64" preserveAspectRatio="none" aria-hidden="true"><path class="dc-ld-grid" d="M0 63.5H600M0 42.5H600M0 21.5H600"/><path class="dc-ld-a" pathLength="1" d="M0 60 L60 57 L120 52 L180 50 L240 44 L300 41 L360 35 L420 33 L480 27 L540 24 L600 19"/><path class="dc-ld-b" pathLength="1" d="M0 59 L60 53 L120 49 L180 41 L240 37 L300 29 L360 26 L420 18 L480 15 L540 8 L600 4"/></svg>
  </div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <p class="dc-stale card" id="stale" hidden></p>
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#gap" style="text-decoration:none"><span class="sm-lab" id="g-gap-lab">Paid out beyond what came in</span><span class="sm-num" id="g-gap"></span><p class="say" id="g-gap-say"></p><p class="delta" id="g-gap-delta"></p><span class="go">See how the gap was covered &rsaquo;</span></a>
    <a class="card sm-tile" href="#interest" style="text-decoration:none"><span class="sm-lab" id="g-int-lab">Interest on the debt</span><span class="sm-num" id="g-int"></span><ul class="dc-duo"><li><i></i><b id="g-int-a"></b><span>paid in cash, mostly on notes and bonds</span></li><li><i></i><b id="g-int-b"></b><span>discount on Treasury bills sold</span></li></ul><p class="say" id="g-int-say"></p><span class="go">See interest beside other payments &rsaquo;</span></a>
    <a class="card sm-tile" href="#balance" style="text-decoration:none"><span class="sm-lab">Cash in the account</span><span class="sm-num" id="g-bal"></span><p class="say" id="g-bal-say"></p><span class="go">See the balance day by day &rsaquo;</span></a>
  </div>
  <aside class="card dc-know" aria-labelledby="h-know">
    <h2 id="h-know">Three things to know before reading the numbers</h2>
    <ol>
      <li><b>One bank account.</b>The Treasury General Account is the federal government&rsquo;s main bank account, kept at the Federal Reserve, and nearly all of its receipts and payments pass through it.</li>
      <li><b>Refunds count as money going out.</b>A tax refund is cash the Treasury sends back to a taxpayer, so the statement lists it with the payments instead of taking it off the taxes that came in.</li>
      <li><b>This is cash, not the budget deficit.</b>The daily statement counts cash on the day it moves; the official budget deficit comes from the Monthly Treasury Statement, which follows different accounting rules, so the gap on this page is not the deficit.</li>
    </ol>
    <p>The government&rsquo;s fiscal year runs from October 1 to September 30 and is named for the year in which it ends. <a href="#method">More on what this can and cannot show &rsaquo;</a></p>
  </aside>
</div>

<section class="sm-sec" id="flows" aria-labelledby="h-flows"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-flows">Where did the money come from, and where did it go?</h2>
  <p class="lede">The statement has about 180 lines, most of them named for the agency that received or paid the money. We sort them into plain groups. Money raised by selling Treasury debt, and money paid to holders of debt that came due, is left out here and shown <a href="#gap">further down</a>.</p>
  <div class="dc-seg" id="per" role="group" aria-label="Choose a period"></div>
  <p class="dc-span" id="per-span" aria-live="polite"></p>
  <div class="dc-two">
    <div class="card sm-panel"><h3 id="in-h">Money that came in</h3><p class="cap" id="in-cap"></p>
      <ul class="sm-key" id="in-key"></ul>
      <div class="dc-rows" id="in-rows"></div>
      <p class="cap dc-read" id="in-read"></p>
      ${src("in-src")}</div>
    <div class="card sm-panel"><h3 id="out-h">Money that went out</h3><p class="cap" id="out-cap"></p>
      <ul class="sm-key" id="out-key"></ul>
      <div class="dc-rows" id="out-rows"></div>
      <p class="cap dc-read" id="out-read"></p>
      ${src("out-src")}</div>
  </div>
  <p class="dc-note">The customs line is what Customs and Border Protection deposits: tariffs, plus certain excise taxes and fees it collects, so it is not tariffs alone. Our <a href="tariffs.html">tariffs page</a> follows tariffs alone, month by month, with the rate charged by country and by product.</p>
</div></section>

<section class="sm-sec" id="interest" aria-labelledby="h-interest"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-interest">How does interest on the debt compare with other payments?</h2>
  <p class="lede">The statement&rsquo;s interest line counts interest paid in cash, mostly on notes and bonds. Treasury bills work differently: they are sold for less than they pay back, and the difference is the interest. Here both are shown, side by side, next to Social Security, Medicare, Medicaid and the Defense Department, and next to what customs brought in.</p>
  <div class="dc-two">
    <div class="card sm-panel"><h3 id="cmp-h">Interest beside Social Security, Medicare, Medicaid and defense</h3><p class="cap" id="cmp-cap"></p>
      <ul class="sm-key" id="cmp-key"></ul>
      <div class="dc-rows" id="cmp-rows"></div>
      <p class="cap dc-read" id="cmp-read"></p>
      ${src("cmp-src")}</div>
    <div class="card sm-panel"><h3 id="cus-h">Customs deposits beside interest</h3><p class="cap" id="cus-cap"></p>
      <ul class="sm-key" id="cus-key"></ul>
      <div class="dc-rows" id="cus-rows"></div>
      <p class="cap dc-read" id="cus-read"></p>
      <p class="cap">The customs line is customs duties plus certain excise taxes and fees. For tariffs alone, the rate charged and refunds, see the <a href="tariffs.html">tariffs page</a>.</p>
      ${src("cus-src")}</div>
  </div>
  <div class="card sm-panel" id="run-panel"><h3 id="run-h">Interest and customs deposits, added up day by day</h3><p class="cap">Billions of dollars since the fiscal year began on October 1. Each line is a running total published by the Treasury; the upper interest line adds the discount on Treasury bills sold to the cash interest line.</p>
    <ul class="sm-key" id="run-key"></ul>
    <div class="sm-chart" id="run-chart"></div>
    <p class="cap dc-read" id="run-read"></p>
    ${src("run-src")}</div>
  <div class="card sm-panel"><h3>The same lines, fiscal year by fiscal year</h3><p class="cap" id="yr-cap"></p>
    <div class="sm-scroll"><table class="sm-tbl dc-yr"><thead id="yr-head"></thead><tbody id="yr-tbl"></tbody></table></div>
    <p class="cap dc-read" id="yr-read"></p>
    ${src("yr-src")}</div>
  <p class="dc-note" id="int-note"></p>
</div></section>

<section class="sm-sec" id="versus" aria-labelledby="h-versus"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-versus">How does this year compare with the same point last year?</h2>
  <p class="lede" id="vs-lede"></p>
  <div class="dc-two">
    <div class="card sm-panel"><h3>Money that came in</h3><p class="cap" id="vs-in-cap"></p>
      <ul class="sm-key" id="vs-in-key"></ul>
      <div class="dc-pairs" id="vs-in"></div>
      <p class="cap dc-read" id="vs-in-read"></p>
      ${src("vs-in-src")}</div>
    <div class="card sm-panel"><h3>Money that went out</h3><p class="cap" id="vs-out-cap"></p>
      <ul class="sm-key" id="vs-out-key"></ul>
      <div class="dc-pairs" id="vs-out"></div>
      <p class="cap dc-read" id="vs-out-read"></p>
      ${src("vs-out-src")}</div>
  </div>
  <p class="dc-note">A date can fall differently in two years. Benefits due on the first of a month are paid early when the first is a weekend, and a large tax deadline can land a day before or after the cut-off. One such shift can move a group by tens of billions of dollars, so read small differences with care.</p>
</div></section>

<section class="sm-sec" id="gap" aria-labelledby="h-gap"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-gap">How large is the gap, and how was it covered?</h2>
  <p class="lede">When more goes out than comes in, the difference is covered in two ways: the Treasury borrows by selling debt, or it runs down the cash it already has in the account. When more comes in than goes out, the reverse happens.</p>
  <div class="card sm-panel" id="cum-panel"><h3 id="cum-h">Money in and money out, added up day by day</h3><p class="cap">Billions of dollars since the fiscal year began on October 1, not counting debt sold or repaid. The space between the two lines is the gap.</p>
    <ul class="sm-key" id="cum-key"></ul>
    <div class="sm-chart" id="cum-chart"></div>
    <p class="cap dc-read" id="cum-read"></p>
    ${src("cum-src")}</div>
  <div class="card sm-panel"><h3 id="eq-h">How the gap was covered</h3><p class="cap" id="eq-cap"></p>
    <div class="dc-eq" id="eq"></div>
    <p class="cap dc-read" id="eq-read"></p>
    <p class="cap dc-read" id="eq-roll"></p>
    <p class="cap" id="eq-last"></p>
    ${src("eq-src")}</div>
</div></section>

<section class="sm-sec" id="balance" aria-labelledby="h-balance"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-balance">How much cash is in the account?</h2>
  <p class="lede">The balance of the Treasury General Account at the close of each business day. It rises on days when taxes arrive or debt is sold, and falls on days when benefits, interest or maturing debt are paid.</p>
  <div class="card sm-panel"><h3 id="bal-h">Closing balance of the Treasury General Account, day by day</h3><p class="cap">Billions of dollars at the close of each business day.</p>
    <div class="sm-chart" id="bal-chart"></div>
    <p class="cap dc-read" id="bal-read"></p>
    ${src("bal-src")}</div>
</div></section>

<section class="sm-sec" id="day" aria-labelledby="h-day"><div class="wrap">
  <p class="q">Question 6</p>
  <h2 id="h-day">What happened on a single day?</h2>
  <p class="lede">One statement, read line by line. Pick any of the latest ${30} business days.</p>
  <div class="card sm-panel"><h3>Money in and money out, day by day</h3><p class="cap">Billions of dollars each business day, not counting debt sold or repaid. Tap or click a day to read it below.</p>
    <ul class="sm-key" id="cols-key"></ul>
    <div class="sm-chart" id="cols"></div>
    <div class="dc-pick" role="group" aria-label="Choose a day">
      <div class="dc-ctl"><button type="button" id="day-prev" aria-label="One business day earlier">&lsaquo;</button><label class="dc-sel"><span class="dc-vh">Statement date</span><select id="day-sel"></select></label><button type="button" id="day-next" aria-label="One business day later">&rsaquo;</button><button type="button" id="day-last">Latest</button></div>
      <h4 id="day-h" aria-live="polite"></h4>
      <p class="dc-say" id="day-say"></p>
      <div class="dc-tops"><div><h5>Largest payments, by group</h5><ol id="day-out"></ol></div><div><h5>Largest sources, by group</h5><ol id="day-in"></ol></div></div>
      <p class="dc-say" id="day-debt"></p>
      <p class="dc-say" id="day-bal"></p>
    </div>
    ${tbl("day-tbl", ["The Treasury&rsquo;s line", "Group on this page", "Came in", "Went out"], "See every line of this day&rsquo;s statement")}
    ${src("day-src")}</div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are the Treasury&rsquo;s own daily counts of cash moving through one account. They show what was received and what was paid, and when. They are not the federal budget, and they say nothing about what should be collected or spent.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>Cash, not the budget. The official deficit and the official totals for receipts and spending come from the <a href="https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/" target="_blank" rel="noopener">Monthly Treasury Statement</a>. The two differ in timing and in what they count, and the gap on this page should not be quoted as the deficit.</li>
      <li>Lines are named for who paid, not for what was bought. &ldquo;Defense Department&rdquo; here means the four Defense lines of the statement: the department&rsquo;s general line, military pay, military retirement and military health. The statement has a separate line for federal salaries that is not split by department.</li>
      <li>Medicare here is three lines: the hospital insurance trust fund, the supplementary medical insurance trust fund and prescription drugs. Premiums that people pay for Medicare come in on the other side, under Medicare premiums.</li>
      <li id="n-int"></li>
      <li id="n-ref"></li>
      <li>Some money is not sorted yet. The Treasury has its own &ldquo;Unclassified&rdquo; lines for deposits and payments it has not yet put on an agency&rsquo;s line. This page shows them as their own group, under the Treasury&rsquo;s name for them.</li>
      <li>The Thrift Savings Plan is the retirement savings plan of federal workers. Their savings pass through the account on the way into the plan and on the way out, so it appears on both sides.</li>
      <li>&ldquo;Income and self-employment taxes people pay directly&rdquo; are the payments people send in themselves, such as quarterly estimated tax. They include self-employment tax, the Social Security and Medicare tax of people who work for themselves.</li>
      <li>The Agriculture Department group leaves out food assistance (SNAP, WIC and child nutrition), which has its own group.</li>
      <li>Payments between parts of the government, such as interest credited to the Social Security trust funds, do not pass through the account as cash and are not here.</li>
      <li>Weekends and holidays. The Treasury counts what happens on a weekend or a federal holiday in the next business day&rsquo;s statement.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Every figure is a line of the Daily Treasury Statement or a sum of lines. Table I gives the account balance. Table II gives deposits and withdrawals.</li>
      <li>Groups: each line of Table II is sorted into one group by its exact name. The full list, line by line, is in the table below. A line the Treasury adds or renames goes in with the other lines until we have looked at it.<span id="n-new"></span></li>
      <li>The last row, the other lines, is the Treasury&rsquo;s published total, minus debt sold or repaid, minus the named groups. So the groups always add up to the published total. The Treasury rounds every line to the nearest million dollars, and the rounding left over, a few million dollars a day, is in this row.</li>
      <li>Fiscal-year figures are the Treasury&rsquo;s own running totals for the fiscal year, read from the latest statement. The Treasury sometimes corrects an earlier day through the running total, so adding up the daily figures can give a slightly different sum.</li>
      <li>The same point last year: the last statement on or before the same calendar date one year earlier.</li>
      <li>Debt sold and debt repaid are the two public debt lines of Table II, on a cash basis. Money the government owes to its own trust funds is not in them.</li>
      <li>The page checks on every refresh that the groups add up to the published total for every day, and that each day&rsquo;s opening balance, deposits and withdrawals lead to its closing balance.</li>
      <li>History starts with fiscal 2024. Before October 2023 the statement used different lines, and some of today&rsquo;s groups cannot be rebuilt from them.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${DTS}" target="_blank" rel="noopener">U.S. Treasury, Bureau of the Fiscal Service: Daily Treasury Statement</a>, read through the Treasury&rsquo;s Fiscal Data service. Published each business day by 4:00 p.m. Eastern for the business day before.</li>
      <li>Tables used: Operating Cash Balance (Table I), Deposits and Withdrawals of Operating Cash (Table II), Adjustment of Public Debt Transactions to Cash Basis (Table III-B) and Income Tax Refunds Issued (Table V).</li>
      <li>The Treasury offers this data free and without restriction. The page refreshes itself each business day.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="tariffs.html">Tariffs: What Is Being Charged, and What Has Changed</a>: customs duties month by month, the rate charged by country and product, and refunds.</li>
      <li><a href="foreign-holders.html">Foreign Investors in U.S. Stocks and Treasuries</a>: which countries hold Treasury debt.</li></ul></div>
  </div>
  <div class="card sm-panel"><h3>Every line of the statement and the group it is in</h3><p class="cap" id="map-cap"></p>
    ${tbl("map-tbl", ["The Treasury&rsquo;s line", "Group on this page", "This fiscal year so far"], "See all lines")}</div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="tariffs.html">See the tariffs page &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of cash received and paid, not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by the U.S. Department of the Treasury.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "daily-checkbook.html"), html);
console.log("wrote research/daily-checkbook.html", (html.length / 1024).toFixed(0) + " KB");
