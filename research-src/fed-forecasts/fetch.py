#!/usr/bin/env python3
"""Writes data/fed-forecasts.json for research/fed-forecasts.html.

Sources (public, no key):

  Federal Reserve Board, Summary of Economic Projections, one page per projection round.
    2013 on      https://www.federalreserve.gov/monetarypolicy/fomcprojtabl20260916.htm   (table 1 and the dot chart)
    2007 - 2012  https://www.federalreserve.gov/monetarypolicy/fomcminutes20101103ep.htm  (table 1, in the minutes)
    2012         the dot chart: fomcprojtabl<date>.htm. December 2012 has no such page, and the minutes give that
                 chart only in bands (0 to 0.37, 0.38 to 0.62 ...), so that round has no middle dot here.
    New rounds are found on the meeting calendar: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm
  Bureau of Economic Analysis, national accounts flat file (quarterly):
    https://apps.bea.gov/national/Release/TXT/NipaDataQ.txt
    A191RX real GDP (chained dollars), DPCERG price index for personal consumption expenditures (PCE),
    DPCCRG the same index without food and energy ("core").
  Bureau of Labor Statistics public API v1, series LNS14000000 (unemployment rate, seasonally adjusted, monthly).
  The federal funds target at each year end: data/fed-statement.json in this repo, which research-src/fed-statement
    reads from the Fed's own statements.

What is kept for each round: for real GDP growth, the unemployment rate, PCE inflation, core PCE inflation and the
federal funds rate, and for each year the round covers, the median (published from September 2015), the central
tendency and the range, exactly as printed. For the funds rate the dot chart is read as well (2012 on), and the middle
dot is worked out here: it is checked against the printed median wherever the Fed prints one.

Outcomes are measured the way the Fed defines each projection: fourth quarter over fourth quarter for GDP and the two
inflation measures, the fourth-quarter average for unemployment, the midpoint of the target range at year end for the
funds rate. Nothing is estimated or filled in: a year with no published fourth quarter has no outcome.

A normal run reads the calendar, downloads rounds it does not have, reads the latest two again (a correction by the
Fed is picked up), and refreshes the outcomes. --full reads every round again. A source that fails keeps its last
published numbers and the reason goes to stderr and into "stale". The file is written only when a number changed.

usage: fetch.py [--selfcheck] [--full]
       FF_CACHE=<dir> keeps downloaded files in a folder and reads them from there (for development only).
"""
import hashlib, json, os, re, sys, time, urllib.request
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "fed-forecasts.json")
STATEMENTS = os.path.join(ROOT, "data", "fed-statement.json")
BASE = "https://www.federalreserve.gov"
CAL = BASE + "/monetarypolicy/fomccalendars.htm"
BEA = "https://apps.bea.gov/national/Release/TXT/NipaDataQ.txt"
BLS = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
UA = "Mozilla/5.0 market-moods research"                 # the same name fed-statement/fetch.py gives the Fed
BROWSER = "Mozilla/5.0 (compatible; MarketMoods research)"   # the name ai-boom/fetch.py gives BEA
CACHE = os.environ.get("FF_CACHE")
REREAD = 2
VARS = ["gdp", "un", "pce", "core", "ffr"]
FIRST_ACTUAL = 2007
# Every projection round through December 2026, by the day the meeting ended. The Fed's pages for past years do not
# link the projection tables, so the list is kept here; later rounds are found on the calendar page and then stay
# in the data file with their address. (No projections were made in March 2020.)
ROUNDS = """2007-10-31 2008-01-30 2008-04-30 2008-06-25 2008-10-29 2009-01-28 2009-04-29 2009-06-24 2009-11-04
2010-01-27 2010-04-28 2010-06-23 2010-11-03 2011-01-26 2011-04-27 2011-06-22 2011-11-02 2012-01-25 2012-04-25
2012-06-20 2012-09-13 2012-12-12 2013-03-20 2013-06-19 2013-09-18 2013-12-18 2014-03-19 2014-06-18 2014-09-17
2014-12-17 2015-03-18 2015-06-17 2015-09-17 2015-12-16 2016-03-16 2016-06-15 2016-09-21 2016-12-14 2017-03-15
2017-06-14 2017-09-20 2017-12-13 2018-03-21 2018-06-13 2018-09-26 2018-12-19 2019-03-20 2019-06-19 2019-09-18
2019-12-11 2020-06-10 2020-09-16 2020-12-16 2021-03-17 2021-06-16 2021-09-22 2021-12-15 2022-03-16 2022-06-15
2022-09-21 2022-12-14 2023-03-22 2023-06-14 2023-09-20 2023-12-13 2024-03-20 2024-06-12 2024-09-18 2024-12-18
2025-03-19 2025-06-18 2025-09-17 2025-12-10 2026-03-18 2026-06-17 2026-09-16 2026-12-09""".split()
ODD_URL = {"2022-03-16": BASE + "/monetarypolicy/fomcprojtable20220316.htm"}   # the Fed's own spelling for this one page

# One place where two Fed pages disagree. The minutes page for April 2012 prints the unemployment range for 2012 as
# "7.8 to 8.6" (the January figure, repeated by mistake). The Fed's own release for that day prints 7.8 to 8.2, in the
# PDF (monetarypolicy/files/fomcprojtabl20120425.pdf) and in figure 1 of fomcprojtabl20120425.htm. The release is used.
# Applied only while the minutes page still shows the first value: (date, variable, year, position) -> (printed, used).
CORRECTIONS = {("2012-04-25", "un", "2012", 4): (8.6, 8.2)}

