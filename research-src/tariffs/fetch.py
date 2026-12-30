#!/usr/bin/env python3
"""Writes data/tariffs.json for research/tariffs.html.

Sources (all official, public, no key):

  trade    U.S. Census Bureau, monthly merchandise trade files (the files behind the FT-900 release):
             https://www.census.gov/trade/downloads/<year>/Merch/im_m/IMDB<yymm>.ZIP   imports, 2017 onward
             https://www.census.gov/trade/downloads/<year>/Merch/ex_m/EXDB<yymm>.ZIP   exports
           Each zip is 100 to 300 MB, mostly a detail file we do not need. We read the zip's directory and pull only
           the small summary files with HTTP range requests:
             IMP_CTY.TXT   by country: imports for consumption (value, dutiable value, calculated duty), general imports
             IMP_COMM.TXT  by 10-digit tariff code: the same fields
             EXP_CTY.TXT   by country: total exports;  EXP_COMM.TXT  by 10-digit code: total exports
             EXP_DETL.TXT  by code and country (about 32 MB), read from 2024 on for exports to China only
           (The Census trade API now needs a key for every request, so it is not used.)
  treasury U.S. Treasury Fiscal Data: Monthly Treasury Statement table 4, line "Customs Duties" (gross receipts,
           refunds, net), and the Daily Treasury Statement deposit line for customs (month to date).
  bop      Census/BEA goods exports, imports and balance, seasonally adjusted, balance-of-payments basis, through
           Census's own exhibit_history.xlsx (www.census.gov/foreign-trade/statistics/historical/), plus the Fed's
           factory output index (G.17, manufacturing NAICS, Data Download Program).
  bls      Bureau of Labor Statistics public API v1 (no key, one request per run): import price indexes, consumer
           price indexes for tariff-exposed goods, manufacturing jobs.

A block that fails keeps its last published numbers; the reason is stored under "stale" and shown on the page.
The file is written only when a number changed (file dates and the run time alone never cause a write).
The quick sources (Treasury, Census exhibit file, Fed G.17, BLS) are read first. Trade months are saved one by one as they are read, so a
run that is cut short keeps what it has; months it did not reach are listed under trade.todo and picked up by the
next run, deep or not.

usage: fetch.py [--selfcheck] [--deep] [--from YYYY-MM] [--budget MINUTES]
  (default)  looks for a new month and re-reads the last three months if Census has reposted them
  --deep     also checks every month's file date and re-reads any that Census has revised (annual revisions, June)
  --from     re-reads every month from YYYY-MM on (straight from TARIFFS_CACHE, without the network, when the files are there)
  --budget   stop starting new trade months after this many minutes (default 40; 0 = no limit)
  TARIFFS_CACHE=<dir>  keep the downloaded summary files there (for local work; not used in the workflow)
  TARIFFS_STAMPS=<file>  where the size and date of each Census file already read are remembered (default
             ~/.cache/market-moods/tariffs-stamps.json). It is outside the repository on purpose: a month reposted
             with the same numbers updates this file only, so nothing is committed or deployed, and the month is
             not read again on the next run. If the file is lost, such a month is read once more; nothing else.
"""
import email.utils, hashlib, json, os, re, struct, sys, time, urllib.error, urllib.request, zlib
from datetime import datetime, timezone, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "tariffs.json")
CACHE = os.environ.get("TARIFFS_CACHE")
STAMPS = os.environ.get("TARIFFS_STAMPS") or os.path.join(os.path.expanduser("~"), ".cache", "market-moods", "tariffs-stamps.json")
UA = "Mozilla/5.0 market-moods research"
CENSUS = "https://www.census.gov/trade/downloads/{y}/Merch/{d}/{f}{yy}{mm}.ZIP"
FIRST = "2017-01"          # the oldest month Census still posts in this form
DETAIL_FROM = "2024-01"    # exports to China by product: from here on
FISCAL = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/"
BLS = "https://api.bls.gov/publicAPI/v1/timeseries/data/"

# Census country codes -> the name the page shows. Everything else is summed into "All other countries".
COUNTRIES = [("2010", "Mexico"), ("5700", "China"), ("1220", "Canada"), ("4280", "Germany"), ("5880", "Japan"), ("5520", "Vietnam"),
             ("5800", "South Korea"), ("5830", "Taiwan"), ("4190", "Ireland"), ("5330", "India"), ("4759", "Italy"), ("4120", "United Kingdom"),
             ("5490", "Thailand"), ("4419", "Switzerland"), ("4279", "France"), ("5570", "Malaysia"), ("3510", "Brazil"), ("4210", "Netherlands"),
             ("5590", "Singapore"), ("5600", "Indonesia"), ("4231", "Belgium"), ("6021", "Australia"), ("5820", "Hong Kong"), ("5200", "United Arab Emirates")]
EU27 = {"4330": "Austria", "4231": "Belgium", "4870": "Bulgaria", "4791": "Croatia", "4910": "Cyprus", "4351": "Czech Republic", "4099": "Denmark",
        "4470": "Estonia", "4050": "Finland", "4279": "France", "4280": "Germany", "4840": "Greece", "4370": "Hungary", "4190": "Ireland",
        "4759": "Italy", "4490": "Latvia", "4510": "Lithuania", "4239": "Luxembourg", "4730": "Malta", "4210": "Netherlands", "4550": "Poland",
        "4710": "Portugal", "4850": "Romania", "4359": "Slovakia", "4792": "Slovenia", "4700": "Spain", "4010": "Sweden"}
CHINA = "5700"

# Product groups by tariff-code prefix (HS chapter = first two digits). First match wins; longer prefixes are listed first.
GROUPS = [("metals", "Steel, aluminum and copper", ["72", "73", "74", "76"]),
          ("autos", "Cars, trucks and parts", ["87"]),
          ("electronics", "Electronics and computers", ["8471", "8473", "85"]),
          ("machinery", "Machinery", ["84"]),
          ("clothing", "Clothing, shoes and textiles", [str(c) for c in range(50, 66)]),
          ("furniture", "Furniture, bedding and lamps", ["94"]),
          ("toys", "Toys, games and sports gear", ["95"]),
          ("medicines", "Medicines", ["30"]),
          ("chemicals", "Chemicals, plastics and rubber", ["28", "29"] + [str(c) for c in range(31, 41)]),
          ("energy", "Oil, gas and fuels", ["27"]),
          ("food", "Food and farm goods", ["%02d" % c for c in range(1, 25)]),
          ("wood", "Wood and paper", [str(c) for c in range(44, 50)]),
          ("instruments", "Medical and precision instruments", ["90"]),
          ("gems", "Gold, gems and jewelry", ["71"]),
          ("aircraft", "Aircraft and parts", ["88"])]
