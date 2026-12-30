#!/usr/bin/env python3
"""fetch.py — pull the four US index series into data/market.json for the page.

Source: Yahoo Finance's public chart endpoint (no key). Index levels arrive delayed
(a 5-minute bar, fetched every 10 minutes by a best-effort scheduler: up to about 30 minutes behind).
Writes one file:
  data/market.json = {generated_at, source, indexes:[{key,name,symbol,session_date,
                      prev_close, last, last_time, bars:[[unix, close], ...]}]}
`bars` = every 5-minute close of the MOST RECENT session; `prev_close` = the official
daily close of the session before it. `sessions` = the same pair for each of the last five
trading days (oldest first), so replay can show a real down day as well as an up day.
The page decides live vs replay from last_time.

ponytail: Yahoo's endpoint is unofficial and can change or rate-limit. Ceiling: fine for a
prototype polled every 10 min by one GitHub Action. Upgrade path: a licensed feed
(Polygon/Finnhub/IEX) on the client's own host, where the key stays server-side.

Companies (--companies): the S&P 500's members ride inside its blob. Writes
  data/companies.json = {generated_at, source, index, companies:[{s,n,sec,cap}] (biggest first),
                         sessions:[{date, t:[unix...], m:[[bp...] | null per company]}]}
`t` = the S&P 500 index's own 5-minute bar times for that day (the page's clock), `m` = each
company's move from its previous official close, in basis points (0.01%), on that clock.

usage: fetch.py [--out data/market.json] | fetch.py --companies | fetch.py --selfcheck
"""
import csv, html, http.cookiejar, io, json, pathlib, re, ssl, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

INDEXES = [("dow", "Dow Jones", "^DJI"), ("sp500", "S&P 500", "^GSPC"),
           ("nasdaq", "Nasdaq", "^IXIC"), ("russell", "Russell 2000", "^RUT")]
ET = ZoneInfo("America/New_York")
URL = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval={iv}&range={rng}"

