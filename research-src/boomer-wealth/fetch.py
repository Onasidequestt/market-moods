#!/usr/bin/env python3
"""Writes data/boomer-wealth.json for research/boomer-wealth.html. Standard library only, no key.

  python3 -B research-src/boomer-wealth/fetch.py [--selfcheck]

Question: how much of U.S. household wealth do the baby boomers (born 1946 to 1964) hold, in what kinds of assets, when will
that generation have passed away on the Census Bureau's projected death rates, and what do the public records say about two common worries (boomer
homes coming up for sale, boomer-owned businesses closing)? Everything the page shows is either a published figure or a
calculation from published figures that the page labels as a calculation. Nothing here is a forecast.

Sources, all U.S. federal government, all keyless (each reader checks its own labels and refuses a changed layout):
  Fed   Distributional Financial Accounts (DFA), quarterly since 1989: https://www.federalreserve.gov/releases/z1/dataviz/download/zips/dfa.zip
        generation files: dfa-generation-levels.csv, dfa-generation-levels-detail.csv (millions of dollars, household count),
        dfa-age-levels.csv (four age bands). The Board says its web content is in the public domain.
  Census Population estimates by single year of age and sex, vintage 2025 (July 1, 2025):
        https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/national/asrh/nc-est2025-agesex-res.csv
  Census National Population Projections, 2023 edition, table A4 (survival ratios by single year of age, sex and projection
        year, which include the Census Bureau's own assumed gains in life expectancy):
        https://www2.census.gov/programs-surveys/popproj/datasets/2023/2023-popproj/np2023_a4.csv
        table D1 (projected population: the cross-check of the survival ratios, and the number of people aged 25 to 44 later on) and
        table D3 (projected deaths of everyone, the baseline the page compares boomer deaths with).
  Census Housing Vacancy Survey, Table 12, households by age of householder (owners and all): https://www.census.gov/housing/hvs/data/histtab12.xlsx
  Census Annual Business Survey, characteristics of business owners (owners of employer firms by age; the 2024 survey, 2023 data):
        https://www2.census.gov/programs-surveys/abs/data/2024/AB2400CSCBO.zip (read as a stream; ~19 MB)
  Fed   Survey of Consumer Finances 2025, bulletin Table 9 (share of families holding each asset, by age of head):
        https://www.federalreserve.gov/econres/files/scf2025_tables_public_nominal_historical.xlsx

Not used, and why (recorded in README.md): the Social Security Administration's life tables (its site answers scripts with "Access
Denied", even for robots.txt) and the National Center for Health Statistics life tables (the CDC file host's robots.txt disallows
automated reading of every path).

The file is written only when a number changed. A source that fails keeps its last published block, says so in "status", and nothing
is invented. A run never replaces a good file with a shorter one.
"""
import csv, io, json, math, os, re, sys, time, urllib.error, urllib.request, zipfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "boomer-wealth.json")
UA = "Market Moods research reader (marketmoods.io)"
PAUSE = 3.0                       # seconds between requests to the same host (census.gov asks for a crawl delay of 3)

URL = {
    "dfa": "https://www.federalreserve.gov/releases/z1/dataviz/download/zips/dfa.zip",
    "dfa_page": "https://www.federalreserve.gov/releases/z1/dataviz/dfa/",
    "pop": "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/national/asrh/nc-est2025-agesex-res.csv",
    "surv": "https://www2.census.gov/programs-surveys/popproj/datasets/2023/2023-popproj/np2023_a4.csv",
    "proj": "https://www2.census.gov/programs-surveys/popproj/datasets/2023/2023-popproj/np2023_d1_mid.csv",
    "deaths": "https://www2.census.gov/programs-surveys/popproj/datasets/2023/2023-popproj/np2023_d3_mid.csv",
    "hvs": "https://www.census.gov/housing/hvs/data/histtab12.xlsx",
    "abs": "https://www2.census.gov/programs-surveys/abs/data/2024/AB2400CSCBO.zip",
    "scf": "https://www.federalreserve.gov/econres/files/scf2025_tables_public_nominal_historical.xlsx",
}
GENS = ["Silent", "BabyBoom", "GenX", "Millennial"]
BOOM_BORN = (1946, 1964)
MIN_QUARTERS = 140                # DFA has 149 quarters in the 2026 Q3 release (1989 Q3 on); a shorter file is refused

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = {}
def get(url, tries=3, timeout=300, head=False):
    host = url.split("/")[2]; last = None
    for i in range(tries):
        try:
            w = PAUSE - (time.time() - _last.get(host, 0))
            if w > 0: time.sleep(w)
            _last[host] = time.time()
            req = urllib.request.Request(url, headers={"User-Agent": UA}, method="HEAD" if head else "GET")
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return dict(r.headers) if head else r.read()
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (403, 404): raise
            time.sleep(4 + 6 * i)
        except Exception as e:
            last = e; time.sleep(4 + 6 * i)
    raise last

def num(x):
    x = (x or "").strip().replace(",", "")
    if x in ("", "NA", "*", "(NA)", "(D)", "(S)", "(X)"): return None
    try: return float(x)
    except ValueError: return None

def rnd(v, n=1): return None if v is None else round(v, n)

# ---------------------------------------------------------------- xlsx (standard library)
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
def _col(ref): return re.match(r"[A-Z]+", ref).group()
def xlsx_sheets(blob):
    """-> {sheet name: [ {column letter: text}, ... ]} (one dict per row)."""
    z = zipfile.ZipFile(io.BytesIO(blob))
    ss = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(NS + "si"):
            ss.append("".join(t.text or "" for t in si.iter(NS + "t")))
    rel = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    out = {}
    for s in ET.fromstring(z.read("xl/workbook.xml")).iter(NS + "sheet"):
        tgt = rel[s.get(RNS + "id")].lstrip("/"); tgt = tgt if tgt.startswith("xl/") else "xl/" + tgt
        rows = []
        for r in ET.fromstring(z.read(tgt)).iter(NS + "row"):
            d = {}
            for c in r.findall(NS + "c"):
                v = c.find(NS + "v"); t = c.get("t")
                if t == "inlineStr": val = "".join(x.text or "" for x in c.iter(NS + "t"))
                elif v is None: continue
                elif t == "s": val = ss[int(v.text)]
                else: val = v.text
                d[_col(c.get("r"))] = val
            rows.append(d)
        out[s.get("name")] = rows
    return out

# ---------------------------------------------------------------- readers (each checks its labels)
DFA_SIMPLE = ["Date", "Category", "Net worth", "Assets", "Real estate", "Consumer durables", "Corporate equities and mutual fund shares",
              "DB pension entitlements", "DC pension entitlements", "Unincorporated businesses", "Other assets", "Liabilities",
              "Home mortgages", "Consumer credit", "Other liabilities"]
