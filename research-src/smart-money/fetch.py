#!/usr/bin/env python3
"""Builds data/smart-money.json for research/smart-money.html. Standard library only.

  python3 research-src/smart-money/fetch.py [--quarters N]     (default 2; the first build used 9)

Three public sources, all U.S. government:
  SEC EDGAR   quarterly 13F holdings reports of the managers in funds.json
  Fed Z.1     Financial Accounts table F51.1.s: who holds corporate equities
  CFTC        weekly Traders in Financial Futures report, E-mini S&P 500
A source that fails keeps its last published block (read back from the existing JSON); nothing is guessed.
The SEC asks automated readers to name themselves: SEC_UA overrides the default below.
Older quarters are not refetched: their crowding numbers are carried forward from the existing JSON."""
import csv, hashlib, io, json, os, re, statistics, sys, time, urllib.parse, urllib.request, zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(ROOT, "data", "smart-money.json")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("SM_CACHE") or os.path.expanduser("~/marketmoods-smartmoney/cache")
USE_CACHE = os.path.isdir(CACHE)
TOPN, POP, MEANINGFUL, STEP, BET = 10, 20, 0.005, 0.10, 1e6

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, ua="Mozilla/5.0 market-moods", cache=True, data=None, headers=None, pause=0.13):
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest())
    if cache and USE_CACHE and os.path.exists(p): return open(p, "rb").read()
    err = None
    for i in range(4):
        try:
            time.sleep(pause)
            h = {"User-Agent": ua}; h.update(headers or {})
            b = urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=90).read()
            if cache and USE_CACHE: open(p, "wb").write(b)
            return b
        except Exception as e:
            err = e; time.sleep(2 * (i + 1))
    raise err

sec = lambda url, cache=True: get(url, ua=SEC_UA, cache=cache)

# ---------- SEC 13F ----------
def filings(cik):
    """[(reportDate, form, filingDate, accession)] for 13F forms, newest first."""
    s = json.loads(sec(f"https://data.sec.gov/submissions/CIK{cik:010d}.json", cache=False))
    pages = [s["filings"]["recent"]] + [json.loads(sec("https://data.sec.gov/submissions/" + f["name"], cache=False)) for f in s["filings"].get("files", [])[:3]]
    out = []
    for r in pages:
        out += [(r["reportDate"][i], r["form"][i], r["filingDate"][i], r["accessionNumber"][i]) for i in range(len(r["form"])) if r["form"][i].startswith("13F-")]
    return out

def local(tag): return tag.rsplit("}", 1)[-1]

def table(cik, acc):
    """({cusip: [name, value, shares, class]} for plain share positions, {issuer: [name, puts, calls, class, cusip]} for options). No bond principal."""
    base = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}"
    items = json.loads(sec(base + "/index.json"))["directory"]["item"]
    xmls = [i for i in items if i["name"].lower().endswith(".xml") and i["name"] != "primary_doc.xml"]
    if not xmls: return {}, {}
    name = max(xmls, key=lambda i: int(i.get("size") or 0))["name"]
    rows = {}; opts = {}
    for _, el in ET.iterparse(io.BytesIO(sec(f"{base}/{name}"))):
        if local(el.tag) != "infoTable": continue
        d = {}
        for c in el.iter(): d[local(c.tag)] = (c.text or "").strip()
        el.clear()
        if d.get("sshPrnamtType", "SH").upper() != "SH": continue
        try: v, sh = float(d["value"]), float(d["sshPrnamt"])
        except (KeyError, ValueError): continue
        cu = d.get("cusip", "").upper().zfill(9); pc = d.get("putCall", "").lower()
        if pc:   # options are reported at the value of the shares they cover
            o = opts.setdefault(cu[:6], [d.get("nameOfIssuer", ""), 0.0, 0.0, d.get("titleOfClass", ""), cu]); o[1 if pc.startswith("p") else 2] += v; continue
        r = rows.setdefault(cu, [d.get("nameOfIssuer", ""), 0.0, 0.0, d.get("titleOfClass", "")]); r[1] += v; r[2] += sh
    # a few managers still report in thousands of dollars: the typical value per share gives it away
    px = [r[1] / r[2] for r in rows.values() if r[2] > 0 and r[1] > 0]
    if px and statistics.median(px) < 1:
        for r in rows.values(): r[1] *= 1000
        for o in opts.values(): o[1] *= 1000; o[2] *= 1000
    return rows, opts

