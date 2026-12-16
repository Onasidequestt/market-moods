#!/usr/bin/env python3
"""Builds research/marks-memos.html from data.json (written by analyze.py). No network, no corpus needed."""
import json, os, html, sys
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, "..", "..")
D = json.load(open(os.path.join(here, "data.json"))); T = {t["id"]: t for t in D["themes"]}; F = {f["id"]: f for f in D["families"]}
TITLE = {l["id"]: l["title"].strip('"') for l in D["letters"]}
N = D["totals"]["letters"]; e = html.escape; NT = len(D["themes"]); SPAN = D["totals"]["last"] - D["totals"]["first"]
DRAFT = "--live" not in sys.argv
WHO = json.load(open(os.path.join(root, "research-src", "hub", "people.json"))).get("marks-memos", {}).get("who", "")
WHOHTML = f'<p class="herotext" style="margin:0 0 12px;padding-left:12px;border-left:3px solid currentColor;font-size:.98rem"><b>Who he is.</b> {html.escape(WHO)}</p>\n  ' if WHO else ""
def cite(i): return f"{TITLE[i]}, {i[1:5]}"
def q(t, k=0): x = T[t]["quotes"][k]; return f'<q>{e(x["text"])}</q> <cite>{e(cite(x["letter"]))}</cite>'
def col(t): return f'var({F[T[t]["family"]]["color"]})'
def share(t, lo, hi): a = sum(x[0] for x in T[t]["era"][lo:hi]); b = sum(x[1] for x in T[t]["era"][lo:hi]); return a / b
def link(t): return f'<a href="#explore" data-t="{t}">{e(T[t]["label"])}</a>'
pct = lambda x: f"{round(x * 100)}%"

top = D["themes"][:12]
moves = "".join(f'''<li class="move" style="--c:{col(t["id"])}"><div class="move-head"><h3>{e(t["label"])} <span class="later">{e(F[t["family"]]["label"])}</span></h3><b class="impact">{t["n"]} of {N} memos</b></div><p>{e(t["say"])}</p><p class="q">{q(t["id"])}</p>{f"""<details><summary>More from the memos</summary>{"".join(f"<p>{q(t['id'], k)}</p>" for k in range(1, len(t["quotes"])))}</details>""" if len(t["quotes"]) > 1 else ""}</li>''' for t in top)

early = sorted([t for t in D["themes"] if share(t["id"], 0, 1) >= 0.4], key=lambda t: -share(t["id"], 0, 1))
grew = sorted([t for t in D["themes"] if share(t["id"], 5, 6) - share(t["id"], 0, 2) >= 0.2], key=lambda t: share(t["id"], 0, 2) - share(t["id"], 5, 6))
crisis = sorted([t for t in D["themes"] if share(t["id"], 2, 3) - share(t["id"], 5, 6) >= 0.25], key=lambda t: share(t["id"], 5, 6) - share(t["id"], 2, 3))
def lst(ts, f): return "".join(f"<li>{link(t['id'])} <small>{f(t)}</small></li>" for t in ts[:7])

person = [t for t in D["themes"] if t["family"] == "person"] + [T["humility"]]
ptiles = "".join(f'<div class="tile k" style="--c:{col(t["id"])}"><span class="n">{t["n"]} of {N} memos</span><h3>{e(t["label"])}</h3><span>{e(t["say"])}</span><span style="margin-top:6px">{q(t["id"])}</span></div>' for t in person)
busiest = sorted(D["years"], key=lambda y: -len(y["memos"]))[:2]
pend = [
  dict(name="Fear", color="--c-right", mood="Buyers are scarce and lenders say no. People can only picture things getting worse.", price="Below what things are worth. Forced sellers take what they can get.", act="Lean in. This is where he says the bargains are, and the hardest time to act.", q=q("survive", 2)),
  dict(name="The middle", color="--muted", mood="Hopes and worries are roughly in balance. It does not last.", price="Close to what things are worth.", act="Take normal risk. Watch which way the mood is moving.", q=q("pendulum", 1)),
  dict(name="Greed", color="--c-cut", mood="Money is easy to raise, doubt is out of fashion and every story is believed.", price="Above what things are worth. Little is left over for anything going wrong.", act="Pull back. Give up some gain to be sure of lasting through the turn.", q=q("stance", 3)),
]
draft = '<p class="draft"><b>Draft for review.</b> Not linked from the site yet. Counts come from a keyword screen and are approximate.</p>\n' if DRAFT else ""
robots = '<meta name="robots" content="noindex">\n' if DRAFT else ""

