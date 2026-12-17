#!/usr/bin/env python3
"""Writes data/after-earnings.json for research/after-earnings.html. Standard library only.

For each S&P 500 company in data/companies.json: every quarterly results release of about the last three years, the
jump in its stock price at the first opening bell after the release, and what the stock did over the following days.

Sources
  SEC EDGAR   https://www.sec.gov/files/company_tickers.json (ticker -> CIK)
              https://data.sec.gov/submissions/CIK##########.json (+ the older pages it lists under filings.files)
              A results release must be filed as an 8-K with "Item 2.02 Results of Operations and Financial Condition".
              acceptanceDateTime is in UTC (checked: Apple's 4:30pm New York releases show 21:30Z in winter and
              20:30Z in summer; Walmart's 7am releases show 11:59Z / 10:59Z).
  Yahoo       https://query1.finance.yahoo.com/v8/finance/chart/{SYM}?interval=1d&period1=..&period2=..&events=div,split
              daily open and close, split-adjusted, plus adjclose (also dividend-adjusted). One request per company.
              stooq.com csv downloads were tried first: they now answer with a browser check page, not data.

Event rules (stated on the page). The 8-K's acceptance time is when it was filed, not always when the news came out.
  * form exactly "8-K" (amendments are skipped) with item 2.02 in its items, accepted on or after the start date.
  * Filings by one company less than 45 days apart: only the last is kept (earlier ones are early figures, such as
    Tesla's quarterly delivery counts, or a warning ahead of results).
  * Filed before 9:30am New York time on a trading day, or on a weekend or holiday: that next open is the first reaction.
  * Filed 9:30am to 4pm on a trading day: the news was out before the close, so the release came before the open that
    day (banks such as Citigroup file around 10am after a 7am release). A release made during trading would be mis-timed.
  * Filed 4pm or later on a trading day: after-the-close release (next open), unless at least two thirds of the
    company's (3 or more) such filings had a bigger opening gap that same morning than on the next one: then the
    company releases before the open and files late (Charles Schwab, about 4:15pm), and that morning's open is used.
  * The 8-K's reportDate field was tried and not used: it is sometimes days off (Netflix) or a typo (a year off).
  * Moves use adjusted prices: open x (adjclose / close). So a split or a dividend paid inside a window is not a move.
    The latest bar is used only if Yahoo's last regular-session trade was at or after 4pm (no partial days).
  * jump  = last close before the release -> first open after it
    day1  = that same close -> the first close after it
    k = 1, 5, 20, 60: the stock's move from that first close to the close k trading days later, and SPY's over the
    same days. The page shows stock minus SPY as the "market-adjusted" move. null while the window is still open.
  * PRED: companies that moved to a new holding company (new CIK) also read the old CIK.
  Stored as whole basis points (hundredths of a percent).

Incremental: events already in the JSON are kept. Prices are fetched only for companies with a new item-2.02 filing
or with a follow-up window still open. A source that fails keeps the last published numbers for that company.

usage: fetch.py [--selfcheck] [--full]
"""
import hashlib, json, math, os, statistics, sys, time, urllib.request
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "after-earnings.json")
COS = os.path.join(ROOT, "data", "companies.json")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("AE_CACHE") or os.path.expanduser("~/marketmoods-after-earnings/cache")
USE_CACHE = os.path.isdir(CACHE)
ET = ZoneInfo("America/New_York")
YEARS = 3
DUP_DAYS = 45
KS = [1, 5, 20, 60]
YURL = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&period1={p1}&period2={p2}&events=div,split"

def log(*a): print(*a, file=sys.stderr, flush=True)

# ---------- downloads ----------
_last_sec = [0.0]
def cached(url, max_age):
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest())
    if USE_CACHE and os.path.exists(p) and time.time() - os.path.getmtime(p) < max_age: return p, open(p, "rb").read()
    return p, None

