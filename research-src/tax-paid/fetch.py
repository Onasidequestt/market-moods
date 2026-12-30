#!/usr/bin/env python3
"""Writes data/tax-paid.json for research/tax-paid.html. Standard library only.

  python3 research-src/tax-paid/fetch.py [--selfcheck]

Sources, public and free, no key:
  SEC  XBRL company facts, one file per company with every number it has tagged in its annual reports:
         data.sec.gov/api/xbrl/companyfacts/CIK##########.json
       Ticker to CIK: www.sec.gov/files/company_tickers.json.
       The XBRL "frames" API (data.sec.gov/api/xbrl/frames/us-gaap/<tag>/USD/CY2025.json) holds the same facts one
       tag and one calendar year at a time. It was checked and not used: a company's figure moves between tags from
       year to year (see the fallbacks below), and frames keep one fact per company per calendar-year slot, so the
       restated and the fallback values this file needs would take more requests than the 500 company files.
  This site: data/companies.json (the S&P 500 list and each company's sector).

Only annual figures are read: facts from a 10-K (or 10-K/A) that cover a full fiscal year (350 to 380 days). When
several filings give the same year (settle): values within 1% of the latest (or, for small figures, within the rounding of the coarser one) are one figure, and the one with the most
significant digits is used (an exact 43,369 beats a later rounded 43,400); a latest value more than 1% away is a
restatement, it wins and the year is listed in the row's "rs". A fiscal year that ends in July to December is counted
in the calendar year it ends in; one that ends in January to June is counted in the calendar year before, the one in
which it began (a year ending June 30, 2026 is "2025" although the company calls it fiscal 2026; one ending September
30, 2026 is "2026"). A January year-end has 11 of its 12 months in the slot year, a June year-end exactly half; the
rule keeps every company's slot within six months of the calendar year. Each row carries the real end date per year
("e") and the page shows it. A 52/53-week year that ends in the first week of July or January is treated as ending in
June or December.

Sign of taxes paid (resolve_signs). Companies head this line "cash paid" in one report and "cash received (paid)" in
another, so the same year is tagged +X in one filing and -X in another. Every year where filings agree on the size but
not the sign is found, for the total and for the federal/state/foreign parts. The reading chosen is the set of filings
to turn over that leaves the fewest disagreements between filings, without contradicting the sign of a material
current tax expense (CurrentIncomeTaxExpenseBenefit) for that year; a filing that is turned is turned for every year
and every part it reports. If two readings fit equally well, or the filings and current tax expense disagree, the
year is not read (null). The jurisdiction parts are not used as independent evidence, because companies sign them
both ways too (a part is positive for a payment at most, negative at Union Pacific, positive for cash received at
Xcel). overrides.json holds hand-kept rulings (sign 1, -1, or 0 = leave out), each with a reason and a source; a
ruling wins over the automatic reading. An unreadable or malformed overrides.json fails the run. Every disputed year and how it was settled is logged and written to "signs".

A rate is called meaningful (ok_year, ok_window) only when pre-tax profit is at least $50 million (SMALL) and at
least a fifth (PART) of the best year of the five ending then; a five-year rate needs $50 million a year on average
and a five-year profit of at least a quarter (QUARTER) of five times the best year.
A loss year inside the five does not by itself remove the rate. Otherwise the band is "x".

Three figures per company and year, in dollars as filed:
  paid   income taxes paid in cash, net of refunds   us-gaap IncomeTaxesPaidNet,
         else IncomeTaxesPaid (before refunds; the row is flagged "g").
  pre    profit before income taxes                   IncomeLossFromContinuingOperationsBeforeIncomeTaxes
                                                         ExtraordinaryItemsNoncontrollingInterest,
         else ...MinorityInterestAndIncomeLossFromEquityMethodInvestments (before the company's share of profit from
         businesses it partly owns), else ...Domestic + ...Foreign.
         Where the company also tags its own effective tax rate (EffectiveIncomeTaxRateContinuingOperations), the first
         of those candidates whose tax expense / profit comes within one percentage point of that rate is used.
         A company that tags only ...Domestic (no foreign figure at all that year) gets that figure only when it
         agrees with the company's own tagged rate in the same way; otherwise the year has no pre-tax profit.
  exp    income tax expense booked in the accounts    IncomeTaxExpenseBenefit, else IncomeTaxExpenseBenefitContinuingOperations.

Checks on every company-year (a figure that fails is left out, never repaired):
  - taxes paid more than 25 times larger than both the tax expense and the pre-tax profit of the same year, when
    all three are tagged, is treated as a scale error in the filing and dropped (SCALE);
  - a year is kept only if it ends on or after 2011-07-01 (FIRST) and is not later than the latest year that at
    least 85% of the companies have filed.
From 2025 companies also tag taxes paid by jurisdiction (ASU 2023-09): IncomeTaxPaidFederalAfterRefundReceived,
IncomeTaxPaidStateAndLocalAfterRefundReceived, IncomeTaxPaidForeignAfterRefundReceived. Many give the foreign part
country by country and tag no foreign total, so the page shows U.S. federal, U.S. state and local, and "the rest"
(total paid minus those two). Only companies that tag the federal and the state figure and the total are in the
split; where a foreign total is tagged too, it must agree with the rest within 2% of the total or the company is
left out.

About 500 SEC requests per run, spaced 0.4 s apart (under 3 a second), cached on disk when the cache folder exists
(TP_CACHE, default the buybacks tool's folder, which holds the same company files under the same names). If the SEC
fails for a company its last published row stays, marked "stale", and its old figures stay in every sum; if the run
fails the last published file stays. A company that was in the fixed set and suddenly has three or more years fewer
is logged as a WARNING and listed in checks.lost (a sign that it now files under a new CIK: add it to PRED). The file is
written only when a number changed.
"""
import gzip, hashlib, json, os, sys, time, urllib.error, urllib.request
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "tax-paid.json")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("TP_CACHE") or os.path.expanduser("~/marketmoods-buybacks/cache")
FIRST = 2012          # first year of the history
WIN = 5               # years in the multi-year figure
SCALE = 25
SMALL = 50e6          # pre-tax profit under $50 million a year: no rate is worked out
PART = 0.20           # nor, for one year, when profit is under a fifth of the company's best year of the five
QUARTER = 0.25        # nor, for five years together, when they come to under a quarter of five times the best year
PRE_ = "IncomeLossFromContinuingOperationsBeforeIncomeTaxes"
PRE = [PRE_ + "ExtraordinaryItemsNoncontrollingInterest", PRE_ + "MinorityInterestAndIncomeLossFromEquityMethodInvestments"]
PRE_DF = [PRE_ + "Domestic", PRE_ + "Foreign"]
PAID = ["IncomeTaxesPaidNet", "IncomeTaxesPaid"]
EXP = ["IncomeTaxExpenseBenefit", "IncomeTaxExpenseBenefitContinuingOperations"]
ETR = "EffectiveIncomeTaxRateContinuingOperations"
CUR = "CurrentIncomeTaxExpenseBenefit"
JUR = ["IncomeTaxPaidFederalAfterRefundReceived", "IncomeTaxPaidStateAndLocalAfterRefundReceived", "IncomeTaxPaidForeignAfterRefundReceived"]
PRED = {2115436: 34088, 2012383: 1364742, 1996862: 1144519}   # new holding company CIK -> the one that filed before it (Exxon Mobil, BlackRock, Bunge)
STAT = [[FIRST, 35.0], [2018, 21.0]]   # U.S. federal statutory corporate rate: 35% for tax years starting before 2018, 21% after (Public Law 115-97, sec. 13001)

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
            if p: open(p, "wb").write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code == 404: raise
            last = e; time.sleep(2 + 4 * i)
        except Exception as e:
            last = e; time.sleep(2 + 4 * i)
    raise last

