#!/usr/bin/env python3
"""Counts each theme across the letters and checks every quotation against the letter texts.
Needs the local corpus (never published): BUFFETT_CORPUS=~/marketmoods-buffett/study2  (corpus/*.txt + meta.json).
Writes data.json, which build.py turns into the page. Counts are a keyword screen: approximate by design."""
import json, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
src = os.path.expanduser(os.environ.get("BUFFETT_CORPUS", "~/marketmoods-buffett/study2"))
meta = json.load(open(os.path.join(src, "meta.json")))
spec = json.load(open(os.path.join(here, "themes.json")))
def norm(s): return re.sub(r"\s+", " ", s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"'))
order = sorted(meta, key=lambda m: (int(m.get("dated", "0")[:6] or 0) if m["kind"] == "partnership" else (m["year"] + 1) * 100 + 3, m["id"]))
txt = {m["id"]: norm(open(os.path.join(src, "corpus", m["id"] + ".txt")).read()) for m in meta}
ERAS = [("Partnership", "1957–69", lambda m: m["kind"] == "partnership"), ("1970s", "1970–79", lambda m: m["kind"] != "partnership" and m["year"] < 1980),
        ("1980s", "", lambda m: m["kind"] != "partnership" and 1980 <= m["year"] < 1990), ("1990s", "", lambda m: 1990 <= m["year"] < 2000),
        ("2000s", "", lambda m: 2000 <= m["year"] < 2010), ("2010s", "", lambda m: 2010 <= m["year"] < 2020), ("2020s", "2020–24", lambda m: m["kind"] != "partnership" and m["year"] >= 2020)]
errs, themes = [], []
for t in spec["themes"]:
    rx = re.compile(t["rx"], re.I)
    hits = [len(rx.findall(txt[m["id"]])) for m in order]
    for q in t["quotes"]:
        if q["letter"] not in txt: errs.append(f"{t['id']}: unknown letter {q['letter']}"); continue
        if norm(q["text"]) not in txt[q["letter"]]: errs.append(f"{t['id']}: not found in {q['letter']}: {q['text'][:70]}")
    era = [[sum(1 for m, h in zip(order, hits) if f(m) and h), sum(1 for m in order if f(m))] for _, _, f in ERAS]
    themes.append(dict(id=t["id"], family=t["family"], label=t["label"], say=t["say"], quotes=t["quotes"], n=sum(1 for h in hits if h), mentions=sum(hits),
                       bits="".join("1" if h else "0" for h in hits), era=era))
if errs: print("\n".join(errs)); sys.exit(1)
themes.sort(key=lambda t: -t["n"])
out = dict(families=spec["families"], eras=[dict(label=a, span=b) for a, b, _ in ERAS],
           letters=[dict(id=m["id"], year=m["year"], kind=m["kind"]) for m in order],
           totals=dict(letters=len(meta), partnership=sum(1 for m in meta if m["kind"] == "partnership"), words=sum(m["words"] for m in meta), first=min(m["year"] for m in meta), last=max(m["year"] for m in meta)),
           themes=themes)
json.dump(out, open(os.path.join(here, "data.json"), "w"), ensure_ascii=False, indent=0)
for t in themes: print(f"{t['n']:3} {t['id']:12} " + " ".join(f"{a}/{b}" for a, b in t["era"]))
print("quotes checked:", sum(len(t["quotes"]) for t in themes))
