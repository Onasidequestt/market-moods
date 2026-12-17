#!/usr/bin/env python3
"""Writes data/narrow-market.json for research/narrow-market.html. Standard library only.

How much of the S&P 500 sits in a few large companies, and how much of its move they made.

Sources
  SSGA (State Street)  https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx
             SPY's holdings, published each business day: name, ticker, weight (% of the fund), shares held. SPY holds
             the S&P 500 companies in index proportions, so its weights stand in for the index's. An xlsx file is a zip of
             XML sheets; it is read with zipfile and xml.etree. Rows without a plain ticker (cash "US DOLLAR", a
             contingent value right such as "2602335D") are dropped and the stock weights rescaled to add to 100.
  Yahoo      https://query1.finance.yahoo.com/v8/finance/chart/{SYM}?interval=1d&period1=..&period2=..&events=div,split
             daily close (split-adjusted) and adjclose (split- and dividend-adjusted) for SPY, RSP (Invesco S&P 500 Equal
             Weight fund, since 2003) and each company held by SPY. One request per symbol, 8 s timeout, one try,
             0.3 s pause, the run stops asking after 60 failures. Cached on disk for 12 hours when NM_CACHE (default
             ~/marketmoods-narrow-market/cache) exists. Tickers with a dot (BRK.B) are asked for with a dash (BRK-B).
  data/companies.json  the site's S&P 500 list, used only for the plain company names.

Blocks written
  now     the ten largest companies in SPY today. Share classes of one company are added together
          (GOOGL+GOOG, FOXA+FOX, NWSA+NWS).
  record  [date, top-ten share, largest share, companies] for each SSGA file this fetcher has read. The page's own
          record, growing from the first run; there is no free official history of index weights.
  funds   SPY against RSP: month-end growth of $1 (adjclose, so dividends are in), calendar-year total returns, and
          this year so far.
  years   for each calendar year: of today's members that traded the whole year, how many had a higher total return
          than SPY (same first and last day: the last close of the year before and the last close of the year).
          Today's members only: companies removed from the index along the way are missing.
  ytd     this year so far, on PRICE change (dividends left out, on both sides): each company's estimated weight at the
          start of the year (today's SSGA weight rolled back by its own price change since the year began, rescaled to 100
          among today's members), its price change, and contribution = start weight x price change. SPY's price change minus
          the sum is the remainder (share counts changing, companies joining or leaving, SPY's fee, estimated weights).
          spy/rsp are total returns (dividends in), as in the funds block.

Incremental: completed years already in the JSON are kept; each run asks Yahoo for about the last two years only
(the year so far plus the last full year). --full asks for everything since 2002. A source that fails keeps the last
published block. The file is written only when something changed.

usage: fetch.py [--selfcheck] [--full]
"""
import hashlib, io, re, json, os, statistics, sys, time, urllib.request, zipfile
import xml.etree.ElementTree as XET
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "narrow-market.json")
COS = os.path.join(ROOT, "data", "companies.json")
CACHE = os.environ.get("NM_CACHE") or os.path.expanduser("~/marketmoods-narrow-market/cache")
USE_CACHE = os.path.isdir(CACHE)
ET = ZoneInfo("America/New_York")
SSGA = "https://www.ssga.com/us/en/intermediary/library-content/products/fund-data/etfs/us/holdings-daily-us-en-spy.xlsx"
YURL = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&period1={p1}&period2={p2}&events=div,split"
FIRST_YEAR = 2004                     # RSP began trading 1 May 2003: 2004 is its first full calendar year
CLASS = {"GOOG": "GOOGL", "FOX": "FOXA", "NWS": "NWSA"}   # second share class -> the company's main ticker
UA = {"User-Agent": "Mozilla/5.0 market-moods"}

def log(*a): print(*a, file=sys.stderr, flush=True)

# ---------- downloads ----------
def cpath(key): return os.path.join(CACHE, hashlib.sha1(key.encode()).hexdigest())

def cached(key, max_age):
    p = cpath(key)
    if USE_CACHE and os.path.exists(p) and time.time() - os.path.getmtime(p) < max_age: return open(p, "rb").read()
    return None

def save(key, b):
    if USE_CACHE: open(cpath(key), "wb").write(b)

_yfail = [0]
def yahoo(sym, p1, p2):
    """{date: (close, adjclose)} for finished sessions. One try, 8 s timeout, 0.3 s pause."""
    key = "y|" + sym + "|" + str(p1)
    b = cached(key, 12 * 3600)
    if b is None:
        if _yfail[0] >= 60: raise RuntimeError("Yahoo: too many failures this run")
        time.sleep(0.3)
        try:
            b = urllib.request.urlopen(urllib.request.Request(YURL.format(sym=sym, p1=p1, p2=p2), headers=UA), timeout=8).read()
            json.loads(b)["chart"]["result"][0]["timestamp"]
        except Exception:
            _yfail[0] += 1; raise
        save(key, b)
    return rows(json.loads(b)["chart"]["result"][0])

