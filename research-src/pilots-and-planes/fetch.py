#!/usr/bin/env python3
"""Writes data/pilots-and-planes.json for research/pilots-and-planes.html. Standard library only, no key.

  python3 -B research-src/pilots-and-planes/fetch.py [--selfcheck]

Question: how many pilots does the FAA count, how old are they, where do they live, how many general aviation aircraft are there and how
old are they, and (the owner's open question) will many small planes come up for sale as older pilots stop flying? Everything the page
shows is a published figure or a calculation from published figures that the page labels as a calculation. Nothing here is a forecast
of ours. The FAA's own forecast is read and shown as the FAA's.

Sources, all U.S. federal government (FAA), all keyless, all on faa.gov paths that robots.txt allows. The reader sends an honest User-Agent:
  FAA U.S. Civil Airmen Statistics, annual workbook (the newest link on the page is found, never a fixed year):
      https://www.faa.gov/data_research/aviation_data_statistics/civil_airmen_statistics
      sheets T1 (totals), T2 (women), T5 (state), T12 and T12a (certificate by age group, one block per year), T13 (average age), T17 (new certificates)
  FAA General Aviation and Part 135 Activity Survey, annual, chapters 1 to 3 (newest year found on the index page):
      https://www.faa.gov/data_research/aviation_data_statistics/general_aviation
  FAA Aerospace Forecast, General Aviation tables 28 and 30 (the FAA's own projection, shown as the FAA's):
      https://www.faa.gov/data_research/aviation/aerospace_forecasts
  Hand-kept (handkept.json, read from two FAA PDFs): the FAA medical-certification handbook and the FAA report to Congress on BasicMed.

Not used (README.md says why): registry.faa.gov (answers 403 to scripts; no disguise is used), the NTSB accident database (Microsoft Access
files only), AOPA and other private surveys (their terms are not ours to republish).

The file is written only when a number changed. A source that fails keeps its last published block and the run says so. A run never
replaces a good file with a smaller one.
"""
import io, json, math, os, re, sys, time, urllib.error, urllib.request, zipfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "pilots-and-planes.json")
HAND = os.path.join(HERE, "handkept.json")
UA = "Market Moods research reader (marketmoods.io)"
PAUSE = 2.0                       # seconds between requests to faa.gov
FAA = "https://www.faa.gov"
URL = {
    "airmen_page": FAA + "/data_research/aviation_data_statistics/civil_airmen_statistics",
    "ga_index": FAA + "/data_research/aviation_data_statistics/general_aviation",
    "forecast_page": FAA + "/data_research/aviation/aerospace_forecasts",
}
BANDS = ["14-15", "16-19", "20-24", "25-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65-69", "70-74", "75-79", "80 and over"]
CATS = ["total", "student", "sport", "recreational", "private", "commercial", "atp", "cfi"]
FIRST_YEAR = 2005                 # sport pilots exist in the age table from 2005 (the 2004 block shows NA for them)
FIRST_PAIR_LOWER = 20             # the first band whose next band five years later is exactly the five-years-older band (20-24 -> 25-29)
MIN_AGE = 50                      # the group rolled forward: private-type pilots aged this or more at the end of the latest year
BAND_FRAC = 0.8                   # "busiest years" = every year at or above this share of the highest year
HORIZON = 80                      # years rolled forward

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = {}
def get(url, tries=3, timeout=120):
    host = url.split("/")[2]; last = None
    for i in range(tries):
        try:
            w = PAUSE - (time.time() - _last.get(host, 0))
            if w > 0: time.sleep(w)
            _last[host] = time.time()
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (403, 404): raise
            time.sleep(4 + 6 * i)
        except Exception as e:
            last = e; time.sleep(4 + 6 * i)
    raise last

# ---------------------------------------------------------------- xlsx (standard library)
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
def _colnum(letters):
    n = 0
    for ch in letters: n = n * 26 + ord(ch) - 64
    return n
def xlsx_grids(blob):
    """-> {sheet name: {(row, col): text}} with 1-based row and column numbers."""
    z = zipfile.ZipFile(io.BytesIO(blob)); ss = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(NS + "si"):
            ss.append("".join(t.text or "" for t in si.iter(NS + "t")))
    rel = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    out = {}
    for s in ET.fromstring(z.read("xl/workbook.xml")).iter(NS + "sheet"):
        tgt = rel[s.get(RNS + "id")].lstrip("/"); tgt = tgt if tgt.startswith("xl/") else "xl/" + tgt
        g = {}
        for c in ET.fromstring(z.read(tgt)).iter(NS + "c"):
            m = re.match(r"([A-Z]+)(\d+)$", c.get("r")); v = c.find(NS + "v"); t = c.get("t")
            if t == "inlineStr": val = "".join(x.text or "" for x in c.iter(NS + "t"))
            elif v is None or v.text is None: continue
            elif t == "s": val = ss[int(v.text)]
            else: val = v.text
            g[(int(m.group(2)), _colnum(m.group(1)))] = val
        out[s.get("name")] = g
    return out

def fnum(x):
    """A cell as a float, or None for blanks and 'N/Ap', 'NA', '*'."""
    if x is None: return None
    try: return float(str(x).replace(",", "").strip())
    except ValueError: return None
def inum(x):
    v = fnum(x)
    return None if v is None else int(round(v))
def rnd(v, n=1): return None if v is None else round(v, n)
def lab(x): return re.sub(r"\s+", " ", str(x or "")).strip()

# ---------------------------------------------------------------- the airmen workbook
HEAD_MAP = [("total", "total"), ("student", "student"), ("sport", "sport"), ("recre", "recreational"), ("private", "private"),
            ("commercial", "commercial"), ("airline", "atp"), ("cfi", "cfi")]
def head_key(t):
    t = lab(t).lower()
    for pre, k in HEAD_MAP:
        if t.startswith(pre): return k
    return None