OTHER = ("other", "Everything else")
# Parts of a group that the page names on their own (key, name, group, prefixes). They are inside the group's total.
SUBS = [("computers", "Computers", "electronics", ["8471"]), ("computer_parts", "Computer parts", "electronics", ["8473"])]
# Single export goods followed by name (prefix lists on the Schedule B code).
GOODS = [("soybeans", "Soybeans", ["1201"]), ("corn", "Corn", ["1005"]), ("sorghum", "Sorghum", ["1007"]), ("cotton", "Cotton", ["5201"]),
         ("pork", "Pork", ["0203"]), ("beef", "Beef", ["0201", "0202"]), ("crude", "Crude oil", ["2709"]), ("lng", "Natural gas (LNG)", ["271111"]),
         ("propane", "Propane", ["271112"]), ("aircraft", "Aircraft and parts", ["88"]), ("chips", "Computer chips", ["8542"]),
         ("cars", "Cars and light trucks", ["8703", "8704"])]

def log(*a): print(*a, file=sys.stderr, flush=True)

def http(url, headers=None, data=None, method=None, timeout=90):
    req = urllib.request.Request(url, headers=headers or {}, data=data, method=method)
    return urllib.request.urlopen(req, timeout=timeout)

def get(url, tries=3, timeout=90, ua=UA, data=None, ctype=None):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": ua} if ua else {}
            if ctype: h["Content-Type"] = ctype
            with http(url, h, data=data, timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

# ---------- Census: read single files out of a remote zip ----------
class NotPosted(Exception): pass

def census(url, rng=None, head=False, tries=12):
    """One request to census.gov. Its servers answer 404 (or 416 for a range) now and then for files that exist, and
    the cache in front of them can repeat that 404 for a while. So a failure is retried: first the plain address a
    few times, then with a throwaway query string, which skips the cache but can take minutes to answer (the cache
    then pulls the whole file first). NotPosted is raised when at least half the tries say the file is not there and
    none succeeded; a stray timeout among them does not change that."""
    last, gone = None, 0
    for i in range(tries):
        bust = i % 4 == 3
        try:
            h = {"User-Agent": UA}
            if rng: h["Range"] = "bytes=%d-%d" % rng
            with http(url + ("?r=%d%d" % (time.time(), i) if bust else ""), h, method="HEAD" if head else None, timeout=400 if bust and not head else 45) as r:
                if head: return int(r.headers["Content-Length"]), r.headers.get("Last-Modified", "")
                if rng and r.status != 206: raise ValueError("no range support: %s" % r.status)
                b = r.read()
                if rng and len(b) != rng[1] - rng[0] + 1: raise ValueError("short answer")
                return b
        except urllib.error.HTTPError as e:
            last = e; gone += e.code in (404, 416)
        except Exception as e:
            last = e
        time.sleep(min(8, 1 + i))
    raise NotPosted(url) if gone * 2 >= tries else last

def census_range(url, a, b, step=4 << 20):
    """Bytes a..b in pieces, so that one stalled answer costs one piece."""
    out = b""
    while a <= b:
        out += census(url, (a, min(b, a + step - 1))); a += step
    return out

def zip_dir(tail, base):
    """Central directory of a zip from its last bytes -> {NAME: (method, compressed size, size, local header offset)}.
    `base` is the file offset of tail[0]. Returns None when the directory starts before the tail."""
    i = tail.rfind(b"PK\x05\x06")
    if i < 0: raise ValueError("not a zip")
    cdsize, cdoff = struct.unpack("<II", tail[i + 12:i + 20])
    if cdoff == 0xFFFFFFFF: raise ValueError("zip64 directory")
    if cdoff < base: return None
    cd, p, out = tail[cdoff - base:], 0, {}
    while cd[p:p + 4] == b"PK\x01\x02":
        meth, = struct.unpack("<H", cd[p + 10:p + 12]); csz, usz = struct.unpack("<II", cd[p + 20:p + 28])
        fl, el, cl = struct.unpack("<HHH", cd[p + 28:p + 34]); off, = struct.unpack("<I", cd[p + 42:p + 46])
        out[cd[p + 46:p + 46 + fl].decode("latin-1").upper()] = (meth, csz, usz, off); p += 46 + fl + el + cl
    return out

def unpack_member(raw, entry):
    meth, csz, usz, _ = entry
    fl, el = struct.unpack("<HH", raw[26:30]); body = raw[30 + fl + el:30 + fl + el + csz]
    out = zlib.decompress(body, -15) if meth == 8 else body
    if len(out) != usz: raise ValueError("zip member came back short")
    return out

def zip_members(url, names, size):
    tail_n = min(size, 131072); tail = census(url, (size - tail_n, size - 1)); d = zip_dir(tail, size - tail_n)
    if d is None: raise ValueError("zip directory larger than expected")
    out = {}
    for n in names:
        if n not in d: raise ValueError("%s is not in %s" % (n, url))
        e = d[n]; time.sleep(0.4)
        out[n] = unpack_member(census_range(url, e[3], min(size - 1, e[3] + 30 + 1024 + e[1])), e)
    return out

def census_url(month, kind):
    y, m = month.split("-")
    return CENSUS.format(y=y, d="im_m" if kind == "imp" else "ex_m", f="IMDB" if kind == "imp" else "EXDB", yy=y[2:], mm=m)

def cached(month, name, fn):
    if not CACHE: return fn()
    p = os.path.join(CACHE, month + "_" + name)
    if os.path.exists(p): return open(p, "rb").read()
    b = fn(); os.makedirs(CACHE, exist_ok=True)
    with open(p + ".part", "wb") as f: f.write(b)
    os.replace(p + ".part", p); return b

# ---------- Census: parse the fixed-width summary files ----------
def M(v): return round(v / 1e6, 2)      # dollars -> millions of dollars

def group_of(code, table=GROUPS):
    for key, _, pre in table:
        for p in pre:
            if code.startswith(p): return key
    return None

def check_month(line, a, month):
    got = line[a:a + 4] + "-" + line[a + 4:a + 6]
    if got != month: raise ValueError("file is for %s, expected %s" % (got, month))

def parse_imp_cty(text, month):
    """-> {code: [imports for consumption, calculated duty, dutiable value, general imports]} in dollars"""
    out = {}
    for ln in text.splitlines():
        if len(ln) < 145: continue
        check_month(ln, 34, month)
        out[ln[0:4]] = [int(ln[55:70]), int(ln[85:100]), int(ln[70:85]), int(ln[130:145])]
    if len(out) < 150: raise ValueError("IMP_CTY: only %d countries" % len(out))
    return out

def parse_imp_comm(text, month):
    """-> ({group: [con, duty, dutiable, general]}, {sub: the same}) in dollars"""
    out, sub = {}, {k: [0, 0, 0, 0] for k, _, _, _ in SUBS}
    for ln in text.splitlines():
        if len(ln) < 237: continue
        check_month(ln, 66, month)
        v = [int(ln[117:132]), int(ln[147:162]), int(ln[132:147]), int(ln[222:237])]
        g = out.setdefault(group_of(ln[0:10]) or OTHER[0], [0, 0, 0, 0])
        for i in range(4): g[i] += v[i]
        for k, _, _, pre in SUBS:
            if any(ln.startswith(p) for p in pre):
                for i in range(4): sub[k][i] += v[i]
    if sum(v[0] for v in out.values()) <= 0: raise ValueError("IMP_COMM: no value")
    return out, sub

def parse_exp_cty(text, month):
    out = {}
    for ln in text.splitlines():
        if len(ln) < 70: continue
        check_month(ln, 34, month); out[ln[0:4]] = int(ln[55:70])
    if len(out) < 150: raise ValueError("EXP_CTY: only %d countries" % len(out))
    return out

def parse_exp_comm(text, month):
    """-> ({group: dollars}, {good: dollars}); domestic exports and re-exports together (total exports)"""
    grp, goods = {}, {}
    for ln in text.splitlines():
        if len(ln) < 133: continue
        check_month(ln, 67, month); code, v = ln[1:11], int(ln[118:133])
        k = group_of(code) or OTHER[0]; grp[k] = grp.get(k, 0) + v
        k = group_of(code, GOODS)
        if k: goods[k] = goods.get(k, 0) + v
    return grp, goods

def parse_exp_detl(text, month, cty=CHINA):
    grp, goods, seen = {}, {}, False
    for ln in text.splitlines():
        if len(ln) < 83 or ln[11:15] != cty: continue
        if not seen: check_month(ln, 17, month); seen = True
        code, v = ln[1:11], int(ln[68:83])
        k = group_of(code) or OTHER[0]; grp[k] = grp.get(k, 0) + v
        k = group_of(code, GOODS)
        if k: goods[k] = goods.get(k, 0) + v
    if not seen: raise ValueError("EXP_DETL: no rows for country " + cty)
    return grp, goods

def month_record(month, f):
    """One month's numbers from the decoded files, in millions of dollars. Sums are checked against each other."""
    ic = parse_imp_cty(f["IMP_CTY.TXT"], month); ig, isub = parse_imp_comm(f["IMP_COMM.TXT"], month)
    ec = parse_exp_cty(f["EXP_CTY.TXT"], month); eg, egoods = parse_exp_comm(f["EXP_COMM.TXT"], month)
    tot = [sum(v[i] for v in ic.values()) for i in range(4)]; tot2 = [sum(v[i] for v in ig.values()) for i in range(4)]
    for a, b in zip(tot, tot2):
        if abs(a - b) > max(1e6, 2e-4 * abs(a)): raise ValueError("%s: country and product files disagree (%d vs %d)" % (month, a, b))
    et, et2 = sum(ec.values()), sum(eg.values())
    if abs(et - et2) > max(1e6, 2e-4 * et): raise ValueError("%s: export files disagree (%d vs %d)" % (month, et, et2))
    keep = [c for c, _ in COUNTRIES]
    rec = {"it": [M(x) for x in tot],
           "ic": {c: [M(x) for x in ic.get(c, [0, 0, 0, 0])] for c in keep},
           "ieu": [M(sum(ic.get(c, [0, 0, 0, 0])[i] for c in EU27)) for i in range(4)],
           "ig": {k: [M(x) for x in v] for k, v in ig.items()}, "is": {k: [M(x) for x in v] for k, v in isub.items()},
           "et": M(et), "ec": {c: M(ec.get(c, 0)) for c in keep}, "eeu": M(sum(ec.get(c, 0) for c in EU27)),
           "eg": {k: M(v) for k, v in eg.items()}, "egoods": {k: M(egoods.get(k, 0)) for k, _, _ in GOODS}}
    if "EXP_DETL.TXT" in f:
        cg, cgoods = parse_exp_detl(f["EXP_DETL.TXT"], month)
        if abs(sum(cg.values()) - ec.get(CHINA, 0)) > max(1e6, 2e-4 * ec.get(CHINA, 0)): raise ValueError("%s: exports to China do not add up" % month)
        rec["cg"] = {k: M(v) for k, v in cg.items()}; rec["cgoods"] = {k: M(cgoods.get(k, 0)) for k, _, _ in GOODS}
    return rec

def fetch_month(month, sizes):
    f = {}
    need = {"imp": ["IMP_CTY.TXT", "IMP_COMM.TXT"], "exp": ["EXP_CTY.TXT", "EXP_COMM.TXT"] + (["EXP_DETL.TXT"] if month >= DETAIL_FROM else [])}
    for kind, names in need.items():
        url = census_url(month, kind); miss = [n for n in names if not (CACHE and os.path.exists(os.path.join(CACHE, month + "_" + n)))]
        got = zip_members(url, miss, sizes[kind]) if miss else {}      # sizes may be None when everything is in the cache
        for n in names: f[n] = cached(month, n, lambda n=n: got[n]).decode("latin-1")
    return month_record(month, f)

def months_between(a, b):
    out, (y, m) = [], map(int, a.split("-"))
    while "%04d-%02d" % (y, m) <= b:
        out.append("%04d-%02d" % (y, m)); m += 1
        if m > 12: y, m = y + 1, 1
    return out

def next_month(a): return months_between(a, "9999-12")[1] if a < "9999-11" else a

def heads(month, tries=12):
    out = {}
    for kind in ("imp", "exp"):
        out[kind] = census(census_url(month, kind), head=True, tries=tries); time.sleep(0.3)
    return out

def lm_epoch(x):
    try: return int(email.utils.parsedate_to_datetime(x).timestamp())
    except Exception: return 0

def stamp_of(h):
    """size,file time for the import and the export zip"""
    return "|".join("%d,%d" % (h[k][0], lm_epoch(h[k][1])) for k in ("imp", "exp"))

def same_stamp(old, new, tol=900):
    """Is this the file we already read? Census servers give file times a few seconds apart for the same file, so
    the size must match and the time may differ by up to `tol` seconds. `old` may be in the earlier form (two
    Last-Modified texts, no sizes)."""
    a, b = (old or "").split("|"), new.split("|")
    if len(a) != 2 or len(b) != 2: return False
    for x, y in zip(a, b):
        ys, ye = map(int, y.split(","))
        if re.match(r"^\d+,\d+$", x):
            xs, xe = map(int, x.split(","))
            if xs != ys: return False
        else: xe = lm_epoch(x)
        if not xe or abs(xe - ye) > tol: return False
    return True

def in_cache(month):
    names = ["IMP_CTY.TXT", "IMP_COMM.TXT", "EXP_CTY.TXT", "EXP_COMM.TXT"] + (["EXP_DETL.TXT"] if month >= DETAIL_FROM else [])
    return bool(CACHE) and all(os.path.exists(os.path.join(CACHE, month + "_" + n)) for n in names)

def build_trade(old, deep=False, since=None, save=None, budget=None, now=None):
    """Reads what is new or changed, one month at a time. `save(state)` is called after every month read, so a run
    that stops early keeps its work. Months it did not reach go to state["todo"] for the next run. One month that
    cannot be read does not lose the others: it is noted in state["errors"]."""
    recs = dict((old or {}).get("recs") or {}); lm = dict((old or {}).get("lm") or {}); todo_old = [m for m in ((old or {}).get("todo") or []) if m in recs]
    have = sorted(recs); now = now or datetime.now(timezone.utc).strftime("%Y-%m")
    recent = months_between("2000-01", now)[-4:]      # a month this young may not be out yet
    if not have: fresh, again = months_between(FIRST, now), []
    else:
        fresh = months_between(next_month(have[-1]), now)
        late = set(have[-3:]) | set(m for m in months_between(FIRST, have[-1]) if m not in recs)
        more = set(todo_old) | (set(have) if deep else set()) | (set(m for m in have if m >= since) if since else set())
        again = sorted(late, reverse=True) + sorted(more - late, reverse=True)      # newest first
    state = {"recs": recs, "lm": lm, "todo": [], "errors": []}; t0 = time.time(); bad = 0; missed = set()
    def read(m, force):
        if force and in_cache(m): recs[m] = fetch_month(m, None); return True      # local recompute, no network
        h = heads(m, tries=5 if m not in recs and m in recent else 12); st = stamp_of(h)
        if m in recs and not force and same_stamp(lm.get(m), st): return False
        t = time.time(); recs[m] = fetch_month(m, {k: v[0] for k, v in h.items()}); lm[m] = st
        log("trade", m, "read in %.0fs" % (time.time() - t)); return True
    for m in fresh:      # new months first: they are what the page is waiting for
        try: read(m, False)
        except NotPosted:
            if m in recent and recs: break      # not published yet: nothing later will be either
            state["errors"].append("%s: file not found" % m); break
        except Exception as e:
            state["errors"].append("%s: %s" % (m, str(e)[:120] or e.__class__.__name__)); break
        if save: save(state)
    for i, m in enumerate(again):
        rest = [x for x in again[i:] if x not in have[-3:]]
        if (budget and time.time() - t0 > budget) or bad >= 3:
            state["todo"] = sorted(set(rest) | missed); log("trade: stopping early,", len(rest), "months left for the next run"); break
        try:
            if read(m, bool(since and m >= since)):
                state["todo"] = sorted((set(rest) - {m}) | missed)
                if save: save(state)
            bad = 0
        except Exception as e:
            bad += 1; state["errors"].append("%s: %s" % (m, str(e)[:120] or e.__class__.__name__)); log("trade", m, "could not be re-read:", repr(e))
            if m not in have[-3:]: missed.add(m)
    else: state["todo"] = sorted(missed)
    months = sorted(recs)
    if len(months) < 24: raise ValueError("trade: too few months")
    if months != months_between(months[0], months[-1]): raise ValueError("trade: a month is missing in the middle")
    return state

# ---------- Treasury ----------
def fnum(x):
    try: return float(x)
    except (TypeError, ValueError): return None

def build_treasury(old):
    u = (FISCAL + "v1/accounting/mts/mts_table_4?filter=classification_desc:eq:Customs%20Duties,record_date:gte:2015-01-01"
         "&fields=record_date,current_month_gross_rcpt_amt,current_month_refund_amt,current_month_net_rcpt_amt&sort=record_date&page[size]=1000")
    rows = json.loads(get(u))["data"]; mts = {}
    for r in rows:
        g, rf, n = fnum(r["current_month_gross_rcpt_amt"]), fnum(r["current_month_refund_amt"]), fnum(r["current_month_net_rcpt_amt"])
        if g is None or n is None: continue
        mts[r["record_date"][:7]] = [M(g), M(rf or 0.0), M(n)]
    if len(mts) < 100: raise ValueError("MTS: only %d months" % len(mts))
    since = (datetime.now(timezone.utc) - timedelta(days=21)).strftime("%Y-%m-%d")
    u = (FISCAL + "v1/accounting/dts/deposits_withdrawals_operating_cash?filter=record_date:gte:" + since + ",transaction_type:eq:Deposits"
         "&fields=record_date,transaction_catg,transaction_mtd_amt&sort=-record_date&page[size]=3000")
    dts = None
    for r in json.loads(get(u))["data"]:
        if r["transaction_catg"].startswith("DHS - Customs") and fnum(r["transaction_mtd_amt"]) is not None:
            dts = {"date": r["record_date"], "mtd": fnum(r["transaction_mtd_amt"]), "line": r["transaction_catg"]}; break
    if dts is None: raise ValueError("DTS: no customs deposit line")
    return {"mts": mts, "dts": dts}

# ---------- Census/BEA exhibit file and the Federal Reserve G.17 ----------
def xlsx_rows(b, sheet):
    """[(row number, {column letter: text})] of one sheet of an .xlsx (zip + xml, stdlib only). The sheet's file is found through the
    workbook's own relationships, inline strings are read, and phonetic runs are ignored."""
    import io, zipfile, posixpath, xml.etree.ElementTree as ET
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    rid = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    z = zipfile.ZipFile(io.BytesIO(b))
    def text(si):      # <t> directly, or the <t> of each run <r>; never the phonetic <rPh>
        return "".join((c.text or "") if c.tag == ns + "t" else "".join((t.text or "") for t in c.findall(ns + "t")) if c.tag == ns + "r" else "" for c in si)
    ss = [text(si) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(ns + "si")] if "xl/sharedStrings.xml" in z.namelist() else []
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    sh = next((s for s in ET.fromstring(z.read("xl/workbook.xml")).find(ns + "sheets") if s.get("name") == sheet), None)
    if sh is None: raise ValueError(f"the workbook has no sheet '{sheet}'")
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
    return rows

def parse_exhibit(rows):
    """{BOPGEXP|BOPGIMP|BOPGTB: {YYYY-MM: $ million}} from Census's exhibit_history.xlsx (seasonally adjusted, balance-of-payments
    basis): a year header row, then month rows; empty months and the 'Jan. - Dec.' totals are skipped. F = goods exports,
    I = goods imports, C = goods balance."""
    out, year = {"BOPGEXP": {}, "BOPGIMP": {}, "BOPGTB": {}}, None
    cols = {"BOPGEXP": "F", "BOPGIMP": "I", "BOPGTB": "C"}
    h = dict(rows)       # the columns are read by position: refuse the file when the headings no longer say what they are
    if not (any("Balance" in (h.get(3, {}).get(c) or "") for c in "BCD") and any("Exports" in (h.get(3, {}).get(c) or "") for c in "EFG") and any("Imports" in (h.get(3, {}).get(c) or "") for c in "HIJ")
            and all((h.get(4, {}).get(c) or "").startswith("Goods") for c in "CFI")):
        raise ValueError("Census exhibit_history.xlsx: the column headings are not Balance/Exports/Imports with Goods")
    for _, r in rows:
        a = (r.get("A") or "").strip()
        if re.fullmatch(r"\d{4}", a): year = a; continue
        m = MONTHS.get(a[:3].lower()) if year and re.fullmatch(r"[A-Za-z]+( \(R\))?", a) else None
        if m:
            for k, c in cols.items():
                v = fnum(r.get(c))
                if v is not None: out[k]["%s-%02d" % (year, m)] = v
    return out

MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}
EXHIBIT = "https://www.census.gov/foreign-trade/statistics/historical/exhibit_history.xlsx"
G17 = ("https://www.federalreserve.gov/datadownload/Output.aspx?rel=G17&series=5d88c03b0036f0334d78f6bafefc5101&lastobs=&from=&to="
       "&filetype=csv&label=include&layout=seriescolumn&type=package")

