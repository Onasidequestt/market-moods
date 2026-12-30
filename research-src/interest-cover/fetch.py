#!/usr/bin/env python3
"""Writes data/interest-cover.json for research/interest-cover.html. Standard library only.

  python3 research-src/interest-cover/fetch.py [--selfcheck | --sic-seed]

Question: in each year, how many U.S.-listed companies earned less from their business (operating income) than the
interest they owed on their debt (interest expense)? Coverage ratio = operating income / interest expense.

Sources, public and free, no key:
  SEC   XBRL "frames": one tagged figure for every company for one calendar-year-aligned period,
          data.sec.gov/api/xbrl/frames/us-gaap/<Tag>/USD/CY<year>.json      (twelve-month figures)
          data.sec.gov/api/xbrl/frames/us-gaap/Assets/USD/CY<year>Q<n>I.json (balance sheet dates)
        Frame CY2023 holds fiscal years that end from June 30, 2023 to late June 2024.
        Operating income: OperatingIncomeLoss.
        Interest expense, first tag that has a positive figure for the same fiscal year (totals before the
          debt-only figure): InterestExpense, InterestExpenseNonoperating, InterestAndDebtExpense, InterestExpenseDebt.
        InterestPaidNet (cash paid for interest) and the two tags for interest net of interest income
          (InterestIncomeExpenseNet, InterestIncomeExpenseNonoperatingNet) are read too, but only for side counts.
        Revenue: the largest figure under eleven revenue tags (REV below) for the same fiscal year. Used only as a
          floor, so a company that tags goods and services separately is measured by the larger of the two.
        Size: Assets at the fiscal year end.
  SEC   XBRL "company concept", one tag for one company: data.sec.gov/api/xbrl/companyconcept/CIK##########/us-gaap/
        InterestExpenseNonoperating.json. Needed because the frames for that tag (in wide use since the 2023
        reports) hold only part of the filings; the company files do carry the figures. Asked, for years from
        TOPUP_FROM, only for non-financial companies that have operating income but no total interest-expense
        tag in the frame, when there is a sign of debt: any cash interest paid, a debt-only interest tag (from
        2023), or an interest tag in an earlier year. No dollar floor is applied before asking, so the floors
        table and the funnel see small figures too. The list shrinks as new annual reports restate earlier years.
  SEC   Industry codes (SIC): research-src/interest-cover/sic.json, built by --sic-seed from sub.txt inside the SEC's
        quarterly Financial Statement Data Sets (read with byte-range requests, a few hundred KB per quarter). A
        company not in that file is looked up in data.sec.gov/submissions/CIK##########.json (at most SIC_CAP a run)
        and remembered in the output file.
  SEC   www.sec.gov/files/company_tickers.json: ticker to CIK, for this site's S&P 500 list (data/companies.json).
  Fed   H.15 Selected Interest Rates, Treasury constant maturities, daily, from the Board's Data Download Program.
        The page shows the average of the daily figures in each calendar year (our arithmetic).

The SEC asks automated readers to name themselves (SEC_UA overrides the default below) and to stay under ten
requests a second; this script waits 1 s between requests (one a second). On a 429 or 403 answer it waits
ten minutes, once, before giving up. About 370 frame requests a run (many for retired tags, which answer 404),
plus the company-concept requests described above. Responses are cached on disk when IC_CACHE names a folder, or
~/marketmoods-interest-cover/cache exists.

A year is "final" from October 1 of the next year (every fiscal year in the frame is past its filing deadline). Before
that it is published as "partial" once 60% as many companies as the year before have reported, and held back until
then. If the SEC fails, the last published file stays. If only the Fed fails, the last published rates stay. The file
is written only when a number changed, and never when a published year would lose more than 15% of its companies.
"""
import csv, gzip, hashlib, io, json, os, statistics, struct, sys, time, urllib.error, urllib.request, zlib
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "interest-cover.json")
SEED = os.path.join(HERE, "sic.json")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
_c = os.environ.get("IC_CACHE") or os.path.expanduser("~/marketmoods-interest-cover/cache")
CACHE = _c if os.path.isdir(_c) else None

FRAMES = "https://data.sec.gov/api/xbrl/frames/us-gaap/%s/USD/%s.json"
CONCEPT = "https://data.sec.gov/api/xbrl/companyconcept/CIK%010d/us-gaap/%s.json"
SUBMIT = "https://data.sec.gov/submissions/CIK%010d.json"
TICKERS = "https://www.sec.gov/files/company_tickers.json"
FSDS = "https://www.sec.gov/files/dera/data/financial-statement-data-sets/%dq%d.zip"
H15 = ("https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=bf17364827e38702b42a58cf8eaa3f78"
       "&lastobs=&from=&to=&filetype=csv&label=include&layout=seriescolumn&type=package")
H15_COLS = {"m3": "RIFLGFCM03_N.B", "y10": "RIFLGFCY10_N.B"}

FIRST = 2011                      # first year with every size of company filing in XBRL
OP = "OperatingIncomeLoss"
INT = ["InterestExpense", "InterestExpenseNonoperating", "InterestAndDebtExpense", "InterestExpenseDebt"]   # three totals, then debt only
TOTAL = INT[:3]
TOPUP = "InterestExpenseNonoperating"; TOPUP_FROM = 2022; DEBT_ONLY_FROM = 2023
NET = ["InterestIncomeExpenseNet", "InterestIncomeExpenseNonoperatingNet"]   # interest net of interest income: side counts only
REC_FROM = 2018                   # second constant set, and the year from which "first counted" companies are tracked
CASH = "InterestPaidNet"
REV = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet",
       # labels retired in 2018 or used by one industry; without them about 390 companies a year before 2016 had no revenue figure
       "SalesRevenueGoodsNet", "SalesRevenueServicesNet", "OilAndGasRevenue", "RegulatedAndUnregulatedOperatingRevenue",
       "ElectricUtilityRevenue", "HealthCareOrganizationRevenue", "RefiningAndMarketingRevenue"]
