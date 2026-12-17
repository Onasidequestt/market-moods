#!/usr/bin/env python3
"""Writes data/days-that-matter.json for research/days-that-matter.html.

How the U.S. stock market moved on the days of three scheduled announcements, against ordinary days:
  fed    the Federal Reserve's interest-rate decision (last day of each scheduled FOMC meeting)
  jobs   the Bureau of Labor Statistics' monthly Employment Situation report (8:30am New York time)
  cpi    the BLS's monthly Consumer Price Index report (8:30am)

Sources (all public, no key):
  Event dates, past
    https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm            FOMC meetings, the last five years and next year
    https://www.federalreserve.gov/monetarypolicy/fomchistorical{YYYY}.htm      FOMC meetings, earlier years (1994 on)
      A scheduled meeting's decision day is its last day. Its date comes from the statement link where there is one
      (from 1999 on there always is), else from the meeting heading. Conference calls and "(unscheduled)" meetings
      that issued a statement are kept apart as "fedx": they were not known in advance.
    https://www.bls.gov/bls/news-release/empsit.htm   every Employment Situation release since 1994; the release date
    https://www.bls.gov/bls/news-release/cpi.htm      is in each release's file name (empsit_MMDDYYYY.htm, older _MMDDYY.txt)
      These are the dates the reports actually came out, so releases moved by government shutdowns (1995-96, 2013,
      2025) are on their real days. Reports that were never published are simply absent.
  Event dates, coming
    https://www.bls.gov/schedule/news_release/empsit.htm and .../cpi.htm      BLS's published schedule
    the FOMC calendar page above (meetings without a statement yet)
  Prices: Yahoo Finance's public chart endpoint (as research/around-the-clock.html):
    S&P 500 index (^GSPC) daily closes: every daily move. SPY daily open/close: only the before-the-bell / trading-day split; E-mini S&P 500 futures (ES=F) hourly bars, about the last two years.

If a calendar page cannot be read, the dates already in the JSON are kept (and, failing that, the hand-checkable
research-src/days-that-matter/fallback.csv). If prices cannot be read, nothing is written.
Moves are log returns internally; the page shows them as ordinary percents.

usage: fetch.py [--selfcheck] [--verify]   (--verify checks a sample of 30 dates against the release documents themselves)
"""
import bisect, json, math, os, re, random, statistics, sys, time, urllib.request
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "data", "days-that-matter.json")
FALLBACK = os.path.join(HERE, "fallback.csv")
CACHE = os.path.expanduser("~/marketmoods-days-that-matter/cache")
ET = ZoneInfo("America/New_York")
UA = "market-moods research page (event calendar fetch)"   # BLS refused some wordings; this one it accepts
FED = "https://www.federalreserve.gov"
BLS = "https://www.bls.gov"
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval={iv}&{rng}&events=div"
TYPES = ["fed", "jobs", "cpi"]
JUMP = 0.002            # futures: a gap this big between one hour's close and the next hour's open is a contract roll
MONTHS = {m: i + 1 for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"])}

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, max_age=None, timeout=30, ua=UA):
    """Text of url. Cached on disk when the cache folder exists (it does not on GitHub Actions). max_age in hours, None = forever."""
    f = os.path.join(CACHE, re.sub(r"[^A-Za-z0-9.]+", "_", url.split("://", 1)[1]))[:250]
    if os.path.isdir(CACHE) and os.path.exists(f) and (max_age is None or time.time() - os.path.getmtime(f) < max_age * 3600):
        return open(f, encoding="utf-8", errors="replace").read()
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "*/*", "Accept-Language": "en-US"})
    with urllib.request.urlopen(req, timeout=timeout) as r: t = r.read().decode("utf-8", "replace")
    if os.path.isdir(CACHE): open(f, "w", encoding="utf-8").write(t)
    time.sleep(1.0)       # gentle
    return t

# ---------------------------------------------------------------- event dates
def mdy(s):
    """empsit_01062026 -> 2026-01-06; empsit_010695 -> 1995-01-06."""
    m, d, y = int(s[:2]), int(s[2:4]), int(s[4:])
    if len(s) == 6: y += 1900 if y > 50 else 2000
    return date(y, m, d)

def parse_bls_archive(html):
    """[(release date, reference month 'YYYY-MM', path of the release)] from a BLS archive list page."""
    out = []
    for rest, ref in re.findall(r"<li>(\s*(?:<a [^>]*>)?\s*([A-Z][a-z]+ \d{4}) (?:Employment Situation|Consumer Price Index).*?)</li>", html, re.S):
        m = re.search(r"/news\.release/(?:archives|history)/[a-z]+_(\d{6}|\d{8})\.(?:htm|txt|pdf)", rest)
        mh = re.search(r"/news\.release/(?:archives|history)/[a-z]+_\d+\.(?:htm|txt)", rest)
        if not m: continue                      # "not published" (2025 shutdown)
        mo, yr = ref.split()
        out.append((mdy(m.group(1)), f"{yr}-{MONTHS[mo.lower()]:02d}", (mh or m).group(0)))
    return sorted(set(out))

