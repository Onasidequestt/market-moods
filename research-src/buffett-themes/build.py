#!/usr/bin/env python3
"""Builds research/buffett-themes.html from data.json (written by analyze.py). No network, no corpus needed."""
import json, os, html, sys
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, "..", "..")
D = json.load(open(os.path.join(here, "data.json"))); T = {t["id"]: t for t in D["themes"]}; F = {f["id"]: f for f in D["families"]}
N = D["totals"]["letters"]; e = html.escape
def cite(i): return f"{i[1:5]}, to partners" if i[0] == "P" else i[1:5]
def q(t, k=0): x = T[t]["quotes"][k]; return f'<q>{e(x["text"])}</q> <cite>{cite(x["letter"])}</cite>'
def col(t): return f'var({F[T[t]["family"]]["color"]})'
def share(t, lo, hi): a = sum(x[0] for x in T[t]["era"][lo:hi]); b = sum(x[1] for x in T[t]["era"][lo:hi]); return a / b
def link(t): return f'<a href="#explore" data-t="{t}">{e(T[t]["label"])}</a>'

top = D["themes"][:12]
moves = "".join(f'''<li class="move" style="--c:{col(t["id"])}"><div class="move-head"><h3>{e(t["label"])} <span class="later">{e(F[t["family"]]["label"])}</span></h3><b class="impact">{t["n"]} of {N} letters</b></div><p>{e(t["say"])}</p><p class="q">{q(t["id"])}</p><details><summary>More from the letters</summary>{"".join(f"<p>{q(t['id'], k)}</p>" for k in range(1, len(t["quotes"])))}</details></li>''' for t in top)

always = [t for t in D["themes"] if share(t["id"], 0, 1) >= 0.5 and share(t["id"], 2, 7) >= 0.9]
arrived = [t for t in D["themes"] if share(t["id"], 0, 1) <= 0.15 and share(t["id"], 2, 7) >= 0.85]
faded = [t for t in D["themes"] if max(share(t["id"], i, i + 1) for i in range(1, 4)) - share(t["id"], 4, 7) >= 0.35 or t["id"] in ("inflation",)]
def lst(ts, f): return "".join(f"<li>{link(t['id'])} <small>{f(t)}</small></li>" for t in ts[:8])
pct = lambda x: f"{round(x * 100)}%"

person = [t for t in D["themes"] if t["family"] == "person"]
ptiles = "".join(f'<div class="tile k" style="--c:{col(t["id"])}"><span class="n">{t["n"]} of {N} letters</span><h3>{e(t["label"])}</h3><span>{e(t["say"])}</span><span style="margin-top:6px">{q(t["id"])}</span></div>' for t in person)
mung80 = sum(x[0] for x in T["munger"]["era"][2:]); tot80 = sum(x[1] for x in T["munger"]["era"][2:])

page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0610">
<meta name="robots" content="noindex">
<script src="../assets/theme.js"></script>
<title>What Buffett kept coming back to | Market Moods Research</title>
<meta name="description" content="A visual guide to the ideas Warren Buffett returned to most across {N} letters to partners and shareholders, {D["totals"]["first"]} to {D["totals"]["last"]}. Independent research; not investment advice.">
<style>
{open(os.path.join(here, "page.css")).read()}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the guide</a>
<main id="main">
<div class="topbar"><a class="mm" href="../index.html">Market Moods</a><nav aria-label="Site"><a class="pill" href="./">&lsaquo; All research</a><button class="pill" type="button" data-theme-toggle aria-label="Switch to light mode">Light</button></nav></div>
<p class="draft"><b>Draft for review.</b> Not linked from the site yet. Counts come from a keyword screen and are approximate.</p>

