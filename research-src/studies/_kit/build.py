#!/usr/bin/env python3
"""Usage: python3 -I build.py <study-dir> [--live]
Builds research/<slug>.html from <study-dir>/study.json + data.json (written by analyze.py). No network, no corpus needed.
Without --live the page carries a draft banner and noindex."""
import json, os, html, sys, re
sd = os.path.abspath(sys.argv[1]); kit = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(kit, "..", "..", "..")
S = json.load(open(os.path.join(sd, "study.json"))); D = json.load(open(os.path.join(sd, "data.json")))
T = {t["id"]: t for t in D["themes"]}; F = {f["id"]: f for f in D["families"]}; TITLE = {l["id"]: l["title"].strip('"') for l in D["letters"]}
N = D["totals"]["letters"]; e = html.escape; NT = len(D["themes"]); FIRST, LAST = D["totals"]["first"], D["totals"]["last"]; SPAN = LAST - FIRST
W1, W2 = S["doc"]; DRAFT = "--live" not in sys.argv; CITE = S.get("cite", "title_year")
WHO = json.load(open(os.path.join(root, "research-src", "hub", "people.json"))).get(S["slug"], {}).get("who", "")
WHOHTML = f'<p class="herotext" style="margin:0 0 12px;padding-left:12px;border-left:3px solid currentColor;font-size:.98rem"><b>{"Who they are." if S.get("pronoun") == "they" else "Who he is."}</b> {html.escape(WHO)}</p>\n  ' if WHO else ""
def cite(i): y = i[1:5]; return y if CITE == "year" else TITLE[i] if CITE == "title" else f"{TITLE[i]}, {y}"
def q(t, k=0):
    if t not in T: sys.exit(f"study.json refers to unknown theme '{t}'")
    if k >= len(T[t]["quotes"]): sys.exit(f"study.json refers to quotation {k} of '{t}', which has {len(T[t]['quotes'])}")
    x = T[t]["quotes"][k]; return f'<q>{e(x["text"])}</q> <cite>{e(cite(x["letter"]))}</cite>'
def qr(ref): t, _, k = ref.partition(":"); return q(t, int(k or 0))
def col(t): return f'var({F[T[t]["family"]]["color"]})'
def share(t, lo, hi): a = sum(x[0] for x in T[t]["era"][lo:hi]); b = sum(x[1] for x in T[t]["era"][lo:hi]); return a / b if b else 0
def link(t): return f'<a href="#explore" data-t="{t}">{e(T[t]["label"])}</a>'
pct = lambda x: f"{round(x * 100)}%"
def fmt(s):
    s = e(s, quote=False)
    s = s.replace("{N}", str(N)).replace("{NT}", str(NT)).replace("{first}", str(FIRST)).replace("{last}", str(LAST)).replace("{span}", str(SPAN)).replace("{wordsk}", f'{round(D["totals"]["words"] / 1000):,}')
    s = re.sub(r"\{n:(\w+)\}", lambda m: str(T[m.group(1)]["n"]) if m.group(1) in T else sys.exit(f"unknown theme {m.group(1)}"), s)
    s = re.sub(r"\{q:(\w+)(?::(\d+))?\}", lambda m: q(m.group(1), int(m.group(2) or 0)), s)
    if re.search(r"\{[a-zA-Z]", s): sys.exit("unresolved token in study.json text: " + s[:120])
    return s

