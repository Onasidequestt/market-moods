#!/usr/bin/env python3
"""Writes data/foreign-holders.json for research/foreign-holders.html.

Sources (all public, no key):

  tic      U.S. Treasury, Treasury International Capital (TIC) system, monthly, by country, since January 2020:
             Table 1  U.S. long-term securities held by foreign residents: holdings, net purchases by foreigners
                      ("net U.S. sales") and valuation change, for U.S. corporate stocks (and fund shares).
                      https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table1.txt
             Table 3  U.S. Treasury securities held by foreign residents (bills, notes and bonds together).
                      https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/slt_table3.txt
           Its Grand Total equals the "Major Foreign Holders of Treasury Securities" table (slt_table5.txt).
  mfh      Major Foreign Holders of Treasury Securities, history file (year-end holdings by country, 2000 onward):
             https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/mfhhis01.txt
  debt     U.S. Treasury Fiscal Data, Monthly Statement of the Public Debt, table 1: total marketable Treasury
           debt held by the public, end of month (the denominator for the foreign share of Treasuries).
             https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/debt/mspd/mspd_table_1
  z1       Federal Reserve, Financial Accounts of the United States (Z.1), quarterly, 1960 onward:
             F.51.1 LM263064105 (rest of the world, U.S. corporate equities) / LM893064105 (all U.S. equities);
             F.3.2  LM263061105 (rest of the world, Treasury securities) / FL313161105 (all marketable Treasuries).
             https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip

A block that fails keeps its last published numbers and the reason goes to stderr. The file is written only when a
number changed, and never when a block is empty.

usage: fetch.py [--selfcheck]
"""
import csv, io, json, os, re, sys, time, urllib.request, zipfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "foreign-holders.json")
TIC = "https://ticdata.treasury.gov/resource-center/data-chart-center/tic/Documents/"
MSPD = ("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/debt/mspd/mspd_table_1"
        "?filter=security_type_desc:eq:Total%20Marketable,record_date:gte:2019-12-01&sort=record_date&page[size]=200")
Z1 = "https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip"
# Places where much of the world keeps its securities accounts or runs its funds. TIC records holdings by the country
# of the account, so these look bigger than what their own residents own.
CENTERS = {"Belgium", "Luxembourg", "Ireland", "United Kingdom", "Cayman Islands", "Bermuda", "British Virgin Islands",
           "Bahamas", "Switzerland", "Netherlands", "Singapore", "Hong Kong", "Curacao", "Channel Islands", "Jersey",
           "Guernsey", "Isle of Man", "Barbados", "Panama"}
