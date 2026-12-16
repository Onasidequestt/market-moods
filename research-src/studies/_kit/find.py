#!/usr/bin/env python3
"""Usage: python3 -I find.py <corpus-folder> <patterns-file> [max-per-pattern]
Prints exact sentences from the corpus matching each regex (one per line in the patterns file), with document ids.
Copy quotations from this output, never from memory."""
import json, re, sys, os
src = os.path.expanduser(sys.argv[1]); meta = sorted(json.load(open(os.path.join(src, "meta.json"))), key=lambda m: m["id"])
def norm(s):
    for a, b in {"’": "'", "‘": "'", "“": '"', "”": '"', "–": "-", "—": "-", " ": " "}.items(): s = s.replace(a, b)
    return re.sub(r"\s+", " ", s)
txt = {m["id"]: norm(open(os.path.join(src, "corpus", m["id"] + ".txt"), encoding="utf-8").read()) for m in meta}
N = int(sys.argv[3]) if len(sys.argv) > 3 else 3
for line in open(sys.argv[2]):
    p = line.strip()
    if not p: continue
    rx = re.compile(p, re.I); out = []; docs = 0; cnt = 0
    for m in meta:
        t = txt[m["id"]]; k = 0
        for mm in rx.finditer(t):
            cnt += 1; k += 1
            a = max(t.rfind(". ", 0, mm.start()), t.rfind("? ", 0, mm.start()), t.rfind("! ", 0, mm.start())) + 2
            b = min([x for x in (t.find(". ", mm.end()), t.find("? ", mm.end()), t.find("! ", mm.end())) if x > 0] or [len(t)]) + 1
            s = t[a:b]
            if 25 < len(s) < 300 and len(out) < N and not any(o[1] == s for o in out): out.append((m["id"], s))
        docs += 1 if k else 0
    print(f"## {p}  [{cnt} hits in {docs} of {len(meta)} documents]")
    for i, s in out: print(f"  {i}| {s}")
