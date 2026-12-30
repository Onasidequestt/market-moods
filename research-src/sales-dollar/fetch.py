#!/usr/bin/env python3
"""Writes data/sales-dollar.json for research/sales-dollar.html. Standard library only.

  python3 research-src/sales-dollar/fetch.py [--selfcheck]

Source, public, free, no key:
  SEC  XBRL company facts, one file per company with every number it has tagged in its filings:
         data.sec.gov/api/xbrl/companyfacts/CIK##########.json
       Ticker to CIK: www.sec.gov/files/company_tickers.json.
       (The XBRL "frames" API holds one tag per call for periods that match a calendar year or quarter. A split of
       sales needs up to forty tags for each company's own fiscal year, and a retailer's year ending in late January
       does not sit in a calendar frame, so company facts are read instead: one request per company.)
  This site: data/companies.json (the S&P 500 list with sectors, kept by the site's own companies job).

What it builds: for every company on the list outside Financials and Real Estate, and every fiscal year from 2010,
one row that splits sales into seven parts which add up to sales exactly:

  run    costs of goods, staff and running the business = sales - profit before tax - interest - R&D - depreciation.
         It is net of other income (interest earned on cash, gains and losses outside the main business).
  rd     research and development, the largest of the research tags (null where the company reports none: it then
         sits inside run)
  da     the company's depreciation and amortization line, the largest reading of it (see depreciation()); null where
         nothing standard is tagged
  int    interest expense, the largest of the interest-expense tags (cash interest paid where none is tagged; null
         where neither is tagged)
  A null line is "not reported", never zero: its amount is inside run, so the parts still add up to sales. A figure
  that drops for what looks like a tagging reason is held out the same way and flagged (see hold()).
  tax    income tax expense
  ni     net income that belongs to the company's shareholders
  oth    sales - the six parts above = profit before tax - tax - net income: the share of profit that belongs to
         outside partners in subsidiaries, results of businesses sold or closed, and profit from companies part-owned

Only full fiscal years from annual reports (10-K, 10-K/A, 10-KT; a period of 350 to 380 days) are used. Where a later
annual report gives a new figure for the same year, the later one is used. Two checks, both must pass or the
company-year is left out and counted (see check_top and check_bottom):
  1. Sales against costs. The sales figure is tested against the cost totals and profit lines the company tagged
     for the same year (sales - cost of sales = gross profit, sales - total costs = operating income, and so on;
     the full list is in check_top). A figure that fits within 0.5% of sales is confirmed ("t" rows). Where several
     sales tags carry different numbers, the one that fits is used; if none fits, the year is left out. Where the
     filing tags one sales figure and its cost lines do not form a total that can be tested, that one figure is used
     and the row is marked "u" (sales as tagged, not confirmed).
  2. Profit before tax - tax = net income, after the items the company tagged between them, within 0.5% of sales.
Nothing is estimated, carried forward or interpolated.

About 400 SEC requests on a cold run (one per company, three older filers and the ticker list), 0.4 s apart (under 3 a second; the SEC allows 10), cached on disk in
~/marketmoods-sales-dollar/cache when that folder exists (SD_CACHE overrides). If the SEC fails, the last published
file stays. The file is written only when a number changed.
"""
import gzip, hashlib, json, os, sys, time, urllib.error, urllib.request
from datetime import date, datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "sales-dollar.json")
# The SEC asks automated readers to name themselves: SEC_UA overrides the default (same handling as smart-money/fetch.py).
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("SD_CACHE") or os.path.expanduser("~/marketmoods-sales-dollar/cache")
FIRST = 2010                 # first fiscal year kept (XBRL tagging was phased in from mid-2009; 2010 is the first year most large companies tagged in full)
LEFT_OUT = ("Financials", "Real Estate")
TOL = 0.005                  # both checks: half of 1% of the year's sales
FAR = 0.20                   # a lone sales figure this far (20% of sales) from every cost total it can be tested against is left out
# Known under-reads the rules cannot see, kept by hand: (ticker, fiscal year) -> lines shown as "held". Reasons in the README.
HELD_BY_HAND = {("AMD", 2022): ["da"]}
PRED = {2115436: 34088, 1996862: 1144519, 2134688: 96021}   # new holding-company CIK -> the CIK that filed before it (Exxon Mobil, Bunge, Sysco)

# ---- tags, in order of preference ----
REV = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax",
       "SalesRevenueNet", "RegulatedAndUnregulatedOperatingRevenue", "HealthCareOrganizationRevenue"]
REV_PARTS = ["SalesRevenueGoodsNet", "SalesRevenueServicesNet"]          # used only as their sum, and only when no tag above exists
PRE = ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
       "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"]
PRE_SPLIT = ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesForeign"]
TAX = ["IncomeTaxExpenseBenefit", "IncomeTaxExpenseBenefitContinuingOperations"]
NI = ["NetIncomeLoss"]                                                   # then the fallbacks in net_income()
NI_COMMON = ["NetIncomeLossAvailableToCommonStockholdersBasic"]
INT = ["InterestExpense", "InterestExpenseNonoperating", "InterestAndDebtExpense", "InterestExpenseDebt", "InterestExpenseBorrowings", "InterestExpenseLongTermDebt"]
INT_ALL = INT + ["InterestExpenseRelatedParty"]             # the largest is used (T-Mobile's 2011-2012 interest was owed to its parent)
INT_PAID = ["InterestPaidNet", "InterestPaid"]
DA = ["DepreciationDepletionAndAmortization", "DepreciationAmortizationAndAccretionNet", "DepreciationAndAmortization"]
DA_PARTS = ["Depreciation", "AmortizationOfIntangibleAssets"]
# every tag that is a total of depreciation and amortization, or the part of it shown inside a cost line: the largest is used
DA_ALL = DA + ["CostOfGoodsAndServicesSoldDepreciationAndAmortization", "CostOfGoodsSoldDepreciationDepletionAndAmortization",
               "CostOfGoodsSoldDepreciationAndAmortization", "UtilitiesOperatingExpenseDepreciationAndAmortization", "OtherDepreciationAndAmortization"]
DA_DEP = ["Depreciation", "DepreciationNonproduction"]
JUMP = 2.5                   # a line more than 2.5 times above or below the years around it is looked at by the hold rule (see hold())
STEADY = 1.5                 # ... but only while sales stay within 1.5 times of those years
RUN = 3                      # ... and only for a stretch of up to three years
FLOOR = 0.005                # ... and only when the gap is at least half a cent per dollar of sales
RD = ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost",
      "ResearchAndDevelopmentExpenseSoftwareExcludingAcquiredInProcessCost"]
