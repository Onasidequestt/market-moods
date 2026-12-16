#!/usr/bin/env python3
"""Usage: python3 -I publish.py <slug> [<slug> ...]   (run from anywhere)
Builds each study with --live and adds its card to the Research hub registry, then rebuilds the hub. Does not commit or push."""
import json, os, subprocess, sys, datetime
kit = os.path.dirname(os.path.abspath(__file__)); root = os.path.abspath(os.path.join(kit, "..", "..", ".."))
reg_p = os.path.join(root, "research-src", "hub", "registry.json"); reg = json.load(open(reg_p))
for slug in sys.argv[1:]:
    sd = os.path.join(kit, "..", slug); S = json.load(open(os.path.join(sd, "study.json"))); H = S["hub"]
    subprocess.run([sys.executable, "-I", os.path.join(kit, "build.py"), sd, "--live"], check=True)
    item = dict(id=slug, section=H.get("section", "letters"), kind=H.get("kind", "Visual guide"), status="live", href=slug + ".html", title=H["title"], subtitle=H["subtitle"], summary=H["summary"], facts=H["facts"], updated=datetime.date.today().isoformat())
    reg["items"] = [i for i in reg["items"] if i["id"] != slug] + [item]
json.dump(reg, open(reg_p, "w"), ensure_ascii=False, indent=2); open(reg_p, "a").write("\n")
subprocess.run(["node", os.path.join(root, "research-src", "hub", "build.mjs")], check=True)