def rows(res):
    q, adj, out = res["indicators"]["quote"][0], res["indicators"]["adjclose"][0]["adjclose"], {}
    for t, c, a in zip(res["timestamp"], q["close"], adj):
        if c and a: out[datetime.fromtimestamp(t, ET).date()] = (c, a)
    last = (res.get("meta") or {}).get("regularMarketTime")      # today's bar only once the session is over
    if out:
        d = max(out)
        if d >= datetime.now(ET).date() and (last is None or datetime.fromtimestamp(last, ET) < datetime(d.year, d.month, d.day, 16, tzinfo=ET)):
            out.pop(d)
    return out

# ---------- SSGA holdings ----------
M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
def xlsx_rows(b):
    """Rows of the first sheet as {column letter: text}."""
    z = zipfile.ZipFile(io.BytesIO(b))
    ss = [] if "xl/sharedStrings.xml" not in z.namelist() else [
        "".join(t.text or "" for t in si.iter(M + "t")) for si in XET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si")]
    out = []
    for row in XET.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(M + "row"):
        r = {}
        for c in row.findall(M + "c"):
            v = c.find(M + "v"); x = v.text if v is not None else "".join(t.text or "" for t in c.iter(M + "t"))
            if c.get("t") == "s": x = ss[int(x)]
            r["".join(ch for ch in c.get("r") if ch.isalpha())] = x or ""
        out.append(r)
    return out

def holdings(b):
    """(as-of date, [(ticker, SSGA name, weight %)]) with stock weights rescaled to add to 100."""
    rs = xlsx_rows(b); asof = None
    for r in rs[:6]:
        if r.get("A", "").startswith("Holdings:"): asof = datetime.strptime(r.get("B", "").replace("As of", "").strip(), "%d-%b-%Y").date()
    hdr = next(i for i, r in enumerate(rs) if r.get("A") == "Name" and r.get("E") == "Weight")
    hs = []
    for r in rs[hdr + 1:]:
        t = r.get("B", "").strip()
        if not t: break
        try: w = float(r["E"])
        except Exception: continue
        if t.replace(".", "").isalpha() and t.upper() == t and r.get("H", "USD") == "USD": hs.append((t.replace(".", "-"), r.get("A", "").strip(), w))
    tot = sum(w for _, _, w in hs)
    return asof, [(t, n, 100 * w / tot) for t, n, w in hs]

def plain(n):
    """'Alphabet Inc. (Class A)' -> 'Alphabet Inc.'; 'Lilly (Eli)' -> 'Eli Lilly'; 'Coca-Cola Company (The)' -> 'The Coca-Cola Company'."""
    n = re.sub(r" \(Class [A-Z]\)$", "", n)
    m = re.match(r"(.*) \(([^()]+)\)$", n)
    return f"{m.group(2)} {m.group(1)}" if m else n

def company(t): return CLASS.get(t, t)

def top_companies(hs):
    """[(main ticker, combined weight)] largest first, share classes added together."""
    g = {}
    for t, _, w in hs: g[company(t)] = g.get(company(t), 0) + w
    return sorted(g.items(), key=lambda x: -x[1])

# ---------- arithmetic ----------
def r4(x): return None if x is None else round(x, 4)

def on_or_before(px, d):
    ks = [k for k in px if k <= d]
    return max(ks) if ks else None

def year_ends(cal):
    """{year: last trading day of that year} from a sorted calendar."""
    out = {}
    for d in cal: out[d.year] = d
    return out

def total_return(px, a, b):
    """Total return in % from close a to close b (both must be in px), from adjclose."""
    return 100 * (px[b][1] / px[a][1] - 1)

def whole_period(px, cal, a, b, slack=5):
    """Traded the whole period: prices on both end days and on all but `slack` of the trading days between."""
    if a not in px or b not in px: return False
    days = [d for d in cal if a <= d <= b]
    return sum(1 for d in days if d in px) >= len(days) - slack

def beat_year(prices, spy, cal, y, ends):
    """(n companies, n that beat SPY, SPY %, median %) for calendar year y (so far, if y is the current year)."""
    a, b = ends.get(y - 1), ends.get(y)
    if a is None or b is None: return None
    s = total_return(spy, a, b); rs = []
    for t, px in prices.items():
        if whole_period(px, cal, a, b): rs.append(total_return(px, a, b))
    if not rs: return None
    return [y, len(rs), sum(1 for r in rs if r > s), r4(s), r4(statistics.median(rs)), r4(statistics.mean(rs)), a.isoformat(), b.isoformat()]

def start_weights(w_now, growth):
    """w_now: {t: weight today}; growth: {t: price today / price at start}. Weight at start  ∝  w_now / growth, rescaled to
    100 over the companies with a start price (a company's share of the index changes with its price relative to the rest)."""
    raw = {t: w / growth[t] for t, w in w_now.items() if growth.get(t)}
    tot = sum(raw.values())
    return {t: 100 * v / tot for t, v in raw.items()}

def contributions(w0, tr):
    """{t: percentage points of the index's return} = start weight (%) x total return (%) / 100."""
    return {t: w0[t] * tr[t] / 100 for t in w0 if t in tr}

# ---------- selfcheck ----------
def selfcheck():
    # xlsx: a tiny synthetic workbook with shared strings, a cash line and a CVR line
    sst = '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + "".join(f"<si><t>{x}</t></si>" for x in
          ["Holdings:", "As of 15-Dec-2026", "Name", "Ticker", "Weight", "Local Currency", "APPLE INC", "AAPL", "USD", "US DOLLAR", "-", "CVR", "2602335D", "BRK B", "BRK.B", "ALPHABET C", "GOOG", "ALPHABET A", "GOOGL"]) + "</sst>"
    def c(ref, v, s=True): return f'<c r="{ref}" t="s"><v>{v}</v></c>' if s else f'<c r="{ref}"><v>{v}</v></c>'
    sheet = ('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
             f'<row r="3">{c("A3",0)}{c("B3",1)}</row><row r="5">{c("A5",2)}{c("B5",3)}{c("E5",4)}{c("H5",5)}</row>'
             f'<row r="6">{c("A6",6)}{c("B6",7)}{c("E6","40",False)}{c("H6",8)}</row>'
             f'<row r="7">{c("A7",13)}{c("B7",14)}{c("E7","20",False)}{c("H7",8)}</row>'
             f'<row r="8">{c("A8",15)}{c("B8",16)}{c("E8","10",False)}{c("H8",8)}</row>'
             f'<row r="9">{c("A9",17)}{c("B9",18)}{c("E9","10",False)}{c("H9",8)}</row>'
             f'<row r="10">{c("A10",9)}{c("B10",10)}{c("E10","20",False)}{c("H10",8)}</row>'
             f'<row r="11">{c("A11",11)}{c("B11",12)}{c("E11","1E-6",False)}{c("H11",8)}</row>'
             '</sheetData></worksheet>')
    bio = io.BytesIO()
    with zipfile.ZipFile(bio, "w") as z: z.writestr("xl/sharedStrings.xml", sst); z.writestr("xl/worksheets/sheet1.xml", sheet)
    asof, hs = holdings(bio.getvalue())
    assert asof == date(2026, 12, 15)
    assert [t for t, _, _ in hs] == ["AAPL", "BRK-B", "GOOG", "GOOGL"]            # cash and CVR dropped, dot -> dash
    assert abs(sum(w for *_, w in hs) - 100) < 1e-9 and abs(hs[0][2] - 50) < 1e-9  # 40 of 80 stock weight
    tc = top_companies(hs)
    assert tc[0] == ("AAPL", 50) and tc[1][0] == "BRK-B" and abs(dict(tc)["GOOGL"] - 25) < 1e-9 and "GOOG" not in dict(tc)
    # start weights: A doubled, B flat. Today 2/3 and 1/3 -> at the start 1/2 and 1/2
    w0 = start_weights({"A": 200 / 3, "B": 100 / 3, "C": 5}, {"A": 2.0, "B": 1.0})
    assert abs(w0["A"] - 50) < 1e-9 and abs(w0["B"] - 50) < 1e-9 and "C" not in w0
    con = contributions(w0, {"A": 100.0, "B": 0.0})
    assert abs(con["A"] - 50) < 1e-9 and con["B"] == 0                             # the index rose 50%: all of it from A
    # a year: SPY +10%; X +20% (beats), Y +5%, Z missing on the last day (left out)
    cal = [date(2025, 12, 31), date(2026, 1, 2), date(2026, 6, 1), date(2026, 12, 31)]
    spy = {d: (1, v) for d, v in zip(cal, [100, 101, 105, 110])}
    pr = {"X": {d: (1, v) for d, v in zip(cal, [10, 11, 11, 12])}, "Y": {d: (1, v) for d, v in zip(cal, [10, 10, 10, 10.5])},
          "Z": {d: (1, v) for d, v in zip(cal[:3], [10, 30, 40])}}
    b = beat_year(pr, spy, cal, 2026, year_ends(cal))
    assert b[1:3] == [2, 1] and abs(b[3] - 10) < 1e-9 and abs(b[4] - 12.5) < 1e-9
    assert whole_period(pr["X"], cal, cal[0], cal[3]) and not whole_period(pr["X"], cal, cal[0], cal[3], slack=-1)
    assert beat_year(pr, spy, cal, 2027, year_ends(cal)) is None
    assert abs(total_return(spy, cal[0], cal[3]) - 10) < 1e-9
    assert plain("Lilly (Eli)") == "Eli Lilly" and plain("Alphabet Inc. (Class C)") == "Alphabet Inc." and plain("Coca-Cola Company (The)") == "The Coca-Cola Company"
    print("selfcheck ok")

