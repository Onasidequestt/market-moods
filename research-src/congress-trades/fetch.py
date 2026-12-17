#!/usr/bin/env python3
"""Writes data/congress-trades.json (summary) and data/congress-trades/ (the parsed record) for
research/congress-trades.html: trades that members of the U.S. House and Senate report under the STOCK Act of 2012.

Sources (official, public, no key; read with a plain browser-like User-Agent, at most one request every 0.6 s):
  House, Office of the Clerk, Financial Disclosure Reports:
    1. Yearly index of every filing (tab-separated text inside a zip):
         https://disclosures-clerk.house.gov/public_disc/financial-pdfs/<YEAR>FD.zip   (FilingType "P" = PTR)
    2. Each Periodic Transaction Report as a PDF:
         https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/<YEAR>/<DocID>.pdf
       Reports filed electronically have text; it is read by position on the page with pypdf (installed in the
       workflow). Reports filed on paper are scanned images: they are counted and listed, never read or guessed.
  Senate, Secretary of the Senate, Electronic Financial Disclosures (eFD):
    3. https://efdsearch.senate.gov/search/home/ (statutory notice; the site requires ticking it once per session)
       https://efdsearch.senate.gov/search/report/data/   (search results as JSON; report type 11 = PTR,
       filer type 1 = Senator; one query per state gives each senator's state)
    4. Each electronic PTR: https://efdsearch.senate.gov/search/view/ptr/<uuid>/ (an HTML table).
       Paper PTRs (/search/view/paper/<uuid>/) are images: counted and listed, never read.
  Company list: data/companies.json (S&P 500 on this site).

Use of the record: 5 U.S.C. app. 105(c) (quoted on both sites) forbids using these reports for any unlawful purpose,
any commercial purpose other than by news and communications media for dissemination to the general public, credit
ratings, or soliciting money. This page is free, carries no ads and shows the record to the general public.

Rules:
  - Amounts are ranges. Totals carry a low and a high bound; an open range ("over $50,000,000") adds only its low end.
  - The same trade listed again in a later report by the same member (an amendment, or a report that repeats it)
    counts once, from the earliest report. Rows repeated inside one report are kept: they can be separate lots.
  - A trade is matched to an S&P 500 company only when it is a stock, its ticker (as given, or a known former ticker)
    is in data/companies.json, and the first word of the company's name is in the asset name. All else is "other".
  - Days to report = date filed minus trade date. Dates before 2012 or after the filing date are typing errors on the
    report; such rows are kept in the lookups but left out of the timing counts (and counted).

Each run reads only filings it has not read before (the parsed record lives in data/congress-trades/filings-*.json)
and stops starting new downloads after CT_BUDGET seconds (default 1200); the rest waits for the next run.
A block that fails keeps its last published numbers and the reason goes to stderr. usage: fetch.py [--selfcheck]
"""
import html, http.cookiejar, io, json, os, re, statistics, sys, time, urllib.parse, urllib.request, zipfile
from datetime import date, datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "congress-trades.json")
DIR = os.path.join(ROOT, "data", "congress-trades")
CACHE = os.environ.get("CT_CACHE") or os.path.expanduser("~/marketmoods-congress-trades/cache")
USE_CACHE = os.path.isdir(CACHE)
UA = "Mozilla/5.0 (compatible; MarketMoodsResearch/1.0; +https://marketmoods.io/research/)"
HOUSE = "https://disclosures-clerk.house.gov/public_disc/"
SEN = "https://efdsearch.senate.gov"
FIRST_YEAR = 2021
BUDGET = float(os.environ.get("CT_BUDGET") or 1200)
T0 = time.time()
STATES = {"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming", "DC": "District of Columbia", "PR": "Puerto Rico", "GU": "Guam", "VI": "U.S. Virgin Islands", "AS": "American Samoa", "MP": "Northern Mariana Islands"}
ALIAS = {"SQ": "XYZ", "FB": "META", "BRK.B": "BRK-B", "BRK/B": "BRK-B", "BRKB": "BRK-B", "BF.B": "BF-B", "BF/B": "BF-B"}
OWNER = {"": "Self", "SP": "Spouse", "JT": "Joint", "DC": "Dependent child", "self": "Self", "spouse": "Spouse", "joint": "Joint", "child": "Dependent child", "dependent child": "Dependent child"}

def log(*a): print(*a, file=sys.stderr, flush=True)
def out_of_time(): return time.time() - T0 > BUDGET

# ---------- polite fetching ----------
_jar = http.cookiejar.CookieJar()
_op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(_jar))
_last = [0.0]
def _wait():
    t = _last[0] + 0.6 - time.time()
    if t > 0: time.sleep(t)
    _last[0] = time.time()

def cpath(url): return os.path.join(CACHE, re.sub(r"[^A-Za-z0-9._-]", "_", url.split("://")[1])[-180:])

def get(url, data=None, headers=None, cache=True, tries=3):
    """One request at a time, at most one every 0.6 s; cached on disk when the cache folder exists."""
    p = cpath(url) if (USE_CACHE and cache and data is None) else None
    if p and os.path.exists(p): return open(p, "rb").read()
    err = None
    for i in range(tries):
        _wait()
        try:
            req = urllib.request.Request(url, data=data, headers=dict({"User-Agent": UA}, **(headers or {})))
            with _op.open(req, timeout=60) as r: b = r.read()
            if p:
                with open(p, "wb") as f: f.write(b)
            return b
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): raise
            err = e; time.sleep(3 + 5 * i)
        except Exception as e: err = e; time.sleep(3 + 5 * i)
    raise err

# ---------- arithmetic and parsing helpers (tested by --selfcheck) ----------
def mdy(s):
    m = re.match(r"\s*(\d{1,2})/(\d{1,2})/(\d{4})", s or "")
    if not m: return None
    try: return date(int(m.group(3)), int(m.group(1)), int(m.group(2))).isoformat()
    except ValueError: return None