def parse_age_blocks(g, title, first_year=FIRST_YEAR):
    """Table 12 / 12a: blocks side by side, one per year. -> {year: {category: [one count per band in BANDS]}}.
    A block is found by the text 'TABLE 12' in row 1; its year by the date in row 4; its header row by 'Age Group'.
    Row labels are checked against BANDS in order, so a changed layout stops the run instead of shifting an age group by one."""
    cols = sorted(c for (r, c), v in g.items() if r == 1 and lab(v).upper() == title)
    if not cols: raise ValueError(title + ": no blocks found")
    out = {}
    for c in cols:
        m = re.search(r"(\d{4})", lab(g.get((4, c))))
        if not m: raise ValueError("%s: no year in block at column %d" % (title, c))
        y = int(m.group(1))
        if y < first_year: continue
        hr = next((r for r in range(5, 14) if lab(g.get((r, c))) == "Age Group"), None)
        if hr is None: raise ValueError("%s %d: header row not found" % (title, y))
        cmap = {}
        for k in range(c + 1, c + 11):
            key = head_key(g.get((hr, k)))
            if key and key not in cmap: cmap[key] = k
        if len(cmap) != len(CATS): raise ValueError("%s %d: columns found %s" % (title, y, sorted(cmap)))
        if lab(g.get((hr + 1, c))) != "Total": raise ValueError("%s %d: first row is not Total" % (title, y))
        labels = [lab(g.get((hr + 2 + i, c))) for i in range(len(BANDS))]
        if labels != BANDS: raise ValueError("%s %d: age rows are %s" % (title, y, labels))
        blk = {}
        for k, col in cmap.items():
            vals = [inum(g.get((hr + 2 + i, col))) for i in range(len(BANDS))]
            tot = inum(g.get((hr + 1, col)))
            if None in vals or tot is None: raise ValueError("%s %d %s: a count is missing" % (title, y, k))
            if abs(sum(vals) - tot) > 3: raise ValueError("%s %d %s: age rows add to %d, the Total row says %d" % (title, y, k, sum(vals), tot))
            blk[k] = vals
        out[y] = blk
    return out

def year_header_row(g, first_label, scan=range(3, 9)):
    """A row of years across, read from column B to the right while the cells stay years: (row, {year: column})."""
    for r in scan:
        yrs = {}; c = 2
        while re.fullmatch(r"\d{4}", lab(g.get((r, c)))): yrs[int(lab(g[(r, c)]))] = c; c += 1
        if len(yrs) >= 8: return r, yrs
    raise ValueError("no year header row")

def row_by_label(g, prefix, rows=range(1, 80), col=1, after=0):
    for r in rows:
        if r > after and lab(g.get((r, col))).lower().startswith(prefix.lower()): return r
    raise ValueError("row not found: " + prefix)

def parse_airmen(blob):
    G = xlsx_grids(blob)
    for n in ("NOTES", "T1", "T2", "T5", "T12", "T12a", "T13", "T17"):
        if n not in G: raise ValueError("sheet missing: " + n)
    m = re.search(r"Statistics, (\d{4})", lab(G["NOTES"].get((1, 1))))
    if not m: raise ValueError("NOTES: no year")
    year = int(m.group(1))
    defn = lab(G["NOTES"].get((5, 2)))
    if "valid medical certificate" not in defn: raise ValueError("NOTES: the definition of 'active' changed; read it again")
    A = {"year": year, "asOf": "December 31, %d" % year, "definition": defn}
    # T1: totals by year
    g = G["T1"]; hr, ys = year_header_row(g, "CATEGORY")
    years = [y for y in sorted(ys) if y >= FIRST_YEAR]
    def series(prefix, after=0, scale=1):
        r = row_by_label(g, prefix, after=after); return [inum(g.get((r, ys[y]))) for y in years]
    r_air = row_by_label(g, "Airplane")
    A["totals"] = {"years": years, "total": series("Pilot--Total"), "student": series("Student"), "recreational": series("Recreational"),
                   "sport": series("Sport"), "private": series("Private", after=r_air), "commercial": series("Commercial", after=r_air),
                   "atp": series("Airline Transport", after=r_air), "rotor": series("Rotorcraft"), "glider": series("Glider"),
                   "nonStudent": series("Pilot Total w/o"), "cfi": series("Flight Instru"), "instrument": series("Instrument Ra"), "remote": series("Remote Pilots")}
    for k, v in A["totals"].items():
        if k != "years" and k != "remote" and None in v: raise ValueError("T1 %s has a gap" % k)
    # T2: women
    g = G["T2"]; hr, ys = year_header_row(g, "CATEGORY"); yw = [y for y in sorted(ys) if y >= FIRST_YEAR]
    def wser(prefix, after=0):
        r = row_by_label(g, prefix, after=after); return [inum(g.get((r, ys[y]))) for y in yw]
    A["womenTotals"] = {"years": yw, "total": wser("Pilot--Total"), "student": wser("Student"), "sport": wser("Sport"), "private": wser("Private"),
                        "commercial": wser("Commercial"), "atp": wser("Airline Transp"), "cfi": wser("Flight Instru")}
    # T13: average age
    g = G["T13"]
    hr = next(r for r in range(3, 10) if lab(g.get((r, 1))).lower().startswith("calendar year"))
    colk = {}
    for k in range(2, 12):
        t = lab(g.get((hr, k))).lower(); key = None
        for pre, kk in HEAD_MAP:
            if t.startswith(pre): key = kk; break
        if key and key not in colk: colk[key] = k
    need = ["total", "student", "sport", "recreational", "private", "commercial", "atp", "cfi"]
    if any(k not in colk for k in need): raise ValueError("T13: columns found " + str(sorted(colk)))
    rows = []
    r = hr + 1
    while re.fullmatch(r"\d{4}", lab(g.get((r, 1)))): rows.append(r); r += 1
    if len(rows) < 20: raise ValueError("T13: only %d years" % len(rows))
    rows = sorted(rows, key=lambda r: int(lab(g[(r, 1)])))
    A["avgAge"] = {"years": [int(lab(g[(r, 1)])) for r in rows]}
    for k in need: A["avgAge"][k] = [fnum(g.get((r, colk[k]))) for r in rows]
    # T17: original certificates issued
    g = G["T17"]; hr, ys = year_header_row(g, "Category"); yi = [y for y in sorted(ys) if y >= FIRST_YEAR]
    r_air = row_by_label(g, "Airplane")
    def iser(prefix, after=0):
        r = row_by_label(g, prefix, after=after); return [inum(g.get((r, ys[y]))) for y in yi]
    A["issued"] = {"years": yi, "student": iser("Student"), "privateAirplane": iser("Private", after=r_air), "commercialAirplane": iser("Commercial", after=r_air),
                   "cfi": iser("Flight Instru")}
    for k, v in A["issued"].items():
        if k != "years" and None in v: raise ValueError("T17 %s has a gap" % k)
    # T5: regions and states
    g = G["T5"]
    hr = next(r for r in range(3, 10) if lab(g.get((r, 1))).startswith("FAA REGION"))
    heads = [lab(g.get((hr, c))).lower() for c in range(2, 10)]
    if not (heads[0].startswith("total") and heads[1].startswith("student") and heads[2].startswith("private") and heads[3].startswith("commercial")
            and heads[4].startswith("airline") and heads[5].startswith("misc")):
        raise ValueError("T5 columns changed: " + str(heads))
    def prow(r): return {"total": inum(g.get((r, 2))), "student": inum(g.get((r, 3))), "private": inum(g.get((r, 4))), "commercial": inum(g.get((r, 5))),
                         "atp": inum(g.get((r, 6))), "misc": inum(g.get((r, 7)))}
    regions, states, region = [], [], None
    r = hr + 1; allrow = None; usrow = None
    while True:
        t = lab(g.get((r, 1)))
        if not t or re.match(r"\d/", t): break
        if t.startswith("Total"): allrow = prow(r)
        elif t.startswith("United States"): usrow = prow(r)
        elif t.endswith("Region--Total"): region = t.replace("Region--Total", "").strip(); regions.append(dict(name=region, **prow(r)))
        elif t.startswith(("Outside United States", "Armed Forces")): break
        elif t.startswith("U.S. Affiliates"): pass          # a subtotal of rows already listed above it
        else:
            if region is None: raise ValueError("T5: a state before any region: " + t)
            states.append(dict(name=t, region=region, **prow(r)))
        r += 1
    if not allrow or not usrow or len(regions) < 7 or len(states) < 50: raise ValueError("T5 layout changed")
    for rg in regions:      # each region's rows add to the region's own row; the Alaskan Region has no state rows, so it stands for Alaska
        mine = [s for s in states if s["region"] == rg["name"]]
        if not mine:
            if rg["name"] != "Alaskan": raise ValueError("T5: no states under " + rg["name"])
            states.append(dict(name="Alaska", region="Alaskan", **{k: v for k, v in rg.items() if k != "name"}))
        elif abs(sum(s["total"] for s in mine) - rg["total"]) > 3: raise ValueError("T5: states do not add to " + rg["name"])
    if abs(sum(r["total"] for r in regions) - usrow["total"]) > 1500: raise ValueError("T5: regions do not add to the U.S. total")
    A["states"] = states; A["regions"] = regions; A["usTotal"] = usrow; A["allTotal"] = allrow
    # T12, T12a
    A["ages"] = parse_age_blocks(G["T12"], "TABLE 12")
    A["womenAges"] = {y: b for y, b in parse_age_blocks(G["T12a"], "TABLE 12A").items() if y == year}
    if year not in A["ages"] or year not in A["womenAges"]: raise ValueError("the latest year is missing from Table 12 or 12a")
    # tie the age table to the totals table: sum of T12 'total' equals T1 total for the same year (rounding of 2)
    ti = A["totals"]["years"].index(year)
    if abs(sum(A["ages"][year]["total"]) - A["totals"]["total"][ti]) > 3: raise ValueError("Table 12 total differs from Table 1")
    A["ages"] = {str(y): b for y, b in sorted(A["ages"].items())}
    A["womenAges"] = {str(y): b for y, b in A["womenAges"].items()}
    return A