def get(sym, iv, rng):
    req = urllib.request.Request(URL.format(sym=sym.replace("^", "%5E"), iv=iv, rng=rng),
                                 headers={"User-Agent": "Mozilla/5.0 market-moods"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)["chart"]["result"][0]

def pairs(res):
    ts, cl = res.get("timestamp") or [], res["indicators"]["quote"][0].get("close") or []   # a delisted symbol comes back with no closes: no bars, not a crash
    return [(t, c) for t, c in zip(ts, cl) if c is not None]

def _volumes(res):
    """{unix: volume} for the same bars pairs() keeps (a close present) — volume heartbeat reuses
    the SAME chart response already fetched for prices (rule 4: no new source, no new call)."""
    ts, cl = res.get("timestamp") or [], res["indicators"]["quote"][0].get("close") or []   # a delisted symbol comes back with no closes: no bars, not a crash
    vol = res["indicators"]["quote"][0].get("volume") or [None] * len(ts)
    return {t: v for t, c, v in zip(ts, cl, vol) if c is not None and v is not None}

def shape(key, name, sym, intraday, daily):
    """Pure: each session's 5-min bars + the official close of the session before it.
    Each bar is [unix, close, volume|null] — volume rides along with the same bar it was already
    fetched with; null (not zero, not carried forward) when Yahoo didn't report one, so a missing
    reading is never drawn as a real, quiet moment (rule 6)."""
    bars = pairs(intraday)
    if not bars: raise ValueError(f"{sym}: no intraday bars")
    vols = _volumes(intraday)
    day = lambda t: datetime.fromtimestamp(t, ET).date()
    closes = pairs(daily)
    sessions = []
    for d in sorted({day(t) for t, _ in bars}):
        prior = [c for t, c in closes if day(t) < d]
        if not prior: continue                      # no close before it: cannot say how it moved
        sessions.append({"date": d.isoformat(), "prev_close": round(prior[-1], 2),
                         "bars": [[t, round(c, 2), vols.get(t)] for t, c in bars if day(t) == d]})
    if not sessions: raise ValueError(f"{sym}: no daily close before {day(bars[-1][0])}")
    last = sessions[-1]
    # `daily` = [date, close] for every day the daily series has (a year for the indexes), one row per ET
    # date (the last kept: Yahoo can repeat today's forming row). The mood history reads it; today's row
    # is replaced by the live last price so the history's last day always agrees with the lamp.
    dd = {day(t).isoformat(): round(c, 2) for t, c in closes}
    dd[last["date"]] = last["bars"][-1][1]
    return {"key": key, "name": name, "symbol": sym, "session_date": last["date"],
            "prev_close": last["prev_close"], "last": last["bars"][-1][1], "last_time": last["bars"][-1][0],
            "bars": last["bars"], "sessions": sessions, "daily": sorted([d, c] for d, c in dd.items())}

def build():
    out = []
    for key, name, sym in INDEXES:
        out.append(shape(key, name, sym, get(sym, "5m", "5d"), get(sym, "1d", "1y")))   # 1y: the mood history's year
        time.sleep(0.5)
    # the fear gauge: ^VIX on the same Yahoo source, shaped by the SAME shape() function as the
    # four indexes (rule 1: reuse, not a parallel parser) — kept as its own top-level field, not a
    # fifth index, so it never touches the "four indexes" shape the rest of the page/checks assume.
    vix = None
    try:
        vix = shape("vix", "VIX", "^VIX", get("^VIX", "5m", "5d"), get("^VIX", "1d", "1mo"))
    except Exception as e:
        print(f"vix fetch failed (non-fatal, the lamp just runs without a fear gauge): {e}", file=sys.stderr)
    here = pathlib.Path(__file__).parent / "data"
    out_d = {"generated_at": int(time.time()), "source": "Yahoo Finance chart API (delayed)",
             "indexes": out,
             # which indexes have a companies file on disk right now: the page opens doors from this list instead of
             # probing each file (the Russell has none: a probe 404'd in the console on every load)
             "companies": companies_on_disk(here)}
    if vix is not None: out_d["vix"] = vix
    return out_d

# ---------- companies inside each index blob ----------
# ponytail: member lists come from free, unofficial sources (Wikipedia / nasdaq.com screener /
# an iShares ETF's holdings CSV) and sizes from Yahoo's quote endpoint (session cookie + crumb,
# also unofficial). Ceiling: fine for a prototype refreshed every 10 min. Upgrade path: each
# index provider's own constituent file + a licensed feed, on the client's own host.
ROSTER_URL = "https://en.wikipedia.org/wiki/List_of_S%26P_500_companies"
DOW_URL = "https://en.wikipedia.org/wiki/List_of_Dow_Jones_Industrial_Average_companies"
NASDAQ_URL = "https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=8000&exchange=nasdaq&download=true"
# ponytail: IWM (iShares Russell 2000 ETF) holdings are a widely-used FREE stand-in for the Russell
# 2000's own (paid, FTSE Russell) member list. Ceiling: an ETF's holdings can lag/differ slightly
# from the index (cash, sampling, rebalancing lag). Upgrade path: FTSE Russell's licensed list.
RUSSELL_URL = ("https://www.ishares.com/us/products/239710/ishares-russell-2000-etf/"
               "1467271812596.ajax?fileType=csv&fileName=IWM_holdings&dataType=fund")
SPARK = "https://query1.finance.yahoo.com/v7/finance/spark?symbols={syms}&range={rng}&interval={iv}"
UA = {"User-Agent": "Mozilla/5.0 market-moods"}

# how many companies each index's inside view can show, and where its roster comes from
INDEX_CAP = {"dow": 30, "sp500": 500, "nasdaq": 500, "russell": 500}
def companies_on_disk(here):
    """index keys whose companies file exists in data/: market.json carries this so the page opens doors from it"""
    return [k for k in INDEX_CAP if (here / ("companies.json" if k == "sp500" else f"companies-{k}.json")).exists()]

# sector labels are not uniform across sources (Wikipedia's S&P/Dow tables use GICS sector names;
# nasdaq.com's screener uses its own shorter labels) — normalised ONCE, here, for every roster
# (rule 1: one shared function, not a per-index patch), so "sectors as organs" groups the same
# organ regardless of which source a company came from.
SECTOR_ALIAS = {"Technology": "Information Technology", "Finance": "Financials",
                "Basic Materials": "Materials", "Telecommunications": "Communication Services",
                "Miscellaneous": "Other", "": "Other"}
def norm_sector(s):
    return SECTOR_ALIAS.get(s, s)

def _wiki_table(url, anchor):
    req = urllib.request.Request(url, headers={"User-Agent": "market-moods/0.1 (prototype)"})
    page = urllib.request.urlopen(req, timeout=30).read().decode()
    tab = page[page.index(anchor):]; tab = tab[:tab.index("</table>")]
    out = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", tab, re.S)[1:]:
        c = [html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", row, re.S)]
        if c: out.append(c)
    return out

def roster():
    """([(yahoo symbol, name, sector)], precap=None) — the S&P 500 constituents table."""
    out = []
    for c in _wiki_table(ROSTER_URL, 'id="constituents"'):
        if len(c) >= 3: out.append((c[0].replace(".", "-"), c[1], norm_sector(c[2])))
    if len(out) < 480: raise ValueError(f"sp500 roster has {len(out)} members, expected ~503")
    return out, None

def roster_dow():
    """([(symbol, name, sector)], None) — all 30 Dow members: "List of Dow Jones Industrial
    Average companies" constituents table (Company, Exchange, Symbol, Sector, ...)."""
    out = []
    for c in _wiki_table(DOW_URL, 'id="constituents"'):
        if len(c) >= 4: out.append((c[2].replace(".", "-"), c[0], norm_sector(c[3])))
    if len(out) != 30: raise ValueError(f"dow roster has {len(out)} members, expected 30")
    return out, None

def roster_nasdaq():
    """([(symbol, name, sector)], precap) — nasdaq.com screener (equities only; ETFs/units/
    warrants/test issues filtered). precap comes free in the same response: no extra HTTP call."""
    req = urllib.request.Request(NASDAQ_URL, headers={
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
                      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        "Accept": "application/json"})
    rows = json.load(urllib.request.urlopen(req, timeout=30))["data"]["rows"]
    out, precap = [], {}
    for r in rows:
        sym, name = r.get("symbol", ""), r.get("name", "")
        if not sym or not name: continue
        if re.search(r"\b(ETF|Fund|Trust|Warrants?|Units?|Notes?)\b", name, re.I): continue
        if "^" in sym or "." in sym or re.search(r"Test Issue", name, re.I): continue
        out.append((sym, name, norm_sector(r.get("sector") or "")))
        try: cap = float(str(r.get("marketCap") or 0).replace(",", ""))
        except ValueError: cap = 0
        if cap: precap[sym] = cap
    if len(out) < 2000: raise ValueError(f"nasdaq roster has {len(out)} members, expected 2000+")
    return out, precap

def roster_russell():
    """([(symbol, name, sector)], precap) — IWM (iShares Russell 2000 ETF) holdings CSV, equity
    rows only. precap = each holding's Market Value in the fund: a proxy for company size (the
    fund is cap-weighted), not the company's real market cap. Used only to pick the top 500
    before spending HTTP calls on prices; the page's "bigger = bigger company" size still uses
    the real market cap fetched afterward via caps()."""
    req = urllib.request.Request(RUSSELL_URL, headers=UA)
    text = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")
    lines = text.splitlines()
    hdr = next((i for i, l in enumerate(lines) if l.startswith("Ticker,")), None)
    if hdr is None: raise ValueError("IWM csv: no header row found")
    import csv, io
    rows = list(csv.reader(io.StringIO("\n".join(lines[hdr:]))))
    cols = rows[0]
    i_t, i_n, i_s, i_a = cols.index("Ticker"), cols.index("Name"), cols.index("Sector"), cols.index("Asset Class")
    i_v = cols.index("Market Value") if "Market Value" in cols else None
    out, precap = [], {}
    for r in rows[1:]:
        if len(r) <= max(i_t, i_n, i_s, i_a): continue
        if r[i_a].strip() != "Equity": continue
        sym = r[i_t].strip()
        if not sym or not re.fullmatch(r"[A-Z.\-]{1,6}", sym): continue
        sym = sym.replace(".", "-")
        out.append((sym, r[i_n].strip(), norm_sector(r[i_s].strip())))
        if i_v is not None:
            try: v = float(r[i_v].replace(",", "").replace("$", ""))
            except ValueError: v = 0
            if v: precap[sym] = v
    if len(out) < 1500: raise ValueError(f"russell (IWM) roster has {len(out)} members, expected 1500+")
    return out, precap

ROSTERS = {"dow": roster_dow, "sp500": roster, "nasdaq": roster_nasdaq, "russell": roster_russell}

def caps(syms):
    """{symbol: market value in $} from Yahoo's quote endpoint, 50 symbols per call."""
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    op.addheaders = list(UA.items())
    try: op.open("https://fc.yahoo.com", timeout=15)
    except Exception: pass                          # it 404s but still sets the cookie the crumb needs
    crumb = op.open("https://query1.finance.yahoo.com/v1/test/getcrumb", timeout=15).read().decode()
    out = {}
    for i in range(0, len(syms), 50):
        u = ("https://query1.finance.yahoo.com/v7/finance/quote?fields=marketCap&symbols="
             + ",".join(syms[i:i + 50]) + "&crumb=" + urllib.request.quote(crumb))
        for r in _retry(lambda u=u: json.load(op.open(u, timeout=20))["quoteResponse"]["result"]):
            if r.get("marketCap"): out[r["symbol"]] = r["marketCap"]
        time.sleep(0.4)
    return out

def _retry(fn, tries=3, delay=1.5):
    """A flaky unofficial endpoint gets a few retries with backoff before we give up the batch —
    a lot cheaper than failing the whole --companies run over one dropped connection."""
    for attempt in range(tries):
        try: return fn()
        except Exception:
            if attempt == tries - 1: raise
            time.sleep(delay * (attempt + 1))

def spark(syms, rng, iv):
    """{symbol: [(unix, close), ...]} — Yahoo's spark endpoint takes 20 symbols per call."""
    out = {}
    for i in range(0, len(syms), 20):
        u = SPARK.format(syms=",".join(syms[i:i + 20]), rng=rng, iv=iv)
        def call(u=u):
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=20) as r:
                return json.load(r)["spark"]["result"]
        for x in _retry(call):
            res = (x.get("response") or [None])[0]
            if res: out[x["symbol"]] = pairs(res)
        time.sleep(0.5)
    return out

def shape_companies(members, caps_, sessions, intraday, daily, index="sp500"):
    """Pure. members [(sym,name,sector)], caps_ {sym: $}, sessions = the S&P 500 index's
    [{date, bars}], intraday/daily {sym: [(unix, close)]}. Each company's move on each day is
    measured from ITS official close on the trading day before and laid on the index's own bar
    times; a bar the company lacks carries its last close forward. No bars that day, or no close
    ON the day before (Yahoo's daily series has gaps: a gap once turned MOS's -2.87% into -5.58%):
    null (drawn as nothing, never as flat, never from an older close)."""
    day = lambda t: datetime.fromtimestamp(t, ET).date().isoformat()
    ms = sorted([m for m in members if caps_.get(m[0])], key=lambda m: -caps_[m[0]])
    comps = [{"s": s, "n": n, "sec": sec, "cap": caps_[s]} for s, n, sec in ms]
    closes = {s: {day(t): c for t, c in daily.get(s, [])} for s, _, _ in ms}
    out = []
    for k, S in enumerate(sessions):
        grid = [b[0] for b in S["bars"]]   # a bar is [unix, close, volume|null] (volume added 09-30; a 2-tuple unpack here froze every companies file)
        if k: before = sessions[k - 1]["date"]
        else:   # the first day's "day before" = the latest earlier date most members have
            last = [max([d for d in cl if d < S["date"]], default=None) for cl in closes.values()]
            before = max(set(last) - {None}, key=lambda d: (last.count(d), d), default=None)   # tie: the later day
        row = []
        for s, _, _ in ms:
            prev = closes[s].get(before)
            own = {t: c for t, c in intraday.get(s, []) if day(t) == S["date"]}
            if prev is None or not own: row.append(None); continue
            lastc, bp = None, []
            first = own[min(own)]
            for t in grid:
                lastc = own.get(t, lastc if lastc is not None else first)
                bp.append(round((lastc / prev - 1) * 1e4))
            row.append(bp)
        out.append({"date": S["date"], "t": grid, "m": row})
    return {"index": index, "companies": comps, "sessions": out}

# where each index's member list comes from, in the words shown on the page (rule 6: honest sourcing)
SOURCE_NOTE = {
    "dow": "Members: Wikipedia's Dow Jones Industrial Average components table (all 30). "
           "Prices and market values: Yahoo Finance (delayed)",
    "sp500": "Members: Wikipedia's list of S&P 500 companies. Prices and market values: Yahoo Finance (delayed)",
    "nasdaq": "Members: nasdaq.com's stock screener (Nasdaq-listed equities, top 500 by market value). "
              "Prices and market values: Yahoo Finance (delayed)",
    "russell": "Members: the iShares Russell 2000 ETF (IWM)'s holdings, a free stand-in for FTSE "
               "Russell's own (paid) list, top 500 by fund position. Prices and market values: Yahoo Finance (delayed)",
}
# rough floor for "did pricing actually work" per index, scaled off INDEX_CAP (rule 2: a check that can verify)
MIN_PRICED = {"dow": 27, "sp500": 450, "nasdaq": 400, "russell": 400}

def market_open(now=None):
    """Pure: is NYSE in its regular session (Mon-Fri 9:30-16:25 ET; the grace after the bell lets one last round catch the closing bars)?
    ponytail: holidays are not modelled - on one the loop just refetches an unchanged file and commits nothing."""
    n = (now or datetime.now(ET)).astimezone(ET)
    return n.weekday() < 5 and (9, 30) <= (n.hour, n.minute) <= (16, 25)

def econ_open(now=None):
    """Pure: do the economy's futures trade (CME: Sun 18:00 ET to Fri 17:00 ET)? The daily 1-hour break is ignored."""
    n = (now or datetime.now(ET)).astimezone(ET); w, hm = n.weekday(), (n.hour, n.minute)   # Mon=0 .. Sun=6
    return not (w == 5 or (w == 4 and hm >= (17, 0)) or (w == 6 and hm < (18, 0)))

def cached_roster(prev):
    """Pure: ([(symbol, name, sector)], precap) from the last companies file this index wrote.
    ponytail: membership freezes at roster_at while the source refuses (nasdaq.com 403s GitHub's runners
    since 11-06); prices stay live. Upgrade path: a roster source that serves cloud IPs."""
    return [(c["s"], c["n"], c["sec"]) for c in prev["companies"]], {c["s"]: c["cap"] or 0 for c in prev["companies"]}

def build_companies(market, index="sp500", prev=None):
    ix = next(i for i in market["indexes"] if i["key"] == index)
    roster_at = int(time.time())
    try: members, precap = ROSTERS[index]()
    except (OSError, ValueError) as e:
        # the member list changes rarely and prices come from Yahoo: a refused roster must not freeze the prices too.
        # OSError covers a refusal (HTTPError), a dead connection and a timeout: nasdaq.com stopped answering at all
        # on 12-17 and every nasdaq round failed for 11 days because only HTTPError was caught. ValueError = a reply
        # that is not the list (bad JSON, too few members).
        if not prev or not prev.get("companies"): raise
        print(f"{index}: roster refused ({e}), reusing the member list from the last good file", file=sys.stderr)
        members, precap = cached_roster(prev)
        roster_at = prev.get("roster_at") or prev["generated_at"]
    cap_n = INDEX_CAP[index]
    if precap is not None and len(members) > cap_n:
        # rank by the free precap first so we only spend Yahoo calls (caps + spark) on the ones we'll show
        members = sorted(members, key=lambda m: -precap.get(m[0], 0))[:cap_n]
    syms = [m[0] for m in members]
    c = caps(syms)
    data = shape_companies(members, c, ix["sessions"], spark(syms, "5d", "5m"), spark(syms, "1mo", "1d"), index)
    have = sum(1 for x in data["sessions"][-1]["m"] if x)
    if have < MIN_PRICED[index]:
        raise ValueError(f"{index}: only {have} companies priced on {data['sessions'][-1]['date']}")
    note = SOURCE_NOTE[index]
    if roster_at < time.time() - 3600:
        note += f" (member list as of {datetime.fromtimestamp(roster_at, timezone.utc):%Y-%m-%d}: its source refused the latest fetch)"
    data.update(generated_at=int(time.time()), roster_at=roster_at, source=note)
    return data

# ---------- economy: grouped blobs for commodities, rates and the slow macro numbers ----------
# One blob per group, its members inside (same shape as an index and its companies). Sources,
# all keyless: Yahoo Finance futures/yields (the same chart endpoint as the indexes, delayed) and
# the publishers' own files (each series at its own release rhythm: daily / weekly / monthly; nothing reads FRED). A member's
# raw prev/last are stored; the page turns them into a move with mood.js's econMove (one rule).
# ponytail: Yahoo's futures are unofficial and delayed ~10 min.
# Ceiling: fine for a prototype; monthly numbers can only be as fresh as their release. Upgrade path:
# the publishers' keyed APIs (vintages, release calendar) and a licensed commodities feed on the client's host.
# member: (key, name, source, symbol, kind, unit, freq). kind = how a move is measured (mood.js econMove):
# pct = percent change of the level, bp = change of a rate in basis points, pt = change in points
# of a rate (unemployment), jobs = change in thousands of jobs.
ECON = [
    ("energy", "Energy", "Energy", [
        ("brent", "Brent crude", "y", "BZ=F", "pct", "$ / barrel", "5min"),
        ("wti", "WTI crude", "y", "CL=F", "pct", "$ / barrel", "5min"),
        ("natgas", "Natural gas", "y", "NG=F", "pct", "$ / MMBtu", "5min"),
        ("gasoline", "Gasoline", "y", "RB=F", "pct", "$ / gallon", "5min"),
        ("heatoil", "Heating oil", "y", "HO=F", "pct", "$ / gallon", "5min")]),
    ("metals", "Metals", "Metals", [
        ("gold", "Gold", "y", "GC=F", "pct", "$ / oz", "5min"),
        ("silver", "Silver", "y", "SI=F", "pct", "$ / oz", "5min"),
        ("copper", "Copper", "y", "HG=F", "pct", "$ / lb", "5min"),
        ("platinum", "Platinum", "y", "PL=F", "pct", "$ / oz", "5min"),
        ("palladium", "Palladium", "y", "PA=F", "pct", "$ / oz", "5min"),
        ("aluminium", "Aluminium", "y", "ALI=F", "pct", "$ / tonne", "5min"),
        ("steel", "Hot-rolled steel", "y", "HRC=F", "pct", "$ / short ton", "5min")]),
    ("farm", "Farm goods", "Farm", [
        ("corn", "Corn", "y", "ZC=F", "pct", "cents / bushel", "5min"),
        ("soy", "Soybeans", "y", "ZS=F", "pct", "cents / bushel", "5min"),
        ("wheat", "Wheat", "y", "ZW=F", "pct", "cents / bushel", "5min"),
        ("cotton", "Cotton", "y", "CT=F", "pct", "cents / lb", "5min"),
        ("coffee", "Coffee", "y", "KC=F", "pct", "cents / lb", "5min"),
        ("sugar", "Sugar", "y", "SB=F", "pct", "cents / lb", "5min"),
        ("cocoa", "Cocoa", "y", "CC=F", "pct", "$ / tonne", "5min"),
        ("oats", "Oats", "y", "ZO=F", "pct", "cents / bushel", "5min"),
        ("rice", "Rough rice", "y", "ZR=F", "pct", "$ / hundredweight", "5min"),
        ("oj", "Orange juice", "y", "OJ=F", "pct", "cents / lb", "5min"),
        ("cattle", "Live cattle", "y", "LE=F", "pct", "cents / lb", "5min"),
        ("feeder", "Feeder cattle", "y", "GF=F", "pct", "cents / lb", "5min"),
        ("hogs", "Lean hogs", "y", "HE=F", "pct", "cents / lb", "5min"),
        ("lumber", "Lumber", "y", "LBR=F", "pct", "$ / 1,000 board ft", "5min")]),
    ("rates", "Rates & the dollar", "Rates", [
        ("t3m", "3-month bill", "y", "^IRX", "bp", "% yield", "5min"),
        ("t5y", "5-year note", "y", "^FVX", "bp", "% yield", "5min"),
        ("t10y", "10-year note", "y", "^TNX", "bp", "% yield", "5min"),
        ("t30y", "30-year bond", "y", "^TYX", "bp", "% yield", "5min"),
        ("dollar", "US dollar index", "y", "DX-Y.NYB", "pct", "index vs 6 currencies", "5min")]),
    ("macro", "The economy", "Economy", [
        ("mortgage", "30-year mortgage rate", "f", "MORTGAGE30US", "bp", "% rate", "weekly"),
        ("cpi", "Consumer prices (CPI)", "f", "CPIAUCSL", "pct", "index", "monthly"),
        ("unemp", "Unemployment rate", "f", "UNRATE", "pt", "% of workers", "monthly"),
        ("payrolls", "Jobs on payrolls", "f", "PAYEMS", "jobs", "thousand jobs", "monthly"),
        ("claims", "Jobless claims", "f", "ICSA", "pct", "claims / week", "weekly"),
        ("retail", "Retail sales", "f", "RSAFS", "pct", "$ million / month", "monthly"),
        ("spending", "Consumer spending (PCE)", "f", "PCE", "pct", "$ billion / year", "monthly"),
        ("homes", "Home values (FHFA index)", "f", "FHFA", "pct", "index (Jan 1991 = 100)", "monthly")]),
    ("debt", "Debt & money", "Debt", [
        ("credit", "Consumer credit", "f", "TOTALSL", "pct", "$ million owed", "monthly"),
        ("cards", "Card & revolving debt", "f", "REVOLSL", "pct", "$ million owed", "monthly"),
        ("fedDebt", "Federal debt", "f", "GFDEBTN", "pct", "$ million owed", "quarterly"),
        ("m1", "Money supply (M1)", "f", "M1SL", "pct", "$ billion", "monthly"),
        ("worldDebt", "World government debt", "i", "GGXWDG_NGDP/WEOWORLD", "gdp", "% of world GDP (IMF estimate)", "yearly")]),
    ("shipping", "Shipping & trade", "Shipping", [
        ("trade", "Trade balance", "f", "BOPGSTB", "bn", "$ million / month", "monthly"),
        ("trucking", "Trucking prices (PPI)", "f", "PCU484121484121", "pct", "index", "monthly"),
        ("railCars", "Rail freight carloads", "f", "RAILFRTCARLOADSD11", "pct", "carloads / month", "monthly"),
        ("railBox", "Rail intermodal (containers on trains)", "f", "RAILFRTINTERMODAL", "pct", "units / month", "monthly"),
        ("tsi", "Freight services index (all modes)", "f", "TSIFRGHT", "pct", "index", "monthly"),
        ("truckTons", "Truck tonnage", "f", "TRUCKD11", "pct", "index", "monthly"),
        ("imports", "Import prices", "f", "IR", "pct", "index", "monthly"),
        ("exports", "Export prices", "f", "IQ", "pct", "index", "monthly"),
        ("tradeCH", "US trade balance with China", "t", "EXPCH:IMPCH", "bn", "$ million / month", "monthly"),
        ("tradeCA", "US trade balance with Canada", "t", "EXPCA:IMPCA", "bn", "$ million / month", "monthly"),
        ("tradeMX", "US trade balance with Mexico", "t", "EXPMX:IMPMX", "bn", "$ million / month", "monthly"),
        ("tradeJP", "US trade balance with Japan", "t", "EXPJP:IMPJP", "bn", "$ million / month", "monthly"),
        ("tradeKR", "US trade balance with South Korea", "t", "EXPKR:IMPKR", "bn", "$ million / month", "monthly"),
        ("tradeUK", "US trade balance with United Kingdom", "t", "EXPUK:IMPUK", "bn", "$ million / month", "monthly"),
        ("tradeGE", "US trade balance with Germany", "t", "EXPGE:IMPGE", "bn", "$ million / month", "monthly"),
        ("tradeFR", "US trade balance with France", "t", "EXPFR:IMPFR", "bn", "$ million / month", "monthly")]),
    ("cbanks", "Central banks", "Central banks", [
        ("fedAssets", "Fed holdings (balance sheet)", "f", "WALCL", "pct", "$ trillion held", "weekly"),
        ("ecbAssets", "ECB holdings (balance sheet)", "f", "ECBASSETSW", "pct", "\u20ac trillion held", "weekly"),
        ("boeAssets", "Bank of England holdings (balance sheet)", "m", "bis:GB", "pct", "\u00a3 billion held", "quarterly"),
        ("pbocAssets", "People's Bank of China holdings (balance sheet)", "m", "bis:CN", "pct", "\u00a5 billion held", "quarterly"),
        ("snbAssets", "Swiss National Bank holdings (balance sheet)", "m", "bis:CH", "pct", "CHF billion held", "quarterly"),
        ("goldUSA", "Gold held: United States", "m", "irfcl:USA", "pct", "tonnes", "monthly"),
        ("goldDEU", "Gold held: Germany", "m", "irfcl:DEU", "pct", "tonnes", "monthly"),
        ("goldITA", "Gold held: Italy", "m", "irfcl:ITA", "pct", "tonnes", "monthly"),
        ("goldFRA", "Gold held: France", "m", "irfcl:FRA", "pct", "tonnes", "monthly"),
        ("goldCHN", "Gold held: China", "m", "irfcl:CHN", "pct", "tonnes", "monthly"),
        ("goldIND", "Gold held: India", "m", "irfcl:IND", "pct", "tonnes", "monthly"),
        ("goldPOL", "Gold held: Poland", "m", "irfcl:POL", "pct", "tonnes", "monthly"),
        ("goldTUR", "Gold held: Turkey", "m", "irfcl:TUR", "pct", "tonnes", "monthly"),
        ("fxReserves", "World FX reserves (all central banks)", "m", "cofer:CI_T:NV_USD", "pct", "$ trillion", "quarterly"),
        ("usdShare", "US dollar share of FX reserves", "m", "cofer:CI_USD:SHRO_PT", "pct", "% of allocated reserves", "quarterly")]),
    # Clark 10-19: bond-market categories and crypto, on the economy page. Groups 9-10: the front page's
    # economy row keeps the first eight (index.html ECON_MAX); the yields themselves stay in Rates above.
    ("bonds", "Bond market", "Bonds", [
        ("zt", "2-year Treasury futures", "y", "ZT=F", "pct", "price, % of face", "5min"),
        ("zn", "10-year Treasury futures", "y", "ZN=F", "pct", "price, % of face", "5min"),
        ("zb", "30-year Treasury bond futures", "y", "ZB=F", "pct", "price, % of face", "5min"),
        ("t2y", "2-year note yield", "f", "DGS2", "bp", "% yield", "daily"),
        ("tips10", "10-year real yield (TIPS)", "f", "DFII10", "bp", "% yield after inflation", "daily"),
        ("gzSpread", "Corporate bond spread (Federal Reserve)", "f", "GZ", "bp", "% over Treasuries", "monthly"),
        ("de10", "Germany 10-year yield", "f", "IRLTLT01DEM156N", "bp", "% yield (monthly average)", "monthly"),
        ("uk10", "UK 10-year yield", "f", "IRLTLT01GBM156N", "bp", "% yield (monthly average)", "monthly"),
        ("jp10", "Japan 10-year yield", "f", "IRLTLT01JPM156N", "bp", "% yield (monthly average)", "monthly")]),
    ("crypto", "Crypto", "Crypto", [
        ("btc", "Bitcoin", "y", "BTC-USD", "pct", "$ / coin", "5min"),
        ("eth", "Ether", "y", "ETH-USD", "pct", "$ / coin", "5min"),
        ("sol", "Solana", "y", "SOL-USD", "pct", "$ / coin", "5min"),
        ("xrp", "XRP", "y", "XRP-USD", "pct", "$ / coin", "5min"),
        ("bnb", "BNB", "y", "BNB-USD", "pct", "$ / coin", "5min"),
        ("doge", "Dogecoin", "y", "DOGE-USD", "pct", "$ / coin", "5min")]),
]
# a feed's raw unit divided into the unit the page names (WALCL/ECBASSETSW in millions)
ECON_SCALE = {"fedAssets": 1e6, "ecbAssets": 1e6}
# a blob's label per series (the full name rides in the tooltip)
ECON_SHORT = {"mortgage": "Mortgage", "cpi": "CPI", "unemp": "Unemp.", "payrolls": "Payrolls", "claims": "Claims",
              "retail": "Retail", "spending": "Spending", "homes": "Homes", "dollar": "Dollar", "t3m": "3-month", "t5y": "5-year",
              "t10y": "10-year", "t30y": "30-year", "natgas": "Nat. gas", "heatoil": "Heating oil", "steel": "Steel",
              "aluminium": "Aluminium", "brent": "Brent", "wti": "WTI", "credit": "Credit", "cards": "Cards", "fedDebt": "Fed. debt",
              "m1": "M1", "railCars": "Rail cars", "railBox": "Intermodal", "tsi": "Freight idx", "truckTons": "Tonnage", "imports": "Import prices", "exports": "Export prices", "tradeCH": "China trade", "tradeCA": "Canada trade", "tradeMX": "Mexico trade", "tradeJP": "Japan trade", "tradeKR": "Korea trade", "tradeUK": "UK trade", "tradeGE": "Germany trade", "tradeFR": "France trade", "goldUSA": "US gold", "goldDEU": "German gold", "goldITA": "Italian gold", "goldFRA": "French gold", "goldCHN": "China gold", "goldIND": "India gold", "goldPOL": "Polish gold", "goldTUR": "Turkish gold", "boeAssets": "BoE", "pbocAssets": "PBoC", "snbAssets": "SNB", "fxReserves": "FX reserves", "usdShare": "USD share",  "fedAssets": "Fed", "ecbAssets": "ECB", "worldDebt": "World debt", "trade": "Trade",
              "trucking": "Trucking", "zt": "2-yr futures", "zn": "10-yr futures", "zb": "30-yr futures", "t2y": "2-year", "tips10": "Real 10-yr",
              "gzSpread": "Credit spread", "de10": "German 10-yr", "uk10": "UK 10-yr", "jp10": "Japan 10-yr", "btc": "Bitcoin", "eth": "Ether", "doge": "Doge", "feeder": "Feeder", "oj": "OJ", "cattle": "Cattle", "rice": "Rice", "hogs": "Hogs"}     # a blob's label; the full name rides in the tooltip
# things the client asked for that no free keyless source carries: listed on the page, never faked
ECON_MISSING = [("metals", "Cobalt", "no free public price series (LME and Fastmarkets are paid)"),
                ("energy", "Propane", "Yahoo lists Mont Belvieu propane (B0=F) but it printed once in 5 days: too thin for a move"),
                ("energy", "Ethanol", "Yahoo's ethanol future (EH=F) returns no prices; no other free keyless feed"),
                ("shipping", "Baltic Dry Index", "licensed by the Baltic Exchange; no free feed"),
                ("shipping", "Cass freight shipments and freight expenditures", "Cass Information Systems is a private company and its freight indexes are not free to republish"),
                ("cbanks", "Bank of Japan holdings (balance sheet)", "the Bank of Japan asks to be told before its figures are republished"),
                ("macro", "Consumer sentiment", "the University of Michigan survey is not free to republish and no government agency publishes an original"),
                ("bonds", "Investment-grade and junk bond spreads", "the ICE BofA indexes are a private company's and not free to republish; the Federal Reserve's credit spread stands in"),
                ("shipping", "UPS / FedEx rates", "published as rate cards, not a data feed"),
                ("shipping", "Trade between other country pairs", "only pairs with the US come free (from the Census); other pairs need a Census/UN key or are over a year old"),
                ("cbanks", "Russia's reserves", "Russia reports its gold and reserves to the IMF months late, so its figure is left out rather than shown as this month's"),
                ("cbanks", "Central-bank crypto holdings", "no central bank publishes a crypto reserve series; the only figures are one-off third-party estimates of government wallets, with no history to measure a move from")]

def econ_yahoo(spec, daily, intraday):
    """Pure. A market-traded member: newest price vs the close before it. The basis is the DAILY
    series (last bar vs the one before), not a split by ET calendar day: futures trade nearly around
    the clock, so 'today' has no clean edge. Falls back to the last two daily closes when there are
    no intraday bars (thin markets), and says so in `freq`."""
    key, name, _, sym, kind, unit, _f = spec
    d = pairs(daily)
    if len(d) < 2: raise ValueError(f"{sym}: fewer than two daily closes")
    i = pairs(intraday) if intraday else []
    live = bool(i) and i[-1][0] >= d[-1][0]
    lt, last = i[-1] if live else d[-1]
    prev = d[-2][1]
    yc = ((intraday or {}).get("meta") or {}).get("previousClose")
    if yc:
        # Yahoo's own previous settle for the CURRENT front contract. The daily series splices contracts at each
        # roll (09-30: Brent's daily row said 102.59 while that day traded 96-99, reading -6.8% for a -0.3% day),
        # so it is the basis only when this is missing.
        prev = yc
    elif len(d) >= 4 and d[-4][1] == d[-3][1] == d[-2][1]:
        # a thin contract's daily "close" can freeze on a stale settlement (HRC=F sat on 1237 for a week while
        # it traded 1300+ and read +7%); three identical closes in a row = frozen, so the basis becomes the
        # last real print before today's daily bar, and with no such print there is no honest move at all
        before = [c for t, c in i if t < d[-1][0]]
        if not before: raise ValueError(f"{sym}: daily closes frozen at {prev} and no earlier print")
        prev = before[-1]
    return {"key": key, "name": name, "sym": sym, "kind": kind, "unit": unit, "freq": "5min" if live else "daily",
            "src": "Yahoo Finance", "prev": _px(prev), "last": _px(last), "last_time": lt,
            "asof": datetime.fromtimestamp(lt, ET).date().isoformat(),
            "bars": [[t, _px(c)] for t, c in i[-24:]] if live else []}

def _px(v):
    """4 decimals, 6 under $1: Dogecoin at $0.0797 rounded to 4 moves in 0.13% steps."""
    return round(v, 4 if abs(v) >= 1 else 6)

def econ_slow(spec, rows, src=None):
    """Pure. A slow member: its latest reading vs the one before, dated by the reading's own date."""
    key, name, _, sid, kind, unit, freq = spec
    if len(rows) < 2: raise ValueError(f"{sid}: fewer than two readings")
    (pd_, prev), (ld, last) = rows[-2], rows[-1]
    m = {"key": key, "name": name, "sym": sid, "kind": kind, "unit": unit, "freq": freq,
         "src": src or (f"IMF World Economic Outlook ({sid}, estimate)" if spec[2] == "i" else sid), "prev": prev, "last": last, "asof": ld, "prev_asof": pd_}
    if freq == "daily":   # a daily Treasury close counts as its day's close, 5 pm ET (the page reads it "daily close · Oct 16")
        # ponytail: Treasury dates the reading, not the minute; 5 pm ET is the bond market's close.
        m["last_time"] = int(datetime.fromisoformat(ld).replace(hour=17, tzinfo=ET).timestamp())
    if freq == "monthly" and kind == "pct" and len(rows) > 12:
        m["yoy"] = round((last / rows[-13][1] - 1) * 100, 2)      # against the same month a year before
    return m

# IMF DataMapper (keyless JSON, World Economic Outlook): one value per year, and the WEO carries
# projections years ahead, so only years before this one count as readings (2025 vs 2024 in 2026).
# ponytail: yearly and an IMF estimate; upgrade = the IMF's own quarterly debt database, which needs SDMX.
IMF = "https://www.imf.org/external/datamapper/api/v1/{ind}/{area}"
def parse_imf(d, ind, area, year):
    """Pure. [(YYYY-01-01, value)] for past years only."""
    vals = d["values"][ind][area]
    return [(f"{y}-01-01", float(v)) for y, v in sorted(vals.items()) if int(y) < year and v is not None]

def get_imf(spec):
    ind, area = spec.split("/")
    def call():
        with urllib.request.urlopen(IMF.format(ind=ind, area=area), timeout=30) as r:
            return parse_imf(json.load(r), ind, area, datetime.now(timezone.utc).year)
    return _retry(call)


# --- IMF International Reserves (IRFCL: gold), IMF COFER (reserve currencies), BIS central-bank assets, US bilateral trade ---
# All free and keyless. api.imf.org sends an INCOMPLETE certificate chain (curl exit 60, urllib CERTIFICATE_VERIFY_FAILED on
# a Mac; untested on a runner): on that one error we retry unverified. ponytail: this is public read-only statistics, so a
# swapped file is the only risk; every value is range-checked (check.js) and the page names the source. Upgrade: pin the
# IMF intermediate cert, or fetch via DBnomics' mirror (a year behind).
_csv_cache = {}
UNVERIFIED_OK = {"api.imf.org"}      # the ONE host with the broken chain; everything else must verify
def get_csv(url, accept="text/csv"):
    if url in _csv_cache:               # a failure is cached too: one outage costs one retry set per round, not one per member
        if isinstance(_csv_cache[url], Exception): raise _csv_cache[url]
        return _csv_cache[url]
    host = urllib.parse.urlparse(url).hostname
    def call():
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-moods", "Accept": accept})
        try: r = urllib.request.urlopen(req, timeout=60)
        except urllib.error.URLError as e:
            if host not in UNVERIFIED_OK or not isinstance(e.reason, ssl.SSLCertVerificationError): raise
            r = urllib.request.urlopen(req, timeout=60, context=ssl._create_unverified_context())
        with r: return list(csv.DictReader(io.StringIO(r.read().decode("utf-8-sig"))))
    try: _csv_cache[url] = _retry(call)
    except Exception as e: _csv_cache[url] = e; raise
    return _csv_cache[url]

OZ_PER_TONNE = 32150.7466
IMF_SDMX = "https://api.imf.org/external/sdmx/2.1/data/"
SDMX_CSV = "application/vnd.sdmx.data+csv;version=1.0.0"
GOLD_COUNTRIES = "+".join(sp[3].split(":")[1] for g in ECON for sp in g[3] if sp[3].startswith("irfcl:"))
def _per(p):
    """'2026-M08' -> '2026-08-01', '2026-Q2' -> '2026-04-01' (first day of the period)."""
    y, _, r = p.partition("-")
    return f"{y}-{int(r[1:]):02d}-01" if r[0] == "M" else f"{y}-{3 * (int(r[1:]) - 1) + 1:02d}-01"

def parse_irfcl_gold(rows, ctry):
    """Pure. [(date, tonnes)] of one country's official gold (IRFCL, fine troy ounces / 32150.75). Monetary authorities
    + central government (S1XS1311) when the country reports it, else S1X; duplicates dropped."""
    mine = [r for r in rows if r["COUNTRY"] == ctry and r["OBS_VALUE"] not in ("", None)]
    for sec in ("S1XS1311", "S1X"):
        pick = {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) for r in mine if r["SECTOR"] == sec}
        if pick: break
    else: pick = {}
    return [(_per(p), v / OZ_PER_TONNE) for p, v in sorted(pick.items())]