def parse_g17(text, col="IP.GMF.S"):
    """{YYYY-MM: index} for one column of a Federal Reserve Data Download csv (5 header rows, then 'Time Period')."""
    import csv, io
    rows = list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))
    i = next((k for k, u in enumerate(rows[4] if len(rows) > 5 else []) if u.strip().endswith("/" + col)), None)
    if i is None: raise ValueError(f"Federal Reserve Data Download: no column {col} (the file's layout changed)")
    return {r[0][:7]: fnum(r[i]) for r in rows[6:] if len(r) > i and len(r[0]) == 7 and fnum(r[i]) is not None}

def build_bop(old):
    """Census (exhibit_history.xlsx) and the Federal Reserve (G.17). Raises, so run() keeps the stored block, when a file is short or would take months away."""
    out = parse_exhibit(xlsx_rows(get(EXHIBIT, timeout=120), "exhibit_history"))
    for sid, d in out.items():
        out[sid] = {m: v for m, v in d.items() if m >= "2015-01"}
        if len(out[sid]) < 100: raise ValueError("Census exhibit_history %s: too few months" % sid)
    time.sleep(1)
    out["IPMAN"] = parse_g17(get(G17, timeout=60).decode("utf-8"))
    if len(out["IPMAN"]) < 100: raise ValueError("Federal Reserve G.17 IP.GMF.S: too few months")
    months = sorted(m for m in out["BOPGTB"] if all(out[s].get(m) is not None for s in ("BOPGEXP", "BOPGIMP", "BOPGTB")))
    ipm = sorted(m for m in out["IPMAN"] if out["IPMAN"][m] is not None and m >= "2024-01")
    new = {"months": months, "exp": [out["BOPGEXP"][m] for m in months], "imp": [out["BOPGIMP"][m] for m in months], "bal": [out["BOPGTB"][m] for m in months],
           "ip": {"months": ipm, "v": [round(out["IPMAN"][m], 2) for m in ipm]}}
    keep_longer(old, new)
    return new