DATE_RE = r"(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s*(\d{4})"

def dateline(text):
    """(date, time) printed in a BLS release. A corrected re-issue names the original ("Replaces USDL 02-669, issued
    December 6, 2002"): then the original date is the release date. Otherwise the first full date within 400 characters
    after the embargo or "For release" line. (None, None) if there is no such line."""
    t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text))
    rp = re.search(r"Replaces [^)]{0,80}?issued " + DATE_RE, t[:3000])
    low = t.lower(); i = min([x for x in (low.find("embargo"), low.find("for release")) if x >= 0] or [-1])
    tm = re.search(r"(\d{1,2}:\d\d) ?([ap])\.?m", t[i:i + 300], re.I) if i >= 0 else None
    tm = f"{tm.group(1)} {tm.group(2).lower()}m" if tm else None
    if rp: return date(int(rp.group(3)), MONTHS[rp.group(1).lower()], int(rp.group(2))), tm
    if i < 0: return None, None
    m = re.search(DATE_RE, t[i:i + 400])
    return (date(int(m.group(3)), MONTHS[m.group(1).lower()], int(m.group(2))), tm) if m else (None, tm)

def resolve_datelines(k, got, old):
    """[[iso, ref, path, how, file date]]: the date printed in each release wins over the date in its file name, because
    some old files were re-issued later under a new name. Releases already resolved on an earlier run are not refetched."""
    prev = {x[2]: x for x in ((old or {}).get("events", {}).get(k) or []) if len(x) >= 5 and x[3] == "dateline"}
    out = []
    for d, ref, path in got:
        if path in prev: out.append(prev[path]); continue
        dl, tm = None, None
        if not path.endswith(".pdf"):
            try: dl, tm = dateline(get(BLS + path, None))
            except Exception as e: log("BLS release unreadable, using its file-name date:", path, e)
        # a dateline far from the file date is a misread, not a re-issue (re-issues seen so far are within a few weeks)
        if dl and abs((dl - d).days) <= 45: out.append([dl.isoformat(), ref, path, "dateline", d.isoformat(), tm or ""])
        else: out.append([d.isoformat(), ref, path, "file", d.isoformat(), tm or ""])
    return out

def parse_bls_schedule(html):
    """[(release date, time)] from a BLS schedule page."""
    t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html))
    out = []
    for mo, d, y, hh in re.findall(r"\b([A-Z][a-z]{2})\.? (\d{1,2}), (\d{4}) (\d\d:\d\d [AP]M)", t):
        k = [k for k in MONTHS if k.startswith(mo.lower())]
        if k: out.append((date(int(y), MONTHS[k[0]], int(d)), hh))
    return sorted(set(out))

def heading_day(head, year):
    """'June 30-July 1 Meeting - 1998' -> 1998-07-01 (the last day). None if no date."""
    m = re.match(r"([A-Z][a-z]+)(?:/([A-Z][a-z]+))?\s+(\d{1,2})(?:\s*-\s*(?:([A-Z][a-z]+)\s+)?(\d{1,2}))?", head.strip())
    if not m: return None
    mon = (m.group(4) or m.group(2) or m.group(1)).lower(); day = int(m.group(5) or m.group(3))
    return date(year, MONTHS[[k for k in MONTHS if k.startswith(mon[:3])][0]], day)

def parse_fomc_historical(html, year):
    """[(day, kind, statement path)] kind: 'fed' scheduled decision day, 'fedx' unscheduled move with a statement."""
    out = []
    parts = re.split(r"<h5[^>]*>([^<]+)</h5>", html)
    for i in range(1, len(parts), 2):
        head, body = parts[i], parts[i + 1]
        st = re.search(r'href="([^"]*?(\d{8})[^"]*)"\s*>\s*(?:Statement|Press Release)', body)
        low = head.lower()
        if "cancelled" in low or "notation" in low: continue
        if "meeting" in low and "unscheduled" not in low:
            # the decision day is the meeting's last day. The statement link agrees on every page but one (June 2007 links
            # a June 18 file for a June 28 decision), so the heading wins and a disagreeing link is dropped.
            d = heading_day(head, year)
            sd = date(int(st.group(2)[:4]), int(st.group(2)[4:6]), int(st.group(2)[6:])) if st else None
            if d: out.append((d, "fed", st.group(1) if st and sd == d else ""))
        elif st:
            d = date(int(st.group(2)[:4]), int(st.group(2)[4:6]), int(st.group(2)[6:]))
            out.append((d, "fedx", st.group(1)))
    return out