def fix(d, v):
    for (day, var, year, pos), (printed, used) in CORRECTIONS.items():
        if day == d and v.get(var, {}).get(year) and v[var][year][pos] == printed: v[var][year][pos] = used

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=90, ua=UA, data=None, pause=0.4):
    path = CACHE and os.path.join(CACHE, hashlib.sha1((url + (data or b"").decode()).encode()).hexdigest()[:16])
    if path and os.path.exists(path): return open(path, "rb").read()
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": ua}
            if data: h["Content-Type"] = "application/json"
            with urllib.request.urlopen(urllib.request.Request(url, headers=h, data=data), timeout=timeout) as r: raw = r.read()
            if path: open(path, "wb").write(raw)
            time.sleep(pause)                    # be gentle with the server
            return raw
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def decode(raw):
    try: return raw.decode("utf-8")
    except UnicodeDecodeError: return raw.decode("cp1252", "replace")

def half_up(x, places=1):
    """Round the way a reader expects: 4.45 -> 4.5 (Python's own round() would give 4.4)."""
    return float(Decimal(repr(x)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP))

# ---------- HTML tables ----------

class Tables(HTMLParser):
    """Every <table> of a page as a list of rows of (text, colspan, rowspan). Footnote marks (<sup>) are dropped."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.cur, self.cell, self.sup, self.span = [], None, None, 0, (1, 1)
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table": self.cur = []
        elif self.cur is not None:
            if tag == "tr": self.cur.append([])
            elif tag in ("td", "th"):
                if not self.cur: self.cur.append([])
                self.close_cell()
                self.cell = []; self.span = (num_attr(a.get("colspan")), num_attr(a.get("rowspan")))
            elif tag == "sup": self.sup += 1
            elif tag == "br" and self.cell is not None: self.cell.append(" ")
    def close_cell(self):
        if self.cell is not None:
            self.cur[-1].append((re.sub(r"\s+", " ", "".join(self.cell)).strip(),) + self.span); self.cell = None
    def handle_endtag(self, tag):
        if self.cur is None: return
        if tag in ("td", "th"): self.close_cell()
        elif tag == "sup": self.sup = max(0, self.sup - 1)
        elif tag == "table": self.close_cell(); self.tables.append(grid(self.cur)); self.cur = None; self.sup = 0
    def handle_data(self, d):
        if self.cell is not None and not self.sup: self.cell.append(d)

def num_attr(v):
    try: return max(1, int(v))
    except (TypeError, ValueError): return 1

def grid(rows):
    """Rows of (text, colspan, rowspan) -> a plain rectangle of text, spans repeated into every cell they cover."""
    out, carry = [], {}
    for r in rows:
        line, c, it = [], 0, iter(r)
        while True:
            if c in carry:
                txt, n = carry[c]; line.append(txt)
                if n <= 1: del carry[c]
                else: carry[c] = (txt, n - 1)
                c += 1; continue
            try: txt, cs, rs = next(it)
            except StopIteration:
                later = [k for k in carry if k > c]
                if not later: break
                while c < min(later): line.append(""); c += 1
                continue
            for _ in range(cs):
                line.append(txt)
                if rs > 1: carry[c] = (txt, rs - 1)
                c += 1
        out.append(line)
    return out

def tables(text):
    p = Tables(); p.feed(text); p.close()
    return p.tables

# ---------- table 1: the projections ----------

DASH = str.maketrans({"–": "-", "—": "-", "−": "-", "‑": "-", "‐": "-", " ": " "})
NUM = r"(-?(?:\d+(?:\.\d+)?|\.\d+))"   # the Fed prints ".1" in one table

def span_of(cell):
    """'2.2–2.4' / '3.4 to 3.9' / '-7.6--5.5' / '2.0' -> (low, high); '' / 'n/a' -> None. Anything else is an error."""
    s = cell.translate(DASH).strip()
    if s in ("", "n/a", "n.a.", "-", "NA"): return None
    m = re.match(r"^%s(?:\s*(?:to|-)\s*%s)?$" % (NUM, NUM), s)
    if not m: raise ValueError("cell not understood: %r" % cell)
    lo = float(m.group(1)); hi = float(m.group(2)) if m.group(2) is not None else lo
    if not (-15 <= lo <= hi <= 25): raise ValueError("cell out of range: %r" % cell)
    return lo, hi

def which_var(label):
    s = label.lower()
    if "projection" in s: return None                       # "June projection": the round before, repeated
    if re.search(r"core (pce )?inflation", s): return "core"
    if re.search(r"pce inflation", s): return "pce"
    if re.search(r"real gdp", s): return "gdp"
    if re.search(r"unemployment rate", s): return "un"
    if re.search(r"federal funds rate", s) and "memo" not in s: return "ffr"
    return None

def which_kind(text):
    s = text.lower().strip()
    return "med" if s.startswith("median") else "ct" if s.startswith("central tendenc") else "rng" if s.startswith("range") else None

def col_key(text):
    s = text.strip().lower()
    return s if re.match(r"^(19|20)\d\d$", s) else "lr" if s.startswith("longer run") else None

def parse_table1(tabs):
    """-> {var: {year or 'lr': [median, ct low, ct high, range low, range high]}} from the page's table 1.
    Handles the three layouts the Fed has used: kinds side by side with a heading row (2009 on), kinds stacked with a
    heading row in the body (2007 and 2008), and with or without a median."""
    for g in tabs:
        labels = [which_var(r[0]) for r in g if r]
        if "gdp" not in labels or "core" not in labels: continue
        yr = next((i for i, r in enumerate(g) if sum(1 for c in r[1:] if col_key(c)) >= 2), None)
        if yr is None: continue
        keys = [col_key(c) for c in g[yr]]
        kinds = [None] * len(keys)
        for r in g[:yr]:
            for j, c in enumerate(r):
                if j < len(kinds) and which_kind(c): kinds[j] = which_kind(c)
        stacked = not any(kinds)
        out, before, cur, last = {}, {}, None, None
        for r in g[yr + 1:]:
            if not r: continue
            body = [c for c in r[1:] if c.strip()]
            k = which_kind(r[0]) or (which_kind(body[0]) if body and all(c == body[0] for c in body) else None)
            if k and (stacked or not which_var(r[0])) and not any(re.search(r"\d", c) for c in body): cur = k; last = None; continue
            v = which_var(r[0])
            again = v is None and last is not None and "projection" in r[0].lower()   # the round before, repeated under each variable
            if not v and not again: last = None; continue
            if v: last = v
            for j in range(1, min(len(r), len(keys))):
                kind = cur if stacked else kinds[j]
                if not keys[j] or not kind: continue
                try: sp = span_of(r[j])
                except ValueError:
                    if again: continue                      # 2007 repeats its June figures as fractions ("2-1/4 to 2-1/2")
                    raise
                if sp is None: continue
                row = (before if again else out).setdefault(last, {}).setdefault(keys[j], [None] * 5)
                if kind == "med":
                    if sp[0] != sp[1]: raise ValueError("a median is one number: %r" % r[j])
                    row[0] = sp[0]
                elif kind == "ct": row[1], row[2] = sp
                else: row[3], row[4] = sp
        check_table1(out)
        return out, before
    raise ValueError("table 1 not found")

def check_table1(t):
    for v in ("gdp", "un", "pce", "core"):
        if v not in t or len([k for k in t[v] if k != "lr"]) < 3: raise ValueError("table 1: %s has too few years" % v)
    for v, years in t.items():
        for k, (med, cl, ch, rl, rh) in years.items():
            where = "%s %s" % (v, k)
            if cl is None or rl is None: raise ValueError("table 1: %s lacks a central tendency or a range" % where)
            if not (rl <= cl <= ch <= rh): raise ValueError("table 1: %s central tendency is outside the range" % where)
            if med is not None and not (rl <= med <= rh): raise ValueError("table 1: %s median is outside the range" % where)

# ---------- the dot chart ----------

def parse_dots(tabs):
    """-> (step, {year or 'lr': {rate: participants}}). step 0.25 through June 2014 (dots drawn to the nearest quarter
    point), 0.125 after (midpoint of each participant's target range)."""
    for g in tabs:
        if not g or not g[0] or not re.search(r"(target federal funds rate at year-end|midpoint of target range)", g[0][0], re.I): continue
        keys = [col_key(c) for c in g[0]]
        if sum(1 for k in keys if k) < 3: continue
        out, levels = {}, []
        for r in g[1:]:
            try: lev = float(r[0].translate(DASH))
            except (ValueError, IndexError): continue
            levels.append(lev)
            for j in range(1, min(len(r), len(keys))):
                c = r[j].strip()
                if not keys[j] or not c: continue
                if not re.match(r"^\d{1,2}$", c): raise ValueError("dot count not understood: %r" % c)
                if int(c): out.setdefault(keys[j], {})[lev] = int(c)
        if len(levels) < 10 or not out: raise ValueError("dot chart table is too short")
        step = 0.25 if "year-end" in g[0][0].lower() else 0.125
        return step, out
    raise ValueError("dot chart table not found")

def middle(counts):
    """{rate: participants} -> (median, participants, lowest, highest). An even count gives the average of the middle two, as the Fed does."""
    vals = sorted(v for v, n in counts.items() for _ in range(n))
    n = len(vals)
    med = vals[n // 2] if n % 2 else (vals[n // 2 - 1] + vals[n // 2]) / 2
    return round(med, 4), n, vals[0], vals[-1]

# ---------- figure 1: the "Actual" row ----------

FIG_ORDER = ("gdp", "un", "pce", "core")

def parse_actuals(tabs, v, year):
    """-> {var: {year: value}}: the "Actual" row of the data tables under the Fed's figure 1, which give the result
    for each of the last five years as the Fed knew it at that round. The tables come in the order growth,
    unemployment, inflation and (from December 2020) core inflation. A table counts only when its central-tendency
    rows for the round's own year equal table 1 for that variable, so a changed order is refused, not guessed."""
    found = [g for g in tabs if len(g) >= 4 and len(g[1]) > 1 and g[1][0].strip().lower() == "actual" and sum(1 for c in g[0][1:] if col_key(c)) >= 3
             and any(r and r[0].strip().lower() == "lower end of central tendency" for r in g)]   # later figures (the fan charts) have an Actual row but no central tendency
    if len(found) not in (3, 4): raise ValueError("figure 1: %d tables with an Actual row" % len(found))
    out = {}
    for var, g in zip(FIG_ORDER, found):
        keys = [col_key(c) for c in g[0]]
        rows = {r[0].strip().lower(): r for r in g[1:] if r}
        try:
            j = keys.index(year)
            ct = (float(rows["lower end of central tendency"][j].translate(DASH)), float(rows["upper end of central tendency"][j].translate(DASH)))
        except (KeyError, ValueError, IndexError): raise ValueError("figure 1: the %s table has no central tendency for %s" % (var, year))
        if list(ct) != v[var][year][1:3]: raise ValueError("figure 1: table %s does not match table 1 (%s against %s)" % (var, ct, v[var][year][1:3]))
        for j, k in enumerate(keys):
            c = g[1][j].translate(DASH).strip() if j < len(g[1]) else ""
            if j == 0 or not k or k == "lr" or c in ("", "-", "n/a"): continue
            if re.match(r"^\(\d+(\.\d+)?\)$", c): c = "-" + c[1:-1]         # the Fed prints a fall as (2.8)
            if not re.match(r"^%s$" % NUM, c): raise ValueError("figure 1: Actual cell not understood: %r" % c)
            if k >= year: raise ValueError("figure 1: an Actual for %s in the round of %s" % (k, year))
            out.setdefault(var, {})[k] = float(c)
    return out

# ---------- one round ----------

def urls_for(d, known=None):
    """-> (address of table 1, address of the dot chart or None)"""
    ymd = d.replace("-", "")
    if d < "2013": return BASE + "/monetarypolicy/fomcminutes%sep.htm" % ymd, (None if d < "2012" or d == "2012-12-12" else BASE + "/monetarypolicy/fomcprojtabl%s.htm" % ymd)
    u = known or ODD_URL.get(d) or BASE + "/monetarypolicy/fomcprojtabl%s.htm" % ymd
    return u, u

def read_round(d, known=None):
    u1, u2 = urls_for(d, known)
    t1 = tables(decode(get(u1)))
    v, before = parse_table1(t1)
    fix(d, v)
    years = sorted(k for k in v["gdp"] if k != "lr")
    if years[0] != d[:4]: raise ValueError("%s: table 1 starts in %s" % (d, years[0]))
    m = {"d": d, "url": u1, "v": {k: v[k] for k in VARS if k in v}}
    if u2:
        t2 = t1 if u2 == u1 else tables(decode(get(u2)))
        step, dots = parse_dots(t2)
        mids = {k: list(middle(c)) for k, c in dots.items()}
        if d[:4] not in mids: raise ValueError("%s: the dot chart has no column for %s" % (d, d[:4]))
        for k, (med, n, lo, hi) in mids.items():       # where the Fed prints a median, the middle dot must agree with it
            pub = (v.get("ffr") or {}).get(k)
            if pub and pub[0] is not None and (abs(med - pub[0]) > 0.0501 or abs(lo - pub[3]) > 0.0501 or abs(hi - pub[4]) > 0.0501):
                raise ValueError("%s: dots for %s give %s (%s to %s), table 1 prints %s (%s to %s)" % (d, k, med, lo, hi, pub[0], pub[3], pub[4]))
        m["dots"] = {"url": u2, "step": step, "mid": mids}
        try:
            act = parse_actuals(t1 if u2 == u1 else t2, v, d[:4])
            if act: m["act"] = act
        except ValueError as e: log("note: %s: %s; no first-printed results from this round" % (d, e))
    m["_before"] = before                              # compared with the round before in build_sep, then dropped
    if d >= "2015-09" and ("ffr" not in v or any(x[0] is None for var in v.values() for x in var.values())): raise ValueError("%s: a median is missing" % d)
    return m

def calendar_rounds(text):
    """Calendar page -> {date: address} for the rounds that have a projections page."""
    out = {}
    for href, ymd in re.findall(r'href="(/monetarypolicy/fomcprojtable?(\d{8})\.htm)"', text):
        out["%s-%s-%s" % (ymd[:4], ymd[4:6], ymd[6:])] = BASE + href
    return out

def build_sep(old, full):
    have = {m["d"]: m for m in (old or [])}
    want = {d: None for d in ROUNDS}
    for m in have.values(): want.setdefault(m["d"], None)
    stale = None
    try: found = calendar_rounds(decode(get(CAL)))
    except Exception as e: found = {}; stale = "calendar: %r" % e
    for d, u in found.items(): want[d] = u if d >= "2013" else None
    latest = sorted(want)[-REREAD:]
    out = []
    for d in sorted(want):
        if d in have and not full and d not in latest: out.append(have[d]); continue
        try:
            m = read_round(d, want[d] or (have.get(d) or {}).get("url") if d >= "2013" else None)
            if "act" not in m and (have.get(d) or {}).get("act"): m["act"] = have[d]["act"]
            out.append(m)
        except Exception as e:
            log("round %s failed: %r" % (d, e)); stale = stale or "round %s: %r" % (d, e)
            if d in have: out.append(have[d])
    for i, m in enumerate(out):                            # each table repeats the round before: say so when the two differ
        before = m.pop("_before", None)
        if not before or not i: continue
        for var, years in before.items():
            for y, row in years.items():
                old = out[i - 1]["v"].get(var, {}).get(y)
                if not old: continue
                diff = [(a, b) for a, b in zip(row, old) if a is not None and b is not None and a != b]
                if diff: log("note: the %s table repeats the %s figures for %s %s as %s; that round's own table has %s" % (m["d"], out[i - 1]["d"], var, y, row, old))
    return out, stale

# ---------- outcomes ----------

def parse_bea(text, codes):
    """NipaDataQ.txt -> {code: {'2025Q4': value}} for the codes asked."""
    out = {c: {} for c in codes}
    for ln in text.splitlines()[1:]:
        p = ln.split(",", 2)
        if len(p) == 3 and p[0] in out: out[p[0]][p[1]] = float(p[2].strip().strip('"').replace(",", ""))
    return out

def q4_change(series):
    """{'2025Q4': level} -> {'2025': [percent to one decimal, to two decimals]}: fourth quarter over the fourth quarter a year before."""
    out = {}
    for p, v in series.items():
        y = p[:4]; prev = series.get("%dQ4" % (int(y) - 1))
        if p.endswith("Q4") and prev and int(y) >= FIRST_ACTUAL:
            x = (v / prev - 1) * 100
            out[y] = [half_up(round(x, 6)), round(x, 2)]
    return out

def build_bea():
    d = parse_bea(get(BEA, ua=BROWSER, timeout=240).decode("utf-8", "ignore"), ["A191RX", "DPCERG", "DPCCRG"])
    for c, s in d.items():
        if len(s) < 200: raise ValueError("BEA %s: only %d quarters" % (c, len(s)))
    last = max(d["A191RX"])
    if any(max(s) != last for s in d.values()): raise ValueError("BEA: the three series end in different quarters")
    return {"gdp": q4_change(d["A191RX"]), "pce": q4_change(d["DPCERG"]), "core": q4_change(d["DPCCRG"]), "through": last[:4] + " " + last[4:]}

def parse_bls(doc):
    """-> ({'2025-11': 4.5}, ['2025-10'] months BLS lists with no value)"""
    if doc.get("status") != "REQUEST_SUCCEEDED": raise ValueError("BLS: " + "; ".join(doc.get("message") or [doc.get("status", "?")]))
    vals, gaps = {}, []
    for x in doc["Results"]["series"][0]["data"]:
        if not re.match(r"^M(0[1-9]|1[0-2])$", x["period"]): continue
        k = "%s-%s" % (x["year"], x["period"][1:])
        try: vals[k] = float(x["value"])
        except ValueError: gaps.append(k)
    return vals, sorted(gaps)

def q4_average(vals, gaps):
    """-> {'2025': [average to one decimal, to two decimals, months used]} for years whose December is published.
    A month BLS never published (October 2025) is left out of the average and the count says so."""
    out = {}
    for y in sorted({k[:4] for k in vals}):
        ms = ["%s-%d" % (y, m) for m in (10, 11, 12)]
        if ms[2] not in vals or int(y) < FIRST_ACTUAL: continue
        if any(m not in vals and m not in gaps for m in ms): continue
        use = [vals[m] for m in ms if m in vals]
        x = sum(Decimal(repr(u)) for u in use) / len(use)
        out[y] = [float(x.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)), float(x.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)), len(use)]
    return out

