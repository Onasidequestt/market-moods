#!/usr/bin/env python3
"""Usage: python3 -I research-src/across/build.py [--live]
Builds research/agree-and-differ.html from across.json. Every quotation is taken, by reference, from a study's data.json,
where analyze.py has already checked it word for word against the source text; a reference that does not match exactly
one quotation stops the build. Without --live the page is written as -draft.html with the draft banner and noindex."""
import json, os, sys, html
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, "..", "..")
kit = os.path.join(root, "research-src", "studies", "_kit"); e = html.escape
D = json.load(open(os.path.join(here, "across.json"))); DRAFT = "--live" not in sys.argv
PEOPLE = json.load(open(os.path.join(root, "research-src", "hub", "people.json")))
OLD = {"buffett-themes": ("buffett-themes", "buffett-themes"), "marks-themes": ("marks-themes", "marks-memos")}
cache = {}
def study(s):
    if s not in cache:
        p = os.path.join(root, "research-src", OLD[s][0], "data.json") if s in OLD else os.path.join(root, "research-src", "studies", s, "data.json")
        cache[s] = json.load(open(p))
    return cache[s]
def key(s): return OLD[s][1] if s in OLD else s
def cite(s, lid):
    d = [x for x in study(s)["letters"] if x["id"] == lid][0]
    t = d.get("title") or ("Partnership letter" if d.get("kind") == "partnership" else "Chairman's letter")
    return t if str(d["year"]) in t else f'{t}, {d["year"]}'
used = set(); NQ = 0
def item(ref, col):
    global NQ
    s, tid, pre = ref.split("|"); th = [t for t in study(s)["themes"] if t["id"] == tid]
    if not th: sys.exit("no theme " + ref)
    m = [q for q in th[0]["quotes"] if q["text"].startswith(pre)] if pre else th[0]["quotes"][:1]
    if len(m) != 1: sys.exit(f"reference matches {len(m)} quotations: {ref}")
    k = key(s)
    if k not in PEOPLE: sys.exit("no who's-who entry for " + k)
    used.add(k); NQ += 1
    return f'<article class="card pc" style="--c:var({col})"><header><h3><a href="{e(k)}.html">{e(PEOPLE[k]["name"])}</a></h3></header><p class="mq"><q>{e(m[0]["text"])}</q></p><p class="when">{e(cite(s, m[0]["letter"]))}</p></article>'
COL = ["--c-right", "--c-ride", "--c-cut", "--c-stk", "--c-size", "--c-feel", "--c-old"]
SIDE = ["--c-right", "--c-cut", "--c-size"]
secs = {"agree": "", "differ": ""}; jump = {"agree": "", "differ": ""}
for i, t in enumerate(D["topics"]):
    col = COL[i % len(COL)]; body = ""
    for j, sd in enumerate(t["sides"]):
        sc = col if t["kind"] == "agree" else SIDE[j % len(SIDE)]
        cards = "".join(item(r, sc) for r in sd["items"])
        body += f'<div class="side" style="--c:var({sc})"><h3 class="sidehead">{e(sd["label"])} <span class="cnt">{len(sd["items"])} {"person" if len(sd["items"]) == 1 else "people"}</span></h3><div class="pgrid">{cards}</div></div>'
    jump[t["kind"]] += f'<a class="chip" href="#t-{t["id"]}" style="--c:var({col})">{e(t["title"])}</a>'
    secs[t["kind"]] += f'<section class="event card" id="t-{t["id"]}" style="--c:var({col})"><p class="eyebrow" style="color:var({col})">{"Where they line up" if t["kind"] == "agree" else "Where they differ"}</p><h2>{e(t["title"])}</h2><p class="fact">{e(t["fact"])}</p>{body}</section>\n'
