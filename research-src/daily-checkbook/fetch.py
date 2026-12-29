#!/usr/bin/env python3
"""Writes data/daily-checkbook.json for research/daily-checkbook.html.

Source (official, public, no key): U.S. Treasury Fiscal Data API, Daily Treasury Statement (DTS).
  https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/
    operating_cash_balance                           Table I    the balance of the Treasury General Account
    deposits_withdrawals_operating_cash              Table II   every deposit and withdrawal line, each business day
    income_tax_refunds_issued                        Table V    refunds issued by check and by direct deposit
    adjustment_public_debt_transactions_cash_basis   Table IIIB the discount on Treasury bills sold
  Two figures are carried beside the Table II groups and are in NO total: the discount on Treasury bills sold
  (Table IIIB; it is interest, but it is not a Table II withdrawal line) and refund checks issued (Table V).
  All amounts are in millions of dollars, as published, and stay that way in the file.

What a run does
  1. Reads the date of the latest statement and from it the fiscal year (October 1 to September 30).
  2. Reads every Table I and Table II row of that fiscal year and the one before it (about 60,000 rows, 8 requests).
  3. Sorts each Table II line into a plain group (DEP_GROUPS, WD_GROUPS below). Money from selling debt and money
     paid to redeem debt are kept apart from both. Whatever is left is "other lines".
  4. Checks every day (see check rules) and refuses to write if a check fails.
  5. Adds one record per earlier fiscal year back to FIRST_FY (read once, then kept in the file).

Check rules, every statement day
  - "Other lines" is the published total minus debt minus the named groups, so the parts always add up to the
    published total exactly. It must also match the sum of the lines sorted into it, to within TOL_DAY for the
    day's figures and TOL_YTD for the year-to-date figures. The Treasury rounds each line to the nearest million
    ("Detail, rounded in millions, may not add to totals"), which is where the few millions come from.
  - Table II's totals must equal Table I's totals, and opening balance + deposits - withdrawals must equal the
    closing balance to within TOL_BAL (rounding again).
  - A line name this file has never seen goes into "other lines", is listed under "unmapped" in the data file
    and in the log, and does not stop the run. A row whose name starts with "Total" or "Sub-Total" is a subtotal:
    it is never added to anything.

Year-to-date figures are the Treasury's own running totals (transaction_fytd_amt), not our sum of the daily
figures: the Treasury corrects earlier days through the running total without restating the day.

If the API fails or a check fails, the last published file is kept and the reason goes to stderr (the run stays
green). The file is written only when a number changed. A file with fewer days than the one it would replace is
refused.

usage: fetch.py [--selfcheck] [--rebuild]
  --selfcheck  runs the tests below, then re-checks the published file's arithmetic if the file is there
  --rebuild    reads the earlier fiscal years again instead of keeping the stored ones
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "daily-checkbook.json")
UA = "Mozilla/5.0 market-moods research"
DTS = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/"
FIRST_FY = 2024      # the first fiscal year in today's line layout (it began with the October 2, 2023 statement)
RECENT = 30          # statement days kept line by line for the single-day view
TOL_DAY, TOL_YTD, TOL_BAL = 15, 25, 2      # millions of dollars; see the check rules above

DEBT_IN = "Public Debt Cash Issues (Table IIIB)"
DEBT_OUT = "Public Debt Cash Redemp. (Table IIIB)"
TOTAL_ACCT = {"dep": "Treasury General Account Total Deposits", "wd": "Treasury General Account Total Withdrawals"}
T1 = {"open": "Treasury General Account (TGA) Opening Balance", "in": "Total TGA Deposits (Table II)",
      "out": "Total TGA Withdrawals (Table II) (-)", "close": "Treasury General Account (TGA) Closing Balance"}

# ---- The mapping: Treasury line name (transaction_catg) -> group on the page. Names are matched whole, ignoring
# ---- letter case and extra spaces. Old and new spellings of a renamed line are both listed.
DEP_GROUPS = [
    ("withheld", "Income and payroll taxes withheld from paychecks", ["Taxes - Withheld Individual/FICA"]),
    ("direct", "Income and self-employment taxes people pay directly", ["Taxes - Non Withheld Ind/SECA Electronic", "Taxes - Non Withheld Ind/SECA Other"]),
    ("corporate", "Corporate income taxes", ["Taxes - Corporate Income"]),
    ("customs", "Customs duties, with certain excise taxes and fees", ["DHS - Customs Duties, Taxes, and Fees", "DHS - Customs and Certain Excise Taxes"]),   # renamed November 10, 2025
    ("excise", "Excise taxes", ["Taxes - Miscellaneous Excise"]),
    ("estate", "Estate, gift and miscellaneous taxes", ["Taxes - Estate and Gift", "Taxes - IRS Collected Estate, Gift, misc"]),
    ("payroll", "Other payroll taxes (federal unemployment, railroad retirement)", ["Taxes - Federal Unemployment (FUTA)", "Taxes - Railroad Retirement"]),
    ("premiums", "Medicare premiums", ["HHS - Medicare Premiums"]),
    ("unemp", "Unemployment insurance deposits from states", ["State Unemployment Insurance Deposits"]),
    ("postal", "Postal Service", ["United States Postal Service (USPS)"]),
    ("education", "Education Department", ["Dept of Education (ED)"]),
    ("fed", "Federal Reserve earnings", ["Federal Reserve Earnings"]),
    ("tsp", "Thrift Savings Plan (federal workers\u2019 retirement savings)", ["Federal Retirement Thrift Savings Plan"]),
    ("fms", "Foreign military sales", ["IAP - Foreign Military Sales"]),
    ("housing", "Housing and Urban Development Department", ["Dept of Housing & Urban Dev (HUD) - misc", "HUD - Federal Housing Admin (FHA)"]),
    ("state", "State Department", ["Dept of State (DOS)"]),
    ("agriculture", "Agriculture Department", ["Dept of Agriculture (USDA) - misc", "USDA - Commodity Credit Corporation", "USDA - Federal Crop Insurance Corp Fund", "USDA - Loan Repayments", "USDA - Rural Services"]),
    ("energy", "Energy Department", ["Dept of Energy (DOE)"]),
    ("unclass", "Not yet sorted by the Treasury (\u201cUnclassified\u201d)", ["Unclassified - Deposits"]),
]
WD_GROUPS = [
    ("ss", "Social Security benefits", ["SSA - Benefits Payments"]),
    ("medicare", "Medicare", ["HHS - Federal Hospital Insr Trust Fund", "HHS - Federal Supple Med Insr Trust Fund", "HHS - Medicare Prescription Drugs"]),
    ("medicaid", "Medicaid", ["HHS - Grants to States for Medicaid"]),
    ("defense", "Defense Department", ["Dept of Defense (DoD) - misc", "DoD - Health", "DoD - Military Active Duty Pay", "DoD - Military Retirement"]),
    ("interest", "Interest paid in cash on the debt", ["Interest on Treasury Securities"]),
    ("veterans", "Veterans Affairs", ["Dept of Veterans Affairs (VA)", "VA - Benefits"]),
    ("refunds", "Tax refunds sent by direct deposit", ["Taxes - Individual Tax Refunds (EFT)", "Taxes - Business Tax Refunds (EFT)"]),
    ("fedpay", "Federal salaries", ["Federal Salaries (EFT)"]),
    ("fedret", "Federal employee retirement and insurance", ["OPM - Civil Serv Retirement & Disability", "OPM - Federal Employee Insurance Payment"]),
    ("food", "Food assistance", ["USDA - Supp Nutrition Assist Prog (SNAP)", "USDA - Supp Nutrition Assist Prog (WIC)", "USDA - Child Nutrition"]),
    ("market", "Health insurance marketplace payments", ["HHS - Marketplace Payments"]),
    ("education", "Education Department", ["Dept of Education (ED)"]),
    ("transport", "Transportation Department", ["Dept of Transportation (DOT) - misc", "DOT - Federal Aviation Administration", "DOT - Federal Highway Administration",
                                                 "DOT - Federal Railroad Administration", "DOT - Federal Transit Administration"]),
    ("homeland", "Homeland Security", ["Dept of Homeland Security (DHS) - misc", "DHS - Customs & Border Protection (CBP)", "DHS - Fed Emergency Mgmt Agency (FEMA)", "DHS - Transportation Security Admn (TSA)"]),
    ("ssi", "Supplemental Security Income", ["SSA - Supplemental Security Income"]),
    ("unemp", "Unemployment benefits", ["DOL - Unemployment Benefits"]),
    ("unclass", "Not yet sorted by the Treasury (\u201cUnclassified\u201d)", ["Unclassified"]),
    ("agriculture", "Agriculture Department, other than food assistance", ["Dept of Agriculture (USDA) - misc", "USDA - Commodity Credit Corporation", "USDA - Federal Crop Insurance Corp Fund",
                                                                          "USDA - Loan Payments", "USDA - Other Farm Service", "USDA - Rural Services"]),
    ("housing", "Housing and Urban Development Department", ["Dept of Housing & Urban Dev (HUD) - misc", "HUD - Federal Housing Admin (FHA)"]),
    ("tsp", "Thrift Savings Plan (federal workers\u2019 retirement savings)", ["Federal Retirement Thrift Savings Plan"]),
    ("energy", "Energy Department", ["Dept of Energy (DOE)"]),
    ("fms", "Foreign military sales", ["IAP - Foreign Military Sales"]),
    ("state", "State Department", ["Dept of State (DOS)"]),
    ("postal", "Postal Service", ["United States Postal Service (USPS)"]),
]
OTHER = ("other", "Other lines")
# Lines we know and leave in "other lines" on purpose. A name that is in none of these lists is new.
KNOWN_OTHER_DEP = [
    "Dept of Commerce (DOC)", "Dept of Defense (DoD)", "Dept of Defense (DoD) - misc", "DoD - Health", "Dept of Health & Human Serv (HHS) - misc",
    "HHS - Marketplace Receipts", "Dept of Homeland Security (DHS) - misc", "DHS - Fed Emergency Mgmt Agency (FEMA)", "DHS - Seized Assets", "DHS - Transportation Security Admn (TSA)", "Dept of Interior (DOI) - misc", "DOI - Fish and Wildlife and Parks",
    "DOI - Gas and Oil Lease Sales Proceeds", "DOI - Land and Minerals Management", "DOI - Water and Science", "Dept of Justice (DOJ)", "Dept of Labor (DOL) - misc",
    "DOL - Pension Benefit Guaranty Corp.", "Dept of Transportation (DOT)", "Dept of Treasury (TREAS) - misc", "TREAS - Bureau of Engraving and Printing",
    "TREAS - Comptroller of the Currency", "TREAS - Federal Financing Bank", "TREAS - GSE Proceeds", "TREAS - United States Mint", "Dept of Veterans Affairs (VA)", "District of Columbia",
    "Environmental Protection Agency (EPA)", "Export-Import Bank", "Federal Communications Commission (FCC)", "FCC - Universal Service Fund", "Federal Deposit Insurance Corp (FDIC)", "Federal Trade Commission (FTC)", "General Services Administration (GSA)", "Independent Agencies - misc", "International Monetary Fund (IMF)",
    "Int'l Assistance Programs (IAP) - misc", "IAP - Agency for Int'l Development (AID)", "IAP - US Int'l Devlop Finance Corp (DFC)", "Judicial Branch - Courts",
    "Legislative Branch - misc", "Legislative Branch - Library of Congress", "National Credit Union Admin (NCUA)", "National Science Foundation (NSF)", "Office of Personnel Mgmt (OPM) - misc",
    "OPM - Federal Employee Insurance Receipt", "RRB - Natl Railroad Retirement Inv Trust", "RRB - Unemployment Insurance", "Securities and Exchange Commission (SEC)",
    "Small Business Administration (SBA)", "Social Security Admin (SSA) - misc", "SSA - Supplemental Security Income", "US Army Corps of Engineers"]
KNOWN_OTHER_WD = ["Corporation for Public Broadcasting", "Dept of Commerce (DOC)", "Dept of Health & Human Serv (HHS) - misc", "HHS - Centers for Disease Control (CDC)",
    "HHS - Health Resources & Services Admin", "HHS - Indian Health Service", "HHS - National Institutes of Health", "HHS - Other Public Health Services", "HHS - Othr Admin for Children & Families",
    "HHS - Othr Cent Medicare & Medicaid Serv", "HHS - Payments to States", "HHS - Payments to Children and Families", "HHS - Temp Assistance for Needy Families", "Dept of Interior (DOI) - misc", "DOI - Fish and Wildlife and Parks", "DOI - Land and Minerals Management",
    "DOI - Water and Science", "Dept of Justice (DOJ)", "Dept of Labor (DOL) - misc", "DOL - Pension Benefit Guaranty Corp.", "Dept of Treasury (TREAS) - misc",
    "TREAS - Bureau of Engraving and Printing", "TREAS - Claims Judgments and Relief Acts", "TREAS - Comptroller of the Currency", "TREAS - Federal Financing Bank",
    "TREAS - IRS Refunds for Puerto Rico", "TREAS - Pmt to Resolution Funding Corp", "TREAS - United States Mint", "ESF - Economic Recovery Programs", "District of Columbia",
    "Environmental Protection Agency (EPA)", "Export-Import Bank", "Federal Communications Commission (FCC)", "FCC - Universal Service Fund", "Federal Deposit Insurance Corp (FDIC)", "Federal Trade Commission (FTC)", "General Services Administration (GSA)", "Independent Agencies - misc", "International Monetary Fund (IMF)",
    "Int'l Assistance Programs (IAP) - misc", "IAP - Agency for Int'l Development (AID)", "IAP - Multilateral Assistance", "IAP - US Int'l Devlop Finance Corp (DFC)",
    "Judicial Branch - Courts", "Legislative Branch - misc", "Legislative Branch - Library of Congress", "NASA", "National Credit Union Admin (NCUA)", "National Science Foundation (NSF)",
    "Office of Personnel Mgmt (OPM) - misc", "Railroad Retirement Board (RRB) - misc", "RRB - Benefit Payments", "Securities and Exchange Commission (SEC)", "Small Business Administration (SBA)",
    "Social Security Admin (SSA) - misc", "US Army Corps of Engineers"]

def log(*a): print(*a, file=sys.stderr, flush=True)

def norm(name): return " ".join((name or "").split()).casefold()

def lookup(groups, known):
    """-> {normalized line name: group key}; a name may sit in one group only."""
    m = {}
    for key, _, names in groups:
        for n in names:
            assert norm(n) not in m, n
            m[norm(n)] = key
    for n in known:
        assert norm(n) not in m, n
        m[norm(n)] = OTHER[0]
    return m

MAP = {"dep": lookup(DEP_GROUPS, KNOWN_OTHER_DEP), "wd": lookup(WD_GROUPS, KNOWN_OTHER_WD)}
KEYS = {"dep": [g[0] for g in DEP_GROUPS], "wd": [g[0] for g in WD_GROUPS]}
SIDE = {"Deposits": "dep", "Withdrawals": "wd"}
SUBTOTAL = re.compile(r"^(sub-?\s?)?total\b", re.I)

def num(x):
    """'1234' -> 1234; 'null', '' or None -> None"""
    try: return int(round(float(x)))
    except (TypeError, ValueError): return None

def fiscal_year(d): return int(d[:4]) + (1 if d[5:7] >= "10" else 0)

# ---------- one statement day ----------
def parse_day(day, rows2, rows1):
    """rows2: that day's Table II rows, rows1: that day's Table I rows -> one record. Raises ValueError when the
    day does not add up. Every figure is in millions of dollars. [today, fiscal year to date] pairs throughout."""
    t1 = {}
    for r in rows1: t1[" ".join(r["account_type"].split())] = r
    for k, name in T1.items():
        if name not in t1: raise ValueError("%s: Table I has no '%s' row" % (day, name))
    one = lambda k, f: num(t1[T1[k]][f])
    bal = {"open": one("open", "open_today_bal"), "close": one("close", "open_today_bal"), "fyOpen": one("open", "open_fiscal_year_bal")}
    tot1 = {"dep": [one("in", "open_today_bal"), one("in", "open_fiscal_year_bal")], "wd": [one("out", "open_today_bal"), one("out", "open_fiscal_year_bal")]}
    if None in bal.values() or None in tot1["dep"] or None in tot1["wd"]: raise ValueError("%s: Table I has an empty figure" % day)
    if abs(bal["open"] + tot1["dep"][0] - tot1["wd"][0] - bal["close"]) > TOL_BAL: raise ValueError("%s: opening balance + deposits - withdrawals is not the closing balance" % day)
    if abs(bal["fyOpen"] + tot1["dep"][1] - tot1["wd"][1] - bal["close"]) > TOL_BAL: raise ValueError("%s: the year-to-date totals do not lead to the closing balance" % day)
    rec = {"bal": bal, "tot": {}, "debt": {}, "grp": {}, "lines": {"dep": [], "wd": []}, "unmapped": [], "skipped": []}
    for side in ("dep", "wd"):
        total, debt, named, rest = None, None, {k: [0, 0] for k in KEYS[side]}, [0, 0]
        for r in rows2:
            if SIDE.get(r["transaction_type"]) != side: continue
            name = " ".join((r["transaction_catg"] or "").split()); v = [num(r["transaction_today_amt"]), num(r["transaction_fytd_amt"])]
            if " ".join(r["account_type"].split()) == TOTAL_ACCT[side]:
                if total is not None: raise ValueError("%s: two total rows" % day)
                total = v; continue
            if SUBTOTAL.match(name) or name in ("", "null"): rec["skipped"].append(name or "(no name)"); continue
            desc = " ".join((r.get("transaction_catg_desc") or "").split())
            if desc and desc != "null": name = name + ": " + desc
            if None in v: raise ValueError("%s: '%s' has an empty amount" % (day, name))
            if name in (DEBT_IN, DEBT_OUT):
                if (name == DEBT_IN) != (side == "dep") or debt is not None: raise ValueError("%s: debt line out of place" % day)
                debt = v; continue
            g = MAP[side].get(norm(name))
            if g is None: g = OTHER[0]; rec["unmapped"].append(name)
            tgt = rest if g == OTHER[0] else named[g]
            tgt[0] += v[0]; tgt[1] += v[1]
            rec["lines"][side].append([name, g, v[0], v[1]])
        if total is None or None in total: raise ValueError("%s: no total row for %s" % (day, side))
        if debt is None: raise ValueError("%s: no public debt line for %s" % (day, side))
        if total != tot1[side]: raise ValueError("%s: Table II total %s is not Table I total %s (%s)" % (day, total, tot1[side], side))
        other = [total[i] - debt[i] - sum(named[k][i] for k in named) for i in (0, 1)]
        if abs(other[0] - rest[0]) > TOL_DAY or abs(other[1] - rest[1]) > TOL_YTD:
            raise ValueError("%s: %s lines miss the published total by %d today, %d year to date" % (day, side, other[0] - rest[0], other[1] - rest[1]))
        named[OTHER[0]] = other
        rec["tot"][side], rec["debt"][side], rec["grp"][side] = total, debt, named
    return rec

BILL_DISC = ("issues", "bills (-)", "discount on new issues")      # Table IIIB: transaction_type, adj_type, adj_type_desc
CHECKS = ("Taxes - Individual Tax Refunds (Checks)", "Taxes - Business Tax Refunds (Checks)")      # Table V

def side_figures(day, rows3, rows5):
    """-> (discount on Treasury bills sold, refund checks issued), both fiscal year to date, in millions.
    Neither is a Table II line and neither is ever added to a total. Raises ValueError when a row is missing."""
    d = [num(r["adj_fytd_amt"]) for r in rows3 if (norm(r["transaction_type"]), norm(r["adj_type"]), norm(r["adj_type_desc"])) == BILL_DISC]
    if len(d) != 1 or d[0] is None or d[0] < 0: raise ValueError("%s: Table IIIB has no usable bill discount row" % day)
    c = {" ".join(r["tax_refund_type"].split()): num(r["tax_refund_fytd_amt"]) for r in rows5}
    if any(c.get(k) is None for k in CHECKS): raise ValueError("%s: Table V has no refund check rows" % day)
    return d[0], sum(c[k] for k in CHECKS)

def by_day(rows):
    out = {}
    for r in rows: out.setdefault(r["record_date"], []).append(r)
    return out

# ---------- shape the file ----------
def year_record(day, rec):
    """A whole fiscal year, from the running totals on its last statement day."""
    return {"end": day, "in": rec["tot"]["dep"][1], "out": rec["tot"]["wd"][1], "debtIn": rec["debt"]["dep"][1], "debtOut": rec["debt"]["wd"][1],
            "open": rec["bal"]["fyOpen"], "close": rec["bal"]["close"], "billDisc": rec["disc"], "refundChecks": rec["checks"],
            "dep": {k: v[1] for k, v in rec["grp"]["dep"].items()}, "wd": {k: v[1] for k, v in rec["grp"]["wd"].items()}}

def shape(recs, fy):
    """recs: {day: parse_day record} for the current fiscal year and the one before -> the page's blocks."""
    D = sorted(recs); col = lambda f: [f(recs[d]) for d in D]
    days = {"d": D, "open": col(lambda r: r["bal"]["open"]), "close": col(lambda r: r["bal"]["close"]),
            "in": col(lambda r: r["tot"]["dep"][0]), "out": col(lambda r: r["tot"]["wd"][0]),
            "debtIn": col(lambda r: r["debt"]["dep"][0]), "debtOut": col(lambda r: r["debt"]["wd"][0]),
            "ytd": {"in": col(lambda r: r["tot"]["dep"][1]), "out": col(lambda r: r["tot"]["wd"][1]),
                    "debtIn": col(lambda r: r["debt"]["dep"][1]), "debtOut": col(lambda r: r["debt"]["wd"][1]),
                    "billDisc": col(lambda r: r["disc"]), "refundChecks": col(lambda r: r["checks"]),
                    "dep": {k: col(lambda r: r["grp"]["dep"][k][1]) for k in KEYS["dep"] + [OTHER[0]]},
                    "wd": {k: col(lambda r: r["grp"]["wd"][k][1]) for k in KEYS["wd"] + [OTHER[0]]}}}
    R = D[-RECENT:]; recent = {"d": R}
    for side in ("dep", "wd"):
        names, grp = [], {}
        for d in R:
            for n, g, _, _ in recs[d]["lines"][side]:
                if n not in grp: names.append(n); grp[n] = g
        today = {d: {n: v for n, _, v, _ in recs[d]["lines"][side]} for d in R}
        ytd = {n: y for n, _, _, y in recs[R[-1]]["lines"][side]}
        recent[side] = [[n, grp[n], ytd.get(n), [today[d].get(n, 0) for d in R]] for n in names]
    unmapped = sorted({n for d in D for n in recs[d]["unmapped"]})
    fy_open = {}
    for d in D: fy_open.setdefault(str(fiscal_year(d)), recs[d]["bal"]["fyOpen"])
    return {"through": D[-1], "fy": fy, "fyOpen": fy_open, "days": days, "recent": recent, "unmapped": unmapped,
            "groups": {"dep": [[k, n] for k, n, _ in DEP_GROUPS] + [list(OTHER)], "wd": [[k, n] for k, n, _ in WD_GROUPS] + [list(OTHER)]}}