def amount(s):
    """'$1,001 - $15,000' -> (1001, 15000); 'Over $50,000,000' -> (50000001, None). None when unreadable."""
    s = (s or "").replace("–", "-").replace("—", "-")
    n = [int(round(float(x.replace(",", "")))) for x in re.findall(r"\$\s*(\d[\d,]*(?:\.\d+)?)", s)]
    if re.search(r"over", s, re.I) and n: return (n[-1] + 1, None)
    if len(n) >= 2 and n[0] <= n[1]: return (n[0], n[1])
    if len(n) == 1 and re.search(r"\+\s*$|more|above", s, re.I): return (n[0], None)
    if len(n) == 1 and not re.search(r"-\s*$", s.strip()): return (n[0], n[0])     # an exact amount, as some filers give
    return None

def band(lo, hi):
    if hi is None: return "Over $" + format(lo - 1, ",")
    return ("$" + format(lo, ",")) if lo == hi else ("$" + format(lo, ",") + " to $" + format(hi, ","))

def kind_house(tag):
    tag = (tag or "").upper()
    return {"ST": "stock", "OP": "option", "EF": "fund", "MF": "fund", "GS": "bond", "CS": "bond", "OL": "option"}.get(tag, "other")

def kind_senate(t):
    t = (t or "").lower()
    if "option" in t: return "option"
    if t.strip() == "stock": return "stock"
    if "bond" in t or "municipal" in t or "government" in t or "treasur" in t: return "bond"
    if "fund" in t or "etf" in t: return "fund"
    return "other"

def ttype(s):
    s = (s or "").strip().lower()
    if s.startswith("p") : return "b"
    if s.startswith("s"): return "s"
    if s.startswith("e"): return "x"
    return None

def norm(s): return re.sub(r"[^a-z0-9]", "", (s or "").lower())

def match_company(kind, ticker, asset, cos):
    """S&P 500 ticker when the stock's ticker is listed and the company name's first word is in the asset name."""
    if kind != "stock" or not ticker: return None
    t = ticker.upper().strip()
    t = ALIAS.get(t, t).replace(".", "-").replace("/", "-")
    c = cos.get(t)
    if not c: return None
    first = norm(c["n"].split()[0])
    a = norm(asset)
    if ticker.upper() == "FB" and "facebook" in a: return t
    if ticker.upper() == "SQ" and ("block" in a or "square" in a): return t
    return t if first and first in a else None

def lag_bin(d):
    return 0 if d <= 30 else 1 if d <= 45 else 2 if d <= 90 else 3 if d <= 365 else 4

def day_diff(a, b): return (date.fromisoformat(b) - date.fromisoformat(a)).days

def slug(*parts): return "-".join(norm(p) for p in parts if p)[:60]

# ---------- House ----------
def house_index(year):
    b = get(HOUSE + "financial-pdfs/%dFD.zip" % year, cache=(year < date.today().year - 1))
    z = zipfile.ZipFile(io.BytesIO(b))
    txt = z.read("%dFD.txt" % year).decode("utf-8", "replace")
    rows = []
    for line in txt.splitlines()[1:]:
        f = line.split("\t")
        if len(f) < 9 or f[4] != "P": continue
        rows.append({"prefix": f[0].strip(), "last": f[1].strip(), "first": f[2].strip(), "suffix": f[3].strip(), "sd": f[5].strip(), "year": f[6].strip(), "filed": mdy(f[7]), "id": f[8].strip()})
    return rows

LABEL = re.compile(r"^[A-Z]\x00|\x00")
def house_pdf_rows(pdf_bytes):
    """Reads the transaction table of a typed House PTR by the x position of each column.
    Returns (rows, status). status is 'read', 'paper' (no text: a scan) or 'unread' (text but no table found)."""
    import pypdf
    r = pypdf.PdfReader(io.BytesIO(pdf_bytes))
    frags, text_len, meta = [], 0, {}
    for pi, page in enumerate(r.pages):
        cur = []
        def v(text, cm, tm, fd, fs):
            if text and text.strip(): cur.append((tm[4] * cm[0] + cm[4], tm[5] * cm[3] + cm[5], text))
        try: page.extract_text(visitor_text=v)
        except Exception as e: log("  pdf page error", e); continue
        frags.append(cur); text_len += sum(len(c[2].strip()) for c in cur)
    if text_len < 40: return [], "paper", meta
    cols, rows = None, []
    for cur in frags:
        hd = {}
        for x, y, t in cur:
            k = t.strip().capitalize()
            if k in ("Owner", "Asset", "Transaction", "Notification", "Amount") and k not in hd: hd[k] = x
            if k == "Date" and "Date" not in hd and "Transaction" in hd and x > hd["Transaction"] + 20 and ("Notification" not in hd or x < hd["Notification"]): hd["Date"] = x
        if len(hd) >= 5 and "Date" in hd: cols = hd
        if not cols: continue
        xo, xa, xt, xd, xn, xm = cols["Owner"], cols["Asset"], cols["Transaction"], cols["Date"], cols["Notification"], cols["Amount"]
        anchors = sorted([(y, x, t) for x, y, t in cur if xd - 4 <= x < xn - 4 and re.match(r"\s*\d\d/\d\d/\d{4}\s*$", t)], key=lambda a: -a[0])
        for i, (ay, ax, at) in enumerate(anchors):
            nxt = anchors[i + 1][0] if i + 1 < len(anchors) else -1e9
            same = lambda lo, hi: sorted([(y, x, t) for x, y, t in cur if lo <= x < hi and ay - 3 <= y <= ay + 3], key=lambda a: a[1])
            typ = " ".join(t.strip() for _, _, t in same(xt - 4, xd - 4))
            notif = " ".join(t.strip() for _, _, t in same(xn - 4, xm - 4))
            own = " ".join(t.strip() for _, _, t in same(xo - 6, xa - 6))
            amt = [(y, x, t) for x, y, t in cur if xm - 4 <= x < xm + 75 and nxt + 3 < y <= ay + 3 and y > ay - 45]
            amt = " ".join(t.strip() for _, _, t in sorted(amt, key=lambda a: (-a[0], a[1])))
            asset_f = sorted([(y, x, t) for x, y, t in cur if xa - 6 <= x < xt - 4 and nxt + 3 < y <= ay + 3 and y > ay - 60], key=lambda a: (-a[0], a[1]))
            parts, lasty = [], None
            for y, x, t in asset_f:
                if LABEL.search(t) or re.fullmatch(r"[A-Z]", t.strip()): break
                if lasty is not None and lasty - y > 14: break
                parts.append(t.strip()); lasty = y
            asset = re.sub(r"\s+", " ", " ".join(parts)).strip()
            m = re.search(r"\[([A-Za-z]{2})\]", asset)
            tag = m.group(1).upper() if m else ""
            tk = [x.upper() for x in re.findall(r"\(([A-Za-z][A-Za-z0-9.\-/]{0,7})\)", asset) if not x.istitle() or len(x) <= 2]
            rows.append({"date": mdy(at), "notif": mdy(notif), "type": typ, "owner": own.strip(), "amount": amt, "asset": re.sub(r"\s*\[[A-Za-z]{2}\]\s*", " ", asset).strip(), "tag": tag, "ticker": tk[-1] if tk else ""})
    return rows, ("read" if rows else "unread"), meta