def parse_fomc_current(html):
    """[(day, kind, statement path)] from fomccalendars.htm; meetings with no statement yet are the coming ones."""
    out = []
    parts = re.split(r">(\d{4}) FOMC Meetings<", html)
    for i in range(1, len(parts), 2):
        y = int(parts[i])
        for mon, dd, rest in re.findall(r'fomc-meeting__month[^>]*><strong>([^<]+)</strong></div>\s*<div class="fomc-meeting__date[^>]*>([^<]+)</div>(.*?)(?=fomc-meeting__month|$)', parts[i + 1], re.S):
            low = (dd + rest[:400]).lower()
            if "notation" in dd.lower() or "cancelled" in low: continue
            st = re.search(r'href="(/newsevents/pressreleases/monetary(\d{8})a\.htm)"', rest)
            m = re.match(r"\s*(\d{1,2})(?:-(\d{1,2}))?", dd)
            if not m: continue
            last_mon = mon.split("/")[-1].strip().lower()
            last_mon = [k for k in MONTHS if k.startswith(last_mon[:3])][0]
            d = date(y, MONTHS[last_mon], int(m.group(2) or m.group(1)))
            if st: d = date(int(st.group(2)[:4]), int(st.group(2)[4:6]), int(st.group(2)[6:]))
            kind = "fedx" if "unscheduled" in low else "fed"
            out.append((d, kind, st.group(1) if st else ""))
    return out

def fetch_events(old):
    """{'fed': [[iso, path]], 'fedx': [[iso, path]], 'jobs': [[iso, ref]], 'cpi': [[iso, ref]]}, next, sources."""
    ev, src, nxt = {}, {}, []
    today = datetime.now(ET).date()
    # Fed
    try:
        rows = []
        cur = get(FED + "/monetarypolicy/fomccalendars.htm", 12)
        have = set(int(y) for y in re.findall(r">(\d{4}) FOMC Meetings<", cur))
        for y in range(1994, min(have)):
            rows += parse_fomc_historical(get(f"{FED}/monetarypolicy/fomchistorical{y}.htm", None if y < today.year - 6 else 24 * 7), y)
        rows += parse_fomc_current(cur)
        past = [r for r in rows if r[0] <= today]
        # a meeting listed twice on consecutive days (September 15 and 16, 2003): keep the day with the statement
        fd = sorted(r[0] for r in past if r[1] == "fed" and r[2])
        past = [r for r in past if r[2] or r[1] != "fed" or not any(0 < (x - r[0]).days <= 3 for x in fd)]
        if len([r for r in past if r[1] == "fed"]) < 200: raise ValueError("too few FOMC meetings: %d" % len(past))
        for k in ("fed", "fedx"): ev[k] = sorted({(r[0].isoformat(), r[2]) for r in past if r[1] == k})
        ev["fed"] = [list(x) for x in ev["fed"]]; ev["fedx"] = [list(x) for x in ev["fedx"]]
        src["fed"] = "live"
        nxt += [(r[0], "fed", "2:00 pm") for r in rows if r[1] == "fed" and r[0] > today and not r[2]]
    except Exception as e:
        log("FOMC calendar failed, keeping last dates:", e)
    for k, page in (("jobs", "empsit"), ("cpi", "cpi")):
        try:
            got = parse_bls_archive(get(f"{BLS}/bls/news-release/{page}.htm", 12))
            if len(got) < 300: raise ValueError("too few releases: %d" % len(got))
            ev[k] = resolve_datelines(k, got, old); src[k] = "live"
        except Exception as e:
            log("BLS", page, "archive failed, keeping last dates:", e)
        try:
            nxt += [(d, k, hh.lower().replace(" am", " am").lstrip("0").replace(":30 am", ":30 am")) for d, hh in parse_bls_schedule(get(f"{BLS}/schedule/news_release/{page}.htm", 12)) if d > today]
        except Exception as e:
            log("BLS", page, "schedule failed:", e)
    fb = None
    for k in ["fed", "fedx", "jobs", "cpi"]:
        if k in ev: continue
        if old and old.get("events", {}).get(k):
            ev[k] = old["events"][k]; src[k] = "kept from the last run"; continue
        if fb is None:
            fb = {}
            for line in open(FALLBACK):
                if line.startswith("#") or not line.strip() or line.startswith("date,"): continue
                c = (line.rstrip("\n").split(",") + ["", "", "", "", ""])
                fb.setdefault(c[1], []).append([c[0], c[2]] + (c[3:6] if c[1] in ("jobs", "cpi") else []))
        ev[k] = fb.get(k, []); src[k] = "fallback.csv"
    if old and not nxt: nxt_out = old.get("next", [])
    else: nxt_out = [{"d": d.isoformat(), "type": t, "time": hh.replace("08:30 AM", "8:30 am")} for d, t, hh in sorted(set(nxt))][:30]
    return ev, src, nxt_out

