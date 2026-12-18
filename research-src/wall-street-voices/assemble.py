"""Builds data/wall-street-voices.json, a one-time snapshot taken Dec 17 to 18, 2026 (it does not update). Python standard library only.
Inputs (read only, all in inputs/ except the market files):
  inputs/v2.json             strategist board, investor surveys, on-air clip reading, headline counts
  inputs/outlooks.json       firms' 2027 outlook documents (quotes, targets, Fed path, yields, risks, favored areas), first pass
  inputs/outlooks_added.json further outlooks from the firms' own documents (later passes, same record structure; edits listed in the file)
  inputs/positioning.json    what the money did: CFTC futures, SEC buybacks and insider filings, OCC options (FINRA and ICI held but not shown)
  inputs/forecasters.json    Livingston, SPF, NY Fed SME, Fed SEP, CFO Survey, NABE, Polymarket (Kalshi links only)
  inputs/analysts.json       FactSet bottom-up target and ratings, LSEG P/E, strategists' target history
  inputs/transcripts.json    only the reason no show transcripts were read
  data/market-cycle.json, data/market.json   S&P 500 closes (month-end and daily)
Left out on purpose: FINRA margin debt and ICI money fund assets (their terms restrict republishing), ICI stock mutual fund flows (unexplained outliers), the VIX-based one-year range (VIX covers 30 days),
target-history values marked snippet-only or chart-read, and Kalshi prices (its terms bar storing them).
Run: python3 -B research-src/wall-street-voices/assemble.py [--selfcheck]"""
import json, os, re, sys
from datetime import datetime
H = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(H, "..", "..")
P = os.path.join(H, "inputs")
J = lambda *p: json.load(open(os.path.join(*p)))
V2, OL, OA, PO, FC, AN, TR = J(P, "v2.json"), J(P, "outlooks.json"), J(P, "outlooks_added.json"), J(P, "positioning.json"), J(P, "forecasters.json"), J(P, "analysts.json"), J(P, "transcripts.json")
MC = J(ROOT, "data", "market-cycle.json")["src"]["spx"]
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
            "notes": OL["notes"], "sources": OL["sources"] + OA["sources"], "edits": OA["edits"]}
outlooks["recession"]["no_recession_base_case"] = outlooks["recession"]["no_recession_base_case"] + ["RBC Wealth Management"]
outlooks["disagree"].append({"topic": "U.S. stocks or the rest of the world",
    "detail": "Lazard expects non-U.S. stocks to do better (“not a bearish call on US equities as much as a bullish call on non-US stocks”) and Capital Group stresses companies outside the U.S., while Edward Jones and Truist are underweight international developed-market stocks."})

# ---------- 2. what the money did ----------
M = {m["id"]: m for m in PO["measures"]}
SHOW = ["cftc_sp500_managers", "cftc_sp500_hedge", "buybacks", "insiders_net", "opt_pc_equity"]
rows = [dict(r, direction="selling less") if r["measureId"] == "insiders_net" and r["direction"] == "adding to" and r["valueNow"] < 0 else
        dict(r, direction="selling more") if r["measureId"] == "insiders_net" and r["direction"] == "cutting" and r["valueNow"] < 0 else r for r in PO["say_vs_do"]["rows"]]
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
                    ["Who owns U.S. stocks (Federal Reserve Z.1)", "Only one quarter, the most recent when this snapshot was taken, is held, so it cannot show a change."],
                    ["Concentration of big managers' largest holdings (SEC 13F)", "Only nine quarters held, filed about 45 days late."]],
         "notes": [n for n in PO["notes"] if not re.search(r"FINRA|ICI|margin", n)], "sources": [dict(x, name=re.sub(r" \(via data/[^)]*\)", "", x["name"])) for x in PO["sources"] if not re.search(r"FINRA|ICI|Investment Company", x["name"])]}

# ---------- 3. economists and forecasters ----------
S = FC["surveys"]
L = S["livingston"]; LH = L["history"]
done = [r for r in LH["rows"] if r["level_at_target"] is not None]
above = sum(1 for r in done if r["level_at_target"] > r["median_12m"]); below = sum(1 for r in done if r["level_at_target"] < r["median_12m"])
forecasters = {"livingston": {"latest": L["latest"], "rows": LH["rows"], "first": LH["first_survey"], "n": len(done), "above": above, "below": below,
                              "series_change": LH["series_change"], "actual_src": LH["actual_level_source"], "file_url": LH["file_url"], "name": L["name"]},
               "spf": {"name": S["spf"]["name"], "latest": S["spf"]["latest"], "rows": S["spf"]["history"]["rows"], "page": S["spf"]["history"]["page"], "series": S["spf"]["history"]["series"]},
               "sme": {"name": S["new_york_fed_sme"]["name"], "latest": dict(S["new_york_fed_sme"]["latest"], note="Its December 2026 results were not yet out (the New York Fed's markets staff publish them about three weeks after each meeting); the October 2026 results were the latest published when this snapshot was taken.",
                       panel=S["new_york_fed_sme"]["latest"]["panel"].replace("primary dealers", "primary dealers (the banks that trade government bonds directly with the Fed)"))},
               "sep": {"name": S["fed_sep"]["name"], "latest": S["fed_sep"]["latest"]},
               "cfo": {"name": S["cfo_survey"]["name"], "latest": S["cfo_survey"]["latest"], "rows": S["cfo_survey"]["history"]["rows"], "file_url": S["cfo_survey"]["history"]["file_url"]},
               "nabe": {"name": S["nabe"]["name"], "latest": S["nabe"]["latest"]}, "not_included": S["not_included"], "notes": [n.replace(" (federalreserve.gov/disclaimer.htm)", "").replace("data/market-cycle.json (Yahoo Finance daily closes)", "Market Moods market data") for n in FC["notes"]]}

