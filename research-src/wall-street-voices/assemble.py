"""Builds data/wall-street-voices.json. Python standard library only. Run after update.py (the daily refresh); see README.md.
Blocks that refresh (written by update.py): inputs/live.json (money moved, Polymarket odds, S&P 500 close) and
inputs/onair_store.json (clip titles of the last 30 days and their readings). Blocks kept by hand, each with its own date:
Inputs (read only, all in inputs/ except the market files):
  inputs/v2.json             strategist board, investor surveys, on-air clip reading, headline counts
  inputs/outlooks.json       firms' 2027 outlook documents (quotes, targets, Fed path, yields, risks, favored areas), first pass
  inputs/outlooks_added.json further outlooks from the firms' own documents (later passes, same record structure; edits listed in the file)
  inputs/positioning.json    the Dec 18, 2026 copy of the money block; only its notes and the reasons for hidden series are still used
  inputs/forecasters.json    Livingston, SPF, NY Fed SME, Fed SEP, CFO Survey, NABE, Polymarket (Kalshi links only)
  inputs/analysts.json       FactSet bottom-up target and ratings, LSEG P/E, strategists' target history
  inputs/transcripts.json    only the reason no show transcripts were read
  data/market-cycle.json, data/market.json   S&P 500 closes (month-end and daily)
Left out on purpose: FINRA margin debt and ICI money fund assets (their terms restrict republishing), ICI stock mutual fund flows (unexplained outliers), the VIX-based one-year range (VIX covers 30 days),
target-history values marked snippet-only or chart-read, and Kalshi prices (its terms bar storing them).
Also writes the three facts and the date on the hub card (research-src/hub/registry.json, item wall-street-voices), from current data.
Run: python3 -B research-src/wall-street-voices/assemble.py [--selfcheck]"""
import json, os, re, sys
from datetime import datetime, date as _date
H = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(H, "..", "..")
P = os.path.join(H, "inputs")
J = lambda *p: json.load(open(os.path.join(*p)))
V2, OL, OA, PO, FC, AN, TR = J(P, "v2.json"), J(P, "outlooks.json"), J(P, "outlooks_added.json"), J(P, "positioning.json"), J(P, "forecasters.json"), J(P, "analysts.json"), J(P, "transcripts.json")
MC = J(ROOT, "data", "market-cycle.json")["src"]["spx"]
def opt(*p):
    try: return J(*p)
    except FileNotFoundError: return None
LIVE = opt(P, "live.json") or {}; STORE = opt(P, "onair_store.json")
TODAY = _date.fromisoformat(os.environ["VOICES_TODAY"]) if os.environ.get("VOICES_TODAY") else _date.today()
def fmt_day(d): return datetime.strptime(d[:10], "%Y-%m-%d").strftime("%b %-d, %Y")
MK = next(x for x in J(ROOT, "data", "market.json")["indexes"] if x["key"] == "sp500")["daily"]

def month_close(ym):
    return round(MC["close"][MC["months"].index(ym)], 2)

# ---------- 1. written outlooks ----------
SHORT = {"Goldman Sachs Research (US equity strategy)": "Goldman Sachs Research", "Goldman Sachs Asset Management": "Goldman Sachs Asset Mgmt",
         "J.P. Morgan Global Research": "J.P. Morgan Global Research", "J.P. Morgan Asset Management": "J.P. Morgan Asset Mgmt",
         "J.P. Morgan Wealth Management (Chase)": "J.P. Morgan Wealth Mgmt", "J.P. Morgan Private Bank / Wealth Management": "J.P. Morgan Private Bank",
         "Morgan Stanley Research (U.S. equity strategy; podcast summary of published outlook)": "Morgan Stanley Research",
         "BofA Global Research (press release)": "BofA Global Research", "Wells Fargo Investment Institute": "Wells Fargo Inv. Institute",
         "BlackRock Investment Institute": "BlackRock Inv. Institute", "Vanguard (Investment Strategy Group)": "Vanguard", "LPL Research": "LPL Research",
         "Invesco Strategy & Insights": "Invesco", "Nuveen Global Investment Committee": "Nuveen", "T. Rowe Price": "T. Rowe Price",
         "Barclays (equity strategy)": "Barclays (equity strategy)", "Jefferies (equity strategy)": "Jefferies",
         "Amundi Investment Institute": "Amundi", "UBS Chief Investment Office (Global Wealth Management)": "UBS Chief Investment Office",
         "Capital Group (2027 Outlook; stock market outlook article)": "Capital Group", "KKR Global Macro & Asset Allocation (Henry McVey)": "KKR",
         "Apollo (Chief Economist Torsten Slok)": "Apollo", "Neuberger (Asset Allocation Committee / CIOs)": "Neuberger Berman",
         "Northern Trust Asset Management": "Northern Trust", "Lazard Asset Management (Chief Market Strategist Ronald Temple)": "Lazard",
         "Edward Jones Investment Strategy": "Edward Jones", "RBC Wealth Management (Global Insight 2027 Outlook: United States)": "RBC Wealth Mgmt",
         "Russell Investments (Global Market Outlook)": "Russell Investments", "Janus Henderson Investors (Jeremiah Buckley, U.S. large caps)": "Janus Henderson",
         "Truist Advisory Services, Investment Advisory Group (Keith Lerner)": "Truist", "Barclays Private Bank (Outlook 2027)": "Barclays Private Bank",
         "Allianz Global Investors (Outlook 2027)": "Allianz Global Investors", "Deutsche Bank Private Bank / Wealth (CIO, PERSPECTIVES Annual Outlook 2027)": "Deutsche Bank Wealth",
         "MFS Investment Management (2027 key themes)": "MFS"}
def pick(d, *keys):
    return {k: d[k] for k in keys if d.get(k) is not None} if d else None
recs = []
FIRST = len(OL["records"])
MS2 = OA["morgan_stanley_second_source"]
for r in OL["records"] + OA["records"]:
    recs.append({"firm": r["firm"], "unit": r["unit"], "short": SHORT.get(r["unit"], r["firm"]), "title": r["title"], "pub": r["published"], "authors": r["authors"], "link": r["link"],
                 "type": r["source_type"], "stocks": r["us_stocks"], "target": r["sp500_target_end_2027"], "eps": r["sp500_eps_2027"],
                 "epsg": r["sp500_eps_growth_2027_pct"], "gdp": r["us_gdp_2027_pct"], "rec": r["recession_odds"], "fed": r["fed"],
                 "y10": r["ten_year_yield_2027"], "infl": r["inflation"], "favors": r["favors"], "cautious": r["cautious_on"],
                 "favor_q": r["favor_quote"], "risks": r["risks"], "risk_q": r["risk_quote"], "theme": r["theme_quote"],
                 "global": r.get("global_stock_view"), "other_q": r.get("other_quotes"), "stock_note": (r["us_stocks"] or {}).get("note") if r in OA["records"] else None,
                 "global_note": r.get("global_gdp_note"), "pages": r.get("pages")})
    if r["unit"].startswith("Morgan Stanley Research (U.S."):   # its own written article (same unit) states the same direction and the same 8,700
        recs[-1]["also"] = {"link": MS2["link"], "title": MS2["title"], "quotes": [MS2["quote_stocks"], MS2["quote_target"]], "supports": "the same direction (up, strong wording) and the same 8,700"}