def write_fallback(ev):
    with open(FALLBACK, "w") as f:
        f.write("# Fallback copy of the event dates, used only if the official pages and data/days-that-matter.json both fail.\n")
        f.write("# fed/fedx: federalreserve.gov FOMC calendars (statement path). jobs/cpi: bls.gov archived news releases (reference month, path of the release, how the date was found: dateline = printed in the release, file = from its file name; the file-name date).\n")
        f.write("date,type,detail,path,how,file_date\n")
        for k in ["fed", "fedx", "jobs", "cpi"]:
            for x in ev[k]: f.write(",".join([x[0], k] + x[1:]) + "\n")

# ---------------------------------------------------------------- prices
def yahoo(sym, iv, rng):
    url = YAHOO.format(sym=sym, iv=iv, rng=rng)
    return json.loads(get(url, 6, timeout=8, ua="Mozilla/5.0 market-moods"))["chart"]["result"][0]

def daily(res):
    q = res["indicators"]["quote"][0]
    divs = {datetime.fromtimestamp(int(k), ET).date(): v["amount"] for k, v in (res.get("events", {}).get("dividends") or {}).items()}
    rows = []
    for t, o, c, hi, lo in zip(res["timestamp"], q["open"], q["close"], q["high"], q["low"]):
        if not o or not c: continue
        rows.append({"d": datetime.fromtimestamp(t, ET).date(), "o": o, "c": c, "h": hi, "l": lo, "div": divs.get(datetime.fromtimestamp(t, ET).date(), 0.0)})
    return rows

def moves(rows):
    """[(date, close-to-close, overnight, daytime)] as log returns; the dividend is added back to the open.
    Yahoo's record has some days whose open is simply a copy of the close although the day's range was wide (December 16,
    2008 is one). On those days the split into overnight and daytime is unknown: both are None, the whole day is kept."""
    out = []
    for p, x in zip(rows, rows[1:]):
        bad = abs(x["o"] - x["c"]) < 1e-9 and x.get("h") and x.get("l") and (x["h"] - x["l"]) / x["c"] > 0.005
        on, dy = (None, None) if bad else (math.log((x["o"] + x["div"]) / p["c"]), math.log(x["c"] / x["o"]))
        out.append((x["d"], math.log((x["c"] + x["div"]) / p["c"]), on, dy))
    return out

def hourly(res):
    q = res["indicators"]["quote"][0]; bars = {}
    for t, o, c in zip(res["timestamp"], q["open"], q["close"]):
        if o and c and t % 3600 == 0: bars[t] = (o, c)
    return bars

def at(d, hour): return int(datetime(d.year, d.month, d.day, hour, tzinfo=ET).timestamp())
HOURS = list(range(18, 24)) + list(range(0, 17))      # 6pm the evening before to the 5pm futures close

def hour_row(d, bars):
    """The 23 hourly moves of trading day d, in thousandths of a percent (log), None where missing or at a contract roll."""
    out, prev = [], None
    for hh in HOURS:
        t = at(d - timedelta(days=1), hh) if hh >= 18 else at(d, hh)
        b = bars.get(t)
        if b and prev and abs(math.log(b[0] / prev[1])) > JUMP: b = None
        out.append(None if not b else int(round(1e5 * math.log(b[1] / b[0]))))
        prev = bars.get(t)
    return out

# ---------------------------------------------------------------- statistics
def has(tags, k):
    """Exact token test on a '+'-joined tag string: 'fedx' is not 'fed'."""
    return k in tags.split("+") if tags else False

def pc(x): return 100 * (math.exp(x) - 1)
def r(x, n=3): return None if x is None else round(x, n)

def summ(vals):
    """mean and standard error of a list of numbers."""
    n = len(vals)
    if n < 2: return {"n": n, "m": r(vals[0]) if n else None, "se": None}
    return {"n": n, "m": r(statistics.fmean(vals)), "se": r(statistics.stdev(vals) / math.sqrt(n))}

def differs(a, b):
    """True when two means are at least two standard errors apart (a rough test; daily moves are not normal)."""
    if not a["se"] or not b["se"]: return False
    return abs(a["m"] - b["m"]) >= 2 * math.sqrt(a["se"] ** 2 + b["se"] ** 2)

def periods(first_year, last_year):
    out, y = [], first_year
    while y <= last_year:
        e = y + 9 if y + 13 <= last_year else last_year      # the last period absorbs a tail under five years
        out.append((y, e)); y = e + 1
    return out

def assign(mv, ev):
    """{date: set(types)} on trading days. A release on a day the market was shut counts on the next trading day."""
    days = [m[0] for m in mv]; tags, shifted = {}, []
    for k in ["fed", "fedx", "jobs", "cpi"]:
        for x in ev[k]:
            iso = x[0]
            d = date.fromisoformat(iso)
            if d < days[0] or d > days[-1]: continue
            t = days[bisect.bisect_left(days, d)] if d <= days[-1] else d
            if t != d: shifted.append([iso, k, t.isoformat()])
            tags.setdefault(t, set()).add(k)
    return tags, shifted