page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0610">
{robots}<script src="../assets/theme.js"></script>
<title>What Howard Marks kept coming back to | Market Moods Research</title>
<meta name="description" content="A visual guide to the ideas Howard Marks returned to most across {N} memos to Oaktree clients, {D["totals"]["first"]} to {D["totals"]["last"]}. Independent research; not investment advice.">
<style>
{open(os.path.join(here, "page.css")).read()}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the guide</a>
<main id="main">
<div class="topbar"><a class="mm" href="../index.html">Market Moods</a><nav aria-label="Site"><a class="pill" href="./">&lsaquo; All research</a><button class="pill" type="button" data-theme-toggle aria-label="Switch to light mode">Light</button></nav></div>
{draft}
<section class="hero">
  <p class="kick">A visual guide to the memos</p>
  <h1 class="book">What Howard Marks kept coming back to</h1>
  <p class="byline"><b>{N} memos</b> <span>&middot; to Oaktree clients &middot; {D["totals"]["first"]}&ndash;{D["totals"]["last"]}</span></p>
  {WHOHTML}<p class="herotext">Howard Marks has written memos to his clients for {SPAN} years. We read every one that Oaktree publishes and marked which ideas each one returns to. This page shows the pattern. The memos are free to read, and they are better than any summary of them.</p>
  <div class="buy"><a class="btn solid" href="https://www.oaktreecapital.com/insights/memos" target="_blank" rel="noopener">Read the memos at Oaktree <span aria-hidden="true">&rarr;</span></a><a class="btn" href="#explore">Explore all {NT} ideas <span aria-hidden="true">&darr;</span></a><a class="btn" href="#method">How this was made <span aria-hidden="true">&darr;</span></a></div>
</section>

<section>
  <h2 class="thesis">He says he cannot tell you what will happen next. He writes instead about how people are behaving now.</h2>
  <p class="lede">The memos come back to the same few things: markets swing with mood, nobody can forecast the swing, and what you pay decides how it turns out. The newer subjects (interest rates, politics, technology) are run through those same ideas.</p>
  <div class="tiles">
    <div class="tile k" style="--c:var(--c-right)"><b>{N}</b><span>Memos read, {D["totals"]["first"]} to {D["totals"]["last"]}</span></div>
    <div class="tile k" style="--c:var(--c-ride)"><b>{round(D["totals"]["words"] / 1000):,}k</b><span>Words, roughly nine novels</span></div>
    <div class="tile k" style="--c:var(--c-stk)"><b>{T["forecast"]["n"]} of {N}</b><span>Memos that discuss forecasts and their limits</span></div>
    <div class="tile k" style="--c:var(--c-cut)"><b>{len(busiest[0]["memos"])} and {len(busiest[1]["memos"])}</b><span>Memos in {busiest[0]["year"]} and {busiest[1]["year"]}, his two busiest years</span></div>
    <div class="tile k" style="--c:var(--c-feel)"><b>{T["buffett"]["n"]} of {N}</b><span>Memos that bring in Buffett or Munger</span></div>
  </div>
</section>

<section class="card">
  <h2>The pendulum</h2>
  <p class="explain">His second memo, in 1991, compared the market's mood to a pendulum, and he has used the picture ever since. Move it to see what he says each position looks like and what he does there. The descriptions are our summary; the quotations are his.</p>
  <div class="pend">
    <div>
      <svg viewBox="0 0 400 250" role="img" aria-label="A pendulum that swings between fear on the left and greed on the right">
        <path class="arc" d="M 53 151 A 190 190 0 0 0 122 203" stroke="var(--c-right)"/>
        <path class="arc" d="M 122 203 A 190 190 0 0 0 278 203" stroke="var(--soft)"/>
        <path class="arc" d="M 278 203 A 190 190 0 0 0 347 151" stroke="var(--c-cut)"/>
        <line class="rod" id="rod" x1="200" y1="30" x2="200" y2="196"/><circle class="bob" id="bob" cx="200" cy="200" r="15"/><circle cx="200" cy="30" r="5" fill="var(--muted)"/>
        <text class="lab" x="40" y="132" text-anchor="middle">Fear</text><text class="lab" x="200" y="244" text-anchor="middle">The middle</text><text class="lab" x="360" y="132" text-anchor="middle">Greed</text>
      </svg>
      <input type="range" id="pr" min="0" max="100" value="82" aria-label="Where the market's mood is">
      <div class="ends"><span>too afraid</span><span>too hopeful</span></div>
    </div>
    <div>
      <h3 id="pz"></h3>
      <dl><div><dt>The mood</dt><dd id="pmood"></dd></div><div><dt>Prices</dt><dd id="pprice"></dd></div><div><dt>What he does</dt><dd id="pdo"></dd></div></dl>
      <p class="small" style="margin-top:12px" id="pq"></p>
    </div>
  </div>
  <p class="take"><b>What to take from it.</b> He does not claim to time the turn. {q("where", 0)}</p>