OLD = recs[:FIRST]
# Group units of the same firm together (first-appearance order), then put documents that state neither a U.S. stock direction
# nor any number in the table's fields behind a fold on the page.
def states_something(r):
    f = r["fed"] or {}
    return bool((r["stocks"] or {}).get("direction") or r["target"] or (r["gdp"] and r["gdp"].get("value") is not None) or
                (r["y10"] and r["y10"].get("value") is not None) or f.get("hikes_in_2027") is not None or f.get("end_2027_rate"))
ORDER = []
for r in recs:
    if r["firm"] not in ORDER: ORDER.append(r["firm"])
for r in recs: r["shown"] = states_something(r)
recs.sort(key=lambda r: (not any(q["shown"] for q in recs if q["firm"] == r["firm"]), ORDER.index(r["firm"])))
for r in recs:   # Morgan Stanley's growth figure was spoken in a podcast ("call it two and a half to two and three quarters"): mark it approximate
    if r["gdp"] and "Spoken" in (r["gdp"].get("note") or ""): r["gdp"] = dict(r["gdp"], approx="spoken in a podcast")
T = OL["tally"]
PUB = {SHORT.get(r["unit"], r["firm"]): r["published"] for r in OL["records"]}
def no_same_week(t):   # state the two dates instead of "inside the same week"
    return t.replace(" even inside the same week.", " (BofA's outlook dated " + datetime.strptime(PUB["BofA Global Research"], "%Y-%m-%d").strftime("%b %-d") +
                     ", J.P. Morgan Wealth Management's " + datetime.strptime(PUB["J.P. Morgan Wealth Mgmt"], "%Y-%m-%d").strftime("%b %-d") + ").")
FED_MET = "Dec 9, 2026"   # the Fed raised its rate at the Dec 8-9, 2026 meeting (the projections shown are from that meeting)
DIS_FIX = [   # plain words for the collector's disagreement notes; each old phrase must be found
    ("How many more Fed hikes", "How many Fed rate increases in 2027"),
    ("From none after December 2026 (Vanguard, J.P. Morgan AM) to three more in 2027", "From none in 2027 (Vanguard, J.P. Morgan AM) to three in 2027"),
    ("'AI upstream names'", "'AI upstream names' (makers of the chips, power and parts AI runs on)"),
    ("favors hyperscalers", "favors hyperscalers (the biggest cloud-computing companies)"),
    ("prefers equal-weight S&P 500", "prefers the equal-weight S&P 500 (every company given the same weight)"),
    ("'lower quality Russell 2000'", "'lower quality Russell 2000' (an index of about 2,000 smaller U.S. companies)"),
    ("U.S. small caps", "U.S. small caps (smaller companies)"),
    ("opportunity in mid caps", "opportunity in mid caps (medium-sized companies)")]
def plain_dis(x):
    for a, b in DIS_FIX:
        if a in x["topic"]: x["topic"] = x["topic"].replace(a, b)
        elif a in x["detail"]: x["detail"] = x["detail"].replace(a, b)
    if "Fed rate increases" in x["topic"]: x["detail"] += " The " + FED_MET + " increase, already made, is not counted."
    return x
def count(field, rs=None):
    c = {}
    for r in (recs if rs is None else rs):
        for x in r[field]: c[x] = c.get(x, 0) + 1
    return sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))
outlooks = {"as_of": OL["as_of"], "records": recs, "risks": count("risks"), "favored": count("favors"), "cautious": count("cautious"),
            "disagree": [plain_dis(dict(x, detail=no_same_week(x["detail"]))) for x in T["biggest_disagreements"]], "cuts": T["fed_rate_cuts_expected_2027"], "recession": T["recession"],
            "notes": [n.replace("Snapshot of public 2027 outlooks", "Public 2027 outlooks") for n in OL["notes"]], "sources": OL["sources"] + OA["sources"], "edits": OA["edits"]}
outlooks["recession"]["no_recession_base_case"] = outlooks["recession"]["no_recession_base_case"] + ["RBC Wealth Management"]
outlooks["disagree"].append({"topic": "U.S. stocks or the rest of the world",
    "detail": "Lazard expects non-U.S. stocks to do better (“not a bearish call on US equities as much as a bullish call on non-US stocks”) and Capital Group stresses companies outside the U.S., while Edward Jones and Truist are underweight international developed-market stocks."})

# ---------- 2. what the money did ----------
M = {m["id"]: m for m in PO["measures"]}
SHOW = ["cftc_sp500_managers", "cftc_sp500_hedge", "buybacks", "insiders_net", "opt_pc_equity"]
PO_ROWS = PO["say_vs_do"]["rows"]
LM = LIVE.get("money")
if LM:   # refreshed daily by update.py from the site's own data files; the frozen copy is kept only for its hidden-series notes
    M.update({k: dict(M.get(k, {}), **v) for k, v in LM["measures"].items()})
    PO_ROWS = [dict(LM["rows"][r["measureId"]], rule=r.get("rule")) if r["measureId"] in LM["rows"] else r for r in PO_ROWS]
MONEY_ASOF = LM["as_of"] if LM else PO["generated"]   # the oldest of the source files the rows come from
MSRC = (LM or {}).get("sources", {})
def src_late(v, today): return (today - _date.fromisoformat(v["date"])).days > v["cadence"] + 7
PO_ROWS = [dict(r, src=dict(MSRC[r["measureId"]], late=src_late(MSRC[r["measureId"]], TODAY))) if r["measureId"] in MSRC else r for r in PO_ROWS]
rows = [dict(r, direction="selling less") if r["measureId"] == "insiders_net" and r["direction"] == "adding to" and r["valueNow"] < 0 else
        dict(r, direction="selling more") if r["measureId"] == "insiders_net" and r["direction"] == "cutting" and r["valueNow"] < 0 else r for r in PO_ROWS]
rows = [dict(r, note=r["note"].replace('"adding to" here means selling less / buying more than before.', '"Selling less" means the net figure rose: less selling or more buying than before.').replace("Part of selling is scheduled 10b5-1 plans.", "Part of the selling is scheduled ahead of time under 10b5-1 plans (trading plans set in advance, which insiders use to sell on a fixed schedule).")) if r["measureId"] == "insiders_net" else r for r in rows if not r["measureId"].startswith("ici_") and r["measureId"] != "finra_margin"]
# Futures expiry weeks. S&P 500 futures contracts expire on the third Friday of March, June, September and December. In the week
# of each expiry the asset-manager reading dips 2.5 to 7.4 points and recovers 8.6 to 12.7 points the next week (all 11 complete
# cases since Dec 2023); the dealers' reading (not shown) moves the other way, up and then back. A separate measurement found the leveraged-fund reading NOT clearly
# affected (in 8 of 11 expiry weeks its move was smaller than a typical week's). Expiry weeks are still left out of both rows so the
# two are compared on the same weeks: the latest reading for comparison is the last one before the expiry week.
import statistics
from datetime import date, timedelta
def third_friday(y, m):
    d = date(y, m, 15); return d + timedelta((4 - d.weekday()) % 7)