<section class="hero">
  <p class="kick">A visual guide to the letters</p>
  <h1 class="book">What Buffett kept coming back to</h1>
  <p class="byline"><b>{N} letters</b> <span>&middot; to partners {D["totals"]["first"]}&ndash;1969 &middot; to Berkshire Hathaway shareholders 1970&ndash;{D["totals"]["last"]}</span></p>
  <p class="herotext">Warren Buffett wrote to the people whose money he managed for 68 years. We read every letter and marked which ideas each one returns to. This page shows the pattern. The letters themselves are free to read, and they are better than any summary of them.</p>
  <div class="buy"><a class="btn solid" href="https://www.berkshirehathaway.com/letters/letters.html" target="_blank" rel="noopener">Read the letters at Berkshire Hathaway <span aria-hidden="true">&rarr;</span></a><a class="btn" href="#explore">Explore all {len(D["themes"])} ideas <span aria-hidden="true">&darr;</span></a><a class="btn" href="#method">How this was made <span aria-hidden="true">&darr;</span></a></div>
</section>

<section>
  <h2 class="thesis">Across 68 years the letters return to a short list of ideas, and stock picking is not at the top of it.</h2>
  <p class="lede">The most constant things are habits of conduct: name your yardstick, think in years, treat the reader as a partner, do not risk what you cannot afford to lose. The stock ideas sit on top of those.</p>
  <div class="tiles">
    <div class="tile k" style="--c:var(--c-right)"><b>{N}</b><span>Letters read, {D["totals"]["first"]} to {D["totals"]["last"]}</span></div>
    <div class="tile k" style="--c:var(--c-ride)"><b>{round(D["totals"]["words"] / 1000):,}k</b><span>Words, roughly eight novels</span></div>
    <div class="tile k" style="--c:var(--c-stk)"><b>{T["scorecard"]["n"]} of {N}</b><span>Letters that state a yardstick</span></div>
    <div class="tile k" style="--c:var(--c-feel)"><b>{mung80} of {tot80}</b><span>Letters since 1980 that name Charlie Munger</span></div>
    <div class="tile k" style="--c:var(--c-cut)"><b>{T["mistakes"]["n"]} of {N}</b><span>Letters that admit a mistake</span></div>
  </div>
</section>