def combine(rows, idx):
    """[(date, index close-to-close, SPY overnight, SPY daytime)]: every daily move is the S&P 500 index's own close-to-close
    change; only the split into before the bell and the trading day comes from SPY, the fund, because the index has no
    trustworthy opening price in Yahoo's record. Days missing from the index are left out."""
    spy = {m[0]: m for m in moves(rows)}
    return [(d, math.log(c1 / c0), spy[d][2] if d in spy else None, spy[d][3] if d in spy else None) for d, (c0, c1) in sorted(idx.items())]

def build(rows, bars, ev, old, idx):
    # the record starts with the first month all three calendars cover (the BLS archives begin with releases of February 1994)
    first = max(min(date.fromisoformat(x[0]) for x in ev[k]) for k in TYPES).replace(day=1)
    mv = [m for m in combine(rows, idx) if m[0] >= first]
    tags, shifted = assign(mv, ev)
    today = mv[-1][0]
    P = periods(1994, today.year)
    groups = {k: [m for m in mv if k in tags.get(m[0], ())] for k in TYPES}
    groups["any"] = [m for m in mv if tags.get(m[0], set()) & set(TYPES)]
    groups["ord"] = [m for m in mv if not tags.get(m[0])]
    stats = {}
    for k, g in groups.items():
        row = []
        for a, b in [(1994, today.year)] + P:
            sel = [m for m in g if a <= m[0].year <= b]
            row.append({"from": a, "to": b,
                        "size": summ([abs(pc(m[1])) for m in sel]), "on": summ([abs(pc(m[2])) for m in sel if m[2] is not None]), "dy": summ([abs(pc(m[3])) for m in sel if m[3] is not None]),
                        "net": summ([pc(m[1]) for m in sel]), "up": r(100 * sum(1 for m in sel if m[1] > 0) / len(sel), 1) if sel else None,
                        "big": r(100 * sum(1 for m in sel if abs(pc(m[1])) >= 1) / len(sel), 1) if sel else None})
        stats[k] = row
    for k in TYPES + ["any"]:
        for i, p in enumerate(stats[k]):
            o = stats["ord"][i]
            p["sizeDiff"] = differs(p["size"], o["size"]); p["onDiff"] = differs(p["on"], o["on"]); p["dyDiff"] = differs(p["dy"], o["dy"]); p["netDiff"] = differs(p["net"], o["net"])
    # every event day, for the dot charts and the record list: [date, types, cc, overnight, daytime] (hundredths of a percent)
    dots = [[m[0].isoformat(), "+".join(sorted(tags[m[0]])), round(100 * pc(m[1])), None if m[2] is None else round(100 * pc(m[2])), None if m[3] is None else round(100 * pc(m[3]))]
            for m in mv if tags.get(m[0])]
    # ordinary-day spread per period: percentiles of the absolute move
    spread = []
    for a, b in [(1994, today.year)] + P:
        v = sorted(abs(pc(m[1])) for m in groups["ord"] if a <= m[0].year <= b)
        q = lambda f: r(v[min(len(v) - 1, int(f * len(v)))], 3)
        spread.append({"from": a, "to": b, "n": len(v), "p10": q(.1), "p25": q(.25), "p50": q(.5), "p75": q(.75), "p90": q(.9), "p99": q(.99)})
    # each year: how much of the up-and-down movement and of the net change fell on event days
    years = []
    for y in sorted({m[0].year for m in mv}):
        sel = [m for m in mv if m[0].year == y]
        ev_ = [m for m in sel if tags.get(m[0], set()) & set(TYPES)]
        tot, evt = sum(abs(m[1]) for m in sel), sum(abs(m[1]) for m in ev_)
        years.append({"y": y, "days": len(sel), "ev": len(ev_), "move": r(100 * evt / tot, 1), "net": r(pc(sum(m[1] for m in sel)), 2),
                      "netEv": r(pc(sum(m[1] for m in ev_)), 2), "netRest": r(pc(sum(m[1] for m in sel) - sum(m[1] for m in ev_)), 2),
                      "part": y == today.year})
    # overlaps: days carrying more than one scheduled event
    combos = {}
    for d, t in tags.items():
        t = t & set(TYPES)
        if len(t) > 1: combos.setdefault("+".join(x for x in TYPES if x in t), []).append(d.isoformat())
    overlaps = [{"types": k, "n": len(v), "last": max(v)} for k, v in sorted(combos.items())]
    # biggest moves on event days
    top = sorted([m for m in mv if tags.get(m[0], set()) & set(TYPES)], key=lambda m: -abs(m[1]))[:20]
    links = {k: {x[0]: x[1] for x in ev[k]} for k in ev}
    paths = {k: {x[0]: (x[1] if k in ("fed", "fedx") else x[2]) for x in ev[k]} for k in ev}
    def doc(k, iso):
        x = paths[k].get(iso)
        if not x: return None
        return (FED if k in ("fed", "fedx") else BLS) + x
    back = {}
    for iso, k, t in shifted: back.setdefault((t, k), iso)
    toplist = []
    for m in top:
        items = []
        for k in TYPES:
            if k in tags[m[0]]:
                rel = back.get((m[0].isoformat(), k), m[0].isoformat())
                items.append({"type": k, "released": rel, "ref": links[k].get(rel) if k != "fed" else None, "url": doc(k, rel)})
        toplist.append({"d": m[0].isoformat(), "cc": r(pc(m[1]), 2), "on": None if m[2] is None else r(pc(m[2]), 2), "dy": None if m[3] is None else r(pc(m[3]), 2), "events": items})
    # pre-announcement drift: the published finding (Lucca and Moench) covers 1994-2011 and is measured to 2pm. Daily data can
    # only show the signed close-to-close move on Fed days, so split at the same year and compare with ordinary days.
    drift = []
    for a_, b_ in ((1994, 2011), (2012, today.year)):
        f_ = summ([pc(m[1]) for m in groups["fed"] if a_ <= m[0].year <= b_]); o_ = summ([pc(m[1]) for m in groups["ord"] if a_ <= m[0].year <= b_])
        drift.append({"from": a_, "to": b_, "fed": f_, "ord": o_, "diff": differs(f_, o_)})
    allabs = sum(abs(m[1]) for m in mv); evabs = sum(abs(m[1]) for m in groups["any"])
    share = {"days": r(100 * len(groups["any"]) / len(mv), 1), "move": r(100 * evabs / allabs, 1)}
    # hourly record: keep days already in the file, add new ones
    hold = {x[0]: x for x in (old or {}).get("hourly", {}).get("days", [])}
    if bars:
        first = datetime.fromtimestamp(min(bars), ET).date() + timedelta(days=1)
        for m in mv:
            if m[0] < first: continue
            hr = hour_row(m[0], bars)
            if sum(1 for v in hr if v is None) > 4: continue
            hold[m[0].isoformat()] = [m[0].isoformat(), "+".join(sorted(tags.get(m[0], set()))), hr]
    for k in list(hold):        # retag old days in case a date was added later
        hold[k][1] = "+".join(sorted(tags.get(date.fromisoformat(k), set())))
    hdays = [hold[k] for k in sorted(hold)]
    prof = {}
    for g in TYPES + ["ord"]:
        sel = [x for x in hdays if (g == "ord" and not x[1]) or (g != "ord" and has(x[1], g))]
        rows_ = []
        for i, hh in enumerate(HOURS):
            v = [abs(pc(x[2][i] / 1e5)) for x in sel if x[2][i] is not None]
            s = summ(v); rows_.append({"hour": hh, **s})
        prof[g] = {"days": len(sel), "hours": rows_}
    # Fed days, hourly: from 6pm the evening before to 2pm, then the 2pm hour, then 3pm to 4pm
    def span(x, a, b):
        v = x[2][HOURS.index(a):HOURS.index(b)]
        return None if any(u is None for u in v) else pc(sum(v) / 1e5)
    fedh = {"pre": [], "ann": [], "after": [], "ordPre": []}
    for x in hdays:
        if has(x[1], "fed"):
            for k, a, b in (("pre", 18, 14), ("ann", 14, 15), ("after", 15, 16)):
                v = span(x, a, b)
                if v is not None: fedh[k].append(v)
        elif not x[1]:
            v = span(x, 18, 14)
            if v is not None: fedh["ordPre"].append(v)
    fed_hourly = {k: summ(v) for k, v in fedh.items()}
    fed_hourly["absPre"] = summ([abs(v) for v in fedh["pre"]]); fed_hourly["absAnn"] = summ([abs(v) for v in fedh["ann"]])
    counts = {k: sum(1 for d in tags if k in tags[d]) for k in ["fed", "fedx", "jobs", "cpi"]}
    nosplit = [m[0].isoformat() for m in mv if m[2] is None]
    return {"noSplit": nosplit, "from": mv[0][0].isoformat(), "to": today.isoformat(), "days": len(mv), "counts": counts, "anyDays": len(groups["any"]), "ordDays": len(groups["ord"]),
            "periods": [[a, b] for a, b in P], "stats": stats, "spread": spread, "dots": dots, "years": years, "overlaps": overlaps,
            "top": toplist, "shifted": shifted, "drift": drift, "share": share, "hourly": {"from": hdays[0][0] if hdays else None, "to": hdays[-1][0] if hdays else None, "hours": HOURS, "days": hdays,
            "profile": prof, "fed": fed_hourly}}