def is_expiry(s):
    d = date.fromisoformat(s)
    return d.month in (3, 6, 9, 12) and 0 <= (third_friday(d.year, d.month) - d).days <= 4
EXPIRY = {}
def expiry_row(r):
    m = M[r["measureId"]]; S = m["series"]; N = [p for p in S if not is_expiry(p[0])]
    ex = [i for i, p in enumerate(S) if is_expiry(p[0])]
    moves = [(round(S[i][1] - S[i - 1][1], 1), round(S[i + 1][1] - S[i][1], 1)) for i in ex if 0 < i < len(S) - 1]
    cd, cv = N[-1]; now4 = sum(p[1] for p in N[-4:]) / 4
    cut = (date.fromisoformat(cd) - timedelta(weeks=13)).isoformat(); E = [p for p in N if p[0] <= cut][-4:]; then4 = sum(p[1] for p in E) / 4
    sd = statistics.pstdev([p[1] for p in N]); ch = now4 - then4
    short = cv < 0
    word = ("about unchanged" if abs(ch) <= sd / 4 else ("less short than before" if ch > 0 else "more short than before") if short else ("adding to" if ch > 0 else "cutting"))
    pct = round(100 * sum(1 for p in N if p[1] <= cv) / len(N))
    EXPIRY[r["measureId"]] = {"weeks": [S[i][0] for i in ex], "moves": moves, "n_all": len(S), "n_kept": len(N)}
    return dict(r, latest=S[-1][1], latestDate=S[-1][0], rawExpiry=is_expiry(S[-1][0]), cmpDate=cd, cmpValue=cv, valueNow=round(now4, 2), valueThen=round(then4, 2),
                nowWeeks=[p[0] for p in N[-4:]], thenWeeks=[p[0] for p in E], change=round(ch, 2), sd=round(sd, 2), direction=word, percentile=pct, pctN=len(N), pctFrom=N[0][0],
                comparedWith="expiry-adjusted", note=None)
rows = [expiry_row(r) if r["measureId"].startswith("cftc_") else r for r in rows]
o = M["opt_pc_equity"]
rows.append({"group": "Options traders (everyone)", "measure": o["title"], "measureId": o["id"], "latest": o["latest"]["value"], "latestDate": o["latest"]["date"],
             "unit": o["unit"], "comparedWith": "3 months earlier (" + o["threeMonthsAgo"]["date"] + ")", "valueThen": o["threeMonthsAgo"]["value"],
             "valueNow": o["latest"]["value"], "change": round(o["latest"]["value"] - o["threeMonthsAgo"]["value"], 3), "direction": None,
             "percentile": o["percentile"]["value"], "percentileBasis": o["percentile"]["basis"], "note": "Counts contracts traded by everyone; it does not say who traded."})
if "opt_pc_equity" in MSRC: rows[-1]["src"] = dict(MSRC["opt_pc_equity"], late=src_late(MSRC["opt_pc_equity"], TODAY))
measures = []
for k in SHOW:
    m = M[k]
    measures.append({x: m.get(x) for x in ["id", "group", "title", "unit", "freq", "latest", "threeMonthsAgo", "percentile", "min", "max", "series",
                                          "describe", "covers", "sourceUrl", "seriesNote", "partialMonth", "peak"]})
    if k in EXPIRY: measures[-1]["expiry"] = EXPIRY[k]["weeks"]
money = {"rows": rows, "measures": measures, "directionRule": PO["say_vs_do"]["directionRule"],
         "hidden": [["Margin debt: money brokerage customers borrowed against their stocks (FINRA, monthly)", "FINRA's terms restrict republishing its figures, and permission was not asked, so the series is not shown."],
                    ["Total money market fund assets (ICI, weekly)", "ICI's terms restrict republishing its figures, and permission was not asked, so the figure is not shown."],
                    ["Money into or out of stock mutual funds (ICI, monthly and weekly)", "The October 2026 reading (" + format(M["ici_equity_flows_monthly"]["latest"]["value"], ",.0f") +
                     " billion dollars) and a July 2025 reading are far outside the rest of the file and are not explained by the source; they look like a data problem, so the series is not shown."],
                    ["Nasdaq-100, Russell 2000 and Dow futures positions, and the dealer and small-trader groups", "Held in the same CFTC file; left out to keep the page to the S&P 500."],
                    ["Who owns U.S. stocks (Federal Reserve Z.1)", "Only one quarter is held, so it cannot show a change."],
                    ["Concentration of big managers' largest holdings (SEC 13F)", "Only nine quarters held, filed about 45 days late."]],
         "notes": [n for n in PO["notes"] if not re.search(r"FINRA|ICI|margin|Static snapshot", n)], "sources": [dict(x, name=re.sub(r" \(via data/[^)]*\)", "", x["name"])) for x in PO["sources"] if not re.search(r"FINRA|ICI|Investment Company", x["name"])]}

# ---------- 3. economists and forecasters ----------
S = FC["surveys"]
L = S["livingston"]; LH = L["history"]
done = [r for r in LH["rows"] if r["level_at_target"] is not None]
above = sum(1 for r in done if r["level_at_target"] > r["median_12m"]); below = sum(1 for r in done if r["level_at_target"] < r["median_12m"])
forecasters = {"livingston": {"latest": L["latest"], "rows": LH["rows"], "first": LH["first_survey"], "n": len(done), "above": above, "below": below,
                              "series_change": LH["series_change"], "actual_src": LH["actual_level_source"], "file_url": LH["file_url"], "name": L["name"]},
               "spf": {"name": S["spf"]["name"], "latest": S["spf"]["latest"], "rows": S["spf"]["history"]["rows"], "page": S["spf"]["history"]["page"], "series": S["spf"]["history"]["series"]},
               "sme": {"name": S["new_york_fed_sme"]["name"], "latest": dict(S["new_york_fed_sme"]["latest"], note="Its December 2026 results were not yet out (the New York Fed's markets staff publish them about three weeks after each meeting); the October 2026 results were the latest published when this block was collected on Dec 18, 2026.",
                       panel=S["new_york_fed_sme"]["latest"]["panel"].replace("primary dealers", "primary dealers (the banks that trade government bonds directly with the Fed)"))},
               "sep": {"name": S["fed_sep"]["name"], "latest": S["fed_sep"]["latest"]},
               "cfo": {"name": S["cfo_survey"]["name"], "latest": S["cfo_survey"]["latest"], "rows": S["cfo_survey"]["history"]["rows"], "file_url": S["cfo_survey"]["history"]["file_url"]},
               "nabe": {"name": S["nabe"]["name"], "latest": S["nabe"]["latest"]}, "not_included": S["not_included"], "notes": [n.replace("Static snapshot taken 2026-12-18; nothing updates.", "Collected Dec 18, 2026 and kept by hand; this block does not refresh on its own.").replace(" (federalreserve.gov/disclaimer.htm)", "").replace("data/market-cycle.json (Yahoo Finance daily closes)", "Market Moods market data") for n in FC["notes"]]}

# ---------- 6. odds ----------
def lo_of(q):
    m = re.search(r"([<>]?)\$([\d,]+)", q); v = int(m.group(2).replace(",", ""))
    return v - 0.5 if m.group(1) == "<" else v + 0.5 if m.group(1) == ">" else v