<section id="whatif" class="card">
  <h2>What if you invested this way?</h2>
  <p class="lede">Twenty-four imaginary savers each put $10,000 into the same kind of market. Change how they behave and watch what reaches them. This is arithmetic to show how the letters' ideas work together. It is not a forecast, not Berkshire's record and not data from the letters.</p>
  <div class="bar">
    <div class="chips" role="group" aria-label="Starting points">
      <button type="button" class="chip" data-preset="letters" aria-pressed="true">The letters' way</button>
      <button type="button" class="chip" data-preset="busy" aria-pressed="false">Busy: sells in drops, pays 2%</button>
      <button type="button" class="chip" data-preset="debt" aria-pressed="false">Borrows to own more</button>
    </div>
    <div class="now" id="now" aria-live="polite"><p class="mini" id="mini"></p><p class="delta" id="delta"></p></div>
  </div>
  <div class="tiles">
    <div class="tile"><b id="tEnd"></b><span>Typical $10,000 at the end</span></div>
    <div class="tile"><b id="tKept"></b><span>Share of the plain market result kept</span></div>
    <div class="tile"><b id="tDrop"></b><span>Typical worst drop on the way</span></div>
    <div class="tile"><b id="tDead"></b><span>Accounts wiped out</span></div>
  </div>
  <div class="picture">
    <figure>
      <figcaption>24 accounts, same markets, your rules <button type="button" class="play" id="replay">Replay</button></figcaption>
      <canvas id="eq" role="img" aria-label="Line chart of 24 simulated accounts over the chosen number of years"></canvas>
      <div class="key"><span><i style="background:var(--good)"></i>ended above the start</span><span><i style="background:var(--bad)"></i>ended below, or at zero</span><span><i style="background:var(--ink)"></i>the typical account</span><span>Scale: each line is four times the one below</span></div>
    </figure>
    <div class="side">
      <figure class="dial"><figcaption>What reached the owner</figcaption>
        <svg viewBox="0 0 250 122" aria-hidden="true"><path class="band b" d="M35 110 A90 90 0 0 1 61.36 46.36"/><path class="band m" d="M61.36 46.36 A90 90 0 0 1 110.92 21.11"/><path class="band g" d="M110.92 21.11 A90 90 0 0 1 215 110"/>
          <text class="tk" x="22" y="121" text-anchor="middle">0%</text><text class="tk" x="125" y="12" text-anchor="middle">100%</text><text class="tk" x="232" y="121" text-anchor="middle">200%</text>
          <line class="needle" id="needle" x1="125" y1="110" x2="125" y2="34"/><circle class="hub" cx="125" cy="110" r="6"/></svg>
        <b class="dial-value" id="dialValue"></b><p class="small" id="dialNote"></p></figure>
      <figure class="gauge" id="gauge"><figcaption>Worst drop to sit through</figcaption><div class="gbar"><i id="gfill"></i><span class="mark" style="left:20%"><em>20%</em></span><span class="mark" style="left:50%"><em>50%</em></span></div><p class="small" id="gtext"></p></figure>
      <figure><figcaption>Wiped out</figcaption><div class="run" id="run" role="img" aria-label="Accounts that fell to zero"></div><p class="small" id="runText"></p></figure>
    </div>
  </div>
  <div class="controls">
    <fieldset class="group" style="--c:var(--c-right)"><legend>The crowd</legend>
      <label class="sw"><input type="checkbox" role="switch" id="hold" checked><span class="knob" aria-hidden="true"></span><span class="sw-text"><b>Hold through every drop</b><small>Off: sells after any year down more than 15%, and buys back only after a year up more than 15%.</small></span></label></fieldset>
    <fieldset class="group" style="--c:var(--c-cut)"><legend>Costs</legend>
      <label><span class="ctl-head"><span>Fees and trading</span><output id="oC"></output></span><input type="range" id="C" min="0" max="3" step="0.1" value="0.1" aria-label="Yearly cost as a percent of the account"></label><small class="h">Taken from the account every year.</small></fieldset>
    <fieldset class="group" style="--c:var(--c-size)"><legend>Borrowed money</legend>
      <label><span class="ctl-head"><span>Leverage</span><output id="oL"></output></span><input type="range" id="L" min="1" max="3" step="0.25" value="1" aria-label="Leverage multiple"></label><small class="h">Gains and losses are multiplied. The loan costs 5% a year.</small></fieldset>
    <fieldset class="group" style="--c:var(--c-ride)"><legend>Time</legend>
      <label><span class="ctl-head"><span>How long it is left alone</span><output id="oY"></output></span><input type="range" id="Y" min="10" max="50" step="5" value="40" aria-label="Years"></label></fieldset>
  </div>
  <p class="take"><b>What to take from it.</b> None of the four levers involves picking a better stock. Costs and time out of the market shave the result a little every year, and the gap compounds. Borrowing raises the typical result and puts zeros on the board. {q("safety", 3)}</p>
  <p class="small" style="margin-top:10px">Assumptions: yearly market returns drawn at random around 10% with wide swings (worst year &minus;45%, best +55%), the same draws for every setting so only your rules change. An account is wiped out when a year's leveraged loss takes all but 8% of it. Cash earns 3%.</p>
</section>

<section class="card">
  <h2>Every combination at a glance</h2>
  <p class="explain">What $1 becomes when it is left to compound. Buffett printed tables like this for his partners in the early 1960s under the heading &ldquo;The Joys of Compounding&rdquo;. Click a cell.</p>
  <div class="split"><div class="heat" id="heat"></div>
    <div class="stack"><p class="eyebrow" id="selLabel"></p><div class="big up" id="net"></div><p style="font-weight:650;font-variant-numeric:tabular-nums" id="eqn"></p><p class="small" id="beText"></p><p class="small">{q("compound", 1)}</p></div></div>
  <p class="take"><b>What to take from it.</b> Moving right along a row does more than moving up a column. Time is the cheaper way to a large number, and it is the one available to anyone. {q("longterm", 1)}</p>
</section>

<section>
  <h2>The twelve ideas he came back to most</h2>
  <p class="small" style="margin:0 0 12px">Ranked by how many of the {N} letters touch on each. A keyword screen made the counts, so read them as &ldquo;about&rdquo;. Every quotation was checked word for word against the letter it is cited to.</p>
  <ol class="moves">{moves}</ol>
</section>

