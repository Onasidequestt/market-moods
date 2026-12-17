#!/usr/bin/env python3
"""Writes data/who-trades.json for research/who-trades.html.

Three blocks, each from a public source that needs no key:

  flow     week by week, where U.S. stock trading (in dollars) took place: on the exchanges, in dark pools, at the
           five firms that fill most individual investors' orders (WHOLESALERS), and at other dealers.
             FINRA OTC Transparency weekly data  api.finra.org  otcMarket/weeklySummary
             Cboe U.S. equities historical market volume (every exchange and reporting facility, daily)
           FINRA publishes large stocks (tier T1) two weeks after the week ends and all others (T2) four weeks after,
           so a week is used once both tiers are out.
  stocks   for the latest T1 week, S&P 500 companies ranked by the share of their trading that went through those
           five firms. Shares handled come from FINRA; each stock's total shares traded from Yahoo Finance.
  futures  CFTC Traders in Financial Futures, weekly, ten markets: net position of each group of traders as a share
           of all open contracts. Same report and arithmetic as the smart-money page.

A block that fails keeps its last published numbers and the reason goes to the log. Weeks already in the file are
kept; only the newest REFRESH weeks are read again (FINRA revises late reports).

usage: fetch.py [--selfcheck]
"""
import csv, io, json, os, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "who-trades.json")
FINRA = "https://api.finra.org/data/group/otcMarket/name/"
CBOE = "https://cdn.cboe.com/resources/us/equities/market-statistics/historical-market-volume/market_history_{y}.csv"
CFTC = "https://publicreporting.cftc.gov/resource/gpe5-46if.json?"
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&period1={a}&period2={b}"
# The firms named as venues on the large retail brokers' SEC Rule 606 order-routing reports.
WHOLESALERS = {"CITADEL SECURITIES LLC": "Citadel Securities", "VIRTU AMERICAS LLC": "Virtu Americas", "G1 EXECUTION SERVICES, LLC": "G1 Execution Services",
               "JANE STREET CAPITAL, LLC": "Jane Street Capital", "TWO SIGMA SECURITIES, LLC": "Two Sigma Securities"}
REFRESH = 6
GAP = 8               # percent
MARKETS = [("sp500", "S&P 500", "Stocks", "13874A"), ("nasdaq", "Nasdaq-100", "Stocks", "209742"), ("russell", "Russell 2000", "Stocks", "239742"),
           ("dow", "Dow Jones", "Stocks", "124603"), ("vix", "VIX (stock market swings)", "Stocks", "1170E1"),
           ("t10", "10-year Treasury", "Bonds", "043602"), ("t2", "2-year Treasury", "Bonds", "042601"),
           ("euro", "Euro", "Currencies", "099741"), ("yen", "Japanese yen", "Currencies", "097741"), ("btc", "Bitcoin", "Crypto", "133741")]
MICRO = [("sp500", "13874U"), ("nasdaq", "209747"), ("btc", "133742")]

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, data=None, headers=None, tries=4, timeout=60):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": "Mozilla/5.0 market-moods"}; h.update(headers or {})
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=timeout) as r: return r.read(), dict(r.headers)
        except Exception as e:
            last = e; time.sleep(2 + 4 * i)
    raise last

# ---------- FINRA ----------
def finra(week, tier, kind, extra=()):
    """Every row of one weekly summary. Empty when FINRA has not published that week and tier yet."""
    rows, off = [], 0
    while True:
        body = {"limit": 5000, "offset": off, "compareFilters": [{"compareType": "EQUAL", "fieldName": k, "fieldValue": v}
                for k, v in (("weekStartDate", week), ("tierIdentifier", tier), ("summaryTypeCode", kind)) + tuple(extra)]}
        b, h = get(FINRA + "weeklySummary", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "Accept": "application/json"})
        part = json.loads(b) if b else []
        rows += part; off += len(part)
        if not part or off >= int(h.get("record-total") or h.get("Record-Total") or 0): return rows
        time.sleep(0.2)

def finra_weeks():
    b, _ = get(FINRA + "weeklyDownloadDetails?limit=5000", headers={"Accept": "application/json"})
    have = {}
    for r in json.loads(b): have.setdefault(r["weekStartDate"], set()).add((r["tierIdentifier"], r["summaryTypeCode"]))
    return have

