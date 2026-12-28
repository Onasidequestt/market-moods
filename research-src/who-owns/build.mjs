#!/usr/bin/env node
/* Builds research/who-owns.html. The page reads data/who-owns.json in the browser, so a data refresh
   (python3 research-src/who-owns/fetch.py) needs no rebuild. Rebuild only when the css, js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");
const css = rd("..", "buffett", "styles.css") + "\n" + rd("..", "smart-money", "page.css") + "\n" + rd("page.css");
const js = rd("..", "tools-shared", "kit.js") + "\n" + rd("page.js");
const title = "Who Owns the U.S. Stock Market";
const desc = "Who holds U.S. stocks: households, mutual funds, exchange-traded funds, pension funds, insurers and foreign investors, in dollars and as a share of the total, every year since 1945. Built from the Federal Reserve's quarterly accounts. Not investment advice.";
const Z1 = "https://www.federalreserve.gov/releases/z1/";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/who-owns.html">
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
  <h1>Who Owns the U.S. Stock Market</h1>
  <p class="deck">Households, funds, pensions, insurers and foreign investors: who holds the shares today, and how the split has changed since 1945.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#h-house" style="text-decoration:none"><span class="sm-lab">Held directly by households and nonprofits</span><span class="sm-num" id="g-hh"></span><p class="say" id="g-hh-say"></p><p class="delta" id="g-hh-delta"></p><span class="go">See households counted two ways &rsaquo;</span></a>
    <a class="card sm-tile" href="#h-time" style="text-decoration:none"><span class="sm-lab">Held by funds</span><span class="sm-num" id="g-f"></span><p class="say" id="g-f-say"></p><p class="delta" id="g-f-delta"></p><span class="go">See the split since 1945 &rsaquo;</span></a>
    <a class="card sm-tile" href="#h-time" style="text-decoration:none"><span class="sm-lab">Held by foreign investors</span><span class="sm-num" id="g-r"></span><p class="say" id="g-r-say"></p><span class="go">See the split since 1945 &rsaquo;</span></a>
  </div>
  <aside class="card wo-know" aria-labelledby="h-know">
    <h2 id="h-know">Three things to know before reading the numbers</h2>
    <ol>
      <li><b>&ldquo;Households&rdquo; is partly a leftover.</b>The Federal Reserve counts what funds, pensions, insurers, foreign investors and others hold. What remains of the total is assigned to households. The group also includes nonprofits, such as foundations, schools and hospitals, and funds the Fed does not track on their own, such as private equity funds and personal trusts.</li>
      <li><b>The total is wider than the stock exchange.</b>It counts the shares of every U.S. corporation, whether they trade on an exchange or the company is privately owned. It also counts foreign shares that U.S. residents own.</li>
      <li><b>Some fund shares are counted as stocks.</b>Shares of exchange-traded funds and closed-end funds are in the total as stocks in their own right, and the stocks inside those funds are counted as well, on the fund&rsquo;s line. So an exchange-traded fund that a household owns counts as stock the household holds directly. Mutual fund shares are not counted as stocks; only the stocks inside mutual funds are.</li>
    </ol>
    <p>All three come from the Fed&rsquo;s own notes to its tables. <a href="#method">More on what this can and cannot show &rsaquo;</a></p>
  </aside>
</div>

<section class="sm-sec" id="today" aria-labelledby="h-today"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-today">Who holds U.S. stocks today?</h2>
  <p class="lede">Every quarter the Federal Reserve adds up who holds the shares of U.S. corporations, group by group. Here is the latest count, sorted into seven plain groups.</p>
  <div class="card sm-panel"><h3 id="today-h">Who held the shares</h3><p class="cap" id="today-cap"></p>
    <div class="wo-whole" id="whole" aria-hidden="true"></div>
    <div class="wo-rows" id="rows"></div>
    <p class="cap" id="today-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See every line of the Fed&rsquo;s table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Holder</th><th>Group on this page</th><th class="n">Held</th><th class="n">Share</th><th class="n">Line &middot; series</th></tr></thead><tbody id="today-tbl"></tbody></table></div></details></div>
  <div class="card sm-panel"><h3>What the total is made of</h3><p class="cap">The Fed&rsquo;s total is not only the companies on the stock exchange. It has three parts.</p>
    <div class="wo-rows" id="make"></div>
    <p class="cap" id="make-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="time" aria-labelledby="h-time"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-time">How has the split changed since 1945?</h2>
  <p class="lede">In 1945 nearly every share was counted as held directly by households and nonprofits, the group the Fed measures as what is left over. Since then pension funds, then mutual funds, then foreign investors and exchange-traded funds have each taken a larger part.</p>
  <div class="card sm-panel"><h3>Share of all stocks held by each group, 1945 to now</h3><p class="cap">Each band is one group&rsquo;s share of the total. The bands always add up to 100%. Tap or click the chart, or use the slider, to read any period.</p>
    <ul class="sm-key" id="split-key"></ul>
    <div class="sm-chart" id="split"></div>
    <div class="wo-pick" role="group" aria-label="Read the split for any period">
      <div class="wo-ph"><strong id="pick-h" aria-live="polite"></strong><span id="pick-tot"></span></div>
      <div class="wo-ctl"><button type="button" id="pick-prev" aria-label="One period earlier">&lsaquo;</button><input type="range" id="pick-range" min="0" max="1" step="1" value="0" aria-label="Choose a period"><button type="button" id="pick-next" aria-label="One period later">&rsaquo;</button></div>
      <div class="wo-jump" id="pick-jump" role="group" aria-label="Jump to a year"></div>
      <div class="wo-out" id="pick-out"></div>
    </div>
    <p class="cap" id="n-year" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See every fifth year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Period</th><th class="n">Households</th><th class="n">Mutual funds</th><th class="n">ETFs</th><th class="n">Pensions</th><th class="n">Insurers</th><th class="n">Foreign</th><th class="n">Everyone else</th><th class="n">All shares</th></tr></thead><tbody id="split-tbl"></tbody></table></div></details></div>
  <div class="wo-shifts" id="shifts"></div>
</div></section>

<section class="sm-sec" id="house" aria-labelledby="h-house"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-house">How much do households hold, counted both ways?</h2>
  <p class="lede">A household can hold stocks in its own name, or through a mutual fund or a retirement account. The first chart on this page counts only the first kind. Shares of an exchange-traded fund that a household owns count as held directly, because the Fed treats those fund shares as stocks. The Fed also publishes a wider measure that adds the stocks households hold through funds and retirement plans.</p>
  <div class="card sm-panel"><h3>Households&rsquo; share of all stocks, counted two ways</h3><p class="cap">Share of the Fed&rsquo;s total. The wider line adds stocks held through mutual funds, retirement plans where the saver bears the gains and losses, and variable life insurance and annuities (insurance and retirement products whose value moves with the investments inside them).</p>
    <ul class="sm-key" id="hh-share-key"></ul>
    <div class="sm-chart" id="hh-share"></div>
    <p class="cap" id="hh-share-read" style="margin-top:14px"></p>
    <p class="wo-note">The wider measure overlaps with the other groups. Shares that a household holds through a mutual fund are also in the mutual funds band of the chart above. So do not add the wider household figure to the other groups: the sum would pass 100%. Traditional pensions that promise a fixed benefit are left out of the wider measure, because the payout does not change with the value of the stocks.</p></div>
  <div class="card sm-panel"><h3>The routes households use to hold stocks through funds</h3><p class="cap" id="ind-cap"></p>
    <div class="wo-rows" id="ind"></div></div>
  <div class="card sm-panel"><h3>Stocks as a share of households&rsquo; financial assets</h3><p class="cap">Financial assets are everything a household owns that is not a physical thing: bank deposits, bonds, stocks, fund shares, pension rights and stakes in private businesses. Homes and cars are not included.</p>
    <ul class="sm-key" id="hh-fa-key"></ul>
    <div class="sm-chart" id="hh-fa"></div>
    <p class="cap" id="hh-fa-read" style="margin-top:14px"></p>
    <details class="sm-d"><summary>See every fifth year as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Period</th><th class="n">Share of all stocks, direct</th><th class="n">Share of all stocks, both ways</th><th class="n">Stocks in financial assets, direct</th><th class="n">Stocks in financial assets, both ways</th></tr></thead><tbody id="hh-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">What this can and cannot show</h2>
  <p class="lede">These are the Federal Reserve&rsquo;s estimates of who holds corporate shares. They are a record going back to 1945, but they are built from many sources, and one group is measured by subtraction. They show who holds the shares. They do not show who is buying or selling on a given day, and they say nothing about where prices will go.</p>
  <div class="sm-notes">
    <div class="card note"><h3>What to keep in mind</h3><ul>
      <li>Households are a leftover. The Fed says that for corporate shares the household figure is what remains after the other groups&rsquo; holdings are subtracted from the total. Any error in another group&rsquo;s figure ends up in the household figure.</li>
      <li>The household group is not only people. The Fed includes nonprofit organizations, because it has no complete separate data for them. It also says that holdings of entities it does not identify on their own, such as private equity funds and personal trusts, are included in this group.</li>
      <li id="n-hedge"></li>
      <li>The total covers more than listed U.S. companies. The Fed counts shares of all U.S. corporations, both listed on exchanges and closely held (privately owned), and U.S. residents&rsquo; holdings of foreign corporate shares and investment fund shares, including depositary receipts (foreign shares repackaged to trade on a U.S. exchange). It shows closely held shares as a separate figure only from the end of 1996.</li>
      <li>Shares of exchange-traded funds, closed-end funds and real estate investment trusts are counted as stocks in the total. Mutual fund shares are not; the Fed reports them in a separate table. So the directly held household figure includes the exchange-traded fund shares that households own.</li>
      <li>Foreign investors here means holdings of less than 10% of a company. The Fed counts a foreign stake of 10% or more as direct investment, meaning part-ownership of the business, and leaves it out of this table.</li>
      <li>There are steps in the series. Companies&rsquo; holdings of other companies&rsquo; shares first appear in 1963, and hedge funds in 2012; each lowers the household share in that quarter. The household and pension shares also move by about two to three points in single quarters in early 1982 and early 2006.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Every dollar figure is a line of the Fed&rsquo;s table of corporate equities (F51.1.s, numbered L.224 before June 2026), at market value, at the end of the quarter. The table under the first chart lists each line and its series code.</li>
      <li>Shares are our arithmetic: a group&rsquo;s holdings divided by the table total (line 35). The seven groups add up to the total in every period; the page checks this each time the data is refreshed.</li>
      <li>Pensions and retirement funds: private pension funds, state and local government employee pension funds, and federal government pension funds. Insurers: life insurers and property and casualty insurers. Everyone else: the thirteen remaining lines, listed in the table.</li>
      <li>Households counted both ways is the Fed&rsquo;s own series of directly and indirectly held corporate equities (table S1M.e.b, numbered B.101.e before June 2026). We divide it by the same total.</li>
      <li>Stocks in households&rsquo; financial assets: the wider line is the Fed&rsquo;s published percentage. The direct line is our arithmetic: directly held shares divided by households&rsquo; total financial assets.</li>
      <li id="n-year2">One figure a year, for the end of December, from 1945 to 1951. Quarterly from 1952. The Fed revises past figures, so numbers here can change when it publishes a new quarter.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="${Z1}" target="_blank" rel="noopener">Federal Reserve, Financial Accounts of the United States (Z.1)</a>, published each March, June, September and December.</li>
      <li><a href="${Z1}current/html/F51_1_s.htm" target="_blank" rel="noopener">Table F51.1.s, Corporate equities</a>: holders, lines 35 to 57; the parts of the total, lines 34, 58 and 59.</li>
      <li><a href="${Z1}current/html/S1M_e_b.htm" target="_blank" rel="noopener">Table S1M.e.b, Balance sheet of households and nonprofit organizations with debt and equity holdings detail</a>: lines 3, 15 to 22 and 29.</li>
      <li>The Fed&rsquo;s notes on these tables: <a href="${Z1}current/html/table_desc_instruments.htm" target="_blank" rel="noopener">instruments</a>, <a href="${Z1}current/html/table_desc_sectors.htm" target="_blank" rel="noopener">sectors</a> and <a href="${Z1}current/html/table_desc_supplementary.htm" target="_blank" rel="noopener">supplementary tables</a>.</li>
      <li>Source: Board of Governors of the Federal Reserve System. The page refreshes itself after each release.</li></ul>
      <h3 style="margin-top:18px">Related pages</h3><ul>
      <li><a href="foreign-holders.html">Foreign Investors in U.S. Stocks and Treasuries</a>: which countries hold U.S. stocks, and whether they have been buying or selling, month by month.</li>
      <li><a href="smart-money.html">Where the Smart Money Agrees</a>: what large funds report holding, stock by stock, with an estimate of how much of each company is held outside institutions.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="foreign-holders.html">See foreign investors by country &rsaquo;</a><a class="btn" href="smart-money.html">See where the smart money agrees &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A record of holdings, not a recommendation. Independent research by Market Moods, not affiliated with or endorsed by the Federal Reserve.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "who-owns.html"), html);
console.log("wrote research/who-owns.html", (html.length / 1024).toFixed(0) + " KB");