def amendment_kind(cik, acc):
    try: x = sec(f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/primary_doc.xml").decode("utf8", "replace")
    except Exception: return "RESTATEMENT"
    m = re.search(r"<amendmentType>([^<]+)<", x); return (m.group(1) if m else "RESTATEMENT").upper()

def holdings(fund, period, flist):
    """Latest full picture a manager reported for one quarter end, or None."""
    for cik in fund["ciks"]:
        fs = sorted([f for f in flist[cik] if f[0] == period and f[1] in ("13F-HR", "13F-HR/A")], key=lambda f: f[2])
        if not fs: continue
        rows = {}; opts = {}
        for _, form, _, acc in fs:
            t, to = table(cik, acc)
            if form == "13F-HR" or amendment_kind(cik, acc).startswith("RESTATE"): rows, opts = t, to
            else:
                for k, r in t.items():
                    o = rows.setdefault(k, [r[0], 0.0, 0.0, r[3]]); o[1] += r[1]; o[2] += r[2]
                for k, r in to.items():
                    o = opts.setdefault(k, [r[0], 0.0, 0.0, r[3], r[4]]); o[1] += r[1]; o[2] += r[2]
        if rows: return rows, opts
    return None

FUND_RX = re.compile(r"\bETF\b|\bETN\b|ISHARES|SPDR|VANGUARD|INVESCO QQQ|PROSHARES|DIREXION|SELECT SECTOR|WISDOMTREE|VANECK|GLOBAL X\b|GRAYSCALE|BITCOIN|ETHEREUM|INDEX F[UN]*D|\bGOLD (TR|TRUST|SHARES)|SCHWAB STRATEGIC|EXCHANGE TRADED|POWERSHARES|KRANESHARES|ARK ETF|J ?P ?MORGAN EXCHANGE|FIRST TR(UST)? EXCH|\\b(OIL|GAS|COMMODITY|INDEX) FUND", re.I)

def tidy(n):
    n = re.sub(r"\s+", " ", n.replace(",", " ").replace(".", " ").replace("  ", " ")).strip().upper().replace(" COM ", ".COM ")
    n = re.sub(r"^(AMAZON|BOOKING|SALESFORCE)\.COM", r"\1", n)
    n = re.sub(r"[ ,]+(INC|INCORPORATED|CORP|CORPORATION|CO|LTD|LIMITED|PLC|N V|NV|S A|SA|AG|SE|HLDGS|HLDG|HOLDINGS|HOLDING|GROUP|COM|NEW|DEL|DE|MD|CL A|CL B|CL C|CLASS A|CLASS B|CLASS C|THE|ADR|ADS|SPONSORED|SPON|SHS|ORD|CAP STK|COMPANY|LP|L P|TR|TRUST|/[A-Z]{2,3}/?)\.?(?=$|[ ,])", "", n)
    n = re.sub(r"[ ,]+(INC|CORP|CO|LTD|PLC|HLDGS|HOLDINGS|NEW|DEL|COM|CL A|CL B|CL C)\.?$", "", n)
    small = {"AND", "OF", "THE", "FOR", "DE"}
    keep = {"AI", "IBM", "KKR", "UPS", "CVS", "AMD", "HCA", "TSMC", "NV", "AT&T", "GE", "HP", "GM", "RH", "SLM", "CRH", "TKO", "PG&E", "EQT", "NRG", "MSCI", "S&P", "CME", "ASML", "SAP", "BP", "UBS", "HDFC", "ICICI", "AON", "CBRE", "GXO", "IREN", "YETI", "EOG", "KLA", "NXP", "MGM", "PDD", "JD", "US", "USA", "II", "III", "LLC"}
    ab = {"FINL": "FINANCIAL", "INDS": "INDUSTRIES", "MTRS": "MOTORS", "PMTS": "PAYMENTS", "SOUTHN": "SOUTHERN", "MATLS": "MATERIALS", "INTL": "INTERNATIONAL", "TECHN": "TECHNOLOGIES", "MANUFAC": "MANUFACTURING",
          "PPTYS": "PROPERTIES", "PRODS": "PRODUCTS", "SYS": "SYSTEMS", "COS": "COMPANIES", "AIRLS": "AIRLINES", "MKTS": "MARKETS", "ASSOC": "ASSOCIATES", "PHARMACEUTICAL": "PHARMACEUTICAL", "HLDNGS": "", "HOLDI": "", "COR": "", "PL": "", "A/S": "", "SPA": "", "WATERBURY": ""}
    n = " ".join(ab.get(x, x) for x in n.split(" "))
    fix = {"ST": "St.", "JPMORGAN": "JPMorgan", "EXXONMOBIL": "ExxonMobil", "PAYPAL": "PayPal", "APPLOVIN": "AppLovin", "COREWEAVE": "CoreWeave", "DOORDASH": "DoorDash", "MCDONALDS": "McDonald's", "LOWES": "Lowe's",
           "MOODYS": "Moody's", "DICKS": "Dick's", "GENEDX": "GeneDx", "SENTINELONE": "SentinelOne", "EQUIPMENTSHARE": "EquipmentShare", "TRANSDIGM": "TransDigm", "BLACKROCK": "BlackRock", "UNITEDHEALTH": "UnitedHealth",
           "SERVICENOW": "ServiceNow", "CROWDSTRIKE": "CrowdStrike", "ECHOSTAR": "EchoStar", "MERCADOLIBRE": "MercadoLibre", "BEONE": "BeOne", "CLEANSPARK": "CleanSpark", "SHARONAI": "SharonAI", "FIRSTSUN": "FirstSun"}
    def cap(i, x):
        if x in fix: return fix[x]
        if x in keep or (len(x) <= 4 and x.isalpha() and not set(x) & set("AEIOUY")) or any(c.isdigit() for c in x): return x
        if x in small and i: return x.lower()
        return "-".join(y.capitalize() for y in x.split("-"))
    return " ".join(cap(i, x) for i, x in enumerate(n.replace(".COM", "").strip(" ,.").split(" ")) if x)

def portfolio(rows):
    """Merge share classes by issuer (first six CUSIP characters); stocks only."""
    iss = {}
    for cu, (nm, v, sh, cls) in rows.items():
        if v <= 0: continue
        o = iss.setdefault(cu[:6], {"v": 0.0, "sh": 0.0, "names": Counter(), "cusips": Counter(), "fund": False})
        o["v"] += v; o["sh"] += sh; o["names"][nm] += v; o["cusips"][cu] += v
        if FUND_RX.search(nm) or FUND_RX.search(cls): o["fund"] = True
    stocks = {k: o for k, o in iss.items() if not o["fund"]}
    tot = sum(o["v"] for o in stocks.values())
    for o in stocks.values(): o["w"] = o["v"] / tot if tot else 0
    return stocks, tot

def crowd(ports):
    """ports {fund: (stocks, total)} -> crowding numbers for one quarter."""
    top, hold, val, wsum = Counter(), Counter(), Counter(), Counter(); who = defaultdict(list); slots = 0
    for f, (st, tot) in ports.items():
        rank = sorted(st, key=lambda k: (-st[k]["v"], k))[:TOPN]; slots += len(rank)
        for k in rank: top[k] += 1; who[k].append(f); wsum[k] += st[k]["w"]
        for k, o in st.items(): hold[k] += 1; val[k] += o["v"]
    order = sorted(top, key=lambda k: (-top[k], -hold[k], -val[k], k))
    return {"top": top, "hold": hold, "val": val, "who": who, "wsum": wsum, "order": order, "slots": slots,
            "share": sum(top[k] for k in order[:POP]) / slots if slots else 0}

def moves(now, prev):
    """Meaningful same-quarter moves among managers that reported both quarters."""
    both = [f for f in now if f in prev]; ratio = defaultdict(list)
    for f in both:
        for k, o in now[f][0].items():
            p = prev[f][0].get(k)
            if p and p["sh"] > 0 and o["sh"] > 0: ratio[k].append(o["sh"] / p["sh"])
    split = {}
    for k, rs in ratio.items():   # a share split moves every holder's count by the same factor: divide it out
        if len(rs) >= 4:
            m = statistics.median(rs)
            if (m > 1.4 or m < 0.7) and sum(abs(r / m - 1) < 0.1 for r in rs) >= 0.6 * len(rs): split[k] = m
    out = defaultdict(lambda: {"new": [], "add": [], "cut": [], "exit": []})
    for f in both:
        a, b = now[f][0], prev[f][0]
        for k in set(a) | set(b):
            x, y = a.get(k), b.get(k)
            if max(x["w"] if x else 0, y["w"] if y else 0) < MEANINGFUL: continue
            if not y: out[k]["new"].append(f)
            elif not x: out[k]["exit"].append(f)
            else:
                r = x["sh"] / y["sh"] / split.get(k, 1) if y["sh"] else 1
                if r >= 1 + STEP: out[k]["add"].append(f)
                elif r <= 1 - STEP: out[k]["cut"].append(f)
    return out, len(both)

def figi(cusips, known):
    """CUSIP -> ticker through OpenFIGI's open mapping service; misses are kept as '' so they are asked once."""
    todo = [c for c in cusips if c not in known]
    for i in range(0, len(todo), 10):
        chunk = todo[i:i + 10]
        try:
            res = json.loads(get("https://api.openfigi.com/v3/mapping", cache=False, pause=2.6, headers={"Content-Type": "application/json"},
                                 data=json.dumps([{"idType": "ID_CUSIP", "idValue": c, "exchCode": "US"} for c in chunk]).encode()))
        except Exception as e: log("figi:", e); break
        for c, r in zip(chunk, res):
            d = r.get("data") or []; eq = [x for x in d if x.get("marketSector") == "Equity"] or d
            known[c] = (eq[0].get("ticker") or "").replace("/", ".") if eq else ""
    return known

# ---------- all institutions (SEC bulk 13F data set) and shares outstanding ----------
def build_inst():
    """{file, period, shares: {issuer: [shares held by all 13F filers, filers, 1 if depositary receipts]}}; rebuilt only when the SEC posts a newer file."""
    ip = os.path.join(HERE, "inst.json"); old = json.load(open(ip)) if os.path.exists(ip) else {}
    page = sec("https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets", cache=False).decode("utf8", "replace")
    href = re.search(r'href="([^"]*form13f[^"]*\.zip)"', page).group(1); name = href.rsplit("/", 1)[-1]
    if old.get("file") == name: return old
    log("institutions: reading", name)
    z = zipfile.ZipFile(io.BytesIO(sec("https://www.sec.gov" + href, cache=False)))
    rd = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), "utf8", errors="replace"), delimiter="\t", quoting=csv.QUOTE_NONE)
    csv.field_size_limit(10 ** 9)
    sub = {r["ACCESSION_NUMBER"]: r for r in rd("SUBMISSION.tsv") if r["SUBMISSIONTYPE"] in ("13F-HR", "13F-HR/A")}
    period = Counter(r["PERIODOFREPORT"] for r in sub.values() if r["SUBMISSIONTYPE"] == "13F-HR").most_common(1)[0][0]
    kind = {r["ACCESSION_NUMBER"]: (r.get("AMENDMENTTYPE") or "").upper() for r in rd("COVERPAGE.tsv")}
    when = lambda a: (time.strptime(sub[a]["FILING_DATE"], "%d-%b-%Y"), a)
    by = defaultdict(list)
    for a, r in sub.items():
        if r["PERIODOFREPORT"] == period: by[r["CIK"]].append(a)
    use = set()
    for accs in by.values():   # a restatement replaces what came before it; a new-holdings amendment adds to it
        keep = []
        for a in sorted(accs, key=when):
            if sub[a]["SUBMISSIONTYPE"] == "13F-HR" or not kind.get(a, "").startswith("NEW"): keep = [a]
            else: keep.append(a)
        use.update(keep)
    sh = Counter(); who = defaultdict(set); adr = Counter()
    for r in rd("INFOTABLE.tsv"):
        a = r["ACCESSION_NUMBER"]
        if a not in use or r["PUTCALL"] or r["SSHPRNAMTTYPE"].upper() != "SH": continue
        try: n = float(r["SSHPRNAMT"] or 0)
        except ValueError: continue
        k = r["CUSIP"].upper().zfill(9)[:6]; sh[k] += n; who[k].add(sub[a]["CIK"])
        adr[k] += 1 if re.search(r"\bADR|\bADS|SPON|DEPOSIT", r["TITLEOFCLASS"] + " " + r["NAMEOFISSUER"], re.I) else -1
    t = time.strptime(period, "%d-%b-%Y")
    out = {"file": name, "period": time.strftime("%Y-%m-%d", t), "filers": len(by),
           "shares": {k: [round(sh[k]), len(who[k]), 1 if adr[k] > 0 else 0] for k in sorted(sh) if len(who[k]) >= 10}}
    json.dump(out, open(ip, "w"), separators=(",", ":")); return out