DFA_DETAIL_NEED = ["Date", "Category", "Assets", "Real estate", "Consumer durables", "Deposits", "Money market fund shares", "Debt securities",
                   "Loans (Assets)", "Corporate equities and mutual fund shares", "Life insurance reserves", "Annuities", "DC pension entitlements",
                   "DB pension entitlements", "Miscellaneous other equity", "Miscellaneous assets", "Liabilities", "Home mortgages",
                   "Consumer credit", "Net worth", "Household count"]
AGE_CATS = ["age70plus", "age55to69", "age40to54", "ageunder40"]
PCT_CATS = ["TopPt1", "RemainingTop1", "Next9", "Next40", "Bottom50"]

def read_csv(blob, need, name):
    rd = csv.DictReader(io.StringIO(blob.decode("utf-8-sig")))
    miss = [c for c in need if c not in (rd.fieldnames or [])]
    if miss: raise ValueError("%s: columns missing or renamed: %s" % (name, miss))
    return list(rd)

def parse_dfa(zblob):
    z = zipfile.ZipFile(io.BytesIO(zblob))
    simple = read_csv(z.read("dfa-generation-levels.csv"), DFA_SIMPLE, "dfa-generation-levels.csv")
    detail = read_csv(z.read("dfa-generation-levels-detail.csv"), DFA_DETAIL_NEED, "dfa-generation-levels-detail.csv")
    shares = read_csv(z.read("dfa-generation-shares.csv"), ["Date", "Category", "Net worth", "Real estate"], "dfa-generation-shares.csv")
    age = read_csv(z.read("dfa-age-levels.csv"), ["Date", "Category", "Net worth", "Real estate", "Corporate equities and mutual fund shares", "Unincorporated businesses"], "dfa-age-levels.csv")
    quarters = []
    for r in simple:
        if r["Date"] not in quarters: quarters.append(r["Date"])
    if not re.match(r"^\d{4}:Q[1-4]$", quarters[-1]): raise ValueError("DFA: date label changed: " + quarters[-1])
    S = {(r["Date"], r["Category"]): r for r in simple}; D = {(r["Date"], r["Category"]): r for r in detail}
    for q in quarters:
        for g in GENS:
            if (q, g) not in S or (q, g) not in D: raise ValueError("DFA: %s %s missing" % (q, g))
    gens = {}
    for g in GENS:
        f = lambda t, col: [num(t[(q, g)][col]) for q in quarters]
        gens[g] = {"netWorth": f(S, "Net worth"), "assets": f(S, "Assets"), "realEstate": f(S, "Real estate"),
                   "durables": f(S, "Consumer durables"),
                   "deposits": f(D, "Deposits"), "mmf": f(D, "Money market fund shares"), "bonds": f(D, "Debt securities"),
                   "equities": f(S, "Corporate equities and mutual fund shares"),
                   "db": f(S, "DB pension entitlements"), "dc": f(S, "DC pension entitlements"),
                   "business": f(S, "Unincorporated businesses"),
                   "lifeIns": f(D, "Life insurance reserves"), "loansOwed": f(D, "Loans (Assets)"), "miscAssets": f(D, "Miscellaneous assets"),
                   "liabilities": f(S, "Liabilities"), "mortgages": f(S, "Home mortgages"), "consumerCredit": f(S, "Consumer credit"),
                   "households": f(D, "Household count")}
        # the detail file's pieces must add up to its total assets, quarter by quarter
        for i, q in enumerate(quarters):
            d = D[(q, g)]
            parts = sum(num(d[c]) or 0 for c in ["Real estate", "Consumer durables", "Deposits", "Money market fund shares", "Debt securities",
                        "Loans (Assets)", "Corporate equities and mutual fund shares", "Life insurance reserves", "Annuities", "DC pension entitlements",
                        "DB pension entitlements", "Miscellaneous other equity", "Miscellaneous assets"])
            tot = num(d["Assets"])
            if tot and abs(parts - tot) > max(3, 0.0005 * tot): raise ValueError("DFA: asset pieces do not add to total for %s %s (%s vs %s)" % (q, g, parts, tot))
    # shares from our own levels, against the Board's published shares
    last = quarters[-1]
    for col, key in (("Net worth", "netWorth"), ("Real estate", "realEstate")):
        tot = sum(gens[g][key][-1] for g in GENS)
        for r in shares:
            if r["Date"] == last and r["Category"] in GENS:
                mine = 100 * gens[r["Category"]][key][-1] / tot
                if abs(mine - num(r[col])) > 0.15: raise ValueError("DFA: our share of %s for %s (%.2f) differs from the published %s" % (col, r["Category"], mine, r[col]))
    ages = {}
    for c in AGE_CATS:
        rows = {r["Date"]: r for r in age if r["Category"] == c}
        if len(rows) != len(quarters): raise ValueError("DFA age file: %s has %d quarters, expected %d" % (c, len(rows), len(quarters)))
        ages[c] = {"netWorth": [num(rows[q]["Net worth"]) for q in quarters], "realEstate": [num(rows[q]["Real estate"]) for q in quarters],
                   "equities": [num(rows[q]["Corporate equities and mutual fund shares"]) for q in quarters],
                   "business": [num(rows[q]["Unincorporated businesses"]) for q in quarters]}
    # how unevenly wealth is held by ALL households (the Fed does not split these groups by generation)
    nw = read_csv(z.read("dfa-networth-levels.csv"), ["Date", "Category", "Net worth"], "dfa-networth-levels.csv")
    pc = {r["Category"]: num(r["Net worth"]) for r in nw if r["Date"] == last}
    if sorted(pc) != sorted(PCT_CATS): raise ValueError("DFA wealth-group file: groups changed: " + str(sorted(pc)))
    tt = sum(pc.values())
    if abs(tt - sum(gens[g]["netWorth"][-1] for g in GENS)) > 0.001 * tt: raise ValueError("DFA: wealth groups do not add to the generation total")
    conc = {"top10": round(100 * (pc["TopPt1"] + pc["RemainingTop1"] + pc["Next9"]) / tt, 1), "bottom50": round(100 * pc["Bottom50"] / tt, 1)}
    return {"quarters": quarters, "asOf": last, "gens": gens, "ages": ages, "concentration": conc}

def parse_pop(blob):
    rows = read_csv(blob, ["SEX", "AGE", "POPESTIMATE2025"], "popest")
    m = {}; f = {}
    for r in rows:
        a = int(r["AGE"])
        if a == 999: continue
        v = int(r["POPESTIMATE2025"])
        if r["SEX"] == "1": m[a] = v
        elif r["SEX"] == "2": f[a] = v
    if sorted(m) != list(range(101)) or sorted(f) != list(range(101)): raise ValueError("popest: ages 0 to 100 not all present")
    tot = [int(r["POPESTIMATE2025"]) for r in rows if r["SEX"] == "0" and r["AGE"] == "999"][0]
    if abs(sum(m.values()) + sum(f.values()) - tot) > 5: raise ValueError("popest: ages do not add to the published total")
    return {"year": 2025, "asOf": "July 1, 2025", "male": [m[a] for a in range(101)], "female": [f[a] for a in range(101)], "total": tot}