pm = FC["odds"]["polymarket"]; mk = {}; FOLD = {}
PM_MARKETS = LIVE["odds"]["markets"] if LIVE.get("odds") else pm["markets"]   # refreshed daily by update.py; closed markets are dropped there
RES_SHORT = {"fed_rate_cuts_2027": "Counts every cut in the Fed's target rate announced from Jan 1 to Dec 31, 2027.",
             "sp500_bear_market_by": "Yes if the S&P 500 closes in a bear market on any trading day up to the listed date.",
             "us_recession_by_end_2027": "Yes if U.S. real GDP shrinks for two quarters in a row between Q2 2025 and Q4 2027, or if the NBER (the National Bureau of Economic Research, the body that dates U.S. recessions) announces a recession in that time."}
for k, m in PM_MARKETS.items():
    opts = m["options"]
    if k == "sp500_close_end_2026": opts = sorted(opts, key=lambda x: lo_of(x["question"]))
    if k == "fed_rate_cuts_2027":   # fold the many thin rows above 3 into one "4 or more" row
        nc = lambda x: int(re.search(r"(\d+)(?: or more)? Fed rate cuts?", x["question"]).group(1)) if re.search(r"\d+(?: or more)? Fed rate cuts?", x["question"]) else 0
        big = [x for x in opts if nc(x) >= 4]; assert big and all(nc(x) <= 12 for x in big), len(big)
        opts = [x for x in opts if nc(x) < 4] + [{"question": "Will 4 or more Fed rate cuts happen in 2027?", "yes_price": round(sum(x["yes_price"] for x in big), 4),
                                                 "volume_usd": sum(x["volume_usd"] for x in big), "folded": len(big), "best_bid": None, "best_ask": None}]
        FOLD.update(n=len(big), p=round(sum(x["yes_price"] for x in big), 4))
    if "read" not in m:   # an older live.json: one UTC time stamp, turned into the local date
        m = dict(m, read=datetime.fromisoformat(m["date_read"].replace("Z", "+00:00")).astimezone().date().isoformat()); m["price_changed"] = m["read"]
    for x in opts:   # questions that settle on Dec 31, 2026
        if k == "sp500_close_end_2026" or "December 31, 2026" in x["question"]: x["settles"] = "2026-12-31"
    first = re.split(r"(?<=[.:])\s", m["resolution_text"].strip(), maxsplit=1)[0]
    mk[k] = {x: m[x] for x in ["title", "link", "end", "read", "price_changed"]}; mk[k]["options"] = opts; mk[k]["res_short"] = RES_SHORT.get(k); mk[k]["res_quote"] = None if k in RES_SHORT else first
odds = {"polymarket": {"terms": "Polymarket publishes a public market-data service. Its terms of use bar scraping the website and bar use of the data by market-data resellers; prices are read once a day through the public service, and dollar volumes are not shown.", "how": pm["how_to_read"], "markets": mk, "not_found": pm["not_found"]},
        "kalshi": {"reason": "Kalshi's developer agreement forbids storing or sharing its prices except for one's own trading, so its prices are not shown; prices seen while looking were discarded.", "markets_that_exist": FC["odds"]["kalshi"]["markets_that_exist"]},
        "cme": {"reason": "No free official data file from CME Group was found, so the rate path implied by futures prices is not shown; the New York Fed survey and the Polymarket cuts market cover the rate outlook."}}

# ---------- 4. company analysts ----------
B = AN["bottom_up"]; F = B["factset_latest"]; F0 = B["history_confirmed"]["factset_dec_2025"]
tw = B["history_confirmed"]["twenty_year_record_factset"]["dec2026_issue"]
m20 = re.search(r"\((\d{4}) - (\d{4})\).*?has been ([\d.]+)%.*?in (\d+) of the (\d+) years.*?other (\d+) years", tw)
record20 = {"from": int(m20.group(1)), "to": int(m20.group(2)), "avg_diff_pct": float(m20.group(3)), "close_below": int(m20.group(4)),
            "years": int(m20.group(5)), "close_above": int(m20.group(6)), "words": tw}
soy = B["history_confirmed"]["start_of_year_targets_stated_in_text"]
for x in soy:   # FactSet's own stated figure, with its own wording
    m = re.search(r"overestimated the price of the index by ([\d.]+)%", x["words"])
    if m: x["over_pct"] = float(m.group(1))
from datetime import datetime
cd = datetime.strptime(re.search(r"as of (\w+ \d+) close", B["as_of"]).group(1) + " " + F["issue_date"][:4], "%b %d %Y").date().isoformat()
analysts = {"close_date": cd, "latest": {k: F[k] for k in ["url", "issue_date", "bottom_up_target_price", "index_close_used", "upside_pct", "ratings", "sectors_highest_buy_pct",
                                         "sector_lowest_buy_pct", "forward_12m_pe", "pe_5yr_avg", "pe_10yr_avg", "trailing_12m_pe", "cy2026_eps_growth_pct", "cy2027_eps_growth_pct", "exact_sentences"]},
            "year_ago": F0, "start_of_year": soy, "record20": record20, "lseg": B["lseg_ibes"], "notes": B["notes"], "sources": [dict(x, terms=x["terms"].replace("Public previews of a Substack", "Public parts of a Substack")) if x.get("terms") else x for x in AN["sources"]]}

# ---------- 5. strategists' target history: only levels confirmed from an opened source, 2022 onward ----------
TH = {r["target_year"]: r for r in AN["target_history"]["rows"]}
def hist(y, lo, hi, rng_src, mids, then=None):
    close = month_close(str(y) + "-12") if TODAY > _date(y, 12, 31) and (str(y) + "-12") in MC["months"] else None   # a year counts once it is over
    return {"year": y, "lo": lo, "hi": hi, "range_src": rng_src, "mids": mids, "then": then, "close": close}
