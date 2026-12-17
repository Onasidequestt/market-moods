#!/usr/bin/env python3
"""Writes data/options-activity.json for research/options-activity.html.

Two sources, kept apart. OCC numbers cover every U.S. options exchange; Cboe numbers cover Cboe Options Exchange only.
No series on the page mixes the two.

  annual   OCC, options contracts cleared each year since 1973: stock and fund options ("equity") and index options.
             https://marketdata.theocc.com/mdapi/historical-volume?report_type=VS&report_time=Y&report_date=1900-01-01
           Used for the years before 2008; from 2008 the years are summed from the daily file below.
  months   OCC, contracts cleared each trading day since January 2008 (equity, index/other), one file per month,
           summed to months. Also kept: the last RECENT days, and the busiest days on record (top).
             https://marketdata.theocc.com/daily-volume-statistics?reportDate=YYYYMM15&format=csv
  cp       OCC, calls and puts each day since June 2017 (OCC serves them from mid-May 2017; the first full month is June), summed to months.
             https://marketdata.theocc.com/mdapi/daily-volume-totals?report_date=YYYY-MM-DD
  cboe     Cboe Options Exchange only, months since July 2012 (when Cboe began counting fund options apart from stock
           and index options): single-stock, fund (ETP), index, and S&P 500 index options (SPX + SPXW) volume.
             2012-2019: https://cdn.cboe.com/resources/options/volume_and_call_put_ratios/{equitypc,etppc,indexpc,spxpc}.csv
             since 2019-10-07: https://cdn.cboe.com/data/us/options/market_statistics/daily/YYYY-MM-DD_daily_options
           SPX volume starts July 2010 in Cboe's file; it is kept from July 2012 like the rest.
  zdte     The share of SPX volume in same-day contracts, as Cboe states it on its 0DTE page. Cboe gives no date or
           period for it and publishes no history, so it is stored with the day it was read.
             https://www.cboe.com/tradable-products/0dte
  shares   Shares traded in U.S.-listed stocks and funds on every exchange and off-exchange venue, by month since 2010.
             https://cdn.cboe.com/resources/us/equities/market-statistics/historical-market-volume/market_history_YYYY.csv

A block that fails keeps its last published numbers and the reason goes to the log. Months already in the file are kept;
only the newest REFRESH months are read again. A day dated today (New York) or later is ignored: it may be unfinished.
Set OA_CACHE to a folder to keep past downloads on disk while developing.

usage: fetch.py [--selfcheck]
"""
import csv, hashlib, io, json, os, re, sys, time, urllib.request
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "options-activity.json")
OCC = "https://marketdata.theocc.com/"
CB_OLD = "https://cdn.cboe.com/resources/options/volume_and_call_put_ratios/{}.csv"
CB_DAY = "https://cdn.cboe.com/data/us/options/market_statistics/daily/{}_daily_options"
CB_0DTE = "https://www.cboe.com/tradable-products/0dte"
SHARES = "https://cdn.cboe.com/resources/us/equities/market-statistics/historical-market-volume/market_history_{}.csv"
CACHE = os.environ.get("OA_CACHE")
REFRESH = 2          # months read again each run
RECENT = 260         # trading days kept day by day
TOP = 15             # busiest days kept
CP_START, CB_START, CB_JSON, SH_START = "2017-06", "2012-07", "2019-10-07", 2010
MAX_DAYS = 900       # per-day requests in one run; a run that has to catch up more finishes on the next one

def log(*a): print(*a, file=sys.stderr, flush=True)

def today_ny():
    return (datetime.now(timezone.utc) - timedelta(hours=5)).date().isoformat()

def get(url, tries=3, timeout=60, cache=False):
    path = None
    if CACHE and cache:
        os.makedirs(CACHE, exist_ok=True); path = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest())
        if os.path.exists(path): return open(path, "rb").read()
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (market-moods research)", "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r: b = r.read()
            if path: open(path, "wb").write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): raise
            last = e
        except Exception as e: last = e
        time.sleep(2 + 3 * i)
    raise last

def months_between(a, b):
    """'YYYY-MM' strings from a to b inclusive."""
    y, m = int(a[:4]), int(a[5:7]); out = []
    while f"{y:04d}-{m:02d}" <= b:
        out.append(f"{y:04d}-{m:02d}"); m += 1
        if m > 12: y, m = y + 1, 1
    return out