MIN_INT = 1_000_000               # the page's rule: interest expense of at least $1 million ...
MIN_REV = 10_000_000              # ... and revenue of at least $10 million
S_INT = [1, 100_000, 1_000_000, 10_000_000]          # thresholds for the "how the count changes" table (1 = any)
S_REV = [0, 1_000_000, 10_000_000, 100_000_000]      # 0 = no revenue floor (companies with no revenue figure count too)
BANDS = [100e6, 1e9, 10e9]        # total assets: under $100M, $100M to $1B, $1B to $10B, $10B and over
SECTORS = ["mine", "build", "drug", "tech", "mfg", "trans", "comm", "util", "trade", "soft", "health", "serv", "other"]
# a new holding company took over the filings of an older one: new CIK -> old CIK (Exxon Mobil, BlackRock, Bunge)
PRED = {2115436: 34088, 2012383: 1364742, 1996862: 1144519}
SIC_CAP = 400
PAUSE = 1.0

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = [0.0]; _waited = [False]; LONG_WAIT = 600
def get(url, max_age=None, ua=SEC_UA, headers=None, ok404=False):
    """One polite GET. Cached on disk when a cache folder exists. With ok404 a missing page returns None."""
    key = url + (json.dumps(headers, sort_keys=True) if headers else "")
    p = os.path.join(CACHE, hashlib.sha1(key.encode()).hexdigest()) if CACHE else None
    if p and os.path.exists(p) and (max_age is None or time.time() - os.path.getmtime(p) < max_age):
        b = open(p, "rb").read()
        return None if (ok404 and b == b"") else b
    last = None
    for i in range(4):
        try:
            wait = PAUSE - (time.time() - _last[0])
            if wait > 0: time.sleep(wait)
            _last[0] = time.time()
            h = {"User-Agent": ua, "Accept-Encoding": "gzip"}; h.update(headers or {})
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120) as r:
                b = r.read()
                if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
                if headers and "Range" in headers and r.status != 206: raise ValueError("the server ignored the byte range")
            if p: open(p, "wb").write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404:
                if not ok404: raise
                if p: open(p, "wb").write(b"")
                return None
            last = e
            if e.code in (429, 403):                # the server is asking us to slow down: wait ten minutes, once a run
                if _waited[0]: raise
                _waited[0] = True; log("HTTP %d from %s: waiting ten minutes, once" % (e.code, url.split("/")[2])); time.sleep(LONG_WAIT)
            else: time.sleep(3 + 6 * i)
        except Exception as e:
            last = e; time.sleep(3 + 6 * i)
    raise last

# ---------- pure arithmetic (covered by --selfcheck) ----------
def sector(sic):
    """SIC code -> the page's sector key; 'fin' = finance, insurance and real estate (left out)."""
    d = sic // 100
    if 60 <= d <= 69: return "fin"
    if 10 <= d <= 14: return "mine"
    if 15 <= d <= 17: return "build"
    if d == 28: return "drug"
    if d in (35, 36, 38): return "tech"
    if 20 <= d <= 39: return "mfg"
    if 40 <= d <= 47: return "trans"
    if d == 48: return "comm"
    if d == 49: return "util"
    if 50 <= d <= 59: return "trade"
    if 7370 <= sic <= 7379: return "soft"
    if d == 80: return "health"
    if 70 <= d <= 89: return "serv"
    return "other"

def band(assets):
    if assets is None: return None
    for i, top in enumerate(BANDS):
        if assets < top: return i
    return len(BANDS)

def year_status(y, today, n, n_prev):
    """final: every fiscal year in frame CY<y> is past its filing deadline. partial: enough have reported to show, marked."""
    if today >= date(y + 1, 10, 1): return "final"
    if n_prev and n >= 0.6 * n_prev: return "partial"
    return "hold"

def pick_interest(rec):
    """rec['i'] = {tag: value}. First tag in INT order with a positive figure -> (value, tag) or (None, None)."""
    for t in INT:
        v = rec["i"].get(t)
        if v is not None and v > 0: return v, t
    return None, None

def qualifies(rec, min_int=MIN_INT, min_rev=MIN_REV):
    """The page's rule: has an interest expense of at least min_int and (when min_rev > 0) revenue of at least min_rev."""
    if rec.get("int") is None or rec["int"] < min_int: return False
    if min_rev > 0 and (rec.get("rev") is None or rec["rev"] < min_rev): return False
    return True

def tally(ratios):
    """[coverage ratios] -> counts and the median. below = under 1 (operating income less than interest expense)."""
    n = len(ratios)
    return {"n": n, "below": sum(1 for r in ratios if r < 1), "loss": sum(1 for r in ratios if r < 0),
            "comfy": sum(1 for r in ratios if r > 5), "med": round(statistics.median(ratios), 2) if n else None}

