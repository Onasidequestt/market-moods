#!/usr/bin/env python3
"""Writes data/around-the-clock.json for research/around-the-clock.html.

Two views of when the U.S. stock market moves:

  clock   about the last two years, each trading day cut into five windows (New York time):
            after  4pm to 6pm the evening before, plus weekends and holidays
            asia   6pm to 3am
            europe 3am to 8am
            pre    8am to the 9:30am opening bell
            us     9:30am to the 4pm close
          The whole day and the us window come from SPY (the largest S&P 500 fund), which trades only in U.S. hours
          and has an exact open and close. The three overnight windows before 8am come from E-mini S&P 500 futures,
          which trade almost all night; pre is what is left of SPY's close-to-open move after those three.
          So the five windows of a day always add up to SPY's overnight move (dividend added back) plus its daytime move.
  long    every trading day since SPY began in 1993, cut in two: overnight (close to next open) and daytime (open to close).

All moves are stored as log returns in hundredths of a percent, so they add up across windows and days.
Source: Yahoo Finance's public chart endpoint, the same one the rest of the site reads. No key.

A day's night is not split (it is carried whole, and the day is listed in `skipped`) when a futures price it needs is missing, when the futures
price jumps between one hour and the next, or when the futures' own close-to-close move disagrees with SPY's by more
than CHECK: that is how the four contract roll-overs a year, where the series steps from one contract to the next,
are kept out.

Yahoo only serves about two years of hourly prices, so days already in the file are kept and new ones are added.

usage: fetch.py [--selfcheck]
"""
import json, math, os, statistics, sys, time, urllib.request
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "data", "around-the-clock.json")
ET = ZoneInfo("America/New_York")
URL = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval={iv}&{rng}&events=div"
CHECK = 0.0035          # futures vs SPY, close to close: more than this (or 6% of a very large move) and the day is not used
JUMP = 0.002            # between one hour's close and the next hour's open
WINDOWS = ["after", "asia", "europe", "pre", "us"]
OTHERS = [("QQQ", "Nasdaq-100"), ("DIA", "Dow Jones Industrial Average"), ("IWM", "Russell 2000 (smaller companies)")]
BUCKETS = [(None, -1.0), (-1.0, -0.5), (-0.5, -0.2), (-0.2, 0.2), (0.2, 0.5), (0.5, 1.0), (1.0, None)]

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(sym, iv, rng):
    last = None
    for i in range(4):
        try:
            req = urllib.request.Request(URL.format(sym=sym, iv=iv, rng=rng), headers={"User-Agent": "Mozilla/5.0 market-moods"})
            with urllib.request.urlopen(req, timeout=40) as r: return json.load(r)["chart"]["result"][0]
        except Exception as e:
            last = e; time.sleep(2 + 3 * i)
    raise last

def daily(res):
    """[{d, o, c, div}] oldest first: one row per trading day with a real open and close. div = cash dividend that day."""
    q = res["indicators"]["quote"][0]
    divs = {datetime.fromtimestamp(int(k), ET).date(): v["amount"] for k, v in (res.get("events", {}).get("dividends") or {}).items()}
    rows = []
    for t, o, c in zip(res["timestamp"], q["open"], q["close"]):
        if not o or not c: continue
        d = datetime.fromtimestamp(t, ET).date()
        rows.append({"d": d, "o": o, "c": c, "div": divs.get(d, 0.0)})
    return rows

def halves(rows):
    """[(date, overnight, day)] as log returns. The dividend is added back to the open: the price drops by it overnight."""
    out = []
    for p, x in zip(rows, rows[1:]):
        out.append((x["d"], math.log((x["o"] + x["div"]) / p["c"]), math.log(x["c"] / x["o"])))
    return out

def hourly(res):
    """{unix start: (open, close)} for bars that start exactly on the hour, New York time."""
    q = res["indicators"]["quote"][0]; bars = {}
    for t, o, c in zip(res["timestamp"], q["open"], q["close"]):
        if o and c and t % 3600 == 0: bars[t] = (o, c)
    return bars

def at(d, hour): return int(datetime(d.year, d.month, d.day, hour, tzinfo=ET).timestamp())

def price(bars, t, later=False):
    """The futures price at time t: the open of the hour that starts then. If Yahoo has no such hour (a holiday, an early
    close, a hole in its record), the close of the latest hour that started in the four hours before; for the evening
    reopening only (later=True), else the open of the next hour."""
    if t in bars: return bars[t][0]
    for k in range(1, 5):
        if t - 3600 * k in bars: return bars[t - 3600 * k][1]
    if later and t + 3600 in bars: return bars[t + 3600][0]
    return None