def num(s):
    s = (s or "").replace(",", "").replace('"', "").strip()
    return int(float(s)) if s else 0

def mdy(s):
    m, d, y = s.strip().split("/"); return f"{int(y):04d}-{int(m):02d}-{int(d):02d}"

def keep_months(old, start, end):
    """Rows of an old month table to keep without reading again: everything before the last REFRESH months."""
    redo = set(months_between(start, end)[-REFRESH:])
    return {r[0]: r for r in (old or {}).get("rows", []) if r[0] not in redo}

# ---------- OCC ----------
def occ_month_days(ym):
    """{date: (equity, index)} options contracts for one month."""
    b = get(OCC + f"daily-volume-statistics?reportDate={ym.replace('-', '')}15&format=csv", cache=ym < today_ny()[:7]).decode("utf8", "replace").replace("\r", "")
    if "not available" in b[:80]: return {}
    out = {}
    lines = b.split("\n\n")[0].splitlines()      # the first table is options; the second is futures
    for r in csv.reader(lines[2:]):
        if not r or not re.match(r"\d\d/\d\d/\d{4}$", r[0].strip()): continue
        if num(r[1]) == 0: continue    # OCC lists some market closures (days of mourning, storms) with no stock and fund contracts; a few index/other contracts can still show
        out[mdy(r[0])] = (num(r[1]), num(r[2]))
    return out

def month_rows(days):
    """[[month, trading days, equity, index]] from {date: (equity, index)}."""
    m = {}
    for d, (e, i) in days.items():
        x = m.setdefault(d[:7], [d[:7], 0, 0, 0]); x[1] += 1; x[2] += e; x[3] += i
    return [m[k] for k in sorted(m)]

def build_occ(old):
    end, cut = today_ny()[:7], today_ny()
    kept = keep_months(old, "2008-01", end)
    days = {}
    for ym in months_between("2008-01", end):
        if ym in kept: continue
        d = occ_month_days(ym)
        if not d and ym < end[:7] and ym > "2008-01": raise ValueError(f"OCC has no days for {ym}")
        days.update({k: v for k, v in d.items() if k < cut}); time.sleep(0.2)
    rows = sorted(list(kept.values()) + month_rows(days))
    if len(rows) < 200: raise ValueError(f"only {len(rows)} months")
    # recent days and busiest days: merge what was kept with what was read
    recent = {r[0]: (r[1], r[2]) for r in (old or {}).get("recent", [])}; recent.update(days)
    top = {r[0]: (r[1], r[2]) for r in (old or {}).get("top", [])}; top.update(days)
    rec = [[d, *recent[d]] for d in sorted(recent)][-RECENT:]
    tp = sorted(([d, *v] for d, v in top.items()), key=lambda r: -(r[1] + r[2]))[:TOP]
    return {"asOf": rec[-1][0], "cols": ["month", "days", "equity", "index"], "rows": rows, "recent": rec, "top": tp}

def build_annual(old):
    b = json.loads(get(OCC + "mdapi/historical-volume?report_type=VS&report_time=Y&report_date=1900-01-01"))
    rows = []
    for r in b["entity"]["annualVolumeList"]:
        y = datetime.fromtimestamp(r["businessDate"] / 1000, timezone.utc).year
        if y >= 2008: continue
        days = round(r["totalVolume"] / r["avgDailyVolume"]) if r["avgDailyVolume"] else 0
        rows.append([y, days, r["equityVolume"], r["nonEquityVolume"]])
    rows.sort()
    if len(rows) < 30 or rows[0][0] != 1973: raise ValueError("OCC annual table looks wrong")
    return {"cols": ["year", "days", "equity", "index"], "rows": rows}

def occ_cp_day(d):
    """(equity calls, equity puts, index calls, index puts) or None when OCC has nothing for that day."""
    b = json.loads(get(OCC + f"mdapi/daily-volume-totals?report_date={d}", cache=True))["entity"]
    def tot(k):
        t = [r for r in b.get(k) or [] if r.get("exchange", "").strip() == "Total"]
        return (t[0]["calls"], t[0]["puts"]) if t else None
    e, i = tot("equity_volume"), tot("index_volume")
    if not e: return None
    return (e[0], e[1], *(i or (0, 0)))