def series(years, recs, member, min_int=MIN_INT, min_rev=MIN_REV):
    """One group's numbers for every year. recs[y] = {cik: rec}. member(cik, rec) says who is in the group.
    streak = below 1 this year and in each of the two years before, meeting the rule in all three."""
    out = {k: [] for k in ("n", "below", "loss", "comfy", "med", "streak", "ti", "bi", "to", "ta", "ba")}
    low = {}; M = lambda v: round(v / 1e6, 1)
    for y in years:
        inn = {c: r for c, r in recs[y].items() if qualifies(r, min_int, min_rev) and member(c, r)}
        rs = {c: r["op"] / r["int"] for c, r in inn.items()}
        t = tally(list(rs.values()))
        for k in ("n", "below", "loss", "comfy", "med"): out[k].append(t[k])
        # dollars, in millions: interest expense of all counted and of those below 1, operating income, total assets
        out["ti"].append(M(sum(r["int"] for r in inn.values()))); out["bi"].append(M(sum(r["int"] for c, r in inn.items() if rs[c] < 1)))
        out["to"].append(M(sum(r["op"] for r in inn.values())))
        out["ta"].append(M(sum(r.get("assets") or 0 for r in inn.values()))); out["ba"].append(M(sum(r.get("assets") or 0 for c, r in inn.items() if rs[c] < 1)))
        low[y] = {c for c, v in rs.items() if v < 1}
        out["streak"].append(len(low[y] & low[y - 1] & low[y - 2]) if (y - 1 in low and y - 2 in low) else None)
    return out

def match_fact(facts, start, end):
    """Company-concept facts -> the value for exactly this fiscal year (same start and end), most recently filed."""
    best = None
    for f in facts:
        if f.get("start") == start and f.get("end") == end and f.get("val") is not None:
            if best is None or f.get("filed", "") >= best.get("filed", ""): best = f
    return None if best is None else best["val"]

def dedupe(recs, prefer=()):
    """Parent and subsidiary that file the same figures (same fiscal year end, operating income and interest expense):
    keep one. recs = {cik: rec with 'int' set}. Returns the CIKs dropped. Kept: a `prefer` CIK, else the lowest;
    it takes revenue and assets from its twin when it has none."""
    seen, drop = {}, set()
    for c in sorted(recs, key=lambda c: (c not in prefer, c)):
        r = recs[c]
        if r.get("int") is None: continue
        k = (r["end"], r["op"], r["int"])
        if k in seen:
            drop.add(c); kept = recs[seen[k]]
            for f in ("rev", "assets"):               # the kept filer may lack a figure its twin tagged for that year
                if kept.get(f) is None and r.get(f) is not None: kept[f] = r[f]
        else: seen[k] = c
    return drop

def breaks(ints, revs, big=100e6):
    """Indexes where a company's interest figure changed more than 2.5-fold from the year before while revenue stayed
    within 30%, and the larger interest figure is at least `big`: a sign that the company changed what it tags."""
    out = []
    for i in range(1, len(ints)):
        a, b, ra, rb = ints[i - 1], ints[i], revs[i - 1], revs[i]
        if not a or not b or not ra or not rb or max(a, b) < big: continue
        if (b / a > 2.5 or a / b > 2.5) and 0.7 <= rb / ra <= 1 / 0.7: out.append(i)
    return out

def constant_set(years, counted):
    """counted[y] = {cik: ratio}. Companies counted in every one of `years` -> {'n', 'below': [per year]}."""
    keep = set(counted[years[0]])
    for y in years[1:]: keep &= set(counted[y])
    return {"n": len(keep), "below": [sum(1 for c in keep if counted[y][c] < 1) for y in years]}

def h15_years(text, first):
    """H.15 csv -> {key: {year: (average of the daily figures, days)}} for complete calendar years from `first`."""
    rows = list(csv.reader(io.StringIO(text)))
    hi = next(i for i, r in enumerate(rows) if r and r[0] == "Time Period")
    col = {k: rows[hi].index(s) for k, s in H15_COLS.items()}
    acc = {k: {} for k in col}; lastday = None
    for r in rows[hi + 1:]:
        if len(r) < 2 or len(r[0]) != 10: continue
        y = int(r[0][:4])
        for k, c in col.items():
            try: v = float(r[c])
            except (ValueError, IndexError): continue
            acc[k].setdefault(y, []).append(v); lastday = r[0]
    if lastday is None: raise ValueError("H.15: no figures")
    ly = int(lastday[:4])
    full = lambda y: y < ly or lastday[5:] >= "12-29"
    return {k: {y: (round(sum(v) / len(v), 2), len(v)) for y, v in a.items() if y >= first and full(y) and len(v) >= 240} for k, a in acc.items()}, lastday

# ---------- remote zip (SIC seed) ----------
def zip_member(url, name):
    """Read one file out of a zip on the server with byte-range requests (no need to download the other 60 MB)."""
    tail = get(url, headers={"Range": "bytes=-65536"})
    i = tail.rfind(b"PK\x05\x06")
    if i < 0: raise ValueError("zip end record not found")
    n, size, off = struct.unpack("<HII", tail[i + 10:i + 20])
    cd = tail[i - size:i] if size <= i else get(url, headers={"Range": "bytes=%d-%d" % (off, off + size - 1)})
    p = 0
    for _ in range(n):
        if cd[p:p + 4] != b"PK\x01\x02": raise ValueError("bad zip directory")
        method, = struct.unpack("<H", cd[p + 10:p + 12]); csize, usize = struct.unpack("<II", cd[p + 20:p + 28])
        nl, el, cl = struct.unpack("<HHH", cd[p + 28:p + 34]); lo, = struct.unpack("<I", cd[p + 42:p + 46])
        if cd[p + 46:p + 46 + nl].decode("latin1") == name:
            raw = get(url, headers={"Range": "bytes=%d-%d" % (lo, lo + 30 + nl + 1024 + csize)})
            n2, e2 = struct.unpack("<HH", raw[26:30]); body = raw[30 + n2 + e2:30 + n2 + e2 + csize]
            out = zlib.decompress(body, -15) if method == 8 else body
            if len(out) != usize: raise ValueError("zip member size mismatch")
            return out
        p += 46 + nl + el + cl
    raise ValueError(name + " is not in the zip")