def keep_longer(old, new):
    """Raise if `new` would lose months the stored block has, or ends earlier: stored history never shrinks."""
    for what, o, n in (("Census exhibit_history.xlsx (balance of payments)", (old or {}).get("months"), new["months"]), ("Federal Reserve G.17 (IP.GMF.S)", ((old or {}).get("ip") or {}).get("months"), new["ip"]["months"])):
        if o and (not n or n[-1] < o[-1] or len(n) < len(o)):
            raise ValueError(f"{what}: the file's newest month {n[-1] if n else None} is earlier than the stored {o[-1]}, or it has fewer months; keeping the stored numbers")

# ---------- BLS ----------
BLS_SERIES = {"cpi_all": "CUSR0000SA0", "cpi_goods": "CUSR0000SACL1E", "cpi_furniture": "CUSR0000SEHJ", "cpi_appliances": "CUSR0000SEHK",
              "cpi_apparel": "CUSR0000SAA", "cpi_toys": "CUSR0000SERE01", "cpi_newcars": "CUSR0000SETA01",
              "imp_all": "EIUIR", "imp_exfuel": "EIUIREXFUELS", "imp_china": "EIUCOCHNTOT", "mfg_jobs": "CES3000000001"}

def parse_bls(doc):
    if doc.get("status") != "REQUEST_SUCCEEDED": raise ValueError("BLS: " + "; ".join(doc.get("message") or [doc.get("status", "?")]))
    by = {}
    for s in doc["Results"]["series"]:
        d = {}
        for x in s["data"]:
            if x["period"].startswith("M") and x["period"] != "M13" and fnum(x["value"]) is not None: d["%s-%s" % (x["year"], x["period"][1:])] = fnum(x["value"])
        by[s["seriesID"]] = d
    return by