# ---------------------------------------------------------------- the general aviation survey
def parse_ga(ch1, ch2, ch3, year):
    G1, G2, G3 = xlsx_grids(ch1), xlsx_grids(ch2), xlsx_grids(ch3)
    for G, ns in ((G1, ("1.1", "1.2")), (G2, ("2.1", "2.2", "2.4")), (G3, ("3.1",))):
        for n in ns:
            if n not in G: raise ValueError("GA sheet missing " + n)
    ga = {"year": year}
    # 2.1 population size and active aircraft by type
    g = G2["2.1"]
    hr = next((r for r in range(1, 6) if lab(g.get((r, 2))).lower() == "aircraft population size"), None)
    if hr is None: raise ValueError("2.1: header row not found")
    cols = {lab(g.get((hr, c))).lower(): c for c in range(2, 12)}
    cp = cols["aircraft population size"]
    ca = cols["estimated number active"]
    cpa = cols["estimated percent active"]
    ch = cols["estimated total hours flown"]
    cah = cols["estimated average hours"]
    group = None; rows = {}
    r = hr + 1
    while True:
        t = lab(g.get((r, 1)))
        if not t or t.lower().startswith("table notes"): break
        if g.get((r, cp)) is None: group = t; r += 1; continue
        rec = {"registered": inum(g.get((r, cp))), "active": rnd(fnum(g.get((r, ca))), 0), "percentActive": rnd(fnum(g.get((r, cpa))), 1),
               "hours": rnd(fnum(g.get((r, ch))), 0), "avgHours": rnd(fnum(g.get((r, cah))), 0)}
        key = None
        if group and group.startswith("Fixed Wing - Piston") and t.startswith("1 Engine"): key = "pistonSingle"
        elif group and group.startswith("Fixed Wing - Piston") and t.startswith("2 Engine"): key = "pistonMulti"
        elif t.startswith("Piston: Total") and "pistonTotal" not in rows: key = "pistonTotal"
        elif t.startswith("Turboprop: Total"): key = "turboprop"
        elif t.startswith("Turbojet: Total"): key = "turbojet"
        elif t.startswith("Rotorcraft: Total"): key = "rotorcraft"
        elif t.startswith("Experimental: Total"): key = "experimental"
        elif t.startswith("Special Light"): key = "lightSport"
        elif t.startswith("Gliders"): key = "gliders"
        elif t.startswith("Lighter-than"): key = "balloons"
        elif t.startswith("Total All Aircraft"): key = "all"
        if key: rows[key] = rec
        r += 1
    need = ["pistonSingle", "pistonMulti", "pistonTotal", "turboprop", "turbojet", "rotorcraft", "experimental", "lightSport", "gliders", "balloons", "all"]
    if any(k not in rows for k in need): raise ValueError("2.1: rows found " + str(sorted(rows)))
    ga["types"] = rows
    # 2.2 regions
    g = G2["2.2"]; out = []
    hr = next(r for r in range(1, 6) if lab(g.get((r, 1))).upper() == "REGION")
    r = hr + 1
    while lab(g.get((r, 1))) and not lab(g.get((r, 1))).lower().startswith("table notes"):
        out.append({"name": lab(g[(r, 1)]), "registered": inum(g.get((r, 2))), "active": rnd(fnum(g.get((r, 3))), 0)}); r += 1
    if out[-1]["name"] != "Total" or len(out) < 8: raise ValueError("2.2 layout changed")
    ga["regions"] = out
    # 2.4 age of aircraft (all) and 2.4a (fixed-wing piston single engine)
    g = G2["2.4"]
    def age_table(start):
        rows = []; r = start
        while True:
            t = lab(g.get((r, 1)))
            if not t: break
            rows.append({"age": t, "built": lab(g.get((r, 2))), "registered": inum(g.get((r, 3))), "active": rnd(fnum(g.get((r, 4))), 0),
                         "percentActive": rnd(fnum(g.get((r, 6))), 1), "avgHours": rnd(fnum(g.get((r, 10))), 0)}); r += 1
        return rows, r
    hr = next(r for r in range(1, 6) if lab(g.get((r, 1))) == "Years Old")
    all_age, r_end = age_table(hr + 1)
    if all_age[-1]["age"] != "Total All Aircraft": raise ValueError("2.4: total row missing")
    r2 = next(r for r in range(r_end, r_end + 12) if lab(g.get((r, 1))) == "Years Old")
    if "PISTON SINGLE" not in lab(g.get((r2 - 1, 2))).upper() and "PISTON SINGLE" not in lab(g.get((r2 - 2, 2))).upper(): raise ValueError("2.4a is not the single-engine piston table")
    sing_age, _ = age_table(r2 + 1)
    ga["ageAll"] = all_age; ga["ageSingle"] = sing_age
    # 1.1 active aircraft by type over time; 1.2 by primary use over time (thousands)
    g = G1["1.1"]; hr = next(r for r in range(3, 12) if lab(g.get((r, 1))) == "Aircraft Type")
    ys = {int(lab(g[(hr, c)])): c for c in range(2, 20) if re.fullmatch(r"\d{4}", lab(g.get((hr, c))))}
    yrs = sorted(ys)
    def ts(prefix, after=0):
        r = row_by_label(g, prefix, rows=range(hr, 70), after=after)
        return [rnd(fnum(g.get((r, ys[y]))), 0) for y in yrs]
    r_pis = row_by_label(g, "Piston: Total", rows=range(hr, 70))
    ga["series"] = {"years": yrs, "fixedWing": ts("Fixed Wing: Total"), "pistonFixed": ts("Piston: Total"), "turboprop": ts("Turboprop: Total"), "turbojet": ts("Turbojet: Total"),
                    "rotorcraft": ts("Rotorcraft: Total"), "experimental": ts("Experimental: Total"), "all": ts("All Aircraft")}
    g = G1["1.2"]; hr = next(r for r in range(3, 12) if lab(g.get((r, 1))).startswith("General Aviation Use"))
    ys2 = {int(lab(g[(hr, c)])): c for c in range(2, 20) if re.fullmatch(r"\d{4}", lab(g.get((hr, c))))}
    y2 = sorted(ys2)
    def us(prefix):
        r = row_by_label(g, prefix, rows=range(hr, 60)); return [rnd(fnum(g.get((r, ys2[y]))), 3) for y in y2]
    ga["use"] = {"years": y2, "unit": "thousands of active aircraft", "personal": us("Personal"), "businessNoCrew": us("Business without"), "businessCrew": us("Business with paid"),
                 "instructional": us("Instructional"), "total": us("Total General Aviation and On-Demand")}
    # 3.1 personal use
    g = G3["3.1"]; hr = next(r for r in range(1, 6) if lab(g.get((r, 1))) == "Aircraft Type")
    cols = {lab(g.get((hr, c))).lower(): c for c in range(2, 16)}
    ct = cols.get("total active"); cpers = cols.get("personal")
    if not ct or not cpers: raise ValueError("3.1: columns changed " + str(list(cols)))
    def use_row(prefix, after=0):
        r = row_by_label(g, prefix, rows=range(hr, 140), after=after); return {"active": rnd(fnum(g.get((r, ct))), 0), "personal": rnd(fnum(g.get((r, cpers))), 0)}
    r_f = row_by_label(g, "Piston: Total", rows=range(hr, 140))
    ga["personal"] = {"all": use_row("Total All Aircraft"), "pistonFixed": use_row("Piston: Total"), "fixedWing": use_row("Fixed Wing: Total")}
    for k, v in ga["personal"].items():
        if v["active"] is None or v["personal"] is None or v["personal"] > v["active"]: raise ValueError("3.1: bad row " + k)
    if abs(ga["personal"]["all"]["active"] - ga["types"]["all"]["active"]) > 2: raise ValueError("3.1 and 2.1 disagree on active aircraft")
    return ga