def build_cp(old, trading_days):
    end = today_ny()[:7]
    kept = keep_months(old, CP_START, end)
    m, n = {}, 0
    for d in trading_days:
        if d[:7] < CP_START or d[:7] in kept: continue
        if n >= MAX_DAYS: log("cp: stopping at", d, "the next run continues"); m.pop(d[:7], None); break
        x = occ_cp_day(d); n += 1; time.sleep(0.15)
        if not x: log("cp: no OCC calls/puts for", d); continue
        r = m.setdefault(d[:7], [d[:7], 0, 0, 0, 0, 0]); r[1] += 1
        for k in range(4): r[2 + k] += x[k]
    rows = sorted(list(kept.values()) + list(m.values()))
    if len(rows) < 24: raise ValueError(f"only {len(rows)} months of calls and puts")
    return {"cols": ["month", "days", "eqCalls", "eqPuts", "ixCalls", "ixPuts"], "rows": rows}

# ---------- Cboe options ----------
def cboe_old_days():
    """{date: [equity, etp, index, spx]} from Cboe's archive files (they stop on 2019-10-04)."""
    out = {}
    for k, f, col in ((0, "equitypc", 3), (1, "etppc", 3), (2, "indexpc", 3), (3, "spxpc", 4)):
        for r in csv.reader(io.StringIO(get(CB_OLD.format(f), cache=True).decode("utf8", "replace"))):
            if len(r) < 5 or not re.match(r"\d+/\d+/\d{4}$", r[0].strip()): continue
            d = mdy(r[0])
            if d[:7] < CB_START or d >= CB_JSON: continue
            out.setdefault(d, [None] * 4)[k] = num(r[col])
    return {d: v for d, v in out.items() if None not in v}

def cboe_day(d):
    try: j = json.loads(get(CB_DAY.format(d), tries=2, cache=True))
    except urllib.error.HTTPError as e:
        if e.code in (403, 404): return None      # a day with no file: market closed
        raise
    v = lambda k: j[k][0]["total"] if j.get(k) and j[k][0]["name"] == "VOLUME" else None
    x = [v("EQUITY OPTIONS"), v("EXCHANGE TRADED PRODUCTS"), v("INDEX OPTIONS"), v("SPX + SPXW + SPXO") if j.get("SPX + SPXW + SPXO") else v("SPX + SPXW")]
    return None if None in x else x

def build_cboe(old, trading_days):
    end = today_ny()[:7]
    kept = keep_months(old, CB_START, end)
    days = {}
    if any(m not in kept for m in months_between(CB_START, "2019-10")): days.update(cboe_old_days())
    n = 0
    for d in trading_days:
        if d < CB_JSON or d[:7] in kept: continue
        if n >= MAX_DAYS:
            log("cboe: stopping at", d, "the next run continues"); stop = d[:7]
            days = {k: v for k, v in days.items() if k[:7] < stop}; break
        x = cboe_day(d); n += 1; time.sleep(0.12)
        if x: days[d] = x
        else: log("cboe: no file for", d)
    m = {}
    for d, x in days.items():
        if d[:7] in kept: continue
        r = m.setdefault(d[:7], [d[:7], 0, 0, 0, 0, 0]); r[1] += 1
        for k in range(4): r[2 + k] += x[k]
    rows = sorted(list(kept.values()) + list(m.values()))
    if len(rows) < 60: raise ValueError(f"only {len(rows)} Cboe months")
    return {"cols": ["month", "days", "stock", "fund", "index", "spx"], "rows": rows}

def build_zdte(old):
    h = get(CB_0DTE).decode("utf8", "replace")
    m = re.search(r">(\d{1,3})%</h3>\s*<p[^>]*>\s*of SPX(?:®|&#174;|&reg;)? volume traded 0DTE", h)
    if not m: raise ValueError("the 0DTE figure is no longer on Cboe's page")
    pct = int(m.group(1))
    if not 0 < pct < 100: raise ValueError(pct)
    if old and old.get("pct") == pct: return old          # same figure: keep the day it was first read
    if old and abs(pct - old["pct"]) > 15:                 # a jump this large is more likely a page change than a new figure
        log("zdte: Cboe's figure moved from", old["pct"], "to", pct, "- keeping the old one"); return old
    return {"pct": pct, "read": today_ny(), "url": CB_0DTE}