# ---------- arithmetic ----------
def D(s): return date.fromisoformat(s)

def fyear(end):
    """The year a fiscal year ending on this day is counted in: the calendar year for year-ends from July to December,
    the year before for January to June. Seven days are taken off first, so a 52/53-week year that ends in the first
    week of July or January stays with the June or December years next to it."""
    d = D(end) - timedelta(days=7)
    return d.year if d.month >= 7 else d.year - 1

def full_years(facts):
    """[{start, end, val, filed, form, accn}] -> {year: (end, [(filed, accession, value)] oldest first)}: full fiscal
    years from 10-K filings, every filing's value kept. Two year-ends in one calendar-year slot: the later is kept."""
    byend = {}
    for x in facts:
        if x.get("start") and str(x.get("form", "")).startswith("10-K") and 350 <= (D(x["end"]) - D(x["start"])).days <= 380:
            byend.setdefault(x["end"], set()).add((x["filed"], x.get("accn", ""), x["val"]))
    return {fyear(e): (e, sorted(byend[e])) for e in sorted(byend)}

def obs_of(g, name, unit="USD"):
    f = g.get(name)
    return full_years(f["units"].get(unit, [])) if f else {}

def sig(v):
    """Significant digits of a dollar figure: 43,369,000,000 has five, 43,400,000,000 three."""
    return len(str(abs(int(round(v)))).rstrip("0"))

def unit(v):
    """The rounding step of a dollar figure as written: 15,000,000 is to the million, 14,615,000 to the thousand."""
    n = abs(int(round(v))); u = 1
    while n and n % 10 == 0: n //= 10; u *= 10
    return u

def close(a, b):
    """One figure, not two: equal, within 1%, or (for small figures) within the rounding of the coarser one, as
    14,615,000 and 15,000,000 are, provided they are within 5%."""
    if a == b: return True
    if a * b <= 0: return False
    d = abs(a - b)
    return d < 0.01 * abs(b) or (d <= 0.5 * max(unit(a), unit(b)) and d < 0.05 * abs(b))

def settle(obs):
    """[(filed, accession, value)] oldest first -> (value, restated). The most recently filed value wins. Where
    filings give the same figure to within 1% (one rounded, one exact), the one with more significant digits is used.
    restated: an earlier filing gave a figure 1% or more away (a difference of sign alone is handled before this)."""
    L = obs[-1][2]; best = L
    for _, _, v in reversed(obs):
        if close(v, L) and sig(v) > sig(best): best = v
    return best, any(not close(v, L) and not close(-v, L) for _, _, v in obs)

def tag(g, name, unit="USD"):
    """{year: (end, value)} for one tag."""
    return {y: (e, settle(o)[0]) for y, (e, o) in obs_of(g, name, unit).items()}

def first_of(g, names):
    """{year: (end, value, index of the tag used)}: for each year the first tag in names that has it."""
    out = {}
    for i, t in enumerate(names):
        for y, (e, v) in tag(g, t).items(): out.setdefault(y, (e, v, i))
    return out

def rate_of(v):
    """A tagged effective tax rate as a fraction. Filers write 21% as 0.21; a few write 21."""
    return v / 100.0 if abs(v) > 2 else v

def pick_pre(cands, exp, etr):
    """cands: [(value, code)] in order of preference. -> (value, code, agrees): the first candidate whose
    exp / value is within one point of the company's own tagged rate; with no tagged rate, or no candidate that
    agrees, the first candidate. agrees is None when there is nothing to compare."""
    cands = [c for c in cands if c[0] is not None]
    if exp is not None and etr is not None:
        r = rate_of(etr)
        for v, code in cands:
            if v and abs(exp / v - r) <= 0.01: return v, code, True
    cands = [c for c in cands if c[1] != "d"]          # domestic alone is used only when the company's own rate confirms it
    if not cands: return None, None, None
    return cands[0][0], cands[0][1], (None if exp is None or etr is None else False)

def sgn(v): return 1 if v > 0 else -1 if v < 0 else 0