def sec(url, max_age=12 * 3600):
    p, b = cached(url, max_age)
    if b is not None: return json.loads(b)
    wait = 0.36 - (time.time() - _last_sec[0])          # at most about 3 requests a second
    if wait > 0: time.sleep(wait)
    err = None
    for i in range(3):
        try:
            _last_sec[0] = time.time()
            b = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": SEC_UA}), timeout=30).read()
            if USE_CACHE: open(p, "wb").write(b)
            return json.loads(b)
        except Exception as e:
            err = e; time.sleep(1.5 * (i + 1))
    raise err

_yfail = [0]
def yahoo(sym, p1, p2):
    """One try, 8 s timeout, 0.3 s pause, gives up for the run after 60 failures. Cached on disk for 12 hours."""
    url = YURL.format(sym=sym, p1=p1, p2=p2)
    p, b = cached(url.rsplit("&period2", 1)[0] + "|" + sym, 12 * 3600)
    if b is None:
        if _yfail[0] >= 60: raise RuntimeError("Yahoo: too many failures this run")
        time.sleep(0.3)
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-moods"}), timeout=8).read()
            json.loads(b)["chart"]["result"][0]["timestamp"]
        except Exception:
            _yfail[0] += 1; raise
        if USE_CACHE: open(p, "wb").write(b)
    return rows(json.loads(b)["chart"]["result"][0])

def rows(res):
    """{date: (adjusted open, adjusted close)}; adjusted = split- and dividend-adjusted (open scaled by adjclose/close)."""
    q, adj, out = res["indicators"]["quote"][0], res["indicators"]["adjclose"][0]["adjclose"], {}
    for t, o, c, a in zip(res["timestamp"], q["open"], q["close"], adj):
        if not o or not c or not a: continue
        out[datetime.fromtimestamp(t, ET).date()] = (o * a / c, a)
    # a bar is final only once the session is over: drop the latest one unless its last trade came at or after 4pm
    last = (res.get("meta") or {}).get("regularMarketTime")
    if out:
        d = max(out)
        if last is None or datetime.fromtimestamp(last, ET) < datetime(d.year, d.month, d.day, 16, tzinfo=ET):
            if d >= datetime.now(ET).date(): out.pop(d)
    return out