def parse_cofer(rows, cur, tr):
    """Pure. [(date, value)] for the world allocated reserves in one currency: tr SHRO_PT = share in %, NV_USD = $ trillion."""
    div = 1e12 if tr == "NV_USD" else 1
    pick = {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) / div for r in rows
            if r["COUNTRY"] == "G001" and r["INDICATOR"] == "AFXRA" and r["FXR_CURRENCY"] == cur and r["TYPE_OF_TRANSFORMATION"] == tr and r["OBS_VALUE"]}
    return [(_per(p), v) for p, v in sorted(pick.items())]

def parse_bis_assets(rows, area):
    """Pure. [(date, billions of the bank's own currency)] - total assets, own currency (not USD: the dollar would
    move the number on a day the bank did nothing). The file repeats rows; one per quarter."""
    pick = {r["TIME_PERIOD"]: float(r["OBS_VALUE"]) * 10 ** (int(r["UNIT_MULT"]) - 9) for r in rows
            if r["REF_AREA"] == area and r["UNIT_MEASURE"] == "XDC" and r["OBS_VALUE"]}
    return [(_per(p), v) for p, v in sorted(pick.items())]

def get_sdmx(code):
    """(rows, src) for a spec code: irfcl:USA | cofer:CI_USD:SHRO_PT | bis:CN."""
    kind, _, arg = code.partition(":")
    if kind == "irfcl":
        rows = get_csv(f"{IMF_SDMX}IMF.STA,IRFCL/{GOLD_COUNTRIES}.IRFCLDT1_IRFCL56V_FTO.*.M?lastNObservations=6", SDMX_CSV)
        return parse_irfcl_gold(rows, arg), "IMF International Reserves (IRFCL), gold as each country reports it"
    if kind == "cofer":
        cur, tr = arg.split(":")
        rows = get_csv(f"{IMF_SDMX}IMF.STA,COFER/G001.AFXRA.CI_USD+CI_T.SHRO_PT+NV_USD.Q?lastNObservations=6", SDMX_CSV)
        return parse_cofer(rows, cur, tr), "IMF COFER (currency composition of official reserves, world total)"
    rows = get_csv(f"https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBTA/1.0/Q.{arg}?lastNObservations=6&format=csv")
    return parse_bis_assets(rows, arg), "BIS central bank total assets (own currency)"