def clock_day(prev, cur, bars):
    """The five windows of one trading day, or a string saying why it cannot be used. prev/cur are SPY daily rows."""
    eve = cur["d"] - timedelta(days=1)
    need = {"close": at(prev["d"], 16), "asia": at(eve, 18), "europe": at(cur["d"], 3), "pre": at(cur["d"], 8), "end": at(cur["d"], 16)}
    px = {}
    for k, t in need.items():
        px[k] = price(bars, t, later=(k == "asia"))
        if px[k] is None: return "no futures price"
    # inside continuous trading one hour ends where the next begins; a jump between them is the series changing contract
    t = need["close"]
    while t < need["end"]:
        if t in bars and t + 3600 in bars and abs(math.log(bars[t + 3600][0] / bars[t][1])) > JUMP: return "futures series jumps"
        t += 3600
    night, day = math.log((cur["o"] + cur["div"]) / prev["c"]), math.log(cur["c"] / cur["o"])
    if abs(math.log(px["end"] / px["close"]) - night - day) > max(CHECK, 0.06 * abs(night + day)): return "futures and SPY disagree"
    after, asia, europe = math.log(px["asia"] / px["close"]), math.log(px["europe"] / px["asia"]), math.log(px["pre"] / px["europe"])
    return [after, asia, europe, night - after - asia - europe, day]

def hour_profile(bars, days):
    """Per hour of the New York clock: how far the futures price moved inside that hour, on average, and which way in total."""
    ok = set()
    for d in days:
        eve = d - timedelta(days=1)
        for hh in range(18, 24): ok.add(at(eve, hh))
        for hh in range(0, 17): ok.add(at(d, hh))
    by = {}
    for t, (o, c) in bars.items():
        if t not in ok: continue
        by.setdefault(datetime.fromtimestamp(t, ET).hour, []).append(math.log(c / o))
    out = []
    for hh in list(range(18, 24)) + list(range(0, 17)):
        v = by.get(hh, [])
        if len(v) < 50: continue
        out.append({"hour": hh, "n": len(v), "size": round(100 * statistics.fmean(abs(x) for x in v), 4), "net": round(100 * sum(v), 2),
                    "up": round(100 * sum(1 for x in v if x > 0) / len(v), 1)})
    return out

def pct(x): return round(100 * (math.exp(x) - 1), 2)
def bp(x): return int(round(x * 10000))

def build_long(rows):
    h = halves(rows)
    months, n, d, last = [], 0.0, 0.0, None
    for dt, on, dy in h:
        key = (dt.year, dt.month)
        if last is not None and key != last: months.append([f"{last[0]}-{last[1]:02d}", bp(n), bp(d)])
        n += on; d += dy; last = key
    months.append([f"{last[0]}-{last[1]:02d}", bp(n), bp(d)])
    years = {}
    for dt, on, dy in h:
        y = years.setdefault(dt.year, [0.0, 0.0, 0]); y[0] += on; y[1] += dy; y[2] += 1
    buckets = []
    for lo, hi in BUCKETS:
        sel = [(on, dy) for _, on, dy in h if (lo is None or 100 * (math.exp(on) - 1) >= lo) and (hi is None or 100 * (math.exp(on) - 1) < hi)]
        days_ = [100 * (math.exp(dy) - 1) for _, dy in sel]
        same = [1 for on, dy in sel if on * dy > 0]
        buckets.append({"lo": lo, "hi": hi, "n": len(sel), "dayUp": round(100 * sum(1 for x in days_ if x > 0) / len(sel), 1),
                        "same": round(100 * len(same) / len(sel), 1), "mean": round(statistics.fmean(days_), 3), "median": round(statistics.median(days_), 3)})
    yrs = (h[-1][0] - h[0][0]).days / 365.25
    return {"symbol": "SPY", "from": h[0][0].isoformat(), "to": h[-1][0].isoformat(), "days": len(h),
            "night": pct(n), "day": pct(d), "both": pct(n + d), "nightYr": round(100 * (math.exp(n / yrs) - 1), 2), "dayYr": round(100 * (math.exp(d / yrs) - 1), 2),
            "nightUp": round(100 * sum(1 for _, on, _ in h if on > 0) / len(h), 1), "dayUp": round(100 * sum(1 for _, _, dy in h if dy > 0) / len(h), 1),
            "months": months, "years": [[y, pct(v[0]), pct(v[1])] for y, v in sorted(years.items()) if v[2] > 120 or y == h[-1][0].year],
            "buckets": buckets}

def build_other(sym, name):
    h = halves(daily(get(sym, "1d", f"period1=0&period2={int(time.time())}")))
    n, d = sum(x[1] for x in h), sum(x[2] for x in h); yrs = (h[-1][0] - h[0][0]).days / 365.25
    return {"symbol": sym, "name": name, "from": h[0][0].isoformat(), "night": pct(n), "day": pct(d),
            "nightYr": round(100 * (math.exp(n / yrs) - 1), 2), "dayYr": round(100 * (math.exp(d / yrs) - 1), 2)}