def sub_sic(txt):
    """sub.txt of a Financial Statement Data Set -> {cik: (sic, filed)} keeping each company's latest filing."""
    rows = txt.decode("utf8", "replace").split("\n"); H = rows[0].rstrip("\r").split("\t")
    ic, isic, ifiled = H.index("cik"), H.index("sic"), H.index("filed"); out = {}
    for r in rows[1:]:
        f = r.split("\t")
        if len(f) <= max(ic, isic, ifiled) or not f[isic].strip().isdigit() or not f[ic].isdigit(): continue
        c = int(f[ic])
        if c not in out or f[ifiled] >= out[c][1]: out[c] = (int(f[isic]), f[ifiled])
    return out

def sic_seed():
    m = {}; last = None
    try: old = json.load(open(SEED))
    except Exception: old = {"sic": {}}
    for y in range(2009, date.today().year + 1):
        for q in (1, 2, 3, 4):
            try: s = sub_sic(zip_member(FSDS % (y, q), "sub.txt"))
            except urllib.error.HTTPError as e:
                log(y, q, "not there:", e.code); continue
            for c, v in s.items():
                if c not in m or v[1] >= m[c][1]: m[c] = v
            last = "%dq%d" % (y, q); log(last, len(s), "filings read,", len(m), "companies so far")
    if len(m) < 0.95 * len(old["sic"]): log("refusing: the new list is much shorter than the one on disk"); sys.exit(1)
    with open(SEED, "w") as f: json.dump({"through": last, "source": "SEC Financial Statement Data Sets, sub.txt", "sic": {str(c): m[c][0] for c in sorted(m)}}, f, separators=(",", ":"))
    log("wrote", SEED, len(m), "companies through", last)

# ---------- reading the SEC ----------
def frame(tag, period):
    b = get(FRAMES % (tag, period), max_age=None, ok404=True)
    if b is None: return []
    d = json.loads(b)
    if d.get("tag") != tag or d.get("ccp") != period: raise ValueError("frame %s %s came back as %s %s" % (tag, period, d.get("tag"), d.get("ccp")))
    return d.get("data") or []

def canon(cik, alias): return alias.get(cik, cik)

def read_year(y, alias):
    """Frame CY<y> -> {cik: rec} for every company with operating income, plus the companies that tag interest
    expense without it. rec: op, start, end, name, i {tag: value}, cash, rev."""
    recs = {}
    for r in frame(OP, "CY%d" % y):
        if r.get("val") is None: continue
        c = canon(r["cik"], alias)
        if c in recs and c != r["cik"]: continue          # the new company's own figure wins over its predecessor's
        recs[c] = {"op": r["val"], "start": r["start"], "end": r["end"], "name": r.get("entityName") or "", "loc": r.get("loc") or "", "i": {}, "cash": None, "rev": None, "net": None}
    no_op = set()
    for t in INT + [CASH] + NET + REV:
        for r in frame(t, "CY%d" % y):
            c = canon(r["cik"], alias); rec = recs.get(c); v = r.get("val")
            if rec is None:
                if t in INT and v is not None and v > 0: no_op.add(c)
                continue
            if v is None or r.get("end") != rec["end"]: continue        # must be the same fiscal year as the operating income
            if t in INT: rec["i"][t] = v
            elif t == CASH: rec["cash"] = v
            elif t in NET:
                if rec["net"] is None or abs(v) > abs(rec["net"]): rec["net"] = v
            elif v > 0 and (rec["rev"] is None or v > rec["rev"]): rec["rev"] = v
    return recs, no_op

def read_assets(first, last):
    """Total assets at each balance sheet date: {(cik, end): value}, from the quarter-end frames."""
    out = {}
    for y in range(first, last + 2):
        for q in (1, 2, 3, 4):
            if y == last + 1 and q > 3: break
            for r in frame("Assets", "CY%dQ%dI" % (y, q)):
                if r.get("val") is not None: out[(r["cik"], r["end"])] = r["val"]
    return out

def sic_map(ciks, old_added):
    """SIC code for each company: the seed file, then codes remembered from earlier runs, then the SEC's
    submissions file for the ones still missing (at most SIC_CAP a run)."""
    seed = {int(k): v for k, v in json.load(open(SEED))["sic"].items()}
    added = {int(k): v for k, v in (old_added or {}).items()}
    miss = sorted(c for c in ciks if c not in seed and c not in added)
    for c in miss[:SIC_CAP]:
        b = get(SUBMIT % c, max_age=90 * 86400, ok404=True)
        s = (json.loads(b).get("sic") or "") if b else ""
        added[c] = int(s) if str(s).isdigit() else 0          # 0 = the SEC lists no code
    if len(miss) > SIC_CAP: log("industry code still unknown for", len(miss) - SIC_CAP, "companies (looked up", SIC_CAP, "this run)")
    m = dict(seed); m.update({c: s for c, s in added.items() if s})
    return m, {str(c): added[c] for c in sorted(added) if c in ciks}