</section>

<section class="card">
  <h2>He writes most when markets are under strain</h2>
  <p class="explain">Memos per year. Pick a year to see what he wrote, with links to each memo on Oaktree's site.</p>
  <div class="years" id="years"></div><div class="yearax" id="yearax"></div>
  <h3 style="margin:16px 0 0" id="ytitle"></h3>
  <ul class="memolist" id="ylist"></ul>
  <p class="take"><b>What to take from it.</b> The two tallest bars are {busiest[1]["year"] if busiest[1]["year"] < busiest[0]["year"] else busiest[0]["year"]} and {max(busiest[0]["year"], busiest[1]["year"])}: the financial crisis and the pandemic. By his own account the early memos drew no response at all: {q("simple", 2)}</p>
</section>

<section>
  <h2>The twelve ideas he came back to most</h2>
  <p class="small" style="margin:0 0 12px">Ranked by how many of the {N} memos discuss each. A keyword screen made the counts, so read them as &ldquo;about&rdquo;. Every quotation was checked word for word against the memo it is cited to.</p>
  <ol class="moves">{moves}</ol>
</section>

<section class="card" id="explore">
  <h2>How the emphasis moved over {SPAN} years</h2>
  <p class="explain">All {NT} ideas, by period. A darker cell means more of that period's memos discuss the idea. Pick any row to see every memo it appears in, and what he said.</p>
  <div class="legend">{"".join(f'<span style="--c:var({f["color"]})"><i></i>{e(f["label"])}</span>' for f in D["families"])}</div>
  <div class="grid" id="grid"></div>
  <div class="panel" id="detail" aria-live="polite" hidden></div>
  <h3 style="margin:26px 0 10px">Three kinds of idea</h3>
  <div class="grid3">
    <div class="card" style="--c:var(--good)"><h3>There in the 1990s</h3><ul>{lst(early, lambda t: f"in {pct(share(t['id'], 0, 1))} of the 1990s memos")}</ul></div>
    <div class="card" style="--c:var(--c-size)"><h3>Grew over time</h3><ul>{lst(grew, lambda t: f"{pct(share(t['id'], 0, 2))} before 2005, {pct(share(t['id'], 5, 6))} since 2020")}</ul></div>
    <div class="card" style="--c:var(--accent)"><h3>Peaked around the 2008 crisis</h3><ul>{lst(crisis, lambda t: f"{pct(share(t['id'], 2, 3))} in 2005&ndash;09, {pct(share(t['id'], 5, 6))} since 2020")}</ul></div>
  </div>
  <p class="small" style="margin-top:12px">The 1990s memos are few ({D["themes"][0]["era"][0][1]}) and short, some under a thousand words, so an idea has less room to appear in each. Compare periods with that in mind.</p>
</section>

<section class="card">
  <h2>The crowd runs every rule in reverse</h2>
  <p class="explain">Much of the memos' advice is a description of what investors do when the mood is strong, followed by the opposite.</p>
  <div class="vs">
    <div><span class="t a">What the crowd does</span><i></i><span class="t b">What the memos say</span></div>
    <div><span class="a">Buys what everyone already likes.</span><em>&rarr;</em><span class="b">{q("contrarian", 0)}</span></div>
    <div><span class="a">Assumes the recent trend will carry on.</span><em>&rarr;</em><span class="b">{q("cycles", 0)}</span></div>
    <div><span class="a">Waits for a forecast before acting.</span><em>&rarr;</em><span class="b">{q("history", 0)}</span></div>
    <div><span class="a">Pays any price for a good asset.</span><em>&rarr;</em><span class="b">{q("pricevalue", 0)}</span></div>
    <div><span class="a">Borrows to turn a fair return into a good one.</span><em>&rarr;</em><span class="b">{q("leverage", 0)}</span></div>
    <div><span class="a">Does what the others are doing and expects to do better.</span><em>&rarr;</em><span class="b">{q("better", 0)}</span></div>
  </div>
  <p class="take"><b>Why it keeps happening.</b> {q("psychology", 0)}</p>
</section>

<section>
  <h2>Five things he rules out</h2>
  <div class="tiles">
    <div class="tile k" style="--c:{col("forecast")}"><h3>Market timing by forecast</h3><span>{q("forecast", 0)}</span></div>
    <div class="tile k" style="--c:{col("leverage")}"><h3>Leverage as a fix</h3><span>{q("leverage", 1)}</span></div>
    <div class="tile k" style="--c:{col("different")}"><h3>Easy answers</h3><span>{q("different", 2)}</span></div>
    <div class="tile k" style="--c:{col("survive")}"><h3>Safety on average</h3><span>{q("survive", 0)}</span></div>
    <div class="tile k" style="--c:{col("riskpay")}"><h3>Mistaking risk for skill</h3><span>{q("riskpay", 1)}</span></div>
  </div>