top = D["themes"][:12]
moves = "".join(f'''<li class="move" style="--c:{col(t["id"])}"><div class="move-head"><h3>{e(t["label"])} <span class="later">{e(F[t["family"]]["label"])}</span></h3><b class="impact">{t["n"]} of {N} {W2}</b></div><p>{e(t["say"])}</p><p class="q">{q(t["id"])}</p>{f"""<details><summary>More from the {W2}</summary>{"".join(f"<p>{q(t['id'], k)}</p>" for k in range(1, len(t["quotes"])))}</details>""" if len(t["quotes"]) > 1 else ""}</li>''' for t in top)
NE = len(D["eras"]); h = max(1, NE // 3)
early = sorted([t for t in D["themes"] if share(t["id"], 0, h) >= 0.4 and share(t["id"], h, NE) >= 0.4], key=lambda t: -share(t["id"], 0, h))
grew = sorted([t for t in D["themes"] if share(t["id"], NE - h, NE) - share(t["id"], 0, h) >= 0.2], key=lambda t: share(t["id"], 0, h) - share(t["id"], NE - h, NE))
faded = sorted([t for t in D["themes"] if share(t["id"], 0, NE - h) - share(t["id"], NE - h, NE) >= 0.2], key=lambda t: share(t["id"], NE - h, NE) - share(t["id"], 0, NE - h))
el = lambda a, b: D["eras"][a]["label"] if b - a == 1 else f'{D["eras"][a]["label"].split("–")[0]}–{D["eras"][b - 1]["label"].split("–")[-1]}'
def lst(ts, f): return "".join(f"<li>{link(t['id'])} <small>{f(t)}</small></li>" for t in ts[:7]) or "<li><small>Nothing stood out.</small></li>"
P = S["people"]; person = [t for t in D["themes"] if t["family"] == P["family"]] + [T[x] for x in P.get("extra", [])]
ptiles = "".join(f'<div class="tile k" style="--c:{col(t["id"])}"><span class="n">{t["n"]} of {N} {W2}</span><h3>{e(t["label"])}</h3><span>{e(t["say"])}</span><span style="margin-top:6px">{q(t["id"])}</span></div>' for t in person)
tcol = ["--c-right", "--c-ride", "--c-stk", "--c-cut", "--c-feel"]
tiles = "".join(f'<div class="tile k" style="--c:var({tcol[i % 5]})"><b>{fmt(v)}</b><span>{fmt(l)}</span></div>' for i, (v, l) in enumerate(S["tiles"]))
Y = S.get("years"); V = S["vs"]; R = S["rules"]; A = S["adds"]; SRC = S["source"]
years = f'''
<section class="card">
  <h2>{fmt(Y["title"])}</h2>
  <p class="explain">{fmt(Y["explain"])}</p>
  <div class="years" id="years"></div><div class="yearax" id="yearax"></div>
  <h3 style="margin:16px 0 0" id="ytitle"></h3>
  <ul class="memolist" id="ylist"></ul>
  <p class="take"><b>What to take from it.</b> {fmt(Y["take"])}</p>
</section>
''' if Y else '<div hidden><div id="years"></div><div id="yearax"></div><h3 id="ytitle"></h3><ul id="ylist"></ul></div>'
draft = '<p class="draft"><b>Draft for review.</b> Not linked from the site yet. Counts come from a keyword screen and are approximate.</p>\n' if DRAFT else ""
robots = '<meta name="robots" content="noindex">\n' if DRAFT else ""
page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0610">
{robots}<script src="../assets/theme.js"></script>
<title>{e(S["title"])} | Market Moods Research</title>
<meta name="description" content="A visual guide to the ideas {e(S["person"])} returned to most across {N} {W2}, {FIRST} to {LAST}. Independent research; not investment advice.">
<style>
{open(os.path.join(kit, "page.css")).read()}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the guide</a>
<main id="main">
<div class="topbar"><a class="mm" href="../index.html">Market Moods</a><nav aria-label="Site"><a class="pill" href="./">&lsaquo; All research</a><button class="pill" type="button" data-theme-toggle aria-label="Switch to light mode">Light</button></nav></div>
{draft}
<section class="hero">
  <p class="kick">{fmt(S["kicker"])}</p>
  <h1 class="book">{e(S["title"])}</h1>
  <p class="byline"><b>{N} {W2}</b> <span>&middot; {fmt(S["byline"])} &middot; {FIRST}&ndash;{LAST}</span></p>
  {WHOHTML}<p class="herotext">{fmt(S["hero"])}</p>
  <div class="buy"><a class="btn solid" href="{e(S["source_url"])}" target="_blank" rel="noopener">{fmt(S["source_btn"])} <span aria-hidden="true">&rarr;</span></a><a class="btn" href="#explore">Explore all {NT} ideas <span aria-hidden="true">&darr;</span></a><a class="btn" href="#method">How this was made <span aria-hidden="true">&darr;</span></a></div>
</section>

<section>
  <h2 class="thesis">{fmt(S["thesis"])}</h2>
  <p class="lede">{fmt(S["lede"])}</p>
  <div class="tiles">{tiles}</div>
</section>
{years}
<section>
  <h2>The {"twelve" if len(top) == 12 else len(top)} ideas {S.get("pronoun", "he")} came back to most</h2>
  <p class="small" style="margin:0 0 12px">Ranked by how many of the {N} {W2} discuss each. A keyword screen made the counts, so read them as &ldquo;about&rdquo;. Every quotation was checked word for word against the {W1} it is cited to.</p>
  <ol class="moves">{moves}</ol>
</section>

<section class="card" id="explore">
  <h2>How the emphasis moved over {SPAN} years</h2>
  <p class="explain">All {NT} ideas, by period. A darker cell means more of that period's {W2} discuss the idea. Pick any row to see every {W1} it appears in, and what {S.get("pronoun", "he")} said.</p>
  <div class="legend">{"".join(f'<span style="--c:var({f["color"]})"><i></i>{e(f["label"])}</span>' for f in D["families"])}</div>
  <div class="grid" id="grid"></div>
  <div class="panel" id="detail" aria-live="polite" hidden></div>
  <h3 style="margin:26px 0 10px">Three kinds of idea</h3>
  <div class="grid3">
    <div class="card" style="--c:var(--good)"><h3>There from the start</h3><ul>{lst(early, lambda t: f"in {pct(share(t['id'], 0, h))} of the {el(0, h)} {W2}")}</ul></div>
    <div class="card" style="--c:var(--c-size)"><h3>Grew over time</h3><ul>{lst(grew, lambda t: f"{pct(share(t['id'], 0, h))} in {el(0, h)}, {pct(share(t['id'], NE - h, NE))} in {el(NE - h, NE)}")}</ul></div>
    <div class="card" style="--c:var(--accent)"><h3>Faded</h3><ul>{lst(faded, lambda t: f"{pct(share(t['id'], 0, NE - h))} before, {pct(share(t['id'], NE - h, NE))} in {el(NE - h, NE)}")}</ul></div>
  </div>
  {f'<p class="small" style="margin-top:12px">{fmt(S["grid_note"])}</p>' if S.get("grid_note") else ""}
</section>

<section class="card">
  <h2>{fmt(V["title"])}</h2>
  <p class="explain">{fmt(V["explain"])}</p>
  <div class="vs">
    <div><span class="t a">{fmt(V["left"])}</span><i></i><span class="t b">{fmt(V["right"])}</span></div>
    {"".join(f'<div><span class="a">{fmt(a)}</span><em>&rarr;</em><span class="b">{qr(b)}</span></div>' for a, b in V["rows"])}
  </div>
  <p class="take"><b>{fmt(V.get("take_label", "Why it keeps happening."))}</b> {fmt(V["take"])}</p>
</section>

<section>
  <h2>{fmt(R["title"])}</h2>
  <div class="tiles">{"".join(f'<div class="tile k" style="--c:{col(b.partition(":")[0])}"><h3>{fmt(a)}</h3><span>{qr(b)}</span></div>' for a, b in R["items"])}</div>
</section>

<section>
  <h2>{fmt(P["title"])}</h2>
  <p class="explain">{fmt(P["explain"])}</p>
  <div class="tiles" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr))">{ptiles}</div>
