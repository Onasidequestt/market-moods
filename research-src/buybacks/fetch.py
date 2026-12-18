#!/usr/bin/env python3
"""Writes data/buybacks.json for research/buybacks.html. Standard library only.

  python3 research-src/buybacks/fetch.py [--selfcheck]

Sources, public and free, no key:
  SEC  XBRL company facts, one file per company with every number it has tagged in its 10-K and 10-Q filings:
         data.sec.gov/api/xbrl/companyfacts/CIK##########.json
       Used: cash paid for the company's own common shares (us-gaap PaymentsForRepurchaseOfCommonStock, or
       PaymentsForRepurchaseOfEquity where a company uses that tag), dividends paid (PaymentsOfDividendsCommonStock,
       PaymentsOfDividends, PaymentsOfOrdinaryDividends), cash from operations (NetCashProvidedByUsedInOperatingActivities),
       stock-based pay (ShareBasedCompensation), and shares outstanding (us-gaap CommonStockSharesOutstanding, else the
       cover-page dei EntityCommonStockSharesOutstanding).
       The XBRL "frames" API (data.sec.gov/api/xbrl/frames/...) was checked first: it holds only facts whose length
       matches a calendar quarter, and cash-flow figures in 10-Qs are year-to-date (six and nine months), so the frames
       for second and third quarters list only about 130 companies. Company facts are needed to subtract.
       Ticker to CIK: www.sec.gov/files/company_tickers.json.
  This site: data/companies.json (S&P 500 list and market value), data/insiders.json and data/insiders/<TICKER>.json
       (Form 4 open-market purchases and sales by company insiders, from research-src/insiders/fetch.py).

Quarterly figures: a 10-Q gives cash-flow items from the start of the fiscal year. Q1 is as filed; Q2 = six months
minus three; Q3 = nine minus six; Q4 = the 10-K's full year minus nine months. For every period the most recently
filed value is used (restatements win). A quarter that cannot be built this way is left blank, never filled in.
Each fiscal quarter is placed in the calendar quarter that holds most of its days.

About 500 SEC requests per run (spaced 0.4 s apart, under 3 a second), cached on disk in ~/marketmoods-buybacks/cache
when that folder exists. If the SEC fails, the last published file stays. The file is written only when it changed.
"""
import hashlib, json, os, statistics, sys, time, urllib.error, urllib.request, gzip
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "buybacks.json")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("BB_CACHE") or os.path.expanduser("~/marketmoods-buybacks/cache")
FIRST = (2015, 1)    # first calendar quarter of the index history
HQ = 20              # quarters of per-company history kept in the file (five years)