def house_filing(row):
    url = HOUSE + "ptr-pdfs/%s/%s.pdf" % (row["year"], row["id"])
    name = " ".join(p for p in (row["first"], row["last"], row["suffix"]) if p)
    st = row["sd"][:2]
    f = {"id": "H" + row["id"], "ch": "H", "m": slug("h", row["last"], row["first"], st), "n": name, "fn": row["first"], "ln": row["last"], "sx": row["suffix"], "px": row["prefix"], "s": st, "d": row["sd"], "f": row["filed"], "u": url, "t": []}
    try: b = get(url)
    except urllib.error.HTTPError as e:
        f["st"] = "missing"; log("  house pdf", row["id"], e.code); return f
    rows, status, _ = house_pdf_rows(b)
    f["st"] = status
    bad = 0
    for r in rows:
        a, tt = amount(r["amount"]), ttype(r["type"])
        if not (a and tt and r["date"] and r["asset"]): bad += 1; continue
        k = kind_house(r["tag"])
        f["t"].append([r["date"], OWNER.get(r["owner"].upper(), r["owner"] or "Self"), r["asset"][:160], r["ticker"], k, tt, a[0], a[1]])
    if bad: f["bad"] = bad
    if status == "read" and not f["t"]: f["st"] = "unread"
    return f

# ---------- Senate ----------
def senate_session():
    b = get(SEN + "/search/home/", cache=False).decode("utf-8", "replace")
    tok = re.search(r'name="csrfmiddlewaretoken" value="([^"]+)"', b).group(1)
    get(SEN + "/search/home/", data=urllib.parse.urlencode({"prohibition_agreement": "1", "csrfmiddlewaretoken": tok}).encode(), headers={"Referer": SEN + "/search/home/"}, cache=False)

def senate_list(state, since):
    ct = next((c.value for c in _jar if c.name == "csrftoken"), "")
    out, start = [], 0
    while True:
        q = {"start": str(start), "length": "100", "report_types": "[11]", "filer_types": "[1]", "submitted_start_date": since.strftime("%m/%d/%Y 00:00:00"), "submitted_end_date": "", "candidate_state": "", "senator_state": state, "office_id": "", "first_name": "", "last_name": "", "csrfmiddlewaretoken": ct}
        d = json.loads(get(SEN + "/search/report/data/", data=urllib.parse.urlencode(q).encode(), headers={"Referer": SEN + "/search/", "X-CSRFToken": ct}, cache=False))
        out += d["data"]; start += 100
        if start >= d["recordsTotal"] or not d["data"]: return out

def strip_tags(s): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()

def senate_rows(page):
    t = page[page.find("<tbody"):page.find("</tbody>")] if "<tbody" in page else ""
    rows = []
    for tr in re.findall(r"<tr>(.*?)</tr>", t, re.S):
        td = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        if len(td) < 8: continue
        asset = strip_tags(re.split(r"<div", td[4])[0])
        tk = strip_tags(td[3]); tk = "" if tk in ("--", "") else tk
        rows.append({"date": mdy(strip_tags(td[1])), "owner": strip_tags(td[2]), "ticker": tk, "asset": asset, "atype": strip_tags(td[5]), "type": strip_tags(td[6]), "amount": strip_tags(td[7])})
    return rows