# ---------- the publishers' own doors (nothing reads FRED: its terms forbid storing its data) ----------
# Every door is a plain keyless file or API of the series' own publisher. One request per file per run (a failure is cached
# too), a second between requests to the same host. get_primary(sid) is the one door the economy builder calls.
_raw, _host_at = {}, {}
UA_HOUSE = "Mozilla/5.0 market-moods"
def http_bytes(url, data=None, ctype=None, timeout=90, tries=3, ua=UA_HOUSE):
    """ua=None sends no User-Agent of ours: urllib then declares itself ("Python-urllib/3.x"), which is what the Department of Labor's
    edge accepts (it refuses every other script-like string we tried, and we do not pretend to be a browser)."""
    key = (url, data)
    if key in _raw:
        if isinstance(_raw[key], Exception): raise _raw[key]
        return _raw[key]
    host = urllib.parse.urlparse(url).hostname
    def call():
        wait = 1.0 - (time.time() - _host_at.get(host, 0))
        if wait > 0: time.sleep(wait)
        _host_at[host] = time.time()
        req = urllib.request.Request(url, data=data, headers={**({"User-Agent": ua} if ua else {}), **({"Content-Type": ctype} if ctype else {})})
        with urllib.request.urlopen(req, timeout=timeout) as r: return r.read()
    try: _raw[key] = _retry(call, tries=tries)
    except Exception as e:
        print(f"economy: {host} {url[:110]} failed: {type(e).__name__}: {e}", file=sys.stderr)
        _raw[key] = e; raise
    return _raw[key]

def _xml_sheets(b, only=None):
    """Pure. {sheet name: [(row number, {column letter: text})]} from an .xlsx (zip + xml, stdlib only). A sheet's file is found through the
    workbook's own relationships, inline strings are read, and phonetic runs are ignored."""
    import zipfile, posixpath, xml.etree.ElementTree as ET
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    rid = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    z = zipfile.ZipFile(io.BytesIO(b))
    def text(si):      # <t> directly, or the <t> of each run <r>; never the phonetic <rPh>
        return "".join((c.text or "") if c.tag == ns + "t" else "".join((t.text or "") for t in c.findall(ns + "t")) if c.tag == ns + "r" else "" for c in si)
    ss = [text(si) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(ns + "si")] if "xl/sharedStrings.xml" in z.namelist() else []
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    out = {}
    for sh in ET.fromstring(z.read("xl/workbook.xml")).find(ns + "sheets"):
        n = sh.get("name")
        if only and n not in only: continue
        t = rels[sh.get(rid)]; path = t.lstrip("/") if t.startswith("/") else posixpath.normpath("xl/" + t)
        rows = []
        for r in ET.fromstring(z.read(path)).iter(ns + "row"):
            row = {}
            for c in r.findall(ns + "c"):
                col = re.match(r"[A-Z]+", c.get("r")).group(0)
                if c.get("t") == "inlineStr":
                    i = c.find(ns + "is")
                    if i is not None: row[col] = text(i)
                    continue
                v = c.find(ns + "v")
                if v is not None: row[col] = ss[int(v.text)] if c.get("t") == "s" else v.text
            rows.append((int(r.get("r")), row))
        out[n] = rows
    return out

MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
def _num(v):
    try: return float(str(v).replace(",", "").strip())
    except ValueError: return None

def parse_freddie(text):
    """Pure. [(YYYY-MM-DD, 30-year fixed %)] from Freddie Mac's PMMS_history.csv (dates M/D/YYYY)."""
    out = []
    for r in csv.DictReader(io.StringIO(text)):
        v = _num(r.get("pmms30"))
        if v is None: continue
        m, d, y = r["date"].split("/"); out.append((f"{y}-{int(m):02d}-{int(d):02d}", v))
    return sorted(out)

BLS = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
BLS_IDS = {"CPIAUCSL": "CUSR0000SA0", "UNRATE": "LNS14000000", "PAYEMS": "CES0000000001", "PCU484121484121": "PCU484121484121", "IR": "EIUIR", "IQ": "EIUIQ"}
def parse_bls(doc):
    """Pure. {BLS series id: [(YYYY-MM-01, value)]}. A refusal (daily quota) says so in `message`: raise, never an empty series."""
    if doc.get("status") != "REQUEST_SUCCEEDED": raise ValueError("BLS: " + "; ".join(doc.get("message") or [str(doc.get("status"))])[:200])
    out = {}
    if not doc.get("Results", {}).get("series"): raise ValueError("BLS: empty answer")
    for s in doc["Results"]["series"]:
        rows = []
        for d in s["data"]:
            v = _num(d["value"])
            if v is not None and re.fullmatch(r"M(0[1-9]|1[0-2])", d["period"]): rows.append((f"{d['year']}-{d['period'][1:]}-01", v))
        out[s["seriesID"]] = sorted(rows)
    return out

def bls_all():
    """ONE keyless v1 call for every BLS member (the quota is 25 a day per IP: no retry, and the failure is cached)."""
    y = datetime.now(timezone.utc).year
    body = json.dumps({"seriesid": list(BLS_IDS.values()), "startyear": str(y - 2), "endyear": str(y)}).encode()
    return parse_bls(json.loads(http_bytes(BLS, body, "application/json", tries=1)))

def parse_fed(rows, col):
    """Pure. [(date, value)] of the column whose Unique Identifier ends in /<col> from a Federal Reserve Data Download csv
    (5 header rows, then 'Time Period'): 'YYYY-MM' becomes the first of the month, 'ND' and blanks are dropped."""
    i = next((k for k, u in enumerate(rows[4]) if u.strip().endswith("/" + col)), None)
    if i is None: raise ValueError(f"Federal Reserve Data Download: no column {col}")
    out = []
    for r in rows[6:]:
        v = _num(r[i]) if len(r) > i else None
        if v is not None: out.append((r[0] + "-01" if len(r[0]) == 7 else r[0], v))
    return out

FEDDL = "https://www.federalreserve.gov/datadownload/Output.aspx?rel={rel}&series={h}&lastobs=&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package"
FED_PKG = {"H41": "ccfdc0c8cb86be87af324da79a6f8826", "H6": "798e2796917702a5f8423426ba7e6b42", "G19": "56a37b655eef16e2ede83467282a6e95"}
def fed_series(rel, col):
    return parse_fed(list(csv.reader(io.StringIO(http_bytes(FEDDL.format(rel=rel, h=FED_PKG[rel])).decode("utf-8-sig")))), col)

TSY = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{y}/all?type={t}&field_tdr_date_value={y}&page&_format=csv"
def parse_treasury(text, col):
    """Pure. [(YYYY-MM-DD, yield %)] of one maturity column ('2 Yr', '10 YR') from Treasury's daily rates csv (dates MM/DD/YYYY)."""
    out = []
    rd = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not rd.fieldnames or "Date" not in rd.fieldnames or col not in rd.fieldnames: raise ValueError(f"U.S. Treasury rates file has no Date/{col} column")
    for r in rd:
        v = _num(r.get(col))
        if v is not None: m, d, y = r["Date"].split("/"); out.append((f"{y}-{m}-{d}", v))
    return sorted(out)

def treasury_rate(kind, col):
    """The current year's file, and the year before when the new year has too few days (or no file yet: a new year's file answers 404 until
    its first business day). Raises only when neither year can be read."""
    y, rows, err = datetime.now(timezone.utc).year, [], None
    for yr in (y, y - 1):
        try: rows = parse_treasury(http_bytes(TSY.format(y=yr, t=kind)).decode("utf-8", "replace"), col) + rows
        except Exception as e: err = e; continue
        if len(rows) >= 2: break
    if len(rows) < 2: raise err or ValueError(f"U.S. Treasury {kind} {col}: fewer than two readings")
    return rows

def parse_fiscal_debt(recs):
    """Pure. [(first day of the quarter, debt in $ million)] as FRED dated GFDEBTN: the debt on the quarter's last day, dated the
    quarter's FIRST day, and only for a finished quarter (records run past its last day)."""
    days = sorted((r["record_date"], round(float(r["tot_pub_debt_out_amt"]) / 1e6)) for r in recs)
    if not days: return []
    out = []
    for q in sorted({f"{d[:4]}-{3 * ((int(d[5:7]) - 1) // 3) + 1:02d}-01" for d, _ in days}):
        y, m = int(q[:4]), int(q[5:7]); end = (datetime(y + (m + 3 > 12), (m + 3 - 1) % 12 + 1, 1) - timedelta(days=1)).date().isoformat()
        if end > days[-1][0]: continue
        out.append((q, [v for d, v in days if d <= end][-1]))
    return out

def fed_debt():
    since = (datetime.now(timezone.utc) - timedelta(days=3 * 366)).date().isoformat()
    url = ("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?filter=record_date:gte:" + since +
           "&sort=-record_date&page[size]=1500&fields=record_date,tot_pub_debt_out_amt")
    return parse_fiscal_debt(json.loads(http_bytes(url))["data"])

def parse_exhibit(rows):
    """Pure. {column letter: [(YYYY-MM-01, $ million)]} from Census's exhibit_history.xlsx (seasonally adjusted, balance of
    payments basis): a year header row, then month rows; empty months and the 'Jan. - Dec.' totals are skipped.
    B = balance total, C = goods balance, F = goods exports, I = goods imports."""
    out, year = {c: [] for c in "BCFI"}, None
    h = dict(rows)       # the columns are read by position: refuse the file when the headings no longer say what they are
    if not (any("Balance" in (h.get(3, {}).get(c) or "") for c in "BCD") and any("Exports" in (h.get(3, {}).get(c) or "") for c in "EFG") and any("Imports" in (h.get(3, {}).get(c) or "") for c in "HIJ")
            and (h.get(4, {}).get("B") or "").strip() == "Total" and all((h.get(4, {}).get(c) or "").startswith("Goods") for c in "CFI")):
        raise ValueError("Census exhibit_history.xlsx: the column headings are not Balance/Exports/Imports with Total and Goods")
    for _, r in rows:
        a = (r.get("A") or "").strip()
        if re.fullmatch(r"\d{4}", a): year = a; continue
        m = MONTHS.get(a[:3].lower()) if year and re.fullmatch(r"[A-Za-z]+( \(R\))?", a) else None
        if m:
            for c in out:
                v = _num(r.get(c))
                if v is not None: out[c].append((f"{year}-{m:02d}-01", v))
    return out

EXHIBIT = "https://www.census.gov/foreign-trade/statistics/historical/exhibit_history.xlsx"
def exhibit_series(col):
    return parse_exhibit(_xml_sheets(http_bytes(EXHIBIT))["exhibit_history"])[col]

def parse_trade_page(html):
    """Pure. [(YYYY-MM-01, balance = exports - imports, $ million)] from a Census 'Trade in Goods with <country>' page (not seasonally adjusted)."""
    out = []
    for m in re.finditer(r"<td id='row\d+'>\s*([A-Z][a-z]+)\s+(\d{4})\s*</td>\s*<td[^>]*>\s*([-\d,.]+)\s*</td>\s*<td[^>]*>\s*([-\d,.]+)\s*</td>\s*<td[^>]*>\s*([-\d,.]+)\s*</td>", html):
        mo = MONTHS.get(m.group(1)[:3].lower())
        if mo: out.append((f"{m.group(2)}-{mo:02d}-01", _num(m.group(5))))      # the page's own Balance cell, not a difference of rounded cells
    return sorted(out)

TRADE_NAME = {"CH": "China", "CA": "Canada", "MX": "Mexico", "JP": "Japan", "KR": "South Korea", "UK": "the United Kingdom", "GE": "Germany", "FR": "France"}
TRADE_CTY = {"CH": 5700, "CA": 1220, "MX": 2010, "JP": 5880, "KR": 5800, "UK": 4120, "GE": 4280, "FR": 4279}
def get_trade(code):
    """'EXPCH:IMPCH' -> [(date, exports - imports in $ million)]: Census's own country page (what FRED copied as EXPCH / IMPCH)."""
    return parse_trade_page(http_bytes(f"https://www.census.gov/foreign-trade/balance/c{TRADE_CTY[code.split(':')[0][3:]]}.html").decode("utf-8", "replace"))

def parse_mrts_year(rows):
    """Pure. [(YYYY-MM-01, $ million)] retail and food services total, ADJUSTED block, from one year sheet of mrtssales92-present.xlsx."""
    head, sa, out = {}, False, []
    for _, r in rows:
        b = (r.get("B") or "").strip()
        if any(re.fullmatch(r"[A-Z][a-z]{2,8}\.? \d{4}(\(\w\))?", (v or "").strip()) for v in r.values()) and not head:
            head = {c: re.match(r"([A-Z][a-z]{2})[a-z]{0,6}\.? (\d{4})", v.strip()) for c, v in r.items() if re.match(r"[A-Z][a-z]{2,8}\.? \d{4}", v.strip())}
        if b.upper().startswith("ADJUSTED"): sa = True
        if sa and b == "Retail and food services sales, total":
            for c, m in head.items():
                v = _num(r.get(c))
                if v is not None: out.append((f"{m.group(2)}-{MONTHS[m.group(1).lower()]:02d}-01", v))
            break
    return out

def parse_marts(rows):
    """Pure. [(YYYY-MM-01, $ million)] the newest months of Census's advance report (Table 1, adjusted columns J, K, L; row 'total')."""
    by = dict(rows)
    if not (by.get(6, {}).get("J") or "").strip().lower().startswith("adjusted"): raise ValueError("Census advance retail report: column J is not the adjusted block")
    tot = next((r for rn, r in rows if rn > 9 and (r.get("B") or "").strip().lower().startswith("total") and "excl" not in (r.get("B") or "").lower()), None)
    if tot is None or not (by.get(11, {}).get("B") or "").lower().startswith("retail"): raise ValueError("Census advance retail report: the retail and food services total row was not found")
    yr = int(by[7]["J"]); out, prev = [], 13
    for c in "JKL":
        lab = (by[8].get(c) or "").strip(); m = MONTHS.get(lab[:3].lower()); v = _num(tot.get(c))
        if m is None: continue
        if m > prev: yr -= 1
        prev = m
        if v is not None: out.append((f"{yr}-{m:02d}-01", v))
    return sorted(out)

def retail_sales():
    y = datetime.now(timezone.utc).year; have = {}
    hist = _xml_sheets(http_bytes("https://www.census.gov/retail/mrts/www/mrtssales92-present.xlsx"), {str(y), str(y - 1), str(y - 2)})
    for rows in hist.values(): have.update(parse_mrts_year(rows))
    try: have.update(parse_marts(_xml_sheets(http_bytes("https://www.census.gov/retail/marts/www/marts_current.xlsx"), {"Table 1."})["Table 1."]))
    except Exception as e: print("economy: Census advance retail report failed, using the monthly file only:", repr(e), file=sys.stderr)
    return sorted(have.items())

def parse_pce(rows):
    """Pure. [(YYYY-MM-01, $ billion)] personal consumption expenditures (line 1), BEA table 2.8.5 (millions, SAAR), one decimal like the old series."""
    by = dict(rows); hdr = by[8]; line = next(r for _, r in rows if r.get("A") == "1")
    return sorted((f"{h[:4]}-{h[5:]}-01", round(float(line[c]) / 1000, 1)) for c, h in hdr.items() if re.fullmatch(r"\d{4}M\d\d", h) and c in line)

def parse_ecb(text):
    """Pure. [(Friday of the ISO week, EUR million)] Eurosystem total assets (ECB ILM weekly) as the old series dated them."""
    out = []
    for r in csv.DictReader(io.StringIO(text)):
        y, w = r["TIME_PERIOD"].split("-W"); v = _num(r["OBS_VALUE"])
        if v is not None: out.append((datetime.fromisocalendar(int(y), int(w), 5).date().isoformat(), v))
    return sorted(out)