# ---------- 6. odds ----------
def lo_of(q):
    m = re.search(r"([<>]?)\$([\d,]+)", q); v = int(m.group(2).replace(",", ""))
    return v - 0.5 if m.group(1) == "<" else v + 0.5 if m.group(1) == ">" else v
pm = FC["odds"]["polymarket"]; mk = {}; FOLD = {}
RES_SHORT = {"fed_rate_cuts_2027": "Counts every cut in the Fed's target rate announced from Jan 1 to Dec 31, 2027.",
             "sp500_bear_market_by": "Yes if the S&P 500 closes in a bear market on any trading day up to the listed date.",
             "us_recession_by_end_2027": "Yes if U.S. real GDP shrinks for two quarters in a row between Q2 2025 and Q4 2027, or if the NBER (the National Bureau of Economic Research, the body that dates U.S. recessions) announces a recession in that time."}
for k, m in pm["markets"].items():
    opts = m["options"]
    if k == "sp500_close_end_2026": opts = sorted(opts, key=lambda x: lo_of(x["question"]))
    if k == "fed_rate_cuts_2027":   # fold the many thin rows above 3 into one "4 or more" row
        nc = lambda x: int(re.search(r"(\d+)(?: or more)? Fed rate cuts?", x["question"]).group(1)) if re.search(r"\d+(?: or more)? Fed rate cuts?", x["question"]) else 0
        big = [x for x in opts if nc(x) >= 4]; assert len(big) == 9, len(big)
        opts = [x for x in opts if nc(x) < 4] + [{"question": "Will 4 or more Fed rate cuts happen in 2027?", "yes_price": round(sum(x["yes_price"] for x in big), 4),
                                                 "volume_usd": sum(x["volume_usd"] for x in big), "folded": len(big), "best_bid": None, "best_ask": None}]
        FOLD.update(n=len(big), p=round(sum(x["yes_price"] for x in big), 4))
    rd = m["date_read"][:10]
    for x in opts:   # questions that settle on Dec 31, 2026, a few days after this snapshot
        if k == "sp500_close_end_2026" or "December 31, 2026" in x["question"]: x["settles"] = "2026-12-31"
    first = re.split(r"(?<=[.:])\s", m["resolution_text"].strip(), maxsplit=1)[0]
    mk[k] = {x: m[x] for x in ["title", "link", "end", "date_read"]}; mk[k]["options"] = opts; mk[k]["res_short"] = RES_SHORT.get(k); mk[k]["res_quote"] = None if k in RES_SHORT else first