def build_bls(old):
    """One request for the latest ten years (the API's limit). Years before that come from the last file; they are
    read once, with a second request, when the file does not have them yet."""
    y = datetime.now(timezone.utc).year
    spans = [(y - 9, y)]
    if not old or str(FIRST_ACTUAL) not in old.get("un", {}): spans.insert(0, (FIRST_ACTUAL, y - 10))
    vals, gaps = {}, []
    for a, b in spans:
        body = json.dumps({"seriesid": ["LNS14000000"], "startyear": str(a), "endyear": str(b)}).encode()
        v, g = parse_bls(json.loads(get(BLS, data=body)))
        if len(v) < 12: raise ValueError("BLS: only %d months for %d to %d" % (len(v), a, b))
        vals.update(v); gaps += g
    un = dict((old or {}).get("un") or {}) if len(spans) == 1 else {}
    un.update(q4_average(vals, gaps))
    return {"un": un, "through": max(vals), "gaps": sorted(set(gaps) | set((old or {}).get("gaps") or []))}

def year_end_targets(statements, today):
    """-> {'2025': [midpoint, low, high, date of the statement that set it]} for every year that has ended."""
    out = {}
    rated = sorted((s["d"], s["rate"]) for s in statements if s.get("rate"))
    for y in range(FIRST_ACTUAL, int(today[:4])):
        last = [r for r in rated if r[0] <= "%d-12-31" % y]
        if not last or last[-1][0] < "%d-01-01" % (y - 2): continue
        d, (lo, hi) = last[-1]
        out[str(y)] = [round((lo + hi) / 2, 4), lo, hi, d]
    return out