def parse_oecd(text, area):
    """Pure. [(YYYY-MM-01, % a year)] long-term government bond yield of one country from the OECD key economic indicators csv."""
    return sorted((r["TIME_PERIOD"] + "-01", float(r["OBS_VALUE"])) for r in csv.DictReader(io.StringIO(text)) if r["REF_AREA"] == area and r["OBS_VALUE"])

BTS = ("https://data.bts.gov/resource/bw6n-ddqk.json?$select=obs_date,rail_frt_carloads_d11,rail_frt_intermodal,tsi_freight,truck_d11"
       "&$order=obs_date%20DESC&$limit=60")
def parse_bts(recs, field):
    return sorted((r["obs_date"][:10], float(r[field])) for r in recs if r.get(field) not in (None, ""))


def _mi(d): return int(d[:4]) * 12 + int(d[5:7])      # 'YYYY-MM...' -> a running month number (the gap check)

# ---- U.S. Department of Labor: weekly unemployment insurance claims (national, seasonally adjusted initial claims; FRED called it ICSA) ----
# The ETA's own report page (oui.doleta.gov, robots.txt is empty = everything allowed). The form posts level=us, filetype=xml and answers
# the newest ~3 years of weeks. The newest few weeks can be blank while the Department's database catches up: blanks are skipped, never filled.
DOL_URL = "https://oui.doleta.gov/unemploy/wkclaims/report.asp"
def parse_dol_claims(text):
    """Pure. [(YYYY-MM-DD week ending, seasonally adjusted initial claims)] from the ETA 539 national XML. Checked by tag name (a changed
    layout raises rather than reading another column); a blank <SA> (not published yet) is skipped."""
    import xml.etree.ElementTree as XT
    root = XT.fromstring(text.lstrip("\ufeff").strip())
    if root.tag != "r539cyNational": raise ValueError("DOL claims: unexpected document " + root.tag)
    weeks, out = root.findall("week"), []
    if len(weeks) < 50: raise ValueError(f"DOL claims: only {len(weeks)} weeks")
    for w in weeks:
        ic = w.find("InitialClaims")
        if ic is None or ic.find("SA") is None or ic.find("NSA") is None: raise ValueError("DOL claims: a week has no InitialClaims NSA/SA")
        m = re.fullmatch(r"(\d\d)/(\d\d)/(\d{4})", (w.findtext("weekEnded") or "").strip())
        if not m: raise ValueError("DOL claims: unexpected week date " + repr(w.findtext("weekEnded")))
        v = _num(ic.findtext("SA"))
        if v is None: continue
        if not 50_000 < v < 10_000_000: raise ValueError(f"DOL claims: implausible {v} for {m.group(0)}")
        out.append((f"{m.group(3)}-{m.group(1)}-{m.group(2)}", v))
    out.sort()
    if len(out) < 40: raise ValueError(f"DOL claims: only {len(out)} published weeks")
    if any((datetime.fromisoformat(b) - datetime.fromisoformat(a)).days != 7 for (a, _), (b, _) in zip(out[-8:], out[-7:])):
        raise ValueError("DOL claims: the newest weeks are not seven days apart")
    return out

def dol_claims():
    body = urllib.parse.urlencode({"level": "us", "filetype": "xml", "submit": "Submit"}).encode()
    return parse_dol_claims(http_bytes(DOL_URL, body, "application/x-www-form-urlencoded", ua=None).decode("utf-8", "replace"))

# ---- Federal Housing Finance Agency: House Price Index, U.S., purchase-only, seasonally adjusted (monthly since January 1991) ----
FHFA_URL = "https://www.fhfa.gov/hpi/download/monthly/hpi_po_monthly_hist.xlsx"
def parse_fhfa(sheets):
    """Pure. [(YYYY-MM-01, index)] from the 'USA (SA)' column of FHFA's monthly purchase-only workbook (_xml_sheets output). The column is found by
    its header text, the workbook must say it is the purchase-only index, and the months must run without a gap."""
    rows = next(iter(sheets.values()))
    title = " ".join(r.get("A", "") for _, r in rows[:4])
    if "Purchase-Only" not in title or "Seasonally Adjusted" not in title: raise ValueError("FHFA: the workbook is not the purchase-only SA/NSA file")
    head = next((r for _, r in rows if r.get("A", "").strip() == "Month"), None)
    if head is None: raise ValueError("FHFA: no Month header row")
    col = next((c for c, t in head.items() if " ".join(t.split()) == "USA (SA)"), None)
    if col is None: raise ValueError("FHFA: no 'USA (SA)' column")
    out = []
    for _, r in rows:
        a, v = _num(r.get("A")), _num(r.get(col))
        if a is None or v is None: continue
        d = (datetime(1899, 12, 30) + timedelta(days=int(a))).date()
        if d.day != 1: raise ValueError(f"FHFA: {d} is not a first of the month")
        if not 50 < v < 2000: raise ValueError(f"FHFA: implausible index {v} for {d}")
        out.append((d.isoformat(), v))
    if len(out) < 300 or any(_mi(b) - _mi(a) != 1 for (a, _), (b, _) in zip(out, out[1:])):
        raise ValueError("FHFA: too few months or a gap in the months")
    return out

# ---- Federal Reserve Board: the Gilchrist-Zakrajsek (GZ) credit spread, monthly since 1973 ----
GZ_URL = "https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv"
def parse_gz_spread(text):
    """Pure. [(YYYY-MM-01, spread in percentage points)] from the Board's ebp_csv.csv, columns found by header name (the file also holds the
    excess bond premium and a recession probability: not read). Months must run without a gap."""
    rd = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not rd.fieldnames or "date" not in rd.fieldnames or "gz_spread" not in rd.fieldnames: raise ValueError("GZ spread: no date/gz_spread columns")
    out = []
    for r in rd:
        v = _num(r["gz_spread"])
        if v is None: continue
        if not re.fullmatch(r"\d{4}-\d\d-01", r["date"].strip()): raise ValueError("GZ spread: unexpected date " + r["date"][:20])
        if not -1 < v < 15: raise ValueError(f"GZ spread: implausible {v} for {r['date']}")
        out.append((r["date"].strip(), v))
    if len(out) < 600 or any(_mi(b) - _mi(a) != 1 for (a, _), (b, _) in zip(out, out[1:])):
        raise ValueError("GZ spread: too few months or a gap in the months")
    return out

# series -> (publisher label, reader). Every "f" member must be here: nothing reads FRED.
def _bls(sid):
    def read():
        rows = bls_all().get(BLS_IDS[sid])
        if not rows: raise ValueError(f"BLS: no rows for {BLS_IDS[sid]}")       # an empty answer is a failure, not a series
        return rows
    return read
PRIMARY = {
    "MORTGAGE30US": ("Freddie Mac, Primary Mortgage Market Survey, 30-year fixed rate", lambda: parse_freddie(http_bytes("https://www.freddiemac.com/pmms/docs/PMMS_history.csv").decode("utf-8", "replace"))),
    "CPIAUCSL": ("U.S. Bureau of Labor Statistics, consumer price index, all urban consumers, seasonally adjusted", _bls("CPIAUCSL")), "UNRATE": ("U.S. Bureau of Labor Statistics, unemployment rate", _bls("UNRATE")),
    "PAYEMS": ("U.S. Bureau of Labor Statistics, total nonfarm payroll employment", _bls("PAYEMS")), "PCU484121484121": ("U.S. Bureau of Labor Statistics, producer price index, long-distance truckload freight", _bls("PCU484121484121")),
    "IR": ("U.S. Bureau of Labor Statistics, import price index, all commodities", _bls("IR")), "IQ": ("U.S. Bureau of Labor Statistics, export price index, all commodities", _bls("IQ")),
    "RSAFS": ("U.S. Census Bureau, monthly retail trade, retail and food services sales", retail_sales),
    "PCE": ("U.S. Bureau of Economic Analysis, personal consumption expenditures", lambda: parse_pce(_xml_sheets(http_bytes("https://apps.bea.gov/national/Release/XLS/Survey/Section2All_xls.xlsx", timeout=180), {"T20805-M"})["T20805-M"])),
    "TOTALSL": ("Federal Reserve, G.19 consumer credit, total", lambda: fed_series("G19", "DTCTL.M")), "REVOLSL": ("Federal Reserve, G.19 consumer credit, revolving", lambda: fed_series("G19", "DTCTLR.M")),
    "M1SL": ("Federal Reserve, H.6 money stock, M1", lambda: fed_series("H6", "M1.M")),
    "GFDEBTN": ("U.S. Treasury Fiscal Data, total public debt outstanding at quarter end", fed_debt),
    "BOPGSTB": ("U.S. Census Bureau and Bureau of Economic Analysis, trade in goods and services, balance", lambda: exhibit_series("B")),
    "RAILFRTCARLOADSD11": ("U.S. Bureau of Transportation Statistics, rail freight carloads", lambda: parse_bts(json.loads(http_bytes(BTS)), "rail_frt_carloads_d11")),
    "RAILFRTINTERMODAL": ("U.S. Bureau of Transportation Statistics, rail intermodal units", lambda: parse_bts(json.loads(http_bytes(BTS)), "rail_frt_intermodal")),
    "TSIFRGHT": ("U.S. Bureau of Transportation Statistics, Transportation Services Index, freight", lambda: parse_bts(json.loads(http_bytes(BTS)), "tsi_freight")),
    "TRUCKD11": ("U.S. Bureau of Transportation Statistics, truck tonnage index", lambda: parse_bts(json.loads(http_bytes(BTS)), "truck_d11")),
    "WALCL": ("Federal Reserve, H.4.1 total assets", lambda: fed_series("H41", "RESPPMA_N.WW")),
    "ECBASSETSW": ("European Central Bank, weekly financial statement, total assets", lambda: parse_ecb(http_bytes("https://data-api.ecb.europa.eu/service/data/ILM/W.U2.C.T000000.Z5.Z01?format=csvdata&startPeriod=" + str(datetime.now(timezone.utc).year - 2) + "-01-01").decode("utf-8"))),
    "DGS2": ("U.S. Treasury, daily par yield curve, 2-year", lambda: treasury_rate("daily_treasury_yield_curve", "2 Yr")),
    "DFII10": ("U.S. Treasury, daily real yield curve, 10-year", lambda: treasury_rate("daily_treasury_real_yield_curve", "10 YR")),
    "ICSA": ("U.S. Department of Labor, Employment and Training Administration, weekly claims data (initial claims, seasonally adjusted)", dol_claims),
    "FHFA": ("Federal Housing Finance Agency, House Price Index, U.S., purchase-only, seasonally adjusted", lambda: parse_fhfa(_xml_sheets(http_bytes(FHFA_URL)))),
    "GZ": ("Federal Reserve Board, GZ credit spread (Gilchrist and Zakrajsek)", lambda: parse_gz_spread(http_bytes(GZ_URL).decode("utf-8", "replace"))),
}
OECD_URL = "https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_KEI@DF_KEI/DEU+GBR+JPN.M.IRLT.PA.....?startPeriod={y}-01&format=csv"
for _sid, _area, _nm in (("IRLTLT01DEM156N", "DEU", "Germany"), ("IRLTLT01GBM156N", "GBR", "United Kingdom"), ("IRLTLT01JPM156N", "JPN", "Japan")):
    PRIMARY[_sid] = ("OECD, long-term interest rate, " + _nm, (lambda a: lambda: parse_oecd(http_bytes(OECD_URL.format(y=datetime.now(timezone.utc).year - 2)).decode("utf-8"), a))(_area))

def get_primary(sid):
    """(rows, src label) for a series from its publisher's own door; a series with no door is an error, never a fallback."""
    if sid not in PRIMARY: raise ValueError(f"{sid}: no publisher door is wired in")
    who, read = PRIMARY[sid]
    return _retry(read, tries=1), who

RETRY_AFTER = 1800        # a monthly source that failed is asked again after this many seconds
MONTHLY_EVERY = 6 * 3600   # monthly and quarterly numbers move once a month: asked every 6 hours (BLS allows 25 calls a day per IP)
SLOW_EVERY = 840   # seconds: just under 15 minutes, the rhythm the slow sources were asked at before the rounds sped up

# a member shown only while its newest reading is at most this many days old (sid -> days): the Department of Labor's claims file can run
# weeks behind the Department's own weekly release, and an old week must not stand in for the latest one. It returns by itself when the file catches up.
HIDE_IF_BEHIND = {"ICSA": 21}
BEHIND_WHY = "the Labor Department's data file is running behind its weekly release, so its newest week here is more than three weeks old; it returns when the file catches up"
def is_behind(sid, asof):
    """Pure. True when a series that must be recent is older than its limit (days) at the clock's now."""
    lim = HIDE_IF_BEHIND.get(sid)
    return bool(lim) and (time.time() - datetime.fromisoformat(asof + "T12:00:00+00:00").timestamp()) / 86400 > lim

