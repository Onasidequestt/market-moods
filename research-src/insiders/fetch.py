#!/usr/bin/env python3
"""Writes data/insiders.json and data/insiders/<TICKER>.json for research/insiders.html.

What it counts: open-market purchases (Form 4 transaction code P) and open-market sales (code S) of common stock by
the insiders of S&P 500 companies (data/companies.json): officers, directors and owners of more than 10%. Grants,
option exercises, gifts, tax withholding and every other code are left out.

Sources (all public, no key; the SEC asks automated readers to name themselves, SEC_UA overrides the default):
  1. SEC Insider Transactions Data Sets, one zip per calendar quarter of filings:
       https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets   (list of zips)
       https://www.sec.gov/files/.../insider-transactions-data-sets/<YYYY>q<N>_form345.zip
     Tables used: SUBMISSION, REPORTINGOWNER, NONDERIV_TRANS, FOOTNOTES. Posted a few days after each quarter ends.
  2. For filings made after the newest quarter in (1): EDGAR daily form indexes
       https://www.sec.gov/Archives/edgar/daily-index/<YYYY>/QTR<N>/form.<YYYYMMDD>.idx
     and each Form 4 filing itself, https://www.sec.gov/Archives/edgar/data/<CIK>/<accession>.txt (its XML part).
  3. Ticker to SEC company number (CIK): https://www.sec.gov/files/company_tickers.json

Rules:
  - One filing can list several reporting owners (a fund and the people who control it file together). Such a filing
    counts once, under its first listed owner. Several rows of one code in one filing are added into one trade.
  - An amended filing (4/A) replaces the earlier filings by the same owner at the same company for the same
    period of report, code by code.
  - A sale is marked "planned" when the filing ticks the Rule 10b5-1 box, or a footnote on that row (or the filing's
    remarks) mentions 10b5-1.
  - Months older than the 13-month trade window are frozen in the JSON and never recomputed. Quarters are read again
    only while they fall inside the window. EDGAR days already read are remembered; a run reads at most BUDGET seconds
    of new days and leaves the rest to the next run.

A block that fails keeps its last published numbers and the reason goes to stderr. usage: fetch.py [--selfcheck]
"""
import csv, io, json, os, re, sys, threading, time, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone

csv.field_size_limit(10 ** 8)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "insiders.json")
CO_DIR = os.path.join(ROOT, "data", "insiders")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("INS_CACHE") or os.path.expanduser("~/marketmoods-insiders/cache")
USE_CACHE = os.path.isdir(CACHE)
LIST = "https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets"
TICKERS = "https://www.sec.gov/files/company_tickers.json"
DAILY = "https://www.sec.gov/Archives/edgar/daily-index/{y}/QTR{q}/"
START = "2022q1"         # first quarter of the monthly history
WINDOW = 365             # days of trades kept company by company
CLUSTER_DAYS, CLUSTER_MIN = 90, 3
BUDGET = float(os.environ.get("INS_BUDGET") or 1200)
MON = {m: i + 1 for i, m in enumerate("JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split())}
PLAN = re.compile(r"10b5-?1|10b-5-?1|10b5\s*-\s*1", re.I)

def log(*a): print(*a, file=sys.stderr, flush=True)

_last, _lock = [0.0], threading.Lock()
def _slot():
    """Hands out request start times at least 0.34 s apart across all threads: about 3 a second in all."""
    with _lock:
        t = max(time.time(), _last[0] + 0.34); _last[0] = t
    if t > time.time(): time.sleep(t - time.time())

def get(url, cache=True, tries=3):
    """SEC fetch at no more than about 3 a second, cached on disk when the cache folder exists."""
    path = os.path.join(CACHE, re.sub(r"[^A-Za-z0-9._-]", "_", url.split("://")[1])[-180:]) if USE_CACHE else None
    if cache and path and os.path.exists(path): return open(path, "rb").read()
    err = None
    for i in range(tries):
        _slot()
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": SEC_UA, "Accept-Encoding": "identity"}), timeout=90) as r: b = r.read()
            if path and cache:
                with open(path, "wb") as f: f.write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            err = e; time.sleep(3 + 5 * i)
        except Exception as e: err = e; time.sleep(3 + 5 * i)
    raise err

# ---------- arithmetic (tested by --selfcheck) ----------
NOT_COMMON = re.compile(r"\b(preferred|pref|preference|depositary|ads|adr|warrants?|units?|notes?|rights?|options?|rsus?|psus?|dsus?|debentures?|bonds?|"
                        r"phantom|swaps?|ltips?|restricted stock units?|performance (stock|share) units?|deferred stock units?|convertible|exchangeable|"
                        r"partnership|op units|membership interests?|limited partner)\b", re.I)
TITLES = {}   # title -> [accepted, count], for the log
def is_common(title):
    """Every non-derivative title counts as common stock unless it names something else (whole words)."""
    t = (title or "").strip(); ok = bool(t) and not NOT_COMMON.search(t)
    x = TITLES.setdefault(t, [ok, 0]); x[1] += 1
    return ok

# a purchase the filing says was automatic or part of pay, not a choice to buy: left out
AUTO = re.compile(r"dividend reinvest|reinvest(ment|ed)? (of )?(the )?(cash )?dividends|reinvestment plan|\bdrip\b|dividend equivalent|employee stock purchase|\bespp\b|"
                  r"in lieu of (a |the |his |her |their )?(cash|director|board|annual|quarterly|retainer|fees|compensation)|in place of (a |the )?cash|"
                  r"(retainer|director'?s?|board|meeting) fees|deferred compensation plan|401\(?k\)?|payroll deduction", re.I)
ENTITY = re.compile(r"\b(inc|incorporated|corp|corporation|llc|l\.l\.c|lp|l\.p|llp|ltd|limited|trust|trustees?|co|company|holdings?|fund|funds|partners|partnership|"
                    r"foundation|capital|management|investments?|group|associates|ventures|advisors|advisers|ab|ag|sa|nv|plc|gmbh|se|bank|insurance|estate)\b\.?", re.I)
RANGE = re.compile(r"\$\s?([\d,]+(?:\.\d+)?)\s*(?:to|-|–|and)\s*\$\s?([\d,]+(?:\.\d+)?)", re.I)
# a purchase that is a move of shares the person already controlled, not a purchase: left out
NOT_BUY = re.compile(r"substitut|acquired from (an? |the |his |her |their |certain )?(irrevocable |grantor |family |revocable )?trusts?|in exchange for|"
                     r"transfer(red|s)? (of shares )?(between|from|to) .{0,60}(account|trust)|distribution from|distributed (by|from)|"
                     r"sold (the reported securities|the shares|such shares) to (the |his |her |a |an )?.{0,40}trust|purchased from the reporting person", re.I)
# a sale executed in the market (several trades at a weighted average price) is a real sale even when a trust is named
MARKET = re.compile(r"weighted[- ]average|multiple (trades|transactions)|prices? rang", re.I)
# a footnote that describes holdings built up before, not these shares: not a reason to drop the row
HOLD = re.compile(r"holdings include|balances? reflects?|reported holdings|since the (reporting person'?s?|date of the reporting person'?s?) (last|most recent)|"
                  r"amount of securities beneficially owned|beneficially owned following|total (also )?includes|includes \d[\d,]* shares", re.I)
def auto_reason(text):
    """'auto' or 'move' when a sentence of the footnote says THESE shares were acquired automatically or moved in; else ''."""
    for sent in (p for full in re.split(r"(?<=\.)\s+", text or "") if not HOLD.search(full) for p in re.split(r"(?<=;)\s+", full)):
        if NOT_BUY.search(sent): return "move"
        if AUTO.search(sent): return "auto"
    return ""
STATS = {"auto": 0, "move": 0, "moveS": 0, "pair": 0, "est": 0, "nopx": 0}
SALE_MOVES = []

def short(t, n=60):
    t = re.sub(r"\s+", " ", t or "").strip()
    return t if len(t) <= n else t[:n].rsplit(" ", 1)[0].rstrip(",;:") + "…"

def remark_title(r):
    """A job title from the remarks: no "Officer title:" lead-in, first sentence only, no "of <company>" or
       "a subsidiary" tail, and never cut inside a word; too long and it becomes plain "Officer"."""
    t = re.sub(r"^\s*(officer )?title\s*:\s*", "", re.sub(r"\s+", " ", r or "").strip(), flags=re.I)
    t = re.split(r"\.(\s|$)", t)[0]
    t = re.sub(r",?\s+(of|at)\s+(the\s+)?[A-Z].*$", "", t)
    t = re.sub(r",?\s*(and\s+)?(a|an|its)\s+(wholly[- ]owned\s+)?subsidiar.*$", "", t, flags=re.I).strip(" ,;:-")
    if len(t) > 60:
        cut = max(t.rfind(",", 0, 60), t.rfind(" and ", 0, 60))
        t = t[:cut].strip(" ,;:-") if cut > 15 else ""
    t = re.sub(r"\s+(and|of|the|for|&|,)$", "", t)
    return t or "Officer"

def role(rel, title, remarks=""):
    """Plain label from the relationship flags. A title of "See Remarks" takes the remarks text."""
    rel = rel or ""; out = []
    if "Officer" in rel or title:
        t = (title or "").strip()
        if re.search(r"remark", t, re.I) and (remarks or "").strip(): t = remark_title(remarks)
        out.append(t if t and len(t) <= 61 and not re.search(r"remark|see |footnote|n/a", t, re.I) else "Officer")
    if "Director" in rel: out.append("Director")
    if "TenPercentOwner" in rel: out.append("10% owner")
    if not out and "Other" in rel: out.append("Other insider")
    return ", ".join(out[:2]) or "Insider"

def merge_filing(f):
    """f = {acc, filed, type, cik, period, aff, remarks, owners:[(cik,name,rel,title)], rows:[(sectitle, date, code, shares, price, ad, fnids)], fn:{id:text}}
       -> list of trades, one per code (P or S) in this filing."""
    if not f["owners"]: return []
    # who a joint filing is shown under: an entity (company, fund, trust) if one is named, since it is what bought or
    # sold; else an officer or director; ties go to the lowest SEC number, so a group that files often keeps one name
    num = lambda o: int(o[0]) if o[0].isdigit() else 1e12
    ents = [o for o in f["owners"] if ENTITY.search(o[1] or "")]
    pick = min(ents, key=num) if ents else min(f["owners"], key=lambda o: (0 if re.search("Officer|Director", o[2] or "") else 1, num(o)))
    oc, on, orel, otit = pick
    others = [o[1] for o in f["owners"] if o is not pick]
    od = int(any(re.search("Officer|Director", o[2] or "") for o in f["owners"]))
    if not re.search("Officer|Director", orel or "") and od:   # an entity shown for an officer or director: give their role
        d = next(o for o in f["owners"] if re.search("Officer|Director", o[2] or "")); orel, otit = d[2] + "," + (orel or ""), d[3]
    by = {}
    # a footnote may sit on only one row of a filing: when any footnote in the filing calls purchases automatic or a
    # move of shares, a purchase row with no footnote of its own is treated the same way
    filing_reason = next((r for r in (auto_reason(x) for x in f["fn"].values()) if r), "")
    move_reason = next((r for r in (auto_reason(x) for x in f["fn"].values()) if r == "move"), "")
    # a purchase and a sale of the same shares on the same day at the same price in one filing is a move between the
    # person's own accounts (for example a sale to their own trust): both rows are left out
    ps = {}
    for row in f["rows"]:
        if row[2] in ("P", "S"): ps.setdefault((row[1], str(row[3]).strip(), str(row[4]).strip()), set()).add(row[2])
    pair = {k for k, v in ps.items() if v == {"P", "S"}}
    for row in f["rows"]:
        sect, d, code, sh, px, ad, fns = row[:7]; di = row[7] if len(row) > 7 else ""; nat = row[8] if len(row) > 8 else ""; aft = row[9] if len(row) > 9 else ""
        if code not in ("P", "S") or not d or not is_common(sect): continue
        if (code == "P" and ad != "A") or (code == "S" and ad != "D"): continue
        notes = " ".join(f["fn"].get(x, "") for x in fns)
        if (d, str(sh).strip(), str(px).strip()) in pair: STATS["pair"] += 1; continue
        if code == "P":
            why = auto_reason(notes) if fns else filing_reason
            if why: STATS[why] += 1; continue
        else:   # a sale the footnote describes as a move to the person's own trust or account is no sale either
            why = (auto_reason(notes) if fns else move_reason)
            if why == "move" and MARKET.search(notes): why = ""   # sold in the market, whatever trust it came from
            if why == "move": STATS["moveS"] += 1; SALE_MOVES.append((f["cik"], d, f["owners"][0][1], sh, px, f["acc"], (notes or "(filing-level)")[:400])); continue
        try: sh = float(sh or 0); px = float(px or 0)
        except ValueError: continue
        if sh <= 0: continue
        t = by.setdefault(code, {"sh": 0.0, "v": 0.0, "d0": d, "d1": d, "pl": 0, "nopx": 0, "est": 0, "ind": 0, "nat": "", "after": None, "ad": ""})
        try:
            if aft not in (None, "") and d >= t["ad"]: t["after"] = round(float(aft)); t["ad"] = d   # shares owned after the last row
        except ValueError: pass
        if (di or "").upper().startswith("I"): t["ind"] = 1; t["nat"] = (t["nat"] + " " + (nat or "") + " " + notes)[:600]
        if px <= 0:   # no price: the footnote's price range gives an estimate (its midpoint), else the dollars are unknown
            m = RANGE.search(notes)
            if m:
                lo, hi = (float(x.replace(",", "")) for x in m.groups())
                if 0 < lo <= hi <= 3 * lo: px = (lo + hi) / 2; t["est"] = 1; STATS["est"] += 1
        t["sh"] += sh
        if px > 0: t["v"] += sh * px
        else: t["nopx"] = 1; STATS["nopx"] += 1
        t["d0"] = min(t["d0"], d); t["d1"] = max(t["d1"], d)
        if f["aff"] or PLAN.search(f.get("remarks") or "") or PLAN.search(notes): t["pl"] = 1
    out = []
    for code, t in by.items():
        out.append({"cik": f["cik"], "acc": f["acc"], "f": f["filed"], "am": f["type"] == "4/A", "per": f["period"], "o": oc, "nm": on, "ti": role(orel, otit, f.get("remarks")),
                    "c": code, "d": t["d1"], "d0": t["d0"], "sh": round(t["sh"]), "v": 0 if t["nopx"] else round(t["v"]), "pl": t["pl"], "nopx": t["nopx"], "est": t["est"],
                    "jt": len(f["owners"]), "jw": "; ".join(others[:3]), "od": od, "os": sorted(o[0] for o in f["owners"]),
                    "ent": int(bool(ents) or any("TenPercentOwner" in (o[2] or "") for o in f["owners"])), "ind": t["ind"], "nat": t["nat"].strip(),
                    "names": [o[1] for o in f["owners"]], "also": "", "after": t["after"]})
    return out

def drop_amended(trades):
    """A 4/A replaces the earlier P (or S) trades by the same owner, company and period of report."""
    newest = {}
    for t in trades:
        if t["am"]:
            k = (t["cik"], t["o"], t["per"], t["c"]); newest[k] = max(newest.get(k, ""), t["f"])
    return [t for t in trades if t["am"] or (t["cik"], t["o"], t["per"], t["c"]) not in newest or t["f"] > newest[(t["cik"], t["o"], t["per"], t["c"])]]

def dedupe(trades):
    """The same filing read twice (bulk and EDGAR) counts once; for an amended period keep only the newest 4/A."""
    seen, out = set(), []
    for t in sorted(trades, key=lambda t: (t["f"], t["acc"])):
        k = (t["acc"], t["c"])
        if k in seen: continue
        seen.add(k); out.append(t)
    am = {}
    for t in out:
        if t["am"]: k = (t["cik"], t["o"], t["per"], t["c"]); am[k] = max(am.get(k, ""), t["acc"] + t["f"])
    out = [t for t in out if not t["am"] or am[(t["cik"], t["o"], t["per"], t["c"])] == t["acc"] + t["f"]]
    out = drop_amended(out)
    # one trade sent in as separate filings by each joint owner: same company, code, dates, shares and dollars, and
    # the filings name at least one owner in common (different people with identical trades stay separate)
    seen, keep = {}, []
    for t in out:
        k = (t["cik"], t["c"], t["d0"], t["d"], t["sh"], t["v"])
        hit = next((u for u in seen.get(k, []) if same_trade(u, t)), None)
        if hit:
            MERGES.append({"d0": t["d0"], "d": t["d"], "cik": t["cik"], "c": t["c"], "sh": t["sh"], "v": t["v"], "a": hit["nm"], "aacc": hit["acc"], "aafter": hit.get("after"),
                           "aent": int(bool(ENTITY.search(hit["nm"] or ""))), "b": t["nm"], "bacc": t["acc"], "bafter": t.get("after"), "bent": int(bool(ENTITY.search(t["nm"] or "")))})
            nm = t["nm"]
            if ENTITY.search(nm or "") and not ENTITY.search(hit["nm"] or ""):   # the entity is shown; the person moves to "also"
                nm, hit["nm"], hit["o"], hit["ti"] = hit["nm"], t["nm"], t["o"], t["ti"] if not hit.get("od") else hit["ti"]
            if nm != hit["nm"] and nm not in hit["also"].split("; "): hit["also"] = "; ".join(x for x in (hit["also"], nm) if x)
            continue
        seen.setdefault(k, []).append(t); keep.append(t)
    return keep

MERGES = []
def _words(names):
    stop = {"trust", "family", "dated", "with", "the", "and", "for", "jr", "sr", "iii", "llc", "inc", "ltd", "corp", "group", "fund", "living", "revocable", "irrevocable"}
    return {w for n in names for w in re.findall(r"[a-z]{3,}", (n or "").lower()) if not ENTITY.fullmatch(w) and w not in stop}
_HOLDER = re.compile(r"\b((?:[A-Z][\w&.'-]*\s+){1,5}(?:LLC|L\.L\.C\.|LP|L\.P\.|Inc\.?|Ltd\.?|Trust|Fund))\b")
def _holders(nat):
    """Named holder entities in an ownership note, e.g. "Lightning Power Holdings, LLC" -> "lightning power holdings llc"."""
    return {re.sub(r"[^a-z ]", "", m.lower()).strip() for m in _HOLDER.findall((nat or "").replace(", LLC", " LLC").replace(", L.P.", " LP").replace(", Inc", " Inc"))} - {"llc", "lp", "inc", "trust", "fund"}
def same_trade(a, b):
    """Two filings with the same company, code, dates, shares and dollars are one trade when they name a common owner,
       or one of them holds the shares indirectly, or a filer is an entity or 10% owner, or they came from the same
       filing agent (accession prefix), or one filing's ownership note names the other filer."""
    xa, xb = a.get("after"), b.get("after")
    if xa is not None and xb is not None and xa != xb:
        # different holdings after the trade: different sellers, unless both notes name the same holder of the shares
        # (a fund and its manager, where the manager also counts other holdings in its total)
        return bool(_holders(a.get("nat")) & _holders(b.get("nat")))
    if set(a.get("os") or [a["o"]]) & set(b.get("os") or [b["o"]]): return True
    if a["sh"] < 100: return False
    if a.get("ind") or b.get("ind") or a.get("ent") or b.get("ent"): return True
    if a["acc"][:10] == b["acc"][:10] and a["f"] == b["f"] and not (a.get("od") and b.get("od")): return True   # same agent, unless both are officers or directors
    same_after = xa is not None and xa == xb   # a surname in an ownership note counts only when the holdings after also match
    if same_after and _words(b.get("names", [b["nm"]])) & set(re.findall(r"[a-z]{3,}", (a.get("nat") or "").lower())): return True
    if same_after and _words(a.get("names", [a["nm"]])) & set(re.findall(r"[a-z]{3,}", (b.get("nat") or "").lower())): return True
    return False

SUMS = []
def drop_sums(trades):
    """An entity or 10% owner reporting, as one trade, the total of two or more other same-day trades of the same
       company and code (a parent of family partnerships that each report their own sale) is left out."""
    from itertools import combinations
    g = {}
    for t in trades: g.setdefault((t["cik"], t["c"], t["d0"], t["d"]), []).append(t)
    drop, keep = set(), set()
    for grp in g.values():
        if len(grp) < 3: continue
        for t in sorted(grp, key=lambda t: -t["sh"]):
            if id(t) in keep or not (t.get("ent") or ENTITY.search(t["nm"] or "") or "10%" in (t.get("ti") or "")): continue
            if t["sh"] < 1000: continue
            rest = [o for o in grp if o is not t and id(o) not in drop and o["sh"] < t["sh"] and o["nm"] != t["nm"] and not set(o.get("os") or [o["o"]]) & set(t.get("os") or [t["o"]])]
            if len(rest) > 12: continue
            hit = next((c for n in range(2, len(rest) + 1) for c in combinations(rest, n)
                        if sum(o["sh"] for o in c) == t["sh"] and abs(sum(o["v"] for o in c) - t["v"]) <= max(1000, 0.005 * t["v"])), None)
            if hit: drop.add(id(t)); keep.update(id(o) for o in hit); SUMS.append((t, hit))
    return [t for t in trades if id(t) not in drop]

def fix_prices(trades):
    """A price far from the other prices filed for the same stock that month is a typing error in the filing
       (a total entered as a price, or cents as dollars). Its dollars are set to unknown; shares and the person still count."""
    by = {}
    for t in trades:
        if t["v"] > 0 and t["sh"] > 0: by.setdefault((t["cik"], t["d"][:7]), []).append(t["v"] / t["sh"])
    n = 0
    for t in trades:
        P = sorted(by.get((t["cik"], t["d"][:7]), []))
        if t["v"] <= 0 or t["sh"] <= 0 or len(P) < 3: continue
        med = P[len(P) // 2]; px = t["v"] / t["sh"]
        if px > 3 * med or px < med / 3: t["v"] = 0; t["nopx"] = 1; n += 1
    return n

def months_of(trades):
    """{YYYY-MM: [buyers, sellers, sellers with only planned sales, $ bought, $ sold, $ sold under plans, companies with a buyer]}"""
    M = {}
    for t in trades:
        m = t["d"][:7]
        x = M.setdefault(m, {"b": set(), "s": set(), "sp": {}, "vb": 0, "vs": 0, "vp": 0, "cb": set()})
        who = (t["cik"], t["o"])
        if t["c"] == "P": x["b"].add(who); x["vb"] += t["v"]; x["cb"].add(t["cik"])
        else:
            x["s"].add(who); x["vs"] += t["v"]
            if t["pl"]: x["vp"] += t["v"]
            x["sp"][who] = x["sp"].get(who, True) and bool(t["pl"])
    return {m: [len(x["b"]), len(x["s"]), sum(1 for v in x["sp"].values() if v), round(x["vb"]), round(x["vs"]), round(x["vp"]), len(x["cb"])] for m, x in M.items()}

def clusters(buys, days=CLUSTER_DAYS, need=CLUSTER_MIN):
    """buys: one company's purchases. Returns episodes where at least `need` different people bought within `days` days.
       Overlapping windows are joined into one episode."""
    st = lambda t: t.get("d0") or t["d"]
    B = sorted(buys, key=st); eps = []
    for i, t in enumerate(B):
        end = (date.fromisoformat(st(t)) + timedelta(days=days - 1)).isoformat()
        win = [u for u in B[i:] if st(u) <= end]
        if len({u["o"] for u in win}) < need: continue
        last = max(u["d"] for u in win)
        if eps and st(t) <= eps[-1]["to"]:
            e = eps[-1]; e["rows"].update({id(u): u for u in win}); e["to"] = max(e["to"], last)
        else: eps.append({"from": st(t), "to": last, "rows": {id(u): u for u in win}})
    out = []
    for e in eps:
        rows = list(e["rows"].values()); ppl = {}
        for u in rows:
            p = ppl.setdefault(u["o"], [u["nm"], u["ti"], 0, u.get("jw", ""), 0, 0, u.get("also", "")]); p[2] += u["v"]
            if u.get("pl"): p[4] = 1
            if u.get("nopx"): p[5] = 1
        days_ = {st(u) for u in rows} | {u["d"] for u in rows}
        out.append({"from": e["from"], "to": e["to"], "n": len(ppl), "v": sum(p[2] for p in ppl.values()), "oneDay": int(len(days_) == 1),
                    "who": sorted((list(p) for p in ppl.values()), key=lambda p: -p[2])})
    out.sort(key=lambda e: e["from"])
    return out

# ---------- reading ----------
def bdate(s):
    s = (s or "").strip()
    if not s: return ""
    try: return date(int(s[7:11]), MON[s[3:6].upper()], int(s[:2])).isoformat()
    except Exception: return s[:10]

def quarters_listed():
    html = get(LIST, cache=False).decode("utf8", "replace")
    q = {}
    for p in re.findall(r'href="(/files/[^"]*?(\d{4}q[1-4])_form345\.zip)"', html): q[p[1]] = "https://www.sec.gov" + p[0]
    if not q: raise ValueError("no quarterly zips listed")
    return q

def read_quarter(url, ciks, cache=True):
    z = zipfile.ZipFile(io.BytesIO(get(url, cache=cache)))
    def rows(name):
        with z.open(name) as fh: yield from csv.DictReader(io.TextIOWrapper(fh, "utf8", errors="replace"), delimiter="\t", quoting=csv.QUOTE_NONE)
    F = {}
    for r in rows("SUBMISSION.tsv"):
        if r["DOCUMENT_TYPE"] not in ("4", "4/A"): continue
        c = r["ISSUERCIK"].lstrip("0")
        if c not in ciks: continue
        F[r["ACCESSION_NUMBER"]] = {"acc": r["ACCESSION_NUMBER"], "filed": bdate(r["FILING_DATE"]), "type": r["DOCUMENT_TYPE"], "cik": c, "period": bdate(r["PERIOD_OF_REPORT"]),
                                    "aff": (r.get("AFF10B5ONE") or "").strip() in ("1", "true"), "remarks": r.get("REMARKS") or "", "owners": [], "rows": [], "fn": {}}
    for r in rows("NONDERIV_TRANS.tsv"):
        f = F.get(r["ACCESSION_NUMBER"])
        if not f or r["TRANS_CODE"] not in ("P", "S"): continue
        fns = set(x.strip() for k, v in r.items() if k and k.endswith("_FN") and v for x in v.split(","))
        f["rows"].append((r["SECURITY_TITLE"], bdate(r["TRANS_DATE"]), r["TRANS_CODE"], r["TRANS_SHARES"], r["TRANS_PRICEPERSHARE"], r["TRANS_ACQUIRED_DISP_CD"], fns,
                          r.get("DIRECT_INDIRECT_OWNERSHIP") or "", r.get("NATURE_OF_OWNERSHIP") or "", r.get("SHRS_OWND_FOLWNG_TRANS") or ""))
    F = {a: f for a, f in F.items() if f["rows"]}
    for r in rows("REPORTINGOWNER.tsv"):
        f = F.get(r["ACCESSION_NUMBER"])
        if f: f["owners"].append((r["RPTOWNERCIK"].lstrip("0"), r["RPTOWNERNAME"].strip(), r["RPTOWNER_RELATIONSHIP"], r["RPTOWNER_TITLE"]))
    for r in rows("FOOTNOTES.tsv"):
        f = F.get(r["ACCESSION_NUMBER"])
        if f: f["fn"][r["FOOTNOTE_ID"]] = r["FOOTNOTE_TXT"] or ""
    out = []
    for f in F.values(): out += merge_filing(f)
    return out

def xval(el, path):
    x = el.find(path)
    return (x.text or "").strip() if x is not None and x.text else ""

def parse_xml(acc, filed, txt, ciks):
    import xml.etree.ElementTree as ET
    m = re.search(r"<XML>\s*(.*?)\s*</XML>", txt, re.S)
    if not m: return []
    root = ET.fromstring(m.group(1).strip().encode("utf8"))
    dt = xval(root, "documentType")
    if dt not in ("4", "4/A"): return []
    c = xval(root, "issuer/issuerCik").lstrip("0")
    if c not in ciks: return []
    owners = []
    for o in root.findall("reportingOwner"):
        r = o.find("reportingOwnerRelationship"); rel = []
        for tag, lab in (("isDirector", "Director"), ("isOfficer", "Officer"), ("isTenPercentOwner", "TenPercentOwner"), ("isOther", "Other")):
            if r is not None and xval(r, tag).lower() in ("1", "true"): rel.append(lab)
        owners.append((xval(o, "reportingOwnerId/rptOwnerCik").lstrip("0"), xval(o, "reportingOwnerId/rptOwnerName"), ",".join(rel), xval(r, "officerTitle") if r is not None else ""))
    rows = []
    for t in root.findall("nonDerivativeTable/nonDerivativeTransaction"):
        fns = {x.get("id") for x in t.iter("footnoteId")}
        rows.append((xval(t, "securityTitle/value"), xval(t, "transactionDate/value")[:10], xval(t, "transactionCoding/transactionCode"), xval(t, "transactionAmounts/transactionShares/value"),
                     xval(t, "transactionAmounts/transactionPricePerShare/value"), xval(t, "transactionAmounts/transactionAcquiredDisposedCode/value"), fns,
                     xval(t, "ownershipNature/directOrIndirectOwnership/value"), xval(t, "ownershipNature/natureOfOwnership/value"),
                     xval(t, "postTransactionAmounts/sharesOwnedFollowingTransaction/value")))
    fn = {x.get("id"): "".join(x.itertext()) for x in root.findall("footnotes/footnote")}
    return merge_filing({"acc": acc, "filed": filed, "type": dt, "cik": c, "period": xval(root, "periodOfReport")[:10], "aff": xval(root, "aff10b5One").lower() in ("1", "true"),
                         "remarks": xval(root, "remarks"), "owners": owners, "rows": rows, "fn": fn})

def edgar_days(after, done, ciks, deadline):
    """New trades from EDGAR filings dated after `after` (YYYY-MM-DD). Returns (trades, days read, days still to read)."""
    d0 = date.fromisoformat(after) + timedelta(days=1); today = datetime.now(timezone.utc).date()
    quarters = sorted({(d.year, (d.month - 1) // 3 + 1) for d in (d0 + timedelta(days=i) for i in range((today - d0).days + 1))})
    files = []
    for y, q in quarters:
        try: html = get(DAILY.format(y=y, q=q), cache=False).decode("utf8", "replace")
        except Exception as e: log("daily index list", y, q, e); continue
        files += sorted(set(re.findall(r"form\.(\d{8})\.idx", html)))
    days = [f for f in files if f > after.replace("-", "") and f not in done]
    trades, read, left = [], [], []
    for k, d in enumerate(days):
        if time.time() > deadline: left = days[k:]; break
        y, q = int(d[:4]), (int(d[4:6]) - 1) // 3 + 1
        try: idx = get(DAILY.format(y=y, q=q) + "form." + d + ".idx").decode("latin-1")
        except Exception as e: log("index", d, e); left.append(d); continue
        accs = {}
        for ln in idx.splitlines():
            if not (ln.startswith("4 ") or ln.startswith("4/A ")): continue
            p = ln.split()
            if len(p) < 4 or p[-3] not in ciks: continue
            accs[p[-1].rsplit("/", 1)[1][:-4]] = p[-1]
        got, bad = [], 0
        def one(item):
            acc, path = item
            try: return parse_xml(acc, f"{d[:4]}-{d[4:6]}-{d[6:]}", get("https://www.sec.gov/Archives/" + path).decode("utf8", "replace"), ciks)
            except Exception as e: log("filing", path, repr(e)[:120]); return None
        with ThreadPoolExecutor(4) as ex:   # several requests in flight; _slot keeps the total near 3 a second
            for r in ex.map(one, list(accs.items())):
                if r is None: bad += 1
                else: got += r
        if bad > max(3, len(accs) // 10): log("day", d, "too many failures, will retry next run"); left.append(d); continue
        trades += got; read.append(d); log("edgar", d, len(accs), "filings", len(got), "trades")
    return trades, read, left

# ---------- building ----------
def companies():
    co = json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]
    tk = json.loads(get(TICKERS, cache=False))
    by = {r["ticker"].upper().replace(".", "-"): str(r["cik_str"]) for r in tk.values()}
    out = {}
    for c in co:
        k = by.get(c["s"].upper().replace(".", "-"))
        if not k: log("no CIK for", c["s"]); continue
        if k in out: out[k]["also"].append(c["s"]); continue
        out[k] = {"t": c["s"], "n": re.sub(r"\s*\((Class|Series) [A-Z]\)$", "", c["n"]), "sec": c.get("sec"), "also": []}
    if len(out) < 480: raise ValueError(f"only {len(out)} companies matched to a CIK")
    return out

def slim(t, CO):
    return [t["d"], t["c"], t["nm"], t["ti"], t["sh"], t["v"], t["pl"], t["f"], t["acc"], t["o"], t["d0"], t["nopx"], t["jt"], 1 if t["am"] else 0, t["per"], t.get("jw", ""), t.get("est", 0), t.get("od", 0), t.get("os", []),
            t.get("also", ""), t.get("ent", 0), t.get("ind", 0), t.get("names", []), (t.get("nat") or "")[:200], t.get("after")]

def unslim(r, cik):
    return {"d": r[0], "c": r[1], "nm": r[2], "ti": r[3], "sh": r[4], "v": r[5], "pl": r[6], "f": r[7], "acc": r[8], "o": r[9], "d0": r[10], "nopx": r[11], "jt": r[12], "am": bool(r[13]), "per": r[14], "cik": cik,
            "jw": r[15] if len(r) > 15 else "", "est": r[16] if len(r) > 16 else 0, "od": r[17] if len(r) > 17 else 0, "os": r[18] if len(r) > 18 else [r[9]],
            "also": r[19] if len(r) > 19 else "", "ent": r[20] if len(r) > 20 else 0, "ind": r[21] if len(r) > 21 else 0,
            "names": r[22] if len(r) > 22 else [r[2]], "nat": r[23] if len(r) > 23 else "", "after": r[24] if len(r) > 24 else None}

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    t_start = time.time()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    st = old.get("state") or {}
    CO = companies(); ciks = set(CO)
    listed = quarters_listed()
    qs = sorted(q for q in listed if q >= START)
    last_q = qs[-1]; y, n = int(last_q[:4]), int(last_q[-1])
    bulk_end = date(y + (n == 4), 1 if n == 4 else 3 * n + 1, 1) - timedelta(days=1)
    log("newest bulk quarter", last_q, "filings through", bulk_end)
    # window of trades kept company by company: from WINDOW days before the newest data
    win_from = (bulk_end - timedelta(days=WINDOW + 100)).isoformat()   # read a little more, trimmed after EDGAR
    frozen = dict(old.get("monthly") or {})
    frozen_thru = st.get("frozenThru") or ""
    need = [q for q in qs if not frozen_thru or q_end(q) >= frozen_thru]   # quarters that may hold unfrozen months
    trades = []
    for q in need:
        try: tq = read_quarter(listed[q], ciks); trades += tq; log("quarter", q, len(tq), "trades")
        except Exception as e:
            log("quarter", q, "failed:", repr(e));
            if q >= q_of(win_from): log("a quarter inside the window failed: keeping the last published numbers"); return
    # EDGAR filings after the newest quarter: keep what earlier runs read, read new days
    done = [d for d in st.get("edgarDays", []) if d > bulk_end.strftime("%Y%m%d")]
    for cik, rows in (load_company_files() or {}).items():
        for r in rows:
            if r[7] > bulk_end.isoformat(): trades.append(unslim(r, cik))
    try:
        et, read, left = edgar_days(bulk_end.isoformat(), set(done), ciks, t_start + BUDGET)
        trades += et; done = sorted(set(done) | set(read))
        if left: log("EDGAR days left for the next run:", len(left))
    except Exception as e: log("EDGAR failed, keeping what earlier runs read:", repr(e))
    trades = drop_sums(dedupe(trades))
    if os.environ.get("INS_MERGES"):
        with open(os.environ["INS_MERGES"], "w") as fh:
            json.dump(MERGES, fh)
    log("merged as one trade:", len(MERGES))
    if os.environ.get("INS_SUMS"):
        with open(os.environ["INS_SUMS"], "w") as fh:
            for t, c in SUMS: fh.write(f"{t['d']} {t['c']} cik{t['cik']} {t['nm']} {t['sh']:,} ${t['v']:,} = " + " + ".join(f"{o['nm']} {o['sh']:,}" for o in c) + "\n")
    if os.environ.get("INS_SALEMOVES"):
        with open(os.environ["INS_SALEMOVES"], "w") as fh:
            for x in sorted(SALE_MOVES, key=lambda x: -(float(x[3] or 0) * float(x[4] or 0))): fh.write(repr(x) + "\n")
    log("prices set to unknown as filing errors:", fix_prices(trades), "; purchases left out as automatic:", STATS["auto"], "; as moves of shares:", STATS["move"], "; sales that are moves:", STATS["moveS"], "; same-filing P/S pairs (rows):", STATS["pair"], "; rows priced from a footnote range:", STATS["est"], "; rows with no price:", STATS["nopx"])
    if os.environ.get("INS_TITLES"):
        with open(os.environ["INS_TITLES"], "w") as fh: json.dump(sorted(([k, v[0], v[1]] for k, v in TITLES.items()), key=lambda x: -x[2]), fh, indent=0)
    if not trades: log("no trades at all: not writing"); sys.exit(1)
    asof = max(t["f"] for t in trades)
    # monthly: freeze everything older than the window, recompute the rest
    cut = (date.fromisoformat(asof) - timedelta(days=WINDOW + 31)).isoformat()[:7]
    M = months_of(trades)
    first_run = not frozen_thru
    monthly = {m: v for m, v in frozen.items() if m < cut}
    for m, v in M.items():
        if m >= cut or first_run or m not in monthly:
            if m >= START[:4] + "-01": monthly[m] = v
    monthly = {m: monthly[m] for m in sorted(monthly) if m <= asof[:7]}
    # trades of the last WINDOW days, company by company
    since = (date.fromisoformat(asof) - timedelta(days=WINDOW)).isoformat()
    recent = [t for t in trades if t["d"] >= since and t["d"] <= asof]
    per = {}
    for t in recent: per.setdefault(t["cik"], []).append(t)
    rows, clus, big = [], [], []
    for cik, c in CO.items():
        T = sorted(per.get(cik, []), key=lambda t: (t["d"], t["acc"]), reverse=True)
        B = [t for t in T if t["c"] == "P"]; S = [t for t in T if t["c"] == "S"]
        vs = sum(t["v"] for t in S)
        rows.append([c["t"], c["n"], c["sec"], len({t["o"] for t in B}), len({t["o"] for t in S}), sum(t["v"] for t in B), vs,
                     round(100 * sum(t["v"] for t in S if t["pl"]) / vs) if vs else None, T[0]["d"] if T else None] + ([c["also"]] if c["also"] else []))
        for e in clusters(B):
            e.update({"t": c["t"], "n_": c["n"], "sec": c["sec"]}); clus.append(e)
        who = {}
        for t in B:   # one row per buyer and company: all their purchases in the window added up
            w = who.setdefault(t["o"], [t["d"], c["t"], c["n"], t["nm"], t["ti"], 0, 0, max(t["d0"], since), 0, t["jt"], t["jw"], 0, 0, 0, t["od"], ""])
            w[5] += t["sh"]; w[6] += t["v"]; w[7] = min(w[7], max(t["d0"], since)); w[8] += 1; w[0] = max(w[0], t["d"])
            w[11] |= t["pl"]; w[12] |= t["est"]; w[13] |= t["nopx"]
            for x in (t.get("also") or "").split("; "):
                if x and x not in w[15].split("; "): w[15] = "; ".join(y for y in (w[15], x) if y)
        big += who.values()
    clus.sort(key=lambda e: (-e["oneDay"], e["to"], e["n"]), reverse=True)   # groups bought on one day go last
    big.sort(key=lambda r: -r[6])
    old_files = load_company_files() or {}
    files = {}
    for cik, c in CO.items():
        files[c["t"]] = {"t": c["t"], "n": c["n"], "cik": cik, "trades": [slim(t, CO) for t in sorted(per.get(cik, []), key=lambda t: (t["d"], t["acc"]), reverse=True)]}
    out = {"asOf": asof, "bulkQuarter": last_q, "bulkThrough": bulk_end.isoformat(), "since": since,
           "edgarFrom": (bulk_end + timedelta(days=1)).isoformat(), "edgarThrough": max(done) if done else None,
           "monthly": monthly, "monthCols": ["buyers", "sellers", "sellersPlanOnly", "dollarsBought", "dollarsSold", "dollarsSoldPlan", "companiesBought"],
           "companies": rows, "companyCols": ["ticker", "name", "sector", "buyers", "sellers", "dollarsBought", "dollarsSold", "plannedPctOfSales", "lastTrade", "otherTickers"],
           "clusters": [{"t": e["t"], "n": e["n_"], "sec": e["sec"], "from": e["from"], "to": e["to"], "people": e["n"], "v": e["v"], "oneDay": e["oneDay"], "who": e["who"][:8]} for e in clus],
           "largest": big[:40], "largestCols": ["lastDate", "ticker", "company", "name", "role", "shares", "dollars", "firstDate", "purchases", "jointFilers", "filedWith", "planned", "estimated", "priceMissing", "officerOrDirector", "alsoReportedBy"],
           "totals": {"buys": sum(1 for t in recent if t["c"] == "P"), "sells": sum(1 for t in recent if t["c"] == "S"),
                      "buyers": len({(t["cik"], t["o"]) for t in recent if t["c"] == "P"}), "sellers": len({(t["cik"], t["o"]) for t in recent if t["c"] == "S"}),
                      "vb": sum(t["v"] for t in recent if t["c"] == "P"), "vs": sum(t["v"] for t in recent if t["c"] == "S"),
                      "vsPlan": sum(t["v"] for t in recent if t["c"] == "S" and t["pl"]), "coBought": len({t["cik"] for t in recent if t["c"] == "P"}),
                      "coSold": len({t["cik"] for t in recent if t["c"] == "S"}), "companies": len(CO),
                      "people": len({t["o"] for t in recent if t["c"] == "P"}), "peopleSold": len({t["o"] for t in recent if t["c"] == "S"}),
                      "vbOD": sum(t["v"] for t in recent if t["c"] == "P" and t["od"]), "vsOD": sum(t["v"] for t in recent if t["c"] == "S" and t["od"]),
                      "buysPlan": sum(1 for t in recent if t["c"] == "P" and t["pl"])},
           "state": {"frozenThru": cut, "edgarDays": done}}
    if not out["monthly"] or not out["companies"] or out["totals"]["sells"] == 0: log("a block is empty: not writing"); sys.exit(1)
    os.makedirs(CO_DIR, exist_ok=True); nfiles = 0
    for tk, f in files.items():
        p = os.path.join(CO_DIR, tk + ".json"); s = json.dumps(f, separators=(",", ":"))
        try: same = open(p).read() == s
        except Exception: same = False
        if not same:
            with open(p, "w") as fh: fh.write(s)
            nfiles += 1
    key = lambda d: json.dumps({k: v for k, v in d.items() if k != "generated_at"}, sort_keys=True)
    if old and key(old) == key(out): log("no change;", nfiles, "company files rewritten"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as fh: json.dump(out, fh, separators=(",", ":"))
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB; as of", asof, "; company files rewritten", nfiles, "; took", int(time.time() - t_start), "s")

def q_of(d): return d[:4] + "q" + str((int(d[5:7]) - 1) // 3 + 1)
def q_end(q):
    y, n = int(q[:4]), int(q[-1]); return (date(y + (n == 4), 1 if n == 4 else 3 * n + 1, 1) - timedelta(days=1)).isoformat()[:7]

def load_company_files():
    if not os.path.isdir(CO_DIR): return {}
    out = {}
    for fn in os.listdir(CO_DIR):
        if fn.endswith(".json"):
            try: f = json.load(open(os.path.join(CO_DIR, fn))); out[f["cik"]] = f["trades"]
            except Exception as e: log("bad company file", fn, e)
    return out

def selfcheck():
    own = [("1", "Jane Roe", "Officer", "CEO"), ("2", "Roe Fund LP", "TenPercentOwner", "")]
    f = {"acc": "a1", "filed": "2026-01-05", "type": "4", "cik": "9", "period": "2026-01-02", "aff": False, "remarks": "", "owners": own,
         "fn": {"F1": "Sold under a Rule 10b5-1 trading plan adopted May 1."},
         "rows": [("Common Stock", "2026-01-02", "P", "100", "10.50", "A", set()), ("Common Stock", "2026-01-03", "P", "50", "11", "A", set()),
                  ("Common Stock", "2026-01-02", "S", "40", "12", "D", {"F1"}), ("Common Stock", "2026-01-02", "M", "999", "1", "A", set()),
                  ("Series A Preferred Stock", "2026-01-02", "P", "70", "5", "A", set()), ("Common Stock", "2026-01-02", "F", "30", "12", "D", set())]}
    T = merge_filing(f); P = next(t for t in T if t["c"] == "P"); S = next(t for t in T if t["c"] == "S")
    assert len(T) == 2 and P["sh"] == 150 and P["v"] == 1600 and P["d"] == "2026-01-03" and P["d0"] == "2026-01-02" and P["o"] == "2" and P["nm"] == "Roe Fund LP" and P["jw"] == "Jane Roe" and P["od"] == 1 and P["jt"] == 2, P
    assert S["v"] == 480 and S["pl"] == 1 and P["pl"] == 0, S
    assert role("Director,TenPercentOwner", "") == "Director, 10% owner" and role("Officer", "EVP & CFO") == "EVP & CFO"
    assert is_common("Class A Common Stock") and not is_common("Series B Preferred Stock") and not is_common("Stock Option (right to buy)")
    assert all(is_common(x) for x in ("Comm Stock - $.16-2/3 value", "NDSN", "Registered Shares", "Commmon Stock", "Ordinary Shares", "Restricted Stock"))
    assert not any(is_common(x) for x in ("American Depositary Shares", "Restricted Stock Units", "Warrants", "Common Units", "6.5% Notes due 2030", "Phantom Stock"))
    # automatic purchases are left out; a missing price is estimated from the footnote's range, else left unknown
    g = dict(f, owners=own[:1], fn={"F1": "Shares acquired through the reinvestment of dividends.", "F2": "Prices ranging from $601.14 to $602.04."},
             rows=[("Common Stock", "2026-01-02", "P", "10", "50", "A", {"F1"}), ("Common Stock", "2026-01-02", "S", "100", "", "D", {"F2"})])
    G = merge_filing(g); assert len(G) == 1 and G[0]["c"] == "S" and G[0]["v"] == 60159 and G[0]["est"] == 1 and G[0]["nopx"] == 0, G
    G = merge_filing(dict(g, fn={}, rows=[("Common Stock", "2026-01-02", "S", "100", "", "D", set()), ("Common Stock", "2026-01-02", "S", "5", "9", "D", set())]))
    assert G[0]["v"] == 0 and G[0]["nopx"] == 1, G
    # an amendment replaces the original; the same filing read from two sources counts once
    a = dict(P, acc="a2", f="2026-01-09", am=True, v=1700)
    D = dedupe([P, dict(P), a, S])
    assert sorted((t["acc"], t["c"], t["v"]) for t in D) == [("a1", "S", 480), ("a2", "P", 1700)], D
    # monthly counts: people, not rows; a seller is "plan only" when every sale that month was planned
    m = months_of([P, dict(P, acc="x", o="3"), S, dict(S, acc="y", pl=0, o="4", v=20)])
    assert m["2026-01"] == [2, 2, 1, 3200, 500, 480, 1], m
    # clusters: 3 different people within 90 days; a 4th 100 days later does not join a window on its own
    b = lambda d, o, v: {"d": d, "o": o, "nm": "N" + o, "ti": "Director", "v": v}
    C = clusters([b("2026-01-01", "1", 10), b("2026-02-01", "2", 20), b("2026-03-30", "3", 30), b("2026-03-31", "1", 5), b("2026-09-01", "4", 1)])
    assert len(C) == 1 and C[0]["n"] == 3 and C[0]["v"] == 65 and C[0]["from"] == "2026-01-01" and C[0]["to"] == "2026-03-31" and C[0]["who"][0][:3] == ["N3", "Director", 30] and C[0]["oneDay"] == 0, C
    assert clusters([b("2026-01-01", "1", 1), b("2026-04-01", "2", 1), b("2026-04-02", "3", 1)]) == []   # 91 days apart: no window of 90 holds all 3
    # joint owners filing the same trade separately count once; a price ten times the month's others is dropped
    j = dedupe([dict(P, acc="j1", o="5"), dict(P, acc="j2", o="6")]); assert len(j) == 1, j
    def ind(**k):
        x = dict(P, ent=0, ind=0, nat="", names=[k.get("nm", "X")], also=""); x.update(k); return x
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Mercier A"), ind(acc="0002222222-26-000001", o="6", os=["6"], nm="Dickinson B")]); assert len(j) == 2, j   # officers on one schedule
    # 1. related filers of one trade: an entity or 10% owner, indirect holding, same agent, or a note naming the other
    for extra in ({"ent": 1}, {"ind": 1}, {"acc": "0001111111-26-000002", "od": 0}, {"nat": "held indirectly through Lor, Inc.", "ind": 0}):
        j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Lor Inc", names=["Lor Inc"], after=7), dict(ind(acc="0009999999-26-000001", o="6", os=["6"], nm="Rollins Voting Trust", after=7), **extra)])
        assert len(j) == 1 and "Rollins Voting Trust" in (j[0]["nm"], j[0]["also"]), (extra, j)
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Lor Inc"), ind(acc="0009999999-26-000001", o="6", os=["6"], nm="Rollins Voting Trust", nat="held indirectly through Lor, Inc.")])
    assert len(j) == 2, j   # a surname in a note alone, holdings unknown: kept apart
    # different holdings after the trade: different sellers, even with an entity involved; equal holdings: one trade
    q = lambda o, nm, sh, **k: ind(acc="000000000%s-26-000001" % o, o=o, os=[o], nm=nm, sh=sh, v=sh * 145, **k)
    j = drop_sums([q("1", "RES Business Management LLC", 150000), q("2", "SSR Business Holdings LP", 150000), q("3", "AJB Business Management LLC", 75000),
                   q("4", "ZMSS Business Holdings LP", 75000), q("5", "WSP Holdings Master LLC", 450000, ent=1)])
    assert len(j) == 4 and all(t["sh"] < 450000 for t in j), j
    j = drop_sums([q("1", "Doe A", 100), q("2", "Roe B", 100), q("5", "Big Fund LP", 300, ent=1)]); assert len(j) == 3   # no sum: kept
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Sands Richard", after=4916666, ind=1), ind(acc="0009999999-26-000001", o="6", os=["6"], nm="Sands Robert", after=2014138, ind=1)])
    assert len(j) == 2, j
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="LS Power Equity Advisors, LLC", after=4820731, ent=1, nat="sold by Lightning Power Holdings, LLC and CCS Power Holdings, LLC"),
                ind(acc="0001111111-26-000002", o="6", os=["6"], nm="Nanus David", after=6650000, ind=1, nat="shares are held directly by Lightning Power Holdings, LLC, Thunder Generation LLC")])
    assert len(j) == 1 and j[0]["nm"].startswith("LS Power") and j[0]["also"] == "Nanus David", j   # one holder named in both notes
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="RES Business Management LLC", after=4916666, ent=1, nat="owned directly by RES Business Holdings LP"),
                ind(acc="0001111111-26-000002", o="6", os=["6"], nm="SSR Business Holdings LP", after=2014138, ent=1, nat="owned directly by SSR Business Holdings LP")])
    assert len(j) == 2, j
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Bennett Abigail", after=3290715), ind(acc="0009999999-26-000001", o="6", os=["6"], nm="AJB Business Management LLC", after=3290715, ent=1)])
    assert len(j) == 1 and j[0]["nm"] == "AJB Business Management LLC" and j[0]["also"] == "Bennett Abigail", j   # the entity is shown
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Marriott A", after=282383, nat="held by trust for Marriott B", ind=0), ind(acc="0009999999-26-000001", o="6", os=["6"], nm="Marriott B", after=282383)])
    assert len(j) == 1, j
    j = dedupe([ind(acc="0001111111-26-000001", o="5", os=["5"], nm="Marriott A", after=1, nat="held by trust for Marriott B", ind=0), ind(acc="0009999999-26-000001", o="6", os=["6"], nm="Marriott B", after=2)])
    assert len(j) == 2, j
    # a sale to one's own trust is no sale; a P and S of the same shares, day and price in one filing are both left out
    m_ = dict(f, owners=own[:1], fn={"F1": "The reporting person sold the reported securities to the LKM Family Trust for the benefit of the reporting person."},
              rows=[("Common Stock", "2026-01-02", "S", "100", "50", "D", {"F1"})])
    assert merge_filing(m_) == []
    m_ = dict(f, owners=own[:1], fn={}, rows=[("Common Stock", "2026-01-02", "S", "149934", "68.53", "D", set()), ("Common Stock", "2026-01-02", "P", "149934", "68.53", "A", set()),
                                            ("Common Stock", "2026-01-02", "S", "10", "70", "D", set())])
    assert [(t["c"], t["sh"]) for t in merge_filing(m_)] == [("S", 10)]
    m_ = dict(f, owners=own[:1], fn={"F1": "Reflects a transfer of shares between trusts. This transaction was executed in multiple trades at prices ranging from $91.54 to $92.34."},
              rows=[("Common Stock", "2026-01-02", "S", "100", "92", "D", {"F1"})])
    assert len(merge_filing(m_)) == 1   # sold in the market: kept
    for raw, want in (("Officer title: Senior Vice President and Controller of Acme Corp.", "Senior Vice President and Controller"),
                      ("EVP, President of Gas Utilities, a subsidiary of the issuer", "EVP, President"), ("Chief Executive Officer. Also a director of X.", "Chief Executive Officer")):
        assert remark_title(raw) == want, (raw, remark_title(raw))
    # 2. a filing-wide automatic footnote also drops unfootnoted purchase rows; 3. a move of shares from a trust is no purchase
    h_ = dict(f, owners=own[:1], fn={"F1": "Shares acquired through the reinvestment of dividends."},
              rows=[("Common Stock", "2026-01-02", "P", "10", "50", "A", {"F1"}), ("Common Stock", "2026-01-02", "P", "12", "50", "A", set())])
    assert merge_filing(h_) == []
    h_ = dict(h_, fn={"F1": "Shares acquired from irrevocable trusts through the exercise of the reporting person's power to substitute assets of equivalent value."})
    assert merge_filing(h_) == []
    assert merge_filing(dict(h_, fn={"F1": "The reporting person sold the reported securities to the LKM Family Trust, which is administered by an independent trustee."})) == []
    # 4. a footnote about earlier holdings does not drop a real purchase
    h_ = dict(h_, fn={"F1": "The reporting person's holdings include 312 shares acquired through dividend reinvestment since the last report."},
              rows=[("Common Stock", "2026-01-02", "P", "15000", "20.44", "A", {"F1"})])
    assert merge_filing(h_)[0]["v"] == 306600
    assert role("Officer", "See Remarks", "Executive Vice President, Chief Commercial Officer and President of the North America unit") == "Executive Vice President, Chief Commercial Officer"
    X = [dict(P, acc="p%d" % i, v=150 * (10 + i)) for i in range(4)] + [dict(P, acc="bad", v=150 * 1000)]
    assert fix_prices(X) == 1 and X[-1]["v"] == 0 and X[-1]["nopx"] == 1 and X[0]["v"] == 1500
    k = merge_filing(dict(f, owners=[("9", "Buffett Warren E", "TenPercentOwner", ""), ("3", "Berkshire Hathaway Inc", "TenPercentOwner", "")]))[0]
    assert k["nm"] == "Berkshire Hathaway Inc" and k["jw"] == "Buffett Warren E" and k["od"] == 0 and k["ti"] == "10% owner", k
    assert merge_filing(dict(f, owners=[("9", "Doe Jo", "Director", ""), ("3", "Doe Jo", "Officer", "CFO")]))[0]["o"] == "3"
    assert role("Officer", "See Remarks") == "Officer"
    assert bdate("31-JUL-2026") == "2026-07-31" and q_end("2026q4") == "2026-12" and q_of("2026-08-03") == "2026q3"
    print("selfcheck ok")

if __name__ == "__main__": main()