# ---------- main ----------
def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    full = "--full" in sys.argv
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    out = {k: old.get(k) for k in ("now", "record", "funds", "years", "ytd")}
    today = datetime.now(ET).date()
    names = {c["s"]: plain(c["n"]) for c in json.load(open(COS))["companies"]}

    # 1. SSGA holdings
    hs = None
    try:
        b = cached("ssga|" + today.isoformat(), 6 * 3600)
        if b is None:
            b = urllib.request.urlopen(urllib.request.Request(SSGA, headers=UA), timeout=30).read(); save("ssga|" + today.isoformat(), b)
        asof, hs = holdings(b)
        if len(hs) < 480 or asof is None: raise ValueError(f"only {len(hs)} holdings, as of {asof}")
    except Exception as e:
        log("SSGA failed, kept old weights:", e); hs = None
    def nm(t, fallback): return names.get(t) or fallback.title()
    if hs:
        ssname = {t: n for t, n, _ in hs}
        tc = top_companies(hs)
        out["now"] = {"asOf": asof.isoformat(), "n": len(tc), "holdings": len(hs),
                      "top": [[t, nm(t, ssname[t]), r4(w)] + ([CLASS_INV[t]] if t in CLASS_INV else []) for t, w in tc[:10]],
                      "top10": r4(sum(w for _, w in tc[:10])), "top1": r4(tc[0][1]), "top50": r4(sum(w for _, w in tc[:50])),
                      "half": next(i + 1 for i in range(len(tc)) if sum(w for _, w in tc[:i + 1]) >= 50),
                      "median": r4(statistics.median(w for _, w in tc)), "even": r4(100 / len(tc))}
        rec = [r for r in (out["record"] or []) if r[0] != asof.isoformat()]
        rec.append([asof.isoformat(), r4(sum(w for _, w in tc[:10])), r4(tc[0][1]), len(tc)])
        out["record"] = sorted(rec)

    # 2. prices
    y0 = FIRST_YEAR - 1 if full or not out["years"] else today.year - 2
    p1 = int(datetime(y0, 12, 1, tzinfo=ET).timestamp()); p2 = int(time.time())
    try:
        pf = int(datetime(2003, 4, 1, tzinfo=ET).timestamp()) if y0 <= FIRST_YEAR - 1 else p1   # funds: from RSP's first day
        spy, rsp = yahoo("SPY", pf, p2), yahoo("RSP", pf, p2)
        if len(spy) < 300 or len(rsp) < 300: raise ValueError("short history")
    except Exception as e:
        log("SPY/RSP prices failed, nothing new to write:", e); spy = None
    if spy is None:
        return finish(old, out)
    cal = sorted(d for d in spy if d in rsp); ends = year_ends(cal)
    last = cal[-1]

    # funds: needs the whole history; on an incremental run extend the stored months
    if y0 <= FIRST_YEAR - 1:
        start = min(cal); g = {}
        for d in cal: g[d.strftime("%Y-%m")] = d
        months = [[m, r4(spy[d][1] / spy[start][1]), r4(rsp[d][1] / rsp[start][1])] for m, d in sorted(g.items())]
        fy = []
        for y in range(FIRST_YEAR, last.year + 1):
            a, b2 = ends.get(y - 1), ends.get(y)
            if a and b2: fy.append([y, r4(total_return(spy, a, b2)), r4(total_return(rsp, a, b2))])
        out["funds"] = {"from": start.isoformat(), "to": last.isoformat(), "months": months, "years": fy}
    elif out["funds"]:
        F = out["funds"]
        # rebuild the months from the oldest month we have prices for, chaining onto the stored values
        keep = [m for m in F["months"] if m[0] < (date(y0 + 1, 1, 1)).strftime("%Y-%m")]
        anchor = keep[-1]; ad = ends[y0]
        g = {}
        for d in cal:
            if d > ad: g[d.strftime("%Y-%m")] = d
        F["months"] = keep + [[m, r4(anchor[1] * spy[d][1] / spy[ad][1]), r4(anchor[2] * rsp[d][1] / rsp[ad][1])] for m, d in sorted(g.items())]
        F["years"] = [y for y in F["years"] if y[0] <= y0] + [[y, r4(total_return(spy, ends[y - 1], ends[y])), r4(total_return(rsp, ends[y - 1], ends[y]))] for y in range(y0 + 1, last.year + 1) if y - 1 in ends and y in ends]
        F["to"] = last.isoformat()

    # company prices
    tickers = [t for t, _, _ in hs] if hs else [c[0] for c in (old.get("ytd") or {}).get("co", [])]
    if not tickers: log("no holdings list: not writing"); return finish(old, out)
    prices, fails = {}, []
    for i, t in enumerate(tickers):
        try: prices[t] = yahoo(t, p1, p2)
        except Exception as e: fails.append(t); log(t, "prices failed:", e)
        if i % 100 == 0: log(i, t)
    if len(fails) > 25: log("too many price failures:", len(fails), "- keeping old company blocks"); return finish(old, out)

    # years: one company per share class pair (the main ticker)
    main = {t: px for t, px in prices.items() if t not in CLASS}
    yrs = {y[0]: y for y in (out["years"] or []) if y[0] <= y0}
    for y in range(max(FIRST_YEAR, y0 + 1), last.year + 1):
        r = beat_year(main, spy, cal, y, ends)
        if r: yrs[y] = r
    out["years"] = [yrs[y] for y in sorted(yrs)]

    # this year so far
    if hs:
        a = ends.get(last.year - 1)
        asof_d = on_or_before(spy, date.fromisoformat(out["now"]["asOf"]))
        w_now, growth, tr = {}, {}, {}
        for t, n, w in hs:
            px = prices.get(t)
            w_now[t] = w
            if not px or a not in px or not whole_period(px, cal, a, last): continue
            ad = on_or_before(px, asof_d)
            if ad is None: continue
            growth[t] = px[ad][0] / px[a][0]
            tr[t] = 100 * (px[last][0] / px[a][0] - 1)          # price change only: the index's own move is a price move
        w0 = start_weights(w_now, growth); con = contributions(w0, tr)
        g = {}
        for t in con:
            k = company(t); e = g.setdefault(k, [0.0, 0.0, 0.0])     # start weight, contribution, weight now
            e[0] += w0[t]; e[1] += con[t]
        for t, w in w_now.items():
            if company(t) in g: g[company(t)][2] += w
        top10 = [t for t, _ in top_companies(hs)[:10]]
        spy_tr, rsp_tr = total_return(spy, a, last), total_return(rsp, a, last)
        spy_pr = 100 * (spy[last][0] / spy[a][0] - 1)
        sumc = sum(con.values())
        rest0 = sum(v[0] for k, v in g.items() if k not in top10); restc = sum(v[1] for k, v in g.items() if k not in top10)
        co = sorted([[k, nm(k, next(n for t, n, _ in hs if t == k) if any(t == k for t, _, _ in hs) else k), r4(v[2]), r4(v[0]), r4(100 * v[1] / v[0]), r4(v[1])] for k, v in g.items()], key=lambda x: -x[5])
        missing = sorted(company(t) for t in w_now if t not in con)
        out["ytd"] = {"from": a.isoformat(), "to": last.isoformat(), "weightsAsOf": out["now"]["asOf"], "spy": r4(spy_tr), "rsp": r4(rsp_tr), "spyPrice": r4(spy_pr),
                      "sum": r4(sumc), "remainder": r4(spy_pr - sumc), "top10": top10, "top10w0": r4(100 - rest0), "top10c": r4(sumc - restc),
                      "rest": r4(100 * restc / rest0), "n": len(g),
                      "missing": sorted(set(missing)), "missingW": r4(sum(w_now[t] for t in w_now if t not in con)), "co": co}
    if fails: log("price failures:", fails)
    finish(old, out)

CLASS_INV = {v: k for k, v in CLASS.items()}

def finish(old, out):
    for k in ("now", "funds", "years", "ytd"):
        if not out.get(k): log("block", k, "is empty: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in ("now", "record", "funds", "years", "ytd")):
        log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out["source"] = "SSGA SPY daily holdings (weights); Yahoo Finance daily prices (SPY, RSP and each company)"
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB")

if __name__ == "__main__": main()
