#!/usr/bin/env python3
"""Writes data/ai-boom.json for research/ai-boom.html. Standard library only.

  python3 -B research-src/ai-boom/fetch.py [--selfcheck]

Sources, public and free, no key:
  SEC   XBRL company facts, one file per S&P 500 company: data.sec.gov/api/xbrl/companyfacts/CIK##########.json
        (capital spending, revenue, cash from operations, buybacks, dividends, debt and stock issued, depreciation,
        long-term debt, remaining performance obligations). Ticker to CIK: www.sec.gov/files/company_tickers.json.
        User-Agent "Market Moods office@humblebusinessconsulting.com" (env SEC_UA), requests spaced 0.4 s apart.
  BEA   National accounts flat files, apps.bea.gov/national/Release/TXT/NipaDataQ.txt and NipaDataA.txt:
        GDP (A191RC), information processing equipment (Y034RC), software (B985RC), nonresidential fixed investment
        (A008RC), contributions to real GDP growth (Y034RY, B985RY; GDP growth A191RL), communication equipment
        (C275RC), aircraft (C281RC), data center structures (LA001282), and spending anchors (DGOERC gasoline and other
        energy goods, DNMVRC new motor vehicles, A824RC national defense).
  Census Construction spending, private, seasonally adjusted annual rate: www.census.gov/construction/c30/xlsx/privsatime.xlsx
        (Data center, General office, Electric power, Computer/electronic/electrical manufacturing).
        City populations: www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv
  EIA   Electric Power Monthly, www.eia.gov/electricity/monthly/xls/table_5_01.xlsx (sales of electricity by sector)
        and table_6_01.xlsx (generating capacity added in the past 12 months).
  Yahoo query1.finance.yahoo.com/v8/finance/chart/{SYM}?interval=1mo  month-end closes since Nov 2022 for every
        S&P 500 company (8 s timeout, one try, 0.3 s pause, stops after 60 failures).
  This site: data/companies.json (S&P 500 list and market value); research-src/ai-boom/companies.json (the AI list)
        and facts.json (hand-checked quotes from filings and publications).

A source that fails keeps its last published block. A block that comes back empty is never written. The file is
written only when something changed.
"""
import csv, gzip, hashlib, io, json, os, re, sys, time, urllib.error, urllib.request, zipfile
import xml.etree.ElementTree as XET
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "ai-boom.json")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("AIB_CACHE") or os.path.expanduser("~/marketmoods-ai-boom/cache")
FIRST = (2015, 1)
BROWSER = "Mozilla/5.0 (compatible; MarketMoods research)"

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = [0.0]
def get(url, max_age=None, ua=SEC_UA, pause=0.4, tries=3, timeout=90):
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest()) if os.path.isdir(CACHE) else None
    if p and os.path.exists(p) and (max_age is None or time.time() - os.path.getmtime(p) < max_age): return open(p, "rb").read()
    last = None
    for i in range(tries):
        try:
            wait = pause - (time.time() - _last[0])
            if wait > 0: time.sleep(wait)
            _last[0] = time.time()
            req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                b = r.read()
                if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
            if p: open(p, "wb").write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            last = e
        except Exception as e:
            last = e
        if i < tries - 1: time.sleep(2 + 4 * i)
    raise last

# ---------- quarter arithmetic (same rules as research-src/buybacks/fetch.py) ----------
def D(s): return date.fromisoformat(s)
def days(a, b): return (D(b) - D(a)).days
def near(a, b, tol=7): return a is not None and b is not None and abs((D(a) - D(b)).days) <= tol

def latest(facts):
    xs = sorted((x for x in facts if str(x.get("form", "")).startswith("10-")), key=lambda x: x["filed"], reverse=True)
    best = {}
    for x in xs:
        k = (x.get("start"), x["end"])
        if k in best: continue
        if k[0] and any(o[0] and near(o[0], k[0]) and near(o[1], k[1]) for o in best): continue
        best[k] = x["val"]
    return best

def qlen(n): return 80 <= n <= 100 or 110 <= n <= 114

def quarters(per):
    q, by = {}, {}
    for (s, e), v in per.items():
        if s and days(s, e) <= 380: by.setdefault(s, []).append((e, v))
    for s, L in by.items():
        L.sort()
        for (e1, v1), (e2, v2) in zip(L, L[1:]):
            if qlen(days(e1, e2)): q[e2] = ((D(e1) + timedelta(days=1)).isoformat(), v2 - v1)
    for (s, e), v in per.items():
        if s and qlen(days(s, e)) and not any(near(e, x) for x in q): q[e] = (s, v)
    return q