# ---------- shares ----------
def build_shares(old):
    end, cut = today_ny(), today_ny()
    kept = keep_months(old, f"{SH_START}-01", end[:7])
    m = {}
    for y in range(SH_START, int(end[:4]) + 1):
        if all(k in kept for k in months_between(f"{y}-01", min(f"{y}-12", end[:7]))): continue
        days = {}
        for r in csv.DictReader(io.StringIO(get(SHARES.format(y), cache=y < int(end[:4])).decode("utf8", "replace"))):
            try: v = float(r["Total Shares"])
            except Exception: continue
            if r["Day"] < cut: days[r["Day"]] = days.get(r["Day"], 0) + v
        for d, v in days.items():
            if d[:7] in kept: continue
            x = m.setdefault(d[:7], [d[:7], 0, 0]); x[1] += 1; x[2] += round(v)
        time.sleep(0.3)
    rows = sorted(list(kept.values()) + list(m.values()))
    if len(rows) < 100: raise ValueError(f"only {len(rows)} months of shares")
    return {"cols": ["month", "days", "shares"], "rows": rows}

# ---------- checks ----------
def selfcheck():
    assert months_between("2019-11", "2020-02") == ["2019-11", "2019-12", "2020-01", "2020-02"]
    assert num('"1,234,567"') == 1234567 and num("") == 0 and mdy("6/8/2012") == "2012-06-08" and mdy("06/11/2012") == "2012-06-11"
    r = month_rows({"2020-01-02": (10, 2), "2020-01-03": (20, 4), "2020-02-03": (5, 1)})
    assert r == [["2020-01", 2, 30, 6], ["2020-02", 1, 5, 1]], r
    old = {"rows": [["2020-01", 1, 1, 1], ["2020-02", 1, 1, 1], ["2020-03", 1, 1, 1]]}
    global REFRESH; REFRESH = 2
    assert sorted(keep_months(old, "2020-01", "2020-03")) == ["2020-01"]
    # a real OCC month, read and summed: options = equity + index, matching OCC's own month total line
    if "--offline" not in sys.argv:
        b = get(OCC + "daily-volume-statistics?reportDate=20200115&format=csv").decode()
        d = occ_month_days("2020-01")
        tot = re.search(r'Jan Total,"([\d,]+)","([\d,]+)"', b)
        assert tot and sum(v[0] for v in d.values()) == num(tot.group(1)) and sum(v[1] for v in d.values()) == num(tot.group(2)), "OCC month total"
        assert len(d) == 21, len(d)
        j = occ_month_days("2025-01")   # 2025-01-09: market closed (national day of mourning); OCC shows 0 equity and a few index/other
        assert "2025-01-09" not in j and len(j) == 20, len(j)
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    out = {}
    for key, fn in (("annual", build_annual), ("occ", build_occ), ("zdte", build_zdte), ("shares", build_shares)):
        try: out[key] = fn(old.get(key))
        except Exception as e: log(key, "failed, keeping the last numbers:", repr(e)); out[key] = old.get(key)
    # the day lists for the per-day sources: OCC's own trading days
    need = [m for m in months_between(min(CP_START, CB_JSON[:7]), today_ny()[:7])
            if m not in keep_months(old.get("cp"), CP_START, today_ny()[:7]) or m not in keep_months(old.get("cboe"), CB_START, today_ny()[:7])]
    tdays = []
    try:
        for ym in need: tdays += [d for d in occ_month_days(ym) if d < today_ny()]
        tdays.sort()
    except Exception as e: log("OCC day list failed:", repr(e)); tdays = []
    for key, fn in (("cp", build_cp), ("cboe", build_cboe)):
        try:
            if not tdays: raise ValueError("no trading-day list")
            out[key] = fn(old.get(key), tdays)
        except Exception as e: log(key, "failed, keeping the last numbers:", repr(e)); out[key] = old.get(key)
    if not all(out.get(k) for k in ("annual", "occ", "cp", "cboe", "zdte", "shares")): log("a block has no data at all: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB; occ", out["occ"]["asOf"], "cp", out["cp"]["rows"][-1][0], "cboe", out["cboe"]["rows"][-1][0], "shares", out["shares"]["rows"][-1][0])

if __name__ == "__main__": main()