def resolve_signs(P, parts, cur, forced=None):
    """Which sign is right where a company's filings give the same taxes-paid figure with opposite signs.

    P       {year: [(filed, accession, value)]} taxes paid as each 10-K gave it
    parts   {year: [(filed, accession, federal + state + foreign parts)]}: a filing that gives the parts but no
            total votes with the sign of their sum when the sum matches another filing's total (within 1%)
    cur     {year: current income tax expense}
    forced  {year: +1, -1 or 0} hand-kept (overrides.json); it wins over the evidence below (0 = leave the year out)
    -> ({year: +1, -1, or 0 for "cannot tell"} for the years in question and the years that change,
        accessions of filings read with reversed signs, {year: how it was settled})

    A year is in question when two filings give v and -v. A company usually gets there by changing the label of the
    line from "paid" to "received (paid)" or back, so a whole filing carries the other sign. The search looks for the
    set of filings to turn that leaves the fewest contradictions: one point for each pair of filings that still
    disagree on a year, one and a half for each year whose sign would end up against that year's current tax expense
    (when tagged and at least a tenth of the figure; years not in question count only if the turning changes them),
    and a tenth of a point for each filing
    turned, so that with nothing else to go on the sign used by most filings, across neighbouring years, stands.
    Then, year by year: the sign most filings give after turning; if they split evenly, the sign of current tax
    expense; if most filings and current tax expense still pull opposite ways, or two answers are equally good,
    the hand-kept override; else the year is not read.
    The jurisdiction parts are not used as independent evidence of the sign: they carry the sign habit of the filing
    they sit in (Union Pacific's are negative for payments, Xcel's positive for cash received)."""
    forced = forced or {}
    votes, mag = {}, {}
    for y, obs in P.items():
        M = abs(obs[-1][2])
        d = {a: sgn(v) for _, a, v in obs if v and close(abs(v), M)}
        for _, a, s in parts.get(y, []):
            if s and M and close(abs(s), M): d.setdefault(a, sgn(s))
        if d: votes[y] = d; mag[y] = M
    open_ = sorted(y for y, d in votes.items() if len(set(d.values())) == 2)
    if not open_: return {}, set(), {}
    def csign(y):
        c = cur.get(y)
        return sgn(c) if c is not None and abs(c) >= 0.1 * mag[y] else 0
    A = sorted({a for d in votes.values() for a in d}); idx = {a: i for i, a in enumerate(A)}
    if len(A) > 20: A = sorted({a for y in open_ for a in votes[y]}); idx = {a: i for i, a in enumerate(A)}
    Vy = [([(idx[a], s) for a, s in votes[y].items() if a in idx], csign(y), y in open_, sgn(P[y][-1][2])) for y in votes]
    def cost(mask):
        c = 0.1 * bin(mask).count("1")
        for L, cs, isopen, filed in Vy:
            t = 0; pos = 0
            for i, s in L:
                if mask >> i & 1: s = -s
                t += s; pos += s > 0
            c += pos * (len(L) - pos)
            # against current tax expense: any year in question, and any other year the turning would change
            if cs and t and sgn(t) != cs and (isopen or sgn(t) != filed): c += 1.5
        return c
    def read(mask):
        out = {}
        for y, d in votes.items(): out[y] = sgn(sum(-s if a in idx and mask >> idx[a] & 1 else s for a, s in d.items()))
        return out
    ranked = sorted((cost(m), m) for m in range(1 << len(A)))
    best = ranked[0][1]; T = read(best); rev = {a for a in A if best >> idx[a] & 1}
    unsure = set()
    for c, m in ranked[1:]:
        if c > ranked[0][0] + 1e-9: break
        unsure |= {y for y, t in read(m).items() if t != T[y]}          # two answers equally good
    truth, how = {}, {}
    for y in votes:
        d = votes[y]; turned = {-s if a in rev else s for a, s in d.items()}; latest = sgn(P[y][-1][2]); c = csign(y)
        if y not in open_ and y not in unsure:
            if T[y] and T[y] != latest: truth[y] = T[y]; how[y] = "reported only by filings read with reversed signs"
            continue
        t = T[y]
        if y in unsure: t = 0; w = "two readings fit equally well"
        elif len(turned) == 1:
            w = "all filings agree once the reversed ones are turned"
            # against current tax expense this stands only if each turned filing is also turned on another year in
            # question where current tax expense does not object
            if c and t != c and not all(any(y2 != y and a in votes[y2] and csign(y2) in (0, T[y2]) for y2 in open_) for a in d if a in rev):
                t = 0; w = "most filings and current tax expense disagree"
        elif t and c and t != c: t = 0; w = "most filings and current tax expense disagree"
        elif t: w = "most filings, and current tax expense agrees" if c else "most filings (no current tax expense to compare)"
        elif c: t = c; w = "filings split evenly: sign of current tax expense"
        else: w = "filings split evenly, nothing else to go on"
        truth[y] = t; how[y] = w if t else "not settled, left out: " + w
    for y in votes:                             # a hand-kept ruling (someone read the filings) beats the rules above
        if y in forced: truth[y] = forced[y]; how[y] = "hand-kept override" if forced[y] else "hand-kept override: left out"
    return truth, rev, how