r22, r23, r24, r25, r26, r27 = (TH[y] for y in range(2022, 2028))
history = [
    hist(2022, r22["low"], r22["high"], {"name": "TKer roundup of " + str(r22["n"]) + " strategists, Dec 5, 2021", "url": r22["source"]["url"]}, [],
         {"v": r22["index_then"], "d": "2021-12-03", "src": "TKer"}),
    hist(2023, r23["low"], r23["high"], {"name": "TKer roundup of " + str(r23["n_tker"]) + " strategists, Dec 4, 2022", "url": r23["source"]["url"]},
         [{"v": r23["reuters_median"], "kind": "median", "who": "Reuters poll of " + str(r23["reuters_n"]) + " strategists, as reported by TKer", "url": r23["source"]["url"]},
          {"v": r23["bloomberg_average"], "kind": "average", "who": "Bloomberg survey of " + str(r23["bloomberg_n"]) + " strategists, as reported by TKer", "url": r23["source"]["url"]}],
         {"v": r23["index_then"], "d": "2022-12-02", "src": "TKer"}),
    hist(2024, r24["low"], r24["high"], {"name": "TKer range of strategists it follows, Dec 3, 2023", "url": r24["source"]["url"]},
         [{"v": r24["cnbc_average"], "kind": "average", "who": "CNBC, recalling its survey's average a year later (Dec 13, 2024)", "url": r24["cnbc_average_source"]["url"]}],
         {"v": r24["index_then"], "d": "2023-12-01", "src": "TKer"}),
    hist(2025, r25["low"], r25["high"], {"name": "CNBC Market Strategist Survey, Dec 13, 2024", "url": r25["source"]["url"]},
         [{"v": r25["median"], "kind": "median", "who": "CNBC Market Strategist Survey, Dec 13, 2024", "url": r25["source"]["url"]},
          {"v": r25["average"], "kind": "average", "who": "CNBC Market Strategist Survey, Dec 13, 2024", "url": r25["source"]["url"]},
          {"v": r25["reuters_median"], "kind": "median", "who": "Reuters poll fielded Nov 15 to 26, 2024, as reported on TradingView", "url": r25["reuters_url"]}]),
    hist(2026, r26["tker_range"]["low"], r26["tker_range"]["high"], {"name": "TKer range of strategists it follows, Dec 7, 2025", "url": r26["tker_range"]["url"]},
         [{"v": r26["cnbc_middle_as_remembered_in_dec_2026"]["value"], "kind": "expected level", "who": "CNBC, recalling its survey on Dec 15, 2026 (average or median not stated)", "url": r26["cnbc_middle_as_remembered_in_dec_2026"]["url"]}]),
    hist(2027, None, None, {"name": "This page's board of " + str(len(V2["strategists"])) + " firms (Question 5)", "url": "#board"},
         [{"v": r27["cnbc"]["median"], "kind": "median", "who": "CNBC Market Strategist Survey of " + str(r27["cnbc"]["n"]) + " strategists, Dec 15, 2026", "url": r27["cnbc"]["url"]},
          {"v": r27["cnbc"]["average"], "kind": "average", "who": "CNBC Market Strategist Survey of " + str(r27["cnbc"]["n"]) + " strategists, Dec 15, 2026", "url": r27["cnbc"]["url"]}])]
hidden_history = ["Target years 2000 to 2021: no strategist level was confirmed from an opened source (only gaps read off a chart image), so they are not shown.",
                  "A 2022 median of 4,825, a 2024 FactSet median of 5,068, a 2026 Reuters median of 7,490 and a 2027 Reuters median of 8,150 were seen only in search-result snippets; the pages did not open, so they are not shown.",
                  "A 2025 Bloomberg average read off a chart image is not shown."]

# ---------- reconcile outlook targets with the strategist board ----------
BOARD = {s["firm"]: s for s in V2["strategists"]}
UNIT2BOARD = {"Goldman Sachs Research (US equity strategy)": "Goldman Sachs", "J.P. Morgan Global Research": "JPMorgan",
              "Morgan Stanley Research (U.S. equity strategy; podcast summary of published outlook)": "Morgan Stanley",
              "BofA Global Research (press release)": "Bank of America", "Wells Fargo Investment Institute": "Wells Fargo Investment Institute",
              "Barclays (equity strategy)": "Barclays"}
recon = []
for r in recs:
    t = r["target"]
    if not t: continue
    b = UNIT2BOARD.get(r["unit"])
    recon.append({"unit": r["unit"], "firm": r["firm"], "outlook": t["value"], "doc": t.get("document_value"), "board_firm": b, "board": BOARD[b]["target"] if b else None})

WFS_NOTE = next(n for n in OL["notes"] if "trading range" in n)
assert "7,000-7,500" in WFS_NOTE
WFS_NOTE = ("A later report (Yahoo Finance, Dec 15) describes a 7,000 to 7,500 trading-range view from a Wells Fargo equity strategist, "
            "so this 8,200 target, reported by TKer on Dec 6, may be out of date.")
BOFA_READ = "More managers are overweight stocks (holding more than their usual share) than underweight (holding less)."
# ---------- 7-9. from v2 (on-air trimmed to the calls plus counts) ----------
# Hand review of every named call against the model's own rule ("the title states which way U.S. stocks as a whole, or a large
# part of them, are going"). These titles do not state a direction for the market, so they are set to "not a market call".
NOT_CALLS = {
    "We don't have the fiscal room to bail out the tech industry, says Allianz's Mohamed El-Erian": "about government budgets, not the direction of stocks",
    "AI capex growth set to slow sharply in 2026, says One Point BFG's Peter Boockvar": "about company spending on AI, not the direction of stocks",
    "Short-term earnings will be good from the chipmakers, says Trivariate's Adam Parker": "about chipmakers' earnings, not the direction of stocks",
    "We're at peak pessimism with the markets, says Morgan Stanley's Toomey": "about how investors feel, with no direction stated",
    "Expect tension between AI investment, restrictive Fed in 2027: Vanguard's Davis": "about the economy and the Fed, with no direction for stocks",
    "We're at a 'critical juncture' for both the S&P 500 and Nasdaq-100, says Fairlead's Katie Stockton": "names a turning point but not which way",
    "No growth scare despite AI-driven selloff, says SMBC's Joe Lavorgna": "about the economy, not the direction of stocks"}
# The clip store (update.py) holds the clips of the last 30 days and one reading per clip. Readings marked "dec" are the
# Nov 17 to Dec 18, 2026 ones (Claude, then checked by hand); the rest are by the local model (two-step strict rule).
# A clip not yet read (model server down) is not counted anywhere.
DEC_IDS = {re.search(r"(?:v=|shorts/)([\w-]+)", c["u"]).group(1) for c in V2["onair"]["clips"]}
C, unread, xcheck, local_n = [], 0, 0, 0
if STORE:
    for vid, (d, ch, show, t, u) in STORE["items"].items():
        r = STORE["read"].get(vid)
        if r is None: unread += 1; continue
        c = {"t": t, "ch": ch, "show": show, "d": d, "u": u}
        if vid not in DEC_IDS: local_n += 1
        if r in ("x", "w"): xcheck += 1
        if isinstance(r, dict) and t not in NOT_CALLS: c.update({k: r[k] for k in ("kind", "dir", "str", "who", "firm", "tf", "words", "by")})
        C.append(c)
else:
    for c in V2["onair"]["clips"]:
        if c["t"] in NOT_CALLS: c = {k: v for k, v in c.items() if k not in ("kind", "dir", "str", "tf", "who", "firm")}
        C.append(dict(c, by="dec") if c.get("kind") else c)
C.sort(key=lambda c: (c["d"], c["t"]), reverse=True)
shows = {}
for c in C:
    k = c["ch"] + " | " + (c["show"] or "Uploads"); s_ = shows.setdefault(k, {"ch": c["ch"], "show": c["show"] or "Uploads", "n": 0, "k": 0, "v": 0})
    s_["n"] += 1; s_["k"] += 1 if c.get("kind") else 0; s_["v"] += 1 if (c.get("kind") == "view" and c.get("who")) else 0