def parse_surv(blob):
    rd = csv.DictReader(io.StringIO(blob.decode("utf-8-sig")))
    need = ["NATIVITY", "SEX", "GROUP", "YEAR"] + ["SRAT_%d" % a for a in range(101)]
    miss = [c for c in need if c not in rd.fieldnames]
    if miss: raise ValueError("np2023_a4: columns missing: " + str(miss[:5]))
    out = {"1": {}, "2": {}}
    for r in rd:
        if r["NATIVITY"] == "0" and r["GROUP"] == "0" and r["SEX"] in out:
            out[r["SEX"]][int(r["YEAR"])] = [float(r["SRAT_%d" % a]) for a in range(101)]
    for s in out:
        if not out[s] or min(out[s]) > 2026 or max(out[s]) < 2090: raise ValueError("np2023_a4: years missing for sex " + s)
        for y, v in out[s].items():
            if not all(0 < x <= 1 for x in v): raise ValueError("np2023_a4: a survival ratio is outside (0, 1]")
    return {"male": out["1"], "female": out["2"]}

def parse_proj(blob):
    """Census projected population, July 1 of each year, both sexes. Returns by-year totals for ages 25 to 44 and 30 to 49, and the
    single-age counts by sex for the two years used in the cross-check."""
    rd = csv.DictReader(io.StringIO(blob.decode("utf-8-sig")))
    need = ["SEX", "ORIGIN", "RACE", "YEAR"] + ["POP_%d" % a for a in range(101)]
    miss = [c for c in need if c not in rd.fieldnames]
    if miss: raise ValueError("np2023_d1: columns missing: " + str(miss[:5]))
    yr = {}; base = {}
    for r in rd:
        if r["ORIGIN"] != "0" or r["RACE"] != "0": continue
        y = int(r["YEAR"]); v = [int(r["POP_%d" % a]) for a in range(101)]
        if r["SEX"] == "0": yr[y] = {"p2544": sum(v[25:45]), "p3049": sum(v[30:50]), "total": sum(v)}
        elif y in (2025, 2030): base.setdefault(y, {})["male" if r["SEX"] == "1" else "female"] = v
    if not yr or min(yr) > 2026 or max(yr) < 2090 or sorted(base) != [2025, 2030] or any(len(b) != 2 for b in base.values()): raise ValueError("np2023_d1: years or sexes missing")
    return {"byYear": yr, "base": base}

def parse_deaths(blob):
    """Census projected deaths of everyone in the U.S. by year (the 12 months ending June 30 of that year), and of people aged 80 and over."""
    rd = csv.DictReader(io.StringIO(blob.decode("utf-8-sig")))
    need = ["RACE_HISP", "SEX", "YEAR", "TOTAL_DEATHS"] + ["DTH_%d" % a for a in range(80, 86)]
    miss = [c for c in need if c not in rd.fieldnames]
    if miss: raise ValueError("np2023_d3: columns missing: " + str(miss[:5]))
    out = {}
    for r in rd:
        if r["RACE_HISP"] == "0" and r["SEX"] == "0":
            out[int(r["YEAR"])] = {"all": int(r["TOTAL_DEATHS"]), "age80up": sum(int(r["DTH_%d" % a]) for a in range(80, 86))}
    if not out or min(out) > 2026 or max(out) < 2090: raise ValueError("np2023_d3: years missing")
    return out

HVS_LABELS = ["Less than 25 years", "25 to 29 years", "30 to 34 years", "35 to 39 years", "40 to 44 years", "45 to 49 years", "50 to 54 years",
              "55 to 59 years", "60 to 64 years", "65 to 69 years", "70 to 74 years", "75 years and over"]
def parse_hvs(blob):
    sh = xlsx_sheets(blob); rows = list(sh.values())[0]
    hdr = [i for i, r in enumerate(rows) if (r.get("A") or "").strip() == "Age of Householder"]
    if not hdr: raise ValueError("HVS table 12: 'Age of Householder' header not found")
    i = hdr[-1]; cols = {}
    for c, v in rows[i].items():
        m = re.match(r"^(\d{4})", (v or "").strip())
        if m: cols[int(m.group(1))] = c
    yr = max(cols); tc = cols[yr]; oc = chr(ord(tc) + 1)
    if (rows[i + 1].get(tc) or "").strip() != "Total" or (rows[i + 1].get(oc) or "").strip() != "Owner": raise ValueError("HVS table 12: Total/Owner columns moved")
    tot = None; bands = {}
    for r in rows[i + 2:]:
        lab = re.sub(r"^[.…\s]+|[.\s]+$", "", (r.get("A") or ""))
        if lab.startswith("United States, total"): tot = (num(r.get(tc)), num(r.get(oc)))
        elif lab in HVS_LABELS and lab not in bands: bands[lab] = (num(r.get(tc)), num(r.get(oc)))
        if lab.startswith("No householder") or lab.startswith("Footnotes"): break
    if tot is None or sorted(bands) != sorted(HVS_LABELS): raise ValueError("HVS table 12: rows not as expected: " + str(sorted(bands)))
    s_all = sum(v[0] for v in bands.values()); s_own = sum(v[1] for v in bands.values())
    if abs(s_all - tot[0]) > 2 or abs(s_own - tot[1]) > 2: raise ValueError("HVS table 12: bands do not add to the total (%s vs %s)" % (s_all, tot[0]))
    star = (rows[i].get(tc) or "").strip().endswith("*")     # the footnote applies to this year only if its header carries the asterisk
    note = [(r.get("A") or "") for r in rows if (r.get("A") or "").startswith("*")]
    if star and not note: raise ValueError("HVS table 12: the latest year is starred but no footnote was found")
    return {"year": yr, "partialYear": star, "note": (note[0].strip().lstrip("*") if (star and note) else None), "unit": "thousands of households",
            "total": tot[0], "owners": tot[1], "bands": [{"label": k, "total": bands[k][0], "owners": bands[k][1]} for k in HVS_LABELS]}