def top_up(recs, years, sic):
    """Fill InterestExpenseNonoperating from the company-concept files where the frame has no total interest-expense tag.
    Repeats until nothing new is wanted: a figure found for one year is an "earlier tag" for the years after it."""
    anyt = lambda r: any(v > 0 for v in r["i"].values())
    done, asked, got = set(), set(), 0
    while True:
        ever = set(); want = {}
        for y in years:
            for c, r in recs[y].items():
                if (c, y) in done or y < TOPUP_FROM or any(r["i"].get(t, 0) > 0 for t in TOTAL): continue      # has a total already
                if not sic.get(c) or sector(sic[c]) == "fin": continue
                # no revenue or cash floor here: the floors table and the funnel need every figure, small ones too
                if r["cash"] or c in ever or (anyt(r) and y >= DEBT_ONLY_FROM): want.setdefault(c, []).append(y)
            ever |= {c for c, r in recs[y].items() if anyt(r)}
        if not want: break
        for n, c in enumerate(sorted(want)):
            b = get(CONCEPT % (c, TOPUP), max_age=20 * 86400, ok404=True)
            asked.add(c); done.update((c, y) for y in want[c])
            if b is None: continue
            facts = (json.loads(b).get("units") or {}).get("USD") or []
            for y in years:                                   # the file is read: match every year from TOPUP_FROM, not only the wanted ones
                r = recs[y].get(c)
                if r is None or y < TOPUP_FROM or r.get("via") or any(r["i"].get(t, 0) > 0 for t in TOTAL): continue
                done.add((c, y))
                v = match_fact(facts, r["start"], r["end"])
                if v is not None and v > 0: r["i"][TOPUP] = v; r["via"] = 1; got += 1
            if n % 500 == 499: log("  company files read:", n + 1, "of", len(want))
    log("company-concept top-up:", len(asked), "companies asked,", got, "figures found")
    return len(asked), got

def sp500(alias):
    """This site's S&P 500 list -> [(ticker, name, sector, cik)], one row per company (share classes merged)."""
    comp = json.load(open(os.path.join(ROOT, "data", "companies.json")))
    tk = {v["ticker"].upper(): int(v["cik_str"]) for v in json.loads(get(TICKERS, max_age=7 * 86400)).values()}
    out, seen, miss = [], set(), []
    for c in comp["companies"]:
        s = c["s"].upper(); cik = tk.get(s) or tk.get(s.replace(".", "-")) or tk.get(s.replace("-", "."))
        if cik is None: miss.append(s); continue
        cik = canon(cik, alias)
        if cik in seen: continue
        seen.add(cik); out.append((c["s"], c["n"], c.get("sec") or "", cik))
    if len(out) < 450: raise ValueError("only %d S&P 500 companies matched to an SEC number" % len(out))
    return out, miss, comp.get("roster_at")

