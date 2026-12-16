#!/usr/bin/env node
/* Builds research/smart-money.html. The page reads data/smart-money.json in the browser, so a data refresh
   (python3 research-src/smart-money/fetch.py) needs no rebuild. Rebuild only when page.css, page.js or the text below change. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const css = readFileSync(join(here, "..", "buffett", "styles.css"), "utf8") + "\n" + readFileSync(join(here, "page.css"), "utf8");
const js = readFileSync(join(here, "page.js"), "utf8");
const title = "Where the Smart Money Agrees";
const desc = "How alike the big hedge funds' portfolios are, what they bought and sold together last quarter, what they bet against, and how large they are next to everyone else. Built from SEC, Federal Reserve and CFTC data. Not investment advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/smart-money.html">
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
  <p class="deck">How alike the big hedge funds&rsquo; portfolios are, what they bought and sold together, what they bet against, and how large they are next to everyone else.</p>
  <ul class="sm-stamp" id="stamp" aria-label="How current the numbers are"></ul>
  <noscript><p class="sm-load card">This page draws its charts in the browser. Please turn on JavaScript to see them.</p></noscript>
  <div class="sm-load card" id="load">Reading the latest numbers<div class="scan" aria-hidden="true"><i></i></div></div>
</div></section>

<div id="live" hidden>
<div class="wrap">
  <div class="sm-glance">
    <a class="card sm-tile lead" href="#alike" style="text-decoration:none"><span class="sm-lab">How crowded</span><span class="sm-num" id="g-share"></span><p class="say" id="g-share-say"></p><p class="delta" id="g-share-delta"></p><span class="go">See how alike they are &rsaquo;</span></a>
    <a class="card sm-tile" href="#agree" style="text-decoration:none"><span class="sm-lab">Most shared stock</span><span class="sm-num" id="g-top"></span><p class="say" id="g-top-say"></p><span class="go">See what they agree on &rsaquo;</span></a>
    <a class="card sm-tile" href="#size" style="text-decoration:none"><span class="sm-lab">How big they are</span><span class="sm-num" id="g-size"></span><p class="say" id="g-size-say"></p><span class="go">See who owns the market &rsaquo;</span></a>
  </div>
</div>

<section class="sm-sec" id="alike" aria-labelledby="h-alike"><div class="wrap">
  <p class="q">Question 1</p>
  <h2 id="h-alike">How alike are their portfolios?</h2>
  <p class="lede">Every fund has ten largest stock positions. If each fund thought alone, those top tens would have little in common. The more they hold the same names, the more crowded they are: if several want to sell at once, they are all selling the same stocks.</p>
  <div class="sm-stack">
    <div class="card sm-panel"><h3>Top-ten spots filled by the 20 most shared stocks</h3><p class="cap" id="sky-cap"></p>
      <div class="sm-sky" id="sky"></div>
      <ul class="sm-key"><li><i style="background:var(--c-bar)"></i>One of the 20 most shared stocks</li><li><i style="background:var(--track);border:1px solid var(--line)"></i>Any other stock</li></ul>
      <p class="cap" id="sky-read" style="margin-top:14px"></p></div>
    <div class="card sm-panel"><h3>The same measure, quarter by quarter</h3><p class="cap">Share of all top-ten spots that sit in the 20 most shared stocks of that quarter.</p>
      <div class="sm-trendbox"><div class="sm-trend" id="trend"></div><div class="sm-trendx" id="trendx" aria-hidden="true"></div></div>
      <p class="cap" id="trend-read" style="margin-top:14px"></p>
      <details class="sm-d"><summary>See the numbers</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Quarter</th><th class="n">Share</th><th class="n">Funds</th><th>Most shared stock</th></tr></thead><tbody id="trend-tbl"></tbody></table></div></details></div>
  </div>
</div></section>

<section class="sm-sec" id="agree" aria-labelledby="h-agree"><div class="wrap">
  <p class="q">Question 2</p>
  <h2 id="h-agree">What do they agree on?</h2>
  <p class="lede">The stocks that sit in the most top tens. A top-ten position is a real commitment, so this is where the funds&rsquo; conviction overlaps most.</p>
  <div class="card sm-panel sm-board"><h3>Funds holding each stock in their top ten</h3><p class="cap" id="board-cap"></p>
    <ol class="sm-rows" id="board"></ol>
    <button class="btn sm-all" type="button" id="board-all"></button></div>
</div></section>

<section class="sm-sec" id="moves" aria-labelledby="h-moves"><div class="wrap">
  <p class="q">Question 3</p>
  <h2 id="h-moves">What did they do together last quarter?</h2>
  <p class="lede">Where several funds made the same move in the same three months. A fund counts as buying when it opened a position or raised its share count by a tenth or more, and as selling when it closed or cut one by a tenth or more.</p>
  <p class="cap" id="moves-cap" style="margin:14px 0 0;font-size:13.5px;line-height:1.5;color:var(--ink-2);max-width:46rem"></p>
  <ul class="sm-key"><li><i style="background:var(--up)"></i>Funds that bought or added</li><li><i style="background:var(--down)"></i>Funds that sold or trimmed</li></ul>
  <div class="sm-two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr))">
    <div class="card sm-panel sm-moves"><h3>Most bought together</h3>
      <div class="sm-divhead" aria-hidden="true"><span>Stock</span><div><span>Sold or trimmed</span><span>Bought or added</span></div><span></span></div>
      <ol class="sm-rows" id="bought"></ol></div>
    <div class="card sm-panel sm-moves"><h3>Most sold together</h3>
      <div class="sm-divhead" aria-hidden="true"><span>Stock</span><div><span>Sold or trimmed</span><span>Bought or added</span></div><span></span></div>
      <ol class="sm-rows" id="sold"></ol></div>
  </div>
</div></section>

<section class="sm-sec" id="bets" aria-labelledby="h-bets"><div class="wrap">
  <p class="q">Question 4</p>
  <h2 id="h-bets">What are they betting against?</h2>
  <p class="lede">No fund has to report its short sales by name, so they cannot be seen. The same filings do list put options, which pay off when a stock falls. A fund that owns a stock may buy puts only to protect it, so we count a fund only when its puts cover more of the stock than it owns: more than cover for its own position, and so a bet that the stock falls.</p>
  <div class="card sm-panel sm-board sm-bets"><h3>Funds whose put options outweigh what they own</h3><p class="cap" id="against-cap"></p>
    <ol class="sm-rows" id="against"></ol>
    <p class="cap" style="margin-top:14px">Read this with care. A put can still be cover for something else, such as a similar stock or the whole market, and a fund may hold a short sale or a private contract that points the other way. The stocks most owned by the funds are often the most bet against too: that is the funds disagreeing with each other.</p></div>
  <div class="card sm-panel sm-board sm-bets" id="versus-card"><h3>Where the funds bet against stocks that individuals hold</h3><p class="cap" id="versus-cap"></p>
    <ol class="sm-rows" id="versus"></ol>
    <p class="cap" style="margin-top:14px">This is an estimate, not a count of small investors. Nobody records what individuals hold stock by stock, so we take every institution&rsquo;s reported shares away from the company&rsquo;s total and call the rest &ldquo;outside institutions&rdquo;. That remainder also holds founders and other insiders, so a company with a large founder stake looks more individual than it is. Companies with several share classes and foreign companies are left out because their share counts cannot be matched reliably, and so are Walmart and Dell, where one family or founder group holds a very large stake.</p></div>
</div></section>

<section class="sm-sec" id="size" aria-labelledby="h-size"><div class="wrap">
  <p class="q">Question 5</p>
  <h2 id="h-size">How big is smart money next to everyone else?</h2>
  <p class="lede">Hedge funds are a small owner of the stock market. Their weight comes from how often they trade, how much they borrow and how closely they move together, not from how much they hold.</p>
  <div class="card sm-panel"><h3>Who holds U.S. stock</h3><p class="cap" id="own-cap"></p>
    <div class="sm-own" id="own"></div>
    <ul class="sm-ownkey" id="ownkey"></ul>
    <p class="cap" id="own-read" style="margin-top:16px"></p></div>
  <div class="card sm-panel"><h3>Hedge funds, long and short</h3><p class="cap">Unlike most owners, hedge funds also bet against stocks. The filings above show only the stocks they own.</p>
    <div class="sm-ls" id="ls"></div>
    <p class="cap" id="ls-read" style="margin-top:14px"></p></div>
</div></section>

<section class="sm-sec" id="week" aria-labelledby="h-week"><div class="wrap">
  <p class="q">Question 6</p>
  <h2 id="h-week">Which way are they leaning this week?</h2>
  <p class="lede">Fund filings are weeks old by the time they are public. Futures positions are published every week, split by type of trader, so they are the freshest public view of hedge funds next to small traders.</p>
  <div class="card sm-panel"><h3>Net position in S&amp;P 500 futures, by type of trader</h3><p class="cap">Contracts held long minus contracts held short, as a share of all open contracts (every futures bet still outstanding). Above zero is a bet on a rise, below zero a bet on a fall or a hedge. Weekly, about three years.</p>
    <ul class="sm-key" id="fut-key"></ul>
    <div class="sm-chart" id="fut"></div>
    <p class="cap" id="fut-read" style="margin-top:14px"></p>
    <p class="cap" style="margin-top:8px">Read the hedge fund line with care. Much of their short position in futures offsets stocks they own or is one half of a two-sided trade, so a net short does not mean they expect the market to fall. Small traders are accounts too small to be reported one by one, the closest public stand-in for individual investors.</p>
    <details class="sm-d"><summary>See the last 12 weeks as a table</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Week of</th><th class="n">Hedge funds</th><th class="n">Asset managers</th><th class="n">Small traders</th></tr></thead><tbody id="fut-tbl"></tbody></table></div></details></div>
</div></section>

<section class="sm-sec" id="method" aria-labelledby="h-method"><div class="wrap">
  <p class="q">Method</p>
  <h2 id="h-method">Who is tracked, and what this cannot show</h2>
  <p class="lede">We follow <span id="n-funds"></span> hedge funds and well-known investment firms, chosen by us for their size and reputation. A different list would give different numbers.</p>
  <div class="card sm-panel"><details class="sm-d" style="margin:0;border:0;padding:0"><summary id="funds-sum">See the funds</summary><div class="sm-scroll"><table class="sm-tbl"><thead><tr><th>Fund</th><th class="n">Stocks reported</th><th class="n">Positions</th><th class="n">In its top ten</th><th class="n">In the shared 20</th><th>Three largest</th></tr></thead><tbody id="funds-tbl"></tbody></table></div></details><p class="cap" id="funds-miss" style="margin-top:12px"></p></div>
  <div class="sm-notes">
    <div class="card note"><h3>What the filings leave out</h3><ul>
      <li>Large managers report their U.S.-listed stock holdings to the SEC within 45 days of each quarter&rsquo;s end. What you see is a snapshot of one day that is already weeks old. A fund may have sold since.</li>
      <li>The reports do not show short positions, bonds, cash or most foreign holdings. Options are left out of every count except the bets-against list, and we leave out index funds and other exchange-traded funds so that only company stocks are ranked.</li>
      <li>Share classes of one company are counted as one stock.</li></ul></div>
    <div class="card note"><h3>How the numbers are made</h3><ul>
      <li>Crowding: of all the funds&rsquo; top-ten spots, the share filled by the 20 stocks that appear in the most top tens.</li>
      <li>Moves: changes in share count, not in dollar value, so a price move alone is not counted as buying or selling. Share splits are adjusted for. Positions under 0.5% of a fund&rsquo;s stocks are ignored.</li>
      <li>Ownership: the household line is what is left after every other group is counted, so it also holds nonprofit groups and private-company shares. The hedge fund line covers funds based in the U.S.</li></ul></div>
    <div class="card note"><h3>Sources</h3><ul>
      <li><a href="https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets" target="_blank" rel="noopener">SEC, Form 13F holdings reports</a>, the quarterly holdings reports large managers must file, read fund by fund from EDGAR.</li>
      <li><a href="https://www.federalreserve.gov/releases/z1/" target="_blank" rel="noopener">Federal Reserve, Financial Accounts of the United States</a>, corporate equities and hedge fund tables.</li>
      <li><a href="https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm" target="_blank" rel="noopener">CFTC, Traders in Financial Futures</a>, E-mini S&amp;P 500. Hedge funds are the group the CFTC calls leveraged funds.</li>
      <li>Stock symbols from OpenFIGI. The page refreshes itself each week.</li></ul></div>
  </div>
</div></section>
</div>

<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a><a class="btn" href="../index.html">See the markets move &rsaquo;</a><a class="btn" href="../economy.html">See the economy &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. A stock that many funds hold is not a recommendation to buy it. Independent research by Market Moods, not affiliated with or endorsed by the funds and companies named.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "smart-money.html"), html);
console.log("wrote research/smart-money.html", (html.length / 1024).toFixed(0) + " KB");