ABS_AGES = {"DZ": "Under 25", "EA": "25 to 34", "EB": "35 to 44", "EC": "45 to 54", "ED": "55 to 64", "EE": "65 or over", "EF": "Total reporting", "EG": "Item not reported"}
def parse_abs(zblob):
    z = zipfile.ZipFile(io.BytesIO(zblob)); names = z.namelist()
    dat = [n for n in names if n.endswith(".dat")][0]
    owners = {}; sectors = {}; slabel = {}
    with z.open(dat) as fh:
        head = fh.readline().decode("utf-8-sig").rstrip("\r\n").split("|"); ix = {h.lstrip("#"): i for i, h in enumerate(head)}
        need = ["GEO_ID", "NAICS2022", "NAICS2022_LABEL", "OWNER_SEX", "OWNER_ETH", "OWNER_RACE", "OWNER_VET", "QDESC", "OWNCHAR", "OWNCHAR_LABEL", "YEAR", "OWNPDEMP"]
        miss = [c for c in need if c not in ix]
        if miss: raise ValueError("ABS owners file: columns missing: " + str(miss))
        g, n, nl, sx, et, rc, vt, qd, oc, ol, yr, ov = [ix[c] for c in ["GEO_ID", "NAICS2022", "NAICS2022_LABEL", "OWNER_SEX", "OWNER_ETH", "OWNER_RACE", "OWNER_VET", "QDESC", "OWNCHAR", "OWNCHAR_LABEL", "YEAR", "OWNPDEMP"]]
        year = None
        for raw in fh:
            if b"OWNRAGE" not in raw: continue
            p = raw.decode("utf-8", "replace").rstrip("\r\n").split("|")
            if p[g] != "0100000US" or p[sx] != "001" or p[et] != "001" or p[rc] != "00" or p[vt] != "001" or p[qd] != "O09": continue
            code = p[n]
            if code != "00" and not re.fullmatch(r"\d\d(-\d\d)?", code): continue   # keep "00", two-digit sectors and ranges such as 31-33
            if p[oc] not in ABS_AGES or p[ol] != ABS_AGES[p[oc]]: raise ValueError("ABS owners file: age label changed: %s %s" % (p[oc], p[ol]))
            year = p[yr]; v = num(p[ov])
            if code == "00": owners[p[oc]] = v
            else:
                sectors.setdefault(code, {})[p[oc]] = v; slabel[code] = p[nl]
    if sorted(owners) != sorted(ABS_AGES): raise ValueError("ABS owners file: age rows not all found")
    parts = sum(owners[k] for k in ("DZ", "EA", "EB", "EC", "ED", "EE"))
    if abs(parts - owners["EF"]) > 5: raise ValueError("ABS owners file: age groups do not add to 'total reporting'")
    sec = []
    for c, d in sectors.items():
        if c == "99" or d.get("EF") is None: continue
        sec.append({"code": c, "label": slabel[c], "reporting": d["EF"], "age55to64": d.get("ED"), "age65up": d.get("EE")})
    sec.sort(key=lambda x: -x["reporting"])
    return {"surveyYear": int(year), "dataYear": int(year) - 1, "unit": "owners of employer firms that answered the survey",
            "ages": [{"code": k, "label": ABS_AGES[k], "owners": owners[k]} for k in ("DZ", "EA", "EB", "EC", "ED", "EE")],
            "reporting": owners["EF"], "notReported": owners["EG"], "sectors": sec}

SCF_ROWS = ["Less than 35", "35–44", "45–54", "55–64", "65–74", "75 or more"]
def parse_scf(blob):
    sh = xlsx_sheets(blob)
    name = "Table 9 25 %s & medians"
    key = [k for k in sh if k.replace("&amp;", "&") == name][0] if any(k.replace("&amp;", "&") == name for k in sh) else None
    if not key: raise ValueError("SCF: sheet 'Table 9 25' not found")
    rows = sh[key]
    title = rows[0].get("A", "") if rows else ""
    if not title.strip().startswith("9.") or "nonfinancial" not in title.lower(): raise ValueError("SCF: Table 9 title changed: " + title[:60])
    hdr = [r for r in rows[:6] if (r.get("A") or "").strip() == "Family characteristic"][0]
    col = {}
    for c, v in hdr.items():
        t = " ".join((v or "").split())
        if t == "Primary residence": col["home"] = c
        elif t == "Other residential property": col["otherHome"] = c
        elif t == "Business equity": col["business"] = c
    if len(col) != 3: raise ValueError("SCF: Table 9 columns changed: " + str(hdr))
    def at(pred):
        k = [i for i, r in enumerate(rows) if pred(r)]
        return k
    pct_i = at(lambda r: "percentage of families holding" in " ".join(r.values()).lower()); med_i = at(lambda r: "median value of holdings" in " ".join(r.values()).lower())
    if not pct_i or not med_i or pct_i[0] > med_i[0]: raise ValueError("SCF: the 'Percentage of families holding asset' block was not found before the medians")
    lo, hi = pct_i[0], med_i[0]
    out = {}
    for i, r in enumerate(rows):
        if lo < i < hi and (r.get("A") or "").startswith("Age of reference person"):
            for rr in rows[i + 1:i + 7]:
                lab = " ".join((rr.get("A") or "").split())
                out[lab] = {k: rnd(num(rr.get(c)), 1) for k, c in col.items()}
            break
    allf = [r for i, r in enumerate(rows) if lo < i < hi and (r.get("A") or "").strip() == "All families"][0]
    out["All families"] = {k: rnd(num(allf.get(c)), 1) for k, c in col.items()}
    if [k for k in out if k != "All families"] != SCF_ROWS: raise ValueError("SCF: age rows not as expected: " + str(list(out)))
    if any(v is None for d in out.values() for v in d.values()): raise ValueError("SCF: a share is missing")
    return {"year": 2025, "unit": "percent of families that hold the asset", "rows": out}

# ---------------------------------------------------------------- the model (arithmetic only; covered by --selfcheck)
BAND_FRAC = 0.8     # "busiest years" = every year whose amount is at least this share of the highest year

def boom_weight(a):
    """Share of the people aged a on July 1, 2025 who were born 1946 to 1964. Age a on July 1 is born between July 2 of
    (2024 - a) and July 1 of (2025 - a); half of each birth year sits in each of two ages. So age 60 and age 79 count half."""
    if a == 60 or a == 79: return 0.5
    return 1.0 if 61 <= a <= 78 else 0.0
def weight_61_79(a): return 1.0 if 61 <= a <= 79 else 0.0       # sensitivity: the boundary ages counted whole, one side
def weight_60_78(a): return 1.0 if 60 <= a <= 78 else 0.0       # sensitivity: the boundary ages counted whole, the other side

def surv_at(S, sex, year, age):
    """Share of people aged `age` at the start of Census projection year `year` (July of year-1) who are alive a year later.
    In np2023_a4.csv the column SRAT_x is the survival INTO age x (SRAT_0 is birth to age 0), so a person aged a looks up SRAT_(a+1).
    Checked against the Census Bureau's own projected population in selfcheck and in every run (census_base_check)."""
    tab = S[sex]; y = min(max(year, min(tab)), max(tab))
    return tab[y][min(age + 1, 100)]

QNAME = ["first", "second", "third", "fourth"]
def dfa_base(q):
    """The July 1 nearest the middle of a DFA quarter ('2026:Q3' -> 2026). The model starts there, so nothing is hard-coded to one quarter."""
    y = int(q[:4]); n = int(q[6]); mid = y + (3 * (n - 1) + 1.5) / 12.0
    return int(math.floor(mid - 0.5 + 0.5))