def company(g, forced=None):
    """us-gaap facts of one company -> ({year: [pre, exp, paid, end]}, flags, {year: [fed, state, foreign]})."""
    forced = forced or {}
    exp = first_of(g, EXP)
    p1, p2, pd, pf = tag(g, PRE[0]), tag(g, PRE[1]), tag(g, PRE_DF[0]), tag(g, PRE_DF[1])
    etr = tag(g, ETR, "pure"); cur = {y: v for y, (e, v) in tag(g, CUR).items()}
    net, gro = obs_of(g, PAID[0]), obs_of(g, PAID[1])
    P = {y: (e, o, 0) for y, (e, o) in net.items()}
    for y, (e, o) in gro.items(): P.setdefault(y, (e, o, 1))
    J = [obs_of(g, t) for t in JUR]
    parts = {}
    for y in J[0]:
        by = {}
        for T in J:
            for f, a, v in T.get(y, (None, []))[1]: by.setdefault((f, a), []).append(v)
        parts[y] = [(f, a, sum(v)) for (f, a), v in sorted(by.items())]
    truth, rev, why = resolve_signs({y: o for y, (e, o, k) in P.items()}, parts, cur, forced)
    paid = {}; signs = []; restated = set()
    for y, (e, o, k) in P.items():
        was = o[-1][2]
        if y in truth:
            if truth[y] == 0: signs.append([y, mil(was), None, why[y]]); continue
            o2 = [(f, a, abs(v) * truth[y]) for f, a, v in o if close(abs(v), abs(was))]
            signs.append([y, mil(was), mil(abs(was) * truth[y]), why[y]])
        else: o2 = o
        v, rs = settle(o2)
        if y not in truth and y in forced:      # a hand-kept correction for a year no filing contradicts
            if forced[y] == 0: signs.append([y, mil(v), None, "hand-kept override"]); continue
            if sgn(v) != forced[y]: signs.append([y, mil(v), mil(-v), "hand-kept override"]); v = -v
        if rs: restated.add(y)
        paid[y] = (e, v, k)
    years = {}; gross = set(); src = {}; agree = [0, 0]; dropped = []
    for y in sorted(set(P) | set(exp) | set(p1) | set(p2) | set(pd)):
        ex = exp[y][1] if y in exp else None
        cands = [(p1[y][1] if y in p1 else None, "a"), (p2[y][1] if y in p2 else None, "b"),
                 (pd[y][1] + pf[y][1] if y in pd and y in pf else None, "c"), (pd[y][1] if y in pd and y not in pf else None, "d")]
        pre, code, ok = pick_pre(cands, ex, etr[y][1] if y in etr else None)
        pv = paid[y][1] if y in paid else None
        if pv is not None and ex is not None and pre is not None and abs(pv) > SCALE * max(abs(ex), abs(pre), 1e6):
            dropped.append(y); pv = None
        if ok is not None: agree[0 if ok else 1] += 1
        end = (P.get(y) or exp.get(y) or p1.get(y) or p2.get(y) or pd.get(y))[0]
        if pre is None and ex is None and pv is None and y not in P: continue
        years[y] = [pre, ex, pv, end]
        if code: src[y] = code
        if pv is not None and paid[y][2] == 1: gross.add(y)
    jur = {}; partsonly = set()
    def part(T, y):
        if y not in T: return None
        o = [(f, a, -v if a in rev else v) for f, a, v in T[y][1]]
        vals = {v for _, _, v in o}
        if any(v and -v in vals for v in vals): return "flip"          # filings disagree on the sign of a part: not used
        return settle(o)[0]
    for y in J[0]:
        if y not in P: partsonly.add(y)
        f, s, o = part(J[0], y), part(J[1], y), part(J[2], y)
        if "flip" in (f, s, o) or s is None: continue
        jur[y] = [f, s, o]
    return years, {"gross": gross, "src": src, "agree": agree, "dropped": dropped, "signs": signs, "restated": restated, "partsonly": partsonly}, jur

def mil(v): return None if v is None else round(v / 1e6, 1)

def window(years, last, n=WIN):
    """[sum pre, sum exp, sum paid] over the n years ending at last, or None unless all three are known in every year."""
    tot = [0.0, 0.0, 0.0]
    for y in range(last - n + 1, last + 1):
        r = years.get(y)
        if not r or r[0] is None or r[1] is None or r[2] is None: return None
        for i in range(3): tot[i] += r[i]
    return tot

def bucket(paid, pre):
    """Which band of the spread a company falls in, once it is known to have a meaningful rate: 'r' net refund,
    then '0' under 10%, '1' 10 to under 20%, '2' 20 to under 30%, '3' 30 to under 40%, '4' 40% or more."""
    if paid < 0: return "r"
    r = 100.0 * paid / pre
    return "0" if r < 10 else "1" if r < 20 else "2" if r < 30 else "3" if r < 40 else "4"

def ok_year(pre, recent):
    """Is a rate for one year meaningful? Pre-tax profit must be at least SMALL, and at least a fifth (PART) of the
    company's best year among the five years ending with it (recent: the known pre-tax profits of those years)."""
    return pre is not None and pre >= SMALL and pre >= PART * max(recent)

def ok_window(pres):
    """Is a rate for the years together meaningful? The total must be at least SMALL a year and at least a quarter
    (QUARTER) of the best year, on average. A loss year inside the window does not by itself take the rate away: Berkshire and
    Amazon each had one and their five-year rates are sound. The two size tests remove every rate over 100%."""
    return sum(pres) >= SMALL * len(pres) and sum(pres) >= QUARTER * len(pres) * max(pres)

def from_old(o, oldyears):
    """A company whose SEC read failed: its last published row, turned back into {year: [pre, exp, paid, end]} in dollars."""
    Y = {}
    for i, y in enumerate(oldyears):
        v = o["y"][i] if i < len(o["y"]) else [None, None, None]
        if any(x is not None for x in v): Y[y] = [None if x is None else x * 1e6 for x in v] + [(o.get("e") or [None] * (i + 1))[i]]
    return Y

def load_overrides(path):
    """{symbol: {year: sign}} from overrides.json. A missing, unreadable or malformed file raises: running without the
    hand-kept rulings would publish wrong signs, so the run must fail and the last published file stay."""
    forced = {}
    for o in json.load(open(path))["signs"]:
        if not (isinstance(o.get("s"), str) and isinstance(o.get("year"), int) and o.get("sign") in (1, -1, 0) and o.get("reason") and o.get("source")):
            raise ValueError("overrides.json: bad entry " + json.dumps(o)[:120])
        forced.setdefault(o["s"], {})[o["year"]] = o["sign"]
    return forced