def build_bls(old):
    y = datetime.now(timezone.utc).year
    body = json.dumps({"seriesid": list(BLS_SERIES.values()), "startyear": str(max(2024, y - 9)), "endyear": str(y)}).encode()
    by = parse_bls(json.loads(get(BLS, data=body, ctype="application/json")))
    out = {}
    for k, sid in BLS_SERIES.items():
        d = by.get(sid) or {}
        if len(d) < 20: raise ValueError("BLS %s: only %d months" % (sid, len(d)))
        out[k] = d
    months = months_between("2024-01", max(max(d) for d in out.values()))
    return {"months": months, "series": {k: [d.get(m) for m in months] for k, d in out.items()}, "ids": BLS_SERIES}

# ---------- shape the trade block for the page ----------
def shape_trade(t):
    recs = t["recs"]; months = sorted(recs); names = dict(COUNTRIES)
    col = lambda f: [f(recs[m]) for m in months]
    imp = {"tot": {"con": col(lambda r: r["it"][0]), "dut": col(lambda r: r["it"][1]), "dv": col(lambda r: r["it"][2]), "gen": col(lambda r: r["it"][3])}, "cty": [], "grp": []}
    exp = {"tot": col(lambda r: r["et"]), "cty": [], "grp": [], "goods": []}
    r2 = lambda x: round(x, 2)
    for c, n in COUNTRIES:
        imp["cty"].append({"c": c, "n": n, "eu": c in EU27, "con": col(lambda r: r["ic"][c][0]), "dut": col(lambda r: r["ic"][c][1]), "gen": col(lambda r: r["ic"][c][3])})
        exp["cty"].append({"c": c, "n": n, "eu": c in EU27, "v": col(lambda r: r["ec"][c])})
    imp["cty"].append({"c": "other", "n": "All other countries", "con": col(lambda r: r2(r["it"][0] - sum(v[0] for v in r["ic"].values()))),
                       "dut": col(lambda r: r2(r["it"][1] - sum(v[1] for v in r["ic"].values()))), "gen": col(lambda r: r2(r["it"][3] - sum(v[3] for v in r["ic"].values())))})
    exp["cty"].append({"c": "other", "n": "All other countries", "v": col(lambda r: r2(r["et"] - sum(r["ec"].values())))})
    imp["eu"] = {"n": "European Union (27 countries)", "con": col(lambda r: r["ieu"][0]), "dut": col(lambda r: r["ieu"][1]), "gen": col(lambda r: r["ieu"][3])}
    exp["eu"] = {"n": "European Union (27 countries)", "v": col(lambda r: r["eeu"])}
    for k, n, _ in GROUPS + [OTHER + ([],)]:
        imp["grp"].append({"k": k, "n": n, "con": col(lambda r: r["ig"].get(k, [0, 0, 0, 0])[0]), "dut": col(lambda r: r["ig"].get(k, [0, 0, 0, 0])[1]), "gen": col(lambda r: r["ig"].get(k, [0, 0, 0, 0])[3])})
        exp["grp"].append({"k": k, "n": n, "v": col(lambda r: r["eg"].get(k, 0))})
    imp["sub"] = [{"k": k, "n": n, "g": g, "con": col(lambda r: (r.get("is") or {}).get(k, [0, 0, 0, 0])[0]), "dut": col(lambda r: (r.get("is") or {}).get(k, [0, 0, 0, 0])[1]),
                   "gen": col(lambda r: (r.get("is") or {}).get(k, [0, 0, 0, 0])[3])} for k, n, g, _ in SUBS]
    dm = [m for m in months if "cg" in recs[m]]
    for k, n, _ in GOODS:
        exp["goods"].append({"k": k, "n": n, "v": col(lambda r: r["egoods"][k]), "china": [recs[m]["cgoods"][k] for m in dm]})
    exp["china"] = {"months": dm, "grp": [{"k": k, "n": n, "v": [recs[m]["cg"].get(k, 0) for m in dm]} for k, n, _ in GROUPS + [OTHER + ([],)]]}
    return {"months": months, "imp": imp, "exp": exp, "lm": t["lm"], "todo": list(t.get("todo") or [])}