def check_doc(doc):
    """The published file's own arithmetic, every day: the groups and the debt line add up to the total, and the
    year-to-date totals lead from the year's opening balance to the day's closing balance. Returns the day count."""
    dd = doc["days"]; n = len(dd["d"]); y = dd["ytd"]
    for k in ("open", "close", "in", "out", "debtIn", "debtOut"): assert len(dd[k]) == n, k
    for k in ("billDisc", "refundChecks"):      # side figures: one per day, never a group, never in a total
        assert len(y[k]) == n and all(isinstance(v, int) and v >= 0 for v in y[k]), k
        assert k not in y["dep"] and k not in y["wd"], k
    assert dd["d"] == sorted(set(dd["d"])) and doc["through"] == dd["d"][-1] and fiscal_year(doc["through"]) == doc["fy"]
    for i, d in enumerate(dd["d"]):
        f = fiscal_year(d); assert f in (doc["fy"], doc["fy"] - 1), d
        for side, tot, debt in (("dep", "in", "debtIn"), ("wd", "out", "debtOut")):
            keys = [g[0] for g in doc["groups"][side]]; assert set(keys) == set(y[side]), side
            assert sum(y[side][k][i] for k in keys) + y[debt][i] == y[tot][i], "%s: %s groups do not add up to the total" % (d, side)
        assert abs(dd["open"][i] + dd["in"][i] - dd["out"][i] - dd["close"][i]) <= TOL_BAL, d
        if i: assert dd["open"][i] == dd["close"][i - 1], "%s: does not open where the day before closed" % d
        assert abs(doc["fyOpen"][str(f)] + y["in"][i] - y["out"][i] - dd["close"][i]) <= TOL_BAL, "%s: year-to-date totals do not lead to the closing balance" % d
    for fy, yr in doc["years"].items():
        for side, tot, debt in (("dep", "in", "debtIn"), ("wd", "out", "debtOut")):
            assert sum(yr[side].values()) + yr[debt] == yr[tot], "FY%s: %s" % (fy, side)
        assert isinstance(yr["billDisc"], int) and isinstance(yr["refundChecks"], int) and yr["billDisc"] >= 0 and yr["refundChecks"] >= 0, fy
        assert abs(yr["open"] + yr["in"] - yr["out"] - yr["close"]) <= TOL_BAL and fiscal_year(yr["end"]) == int(fy) and yr["end"][5:7] == "09", fy
    r = doc["recent"]; assert r["d"] == dd["d"][-len(r["d"]):]
    for side in ("dep", "wd"):
        keys = {g[0] for g in doc["groups"][side]}
        for n_, g, ytd, v in r[side]: assert g in keys and len(v) == len(r["d"]), n_
    return n

