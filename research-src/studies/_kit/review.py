#!/usr/bin/env python3
"""Usage: python3 -I review.py <slug>   Prints a study's ideas and page text for a human read-through."""
import json, os, sys
sd = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", sys.argv[1]); d = json.load(open(os.path.join(sd, "data.json"))); s = json.load(open(os.path.join(sd, "study.json")))
print(d["totals"], "min", d["min"])
for t in d["themes"]: print(t["n"], t["id"], "|", t["label"], "|", t["family"], "|", t["say"][:110], "|", t["quotes"][0]["text"][:110])
for k in ["title", "byline", "doc", "cite", "hero", "thesis", "lede", "tiles", "years", "grid_note", "vs", "rules", "people", "adds", "source", "method", "affiliation", "owner", "hub"]: print("\n" + k, ":", json.dumps(s.get(k), ensure_ascii=False)[:1300])

import re
src = os.path.expanduser(s["corpus"]); print("\nQuotations near the start of a document (check they are not an epigraph by someone else):")
for t in d["themes"]:
    for q in t["quotes"]:
        x = re.sub(r"\s+", " ", open(os.path.join(src, "corpus", q["letter"] + ".txt"), encoding="utf-8").read().replace("’", "'").replace("“", '"').replace("”", '"').replace("–", "-").replace("—", "-"))
        i = x.find(q["text"][:40])
        if 0 <= i < 450: print(" ", t["id"], q["letter"], i, "|", x[max(0, i - 80):i + 130])