def build_ffr(today):
    doc = json.load(open(STATEMENTS))
    st = doc["statements"]
    if len(st) < 200: raise ValueError("fed-statement.json has only %d statements" % len(st))
    return {"ffr": year_end_targets(st, today), "through": max(s["d"] for s in st)}

# ---------- write ----------

def core_of(doc):
    return json.dumps({k: doc.get(k) for k in ("sep", "bea", "bls", "ffr", "stale")}, sort_keys=True)

def shrank(old, new):
    """Reasons not to replace the old file, or []."""
    why = []
    od = {m["d"] for m in old.get("sep") or []}; nd = {m["d"] for m in new.get("sep") or []}
    if od - nd: why.append("rounds lost: " + ", ".join(sorted(od - nd)))
    for blk, keys in (("bea", ("gdp", "pce", "core")), ("bls", ("un",)), ("ffr", ("ffr",))):
        for k in keys:
            a = set(((old.get(blk) or {}).get(k) or {})); b = set(((new.get(blk) or {}).get(k) or {}))
            if a - b: why.append("%s outcomes lost: %s" % (k, ", ".join(sorted(a - b))))
    return why

def selfcheck():
    assert span_of("2.2–2.4") == (2.2, 2.4) and span_of("3.4 to 3.9") == (3.4, 3.9) and span_of("2.0") == (2.0, 2.0) and span_of(".1") == (0.1, 0.1)
    assert span_of("-7.6--5.5") == (-7.6, -5.5) and span_of("-0.1 - 0.9") == (-0.1, 0.9) and span_of("−1.5 to −1.0") == (-1.5, -1.0)
    assert span_of("") is None and span_of("n/a") is None
    for bad in ("2-1/4 to 2-1/2", "about 4-3/4", "2.4 to 2.2", "99"):
        try: span_of(bad); assert False, bad
        except ValueError: pass
    assert half_up(4.45) == 4.5 and half_up(0.125) == 0.1 and half_up(4.375) == 4.4 and half_up(-0.25) == -0.3 and half_up(2.04999) == 2.0
    assert which_var("Core PCE inflation4") == "core" and which_var("PCE Inflation") == "pce" and which_var("Growth of real GDP") == "gdp"
    assert which_var("June projection") is None and which_var("Memo: Projected appropriate policy path Federal funds rate") is None and which_var("Federal funds rate") == "ffr"
    # spans: a heading that covers two columns and a label that covers two rows
    g = grid([[("Variable", 1, 2), ("Median", 2, 1), ("Range", 2, 1)], [("2026", 1, 1), ("2027", 1, 1), ("2026", 1, 1), ("2027", 1, 1)], [("x", 1, 1), ("1", 1, 1)]])
    assert g == [["Variable", "Median", "Median", "Range", "Range"], ["Variable", "2026", "2027", "2026", "2027"], ["x", "1"]], g
    # side by side, with medians (September 2026, as published)
    t3 = """<table><tr><th rowspan="2">Variable</th><th colspan="4">Median</th><th colspan="4">Central Tendency</th><th colspan="4">Range</th></tr>
      <tr>%s</tr>
      <tr><th>Change in real GDP</th><td>2.3</td><td>2.4</td><td>2.2</td><td>2.0</td><td>2.2–2.4</td><td>2.2–2.6</td><td>2.1–2.3</td><td>2.0–2.2</td><td>2.1–2.6</td><td>2.0–2.9</td><td>1.8–2.6</td><td>1.7–2.5</td></tr>
      <tr><th>June projection</th><td>2.2</td><td>2.3</td><td>2.2</td><td>2.0</td><td>2.0–2.3</td><td>2.0–2.4</td><td>2.0–2.3</td><td>1.8–2.0</td><td>1.8–2.6</td><td>1.9–2.9</td><td>1.8–2.6</td><td>1.7–2.5</td></tr>
      <tr><th>Unemployment rate</th><td>4.1</td><td>4.1</td><td>4.1</td><td>4.2</td><td>4.1–4.2</td><td>4.0–4.2</td><td>4.0–4.2</td><td>4.0–4.3</td><td>4.0–4.3</td><td>4.0–4.5</td><td>3.9–4.4</td><td>3.8–4.4</td></tr>
      <tr><th>PCE inflation</th><td>3.7</td><td>2.3</td><td>2.1</td><td>2.0</td><td>3.5–3.7</td><td>2.2–2.5</td><td>2.0–2.2</td><td>2.0</td><td>2.9–3.8</td><td>2.0–2.6</td><td>2.0–2.2</td><td>2.0</td></tr>
      <tr><th>Core PCE inflation<sup>4</sup></th><td>3.4</td><td>2.5</td><td>2.2</td><td></td><td>3.3–3.4</td><td>2.3–2.6</td><td>2.0–2.2</td><td></td><td>2.8–3.5</td><td>2.1–2.7</td><td>2.0–2.3</td><td></td></tr>
      <tr><th colspan="13">Memo: Projected appropriate policy path</th></tr>
      <tr><th>Federal funds rate</th><td>4.1</td><td>4.1</td><td>3.9</td><td>3.2</td><td>4.1–4.4</td><td>3.6–4.4</td><td>3.1–4.1</td><td>3.0–3.6</td><td>3.9–4.4</td><td>3.1–4.4</td><td>3.1–4.1</td><td>2.9–3.9</td></tr></table>""" % ("<th>2026</th><th>2027</th><th>2028</th><th>Longer run</th>" * 3)
    t, before = parse_table1(tables(t3))
    assert before == {"gdp": {"2026": [2.2, 2.0, 2.3, 1.8, 2.6], "2027": [2.3, 2.0, 2.4, 1.9, 2.9], "2028": [2.2, 2.0, 2.3, 1.8, 2.6], "lr": [2.0, 1.8, 2.0, 1.7, 2.5]}}, before
    assert t["gdp"]["2026"] == [2.3, 2.2, 2.4, 2.1, 2.6] and t["ffr"]["2028"] == [3.9, 3.1, 4.1, 3.1, 4.1] and t["pce"]["lr"] == [2.0, 2.0, 2.0, 2.0, 2.0], t
    assert "lr" not in t["core"] and t["un"]["2027"] == [4.1, 4.0, 4.2, 4.0, 4.5]
    for bad in (t3.replace("<td>3.7</td>", "", 1), t3.replace("2.9–3.8", "3.6–3.8"), t3.replace("<th>Core PCE inflation<sup>4</sup></th>", "<th>Other</th>")):
        try: parse_table1(tables(bad)); assert False       # a table that no longer lines up is refused, not guessed
        except ValueError: pass
    # stacked, no median (October 2008, as published)
    old = """<table><tr><th>Variable</th><th>2008</th><th>2009</th><th>2010</th><th>2011</th></tr><tr><td></td><td colspan="4">Central tendency</td></tr>
      <tr><td>Change in real GDP</td><td>0.0 to 0.3</td><td>-0.2 to 1.1</td><td>2.3 to 3.2</td><td>2.8 to 3.6</td></tr><tr><td>June projection</td><td>1.0 to 1.6</td><td>2.0 to 2.8</td><td>2.5 to 3.0</td><td>n/a</td></tr>
      <tr><td>Unemployment rate</td><td>6.3 to 6.5</td><td>7.1 to 7.6</td><td>6.5 to 7.3</td><td>5.5 to 6.6</td></tr><tr><td>PCE inflation</td><td>2.8 to 3.1</td><td>1.3 to 2.0</td><td>1.4 to 1.8</td><td>1.4 to 1.7</td></tr>
      <tr><td>Core PCE inflation</td><td>2.3 to 2.5</td><td>1.5 to 2.0</td><td>1.3 to 1.8</td><td>1.3 to 1.7</td></tr><tr><td></td><td colspan="4">Range</td></tr>
      <tr><td>Change in real GDP</td><td>-0.3 to 0.5</td><td>-1.0 to 1.8</td><td>1.5 to 4.5</td><td>2.0 to 5.0</td></tr><tr><td>Unemployment rate</td><td>6.3 to 6.6</td><td>6.6 to 8.0</td><td>5.5 to 8.0</td><td>4.9 to 7.3</td></tr>
      <tr><td>PCE inflation</td><td>2.7 to 3.6</td><td>1.0 to 2.2</td><td>1.1 to 1.9</td><td>0.8 to 1.8</td></tr><tr><td>Core PCE inflation</td><td>2.1 to 2.5</td><td>1.3 to 2.1</td><td>1.1 to 1.9</td><td>0.8 to 1.8</td></tr></table>"""
    t, before = parse_table1(tables(old))
    assert before["gdp"]["2009"] == [None, 2.0, 2.8, None, None] and "2011" not in before["gdp"], before
    v = {"un": {"2012": [None, 7.8, 8.0, 7.8, 8.6]}}; fix("2012-04-25", v); assert v["un"]["2012"][4] == 8.2
    v = {"un": {"2012": [None, 7.8, 8.0, 7.8, 8.3]}}; fix("2012-04-25", v); assert v["un"]["2012"][4] == 8.3      # the Fed corrected its page: leave it alone
    assert t["gdp"]["2009"] == [None, -0.2, 1.1, -1.0, 1.8] and t["core"]["2011"] == [None, 1.3, 1.7, 0.8, 1.8] and "ffr" not in t, t
    # the dot chart: June 2015 as published; the Fed's own September 2015 table prints the June medians 0.6, 1.6, 2.9, 3.8
    dots = {"2015": {0.125: 2, 0.375: 5, 0.625: 5, 0.875: 5}, "2016": {0.375: 1, 0.875: 1, 1.125: 1, 1.375: 4, 1.625: 2, 1.875: 4, 2.125: 1, 2.375: 1, 2.875: 2},
            "even": {1.0: 2, 2.0: 2}}
    assert middle(dots["2015"]) == (0.625, 17, 0.125, 0.875) and middle(dots["2016"])[0] == 1.625 and middle(dots["even"])[0] == 1.5
    d = "<table><tr><th>Midpoint of target range or target level (Percent)</th><th>2015</th><th>2016</th><th>Longer Run</th></tr>" + "".join(
        "<tr><th>%.3f</th><td>%s</td><td></td><td>%s</td></tr>" % (i / 8, "5" if i == 3 else "2" if i == 1 else "", "17" if i == 30 else "") for i in range(-1, 41)) + "</table>"
    step, got = parse_dots(tables(d))
    assert step == 0.125 and got == {"2015": {0.125: 2, 0.375: 5}, "lr": {3.75: 17}}, got
    assert parse_dots(tables(d.replace("Midpoint of target range or target level", "Target federal funds rate at year-end")))[0] == 0.25
    assert calendar_rounds('<a href="/monetarypolicy/fomcprojtabl20260916.htm">HTML</a> <a href="/monetarypolicy/fomcprojtable20220316.htm">') == {
        "2026-09-16": BASE + "/monetarypolicy/fomcprojtabl20260916.htm", "2022-03-16": BASE + "/monetarypolicy/fomcprojtable20220316.htm"}
    assert urls_for("2010-11-03") == (BASE + "/monetarypolicy/fomcminutes20101103ep.htm", None) and urls_for("2012-12-12")[1] is None and urls_for("2012-09-13")[1].endswith("fomcprojtabl20120913.htm")
    assert urls_for("2022-03-16")[0].endswith("fomcprojtable20220316.htm") and len(ROUNDS) == len(set(ROUNDS)) == 77 and ROUNDS == sorted(ROUNDS)
    # figure 1 (September 2026 shape, cut down): the Actual row is read only when the table lines up with table 1
    f1 = lambda lo, hi, act: "<table><tr><th>Percent</th><th>2024</th><th>2025</th><th>2026</th><th>2027</th><th>Longer run</th></tr><tr><th>Actual</th><td>%s</td><td>%s</td><td>-</td><td>-</td><td>-</td></tr><tr><th>Upper End of Range</th><td>-</td><td>-</td><td>9</td><td>9</td><td>9</td></tr><tr><th>Upper End of Central Tendency</th><td>-</td><td>-</td><td>%s</td><td>9</td><td>9</td></tr><tr><th>Median</th><td>-</td><td>-</td><td>1</td><td>1</td><td>1</td></tr><tr><th>Lower End of Central Tendency</th><td>-</td><td>-</td><td>%s</td><td>1</td><td>1</td></tr></table>" % (act[0], act[1], hi, lo)
    tv, _ = parse_table1(tables(t3))
    figs = f1(2.2, 2.4, ("2.5", "2.2")) + f1(4.1, 4.2, ("4.2", "4.5")) + f1(3.5, 3.7, ("2.5", "2.8")) + f1(3.3, 3.4, ("2.8", "2.9"))
    got = parse_actuals(tables(figs), tv, "2026")
    assert got == {"gdp": {"2024": 2.5, "2025": 2.2}, "un": {"2024": 4.2, "2025": 4.5}, "pce": {"2024": 2.5, "2025": 2.8}, "core": {"2024": 2.8, "2025": 2.9}}, got
    assert parse_actuals(tables(figs.replace("<td>2.5</td><td>2.2</td>", "<td>(2.4)</td><td>2.2</td>")), tv, "2026")["gdp"]["2024"] == -2.4
    for bad in (f1(4.1, 4.2, ("4.2", "4.5")) + f1(2.2, 2.4, ("2.5", "2.2")) + f1(3.5, 3.7, ("2.5", "2.8")), f1(2.2, 2.4, ("2.5", "2.2")), figs.replace("<td>2.5</td><td>2.2</td>", "<td>2.5</td><td>about 2</td>")):
        try: parse_actuals(tables(bad), tv, "2026"); assert False     # tables in another order, too few tables, a cell that is not a number
        except ValueError: pass
    # outcomes. BEA levels as published December 2026: real GDP 2024 Q4 and 2025 Q4, PCE price index.
    b = parse_bea('%SeriesCode,Period,Value\nA191RX,2024Q4,"23,641,759"\nA191RX,2025Q4,"24,125,479"\nA191RX,2026Q3,"24,663,360"\nDPCERG,2024Q4,"124.711"\nDPCERG,2025Q4,"128.097"\nZZZ,2025Q4,"1"\n', ["A191RX", "DPCERG"])
    assert b["A191RX"]["2025Q4"] == 24125479.0 and "ZZZ" not in b
    assert q4_change(b["A191RX"]) == {"2025": [2.0, 2.05]} and q4_change(b["DPCERG"]) == {"2025": [2.7, 2.72]}, (q4_change(b["A191RX"]), q4_change(b["DPCERG"]))
    doc = {"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"data": [{"year": "2026", "period": "M11", "value": "4.0"}, {"year": "2026", "period": "M10", "value": "4.1"},
           {"year": "2025", "period": "M12", "value": "4.4"}, {"year": "2025", "period": "M11", "value": "4.5"}, {"year": "2025", "period": "M10", "value": "-"},
           {"year": "2024", "period": "M12", "value": "4.1"}, {"year": "2024", "period": "M11", "value": "4.2"}, {"year": "2024", "period": "M10", "value": "4.1"}, {"year": "2024", "period": "M13", "value": "4.0"}]}]}}
    vals, gaps = parse_bls(doc)
    assert gaps == ["2025-10"] and "2024-13" not in vals
    assert q4_average(vals, gaps) == {"2024": [4.1, 4.13, 3], "2025": [4.5, 4.45, 2]}, q4_average(vals, gaps)   # 2026 has no December yet: no outcome
    assert q4_average({"2024-10": 4.1, "2024-12": 4.1}, []) == {}                                              # a month missing without BLS saying so: no outcome
    try: parse_bls({"status": "REQUEST_NOT_PROCESSED", "message": ["daily threshold"]}); assert False
    except ValueError: pass
    st = [{"d": "2024-12-18", "rate": [4.25, 4.5]}, {"d": "2025-10-29", "rate": [3.75, 4.0]}, {"d": "2025-12-10", "rate": [3.5, 3.75]}, {"d": "2026-01-05", "rate": None}, {"d": "2026-12-09", "rate": [4.0, 4.25]}]
    y = year_end_targets(st, "2026-12-28")
    assert y["2025"] == [3.625, 3.5, 3.75, "2025-12-10"] and y["2024"][0] == 4.375 and "2026" not in y, y    # 2026 has not ended
    assert "2026" in year_end_targets(st, "2027-01-02")
    # the guards
    a = {"sep": [{"d": "2026-09-16"}, {"d": "2026-12-09"}], "bea": {"gdp": {"2024": 1, "2025": 1}}, "bls": {"un": {"2025": 1}}, "ffr": {"ffr": {"2025": 1}}}
    assert shrank(a, a) == [] and shrank(a, dict(a, sep=a["sep"][:1])) == ["rounds lost: 2026-12-09"] and shrank(a, dict(a, bea={"gdp": {"2025": 1}})) == ["gdp outcomes lost: 2024"]
    assert core_of(dict(a, generated_at="x")) == core_of(dict(a, generated_at="y")) and core_of(a) != core_of(dict(a, stale={"bea": "x"}))
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    full = "--full" in sys.argv
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    stale = {}
    sep, why = build_sep(old.get("sep"), full or not old.get("sep"))
    if why: stale["sep"] = why
    new = {"sep": sep}
    for name, fn in (("bea", build_bea), ("bls", lambda: build_bls(old.get("bls"))), ("ffr", lambda: build_ffr(today))):
        try: new[name] = fn()
        except Exception as e:
            log("%s failed, keeping the last numbers: %r" % (name, e)); stale[name] = repr(e)[:200]
            new[name] = old.get(name)
    if not sep or not all(new.get(k) for k in ("bea", "bls", "ffr")): log("a block has no data at all: not writing"); sys.exit(1)
    new["stale"] = {k: re.sub(r"\s+", " ", v)[:200] for k, v in stale.items()}
    lost = shrank(old, new)
    if lost: log("refusing to replace the file:", "; ".join(lost)); return
    if old and core_of(old) == core_of(new): log("no change"); return
    new["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    new["source"] = "Board of Governors of the Federal Reserve System; Bureau of Economic Analysis; Bureau of Labor Statistics"
    with open(OUT, "w") as f: json.dump(new, f, separators=(",", ":"))
    log("wrote", OUT, len(sep), "rounds,", sep[0]["d"], "to", sep[-1]["d"], "; BEA to", new["bea"]["through"], "; BLS to", new["bls"]["through"], "%.0f KB" % (os.path.getsize(OUT) / 1024), "; stale:", new["stale"] or "nothing")

if __name__ == "__main__": main()