# ---------------------------------------------------------------- the FAA forecast (the FAA's own projection)
def parse_forecast(blob, fyear):
    G = xlsx_grids(blob)
    for n in ("GA Aircraft 28", "GA Pilots 30"):
        if n not in G: raise ValueError("forecast sheet missing " + n)
    def table(g, want):
        hr = 8
        cols = {}
        for c in range(2, 20):
            t = lab(g.get((hr, c))).lower()
            if t: cols[c] = t
        out = {k: {"years": [], "values": []} for k in want}; fc_from = None; seen_fc = False
        for r in range(9, 70):
            t = lab(g.get((r, 2)))
            if t.lower().startswith("forecast"): seen_fc = True; continue
            if t.lower().startswith("avg annual"): break
            m = re.fullmatch(r"(\d{4})E?", t)
            if not m: continue
            y = int(m.group(1))
            if seen_fc and fc_from is None: fc_from = y
            for k, (c, hdr) in want.items():
                if hdr not in cols.get(c, ""): raise ValueError("forecast column %d is %r, expected %r" % (c, cols.get(c), hdr))
                out[k]["years"].append(y); out[k]["values"].append(inum(g.get((r, c))))
        return out, fc_from
    ac, fc1 = table(G["GA Aircraft 28"], {"pistonFixed": (5, "total"), "fleet": (15, "aviation fleet"), "pistonAll": (16, "total pistons")})
    pl, fc2 = table(G["GA Pilots 30"], {"private": (5, "private"), "sport": (4, "sport"), "commercial": (6, "commercial"), "atp": (7, "airline")})
    if fc1 != fc2 or fc1 is None: raise ValueError("forecast tables start the forecast in different years")
    for d in (ac, pl):
        for k, v in d.items():
            if None in v["values"] or len(v["years"]) < 30: raise ValueError("forecast series %s incomplete" % k)
    return {"fileYear": fyear, "firstForecastYear": fc1, "lastYear": ac["fleet"]["years"][-1], "aircraft": ac, "pilots": pl,
            "estimateNote": "The FAA marks the latest actual year of the aircraft table E (an estimate) until the survey is final."}

# ---------------------------------------------------------------- hand-kept tables
def load_hand():
    h = json.load(open(HAND))
    t5 = h["handbook"]["table5"]
    for k in ("first", "second", "third"):
        if sum(t5[k]) != t5["printedTotals"][k]: raise ValueError("handkept Table 5 %s does not add to its printed total" % k)
    t15 = h["handbook"]["table15"]
    if sum(t15["special"]) != t15["printedTotals"]["special"] or sum(t15["notSpecial"]) != t15["printedTotals"]["notSpecial"]:
        raise ValueError("handkept Table 15 does not add to its printed total")
    t18 = h["handbook"]["table18"]
    if len(t18["years"]) != len(t18["thirdClass"]) or len(t18["years"]) != len(t18["allClasses"]): raise ValueError("handkept Table 18 lengths differ")
    bm = h["basicmed"]
    if bm["stoppedBy2018"]["value"] >= bm["thirdClass2016"]["value"] or bm["tookCourse"]["value"] >= bm["stoppedBy2018"]["value"]:
        raise ValueError("handkept BasicMed numbers disagree")
    return h