def senate_filing(r, state):
    a = re.search(r'href="([^"]+)"', r[3]).group(1)
    first, last = r[0].strip(), r[1].strip()
    name = " ".join(w.capitalize() if (w.isupper() and len(w) > 2) else w for w in (first + " " + last).split())
    uid = a.strip("/").split("/")[-1]
    f = {"id": "S" + uid, "ch": "S", "m": slug("s", last, first.split()[0] if first else "", state), "n": name, "fn": first, "ln": last, "sx": "", "s": state, "d": state, "f": mdy(r[4]), "u": SEN + a, "t": [], "title": strip_tags(r[3])}
    if "/paper/" in a: f["st"] = "paper"; return f
    try: page = get(SEN + a).decode("utf-8", "replace")
    except urllib.error.HTTPError as e: f["st"] = "missing"; log("  senate page", uid, e.code); return f
    if "<tbody" not in page:   # session expired: the site sent the notice page instead
        if os.path.exists(cpath(SEN + a)): os.remove(cpath(SEN + a))
        senate_session(); page = get(SEN + a).decode("utf-8", "replace")
    rows = senate_rows(page); bad = 0
    for x in rows:
        am, tt = amount(x["amount"]), ttype(x["type"])
        if not (am and tt and x["date"]): bad += 1; continue
        f["t"].append([x["date"], OWNER.get(x["owner"].lower(), x["owner"]), x["asset"][:160], x["ticker"], kind_senate(x["atype"]), tt, am[0], am[1]])
    if bad: f["bad"] = bad
    f["st"] = "read" if f["t"] else "unread"
    return f

# ---------- the record on disk ----------
def load_store():
    st = {}
    if os.path.isdir(DIR):
        for fn in os.listdir(DIR):
            if fn.startswith("filings-") and fn.endswith(".json"):
                for f in json.load(open(os.path.join(DIR, fn))): st[f["id"]] = f
    return st

def write_if_changed(path, obj):
    s = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    if os.path.exists(path) and open(path, encoding="utf-8").read() == s: return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh: fh.write(s)
    return True

def save_store(st):
    by = {}
    for f in st.values(): by.setdefault("filings-%s-%s.json" % (f["ch"].lower(), (f["f"] or "0000")[:4]), []).append(f)
    for fn, L in by.items(): write_if_changed(os.path.join(DIR, fn), sorted(L, key=lambda f: (f["f"] or "", f["id"])))

# ---------- one person, one id ----------
HON = {"hon", "honorable", "mr", "mrs", "ms", "miss", "dr", "rep", "sen", "senator", "the", "md", "facs", "phd", "dds", "dvm", "cpa", "esq", "facp"}
SUF = {"jr": "Jr.", "sr": "Sr.", "ii": "II", "iii": "III", "iv": "IV"}
EXCEPTIONS = set()
# Reviewed by hand. Display names where the source's first-name field carries extra words, and legal names filed in place
# of the name the member is known by (shown as "Ted Cruz (filed as Rafael E. Cruz)"; the finder matches both).
NAMES = {"onder-robert-mo": ("Robert Onder", ""), "bishop-dan-nc": ("Dan Bishop", ""), "sannicolas-michael-gu": ("Michael San Nicolas", ""),
         "cruz-rafael-tx": ("Ted Cruz", "Rafael E. Cruz"), "rogers-harold-ky": ("Hal Rogers", "Harold Dallas Rogers"), "carter-earl-ga": ("Buddy Carter", "Earl Leroy Carter"),
         "khanna-rohit-ca": ("Ro Khanna", "Rohit Khanna"), "moore-felix-al": ("Barry Moore", "Felix Barry Moore")}
# House PTR filers who were not members (candidates). Checked by hand: no "Hon." record in any House index 2021-2026 and
# no member office. Debbie Lesko (AZ) and Tony Wied (WI) also lack "Hon." in the index but are members, so they stay.
NOT_MEMBERS = {("henriquez", "PR"), ("reisdorf", "MN")}     # reviewed pairs of different people who share last name, first initial and state: "id1|id2"

def clean_name(fn, ln, sx=""):
    """Drops titles (Hon., Mrs., Dr.) and moves suffixes (Jr., III) to the end. Returns (first, last, suffix)."""
    def toks(x): return [w for w in re.split(r"\s+", (x or "").replace(",", " ").strip()) if w]
    suf = [SUF[norm(w)] for w in toks(sx) if norm(w) in SUF]
    first, last = [], []
    for w in toks(fn):
        k = norm(w)
        if k in HON: continue
        if k in SUF: suf.append(SUF[k]); continue
        if first and k == norm(first[-1]): continue          # "Scott Scott"
        first.append(w)
    for w in toks(ln):
        k = norm(w)
        if k in HON: continue
        if k in SUF: suf.append(SUF[k]); continue
        last.append(w)
    fix = lambda w: w.capitalize() if (w.isupper() and len(w) > 2) else w
    first, last = [fix(w) for w in first], [fix(w) for w in last]
    if last and first and norm(first[-1]) == norm(last[-1]) and len(first) > 1: first = first[:-1]
    return " ".join(first), " ".join(last), (suf[0] if suf else "")

def display(first, last, suf): return (first + " " + last).strip() + ((" " + suf) if suf else "")

def assign_people(filings):
    """Sets f['m'] (person id) and f['n'] (clean name) on each filing. Same cleaned last name and state, and first
    names that share a word or a first initial, make one person, whatever the chamber. Returns the merge log."""
    groups = {}
    for f in filings:
        fn, ln, sx = clean_name(f.get("fn", f["n"].rsplit(" ", 1)[0]), f.get("ln", f["n"].rsplit(" ", 1)[-1]), f.get("sx", ""))
        f["_c"] = (fn, ln, sx)
        groups.setdefault((norm(ln), f["s"]), []).append(f)
    log_ = []
    for (ln, st), L in groups.items():
        names = sorted({f["_c"][0] for f in L})
        par = {n: n for n in names}
        def root(x):
            while par[x] != x: x = par[x]
            return x
        toks = {n: {norm(w) for w in n.split() if len(norm(w)) > 1} for n in names}
        for i, a in enumerate(names):
            for b in names[i + 1:]:
                if (toks[a] & toks[b]) or (a[:1].lower() == b[:1].lower() and a[:1]): par[root(a)] = root(b)
        clus = {}
        for f in L: clus.setdefault(root(f["_c"][0]), []).append(f)
        for fs in clus.values():
            latest = max(fs, key=lambda f: (f["f"] or "", f["id"]))
            fn, lnn, sx = latest["_c"]
            pid = slug(lnn, fn.split()[0] if fn else "", st)
            raw = sorted({(f["ch"], " ".join(x for x in (f.get("fn", ""), f.get("ln", ""), f.get("sx", "")) if x) or f["n"]) for f in fs})
            if len(raw) > 1: log_.append(pid + "  <=  " + " | ".join(c + ": " + r for c, r in raw))
            nm, aka = NAMES.get(pid, (display(fn, lnn, sx), ""))
            for f in fs: f["m"], f["n"], f["aka"] = pid, nm, aka
    for f in filings: f.pop("_c", None)
    return sorted(log_)