BUY = ["PaymentsForRepurchaseOfCommonStock", "PaymentsForRepurchaseOfEquity"]
DIV = ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends", "PaymentsOfOrdinaryDividends"]
OCF = ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"]
EQ = ["StockRepurchasedDuringPeriodValue", "StockRepurchasedAndRetiredDuringPeriodValue", "TreasuryStockValueAcquiredCostMethod"]
PRED = {2115436: 34088, 2012383: 1364742, 1996862: 1144519}   # new holding company CIK -> the one that filed before it (Exxon Mobil, BlackRock, Bunge)
SBC = ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"]

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = [0.0]
def get(url, max_age=None):
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest()) if os.path.isdir(CACHE) else None
    if p and os.path.exists(p) and (max_age is None or time.time() - os.path.getmtime(p) < max_age): return open(p, "rb").read()
    last = None
    for i in range(3):
        try:
            wait = 0.4 - (time.time() - _last[0])
            if wait > 0: time.sleep(wait)
            _last[0] = time.time()
            req = urllib.request.Request(url, headers={"User-Agent": SEC_UA, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=90) as r:
                b = r.read()
                if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
            if p: open(p, "wb").write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            last = e; time.sleep(2 + 4 * i)
        except Exception as e:
            last = e; time.sleep(2 + 4 * i)
    raise last

# ---------- arithmetic ----------
def D(s): return date.fromisoformat(s)
def days(a, b): return (D(b) - D(a)).days

def near(a, b, tol=7):
    return a is not None and b is not None and abs((D(a) - D(b)).days) <= tol

def latest(facts):
    """[{start?, end, val, filed, form}] -> {(start, end): val}, the most recently filed value for each period.
    Only 10-K and 10-Q filings (and their amendments). Two periods whose start and end each differ by a week or less
    are the same period tagged two ways (a year-to-date figure ending 03-28 in one filing and 04-04 in the next):
    only the most recently filed is kept, so no phantom extra quarter appears."""
    xs = sorted((x for x in facts if str(x.get("form", "")).startswith("10-")), key=lambda x: x["filed"], reverse=True)
    best = {}
    for x in xs:
        k = (x.get("start"), x["end"])
        if k in best: continue
        if k[0] and any(o[0] and near(o[0], k[0]) and near(o[1], k[1]) for o in best): continue
        best[k] = x["val"]
    return best

def quarters(per):
    """{(start, end): year-to-date value} -> {end: (start, value)} single quarters. A quarter is the difference of two
    periods with the same start that end about three months apart (six months minus three, nine minus six, the year
    minus nine), so the four quarters always add back to the filed year. A period of about three months as filed is
    used only where no such difference exists (the first quarter, or a company that files quarters directly)."""
    q = {}
    by = {}
    for (s, e), v in per.items():
        if s and days(s, e) <= 380: by.setdefault(s, []).append((e, v))
    for s, L in by.items():
        L.sort()
        for (e1, v1), (e2, v2) in zip(L, L[1:]):
            if qlen(days(e1, e2)):
                q[e2] = ((D(e1) + timedelta(days=1)).isoformat(), v2 - v1)
    for (s, e), v in per.items():
        if s and qlen(days(s, e)) and not any(near(e, x) for x in q): q[e] = (s, v)
    return q

def qlen(n):
    """About three months: 80-100 days, or a 16-week quarter (110-114 days) in a 52/53-week calendar. A four-month
    transition period after a change of fiscal year (FedEx 2026) is not a quarter."""
    return 80 <= n <= 100 or 110 <= n <= 114

def calq(end):
    """Calendar quarter holding most of a fiscal quarter that ends on this day: the quarter of (end - 45 days)."""
    m = D(end) - timedelta(days=45)
    return f"{m.year}Q{(m.month - 1) // 3 + 1}"

def merged(g, names):
    """{(start, end): (value, tag)}: for each period the first tag in names that has it, so a company that changed
    tags (six months under the old name, nine under the new) still subtracts cleanly."""
    out = {}
    for t in names:
        f = g.get(t)
        if not f or "USD" not in f["units"]: continue
        for k, v in latest(f["units"]["USD"]).items():
            if k not in out and not any(o[0] and k[0] and near(o[0], k[0]) and near(o[1], k[1]) for o in out): out[k] = (v, t)
    return out

def nextq(k):
    y, q = int(k[:4]), int(k[5]) + 1
    return f"{y + 1}Q1" if q == 5 else f"{y}Q{q}"

def place(ends):
    """{fiscal quarter end: calendar quarter}. Each goes to calq(end). Where two fiscal quarters land in one calendar
    quarter (Costco's 12-12-12-16 weeks) the later one moves to the next calendar quarter, but only when no fiscal quarter
    belongs there on its own; otherwise it is left out. No other quarter is moved, so nothing cascades."""
    nat = {}
    for e in sorted(ends): nat.setdefault(calq(e), []).append(e)
    out = {}
    for k, L in nat.items():
        out[L[0]] = k
        if len(L) == 2 and nextq(k) not in nat: out[L[1]] = nextq(k)
    return out

def year_ok(per, q):
    """Ends of quarters in fiscal years whose four quarters do not add up to the 10-K's full-year figure (within 1% or
    $5 million): those quarters are not trusted."""
    bad = set()
    for (s, e), v in per.items():
        if not s or not 350 <= days(s, e) <= 380: continue
        inyr = [x for x in q if days(s, x) >= 60 and days(x, e) >= -7]
        if len(inyr) != 4: continue
        tot = sum(q[x][1] for x in inyr)
        if abs(tot - v) > max(5e6, 0.01 * abs(v)): bad.update(inyr)
    return bad

def series(g, names, nonneg=True, fill=()):
    """({fiscal quarter end: (start, value, tag)}, periods on file, end of the last real (tagged) period).
    A negative quarter for a payment (an artifact of subtracting restated figures) is dropped, and so is every quarter
    of a fiscal year whose quarters do not add up to the year as filed.
    fill: the periods of the company's cash-flow statements. A period the company filed a cash-flow statement for,
    in which this line does not appear, counts as zero (companies leave out lines that are zero)."""
    M = merged(g, names)
    real = [k for k in M if k[0]]
    lastreal = max((k[1] for k in real), default=None)
    for k in fill:
        if not any(o[0] and near(o[0], k[0]) and near(o[1], k[1]) for o in M): M[k] = (0, "")
    per = {k: v[0] for k, v in M.items()}
    q = quarters(per); bad = year_ok(per, q)
    out = {}
    for e, (st, v) in q.items():
        if e in bad or (nonneg and v < 0): continue
        out[e] = (st, v, M.get((st, e), (0, ""))[1] or next((t for (a, b), (_, t) in M.items() if b == e and t), ""))
    return out, [k for k in M if k[0]], lastreal

def bycal(S, place_):
    """Fiscal-quarter dict -> {calendar quarter: (start, end, value, tag)} using one placement for the company."""
    return {place_[e]: (v[0], e, v[1], v[2]) for e, v in S.items() if e in place_}

def instants(facts):
    return sorted((e, v) for (s, e), v in latest(facts).items() if not s and v and v > 0)

def unsplit(pts):
    """Counts made comparable across stock splits the filings did not restate: a jump of 40% or more between two
    neighbouring counts that is within 3% of a whole ratio (2-for-1, 3-for-1, 1-for-2 ...) scales the earlier counts by
    that ratio. A jump that is not close to a whole ratio (a merger paid in shares, a data error) ends the comparable
    run: only counts after it are kept, so a change across it is never shown."""
    out = list(pts)
    for i in range(len(out) - 1, 0, -1):
        a, b = out[i - 1][1], out[i][1]; r = b / a
        if 1 / 1.4 < r < 1.4: continue
        k = round(r) if r >= 1 else 1 / round(1 / r)
        if (r >= 1 and abs(r / k - 1) <= 0.03) or (r < 1 and abs(r * round(1 / r) - 1) <= 0.03):
            out[:i] = [(d, v * k) for d, v in out[:i]]
        else:
            return out[i:], True
    return out, False

def share_change(pts, years=5):
    """pts [(date, shares)] sorted -> (then, now, pct change), (then, now, 'break') when an unexplained jump falls in
    the window, or None when no count is about five years old."""
    if not pts: return None
    adj, cut = unsplit(pts)
    now = adj[-1]; target = D(now[0]) - timedelta(days=round(365.25 * years))
    near = lambda L: [p for p in L if abs((D(p[0]) - target).days) <= 60]
    if not near(adj):
        if cut and near(pts): p = min(near(pts), key=lambda p: abs((D(p[0]) - target).days)); return (p, now, "break")
        return None
    then = min(near(adj), key=lambda p: abs((D(p[0]) - target).days))
    return (then, now, round(100 * (now[1] - then[1]) / then[1], 1))

def qlist(first, last):
    y, q = first; out = []
    while (y, q) <= last:
        out.append(f"{y}Q{q}"); q += 1
        if q == 5: y, q = y + 1, 1
    return out

def qbounds(k):
    y, q = int(k[:4]), int(k[5])
    return date(y, 3 * q - 2, 1).isoformat(), (date(y + (q == 4), (3 * q) % 12 + 1, 1) - timedelta(days=1)).isoformat()

def insider_q(trades, s, e):
    """Open-market trades by insiders with a trade date from s to e: [sellers, $ sold, $ sold under a 10b5-1 plan,
    buyers, $ bought, sellers that are firms or funds]. People are counted by their SEC owner id."""
    S, B, E = set(), set(), set(); vs = vp = vb = 0
    for t in trades:
        d = t[0]
        if not (s <= d <= e): continue
        if t[1] == "S":
            S.add(t[9]); vs += t[5] or 0; vp += (t[5] or 0) if t[6] else 0
            if len(t) > 20 and t[20]: E.add(t[9])
        elif t[1] == "P": B.add(t[9]); vb += t[5] or 0
    return [len(S), round(vs), round(vp), len(B), round(vb), len(E)]

def mil(v): return None if v is None else round(v / 1e6, 1)

# ---------- build ----------
def build(old):
    C = json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]
    capAt = json.load(open(os.path.join(ROOT, "data", "companies.json"))).get("generated_at")
    if isinstance(capAt, (int, float)): capAt = datetime.fromtimestamp(capAt / (1000 if capAt > 1e11 else 1), timezone.utc).strftime("%Y-%m-%d")
    capAt = str(capAt)[:10]
    tk = json.loads(get("https://www.sec.gov/files/company_tickers.json", max_age=7 * 86400))
    cikOf = {}
    for v in tk.values(): cikOf.setdefault(v["ticker"].upper().replace(".", "-"), v["cik_str"])
    co = {}   # cik -> company
    for c in C:
        k = cikOf.get(c["s"].upper())
        if not k: log("no CIK for", c["s"]); continue
        if k in co: co[k]["also"].append(c["s"]); co[k]["cap"] = max(co[k]["cap"], c.get("cap") or 0); continue   # a second share class: the list gives each class the whole company's value, so never add them
        co[k] = {"s": c["s"], "n": c["n"].replace(" (Class A)", "").replace(" (Class B)", ""), "sec": c.get("sec"), "cap": c.get("cap") or 0, "also": []}
    ins = {}; insMeta = {}
    try:
        I = json.load(open(os.path.join(ROOT, "data", "insiders.json"))); insMeta = {"since": I["since"], "asOf": I["asOf"]}
        for k, c in co.items():
            try: ins[k] = json.load(open(os.path.join(ROOT, "data", "insiders", c["s"] + ".json")))["trades"]
            except Exception: pass
    except Exception as e: log("insiders data not available:", repr(e))
    raw, fails = {}, 0
    oldrows = {r["cik"]: r for r in (old or {}).get("rows", [])}
    def facts(k):
        f = json.loads(get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{k:010d}.json", max_age=5 * 86400))["facts"]
        return f.get("us-gaap", {}), f.get("dei", {})
    for i, k in enumerate(sorted(co)):
        try:
            g, dei = facts(k)
            if k in PRED:      # a new holding company: put the predecessor's older filings underneath
                pg, pd = facts(PRED[k])
                for src, dst in ((pg, g), (pd, dei)):
                    for t, v in src.items():
                        if t not in dst: dst[t] = v; continue
                        for u, L in v["units"].items(): dst[t]["units"][u] = L + dst[t]["units"].get(u, [])
            raw[k] = (g, dei)
        except Exception as e:
            fails += 1; log("companyfacts", k, co[k]["s"], repr(e))
            if fails > 60: raise ValueError("too many SEC failures")
        if i % 100 == 99: log(i + 1, "companies read")
    today = date.today()
    rows, per = [], {}
    for k, c in co.items():
        if k not in raw:
            if k in oldrows: rows.append(oldrows[k])      # SEC failed for this one: keep last published
            continue
        g, dei = raw[k]
        cf = [k2 for k2 in merged(g, OCF) if k2[0]]
        bS, _, blast = series(g, BUY, fill=cf); dS = series(g, DIV, fill=cf)[0]
        oS = series(g, OCF, nonneg=False)[0]; sS = series(g, SBC)[0]
        stop = None
        # a company that bought most quarters, then its buyback tag simply stops before its latest cash-flow statement:
        # the trailing zeros are not trusted (it may use a company-made tag now), so those quarters are left blank
        lastcf = max((e for (st, e) in cf), default=None)
        if blast and lastcf and days(blast, lastcf) > 30:
            prev = [v[1] for e, v in sorted(bS.items()) if e <= blast][-8:]
            habit = len(prev) >= 6 and sum(1 for v in prev if v > 0) >= 5 and days(blast, lastcf) <= 1100
            # the equity statement still shows $100 million or more of shares bought back after the cash tag stopped
            later = any(x["end"] > blast and days(x["end"], lastcf) <= 1100 and x.get("start") and x["val"] >= 100e6 for t in EQ if t in g for x in g[t]["units"].get("USD", []))
            if habit or later:
                stop = blast; bS = {e: v for e, v in bS.items() if e <= blast}
        pl = place(set(oS) | set(bS) | set(dS))
        notes = [["unplaced", e] for e in sorted(set(oS) | set(bS)) if e not in pl and e >= "2021-01-01"]
        # a change of fiscal year: a transition report (10-KT) or a filed cash-flow period of about four months
        kt = {(x.get("start"), x["end"]) for t in OCF if t in g for x in g[t]["units"].get("USD", []) if x.get("start") and x["end"] >= "2021-01-01"
              and (str(x.get("form", "")).startswith("10-KT") and 100 < days(x["start"], x["end"]) < 330 or 115 <= days(x["start"], x["end"]) <= 130)}
        if kt: notes.append(["transition"] + list(max(kt, key=lambda k: k[1])))      # the latest one (earlier ones are its comparative columns)
        per[k] = {"b": bycal(bS, pl), "d": bycal(dS, pl), "o": bycal(oS, pl), "sb": bycal(sS, pl), "bf": bS, "lastcf": lastcf, "df": dS, "sf": sS, "of": oS}
        pts = instants(g["CommonStockSharesOutstanding"]["units"].get("shares", [])) if "CommonStockSharesOutstanding" in g else []
        src = "bs"
        if not pts or days(pts[-1][0], today.isoformat()) > 400 or len(c["also"]):
            p2 = instants(dei["EntityCommonStockSharesOutstanding"]["units"].get("shares", [])) if "EntityCommonStockSharesOutstanding" in dei else []
            if p2 and (not pts or p2[-1][0] > pts[-1][0]): pts, src = p2, "cover"
        r = {"s": c["s"], "n": c["n"], "sec": c["sec"], "cik": k, "cap": round(c["cap"] / 1e6)}
        if c["also"]: r["also"] = c["also"]
        tags = sorted({v[2] for v in bS.values()} - {""})
        if stop: r["stop"] = stop
        if notes: r["notes"] = notes
        if tags != [BUY[0]]: r["tag"] = tags
        sc = share_change(pts)
        if pts and days(pts[-1][0], today.isoformat()) > 400: r["shWhy"] = "stale"
        elif pts: r["shNow"] = [pts[-1][0], pts[-1][1]]
        if "shWhy" in r: pass
        elif sc and sc[2] == "break": r["shWhy"] = "break"
        elif sc: r["shThen"] = [sc[0][0], sc[0][1]]; r["sh5"] = sc[2]
        else: r["shWhy"] = "short" if pts else "none"
        if src == "cover": r["shSrc"] = "cover"
        r["_pts"] = unsplit(pts)[0] if pts else []
        ann = [e for (st, e) in merged(g, OCF) if st and days(st, e) > 350]
        r["fy"] = int(max(ann)[5:7]) if ann else None
        if k in ins: r["_ins"] = ins[k]
        rows.append(r)
    # the last calendar quarter that at least 85% of companies have filed
    allq = sorted({q for v in per.values() for q in v["o"]})
    lastq = max(q for q in allq if sum(1 for v in per.values() if q in v["o"]) >= 0.85 * len(per))
    Q = qlist(FIRST, (int(lastq[:4]), int(lastq[5])))
    H = Q[-HQ:]
    def val(P, line, q):
        """A payment in a calendar quarter (zeros for a line absent from a filed statement are already in), or None."""
        v = P[line].get(q)
        return v[2] if v else None
    def tot(L): return mil(sum(L)) if None not in L else None
    for r in rows:
        if r["cik"] not in per: continue
        P = per[r["cik"]]
        r["q"] = [[None if v is None else round(v / 1e6) for v in (val(P, "b", q), val(P, "d", q), P["o"][q][2] if q in P["o"] else None)] for q in H]
        r["sc"] = []
        for q in H:
            lo, hi = qbounds(q); pts = [p for p in r["_pts"] if lo <= p[0] <= hi]
            r["sc"].append(round(pts[-1][1] / 1e6, 1) if pts else None)
        # the company's own four latest fiscal quarters, back to back, the newest ending no more than one quarter
        # before the newest calendar quarter most companies have filed
        F = sorted(P["bf"]); L4 = F[-4:]
        ok = len(L4) == 4 and all(qlen(days(x, y)) for x, y in zip(L4, L4[1:])) and L4[-1] >= qbounds(H[-2])[0]
        def ftot(S): return mil(sum(S[e][1] for e in L4)) if ok and all(e in S for e in L4) else None
        r["b4"], r["d4"], r["s4"] = ftot(P["bf"]), ftot(P["df"]), ftot(P["sf"])
        if ok: r["b4e"] = L4[-1]
        elif r.get("stop"): r["b4why"] = "stop"
        elif (P["lastcf"] or "") < qbounds(H[-1])[0]: r["b4why"] = "late"
        else: r["b4why"] = "gap"
        r["b20"] = tot([val(P, "b", q) for q in H])
        r["s20"] = tot([P["sb"][q][2] if q in P["sb"] else None for q in H])
        # insiders: each of the company's own fiscal quarters that lies wholly inside the insiders' 12-month window
        r["ins"] = []
        if "_ins" in r and insMeta:
            cal = {v[1]: q for q, v in P["o"].items()}
            for e, (st, v, t) in sorted(P["of"].items()):
                if st >= insMeta["since"] and e <= insMeta["asOf"] and e in cal:
                    r["ins"].append([cal[e], st, e, mil(P["bf"][e][1]) if e in P["bf"] else None] + insider_q(r["_ins"], st, e))
    for r in rows: r.pop("_pts", None); r.pop("_ins", None)
    # index history: a fixed set of companies with every quarter known from FIRST to lastq
    keep = [k for k, P in per.items() if all(val(P, "b", q) is not None and val(P, "d", q) is not None for q in Q)]
    log("fixed set", len(keep), "companies over", len(Q), "quarters")
    if len(keep) < 250: raise ValueError(f"fixed set only {len(keep)}")
    A = {"buy": [], "div": [], "set": len(keep)}
    for q in Q:
        A["buy"].append(round(sum(val(per[k], "b", q) for k in keep) / 1e9, 2))
        A["div"].append(round(sum(val(per[k], "d", q) for k in keep) / 1e9, 2))
    rows.sort(key=lambda r: -(r.get("b4") or 0))
    return {"lastQ": lastq, "quarters": Q, "hq": H, "agg": A, "rows": rows, "capAt": capAt, "insiders": insMeta,
            "noTag": sum(1 for r in rows if not r.get("tag")), "companies": len(rows)}

def selfcheck():
    F = [{"start": "2024-01-01", "end": "2024-03-31", "val": 10, "filed": "2024-05-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-06-30", "val": 25, "filed": "2024-08-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-09-30", "val": 45, "filed": "2024-11-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-12-31", "val": 70, "filed": "2025-02-01", "form": "10-K"},
         {"start": "2024-01-01", "end": "2024-06-30", "val": 27, "filed": "2025-08-01", "form": "10-Q"},   # restated a year later
         {"start": "2024-01-01", "end": "2024-12-31", "val": 99, "filed": "2025-02-01", "form": "8-K"}]    # not a 10-K/10-Q
    P = latest(F)
    assert P[("2024-01-01", "2024-06-30")] == 27 and P[("2024-01-01", "2024-12-31")] == 70
    q = quarters(P)
    assert q["2024-03-31"] == ("2024-01-01", 10) and q["2024-06-30"] == ("2024-04-01", 17)
    assert q["2024-09-30"] == ("2024-07-01", 18) and q["2024-12-31"] == ("2024-10-01", 25)
    assert 10 + 17 + 18 + 25 == 70                                   # the four quarters add back to the year
    # a fiscal year ending in late September (Apple-like), with a missing nine-month figure: Q3 and Q4 stay blank
    G = latest([{"start": "2023-10-01", "end": "2023-12-30", "val": 20, "filed": "2024-02-01", "form": "10-Q"},
                {"start": "2023-10-01", "end": "2024-03-30", "val": 44, "filed": "2024-05-01", "form": "10-Q"},
                {"start": "2023-10-01", "end": "2024-09-28", "val": 95, "filed": "2024-11-01", "form": "10-K"}])
    g = quarters(G)
    assert g["2024-03-30"] == ("2023-12-31", 24) and "2024-06-29" not in g and "2024-09-28" not in g
    assert calq("2023-12-30") == "2023Q4" and calq("2024-01-28") == "2023Q4" and calq("2024-03-31") == "2024Q1" and calq("2024-07-06") == "2024Q2"
    cs = {"X": {"units": {"USD": [{"start": "2024-09-02", "end": e, "val": v, "filed": "2025-10-01", "form": "10-Q"} for e, v in
          (("2024-11-24", 10), ("2025-02-16", 20), ("2025-05-11", 30), ("2025-08-31", 45))]}}}
    cq = series(cs, ["X"])[0]; pc = place(cq)                     # Costco-like 12-12-12-16 week quarters
    assert [(pc[e], cq[e][1]) for e in sorted(cq)] == [("2024Q4", 10), ("2025Q1", 10), ("2025Q2", 10), ("2025Q3", 15)]
    # every placed quarter sits in calq(its end), or one step later only when its own slot is shared and the next is free
    for e, k in pc.items(): assert k == calq(e) or (k == nextq(calq(e)) and sum(calq(x) == calq(e) for x in pc) == 2)
    # no cascade: one collision moves one quarter; the quarters after it keep their own slots
    pl = place(["2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31", "2025-03-30", "2025-04-06", "2025-06-29", "2025-09-28"])
    assert pl["2025-06-29"] == "2025Q2" and pl["2025-09-28"] == "2025Q3" and "2025-04-06" not in pl
    assert nextq("2025Q4") == "2026Q1"
    assert qlen(91) and qlen(112) and not qlen(121) and not qlen(105)
    # a year-to-date figure tagged at 03-28 in one filing and 04-04 in the next is one period, not two quarters
    dup = latest([{"start": "2024-01-01", "end": "2024-03-28", "val": 5, "filed": "2024-05-01", "form": "10-Q"},
                  {"start": "2024-01-01", "end": "2024-04-04", "val": 6, "filed": "2025-05-01", "form": "10-Q"}])
    assert dup == {("2024-01-01", "2024-04-04"): 6}
    # a stray three-month figure is not used where the year-to-date difference exists; a year that does not add up is dropped
    ups = latest([{"start": "2025-01-01", "end": "2025-03-31", "val": 10, "filed": "2025-05-01", "form": "10-Q"},
                  {"start": "2025-01-01", "end": "2025-06-30", "val": 20, "filed": "2025-08-01", "form": "10-Q"},
                  {"start": "2025-04-01", "end": "2025-06-30", "val": 999, "filed": "2025-08-01", "form": "10-Q"},
                  {"start": "2025-01-01", "end": "2025-09-30", "val": 30, "filed": "2025-11-01", "form": "10-Q"},
                  {"start": "2025-01-01", "end": "2025-12-31", "val": 40, "filed": "2026-02-01", "form": "10-K"}])
    uq = quarters(ups); assert uq["2025-06-30"][1] == 10 and not year_ok(ups, uq)
    uq["2025-06-30"] = ("2025-04-01", 999); ups = {k: v * 1e6 for k, v in ups.items()}; uq = {k: (a, b * 1e6) for k, (a, b) in uq.items()}
    assert year_ok(ups, uq) == {"2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31"}
    assert qlist((2024, 3), (2025, 2)) == ["2024Q3", "2024Q4", "2025Q1", "2025Q2"]
    assert qbounds("2024Q4") == ("2024-10-01", "2024-12-31") and qbounds("2025Q1") == ("2025-01-01", "2025-03-31")
    pts = [("2020-12-31", 1000), ("2022-12-31", 950), ("2025-12-31", 900)]
    assert share_change(pts) == (("2020-12-31", 1000), ("2025-12-31", 900), -10.0)
    assert share_change([("2020-12-31", 1000), ("2023-06-30", 4000), ("2025-12-31", 3800)]) == (("2020-12-31", 4000), ("2025-12-31", 3800), -5.0)   # 4-for-1 split
    assert share_change([("2020-12-31", 1000), ("2023-06-30", 1700), ("2025-12-31", 1650)])[2] == "break"     # not a whole ratio
    assert unsplit([("2020-12-31", 900), ("2021-12-31", 300)]) == ([("2020-12-31", 300), ("2021-12-31", 300)], False)   # 1-for-3
    gg = {"A": {"units": {"USD": [{"start": "2024-01-01", "end": "2024-03-31", "val": 5, "filed": "2024-05-01", "form": "10-Q"}]}},
          "B": {"units": {"USD": [{"start": "2024-01-01", "end": "2024-06-30", "val": 12, "filed": "2024-08-01", "form": "10-Q"}]}}}
    assert series(gg, ["A", "B"])[0]["2024-06-30"][1] == 7          # tag changed mid-year: six months (new tag) minus three (old)
    # line absent from the nine-month statement but in the full year: Q3 is zero, Q4 is the whole year
    ga = {"A": {"units": {"USD": [{"start": "2024-01-01", "end": "2024-12-31", "val": 40, "filed": "2025-02-01", "form": "10-K"}]}}}
    fl = [("2024-01-01", "2024-03-31"), ("2024-01-01", "2024-06-30"), ("2024-01-01", "2024-09-30"), ("2024-01-01", "2024-12-31")]
    sa = series(ga, ["A"], fill=fl)[0]
    assert sa["2024-03-31"][1] == 0 and sa["2024-09-30"][1] == 0 and sa["2024-12-31"][1] == 40
    assert share_change([("2023-12-31", 1000), ("2025-12-31", 900)]) is None
    T = [["2026-02-10", "S", "a", "", 1, 500, 1, "", "", "o1"], ["2026-02-11", "S", "b", "", 1, 300, 0, "", "", "o2", "", 0, 0, 0, "", "", 0, 0, [], "", 1],
         ["2026-02-12", "S", "a", "", 1, 200, 1, "", "", "o1"], ["2026-03-01", "P", "c", "", 1, 50, 0, "", "", "o3"],
         ["2026-04-02", "S", "d", "", 1, 900, 0, "", "", "o4"]]
    assert insider_q(T, "2026-01-01", "2026-03-31") == [2, 1000, 700, 1, 50, 1]
    assert mil(1234567) == 1.2 and mil(None) is None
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
        log("buybacks failed, keeping the last published file:", repr(e)); return
    if not out.get("rows") or not out["agg"]["buy"]: log("empty block: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    from zoneinfo import ZoneInfo
    out["readET"] = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")      # the date shown on the page
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, out["lastQ"], len(out["rows"]), "companies,", round(os.path.getsize(OUT) / 1024), "KB in", round(time.time() - t0), "s")

if __name__ == "__main__": main()