# ---------------------------------------------------------------- the aging-out model
LOWERS = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70]       # band lower ages whose next band is exactly five years older
def privatelike(blk):
    return [blk["private"][i] + blk["sport"][i] + blk["recreational"][i] for i in range(len(BANDS))]

def pair_ratios(a, b):
    """Share of each band at year t still counted in the band five years older at year t+5 (same people, five years older).
    Band 20-24 at t -> band 25-29 at t+5, ... band 70-74 -> 75-79. The open band: everyone 75 and over at t is 80 or over at t+5,
    and everyone 80 or over at t+5 was 75 or over at t, so 80-and-over at t+5 divided by 75-and-over at t is exact.
    Returns ({lower age: (count at t, count at t+5)}, (75+ at t, 80+ at t+5))."""
    out = {}
    for L in LOWERS:
        i = BANDS.index("%d-%d" % (L, L + 4))
        out[L] = (a[i], b[i + 1])
    i75 = BANDS.index("75-79"); i80 = BANDS.index("80 and over")
    return out, (a[i75] + a[i80], b[i80])

def pooled(pairs, P):
    """Pool several (t, t+5) pairs: sum of counts later / sum of counts earlier, per band. -> ({lower: ratio}, ratio75plus)."""
    num = {L: 0 for L in LOWERS}; den = dict(num); n75 = d75 = 0
    for y0, y1 in pairs:
        r, o = pair_ratios(P[y0], P[y1])
        for L, (x, y) in r.items(): den[L] += x; num[L] += y
        d75 += o[0]; n75 += o[1]
    return {L: (num[L] / den[L] if den[L] else None) for L in LOWERS}, (n75 / d75 if d75 else None)

def make_annual(ret, ret75, shift=0):
    """Annual keep-rate by age, s(a): the chance someone aged a at the start of a year is still counted a year later. The five-year ratio of band L
    describes people who start the five years at ages L to L+4, so its centre, as an age at the start of a year, is L+4. The ratio's
    fifth root is placed at that age, the open band at 82.5 (people 75 and over average about 80, and the step runs five years), and ages
    between are joined with straight lines on the log scale. Below the first anchor and above the last the end value holds. Never above 1.
    `shift` makes everyone behave as if `shift` years younger (a longer working life)."""
    anch = [(L + 4, math.log(ret[L]) / 5) for L in LOWERS if L >= 45] + [(82.5, math.log(ret75) / 5)]
    def s(a):
        a = a - shift
        if a <= anch[0][0]: v = anch[0][1]
        elif a >= anch[-1][0]: v = anch[-1][1]
        else:
            v = anch[-1][1]
            for (x0, y0), (x1, y1) in zip(anch, anch[1:]):
                if x0 <= a <= x1: v = y0 + (y1 - y0) * (a - x0) / (x1 - x0); break
        return min(1.0, math.exp(v))
    return s

def start_cohort(counts, min_age, s):
    """Single-year ages from band counts: even within each five-year band; the open 80-and-over band is spread over ages 80 to 104 in the shape
    the model's own keep-rates give (each age a share s of the one before). Bands that start below min_age are left out (min_age is a band edge)."""
    n = {}
    for i, b in enumerate(BANDS):
        if b == "80 and over" or not b[0].isdigit(): continue
        L = int(b[:2])
        if L < min_age or L < 20: continue
        if b in ("14-15", "16-19"): continue
        width = 5
        for a in range(L, L + width): n[a] = n.get(a, 0) + counts[i] / width
    w = [1.0]
    for k in range(1, 25): w.append(w[-1] * s(80 + k - 1))
    tot = sum(w); c80 = counts[BANDS.index("80 and over")]
    for k in range(25): n[80 + k] = c80 * w[k] / tot
    return n

def roll(n0, s, years=HORIZON):
    """Step year by year. Returns (alive at end of each year including the start, stops in each year)."""
    n = dict(n0); alive = [sum(n.values())]; stops = []
    for _ in range(years):
        m = {}
        for a, v in n.items(): m[a + 1] = m.get(a + 1, 0) + v * s(a)
        stops.append(sum(n.values()) - sum(m.values())); n = m; alive.append(sum(n.values()))
    return alive, stops

def first_below(alive, share_gone, y0):
    thr = (1 - share_gone) * alive[0]
    for i, a in enumerate(alive):
        if a <= thr: return y0 + i
    return None

def window(vals, y0, frac=BAND_FRAC):
    mx = max(vals); ys = [y0 + i for i, v in enumerate(vals) if v >= frac * mx]
    return [ys[0], ys[-1]], y0 + vals.index(mx)

def summarize(alive, stops, y0):
    w, pk = window(stops, y0 + 1)             # stops[i] happen during year y0 + 1 + i; alive[i] is the count at the end of year y0 + i
    return {"start": rnd(alive[0], 0), "half": first_below(alive, .5, y0), "gone75": first_below(alive, .75, y0), "gone90": first_below(alive, .9, y0),
            "gone99": first_below(alive, .99, y0), "window": w, "peakYear": pk, "peakStops": rnd(max(stops), 0), "firstYearStops": rnd(stops[0], 0),
            "inWindow": rnd(sum(v for i, v in enumerate(stops) if w[0] <= y0 + 1 + i <= w[1]), 0), "total": rnd(sum(stops), 0)}