in_window = {c["t"] for c in C}
dec_calls = sum(1 for c in C if c.get("by") == "dec")
onair = {"n": len(C), "d0": min(c["d"] for c in C), "d1": max(c["d"] for c in C), "channels": len({c["ch"] for c in C}), "window": 30,
         "fetched": STORE["fetched"] if STORE else "2026-12-17", "feeds_n": (STORE or {}).get("feeds_n"), "feeds_failed": len((STORE or {}).get("feeds_failed", [])), "unread": unread, "local_read": local_n, "local_set_aside": xcheck,
         "dec_in_window": len(C) - local_n, "dec_calls": dec_calls,
         "calls": [c for c in C if c.get("kind")], "shows": list(shows.values()), "check": V2["onair"]["check"],
         "accuracy": {"titles": 525, "real_calls": 42, "kept": 28, "extra": 1, "first_alone_kept": 37, "first_alone_extra": 28},
         "set_aside": [[t, w] for t, w in NOT_CALLS.items() if t in in_window]}
transcripts = {"feeds": len(TR["feeds_dropped"]), "networks": sorted({x["network"] for x in TR["feeds_dropped"]})}

# ---------- investor polls: AAII and Bank of America both kept by hand (AAII's site blocks automated reading) ----------
SURVEYS = V2["surveys"]
SPX = LIVE.get("spx") or {"date": V2["spx"]["date"], "close": V2["spx"]["close"]}
blocks = {"outlooks": {"as_of": OL["as_of"], "how": "hand"}, "money": {"as_of": MONEY_ASOF, "how": "daily", "src": sorted({(v["date"], v["cadence"]) for v in MSRC.values()})}, "econ": {"as_of": FC["asof"], "how": "hand"},
          "analysts": {"as_of": analysts["latest"]["issue_date"], "how": "hand"}, "board": {"as_of": "2026-12-18", "how": "hand"},
          "odds": {"as_of": max(m["read"] for m in mk.values()), "how": "daily"},   # local date of the last successful read
          "aaii": {"as_of": next(x["date"] for x in SURVEYS if x["key"] == "aaii"), "how": "hand"}, "bofa": {"as_of": next(x["date"] for x in SURVEYS if x["key"] == "bofa"), "how": "hand"},
          "onair": {"as_of": onair["fetched"], "how": "daily"}, "headlines": {"as_of": V2["headlines"]["weeks"][-1][1], "how": "hand"}, "spx": {"as_of": SPX["date"], "how": "daily"}}

STALE_DAYS = 7
def mark_fresh(blocks, checked, today):
    """Daily blocks carry the date of their last successful refresh ('checked', never the run date) and a 'stale'
    flag when that refresh, or the data it found, is more than STALE_DAYS old. The page then shows the plain date."""
    for k, b in blocks.items():
        if b["how"] != "daily": continue
        b["checked"] = checked.get(k) or b["as_of"][:10]
        late = (today - _date.fromisoformat(b["checked"])).days > STALE_DAYS
        if "src" in b:   # data from source files: each is late only past its own cadence + STALE_DAYS
            late = late or any((today - _date.fromisoformat(d)).days > cad + STALE_DAYS for d, cad in b["src"])
        else: late = late or (today - _date.fromisoformat(b["as_of"][:10])).days > STALE_DAYS
        b["stale"] = late
    return blocks
_st = STORE or {}
mark_fresh(blocks, {"money": (LIVE.get("money") or {}).get("checked"), "odds": (LIVE.get("odds") or {}).get("checked"),
                    "spx": (LIVE.get("spx") or {}).get("checked"), "onair": min(_st.get("fetched") or "9", _st.get("read_ok") or _st.get("fetched") or "9") if _st else None}, TODAY)

out = {"blocks": blocks, "spx": {"date": SPX["date"], "close": SPX["close"]},
       "outlooks": outlooks, "money": money, "forecasters": forecasters, "analysts": analysts,
       "board": {"strategists": [dict(x, note=WFS_NOTE) if x["firm"] == "Wells Fargo Securities" else dict(x, twelve_month=True) if x["firm"] == "Morgan Stanley" else x for x in V2["strategists"]], "context": V2["strategist_context"], "prior": V2["prior_range"], "history": history, "hidden": hidden_history, "recon": recon},
       "odds": odds, "surveys": [dict(x, read=BOFA_READ if x["key"] == "bofa" else x["read"], terms=x.get("terms", "").replace("This draft shows", "This page shows").replace("only the latest week", "only the week to " + datetime.strptime(x["date"], "%Y-%m-%d").strftime("%b %-d, %Y")) or None, rows=[r for r in x["rows"] if "optimism" not in r[0].lower()]) for x in SURVEYS if any("optimism" not in r[0].lower() for r in x["rows"])], "surveys_not_used": [[a, b.replace("it is an emotion index.", "it is a blend of market measures, not a survey of stated views.").replace("Barron's feed answered 401 in round 2.", "Barron's feed refused automated access.")] for a, b in V2["surveys_not_used"]], "onair": onair, "transcripts": transcripts, "headlines": V2["headlines"]}

