#!/usr/bin/env python3
"""Usage: python3 -I research-src/moments/build.py [--live] [--no-verify]
Builds research/in-the-moment.html from research-src/moments/moments.json and the kit CSS.
Before writing, every quotation is checked as an exact substring of the (normalised) text of the piece it is cited to,
using the private corpora named in moments.json. A mismatch stops the build. Without --live the page carries the
draft banner and noindex. No network."""
import json, os, re, sys, html
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, "..", "..")
kit = os.path.join(root, "research-src", "studies", "_kit")
D = json.load(open(os.path.join(here, "moments.json")))
DRAFT = "--live" not in sys.argv; e = html.escape
def norm(s):
    for a, b in {"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "}.items(): s = s.replace(a, b)
    return re.sub(r"\s+", " ", s)
P = D["people"]; EVS = D["events"]
if "--no-verify" not in sys.argv:
    bad = 0; n = 0; cache = {}
    for ev in EVS:
        for p in ev["people"]:
            base = os.path.expanduser(P[p["slug"]]["corpus"])
            for c in p["cards"]:
                f = os.path.join(base, "corpus", c["id"] + ".txt")
                if f not in cache:
                    if not os.path.exists(f): sys.exit("missing corpus file " + f)
                    cache[f] = norm(open(f, encoding="utf-8").read())
                for q in c["quotes"]:
                    n += 1
                    if norm(q) not in cache[f]: bad += 1; print("NOT AN EXACT MATCH:", p["slug"], c["id"], q[:80])
    if bad: sys.exit(f"{bad} quotation(s) failed the exact-match check")
    print(f"checked {n} quotations: all exact matches")
NE = len(EVS); people = sorted({p["slug"] for ev in EVS for p in ev["people"]}); NP = len(people)
NQ = sum(len(c["quotes"]) for ev in EVS for p in ev["people"] for c in p["cards"]); NC = sum(len(p["cards"]) for ev in EVS for p in ev["people"])
COL = ["--c-right", "--c-stk", "--c-ride", "--c-cut", "--c-size", "--c-feel", "--c-old"]
def cnt(ev): return sum(len(c["quotes"]) for p in ev["people"] for c in p["cards"])
def card(ev, p, col):
    pi = P[p["slug"]]; nq = sum(len(c["quotes"]) for c in p["cards"])
    docs = ""
    for c in p["cards"]:
        kind = ' <span class="tag">Spoken, from a transcript</span>' if c["kind"] == "spoken" else ""
        link = f'<a href="{e(c["src"])}" target="_blank" rel="noopener">{"Source index" if c["src_is_index"] else "Read the piece"} <span aria-hidden="true">&rarr;</span></a>'
        co = f'<p class="when">Co-signed: {e(c["cosigned"])}.</p>' if c.get("cosigned") else ""
        qs = "".join(f'<p class="mq"><q>{e(q)}</q></p>' for q in c["quotes"])
        docs += f'<div class="doc"><h4>{e(c["title"])}</h4><p class="when"><b>{e(c["date_text"][0].upper() + c["date_text"][1:])}</b>{kind} &middot; {link}</p>{co}{qs}</div>'
    return f'<article class="card pc" style="--c:var({col})"><header><h3><a href="{e(pi["page"])}">{e(pi["name"])}</a></h3><span class="cnt">{nq} {"quotation" if nq == 1 else "quotations"}</span></header>{docs}</article>'
