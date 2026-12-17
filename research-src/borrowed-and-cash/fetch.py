#!/usr/bin/env python3
"""Writes data/borrowed-and-cash.json for research/borrowed-and-cash.html.

Sources (all public, no key):

  finra   FINRA Margin Statistics, monthly since January 1997, millions of dollars, end of month:
            debit balances in customers' securities margin accounts (money customers have borrowed from brokers),
            free credit balances in customers' cash accounts and in margin accounts (customers' own cash at brokers).
            Through January 2010 the two free credit columns were one combined number, and the figures came from
            NYSE and NASD/FINRA collections; since February 2010 they are collected under FINRA Rule 4521.
            Page:  https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics
            File:  the "Download the Data" xlsx linked on that page (in 2026: /sites/default/files/2021-03/margin-statistics.xlsx)
            api.finra.org does not carry this dataset without a key (checked 2026-12).
  z1      Federal Reserve, Financial Accounts of the United States (Z.1), quarterly, market value, millions:
            LM883164115  all domestic sectors; public corporate equities (the value of U.S. publicly traded stocks)
            FL634090005  money market funds; total financial assets
            https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip
  fred    Federal Reserve Bank of St. Louis FRED public CSV (no key):
            RMFNS     retail money market funds, billions, monthly, not seasonally adjusted (Federal Reserve H.6 release)
            CPIAUCSL  consumer price index for all urban consumers (BLS), monthly
            https://fred.stlouisfed.org/graph/fredgraph.csv?id=RMFNS
  spy     Month-end closing price of the SPDR S&P 500 ETF (SPY), Yahoo Finance chart API (unofficial), used only to
          fill the months between the Fed's quarter ends: market value in month m = Z.1 value at the last quarter end
          x SPY(m) / SPY(that quarter end). One request a run.
            https://query1.finance.yahoo.com/v8/finance/chart/SPY?interval=1mo

A block that fails keeps its last published numbers and the reason goes to stderr. The file is written only when a
number changed, and never when a block is empty.

usage: fetch.py [--selfcheck]
"""
import csv, io, json, os, re, sys, time, urllib.request, zipfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "borrowed-and-cash.json")
FINRA_PAGE = "https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics"
FINRA_XLSX = "https://www.finra.org/sites/default/files/2021-03/margin-statistics.xlsx"
Z1 = "https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip"
FRED = "https://fred.stlouisfed.org/graph/fredgraph.csv?id={id}&cosd=1990-01-01"
SPY = "https://query1.finance.yahoo.com/v8/finance/chart/SPY?interval=1mo&period1=820454400&period2={end}"
START = "1997-01"

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=90, ua="Mozilla/5.0 market-moods research"):
    last = None
    for i in range(tries):
        try:
            hd = {"User-Agent": ua} if ua else {}
            with urllib.request.urlopen(urllib.request.Request(url, headers=hd), timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def num(x):
    x = (x or "").strip().replace(",", "")
    try: return float(x)
    except ValueError: return None

def b(v): return None if v is None else round(v / 1000, 1)      # millions -> billions

# ---------- FINRA ----------
def xlsx_rows(data):
    """First sheet of an xlsx as a list of {column letter: text}. Handles inline strings and shared strings."""
    z = zipfile.ZipFile(io.BytesIO(data))
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        ss = z.read("xl/sharedStrings.xml").decode("utf8")
        shared = [re.sub(r"<[^>]+>", "", si) for si in re.findall(r"<si>(.*?)</si>", ss, re.S)]
    sheet = sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet"))[0]
    out = []
    for row in re.findall(r"<row[^>]*>(.*?)</row>", z.read(sheet).decode("utf8"), re.S):
        cells = {}
        for col, attrs, body in re.findall(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', row, re.S):
            t = re.search(r"<t[^>]*>(.*?)</t>", body or "", re.S); v = re.search(r"<v>(.*?)</v>", body or "", re.S)
            if 't="s"' in attrs and v: cells[col] = shared[int(v.group(1))]
            elif t: cells[col] = t.group(1)
            elif v: cells[col] = v.group(1)
        out.append(cells)
    return out

def parse_finra(rows):
    """{YYYY-MM: (debit, free credit cash, free credit margin or None)} in millions."""
    out = {}
    for r in rows:
        m = (r.get("A") or "").strip()
        if not re.match(r"\d{4}-\d\d$", m): continue
        d, c, mg = num(r.get("B")), num(r.get("C")), num(r.get("D"))
        if d is None or c is None: continue
        out[m] = (d, c, mg)
    return out

def build_finra(old):
    url = FINRA_XLSX
    try:
        page = get(FINRA_PAGE).decode("utf8", "replace")
        hit = re.search(r'href="([^"]*margin-statistics[^"]*\.xlsx)"', page)
        if hit: url = hit.group(1) if hit.group(1).startswith("http") else "https://www.finra.org" + hit.group(1)
    except Exception as e: log("finra page failed, trying the known file:", repr(e))
    f = parse_finra(xlsx_rows(get(url)))
    months = sorted(m for m in f if m >= START)
    if len(months) < 300: raise ValueError(f"FINRA: only {len(months)} months")
    contiguous(months)
    return {"months": months, "debit": [b(f[m][0]) for m in months], "credCash": [b(f[m][1]) for m in months],
            "credMargin": [b(f[m][2]) for m in months], "url": url}

# ---------- Z.1 ----------
Z1COLS = {"mkt": "LM883164115.Q", "mmf": "FL634090005.Q"}

def build_z1(old):
    z = zipfile.ZipFile(io.BytesIO(get(Z1, timeout=180)))
    v, need = {}, dict(Z1COLS)
    for name in sorted(n for n in z.namelist() if n.endswith(".csv")):
        if not need: break
        r = list(csv.reader(io.TextIOWrapper(z.open(name), "utf8"))); H = r[0]
        for k, c in list(need.items()):
            if c not in H: continue
            i = H.index(c)
            for row in r[1:]:
                if row[0] >= "1996": v.setdefault(row[0], {})[k] = num(row[i])
            del need[k]
    if need: raise ValueError(f"Z.1: missing {need}")
    qs = sorted(q for q in v if v[q].get("mkt") and v[q].get("mmf"))
    if len(qs) < 110: raise ValueError("Z.1: too few quarters")
    return {"q": [q.replace(":", " ") for q in qs], "mkt": [b(v[q]["mkt"]) for q in qs], "mmf": [b(v[q]["mmf"]) for q in qs]}

# ---------- FRED ----------
def parse_fred(text):
    """{YYYY-MM: value or None}. FRED writes a blank or '.' where no reading was published (CPI, October 2025):
    the month is kept with None so nothing shifts."""
    out = {}
    for line in text.splitlines()[1:]:
        p = line.split(",")
        if len(p) == 2 and re.match(r"\d{4}-\d\d", p[0]): out[p[0][:7]] = num(p[1])
    return out

def next_month(a):
    y, mo = int(a[:4]), int(a[5:7]); return f"{y + mo // 12}-{mo % 12 + 1:02d}"

def contiguous(months):
    """Raise if a sorted month list skips a month."""
    for a, c in zip(months, months[1:]):
        if c != next_month(a): raise ValueError(f"gap after {a}")

def by_month(d, since, carry):
    """{month: value} from `since` on, every month present. carry=True fills a missing reading with the previous
    month's and lists it in `filled`; otherwise the month stays None."""
    ms = sorted(m for m in d if m >= since); contiguous(ms)
    while ms and d[ms[-1]] is None: ms.pop()           # a trailing blank is not yet published
    v, filled, prev = {}, [], None
    for m in ms:
        x = d[m]
        if x is None and carry and prev is not None: x = prev; filled.append(m)
        v[m] = x; prev = x if x is not None else prev
    return {"v": v, "filled": filled}

def build_fred(old):
    out = {}
    for k, sid, carry in (("retail", "RMFNS", False), ("cpi", "CPIAUCSL", True)):
        d = parse_fred(get(FRED.format(id=sid), timeout=60, ua=None).decode())   # FRED refuses made-up User-Agents
        if len(d) < 300: raise ValueError(f"FRED {sid}: too few months")
        out[k] = by_month(d, "1996-10", carry)
    return out

# ---------- SPY (month-end price, for the months between quarter ends) ----------
def build_spy(old):
    raw = json.loads(get(SPY.format(end=int(time.time()) + 86400), tries=3, timeout=20))
    r = raw["chart"]["result"][0]; c = r["indicators"]["quote"][0]["close"]
    out = {}
    for t, x in zip(r["timestamp"], c):
        if x is None: continue
        out[datetime.fromtimestamp(t + 43200, timezone.utc).strftime("%Y-%m")] = round(x, 2)
    if len(out) < 300: raise ValueError("SPY: too few months")
    return out

# ---------- arithmetic ----------
def q_month(q):
    """'2026 Q3' -> '2026-09'"""
    return f"{q[:4]}-{int(q[-1]) * 3:02d}"

def monthly_market(months, z1, spy):
    """Value of U.S. public stocks for each month: the Fed's figure at a quarter end, and in between the last
    quarter-end value moved by SPY's price change since then. Returns (values in billions, exact flags)."""
    qv = {q_month(q): v for q, v in zip(z1["q"], z1["mkt"])}
    qms = sorted(qv)
    vals, exact = [], []
    for m in months:
        base = [x for x in qms if x <= m]
        if not base: vals.append(None); exact.append(False); continue
        qm = base[-1]
        if qm == m: vals.append(qv[m]); exact.append(True); continue
        if spy and m in spy and qm in spy: vals.append(round(qv[qm] * spy[m] / spy[qm], 1))
        else: vals.append(None)
        exact.append(False)
    return vals, exact

def longest_estimate(exact):
    """Longest run of months without a Fed count (the estimate's longest reach, in months)."""
    best = run = 0
    for e in exact:
        run = 0 if e else run + 1; best = max(best, run)
    return best

def proxy_error(z1, spy, horizon_q=1):
    """How well the SPY fill works: the Fed value at a quarter end moved by SPY over `horizon_q` quarters, against
    the Fed's own value then. The Fed counts only at quarter ends, so 3, 6, ... months are the horizons that can be
    checked. Returns (mean absolute miss %, largest absolute miss %, cases checked)."""
    e, Q = [], z1["q"]
    for i in range(len(Q) - horizon_q):
        a, c = Q[i], Q[i + horizon_q]
        if a < "1997" or q_month(a) not in spy or q_month(c) not in spy: continue
        e.append(abs(100 * (z1["mkt"][i] * spy[q_month(c)] / spy[q_month(a)] / z1["mkt"][i + horizon_q] - 1)))
    return [round(sum(e) / len(e), 1), round(max(e), 1), len(e)] if e else [None, None, 0]

def share(part, whole): return None if part is None or not whole else round(100 * part / whole, 2)

def yoy(a, i): return None if i < 12 or a[i] is None or a[i - 12] in (None, 0) else round(100 * (a[i] / a[i - 12] - 1), 1)

def selfcheck():
    assert q_month("2026 Q3") == "2026-09" and q_month("1997 Q1") == "1997-03"
    z = {"q": ["1996 Q4", "1997 Q1"], "mkt": [1000.0, 1200.0]}
    v, e = monthly_market(["1997-01", "1997-02", "1997-03", "1997-04"], z, {"1996-12": 100, "1997-01": 110, "1997-03": 50, "1997-04": 55})
    assert v == [1100.0, None, 1200.0, 1320.0] and e == [False, False, True, False], (v, e)
    assert share(1360.714, 94690.281) == 1.44 and share(None, 5) is None and share(1, 0) is None
    a = [100.0] * 12 + [110.0, 90.0]
    assert yoy(a, 12) == 10.0 and yoy(a, 13) == -10.0 and yoy(a, 11) is None
    pe = proxy_error({"q": ["1996 Q4", "1997 Q1", "1997 Q2", "1997 Q3"], "mkt": [50.0, 100.0, 110.0, 100.0]},
                     {"1997-03": 10, "1997-06": 11, "1997-09": 9.5})
    assert pe == [2.5, 5.0, 2], pe           # Q2: 100*11/10 = 110, miss 0%; Q3: 110*9.5/11 = 95 vs 100, miss 5%
    assert b(1360714) == 1360.7 and num("1,448,360") == 1448360.0 and num("") is None
    x = '<row r="1"><c r="A1" t="inlineStr"><is><t>Year-Month</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>2010-01</t></is></c><c r="B2" s="5"><v>232105</v></c><c r="C2"><v>149000</v></c></row><row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3"><v>5</v></c><c r="C3"><v>1</v></c><c r="D3"><v>2</v></c></row>'
    buf = io.BytesIO(); zf = zipfile.ZipFile(buf, "w"); zf.writestr("xl/worksheets/sheet1.xml", "<sheetData>" + x + "</sheetData>")
    zf.writestr("xl/sharedStrings.xml", "<sst><si><t>2010-02</t></si></sst>"); zf.close()
    f = parse_finra(xlsx_rows(buf.getvalue()))
    assert f == {"2010-01": (232105.0, 149000.0, None), "2010-02": (5.0, 1.0, 2.0)}, f
    assert parse_fred("date,X\n2026-09-01,3000.5\n2026-10-01,.\n2026-11-01,\n") == {"2026-09": 3000.5, "2026-10": None, "2026-11": None}
    c = by_month({"2025-09": 1.0, "2025-10": None, "2025-11": 3.0, "2025-12": None}, "2025-09", True)
    assert c == {"v": {"2025-09": 1.0, "2025-10": 1.0, "2025-11": 3.0}, "filled": ["2025-10"]}, c
    r = by_month({"2025-09": 1.0, "2025-10": None, "2025-11": 3.0}, "2025-09", False)
    assert r["v"]["2025-10"] is None and r["filled"] == []
    try: by_month({"2025-09": 1.0, "2025-11": 3.0}, "2025-01", True); raise AssertionError("gap not caught")
    except ValueError: pass
    assert longest_estimate([1, 0, 0, 1, 0, 0, 0]) == 3 and longest_estimate([1]) == 0
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    raw = {}
    for key, fn in (("finra", build_finra), ("z1", build_z1), ("fred", build_fred), ("spy", build_spy)):
        try: raw[key] = fn(old.get("src", {}).get(key))
        except Exception as e:
            log(key, "failed, keeping the last numbers:", repr(e)); raw[key] = old.get("src", {}).get(key)
    if not all(raw.get(k) for k in ("finra", "z1", "fred", "spy")): log("a block has no data at all: not writing"); sys.exit(1)
    F, Z = raw["finra"], raw["z1"]
    mkt, exact = monthly_market(F["months"], Z, raw["spy"])
    out = {"src": raw, "m": {"months": F["months"], "mkt": mkt, "exact": [1 if e else 0 for e in exact],
                             "ratio": [share(d, m) for d, m in zip(F["debit"], mkt)]},
           }
    reach = longest_estimate(exact)
    out["proxy"] = {"reach": reach, "err": {str(3 * h): proxy_error(Z, raw["spy"], h) for h in range(1, max(1, -(-reach // 3)) + 1)}}
    if out["m"]["mkt"][-1] is None:
        log("WARNING: no market value for", F["months"][-1], "(SPY missing); the page shows ratios to the last month that has one")
    if old and json.dumps(old.get("src"), sort_keys=True) == json.dumps(out["src"], sort_keys=True): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, "finra", F["months"][-1], "z1", Z["q"][-1], f"{os.path.getsize(OUT) / 1024:.0f} KB")

if __name__ == "__main__": main()