def week_split(total, trf, ats, otc, whole):
    """Dollar shares of one week's trading, in percent. total/trf from Cboe; ats/otc/whole from FINRA (whole is part of otc)."""
    exch = total - trf
    off = ats + otc                       # FINRA's own count of off-exchange trading; within a few percent of Cboe's
    scale = trf / off if off else 0       # put FINRA's split onto Cboe's total so the four parts add to 100
    p = lambda v: round(100 * v / total, 2)
    return {"exch": p(exch), "dark": p(ats * scale), "whole": p(whole * scale), "other": p((otc - whole) * scale), "gap": round(100 * (off / trf - 1), 1) if trf else None}

def cboe_days(years):
    """{date: (total notional, TRF notional)}"""
    days = {}
    for y in years:
        try: b, _ = get(CBOE.format(y=y))
        except Exception as e: log("cboe", y, e); continue
        for r in csv.DictReader(io.StringIO(b.decode("utf8", "replace"))):
            try: v = float(r["Total Notional"])
            except Exception: continue
            t = days.setdefault(r["Day"], [0.0, 0.0]); t[0] += v
            if "TRF" in r["Market Participant"] or "ADF" in r["Market Participant"]: t[1] += v
    return days

def build_flow(old):
    have = finra_weeks()
    both = sorted(w for w, s in have.items() if {("T1", "OTC_W_FIRM"), ("T2", "OTC_W_FIRM"), ("T1", "ATS_W_FIRM"), ("T2", "ATS_W_FIRM")} <= s)
    if not both: raise ValueError("FINRA lists no complete week")
    kept = {w["week"]: w for w in (old or {}).get("weeks", [])}
    redo = set(both[-REFRESH:])
    days = cboe_days(sorted({int(w[:4]) for w in both} | {int(both[-1][:4])}))
    weeks, firms = [], None
    for w in both:
        if w in kept and w not in redo: weeks.append(kept[w]); continue
        d0 = date.fromisoformat(w); span = [(d0 + timedelta(days=i)).isoformat() for i in range(5)]
        total = sum(days[d][0] for d in span if d in days); trf = sum(days[d][1] for d in span if d in days)
        if not total: log("no Cboe volume for week", w); continue
        ats = otc = whole = 0.0; by = {}
        for tier in ("T1", "T2"):
            ats += sum(r["totalNotionalSum"] or 0 for r in finra(w, tier, "ATS_W_FIRM"))
            for r in finra(w, tier, "OTC_W_FIRM"):
                v = r["totalNotionalSum"] or 0; otc += v
                nm = WHOLESALERS.get((r["marketParticipantName"] or "").strip().upper())
                if nm: whole += v; by[nm] = by.get(nm, 0) + v
            time.sleep(0.15)
        x = week_split(total, trf, ats, otc, whole); x["week"] = w; x["total"] = round(total / 1e9, 1)
        x["firms"] = {k: round(100 * v / total * (trf / (ats + otc)), 2) for k, v in by.items()}
        weeks.append(x); log("flow", w, x["exch"], x["dark"], x["whole"], x["other"], "gap", x["gap"])
    # a week where FINRA's off-exchange total is far from Cboe's is a week one of them has not finished: left out
    weeks = [w for w in weeks if w["gap"] is not None and abs(w["gap"]) <= GAP]
    if len(weeks) < 20: raise ValueError("too few weeks")
    return {"weeks": weeks, "firms": list(WHOLESALERS.values())}

def build_stocks(old):
    have = finra_weeks()
    t1 = sorted(w for w, s in have.items() if ("T1", "OTC_W_SMBL_FIRM") in s)
    week = t1[-1]
    if old and old.get("week") == week and old.get("rows"): return old
    names = {c["s"]: c for c in json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]}
    handled = {}
    for r in finra(week, "T1", "OTC_W_SMBL_FIRM"):
        if (r["marketParticipantName"] or "").strip().upper() in WHOLESALERS:
            s = (r["issueSymbolIdentifier"] or "").replace(" ", "").replace("/", "-").replace(".", "-")
            handled[s] = handled.get(s, 0) + (r["totalWeeklyShareQuantity"] or 0)
    d0 = date.fromisoformat(week); a = int(datetime(d0.year, d0.month, d0.day, tzinfo=timezone.utc).timestamp()); b = a + 5 * 86400
    rows, miss, failed = [], 0, 0
    for i, (s, c) in enumerate(names.items()):
        if s not in handled: miss += 1; continue
        if failed > 60: raise ValueError("Yahoo is not answering: stopped after 60 failed stocks")
        if i % 100 == 0: log("stocks", i, "of", len(names), "failed", failed)
        try:   # a short wait and one try: a stock Yahoo does not answer for is left out, not waited on
            res = json.loads(get(YAHOO.format(sym=s, a=a, b=b), tries=1, timeout=8)[0])["chart"]["result"][0]
            vol = sum(v for v in res["indicators"]["quote"][0]["volume"] if v)
        except Exception: miss += 1; failed += 1; time.sleep(1); continue
        if vol <= 0: miss += 1; continue
        pct = 100 * handled[s] / vol
        if 0 < pct < 80: rows.append({"s": s, "n": c["n"], "sec": c.get("sec"), "pct": round(pct, 1), "sh": round(handled[s]), "vol": round(vol)})
        time.sleep(0.25)
    if len(rows) < 300: raise ValueError(f"only {len(rows)} stocks matched")
    rows.sort(key=lambda r: -r["pct"])
    tot_h, tot_v = sum(r["sh"] for r in rows), sum(r["vol"] for r in rows)
    return {"week": week, "rows": rows, "missing": miss, "all": round(100 * tot_h / tot_v, 1)}