def shares_out(cik, period, known):
    """Latest share count a company reported near the quarter end, or None. Looked up once a month."""
    key = str(cik); now = time.strftime("%Y-%m", time.gmtime())
    if known.get(key, {}).get("asked") == now and known[key].get("period") == period: return known[key].get("n")
    best = None; lo = time.strftime("%Y-%m-%d", time.gmtime(time.mktime(time.strptime(period, "%Y-%m-%d")) - 120 * 86400))
    for tax, tag in (("dei", "EntityCommonStockSharesOutstanding"), ("us-gaap", "CommonStockSharesOutstanding")):
        try: d = json.loads(sec(f"https://data.sec.gov/api/xbrl/companyconcept/CIK{cik:010d}/{tax}/{tag}.json", cache=False))["units"]["shares"]
        except Exception: continue
        d = [x for x in d if x["end"] >= lo]
        if d:
            end = max(x["end"] for x in d); vals = {x["val"] for x in d if x["end"] == end}
            if len(vals) == 1 and (best is None or end > best[0]): best = (end, vals.pop())
    known[key] = {"asked": now, "period": period, "n": best[1] if best else None, "end": best[0] if best else None}
    return known[key]["n"]

def quarter_ends(n):
    y, m = time.gmtime().tm_year, time.gmtime().tm_mon; q = (m - 1) // 3   # quarters fully ended
    out = []
    while len(out) < n + 2:
        if q == 0: y, q = y - 1, 4
        out.append(f"{y}-{['03-31', '06-30', '09-30', '12-31'][q - 1]}"); q -= 1
    return out