secs = ""; jump = ""
for i, ev in enumerate(EVS):
    col = COL[i % len(COL)]; ids = "ev-" + ev["id"]
    jump += f'<a class="chip" href="#{ids}" style="--c:var({col})">{e(ev["title"])}</a>'
    names = len(ev["people"])
    secs += f'''<section class="event card" id="{ids}" style="--c:var({col})">
<p class="eyebrow" style="color:var({col})">{e(ev["window"])}</p>
<h2>{e(ev["title"])}</h2>
<p class="fact">{e(ev["fact"])}</p>
<p class="small">Pieces written or delivered {"in " + e(ev["window"]) if ev.get("earlier") else "from " + e(ev["window"].replace(" to ", " to ", 1))}. {names} {"person" if names == 1 else "people"}, {cnt(ev)} {"quotation" if cnt(ev) == 1 else "quotations"}.</p>
<div class="pgrid">{"".join(card(ev, p, col) for p in ev["people"])}</div>
</section>
'''
names = "; ".join(P[s]["name"] for s in sorted(P, key=lambda s: P[s]["name"].split()[-1]))
wins = "".join(f'<li><b>{e(ev["title"])}.</b> {e(ev["window"])}.</li>' for ev in EVS)
method = [
 ("The texts.", f"Public letters, memos, essays and transcripts by the {NP} people here, all from our &ldquo;kept coming back to&rdquo; studies. Each name above links to that study, which says where its texts came from."),
 ("The windows.", "A piece counts for an event only if it was written or delivered inside that event's window. The windows are listed below. We did not stretch a window to fit anyone."),
 ("Dates.", "Each date is when the piece was written or delivered. Annual letters are written after the year ends, so we show the date signed where the letter prints one. Where it does not, the card says the letter is for that year and was written afterwards."),
 ("Exact words.", "Every quotation is checked by machine as an exact match against the text of the piece it is cited to, after spaces, quote marks and dashes are standardised. The page does not build if one fails. Each is the writer&rsquo;s own sentence, not a line they were quoting."),
 ("How quotations were chosen.", "We searched the texts for words tied to each event, read the matches, and kept one to three clear sentences per person per event about what they saw, did or expected. We say nothing about who was right."),
 ("Spoken words.", "Interviews and talks are transcripts of speech, marked on the card. Everything else was written."),
 ("Who is missing.", "If someone does not appear under an event, they had no piece in its window, or none that spoke clearly about it. It does not mean they ignored it."),
 ("Left out.", "The 1973 to 1974 bear market is not here. Fewer than three of these writers have a piece inside its window."),
 ("Not advice.", "This is educational research. It does not recommend buying or selling anything."),
]
PEOPLE = json.load(open(os.path.join(root, "research-src", "hub", "people.json")))
whos = "".join(f'<li><b><a href="{e(P[s]["page"])}">{e(P[s]["name"])}</a>.</b> {e(PEOPLE[s]["who"])}</li>' for s in sorted(P, key=lambda s: P[s]["name"].split()[-1]) if s in people or s in PEOPLE)
meth = "".join(f'<li><b>{a}</b> {b}</li>' for a, b in method)
draft = '<p class="draft"><b>Draft for review.</b> Not linked from the site yet. Quotations were picked by hand and checked by machine against the source texts.</p>\n' if DRAFT else ""
robots = '<meta name="robots" content="noindex">\n' if DRAFT else ""
extra = """
/* in-the-moment additions: kit variables only */
.hero{margin-bottom:22px}
.jump{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 22px;padding:8px 0;background:var(--bg)}
.jump .chip{display:inline-flex;align-items:center;text-decoration:none;border-left:4px solid var(--c);font-size:.9rem}
@media (min-width:900px){.jump{position:sticky;top:0;z-index:5;border-bottom:1px solid var(--line)}}
.event{border-top:5px solid var(--c);scroll-margin-top:70px}
.event h2{font-size:clamp(1.4rem,3.4vw,1.9rem);letter-spacing:-.02em;margin:2px 0 8px}
.fact{max-width:70ch;margin:0 0 4px;font-size:1.04rem}
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:14px;margin:16px 0 0}
.pc{margin:0;padding:16px 18px;border-top:4px solid var(--c);box-shadow:none;min-width:0;overflow-wrap:anywhere;background:var(--bg)}
.pc header{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap;margin:0 0 8px}
.pc h3 a{color:var(--ink);text-decoration:none;border-bottom:2px solid var(--c)}.pc h3 a:hover{color:var(--brand)}
.cnt{font-size:.8rem;font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums}
.doc{padding:10px 0 0;border-top:1px solid var(--line);margin:10px 0 0}.doc:first-of-type{border-top:0;padding-top:0;margin-top:0}
.doc h4{margin:0;font-size:.98rem}
.when{font-size:.86rem;color:var(--muted);margin:2px 0 6px}.when b{color:var(--ink);font-weight:650}
.tag{display:inline-block;font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--c);border:1px solid var(--c);border-radius:999px;padding:0 8px;margin-left:4px}
.mq{margin:8px 0 0;border-left:3px solid var(--c);padding-left:12px;color:var(--ink)}
.mq q::before{content:"\\201C"}.mq q::after{content:"\\201D"}
.mq q{quotes:none;font-style:italic}
.why{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.winlist{margin:12px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:4px 18px;font-size:.92rem}
@media (max-width:560px){.card{padding:16px}.pc{padding:14px}}
"""
page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0610">
{robots}<script src="../assets/theme.js"></script>
<title>{e(D["title"])} | Market Moods Research</title>
<meta name="description" content="What well-known investors wrote during {NE - 1} big market breaks, in their own exact words and with the date. Independent research; not investment advice.">
<style>
{open(os.path.join(kit, "page.css")).read()}{extra}</style>
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
<main id="main">
<div class="topbar"><a class="mm" href="../index.html">Market Moods</a><nav aria-label="Site"><a class="pill" href="./">&lsaquo; All research</a><button class="pill" type="button" data-theme-toggle aria-label="Switch to light mode">Light</button></nav></div>
{draft}
<section class="hero">
  <p class="kick">A research page from Market Moods</p>
  <h1 class="book">{e(D["title"])}</h1>
  <p class="herotext">{e(" ".join(D["intro"]))}</p>
  <div class="buy"><a class="btn solid" href="#events">Jump to the events <span aria-hidden="true">&darr;</span></a><a class="btn" href="#who">Who these people are <span aria-hidden="true">&darr;</span></a><a class="btn" href="#method">How this was made <span aria-hidden="true">&darr;</span></a></div>