MFH_SHOW = ["Japan", "China, Mainland", "United Kingdom", "Belgium"]   # named in every year since 2000 (Cayman Islands only since 2012)

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=90):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-moods research"})
            with urllib.request.urlopen(req, timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def num(x):
    """TIC cell -> float, or None for blanks and 'n.a.'"""
    x = (x or "").strip().replace(",", "").strip('"')
    try: return float(x)
    except ValueError: return None

def tic_table(text):
    """Rows of a TIC slt_table*.txt as dicts keyed by the machine-name header row ('country', 'date', ...)."""
    rows = list(csv.reader(io.StringIO(text), delimiter="\t"))
    i = next(k for k, r in enumerate(rows) if r and r[0].strip() == "country")
    H = [c.strip() for c in rows[i]]
    return [dict(zip(H, [c.strip() for c in r])) for r in rows[i + 1:] if len(r) > 3 and re.match(r"\d{4}-\d\d$", r[2].strip())]

def is_country(name):
    return not re.match(r"(Total|All Countries|Grand Total|Of Which|Other |Memo)", name)

def b(v): return None if v is None else round(v / 1000, 1)       # millions -> billions

def build_tic(old):
    t1 = tic_table(get(TIC + "slt_table1.txt").decode("latin-1"))
    t3 = tic_table(get(TIC + "slt_table3.txt").decode("latin-1"))
    months = sorted({r["date"] for r in t3} & {r["date"] for r in t1})
    if len(months) < 24: raise ValueError(f"only {len(months)} months in the TIC tables")
    ix = {m: i for i, m in enumerate(months)}
    def pick(rows, name, field):
        out = [None] * len(ix)
        for r in rows:
            if r["country"] == name and r["date"] in ix: out[ix[r["date"]]] = b(num(r.get(field)))
        return out
    tot = {"sPos": pick(t1, "Grand Total", "for_lt_eqty_pos"), "sNet": pick(t1, "Grand Total", "for_lt_eqty_net"),
           "sVal": pick(t1, "Grand Total", "for_lt_eqty_valchg"), "tPos": pick(t3, "Grand Total", "for_treas_pos"),
           "tNet": pick(t3, "Grand Total", "for_treas_net"), "tVal": pick(t3, "Grand Total", "for_lt_treas_valchg"),
           "tOff": pick(t3, "Of Which: Foreign Official", "for_treas_pos"), "sFund": pick(t1, "Of Which: Fund Shares", "for_lt_eqty_pos")}
    # the first months of the table carry holdings only ("n.a." for net purchases): start where every total is there
    start = next(i for i in range(len(months)) if all(v[i] is not None for v in tot.values()))
    months = months[start:]; tot = {k: v[start:] for k, v in tot.items()}
    for k, v in tot.items():
        if None in v: raise ValueError(f"TIC total {k} has a gap")
    if len(months) < 24: raise ValueError("TIC: too few complete months")
    names = sorted({r["country"] for r in t3 if is_country(r["country"])} | {r["country"] for r in t1 if is_country(r["country"])})
    countries = []
    for n in names:
        sp, sn, tp, tn = (pick(t1, n, "for_lt_eqty_pos")[start:], pick(t1, n, "for_lt_eqty_net")[start:], pick(t3, n, "for_treas_pos")[start:], pick(t3, n, "for_treas_net")[start:])
        if sp[-1] is None and tp[-1] is None: continue
        countries.append({"n": "International organizations" if n == "International" else n, "fc": n in CENTERS, "s": sp[-1], "t": tp[-1], "sn": [0 if v is None else v for v in sn], "tn": [0 if v is None else v for v in tn]})
    if len(countries) < 40: raise ValueError(f"only {len(countries)} countries")
    return {"months": months, "total": tot, "countries": countries}

def mfh_years(text):
    """Year-end (December) holdings by country from the MFH history file: {name: {year: billions}}, plus 'Grand Total'."""
    out, year = {}, None
    for line in text.splitlines():
        c = [x.strip().strip('"') for x in line.split("\t")]
        if c and c[0] == "Country":
            year = c[1] if len(c) > 1 and re.match(r"\d{4}$", c[1]) else None; continue
        if year and len(c) > 1 and c[0] and num(c[1]) is not None:
            name = re.sub(r"\s*\d+/\s*$", "", c[0]).strip()
            out.setdefault(name, {})[year] = num(c[1])
    return out

def build_mfh(old):
    y = mfh_years(get(TIC + "mfhhis01.txt").decode("latin-1"))
    # keep the years in which every country shown is named (Belgium is listed on its own from 2002)
    years = sorted(yr for yr in {k for v in y.values() for k in v} if all(yr in y.get(n, {}) for n in MFH_SHOW + ["Grand Total"]))
    if len(years) < 15: raise ValueError("MFH history: too few years")
    # the first block (2000) starts in a later month in some files; use only years with a December column
    series = {n: [y.get(n, {}).get(yr) for yr in years] for n in MFH_SHOW + ["Grand Total"]}
    for n, v in series.items():
        if None in v: raise ValueError(f"MFH history: {n} missing")
    return {"years": years, "series": series}

def build_debt(old):
    d = json.loads(get(MSPD))["data"]
    out = {r["record_date"][:7]: round(float(r["debt_held_public_mil_amt"]) / 1000, 1) for r in d}
    if len(out) < 24: raise ValueError("MSPD: too few months")
    return out

Z1COLS = {"F51_1_s": {"sF": "LM263064105.Q", "sAll": "LM893064105.Q"}, "F3_2_s": {"tF": "LM263061105.Q", "tAll": "FL313161105.Q"}}

def build_z1(old):
    z = zipfile.ZipFile(io.BytesIO(get(Z1, timeout=180)))
    v = {}
    for f, cols in Z1COLS.items():
        r = list(csv.reader(io.TextIOWrapper(z.open(f"csv/{f}.csv"), "utf8"))); H = r[0]
        for row in r[1:]:
            q = row[0]
            if q < "1960": continue
            for k, c in cols.items():
                x = num(row[H.index(c)]); v.setdefault(q, {})[k] = x
    qs = sorted(q for q in v if all(v[q].get(k) for k in ("sF", "sAll", "tF", "tAll")))
    if len(qs) < 200: raise ValueError("Z.1: too few quarters")
    return {"q": [q.replace(":", " ") for q in qs], "stocks": [share(v[q]["sF"], v[q]["sAll"]) for q in qs], "treas": [share(v[q]["tF"], v[q]["tAll"]) for q in qs],
            "sF": round(v[qs[-1]]["sF"] / 1e6, 2), "sAll": round(v[qs[-1]]["sAll"] / 1e6, 2), "tF": round(v[qs[-1]]["tF"] / 1e6, 2), "tAll": round(v[qs[-1]]["tAll"] / 1e6, 2)}

def share(part, whole): return round(100 * part / whole, 1)

def last12(series): return round(sum(series[-12:]), 1)

def selfcheck():
    assert share(22552893, 124960319) == 18.0 and share(9193280, 31617666) == 29.1
    assert num('"1,480"') == 1480.0 and num("n.a.") is None and num("") is None and b(-29078) == -29.1
    txt = "Table\nLink\n\t\t\tHoldings\nCountry\tCode\tDate\tH\nignored\ncountry\tcountry_code\tdate\tfor_treas_pos\nJapan\t42609\t2026-10\t1094000\nJapan\t42609\t2026-09\t1,063,137\nNotes:\t\t\t\n"
    rows = tic_table(txt)
    assert [r["date"] for r in rows] == ["2026-10", "2026-09"] and num(rows[1]["for_treas_pos"]) == 1063137.0
    assert is_country("Japan") and not is_country("Total Europe") and not is_country("Of Which: Foreign Official") and not is_country("Grand Total") and not is_country("Memo: Euro Area")
    m = mfh_years("\tDec\tNov\nCountry\t2025\t2025\nJapan\t1185.5\t1202.7\nUnited Kingdom 2/\t863.2\t1\n\"China, Mainland\"\t684.4\t1\n\tDec\nCountry\t2024\nJapan\t1061.5\n")
    assert m["Japan"] == {"2025": 1185.5, "2024": 1061.5} and m["United Kingdom"]["2025"] == 863.2 and m["China, Mainland"]["2025"] == 684.4, m
    assert last12([1.0] * 5 + [2.5] * 12) == 30.0 and last12([-1.25, 1.0]) == -0.2
    # a month's change in holdings is roughly net buying plus price change (TIC also has small other adjustments)
    assert abs((24799938 - 25219555) - (-3924 + -435200)) / 25219555 < 0.001
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    out = {}
    for key, fn in (("tic", build_tic), ("mfh", build_mfh), ("debt", build_debt), ("z1", build_z1)):
        try: out[key] = fn(old.get(key))
        except Exception as e:
            log(key, "failed, keeping the last numbers:", repr(e)); out[key] = old.get(key)
    if not all(out.get(k) for k in ("tic", "mfh", "debt", "z1")): log("a block has no data at all: not writing"); sys.exit(1)
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, "tic", out["tic"]["months"][-1], len(out["tic"]["countries"]), "countries; z1", out["z1"]["q"][-1], "; debt", max(out["debt"]), f"{os.path.getsize(OUT) / 1024:.0f} KB")

if __name__ == "__main__": main()