# ---------------------------------------------------------------- checks
def selfcheck():
    assert mdy("01062026") == date(2026, 1, 6) and mdy("010695") == date(1995, 1, 6) and mdy("120299") == date(1999, 12, 2)
    assert heading_day("June 30-July 1 Meeting - 1998", 1998) == date(1998, 7, 1) and heading_day("March 22 Meeting - 1994", 1994) == date(1994, 3, 22)
    assert heading_day("Jan/Feb 31-1 Meeting - 2017", 2017) == date(2017, 2, 1) and heading_day("April/May 30-1 Meeting - 2013", 2013) == date(2013, 5, 1)
    h = '<h5>January 26-27 Meeting - 2010</h5><p><a href="/newsevents/press/monetary/20100127a.htm">Statement</a></p><h5>May 9 Conference Call - 2010</h5><p>x</p><h5>March 15 (unscheduled) Meeting - 2020</h5><a href="/newsevents/pressreleases/monetary20200315a.htm">Statement</a><h5>March 17-18 (cancelled) Meeting - 2020</h5>'
    got = parse_fomc_historical(h, 2010)
    assert got == [(date(2010, 1, 27), "fed", "/newsevents/press/monetary/20100127a.htm"), (date(2020, 3, 15), "fedx", "/newsevents/pressreleases/monetary20200315a.htm")], got
    cur = '>2027 FOMC Meetings<<div class="fomc-meeting__month x"><strong>Apr/May</strong></div> <div class="fomc-meeting__date y">30-1</div> nothing'
    assert parse_fomc_current(cur) == [(date(2027, 5, 1), "fed", "")]
    a = '<li><a href="/news.release/archives/empsit_12042026.htm">November 2026 Employment Situation</a></li><li>October 2025 Employment Situation &ndash; Not published</li><li>December 1994 Employment Situation (<a href="/news.release/history/empsit_010695.txt">TXT</a>)</li>'
    assert parse_bls_archive(a) == [(date(1995, 1, 6), "1994-12", "/news.release/history/empsit_010695.txt"), (date(2026, 12, 4), "2026-11", "/news.release/archives/empsit_12042026.htm")]
    assert parse_bls_schedule("<td>Jan. 08, 2027</td><td>08:30 AM</td> <td>May 07, 2027</td><td>08:30 AM</td>") == [(date(2027, 1, 8), "08:30 AM"), (date(2027, 5, 7), "08:30 AM")]
    # moves: close-to-close = overnight + daytime, dividend added back
    rows = [{"d": date(2024, 1, 2), "o": 99, "c": 100.0, "div": 0}, {"d": date(2024, 1, 3), "o": 101.0, "c": 102.0, "div": 0.5}]
    m = moves(rows)[0]
    assert abs(m[1] - math.log(102.5 / 100)) < 1e-12
    assert abs(m[2] - math.log(101.5 / 100)) < 1e-12 and abs(m[3] - math.log(102 / 101)) < 1e-12
    bad = moves([rows[0], {"d": date(2024, 1, 3), "o": 102.0, "c": 102.0, "h": 103.0, "l": 99.0, "div": 0}])[0]
    assert bad[2] is None and bad[3] is None and abs(bad[1] - math.log(1.02)) < 1e-12       # a copied open: split unknown, day kept
    # a holiday release counts on the next trading day; overlapping events count once
    mv = [(date(2021, 4, 1), 0.01, 0, 0.01), (date(2021, 4, 5), 0.02, 0.015, 0.005), (date(2021, 4, 6), 0, 0, 0)]
    tags, sh = assign(mv, {"fed": [["2021-04-06", ""]], "fedx": [], "jobs": [["2021-04-02", "2021-03"]], "cpi": [["2021-04-06", "2021-03"]]})
    assert tags[date(2021, 4, 5)] == {"jobs"} and sh == [["2021-04-02", "jobs", "2021-04-05"]] and tags[date(2021, 4, 6)] == {"fed", "cpi"}
    s = summ([1, 2, 3, 4]); assert s["n"] == 4 and s["m"] == 2.5 and abs(s["se"] - statistics.stdev([1, 2, 3, 4]) / 2) < 1e-3
    assert differs({"m": 1.0, "se": 0.1}, {"m": 0.5, "se": 0.1}) and not differs({"m": 1.0, "se": 0.2}, {"m": 0.5, "se": 0.2})
    assert periods(1994, 2026) == [(1994, 2003), (2004, 2013), (2014, 2026)]
    d0 = date(2026, 3, 3); bars = {at(d0 - timedelta(days=1), 18): (100, 101)}
    for hh in range(0, 17): bars[at(d0, hh)] = (101, 101)
    hr = hour_row(d0, bars); assert hr[0] == int(round(1e5 * math.log(1.01))) and hr[1] is None and hr[6] == 0
    bars[at(d0, 5)] = (103, 103); assert hour_row(d0, bars)[HOURS.index(5)] is None     # a contract roll is dropped
    assert has("fed+cpi", "fed") and not has("fedx", "fed") and not has("fedx+jobs", "fed") and not has("", "fed")
    assert dateline("<p>Transmission ... embargoed until 8:30 A.M. (EST), Media contact: 606-5902 Friday, January 7, 2000.</p> (released March 3, 2001)") == (date(2000, 1, 7), "8:30 am")
    assert dateline("no line here, March 3, 2001") == (None, None)
    assert dateline("(Replaces USDL 02-669, issued December 6, 2002.) For release: Immediate Monday, December 9, 2002.")[0] == date(2002, 12, 6)
    assert dateline("For release: 1:30 P.M. (EST) Media contact: 606-5902 Thursday, November 5, 1998") == (date(1998, 11, 5), "1:30 pm")
    cm = combine([{"d": date(2024, 1, 2), "o": 99, "c": 100.0, "div": 0}, {"d": date(2024, 1, 3), "o": 101.0, "c": 102.0, "div": 0}],
                 {date(2024, 1, 3): (4000.0, 4100.0), date(2024, 1, 4): (4100.0, 4000.0)})
    assert abs(cm[0][1] - math.log(4100 / 4000)) < 1e-12 and abs(cm[0][2] - math.log(1.01)) < 1e-12 and cm[1][2] is None   # index move, fund split
    print("selfcheck ok")