</section>

<section>
  <h2>{fmt(A["title"])}</h2>
  <p class="explain">{fmt(A["explain"])}</p>
  <div class="grid3">{"".join(f'<div class="card" style="--c:var({c})"><h3>{fmt(x["title"])}</h3><ul>{"".join(f"<li>{fmt(i)}</li>" for i in x["items"])}</ul></div>' for c, x in zip(["--good", "--c-right", "--accent"], A["cols"]))}</div>
  {f'<p class="explain" style="margin-top:16px">{fmt(A["take"])}</p>' if A.get("take") else ""}
</section>

<section class="card bookcard" id="method">
  <div class="bookgrid">
    <div class="stack">
      <p class="eyebrow">The source</p>
      <h2 class="booktitle">{fmt(SRC["title"])}</h2>
      <p>{fmt(SRC["para"])}</p>
      <div class="buy">{"".join(f'<a class="btn{" solid" if i == 0 else ""}" href="{e(u)}"{" target=_blank rel=noopener" if u.startswith("http") else ""}>{fmt(l)} <span aria-hidden="true">&rarr;</span></a>' for i, (l, u) in enumerate(SRC["buttons"]))}</div>
    </div>
    <div class="stack">
      <p class="eyebrow">How this was made</p>
      <ul class="why">{"".join(f"<li><b>{fmt(a)}</b> {fmt(b)}</li>" for a, b in S["method"])}
        <li><b>How ideas were counted.</b> Each idea has a list of words and phrases. A {W1} counts if they appear at least {"once" if D["min"] == 1 else "twice" if D["min"] == 2 else str(D["min"]) + " times"}. That is approximate: a short aside can count the same as a full essay, and some phrases catch unrelated uses.</li>
        <li><b>The quotations.</b> Short, and each one checked by machine against the text of the {W1} it is cited to.</li>
      </ul>
    </div>
  </div>
</section>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by {e(S["affiliation"])}. Quotations are brief excerpts for commentary; {e(S["owner"])}</footer>
<script>window.MT = {json.dumps(dict(families=D["families"], eras=D["eras"], letters=D["letters"], years=D["years"], totals=D["totals"], themes=D["themes"], doc=S["doc"], cite=CITE, yearsel=S.get("yearsel", max(D["years"], key=lambda y: len(y["memos"]))["year"])), ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")};</script>
<script>
{open(os.path.join(kit, "page.js")).read()}</script>
</body>
</html>
'''
out = os.path.join(root, "research", S["slug"] + ".html")
open(out, "w").write(page); print(f"wrote research/{S['slug']}.html", round(len(page) / 1024), "KB", "DRAFT" if DRAFT else "LIVE")
print("start:", [t["id"] for t in early]); print("grew:", [t["id"] for t in grew]); print("faded:", [t["id"] for t in faded])