# ---------- the API ----------
def get(url, tries=4, timeout=120):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=timeout) as r: return json.loads(r.read())
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def rows(table, fields, flt, size=10000):
    """Every row that matches, page by page. The API caps a page at 10,000 rows and says how many pages there are."""
    out, page = [], 1
    while True:
        q = urllib.parse.urlencode({"fields": fields, "filter": flt, "sort": "record_date,src_line_nbr", "page[size]": size, "page[number]": page}, safe=":,()[]")
        d = get(DTS + table + "?" + q); out += d["data"]; meta = d.get("meta") or {}
        if page >= int(meta.get("total-pages") or 1): break
        page += 1; time.sleep(0.4)
    if "total-count" in meta and int(meta["total-count"]) != len(out): raise ValueError("%s: got %d rows of %s" % (table, len(out), meta["total-count"]))
    return out

F2 = "record_date,account_type,transaction_type,transaction_catg,transaction_catg_desc,transaction_today_amt,transaction_fytd_amt,src_line_nbr"
F1 = "record_date,account_type,open_today_bal,open_fiscal_year_bal,src_line_nbr"

def read_days(flt):
    r2 = by_day(rows("deposits_withdrawals_operating_cash", F2, flt)); r1 = by_day(rows("operating_cash_balance", F1, flt))
    if set(r2) != set(r1): raise ValueError("Table I and Table II cover different days: %s" % sorted(set(r2) ^ set(r1))[:5])
    r3 = by_day(rows("adjustment_public_debt_transactions_cash_basis", "record_date,transaction_type,adj_type,adj_type_desc,adj_fytd_amt,src_line_nbr", flt))
    r5 = by_day(rows("income_tax_refunds_issued", "record_date,tax_refund_type,tax_refund_fytd_amt,src_line_nbr", flt))
    out = {}
    for d in sorted(r2):
        out[d] = parse_day(d, r2[d], r1[d]); out[d]["disc"], out[d]["checks"] = side_figures(d, r3.get(d, []), r5.get(d, []))
    return out