def build_clock(rows, bars, old):
    """days: [date, after, asia, europe, pre, us, whole]. A day whose night cannot be split (see clock_day) keeps its exact
    U.S. trading day and carries the whole night in the last column, with zeros in the four overnight windows."""
    first = datetime.fromtimestamp(min(bars), ET).date()
    days, skipped, split = {}, [], []
    for x in (old or {}).get("days", []): days[x[0]] = x
    for prev, cur in zip(rows, rows[1:]):
        if prev["d"] < first: continue
        k = cur["d"].isoformat(); w = clock_day(prev, cur, bars)
        if isinstance(w, str):
            if k in days and not days[k][6]: continue          # split on an earlier run, before Yahoo's window moved on
            skipped.append([k, w])
            days[k] = [k, 0, 0, 0, 0, bp(math.log(cur["c"] / cur["o"])), bp(math.log((cur["o"] + cur["div"]) / prev["c"]))]
        else: days[k] = [k] + [bp(v) for v in w] + [0]; split.append(cur["d"])
    lst = [days[k] for k in sorted(days)]
    def rate(pairs):
        pairs = [(a, b) for a, b in pairs if a and b]
        return {"n": len(pairs), "same": round(100 * sum(1 for a, b in pairs if a * b > 0) / len(pairs), 1)} if pairs else None
    follow = {"asiaEurope": rate([(x[2], x[3]) for x in lst if not x[6]]), "nightDay": rate([(x[1] + x[2] + x[3] + x[4] + x[6], x[5]) for x in lst])}
    return {"from": lst[0][0], "to": lst[-1][0], "windows": WINDOWS + ["whole"], "days": lst, "skipped": skipped,
            "hours": hour_profile(bars, split), "follow": follow}

def selfcheck():
    d0, d1 = date(2026, 3, 2), date(2026, 3, 3)
    prev, cur = {"d": d0, "o": 99, "c": 100.0, "div": 0}, {"d": d1, "o": 101.0, "c": 102.0, "div": 0.5}
    bars = {at(d0, 16): (5000, 5000), at(d0, 18): (5010, 5010), at(d1, 3): (5025, 5025), at(d1, 8): (5040, 5040), at(d1, 16): (5125, 5125)}
    w = clock_day(prev, cur, bars)
    assert abs(sum(w) - math.log(101.5 / 100) - math.log(102 / 101)) < 1e-12, w   # five windows = SPY overnight (dividend added back) + SPY daytime
    assert abs(w[4] - math.log(102 / 101)) < 1e-12 and abs(w[0] - math.log(5010 / 5000)) < 1e-12
    assert abs(sum(w[:4]) - math.log(101.5 / 100)) < 1e-12           # the overnight windows = SPY close to open
    bad = dict(bars); bad[at(d1, 16)] = (5200, 5200)
    assert clock_day(prev, cur, bad) == "futures and SPY disagree"   # a contract roll-over looks like this
    gone = dict(bars); del gone[at(d1, 3)]
    assert clock_day(prev, cur, gone) == "no futures price"
    held = dict(gone); held[at(d1, 2)] = (5020, 5025); assert clock_day(prev, cur, held)[1] == w[1]   # a missing hour: the close of the hour before
    flip = dict(bars); flip[at(d1, 4)] = (5025, 5030); flip[at(d1, 5)] = (5070, 5040); assert clock_day(prev, cur, flip) == "futures series jumps"
    h = halves([prev, cur]); assert abs(h[0][1] - math.log(101.5 / 100)) < 1e-12 and abs(h[0][2] - math.log(102 / 101)) < 1e-12
    mon = date(2026, 3, 9); assert datetime.fromtimestamp(at(mon - timedelta(days=1), 18), ET).weekday() == 6   # Monday's Asia window opens Sunday evening
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = None
    try: old = json.load(open(OUT))
    except Exception: pass
    rows = daily(get("SPY", "1d", f"period1=0&period2={int(time.time())}"))
    bars = hourly(get("ES=F", "1h", "range=730d"))
    if len(rows) < 8000 or len(bars) < 5000: log("too little data: not writing"); sys.exit(1)
    # today's row is partial until the close: use it only once the 4pm futures bar exists
    today = datetime.now(ET).date()
    if rows[-1]["d"] == today and at(today, 16) not in bars: rows = rows[:-1]
    out = {"clock": build_clock(rows, bars, (old or {}).get("clock")), "long": build_long(rows), "others": []}
    for sym, name in OTHERS:
        try: out["others"].append(build_other(sym, name)); time.sleep(0.4)
        except Exception as e: log(sym, "failed, left out:", e)
    if len(out["clock"]["days"]) < 200: log("too few usable days: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out["source"] = "Yahoo Finance: SPY daily prices and dividends, E-mini S&P 500 futures hourly prices"
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    c = out["clock"]; log("wrote", OUT, len(c["days"]), "days", c["from"], "to", c["to"], "skipped", len(c["skipped"]))

if __name__ == "__main__": main()