def calq(end):
    m = D(end) - timedelta(days=45)
    return f"{m.year}Q{(m.month - 1) // 3 + 1}"

def nextq(k):
    y, q = int(k[:4]), int(k[5]) + 1
    return f"{y + 1}Q1" if q == 5 else f"{y}Q{q}"

def place(ends):
    nat = {}
    for e in sorted(ends): nat.setdefault(calq(e), []).append(e)
    out = {}
    for k, L in nat.items():
        out[L[0]] = k
        if len(L) == 2 and nextq(k) not in nat: out[L[1]] = nextq(k)
    return out

def merged(g, names):
    out = {}
    for t in names:
        f = g.get(t)
        if not f or "USD" not in f["units"]: continue
        for k, v in latest(f["units"]["USD"]).items():
            if k not in out and not any(o[0] and k[0] and near(o[0], k[0]) and near(o[1], k[1]) for o in out): out[k] = v
    return out

def year_ok(per, q):
    bad = set()
    for (s, e), v in per.items():
        if not s or not 350 <= days(s, e) <= 380: continue
        inyr = [x for x in q if days(s, x) >= 60 and days(x, e) >= -7]
        if len(inyr) != 4: continue
        if abs(sum(q[x][1] for x in inyr) - v) > max(5e6, 0.01 * abs(v)): bad.update(inyr)
    return bad

def series(g, names, nonneg=True, fill=()):
    """{fiscal quarter end: value} built from year-to-date filings; a line missing from a filed cash-flow statement
    (fill) is zero; quarters of a year that does not add up are dropped; a negative payment is dropped."""
    M = merged(g, names)
    if not M and not fill: return {}
    for k in fill:
        if not any(o[0] and near(o[0], k[0]) and near(o[1], k[1]) for o in M): M[k] = 0
    q = quarters(M); bad = year_ok(M, q)
    return {e: v for e, (st, v) in q.items() if e not in bad and not (nonneg and v < 0)}

def instants(g, names, most=False):
    """[(date, value)] point-in-time balances: the first tag with a non-zero value on each date, or with most=True the
    largest of the tags (debt is tagged under several names; the largest tagged total is used)."""
    out = {}
    for t in names:
        f = g.get(t)
        if not f or "USD" not in f["units"]: continue
        for (s, e), v in latest(f["units"]["USD"]).items():
            if s or not v: continue
            if e not in out or (most and v > out[e]): out[e] = v
    return sorted(out.items())

def qlist(first, last):
    y, q = first; out = []
    while (y, q) <= last:
        out.append(f"{y}Q{q}"); q += 1
        if q == 5: y, q = y + 1, 1
    return out

CAPEX = ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsForCapitalImprovements", "PaymentsToDevelopRealEstateAssets"]
REV = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet"]
OCF = ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"]
BUY = ["PaymentsForRepurchaseOfCommonStock", "PaymentsForRepurchaseOfEquity"]
DIV = ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends", "PaymentsOfOrdinaryDividends"]
DEBT = ["ProceedsFromIssuanceOfLongTermDebt", "ProceedsFromIssuanceOfSeniorLongTermDebt", "ProceedsFromIssuanceOfUnsecuredDebt", "ProceedsFromDebtNetOfIssuanceCosts", "ProceedsFromIssuanceOfDebt"]
REPAY = ["RepaymentsOfLongTermDebt", "RepaymentsOfSeniorDebt", "RepaymentsOfDebt", "RepaymentsOfUnsecuredDebt"]
STOCK = ["ProceedsFromIssuanceOfCommonStock"]
PREF = ["ProceedsFromIssuanceOfConvertiblePreferredStock", "ProceedsFromIssuanceOfPreferredStockAndPreferenceStock"]
DA = ["DepreciationDepletionAndAmortization", "DepreciationAmortizationAndAccretionNet", "DepreciationAndAmortization", "Depreciation"]
FLEASE = ["RightOfUseAssetObtainedInExchangeForFinanceLeaseLiability"]
LTD = ["LongTermDebt", "LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations", "DebtLongtermAndShorttermCombinedAmount"]
RPO = ["RevenueRemainingPerformanceObligation"]
LINES = {"capex": CAPEX, "rev": REV, "ocf": OCF, "buy": BUY, "div": DIV, "debt": DEBT, "repay": REPAY, "stock": STOCK, "pref": PREF, "da": DA, "flease": FLEASE}
CASHLINES = ("buy", "div", "debt", "repay", "stock", "pref")   # lines a company leaves out when they are zero