def usable(yr):
    """A stored fiscal-year record can be kept only if it was made with today's groups and has the side figures."""
    return bool(yr) and "billDisc" in yr and "refundChecks" in yr and set(yr["dep"]) == set(KEYS["dep"] + [OTHER[0]]) and set(yr["wd"]) == set(KEYS["wd"] + [OTHER[0]])

def build(old, rebuild=False):
    latest = get(DTS + "operating_cash_balance?fields=record_date&sort=-record_date&page[size]=1")["data"][0]["record_date"]
    fy = fiscal_year(latest)
    recs = read_days("record_date:gte:%d-10-01" % (fy - 2))
    if not recs or max(recs) != latest: raise ValueError("the latest statement (%s) is not in the rows read" % latest)
    for d in recs:
        if recs[d]["unmapped"]: log("new line names on", d, "(counted in other lines):", "; ".join(recs[d]["unmapped"]))
        if recs[d]["skipped"]: log("subtotal rows left out on", d, ":", "; ".join(recs[d]["skipped"]))
    doc = shape(recs, fy)
    years = {}
    for y in range(FIRST_FY, fy):
        last_days = [d for d in recs if fiscal_year(d) == y]
        if last_days and y == fy - 1: years[str(y)] = year_record(max(last_days), recs[max(last_days)])
        elif not rebuild and usable((old.get("years") or {}).get(str(y))): years[str(y)] = old["years"][str(y)]
        else:
            tail = read_days("record_date:gte:%d-09-20,record_date:lte:%d-09-30" % (y, y))
            if not tail: raise ValueError("no statement found for the end of fiscal year %d" % y)
            years[str(y)] = year_record(max(tail), tail[max(tail)]); log("read fiscal year", y, "from the statement of", max(tail))
    doc["years"] = years
    check_doc(doc)
    return doc