def quarter_words(q): return "%s quarter of %s" % (QNAME[int(q[6]) - 1], q[:4])

def run_model(pop, S, W_musd, households, pop_year=2025, base_year=2026, years=80, hv_owner_k=None, weight=boom_weight, younger=0):
    """pop = {'male': [101], 'female': [101]} on July 1 of pop_year. Returns the year-by-year model from July 1 of base_year.
    Survival: Census projected survival ratio for the period July of (y-1) to June of y, by single year of age and sex.
    `younger` = people die at the rates of people that many years younger (a sensitivity test only)."""
    ages = range(0, 101)
    m0 = {a: pop["male"][a] * weight(a) for a in ages}; f0 = {a: pop["female"][a] * weight(a) for a in ages}
    def look(sex, yr, a): return surv_at(S, sex, yr, max(a - younger, 0))
    def step(d, sex, yr):
        o = {}
        for a, v in d.items():
            if v: na = min(a + 1, 100); o[na] = o.get(na, 0) + v * look(sex, yr, a)
        return o
    m1, f1 = m0, f0
    for yr in range(pop_year + 1, base_year + 1):             # July pop_year to July base_year: age a becomes a + 1
        m1 = step(m1, "male", yr); f1 = step(f1, "female", yr)
    P0 = sum(m0.values()) + sum(f0.values()); M1 = sum(m1.values()); F1 = sum(f1.values()); P1 = M1 + F1
    c = P1 - households                       # pairs: 2c + s = persons, c + s = households
    if c < 0 or M1 - c < 0 or F1 - c < 0: raise ValueError("household pairing impossible: %.0f couples" % c)
    # spread the pairs over single years of age in proportion to the people in each age; spouses are the same age
    cp = {a: c * (m1.get(a, 0) + f1.get(a, 0)) / P1 for a in set(m1) | set(f1)}
    for a in cp:
        if cp[a] > min(m1.get(a, 0), f1.get(a, 0)) + 1e-6: raise ValueError("more pairs than men or women at age %d" % a)
    W = W_musd; res = {k: [] for k in ("year", "alive", "deaths", "goneEnd", "hhEnds", "wInd", "wHh", "homes", "men", "women")}
    sm = {a: 1.0 for a in m1}; sf = {a: 1.0 for a in f1}      # cumulative survival of the people alive at the start, by their age then
    hh_prev = 0.0
    for t in range(years):
        yr_start = base_year + t                                 # July of this year to June of the next
        cen = yr_start + 1                                       # Census projection year label (the period ends in June of this year)
        am = sum(m1[a] * sm[a] for a in m1); af = sum(f1[a] * sf[a] for a in f1)
        for a in m1: sm[a] *= look("male", cen, min(a + t, 100))
        for a in f1: sf[a] *= look("female", cen, min(a + t, 100))
        bm = sum(m1[a] * sm[a] for a in m1); bf = sum(f1[a] * sf[a] for a in f1)
        # households alive at the end of this year (a couple counts until both are gone)
        hh_alive = sum(cp[a] * (1 - (1 - sm[a]) * (1 - sf[a])) + (m1[a] - cp[a]) * sm[a] + (f1[a] - cp[a]) * sf[a] for a in m1)
        ends = households - hh_alive
        res["year"].append(yr_start); res["alive"].append(am + af); res["men"].append(am); res["women"].append(af)
        res["deaths"].append((am + af) - (bm + bf)); res["goneEnd"].append(1 - (bm + bf) / P1)
        res["hhEnds"].append(ends - hh_prev)
        hh_prev = ends
    res["wInd"] = [W * x / P1 for x in res["deaths"]]            # millions of dollars
    res["wHh"] = [W * x / households for x in res["hhEnds"]]
    if hv_owner_k is not None:
        own = hv_owner_k * 1000 * (P1 / P0)                     # owner households with a boomer head, moved to the base date
        res["homes"] = [own * x / households for x in res["hhEnds"]]
        res["ownerHomes"] = own
    res["start"] = {"persons": P1, "men": M1, "women": F1, "households": households, "couples": c, "singles": households - c, "personsAtCount": P0}
    return res

def first_year(res, thr):
    """First model year (the 12 months starting July of that year) at whose end the share gone is at least thr."""
    for y, g in zip(res["year"], res["goneEnd"]):
        if g >= thr: return y
    return None

def peak_window(vals, years, frac=BAND_FRAC):
    mx = max(vals); ys = [y for v, y in zip(vals, years) if v >= frac * mx]
    return ys[0], ys[-1], years[vals.index(mx)]

def cum_reach(vals, years, q):
    tot = sum(vals); run = 0.0
    for v, y in zip(vals, years):
        run += v
        if run >= q * tot: return y
    return None

def summarize(res, frac=BAND_FRAC):
    S = {"bandFrac": frac}
    ys = res["year"]
    S["halfGone"] = first_year(res, 0.5)
    for q in (0.75, 0.9, 0.99): S["gone%d" % round(q * 100)] = first_year(res, q)
    S["peakDeaths"] = ys[res["deaths"].index(max(res["deaths"]))]; S["peakDeathsN"] = max(res["deaths"])
    S["deathsWindow"] = list(peak_window(res["deaths"], ys, frac)[:2])
    for k in ("wInd", "wHh", "homes"):
        if not res.get(k): continue
        lo, hi, pk = peak_window(res[k], ys, frac)
        S[k] = {"peak": pk, "peakValue": max(res[k]), "window": [lo, hi], "total": sum(res[k]),
                "q25": cum_reach(res[k], ys, .25), "q50": cum_reach(res[k], ys, .5), "q75": cum_reach(res[k], ys, .75), "q90": cum_reach(res[k], ys, .9)}
    # the band: the span covering both wealth counts
    lo = min(S["wInd"]["window"][0], S["wHh"]["window"][0]); hi = max(S["wInd"]["window"][1], S["wHh"]["window"][1])
    S["bandWindow"] = [lo, hi]
    return S

# ---------------------------------------------------------------- put it together
HVS_BANDS = [("60 to 64 years", 60, 64), ("65 to 69 years", 65, 69), ("70 to 74 years", 70, 74), ("75 years and over", 75, 100)]
def hvs_boomer_owners(hvs, pop):
    """Households with a householder born 1946 to 1964, in thousands (a calculation): for each Census age band, the households
    (owner, and all) times the boomer share of the people in that band on the population date."""
    tot = {a: pop["male"][a] + pop["female"][a] for a in range(101)}
    out = []; s = 0.0; sa = 0.0
    for lab, lo, hi in HVS_BANDS:
        b = [x for x in hvs["bands"] if x["label"] == lab][0]
        share = sum(tot[a] * boom_weight(a) for a in range(lo, hi + 1)) / sum(tot[a] for a in range(lo, hi + 1))
        out.append({"label": lab, "owners": b["owners"], "boomerShare": round(share, 4), "boomerOwners": round(b["owners"] * share, 1)})
        s += b["owners"] * share; sa += b["total"] * share
    return {"bands": out, "ownerHouseholds": round(s, 0), "allHouseholds": round(sa, 0)}