def company_quarters(g):
    """{line: {calendar quarter: value}} for one company, all lines placed by one calendar for the company."""
    cf = [k for k in merged(g, OCF) if k[0]]
    S = {}
    for line, tags in LINES.items():
        S[line] = series(g, tags, nonneg=line not in ("ocf", "rev"), fill=cf if line in CASHLINES else ())
    pl = place(set(S["ocf"]) | set(S["capex"]) | set(S["rev"]))
    return {line: {pl[e]: v for e, v in s.items() if e in pl} for line, s in S.items()}

def mil(v): return None if v is None else round(v / 1e6)

# ---------- SEC ----------
def sec_block(C, lst):
    tk = json.loads(get("https://www.sec.gov/files/company_tickers.json", max_age=7 * 86400))
    cikOf = {}
    for v in tk.values(): cikOf.setdefault(v["ticker"].upper().replace(".", "-"), v["cik_str"])
    co = {}
    for c in C:
        k = cikOf.get(c["s"].upper())
        if not k: log("no CIK for", c["s"]); continue
        if k in co: co[k]["cap"] = max(co[k]["cap"], c.get("cap") or 0); continue   # a second share class: the list gives each class the whole company's value
        co[k] = {"s": c["s"], "n": re.sub(r" \(Class [A-Z]\)", "", c["n"]), "sec": c.get("sec"), "cap": c.get("cap") or 0}
    raw, fails = {}, 0
    for i, k in enumerate(sorted(co)):
        try:
            f = json.loads(get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{k:010d}.json", max_age=5 * 86400))["facts"]
            raw[k] = f.get("us-gaap", {})
        except Exception as e:
            fails += 1; log("companyfacts", co[k]["s"], repr(e))
            if fails > 60: raise ValueError("too many SEC failures")
        if i % 100 == 99: log(i + 1, "companies read")
    per = {k: company_quarters(g) for k, g in raw.items()}
    allq = sorted({q for v in per.values() for q in v["ocf"]})
    lastq = max(q for q in allq if sum(1 for v in per.values() if q in v["ocf"]) >= 0.85 * len(per))
    Q = qlist(FIRST, (int(lastq[:4]), int(lastq[5])))
    layer = {c["s"]: c for c in lst["companies"]}
    # every S&P 500 company: name, sector, market value ($B), capex and revenue over its latest four calendar quarters
    def last4(P, line):
        ks = [q for q in Q[-5:] if q in P[line]]
        ks = ks[-4:]
        if len(ks) == 4 and ks[-1] >= Q[-2] and all(nextq(a) == b for a, b in zip(ks, ks[1:])): return sum(P[line][q] for q in ks), ks[-1]
        return None, None
    allrows = []
    for k, c in co.items():
        r = [c["s"], c["n"], c["sec"], round(c["cap"] / 1e9, 1)]
        if k in per:
            cx, cq = last4(per[k], "capex"); rv, rq = last4(per[k], "rev")
            r += [mil(cx), mil(rv), cq or rq]
        else: r += [None, None, None]
        allrows.append(r)
    allrows.sort(key=lambda r: -r[3])
    # the listed companies: full quarterly history
    rows = []
    byS = {c["s"]: k for k, c in co.items()}
    for c in lst["companies"]:
        if c.get("ref"):
            rows.append({"s": c["s"], "n": c["n"], "layer": c["layer"], "why": c["why"], "ref": True, "src": c["src"], "form": c.get("form"), "period": c.get("period")}); continue
        k = byS.get(c["s"])
        if k is None or k not in per: log("listed company missing:", c["s"]); continue
        P = per[k]; g = raw[k]
        r = {"s": c["s"], "n": co[k]["n"], "layer": c["layer"], "why": c["why"], "cik": k, "cap": round(co[k]["cap"] / 1e9, 1),
             "src": c.get("src") or f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={k:010d}&type=10-K", "form": c.get("form"), "period": c.get("period")}
        for line in LINES: r[line] = [mil(P[line].get(q)) for q in Q]
        r["ltd"] = [[d, mil(v)] for d, v in instants(g, LTD, most=True) if d >= "2015-01-01"]
        r["rpo"] = [[d, mil(v)] for d, v in instants(g, RPO) if d >= "2018-01-01"]
        rows.append(r)
    # fixed set for an S&P 500 capital-spending total: companies with capex in every quarter from 2019Q1
    span = [q for q in Q if q >= "2019Q1"]
    keep = [k for k, P in per.items() if all(q in P["capex"] for q in span)]
    if len(keep) < 250: raise ValueError(f"capex fixed set only {len(keep)}")
    spend = {byS[c["s"]] for c in lst["companies"] if c["layer"] == "spend" and c["s"] in byS}
    sp = {"from": span[0], "set": len(keep), "all": [round(sum(per[k]["capex"][q] for k in keep) / 1e9, 2) for q in span],
          "five": [round(sum(per[k]["capex"][q] for k in keep if k in spend) / 1e9, 2) for q in span], "fiveIn": len(spend & set(keep))}
    return {"quarters": Q, "lastQ": lastq, "rows": rows, "all": allrows, "sp": sp}

# ---------- BEA ----------
def bea_file(name):
    b = get("https://apps.bea.gov/national/Release/TXT/" + name, max_age=86400, ua=BROWSER, pause=0.5, timeout=180)
    want = {}
    for ln in b.decode("utf-8", "ignore").splitlines()[1:]:
        p = ln.split(",", 2)
        if len(p) == 3: want.setdefault(p[0], {})[p[1]] = float(p[2].strip('"').replace(",", ""))
    return want

def bea_block():
    Qd = bea_file("NipaDataQ.txt"); Ad = bea_file("NipaDataA.txt")
    qc = ["A191RC", "Y034RC", "B985RC", "A008RC", "Y034RY", "B985RY", "A191RL", "DGOERC", "DNMVRC", "A824RC"]
    per = sorted(p for p in Qd["A191RC"] if p >= "2015Q1")
    q = {"t": per}
    for c in qc:
        q[c] = [Qd.get(c, {}).get(p) for p in per]
        if q[c][-1] is None: raise ValueError("BEA series missing latest quarter: " + c)
    yrs = sorted(Ad["A191RC"])
    a = {"t": [int(y) for y in yrs]}
    for c in ["A191RC", "Y034RC", "B985RC", "C275RC", "C281RC", "LA001282"]: a[c] = [Ad.get(c, {}).get(y) for y in yrs]
    return {"q": q, "a": a}

# ---------- xlsx ----------
N = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
def xlsx_rows(b):
    z = zipfile.ZipFile(io.BytesIO(b))
    ss = ["".join(t.itertext()) for t in XET.fromstring(z.read("xl/sharedStrings.xml")).iter(N + "si")]
    out = []
    for r in XET.fromstring(z.read("xl/worksheets/sheet1.xml")).iter(N + "row"):
        row = {}
        for c in r.iter(N + "c"):
            col = re.match("[A-Z]+", c.get("r")).group(); v = c.find(N + "v")
            if v is not None: row[col] = ss[int(v.text)] if c.get("t") == "s" else v.text
        out.append(row)
    return out

MON = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
def census_month(s):
    m = re.match(r"([A-Z][a-z]{2})-(\d\d)", s or "")
    return f"20{m.group(2)}-{MON[m.group(1)]:02d}" if m else None

def census_block():
    R = xlsx_rows(get("https://www.census.gov/construction/c30/xlsx/privsatime.xlsx", max_age=86400, ua=BROWSER, pause=0.5))
    hdr = next(r for r in R if r.get("A") == "Date")
    col = {}
    for k, v in hdr.items():
        v = v.strip()
        if v == "Data center": col["dc"] = k
        elif v == "General" and "dc" not in col: col["office"] = k
        elif v == "Electric": col["elec"] = k
        elif v.startswith("Computer/"): col["chipsMfg"] = k
    if len(col) != 4: raise ValueError("Census columns changed: " + repr(col))
    pts = []
    for r in R:
        m = census_month(r.get("A"))
        if m and r.get(col["dc"]): pts.append((m, r))
    pts.sort()
    out = {"m": [p[0] for p in pts], "prelim": [p[0] for p in pts if p[1]["A"].endswith("p")]}
    for k, c in col.items(): out[k] = [round(float(r[c]) / 1000, 2) if r.get(c) not in (None, "", "(S)") else None for _, r in pts]
    return out

def eia_block():
    R = xlsx_rows(get("https://www.eia.gov/electricity/monthly/xls/table_5_01.xlsx", max_age=86400, ua=BROWSER, pause=0.5))
    title = " ".join(r.get("A", "") for r in R[:2])
    ann, roll, sec = [], [], None
    for r in R:
        a = r.get("A", "")
        if a.startswith("Annual Totals"): sec = "a"; continue
        if a.startswith("Rolling 12"): sec = "r"; rl = a; continue
        if re.fullmatch(r"\d{4}", a) and sec and r.get("C"):
            (ann if sec == "a" else roll).append([int(a), round(float(r["C"]) / 1000), round(float(r["F"]) / 1000)])
        elif a and not re.fullmatch(r"\d{4}", a): sec = None
    if not ann or not roll: raise ValueError("EIA 5.1 layout changed")
    m = re.search(r"Ending in (\w+)", rl); rollTo = m.group(1) if m else ""
    R6 = xlsx_rows(get("https://www.eia.gov/electricity/monthly/xls/table_6_01.xlsx", max_age=86400, ua=BROWSER, pause=0.5))
    t6 = R6[0].get("A", "")
    add = []
    for r in R6:
        a = (r.get("A") or "").strip()
        if r.get("B") == "Utility Scale Facilities" and a.startswith("...") and not a.startswith("......") and r.get("I") not in (None, " "):
            add.append([a.strip(". "), round(float(r["I"]))])
    seen = {}
    for k, v in add: seen.setdefault(k, v)
    add = [[k, v] for k, v in seen.items()]
    tot = sum(v for k, v in add)
    if not add: raise ValueError("EIA 6.1 layout changed")
    return {"title": title.strip(), "ann": ann, "roll": roll[-2:], "rollTo": rollTo, "add": add, "addAll": tot, "addTitle": t6}

# ---------- Census cities ----------
CITIES = [("New York city", "New York"), ("Los Angeles city", "California"), ("Chicago city", "Illinois"), ("Houston city", "Texas"),
          ("Phoenix city", "Arizona"), ("Philadelphia city", "Pennsylvania"), ("Dallas city", "Texas"), ("Austin city", "Texas"),
          ("Columbus city", "Ohio"), ("Seattle city", "Washington"), ("Denver city", "Colorado"), ("Boston city", "Massachusetts"),
          ("Detroit city", "Michigan"), ("Portland city", "Oregon"), ("Atlanta city", "Georgia"), ("Miami city", "Florida"),
          ("Minneapolis city", "Minnesota"), ("Pittsburgh city", "Pennsylvania"), ("Cincinnati city", "Ohio"), ("Salt Lake City city", "Utah"),
          ("Des Moines city", "Iowa"), ("Boise City city", "Idaho"), ("Ann Arbor city", "Michigan"), ("Santa Fe city", "New Mexico"),
          ("Burlington city", "Vermont"), ("Bozeman city", "Montana"), ("Juneau city and borough", "Alaska"), ("Montpelier city", "Vermont"),
          ("Aspen town", "Colorado"), ("Key West city", "Florida"), ("Tulsa city", "Oklahoma"), ("Omaha city", "Nebraska"),
          ("Spokane city", "Washington"), ("Savannah city", "Georgia"), ("Fargo city", "North Dakota"), ("Flagstaff city", "Arizona")]
def cities_block():
    b = get("https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv", max_age=30 * 86400, ua=BROWSER, pause=0.5, timeout=180)
    want = set(CITIES); out = {}; us = 0
    for r in csv.DictReader(io.StringIO(b.decode("latin-1"))):
        k = (r["NAME"], r["STNAME"])
        if r["SUMLEV"] in ("162", "061", "071") and k in want and k not in out: out[k] = int(r["POPESTIMATE2025"])
        if r["SUMLEV"] == "040": us = us + int(r["POPESTIMATE2025"])
    L = [[re.sub(r" (city and borough|city|town)$", "", n).replace("Boise City", "Boise") + (", " + st if st else ""), v] for (n, st), v in out.items()]
    if len(L) < 20: raise ValueError("too few cities: %d" % len(L))
    if not 3e8 < us < 4e8: raise ValueError("U.S. total looks wrong: %d" % us)
    return {"year": 2025, "us": us, "list": sorted(L, key=lambda x: x[1])}

# ---------- Yahoo: month-end prices for the market-value share ----------
def yahoo_block(C, old):
    p1 = int(datetime(2022, 10, 15, tzinfo=timezone.utc).timestamp()); p2 = int(time.time()) // 86400 * 86400 + 86400   # whole days, so the cache key holds for the day
    px, fails = {}, 0
    syms = sorted({c["s"] for c in C})
    for s in syms:
        if fails >= 60: break
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{s}?interval=1mo&period1={p1}&period2={p2}"
        try:
            j = json.loads(get(url, max_age=12 * 3600, ua=BROWSER, pause=0.3, tries=1, timeout=8))["chart"]["result"][0]
            ts, cl = j["timestamp"], j["indicators"]["quote"][0]["close"]
            px[s] = {datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m"): v for t, v in zip(ts, cl) if v}
            px[s]["_last"] = j["meta"].get("regularMarketPrice") or [v for v in cl if v][-1]
        except Exception as e:
            fails += 1; log("yahoo", s, repr(e)[:80])
    if len(px) < 0.9 * len(syms): raise ValueError(f"yahoo: only {len(px)} of {len(syms)}")
    return px

def mkt_block(C, lst, px):
    """Each company's market value in month m is estimated as today's market value x (its price at the end of m /
    its price now). Only companies with a price for every month since Nov 2022 are used, so the set never changes."""
    cnt = {}
    for v in px.values():
        for k in v:
            if k != "_last" and k >= "2022-11": cnt[k] = cnt.get(k, 0) + 1
    months = sorted(m for m, n in cnt.items() if n >= 0.9 * len(px))
    if not months or months[0] != "2022-11": raise ValueError("no November 2022 prices")
    # one entry per company: where the list has two share classes (Alphabet, Fox, News Corp) each carries the whole
    # company's market value, so only the class with the larger value is kept
    cap, seen = {}, {}
    for c in sorted(C, key=lambda c: -(c.get("cap") or 0)):
        nm = re.sub(r" \(Class [A-Z]\)", "", c["n"])
        if nm in seen: continue
        seen[nm] = c["s"]; cap[c["s"]] = c.get("cap") or 0
    C = [c for c in C if c["s"] in cap]
    full = [c["s"] for c in C if c["s"] in px and all(m in px[c["s"]] for m in months)]
    out = {"months": months, "set": len(full), "of": len(C), "total": [], "layers": {}, "gain": {}}
    lay = {c["s"]: c["layer"] for c in lst["companies"] if not c.get("ref")}
    def val(s, m): return cap[s] * px[s][m] / px[s]["_last"]
    for m in months:
        out["total"].append(round(sum(val(s, m) for s in full) / 1e9, 1))
    for L in {l for l in lay.values()}:
        out["layers"][L] = [round(sum(val(s, m) for s in full if lay.get(s) == L) / 1e9, 1) for m in months]
    out["missing"] = sorted(s for s in lay if s not in full and s in cap)
    first, now = months[0], months[-1]
    g = {s: cap[s] - val(s, first) for s in full}
    tot = sum(g.values())
    out["gain"] = {"total": round(tot / 1e9, 1), "layers": {L: round(sum(v for s, v in g.items() if lay.get(s) == L) / 1e9, 1) for L in out["layers"]},
                   "top": [[s, round(v / 1e9, 1)] for s, v in sorted(g.items(), key=lambda x: -x[1])[:12]]}
    return out

# ---------- build ----------
def build(old):
    Cj = json.load(open(os.path.join(ROOT, "data", "companies.json")))
    C = Cj["companies"]; capAt = Cj.get("generated_at")
    if isinstance(capAt, (int, float)): capAt = datetime.fromtimestamp(capAt / (1000 if capAt > 1e11 else 1), timezone.utc).strftime("%Y-%m-%d")
    lst = json.load(open(os.path.join(HERE, "companies.json")))
    facts = json.load(open(os.path.join(HERE, "facts.json")))
    hsus = json.load(open(os.path.join(HERE, "hsus.json")))   # static: hand-read from the 1975 book, see README
    out = {"capAt": str(capAt)[:10], "rule": lst["rule"], "layers": lst["layers"], "facts": facts, "hsus": hsus}
    for name, fn in (("sec", lambda: sec_block(C, lst)), ("bea", bea_block), ("census", census_block), ("eia", eia_block), ("cities", cities_block),
                     ("mkt", lambda: mkt_block(C, lst, yahoo_block(C, old)))):
        try:
            out[name] = fn()
            if not out[name]: raise ValueError("empty")
        except Exception as e:
            log(name, "failed, keeping the last published block:", repr(e))
            if old.get(name): out[name] = old[name]
            else: raise
    return out

def selfcheck():
    F = [{"start": "2024-01-01", "end": "2024-03-31", "val": 10, "filed": "2024-05-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-06-30", "val": 25, "filed": "2024-08-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-09-30", "val": 45, "filed": "2024-11-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-12-31", "val": 70, "filed": "2025-02-01", "form": "10-K"},
         {"start": "2024-01-01", "end": "2024-06-30", "val": 27, "filed": "2025-08-01", "form": "10-Q"},
         {"start": "2024-01-01", "end": "2024-12-31", "val": 99, "filed": "2025-02-01", "form": "8-K"}]
    P = latest(F); q = quarters(P)
    assert P[("2024-01-01", "2024-06-30")] == 27 and P[("2024-01-01", "2024-12-31")] == 70
    assert [q[e][1] for e in sorted(q)] == [10, 17, 18, 25] and sum(q[e][1] for e in q) == 70
    assert calq("2024-01-28") == "2023Q4" and calq("2024-03-31") == "2024Q1" and nextq("2025Q4") == "2026Q1"
    # tag renamed mid-year: six months under the new tag minus three under the old
    gg = {"A": {"units": {"USD": [{"start": "2024-01-01", "end": "2024-03-31", "val": 5, "filed": "2024-05-01", "form": "10-Q"}]}},
          "B": {"units": {"USD": [{"start": "2024-01-01", "end": "2024-06-30", "val": 12, "filed": "2024-08-01", "form": "10-Q"}]}}}
    assert series(gg, ["A", "B"])["2024-06-30"] == 7
    # a line missing from filed statements is zero; a full-year-only figure lands in Q4
    ga = {"A": {"units": {"USD": [{"start": "2024-01-01", "end": "2024-12-31", "val": 40, "filed": "2025-02-01", "form": "10-K"}]}}}
    fl = [("2024-01-01", "2024-03-31"), ("2024-01-01", "2024-06-30"), ("2024-01-01", "2024-09-30"), ("2024-01-01", "2024-12-31")]
    sa = series(ga, ["A"], fill=fl); assert sa["2024-03-31"] == 0 and sa["2024-12-31"] == 40
    assert instants({"X": {"units": {"USD": [{"end": "2025-06-30", "val": 3, "filed": "2025-08-01", "form": "10-Q"}]}}}, ["X"]) == [("2025-06-30", 3)]
    assert qlist((2024, 3), (2025, 1)) == ["2024Q3", "2024Q4", "2025Q1"]
    assert census_month("Oct-26p") == "2026-10" and census_month("Jan-14") == "2014-01" and census_month("Date") is None
    # market share arithmetic: value then = value now x price then / price now
    C = [{"s": "A", "n": "A Inc.", "cap": 100e9}, {"s": "B", "n": "B Inc. (Class A)", "cap": 300e9}, {"s": "B2", "n": "B Inc. (Class B)", "cap": 290e9}]
    px = {"A": {"2022-11": 5, "2023-01": 10, "_last": 10}, "B": {"2022-11": 3, "2023-01": 3, "_last": 3}}
    px["A"].update({f"2023-{m:02d}": 10 for m in range(1, 13)}); px["B"].update({f"2023-{m:02d}": 3 for m in range(1, 13)})
    for s in px:
        for m in range(1, 13): px[s][f"2024-{m:02d}"] = px[s]["_last"]
    lst = {"companies": [{"s": "A", "layer": "chips"}]}
    M = mkt_block(C, lst, px)
    assert M["total"][0] == 350.0 and M["layers"]["chips"][-1] == 100.0
    assert M["gain"]["total"] == 50.0 and M["set"] == 2
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    try: os.makedirs(CACHE, exist_ok=True)
    except Exception: pass
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    t0 = time.time()
    try: out = build(old)
    except Exception as e:
        log("ai-boom failed, keeping the last published file:", repr(e)); return
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, round(os.path.getsize(OUT) / 1024), "KB in", round(time.time() - t0), "s")

if __name__ == "__main__": main()