def build_model(A, ga):
    y1 = A["year"]; P = {int(y): privatelike(b) for y, b in A["ages"].items()}
    pairs_all = [(y - 5, y) for y in sorted(P) if y - 5 in P]
    # a break in the source's own counts: find the one-year step where the 55+ bands jump most, and keep the early pool entirely before it
    jumps = []
    for y in sorted(P):
        if y + 1 in P and FIRST_YEAR + 2 <= y:
            ch = {BANDS[i]: P[y + 1][i] / P[y][i] - 1 for i in range(BANDS.index("55-59"), len(BANDS)) if P[y][i]}
            jumps.append({"from": y, "to": y + 1, "change": {k: rnd(v, 4) for k, v in ch.items()}, "mean": rnd(sum(abs(v) for v in ch.values()) / len(ch), 4)})
    brk = max(jumps, key=lambda j: j["mean"])["to"]
    recent = [p for p in pairs_all if p[1] >= y1 - 4]; early = [p for p in pairs_all if p[1] < brk]
    if len(recent) < 3 or len(early) < 5: raise ValueError("too few year pairs: recent %d, early %d" % (len(recent), len(early)))
    ret_r, r75_r = pooled(recent, P); ret_e, r75_e = pooled(early, P)
    s_base = make_annual(ret_r, r75_r); s_early = make_annual(ret_e, r75_e)
    base_counts = P[y1]
    def run(s, min_age):
        n0 = start_cohort(base_counts, min_age, s); return roll(n0, s)
    scen = []
    def add(id_, label, s, min_age=MIN_AGE):
        al, st = run(s, min_age); scen.append({"id": id_, "label": label, "minAge": min_age, "alive": [rnd(x, 0) for x in al], "stops": [rnd(x, 1) for x in st],
                                               "summary": summarize(al, st, y1)}); return al, st
    al, st = add("base", "Rates seen in recent years", s_base)
    add("early", "The rates the tables showed before %d" % brk, s_early)
    add("plus2", "Pilots keep flying 2 years longer", make_annual(ret_r, r75_r, 2))
    add("plus4", "Pilots keep flying 4 years longer", make_annual(ret_r, r75_r, 4))
    # private certificates only: sport pilots never leave the count (and need no medical), so show the group without them
    Pp = {int(y): [b["private"][i] for i in range(len(BANDS))] for y, b in A["ages"].items()}
    ret_p, r75_p = pooled(recent, Pp); s_priv = make_annual(ret_p, r75_p)
    n0p = start_cohort(Pp[y1], MIN_AGE, s_priv); alp, stp = roll(n0p, s_priv)
    scen.append({"id": "private", "label": "Private certificates only (no sport or recreational)", "minAge": MIN_AGE, "alive": [rnd(x, 0) for x in alp], "stops": [rnd(x, 1) for x in stp], "summary": summarize(alp, stp, y1)})
    add("from60", "Only pilots aged 60 and over at the latest count", s_base, 60)
    add("from40", "Everyone aged 40 and over at the latest count", s_base, 40)
    # observed ratios, per pair, for the chart
    obs = []
    for (a0, a1) in pairs_all:
        r, o = pair_ratios(P[a0], P[a1]); obs.append({"from": a0, "to": a1, "ret": [rnd(r[L][1] / r[L][0], 4) for L in LOWERS] + [rnd(o[1] / o[0], 4)]})
    # how well the year-by-year steps reproduce the five-year ratios they came from (cohort of one band stepped five years)
    repro = []
    for L in LOWERS:
        if L < MIN_AGE: continue
        n = {a: 1.0 for a in range(L, L + 5)}
        for _ in range(5): n = {a + 1: v * s_base(a) for a, v in n.items()}
        repro.append({"lower": L, "observed": rnd(ret_r[L], 4), "stepped": rnd(sum(n.values()) / 5, 4)})
    # the aircraft illustration: personal-use aircraft per private-type pilot of ANY age, applied to the pilots aged 50+ (60+). The
    # assumption is that an aircraft is as likely to belong to a pilot of one age as another. Owner ages themselves are not public.
    pers = ga["personal"]["all"]["personal"]; pf = ga["personal"]["pistonFixed"]["personal"]; tot_all = sum(base_counts)
    air = []
    for mn in (50, 60):
        sc = next(x for x in scen if x["id"] == ("base" if mn == 50 else "from60"))
        k = pers / tot_all
        air.append({"minAge": mn, "stopsAll": [rnd(k * v, 1) for v in sc["stops"]], "stopsPiston": [rnd(pf / tot_all * v, 1) for v in sc["stops"]],
                    "start": rnd(k * sc["alive"][0], 0), "summaryAll": summarize([k * v for v in sc["alive"]], [k * v for v in sc["stops"]], y1)})
    cut = len(scen[0]["alive"])
    return {"baseYear": y1, "group": "private, sport and recreational pilots", "minAge": MIN_AGE, "bandFrac": BAND_FRAC,
            "lowers": LOWERS, "pairsRecent": recent, "pairsEarly": early, "retRecent": [rnd(ret_r[L], 4) for L in LOWERS] + [rnd(r75_r, 4)],
            "retEarly": [rnd(ret_e[L], 4) for L in LOWERS] + [rnd(r75_e, 4)], "observed": obs, "repro": repro,
            "years": [y1 + i for i in range(cut)], "scenarios": scen, "breakYear": brk, "jumps": jumps, "aircraft": {"perPilot": rnd(pers / tot_all, 4), "pilotsAllAges": tot_all, "personalAll": pers, "personalPiston": pf, "variants": air},
            "privateLike": {str(y): P[y] for y in sorted(P)}}

# ---------------------------------------------------------------- put it together
def find_airmen_url(page):
    h = page.decode("utf-8", "replace")
    c = sorted(set(re.findall(r'href="([^"]*?/(\d{4})_Active_Civil_Airmen_Statistics[^"]*\.xlsx)"', h)), key=lambda t: int(t[1]))
    if not c: raise ValueError("no airmen workbook link on the page")
    u = c[-1][0]; return (FAA + u if u.startswith("/") else u), int(c[-1][1])
def find_ga_year(page):
    h = page.decode("utf-8", "replace"); m = re.search(r"CY\s*(\d{4})", h)
    ys = [int(y) for y in re.findall(r"/general_aviation/cy(\d{4})", h)]
    if not m: raise ValueError("no survey year on the index page")
    return max([int(m.group(1))] + ys)
def find_forecast_url(page):
    h = page.decode("utf-8", "replace")
    c = sorted(set(re.findall(r'href="([^"]*?/(\d{4})_Forecast_General_Aviation_Tables[^"]*\.xlsx)"', h)), key=lambda t: int(t[1]))
    if not c: raise ValueError("no general aviation forecast link")
    u = c[-1][0]; return (FAA + u if u.startswith("/") else u), int(c[-1][1])

def build(prev=None):
    prev = prev or {}; status = {}; raw = {}
    def take(key, fn, label):
        try: raw[key] = fn(); status[key] = "ok"
        except Exception as e:
            log("FAILED %s: %s" % (label, e)); status[key] = "kept the last published numbers"
    def airmen():
        u, y = find_airmen_url(get(URL["airmen_page"])); A = parse_airmen(get(u)); A["url"] = u
        if A["year"] != y: raise ValueError("file year %d does not match link year %d" % (A["year"], y))
        return A
    def gaf():
        y = find_ga_year(get(URL["ga_index"])); base = "%s/cy%d/%dGASurveyCh" % (URL["ga_index"], y, y)
        g = parse_ga(get(base + "1.xlsx"), get(base + "2.xlsx"), get(base + "3.xlsx"), y); g["url"] = "%s/cy%d" % (URL["ga_index"], y); return g
    def fcf():
        u, y = find_forecast_url(get(URL["forecast_page"])); f = parse_forecast(get(u), y); f["url"] = URL["forecast_page"]; return f
    take("airmen", airmen, "airmen workbook"); take("ga", gaf, "GA survey"); take("forecast", fcf, "FAA forecast")
    if "forecast" not in raw and "forecast" in prev: B_f = prev["forecast"]
    else: B_f = raw.get("forecast")
    if "airmen" not in raw or "ga" not in raw: return None, status       # the model needs both: new numbers never sit beside an old model
    if B_f is None: return None, status
    B = {"airmen": raw["airmen"], "ga": raw["ga"], "forecast": B_f}
    hand = load_hand(); B["medical"] = {"handbook": hand["handbook"], "basicmed": hand["basicmed"]}
    B["model"] = build_model(B["airmen"], B["ga"])
    status["model"] = "ok"; B["status"] = status
    return B, status