<section class="card" id="explore">
  <h2>How the emphasis moved over 68 years</h2>
  <p class="explain">All {len(D["themes"])} ideas, by era. A darker cell means more of that era's letters touch on the idea. Pick any row to see every letter it appears in, and what he said.</p>
  <div class="legend">{"".join(f'<span style="--c:var({f["color"]})"><i></i>{e(f["label"])}</span>' for f in D["families"])}</div>
  <div class="grid" id="grid"></div>
  <div class="panel" id="detail" aria-live="polite" hidden></div>
  <h3 style="margin:26px 0 10px">Three kinds of idea</h3>
  <div class="grid3">
    <div class="card" style="--c:var(--good)"><h3>There from the first letters</h3><ul>{lst(always, lambda t: f"in {pct(share(t['id'], 0, 1))} of partnership letters")}</ul></div>
    <div class="card" style="--c:var(--c-size)"><h3>Arrived with Berkshire</h3><ul>{lst(arrived, lambda t: f"{pct(share(t['id'], 0, 1))} then, {pct(share(t['id'], 2, 7))} since 1980")}</ul></div>
    <div class="card" style="--c:var(--accent)"><h3>Rose and receded</h3><ul>{lst(faded, lambda t: f"peak {pct(max(share(t['id'], i, i + 1) for i in range(1, 4)))}, {pct(share(t['id'], 4, 7))} since 2000")}</ul></div>
  </div>
  <p class="small" style="margin-top:12px">The 32 partnership letters are short, some only a page, so an idea has less room to appear in each. The 1970s Berkshire letters are short too. Compare eras with that in mind. The partnership letters are addressed to partners, so that row is full by definition there; what matters is that he kept the word for another 55 years.</p>
</section>

<section class="card">
  <h2>The crowd runs every rule in reverse</h2>
  <p class="explain">Most of the letters' investing advice is a description of what people do when left to their feelings, followed by the opposite.</p>
  <div class="vs">
    <div><span class="t a">What the crowd does</span><i></i><span class="t b">What the letters say</span></div>
    <div><span class="a">Buys because prices have been rising and everyone is confident.</span><em>&rarr;</em><span class="b">{q("crowd", 0)}</span></div>
    <div><span class="a">Sells when the news is worst.</span><em>&rarr;</em><span class="b">{q("crowd", 3)}</span></div>
    <div><span class="a">Waits for someone to say where the market is going.</span><em>&rarr;</em><span class="b">{q("forecast", 2)}</span></div>
    <div><span class="a">Trades often, to feel in control.</span><em>&rarr;</em><span class="b">{q("longterm", 2)}</span></div>
    <div><span class="a">Borrows to make a good thing bigger.</span><em>&rarr;</em><span class="b">{q("debt", 0)}</span></div>
    <div><span class="a">Takes comfort that many others own the same thing.</span><em>&rarr;</em><span class="b">{q("independent", 0)}</span></div>
  </div>
  <p class="take"><b>Why it keeps happening.</b> {q("crowd", 2)} He wrote that after the internet boom. The same warning, in other words, is in the partnership letters of the late 1960s: {q("crowd", 4)}</p>
</section>

<section>
  <h2>Five things he rules out</h2>
  <div class="tiles">
    <div class="tile k" style="--c:{col("forecast")}"><h3>Market forecasts</h3><span>{q("forecast", 0)}</span></div>
    <div class="tile k" style="--c:{col("debt")}"><h3>Heavy borrowing</h3><span>{q("debt", 1)}</span></div>
    <div class="tile k" style="--c:{col("circle")}"><h3>What he can't evaluate</h3><span>{q("circle", 0)}</span></div>
    <div class="tile k" style="--c:{col("accounting")}"><h3>Flattering arithmetic</h3><span>{q("accounting", 2)}</span></div>
    <div class="tile k" style="--c:{col("acquire")}"><h3>Bidding contests</h3><span>{q("acquire", 0)}</span></div>
  </div>
</section>

<section>
  <h2>The person in the letters</h2>
  <p class="explain">These are investment letters, but a large share of each one is about people: who he works with, who taught him, his family, what the money is for, and how lucky he thinks he has been.</p>
  <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr))">{ptiles}</div>
</section>

