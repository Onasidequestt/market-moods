#!/usr/bin/env python3
"""Writes data/who-owns.json for research/who-owns.html.

Source (public, no key): Federal Reserve, Financial Accounts of the United States (Z.1), quarterly.
  https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip   (the same zip foreign-holders/fetch.py reads)

  csv/F51_1_s.csv   table F51.1.s "Corporate equities", levels (numbered L.224 until the June 11, 2026 release; L.223 in older releases).
                    Holders, lines 35 to 57; memo lines 58 and 59; line 34 (foreign shares held by U.S. residents).
  csv/S1M_e_b.csv   table S1M.e.b "Balance sheet of households and nonprofit organizations with debt and equity
                    holdings detail" (numbered B.101.e until the same release): directly and indirectly held equities.

Year-end values for 1945 to 1951, quarterly from 1952 Q1. Values are kept in millions of dollars, as published, so the
holder groups can be checked to add up to the table total in every period (they must, to within rounding, or the
run fails). If the download or a check fails, the last published file is kept and the reason goes to stderr. The file
is written only when a number changed.

usage: fetch.py [--selfcheck]
"""
import csv, io, json, os, sys, time, urllib.request, zipfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "who-owns.json")
Z1 = "https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip"

TOTAL = "LM893064105"                       # line 35, holdings at market value (same series as line 1, issues)
# The page's groups. Every holder line of F51.1.s (36 to 57) sits in exactly one of them.
GROUPS = {
    "hh":    ["LM153064105"],                                  # 36 households and nonprofit organizations
    "mf":    ["LM653064100"],                                  # 48 mutual funds
    "etf":   ["LM563064100"],                                  # 50 exchange-traded funds
    "pen":   ["LM573064105", "LM223064145", "LM343064105"],    # 45 private, 47 state and local, 46 federal pension funds
    "ins":   ["LM513064105", "LM543064105"],                   # 43 property-casualty, 44 life insurance companies
    "row":   ["LM263064105"],                                  # 57 rest of the world (U.S. issues held by foreign residents)
    "other": ["LM103064103", "LM313064105", "LM213064103", "FL713064103", "LM763064103", "FL753064103", "LM553064103",
              "LM453064103", "LM463064105", "LM623064105", "LM443064100", "LM663064105", "FL503064105"],
}
# Lines kept on their own as well (the three pension kinds, the two insurer kinds, and each "everyone else" line).
PARTS = GROUPS["pen"] + GROUPS["ins"] + GROUPS["other"]
MEMO = {"pub": "LM883164115", "closely": "LM883164125", "foreignIssues": "LM263164105"}   # lines 58, 59, 34
HH = {"both": "LM153064475", "direct": "LM153064105", "ind": "LM153064175", "indLife": "LM543064153", "indPriv": "LM573064175",
      "indFed": "LM343064125", "indSL": "LM223064213", "indMF": "LM653064155", "fa": "FL154090005", "pctFA": "FL153064486"}