def shrunk(old, new):
    """True when the new file would lose statement days the old one has inside the new file's own window."""
    if not old.get("days"): return False
    start = "%d-10-01" % (new["fy"] - 2); have = set(new["days"]["d"])      # the window: this fiscal year and the one before
    return new["through"] < old.get("through", "") or any(d >= start and d not in have for d in old["days"]["d"])

def numbers(doc): return json.dumps({k: v for k, v in doc.items() if k != "generated_at"}, sort_keys=True)

# ---------- selfcheck ----------
def selfcheck():
    assert num("1234") == 1234 and num("-12") == -12 and num("null") is None and num("") is None and num(None) is None
    assert fiscal_year("2026-09-30") == 2026 and fiscal_year("2026-10-01") == 2027 and fiscal_year("2026-12-24") == 2027
    assert norm("  DHS -  Customs Duties, Taxes, and Fees ") == norm("dhs - customs duties, taxes, and fees")
    # every name sits in exactly one place per side, and the debt and subtotal names are in none
    for side, groups, known in (("dep", DEP_GROUPS, KNOWN_OTHER_DEP), ("wd", WD_GROUPS, KNOWN_OTHER_WD)):
        flat = [norm(n) for _, _, ns in groups for n in ns] + [norm(n) for n in known]
        assert len(flat) == len(set(flat)) == len(MAP[side]), side
        assert norm(DEBT_IN) not in MAP[side] and norm(DEBT_OUT) not in MAP[side]
        assert len({k for k, _, _ in groups}) == len(groups) and OTHER[0] not in KEYS[side]
    assert MAP["wd"][norm("Interest on Treasury Securities")] == "interest" and MAP["dep"][norm("DHS - Customs and Certain Excise Taxes")] == "customs" == MAP["dep"][norm("DHS - Customs Duties, Taxes, and Fees")]
    assert MAP["wd"][norm("Dept of Education (ED)")] == "education" == MAP["dep"][norm("Dept of Education (ED)")] and MAP["dep"][norm("SSA - Supplemental Security Income")] == "other"
    assert SUBTOTAL.match("Sub-Total Deposits") and SUBTOTAL.match("Total Deposits") and SUBTOTAL.match("Total Withdrawals (excluding transfers)") and not SUBTOTAL.match("Taxes - Corporate Income")
    # a small statement day: figures taken from the December 24, 2026 statement, the remaining lines lumped as two names
    def row(t, name, today, ytd, acct="Treasury General Account (TGA)", desc="null"):
        return {"record_date": "2026-12-24", "account_type": acct, "transaction_type": t, "transaction_catg": name, "transaction_catg_desc": desc, "transaction_today_amt": str(today), "transaction_fytd_amt": str(ytd)}
    r2 = [row("Deposits", "Taxes - Withheld Individual/FICA", 11766, 862514), row("Deposits", "DHS - Customs Duties, Taxes, and Fees", 316, 79904),
          row("Deposits", "Taxes - Corporate Income", 76, 121561), row("Deposits", "Dept of Justice (DOJ)", 3917, 294803),
          row("Deposits", DEBT_IN, 344981, 8743948), row("Deposits", "null", 361058, 10102733, acct=TOTAL_ACCT["dep"]),
          row("Withdrawals", "SSA - Benefits Payments", -12, 379666), row("Withdrawals", "Interest on Treasury Securities", 2, 166373),
          row("Withdrawals", "Dept of Defense (DoD) - misc", 1676, 142540), row("Withdrawals", "DoD - Military Active Duty Pay", 3, 28758),
          row("Withdrawals", "NASA", 12470, 1289630), row("Withdrawals", DEBT_OUT, 342113, 8202478), row("Withdrawals", "null", 356254, 10209450, acct=TOTAL_ACCT["wd"])]
    t1 = lambda name, today, fy_: {"record_date": "2026-12-24", "account_type": name, "open_today_bal": str(today), "open_fiscal_year_bal": str(fy_)}
    r1 = [t1(T1["open"], 872525, 984046), t1(T1["in"], 361058, 10102733), t1(T1["out"], 356254, 10209450), t1(T1["close"], 877329, 877329)]
    rec = parse_day("2026-12-24", r2, r1)
    r3 = [{"transaction_type": "Issues", "adj_type": "Bills (-)", "adj_type_desc": "Discount on New Issues", "adj_fytd_amt": "81548"},
          {"transaction_type": "Issues", "adj_type": "Bonds and Notes (-)", "adj_type_desc": "Discount on New Issues", "adj_fytd_amt": "7188"}]
    r5 = [{"tax_refund_type": CHECKS[0], "tax_refund_fytd_amt": "9388"}, {"tax_refund_type": CHECKS[1], "tax_refund_fytd_amt": "19673"}, {"tax_refund_type": "Taxes - Individual Tax Refunds (EFT)", "tax_refund_fytd_amt": "31879"}]
    assert side_figures("2026-12-24", r3, r5) == (81548, 29061)
    for a_, b_ in ((r3[1:], r5), (r3, r5[1:]), (r3 + r3[:1], r5)):      # no bill row, a check row missing, two bill rows: refused
        try: side_figures("2026-12-24", a_, b_); raise SystemExit("side figures accepted a bad day")
        except ValueError: pass
    rec["disc"], rec["checks"] = 81548, 29061
    assert rec["grp"]["dep"]["withheld"] == [11766, 862514] and rec["grp"]["dep"]["customs"] == [316, 79904] and rec["grp"]["wd"]["defense"] == [1679, 171298]
    assert rec["grp"]["dep"]["other"] == [3919, 294806] and rec["grp"]["wd"]["other"] == [12472, 1289635]      # the published total decides, rounding included
    assert rec["grp"]["wd"]["ss"] == [-12, 379666] and rec["debt"] == {"dep": [344981, 8743948], "wd": [342113, 8202478]} and rec["unmapped"] == []
    for side in ("dep", "wd"):
        for i in (0, 1): assert sum(v[i] for v in rec["grp"][side].values()) + rec["debt"][side][i] == rec["tot"][side][i]
    # a line nobody has seen goes to other lines and is reported; a subtotal row is never added
    r3 = r2 + [row("Withdrawals", "Dept of Something New", 5, 5), row("Withdrawals", "Sub-Total Withdrawals", 14141, 2006972), row("Withdrawals", "Other Withdrawals", 1, 1, desc="Tennessee Valley Authority (net)")]
    rec3 = parse_day("2026-12-24", r3, r1)
    assert rec3["unmapped"] == ["Dept of Something New", "Other Withdrawals: Tennessee Valley Authority (net)"] and rec3["skipped"] == ["Sub-Total Withdrawals"] and rec3["grp"]["wd"] == rec["grp"]["wd"]
    # a day that does not add up is refused: a missing big line, a wrong total, a broken balance, no debt line
    def refused(a, b):
        try: parse_day("2026-12-24", a, b)
        except ValueError: return True
        return False
    assert refused([r for r in r2 if r["transaction_catg"] != "NASA"], r1)
    assert refused([dict(r, transaction_today_amt="361059") if r["account_type"] == TOTAL_ACCT["dep"] else r for r in r2], r1)
    assert refused(r2, [t1(T1["open"], 872525, 984046), t1(T1["in"], 361058, 10102733), t1(T1["out"], 356254, 10209450), t1(T1["close"], 877429, 877429)])
    assert refused([r for r in r2 if r["transaction_catg"] != DEBT_OUT], r1) and refused(r2, r1[:3])
    assert refused([dict(r, transaction_fytd_amt="null") if r["transaction_catg"] == "NASA" else r for r in r2], r1)
    # shaping, the file's own check, and the guards
    back = {TOTAL_ACCT["dep"]: 361058, TOTAL_ACCT["wd"]: 356254, DEBT_IN: 344981, DEBT_OUT: 342113, "Dept of Justice (DOJ)": 16077, "NASA": 14141}      # take one day off the running totals
    p2 = [dict(r, transaction_fytd_amt=str(int(r["transaction_fytd_amt"]) - back.get(r["transaction_catg"] if r["transaction_catg"] != "null" else r["account_type"], 0))) for r in r2]
    prev = parse_day("2026-12-23", p2, [t1(T1["open"], 867721, 984046), t1(T1["in"], 361058, 9741675), t1(T1["out"], 356254, 9853196), t1(T1["close"], 872525, 872525)])
    prev["disc"], prev["checks"] = 75230, 28000
    doc = shape({"2026-12-24": rec, "2026-12-23": prev}, 2027); doc["years"] = {}
    assert doc["days"]["ytd"]["billDisc"] == [75230, 81548] and doc["days"]["ytd"]["refundChecks"] == [28000, 29061]
    # the bill discount is carried beside the groups and is in no total: money out is the same with or without it
    assert doc["days"]["ytd"]["out"][1] - doc["days"]["ytd"]["debtOut"][1] == sum(doc["days"]["ytd"]["wd"][k][1] for k in doc["days"]["ytd"]["wd"]) == 2006972
    assert MAP["wd"][norm("Unclassified")] == "unclass" == MAP["dep"][norm("Unclassified - Deposits")] and MAP["dep"][norm("Taxes - Federal Unemployment (FUTA)")] == "payroll"
    assert MAP["wd"][norm("United States Postal Service (USPS)")] == "postal" == MAP["dep"][norm("United States Postal Service (USPS)")]
    assert doc["days"]["d"] == ["2026-12-23", "2026-12-24"] and doc["days"]["ytd"]["wd"]["interest"] == [166373, 166373] and doc["recent"]["wd"][1] == ["Interest on Treasury Securities", "interest", 166373, [2, 2]]
    assert doc["groups"]["wd"][-1] == ["other", "Other lines"] and doc["days"]["close"] == [872525, 877329] and doc["fyOpen"] == {"2027": 984046}
    assert doc["days"]["ytd"]["wd"]["other"] == [1289635 - 14141, 1289635] and check_doc(doc) == 2
    for path in (("ytd", "wd", "interest"), ("ytd", "debtIn"), ("close",)):      # a running total off by a million, or a balance off by more than rounding: refused
        bad = json.loads(json.dumps(doc)); a = bad["days"]
        for k in path[:-1]: a = a[k]
        a[path[-1]][1] += 1 if path[0] == "ytd" else TOL_BAL + 1
        try: check_doc(bad); raise SystemExit("a file that does not add up passed the check: %s" % (path,))
        except AssertionError: pass
    yr = year_record("2026-09-30", rec); assert usable(yr) and not usable(dict(yr, wd={"interest": 1})) and not usable(None) and yr["billDisc"] == 81548
    assert yr["wd"]["interest"] == 166373 and sum(yr["dep"].values()) + yr["debtIn"] == yr["in"]
    one = json.loads(json.dumps(doc)); one["days"] = {"d": ["2026-12-23"]}; one["through"] = "2026-12-23"
    assert shrunk(doc, one) and not shrunk(one, doc) and not shrunk({}, doc)
    gap = json.loads(json.dumps(doc)); gap["days"]["d"] = ["2026-12-24"]      # same latest day, a day missing before it
    assert shrunk(doc, gap) and not shrunk(doc, doc)
    assert numbers(dict(doc, generated_at="a")) == numbers(dict(doc, generated_at="b")) and numbers(doc) != numbers(dict(doc, fy=2028))
    # the published file, if it is there: every day must add up
    try: pub = json.load(open(OUT))
    except Exception: pub = None
    if pub: print("published file: %d statement days and %d fiscal years add up to the Treasury's totals" % (check_doc(pub), len(pub["years"])))
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    try: doc = build(old, rebuild="--rebuild" in sys.argv)
    except Exception as e:
        if old.get("days"): log("daily treasury statement failed, keeping the last numbers (through %s):" % old.get("through"), repr(e)); return
        log("daily treasury statement failed and there is no earlier file: not writing:", repr(e)); sys.exit(1)
    if old and numbers(old) == numbers(doc): log("no change (latest statement %s)" % doc["through"]); return
    if shrunk(old, doc): log("the new file has fewer statement days than the published one: not writing"); return
    doc["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT + ".part", "w") as f: json.dump(doc, f, separators=(",", ":"))
    os.replace(OUT + ".part", OUT)
    log("wrote", OUT, len(doc["days"]["d"]), "statement days,", doc["days"]["d"][0], "to", doc["through"], "; fiscal years", ", ".join(sorted(doc["years"])), "; %.0f KB" % (os.path.getsize(OUT) / 1024))

if __name__ == "__main__": main()