def build_13f(nq, old):
    funds = json.load(open(os.path.join(HERE, "funds.json")))
    flist = {}
    for f in funds:
        for c in f["ciks"]: flist[c] = filings(c)
    have = lambda f, p: any(x[0] == p and x[1] == "13F-HR" for c in f["ciks"] for x in flist[c])
    cands = quarter_ends(nq)
    latest = next(p for p in cands if sum(have(f, p) for f in funds) >= 0.85 * len(funds))
    periods = cands[cands.index(latest):][:nq]
    log("13F quarters:", periods)
    ports = {}; optmap = {}
    for p in periods:
        ports[p] = {}
        for f in funds:
            try: res = holdings(f, p, flist)
            except Exception as e: log("  skip", f["name"], p, e); res = None
            if res:
                st, tot = portfolio(res[0])
                if tot > 0 and len(st) >= 3:
                    ports[p][f["name"]] = (st, tot)
                    if p == periods[0]:
                        optmap[f["name"]] = (res[1], Counter())
                        for cu, r in res[0].items(): optmap[f["name"]][1][cu[:6]] += max(r[1], 0)
        log(" ", p, len(ports[p]), "managers")
    cur, prv = ports[periods[0]], ports[periods[1]]
    C, P = crowd(cur), crowd(prv)
    mv, nboth = moves(cur, prv)
    names, cus = {}, {}
    for st, _ in [x for p in periods for x in ports[p].values()]:
        for k, o in st.items():
            names.setdefault(k, Counter()).update(o["names"]); cus.setdefault(k, Counter()).update(o["cusips"])
    # bets against: put options covering more of a stock than the manager's shares and call options on it together, so more than cover for its own position
    bet = defaultdict(list); betv = Counter()
    for f, (opts, owned) in sorted(optmap.items()):
        tot = cur[f][1]
        for k, (nm, put, call, cls, cu) in opts.items():
            if put < BET or put <= call + owned[k] or FUND_RX.search(nm) or FUND_RX.search(cls): continue
            bet[k].append(f); betv[k] += put
            names.setdefault(k, Counter())[nm] += put
            if k not in cus: cus[k] = Counter({cu: 1})
    bet_keys = sorted([k for k in bet if len(bet[k]) >= 3], key=lambda k: (-len(bet[k]), -betv[k], k))[:12]
    vs_keys = sorted([k for k in bet if len(bet[k]) >= 4], key=lambda k: (-len(bet[k]), -betv[k], k))[:60]
    board_keys = C["order"][:40]
    score = lambda k: len(mv[k]["new"]) + len(mv[k]["add"]) - len(mv[k]["cut"]) - len(mv[k]["exit"])
    acted = [k for k in mv if len(mv[k]["new"]) + len(mv[k]["add"]) + len(mv[k]["cut"]) + len(mv[k]["exit"]) >= 4]
    raw = lambda k: re.sub(r"[^a-z0-9]", "", tidy(names[k].most_common(1)[0][0]).lower())
    gone = [k for k in acted if not C["hold"].get(k)]   # nobody holds it any more: taken over or delisted, not a choice to sell
    renamed = {raw(k) for k in gone} & {raw(k) for k in acted if not P["hold"].get(k)}   # same company under a new CUSIP: neither a sale nor a purchase
    acted = [k for k in acted if raw(k) not in renamed]; gone = [k for k in gone if raw(k) not in renamed]
    buys = sorted(acted, key=lambda k: (-score(k), -len(mv[k]["new"]), k))[:12]
    sells = sorted([k for k in acted if k not in gone], key=lambda k: (score(k), -len(mv[k]["exit"]), k))[:12]
    tp = os.path.join(HERE, "tickers.json"); known = json.load(open(tp)) if os.path.exists(tp) else {}
    tops = [k for st, _ in cur.values() for k in sorted(st, key=lambda k: -st[k]["v"])[:3]] + [crowd(ports[p])["order"][0] for p in periods]
    want = {k: cus[k].most_common(1)[0][0] for k in set(board_keys + buys + sells + gone + tops + bet_keys + vs_keys) if k in cus}
    figi(sorted(want.values()), known); json.dump(known, open(tp, "w"), indent=0, sort_keys=True)
    tick = lambda k: known.get(want.get(k, ""), "")
    try: sec_names = {v["ticker"]: v["title"] for v in json.loads(sec("https://www.sec.gov/files/company_tickers.json")).values()}
    except Exception as e: log("company names:", e); sec_names = {}
    over = json.load(open(os.path.join(HERE, "names.json")))
    def label(k):
        t = tick(k)
        if t in over: return over[t]
        return tidy(sec_names.get(t.replace(".", "-")) or names[k].most_common(1)[0][0])
    def stock(k): return {"id": k, "name": label(k), "ticker": tick(k)}
    # share of each company held outside the institutions that file with the SEC: mostly individuals, plus insiders and small firms
    outside = {}; inst = {}
    try:
        inst = build_inst(); ciks = {v["ticker"]: v["cik_str"] for v in json.loads(sec("https://www.sec.gov/files/company_tickers.json")).values()}
        sp = os.path.join(HERE, "shares.json"); known_sh = json.load(open(sp)) if os.path.exists(sp) else {}
        for k in dict.fromkeys(vs_keys + bet_keys + board_keys[:15]):
            row = inst["shares"].get(k); c = ciks.get(tick(k).replace(".", "-"))
            if not row or row[2] or not c: continue
            n = shares_out(c, inst["period"], known_sh)
            if n and 0.05 < row[0] / n <= 1.0: outside[k] = {"outside": round(100 * (1 - row[0] / n), 1), "filers": row[1]}
        json.dump(known_sh, open(sp, "w"), indent=0, sort_keys=True)
    except Exception as e: log("institutions failed:", repr(e))
    held = set(json.load(open(os.path.join(HERE, "controlled.json"))))   # one family or founder group is known to hold a very large stake: the remainder is not individuals
    vs = sorted([k for k in vs_keys if k in outside and tick(k) not in held], key=lambda k: (-outside[k]["outside"], k))[:10]
    board = [dict(stock(k), top=C["top"][k], prevTop=P["top"].get(k, 0), holders=C["hold"][k], avgWeight=round(100 * C["wsum"][k] / C["top"][k], 1),
                  value=round(C["val"][k]), who=sorted(C["who"][k])) for k in board_keys]
    def mrow(k):
        m = mv[k]; return dict(stock(k), fresh=not P["hold"].get(k), buyers=len(m["new"]) + len(m["add"]), sellers=len(m["cut"]) + len(m["exit"]),
                               new=sorted(m["new"]), add=sorted(m["add"]), cut=sorted(m["cut"]), exit=sorted(m["exit"]))
    hist = {h["period"]: h for h in (old or {}).get("history", [])}
    for p in periods:
        c = C if p == periods[0] else crowd(ports[p]); k0 = c["order"][0]
        hist[p] = {"period": p, "share": round(100 * c["share"], 1), "managers": len(ports[p]), "slots": c["slots"],
                   "topName": label(k0) if k0 in names else hist.get(p, {}).get("topName", ""), "topCount": c["top"][k0]}
    flist_out = []; pop = set(C["order"][:POP])
    for f in funds:
        if f["name"] in cur:
            st, tot = cur[f["name"]]; rank = sorted(st, key=lambda k: -st[k]["v"])
            flist_out.append({"name": f["name"], "positions": len(st), "value": round(tot), "top10pct": round(100 * sum(st[k]["w"] for k in rank[:TOPN]), 1),
                              "top3": [label(k) for k in rank[:3]], "pop": sum(k in pop for k in rank[:TOPN])})
    filed = [x[2] for f in funds for c in f["ciks"] for x in flist[c] if x[0] == periods[0] and x[1] == "13F-HR"]
    return {"period": periods[0], "prevPeriod": periods[1], "filedThrough": max(filed), "managers": len(cur), "listed": len(funds), "managersBoth": nboth,
            "slots": C["slots"], "popSlots": sum(C["top"][k] for k in C["order"][:POP]), "share": round(100 * C["share"], 1),
            "prevShare": round(100 * P["share"], 1), "distinctTop": len(C["top"]), "board": board, "bought": [mrow(k) for k in buys if score(k) > 0],
            "sold": [mrow(k) for k in sells if score(k) < 0],
            "against": [dict(stock(k), bettors=len(bet[k]), who=sorted(bet[k]), value=round(betv[k]), holders=C["hold"].get(k, 0), top=C["top"].get(k, 0), **outside.get(k, {})) for k in bet_keys],
            "versus": [dict(stock(k), bettors=len(bet[k]), who=sorted(bet[k]), value=round(betv[k]), holders=C["hold"].get(k, 0), **outside[k]) for k in vs],
            "versusPool": len(vs_keys), "versusKnown": sum(k in outside for k in vs_keys), "instPeriod": inst.get("period"), "instFilers": inst.get("filers"), "optionFilers": sum(1 for o, _ in optmap.values() if o), "gone": sorted(label(k) for k in gone), "funds": flist_out, "missing": [f["name"] for f in funds if f["name"] not in cur]}, sorted(hist.values(), key=lambda h: h["period"])