def unshape(tr):
    """The per-month records back out of the page's trade block, so one month can be replaced."""
    if not tr: return {}
    recs, imp, exp = {}, tr["imp"], tr["exp"]; dm = {m: i for i, m in enumerate(exp["china"]["months"])}
    for i, m in enumerate(tr["months"]):
        r = {"it": [imp["tot"]["con"][i], imp["tot"]["dut"][i], imp["tot"]["dv"][i], imp["tot"]["gen"][i]],
             "ic": {c["c"]: [c["con"][i], c["dut"][i], 0, c["gen"][i]] for c in imp["cty"] if c["c"] != "other"},
             "ieu": [imp["eu"]["con"][i], imp["eu"]["dut"][i], 0, imp["eu"]["gen"][i]],
             "ig": {g["k"]: [g["con"][i], g["dut"][i], 0, g["gen"][i]] for g in imp["grp"]},
             "is": {g["k"]: [g["con"][i], g["dut"][i], 0, g["gen"][i]] for g in imp.get("sub") or []},
             "et": exp["tot"][i], "ec": {c["c"]: c["v"][i] for c in exp["cty"] if c["c"] != "other"}, "eeu": exp["eu"]["v"][i],
             "eg": {g["k"]: g["v"][i] for g in exp["grp"]}, "egoods": {g["k"]: g["v"][i] for g in exp["goods"]}}
        if m in dm:
            r["cg"] = {g["k"]: g["v"][dm[m]] for g in exp["china"]["grp"]}; r["cgoods"] = {g["k"]: g["china"][dm[m]] for g in exp["goods"]}
        recs[m] = r
    return recs