def name_clashes(people):
    """Pairs of different ids with the same cleaned last name, first initial and state, not on the reviewed list."""
    seen, out = {}, []
    for pid, (n, st) in people.items():
        parts = n.replace(" Jr.", "").replace(" Sr.", "").split()
        k = (norm(parts[-1]) if parts else "", (parts[0][:1].lower() if parts else ""), st)
        for other in seen.get(k, []):
            if "|".join(sorted((pid, other))) not in EXCEPTIONS: out.append((other, pid))
        seen.setdefault(k, []).append(pid)
    return out

CASH = re.compile(r"money market|fedfund|govt? cash|cash (reserve|management|sweep)|\bsweep\b|\bMMF\b|\b[A-Z]{4}X{2}\b|treasury (obligations|money)|government money", re.I)
def kind_of(k, asset):
    return "cash" if k in ("bond", "fund", "other", "stock") and CASH.search(asset or "") else k

# ---------- the summary ----------
def build(store, cos, today):
    """Turns the parsed filings into the page's numbers. Pure: tested by --selfcheck."""
    filings = sorted((f for f in store.values() if (norm(f.get("ln", "")), f["s"]) not in NOT_MEMBERS), key=lambda f: (f["f"] or "9999", f["id"]))
    merges = assign_people(filings)
    seen, trades = set(), []           # one trade, counted from the earliest report that lists it
    dup = 0
    for f in filings:
        inside = set()
        for t in f["t"]:
            key = (f["m"], t[0], norm(t[2]), t[1], t[5], t[6], t[7])
            if key in seen and key not in inside: dup += 1; continue
            seen.add(key); inside.add(key)
            k = kind_of(t[4], t[2])
            co = match_company(k, t[3], t[2], cos)
            trades.append({"m": f["m"], "ch": f["ch"], "dd": f["d"], "f": f["f"], "u": f["u"], "d": t[0], "o": t[1], "a": t[2], "tk": t[3], "k": k, "ty": t[5], "lo": t[6], "hi": t[7], "co": co})
    members = {}
    for f in filings:
        m = members.setdefault(f["m"], {"n": f["n"], "aka": f.get("aka", ""), "ch": "", "s": f["s"], "d": f["s"], "filings": 0, "paper": 0, "first": f["f"]})
        m["n"] = f["n"]; m["filings"] += 1
        if f["ch"] not in m["ch"]: m["ch"] = "".join(sorted(m["ch"] + f["ch"]))
        if f["ch"] == "H": m["d"] = f["d"]
        if f["st"] == "paper": m["paper"] += 1
    asof = max((f["f"] for f in filings if f["f"]), default=today.isoformat())
    since = (date.fromisoformat(asof) - timedelta(days=365)).isoformat()
    for t in trades: t["ok"] = "2012-01-01" <= t["d"] <= t["f"] <= today.isoformat()
    valid = [t for t in trades if t["ok"]]
    # Q1: companies over the last 12 months of trade dates
    win = [t for t in valid if t["d"] > since]
    agg = {}
    for t in win:
        if not t["co"] or t["ty"] == "x": continue
        c = agg.setdefault(t["co"], {"mb": set(), "ms": set(), "b": 0, "s": 0, "lo": 0, "hi": 0, "open": 0, "h": set(), "sen": set()})
        (c["mb"] if t["ty"] == "b" else c["ms"]).add(t["m"]); c[t["ty"]] += 1
        c["lo"] += t["lo"]; c["hi"] += t["hi"] if t["hi"] else t["lo"]; c["open"] += t["hi"] is None
        (c["h"] if t["ch"] == "H" else c["sen"]).add(t["m"])
    companies = sorted(([tk, cos[tk]["n"], cos[tk].get("sec", ""), len(c["mb"] | c["ms"]), c["b"] + c["s"], c["b"], c["s"], len(c["mb"]), len(c["ms"]), c["lo"], c["hi"], c["open"], len(c["h"]), len(c["sen"])] for tk, c in agg.items()), key=lambda r: (-r[3], -r[4], r[0]))
    kinds = {}
    for t in win:
        k = "sp500" if t["co"] else ("stock" if t["k"] == "stock" else t["k"])
        kinds[k] = kinds.get(k, 0) + 1
    # Q2: month by month (trade month), from FIRST_YEAR
    mon = {}
    for t in valid:
        mk = t["d"][:7]
        if mk < "%d-01" % FIRST_YEAR: continue
        r = mon.setdefault(mk, {"H": 0, "S": 0, "mH": set(), "mS": set(), "b": 0, "s": 0})
        r[t["ch"]] += 1; r["m" + t["ch"]].add(t["m"])
        if t["ty"] in "bs": r[t["ty"]] += 1
    monthly = {k: [v["H"], v["S"], len(v["mH"]), len(v["mS"]), v["b"], v["s"]] for k, v in sorted(mon.items())}
    # Q3: days from trade to report; trades whose report was filed in the last 12 months
    lag = {"H": [0] * 5, "S": [0] * 5}; days_all = {"H": [], "S": []}
    for t in valid:
        if t["f"] <= since: continue
        d = day_diff(t["d"], t["f"]); lag[t["ch"]][lag_bin(d)] += 1; days_all[t["ch"]].append(d)
    late, inrep = {}, {}
    for t in valid:
        if t["f"] <= since: continue
        key = (t["ch"], t["u"], t["m"]); inrep[key] = inrep.get(key, 0) + 1
        if day_diff(t["d"], t["f"]) > 45: late[key] = late.get(key, 0) + 1
    firstrep = {}
    for f in filings:
        if f["st"] in ("read", "paper", "unread") and f["m"] not in firstrep: firstrep[f["m"]] = f["u"]
    lagTop = {}     # per chamber, the one report with the most late trades: [late trades, its trades counted, first report of its filer on record]
    for (ch, u, m), n in late.items():
        if n > lagTop.get(ch, [0])[0]: lagTop[ch] = [n, inrep[(ch, u, m)], firstrep.get(m) == u]
    lagm = {ch: (statistics.median(v) if v else None) for ch, v in days_all.items()}
    bad_dates = sum(1 for t in trades if not t["ok"])
    # member list
    mt = {}
    for t in valid:
        x = mt.setdefault(t["m"], [0, 0, "", set()])
        x[0] += 1; x[1] += t["d"] > since; x[2] = max(x[2], t["d"]); x[3].add(t["co"]) if t["co"] else None
    mlist = sorted(([mid, m["n"], m["ch"], m["s"], m["d"], mt.get(mid, [0])[0], mt.get(mid, [0, 0])[1], mt.get(mid, [0, 0, ""])[2], m["filings"], m["paper"], m["aka"]] for mid, m in members.items()), key=lambda r: (-r[6], -r[5], r[1]))
    cov = {}
    for f in filings:
        c = cov.setdefault(f["ch"], {"filings": 0, "read": 0, "paper": 0, "unread": 0, "missing": 0, "rowsNotRead": 0, "first": f["f"], "last": f["f"]})
        c["filings"] += 1; c[f["st"]] = c.get(f["st"], 0) + 1; c["rowsNotRead"] += f.get("bad", 0)
        if f["f"]: c["first"] = min(c["first"] or f["f"], f["f"]); c["last"] = max(c["last"] or f["f"], f["f"])
    unmatched = sum(1 for t in trades if t["k"] == "stock" and not t["co"])
    paper = [[f["f"], members[f["m"]]["n"], f["ch"], f["s"], f["u"], f["st"]] for f in reversed(filings) if f["st"] in ("paper", "unread", "missing")]
    w12 = {"trades": len(win), "members": len({t["m"] for t in win}), "H": len({t["m"] for t in win if t["ch"] == "H"}), "S": len({t["m"] for t in win if t["ch"] == "S"}),
           "tH": sum(1 for t in win if t["ch"] == "H"), "tS": sum(1 for t in win if t["ch"] == "S"), "spouse": sum(1 for t in win if t["o"] in ("Spouse", "Joint", "Dependent child")),
           "own": {}, "lo": sum(t["lo"] for t in win), "hi": sum(t["hi"] or t["lo"] for t in win), "open": sum(1 for t in win if t["hi"] is None)}
    for t in win: w12["own"][t["o"]] = w12["own"].get(t["o"], 0) + 1
    return {"asOf": asof, "since": since, "from": (date.fromisoformat(since) + timedelta(days=1)).isoformat(), "built": today.isoformat(), "firstYear": FIRST_YEAR, "w12": w12, "companies": companies, "kinds": kinds, "monthly": monthly,
            "lag": lag, "lagMedian": lagm, "lagTop": lagTop, "unmatchedStock": unmatched, "stockTrades": sum(1 for t in trades if t["k"] == "stock"), "merges": len(merges), "badDates": bad_dates, "dupes": dup, "members": mlist, "coverage": cov, "notRead": paper}, trades, members, merges