# ---------- Fed Z.1 ----------
Z1 = {"all": "LM893064105.Q", "households": "LM153064105.Q", "closely": "LM883164125.Q", "mutual": "LM653064100.Q", "etf": "LM563064100.Q", "closedEnd": "LM553064103.Q",
      "foreign": "LM263064105.Q", "pensPrivate": "LM573064105.Q", "pensFederal": "LM343064105.Q", "pensState": "LM223064145.Q", "insLife": "LM543064105.Q",
      "insPC": "LM513064105.Q", "hedgeNet": "LM623064105.Q"}
def build_z1():
    z = zipfile.ZipFile(io.BytesIO(get("https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip", cache=False)))
    def rows(name):
        r = list(csv.reader(io.TextIOWrapper(z.open(f"csv/{name}.csv"), "utf8"))); return r[0], r[1:]
    h, r = rows("F51_1_s"); last = r[-1]; v = {k: float(last[h.index(s)]) / 1e6 for k, s in Z1.items()}   # trillions
    h2, r2 = rows("S124_7_s"); l2 = next(x for x in r2 if x[0] == last[0])
    v["hedgeLong"] = float(l2[h2.index("FL623064103.Q")]) / 1e6; v["hedgeShort"] = float(l2[h2.index("FL624164103.Q")]) / 1e6
    g = {"Households, held directly": v["households"], "Mutual funds and ETFs": v["mutual"] + v["etf"] + v["closedEnd"], "Foreign investors": v["foreign"],
         "Pension funds": v["pensPrivate"] + v["pensFederal"] + v["pensState"], "Insurance companies": v["insLife"] + v["insPC"], "Hedge funds": v["hedgeNet"]}
    g["Everyone else"] = v["all"] - sum(g.values())
    yq = last[0].split(":"); return {"period": f"{yq[0]} {yq[1]}", "total": round(v["all"], 2), "closelyHeld": round(v["closely"], 2), "hedgeLong": round(v["hedgeLong"], 2),
            "hedgeShort": round(v["hedgeShort"], 2), "groups": [{"name": k, "value": round(x, 2), "pct": round(100 * x / v["all"], 1)} for k, x in g.items()]}