NP = len(used); NT = len(D["topics"]); NA = sum(t["kind"] == "agree" for t in D["topics"])
names = "; ".join(PEOPLE[k]["name"] for k in sorted(used, key=lambda k: PEOPLE[k]["name"].split()[-1]))
whos = "".join(f'<li><b><a href="{e(k)}.html">{e(PEOPLE[k]["name"])}</a>.</b> {e(PEOPLE[k]["who"])}</li>' for k in sorted(used, key=lambda k: PEOPLE[k]["name"].split()[-1]))
method = [
 ("The texts.", f"Public letters, memos, essays and transcripts by {NP} of the people in our &ldquo;kept coming back to&rdquo; studies. Each name links to that study, which says where its texts came from and what it left out."),
 ("Exact words.", "Every quotation here already appears in that person&rsquo;s study, where it was checked by machine as an exact match against the source text. This page takes each one from the study by reference and does not build if a reference fails."),
 ("How the questions were chosen.", "We looked for subjects that turn up in many of the studies, then read what each person wrote on them. A question is here only if several people addressed it in plain words."),
 ("How the sides were sorted.", "We sorted by what the sentence says. Where a person wrote on both sides of a question, they can appear twice. A person who is missing from a question did not have a clear sentence on it in our study. It does not mean they have no view."),
 ("Co-signed letters.", "Some letters were signed with partners or colleagues. The linked study says which, and names the co-signers."),
 ("What this does not show.", "These are single sentences from long bodies of writing, by people in different jobs and decades. They were not replying to each other, and views change. We say nothing about who was right."),
 ("Not advice.", "This is educational research. It does not recommend buying or selling anything, or any way of investing."),
]
meth = "".join(f'<li><b>{a}</b> {b}</li>' for a, b in method)
draft = '<p class="draft"><b>Draft for review.</b> Not linked from the site yet.</p>\n' if DRAFT else ""
robots = '<meta name="robots" content="noindex">\n' if DRAFT else ""
extra = """
.hero{margin-bottom:22px}
.jump{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.jump .chip{display:inline-flex;align-items:center;text-decoration:none;border-left:4px solid var(--c);font-size:.9rem}
.jl{font-size:.8rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:14px 0 6px}
.event{border-top:5px solid var(--c);scroll-margin-top:20px}
.event h2{font-size:clamp(1.4rem,3.4vw,1.9rem);letter-spacing:-.02em;margin:2px 0 8px}
.fact{max-width:70ch;margin:0 0 4px;font-size:1.04rem}
.side{margin:18px 0 0;padding:0 0 0 14px;border-left:4px solid var(--c)}
.sidehead{margin:0 0 10px;font-size:1.08rem;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px}
.pc{margin:0;padding:14px 16px;border-top:4px solid var(--c);box-shadow:none;min-width:0;overflow-wrap:anywhere;background:var(--bg)}
.pc header{margin:0 0 6px}.pc h3{margin:0;font-size:1rem}
.pc h3 a{color:var(--ink);text-decoration:none;border-bottom:2px solid var(--c)}.pc h3 a:hover{color:var(--brand)}
.cnt{font-size:.8rem;font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums}
.when{font-size:.84rem;color:var(--muted);margin:8px 0 0}
.mq{margin:6px 0 0;color:var(--ink)}
.mq q::before{content:"\\201C"}.mq q::after{content:"\\201D"}
.mq q{quotes:none;font-style:italic}
.why{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.caveat{max-width:72ch}
@media (max-width:560px){.card{padding:16px}.pc{padding:12px}.side{padding-left:10px}}
"""
page = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0a0610">
{robots}<script src="../assets/theme.js"></script>
<title>{e(D["title"])} | Market Moods Research</title>
<meta name="description" content="Well-known investors in their own exact words on {NT} questions: where they say the same thing and where they split. Independent research; not investment advice.">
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
  <p class="herotext">{e(D["intro"])}</p>
  <p class="herotext caveat">{e(D["caveat"])}</p>
  <div class="buy"><a class="btn solid" href="#questions">Jump to the questions <span aria-hidden="true">&darr;</span></a><a class="btn" href="#who">Who these people are <span aria-hidden="true">&darr;</span></a><a class="btn" href="#method">How this was made <span aria-hidden="true">&darr;</span></a></div>
</section>

<section>
  <div class="tiles">
    <div class="tile k" style="--c:var(--c-right)"><b>{NT}</b><span>questions: {NA} where they line up, {NT - NA} where they differ</span></div>
    <div class="tile k" style="--c:var(--c-ride)"><b>{NP}</b><span>people, each linked to our study of their writing</span></div>
    <div class="tile k" style="--c:var(--c-cut)"><b>{NQ}</b><span>quotations, each checked word for word</span></div>
  </div>
</section>

<nav id="questions" aria-label="Jump to a question">
<p class="jl">Where they line up</p><div class="jump">{jump["agree"]}</div>
<p class="jl">Where they differ</p><div class="jump">{jump["differ"]}</div>
</nav>

{secs["agree"]}{secs["differ"]}
<section class="card" id="who">
  <p class="eyebrow">Who's who</p>
  <h2 class="booktitle">The people quoted here</h2>
  <ul class="why" style="margin-top:12px">{whos}</ul>
</section>

<section class="card" id="method">
  <p class="eyebrow">How this was made</p>
  <ul class="why" style="margin-top:12px">{meth}</ul>
</section>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by any of the people quoted here ({e(names)}) or their firms. Quotations are brief excerpts for commentary; the writings remain the property of their authors and publishers.</footer>
</body>
</html>
'''
out = os.path.join(root, "research", D["slug"] + ("-draft" if DRAFT else "") + ".html")
open(out, "w").write(page); print("wrote", os.path.basename(out), round(len(page) / 1024), "KB", "DRAFT" if DRAFT else "LIVE", f"{NT} questions, {NP} people, {NQ} quotations")