odds = {"polymarket": {"terms": "Polymarket publishes a public market-data service. Its terms of use bar scraping the website and bar use of the data by market-data resellers; prices were read once through the public service, and dollar volumes are not shown.", "how": pm["how_to_read"], "markets": mk, "not_found": pm["not_found"]},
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
    close = month_close(str(y) + "-12") if y <= 2025 else None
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
C = []
for c in V2["onair"]["clips"]:
    if c["t"] in NOT_CALLS:
        assert c.get("kind") == "view" and c.get("who"), c["t"]
        c = {k: v for k, v in c.items() if k not in ("kind", "dir", "str", "tf", "who", "firm")}
    C.append(c)
assert sum(1 for c in V2["onair"]["clips"] if c["t"] in NOT_CALLS) == len(NOT_CALLS)
shows = {}
for c in C:
    k = c["ch"] + " | " + (c["show"] or "Uploads"); s_ = shows.setdefault(k, {"ch": c["ch"], "show": c["show"] or "Uploads", "n": 0, "k": 0, "v": 0})
    s_["n"] += 1; s_["k"] += 1 if c.get("kind") else 0; s_["v"] += 1 if (c.get("kind") == "view" and c.get("who")) else 0
onair = {"n": len(C), "d0": min(c["d"] for c in C), "d1": max(c["d"] for c in C), "channels": len({c["ch"] for c in C}),
         "calls": [c for c in C if c.get("kind")], "shows": list(shows.values()), "feeds": V2["onair"]["feeds"], "instructions": V2["onair"]["instructions"], "check": V2["onair"]["check"],
         "set_aside": [[t, w] for t, w in NOT_CALLS.items()]}
transcripts = {"feeds": len(TR["feeds_dropped"]), "networks": sorted({x["network"] for x in TR["feeds_dropped"]})}

out = {"snapshot": "2026-12-18", "taken": ["2026-12-17", "2026-12-18"], "model": V2["model"],
       "spx": {"date": V2["spx"]["date"], "close": V2["spx"]["close"]},   # pinned to the snapshot day; the live market file moves on
       "outlooks": outlooks, "money": money, "forecasters": forecasters, "analysts": analysts,
       "board": {"strategists": [dict(x, note=WFS_NOTE) if x["firm"] == "Wells Fargo Securities" else dict(x, twelve_month=True) if x["firm"] == "Morgan Stanley" else x for x in V2["strategists"]], "context": V2["strategist_context"], "prior": V2["prior_range"], "history": history, "hidden": hidden_history, "recon": recon},
       "odds": odds, "surveys": [dict(x, read=BOFA_READ if x["key"] == "bofa" else x["read"], terms=x.get("terms", "").replace("This draft shows", "This page shows").replace("only the latest week", "only the week to " + datetime.strptime(x["date"], "%Y-%m-%d").strftime("%b %-d, %Y")) or None, rows=[r for r in x["rows"] if "optimism" not in r[0].lower()]) for x in V2["surveys"] if any("optimism" not in r[0].lower() for r in x["rows"])], "surveys_not_used": [[a, b.replace("it is an emotion index.", "it is a blend of market measures, not a survey of stated views.").replace("Barron's feed answered 401 in round 2.", "Barron's feed refused automated access.")] for a, b in V2["surveys_not_used"]], "onair": onair, "transcripts": transcripts, "headlines": V2["headlines"]}

def selfcheck():
    assert analysts["close_date"] == "2026-12-10"
    assert all(r["unit"] in SHORT for r in recs), [r["unit"] for r in recs if r["unit"] not in SHORT]
    assert out["spx"]["close"] == V2["spx"]["close"] and out["spx"]["date"] == V2["spx"]["date"], "S&P close differs from v2"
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
    js = json.dumps(out).lower()
    for w in ("finra", "margin debt", "money fund", "draft", "preview", "event_volume_usd",):
        assert w not in js or w in json.dumps(money["hidden"]).lower(), w
    assert soy[-1]["over_pct"] == 13.8 and "same week" not in js and not re.search(r"\bround 2\b", js)
    prim = [r for r in recs if r["type"] == "primary"]
    assert sum(1 for r in prim if not r["fed"]) == 11, "Fed-silent documents"
    # recomputed counts after the review fixes
    V = [c for c in onair["calls"] if c.get("kind") == "view" and c.get("who")]
    dv = {d: sum(1 for c in V if c["dir"] == d) for d in ("up", "down", "mixed")}
    assert len(V) == 10 and dv == {"up": 6, "down": 3, "mixed": 1}, (len(V), dv)
    assert len(onair["calls"]) == sum(1 for c in V2["onair"]["clips"] if c.get("kind")) - len(NOT_CALLS)
    assert sum(x["k"] for x in onair["shows"]) == len(onair["calls"]) and sum(x["v"] for x in onair["shows"]) == len(V)
    mg, hf = (next(r for r in rows if r["measureId"] == k) for k in ("cftc_sp500_managers", "cftc_sp500_hedge"))
    assert mg["rawExpiry"] and mg["latestDate"] == "2026-12-14" and mg["latest"] == 35.7, mg
    assert (mg["cmpDate"], mg["cmpValue"], mg["percentile"], mg["direction"]) == ("2026-12-08", 43.1, 23, "cutting"), mg
    assert (hf["cmpDate"], hf["cmpValue"], hf["percentile"], hf["direction"]) == ("2026-12-08", -10.6, 96, "less short than before"), hf
    assert mg["pctN"] == 145 and len(EXPIRY["cftc_sp500_managers"]["weeks"]) == 12
    assert all(a < 0 and b > 0 for a, b in EXPIRY["cftc_sp500_managers"]["moves"]), "asset-manager expiry dip and recovery"
    assert abs(mg["valueNow"] - 43.1) < 0.01 and abs(mg["valueThen"] - 45.65) < 0.01 and abs(hf["valueNow"] + 11.1) < 0.01 and abs(hf["valueThen"] + 15.25) < 0.01
    fed_docs = [r for r in recs if r["type"] == "primary" and r["fed"]]
    assert len(fed_docs) == 21 and T["fed_rate_cuts_expected_2027"]["count_expecting_cuts"] == 0
    fo = odds["polymarket"]["markets"]["fed_rate_cuts_2027"]["options"]
    assert len(fo) == 5 and FOLD["n"] == 9 and abs(sum(x["yes_price"] for x in fo) - sum(x["yes_price"] for x in pm["markets"]["fed_rate_cuts_2027"]["options"])) < 1e-6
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
selfcheck()
if "--selfcheck" not in sys.argv:
    p = os.path.join(ROOT, "data", "wall-street-voices.json"); json.dump(out, open(p, "w"), separators=(",", ":"))
    print("wrote", p, os.path.getsize(p) // 1024, "KB")
