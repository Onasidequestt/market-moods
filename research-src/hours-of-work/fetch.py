#!/usr/bin/env python3
"""Writes data/hours-of-work.json for research/hours-of-work.html.

Sources (all official, public, no key):

  bls      Bureau of Labor Statistics public API v1 (no key; at most 25 requests a day, 10 years and 25 series a
           request). A normal run sends ONE request (the last ten years); the first run and --full send one per
           decade since 1980 (five).
             CES0500000008  average hourly earnings of production and nonsupervisory employees, total private,
                            seasonally adjusted (the wage every price is divided by)
             APU000074714   gasoline, unleaded regular, per gallon          U.S. city average, dollars
             APU0000708111  eggs, grade A, large, per dozen
             APU0000709112  milk, fresh, whole, fortified, per gallon       (published from July 1995)
             APU0000703112  ground beef, 100%, per pound                    (published from January 1984)
             APU0000702111  bread, white, pan, per pound
             APU000072610   electricity, per kilowatt-hour
  rent     Census Bureau, Housing Vacancy Survey, historical table 11A: median asking rent of vacant rental homes,
           U.S., quarterly from 1988.   https://www.census.gov/housing/hvs/data/histtab11.xlsx
  home     Census Bureau and HUD, New Residential Sales, table Q6: median sales price of new houses sold, U.S.,
           quarterly.                   https://www.census.gov/construction/nrs/xls/pricereg_cust.xlsx
  nces     National Center for Education Statistics, Digest of Education Statistics, table 330.10: average
           undergraduate tuition and required fees, and tuition, fees, room and board, public 4-year institutions,
           current dollars, by academic year.   https://nces.ed.gov/programs/digest/d<yy>/tables/dt<yy>_330.10.asp
           (the newest edition that is posted is used)
  min      Federal minimum wage by effective date: minwage.json beside this file, kept by hand from the Department
           of Labor's history table (dol.gov refuses automated readers).

Nothing is estimated or filled in: a month the source did not publish stays empty. A block that fails keeps its
last published numbers and is listed under "stale" (the reason goes to stderr). A block is never replaced by one
with fewer figures. The file is written only when its content changed (the run time alone never causes a write).

usage: fetch.py [--selfcheck] [--full]
"""
import html, io, json, os, re, sys, time, urllib.request, zipfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "hours-of-work.json")
MINFILE = os.path.join(HERE, "minwage.json")
UA = "Mozilla/5.0 market-moods research"
BLS = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
RENT = "https://www.census.gov/housing/hvs/data/histtab11.xlsx"
HOME = "https://www.census.gov/construction/nrs/xls/pricereg_cust.xlsx"
NCES = "https://nces.ed.gov/programs/digest/d{yy}/tables/dt{yy}_330.10.asp"
FIRST = 1980
WAGE = "CES0500000008"
# key -> (series, fewest months it must have, lowest and highest believable dollar value)
PRICES = {"gas": ("APU000074714", 540, 0.5, 20), "eggs": ("APU0000708111", 540, 0.4, 30), "milk": ("APU0000709112", 360, 1.5, 30),
          "beef": ("APU0000703112", 490, 0.9, 60), "bread": ("APU0000702111", 540, 0.3, 20), "elec": ("APU000072610", 540, 0.03, 2)}

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=90, data=None, ctype=None):
    last = None
    for i in range(tries):
        try:
            h = {"User-Agent": UA}
            if ctype: h["Content-Type"] = ctype
            with urllib.request.urlopen(urllib.request.Request(url, headers=h, data=data), timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def fnum(x):
    try: return float(str(x).replace(",", "").replace("$", "").strip())
    except (TypeError, ValueError): return None

# ---------- months and quarters ----------
def months_between(a, b):
    out, (y, m) = [], map(int, a.split("-"))
    while "%04d-%02d" % (y, m) <= b:
        out.append("%04d-%02d" % (y, m)); m += 1
        if m > 12: y, m = y + 1, 1
    return out

def quarters_between(a, b):
    out, y, q = [], int(a[:4]), int(a[6])
    while "%04d-Q%d" % (y, q) <= b:
        out.append("%04d-Q%d" % (y, q)); q += 1
        if q > 4: y, q = y + 1, 1
    return out

def series(d, labels):
    """{label: value} -> {"start": first label with a value, "v": [value or None, ...]} with no label skipped"""
    have = sorted(k for k, v in d.items() if v is not None)
    if not have: raise ValueError("no values")
    lab = labels(have[0], have[-1])
    return {"start": have[0], "v": [d.get(k) for k in lab]}

def unseries(s, labels):
    if not s: return {}
    out, cur = {}, s["start"]
    for v in s["v"]:
        if v is not None: out[cur] = v
        cur = nxt(cur)
    return out

def nxt(lab):
    if "-Q" in lab:
        y, q = int(lab[:4]), int(lab[6]); return "%04d-Q%d" % ((y, q + 1) if q < 4 else (y + 1, 1))
    y, m = map(int, lab.split("-")); return "%04d-%02d" % ((y, m + 1) if m < 12 else (y + 1, 1))

# ---------- BLS ----------
def parse_bls(doc):
    if doc.get("status") != "REQUEST_SUCCEEDED": raise ValueError("BLS: " + "; ".join(doc.get("message") or [doc.get("status", "?")]))
    by = {}
    for s in doc["Results"]["series"]:
        d = {}
        for x in s["data"]:
            if re.match(r"^M(0[1-9]|1[0-2])$", x["period"]) and fnum(x["value"]) is not None: d["%s-%s" % (x["year"], x["period"][1:])] = fnum(x["value"])
        by[s["seriesID"]] = d
    return by

def windows(full, year):
    if not full: return [(year - 9, year)]
    return [(y, min(y + 9, year)) for y in range(FIRST, year + 1, 10)]

def build_bls(old, full=False, year=None, ask=None):
    """old: {series: {month: value}} from the last file. New answers are laid over it; a month BLS no longer returns
    is kept (it was published once)."""
    year = year or datetime.now(timezone.utc).year
    ids = [WAGE] + [p[0] for p in PRICES.values()]
    full = full or not old or any(len(old.get(s) or {}) < 100 for s in ids)
    out = {s: dict((old or {}).get(s) or {}) for s in ids}
    for n, (a, b) in enumerate(windows(full, year)):
        if n: time.sleep(2)
        body = json.dumps({"seriesid": ids, "startyear": str(a), "endyear": str(b)}).encode()
        by = (ask or (lambda bd: parse_bls(json.loads(get(BLS, data=bd, ctype="application/json")))))(body)
        for s in ids:
            if s not in by: raise ValueError("BLS: %s missing from the answer for %d-%d" % (s, a, b))
            out[s].update(by[s])
    check_bls(out)
    return out

def check_bls(out):
    w = out[WAGE]
    if len(w) < 560 or min(w) != "%d-01" % FIRST: raise ValueError("BLS wage: %d months from %s" % (len(w), min(w) if w else None))
    if any(not 5 < v < 200 for v in w.values()): raise ValueError("BLS wage: a value is out of range")
    for k, (sid, least, lo, hi) in PRICES.items():
        d = out[sid]
        if len(d) < least: raise ValueError("BLS %s: only %d months" % (sid, len(d)))
        bad = [m for m, v in d.items() if not lo * 0.2 < v < hi]
        if bad: raise ValueError("BLS %s: value out of range in %s" % (sid, bad[0]))

# ---------- xlsx (Census) ----------
def xlsx_sheets(raw):
    """-> one list per sheet of rows; a row is {column letter: text}"""
    z = zipfile.ZipFile(io.BytesIO(raw))
    txt = lambda s: html.unescape(re.sub(r"<[^>]+>", "", s))
    ss = [txt("".join(re.findall(r"<t[^>]*>(.*?)</t>", s, re.S))) for s in re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode("utf8"), re.S)] if "xl/sharedStrings.xml" in z.namelist() else []
    out = []
    for n in sorted(x for x in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", x)):
        rows = []
        for body in re.findall(r"<row[ >].*?</row>", z.read(n).decode("utf8"), re.S):
            row = {}
            for col, attr, inner in re.findall(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', body, re.S):
                m = re.search(r"<v>(.*?)</v>", inner or "", re.S) or re.search(r"<t[^>]*>(.*?)</t>", inner or "", re.S)
                if not m: continue
                v = txt(m.group(1))
                row[col] = ss[int(v)] if 't="s"' in attr else v
            if row: rows.append(row)
        out.append(rows)
    return out

def parse_rent(sheets):
    """HVS table 11A -> {"1988-Q1": dollars}. A year printed twice (first as published, then revised, e.g. "1989r1")
    keeps the later, revised block."""
    out, year, on = {}, None, False
    for row in sheets[0]:
        a = (row.get("A") or "").strip()
        if a.startswith("Table 11A"): on = True; continue
        if a.startswith("Table 11B"): break
        if not on: continue
        m = re.match(r"^((?:19|20)\d\d)(r\d)?$", a)
        if m: year = m.group(1); continue
        q = re.match(r"^([1-4])(st|nd|rd|th)", a)
        if q and year:
            v = fnum(row.get("B"))
            if v is not None: out["%s-Q%s" % (year, q.group(1))] = int(round(v))
    if len(out) < 150 or min(out) != "1988-Q1": raise ValueError("rent: %d quarters from %s" % (len(out), min(out) if out else None))
    if out["1988-Q1"] != 330: raise ValueError("rent: 1988 Q1 is %s, the table has always said 330" % out["1988-Q1"])
    if any(not 200 < v < 20000 for v in out.values()): raise ValueError("rent: a value is out of range")
    return out

def parse_home(sheets):
    """NRS table Q6, the quarterly sheet -> {"1980-Q1": median dollars}"""
    out = {}
    for rows in sheets:
        for row in rows:
            m = re.match(r"^((?:19|20)\d\d)Q([1-4])$", (row.get("A") or "").strip())
            if m and fnum(row.get("B")) is not None: out["%s-Q%s" % m.groups()] = int(round(fnum(row["B"])))
        if out:
            head = " ".join(" ".join(r.values()) for r in rows[:8])
            if "Median" not in head or "New Houses Sold" not in head or "United" not in head: raise ValueError("home: the sheet's heading has changed")
            break
    if len(out) < 240 or out.get("1980-Q1") != 63700: raise ValueError("home: %d quarters, 1980 Q1 = %s (expected 63700)" % (len(out), out.get("1980-Q1")))
    return {k: v for k, v in out.items() if k >= "%d-Q1" % FIRST}

# ---------- NCES ----------
def parse_nces(page):
    """Digest table 330.10 -> ({start year: [tuition and fees, tuition fees room and board]}, last academic year).
    Public 4-year institutions, current dollars."""
    page = re.sub(r"<sup.*?</sup>", "", page, flags=re.S | re.I)
    rows = [[re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", c))).strip() for c in re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", r, re.S | re.I)]
            for r in re.findall(r"<tr[^>]*>(.*?)</tr>", page, re.S | re.I)]
    head = [c for r in rows[:12] for c in r if c]
    if not head or "Current dollars" not in head or head.index("Current dollars") > head.index(next((c for c in head if c.startswith("Constant")), "Current dollars")):
        raise ValueError("nces: current dollars are no longer the first block of columns")
    sec, out = None, {}
    for c in rows:
        if len(c) < 13: continue
        if not re.match(r"^\d{4}-(\d{2}|\d{4})$", c[0]):
            if c[0] and not any(c[1:]): sec = c[0]
            continue
        if not (sec or "").startswith("Public"): continue
        t, tot = fnum(c[5]), fnum(c[2])
        if t is not None and tot is not None: out[int(c[0][:4])] = [int(round(t)), int(round(tot))]
    if out.get(1980) != [804, 2550]: raise ValueError("nces: 1980-81 reads %s, the table has always said [804, 2550]" % out.get(1980))
    out = {y: v for y, v in out.items() if y >= FIRST}
    if len(out) < 40: raise ValueError("nces: only %d years" % len(out))
    return out

def build_nces(old, year=None):
    year = year or datetime.now(timezone.utc).year
    last = None
    for y in range(year, year - 5, -1):
        url = NCES.format(yy="%02d" % (y % 100))
        try: page = get(url, tries=1, timeout=60).decode("latin-1")
        except Exception as e: last = e; time.sleep(1); continue
        return {"years": parse_nces(page), "digest": y, "url": url}
    raise ValueError("nces: no edition of the table could be read (%r)" % last)

# ---------- minimum wage (hand-kept) ----------
def load_min(path=MINFILE):
    d = json.load(open(path)); r = d["rates"]
    if r != sorted(r) or len(r) < 10 or r[0][0] > "%d-01-01" % FIRST: raise ValueError("minwage.json: rows out of order or too few")
    if any(not re.match(r"^\d{4}-\d\d-\d\d$", a) or not 2 < b < 100 for a, b in r): raise ValueError("minwage.json: a row is malformed")
    return {"rates": r, "checked": d["checked"]}

def min_on(rates, day):
    """the rate in force on a day (YYYY-MM-DD)"""
    cur = None
    for a, b in rates:
        if a <= day: cur = b
    return cur

# ---------- the file ----------
def not_smaller(name, new, old, slack=0):
    if old and len(new) < len(old) - slack: raise ValueError("%s: %d figures, the last file has %d; not replacing it" % (name, len(new), len(old)))
    return new

def shape(bls, rent, home, nces, mn):
    items = {k: dict(series(bls[p[0]], months_between), f="M", id=p[0]) for k, p in PRICES.items()}
    items["rent"] = dict(series(rent, quarters_between), f="Q")
    items["home"] = dict(series(home, quarters_between), f="Q")
    ys = sorted(nces["years"])
    for i, k in enumerate(("tuition", "college")):
        items[k] = {"start": ys[0], "v": [(nces["years"].get(y) or [None, None])[i] for y in range(ys[0], ys[-1] + 1)], "f": "A"}
    return {"wage": dict(series(bls[WAGE], months_between), id=WAGE), "min": mn["rates"], "minChecked": mn["checked"], "items": items,
            "digest": {"year": nces["digest"], "url": nces["url"]}}

def unshape(doc):
    """the blocks back out of the last file"""
    if not doc or "items" not in doc: return {}
    it = doc["items"]; bls = {WAGE: unseries(doc["wage"], None)}
    for k, p in PRICES.items(): bls[p[0]] = unseries(it[k], None)
    y0 = it["tuition"]["start"]
    years = {y0 + i: [a, b] for i, (a, b) in enumerate(zip(it["tuition"]["v"], it["college"]["v"])) if a is not None}
    return {"bls": bls, "rent": unseries(it["rent"], None), "home": unseries(it["home"], None),
            "nces": {"years": years, "digest": doc["digest"]["year"], "url": doc["digest"]["url"]}}

def selfcheck():
    assert months_between("2025-11", "2026-02") == ["2025-11", "2025-12", "2026-01", "2026-02"]
    assert quarters_between("2025-Q3", "2026-Q2") == ["2025-Q3", "2025-Q4", "2026-Q1", "2026-Q2"]
    assert nxt("2026-12") == "2027-01" and nxt("2026-Q4") == "2027-Q1" and nxt("2026-Q1") == "2026-Q2"
    s = series({"2025-09": 1.0, "2025-11": 3.0, "2025-08": None}, months_between)
    assert s == {"start": "2025-09", "v": [1.0, None, 3.0]}, s            # the missing month stays empty
    assert unseries(s, None) == {"2025-09": 1.0, "2025-11": 3.0}
    q = series({"1988-Q1": 330, "1988-Q3": 347}, quarters_between)
    assert q == {"start": "1988-Q1", "v": [330, None, 347]} and unseries(q, None) == {"1988-Q1": 330, "1988-Q3": 347}
    assert fnum("$1,248") == 1248.0 and fnum("-") is None and fnum("(NA)") is None and fnum(None) is None
    doc = {"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"seriesID": "X", "data": [{"year": "2026", "period": "M11", "value": "2.301"},
           {"year": "2026", "period": "M13", "value": "9"}, {"year": "2025", "period": "M10", "value": "-"}]}]}}
    assert parse_bls(doc) == {"X": {"2026-11": 2.301}}
    try: parse_bls({"status": "REQUEST_NOT_PROCESSED", "message": ["daily threshold"]}); raise AssertionError("failed answer accepted")
    except ValueError: pass
    assert windows(False, 2026) == [(2017, 2026)]
    assert windows(True, 2026) == [(1980, 1989), (1990, 1999), (2000, 2009), (2010, 2019), (2020, 2026)]
    # a normal run lays the new ten years over the old months; nothing older is lost, a withdrawn month is kept
    ids = [WAGE] + [p[0] for p in PRICES.values()]
    old = {i: {m: 7.0 if i == WAGE else 1.0 for m in months_between("1980-01", "2026-10")} for i in ids}
    calls = []
    def ask(body):
        calls.append(json.loads(body)); return {i: {"2026-10": 8.0, "2026-11": 9.0} if i == WAGE else {"2026-10": 1.1, "2026-11": 1.2} for i in ids}
    new = build_bls(old, year=2026, ask=ask)
    assert len(calls) == 1 and calls[0]["startyear"] == "2017" and new[WAGE]["2026-11"] == 9.0 and new[WAGE]["2026-10"] == 8.0 and new[WAGE]["1980-01"] == 7.0 and new[PRICES["elec"][0]]["2026-11"] == 1.2
    assert len(new[WAGE]) == len(old[WAGE]) + 1
    try: build_bls(old, year=2026, ask=lambda b: {WAGE: {}}); raise AssertionError("an answer without every series was accepted")
    except ValueError: pass
    calls.clear(); gl = globals(); keep = gl["time"]
    class T:      # no waiting in the test
        sleep = staticmethod(lambda s: None)
    gl["time"] = T
    try:
        try: build_bls({}, year=2026, ask=ask)
        except ValueError: pass      # two months are too few: refused
        assert len(calls) == 5      # an empty start asks for every decade
    finally: gl["time"] = keep
    try: not_smaller("x", {1: 1}, {1: 1, 2: 2}); raise AssertionError("a smaller block was accepted")
    except ValueError: pass
    assert not_smaller("x", {1: 1}, {1: 1, 2: 2}, slack=1) == {1: 1}
    # an xlsx built here reads back
    def xlsx(sheets):
        b = io.BytesIO(); strs = []
        def cell(c, r, v):
            if isinstance(v, str):
                if v not in strs: strs.append(v)
                return '<c r="%s%d" t="s"><v>%d</v></c>' % (c, r, strs.index(v))
            return '<c r="%s%d"><v>%s</v></c>' % (c, r, v)
        with zipfile.ZipFile(b, "w") as z:
            for n, rows in enumerate(sheets):
                z.writestr("xl/worksheets/sheet%d.xml" % (n + 1), "<worksheet><sheetData>" + "".join('<row r="%d">%s</row>' % (i + 1, "".join(cell(c, i + 1, v) for c, v in r.items())) for i, r in enumerate(rows)) + "</sheetData></worksheet>")
            z.writestr("xl/sharedStrings.xml", "<sst>" + "".join("<si><t>%s</t></si>" % html.escape(x) for x in strs) + "</sst>")
        return b.getvalue()
    rr = [{"A": "Table 11A. Median Asking Rent"}, {"A": "Year and Quarter", "B": "U.S."}]
    val = 330
    for y in range(1988, 2027):
        rr.append({"A": str(y)})
        for qn in ("1st…..", "2nd…..", "3rd…..", "4th*….."):
            rr.append({"A": qn, "B": val, "C": 999}); val += 3
        rr.append({"A": "Annual…..", "B": 1})
        if y == 1989:      # the revised block follows the first one and wins
            rr.append({"A": "1989r1"})
            for qn in ("1st…..", "2nd…..", "3rd…..", "4th….."): rr.append({"A": qn, "B": 5000})
    rr += [{"A": "Table 11B. Median Asking Sales Price"}, {"A": "1988"}, {"A": "1st…..", "B": 60000}]
    rent = parse_rent(xlsx_sheets(xlsx([rr])))
    assert rent["1988-Q1"] == 330 and rent["1988-Q2"] == 333 and rent["1989-Q4"] == 5000 and len(rent) == 39 * 4 and max(rent) == "2026-Q4", (len(rent), max(rent))
    hq = [{"A": "Table Q6.  Median and Average Sales Price of New Houses Sold"}, {"A": "Quarter", "B": "Median Sales Price"}, {"B": "United\r\n States", "G": "United States"}]
    for i, lab in enumerate(quarters_between("1963-Q1", "2026-Q3")): hq.append({"A": lab.replace("-", ""), "B": 63700 if lab == "1980-Q1" else 18000 + i, "G": 1})
    home = parse_home(xlsx_sheets(xlsx([[{"A": "Annual sales price"}, {"A": "1980", "B": 64600}], hq])))
    assert home["1980-Q1"] == 63700 and min(home) == "1980-Q1" and max(home) == "2026-Q3" and len(home) == 187
    try: parse_home(xlsx_sheets(xlsx([[{"A": "1980Q1", "B": 63700}]]))); raise AssertionError("a sheet without its heading was accepted")
    except ValueError: pass
    # the NCES table: the Public block, tuition (column 5) and the total (column 2), footnote marks dropped
    def tr(c): return "<tr>" + "".join("<td>%s</td>" % x for x in c) + "</tr>"
    pg = "<table><tr><th>Academic year</th><th>Current dollars</th><th>Constant 2023-24 dollars<sup>1</sup></th></tr>" + tr(["All institutions"] + [""] * 24)
    pg += tr(["1980-81", "3,101", "3,499"] + ["1"] * 22) + tr(["Public institutions"] + [""] * 24)
    for y in range(1979, 2024): pg += tr(["%d-%02d" % (y, (y + 1) % 100), "2,373", "$2,550" if y == 1980 else str(3000 + y), "2,027", "635", "804<sup>5</sup>" if y == 1980 else str(y), "391"] + ["9"] * 18)
    pg += tr(["Private institutions"] + [""] * 24) + tr(["1980-81", "5,470", "5,594", "4,303", "3,498", "3,617"] + ["1"] * 19) + "</table>"
    ny = parse_nces(pg)
    assert ny[1980] == [804, 2550] and ny[2023] == [2023, 5023] and min(ny) == 1980 and len(ny) == 44, ny
    try: parse_nces(pg.replace("804", "805")); raise AssertionError("a changed 1980-81 figure was accepted")
    except ValueError: pass
    mn = load_min()
    assert min_on(mn["rates"], "1980-01-01") == 3.10 and min_on(mn["rates"], "2007-07-23") == 5.15 and min_on(mn["rates"], "2007-07-24") == 5.85 and min_on(mn["rates"], "2026-11-01") == 7.25
    # hours of work: price / wage.  $1.131 a gallon at $6.57 an hour is 10.3 minutes.
    assert abs(60 * 1.131 / 6.57 - 10.33) < 0.01
    # shape and back
    bls = {i: {m: 7.0 for m in months_between("1980-01", "2026-11")} for i in ids}
    sh = shape(bls, rent, home, {"years": ny, "digest": 2024, "url": "u"}, mn)
    un = unshape(sh)
    assert un["bls"] == bls and un["rent"] == rent and un["home"] == home and un["nces"]["years"] == ny
    assert json.dumps(shape(un["bls"], un["rent"], un["home"], un["nces"], mn), sort_keys=True) == json.dumps(sh, sort_keys=True)
    assert sh["items"]["gas"]["f"] == "M" and sh["items"]["rent"]["start"] == "1988-Q1" and sh["items"]["tuition"]["v"][0] == 804 and sh["items"]["college"]["v"][0] == 2550
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    prev = unshape(old); today = datetime.now(timezone.utc).strftime("%Y-%m-%d"); stale = {}
    def run(key, fn):
        try: return fn(prev.get(key))
        except Exception as e:
            log(key, "failed, keeping the last numbers:", repr(e))
            stale[key] = {"since": ((old.get("stale") or {}).get(key) or {}).get("since") or today}
            return prev.get(key)
    bls = run("bls", lambda p: build_bls(p, full="--full" in sys.argv))
    rent = run("rent", lambda p: not_smaller("rent", parse_rent(xlsx_sheets(get(RENT))), p, 1))
    home = run("home", lambda p: not_smaller("home", parse_home(xlsx_sheets(get(HOME))), p, 1))
    def nces_block(p):
        n = build_nces(p)
        if p and (n["digest"] < p["digest"] or len(n["years"]) < len(p["years"])): raise ValueError("nces: an older or shorter table than the last file's")
        return n
    nces = run("nces", nces_block)
    mn = load_min()      # a broken hand file must stop the run
    if not all((bls, rent, home, nces)): log("a block has no data at all: not writing"); sys.exit(1)
    doc = shape(bls, rent, home, nces, mn); doc["stale"] = stale
    same = lambda d: json.dumps({k: v for k, v in d.items() if k != "generated_at"}, sort_keys=True)
    if old and same(old) == same(doc): log("no change"); return
    doc["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT + ".part", "w") as f: json.dump(doc, f, separators=(",", ":"))
    os.replace(OUT + ".part", OUT)
    w = doc["wage"]; it = doc["items"]
    log("wrote", OUT, "wage", w["start"], "+%d months;" % len(w["v"]), "rent +%d quarters;" % len(it["rent"]["v"]), "home +%d quarters;" % len(it["home"]["v"]),
        "tuition to %d;" % (it["tuition"]["start"] + len(it["tuition"]["v"]) - 1), "%.0f KB" % (os.path.getsize(OUT) / 1024))

if __name__ == "__main__": main()