def sanity(B):
    A, G, M = B["airmen"], B["ga"], B["model"]
    y = str(A["year"]); assert y in A["ages"]
    assert 700000 < A["totals"]["total"][-1] < 1500000, "pilot total out of range"
    cats = A["ages"][y]
    for k in ("student", "private", "commercial", "atp"): assert sum(cats[k]) > 0
    t = sum(cats[k][i] for k in ("student", "sport", "recreational", "private", "commercial", "atp") for i in range(len(BANDS)))
    assert abs(t - A["totals"]["total"][-1]) <= 6, "the certificate rows do not add to the total"
    assert 100000 < G["types"]["all"]["registered"] < 500000
    assert G["types"]["all"]["active"] < G["types"]["all"]["registered"]
    assert abs(sum(r["registered"] for r in G["regions"][:-1]) - G["regions"][-1]["registered"]) <= 2, "GA regions do not add up"
    assert abs(sum(r["registered"] for r in G["ageAll"][:-1]) - G["ageAll"][-1]["registered"]) <= 2, "GA age table does not add up"
    sc = {s["id"]: s for s in M["scenarios"]}
    b = sc["base"]
    assert b["alive"][0] > 20000 and b["alive"][-1] < 0.02 * b["alive"][0], "the roll-forward does not run to the end"
    assert all(b["alive"][i] >= b["alive"][i + 1] for i in range(len(b["alive"]) - 1)), "alive count rises"
    assert abs(sum(b["stops"]) - (b["alive"][0] - b["alive"][-1])) < 5, "stops do not add up to the drop"
    assert sc["early"]["summary"]["half"] <= b["summary"]["half"] <= sc["plus2"]["summary"]["half"] <= sc["plus4"]["summary"]["half"], "scenarios are out of order"
    for r in M["repro"]: assert abs(r["observed"] - r["stepped"]) < 0.02, "year steps drift from the five-year ratios"
    base_n = sum(A["ages"][y]["private"][i] + A["ages"][y]["sport"][i] + A["ages"][y]["recreational"][i] for i in range(BANDS.index("50-54"), len(BANDS)))
    assert abs(b["alive"][0] - base_n) < 2, "starting cohort differs from the age table"

def stable(o): return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
def load_prev():
    try: return json.load(open(OUT))
    except Exception: return None

SOURCES = [
    {"id": "airmen", "name": "Federal Aviation Administration, U.S. Civil Airmen Statistics", "url": URL["airmen_page"], "terms": "U.S. federal government data, public domain; cite the FAA. faa.gov robots.txt allows /data_research/."},
    {"id": "ga", "name": "Federal Aviation Administration, General Aviation and Part 135 Activity Survey", "url": URL["ga_index"], "terms": "U.S. federal government data, public domain; cite the FAA."},
    {"id": "forecast", "name": "Federal Aviation Administration, Aerospace Forecast, general aviation tables", "url": URL["forecast_page"], "terms": "U.S. federal government data, public domain; cite the FAA. This is the FAA's own projection, not ours."},
    {"id": "handbook", "name": "Federal Aviation Administration, Aerospace Medical Certification Statistical Handbook", "url": "https://www.faa.gov/data_research/research/med_humanfacs/oamtechreports", "terms": "U.S. federal government data, public domain; cite the FAA. Read by hand from the PDF (handkept.json)."},
    {"id": "basicmed", "name": "Federal Aviation Administration, report to Congress on BasicMed (March 10, 2023)", "url": "https://www.faa.gov/sites/faa.gov/files/PL_114-190_Sec_2307_Effects_Regulatory_Changes_to_Medical_Certification_Certain_Small_Aircraft_Pilots.pdf", "terms": "U.S. federal government data, public domain; cite the FAA. Read by hand from the PDF (handkept.json)."},
]

def write_if_changed(B):
    prev = load_prev(); new = dict(B); new["sources"] = SOURCES
    if prev:
        if len(prev.get("airmen", {}).get("ages", {})) > len(new["airmen"]["ages"]): raise SystemExit("refusing to shrink the age tables")
        if len(prev.get("ga", {}).get("ageAll", [])) > len(new["ga"]["ageAll"]): raise SystemExit("refusing to shrink the aircraft age table")
        if stable(prev) == stable(new): log("no change; nothing written"); return False
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f: json.dump(new, f, separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, OUT); log("wrote", OUT, os.path.getsize(OUT), "bytes"); return True