# ---------- selfcheck ----------
def selfcheck():
    check_stamps()
    assert group_of("7208100000") == "metals" and group_of("8471300100") == "electronics" and group_of("8479899599") == "machinery"
    assert group_of("6403999065") == "clothing" and group_of("0901110025") == "food" and group_of("9999950000") is None and group_of("3004905000") == "medicines"
    assert group_of("1201900095", GOODS) == "soybeans" and group_of("2711110000", GOODS) == "lng" and group_of("8703800000", GOODS) == "cars" and group_of("9403608081", GOODS) is None
    seen = {}
    for k, _, pre in GROUPS:
        for p in pre: assert p not in seen, p; seen[p] = k
    assert months_between("2025-11", "2026-02") == ["2025-11", "2025-12", "2026-01", "2026-02"] and next_month("2026-12") == "2027-01"
    assert census_url("2026-10", "imp").endswith("/2026/Merch/im_m/IMDB2610.ZIP") and census_url("2017-01", "exp").endswith("/2017/Merch/ex_m/EXDB1701.ZIP")
    assert M(34958768889) == 34958.77
    n15 = lambda v: str(v).rjust(15)
    cty = "1220" + "Canada".ljust(30) + "202610" + n15(5) + n15(1000000000) + n15(400000000) + n15(30000000) + n15(1) + n15(2) + n15(1100000000) + n15(0)
    try: parse_imp_cty(cty, "2026-10"); raise AssertionError("short country file accepted")
    except ValueError: pass
    try: check_month(cty, 34, "2026-09"); raise AssertionError("wrong month accepted")
    except ValueError: pass
    comm = "7208100000" + "STEEL".ljust(50) + "KG " + "   " + "202610" + n15(1) + n15(0) + n15(0) + n15(2000000) + n15(1500000) + n15(500000) + n15(0) + n15(0) + n15(0) + n15(0) + n15(2100000) + n15(0)
    comm2 = "9999950000" + "LOW VALUE".ljust(50) + "X  " + "   " + "202610" + n15(1) + n15(0) + n15(0) + n15(1000000) + n15(0) + n15(0) + n15(0) + n15(0) + n15(0) + n15(0) + n15(1000000) + n15(0)
    comm3 = "8471300100" + "LAPTOPS".ljust(50) + "NO " + "   " + "202610" + n15(1) + n15(0) + n15(0) + n15(3000000) + n15(0) + n15(0) + n15(0) + n15(0) + n15(0) + n15(0) + n15(3000000) + n15(0)
    g, sb = parse_imp_comm(comm + "\n" + comm2 + "\n" + comm3 + "\n", "2026-10")
    assert g == {"metals": [2000000, 500000, 1500000, 2100000], "other": [1000000, 0, 0, 1000000], "electronics": [3000000, 0, 0, 3000000]}, g
    assert sb == {"computers": [3000000, 0, 0, 3000000], "computer_parts": [0, 0, 0, 0]}, sb
    for k, _, g_, pre in SUBS:
        for p_ in pre: assert group_of(p_ + "000000") == g_
    # the same file seen through two servers: sizes equal, file times seconds apart
    h1 = {"imp": (100, "Wed, 07 Oct 2026 13:33:59 GMT"), "exp": (200, "Wed, 07 Oct 2026 13:30:00 GMT")}; h2 = {"imp": (100, "Wed, 07 Oct 2026 13:34:08 GMT"), "exp": (200, "Wed, 07 Oct 2026 13:30:02 GMT")}
    assert same_stamp(stamp_of(h1), stamp_of(h2)) and same_stamp("Wed, 07 Oct 2026 13:33:59 GMT|Wed, 07 Oct 2026 13:30:00 GMT", stamp_of(h2))
    assert not same_stamp(stamp_of(h1), stamp_of({"imp": (101, h1["imp"][1]), "exp": h1["exp"]})) and not same_stamp(stamp_of(h1), stamp_of({"imp": (100, "Thu, 08 Oct 2026 13:34:08 GMT"), "exp": h1["exp"]})) and not same_stamp(None, stamp_of(h1))
    ex = "1" + "1201900095" + "SOYBEANS".ljust(50) + "KG " + "   " + "202610" + n15(1) + n15(0) + n15(0) + n15(7000000) + "\n" + "2" + "8703800000" + "CARS".ljust(50) + "NO " + "   " + "202610" + n15(1) + n15(0) + n15(0) + n15(3000000) + "\n"
    assert parse_exp_comm(ex, "2026-10") == ({"food": 7000000, "autos": 3000000}, {"soybeans": 7000000, "cars": 3000000})
    dt = "1" + "1201900095" + "5700" + "20" + "202610" + n15(1) + n15(0) + n15(0) + n15(4000000) + "\n" + "1" + "1201900095" + "5880" + "20" + "202610" + n15(1) + n15(0) + n15(0) + n15(9) + "\n"
    assert parse_exp_detl(dt, "2026-10") == ({"food": 4000000}, {"soybeans": 4000000})
    # a zip built in memory reads back through the same directory code
    import io, zipfile
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z: z.writestr("big.bin", os.urandom(5000)); z.writestr("IMP_CTY.TXT", "hello " * 200)
    raw = b.getvalue(); d = zip_dir(raw[-400:], len(raw) - 400); e = d["IMP_CTY.TXT"]
    assert unpack_member(raw[e[3]:e[3] + 30 + 1024 + e[1]], e) == b"hello " * 200 and zip_dir(raw[-30:], len(raw) - 30) is None
    # an .xlsx whose second sheet lives in sheet9.xml (found through the workbook relationships), with an inline string and a phonetic run
    import io as io_, zipfile as zf_
    nsx = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    zb_ = io_.BytesIO()
    with zf_.ZipFile(zb_, "w") as z_:
        z_.writestr("xl/workbook.xml", '<workbook %s xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="One" sheetId="1" r:id="rId7"/><sheet name="Two" sheetId="2" r:id="rId3"/></sheets></workbook>' % nsx)
        z_.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="worksheets/sheet1.xml"/><Relationship Id="rId3" Target="worksheets/sheet9.xml"/></Relationships>')
        z_.writestr("xl/sharedStrings.xml", '<sst %s><si><t>Plain</t></si><si><r><t>Ru</t></r><r><t>n</t></r><rPh><t>PHONETIC</t></rPh></si></sst>' % nsx)
        z_.writestr("xl/worksheets/sheet1.xml", '<worksheet %s><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>' % nsx)
        z_.writestr("xl/worksheets/sheet9.xml", '<worksheet %s><sheetData><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="inlineStr"><is><t>inline</t></is></c><c r="C2"><v>7</v></c></row></sheetData></worksheet>' % nsx)
    assert xlsx_rows(zb_.getvalue(), "Two") == [(2, {"A": "Run", "B": "inline", "C": "7"})] and xlsx_rows(zb_.getvalue(), "One") == [(1, {"A": "Plain"})]
    try: xlsx_rows(zb_.getvalue(), "Nope"); raise AssertionError("missing sheet accepted")
    except ValueError: pass
    hdr = [(3, {"B": "Balance", "E": "Exports", "H": "Imports"}), (4, {"B": "Total", "C": "Goods", "F": "Goods", "I": "Goods"})]
    ex = hdr + [(5, {"A": "2026"}), (6, {"A": "Jan. - Oct.", "C": "9"}), (7, {"A": "April (R)", "C": "-86056", "F": "222016", "I": "308072"}), (8, {"A": "November", "C": ""})]
    try: parse_exhibit([(5, {"A": "2026"}), (7, {"A": "April", "C": "1", "F": "2", "I": "3"})]); raise AssertionError("exhibit without headings accepted")
    except ValueError: pass
    assert parse_exhibit(ex) == {"BOPGEXP": {"2026-04": 222016.0}, "BOPGIMP": {"2026-04": 308072.0}, "BOPGTB": {"2026-04": -86056.0}}
    g17 = "Series Description,a,b\nUnit:,x,x\nMultiplier:,1,1\nCurrency:,NA,NA\nUnique Identifier:,G17/X/IP.GMF.S,G17/X/IP.GMFD.S\nTime Period,IP.GMF.S,IP.GMFD.S\n2026-10,102.1,1\n2026-11,101.9088,ND\n"
    try: parse_g17(g17, "NOPE"); raise AssertionError("missing column accepted")
    except ValueError as e_: assert "NOPE" in str(e_)
    mo = ["2026-08", "2026-09", "2026-10"]
    keep_longer({"months": mo, "ip": {"months": mo}}, {"months": mo + ["2026-11"], "ip": {"months": mo}})
    for bad_ in ({"months": mo[:2], "ip": {"months": mo}}, {"months": mo, "ip": {"months": mo[:1]}}):
        try: keep_longer({"months": mo, "ip": {"months": mo}}, bad_); raise AssertionError("a shorter file accepted")
        except ValueError: pass
    assert parse_g17(g17) == {"2026-10": 102.1, "2026-11": 101.9088} and parse_g17(g17, "IP.GMFD.S") == {"2026-10": 1.0}
    doc = {"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"seriesID": "EIUIR", "data": [{"year": "2026", "period": "M11", "value": "154.9"}, {"year": "2026", "period": "M13", "value": "1"}, {"year": "2025", "period": "M10", "value": "-"}]}]}}
    assert parse_bls(doc) == {"EIUIR": {"2026-11": 154.9}}
    assert abs(100 * 30000000 / 1000000000 - 3.0) < 1e-9      # the rate paid: duty / imports for consumption
    rec = {"it": [10.0, 1.0, 5.0, 11.0], "ic": {c: [0.25, 0.01, 0.1, 0.3] for c, _ in COUNTRIES}, "ieu": [1.5, 0.06, 0.6, 1.8], "ig": {"metals": [10.0, 1.0, 5.0, 11.0]}, "is": {"computers": [1.0, 0.1, 0.5, 1.1], "computer_parts": [0.0, 0.0, 0.0, 0.0]},
           "et": 9.0, "ec": {c: 0.2 for c, _ in COUNTRIES}, "eeu": 1.2, "eg": {"food": 9.0}, "egoods": {k: 0.0 for k, _, _ in GOODS}, "cg": {"food": 0.2}, "cgoods": {k: 0.0 for k, _, _ in GOODS}}
    sh = shape_trade({"recs": {"2024-01": rec, "2024-02": rec}, "lm": {}})
    assert sh["imp"]["cty"][-1]["con"] == [4.0, 4.0] and sh["exp"]["cty"][-1]["v"] == [4.2, 4.2] and len(sh["imp"]["grp"]) == len(GROUPS) + 1
    assert json.dumps(shape_trade({"recs": unshape(sh), "lm": {}}), sort_keys=True) == json.dumps(sh, sort_keys=True)      # a round trip changes nothing
    # file dates, the to-do list and the run time are not numbers: they never make a "change"
    d1 = {"trade": dict(sh, lm={"2024-01": "a"}), "treasury": 1, "bop": 2, "bls": 3, "stale": {}, "generated_at": "x"}; d2 = dict(d1, trade=dict(sh, lm={"2024-01": "b"}), generated_at="y")
    assert numbers(d1) == numbers(d2) and numbers(d1) != numbers(dict(d1, treasury=9))
    print("selfcheck ok")

def rec_sig(r): return hashlib.sha1(json.dumps(r, sort_keys=True).encode()).hexdigest()[:16]

def load_stamps(recs):
    """File stamps kept beside the data file, not in it (see STAMPS). An entry counts only while the month's numbers
    are the ones it was written for, so a stamp file from another checkout can never hide a change."""
    try: S = json.load(open(STAMPS))
    except Exception: return {}
    return {m: v["st"] for m, v in S.items() if isinstance(v, dict) and m in recs and v.get("sig") == rec_sig(recs[m])}

def save_stamps(recs, lm):
    new = {m: {"st": lm[m], "sig": rec_sig(recs[m])} for m in sorted(recs) if lm.get(m)}
    try:
        try: old = json.load(open(STAMPS))
        except Exception: old = None
        if old == new: return False
        os.makedirs(os.path.dirname(STAMPS), exist_ok=True)
        with open(STAMPS + ".part", "w") as f: json.dump(new, f, separators=(",", ":"))
        os.replace(STAMPS + ".part", STAMPS); return True
    except Exception as e: log("stamps: could not write", STAMPS, repr(e)); return False

def check_stamps():
    global STAMPS
    import tempfile
    keep = STAMPS
    with tempfile.TemporaryDirectory() as tmp:
        STAMPS = os.path.join(tmp, "a", "s.json"); recs = {"2024-01": {"x": 1}, "2024-02": {"x": 2}}
        assert load_stamps(recs) == {} and save_stamps(recs, {"2024-01": "5,10|6,11"}) and not save_stamps(recs, {"2024-01": "5,10|6,11"})
        assert load_stamps(recs) == {"2024-01": "5,10|6,11"}
        assert load_stamps({"2024-01": {"x": 9}}) == {}      # other numbers: the stamp does not count
    STAMPS = keep

def arg(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv and sys.argv.index(name) + 1 < len(sys.argv) else None

def numbers(doc):
    """Everything in the file that is a published number (or a notice shown on the page), as one text to compare."""
    t = dict(doc.get("trade") or {}); t.pop("lm", None); t.pop("todo", None)
    return json.dumps({"trade": t, "treasury": doc.get("treasury"), "bop": doc.get("bop"), "bls": doc.get("bls"), "stale": doc.get("stale") or {}}, sort_keys=True)

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    ot = old.get("trade") or {}
    raw_old = {"recs": unshape(ot), "lm": ot.get("lm") or {}, "todo": ot.get("todo") or []} if ot else {}
    if raw_old: raw_old["lm"] = dict(raw_old["lm"], **load_stamps(raw_old["recs"]))      # a repost already read, with the same numbers
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    out, stale = {}, {}
    def fail(key, why):
        was = (old.get("stale") or {}).get(key) or {}
        stale[key] = {"why": why[:200], "since": was.get("since") or today}
    def run(key, fn, prev):
        try: return fn(prev)
        except Exception as e:
            log(key, "failed, keeping the last numbers:", repr(e)); fail(key, str(e) or e.__class__.__name__)
            return prev
    # the quick sources first, so a slow day at Census does not cost them
    out["treasury"] = run("treasury", build_treasury, old.get("treasury"))
    out["bop"] = run("bop", build_bop, old.get("bop"))
    out["bls"] = run("bls", build_bls, old.get("bls"))
    last = {"n": numbers(old) if old else None, "todo": list(ot.get("todo") or [])}
    def save(state, final=False):
        if not state or not state.get("recs") or not all(out.get(k) for k in ("treasury", "bop", "bls")): return False
        doc = dict(out); doc["trade"] = shape_trade(state); doc["stale"] = dict(stale)
        if not final and old.get("stale", {}).get("trade"): doc["stale"]["trade"] = old["stale"]["trade"]      # decided at the end
        n = numbers(doc)
        if n == last["n"] and doc["trade"]["todo"] == last["todo"]: return False
        doc["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        with open(OUT + ".part", "w") as f: json.dump(doc, f, separators=(",", ":"))
        os.replace(OUT + ".part", OUT); last["wrote"] = True; last["n"] = n; last["todo"] = list(doc["trade"]["todo"])
        log("wrote", OUT, "trade to", doc["trade"]["months"][-1], "; MTS to", max(doc["treasury"]["mts"]), "; BLS to", doc["bls"]["months"][-1], "%.0f KB" % (os.path.getsize(OUT) / 1024))
        return True
    b = arg("--budget"); budget = 60 * float(b) if b is not None else 2400
    raw = run("trade", lambda p: build_trade(p, deep="--deep" in sys.argv, since=arg("--from"), save=save, budget=budget or None), raw_old)
    if raw and raw.get("errors"): fail("trade", "; ".join(raw["errors"][:3]))
    if not raw or not raw.get("recs") or not all(out.get(k) for k in ("treasury", "bop", "bls")): log("a block has no data at all: not writing"); sys.exit(1)
    if not save(raw, final=True) and not last.get("wrote"): log("no change")
    # File stamps go to a small file of their own, outside the repository. So when the Census Bureau reposts a month
    # with the same numbers, the new stamp is remembered (the month is not read again on every run) and the data
    # file, which is what gets committed and deployed, is still not touched.
    if save_stamps(unshape(shape_trade(raw)), raw["lm"]): log("stamps: saved to", STAMPS)

if __name__ == "__main__": main()