TOL = 3   # millions of dollars: the published lines are each rounded to the nearest million

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=180):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-moods research"})
            with urllib.request.urlopen(req, timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def num(x):
    x = (x or "").strip().replace(",", "")
    try: return float(x)
    except ValueError: return None

def table(rows, ids):
    """rows of a Z.1 csv (header 'date', then '<series>.Q' names) -> ([period labels], {series: [values]}) for the ids asked."""
    H = rows[0]; col = {}
    for s in ids:
        if s + ".Q" not in H: raise ValueError(f"series {s} is not in the table")
        col[s] = H.index(s + ".Q")
    q, v = [], {s: [] for s in ids}
    for r in rows[1:]:
        if not r or len(r[0]) != 7 or r[0][4:6] != ":Q": continue
        q.append(r[0].replace(":", " "))
        for s in ids: v[s].append(num(r[col[s]]))
    return q, v

def trim(q, v):
    """Drop trailing periods where any series is missing; refuse gaps anywhere else."""
    n = len(q)
    while n and any(v[s][n - 1] is None for s in v): n -= 1
    for s in v:
        if None in v[s][:n]: raise ValueError(f"series {s} has a gap")
    return q[:n], {s: v[s][:n] for s in v}

def group_sums(v, n):
    """{group: [sum of its lines per period]} and the largest gap between the groups' sum and the table total."""
    g = {k: [int(round(sum(v[s][i] for s in ids))) for i in range(n)] for k, ids in GROUPS.items()}
    worst = max(abs(sum(g[k][i] for k in g) - v[TOTAL][i]) for i in range(n))
    return g, worst

def annual_until(q):
    """Label of the last year-end-only period at the start of the series (None if it is quarterly from the start)."""
    last = None
    for i in range(1, len(q)):
        if q[i][:4] != q[i - 1][:4] and q[i - 1].endswith("Q4") and (i == 1 or q[i - 2][:4] != q[i - 1][:4]): last = q[i - 1]
        else: break
    return last

def build(z):
    rd = lambda f: list(csv.reader(io.TextIOWrapper(z.open(f"csv/{f}.csv"), "utf8")))
    ids = [TOTAL] + [s for g in GROUPS.values() for s in g] + list(MEMO.values())
    q, v = trim(*table(rd("F51_1_s"), ids))
    n = len(q)
    if n < 290 or q[0] != "1945 Q4": raise ValueError(f"F51.1.s: {n} periods from {q[0] if q else None}")
    g, worst = group_sums(v, n)
    if worst > TOL: raise ValueError(f"holder groups miss the table total by {worst} million")
    hq, hv = trim(*table(rd("S1M_e_b"), list(HH.values())))
    if hq[:n] != q:
        if hq != q[:len(hq)]: raise ValueError("S1M.e.b periods do not line up with F51.1.s")
        raise ValueError("S1M.e.b is shorter than F51.1.s")
    I = lambda a: [int(round(x)) for x in a[:n]]
    d = hv[HH["direct"]][:n]
    if any(abs(d[i] - g["hh"][i]) > 1 for i in range(n)): raise ValueError("household direct holdings differ between the two tables")
    hh = {k: I(hv[s]) for k, s in HH.items() if k in ("both", "fa")}
    hh["pctFA"] = [round(x, 2) for x in hv[HH["pctFA"]][:n]]
    hh["latest"] = {k: int(round(hv[s][n - 1])) for k, s in HH.items() if k.startswith("ind")}
    if abs(hh["both"][-1] - g["hh"][-1] - hh["latest"]["ind"]) > TOL: raise ValueError("direct + indirect does not equal the published sum")
    return {"q": q, "annualUntil": annual_until(q), "total": I(v[TOTAL]), "groups": g,
            "parts": {s: I(v[s]) for s in PARTS}, "memo": {k: int(round(v[s][n - 1])) for k, s in MEMO.items()}, "hh": hh}

def selfcheck():
    rows = [["date", "A.Q", "B.Q", "C.Q"], ["1945:Q4", "10", "4", "6"], ["1946:Q4", "12", "5", "7"], ["1947:Q1", "13", "6", "7"], ["1947:Q2", "14", "ND", "7"]]
    q, v = table(rows, ["A", "B"])
    assert q == ["1945 Q4", "1946 Q4", "1947 Q1", "1947 Q2"] and v["B"] == [4.0, 5.0, 6.0, None]
    q2, v2 = trim(q, v)
    assert q2 == ["1945 Q4", "1946 Q4", "1947 Q1"] and v2["A"] == [10.0, 12.0, 13.0]
    try: table(rows, ["Z"]); assert False
    except ValueError: pass
    try: trim(["a", "b"], {"A": [None, 1.0]}); assert False
    except ValueError: pass
    assert annual_until(["1945 Q4", "1946 Q4", "1951 Q4", "1952 Q1", "1952 Q2"]) == "1951 Q4"
    assert annual_until(["1952 Q1", "1952 Q2"]) is None
    assert num("ND") is None and num("152852") == 152852.0 and num("-4714") == -4714.0
    # every holder line of the published table is in exactly one group
    flat = [s for g in GROUPS.values() for s in g]
    assert len(flat) == len(set(flat)) == 22
    # 2026 Q3 as published (millions): the 22 holder lines add up to line 35
    pub = {"LM153064105": 52940661, "LM103064103": 3901921, "LM313064105": 531347, "LM213064103": 148454, "FL713064103": 0, "LM763064103": 102757,
           "FL753064103": 0, "LM513064105": 684090, "LM543064105": 841777, "LM573064105": 5362304, "LM343064105": 813403, "LM223064145": 4060177,
           "LM653064100": 18221688, "LM553064103": 118759, "LM563064100": 13133973, "LM453064103": 48342, "LM463064105": 183808, "LM623064105": 867657,
           "LM443064100": 186544, "LM663064105": 259764, "FL503064105": 0, "LM263064105": 22552893}
    v = {s: [float(x)] for s, x in pub.items()}; v[TOTAL] = [124960319.0]
    g, worst = group_sums(v, 1)
    assert worst <= TOL and g["pen"] == [10235884] and g["ins"] == [1525867] and g["other"] == [6349353], (g, worst)
    v[TOTAL] = [124960419.0]
    assert group_sums(v, 1)[1] > TOL
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    try: z1 = build(zipfile.ZipFile(io.BytesIO(get(Z1))))
    except Exception as e:
        if old.get("z1"): log("z1 failed, keeping the last numbers:", repr(e)); return
        log("z1 failed and there is no earlier file: not writing:", repr(e)); sys.exit(1)
    if old.get("z1") and json.dumps(old["z1"], sort_keys=True) == json.dumps(z1, sort_keys=True): log("no change"); return
    out = {"z1": z1, "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, len(z1["q"]), "periods,", z1["q"][0], "to", z1["q"][-1], f"{os.path.getsize(OUT) / 1024:.0f} KB")

if __name__ == "__main__": main()
