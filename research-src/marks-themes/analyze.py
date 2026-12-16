#!/usr/bin/env python3
"""Counts each theme across Howard Marks's memos and checks every quotation against the memo texts.
Needs the local corpus (never published): MARKS_CORPUS=~/marketmoods-marks  (corpus/*.txt + meta.json).
Writes data.json, which build.py turns into the page. Counts are a keyword screen: approximate by design.
A memo counts for an idea when the idea's words appear at least MIN times in it."""
import json, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.expanduser(os.environ.get("MARKS_CORPUS", "~/marketmoods-marks"))
SKIP = {"M20251012"}  # "The Best of...": a compilation of excerpts from earlier memos
MIN = 2
meta = sorted([m for m in json.load(open(os.path.join(src, "meta.json"))) if m["id"] not in SKIP], key=lambda m: m["id"])
spec = json.load(open(os.path.join(here, "themes.json")))
def norm(s): return re.sub(r"\s+", " ", s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"'))
txt = {m["id"]: norm(open(os.path.join(src, "corpus", m["id"] + ".txt")).read()) for m in meta}
ERAS = [("1990s", 1990, 2000), ("2000–04", 2000, 2005), ("2005–09", 2005, 2010), ("2010–14", 2010, 2015), ("2015–19", 2015, 2020), ("2020–26", 2020, 2030)]
errs, themes = [], []
for t in spec["themes"]:
    rx = re.compile(t["rx"], re.I)
    hits = [len(rx.findall(txt[m["id"]])) for m in meta]
    for q in t["quotes"]:
        if q["letter"] not in txt: errs.append(f"{t['id']}: unknown memo {q['letter']}"); continue
        if norm(q["text"]) not in txt[q["letter"]]: errs.append(f"{t['id']}: not found in {q['letter']}: {q['text'][:70]}")
    era = [[sum(1 for m, h in zip(meta, hits) if a <= m["year"] < b and h >= MIN), sum(1 for m in meta if a <= m["year"] < b)] for _, a, b in ERAS]
    themes.append(dict(id=t["id"], family=t["family"], label=t["label"], say=t["say"], quotes=t["quotes"], n=sum(1 for h in hits if h >= MIN), mentions=sum(hits),
                       bits="".join("1" if h >= MIN else "0" for h in hits), era=era))
if errs: print("\n".join(errs)); sys.exit(1)
themes.sort(key=lambda t: -t["n"])
years = {}
for m in meta: years.setdefault(m["year"], []).append(dict(id=m["id"], title=m["title"], date=m["date"], words=m["words"], src=m["src"]))
out = dict(families=spec["families"], eras=[dict(label=a) for a, _, _ in ERAS], min=MIN,
           letters=[dict(id=m["id"], year=m["year"], title=m["title"]) for m in meta],
           years=[dict(year=y, memos=years.get(y, [])) for y in range(min(years), max(years) + 1)],
           totals=dict(letters=len(meta), words=sum(m["words"] for m in meta), first=min(m["year"] for m in meta), last=max(m["year"] for m in meta)),
           themes=themes)
json.dump(out, open(os.path.join(here, "data.json"), "w"), ensure_ascii=False, indent=0)
for t in themes: print(f"{t['n']:3} {t['id']:12} " + " ".join(f"{a}/{b}" for a, b in t["era"]))
print("quotes checked:", sum(len(t["quotes"]) for t in themes))
