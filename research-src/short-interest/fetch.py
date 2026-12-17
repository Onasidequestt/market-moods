#!/usr/bin/env python3
"""Writes data/short-interest.json for research/short-interest.html. Standard library only.

  python3 research-src/short-interest/fetch.py [--selfcheck]

Sources, both public and free, no key:
  FINRA  Consolidated Short Interest (Rule 4560), api.finra.org/data/group/otcMarket/name/consolidatedShortInterest
         Twice a month every broker reports the shares its customers and the firm itself hold short, for every stock,
         exchange-listed ones included. One row per stock per settlement date: shares short, the average daily
         share volume over the cycle, and FINRA's days to cover. The API serves every cycle since December 2017.
  SEC    Shares outstanding from company cover pages (dei:EntityCommonStockSharesOutstanding):
           data.sec.gov/api/xbrl/frames/dei/EntityCommonStockSharesOutstanding/shares/CY<year>Q<q>I.json  (all companies,
           one file per quarter) and, for companies missing from those files, data.sec.gov/api/xbrl/companyconcept/...
         Ticker to CIK: www.sec.gov/files/company_tickers.json.
The company list is data/companies.json (S&P 500).

Everything is read again on each run (about 30 FINRA requests and 40 to 120 SEC requests), so FINRA's revisions are
picked up. If FINRA fails, the last published file stays. If the SEC fails, percent-of-shares figures are kept from the
last file where the dates match, and the reason is logged. The file is written only when something changed.
"""
import hashlib, json, os, statistics, sys, time, urllib.error, urllib.request
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "short-interest.json")
FINRA = "https://api.finra.org/data/group/otcMarket/name/consolidatedShortInterest"
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("SI_CACHE") or os.path.expanduser("~/marketmoods-short-interest/cache")
CONST = 380          # at least this many companies in the constant set for the S&P 500 history (the run logs the actual count)
HIST = 48            # settlement dates of per-company history kept in the file (about two years)
BATCH = 20           # symbols per FINRA request (20 x ~215 dates stays under one 5000-row page)
STALE = 400          # days: a share count older than this is not used (some companies update the cover-page count yearly)

def log(*a): print(*a, file=sys.stderr, flush=True)

_last_sec = [0.0]
def get(url, data=None, headers=None, tries=4, timeout=90, sec=False, max_age=None):
    """Bytes of url. SEC requests are spaced at least 0.4 s apart (under 3 a second) and cached on disk when the
    cache folder exists; max_age (seconds) None means a cached copy is always good."""
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest()) if sec and os.path.isdir(CACHE) else None
    if p and os.path.exists(p) and (max_age is None or time.time() - os.path.getmtime(p) < max_age): return open(p, "rb").read()
    last = None
    for i in range(tries):
        try:
            if sec:
                wait = 0.4 - (time.time() - _last_sec[0])
                if wait > 0: time.sleep(wait)
                _last_sec[0] = time.time()
            h = {"User-Agent": SEC_UA if sec else "Mozilla/5.0 market-moods"}; h.update(headers or {})
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=timeout) as r:
                b = r.read(); hd = dict(r.headers)
            if p: open(p, "wb").write(b)
            return b if sec else (b, hd)
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            last = e; time.sleep(2 + 4 * i)
        except Exception as e:
            last = e; time.sleep(2 + 4 * i)
    raise last

def fsym(t): return t.replace("-", "").replace(".", "")     # BRK-B -> BRKB, the form FINRA uses

# ---------- FINRA ----------
def finra_rows(symbols):
    rows, off = [], 0
    while True:
        body = {"limit": 5000, "offset": off, "fields": ["symbolCode", "settlementDate", "currentShortPositionQuantity", "previousShortPositionQuantity",
                "averageDailyVolumeQuantity", "daysToCoverQuantity", "stockSplitFlag"], "domainFilters": [{"fieldName": "symbolCode", "values": symbols}]}
        b, h = get(FINRA, data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "Accept": "application/json"})
        part = json.loads(b) if b else []
        rows += part; off += len(part)
        total = int(h.get("record-total") or h.get("Record-Total") or 0)
        if not part or off >= total: return rows
        time.sleep(0.2)