DIV = ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends", "PaymentsOfOrdinaryDividends"]
BUY = ["PaymentsForRepurchaseOfCommonStock", "PaymentsForRepurchaseOfEquity"]
BUY_EQ = ["StockRepurchasedDuringPeriodValue", "StockRepurchasedAndRetiredDuringPeriodValue", "TreasuryStockValueAcquiredCostMethod"]
CAPEX = ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsToAcquireOilAndGasPropertyAndEquipment",
         "PaymentsToAcquireOtherPropertyPlantAndEquipment", "PaymentsForCapitalImprovements"]
OCF = ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"]
# cost totals and profit lines used only to test the sales figure
CG = ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold", "CostOfServices", "CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"]
SGA = ["SellingGeneralAndAdministrativeExpense"]
AM = ["AmortizationOfIntangibleAssets"]
NONOP = ["NonoperatingIncomeExpense", "OtherNonoperatingIncomeExpense"]
# items a company may tag between profit before tax and net income
NCI = ["NetIncomeLossAttributableToNoncontrollingInterest"]
DISC = ["IncomeLossFromDiscontinuedOperationsNetOfTax", "IncomeLossFromDiscontinuedOperationsNetOfTaxAttributableToReportingEntity"]
EQM = ["IncomeLossFromEquityMethodInvestments"]
PREF = ["PreferredStockDividendsAndOtherAdjustments", "DividendsPreferredStock"]
ALL_TAGS = sorted(set(REV + REV_PARTS + PRE + PRE_SPLIT + TAX + NI + INT_ALL + INT_PAID + DA_ALL + DA_DEP + DA_PARTS + RD + DIV + BUY + BUY_EQ + CAPEX + OCF + CG + SGA + AM
                      + NCI + DISC + EQM + PREF + NI_COMMON + NONOP + ["OtherCostOfOperatingRevenue", "GrossProfit", "OperatingIncomeLoss", "CostsAndExpenses", "OperatingExpenses",
                                                   "BenefitsLossesAndExpenses", "ProfitLoss"]))