# ---------- events ----------
def when(acc_utc):
    """acceptanceDateTime -> New York datetime."""
    return datetime.strptime(acc_utc[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).astimezone(ET)

def react(ny, cal):
    """For a release whose time is known (ny): (index of the first trading day whose open can react, 'b' before the open /
    'a' after the close). (None, x) if that day is not in the calendar yet."""
    d, hm = ny.date(), ny.hour * 60 + ny.minute
    timing = "b" if d in cal_set(cal) and hm < 570 else "a"
    return first_on_or_after(cal, d if timing == "b" else d + timedelta(days=1)), timing

def release(ny, cal):
    """Is the 8-K's filing time a usable release time? Returns (release date, kind):
      t    filed before 9:30am on a trading day, or on a weekend or holiday: the news was out before the next open
      day  filed between 9:30am and 4pm on a trading day: the news was out before the close, so it was not an after-the-
           close release. Almost always released before the open and filed later (Citigroup files around 10am): counted
           as a before-the-open release that day. A release made during trading would be mis-timed here (rare).
      amb  filed at 4pm or later on a trading day. Some companies release before the open and file hours later (Charles
           Schwab around 4:15pm); most release after the close and file within minutes. See habit()."""
    d, hm = ny.date(), ny.hour * 60 + ny.minute
    if d not in cal_set(cal) or hm < 570: return d, "t"
    return d, ("day" if hm < 945 else "amb")

def gap(i, cal, px):
    if i is None or i < 1 or i >= len(cal) or cal[i] not in px or cal[i - 1] not in px: return None
    return abs(px[cal[i]][0] / px[cal[i - 1]][1] - 1)

def votes(rels, cal, px):
    """For each 'amb' filing on day D: 'b' if the stock's opening gap on D was larger than on the next trading day, else 'a'."""
    out = []
    for r, kind, ny, *_ in rels:
        if kind != "amb": continue
        i = first_on_or_after(cal, r); gb, ga = gap(i, cal, px), gap(None if i is None else i + 1, cal, px)
        if gb is not None and ga is not None: out.append("b" if gb > ga else "a")
    return out

def habit(v):
    """A company's usual release time for filings made at 4pm or later. Most such filings follow an after-the-close release
    within minutes, so 'a' unless at least two thirds of at least three of its filings point to a before-the-open release
    (bigger opening gap that same morning than the next one). Charles Schwab is the clear case in the S&P 500."""
    return "b" if len(v) >= 3 and 3 * v.count("b") >= 2 * len(v) else "a"

def place(rel, ny, kind, cal, px, hab):
    """(index of the reaction day, 'b'|'a', how) or (None, ...). how: f = filing time, d = filed during the session, h = filed at 4pm or later,
    timed by the company's habit (see habit())."""
    if kind == "t": i, tm = react(ny, cal); return i, tm, "f"
    if kind == "w": return first_on_or_after(cal, rel + timedelta(days=1)), "a", "w"
    i = first_on_or_after(cal, rel)
    if kind == "day": return i, "b", "d"
    tm, how = hab, "h"
    if tm == "a": i = None if i is None or i + 1 >= len(cal) else i + 1
    return i, tm, how

_cs = {}
def cal_set(cal):
    k = id(cal)
    if k not in _cs: _cs[k] = set(cal)
    return _cs[k]

def first_on_or_after(cal, d):
    lo, hi = 0, len(cal)
    while lo < hi:
        m = (lo + hi) // 2
        if cal[m] < d: lo = m + 1
        else: hi = m
    return lo if lo < len(cal) else None

PURE = {"2.02", "9.01"}
def dedupe(fl):
    """fl: [(release date, kind, ny, items)]. Filings less than DUP_DAYS after the first filing of a cluster belong to that
    cluster; one is kept per cluster, by these tests in order:
      1. the most anniversaries: other item-2.02 filings by the company within 12 days of the same date 1, 2 or 3 years
         earlier or later. Results come at the same point of each year; a one-off (a deal, a warning) does not.
      2. an original 8-K over an amendment (8-K/A; used only when a company tagged its results on the amendment).
      3. a filing whose items are only 2.02 (and 9.01, the exhibits) over one that also reports other news
         (Honeywell's Jun 2024 deal 8-K was also tagged 2.02).
      4. the last (earlier ones are early figures: Tesla files its quarterly deliveries under 2.02 three weeks ahead)."""
    days = [f[0] for f in fl]
    def anniv(d): return sum(1 for o in days for k in (-3, -2, -1, 1, 2, 3) if abs((o - d).days - 365.25 * k) <= 12)
    out, cl = [], []
    def pick():
        if cl: out.append(max(cl, key=lambda f: (anniv(f[0]), "A" not in f[3], set(f[3]) <= PURE, f[0], f[2])))
    for f in sorted(fl, key=lambda x: (x[0], x[2])):
        if cl and (f[0] - cl[0][0]).days >= DUP_DAYS: pick(); cl = []
        cl.append(f)
    pick()
    # Results come about a quarter apart. Two kept filings under 60 days apart: drop the one without the yearly rhythm;
    # if both or neither have it, keep both only if at least 50 days apart (a late-February annual report followed by a
    # late-April first quarter is normal), else drop the earlier (a preliminary figure).
    i = 0
    while i + 1 < len(out):
        a, b = out[i], out[i + 1]
        g = (b[0] - a[0]).days
        if g < 60:
            na, nb = anniv(a[0]) > 0, anniv(b[0]) > 0
            if na != nb: out.pop(i if nb else i + 1); i = max(0, i - 1); continue
            if g < 50: out.pop(i); i = max(0, i - 1); continue
        i += 1
    return out

def bp(x): return None if x is None else int(round(x * 10000))

def measure(i, cal, px, spy):
    """[jump, day1, s1, s5, s20, s60, m1, m5, m20, m60] in basis points, or None if prices are missing.
    i: index in cal of the reaction day. px, spy: {date: (adj open, adj close)}."""
    if i is None or i < 1: return None
    d0, d = cal[i - 1], cal[i]
    if d0 not in px or d not in px or d not in spy: return None
    c0, o, c = px[d0][1], px[d][0], px[d][1]
    out = [bp(o / c0 - 1), bp(c / c0 - 1)]
    st, mk = [], []
    for k in KS:
        j = i + k
        if j < len(cal) and cal[j] in px and cal[j] in spy:
            st.append(bp(px[cal[j]][1] / c - 1)); mk.append(bp(spy[cal[j]][1] / spy[d][1] - 1))
        else: st.append(None); mk.append(None)
    return out + st + mk

# ---------- per company ----------
# A company that moved its listing to a new holding company files under a new CIK; its earlier reports are under the old one.
# Berkshire Hathaway publishes results on a Saturday morning and files the 8-K days later (in May, with the meeting vote).
WEEKEND = {"BRK-B"}
def weekend(ny):
    d = ny.date(); return d - timedelta(days=(d.weekday() - 5) % 7)   # the Saturday on or before the filing

PRED = {"XOM": [34088], "FERG": [1832433]}

def filings_202(ciks, start):
    """[(ny acceptance datetime, items)] for 8-K item 2.02 since start, from every page that reaches back that far."""
    out = []
    for cik in ciks:
        s = sec(f"https://data.sec.gov/submissions/CIK{cik:010d}.json")
        pages = [s["filings"]["recent"]]
        for f in s["filings"].get("files", []):
            if pages[-1]["filingDate"] and min(pages[-1]["filingDate"]) <= start.isoformat(): break
            pages.append(sec("https://data.sec.gov/submissions/" + f["name"], max_age=30 * 86400))
        for r in pages:
            for i, form in enumerate(r["form"]):
                if form in ("8-K", "8-K/A") and "2.02" in (r["items"][i] or "").split(",") and r["filingDate"][i] >= start.isoformat():
                    out.append((when(r["acceptanceDateTime"][i]), tuple(sorted(x for x in r["items"][i].split(",") if x)) + (("A",) if form == "8-K/A" else ())))
    return sorted(set(out))

# Known first-reaction days (from the companies' own release dates), checked on every run and shown on the page.
VERIFY = {
'C':'20240112 20240412 20240712 20241015 20250115','BAC':'20240112 20240416 20240716 20241015 20250116',
'WFC':'20240112 20240412 20240712 20241011 20250115','GS':'20240116 20240415 20240715 20241015 20250115',
'MS':'20240116 20240416 20240716 20241016 20250116','SCHW':'20240117 20240415 20240716 20241015 20250121',
'XOM':'20240202 20240426 20240802 20241101 20250131','JPM':'20240112 20240412 20240712 20241011 20250115',
'NVDA':'20240222 20240523 20240829 20241121','MSFT':'20240131 20240426 20240731 20241031 20250130',
'META':'20240202 20240425 20240801 20241031 20250130','WMT':'20240220 20240516 20240815 20241119',
'KO':'20240213 20240430 20240723 20241023','PG':'20240123 20240419 20240730 20241018 20250122',
'TSLA':'20240125 20240424 20240724 20241024 20250130','AAPL':'20240202 20240503 20240802 20241101 20250131',
'AMZN':'20240202 20240501 20240802 20241101','GOOGL':'20240131 20240426 20240724 20241030','BRK-B':'20240226 20240506 20240805 20241104 20250224 20250505','HON':'20240201 20240425 20240725 20241024 20250206','UAL':'20240123 20240417 20240718 20241016 20250122','STLD':'20240124 20240424 20240718 20241017 20250123'}

def verify(co):
    miss = [f"{t}, first open {datetime.strptime(k, '%Y%m%d'):%b} {int(k[6:])}, {k[:4]}" for t, ks in VERIFY.items() for k in ks.split() if t in co and int(k) not in {e[0] for e in co[t][2]}]
    n = sum(len(ks.split()) for t, ks in VERIFY.items() if t in co)
    return {"n": n, "ok": n - len(miss), "companies": sum(1 for t in VERIFY if t in co),
            "note": ("Not matched: " + "; ".join(miss) + " (no results filing tagged item 2.02 in the SEC record for that quarter).") if miss else ""}

def iso(d): return int(d.strftime("%Y%m%d"))
def relkey(e):
    """Release day of a stored event: its reaction day minus the stored number of calendar days."""
    d = date(e[0] // 10000, e[0] // 100 % 100, e[0] % 100); return iso(d - timedelta(days=e[12]))

def selfcheck():
    cal = [date(2026, 3, 2), date(2026, 3, 3), date(2026, 3, 4), date(2026, 3, 5), date(2026, 3, 6), date(2026, 3, 9)]
    # summer and winter: AAPL 4:30pm and WMT 7am releases
    assert when("2026-07-30T20:30:28.000Z").hour == 16 and when("2026-01-29T21:30:33.000Z").hour == 16
    assert when("2025-08-21T10:59:09.000Z").hour == 6 and when("2026-02-19T11:59:55.000Z").hour == 6
    ny = lambda *a: datetime(*a, tzinfo=ET)
    assert react(ny(2026, 3, 3, 7, 0), cal) == (1, "b")            # before the open: same day
    assert react(ny(2026, 3, 3, 16, 5), cal) == (2, "a")           # after the close: next day
    assert react(ny(2026, 3, 6, 17, 0), cal) == (5, "a")           # Friday evening -> Monday
    assert react(ny(2026, 3, 7, 10, 0), cal) == (5, "a")           # Saturday morning -> Monday
    assert react(ny(2026, 3, 9, 18, 0), cal) == (None, "a")        # the reaction day has not happened yet
    d3 = date(2026, 3, 3); P = ("2.02", "9.01")
    assert release(ny(2026, 3, 3, 7, 0), cal) == (d3, "t")
    assert release(ny(2026, 3, 3, 10, 52), cal) == (d3, "day")
    assert place(d3, ny(2026, 3, 3, 10, 52), "day", cal, {}, "a") == (1, "b", "d")     # Citigroup-style: released before the open, filed at 10:52am
    assert release(ny(2026, 3, 3, 16, 17), cal) == (d3, "amb")     # Schwab-style late filing, or a prompt after-the-close one
    assert release(ny(2026, 3, 7, 11, 0), cal) == (date(2026, 3, 7), "t")   # a Saturday is not "during trading"
    assert habit(["b", "b", "a"]) == "b" and habit(["b", "b"]) == "a" and habit(["a", "b", "a", "b"]) == "a"
    pxg = {d: (100.0, 100.0) for d in cal}; pxg[cal[2]] = (108.0, 108.0)
    rels = [(d3, "amb", ny(2026, 3, 3, 16, 17), P)]
    assert votes(rels, cal, pxg) == ["a"]                           # bigger gap on the next morning
    assert place(d3, rels[0][2], "amb", cal, pxg, "b") == (1, "b", "h")   # the company's habit wins over one event's prices
    assert place(d3, ny(2026, 3, 3, 7, 0), "t", cal, pxg, "a") == (1, "b", "f")
    P, X = ("2.02", "9.01"), ("2.02", "7.01")
    f = dedupe([(date(2026, 1, 20), "x", 0, P), (date(2026, 1, 5), "pre", 0, P), (date(2026, 4, 20), "y", 0, P)])
    assert [x[1] for x in f] == ["x", "y"]
    f = dedupe([(date(2024, 4, 25), "results", 0, P), (date(2024, 6, 3), "deal", 0, X)])
    assert [x[1] for x in f] == ["results"]                         # Honeywell: the plain results filing wins
    f = dedupe([(date(2024, 4, 25), "q1", 0, P), (date(2024, 6, 3), "deal", 0, P), (date(2024, 7, 10), "deal2", 0, X), (date(2024, 7, 25), "q2", 0, P),
                (date(2025, 4, 24), "q1b", 0, P)])
    assert [x[1] for x in f][:2] == ["q1", "q2"]
    f = dedupe([(date(2024, 1, 8), "prelim", 0, P), (date(2024, 2, 22), "q4", 0, P), (date(2024, 5, 2), "q1", 0, P)])
    assert [x[1] for x in f] == ["q4", "q1"]                         # 45 days apart, no rhythm to tell: the earlier goes
    f = dedupe([(date(2024, 2, 27), "q4", 0, P), (date(2024, 4, 26), "q1", 0, P)])
    assert len(f) == 2                                               # 59 days: a normal annual-then-first-quarter gap                     # no chaining; the yearly rhythm picks April over June
    assert weekend(ny(2025, 5, 6, 16, 0)) == date(2025, 5, 3) and weekend(ny(2026, 3, 7, 9, 0)) == date(2026, 3, 7)
    assert place(date(2026, 3, 7), None, "w", cal, {}, "a") == (5, "a", "w")   # Saturday -> Monday's open
    assert release(ny(2026, 3, 3, 15, 59), cal) == (d3, "amb")     # 3:45pm to 4pm: like an after-close filing
    # prices: 2-for-1 split between days is already in adjusted prices; a dividend on the reaction day is handled by adjclose
    px = {d: (100.0 + k, 100.0 + k) for k, d in enumerate(cal)}
    px[cal[1]] = (110.0, 99.0)
    spy = {d: (500.0, 500.0 * (1 + 0.01 * k)) for k, d in enumerate(cal)}
    m = measure(1, cal, px, spy)
    assert m[0] == 1000 and m[1] == -100                           # jump +10%, first day -1% (close 99 vs 100)
    assert m[2] == bp(102 / 99 - 1) and m[6] == bp(1.02 / 1.01 - 1)  # 1 day after: stock 99 -> 102, SPY 505 -> 510
    assert m[3] is None and m[7] is None                           # 5 days after: not there yet
    assert measure(0, cal, px, spy) is None
    del px[cal[0]]; assert measure(1, cal, px, spy) is None
    res = {"meta": {"regularMarketTime": int(datetime(2026, 3, 2, 16, 0, tzinfo=ET).timestamp())}, "timestamp": [int(datetime(2026, 3, 2, 9, 30, tzinfo=ET).timestamp())], "indicators": {"quote": [{"open": [50.0], "close": [40.0]}], "adjclose": [{"adjclose": [20.0]}]}}
    assert rows(res)[date(2026, 3, 2)] == (25.0, 20.0)
    res["meta"]["regularMarketTime"] -= 3600; res["timestamp"][0] = int(datetime.now(ET).replace(hour=9, minute=30).timestamp())
    res["meta"]["regularMarketTime"] = res["timestamp"][0] + 3600
    assert rows(res) == {}                                          # today's bar before the close: not used
    assert relkey([20260309, "a"] + [0] * 10 + [3, "f"]) == 20260306   # Friday after the close -> Monday
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    full = "--full" in sys.argv
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    oldco = {} if full else old.get("co", {})
    today = datetime.now(ET).date()
    start = today - timedelta(days=int(365.25 * YEARS))
    p1, p2 = int(datetime.combine(start - timedelta(days=20), datetime.min.time(), ET).timestamp()), int(time.time())
    comps = json.load(open(COS))["companies"]
    sectors = sorted(set(c["sec"] for c in comps))
    tick = {v["ticker"].upper(): v["cik_str"] for v in sec("https://www.sec.gov/files/company_tickers.json", 7 * 86400).values()}

    spy = yahoo("SPY", p1, p2)
    cal = sorted(spy)
    if len(cal) < 600: log("SPY history too short: not writing"); sys.exit(1)

    check = {k: 0 for k in ("filings", "dup", "inSession", "lateFilers", "noprice", "pending", "kept", "secFail", "priceFail", "reused")}
    co, seen = {}, set()
    for n, c in enumerate(comps):
        t = c["s"]; cik = tick.get(t.upper()) or tick.get(t.upper().replace(".", "-"))
        if not cik: log(t, "no CIK"); continue
        if cik in seen: continue                                    # GOOG after GOOGL, FOX after FOXA: one company, one record
        seen.add(cik)
        prev = oldco.get(t)
        try: fl = filings_202([cik] + PRED.get(t, []), start)
        except Exception as e:
            log(t, "SEC failed, kept old:", e); check["secFail"] += 1
            if prev: co[t] = prev
            continue
        check["filings"] += len(fl)
        rel = [(weekend(ny), "w", ny, it) if t in WEEKEND else release(ny, cal) + (ny, it) for ny, it in fl]   # (release date, kind, ny, items)
        use = dedupe(rel); check["dup"] += len(rel) - len(use)
        olde = {relkey(e): e for e in (prev[2] if prev else []) if len(e) > 12}
        need = any(iso(r) not in olde or any(v is None for v in olde[iso(r)][4:12]) for r, kind, ny, it in use)
        if need:
            try: px = yahoo(t.replace(".", "-"), p1, p2)
            except Exception as e:
                log(t, "prices failed, kept old:", e); check["priceFail"] += 1
                if prev: co[t] = prev
                continue
        else: check["reused"] += 1
        evs = []
        hab = habit(votes(use, cal, px)) if need else "a"
        for r, kind, ny, it in use:
            k = iso(r)
            if not need: evs.append(olde[k]); continue
            i, tm, how = place(r, ny, kind, cal, px, hab)
            if i is None and kind == "t": check["pending"] += 1; continue
            m = measure(i, cal, px, spy)
            if m is None:
                if k in olde: evs.append(olde[k])
                elif i is None: check["pending"] += 1
                else: check["noprice"] += 1
                continue
            if how == "d": check["inSession"] += 1
            if how == "h" and tm == "b": check["lateFilers"] += 1
            evs.append([iso(cal[i]), tm] + m + [(cal[i] - r).days, how])
        if evs:
            co[t] = [c["n"], sectors.index(c["sec"]), sorted(evs, key=lambda e: e[0])]
            check["kept"] += len(evs)
        if n % 50 == 0: log(n, t, len(evs), "events")

    if len(co) < 400 or check["kept"] < 3000: log("too few companies or events:", len(co), check["kept"], "- not writing"); sys.exit(1)
    # a plain night for comparison: SPY's own close-to-open move, typical size
    nights = [abs(spy[b][0] / spy[a][1] - 1) for a, b in zip(cal, cal[1:]) if b >= start]
    out = {"from": min(e[0] for v in co.values() for e in v[2]), "to": iso(cal[-1]), "sectors": sectors, "ks": KS,
           "cols": ["reaction day", "timing", "jump", "day1", "s1", "s5", "s20", "s60", "m1", "m5", "m20", "m60", "days from release to reaction day", "how timed: f filing time, d filed in session, h filed 4pm+ by company habit"],
           "spyNight": bp(statistics.median(nights)), "check": check, "verify": verify(co), "co": co}
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in ("co", "to", "check", "verify")): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out["source"] = "SEC EDGAR 8-K item 2.02 filings (dates and times); Yahoo Finance daily prices (SPY and each company)"
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB", len(co), "companies", check)

if __name__ == "__main__": main()