</section>

<section>
  <h2>The person in the memos</h2>
  <p class="explain">These are investment memos, but a good part of each one is about people: who taught him, who he quotes, his family, the games he plays and what he got wrong.</p>
  <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr))">{ptiles}</div>
</section>

<section>
  <h2>What the memos add up to</h2>
  <p class="explain">Sorted by how each idea behaves across the {N} memos.</p>
  <div class="grid3">
    <div class="card" style="--c:var(--good)"><h3>Constant</h3><ul><li>Markets move in cycles, and mood pushes them too far both ways</li><li>Nobody can forecast the turns</li><li>What you pay matters more than what you buy</li><li>Avoid the losers first</li><li>You cannot beat the crowd by joining it</li></ul></div>
    <div class="card" style="--c:var(--c-right)"><h3>Loudest in a crisis</h3><ul><li>Leverage and what it does to losses</li><li>The credit cycle and easy lending</li><li>Liquidity that disappears</li><li>Distress as the source of bargains</li><li>Fees and who carries the risk</li></ul></div>
    <div class="card" style="--c:var(--accent)"><h3>What changed</h3><ul><li>From short notes on Oaktree's own markets to long essays on everything</li><li>More on interest rates, politics, inflation and technology</li><li>More family, with his son Andrew as a regular voice</li><li>Less about market efficiency, his starting point in the 1990s</li></ul></div>
  </div>
  <p class="explain" style="margin-top:16px">His own short version, from the 2003 memo &ldquo;The Most Important Thing&rdquo;: {q("pricevalue", 0)}</p>
</section>

<section class="card bookcard" id="method">
  <div class="bookgrid">
    <div class="stack">
      <p class="eyebrow">The source</p>
      <h2 class="booktitle">Read the memos themselves</h2>
      <p>This page shows the pattern. The memos are where the reasoning lives, and Oaktree publishes every one free of charge. Marks has also written two books that draw on them, <i>The Most Important Thing</i> (2011) and <i>Mastering the Market Cycle</i> (2018). This page is built from the memos, not from the books.</p>
      <div class="buy"><a class="btn solid" href="https://www.oaktreecapital.com/insights/memos" target="_blank" rel="noopener">All memos, {D["totals"]["first"]} to today <span aria-hidden="true">&rarr;</span></a><a class="btn" href="buffett-themes.html">The same study of Buffett's letters <span aria-hidden="true">&rarr;</span></a></div>
    </div>
    <div class="stack">
      <p class="eyebrow">How this was made</p>
      <ul class="why">
        <li><b>What was read.</b> The {N} memos on Oaktree's memo page as of December 2026, {D["totals"]["first"]}&ndash;{D["totals"]["last"]}, about {round(D["totals"]["words"] / 1000):,},000 words. The earliest were written at Trust Company of the West, before Oaktree was founded in 1995.</li>
        <li><b>What was left out.</b> &ldquo;The Best of&hellip;&rdquo; (2025), a collection of excerpts from earlier memos, so that nothing is counted twice.</li>
        <li><b>How ideas were counted.</b> Each idea has a list of words and phrases. A memo counts if they appear at least {"twice" if D["min"] == 2 else str(D["min"]) + " times"}. That is approximate: a short aside can count the same as a full essay, and some phrases catch unrelated uses.</li>
        <li><b>The texts.</b> Oaktree's own published files, converted to plain text by machine.</li>
        <li><b>The quotations.</b> Short, and each one checked by machine against the text of the memo it is cited to. Where he is quoting someone else we have tried to leave the line out or say so.</li>
        <li><b>The pendulum</b> descriptions are our summary of positions he has described many times, not his wording.</li>
      </ul>
    </div>
  </div>
</section>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by Howard Marks or Oaktree Capital Management. Quotations are brief excerpts for commentary; the memos are &copy; Oaktree Capital Management, L.P.</footer>
<script>window.MT = {json.dumps(dict(families=D["families"], eras=D["eras"], letters=D["letters"], years=D["years"], totals=D["totals"], themes=D["themes"], pendulum=pend), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")};</script>
<script>
{open(os.path.join(here, "page.js")).read()}</script>
</body>
</html>
'''
out = os.path.join(root, "research", "marks-memos.html")
open(out, "w").write(page); print("wrote research/marks-memos.html", round(len(page) / 1024), "KB", "DRAFT" if DRAFT else "LIVE")
print("early:", [t["id"] for t in early]); print("grew:", [t["id"] for t in grew]); print("crisis:", [t["id"] for t in crisis])