# ---------- assemble ----------
def build_sec(today, old_ic):
    alias = {old: new for new, old in PRED.items()}
    cand = list(range(FIRST, today.year + 1))
    recs, no_op_sets = {}, {}
    for y in cand:
        recs[y], no_op_sets[y] = read_year(y, alias)
        log("CY%d:" % y, len(recs[y]), "companies with operating income")
    if len(recs[FIRST]) < 4000: raise ValueError("frame CY%d is too thin: %d" % (FIRST, len(recs[FIRST])))
    years, partial = [], None
    for y in cand:
        st = year_status(y, today, len(recs[y]), len(recs.get(y - 1, {})))
        if st == "hold" or (years and years[-1] != y - 1) or partial: break
        years.append(y)
        if st == "partial": partial = y
    if len(years) < 10: raise ValueError("too few years: %s" % years)
    recs = {y: recs[y] for y in years}
    allc = set().union(*[set(r) for r in recs.values()]) | set().union(*[no_op_sets[y] for y in years])
    sic, added = sic_map(allc, (old_ic or {}).get("sicAdded"))
    asked, found = top_up(recs, years, sic)
    assets = read_assets(years[0], years[-1])
    inv = {new: old for old, new in alias.items()}
    for y in years:
        for c, r in recs[y].items():
            r["int"], r["tag"] = pick_interest(r)
            r["assets"] = assets.get((c, r["end"]), assets.get((inv.get(c), r["end"])))
            s = sic.get(c); r["sec"] = sector(s) if s else None
    spl, sp_miss, roster = sp500(alias)
    spset = {c for _, _, _, c in spl}

    nonfin, dups = {}, []
    for y in years:
        N = {c: r for c, r in recs[y].items() if r["sec"] and r["sec"] != "fin"}
        drop = dedupe(N, spset); dups.append(len(drop))
        nonfin[y] = {c: r for c, r in N.items() if c not in drop}
    G = {"all": series(years, nonfin, lambda c, r: True), "sp": series(years, nonfin, lambda c, r: c in spset),
         "rest": series(years, nonfin, lambda c, r: c not in spset)}
    for i in range(len(BANDS) + 1): G["sz%d" % i] = series(years, nonfin, lambda c, r, i=i: band(r["assets"]) == i)
    for k in SECTORS: G["s_" + k] = series(years, nonfin, lambda c, r, k=k: r["sec"] == k)

    # the same companies in every year, and companies first counted from REC_FROM on (reports carry earlier years)
    counted = {y: {c: r["op"] / r["int"] for c, r in nonfin[y].items() if qualifies(r)} for y in years}
    fy = [y for y in years if y != partial]; ry = [y for y in fy if y >= REC_FROM]
    padded = lambda d, ys: {"n": d["n"], "below": [d["below"][ys.index(y)] if y in ys else None for y in years]}
    const, const2 = padded(constant_set(fy, counted), fy), padded(constant_set(ry, counted), ry)
    first = {}
    for y in years:
        for c in counted[y]: first.setdefault(c, y)
    newc = [sum(1 for c in counted[y] if first[c] == y) for y in years]
    old = lambda y: [v for c, v in counted[y].items() if first[c] < REC_FROM]
    ex_new = {"n": [len(old(y)) if y >= REC_FROM else None for y in years], "below": [sum(1 for v in old(y) if v < 1) if y >= REC_FROM else None for y in years]}

    F = {k: [] for k in ("op", "fin", "noSic", "dup", "noInt", "lowInt", "noRev", "lowRev", "q", "noOp", "noAssets", "cashOnly", "cashBelow",
                         "foreign", "dec", "netOnly", "netBig", "netNeg", "netNegBelow")}
    net_sec = {k: [] for k in SECTORS}
    tags = {t: [] for t in INT}; via = []
    for y in years:
        R = recs[y]; N = nonfin[y]
        F["dup"].append(dups[years.index(y)])
        F["op"].append(len(R)); F["fin"].append(sum(1 for r in R.values() if r["sec"] == "fin")); F["noSic"].append(sum(1 for r in R.values() if not r["sec"]))
        F["noInt"].append(sum(1 for r in N.values() if r["int"] is None))
        F["lowInt"].append(sum(1 for r in N.values() if r["int"] is not None and r["int"] < MIN_INT))
        ok = [r for r in N.values() if r["int"] is not None and r["int"] >= MIN_INT]
        F["noRev"].append(sum(1 for r in ok if r["rev"] is None)); F["lowRev"].append(sum(1 for r in ok if r["rev"] is not None and r["rev"] < MIN_REV))
        q = [r for r in N.values() if qualifies(r)]
        F["q"].append(len(q)); F["noAssets"].append(sum(1 for r in q if r["assets"] is None))
        F["noOp"].append(sum(1 for c in no_op_sets[y] if sic.get(c) and sector(sic[c]) != "fin"))
        # side count: companies with no interest-expense tag whose cash interest paid and revenue meet the same floors
        co = [r for r in N.values() if r["int"] is None and r["cash"] is not None and r["cash"] >= MIN_INT and r["rev"] is not None and r["rev"] >= MIN_REV]
        F["cashOnly"].append(len(co)); F["cashBelow"].append(sum(1 for r in co if r["op"] / r["cash"] < 1))
        F["foreign"].append(sum(1 for r in q if r["loc"][:2].isalpha() and r["loc"][:2] != "US")); F["dec"].append(sum(1 for r in q if r["end"][5:7] == "12"))
        # side count: no interest-expense tag, but interest net of interest income is tagged and passes the same floors
        no = [r for r in N.values() if r["int"] is None and r["net"] is not None and abs(r["net"]) >= MIN_INT and r["rev"] is not None and r["rev"] >= MIN_REV]
        neg = [r for r in no if r["net"] < 0]                 # a negative figure is a net expense under the tag's definition
        F["netOnly"].append(len(no)); F["netBig"].append(sum(1 for r in no if r["assets"] is not None and r["assets"] >= BANDS[-1]))
        F["netNeg"].append(len(neg)); F["netNegBelow"].append(sum(1 for r in neg if r["op"] / -r["net"] < 1))
        for k in SECTORS: net_sec[k].append(sum(1 for r in no if r["sec"] == k))
        for t in INT: tags[t].append(sum(1 for r in q if r["tag"] == t))
        via.append(sum(1 for r in q if r.get("via") and r["tag"] == TOPUP))
    sens = [[{k: v for k, v in series(years, nonfin, lambda c, r: True, mi, mr).items() if k in ("n", "below")} for mr in S_REV] for mi in S_INT]

    mil = lambda v: round(v / 1e6, 1)
    members, sp_fin, sp_none = [], 0, 0
    for s, n, g, c in spl:
        code = sic.get(c)
        if code and sector(code) == "fin": sp_fin += 1; continue
        v = []
        for y in years:
            r = recs[y].get(c)
            if r is None or r["int"] is None: v.append(None if r is None else [mil(r["op"]), None, None, 0]); continue
            v.append([mil(r["op"]), mil(r["int"]), round(r["op"] / r["int"], 2), 1 if qualifies(r) else 0])
        if not any(x and x[1] is not None for x in v): sp_none += 1; continue
        rr = [recs[y].get(c) or {} for y in years]
        m = {"s": s, "n": n, "g": g, "v": v}
        b = breaks([r.get("int") for r in rr], [r.get("rev") for r in rr])
        if b: m["b"] = b; m["bs"] = [1 if rr[i].get("tag") == rr[i - 1].get("tag") else 0 for i in b]   # 1: same label on both sides of the step
        members.append(m)
    members.sort(key=lambda m: m["n"].lower())
    if len(members) < 250: raise ValueError("only %d S&P 500 companies have figures" % len(members))
    return {"years": years, "partial": partial, "reported": (round(len(recs[partial]) / len(read_year(partial - 1, alias)[0]), 3) if partial else None),
            "rule": {"minInt": MIN_INT, "minRev": MIN_REV, "bands": BANDS, "sInt": S_INT, "sRev": S_REV, "intTags": INT, "revTags": REV},
            "groups": G, "funnel": F, "tags": tags, "via": via, "sens": sens, "netSec": net_sec,
            "const": const, "const2": const2, "recFrom": REC_FROM, "newc": newc, "exNew": ex_new,
            "sp": {"rosterAt": roster, "listed": len(spl), "fin": sp_fin, "noFigures": sp_none, "noCik": len(sp_miss), "members": members},
            "topup": {"asked": asked, "found": found}, "sicAdded": added, "sicThrough": json.load(open(SEED)).get("through")}

def build_rates(first):
    yrs, lastday = h15_years(get(H15, max_age=3600, ua="Mozilla/5.0 market-moods research").decode("utf8", "replace"), first)
    ys = sorted(set(yrs["m3"]) & set(yrs["y10"]))
    if len(ys) < 10 or ys != list(range(ys[0], ys[-1] + 1)): raise ValueError("H.15: years %s" % ys)
    for k in yrs:
        if any(not (-1 < yrs[k][y][0] < 25) for y in ys): raise ValueError("H.15: a yield is out of range")
    return {"years": ys, "m3": [yrs["m3"][y][0] for y in ys], "y10": [yrs["y10"][y][0] for y in ys], "days": [yrs["y10"][y][1] for y in ys]}