def selfcheck():
    assert analysts["close_date"] == "2026-12-10"
    assert all(r["unit"] in SHORT for r in recs), [r["unit"] for r in recs if r["unit"] not in SHORT]
    # updating blocks: shapes, ranges and dates, never pinned numbers
    td = max(TODAY.isoformat(), datetime.now(__import__("datetime").timezone.utc).strftime("%Y-%m-%d"))   # Polymarket read times are UTC
    assert 1000 < out["spx"]["close"] < 50000 and out["spx"]["date"] <= td, out["spx"]
    for k, b in blocks.items(): assert b["as_of"] and b["as_of"][:10] <= td and b["how"] in ("hand", "daily", "weekly"), (k, b)
    # staleness guard: tags come from last-success dates; a block not refreshed for over 7 days is marked stale
    for k, b in blocks.items():
        if b["how"] == "daily": assert b["checked"] <= td and (b["stale"] or (TODAY - _date.fromisoformat(b["checked"])).days <= STALE_DAYS), (k, b)
        else: assert "checked" not in b and "stale" not in b, k
    t_ = mark_fresh({"x": {"as_of": "2026-12-01", "how": "daily"}, "y": {"as_of": "2026-12-17", "how": "daily"}, "z": {"as_of": "2026-12-17", "how": "daily"},
                     "h": {"as_of": "2026-01-01", "how": "hand"}}, {"x": "2026-12-18", "y": "2026-12-09", "z": "2026-12-18"}, _date(2026, 12, 18))
    assert (t_["x"]["stale"], t_["y"]["stale"], t_["z"]["stale"], t_["y"]["checked"]) == (True, True, False, "2026-12-09") and "stale" not in t_["h"], t_
    m_ = mark_fresh({"a": {"as_of": "2026-12-01", "how": "daily", "src": [("2026-12-08", 10), ("2026-12-17", 3)]},
                     "b": {"as_of": "2026-12-01", "how": "daily", "src": [("2026-12-01", 3), ("2026-12-17", 3)]}}, {"a": "2026-12-18", "b": "2026-12-18"}, _date(2026, 12, 18))
    assert (m_["a"]["stale"], m_["b"]["stale"]) == (False, True), m_   # a weekly file 10 days old is on time; a daily one 17 days old is not
    assert src_late({"date": "2026-12-01", "cadence": 3}, _date(2026, 12, 18)) and not src_late({"date": "2026-12-08", "cadence": 10}, _date(2026, 12, 18))
    for r in out["money"]["rows"] if isinstance(out["money"], dict) and "rows" in out["money"] else []:
        assert "src" in r or not MSRC, r["measureId"]
        if "src" in r: assert r["src"]["date"] <= td and r["src"]["late"] == src_late(r["src"], TODAY), r["measureId"]
    assert blocks["aaii"]["how"] == "hand" and "aaii" not in LIVE, "AAII is kept by hand"
    a_ = next(x for x in out["surveys"] if x["key"] == "aaii"); assert abs(sum(float(r[1].rstrip("%")) for r in a_["rows"]) - 100) < 1.01 and a_["date"] <= td
    assert (above, below, len(done)) == (LH["n_level_above_median"], LH["n_level_below_median"], LH["n_surveys_with_outcome"]), (above, below, len(done))
    # the first-pass records still reproduce the first file's own tally
    assert dict(count("risks", OLD)) == dict(T["most_named_risks"]), "risk counts differ from the file's tally"
    for k, v in T["most_favored"]: assert dict(count("favors", OLD))[k] == v, k
    d = {}
    for r in OLD:
        if r["type"] == "primary": x = (r["stocks"] or {}).get("direction") or "not stated"; d[x] = d.get(x, 0) + 1
    assert d == T["us_stocks_direction"], d
    assert len([r for r in OLD if r["fed"] and r["fed"].get("hikes_in_2027") is not None]) == T["fed_hikes_in_2027"]["count"]
    # headline counts on the merged set (each one is shown on the page, computed in page.js from the same records)
    prim = [r for r in recs if r["type"] == "primary"]
    assert len(prim) == 32 and len({r["firm"] for r in prim}) == 28, (len(prim), len({r["firm"] for r in prim}))
    dm = {}
    for r in prim: x = (r["stocks"] or {}).get("direction") or "not stated"; dm[x] = dm.get(x, 0) + 1
    assert dm == {"up": 15, "mixed": 1, "not stated": 16}, dm
    assert all((r["stocks"] or {}).get("strength") in (None, "ordinary", "strong") for r in recs)
    assert all(not r["global"] or not (r["stocks"] or {}).get("direction") for r in recs), "a global view must not fill the U.S. column"
    tg = [r for r in recs if r["target"]]; own = [r for r in tg if not r["target"].get("as_reported_by")]
    assert (len(tg), len(own), len(tg) - len(own)) == (11, 7, 4), (len(tg), len(own))
    ov = sorted(r["target"]["value"] for r in own); assert (ov[0], ov[len(ov) // 2], ov[-1]) == (7800, 8200, 8700), ov
    assert sum(1 for r in recs if r["gdp"] and r["gdp"].get("value") is not None) == 14
    assert sum(1 for r in recs if r["y10"] and r["y10"].get("value") is not None) == 10
    hk = sorted(r["fed"]["hikes_in_2027"] for r in recs if r["fed"] and r["fed"].get("hikes_in_2027") is not None)
    assert len(hk) == 11 and (hk[0], hk[-1]) == (0, 3) and hk[5] == 1, hk   # Lazard counted as 1 (same rule as RBC)
    yk = {}
    for r in recs:
        if r["y10"] and r["y10"].get("value") is not None: yk[r["y10"]["kind"]] = yk.get(r["y10"]["kind"], 0) + 1
    assert yk == {"end": 5, "average": 1, "range": 4}, yk
    yv = sorted(r["y10"]["value"] for r in recs if r["y10"] and r["y10"].get("value") is not None); assert (yv[4] + yv[5]) / 2 == 4.85, yv
    assert all(r["y10"]["value"] == (r["y10"]["range"][0] + r["y10"]["range"][1]) / 2 for r in recs if r["y10"] and r["y10"].get("range"))
    assert sum(1 for r in prim if r["fed"]) == 21 and sum(1 for r in prim if r["fed"] and r["fed"].get("hikes_in_2027") is None) == 10
    assert not any(re.search(r"\bcuts?\b", (r["fed"] or {}).get("quote") or "", re.I) for r in recs if r not in OLD), "a new record mentions a cut"
    assert len({r["firm"] for r in OLD if r["type"] == "primary"}) == 11
    assert sum(1 for r in recs if r["shown"]) == 23 and sum(1 for r in recs if not r["shown"]) == 11, sum(1 for r in recs if r["shown"])
    rk = count("risks"); assert rk[0] == ("inflation returns", 23) and rk[1] == ("AI spending slows", 20), rk[:3]
    fv = count("favors"); assert fv[0] == ("health care", 11), fv[:3]
    cs = count("cautious"); assert cs[0][1] == 3, cs[:4]
    assert not {"municipal bonds", "bonds", "emerging markets"} & {x for r in recs if r["firm"] == "Capital Group" for x in r["favors"]}
    assert all(r["pub"] in (None,) or re.match(r"^2026-1[12](-\d\d)?$", r["pub"]) for r in recs if r["type"] == "primary"), [r["pub"] for r in recs]
    assert not any(r["unit"].startswith("Morgan Stanley Research (cross") for r in recs) and sum(1 for r in recs if r.get("also")) == 1
    assert abs(F["bottom_up_target_price"] / F["index_close_used"] - 1 - F["upside_pct"] / 100) < 0.001
    assert abs(F["ratings"]["buy_pct"] + F["ratings"]["hold_pct"] + F["ratings"]["sell_pct"] - 100) < 0.2
    assert record20["close_below"] + record20["close_above"] == record20["years"] == 20
    assert month_close("2025-12") == 6845.5 and history[0]["close"] == 3839.5
    for r in rows: assert not r["measureId"].startswith("ici_")
    assert "options_implied_range" not in json.dumps(odds)
    js = json.dumps(dict(out, analysts=dict(analysts, start_of_year=[{k: v for k, v in x.items() if k != "words"} for x in analysts["start_of_year"]]))).lower()   # FactSet's own quoted words are exempt
    for w in ("finra", "margin debt", "money fund", "draft", "preview", "event_volume_usd", "snapshot", "yesterday", "last week"):
        assert w not in js or w in json.dumps(money["hidden"]).lower(), w
    assert soy[-1]["over_pct"] == 13.8 and "same week" not in js and not re.search(r"\bround 2\b", js)
    prim = [r for r in recs if r["type"] == "primary"]
    assert sum(1 for r in prim if not r["fed"]) == 11, "Fed-silent documents"
    # recomputed counts after the review fixes
    V = [c for c in onair["calls"] if c.get("kind") == "view" and c.get("who")]
    assert sum(x["k"] for x in onair["shows"]) == len(onair["calls"]) and sum(x["v"] for x in onair["shows"]) == len(V) and sum(x["n"] for x in onair["shows"]) == onair["n"]
    assert all(c["dir"] in ("up", "down", "mixed") and c["str"] in ("ordinary", "strong") and c["kind"] in ("view", "report") for c in onair["calls"])
    assert all(c["words"] in c["t"] for c in onair["calls"] if c["by"] == "local"), "model words must be in the title"
    assert not any(c["t"] in NOT_CALLS for c in onair["calls"]), "a hand set-aside title came back"
    assert onair["d1"] <= td and (not STORE or onair["d0"] >= (_date.fromisoformat(onair["fetched"]) - __import__("datetime").timedelta(days=onair["window"])).isoformat()), (onair["d0"], onair["d1"])
    assert onair["n"] + onair["unread"] == (len(STORE["items"]) if STORE else onair["n"])
    mg, hf = (next(r for r in rows if r["measureId"] == k) for k in ("cftc_sp500_managers", "cftc_sp500_hedge"))
    for r in (mg, hf):
        assert not is_expiry(r["cmpDate"]) and r["cmpDate"] <= r["latestDate"] <= td and 0 <= r["percentile"] <= 100 and r["pctN"] == EXPIRY[r["measureId"]]["n_kept"]
        assert len(r["nowWeeks"]) == 4 and len(r["thenWeeks"]) == 4 and not any(is_expiry(w) for w in r["nowWeeks"] + r["thenWeeks"]) and r["thenWeeks"][-1] < r["nowWeeks"][0]
    for r in rows: assert r["latestDate"] <= td or r["latestDate"][:4] <= td[:4], r
    if mg["latestDate"] == "2026-12-14":   # the Dec 18, 2026 figures, recomputed from the site's files, must come out the same
        assert mg["rawExpiry"] and mg["latest"] == 35.7 and (mg["cmpDate"], mg["cmpValue"], mg["percentile"], mg["direction"]) == ("2026-12-08", 43.1, 23, "cutting"), mg
        assert (hf["cmpDate"], hf["cmpValue"], hf["percentile"], hf["direction"]) == ("2026-12-08", -10.6, 96, "less short than before"), hf
        assert mg["pctN"] == 145 and len(EXPIRY["cftc_sp500_managers"]["weeks"]) == 12
        assert abs(mg["valueNow"] - 43.1) < 0.01 and abs(mg["valueThen"] - 45.65) < 0.01 and abs(hf["valueNow"] + 11.1) < 0.01 and abs(hf["valueThen"] + 15.25) < 0.01
    if next(r for r in rows if r["measureId"] == "insiders_net")["latestDate"] == "2026-11":
        ir = next(r for r in rows if r["measureId"] == "insiders_net"); assert (ir["valueNow"], ir["valueThen"], ir["direction"], ir["percentile"]) == (-3.33, -4.68, "selling less", 66), ir
    assert all(a < 0 and b > 0 for a, b in EXPIRY["cftc_sp500_managers"]["moves"][:11]), "asset-manager expiry dip and recovery"
    fed_docs = [r for r in recs if r["type"] == "primary" and r["fed"]]
    assert len(fed_docs) == 21 and T["fed_rate_cuts_expected_2027"]["count_expecting_cuts"] == 0
    for k, m in odds["polymarket"]["markets"].items():
        assert m["price_changed"] <= m["read"] <= td and all(0 <= x["yes_price"] <= 1 for x in m["options"]), k
    if "fed_rate_cuts_2027" in odds["polymarket"]["markets"]:
        fo = odds["polymarket"]["markets"]["fed_rate_cuts_2027"]["options"]
        assert abs(sum(x["yes_price"] for x in fo) - sum(x["yes_price"] for x in PM_MARKETS["fed_rate_cuts_2027"]["options"])) < 1e-6 and sum(1 for x in fo if x.get("folded")) <= 1
    assert sum(1 for x in outlooks["disagree"] if "Fed rate increases" in x["topic"] and FED_MET in x["detail"]) == 1
    for a_, b_ in DIS_FIX: assert any(b_ in x["topic"] or b_ in x["detail"] for x in outlooks["disagree"]), a_
    def texts(o):
        if isinstance(o, dict): return [t for k, v in o.items() if k not in ("url", "link", "src", "u", "pdf", "results_pdf", "data_xlsx", "file_url", "sourceUrl") for t in texts(v)]
        if isinstance(o, list): return [t for v in o for t in texts(v)]
        return [o] if isinstance(o, str) else []
    bad = [t for t in texts([money["sources"], money["rows"], odds, forecasters["notes"], forecasters["sme"], transcripts]) if re.search(r"data/|https?://|\bAPI\b|HTTP \d|KX[A-Z]{3}", t)]
    assert not bad, bad
    print("selfcheck ok")

import builtins
if "--find" in sys.argv:
    def walk(o, p=""):
        if isinstance(o, dict): [walk(v, p + "." + k) for k, v in o.items()]
        elif isinstance(o, list): [walk(v, p + "[" + str(i) + "]") for i, v in enumerate(o)]
        elif isinstance(o, str) and re.search(sys.argv[-1], o, re.I): print(p, "::", o[:160])
    walk(out); sys.exit()
# ---------- hub card: three facts that are true on the day they are written, each with its date ----------
def hub_card():
    prim_ = [r for r in recs if r["type"] == "primary"]; dir_ = [r for r in prim_ if (r["stocks"] or {}).get("direction")]
    facts = ["Firm outlooks opened by " + fmt_day(OL["as_of"]) + ": " + str(sum(1 for r in dir_ if r["stocks"]["direction"] == "up")) + " of the " + str(len(dir_)) +
             " that state a direction point U.S. stocks up for 2027"]
    rec = odds["polymarket"]["markets"].get("us_recession_by_end_2027")
    if rec: facts.append("Polymarket priced a U.S. recession by the end of 2027 at " + format(100 * rec["options"][0]["yes_price"], ".1f").replace(".0", "") + "% on " + fmt_day(blocks["odds"]["as_of"]))
    named = [c for c in onair["calls"] if c["kind"] == "view" and c.get("who")]
    nd = {k: sum(1 for c in named if c["dir"] == k) for k in ("up", "down", "mixed")}
    facts.append("On-air clip titles, " + fmt_day(onair["d0"]) + " to " + fmt_day(onair["d1"]) + ": " + str(len(named)) + " calls by named guests on the direction of U.S. stocks (" +
                 str(nd["up"]) + " up, " + str(nd["down"]) + " down, " + str(nd["mixed"]) + " mixed)")
    return {"kind": "Live tool", "facts": facts, "updated": max(b["checked"] for b in blocks.values() if b["how"] == "daily"),
            "summary": "What the big firms wrote, what money moved, and what economists, analysts, strategists, traders, polls and TV guests said about U.S. stocks in 2027. "
                       "The money rows, prediction-market odds, the S&P 500 close and on-air clip titles refresh on their own; firm outlooks, forecasts and investor polls are kept by hand, each with its date. A record, not a forecast."}
def write_if_changed(path, text):
    try:
        if open(path).read() == text: return False
    except FileNotFoundError: pass
    open(path, "w").write(text); return True
selfcheck()
card = hub_card()
for f in card["facts"]: assert not re.search(r"\b(yesterday|today|last week|this week|snapshot)\b", f, re.I) and re.search(r"\d{4}", f), f
if "--selfcheck" not in sys.argv:
    p = os.path.join(ROOT, "data", "wall-street-voices.json")
    print("wrote" if write_if_changed(p, json.dumps(out, separators=(",", ":"))) else "unchanged", p, os.path.getsize(p) // 1024, "KB")
    rp = os.path.join(ROOT, "research-src", "hub", "registry.json"); reg = json.load(open(rp))
    it = next(i for i in reg["items"] if i["id"] == "wall-street-voices"); it.update(card)
    print("hub card", "written" if write_if_changed(rp, json.dumps(reg, indent=2, ensure_ascii=False) + "\n") else "unchanged", card["facts"])