</section>

<section>
  <div class="tiles">
    <div class="tile k" style="--c:var(--c-right)"><b>{NE}</b><span>market breaks, one of them an earlier section</span></div>
    <div class="tile k" style="--c:var(--c-ride)"><b>{NP}</b><span>people, each linked to our study of their writing</span></div>
    <div class="tile k" style="--c:var(--c-cut)"><b>{NQ}</b><span>quotations, each checked word for word</span></div>
  </div>
</section>

<nav class="jump" id="events" aria-label="Jump to an event">{jump}</nav>

{secs}
<section class="card" id="who">
  <p class="eyebrow">Who's who</p>
  <h2 class="booktitle">The people quoted here</h2>
  <ul class="why" style="margin-top:12px">{whos}</ul>
</section>

<section class="card bookcard" id="method">
  <div class="bookgrid">
    <div class="stack">
      <p class="eyebrow">The windows</p>
      <h2 class="booktitle">Which pieces count</h2>
      <p>A piece appears under an event only if it was written or delivered inside the window below.</p>
      <ul class="winlist">{wins}</ul>
    </div>
    <div class="stack">
      <p class="eyebrow">How this was made</p>
      <ul class="why">{meth}</ul>
    </div>
  </div>
</section>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by any of the people quoted here ({e(names)}) or their firms. Quotations are brief excerpts for commentary; the writings remain the property of their authors and publishers.</footer>
</body>
</html>
'''
out = os.path.join(root, "research", "in-the-moment.html")
out = out.replace(".html", "-draft.html") if DRAFT else out
open(out, "w").write(page); print("wrote research/in-the-moment.html", round(len(page) / 1024), "KB", "DRAFT" if DRAFT else "LIVE")