WHY = {"nosales": "no sales figure tagged for the year", "sales": "two sales tags disagree and neither fits the costs and profit lines tagged",
       "ambig": "two sales tags disagree and the filing has no cost total to settle it",
       "far": "the sales figure is more than 20% away from every cost total tagged", "nopre": "no profit before tax tagged",
       "notax": "no income tax tagged", "noni": "no net income tagged", "bottom": "profit before tax, tax and net income do not reconcile",
       "parts": "interest, R&D and depreciation add up to more than all costs", "zero": "sales of zero or less", "noyear": "no annual report for the year in the SEC data"}

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = [0.0]
def get(url, max_age=None):
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest()) if os.path.isdir(CACHE) else None
    if p and os.path.exists(p) and (max_age is None or time.time() - os.path.getmtime(p) < max_age): return open(p, "rb").read()
    last = None
    for i in range(3):
        try:
            wait = 0.4 - (time.time() - _last[0])
            if wait > 0: time.sleep(wait)
            _last[0] = time.time()
            req = urllib.request.Request(url, headers={"User-Agent": SEC_UA, "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req, timeout=90) as r:
                b = r.read()
                if r.headers.get("Content-Encoding") == "gzip": b = gzip.decompress(b)
            if p:
                with open(p + ".part", "wb") as f: f.write(b)
                os.replace(p + ".part", p)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            last = e; time.sleep(2 + 4 * i)
        except Exception as e:
            last = e; time.sleep(2 + 4 * i)
    raise last

# ---------- reading one company ----------
def D(s): return date.fromisoformat(s)

def annual(facts):
    """[{start, end, val, filed, form}] -> {end: val}: full fiscal years (350 to 380 days) from annual reports only.
    For each period the most recently filed value wins, so a restated figure replaces the first one."""
    out = {}
    for x in sorted(facts, key=lambda x: (x.get("filed", ""), x.get("accn", ""))):
        if not x.get("start") or not str(x.get("form", "")).startswith("10-K"): continue
        if 350 <= (D(x["end"]) - D(x["start"])).days <= 380: out[x["end"]] = x["val"]
    return out

def table(gaap):
    """us-gaap facts of one company -> {tag: {end: value}} for the tags this tool reads."""
    A = {}
    for t in ALL_TAGS:
        f = gaap.get(t)
        if f and "USD" in f.get("units", {}):
            a = annual(f["units"]["USD"])
            if a: A[t] = a
    return A

def fiscal_year(end):
    """A fiscal year ending in June to December carries that year's number; one ending in January to May carries the
    year before (a retailer's year ending January 2026 is fiscal 2025). This is the usual data-vendor convention."""
    y, m = int(end[:4]), int(end[5:7])
    return y if m >= 6 else y - 1

def first(A, e, tags):
    for t in tags:
        v = A.get(t, {}).get(e)
        if v is not None: return v, t
    return None, None

def sales_candidates(A, e):
    """[(value, tag)] distinct sales figures tagged for the year, in order of preference."""
    out = []
    for t in REV:
        v = A.get(t, {}).get(e)
        if v is not None and v not in [o[0] for o in out]: out.append((v, t))
    if not out:
        g, s = A.get(REV_PARTS[0], {}).get(e), A.get(REV_PARTS[1], {}).get(e)
        if g is not None or s is not None: out.append(((g or 0) + (s or 0), "+".join(t for t, v in zip(REV_PARTS, (g, s)) if v is not None)))
    return out

def check_top(A, e, R):
    """Smallest gap, as a share of sales, between this sales figure and the cost totals and profit lines tagged for
    the same year. None when the filing has nothing to test against. Each line is one way an income statement adds up:
      sales - cost of sales [- other cost of sales, such as excise taxes] = gross profit
      sales - cost of sales - operating expenses = operating income
      sales - cost of sales - selling and office costs [- R&D] [- depreciation] [- amortization] = operating income
      sales - total costs and expenses = operating income
      sales - total costs and expenses [- interest] [+ other income] = profit before tax
      sales - operating expenses (tagged as the total) = operating income
      sales - benefits, losses and expenses = profit before tax, or operating income (health insurers)
    Returns (smallest gap over all lines, smallest gap over the lines whose cost figure is a total by definition:
    gross profit, total costs and expenses, benefits and expenses)."""
    g = lambda t: A.get(t, {}).get(e)
    oi, gp, ox, ble, ocor = g("OperatingIncomeLoss"), g("GrossProfit"), g("OperatingExpenses"), g("BenefitsLossesAndExpenses"), g("OtherCostOfOperatingRevenue")
    pres = [v for v in (g(PRE[0]), g(PRE[1])) if v is not None]
    cgs = [g(t) for t in CG if g(t) is not None]
    if g("CostOfGoodsSold") is not None and g("CostOfServices") is not None: cgs.append(g("CostOfGoodsSold") + g("CostOfServices"))
    I = abs(first(A, e, INT)[0] or 0); non = first(A, e, NONOP)[0] or 0
    sga = g(SGA[0]); opt = [v for v in (first(A, e, RD)[0], first(A, e, DA)[0], g(AM[0])) if v]
    gaps, whole = [], []            # whole: only the lines that are totals by definition (used for the "far" rule)
    for cg in cgs:
        if gp is not None: whole += [R - cg - gp, R - cg - (ocor or 0) - gp]
        if oi is not None and ox is not None: gaps.append(R - cg - ox - oi)
        if oi is not None and sga is not None:
            for m in range(1 << len(opt)): gaps.append(R - cg - sga - sum(v for i, v in enumerate(opt) if m >> i & 1) - oi)
    tot = g("CostsAndExpenses")
    if tot is not None:
        if oi is not None: whole.append(R - tot - oi)
        for p in pres: whole += [R - tot - p, R - tot - I - p, R - tot + non - p, R - tot - I + non - p]
    if ox is not None and oi is not None: gaps.append(R - ox - oi)
    if ble is not None: whole += [R - ble - p for p in pres] + ([R - ble - oi] if oi is not None else [])
    if not (gaps or whole) or not R: return None, None
    return min(abs(x) for x in gaps + whole) / abs(R), (min(abs(x) for x in whole) / abs(R) if whole else None)

def net_income(A, e):
    """(value, how) net income that belongs to the company's shareholders. Most companies tag NetIncomeLoss in the
    annual report. Others tag only the figure with partners' share included (ProfitLoss) and the partners' share, or
    only net income available to common shareholders (after preferred dividends, which then sit in "oth")."""
    g = lambda t: A.get(t, {}).get(e)
    if g(NI[0]) is not None: return g(NI[0]), "ni"
    pl, nci = g("ProfitLoss"), g(NCI[0])
    if pl is not None and nci is not None: return pl - nci, "pl-nci"
    if g(NI_COMMON[0]) is not None: return g(NI_COMMON[0]), "common"
    if pl is not None: return pl, "pl"
    return None, None

def pretax(A, e, T, N):
    """[(value, how)] candidates for profit before tax. Tagged lines first. A company with no foreign operations may
    tag only the domestic line. Where none is tagged and the company reports no business sold or closed, profit
    before tax is net income (partners' share included where tagged) plus tax: "d" rows."""
    g = lambda t: A.get(t, {}).get(e)
    out = [(g(t), "p") for t in PRE if g(t) is not None]
    if out: return out
    dom, forn = g(PRE_SPLIT[0]), g(PRE_SPLIT[1])
    if dom is not None: return [(dom + (forn or 0), "p")]
    if not first(A, e, DISC)[0] and T is not None and N is not None:
        pl = g("ProfitLoss")
        return [((pl if pl is not None else N) + T, "d")]
    return []

def check_bottom(A, e, R, P, T, N):
    """Gap, as a share of sales, in: profit before tax - tax = net income, after the items a company may tag between
    them (profit of partners in subsidiaries, results of businesses sold or closed, profit from part-owned companies,
    preferred dividends). An item is used with the sign that makes the lines meet, since filers sign them both ways."""
    items = [first(A, e, tags)[0] for tags in (NCI, DISC, EQM, PREF)]
    pl = A.get("ProfitLoss", {}).get(e)
    if pl is not None and items[0] is None: items[0] = pl - N
    items = [v for v in items if v]
    base = P - T - N; best = abs(base)
    for m in range(3 ** len(items)):
        s, k = base, m
        for v in items:
            s += (0, v, -v)[k % 3]; k //= 3
        best = min(best, abs(s))
    return best / abs(R)

def largest(A, e, tags):
    """(value, tag) of the largest figure tagged under any of these tags for the year, as a positive number. A tag
    earlier in the list that is within 0.5% of the largest is used instead: notes often repeat a line rounded
    (Apple's depreciation is 11,698 on the cash-flow statement and 11,700 in a note)."""
    got = [(abs(A[t][e]), t) for t in tags if e in A.get(t, {})]
    if not got: return None, None
    top = max(v for v, _ in got)
    return next((v, t) for v, t in got if v >= top * (1 - TOL))

def depreciation(A, e, addam=False):
    """(depreciation and amortization for the year, how it was read) or (None, "") when nothing standard is tagged.
    Companies tag this line in several ways and often tag a part beside the total, so every reading below is a lower
    bound and the largest is used:
      "t"  the largest of the total tags (DA_ALL)
      "s"  depreciation + amortization of intangibles, when that is more than the largest total tag (Intel tagged a
           $177 million side figure as a total for years; McKesson's total sits under another tag than its parts)
      "d"  depreciation alone, when no total and no amortization is tagged (Alphabet from 2021)
      "a"  the largest total tag + amortization of intangibles, when the amortization alone is bigger than that "total"
           and no depreciation line is tagged: the total cannot contain the amortization, so it is the depreciation
           line (Cisco, Jacobs). addam=True applies the same reading to a year where the amortization is
           smaller: company_years sets it for a company whose "total" is exceeded by its amortization in any year,
           so that its record does not step when the amortization crosses the total (Cisco 2024 to 2025)."""
    tot, _ = largest(A, e, DA_ALL)
    dep, _ = largest(A, e, DA_DEP)
    am = A.get(AM[0], {}).get(e)
    am = abs(am) if am is not None else None
    best = (tot, "t") if tot is not None else (None, "")
    if dep is not None:                                     # amortization of intangibles with no depreciation beside it is a part, not the line
        parts = dep + (am or 0)
        if best[0] is None or parts > best[0] * (1 + TOL): best = (parts, "s" if am is not None else "d")    # not for a rounding gap
    if tot is not None and dep is None and am is not None and (am > tot or addam): best = (tot + am, "a")
    return best

def year_row(A, e, addam=False):
    """One fiscal year of one company -> (row, None) or (None, reason). row is a dict of dollars."""
    cands = sales_candidates(A, e)
    if not cands: return None, "nosales"
    if all(c[0] <= 0 for c in cands): return None, "zero"
    pos = [(v, t) for v, t in cands if v > 0]
    fit = sorted((check_top(A, e, v)[0] if check_top(A, e, v)[0] is not None else 9, i, v, t) for i, (v, t) in enumerate(pos))
    if fit[0][0] <= TOL: _, _, R, rtag = fit[0]; how = "t"
    else:
        # nothing confirms a figure. "Revenues" is by definition the total and the contract-revenue tags a part of it,
        # so where Revenues is the largest figure tagged it stands as the lone figure; any other disagreement is left out
        if len(pos) > 1 and pos[0][1] == "Revenues" and pos[0][0] >= max(v for v, _ in pos): pos = pos[:1]
        if len(pos) > 1: return None, ("ambig" if fit[0][0] == 9 else "sales")
        R, rtag = pos[0]; how = "u"
        far = check_top(A, e, R)[1]
        if far is not None and far > FAR: return None, "far"
    T, _ = first(A, e, TAX)
    if T is None: return None, "notax"
    N, nhow = net_income(A, e)
    if N is None: return None, "noni"
    pres = pretax(A, e, T, N)
    if not pres: return None, "nopre"
    gap, P, phow = min((check_bottom(A, e, R, p, T, N), p, h) for p, h in pres)
    if gap > TOL: return None, "bottom"
    # interest: the largest of the interest-expense tags (one is the total, the others parts of it), else cash interest paid
    ints = [abs(A[t][e]) for t in INT_ALL if e in A.get(t, {})]         # abs: a few filers tag interest expense as a negative number
    ihow = "e"
    ipaid, _ = first(A, e, INT_PAID)
    ipaid = abs(ipaid) if ipaid is not None else None
    if ints: I, itag = largest(A, e, INT_ALL)
    elif ipaid is not None: I, ihow, itag = ipaid, "p", "paid"
    else: I, ihow, itag = None, "", ""                       # not reported: never shown as zero, and it sits inside "run"
    da, dhow = depreciation(A, e, addam)
    rd, rtag2 = largest(A, e, RD)                           # the largest research tag: J&J tags a side figure under the plain tag
    run = R - P - (I or 0) - (rd or 0) - (da or 0)
    if run < 0: return None, "parts"
    cf = first(A, e, OCF)[0] is not None            # a cash-flow statement was filed for the year
    def paid(tags):                                 # a payment line absent from a filed cash-flow statement is zero (but see company_years)
        v, _ = first(A, e, tags)
        return abs(v) if v is not None else (0 if cf else None)
    div, buy = paid(DIV), paid(BUY)
    divt, buyt = first(A, e, DIV)[0] is not None, first(A, e, BUY)[0] is not None
    # the cash tag is absent but the equity statement shows $100 million or more of shares bought back: unknown, not zero
    if first(A, e, BUY)[0] is None and any((A.get(t, {}).get(e) or 0) >= 100e6 for t in BUY_EQ): buy = None
    cap, _ = first(A, e, CAPEX)
    return {"R": R, "run": run, "rd": rd, "da": da, "int": I, "tax": T, "ni": N, "oth": P - T - N, "div": div, "buy": buy,
            "cap": abs(cap) if cap is not None else None, "how": how, "ihow": ihow, "dhow": dhow, "rtag": rtag, "phow": phow, "nhow": nhow, "end": e,
            "P": P, "ipaid": ipaid, "src": {"rd": rtag2, "da": largest(A, e, DA_ALL)[1] if dhow == "t" else dhow, "int": itag}, "divt": divt, "buyt": buyt, "held": [], "nopay": []}, None

def company_years(A):
    """{fiscal year: (row or None, reason or None, sales as tagged or None)} for every year with a sales, pretax or net income figure."""
    ends = set()
    for t in REV + REV_PARTS + PRE + NI: ends |= set(A.get(t, {}))
    out = {}
    # does this company's "total" depreciation tag leave out amortization of intangibles? Shown by any year in which
    # the amortization alone is bigger than the "total" while no depreciation line is tagged
    addam = any(largest(A, e, DA_DEP)[0] is None and largest(A, e, DA_ALL)[0] is not None and abs(v) > largest(A, e, DA_ALL)[0]
                for e, v in A.get(AM[0], {}).items())
    for e in sorted(ends):
        y = fiscal_year(e)
        if y < FIRST: continue
        row, why = year_row(A, e, addam)
        c = sales_candidates(A, e)
        if y in out and out[y][0] and not row: continue     # two period ends in one fiscal year: the one that passes is kept, else the later
        out[y] = (row, why, max(v for v, _ in c) if c else None)
    rows = {y: o[0] for y, o in out.items() if o[0]}
    # a payment line that is absent this year although the company tagged an amount the year before is not a known
    # zero: it is "not reported" (PG&E's 2025 common dividend sits under another tag). A tagged 0 stays 0.
    for k, tags, flag in (("div", DIV, "divt"), ("buy", BUY, "buyt")):
        was = {}
        for t in tags:
            for e, v in A.get(t, {}).items(): was[fiscal_year(e)] = max(was.get(fiscal_year(e), 0), abs(v))
        for y, r in rows.items():
            if not r[flag] and r[k] == 0 and was.get(y - 1, 0) > 0: r[k] = None; r["nopay"].append(k)
    hold(rows)
    return out

def hold(rows):
    """Holds a research, depreciation or interest figure out when it drops for what looks like a tagging reason, not a
    business one. rows: {fiscal year: row}. A held figure becomes None (shown as "held", never as a number), its
    amount stays inside "run", and the line is named in row["held"]. Every reading of these lines is a lower bound (a
    company can tag a part where other years carry the total, never more than the total), so only drops are held; a
    figure far above its neighbors stands as tagged. Two cases, both only while the year's sales are within STEADY
    (1.5x) of the years it is compared with and the gap is at least FLOOR (half a cent per dollar of sales):
      1. A stretch of one to three years in the middle of the record, every year of it more than JUMP (2.5x) below
         both the year before the stretch and the year after it, while those two years are within 2.5x of each other.
         (Ford's interest in 2014 to 2016 is the car business alone; the years on both sides include Ford Credit.)
      2. A stretch of one to three years at the start or the end of the record that is more than 2.5x below the
         nearest year outside it and was read from a different tag than that year. (Ford again, 2024 and 2025.)
    Interest is never held when the cash interest paid that the company tagged for the same year is within 2.5x of it.
    A drop that lasts longer, or that keeps its tag at the end of the record, is taken as real. The rule cannot see
    a figure that is under-read in every year, or the first low year before a real step up."""
    far = lambda a, b: (a > JUMP * b) - (b > JUMP * a)          # +1 a is far above b, -1 far below, 0 neither
    for k in ("rd", "da", "int"):
        S = [(y, r[k], r["R"], r["src"][k], r) for y, r in sorted(rows.items()) if r[k] is not None]
        n = len(S); out = set()
        def odd(m, ref):                                    # is S[m] far from S[ref], with steady sales and a gap that matters
            d = far(S[m][1], S[ref][1])
            if not d or far(S[m][2], S[ref][2]) or max(S[m][2], S[ref][2]) > STEADY * min(S[m][2], S[ref][2]): return 0
            if abs(S[m][1] - S[ref][1]) < FLOOR * S[m][2]: return 0
            if k == "int" and S[m][4]["ipaid"] is not None and not far(S[m][1], S[m][4]["ipaid"]): return 0
            return d
        for w in range(1, RUN + 1):
            for i in range(0, n - w + 1):
                j = i + w - 1; run = range(i, j + 1)
                if any(m in out for m in run): continue
                if i > 0 and j < n - 1:
                    if far(S[i - 1][1], S[j + 1][1]): continue
                    d = {odd(m, i - 1) for m in run} | {odd(m, j + 1) for m in run}
                    if d == {-1}: out |= set(run)
                elif n > w:
                    ref = j + 1 if i == 0 else i - 1
                    d = {odd(m, ref) for m in run}
                    if d == {-1} and all(S[m][3] != S[ref][3] for m in run): out |= set(run)
        for m in out:
            r = S[m][4]; r[k] = None; r["held"].append(k)
    for r in rows.values(): r["run"] = r["R"] - r["P"] - (r["int"] or 0) - (r["rd"] or 0) - (r["da"] or 0)

M = lambda v: None if v is None else int(round(v / 1e6))
KEYS = ["R", "run", "rd", "da", "int", "tax", "ni", "oth", "div", "buy", "cap"]

def pack(row):
    """dollars -> [sales, run, rd, da, int, tax, ni, oth, div, buy, capex] in whole millions. The seven parts are made
    to add up to sales exactly: "oth" takes the rounding (at most $3 million)."""
    v = [M(row[k]) for k in KEYS]
    v[7] = v[0] - (v[1] + (v[2] or 0) + (v[3] or 0) + (v[4] or 0) + v[5] + v[6])
    return v

def add(tot, v):
    for i in range(8): tot[i] += v[i] or 0
    return tot

def sums(rows):
    """Rows (packed) -> {"n", "v": sums of sales and the seven parts (a line a company does not report, or that is held,
    adds nothing to its sum and stays inside that company's "run"), "k": [companies with a research figure, with a
    depreciation figure, with an interest figure, then the sales of each of those three groups], "cash": [n, sales,
    profit, dividends, buybacks, capital spending] over the rows where all three payment lines are known}."""
    v = [0] * 8; c = [0] * 6; k = [0] * 6
    for r in rows:
        add(v, r)
        for i in (2, 3, 4):
            if r[i] is not None: k[i - 2] += 1; k[i + 1] += r[0]
        if None not in r[8:11]:
            c[0] += 1; c[1] += r[0]; c[2] += r[6]; c[3] += r[8]; c[4] += r[9]; c[5] += r[10]
    return {"n": len(rows), "v": v, "k": k, "cash": c}

# ---------- build ----------
def build(old):
    L = json.load(open(os.path.join(ROOT, "data", "companies.json")))
    tk = json.loads(get("https://www.sec.gov/files/company_tickers.json", max_age=7 * 86400))
    cikOf = {}
    for v in tk.values(): cikOf.setdefault(v["ticker"].upper().replace(".", "-"), v["cik_str"])
    co, out_n = {}, 0
    listed = set()
    for c in L["companies"]:
        k = cikOf.get(c["s"].upper())
        if not k: log("no CIK for", c["s"]); continue
        if k in listed: continue                    # a second share class of the same company
        listed.add(k)
        if c.get("sec") in LEFT_OUT: out_n += 1; continue
        co[k] = {"s": c["s"], "n": c["n"].replace(" (Class A)", "").replace(" (Class B)", "").replace(" (Class C)", ""), "sec": c.get("sec")}
    oldrows = {r["s"]: r for r in (old or {}).get("rows", [])}
    def facts(k): return json.loads(get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{k:010d}.json", max_age=5 * 86400))["facts"].get("us-gaap", {})
    per, fails = {}, 0
    for i, k in enumerate(sorted(co)):
        try:
            A = table(facts(k))
            if k in PRED:                           # a new holding company: the predecessor's older years go underneath
                for t, a in table(facts(PRED[k])).items(): A[t] = {**a, **A.get(t, {})}
            per[k] = company_years(A)
            for (tk_, yr), lines in HELD_BY_HAND.items():
                r = per[k].get(yr, (None,))[0] if tk_ == co[k]["s"] else None
                for ln in lines if r else []:
                    if r[ln] is not None: r[ln] = None; r["held"].append(ln)
                if r: r["run"] = r["R"] - r["P"] - (r["int"] or 0) - (r["rd"] or 0) - (r["da"] or 0)
        except Exception as e:
            fails += 1; log("companyfacts", k, co[k]["s"], repr(e))
            if fails > 40: raise ValueError("too many SEC failures")
        if i % 100 == 99: log(i + 1, "companies read")
    # the latest fiscal year that at least 85% of the companies read have an annual report for
    ny = lambda y: sum(1 for P in per.values() if y in P)
    last = max(y for y in range(FIRST, date.today().year + 1) if ny(y) >= 0.85 * len(per))
    years = list(range(FIRST, last + 1))
    rows, left = [], []
    for k, c in co.items():
        if k not in per:
            if c["s"] in oldrows: rows.append(oldrows[c["s"]])       # the SEC failed for this one: keep the last published row
            else: left.append([c["s"], c["n"], c["sec"], "noyear", None])
            continue
        P = per[k]; y = {}
        for yr in years:
            if yr in P and P[yr][0]: y[str(yr)] = pack(P[yr][0])
        r = {"s": c["s"], "n": c["n"], "sec": c["sec"], "y": y}
        lr = P.get(last, (None, "noyear", None))
        if lr[0]:
            r["end"] = lr[0]["end"]; r["tag"] = lr[0]["rtag"]; r["how"] = lr[0]["how"]; r["ih"] = lr[0]["ihow"]; r["dh"] = lr[0]["dhow"]
            if lr[0]["phow"] == "d": r["pd"] = 1
            if lr[0]["nhow"] != "ni": r["nh"] = lr[0]["nhow"]
        else:
            left.append([c["s"], c["n"], c["sec"], lr[1], M(lr[2])])
        r["bad"] = {str(yr): P[yr][1] for yr in years if yr in P and not P[yr][0]}
        # per year: lines held out by hold() ("rd", "da", "int") and payment lines not reported ("div", "buy")
        hl = {str(yr): P[yr][0]["held"] + P[yr][0]["nopay"] for yr in years if yr in P and P[yr][0] and (P[yr][0]["held"] or P[yr][0]["nopay"])}
        if hl: r["hold"] = hl
        ip = [yr for yr in years if yr in P and P[yr][0] and P[yr][0]["ihow"] == "p" and P[yr][0]["int"] is not None]
        if ip: r["ip"] = ip                             # years whose interest figure is cash interest paid, not the expense
        rows.append(r)
    rows.sort(key=lambda r: -(r["y"].get(str(last), [0])[0]))
    Y = str(last)
    ok = [r for r in rows if Y in r["y"]]
    secs = sorted({r["sec"] for r in rows})
    now = {"all": sums([r["y"][Y] for r in ok]), "sec": {s: sums([r["y"][Y] for r in ok if r["sec"] == s]) for s in secs}}
    now["int"] = [sum(1 for r in ok if r.get("ih") == h) for h in ("e", "p", "")]
    now["held"] = [sum(1 for r in ok if k in r.get("hold", {}).get(Y, [])) for k in ("rd", "da", "int", "div", "buy")]
    now["tested"] = sum(1 for r in ok if r.get("how") == "t")
    now["preDerived"] = sum(1 for r in ok if r.get("pd"))
    now["niOther"] = sum(1 for r in ok if r.get("nh"))
    # history: every company that passes in that year, and a fixed set that passes in every year from `since`
    def fixed(since): return [r for r in rows if all(str(yr) in r["y"] for yr in range(since, last + 1))]
    since = FIRST
    fx = fixed(since)
    hist = {"years": years, "since": since,
            "any": [sums([r["y"][str(yr)] for r in rows if str(yr) in r["y"]]) for yr in years],
            "fixed": [sums([r["y"][str(yr)] for r in fx]) for yr in range(since, last + 1)],
            "bad": [sum(1 for r in rows if str(yr) in r.get("bad", {})) for yr in years]}
    for r in rows:
        r["fx"] = 1 if r in fx else 0
    left.sort(key=lambda x: -(x[4] or 0))
    okSales = now["all"]["v"][0]; leftSales = sum(x[4] or 0 for x in left)
    cov = {"list": len(listed), "leftOutBySector": out_n, "eligible": len(co), "ok": len(ok), "okSales": okSales, "leftSales": leftSales,
           "leftNoSales": sum(1 for x in left if not x[4])}
    return {"year": last, "rows": rows, "now": now, "hist": hist, "left": left, "cov": cov, "why": WHY, "tol": TOL,
            "listAt": list_date(L.get("roster_at") or L.get("generated_at"))}

def list_date(v):
    """The date the site's company list was last checked: epoch seconds, epoch milliseconds or an ISO string -> yyyy-mm-dd."""
    if isinstance(v, (int, float)): return datetime.fromtimestamp(v / (1000 if v > 1e11 else 1), timezone.utc).strftime("%Y-%m-%d")
    return str(v or "")[:10]

def selfcheck():
    F = [{"start": "2024-01-01", "end": "2024-12-31", "val": 100, "filed": "2025-02-01", "form": "10-K"},
         {"start": "2024-01-01", "end": "2024-12-31", "val": 104, "filed": "2026-02-01", "form": "10-K"},      # restated a year later: wins
         {"start": "2024-01-01", "end": "2024-12-31", "val": 999, "filed": "2026-03-01", "form": "8-K"},       # not an annual report
         {"start": "2024-10-01", "end": "2024-12-31", "val": 30, "filed": "2025-02-01", "form": "10-K"},       # a quarter inside a 10-K
         {"start": "2024-01-01", "end": "2024-09-30", "val": 70, "filed": "2024-11-01", "form": "10-Q"},       # nine months
         {"start": "2023-01-29", "end": "2024-02-03", "val": 55, "filed": "2024-03-20", "form": "10-K"},       # a 53-week year
         {"end": "2024-12-31", "val": 7, "filed": "2025-02-01", "form": "10-K"}]                                # a balance, no start
    assert annual(F) == {"2024-12-31": 104, "2024-02-03": 55}
    assert fiscal_year("2025-12-31") == 2025 and fiscal_year("2026-01-31") == 2025 and fiscal_year("2025-06-30") == 2025 and fiscal_year("2025-05-31") == 2024
    e = "2025-12-31"
    def co(**k): return {t: {e: v} for t, v in k.items()}
    base = dict(CostOfRevenue=600, GrossProfit=400, OperatingIncomeLoss=200, ResearchAndDevelopmentExpense=50,
                DepreciationDepletionAndAmortization=40, InterestExpense=10, IncomeTaxExpenseBenefit=38, NetIncomeLoss=150,
                NetCashProvidedByUsedInOperatingActivities=220, PaymentsOfDividends=30, PaymentsToAcquirePropertyPlantAndEquipment=60)
    base[PRE[0]] = 190
    # a wrong, larger "Revenues" beside the right contract-revenue tag: the one that fits cost of sales + gross profit is used
    A = co(Revenues=1500, RevenueFromContractWithCustomerExcludingAssessedTax=1000, **base)
    assert check_top(A, e, 1000) == (0, 0) and check_top(A, e, 1500)[1] > FAR
    row, why = year_row(A, e)
    assert why is None and row["R"] == 1000 and row["rtag"] == "RevenueFromContractWithCustomerExcludingAssessedTax" and row["how"] == "t"
    assert row["run"] == 1000 - 190 - 10 - 50 - 40 and row["oth"] == 190 - 38 - 150 and row["buy"] == 0 and row["div"] == 30 and row["cap"] == 60
    assert row["run"] + row["rd"] + row["da"] + row["int"] + row["tax"] + row["ni"] + row["oth"] == row["R"]
    # sales that fit nothing tagged: left out, never patched
    assert year_row(co(Revenues=1500, **base), e) == (None, "far")
    assert year_row(co(SalesRevenueNet=1500, RevenueFromContractWithCustomerExcludingAssessedTax=1400, **base), e) == (None, "sales")
    # a lone sales figure 3% away from the only total it can be tested against (other lines sit between): used, marked "u"
    r = year_row(co(Revenues=1030, **base), e)[0]; assert r["how"] == "u" and r["R"] == 1030
    # no cost total at all: one sales figure is used and marked "u"; two different ones are left out
    thin = {k: v for k, v in base.items() if k not in ("CostOfRevenue", "GrossProfit", "OperatingIncomeLoss")}
    assert year_row(co(Revenues=1000, **thin), e)[0]["how"] == "u"
    assert year_row(co(SalesRevenueNet=900, RevenueFromContractWithCustomerExcludingAssessedTax=1000, **thin), e) == (None, "ambig")
    assert year_row(co(Revenues=1000, SalesRevenueNet=1000, **thin), e)[0]["R"] == 1000
    # bottom check: 190 - 38 = 152, net income 150, the partners' share of 2 is tagged: passes. Untagged gap of 30: fails
    assert check_bottom(co(NetIncomeLossAttributableToNoncontrollingInterest=2), e, 1000, 190, 38, 150) == 0
    assert check_bottom(co(ProfitLoss=152), e, 1000, 190, 38, 150) == 0
    assert check_bottom({}, e, 1000, 190, 38, 150) == 0.002
    assert year_row(co(Revenues=1000, **dict(base, NetIncomeLoss=120)), e) == (None, "bottom")
    # net income fallbacks, and profit before tax derived only when none is tagged and nothing was sold or closed
    assert net_income(co(ProfitLoss=152, NetIncomeLossAttributableToNoncontrollingInterest=2), e) == (150, "pl-nci")
    assert net_income(co(NetIncomeLossAvailableToCommonStockholdersBasic=149, ProfitLoss=152), e) == (149, "common")
    assert net_income(co(ProfitLoss=152), e) == (152, "pl") and net_income({}, e) == (None, None)
    assert pretax(co(ProfitLoss=152), e, 38, 150) == [(190, "d")] and pretax({}, e, 38, 150) == [(188, "d")]
    assert pretax(co(IncomeLossFromDiscontinuedOperationsNetOfTax=5), e, 38, 150) == []
    assert pretax({PRE_SPLIT[0]: {e: 100}, PRE_SPLIT[1]: {e: 90}}, e, 38, 150) == [(190, "p")]
    nop = {k: v for k, v in base.items() if k != PRE[0]}
    r = year_row(co(Revenues=1000, **nop), e)[0]; assert r["phow"] == "d" and r["oth"] == 0 and r["run"] == 1000 - 188 - 10 - 50 - 40
    # depreciation: the largest reading. A side figure tagged as a total (Intel), two "totals" (Salesforce), amortization
    # alone bigger than the "total" with no depreciation line (Cisco), nothing standard tagged (PG&E: not reported, never 0)
    assert depreciation(co(DepreciationAndAmortization=177, Depreciation=6752, AmortizationOfIntangibleAssets=1377), e) == (8129, "s")
    assert depreciation(co(DepreciationDepletionAndAmortization=9241, Depreciation=9000, AmortizationOfIntangibleAssets=241), e) == (9241, "t")
    assert depreciation(co(DepreciationDepletionAndAmortization=1200, DepreciationAndAmortization=3631), e) == (3631, "t")
    assert depreciation(co(DepreciationDepletionAndAmortization=11698, DepreciationAndAmortization=11700), e) == (11698, "t")   # a rounded copy
    assert depreciation(co(DepreciationDepletionAndAmortization=11698, Depreciation=8000, AmortizationOfIntangibleAssets=3700), e) == (11698, "t")
    assert largest(co(InterestExpense=10, InterestExpenseDebt=7), e, INT_ALL) == (10, "InterestExpense") and largest({}, e, INT_ALL) == (None, None)
    assert depreciation(co(DepreciationDepletionAndAmortization=700, AmortizationOfIntangibleAssets=1028), e) == (1728, "a")
    assert depreciation(co(DepreciationDepletionAndAmortization=198, Depreciation=166, AmortizationOfIntangibleAssets=726), e) == (892, "s")
    assert depreciation(co(CostOfGoodsAndServicesSoldDepreciationAndAmortization=1257), e) == (1257, "t")
    assert depreciation(co(DepreciationDepletionAndAmortization=700, AmortizationOfIntangibleAssets=698), e) == (700, "t")
    assert depreciation(co(DepreciationDepletionAndAmortization=700, AmortizationOfIntangibleAssets=698), e, True) == (1398, "a")
    assert depreciation(co(DepreciationDepletionAndAmortization=9241, Depreciation=9000, AmortizationOfIntangibleAssets=241), e, True) == (9241, "t")
    cs = {t: {"2024-12-31": v, e: v} for t, v in dict(base, Revenues=1000).items()}
    cs["AmortizationOfIntangibleAssets"] = {"2024-12-31": 39, e: 60}                            # total 40 in both years
    Yc = company_years(cs); assert Yc[2024][0]["da"] == 79 and Yc[2025][0]["da"] == 100         # one reading for both years
    assert ("AMD", 2022) in HELD_BY_HAND
    assert depreciation(co(Depreciation=50), e) == (50, "d") and depreciation({}, e) == (None, "")
    assert depreciation(co(AmortizationOfIntangibleAssets=676), e) == (None, "")                # GM 2014: a part alone is not the line
    r = year_row(co(Revenues=1000, **{k: v for k, v in base.items() if k != "DepreciationDepletionAndAmortization"}), e)[0]
    assert r["da"] is None and r["run"] == 1000 - 190 - 10 - 50
    q = pack({k: (v * 1e6 if isinstance(v, (int, float)) and not isinstance(v, bool) else v) for k, v in r.items()})
    assert q[3] is None and sum(x or 0 for x in q[1:8]) == q[0] == 1000
    # research: the largest tag, not the first (J&J 2025: 109 under the plain tag, 14,665 under the full one)
    r = year_row(co(Revenues=100000, **dict({k: v * 100 for k, v in base.items()}, ResearchAndDevelopmentExpense=109,
                                            ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost=14665)), e)[0]
    assert r["rd"] == 14665 and r["src"]["rd"] == "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"
    # the hold rule. Ford's interest: car business alone in 2014-2016 (a dip between two like years) and in 2024-2025
    # (the end of the record, under another tag); the years between stand. A change that keeps its tag at the end stands.
    def yrs(vals, tags=None, k="int", paid=None):
        return {2010 + i: {"R": 150000, "P": 9000, "rd": None, "da": None, "int": None, "ipaid": paid, "held": [], "nopay": [],
                           "src": {"rd": "", "da": "", "int": "", k: (tags or ["a"] * len(vals))[i]}, k: v} for i, v in enumerate(vals)}
    F = yrs([6152, 4431, 3828, 3689, 797, 773, 894, 4364, 5157, 5409, 5051, 4593, 4593, 7613, 1115, 1254], ["a"] * 14 + ["b"] * 2); hold(F)
    assert [y for y, r in F.items() if r["int"] is None] == [2014, 2015, 2016, 2024, 2025] and F[2014]["held"] == ["int"] and F[2013]["held"] == []
    assert F[2014]["run"] == 150000 - 9000 and F[2013]["run"] == 150000 - 9000 - 3689
    B = yrs([516, 477, 442, 386, 333, 275, 306, 360, 475, 722, 2156, 2714, 2561, 2459, 2725, 2771]); hold(B)       # Boeing: real, same tag
    assert all(r["int"] is not None for r in B.values())
    J = yrs([934, 1005, 318, 201, 183, 276, 772, 755]); hold(J)                                                  # four low years: stands
    assert all(r["int"] is not None for r in J.values())
    Q = yrs([9000, 9500, 3000, 9800, 9900], paid=3100); hold(Q); assert Q[2012]["int"] == 3000                    # cash interest paid agrees: stands
    Q = yrs([9000, 9500, 3000, 9800, 9900]); hold(Q); assert Q[2012]["int"] is None
    Q = yrs([14277, 14135, 15085, 17232, 109], ["x"] * 4 + ["y"], k="rd"); hold(Q); assert Q[2014]["rd"] is None and Q[2014]["held"] == ["rd"]
    Q = yrs([14277, 14135, 15085, 17232, 109], k="rd"); hold(Q); assert Q[2014]["rd"] == 109                      # same tag at the end: stands
    Q = yrs([900, 950, 300, 980, 990], k="da"); hold(Q); assert Q[2012]["da"] == 300                              # under half a cent of sales: stands
    Q = yrs([9000, 9500, 30000, 9800, 9900], k="da"); hold(Q); assert Q[2012]["da"] == 30000                      # far above its neighbors: stands
    Q = yrs([9000, 9500, 3000, 9800, 9900]); Q[2012]["R"] = 60000; hold(Q); assert Q[2012]["int"] == 3000         # sales moved too: stands
    assert year_row(co(Revenues=1000, **dict(base, InterestExpenseDebt=7)), e)[0]["int"] == 10      # the largest interest-expense tag
    # interest tagged as a negative number is read as an expense
    assert year_row(co(Revenues=1000, **dict(base, InterestExpense=-10)), e)[0]["int"] == 10
    assert year_row(co(Revenues=1000, **dict(base, NetIncomeLoss=120, IncomeLossFromDiscontinuedOperationsNetOfTax=-32)), e)[1] is None
    # missing lines
    assert year_row(co(**base), e) == (None, "nosales")
    assert year_row(co(Revenues=1000, IncomeLossFromDiscontinuedOperationsNetOfTax=-3, **nop), e) == (None, "nopre")
    assert year_row(co(Revenues=1000, **{k: v for k, v in base.items() if k != "IncomeTaxExpenseBenefit"}), e) == (None, "notax")
    assert year_row(co(Revenues=1000, **dict(base, DepreciationDepletionAndAmortization=900)), e) == (None, "parts")
    # interest: expense first, then cash paid, then none; R&D not reported is zero and flagged
    noi = {k: v for k, v in base.items() if k != "InterestExpense"}
    r = year_row(co(Revenues=1000, InterestPaidNet=9, **noi), e)[0]; assert r["int"] == 9 and r["ihow"] == "p"
    r = year_row(co(Revenues=1000, **noi), e)[0]; assert r["int"] is None and r["ihow"] == "" and r["run"] == 1000 - 190 - 50 - 40
    r = year_row(co(Revenues=1000, **{k: v for k, v in base.items() if k != "ResearchAndDevelopmentExpense"}), e)[0]; assert r["rd"] is None and r["run"] == 1000 - 190 - 10 - 40
    # goods + services are summed only when no total tag exists
    assert sales_candidates(co(SalesRevenueGoodsNet=700, SalesRevenueServicesNet=300), e) == [(1000, "SalesRevenueGoodsNet+SalesRevenueServicesNet")]
    assert sales_candidates(co(Revenues=1000, SalesRevenueGoodsNet=700), e) == [(1000, "Revenues")]
    # buybacks: absent from a filed cash-flow statement is zero; absent while the equity statement shows a large buyback is unknown
    assert year_row(co(Revenues=1000, StockRepurchasedDuringPeriodValue=500e6, **base), e)[0]["buy"] is None
    nocf = {k: v for k, v in base.items() if k != "NetCashProvidedByUsedInOperatingActivities" and k != "PaymentsOfDividends"}
    assert year_row(co(Revenues=1000, **nocf), e)[0]["div"] is None
    # packing: whole millions, and the seven parts add up to sales exactly
    big = {k: (v * 1e6 + 400000 if isinstance(v, (int, float)) else v) for k, v in row.items()}
    p = pack(big); assert sum(p[1:8]) == p[0] and p[0] == 1000
    s = sums([p, p]); assert s["n"] == 2 and s["v"][0] == 2000 and sum(s["v"][1:8]) == 2000 and s["cash"][0] == 2
    p2 = list(p); p2[10] = None; assert sums([p, p2])["cash"][0] == 1
    p3 = list(p); p3[1] += p3[2]; p3[2] = None; s = sums([p, p3]); assert s["k"] == [1, 2, 2, 1000, 2000, 2000] and sum(s["v"][1:8]) == 2000 and s["v"][2] == p[2]
    # a payment line absent this year but tagged the year before is "not reported", not zero; a tagged 0 stays 0
    two = {t: {"2024-12-31": v, e: v} for t, v in dict(base, Revenues=1000).items()}
    two["PaymentsOfDividends"] = {"2024-12-31": 30}
    Y = company_years(two); assert Y[2024][0]["div"] == 30 and Y[2025][0]["div"] is None and Y[2025][0]["nopay"] == ["div"] and Y[2025][0]["buy"] == 0
    two["PaymentsOfDividends"][e] = 0
    assert company_years(two)[2025][0]["div"] == 0
    # a second period end in the same fiscal year replaces the first; years before FIRST are dropped
    Y = company_years({"Revenues": {"2009-12-31": 5, e: 1000}, **{t: {e: v} for t, v in thin.items()}})
    assert list(Y) == [2025] and Y[2025][0]["R"] == 1000 and Y[2025][2] == 1000
    assert set(WHY) >= {"nosales", "sales", "ambig", "far", "nopre", "notax", "noni", "bottom", "parts", "zero", "noyear"}
    # excise taxes between cost of sales and gross profit; other income between total costs and profit before tax
    assert check_top(co(CostOfRevenue=500, OtherCostOfOperatingRevenue=100, GrossProfit=400), e, 1000) == (0, 0)
    assert check_top({"CostsAndExpenses": {e: 800}, "NonoperatingIncomeExpense": {e: 15}, "InterestExpense": {e: 25}, PRE[0]: {e: 190}}, e, 1000)[0] == 0
    assert check_top({}, e, 1000) == (None, None)
    # operating expenses tagged beside gross profit are not a total: far from sales, but that alone leaves nothing out
    r = year_row(co(Revenues=1000, **dict(thin, OperatingExpenses=200, OperatingIncomeLoss=200)), e)[0]; assert r["how"] == "u"
    # Revenues (the total) above the contract-revenue tag with nothing to confirm either: Revenues stands. The reverse is left out
    r = year_row(co(Revenues=1000, RevenueFromContractWithCustomerExcludingAssessedTax=940, **thin), e)[0]; assert r["R"] == 1000 and r["how"] == "u"
    assert year_row(co(Revenues=940, RevenueFromContractWithCustomerExcludingAssessedTax=1000, **thin), e) == (None, "ambig")
    assert list_date(1798492554) == "2026-12-28" and list_date(1798492554000) == "2026-12-28" and list_date("2026-12-01T00:00:00Z") == "2026-12-01" and list_date(None) == ""
    print("selfcheck ok")

def same(a, b): return json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    t0 = time.time()
    try: out = build(old)
    except Exception as e:
        log("sales-dollar failed, keeping the last published file:", repr(e)); return
    if not out["rows"] or out["now"]["all"]["n"] < 200: log("too few companies passed (%d): not writing" % out["now"]["all"]["n"]); sys.exit(1)
    if old.get("rows") and old.get("year") == out["year"] and out["now"]["all"]["n"] < 0.9 * old["now"]["all"]["n"]:
        log("far fewer companies than the published file (%d, was %d): keeping the published file" % (out["now"]["all"]["n"], old["now"]["all"]["n"])); sys.exit(1)
    # the date the company list was last checked is not a number on the page's charts: it alone never rewrites the file
    if old and all(same(old.get(k), out[k]) for k in out if k != "listAt"): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    from zoneinfo import ZoneInfo
    out["readET"] = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")      # the date shown on the page
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, "fiscal", out["year"], out["now"]["all"]["n"], "companies,", round(os.path.getsize(OUT) / 1024), "KB in", round(time.time() - t0), "s")

if __name__ == "__main__": main()