def lookups(trades, members, cos):
    """Per-member and per-company files: every trade, newest first."""
    bym, byc = {}, {}
    for t in trades:
        row = [t["d"], t["f"], t["o"], t["a"], t["tk"], t["k"], t["ty"], t["lo"], t["hi"], t["u"], t["co"] or "", t["ch"], 0 if t["ok"] else 1]
        bym.setdefault(t["m"], []).append(row)
        if t["co"]:
            m = members[t["m"]]
            byc.setdefault(t["co"], []).append([t["d"], t["f"], t["m"], m["n"], t["ch"], t["dd"] if t["ch"] == "H" else m["s"], t["o"], t["ty"], t["lo"], t["hi"], t["u"], t["a"], 0 if t["ok"] else 1])
    out = {}
    for mid, L in bym.items(): out["m/" + mid] = {"id": mid, "trades": sorted(L, key=lambda r: (-r[-1], r[0], r[1]), reverse=True)}
    for tk, L in byc.items(): out["c/" + tk] = {"t": tk, "n": cos[tk]["n"], "trades": sorted(L, key=lambda r: (-r[-1], r[0], r[1]), reverse=True)}
    return out

# ---------- main ----------
def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    cos = {c["s"]: c for c in json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]}
    store = load_store()
    before = len(store)
    today = date.today()
    # House
    try:
        todo = []
        for y in range(FIRST_YEAR, today.year + 1):
            have_year = any(k.startswith("H") and v["f"] and v["f"][:4] == str(y) for k, v in store.items())
            if y < today.year - 1 and have_year and not os.environ.get("CT_FULL"): continue
            try: rows = house_index(y)
            except urllib.error.HTTPError as e: log("house index", y, e.code); continue
            todo += [r for r in rows if "H" + r["id"] not in store]
        log("house: %d new filings to read" % len(todo))
        for i, r in enumerate(todo):
            if out_of_time(): log("house: budget reached, %d left for the next run" % (len(todo) - i)); break
            try: store["H" + r["id"]] = house_filing(r)
            except Exception as e: log("  house filing", r["id"], "skipped:", repr(e)[:200])
            if i % 100 == 99: log("  house", i + 1); save_store(store)
    except Exception as e: log("house block failed, keeping the last record:", repr(e))
    # Senate
    try:
        senate_session()
        known = [v["f"] for k, v in store.items() if k.startswith("S") and v["f"]]
        since = date(FIRST_YEAR, 1, 1) if not known or os.environ.get("CT_FULL") else date.fromisoformat(max(known)) - timedelta(days=45)
        todo = []
        for stc in [s for s in STATES if s not in ("DC", "PR", "GU", "VI", "AS", "MP")]:
            for r in senate_list(stc, since):
                uid = re.search(r'href="([^"]+)"', r[3]).group(1).strip("/").split("/")[-1]
                if "S" + uid not in store and mdy(r[4]) and mdy(r[4]) >= "%d-01-01" % FIRST_YEAR: todo.append((r, stc))
        log("senate: %d new filings to read" % len(todo))
        for i, (r, stc) in enumerate(todo):
            if out_of_time(): log("senate: budget reached, %d left for the next run" % (len(todo) - i)); break
            try: f = senate_filing(r, stc); store[f["id"]] = f
            except Exception as e: log("  senate filing skipped:", repr(e)[:200])
            if i % 100 == 99: log("  senate", i + 1); save_store(store)
    except Exception as e: log("senate block failed, keeping the last record:", repr(e))
    save_store(store)
    log("record: %d filings (%d new)" % (len(store), len(store) - before))
    summary, trades, members, merges = build(store, cos, today)
    with open(os.path.join(HERE, "merges.txt"), "w") as fh:
        fh.write("# Name variants joined into one person (person id <= chamber: name as in the source). Review by hand.\n" + "\n".join(merges) + "\n")
    hon = {}
    for f in store.values():
        if f["ch"] == "H": hon[f["m"]] = hon.get(f["m"], False) or f.get("px") == "Hon."
    log("review: House filers never listed as Hon. in this record (check they are members):", sorted(k for k, v in hon.items() if not v and k in members))
    clash = name_clashes({k: (v["n"], v["s"]) for k, v in members.items()})
    if clash: log("refusing to write: possible duplicate people, review and add to EXCEPTIONS:", clash); return 1
    for blk in ("companies", "monthly", "members"):
        if not summary[blk]: log("refusing to write: block %s is empty" % blk); return 1
    if not any(f["ch"] == "S" for f in store.values()): log("note: no Senate filings in the record")
    files = lookups(trades, members, cos)
    n = 0
    for k, obj in files.items(): n += write_if_changed(os.path.join(DIR, k + ".json"), obj)
    for sub in ("m", "c"):     # drop lookup files that no longer have trades
        p = os.path.join(DIR, sub)
        for fn in os.listdir(p) if os.path.isdir(p) else []:
            if sub + "/" + fn[:-5] not in files: os.remove(os.path.join(p, fn))
    summary["coFiles"] = sorted(k[2:] for k in files if k.startswith("c/"))
    ch = write_if_changed(OUT, summary)
    log("wrote %s (%d KB), %d lookup files changed" % (OUT if ch else "nothing new", os.path.getsize(OUT) // 1024, n))
    return 0

def selfcheck():
    assert amount("$1,001 - $15,000") == (1001, 15000)
    assert amount("$1,001 -  $15,000") == (1001, 15000)
    assert amount("Over $50,000,000") == (50000001, None)
    assert amount("Spouse/DC Over $1,000,000") == (1000001, None)
    assert amount("$268.95") == (269, 269) and amount("$15,001 -") is None
    assert amount("") is None and amount("$15,000 - $1,001") is None
    assert band(1001, 15000) == "$1,001 to $15,000" and band(50000001, None) == "Over $50,000,000"
    assert mdy("03/16/2026") == "2026-03-16" and mdy("13/01/2026") is None
    assert ttype("S (partial)") == "s" and ttype("Sale (Full)") == "s" and ttype("P") == "b" and ttype("Purchase") == "b" and ttype("Exchange") == "x"
    assert kind_house("ST") == "stock" and kind_house("GS") == "bond" and kind_senate("Stock") == "stock" and kind_senate("Stock Option") == "option" and kind_senate("Municipal Security") == "bond"
    assert [lag_bin(d) for d in (0, 30, 31, 45, 46, 90, 91, 365, 366)] == [0, 0, 1, 1, 2, 2, 3, 3, 4]
    cos = {"AMZN": {"s": "AMZN", "n": "Amazon", "sec": "Consumer Discretionary"}, "T": {"s": "T", "n": "AT&T", "sec": "Communication Services"}, "META": {"s": "META", "n": "Meta Platforms", "sec": "x"}, "BRK-B": {"s": "BRK-B", "n": "Berkshire Hathaway", "sec": "y"}}
    assert match_company("stock", "AMZN", "Amazon.com, Inc. - Common Stock (AMZN)", cos) == "AMZN"
    assert match_company("stock", "T", "AT&T Inc. (T)", cos) == "T"
    assert match_company("stock", "T", "Toyota Motor (T)", cos) is None          # ticker without the name: not matched
    assert match_company("option", "AMZN", "Amazon call", cos) is None
    assert match_company("stock", "FB", "Facebook, Inc. - Class A (FB)", cos) == "META"
    assert match_company("stock", "BRK.B", "Berkshire Hathaway Inc. New Common Stock (BRK.B)", cos) == "BRK-B"
    # build(): duplicates across reports count once (earliest), inside one report they stay; bounds and lags add up
    f1 = {"id": "H1", "ch": "H", "m": "h-a", "n": "A B", "s": "MO", "d": "MO04", "f": "2026-03-01", "u": "u1", "st": "read", "t": [
        ["2026-02-01", "Self", "Amazon.com (AMZN)", "AMZN", "stock", "b", 1001, 15000], ["2026-02-01", "Self", "Amazon.com (AMZN)", "AMZN", "stock", "b", 1001, 15000],
        ["2026-01-01", "Spouse", "AT&T Inc. (T)", "T", "stock", "s", 50000001, None]]}
    f2 = dict(f1, id="H2", f="2026-04-20", u="u2", t=[f1["t"][2], ["2026-02-10", "Joint", "City bond", "", "bond", "s", 15001, 50000]])
    f3 = {"id": "S1", "ch": "S", "m": "s-c", "n": "C D", "s": "MT", "d": "MT", "f": "2026-03-05", "u": "u3", "st": "read", "t": [["2026-03-01", "Self", "Amazon.com Inc", "AMZN", "stock", "s", 15001, 50000], ["2001-01-01", "Self", "typo", "", "other", "b", 1001, 15000]]}
    f4 = {"id": "S2", "ch": "S", "m": "s-c", "n": "C D", "s": "MT", "d": "MT", "f": "2026-03-09", "u": "u4", "st": "paper", "t": []}
    S, trades, mem, _ = build({f["id"]: f for f in (f1, f2, f3, f4)}, cos, date(2026, 6, 1))
    assert len(trades) == 6 and S["dupes"] == 1, (len(trades), S["dupes"])
    am = [c for c in S["companies"] if c[0] == "AMZN"][0]
    assert am[3:9] == [2, 3, 2, 1, 1, 1], am
    assert am[9] == 1001 * 2 + 15001 and am[10] == 15000 * 2 + 50000 and am[11] == 0
    t = [c for c in S["companies"] if c[0] == "T"][0]
    assert t[9] == 50000001 and t[10] == 50000001 and t[11] == 1
    assert S["badDates"] == 1 and S["w12"]["trades"] == 5 and S["w12"]["open"] == 1
    assert S["monthly"]["2026-02"] == [3, 0, 1, 0, 2, 1], S["monthly"]
    assert S["lag"]["H"] == [2, 0, 2, 0, 0] and S["lag"]["S"] == [1, 0, 0, 0, 0], S["lag"]   # 28, 28, 59, 69 days; 4 days
    assert S["coverage"]["S"]["paper"] == 1 and S["notRead"][0][0] == "2026-03-09"
    assert S["kinds"] == {"sp500": 4, "bond": 1}, S["kinds"]
    L = lookups(trades, mem, cos)
    assert len(L["m/b-a-mo"]["trades"]) == 4 and len(L["c/AMZN"]["trades"]) == 3 and L["c/AMZN"]["trades"][0][0] == "2026-03-01"
    assert clean_name("Marjorie Taylor Mrs", "Greene") == ("Marjorie Taylor", "Greene", "")
    assert display(*clean_name("Donald Sternoff Honorable", "Beyer", "Jr")) == "Donald Sternoff Beyer Jr."
    assert display(*clean_name("Scott Scott", "Franklin")) == "Scott Franklin" and display(*clean_name("Jerry", "Moran,")) == "Jerry Moran"
    assert display(*clean_name("A. Mitchell", "McConnell, Jr.")) == "A. Mitchell McConnell Jr." and display(*clean_name("RICHARD ", "BLUMENTHAL")) == "Richard Blumenthal"
    F = [{"id": "H9", "ch": "H", "n": "x", "fn": "C. Scott", "ln": "Franklin", "sx": "", "s": "FL", "d": "FL18", "f": "2024-01-01", "st": "read", "t": []},
         {"id": "H8", "ch": "H", "n": "x", "fn": "Scott Mr", "ln": "Franklin", "sx": "", "s": "FL", "d": "FL18", "f": "2025-01-01", "st": "read", "t": []},
         {"id": "S7", "ch": "S", "n": "x", "fn": "John R", "ln": "Curtis", "sx": "", "s": "UT", "d": "UT", "f": "2025-02-01", "st": "read", "t": []},
         {"id": "H6", "ch": "H", "n": "x", "fn": "John", "ln": "Curtis", "sx": "", "s": "UT", "d": "UT03", "f": "2023-01-01", "st": "read", "t": []},
         {"id": "H5", "ch": "H", "n": "x", "fn": "Mike", "ln": "Rogers", "sx": "", "s": "AL", "d": "AL03", "f": "2023-01-01", "st": "read", "t": []},
         {"id": "S4", "ch": "S", "n": "x", "fn": "Mike", "ln": "Rogers", "sx": "", "s": "MI", "d": "MI", "f": "2025-01-01", "st": "read", "t": []}]
    assign_people(F)
    assert F[0]["m"] == F[1]["m"] and F[0]["n"] == "Scott Franklin" and F[2]["m"] == F[3]["m"] and F[4]["m"] != F[5]["m"]
    assert name_clashes({"a": ("Mike Rogers", "AL"), "b": ("Mark Rogers", "AL"), "c": ("Mike Rogers", "MI")}) == [("a", "b")]
    assert kind_of("bond", "BLF FedFund TDDXX") == "cash" and kind_of("stock", "Apple Inc. (AAPL)") == "stock"
    st = load_store()      # the real record: no two people may share last name, first initial and state unless reviewed
    if st:
        _, _, M, _ = build(st, {}, date.today())
        assert not name_clashes({k: (v["n"], v["s"]) for k, v in M.items()}), name_clashes({k: (v["n"], v["s"]) for k, v in M.items()})
    print("selfcheck ok")
    return 0

if __name__ == "__main__":
    sys.exit(main())