<section>
  <h2>What the letters add up to</h2>
  <p class="explain">Sorted by how constant each idea is across the {N} letters.</p>
  <div class="grid3">
    <div class="card" style="--c:var(--good)"><h3>Always</h3><ul><li>State the yardstick before the results</li><li>Judge over years, not months</li><li>Treat investors as partners and keep your own money beside theirs</li><li>Protect against permanent loss first</li><li>Let earnings compound</li></ul></div>
    <div class="card" style="--c:var(--c-right)"><h3>Nearly always since 1980</h3><ul><li>Buy good businesses and keep them</li><li>Leave able managers alone</li><li>Explain the accounting and admit the mistakes</li><li>Keep debt low and cash high</li><li>Expect less as Berkshire grows</li></ul></div>
    <div class="card" style="--c:var(--accent)"><h3>What changed</h3><ul><li>From cheap &ldquo;cigar butts&rdquo; to wonderful businesses. {q("mistakes", 5)}</li><li>From his own voice to &ldquo;Charlie and I&rdquo;</li><li>From inflation as the main threat to America as the main tailwind</li><li>From a few pages of results to a yearly essay</li></ul></div>
  </div>
  <p class="explain" style="margin-top:16px">His own summary of the change in method, crediting his partner: {q("value", 4)}</p>
</section>

<section class="card bookcard" id="method">
  <div class="bookgrid">
    <div class="stack">
      <p class="eyebrow">The source</p>
      <h2 class="booktitle">Read the letters themselves</h2>
      <p>This page shows the pattern. The letters are where the reasoning lives, and Berkshire Hathaway publishes every one from 1977 onward free of charge.</p>
      <div class="buy"><a class="btn solid" href="https://www.berkshirehathaway.com/letters/letters.html" target="_blank" rel="noopener">Shareholder letters, 1977 to 2024 <span aria-hidden="true">&rarr;</span></a><a class="btn" href="buffett-letters.html">Our longer study of the letters <span aria-hidden="true">&rarr;</span></a></div>
    </div>
    <div class="stack">
      <p class="eyebrow">How this was made</p>
      <ul class="why">
        <li><b>What was read.</b> {D["totals"]["partnership"]} letters to limited partners ({D["totals"]["first"]}&ndash;1969) and {N - D["totals"]["partnership"]} Berkshire Hathaway letters (1970&ndash;{D["totals"]["last"]}), about {round(D["totals"]["words"] / 1000):,},000 words.</li>
        <li><b>What was left out.</b> Berkshire's 1965&ndash;1969 reports were signed by its president, Kenneth Chace, so they are not counted as Buffett's letters. His own view of Berkshire in those years is in the partnership letters.</li>
        <li><b>How ideas were counted.</b> Each idea has a list of words and phrases. A letter counts if any of them appears once. That is generous and approximate: a passing mention counts the same as a full essay, and some phrases catch unrelated uses.</li>
        <li><b>The texts.</b> 1977&ndash;2024 from Berkshire Hathaway's own site. Earlier letters from third-party transcriptions that we have not checked against originals.</li>
        <li><b>The quotations.</b> Short, and each one checked by machine against the text of the letter it is cited to.</li>
        <li><b>The what-if and the table</b> are our own arithmetic, not anything from the letters.</li>
      </ul>
    </div>
  </div>
</section>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by Warren Buffett or Berkshire Hathaway. Quotations are brief excerpts for commentary; the letters are &copy; Warren E. Buffett.</footer>
<script>window.BT = {json.dumps(dict(families=D["families"], eras=D["eras"], letters=D["letters"], totals=D["totals"], themes=D["themes"]), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")};</script>
<script>
{open(os.path.join(here, "page.js")).read()}</script>
</body>
</html>
'''
out = os.path.join(root, "research", "buffett-themes.html")
if "--check" in sys.argv:
    sys.exit(0 if os.path.exists(out) and open(out).read() == page else print("stale: run build.py") or 1)
open(out, "w").write(page); print("wrote research/buffett-themes.html", round(len(page) / 1024), "KB")
print("always:", [t["id"] for t in always]); print("arrived:", [t["id"] for t in arrived]); print("faded:", [t["id"] for t in faded])