def census_base_check(base, S):
    """Does the survival table move people forward correctly? The Census Bureau's own projected population aged 60 to 79 in 2025, moved
    forward five years with these ratios, against the same file's projected population aged 65 to 84 in 2030. Both ends come from one
    source, so only migration and rounding should differ. Reading each ratio one age too young shows up here as a gap of about 1%."""
    mine = 0.0
    for sex in ("male", "female"):
        for a in range(60, 80):
            v = base[2025][sex][a]
            for t in range(5): v *= surv_at(S, sex, 2026 + t, a + t)
            mine += v
    c = sum(base[2030]["male"][65:85]) + sum(base[2030]["female"][65:85])
    return {"ours": round(mine), "census": c, "pctDiff": round(100 * (mine / c - 1), 3)}

def estimates_check(pop, base):
    """The population estimate (what the model starts from) against the projection file's own 2025 count of the same ages."""
    a = sum(pop["male"][60:80]) + sum(pop["female"][60:80]); b = sum(base[2025]["male"][60:80]) + sum(base[2025]["female"][60:80])
    return {"estimate": a, "projection": b, "pctDiff": round(100 * (a / b - 1), 3)}

SENS = [("As modelled", {}), ("Ages 61 to 79 counted whole (60 left out)", {"weight": weight_61_79}), ("Ages 60 to 78 counted whole (79 left out)", {"weight": weight_60_78}),
        ("If boomers die like people 2 years younger (a stand-in for wealthier people living longer)", {"younger": 2}), ("If boomers die like people 4 years younger (a stand-in for wealthier people living longer)", {"younger": 4})]
def sensitivity(pop, sv, W, H, own_k, base_year):
    out = []
    for label, kw in SENS:
        r = run_model(pop, sv, W, H, pop_year=pop["year"], base_year=base_year, years=80, hv_owner_k=own_k, **kw); s = summarize(r)
        out.append({"label": label, "halfGone": s["halfGone"], "gone90": s["gone90"], "peakDeaths": s["peakDeaths"], "wInd": s["wInd"]["peak"], "wHh": s["wHh"]["peak"],
                    "band": s["bandWindow"], "wIndQ50": s["wInd"]["q50"], "wHhQ50": s["wHh"]["q50"], "homesPeak": s["homes"]["peak"], "homesWindow": s["homes"]["window"], "homesQ50": s["homes"]["q50"]})
    return out

CRITICAL = ("dfa", "pop", "surv", "proj", "deaths", "hvs")
def build(prev=None):
    prev = prev or {}
    status = {}; B = {}; raw = {}
    def take(key, fn, label):
        try:
            raw[key] = fn(); status[key] = "ok"
        except Exception as e:
            log("FAILED %s: %s" % (label, e)); status[key] = "kept the last published numbers"     # the reason goes to the log, never to the file
    take("dfa", lambda: parse_dfa(get(URL["dfa"])), "DFA")
    take("pop", lambda: parse_pop(get(URL["pop"])), "population")
    take("surv", lambda: parse_surv(get(URL["surv"])), "survival ratios")
    take("proj", lambda: parse_proj(get(URL["proj"])), "projected population")
    take("deaths", lambda: parse_deaths(get(URL["deaths"])), "projected deaths")
    take("hvs", lambda: parse_hvs(get(URL["hvs"])), "HVS")
    take("scf", lambda: parse_scf(get(URL["scf"])), "SCF")
    take("abs", lambda: parse_abs(get(URL["abs"])), "ABS")         # 19 MB, read on every run (a handful of runs a year)
    for k in ("scf", "abs"):
        if k in raw: B[k] = raw[k]
        elif k in prev: B[k] = prev[k]
    if any(k not in raw for k in CRITICAL):
        return None, status                                            # one input of the model failed: the whole file stays as it was
    B["dfa"], B["pop"], B["hvs"] = raw["dfa"], raw["pop"], raw["hvs"]
    sv, pj, dth = raw["surv"], raw["proj"], raw["deaths"]
    g = B["dfa"]["gens"]["BabyBoom"]; q = B["dfa"]["quarters"][-1]; by = dfa_base(q)
    W = g["netWorth"][-1]; H = g["households"][-1]; pyr = B["pop"]["year"]
    own = hvs_boomer_owners(B["hvs"], B["pop"])
    res = run_model(B["pop"], sv, W, H, pop_year=pyr, base_year=by, hv_owner_k=own["ownerHouseholds"], years=80)
    summ = summarize(res)
    n = next((i for i, x in enumerate(res["goneEnd"]) if x >= 0.9995), len(res["year"])) + 2     # keep the years until everyone is gone, and a little after
    n = min(n, len(res["year"]), min(max(pj["byYear"]), max(dth) - 1) - res["year"][0] + 1)
    yrs = res["year"][:n]
    ctx = {"years": yrs, "p2544": [pj["byYear"][y]["p2544"] for y in yrs], "p3049": [pj["byYear"][y]["p3049"] for y in yrs],
           "allDeaths": [dth[y + 1]["all"] for y in yrs], "age80up": [dth[y + 1]["age80up"] for y in yrs]}
    B["model"] = {"unit": {"people": "persons", "wealth": "millions of dollars (prices of the DFA quarter, no growth)", "homes": "owner households"},
                  "baseYear": by, "baseDate": "July 1, %d" % by, "wealthQuarter": q, "wealthWords": quarter_words(q), "countYear": pyr,
                  "wealthNetWorthMusd": W, "households": H, "ownerEstimate": own,
                  "series": {k: [round(x, 5 if k == "goneEnd" else 1) if isinstance(x, float) else x for x in res[k][:n]] for k in
                             ("year", "alive", "men", "women", "deaths", "goneEnd", "hhEnds", "wInd", "wHh", "homes")},
                  "context": ctx, "start": res["start"], "summary": summ,
                  "sensitivity": sensitivity(B["pop"], sv, W, H, own["ownerHouseholds"], by),
                  "crossCheck": census_base_check(pj["base"], sv), "estimateCheck": estimates_check(B["pop"], pj["base"])}
    status["model"] = "ok"
    B["status"] = status
    return B, status