# ---------- CFTC ----------
def build_cftc():
    q = urllib.parse.urlencode({"$limit": 160, "$order": "report_date_as_yyyy_mm_dd DESC", "cftc_contract_market_code": "13874A",
                                "$select": "report_date_as_yyyy_mm_dd,open_interest_all,lev_money_positions_long,lev_money_positions_short,asset_mgr_positions_long,asset_mgr_positions_short,nonrept_positions_long_all,nonrept_positions_short_all"})
    d = json.loads(get("https://publicreporting.cftc.gov/resource/gpe5-46if.json?" + q, cache=False))
    wk = []
    for x in reversed(d):
        oi = float(x["open_interest_all"]); n = lambda a, b: round(100 * (float(x[a]) - float(x[b])) / oi, 1)
        wk.append({"date": x["report_date_as_yyyy_mm_dd"][:10], "hedge": n("lev_money_positions_long", "lev_money_positions_short"),
                   "managers": n("asset_mgr_positions_long", "asset_mgr_positions_short"), "small": n("nonrept_positions_long_all", "nonrept_positions_short_all")})
    return {"contract": "E-mini S&P 500 futures", "weeks": wk}

def main():
    nq = int(sys.argv[sys.argv.index("--quarters") + 1]) if "--quarters" in sys.argv else 2
    old = json.load(open(OUT)) if os.path.exists(OUT) else {}
    out = {"generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}; fails = []
    for key, fn in (("z1", build_z1), ("cftc", build_cftc)):
        try: out[key] = fn()
        except Exception as e: log(f"{key} failed, keeping the last one:", repr(e)); fails.append(key); out[key] = old.get(key)
    try: out["f13"], out["history"] = build_13f(max(2, nq), old)
    except Exception as e:
        log("13F failed, keeping the last one:", repr(e)); fails.append("f13"); out["f13"], out["history"] = old.get("f13"), old.get("history")
    if not all(out.get(k) for k in ("z1", "cftc", "f13")): log("a block has no data at all: not writing"); sys.exit(1)
    same = old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in ("z1", "cftc", "f13", "history"))
    if same: log("no change"); return
    json.dump(out, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False); open(OUT, "a").write("\n")
    log("wrote", OUT, os.path.getsize(OUT) // 1024, "KB", "| kept old:", fails or "none")

if __name__ == "__main__": main()