def finra_all(tickers):
    """{ticker: {date: (short, prevShort, adv, finraDtc, split)}}"""
    back = {fsym(t): t for t in tickers}; out = {}
    syms = sorted(back)
    for i in range(0, len(syms), BATCH):
        for r in finra_rows(syms[i:i + BATCH]):
            t = back.get(r["symbolCode"])
            if t: out.setdefault(t, {})[r["settlementDate"]] = (r["currentShortPositionQuantity"] or 0, r["previousShortPositionQuantity"],
                                                               r["averageDailyVolumeQuantity"] or 0, r["daysToCoverQuantity"], r["stockSplitFlag"] == "S")
        time.sleep(0.2)
    return out

# ---------- SEC ----------
def quarters(first, last):
    y, q = first.year, (first.month - 1) // 3 + 1
    while (y, q) <= (last.year, (last.month - 1) // 3 + 1):
        yield y, q; q += 1
        if q == 5: y, q = y + 1, 1

def share_history(ciks, first):
    """{cik: [(end, shares)]} sorted by end. Frames first, then companyconcept for the CIKs the frames lack."""
    hist = {c: {} for c in ciks}; today = date.today()
    for y, q in quarters(first - timedelta(days=200), today):
        done = date(y, 3 * q, 28) + timedelta(days=100) < today          # a quarter long past does not change: cache for good
        url = f"https://data.sec.gov/api/xbrl/frames/dei/EntityCommonStockSharesOutstanding/shares/CY{y}Q{q}I.json"
        try: d = json.loads(get(url, sec=True, max_age=None if done else 20 * 3600))["data"]
        except Exception as e: log("frames", y, q, repr(e)); continue
        for x in d:
            if x["cik"] in hist and x.get("val"): hist[x["cik"]][x["end"]] = x["val"]
    fresh = (today - timedelta(days=STALE)).isoformat()
    for c in [c for c in ciks if not hist[c] or max(hist[c]) < fresh]:
        url = f"https://data.sec.gov/api/xbrl/companyconcept/CIK{c:010d}/dei/EntityCommonStockSharesOutstanding.json"
        try:
            for x in json.loads(get(url, sec=True, max_age=20 * 3600))["units"]["shares"]: hist[c][x["end"]] = x["val"]
        except Exception as e: log("concept", c, "none:", e.__class__.__name__)
    return {c: sorted(v.items()) for c, v in hist.items()}

def shares_at(h, d):
    """Latest share count dated on or before d (ISO), if it is not stale."""
    best = None
    for end, n in h:
        if end <= d: best = (end, n)
        else: break
    if best and (date.fromisoformat(d) - date.fromisoformat(best[0])).days <= STALE: return best
    return None

# ---------- arithmetic ----------
def pct_of(short, shares): return round(100 * short / shares, 2) if shares else None
def dtc(short, adv): return round(short / adv, 2) if adv else None
def pctile(vals, p):
    """p-th percentile (0..100) with linear interpolation."""
    v = sorted(vals); k = (len(v) - 1) * p / 100; f = int(k)
    return v[f] if f + 1 >= len(v) else v[f] + (v[f + 1] - v[f]) * (k - f)
def pt_change(a, b, shares):
    """Change in shares short from a to b in percentage points of TODAY's share count, so a change in the count
    (a merger, a buyback) does not move it."""
    return round(100 * (b - a) / shares, 2) if shares else None
def change(a, b): return round(100 * (b - a) / a, 1) if a else None

def adv2(recs, dates, i):
    """Average daily volume over this report and the one before. Report periods run 9 to 12 trading days, so one
    period's average alone makes days to cover zigzag; two periods together smooth that out."""
    a = recs.get(dates[i]); b = recs.get(dates[i - 1]) if i else None
    if not a or not a[2]: return None
    return (a[2] + b[2]) / 2 if b and b[2] and not a[4] else a[2]

def series(t, recs, dates, sh_hist, why):
    """Per date: (shares short, pct of all shares or None, days to cover or None). A percent is left out when a split
    falls between the share count and the settlement date (FINRA counts after the split, the SEC count may be before)."""
    out = {}; splits = sorted(d for d, r in recs.items() if r[4])
    for d in dates:
        r = recs.get(d)
        if not r: continue
        p = None
        if not why and sh_hist:
            s = shares_at(sh_hist, d)
            if s and not any(s[0] < x <= d for x in splits): p = pct_of(r[0], s[1])
            if p is not None and not (0 <= p < 80): p = None
        out[d] = (r[0], p, dtc(r[0], r[2]))
    return out

def build(old):
    C = json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]
    tick = [c["s"] for c in C]
    fin = finra_all(tick)
    if len(fin) < 450: raise ValueError(f"FINRA matched only {len(fin)} companies")
    dates = sorted({d for v in fin.values() for d in v})
    full = [d for d in dates if sum(1 for v in fin.values() if d in v) >= 0.9 * len(fin)]   # dates every company has reached
    last = full[-1]; dates = [d for d in dates if d <= last]
    # SEC share counts
    cik = {}
    try:
        for v in json.loads(get("https://www.sec.gov/files/company_tickers.json", sec=True, max_age=7 * 86400)).values(): cik.setdefault(v["ticker"], v["cik_str"])
    except Exception as e: log("company_tickers failed:", repr(e))
    per_cik = {}
    for t in tick:
        if t in cik: per_cik.setdefault(cik[t], []).append(t)
    sh = {}
    try: sh = share_history(sorted(per_cik), date.fromisoformat(dates[0]))
    except Exception as e: log("SEC share counts failed:", repr(e))
    if not any(sh.values()):
        log("no SEC share counts this run")
    rows, agg, allp = [], {d: [[], [], 0, 0] for d in dates}, {}    # (unused), dtcs, sum short, sum adv
    hd = dates[-HIST:]; prev = dates[-2]; back = dates[-7] if len(dates) >= 7 else dates[0]
    oldrows = {r["s"]: r for r in (old or {}).get("rows", [])} if old and old.get("hdates") == hd else {}
    for c in C:
        t = c["s"]; recs = fin.get(t)
        if not recs or last not in recs: continue
        k = cik.get(t); why = "classes" if k and len(per_cik.get(k, [])) > 1 else None
        ser = series(t, recs, dates, sh.get(k), why)
        allp[t] = {d: v[1] for d, v in ser.items() if v[1] is not None}
        for i, d in enumerate(dates):
            if d not in ser: continue
            a2 = adv2(recs, dates, i)
            if a2: agg[d][1].append(ser[d][0] / a2); agg[d][2] += ser[d][0]; agg[d][3] += a2
        L = recs[last]; P = ser[last][1]
        if P is None and not why and not sh: P = (oldrows.get(t) or {}).get("pct")     # SEC down this run: keep last
        r = {"s": t, "n": c["n"], "sec": c.get("sec"), "sh": L[0], "adv": L[2], "dtc": ser[last][2], "fdtc": L[3], "pct": P}
        if why: r["why"] = why
        elif P is None: r["why"] = "noshares"
        # change since the last report: FINRA's own previous figure (it carries revisions); a split cycle is left out
        if L[1] and not L[4]: r["c1"] = change(L[1], L[0])
        shn = 100 * L[0] / P if P else None
        if L[1] is not None and shn and not L[4]: r["p1"] = pt_change(L[1], L[0], shn)
        if back in ser and not any(recs[d][4] for d in dates[dates.index(back) + 1:] if d in recs):
            r["c3"] = change(ser[back][0], L[0])
            if shn: r["p3"] = pt_change(ser[back][0], L[0], shn)
        r["h"] = [[ser[d][1], ser[d][2]] if d in ser else [None, None] for d in hd]
        if not sh and oldrows.get(t): r["h"] = [[o[0], n[1]] for o, n in zip(oldrows[t]["h"], r["h"])]
        rows.append(r)
    if len(rows) < 450: raise ValueError(f"only {len(rows)} companies on {last}")
    # a constant set: the companies with a percent on every date from the start of the series, so the line is not moved
    # by companies entering or leaving the count. The start is the earliest date that still keeps CONST companies.
    start, keep = 0, []
    for start in range(len(dates)):
        span = dates[start:]
        keep = [t for t, m in allp.items() if span[0] in m and span[-1] in m and sum(d in m for d in span) >= 0.95 * len(span)]
        if len(keep) >= CONST: break
    log("constant set", len(keep), "from", dates[start])
    A = {"med": [], "p90": [], "dtc": [], "agg": [], "n": [], "set": len(keep), "from": dates[start]}
    for i, d in enumerate(dates):
        p = [allp[t][d] for t in keep if d in allp[t]] if i >= start else []; x, s, v = agg[d][1], agg[d][2], agg[d][3]
        ok = len(p) >= 100
        A["med"].append(round(statistics.median(p), 2) if ok else None); A["p90"].append(round(pctile(p, 90), 2) if ok else None)
        A["dtc"].append(round(statistics.median(x), 2) if x else None); A["agg"].append(round(s / v, 2) if v else None); A["n"].append(len(p))
    if not sh and old and old.get("agg"):
        om = dict(zip(old["dates"], zip(old["agg"]["med"], old["agg"]["p90"], old["agg"]["n"])))
        for i, d in enumerate(dates):
            if d in om: A["med"][i], A["p90"][i], A["n"][i] = om[d]
    if sum(1 for v in A["med"] if v is not None) < 0.6 * len(dates): raise ValueError("too few dates with percent-of-shares figures")
    return {"asOf": last, "prev": prev, "back": back, "dates": dates, "hdates": hd, "agg": A, "rows": rows,
            "missing": [t for t in tick if t not in fin], "withShares": sum(1 for r in rows if r["pct"] is not None)}