def shrunk(old, new):
    """True when a year published before would lose more than 15% of its companies, or years would disappear."""
    if not old: return None
    oy, ny = old["years"], new["years"]
    fin_old = [y for y in oy if y != old.get("partial")]
    if any(y not in ny for y in fin_old): return "a published year is missing"
    for y in fin_old:
        a = old["groups"]["all"]["n"][oy.index(y)]; b = new["groups"]["all"]["n"][ny.index(y)]
        if b < 0.85 * a: return "%d would fall from %d to %d companies" % (y, a, b)
    if len(new["sp"]["members"]) < 0.85 * len(old["sp"]["members"]): return "the S&P 500 list would shrink"
    return None

def selfcheck():
    assert sector(6021) == "fin" and sector(6798) == "fin" and sector(6500) == "fin" and sector(1311) == "mine" and sector(2834) == "drug"
    assert sector(3674) == "tech" and sector(3711) == "mfg" and sector(4911) == "util" and sector(4813) == "comm" and sector(4512) == "trans"
    assert sector(5411) == "trade" and sector(7372) == "soft" and sector(7389) == "serv" and sector(8062) == "health" and sector(100) == "other" and sector(1531) == "build"
    assert set(sector(s) for s in range(100, 10000)) == set(SECTORS) | {"fin"}
    assert band(None) is None and band(99e6) == 0 and band(100e6) == 1 and band(5e9) == 2 and band(10e9) == 3
    d = date
    assert year_status(2025, d(2026, 12, 28), 4700, 5000) == "final" and year_status(2025, d(2026, 9, 30), 4700, 5000) == "partial"
    assert year_status(2026, d(2026, 12, 28), 432, 4700) == "hold" and year_status(2026, d(2027, 3, 20), 3000, 4700) == "partial" and year_status(2026, d(2027, 3, 1), 2000, 4700) == "hold"
    assert pick_interest({"i": {"InterestExpenseDebt": 5.0, "InterestExpense": 9.0}}) == (9.0, "InterestExpense")
    assert pick_interest({"i": {"InterestExpense": -4.0, "InterestExpenseNonoperating": 3.0, "InterestExpenseDebt": 7.0}}) == (3.0, "InterestExpenseNonoperating")
    assert pick_interest({"i": {"InterestExpenseDebt": 7.0, "InterestAndDebtExpense": 9.0}}) == (9.0, "InterestAndDebtExpense")      # a total before the debt-only figure
    dd = {5: {"end": "e", "op": 1, "int": 2}, 9: {"end": "e", "op": 1, "int": 2}, 7: {"end": "e", "op": 1, "int": 3}, 8: {"end": "e", "op": 1, "int": None}, 6: {"end": "e", "op": 1, "int": None}}
    assert dedupe(dd) == {9} and dedupe(dd, prefer={9}) == {5}
    tw = {5: {"end": "e", "op": 1, "int": 2, "rev": 50.0, "assets": None}, 9: {"end": "e", "op": 1, "int": 2, "rev": None, "assets": 7.0}}
    assert dedupe(tw, prefer={9}) == {5} and tw[9]["rev"] == 50.0 and tw[9]["assets"] == 7.0                 # the kept twin takes the missing revenue
    assert breaks([7.6e9, 1.1e9], [170e9, 180e9]) == [1] and breaks([1e9, 3e9], [10e9, 30e9]) == [] and breaks([2e6, 9e6], [1e9, 1e9]) == []
    assert breaks([1e9, None, 3e9], [1e9, 1e9, 1e9]) == [] and breaks([1e9, 1.2e9, 4e9, 4e9], [5e9, 5e9, 5e9, 5e9]) == [2]
    cs = constant_set([1, 2, 3], {1: {10: 0.5, 11: 2.0, 12: 3.0}, 2: {10: 1.5, 11: 0.2}, 3: {10: 0.1, 11: 0.9, 13: 0.1}})
    assert cs == {"n": 2, "below": [1, 1, 2]}, cs
    assert pick_interest({"i": {"InterestExpense": 0}}) == (None, None) and pick_interest({"i": {}}) == (None, None)
    q = lambda i, r: qualifies({"int": i, "rev": r})
    assert q(1e6, 1e7) and not q(999999, 1e9) and not q(5e6, 9.9e6) and not q(5e6, None) and not q(None, 1e9)
    assert qualifies({"int": 5.0, "rev": None}, 1, 0) and not qualifies({"int": 5.0, "rev": None}, 1, 1)
    t = tally([-2.0, 0.5, 1.0, 3.0, 5.0, 8.0])
    assert t == {"n": 6, "below": 2, "loss": 1, "comfy": 1, "med": 2.0}, t
    assert tally([])["med"] is None and tally([0.99])["below"] == 1 and tally([1.0])["below"] == 0 and tally([5.0])["comfy"] == 0
    R = lambda op, i=2e6, rev=5e7: {"op": op, "int": i, "rev": rev, "assets": 1e9}
    recs = {2011: {1: R(1e6), 2: R(9e6), 3: R(-1e6), 4: R(1e6)},
            2012: {1: R(1.9e6), 2: R(1e6), 3: R(-5e6), 4: R(1e6, 5e5)},      # company 4 misses the interest floor in 2012
            2013: {1: R(0.0), 2: R(1e6), 3: R(3e6), 4: R(1e6)},
            2014: {1: R(-1.0), 2: R(1e6), 4: R(1e6)}}
    s = series([2011, 2012, 2013, 2014], recs, lambda c, r: True)
    assert s["n"] == [4, 3, 4, 3] and s["below"] == [3, 3, 3, 3] and s["loss"] == [1, 1, 0, 1], s
    assert s["streak"] == [None, None, 1, 2], s          # 2013: company 1 only (4 broke the run in 2012); 2014: companies 1 and 2
    assert s["med"][0] == 0.5 and s["comfy"] == [0, 0, 0, 0]
    assert s["ti"][0] == 8.0 and s["bi"][0] == 6.0 and s["to"][0] == 10.0 and s["ta"][0] == 4000.0 and s["ba"][0] == 3000.0, s
    assert series([2011], recs, lambda c, r: c == 2)["n"] == [1]
    f = [{"start": "2024-01-01", "end": "2024-12-31", "val": 5, "filed": "2025-02-01"}, {"start": "2024-01-01", "end": "2024-12-31", "val": 6, "filed": "2026-02-01"},
         {"start": "2024-10-01", "end": "2024-12-31", "val": 2, "filed": "2026-02-01"}]
    assert match_fact(f, "2024-01-01", "2024-12-31") == 6 and match_fact(f, "2023-01-01", "2023-12-31") is None
    rows = ['"Series Description","a","b"', '"Time Period","RIFLGFCM03_N.B","RIFLGFCY10_N.B"']
    for y in (2011, 2012):
        for i in range(250): rows.append("%d-%02d-%02d,%s,%s" % (y, 1 + i // 25, 1 + i % 25, "ND" if i == 3 else ("1.00" if y == 2011 else "2.00"), "3.00" if i % 2 else "4.00"))
    rows += ["2013-01-02,0.5,1.5"]
    h, lastday = h15_years("\n".join(rows), 2011)
    assert h["m3"] == {2011: (1.0, 249), 2012: (2.0, 249)} and h["y10"][2011] == (3.5, 250) and 2013 not in h["y10"] and lastday == "2013-01-02", h
    sub = b"adsh\tcik\tname\tsic\tfiled\n1\t10\tA\t3674\t20240101\n2\t10\tA\t7372\t20240601\n3\t11\tB\t\t20240101\n4\t12\tC\t6021\t20240101\n"
    assert sub_sic(sub) == {10: (7372, "20240601"), 12: (6021, "20240101")}
    # a zip built here, read back through the same range reader
    import zipfile
    bio = io.BytesIO()
    with zipfile.ZipFile(bio, "w", zipfile.ZIP_DEFLATED) as z: z.writestr("num.txt", "x" * 5000); z.writestr("sub.txt", sub.decode() * 50)
    blob = bio.getvalue(); g = globals(); real = g["get"]
    def fake(url, headers=None, **k):
        a, b = headers["Range"][6:].split("-")
        return blob[-int(b):] if a == "" else blob[int(a):int(b) + 1]
    g["get"] = fake
    try: assert zip_member("zip", "sub.txt") == sub * 50
    finally: g["get"] = real
    # a 429 answer: one long wait, then the request is tried again; a second 429 gives up
    calls = []; ro, rc = urllib.request.urlopen, g["CACHE"]
    class Resp(io.BytesIO):
        status = 200; headers = {}
        def __enter__(self): return self
        def __exit__(self, *a): return False
    def flaky(req, timeout=0):
        calls.append(1)
        if len(calls) in (1, 3): raise urllib.error.HTTPError(req.full_url, 429, "slow down", {}, None)
        return Resp(b"ok")
    urllib.request.urlopen = flaky; g["CACHE"] = None; g["LONG_WAIT"] = 0; g["PAUSE"] = 0; _waited[0] = False
    try:
        assert get("http://x/y") == b"ok" and len(calls) == 2 and _waited[0]
        try: get("http://x/y"); assert False
        except urllib.error.HTTPError: pass
    finally: urllib.request.urlopen = ro; g["CACHE"] = rc; g["LONG_WAIT"] = 600; g["PAUSE"] = 1.0; _waited[0] = False
    old = {"years": [2011, 2012], "partial": None, "groups": {"all": {"n": [100, 100]}}, "sp": {"members": [0] * 100}}
    new = lambda n, m=100, ys=(2011, 2012): {"years": list(ys), "groups": {"all": {"n": n}}, "sp": {"members": [0] * m}}
    assert shrunk(old, new([100, 86])) is None and shrunk(old, new([100, 84])) and shrunk(old, new([100], ys=(2011,))) and shrunk(old, new([100, 100], 80)) and shrunk(None, new([1, 1])) is None
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    if "--sic-seed" in sys.argv: return sic_seed()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    ic, rates = old.get("ic"), old.get("rates")
    try:
        new = build_sec(date.today(), ic)
        why = shrunk(ic, new)
        if why: log("::warning::interest-cover: SEC numbers kept from the last run, the new set looks broken:", why)
        else: ic = new
    except Exception as e:
        log("::warning::interest-cover: SEC failed, keeping the last numbers:", repr(e))
    if ic is None: log("no SEC numbers and no earlier file: not writing"); sys.exit(1)
    try: rates = build_rates(FIRST)
    except Exception as e:
        log("::warning::interest-cover: Fed H.15 failed, keeping the last rates:", repr(e))
    if rates is None: log("no interest rates and no earlier file: not writing"); sys.exit(1)
    same = lambda a, b: json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)
    if same(old.get("ic"), ic) and same(old.get("rates"), rates): log("no change"); return
    out = {"ic": ic, "rates": rates, "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    g = ic["groups"]["all"]
    log("wrote", OUT, "%d to %d," % (ic["years"][0], ic["years"][-1]), "latest:", g["below"][-1], "of", g["n"][-1], "below 1,", f"{os.path.getsize(OUT) / 1024:.0f} KB")

if __name__ == "__main__": main()