# ---------- CFTC ----------
SEL = ("report_date_as_yyyy_mm_dd,open_interest_all,lev_money_positions_long,lev_money_positions_short,asset_mgr_positions_long,asset_mgr_positions_short,"
       "dealer_positions_long_all,dealer_positions_short_all,nonrept_positions_long_all,nonrept_positions_short_all")

def cftc_rows(code, n=157):
    q = urllib.parse.urlencode({"$limit": n, "$order": "report_date_as_yyyy_mm_dd DESC", "cftc_contract_market_code": code, "$select": SEL})
    return list(reversed(json.loads(get(CFTC + q)[0])))

def net(x, a, b): return round(100 * (float(x[a]) - float(x[b])) / float(x["open_interest_all"]), 1)
def small_share(x): return round(100 * (float(x["nonrept_positions_long_all"]) + float(x["nonrept_positions_short_all"])) / (2 * float(x["open_interest_all"])), 1)

def build_futures(old):
    out = []
    for mid, name, group, code in MARKETS:
        d = cftc_rows(code)
        if len(d) < 60: raise ValueError(f"{name}: only {len(d)} weeks")
        wk = [[x["report_date_as_yyyy_mm_dd"][:10], net(x, "lev_money_positions_long", "lev_money_positions_short"), net(x, "asset_mgr_positions_long", "asset_mgr_positions_short"),
               net(x, "dealer_positions_long_all", "dealer_positions_short_all"), net(x, "nonrept_positions_long_all", "nonrept_positions_short_all")] for x in d]
        out.append({"id": mid, "name": name, "group": group, "weeks": wk, "smallShare": small_share(d[-1])})
        time.sleep(0.2)
    for mid, code in MICRO:
        try:
            d = cftc_rows(code, 1)
            next(m for m in out if m["id"] == mid)["microSmallShare"] = small_share(d[-1])
        except Exception as e: log("micro", mid, e)
    dates = {m["weeks"][-1][0] for m in out}
    if len(dates) != 1: raise ValueError(f"markets end on different weeks: {dates}")
    return {"asOf": dates.pop(), "cols": ["date", "hedge", "managers", "dealers", "small"], "markets": out}

def selfcheck():
    x = week_split(1000.0, 480.0, 120.0, 360.0, 200.0)
    assert x == {"exch": 52.0, "dark": 12.0, "whole": 20.0, "other": 16.0, "gap": 0.0}, x
    y = week_split(1000.0, 500.0, 100.0, 300.0, 200.0)   # FINRA counted 400 of Cboe's 500: its split is scaled up to fit
    assert abs(y["exch"] + y["dark"] + y["whole"] + y["other"] - 100) < 0.02 and y["gap"] == -20.0, y
    r = {"open_interest_all": "200", "lev_money_positions_long": "10", "lev_money_positions_short": "50", "nonrept_positions_long_all": "30", "nonrept_positions_short_all": "10"}
    assert net(r, "lev_money_positions_long", "lev_money_positions_short") == -20.0 and small_share(r) == 10.0
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    out = {}
    for key, fn in (("futures", build_futures), ("flow", build_flow), ("stocks", build_stocks)):
        try: out[key] = fn(old.get(key))
        except Exception as e:
            log(key, "failed, keeping the last numbers:", repr(e)); out[key] = old.get(key)
    if not all(out.get(k) for k in ("futures", "flow", "stocks")): log("a block has no data at all: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, "futures", out["futures"]["asOf"], "flow", out["flow"]["weeks"][-1]["week"], "stocks", out["stocks"]["week"], len(out["stocks"]["rows"]))

if __name__ == "__main__": main()