def selfcheck():
    assert pct_of(2_500_000, 100_000_000) == 2.5 and pct_of(1, 0) is None
    assert dtc(30_000_000, 10_000_000) == 3.0 and dtc(5, 0) is None
    assert change(100, 125) == 25.0 and change(200, 150) == -25.0 and change(0, 5) is None
    assert pctile([1, 2, 3, 4, 5], 50) == 3 and abs(pctile(list(range(1, 11)), 90) - 9.1) < 1e-9
    assert pt_change(150, 120, 1000) == -3.0 and pt_change(1, 2, 0) is None   # same count at both ends: 15% -> 12% of 1000
    assert fsym("BRK-B") == "BRKB" and fsym("BF.B") == "BFB"
    h = [("2026-03-31", 1000), ("2026-06-30", 2000)]
    assert shares_at(h, "2026-05-15") == ("2026-03-31", 1000) and shares_at(h, "2026-07-15") == ("2026-06-30", 2000)
    assert shares_at(h, "2026-01-15") is None and shares_at(h, "2027-09-30") is None
    rr = {"a": (10, None, 4, 0, False), "b": (12, 10, 8, 0, False), "c": (12, 12, 8, 0, True)}
    assert adv2(rr, ["a", "b", "c"], 1) == 6 and adv2(rr, ["a", "b", "c"], 2) == 8 and adv2(rr, ["a"], 0) == 4          # before any count; stale
    recs = {"2026-05-15": (10, None, 5, 2.0, False), "2026-06-30": (20, 10, 5, 4.0, False), "2026-07-15": (40, 20, 10, 4.0, True)}
    s = series("X", recs, ["2026-05-15", "2026-06-30", "2026-07-15"], h, None)
    assert s["2026-05-15"] == (10, 1.0, 2.0) and s["2026-06-30"] == (20, 1.0, 4.0)
    assert s["2026-07-15"] == (40, None, 4.0)                                                   # split after the share count: no percent
    assert series("X", recs, ["2026-06-30"], h, "classes")["2026-06-30"][1] is None             # two listed classes: no percent
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    try: os.makedirs(CACHE, exist_ok=True)
    except Exception: pass
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    t0 = time.time()
    try: out = build(old)
    except Exception as e:
        log("short interest failed, keeping the last published file:", repr(e)); return
    if not out.get("rows") or not out.get("dates"): log("empty block: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, out["asOf"], len(out["rows"]), "companies,", out["withShares"], "with share counts,", len(out["dates"]), "dates,",
        round(os.path.getsize(OUT) / 1024), "KB in", round(time.time() - t0), "s")

if __name__ == "__main__": main()
