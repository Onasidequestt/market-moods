#!/usr/bin/env python3
"""Re-checks actions.json: opens every source link and looks for the quote or quotes stored beside it ("q").

    python3 research-src/tariffs/check_actions.py

Prints one line per source: FOUND, MISSING (the page loaded but the words are gone: read it, the action may have
changed), or FAILED (the site refused or timed out: open it in a browser, or set TARIFFS_SCRAPER, see get()). Federal Register documents are read
through the Register's own text API; PDFs need `pdftotext` (poppler). This only proves the old words are still
there. It cannot find new actions: for those, follow the steps in README.md. Not run by the workflow.
"""
import html, json, os, re, subprocess, sys, tempfile, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

def get(u, direct=False):
    """Some sites (congress.gov, canada.ca, usda.gov, stlouisfed.org) refuse plain scripts. If TARIFFS_SCRAPER names a
    Firecrawl server (for example http://localhost:3002), a refused page is read through it."""
    try: return get_direct(u)
    except Exception:
        if direct or not os.environ.get("TARIFFS_SCRAPER") or "federalregister.gov" in u: raise
    body = json.dumps({"url": u, "formats": ["markdown"]}).encode()
    req = urllib.request.Request(os.environ["TARIFFS_SCRAPER"].rstrip("/") + "/v1/scrape", data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as r: return (json.loads(r.read()).get("data") or {}).get("markdown", "").encode()

def get_direct(u):
    req = urllib.request.Request(u, headers={"User-Agent": UA, "Accept": "text/html,application/pdf,*/*"})
    for i in range(4):      # the Federal Register answers 429 when asked too fast: wait and ask again
        try:
            with urllib.request.urlopen(req, timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or i == 3: raise
            time.sleep(30 * (i + 1))

def squash(t): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", t))).replace("’", "'").replace("‘", "'")

def text_of(u):
    m = re.search(r"federalregister\.gov/(?:documents/\d+/\d+/\d+|d)/([\d-]+)", u)
    if m:
        d = json.loads(get("https://www.federalregister.gov/api/v1/documents/%s.json" % m.group(1)))
        return squash(d["title"] + " " + get(d["raw_text_url"]).decode("utf8", "replace"))
    b = get(u)
    if b[:4] != b"%PDF": return squash(b.decode("utf8", "replace"))
    with tempfile.TemporaryDirectory() as tmp:
        p = os.path.join(tmp, "a.pdf"); open(p, "wb").write(b)
        return squash(subprocess.run(["pdftotext", "-layout", p, "-"], capture_output=True, check=True).stdout.decode("utf8", "replace"))

def main():
    A = json.load(open(os.path.join(HERE, "actions.json"))); bad = 0
    items = A["actions"] + A["abroad"] + [{"id": "estimate " + e["date"], "sources": [e]} for e in A["estimates"]]
    for it in items:
        for s in it["sources"]:
            try:
                t = text_of(s["url"]); qs = s.get("q") or []; qs = [squash(q) for q in ([qs] if isinstance(qs, str) else qs)]
                gone = [q for q in qs if q not in t]
                res = "MISSING: " + " / ".join(gone) if gone else "FOUND" if qs else "LOADED (no quote stored)"
            except Exception as e: res = "FAILED " + repr(e)[:70]
            bad += not res.startswith("FOUND"); print("%-9s %-18s %s" % (res.split()[0], it["id"], s["url"])); time.sleep(0.4)
            if not res.startswith("FOUND"): print("          ", res)
    print("checked %s; list dated %s; %d need a look" % (time.strftime("%Y-%m-%d"), A["checked"], bad)); sys.exit(1 if bad else 0)

if __name__ == "__main__": main()
