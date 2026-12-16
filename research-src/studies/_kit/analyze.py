#!/usr/bin/env python3
"""Usage: python3 -I analyze.py <study-dir>
Counts each theme across a writer's documents and checks every quotation against the texts.
Reads <study-dir>/study.json and themes.json, and the local corpus named by study.json "corpus"
(a folder with corpus/<ID>.txt + meta.json; never published). Writes <study-dir>/data.json.
Counts are a keyword screen: a document counts for an idea when its words appear at least `min` times."""
import json, os, re, sys
sd = os.path.abspath(sys.argv[1]); S = json.load(open(os.path.join(sd, "study.json"))); spec = json.load(open(os.path.join(sd, "themes.json")))
src = os.path.expanduser(S["corpus"]); MIN = S.get("min", 2); SKIP = set(S.get("skip", []))
meta = sorted([m for m in json.load(open(os.path.join(src, "meta.json"))) if m["id"] not in SKIP], key=lambda m: (m["date"], m["id"]))
def norm(s):
    for a, b in {"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "}.items(): s = s.replace(a, b)
    return re.sub(r"\s+", " ", s)
txt = {m["id"]: norm(open(os.path.join(src, "corpus", m["id"] + ".txt"), encoding="utf-8").read()) for m in meta}
ERAS = S["eras"]; errs, themes = [], []
for m in meta:
    if not any(a <= m["year"] < b for _, a, b in ERAS): errs.append(f"{m['id']}: year {m['year']} is in no era")
ids = set()
for t in spec["themes"]:
    if t["id"] in ids: errs.append(f"duplicate theme id {t['id']}")
    ids.add(t["id"])
    rx = re.compile(t["rx"], re.I); hits = [len(rx.findall(txt[m["id"]])) for m in meta]
    if not t["quotes"]: errs.append(f"{t['id']}: needs at least one quotation")
    for q in t["quotes"]:
        if q["letter"] not in txt: errs.append(f"{t['id']}: unknown document {q['letter']}"); continue
        if norm(q["text"]) not in txt[q["letter"]]: errs.append(f"{t['id']}: not found in {q['letter']}: {q['text'][:70]}")
        if len(q["text"]) > 330: errs.append(f"{t['id']}: quotation over 330 characters: {q['text'][:50]}")
        q["text"] = norm(q["text"]).strip()
    era = [[sum(1 for m, h in zip(meta, hits) if a <= m["year"] < b and h >= MIN), sum(1 for m in meta if a <= m["year"] < b)] for _, a, b in ERAS]
    themes.append(dict(id=t["id"], family=t["family"], label=t["label"], say=t["say"], quotes=t["quotes"], n=sum(1 for h in hits if h >= MIN), mentions=sum(hits), bits="".join("1" if h >= MIN else "0" for h in hits), era=era))
fam = {f["id"] for f in spec["families"]}
for t in themes:
    if t["family"] not in fam: errs.append(f"{t['id']}: unknown family {t['family']}")
if errs: print("\n".join(errs)); sys.exit(1)
themes.sort(key=lambda t: -t["n"]); years = {}
for m in meta: years.setdefault(m["year"], []).append(dict(id=m["id"], title=m["title"], date=m["date"], words=m["words"], src=m.get("src", "")))
out = dict(families=spec["families"], eras=[dict(label=a) for a, _, _ in ERAS], min=MIN, letters=[dict(id=m["id"], year=m["year"], title=m["title"]) for m in meta],
           years=[dict(year=y, memos=years.get(y, [])) for y in range(min(years), max(years) + 1)],
           totals=dict(letters=len(meta), words=sum(m["words"] for m in meta), first=min(m["year"] for m in meta), last=max(m["year"] for m in meta)), themes=themes)
json.dump(out, open(os.path.join(sd, "data.json"), "w"), ensure_ascii=False, indent=0)
for t in themes: print(f"{t['n']:3} {t['id']:14} " + " ".join(f"{a}/{b}" for a, b in t["era"]))
print("documents:", len(meta), "words:", out["totals"]["words"], "quotes checked:", sum(len(t["quotes"]) for t in themes))