# ---------- build ----------
def build(old):
    C = json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]
    forced = load_overrides(os.path.join(HERE, "overrides.json"))       # raises if unreadable: main() keeps the old file
    tk = json.loads(get("https://www.sec.gov/files/company_tickers.json", max_age=7 * 86400))
    cikOf = {}
    for v in tk.values(): cikOf.setdefault(v["ticker"].upper().replace(".", "-"), v["cik_str"])
    co = {}
    for c in C:
        k = cikOf.get(c["s"].upper())
        if not k: log("no CIK for", c["s"]); continue
        if k in co: continue                                  # a second share class of the same company
        co[k] = {"s": c["s"], "n": c["n"].replace(" (Class A)", "").replace(" (Class B)", ""), "sec": c.get("sec")}
    oldrows = {r["cik"]: r for r in (old or {}).get("rows", [])}; oldyears = (old or {}).get("years", [])
    def facts(k): return json.loads(get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{k:010d}.json", max_age=5 * 86400))["facts"].get("us-gaap", {})
    raw, fails, stale = {}, 0, set()
    for i, k in enumerate(sorted(co)):
        try:
            g = facts(k)
            if k in PRED:      # a new holding company: put the predecessor's older filings underneath
                for t, v in facts(PRED[k]).items():
                    if t not in g: g[t] = v; continue
                    for u, L in v["units"].items(): g[t]["units"][u] = L + g[t]["units"].get(u, [])
            raw[k] = company(g, forced.get(co[k]["s"]))
        except Exception as e:
            fails += 1; log("companyfacts", k, co[k]["s"], repr(e))
            if fails > 60: raise ValueError("too many SEC failures")
            if k in oldrows:       # keep the last published figures, in the sums too, and say so
                raw[k] = (from_old(oldrows[k], oldyears), None, {}); stale.add(k)
        if i % 100 == 99: log(i + 1, "companies read")
    if len(raw) - len(stale) < 400: raise ValueError(f"only {len(raw) - len(stale)} companies read")
    # the latest year that at least 85% of companies have filed (pre-tax profit and taxes paid both known)
    have = lambda y: sum(1 for Y, _, _ in raw.values() if y in Y and Y[y][0] is not None and Y[y][2] is not None)
    ever = sum(1 for Y, _, _ in raw.values() if any(r[0] is not None and r[2] is not None for r in Y.values()))
    cand = [y for y in range(FIRST, date.today().year + 1) if have(y) >= 0.85 * ever]
    if not cand: raise ValueError("no year has 85% of companies")
    last = max(cand); YEARS = list(range(FIRST, last + 1))
    rows = []; checks = {"agree": 0, "disagree": 0, "scale": 0, "restated": 0, "lost": []}; signs = []; partsonly = 0; later = 0
    for k, c in co.items():
        if k not in raw: continue
        Y, fl, jur = raw[k]
        r = {"s": c["s"], "n": c["n"], "sec": c["sec"], "cik": k}
        r["y"] = [[mil(Y[y][0]), mil(Y[y][1]), mil(Y[y][2])] if y in Y else [None, None, None] for y in YEARS]
        r["e"] = [Y[y][3] if y in Y else None for y in YEARS]          # each fiscal year's end date
        ends = [e for e in r["e"] if e]
        if ends: r["fy"] = int(ends[-1][5:7]); r["end"] = ends[-1]
        if last + 1 in Y and any(x is not None for x in Y[last + 1][:3]): r["later"] = Y[last + 1][3]; later += 1
        o = oldrows.get(k)
        if k in stale:
            r["stale"] = 1
            for f in ("g", "alt", "rs", "sg"):
                if f in o: r[f] = o[f]
            r["_jold"] = o.get("j") if (old or {}).get("last") == last else None
        else:
            g = sorted(y for y in fl["gross"] if y in YEARS)
            if g: r["g"] = g
            b = sorted(y for y, code in fl["src"].items() if y in YEARS and code != "a")
            if b: r["alt"] = [[y, fl["src"][y]] for y in b]
            rs = sorted(y for y in fl["restated"] if y in YEARS)
            if rs: r["rs"] = rs; checks["restated"] += len(rs)
            sg = [x for x in fl["signs"] if x[0] in YEARS]
            if sg: r["sg"] = [[y, now is not None] for y, was, now, how in sg]
            for y, was, now, how in sg: signs.append([c["s"], y, was, now, how]); log("sign", c["s"], y, was, "->", now, ":", how)
            if last in fl["partsonly"] and (last not in Y or Y[last][2] is None): partsonly += 1; r["po"] = 1
            checks["agree"] += fl["agree"][0]; checks["disagree"] += fl["agree"][1]; checks["scale"] += len([y for y in fl["dropped"] if y in YEARS])
            # a company that was in the fixed set and now has three or more of its years gone: a changed CIK or parent company
            if o and o.get("fix") and sum(1 for i, y in enumerate(oldyears) if y in YEARS and i < len(o["y"]) and None not in o["y"][i] and y not in Y) >= 3:
                checks["lost"].append(c["s"]); log("WARNING:", c["s"], "was in the fixed set and has lost its history: check for a new CIK (PRED)")
        r["_Y"] = Y; r["_jur"] = jur.get(last)
        rows.append(r)
    # all companies together, year by year: a fixed set with all three figures in every year
    keep = [r for r in rows if all(y in r["_Y"] and None not in r["_Y"][y][:3] for y in YEARS)]
    if len(keep) < 200: raise ValueError(f"fixed set only {len(keep)}")
    bil = lambda v: round(v / 1e9, 3)
    agg = {"set": len(keep), "pre": [], "exp": [], "paid": []}
    for y in YEARS:
        for i, f in enumerate(("pre", "exp", "paid")): agg[f].append(bil(sum(r["_Y"][y][i] for r in keep)))
    kept = {r["cik"] for r in keep}
    for r in rows:
        Y = r["_Y"]; r["fix"] = 1 if r["cik"] in kept else 0
        # is a rate meaningful? per year, and for the last WIN years together; then the band of the spread
        pre = lambda y: Y[y][0] if y in Y else None
        ok = [ok_year(pre(y), [pre(z) for z in range(y - WIN + 1, y + 1) if pre(z) is not None]) for y in YEARS]
        r["ok"] = "".join("1" if x else "0" for x in ok)
        v = Y.get(last); w = window(Y, last)
        r["b1"] = "m" if not v or v[0] is None or v[2] is None else bucket(v[2], v[0]) if ok[-1] else "x"
        if w:
            r["w"] = [mil(x) for x in w]; r["ok5"] = 1 if ok_window([Y[y][0] for y in range(last - WIN + 1, last + 1)]) else 0
        r["b5"] = "m" if not w else bucket(w[2], w[0]) if r["ok5"] else "x"
    # by sector: every company with all three figures in each of the last WIN years
    secs = {}
    for r in rows:
        w = window(r["_Y"], last)
        if not w: continue
        S = secs.setdefault(r["sec"], {"n": 0, "pre": 0.0, "exp": 0.0, "paid": 0.0, "pre1": 0.0, "exp1": 0.0, "paid1": 0.0})
        S["n"] += 1; S["pre"] += w[0]; S["exp"] += w[1]; S["paid"] += w[2]
        for i, f in enumerate(("pre1", "exp1", "paid1")): S[f] += r["_Y"][last][i]
    sectors = [{"sec": s, "n": S["n"], **{f: bil(S[f]) for f in ("pre", "exp", "paid", "pre1", "exp1", "paid1")}} for s, S in sorted(secs.items())]
    # where the cash went in the latest year (ASU 2023-09 tags)
    J = {"n": 0, "fed": 0.0, "state": 0.0, "rest": 0.0, "total": 0.0, "off": 0, "withForeign": 0}
    for r in rows:
        if r.get("stale"):
            j = r.pop("_jold", None)
            if j: J["n"] += 1; J["fed"] += j[0] * 1e6; J["state"] += j[1] * 1e6; J["rest"] += j[2] * 1e6; J["total"] += sum(j) * 1e6; r["j"] = j
            continue
        j = r["_jur"]; tot = r["_Y"].get(last, [None] * 4)[2]
        if not j or j[0] is None or tot is None or (r.get("g") and last in r["g"]): continue
        rest = tot - j[0] - j[1]
        if j[2] is not None:
            if abs(rest - j[2]) > max(0.02 * abs(tot), 2e6): J["off"] += 1; continue
            J["withForeign"] += 1
        J["n"] += 1; J["fed"] += j[0]; J["state"] += j[1]; J["rest"] += rest; J["total"] += tot
        r["j"] = [mil(j[0]), mil(j[1]), mil(rest)]
    for f in ("fed", "state", "rest", "total"): J[f] = bil(J[f])
    for r in rows: r.pop("_Y", None); r.pop("_jur", None); r.pop("_jold", None)
    if old.get("rows"):                         # any change in who is in the fixed set is worth a line in the log
        was = {o["s"] for o in old["rows"] if o.get("fix")}; now = {r["s"] for r in rows if r.get("fix")}
        if was != now: log("fixed set changed:", len(was), "->", len(now), "| in:", ", ".join(sorted(now - was)) or "none", "| out:", ", ".join(sorted(was - now)) or "none")
    rows.sort(key=lambda r: r["s"])
    withdata = sum(1 for r in rows if any(v[0] is not None and v[2] is not None for v in r["y"]))
    signs.sort()
    return {"years": YEARS, "last": last, "win": WIN, "stat": STAT, "agg": agg, "sectors": sectors, "jur": J, "rows": rows, "small": SMALL / 1e6,
            "quarter": QUARTER, "part1": PART, "companies": len(rows), "withData": withdata, "checks": checks, "signs": signs, "partsOnly": partsonly,
            "later": later, "stale": len(stale)}

def selfcheck():
    assert fyear("2025-12-31") == 2025 and fyear("2026-06-30") == 2025 and fyear("2026-09-30") == 2026 and fyear("2026-01-31") == 2025
    assert fyear("2018-06-30") == 2017 and fyear("2018-07-31") == 2018
    assert fyear("2026-07-03") == 2025 and fyear("2025-06-27") == 2024 and fyear("2026-01-03") == 2025 and fyear("2024-12-28") == 2024   # 52/53-week years
    F = [{"start": "2024-01-01", "end": "2024-12-31", "val": 70, "filed": "2025-02-01", "form": "10-K", "accn": "a"},
         {"start": "2024-01-01", "end": "2024-12-31", "val": 75, "filed": "2026-02-01", "form": "10-K", "accn": "b"},     # restated a year later
         {"start": "2024-01-01", "end": "2024-12-31", "val": 99, "filed": "2026-03-01", "form": "8-K", "accn": "c"},      # not a 10-K
         {"start": "2024-10-01", "end": "2024-12-31", "val": 20, "filed": "2025-02-01", "form": "10-K", "accn": "a"},     # a quarter
         {"start": "2025-01-01", "end": "2025-12-31", "val": 80, "filed": "2026-02-01", "form": "10-K/A", "accn": "b"},
         {"end": "2025-12-31", "val": 5, "filed": "2026-02-01", "form": "10-K", "accn": "b"}]                             # an instant
    assert full_years(F) == {2024: ("2024-12-31", [("2025-02-01", "a", 70), ("2026-02-01", "b", 75)]), 2025: ("2025-12-31", [("2026-02-01", "b", 80)])}
    assert tag({"X": {"units": {"USD": F}}}, "X") == {2024: ("2024-12-31", 75), 2025: ("2025-12-31", 80)}
    # a 52/53-week year: 371 days is a year, 300 is not
    assert list(full_years([{"start": "2024-01-28", "end": "2025-02-02", "val": 1, "filed": "2025-03-20", "form": "10-K"}])) == [2024]
    assert full_years([{"start": "2024-04-01", "end": "2025-01-26", "val": 1, "filed": "2025-03-20", "form": "10-KT"}]) == {}
    # the exact figure beats a later rounded one; a real restatement keeps the latest and is flagged
    assert sig(43369000000) == 5 and sig(43400000000) == 3 and sig(-5e6) == 1
    assert settle([("2025", "a", 43369e6), ("2026", "b", 43400e6)]) == (43369e6, False)
    assert settle([("2025", "a", 43400e6), ("2026", "b", 43369e6)]) == (43369e6, False)
    assert settle([("2025", "a", 70.0), ("2026", "b", 75.0)]) == (75.0, True)
    assert settle([("2025", "a", -92e6), ("2026", "b", 92e6)]) == (92e6, False)
    # signs. Union Pacific's shape: filings a, b say paid; c, d give the same figures with a minus; e says paid again.
    P = {2019: [("20", "a", 1382), ("21", "b", 1382), ("22", "c", -1382)], 2020: [("21", "b", 1214), ("22", "c", -1214), ("23", "d", -1214)],
         2021: [("22", "c", -1658), ("23", "d", -1658)], 2022: [("23", "d", -2060), ("25", "e", 2060)]}
    cur = {2019: 1262, 2020: 1291, 2021: 1801, 2022: 1812}
    t, rev, why = resolve_signs(P, {}, cur)
    assert t == {2019: 1, 2020: 1, 2021: 1, 2022: 1} and rev == {"c", "d"}, (t, rev)
    # a filing that gives only the parts, with reversed signs, is caught through their sum
    P[2023] = [("25", "e", 1486)]; cur[2023] = 1737
    t, rev, why = resolve_signs(P, {2023: [("26", "f", -1486)]}, cur)
    assert t == {2019: 1, 2020: 1, 2021: 1, 2022: 1, 2023: 1} and rev == {"c", "d", "f"}, (t, rev)
    # Xcel's shape: no current tax expense tagged; earlier filings say received, the newest flips them and adds a year
    t, rev, why = resolve_signs({2022: [("23", "z", 15), ("24", "a", 15), ("25", "b", 15)], 2023: [("24", "a", -92), ("25", "b", -92), ("26", "c", 92)], 2024: [("25", "b", -588), ("26", "c", 588)], 2025: [("26", "c", 641)]}, {}, {})
    assert t == {2023: -1, 2024: -1, 2025: -1} and rev == {"c"}, (t, rev)
    # a one-off: the filing with the odd sign matches the others on another year, so it is not turned
    t, rev, why = resolve_signs({2018: [("19", "a", 96), ("20", "b", -96), ("21", "c", -96)], 2017: [("19", "a", 79), ("20", "b", 79)], 2019: [("20", "b", -8), ("21", "c", -8)]}, {}, {})
    assert t == {2018: -1}, (t, rev)
    # current tax expense against most filings, nothing else to go on: not settled, unless the hand-kept file says
    Q = {2012: [("13", "a", 39), ("14", "b", -39), ("15", "c", -39)], 2011: [("13", "a", 58), ("14", "b", 58)], 2013: [("14", "b", 15), ("15", "c", 15), ("16", "d", 15)]}
    assert resolve_signs(Q, {}, {2011: 16, 2012: 25, 2013: 28})[0] == {2012: 0}
    assert resolve_signs(Q, {}, {2011: 16, 2012: 25, 2013: 28}, {2012: 1})[0] == {2012: 1}
    # one filing against one, nothing else: two readings fit equally well
    assert resolve_signs({2020: [("21", "a", 5), ("22", "b", -5)]}, {}, {})[0] == {2020: 0}
    assert resolve_signs({2020: [("21", "a", 5), ("22", "b", 5)]}, {}, {})[0] == {}
    # through company(): the reversed filing's own new year is turned too, the parts with it, and each change is listed
    def facts_(rows): return {"units": {"USD": [{"start": f"{y}-01-01", "end": f"{y}-12-31", "val": v, "filed": f, "form": "10-K", "accn": a} for y, f, a, v in rows]}}
    g = {"IncomeTaxesPaidNet": facts_([(2022, "2023-02-01", "z", 15e6), (2022, "2024-02-01", "a", 15e6), (2022, "2025-02-01", "b", 15e6), (2023, "2024-02-01", "a", -92e6), (2023, "2025-02-01", "b", -92e6), (2023, "2026-02-01", "c", 92e6), (2024, "2025-02-01", "b", -588e6), (2024, "2026-02-01", "c", 588e6), (2025, "2026-02-01", "c", 641e6)]),
         JUR[0]: facts_([(2025, "2026-02-01", "c", 671e6)]), JUR[1]: facts_([(2025, "2026-02-01", "c", -30e6)])}
    Y, fl, jur = company(g)
    assert [Y[y][2] for y in (2023, 2024, 2025)] == [-92e6, -588e6, -641e6] and jur[2025] == [-671e6, 30e6, None], (Y, jur)
    assert [x[:3] for x in fl["signs"]] == [[2023, 92.0, -92.0], [2024, 588.0, -588.0], [2025, 641.0, -641.0]]
    g = {"IncomeTaxesPaidNet": facts_([(2011, "2013-03-01", "a", 58e6), (2011, "2014-03-01", "b", 58e6), (2012, "2013-03-01", "a", 39e6), (2012, "2014-03-01", "b", -39e6), (2012, "2015-03-01", "c", -39e6), (2013, "2014-03-01", "b", 15e6), (2013, "2015-03-01", "c", 15e6)]), CUR: facts_([(2011, "2013-03-01", "a", 16e6), (2012, "2013-03-01", "a", 25e6), (2013, "2014-03-01", "b", 28e6)]), "IncomeTaxExpenseBenefit": facts_([(2012, "2013-03-01", "a", 100e6)])}
    Y, fl, jur = company(g)
    assert Y[2012][2] is None and fl["signs"][0][2] is None                 # not settled: not read
    assert company(g, {2012: 1})[0][2012][2] == 39e6
    g = {"IncomeTaxesPaidNet": facts_([(2022, "2023-02-01", "a", -718e6), (2022, "2024-02-01", "b", -718e6)])}
    assert company(g, {2022: 1})[0][2022][2] == 718e6 and company(g)[0][2022][2] == -718e6      # a year no filing contradicts: only the hand-kept file turns it
    fact = lambda v, y=2024: {"units": {"USD": [{"start": f"{y}-01-01", "end": f"{y}-12-31", "val": v, "filed": f"{y + 1}-02-01", "form": "10-K"}]}}
    g = {"IncomeTaxesPaid": fact(12), "IncomeTaxesPaidNet": fact(10)}
    assert first_of(g, PAID)[2024] == ("2024-12-31", 10, 0)
    assert first_of({"IncomeTaxesPaid": fact(12)}, PAID)[2024][2] == 1
    assert rate_of(0.21) == 0.21 and rate_of(21.0) == 0.21 and rate_of(-0.05) == -0.05
    # the company's own rate (25%) picks the pre-tax figure that goes with it
    assert pick_pre([(1000, "a"), (800, "b")], 200, 0.25) == (800, "b", True)
    assert pick_pre([(1000, "a"), (800, "b")], 200, 0.20) == (1000, "a", True)
    assert pick_pre([(1000, "a"), (800, "b")], 200, 0.40) == (1000, "a", False)
    assert pick_pre([(None, "a"), (800, "b")], 200, None) == (800, "b", None)
    assert pick_pre([(None, "a"), (None, "b")], 200, 0.2) == (None, None, None)
    assert pick_pre([(None, "a"), (800, "d")], 200, 0.25) == (800, "d", True)       # domestic alone, confirmed by the company's rate
    assert pick_pre([(None, "a"), (800, "d")], 200, 0.10) == (None, None, None) and pick_pre([(800, "d")], 200, None) == (None, None, None)
    # one company end to end: gross tag flagged, domestic + foreign used when nothing else, scale error dropped
    g = {"IncomeTaxesPaid": fact(30e6), "IncomeTaxExpenseBenefit": fact(40e6), PRE_DF[0]: fact(150e6), PRE_DF[1]: fact(50e6), ETR: {"units": {"pure": fact(0.2)["units"]["USD"]}}}
    Y, fl, jur = company(g)
    assert Y[2024] == [200e6, 40e6, 30e6, "2024-12-31"] and fl["gross"] == {2024} and fl["src"] == {2024: "c"} and fl["agree"] == [1, 0]
    g["IncomeTaxesPaidNet"] = fact(30e9)
    Y, fl, jur = company(g)
    assert Y[2024][2] is None and fl["dropped"] == [2024]
    g = {"IncomeTaxesPaidNet": fact(100e6, 2025), JUR[0]: fact(60e6, 2025), JUR[1]: fact(10e6, 2025)}
    assert company(g)[2] == {2025: [60e6, 10e6, None]}
    Y = {y: [100.0, 25.0, 20.0, ""] for y in range(2021, 2026)}
    assert window(Y, 2025) == [500.0, 125.0, 100.0]
    Y[2023][2] = None
    assert window(Y, 2025) is None
    assert bucket(-1e6, 1e9) == "r"
    assert [bucket(v * 1e7, 1e9) for v in (0, 9.99, 10, 19.99, 20, 30, 39.99, 40, 400)] == ["0", "0", "1", "1", "2", "3", "3", "4", "4"]
    # when a rate means something
    assert ok_year(60e6, [60e6]) and not ok_year(40e6, [40e6]) and not ok_year(-1e9, [-1e9]) and not ok_year(None, [1e9])
    assert not ok_year(190e6, [1e9, 190e6]) and ok_year(210e6, [1e9, 210e6])            # under a fifth of the best year
    assert ok_year(7520e6, [24311e6, 34729e6, 1058e6, 8023e6, 7520e6]) and not ok_year(1058e6, [24311e6, 34729e6, 1058e6])   # Pfizer 2025 and 2023
    assert ok_window([1e9] * 5) and ok_window([1e9, 1e9, -1e6, 1e9, 1e9]) and not ok_window([40e6] * 5)
    assert ok_window([111861e6, -30576e6, 120166e6, 110376e6, 82459e6])                                # Berkshire: one loss year, sound rate
    assert not ok_window([368e6, 300e6, 250e6, -1900e6, -552e6]) and not ok_window([3e9, 0.1e9, 0.1e9, -3e9, 0.1e9])
    assert not ok_window([4e9, 0.2e9, 0.2e9, 0.2e9, 0.2e9]) and ok_window([4e9, 1e9, 1e9, 1e9, 1e9])   # the total is under 1.25 times the best year
    assert settle([("2014", "a", 14615e3), ("2015", "b", 15.0e6)]) == (14615e3, False)                 # rounding, not a restatement
    assert settle([("2014", "a", 14470e3), ("2015", "b", 14.0e6)]) == (14470e3, False)
    assert settle([("2014", "a", 100e6), ("2015", "b", 140e6)]) == (140e6, True) and unit(15e6) == 1e6 and unit(14615e3) == 1e3
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        p = os.path.join(td, "o.json")
        for bad in ("{not json", '{"signs": [{"s": "X", "year": 2020, "sign": 2, "reason": "r", "source": "s"}]}', '{"signs": [{"s": "X", "year": 2020, "sign": 1}]}', '{"about": "x"}'):
            open(p, "w").write(bad); took = False
            try: load_overrides(p); took = True
            except Exception: pass
            assert not took, bad
        took = False
        try: load_overrides(os.path.join(td, "missing.json")); took = True
        except Exception: pass
        assert not took
        open(p, "w").write('{"signs": [{"s": "X", "year": 2020, "sign": -1, "reason": "r", "source": "s"}]}'); assert load_overrides(p) == {"X": {2020: -1}}
    assert load_overrides(os.path.join(HERE, "overrides.json"))
    assert ok_window([9.9e9, 4.2e9, 33.8e9, 84e9, 141e9])                                              # fast growth is not penalised
    # a failed read: the published row comes back as dollars for the sums
    assert from_old({"y": [[1.0, 2.0, None], [None, None, None]], "e": ["2024-12-31", None]}, [2024, 2025]) == {2024: [1e6, 2e6, None, "2024-12-31"]}
    assert mil(1234567890) == 1234.6 and mil(None) is None
    assert STAT[0][1] == 35.0 and STAT[1] == [2018, 21.0]
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    t0 = time.time()
    try: out = build(old)
    except Exception as e:
        log("tax-paid failed, keeping the last published file:", repr(e))
        if not old: sys.exit(1)
        return
    if old.get("rows") and out["withData"] < 0.9 * old.get("withData", 0):
        log(f"refusing to shrink: {out['withData']} companies with figures, the published file has {old['withData']}"); return
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    from zoneinfo import ZoneInfo
    out["readET"] = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")      # the date shown on the page
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, out["last"], len(out["rows"]), "companies,", round(os.path.getsize(OUT) / 1024), "KB in", round(time.time() - t0), "s")

if __name__ == "__main__": main()