def build_economy(prev=None):
    old = {m["key"]: m for g in (prev or {}).get("groups", []) for m in g["members"]}   # last good file, for a series that fails right now
    # a stored member counts only if it is the SAME series from a publisher's own door: a member whose series changed (homes moved from
    # Case-Shiller to the FHFA index) or whose stored copy came from FRED is never carried forward under the new label
    sym_now = {sp[0]: sp[3] for _, _, _, sps in ECON for sp in sps}
    old = {k: m for k, m in old.items() if sym_now.get(k) == m.get("sym") and not str(m.get("src", "")).startswith("FRED")}
    groups, missing = [], [{"group": g, "name": n, "why": w} for g, n, w in ECON_MISSING]
    # the rounds come every 3 minutes for the prices (11-10); the publishers' files, the IMF and the BIS publish daily at best, so their
    # numbers are re-asked only every SLOW_EVERY and reused from the last file in between (a carried one stays carried)
    slow_at = (prev or {}).get("slow_at", 0); reuse = 0 <= time.time() - slow_at < SLOW_EVERY
    asked = {k: t for k, t in ((prev or {}).get("asked") or {}).items() if k in sym_now}   # {member key: unix time its monthly/quarterly source was last asked}; a BLS refusal counts as asked; a removed member's stamp goes
    asked0 = dict(asked)                              # the stamps as the run began: BLS stamps move together below
    bls_keys = [sp[0] for _, _, _, sps in ECON for sp in sps if sp[3] in BLS_IDS]
    bls_fresh = all(0 <= time.time() - asked0.get(k, 0) < MONTHLY_EVERY for k in bls_keys)      # ONE BLS request serves all six keys: due together or not at all
    behind0, behind = set((prev or {}).get("behind") or []), set()      # keys hidden last time / this time for running behind
    bls_at = None                                     # the one time stamped on every BLS key when the request is made
    for gkey, gname, gshort, specs in ECON:
        mem = []
        for spec in specs:
            try:
                slowmo = spec[2] != "y" and (spec[6] in ("monthly", "quarterly") or spec[3] in HIDE_IF_BEHIND)     # the claims file rides the 6-hour clock too
                fresh = slowmo and (bls_fresh if spec[3] in BLS_IDS else 0 <= time.time() - asked.get(spec[0], 0) < MONTHLY_EVERY)      # asked within the last 6 hours
                if fresh and spec[0] in behind0 and spec[0] not in old:      # asked within 6 hours and found behind: not asked again, still not shown
                    behind.add(spec[0]); missing.append({"group": gkey, "name": spec[1], "why": BEHIND_WHY}); continue
                if fresh and spec[0] not in old and spec[3] not in BLS_IDS and time.time() - asked.get(spec[0], 0) >= MONTHLY_EVERY - RETRY_AFTER:      # its stamp is a failed read's (back-dated to leave 30 minutes): it did not answer, not asked again yet. A member with a younger stamp and no stored reading was relabelled: ask now
                    missing.append({"group": gkey, "name": spec[1], "why": "its source did not answer; it is tried again every half hour"}); continue
                if spec[2] != "y" and spec[0] in old and (fresh if slowmo else reuse):   # a monthly number follows its own 6-hour clock, the rest the slow round
                    mem.append(old[spec[0]]); continue          # reused untouched: NOT asked, so its asked time stays what it was
                if fresh and spec[3] in BLS_IDS: raise ValueError("BLS was asked within the last 6 hours and gave nothing (the keyless quota is 25 calls a day per IP)")
                if slowmo and spec[3] in BLS_IDS:           # a BLS refusal counts as asked: no retry every round
                    bls_at = bls_at or int(time.time())
                    for k_ in bls_keys: asked[k_] = bls_at  # the six BLS keys share one stamp, so they fall due together and BLS is asked 4 times a day, not 8
                if spec[2] == "y":
                    try: intr = get(spec[3], "5m", "5d")
                    except Exception: intr = None
                    m_ = econ_yahoo(spec, get(spec[3], "1d", "1mo"), intr); time.sleep(0.3)
                elif spec[2] == "i":
                    m_ = econ_slow(spec, get_imf(spec[3]))
                elif spec[2] == "m":
                    rows_, src_ = get_sdmx(spec[3]); m_ = econ_slow(spec, rows_, src_)
                elif spec[2] == "t":
                    m_ = econ_slow(spec, get_trade(spec[3]), "U.S. Census Bureau, trade in goods with " + TRADE_NAME[spec[3].split(":")[0][3:]])
                else:
                    rows_, src_ = get_primary(spec[3])
                    d_ = ECON_SCALE.get(spec[0])
                    m_ = econ_slow(spec, [(t, v / d_) for t, v in rows_] if d_ else rows_, src_)
                if spec[2] != "y" and spec[0] in old and m_["asof"] < old[spec[0]]["asof"]:     # a source never steps a number back in time
                    raise ValueError(f"newest reading {m_['asof']} is older than the stored {old[spec[0]]['asof']}")
                if slowmo and spec[3] not in BLS_IDS: asked[spec[0]] = int(time.time())
                if is_behind(spec[3], m_["asof"]):
                    behind.add(spec[0]); missing.append({"group": gkey, "name": spec[1], "why": BEHIND_WHY}); continue
                mem.append(m_)
            except Exception as e:      # one dead series never blocks the rest, and is never faked
                if slowmo and spec[3] not in BLS_IDS: asked[spec[0]] = int(time.time()) - (MONTHLY_EVERY - RETRY_AFTER)      # a failed read is tried again in 30 minutes, not every round
                print(f"economy {spec[1]} ({spec[3]}) failed: {type(e).__name__}: {e}", file=sys.stderr)
                if spec[0] in behind0 and spec[0] not in old:      # hidden for running behind and now the door refuses: still hidden for the same reason, retried in 30 minutes
                    behind.add(spec[0]); missing.append({"group": gkey, "name": spec[1], "why": BEHIND_WHY})
                elif spec[0] in old and is_behind(spec[3], old[spec[0]]["asof"]):
                    behind.add(spec[0]); missing.append({"group": gkey, "name": spec[1], "why": BEHIND_WHY})
                elif spec[0] in old:      # keep its last real reading: it still carries its own as-of date, so the page
                    mem.append(dict(old[spec[0]], carried=True))   # says "closed / monthly Aug" and never passes it off as fresh
                else: missing.append({"group": gkey, "name": spec[1], "why": f"fetch failed: {type(e).__name__}: {e}"})
        groups.append({"key": gkey, "name": gname, "short": gshort, "members": mem})
    for g in groups:
        for m in g["members"]: m["short"] = ECON_SHORT.get(m["key"], m["name"])
    return {"generated_at": int(time.time()), "source": "Yahoo Finance (delayed futures and yields); the Federal Reserve, U.S. Treasury, Bureau of Labor Statistics, Census Bureau, Bureau of Economic Analysis, Bureau of Transportation Statistics, Department of Labor, Federal Housing Finance Agency, ECB, OECD and Freddie Mac for the slow numbers; the IMF and BIS (each series at its own release rhythm)",
            "slow_at": slow_at if reuse else int(time.time()), "asked": asked, "behind": sorted(behind), "groups": groups, "missing": missing}