# ---------------------------------------------------------------- selfcheck
def selfcheck():
    n = [0]
    def ok(c, m):
        assert c, m; n[0] += 1
    # 1. the band table
    ok(BANDS[0] == "14-15" and BANDS[-1] == "80 and over" and len(BANDS) == 15, "band list")
    ok([int(b[:2]) for b in BANDS[2:14]] == list(range(20, 80, 5)), "band edges every five years")
    ok(LOWERS == [20 + 5 * i for i in range(11)] and "%d-%d" % (LOWERS[-1], LOWERS[-1] + 4) == "70-74", "pair lowers end at 70-74")
    # 2. five-years-later pairing: a toy world where a cohort of 100 aged 30-34 stays whole, so its ratio is exactly 1 and lands in the right band
    a = [0] * 15; b = [0] * 15; a[BANDS.index("30-34")] = 100; b[BANDS.index("35-39")] = 100
    r, o = pair_ratios(a, b); ok(r[30] == (100, 100) and r[35] == (0, 0), "30-34 pairs with 35-39 five years later (no off-by-one)")
    a = [0] * 15; b = [0] * 15; a[BANDS.index("75-79")] = 40; a[BANDS.index("80 and over")] = 60; b[BANDS.index("80 and over")] = 50
    r, o = pair_ratios(a, b); ok(o == (100, 50), "75 and over pairs with 80 and over five years later")
    ok(pair_ratios([0] * 15, [0] * 15)[0][70] == (0, 0), "band 70-74 pairs with 75-79")
    # 3. pooled ratios weigh by counts
    P = {2000: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0], 2005: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 80, 0, 0, 0],
         2010: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 300, 0, 0, 0, 0], 2015: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, 0, 0, 0]}
    pr, p75 = pooled([(2000, 2005), (2010, 2015)], P)
    ok(abs(pr[60] - 230 / 400) < 1e-12, "pooled ratio is sum over sum, not a mean of ratios")
    # 4. annual rates: constant ratio gives the same annual rate at every age, and five steps give back the ratio
    ret = {L: 0.8 for L in LOWERS}; s = make_annual(ret, 0.8)
    ok(all(abs(s(a) - 0.8 ** 0.2) < 1e-12 for a in (40, 55, 70, 90)), "constant five-year ratio gives its fifth root each year")
    ok(abs(s(60) ** 5 - 0.8) < 1e-12, "five annual steps give the five-year ratio")
    ret2 = {L: 1.1 for L in LOWERS}; ok(make_annual(ret2, 1.1)(60) == 1.0, "keep-rate is never above 1")
    ret3 = {L: 0.9 - 0.01 * (L - 20) for L in LOWERS}; s3 = make_annual(ret3, 0.3)
    ok(s3(60) > s3(70) > s3(79), "keep-rate falls with age when the ratios fall with age")
    ok(abs(make_annual(ret3, 0.5, 4)(70) - s3(66)) < 1e-12, "shift of 4 years behaves like being 4 years younger")
    # 5. a cohort that starts with 100 people aged 52 on a constant 0.9 a year loses 10 in the first year and the stops add up
    s9 = lambda a: 0.9
    al, st = roll({52: 100.0}, s9, 3); ok(abs(st[0] - 10) < 1e-9 and abs(al[3] - 72.9) < 1e-9 and abs(sum(st) - (al[0] - al[3])) < 1e-9, "roll arithmetic")
    # 6. starting cohort: band counts are spread evenly, 80+ keeps its total, nothing below min_age
    cnt = [0] * 15; cnt[BANDS.index("50-54")] = 50; cnt[BANDS.index("60-64")] = 25; cnt[BANDS.index("80 and over")] = 10; cnt[BANDS.index("40-44")] = 999
    n0 = start_cohort(cnt, 50, s9)
    ok(abs(n0[50] - 10) < 1e-9 and abs(n0[54] - 10) < 1e-9 and n0[55] == 0 and abs(n0[60] - 5) < 1e-9, "even spread inside a band, ages in the right place")
    ok(abs(sum(n0.values()) - 85) < 1e-9, "cohort total = band counts at or above min_age")
    ok(min(n0) == 50 and 44 not in n0, "nobody below min_age")
    ok(abs(sum(v for a, v in n0.items() if a >= 80) - 10) < 1e-9, "the 80-and-over band keeps its total")
    # 7. milestones and the busiest window
    ok(first_below([100, 80, 60, 40, 10, 0], .5, 2025) == 2028 and first_below([100, 90], .5, 2025) is None, "first year at or below the share")
    ok(window([1, 5, 10, 9, 8, 7, 2], 2030) == ([2032, 2034], 2032), "window = years at or above 80% of the peak")
    ok(window([10, 9, 3], 2025)[1] == 2025, "peak in the first year is reported as the first year")
    # 8. the model on a small world reproduces its own five-year ratio (a step of the model is the observed ratio)
    ret = {L: 0.9 - 0.012 * (L - 20) for L in LOWERS}; sx = make_annual(ret, 0.5)
    nn = {a: 1.0 for a in range(60, 65)}
    for _ in range(5): nn = {a + 1: v * sx(a) for a, v in nn.items()}
    ok(abs(sum(nn.values()) / 5 - ret[60]) < 0.02, "five year steps stay near the observed ratio")
    # 9. xlsx reader on a tiny workbook
    buf = io.BytesIO(); z = zipfile.ZipFile(buf, "w")
    z.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>')
    z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
    z.writestr("xl/sharedStrings.xml", '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Age Group</t></si></sst>')
    z.writestr("xl/worksheets/sheet1.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="2"><c r="B2" t="s"><v>0</v></c><c r="AA2"><v>12</v></c></row></sheetData></worksheet>')
    z.close(); g = xlsx_grids(buf.getvalue())["S"]
    ok(g[(2, 2)] == "Age Group" and g[(2, 27)] == "12", "xlsx reader: row, column letters and shared strings")
    ok(inum("1,234") == 1234 and inum("N/Ap") is None and fnum(None) is None, "number reader")
    # 10. block parser refuses a shifted age table
    gg = {(1, 1): "TABLE 12", (4, 1): "as of December 31, 2020", (7, 1): "Age Group"}
    for k, h in enumerate(["Total", "Student", "Sport", "Recre- ational", "Private 1/", "Commercial 1/", "Airline Transport", "CFI 3/"]): gg[(7, 2 + k)] = h
    gg[(8, 1)] = "Total"
    for i, bnd in enumerate(BANDS): gg[(9 + i, 1)] = bnd
    for c in range(2, 10):
        gg[(8, c)] = "15"
        for i in range(15): gg[(9 + i, c)] = "1"
    blk = parse_age_blocks(gg, "TABLE 12")[2020]; ok(len(blk["private"]) == 15 and blk["total"][0] == 1, "age block parser")
    gg[(9, 1)], gg[(10, 1)] = gg[(10, 1)], gg[(9, 1)]
    try: parse_age_blocks(gg, "TABLE 12"); ok(False, "a swapped age row was accepted")
    except ValueError: n[0] += 1
    # 11. hand-kept tables add up to their printed totals
    h = load_hand(); ok(sum(h["handbook"]["table5"]["third"]) == 348014 and sum(h["handbook"]["table15"]["special"]) == 39843, "hand-kept sums")
    t18 = h["handbook"]["table18"]; ok(abs(t18["thirdClass"][-1] / t18["thirdClass"][0] - 1 + 0.227) < 0.002, "third-class change 2016 to 2024 is the 22.7% the FAA prints")
    bm = h["basicmed"]; ok(abs(bm["stoppedBy2018"]["value"] / bm["thirdClass2016"]["value"] - 0.416) < 0.001 and abs(bm["tookCourse"]["value"] / bm["stoppedBy2018"]["value"] - 0.266) < 0.001, "BasicMed shares equal the 41.6% and 26.6% the FAA prints")
    # 12. link finders
    ok(find_airmen_url(b'<a href="/x/2031_Active_Civil_Airmen_Statistics_FINAL.xlsx"> <a href="/x/2030_Active_Civil_Airmen_Statistics_FINAL.xlsx">')[1] == 2031, "newest airmen link")
    ok(find_ga_year(b'<title>x - CY 2031 | y</title> /general_aviation/cy2029') == 2031, "newest survey year")
    ok(find_forecast_url(b'href="/a/2030_Forecast_General_Aviation_Tables_28-31-1.xlsx" href="/a/2031_Forecast_General_Aviation_Tables_28-31-1.xlsx"')[1] == 2031, "newest forecast link")
    print("selfcheck: %d checks passed" % n[0])

def main():
    if "--selfcheck" in sys.argv: selfcheck(); return
    prev = load_prev()
    B, status = build(prev)
    if B is None:
        log("an input failed (%s); the file stays as it was" % ", ".join("%s: %s" % kv for kv in status.items() if kv[1] != "ok"))
        sys.exit(1 if not prev else 0)
    sanity(B)
    write_if_changed(B)

if __name__ == "__main__":
    main()