def sanity(B):
    """Asserts on the finished block. Raises on anything that should be impossible."""
    d = B["dfa"]; n = len(d["quarters"])
    assert n >= MIN_QUARTERS, "DFA has only %d quarters" % n
    for g in GENS:
        for k, v in d["gens"][g].items(): assert len(v) == n, "DFA %s %s length" % (g, k)
    for i in (0, n // 2, n - 1):
        tot = sum(d["gens"][g]["netWorth"][i] for g in GENS); b = d["gens"]["BabyBoom"]["netWorth"][i]
        shs = [100 * d["gens"][g]["netWorth"][i] / tot for g in GENS]
        assert abs(sum(shs) - 100) < 1e-6
        assert 0 < b / tot < 1
    m = B["model"]; s = m["series"]
    al = s["alive"]
    assert all(al[i] >= al[i + 1] for i in range(len(al) - 1)), "boomers alive must never go up"
    assert abs(sum(s["deaths"]) + al[-1] - s["deaths"][-1] - al[0]) < 2, "deaths do not account for the people"
    assert abs(sum(s["wInd"]) / m["wealthNetWorthMusd"] - 1) < 0.003, "individual-death wealth does not add up to the whole"
    assert abs(sum(s["wHh"]) / m["wealthNetWorthMusd"] - 1) < 0.003, "household wealth does not add up to the whole"
    assert abs(sum(s["homes"]) / m["ownerEstimate"]["ownerHouseholds"] / 1000 / (m["start"]["persons"] / m["start"]["personsAtCount"]) - 1) < 0.003
    assert 0.995 < s["goneEnd"][-1] <= 1.0 + 1e-9, "the model should reach nearly everyone within its span"
    assert all(0 <= x <= 1 for x in s["goneEnd"])
    ctx = m["context"]
    for k in ("p2544", "p3049", "allDeaths", "age80up"): assert len(ctx[k]) == len(s["year"]), "context length " + k
    st = m["start"]; assert st["couples"] > 0 and st["singles"] > 0
    assert 55e6 < st["personsAtCount"] < 85e6, "boomer headcount outside any plausible range: %s" % st["personsAtCount"]
    # the survival table must reproduce the Census Bureau's own projection to within migration and rounding
    assert abs(m["crossCheck"]["pctDiff"]) < 0.5, "survivors differ from the Census projection by %s%%" % m["crossCheck"]["pctDiff"]
    assert abs(m["estimateCheck"]["pctDiff"]) < 3.0, "population estimate and projection base differ by %s%%" % m["estimateCheck"]["pctDiff"]
    # boomers cannot die more often than everyone does
    assert all(a <= b for a, b in zip(s["deaths"], ctx["allDeaths"])), "boomer deaths exceed all projected deaths"
    a = B["abs"]; assert abs(sum(x["owners"] for x in a["ages"]) - a["reporting"]) < 5

def stable(o):
    return json.dumps(o, sort_keys=True, separators=(",", ":"), ensure_ascii=False)

def load_prev():
    try: return json.load(open(OUT))
    except Exception: return None

def write_if_changed(B):
    prev = load_prev()
    new = dict(B); new["sources"] = SOURCES
    if prev:
        # never replace a good file with a clearly smaller one
        if len(prev.get("dfa", {}).get("quarters", [])) > len(new["dfa"]["quarters"]): raise SystemExit("refusing to shrink the DFA series")
        if stable(prev) == stable(new): log("no change; nothing written"); return False
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w") as f: json.dump(new, f, separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, OUT); log("wrote", OUT, os.path.getsize(OUT), "bytes"); return True


SOURCES = [
    {"id": "dfa", "name": "Federal Reserve Board, Distributional Financial Accounts", "url": URL["dfa_page"], "terms": "Federal Reserve Board web content is in the public domain; cite the Board."},
    {"id": "pop", "name": "U.S. Census Bureau, Population Estimates, single year of age and sex (vintage 2025)", "url": "https://www.census.gov/data/tables/time-series/demo/popest/2020s-national-detail.html", "terms": "U.S. federal government data, public domain; cite the Census Bureau."},
    {"id": "surv", "name": "U.S. Census Bureau, 2023 National Population Projections, tables A4 (survival ratios), D1 (population) and D3 (deaths)", "url": "https://www.census.gov/data/datasets/2023/demo/popproj/2023-popproj.html", "terms": "U.S. federal government data, public domain; cite the Census Bureau."},
    {"id": "hvs", "name": "U.S. Census Bureau, Housing Vacancy Survey, Table 12", "url": "https://www.census.gov/housing/hvs/data/histtabs.html", "terms": "U.S. federal government data, public domain; cite the Census Bureau."},
    {"id": "abs", "name": "U.S. Census Bureau, Annual Business Survey, characteristics of business owners (2024 survey)", "url": "https://www.census.gov/data/tables/2025/econ/abs/2025-abs-characteristics-of-owners.html", "terms": "U.S. federal government data, public domain; cite the Census Bureau."},
    {"id": "scf", "name": "Federal Reserve Board, Survey of Consumer Finances 2025, bulletin tables", "url": "https://www.federalreserve.gov/econres/scfindex.htm", "terms": "Federal Reserve Board web content is in the public domain; cite the Board."},
]

# ---------------------------------------------------------------- selfcheck
def selfcheck():
    ok = 0
    def chk(cond, msg):
        nonlocal ok
        assert cond, "SELFCHECK FAILED: " + msg
        ok += 1
    # boomer weights: ages 60 and 79 half, 61 to 78 whole; together they are 19 birth years of people
    w = sum(boom_weight(a) for a in range(101)); chk(abs(w - 19) < 1e-9, "weights add to 19 birth years, got %s" % w)
    chk(boom_weight(59) == 0 and boom_weight(80) == 0, "outside weights")
    # THE OFF-BY-ONE: SRAT_x is survival into age x. A person aged 70 must be moved with SRAT_71, never SRAT_70.
    T = {"male": {y: [0.5 + a / 1000.0 for a in range(101)] for y in range(2023, 2101)}, "female": {y: [0.5 + a / 1000.0 for a in range(101)] for y in range(2023, 2101)}}
    chk(abs(surv_at(T, "male", 2030, 70) - 0.571) < 1e-12, "a person aged 70 uses SRAT_71, got %s" % surv_at(T, "male", 2030, 70))
    chk(abs(surv_at(T, "female", 2030, 100) - 0.6) < 1e-12, "age 100 and over uses SRAT_100")
    one = {"male": [0] * 101, "female": [0] * 101}; one["male"][70] = 1000.0; one["female"][70] = 1000.0
    r1 = run_model(one, T, 1.0, 1100.0, pop_year=2025, base_year=2026, years=2, weight=lambda a: 1.0)
    chk(abs(r1["start"]["men"] - 1000 * 0.571) < 1e-6, "one step moves 1000 people aged 70 to 571 aged 71, got %s" % r1["start"]["men"])
    # the Census-base test passes on a world built to follow the rule, and fails when the table is read one age too young
    base = {2025: {"male": [1000.0] * 101, "female": [1000.0] * 101}, 2030: {"male": [0.0] * 101, "female": [0.0] * 101}}
    for sex in ("male", "female"):
        for a in range(65, 85):
            v = 1000.0
            for t in range(5): v *= T[sex][2026 + t][min(a - 5 + t + 1, 100)]
            base[2030][sex][a] = v
    chk(abs(census_base_check(base, T)["pctDiff"]) < 1e-6, "census_base_check agrees with a world that follows the rule")
    wrong = {"male": {y: [T["male"][y][max(a - 1, 0)] for a in range(101)] for y in T["male"]}, "female": {y: [T["female"][y][max(a - 1, 0)] for a in range(101)] for y in T["female"]}}
    chk(abs(census_base_check(base, wrong)["pctDiff"]) > 0.3, "census_base_check catches a table read one age too young")
    # an infant-survival ratio sits in SRAT_0 and must never be used for a person already born
    chk(surv_at({"male": {2026: [0.9953] + [0.9999] * 100}, "female": {2026: [0.9953] + [0.9999] * 100}}, "male", 2026, 0) == 0.9999, "age 0 moves with SRAT_1")
    # dates come from the data, not from one quarter
    chk(dfa_base("2026:Q3") == 2026 and dfa_base("2026:Q4") == 2026 and dfa_base("2027:Q1") == 2027 and dfa_base("2027:Q2") == 2027, "nearest July 1")
    chk(quarter_words("2026:Q3") == "third quarter of 2026", "quarter words")
    # toy world: flat survival 0.9 for everyone, ages 60 to 79 only
    pop = {"male": [0] * 101, "female": [0] * 101}
    for a in range(60, 80): pop["male"][a] = 450; pop["female"][a] = 550
    S = {"male": {y: [0.9] * 101 for y in range(2023, 2101)}, "female": {y: [0.9] * 101 for y in range(2023, 2101)}}
    r = run_model(pop, S, 1000.0, 10000.0, years=70, hv_owner_k=4.0)
    chk(abs(sum(r["deaths"]) + r["alive"][-1] - r["deaths"][-1] - r["alive"][0]) < 1e-6, "deaths + survivors = start")
    chk(all(r["alive"][i] >= r["alive"][i + 1] for i in range(len(r["alive"]) - 1)), "monotone survival")
    chk(abs(sum(r["wInd"]) - 1000.0) < 1000 * 0.002, "individual wealth adds to the whole: %s" % sum(r["wInd"]))
    chk(abs(sum(r["wHh"]) - 1000.0) < 1000 * 0.002, "household wealth adds to the whole: %s" % sum(r["wHh"]))
    chk(abs(r["start"]["couples"] + r["start"]["singles"] - 10000.0) < 1e-6, "couples + singles = households")
    chk(abs(2 * r["start"]["couples"] + r["start"]["singles"] - r["start"]["persons"]) < 1e-6, "2 x couples + singles = persons")
    # households end later than persons die: at every date, share of households ended <= share of persons gone
    run_p = 0; run_h = 0; late = True
    for i in range(len(r["year"])):
        run_p += r["deaths"][i] / r["start"]["persons"]; run_h += r["hhEnds"][i] / 10000.0
        if run_h > run_p + 1e-9: late = False
    chk(late, "households can not end before the people in them")
    # with 0.9 survival the half-gone year is when 0.9^n <= .5 -> n = 7 (0.478), the 7th year is the first with >= 50% gone
    s = summarize(r); chk(s["halfGone"] == 2026 + 6, "half gone year in the toy world is %s" % s["halfGone"])
    chk(s["wHh"]["peak"] >= s["wInd"]["peak"], "household peak is not before the individual peak")
    # people who die like people two years younger live longer, so everything moves later
    ry = run_model(pop, T, 1000.0, 10000.0, years=70, hv_owner_k=4.0, younger=2); rn = run_model(pop, T, 1000.0, 10000.0, years=70, hv_owner_k=4.0)
    chk(first_year(ry, 0.5) >= first_year(rn, 0.5), "dying like younger people never moves the half-gone year earlier")
    chk(cum_reach([1, 1, 1, 1], [10, 11, 12, 13], .5) == 11, "cum_reach")
    chk(peak_window([1, 9, 10, 9.5, 2], [0, 1, 2, 3, 4], 0.9) == (1, 3, 2), "peak window")
    chk(peak_window([1, 8, 10, 9.5, 2], [0, 1, 2, 3, 4]) == (1, 3, 2), "peak window at the default share")
    # readers refuse a changed layout
    for fn, blob, nm in ((parse_pop, b"SEX,AGE,POPESTIMATE2024\n0,0,1\n", "pop"), (parse_surv, b"NATIVITY,SEX,GROUP,YEAR\n0,1,0,2026\n", "surv"),
                         (parse_proj, b"SEX,YEAR\n0,2026\n", "proj"), (parse_deaths, b"SEX,YEAR\n0,2026\n", "deaths")):
        try: fn(blob); chk(False, nm + " reader accepted a wrong header")
        except ValueError: chk(True, nm)
    try: read_csv(b"Date,Category,Net worth\n", DFA_SIMPLE, "x"); chk(False, "dfa accepted a short header")
    except ValueError: chk(True, "dfa header")
    # the xlsx reader reads a tiny workbook it builds itself
    b = io.BytesIO(); z = zipfile.ZipFile(b, "w")
    z.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="T" sheetId="1" r:id="rId1"/></sheets></workbook>')
    z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
    z.writestr("xl/worksheets/sheet1.xml", '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>hi</t></is></c><c r="B1"><v>5</v></c></row></sheetData></worksheet>')
    z.close(); got = xlsx_sheets(b.getvalue())
    chk(got == {"T": [{"A": "hi", "B": "5"}]}, "xlsx reader")
    try: parse_hvs(b.getvalue()); chk(False, "hvs accepted a stranger")
    except Exception: chk(True, "hvs guard")
    try: parse_scf(b.getvalue()); chk(False, "scf accepted a stranger")
    except Exception: chk(True, "scf guard")
    # percentages and number parsing
    chk(num("1,234") == 1234.0 and num("NA") is None and num("") is None, "num")
    # stable(): key order and rounding noise do not count as a change
    chk(stable({"b": 1, "a": [1, 2]}) == stable({"a": [1, 2], "b": 1}), "stable")
    print("selfcheck passed: %d checks" % ok)

def main():
    if "--selfcheck" in sys.argv: selfcheck(); return
    prev = load_prev()
    B, status = build(prev)
    if B is None:
        # an input of the model failed: publish nothing new, so new Fed numbers never sit beside an old model
        log("an input failed (%s); the file stays as it was" % ", ".join("%s: %s" % kv for kv in status.items() if kv[1] != "ok"))
        sys.exit(1 if not prev else 0)
    if "dfa" not in B or "model" not in B or "abs" not in B or "scf" not in B:
        log("a needed source is missing and there is no earlier file; nothing written"); sys.exit(1 if not prev else 0)
    sanity(B)
    write_if_changed(B)

if __name__ == "__main__":
    main()