def selfcheck():
    # two ET days: 09-24 (daily close 100) then 09-25 session 101 -> 103, one null bar
    t0 = int(datetime(2026, 9, 25, 9, 30, tzinfo=ET).timestamp())
    d24 = int(datetime(2026, 9, 24, 16, 0, tzinfo=ET).timestamp())
    intr = {"timestamp": [d24, t0, t0 + 300, t0 + 600],
            "indicators": {"quote": [{"close": [99.0, 101.0, None, 103.0], "volume": [500, 1200, None, None]}]}}
    daily = {"timestamp": [d24 - 86400, d24, t0], "indicators": {"quote": [{"close": [98.0, 100.0, 102.0]}]}}
    s = shape("sp500", "S&P 500", "^GSPC", intr, daily)
    assert s["session_date"] == "2026-09-25", s
    assert s["prev_close"] == 100.0, s          # the 09-24 close, not the 09-25 daily row
    assert s["bars"] == [[t0, 101.0, 1200], [t0 + 600, 103.0, None]], s   # prior day + null dropped; volume rides along
    assert s["last"] == 103.0 and s["last_time"] == t0 + 600
    # daily: one row per date, oldest first; today's row is the live last price (103), never a stale daily print
    assert s["daily"] == [["2026-09-23", 98.0], ["2026-09-24", 100.0], ["2026-09-25", 103.0]], s["daily"]
    # volume heartbeat: no volume field at all in the source -> every bar's volume is null (honest
    # empty state, never zero — zero would look like real, quiet trading)
    intr_nv = {"timestamp": [t0], "indicators": {"quote": [{"close": [101.0]}]}}
    s_nv = shape("sp500", "S&P 500", "^GSPC", intr_nv, daily)
    assert s_nv["bars"] == [[t0, 101.0, None]], s_nv["bars"]
    # every session carries the close of the day before it (09-24 <- 09-23's 98, 09-25 <- 09-24's 100)
    assert [(x["date"], x["prev_close"]) for x in s["sessions"]] == [("2026-09-24", 98.0), ("2026-09-25", 100.0)], s
    # a session with no daily close before it (09-22 here) is dropped, not guessed
    d22 = int(datetime(2026, 9, 22, 11, 0, tzinfo=ET).timestamp())
    s2 = shape("sp500", "S&P 500", "^GSPC", {"timestamp": [d22, t0], "indicators": {"quote": [{"close": [97.0, 101.0]}]}}, daily)
    assert [x["date"] for x in s2["sessions"]] == ["2026-09-25"], s2["sessions"]
    # central-bank parsers on the IMF/BIS CSV shapes (a unit slip is off by 1000x, a sector slip shows GBR's 0 t)
    ir = [dict(COUNTRY="GBR", SECTOR="S1X", TIME_PERIOD="2026-M08", OBS_VALUE="0"), dict(COUNTRY="GBR", SECTOR="S1XS1311", TIME_PERIOD="2026-M08", OBS_VALUE="9976041.279"),
          dict(COUNTRY="DEU", SECTOR="S1X", TIME_PERIOD="2026-M07", OBS_VALUE="107683051.528"), dict(COUNTRY="DEU", SECTOR="S1X", TIME_PERIOD="2026-M08", OBS_VALUE="107676802.209"),
          dict(COUNTRY="DEU", SECTOR="S1XS1311", TIME_PERIOD="2026-M08", OBS_VALUE="107676802.209")]
    assert parse_irfcl_gold(ir, "GBR") == [("2026-08-01", 9976041.279 / OZ_PER_TONNE)], "prefers S1XS1311 over a zero S1X"
    g = parse_irfcl_gold(ir, "DEU"); assert [d for d, _ in g] == ["2026-08-01"] and 3349 < g[0][1] < 3350, g
    cf = [dict(COUNTRY="G001", INDICATOR="AFXRA", FXR_CURRENCY="CI_USD", TYPE_OF_TRANSFORMATION=t, TIME_PERIOD=p, OBS_VALUE=v)
          for t, p, v in [("SHRO_PT", "2026-Q1", "57.17"), ("SHRO_PT", "2026-Q2", "56.70"), ("NV_USD", "2026-Q2", "7494549610004.36")]]
    assert parse_cofer(cf, "CI_USD", "SHRO_PT") == [("2026-01-01", 57.17), ("2026-04-01", 56.70)] and abs(parse_cofer(cf, "CI_USD", "NV_USD")[0][1] - 7.4945) < 1e-3
    bs = [dict(REF_AREA="GB", UNIT_MEASURE=u, UNIT_MULT="9", TIME_PERIOD="2026-Q2", OBS_VALUE=v) for u, v in [("XDC", "799.187"), ("XDC", "799.187"), ("USD", "1070.0")]]
    assert parse_bis_assets(bs, "GB") == [("2026-04-01", 799.187)], "own currency, one row per quarter"
    assert _per("2026-Q4") == "2026-10-01" and _per("2026-M08") == "2026-08-01"
    eo = lambda *a: econ_open(datetime(*a, tzinfo=ET))
    assert eo(2026, 10, 1, 3, 0) and eo(2026, 10, 2, 16, 59) and not eo(2026, 10, 2, 17, 0) and not eo(2026, 10, 3, 12, 0) \
        and not eo(2026, 10, 4, 17, 59) and eo(2026, 10, 4, 18, 0), "econ_open window"   # Fri 17:00 ET close .. Sun 18:00 ET open
    mo = lambda *a: market_open(datetime(*a, tzinfo=ET))
    assert mo(2026, 10, 1, 9, 30) and mo(2026, 10, 1, 16, 25) and not mo(2026, 10, 1, 9, 29) \
        and not mo(2026, 10, 1, 16, 26) and not mo(2026, 10, 3, 11, 0), "market_open window"   # Sat closed
    # companies: two members, one day on the index's clock [t0, t0+300, t0+600]
    sess = [{"date": "2026-09-25", "bars": [[t0, 1.0, 100], [t0 + 300, 1.0, None], [t0 + 600, 1.0, 5]]}]   # the REAL bar shape: [t, close, volume]
    daily_c = {"AAA": [(d24, 200.0), (t0, 999.0)], "BBB": [(d24, 50.0)], "CCC": [(d24, 10.0)]}
    intr_c = {"AAA": [(d24, 190.0), (t0, 202.0), (t0 + 600, 198.0)],   # t0+300 missing: carried forward
              "BBB": [(t0, 50.0), (t0 + 300, 51.0)], "CCC": [(d24, 10.0)]}   # BBB's last bar missing: 51 carried
    c = shape_companies([("BBB", "Bee", "X"), ("AAA", "Ay", "Y"), ("CCC", "Sea", "Z"), ("DDD", "Dee", "Z")],
                        {"AAA": 3e12, "BBB": 1e11, "CCC": 5e10}, sess, intr_c, daily_c)
    assert [x["s"] for x in c["companies"]] == ["AAA", "BBB", "CCC"], c["companies"]   # biggest first, no cap = out
    m = c["sessions"][0]["m"]
    assert m[0] == [100, 100, -100], m[0]       # vs the 09-24 close 200 (not today's daily row), gap carried
    assert m[1] == [0, 200, 200], m[1]         # the LAST close carries, not the day's first
    assert m[2] is None, m[2]                   # no bars that day: nothing, not flat
    assert c["sessions"][0]["t"] == [t0, t0 + 300, t0 + 600]
    # a gap in the daily series: EEE has no 09-24 close, only 09-23's. It is left out, not measured
    # from the older close (the MOS bug); on day 2 its 09-25 close is present again and it is back.
    d23 = d24 - 86400
    sess2 = sess + [{"date": "2026-09-28", "bars": [[t0 + 3 * 86400, 1.0, None]]}]
    c2 = shape_companies([("AAA", "Ay", "Y"), ("EEE", "Ee", "Y")], {"AAA": 2e12, "EEE": 1e9}, sess2,
                         {"AAA": intr_c["AAA"] + [(t0 + 3 * 86400, 200.0)], "EEE": [(t0, 30.0), (t0 + 3 * 86400, 33.0)]},
                         {"AAA": [(d24, 200.0), (t0, 199.0)], "EEE": [(d23, 20.0), (t0, 30.0)]})
    assert c2["sessions"][0]["m"][1] is None, c2["sessions"][0]["m"]
    assert c2["sessions"][1]["m"] == [[50], [1000]], c2["sessions"][1]["m"]   # vs 09-25 closes 199 and 30
    # generalised to any index: the "index" field follows the key, not a hardcoded "sp500"
    c3 = shape_companies([("AAA", "Ay", "Y")], {"AAA": 1e12}, sess, {"AAA": intr_c["AAA"]}, daily_c, "dow")
    assert c3["index"] == "dow", c3["index"]
    # INDEX_CAP/ranking: nasdaq/russell trim to top N by precap BEFORE spending HTTP calls on prices
    assert INDEX_CAP == {"dow": 30, "sp500": 500, "nasdaq": 500, "russell": 500}, INDEX_CAP
    # a refused roster falls back to the last file's members; a cap of None ranks last, not a crash
    cm, cp = cached_roster({"companies": [{"s": "AAA", "n": "Ay", "sec": "Y", "cap": 2e12}, {"s": "BBB", "n": "Be", "sec": "Z", "cap": None}]})
    assert cm == [("AAA", "Ay", "Y"), ("BBB", "Be", "Z")] and cp == {"AAA": 2e12, "BBB": 0}, (cm, cp)
    # sector labels: normalised once for every roster (nasdaq's short names join the GICS ones)
    assert norm_sector("Technology") == "Information Technology", norm_sector("Technology")
    assert norm_sector("Finance") == "Financials" and norm_sector("") == "Other", norm_sector("Finance")
    assert norm_sector("Health Care") == "Health Care", "canonical names pass through unchanged"
    # the fear gauge (VIX) reuses shape() itself, not a parallel parser — same function, key "vix"
    vs = shape("vix", "VIX", "^VIX", intr, daily)
    assert vs["key"] == "vix" and vs["last"] == 103.0, vs
    # IMF: projections (this year and later) are not readings; a missing year is dropped
    imf = {"values": {"D": {"W": {"2023": 90.8, "2024": 92, "2025": 93.9, "2026": 95.3, "2027": 97.2}}}}
    assert parse_imf(imf, "D", "W", 2026) == [("2023-01-01", 90.8), ("2024-01-01", 92.0), ("2025-01-01", 93.9)]
    # every ECON spec has a known source and rhythm (a typo'd "q" would silently land in a branch with no door)
    specs = {s[0]: s for _, _, _, sp in ECON for s in sp}
    assert all(k in specs and "trillion" in specs[k][5] for k in ECON_SCALE), "every scaled series names its scaled unit"
    assert urllib.parse.urlparse(IMF_SDMX).hostname in UNVERIFIED_OK and "stats.bis.org" not in UNVERIFIED_OK
    assert all(s[2] in "yfimt" and s[6] in ("5min", "daily", "weekly", "monthly", "quarterly", "yearly") for _, _, _, sp in ECON for s in sp)
    assert all(s[2] == "f" for _, _, _, sp in ECON for s in sp if s[6] == "daily")   # only the publishers' daily closes get the 5 pm stamp below
    assert _px(0.07968912) == 0.079689 and _px(81969.90625) == 81969.9062   # small prices keep their digits; big ones are unchanged
    dm = econ_slow(("t2y", "2-year", "f", "DGS2", "bp", "%", "daily"), [("2026-10-15", 4.77), ("2026-10-16", 4.74)])
    assert dm["last_time"] == int(datetime(2026, 10, 16, 17, tzinfo=ET).timestamp()), dm   # its own day's close, never now
    assert "last_time" not in econ_slow(("m", "M", "f", "X", "pct", "u", "monthly"), [("2026-08-01", 1.0), ("2026-09-01", 2.0)])
    # economy: a member is last-vs-the-reading-before, dated by its own reading
    rows = [("2026-06-01", 10.0), ("2026-08-01", 12.5)]
    f = econ_slow(("x", "X", "f", "X", "pct", "u", "monthly"), rows)
    assert (f["prev"], f["last"], f["asof"], f["prev_asof"]) == (10.0, 12.5, "2026-08-01", "2026-06-01"), f
    yr = [(f"2025-{m:02d}-01", 100.0 + m) for m in range(1, 13)] + [("2026-01-01", 120.0), ("2026-02-01", 121.0)]
    assert econ_slow(("x", "X", "f", "X", "pct", "u", "monthly"), yr)["yoy"] == round((121 / 102 - 1) * 100, 2)   # Feb 26 vs Feb 25
    daily_e = {"timestamp": [d24, t0], "indicators": {"quote": [{"close": [100.0, 103.0]}]}}
    intr_e = {"timestamp": [t0 + 60, t0 + 360], "indicators": {"quote": [{"close": [104.0, 105.0]}]}}
    y = econ_yahoo(("g", "G", "y", "G=F", "pct", "u", "5min"), daily_e, intr_e)
    assert (y["prev"], y["last"], y["freq"], y["last_time"]) == (100.0, 105.0, "5min", t0 + 360), y   # newest intraday vs the close before today's bar
    y2 = econ_yahoo(("g", "G", "y", "G=F", "pct", "u", "5min"), daily_e, None)
    assert (y2["prev"], y2["last"], y2["freq"]) == (100.0, 103.0, "daily") and y2["bars"] == [], y2   # thin market: daily only, said so
    intr_m = dict(intr_e, meta={"previousClose": 104.5})
    assert econ_yahoo(("g", "G", "y", "G=F", "pct", "u", "5min"), daily_e, intr_m)["prev"] == 104.5   # roll: Yahoo's settle for this contract beats the spliced daily row
    fz = {"timestamp": [d24 - 3 * 86400, d24 - 2 * 86400, d24, t0], "indicators": {"quote": [{"close": [100.0, 100.0, 100.0, 100.0]}]}}
    intr_fz = {"timestamp": [d24 + 60, t0 + 60], "indicators": {"quote": [{"close": [107.0, 108.0]}]}}
    assert econ_yahoo(("g", "G", "y", "G=F", "pct", "u", "5min"), fz, intr_fz)["prev"] == 107.0   # frozen settlement: last real print, not +8%
    try: econ_yahoo(("g", "G", "y", "G=F", "pct", "u", "5min"), fz, None); assert False
    except ValueError: pass                                                                       # frozen and nothing else: no move invented
    try: econ_yahoo(("g", "G", "y", "G=F", "pct", "u", "5min"), {"timestamp": [t0], "indicators": {"quote": [{"close": [1.0]}]}}, None); assert False
    except ValueError: pass                                                                       # one close is not a move
    try: econ_slow(("x", "X", "f", "X", "pct", "u", "monthly"), [("2026-08-01", 1.0)]); assert False
    except ValueError: pass                                                                       # nor is one reading
    # a source that is down: the series keeps its last REAL reading (marked carried, its own date intact);
    # one with no earlier reading is listed as missing with the reason; nothing is invented either way
    g = globals(); real = (g["get"], g["get_primary"], g["get_trade"])
    def down(*a, **k): raise OSError("down")
    g["get"], g["get_primary"], g["get_trade"] = down, down, down
    try:
        prev_e = {"groups": [{"members": [{"key": "brent", "sym": "BZ=F", "name": "Brent crude", "last": 98.6, "asof": "2026-09-28", "freq": "5min"}]}]}
        out = build_economy(prev_e)
    finally:
        g["get"], g["get_primary"], g["get_trade"] = real
    energy = out["groups"][0]["members"]
    assert [m["key"] for m in energy] == ["brent"] and energy[0]["carried"] and energy[0]["last"] == 98.6, energy
    assert any(x["name"] == "WTI crude" and "down" in x["why"] for x in out["missing"]) and not any(x["name"] == "Brent crude" for x in out["missing"]), out["missing"]
    # between slow fetches a slow number is reused untouched and the slow sources are not asked; a price is always asked
    slow_spec = next(s for _, _, _, sp in ECON for s in sp if s[2] != "y")
    kept = {"key": slow_spec[0], "sym": slow_spec[3], "name": slow_spec[1], "last": 1.5, "asof": "2026-09-01", "freq": "monthly"}
    asked = []
    def spy(*a, **k): asked.append(a); raise OSError("down")
    doors = ("get_primary", "get_trade", "get_imf", "get_sdmx", "get_csv"); real_d = [g[d] for d in doors]
    g["get"] = spy; g.update({d: down for d in doors})
    try:
        out = build_economy({"slow_at": int(time.time()) - 60, "groups": [{"members": [kept, prev_e["groups"][0]["members"][0]]}]})
        late = build_economy({"slow_at": int(time.time()) - SLOW_EVERY - 1, "groups": [{"members": [kept]}]})
    finally:
        g["get"] = real[0]; g.update(zip(doors, real_d))
    got = [m for gr in out["groups"] for m in gr["members"]]
    assert [(m["key"], m.get("carried")) for m in got] == [("brent", True), (slow_spec[0], None)] and asked, (got, len(asked))   # the price was asked (and carried: its door is down), the slow number was not
    assert out["slow_at"] < int(time.time()) - 30 and late["slow_at"] >= int(time.time()) - 5, (out["slow_at"], late["slow_at"])
    assert [m for gr in late["groups"] for m in gr["members"]][0].get("carried"), late   # past SLOW_EVERY the source IS asked again
    # the publishers' own files (offline fixtures shaped like the real ones)
    assert parse_freddie("date,pmms30,pmms30p\n12/17/2026,7.15,\n12/24/2026,7.21,\n12/31/2026,,\n") == [("2026-12-17", 7.15), ("2026-12-24", 7.21)]
    bl = {"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"seriesID": "X", "data": [{"year": "2026", "period": "M11", "value": "4.0"}, {"year": "2026", "period": "M10", "value": "-"}, {"year": "2026", "period": "M13", "value": "9"}, {"year": "2026", "period": "M09", "value": "4.1"}]}]}}
    assert parse_bls(bl) == {"X": [("2026-09-01", 4.1), ("2026-11-01", 4.0)]}                           # a dash is no reading; M13 is the annual average
    try: parse_bls({"status": "REQUEST_NOT_PROCESSED", "message": ["daily threshold reached"]}); assert False
    except ValueError: pass                                                                            # the quota refusal raises: the member keeps its old value
    fed = [["Series Description", "a", "b"], ["Unit:", "u", "u"], ["Multiplier:", "1", "1"], ["Currency:", "USD", "USD"],
           ["Unique Identifier:", "H6/H6_M1/M1.M", "H6/H6_M1/MCU_N.M"], ["Time Period", "M1.M", "MCU_N.M"], ["2026-10", "20167.2", "1"], ["2026-11", "20243.7", "ND"]]
    assert parse_fed(fed, "M1.M") == [("2026-10-01", 20167.2), ("2026-11-01", 20243.7)] and parse_fed(fed, "MCU_N.M") == [("2026-10-01", 1.0)]
    assert parse_treasury('Date,"1 Mo","2 Yr"\n12/29/2026,4.34,4.85\n12/28/2026,4.36,\n12/24/2026,4.4,4.85\n', "2 Yr") == [("2026-12-24", 4.85), ("2026-12-29", 4.85)]
    deb = [{"record_date": d, "tot_pub_debt_out_amt": str(v * 1e6)} for d, v in (("2026-03-30", 1), ("2026-03-31", 2), ("2026-06-30", 3), ("2026-07-01", 4), ("2026-08-03", 5))]
    assert parse_fiscal_debt(deb) == [("2026-01-01", 2.0), ("2026-04-01", 3.0)], parse_fiscal_debt(deb)   # first-day-of-quarter dating, the open quarter is not a reading
    hdr = [(3, {"C": "Balance", "F": "Exports", "I": " Imports"}), (4, {"B": "Total", "C": "Goods (1)", "F": "Goods (1)", "I": "Goods (1)"})]
    ex = hdr + [(5, {"A": "2026"}), (6, {"A": "Jan. - Oct.", "B": "9"}), (7, {"A": "April (R)", "B": "-1", "C": "-2", "F": "5", "I": "7"}), (8, {"A": "November", "B": ""})]
    try: parse_exhibit([(3, {"C": "Balance"})] + ex[2:]); assert False
    except ValueError: pass                                                                            # headings moved: refuse, never read the wrong column
    assert parse_exhibit(ex)["C"] == [("2026-04-01", -2.0)] and parse_exhibit(ex)["B"] == [("2026-04-01", -1.0)] and parse_exhibit(ex)["I"] == [("2026-04-01", 7.0)]
    pg = "<td id='row5'>  October   2026  </td>\n<td headers='a' align='right'>   12,213.1  </td>\n<td headers='b'>  32,782.2  </td><td>-20,569.1</td><td id='row6'><b> TOTAL     2026</b></td>"
    assert parse_trade_page(pg) == [("2026-10-01", -20569.1)]                                         # the page's own Balance cell
    assert parse_pce([(8, {"D": "2026M10", "E": "2026M11", "A": "Line"}), (9, {"A": "1", "D": "22543541", "E": "22632764"})]) == [("2026-10-01", 22543.5), ("2026-11-01", 22632.8)]
    assert parse_ecb("TIME_PERIOD,OBS_VALUE\n2026-W51,5905921\n") == [("2026-12-18", 5905921.0)]       # the Friday of the ISO week
    assert parse_oecd("REF_AREA,TIME_PERIOD,OBS_VALUE\nDEU,2026-11,3.2955\nGBR,2026-11,5.1\n", "DEU") == [("2026-11-01", 3.2955)]
    assert parse_bts([{"obs_date": "2026-10-01T00:00:00.000", "tsi_freight": "136.4"}, {"obs_date": "2026-09-01T00:00:00.000"}], "tsi_freight") == [("2026-10-01", 136.4)]
    mr = [(6, {"J": "Adjusted2"}), (7, {"J": "2026"}), (8, {"J": "Nov.3", "K": "Oct.", "L": "Sept."}), (11, {"B": "Retail & food services, "}), (12, {"B": "  total ………", "J": "748738", "K": "748693", "L": "746553"})]
    assert parse_marts(mr) == [("2026-09-01", 746553.0), ("2026-10-01", 748693.0), ("2026-11-01", 748738.0)]
    shifted = [(6, {"J": "Adjusted2"}), (7, {"J": "2026"}), (8, {"J": "Nov.3", "K": "Oct.", "L": "Sept."}), (11, {"B": "Retail & food services, "}), (12, {"B": "Total (excl. motor vehicle & parts) …", "J": "1", "K": "1", "L": "1"})]
    try: parse_marts(shifted); assert False
    except ValueError: pass                                                                            # a shifted row must not be read as the total
    assert parse_marts([(6, {"J": "Adjusted2"}), (7, {"J": "2027", "K": "2026"}), (8, {"J": "Jan.3", "K": "Dec.", "L": "Nov."}), (11, {"B": "Retail & food services, "}), (12, {"B": "total", "J": "3", "K": "2", "L": "1"})]) == [("2026-11-01", 1.0), ("2026-12-01", 2.0), ("2027-01-01", 3.0)]
    assert parse_mrts_year([(5, {"C": "Sept. 2026", "D": "June 2026", "E": "September 2027"}), (6, {"B": "ADJUSTED"}), (7, {"B": "Retail and food services sales, total", "C": "1", "D": "2", "E": "3"})]) == [("2026-09-01", 1.0), ("2026-06-01", 2.0), ("2027-09-01", 3.0)]
    mj = [(5, {"C": "Jan. 2026", "D": "Feb. 2026(p)"}), (6, {"B": "ADJUSTED(2)"}), (7, {"B": "Retail and food services sales, total", "C": "1", "D": "2", "E": "3"})]
    assert parse_mrts_year([(4, {"B": "NOT ADJUSTED"}), (5, {"C": "Jan. 2026", "D": "Feb. 2026(p)", "E": "May 2026"}), (6, {"B": "Retail and food services sales, total", "C": "9"})] + mj[1:]) == [("2026-01-01", 1.0), ("2026-02-01", 2.0), ("2026-05-01", 3.0)]
    assert set(PRIMARY) <= {s[3] for _, _, _, sp in ECON for s in sp if s[2] == "f"} and BLS_IDS.keys() <= PRIMARY.keys()
    assert {s[3] for _, _, _, sp in ECON for s in sp if s[2] == "f"} == set(PRIMARY), "every f member has a publisher door and every door has a member: no FRED fallback"
    assert not [k for k in ("FRED", "get_fred", "parse_fred") if k in globals()], "nothing in this file reads FRED"
    # Department of Labor weekly claims: found by tag, blanks (not published yet) skipped, a changed layout raises
    wk = lambda i, sa: "<week><weekEnded>%s</weekEnded><InitialClaims><NSA>1,000</NSA><SF>100.0</SF><SA>%s</SA><SA4WK>1</SA4WK></InitialClaims></week>" % ((datetime(2025, 1, 4) + timedelta(days=7 * i)).strftime("%m/%d/%Y"), sa)
    dxml = lambda n, blank=2: '<r539cyNational rundate="12/30/2026">' + "".join(wk(i, "&#160;" if i >= n - blank else f"{200000 + 1000 * i:,}") for i in range(n)) + "</r539cyNational>"
    dc = parse_dol_claims(dxml(60))
    assert len(dc) == 58 and dc[-1] == ((datetime(2025, 1, 4) + timedelta(days=7 * 57)).strftime("%Y-%m-%d"), 257000.0) and dc[-2][1] == 256000.0, dc[-2:]     # the two blank newest weeks are skipped, not filled
    for bad_dol in (dxml(60).replace("r539cyNational", "other"), dxml(60).replace("<SA>", "<SAx>").replace("</SA>", "</SAx>"), dxml(30), dxml(60).replace("<SA>200,000", "<SA>2,000"), dxml(60).replace("01/04/2025", "2025-01-04")):
        try: parse_dol_claims(bad_dol); raise AssertionError("a bad Department of Labor file was accepted")
        except ValueError: pass
    # FHFA workbook: the 'USA (SA)' column is found by its header, the NSA column beside it is not used
    def fhfa_rows(n, title="Monthly FHFA House Price Index for Census Divisions and U.S.\nPurchase-Only Index\n\nNSA=Not Seasonally Adjusted; SA=Seasonally Adjusted", skip=None):
        rs = [(2, {"A": title}), (4, {"A": "Month", "B": "Pacific\n(NSA)", "T": "USA\n\n(NSA)", "U": "USA\n\n(SA)"})]
        for i in range(n):
            if i == skip: continue
            y, m = 1991 + i // 12, i % 12 + 1
            rs.append((5 + i, {"A": str((datetime(y, m, 1) - datetime(1899, 12, 30)).days), "T": str(100 + i), "U": str(200 + i)}))
        return rs
    fh = parse_fhfa({"S": fhfa_rows(400)})
    assert fh[0] == ("1991-01-01", 200.0) and fh[-1] == ("2024-04-01", 599.0) and len(fh) == 400, (fh[0], fh[-1])     # the SA values (200+), not the NSA ones (100+)
    for bad_fh in ({"S": fhfa_rows(400, title="All-Transactions Index")}, {"S": fhfa_rows(400, skip=100)}, {"S": fhfa_rows(100)}, {"S": [(r, {k: v.replace("USA\n\n(SA)", "USA (X)") for k, v in c.items()}) for r, c in fhfa_rows(400)]}):
        try: parse_fhfa(bad_fh); raise AssertionError("a bad FHFA workbook was accepted")
        except ValueError: pass
    # Federal Reserve GZ spread: columns by name, in any order; gaps, odd dates and unit slips raise
    gzt = lambda n, extra="": "date,gz_spread,ebp,est_prob\n" + "".join("%d-%02d-01,%.4f,-0.1,0.2\n" % (1973 + i // 12, i % 12 + 1, 1 + i / 1000) for i in range(n)) + extra
    gs = parse_gz_spread(gzt(650))
    assert gs[0] == ("1973-01-01", 1.0) and gs[-1][0] == "2027-02-01" and len(gs) == 650
    assert parse_gz_spread("ebp,est_prob,gz_spread,date\n" + "".join("0,0,%.4f,%d-%02d-01\n" % (1 + i / 1000, 1973 + i // 12, i % 12 + 1) for i in range(650)))[0][1] == 1.0
    for bad_gz in (gzt(650).replace("gz_spread", "spread"), gzt(650, "2027-04-01,1.0,0,0\n"), gzt(650).replace("1973-02-01", "1973-02-15"), gzt(650, "2027-03-01,150,0,0\n"), gzt(100)):
        try: parse_gz_spread(bad_gz); raise AssertionError("a bad GZ file was accepted")
        except ValueError: pass
    try: get_primary("NOSUCH"); raise AssertionError("a series with no door fell back to something")
    except ValueError: pass
    # M1: a new year's Treasury file answers 404 until its first business day: fall back to the year before; raise only when both fail
    head = 'Date,"1 Mo","2 Yr"\n'; old_y = head + "12/30/2026,4.4,4.8\n12/31/2026,4.4,4.85\n"
    def tsy_case(new_year):
        saved = g["http_bytes"]
        def fake(url, *a, **k):
            if f"/{datetime.now(timezone.utc).year}/" in url:
                if isinstance(new_year, Exception): raise new_year
                return new_year.encode()
            return old_y.encode()
        g["http_bytes"] = fake
        try: return treasury_rate("daily_treasury_yield_curve", "2 Yr")
        finally: g["http_bytes"] = saved
    cur = f"{datetime.now(timezone.utc).year}"
    assert tsy_case(urllib.error.HTTPError("u", 404, "nf", {}, None))[-1] == ("2026-12-31", 4.85)      # 404
    assert tsy_case(head)[-1] == ("2026-12-31", 4.85) and tsy_case("")[-1] == ("2026-12-31", 4.85)     # header only, empty body
    assert tsy_case(head + "01/04/2027,4.3,4.81\n")[-2:] == [("2026-12-31", 4.85), ("2027-01-04", 4.81)]  # one row: the year before fills in
    assert tsy_case("<html>Page not found</html>")[-1] == ("2026-12-31", 4.85)
    saved = g["http_bytes"]
    def dead(url, *a, **k): raise OSError("down")
    g["http_bytes"] = dead
    try: treasury_rate("daily_treasury_yield_curve", "2 Yr"); assert False
    except OSError: pass                                                                                # both years fail: it raises
    finally: g["http_bytes"] = saved
    # the xlsx reader: sheet found through the workbook's relationships, inline strings, no phonetic runs
    import zipfile
    bx = io.BytesIO()
    with zipfile.ZipFile(bx, "w") as z:
        z.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Second" sheetId="9" r:id="rId7"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="worksheets/data.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><r><t>Sh</t></r><r><t>ared</t></r><rPh><t>PHONETIC</t></rPh></si></sst>')
        z.writestr("xl/worksheets/data.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>inline</t></is></c><c r="C1"><v>2.5</v></c></row></sheetData></worksheet>')
    assert _xml_sheets(bx.getvalue()) == {"Second": [(1, {"A": "Shared", "B": "inline", "C": "2.5"})]}
    try: parse_bls({"status": "REQUEST_SUCCEEDED", "Results": {"series": []}}); assert False
    except ValueError: pass                                                                            # an answer with no series is a failure
    # H1 + M2: a monthly number is re-asked every MONTHLY_EVERY (not pushed forward by the rounds that reuse it), and a source never steps a number back
    mspec = [sp_ for _, _, _, sp in ECON for sp_ in sp if sp_[2] != "y"]
    t_now = [1_800_000_000.0]; real_time = time.time; real_sleep = time.sleep
    calls_ = {}; stale_rows = {"on": False}; claims_lag = {"days": 14, "fixed": None}
    def rows_fake(spec):
        return [("2026-06-01", 1.0), ("2026-07-01", 2.0)] if not stale_rows["on"] else [("2026-05-01", 1.0), ("2026-06-01", 2.0)]
    by_sid = {sp_[3]: sp_ for sp_ in mspec}
    def f_primary(sid):
        assert sid in PRIMARY, sid               # every "f" member has a publisher door: there is no fallback to count
        calls_[sid] = calls_.get(sid, 0) + 1
        t_now[0] += 1.0                          # every ask takes a second, so stamps taken one by one would all differ
        if sid == "ICSA":                        # claims: weeks ending 21 and 14 days ago, or (claims_lag) 47 and 40 days ago
            lag = claims_lag["days"]; d_ = lambda n: datetime.fromtimestamp(t_now[0] - 86400 * n, timezone.utc).date().isoformat()
            if claims_lag["fixed"]: return [((datetime.fromisoformat(claims_lag["fixed"]) - timedelta(days=7)).date().isoformat(), 200000.0), (claims_lag["fixed"], 210000.0)], "x"
            return [(d_(lag + 7), 200000.0), (d_(lag), 210000.0)], "x"
        return rows_fake(by_sid[sid]), "x"
    def f_trade(code): calls_[code] = calls_.get(code, 0) + 1; return rows_fake(None)
    def f_imf(code): calls_[code] = calls_.get(code, 0) + 1; return rows_fake(None)
    def f_sdmx(code): calls_[code] = calls_.get(code, 0) + 1; return rows_fake(None), "x"
    def no_yahoo(*a, **k): raise OSError("off")
    keep_ = {n_: g[n_] for n_ in ("get_primary", "get_trade", "get_imf", "get_sdmx", "get")}
    g.update(get_primary=f_primary, get_trade=f_trade, get_imf=f_imf, get_sdmx=f_sdmx, get=no_yahoo)
    time.time = lambda: t_now[0]; time.sleep = lambda s_: None
    import contextlib
    try:
        with contextlib.redirect_stderr(io.StringIO()):
            first = build_economy(None)
            slow_keys = [sp_[0] for sp_ in mspec if sp_[6] in ("monthly", "quarterly")]
            assert slow_keys and all(k in first["asked"] for k in slow_keys if k not in ()), "monthly numbers get an asked time"
            bk_ = [sp_[0] for sp_ in mspec if sp_[3] in BLS_IDS]
            assert len(bk_) == 6 and len({first["asked"][k] for k in bk_}) == 1, "the six BLS keys share one asked time"
            # asked 5h57m ago, rounds 3 minutes apart: the first round reuses (the slow round is fresh), the second must ask
            prev_ = json.loads(json.dumps(first)); prev_["asked"] = {k: int(t_now[0]) - (5 * 3600 + 57 * 60) for k in slow_keys + ["claims"]}; prev_["slow_at"] = int(t_now[0]) - 900
            calls_.clear(); r1 = build_economy(prev_)
            assert not any(calls_.get(sp_[3]) for sp_ in mspec if sp_[0] in slow_keys), "asked 5h57m ago: not asked yet"
            assert r1["asked"] == prev_["asked"], "a reused number keeps its old asked time (the stamp is not pushed forward)"
            t_now[0] += 180; r2 = build_economy(json.loads(json.dumps(r1)))
            assert all(calls_.get(sp_[3] if sp_[2] not in "t" else sp_[3]) for sp_ in mspec if sp_[0] in slow_keys), "after 6h the door is asked"
            # a 30-hour simulation, a round every 3 minutes: each monthly source is asked about 5 times
            calls_.clear(); cur_ = json.loads(json.dumps(first))
            for _ in range(600):
                t_now[0] += 180; cur_ = json.loads(json.dumps(build_economy(cur_)))
            mult_ = {}
            for sp_ in mspec:
                if sp_[0] in slow_keys: mult_[sp_[3]] = mult_.get(sp_[3], 0) + 1      # two members may read the same series: each asks once per 6 hours
            assert all(len({cur_["asked"][k] for k in bk_}) == 1 for _ in [0]), "after 30 hours of rounds the BLS stamps still agree"
            counts = [calls_.get(k_, 0) / m_ for k_, m_ in mult_.items()]
            assert all(5 <= c <= 6 for c in counts), {k_: calls_.get(k_) for k_, m_ in mult_.items() if calls_.get(k_, 0) / m_ > 6}
            # M2: a source whose newest reading is older than the stored one is kept (carried), never stepped back
            stale_rows["on"] = True; t_now[0] += 7 * 3600
            back = build_economy(json.loads(json.dumps(cur_)))
            assert all(m["asof"] == "2026-07-01" for gr in back["groups"] for m in gr["members"] if m["key"] in slow_keys) and all(m.get("carried") for gr in back["groups"] for m in gr["members"] if m["key"] in slow_keys)
            # claims: shown while the newest week is 21 days old or less; behind -> "not shown" with a reason, asked only every 6 hours; back by itself
            cl = lambda o: [m for gr in o["groups"] for m in gr["members"] if m["key"] == "claims"]
            claims_lag["days"] = 14; stale_rows["on"] = False; t_now[0] += 7 * 3600
            c0 = build_economy(json.loads(json.dumps(cur_))); assert len(cl(c0)) == 1 and "claims" not in c0["behind"], "14 days old: shown"
            frozen = cl(c0)[0]["asof"]; claims_lag["fixed"] = frozen        # the file stops moving while the clock does
            t_now[0] += 5 * 86400                                           # about 19 days old
            c1 = build_economy(json.loads(json.dumps(c0)))
            assert len(cl(c1)) == 1 and not c1["behind"], "19 days old: still shown"
            t_now[0] += 4 * 86400; calls_.pop("ICSA", None)                 # about 23 days old
            c2 = build_economy(json.loads(json.dumps(c1)))
            assert not cl(c2) and c2["behind"] == ["claims"] and any(x["name"] == "Jobless claims" and "behind" in x["why"] for x in c2["missing"]), ("over 21 days old: not shown, said why", cl(c2), c2["behind"])
            calls_.pop("ICSA", None); t_now[0] += 180
            c3 = build_economy(json.loads(json.dumps(c2)))
            assert not cl(c3) and "claims" in c3["behind"] and not calls_.get("ICSA") and any(x["name"] == "Jobless claims" for x in c3["missing"]), "hidden, and not asked again inside 6 hours"
            claims_lag["fixed"] = None; claims_lag["days"] = 3; t_now[0] += 6 * 3600
            c4 = build_economy(json.loads(json.dumps(c3)))
            assert len(cl(c4)) == 1 and c4["behind"] == [] and not any(x["name"] == "Jobless claims" for x in c4["missing"]), "the file caught up: shown again by itself"
            assert is_behind("ICSA", "2020-01-01") and not is_behind("CPIAUCSL", "2020-01-01"), "only the claims series has a lag rule"
    finally:
        time.time = real_time; time.sleep = real_sleep; g.update(keep_)
    import inspect; print(f"✓ fetch selfcheck: {len(re.findall(r'\bassert\b', inspect.getsource(selfcheck)))} assert statements, all passed")

if __name__ == "__main__":
    if "--selfcheck" in sys.argv: selfcheck(); sys.exit(0)
    if "--economy" in sys.argv:
        here = pathlib.Path(__file__).parent / "data"
        try: prev = json.loads((here / "economy.json").read_text())
        except Exception: prev = None
        data = build_economy(prev)
        (here / "economy.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
        n = sum(len(g["members"]) for g in data["groups"])
        print(f'economy: {n} series live in {len(data["groups"])} groups, {len(data["missing"])} not live -> data/economy.json')
        sys.exit(0)
    if "--market-open" in sys.argv:
        sys.exit(0 if market_open() else 1)
    if "--econ-open" in sys.argv:
        sys.exit(0 if econ_open() else 1)
    if any(a.startswith("--") and a.endswith("-open") for a in sys.argv):    # a typo'd mode must not fall through to a full fetch
        print(f"fetch.py: unknown mode {sys.argv[1:]} (market-open | econ-open)", file=sys.stderr); sys.exit(2)
    if "--companies" in sys.argv:
        here = pathlib.Path(__file__).parent / "data"
        i = sys.argv.index("--companies")
        key = sys.argv[i + 1] if len(sys.argv) > i + 1 and sys.argv[i + 1] in ROSTERS else "sp500"
        fname = "companies.json" if key == "sp500" else f"companies-{key}.json"   # sp500 URL unchanged
        try: prev = json.loads((here / fname).read_text())
        except Exception: prev = None
        data = build_companies(json.loads((here / "market.json").read_text()), key, prev)
        (here / fname).write_text(json.dumps(data, separators=(",", ":")) + "\n")
        m = json.loads((here / "market.json").read_text())   # the market file's door list must not lag a file this round just wrote
        if m.get("companies") != companies_on_disk(here):
            m["companies"] = companies_on_disk(here); (here / "market.json").write_text(json.dumps(m, separators=(",", ":")) + "\n")
        last = data["sessions"][-1]; up = sum(1 for x in last["m"] if x and x[-1] > 0)
        print(f'companies[{key}]: {len(data["companies"])} members, {len(data["sessions"])} days, '
              f'{last["date"]}: {up} up of {sum(1 for x in last["m"] if x)} priced -> data/{fname}')
        sys.exit(0)
    out = pathlib.Path(sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else
                       pathlib.Path(__file__).parent / "data" / "market.json")
    data = build()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    for i in data["indexes"]:
        print(f'{i["name"]:13} {i["session_date"]} last {i["last"]:>10} prev {i["prev_close"]:>10} '
              f'{(i["last"]/i["prev_close"]-1)*100:+.2f}%  {len(i["bars"])} bars')