def verify(old):
    """Check 40 dates against the documents themselves: the dateline printed in each BLS release (fetched fresh, not from the
    cache), the 8:30am embargo time, and the Fed statement page's date. Includes three releases whose file name carries a
    later re-issue date (the stored date must be the dateline, not the file date)."""
    ev = old["events"]; ok = 0; n = 0
    must = {("jobs", "1999-12"), ("jobs", "1997-06"), ("cpi", "1998-01")}
    for k, per in (("jobs", 15), ("cpi", 15), ("fed", 10)):
        pool = [x for x in ev[k] if (k != "fed" or x[1])]
        random.seed(11 + len(k))
        pick = random.sample(pool, per)
        if k != "fed": pick = [x for x in pool if (k, x[1]) in must] + [x for x in pick if (k, x[1]) not in must][:per - sum(1 for m in must if m[0] == k)]
        for x in sorted(pick):
            iso = x[0]; d = date.fromisoformat(iso); n += 1
            url = FED + x[1] if k == "fed" else BLS + x[2]
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en-US"})
                with urllib.request.urlopen(req, timeout=30) as r_: raw = r_.read().decode("utf-8", "replace")
                time.sleep(1)
                t = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw))
                if k == "fed":
                    good = any(w.lower() in t.lower() for w in (f"{d:%B} {d.day}, {d.year}", f"{d:%B} {d.day:02d}, {d.year}")); note = ""
                else:
                    dl = dateline(raw)[0]; good = dl == d and bool(re.search(r"\d:\d\d ?[ap]\.?m", t, re.I))
                    note = f"dateline {dl}, file {x[4]}" + ("  <- file name differs" if x[4] != iso else "")
                ok += good; print(("OK  " if good else "BAD "), k, iso, url, note)
            except Exception as e:
                print("ERR ", k, iso, url, e)
    print(f"{ok} of {n} dates confirmed by the release document")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = None
    try: old = json.load(open(OUT))
    except Exception: pass
    if "--verify" in sys.argv: return verify(old)
    ev, src, nxt = fetch_events(old)
    for k in ["fed", "jobs", "cpi"]:
        if len(ev.get(k, [])) < 200: log("too few", k, "dates: not writing"); sys.exit(1)
    try:
        rows = daily(yahoo("SPY", "1d", f"period1=0&period2={int(time.time()) // 3600 * 3600}"))
    except Exception as e:
        log("SPY prices failed, keeping the last file:", e); return
    try: bars = hourly(yahoo("ES=F", "1h", "range=730d"))
    except Exception as e: log("futures hourly failed, keeping the hourly days already in the file:", e); bars = {}
    try:
        ir = daily(yahoo("^GSPC", "1d", f"period1=725846400&period2={int(time.time()) // 3600 * 3600}"))
        idx = {b["d"]: (a["c"], b["c"]) for a, b in zip(ir, ir[1:])}      # the S&P 500 index: every daily move on the page
    except Exception as e:
        log("S&P 500 index prices failed, keeping the last file:", e); return
    if len(idx) < 8000: log("too little index data: not writing"); sys.exit(1)
    if len(rows) < 8000: log("too little price data: not writing"); sys.exit(1)
    today = datetime.now(ET)
    if rows[-1]["d"] == today.date() and today.hour < 17: rows = rows[:-1]       # today's row is partial until the close
    data = build(rows, bars, ev, old, idx)
    if not data["hourly"]["days"] or not data["dots"] or not data["years"]: log("an empty block: not writing"); sys.exit(1)
    out = {"events": ev, "eventSources": src, "next": nxt, **data}
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out["read_on"] = datetime.now(ET).date().isoformat()      # the New York date the calendars were read
    out["source"] = "Federal Reserve FOMC calendars; BLS archived news releases and release schedules; Yahoo Finance (S&P 500 index daily closes; SPY daily opens for the before-the-bell split; E-mini S&P 500 futures hourly)"
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    if "--fallback" in sys.argv: write_fallback(ev)
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB;", {k: len(v) for k, v in ev.items()}, "event dates; hourly days", len(data["hourly"]["days"]), "; sources", src)

if __name__ == "__main__": main()
