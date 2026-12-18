"""Builds data/wall-street-voices.json, a one-time snapshot taken Dec 17 to 18, 2026 (it does not update). Python standard library only.
Inputs (read only, all in inputs/ except the market files):
  inputs/v2.json             strategist board, investor surveys, on-air clip reading, headline counts
  inputs/outlooks.json       firms' 2027 outlook documents (quotes, targets, Fed path, yields, risks, favored areas)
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
V2, OL, PO, FC, AN, TR = J(P, "v2.json"), J(P, "outlooks.json"), J(P, "positioning.json"), J(P, "forecasters.json"), J(P, "analysts.json"), J(P, "transcripts.json")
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
         "Barclays (equity strategy)": "Barclays", "Jefferies (equity strategy)": "Jefferies"}
def pick(d, *keys):
    return {k: d[k] for k in keys if d.get(k) is not None} if d else None
recs = []
for r in OL["records"]:
    recs.append({"firm": r["firm"], "unit": r["unit"], "short": SHORT.get(r["unit"], r["firm"]), "title": r["title"], "pub": r["published"], "authors": r["authors"], "link": r["link"],
                 "type": r["source_type"], "stocks": r["us_stocks"], "target": r["sp500_target_end_2027"], "eps": r["sp500_eps_2027"],
                 "epsg": r["sp500_eps_growth_2027_pct"], "gdp": r["us_gdp_2027_pct"], "rec": r["recession_odds"], "fed": r["fed"],
                 "y10": r["ten_year_yield_2027"], "infl": r["inflation"], "favors": r["favors"], "cautious": r["cautious_on"],
                 "favor_q": r["favor_quote"], "risks": r["risks"], "risk_q": r["risk_quote"], "theme": r["theme_quote"]})
T = OL["tally"]
PUB = {SHORT.get(r["unit"], r["firm"]): r["published"] for r in OL["records"]}
def no_same_week(t):   # state the two dates instead of "inside the same week"
    return t.replace(" even inside the same week.", " (BofA's outlook dated " + datetime.strptime(PUB["BofA Global Research"], "%Y-%m-%d").strftime("%b %-d") +
                     ", J.P. Morgan Wealth Management's " + datetime.strptime(PUB["J.P. Morgan Wealth Mgmt"], "%Y-%m-%d").strftime("%b %-d") + ").")
def count(field):
    c = {}
    for r in recs:
        for x in r[field]: c[x] = c.get(x, 0) + 1
    return sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))
outlooks = {"as_of": OL["as_of"], "records": recs, "risks": count("risks"), "favored": count("favors"), "cautious": count("cautious"),
            "disagree": [dict(x, detail=no_same_week(x["detail"])) for x in T["biggest_disagreements"]], "cuts": T["fed_rate_cuts_expected_2027"], "recession": T["recession"],
            "notes": OL["notes"], "sources": OL["sources"]}

# ---------- 2. what the money did ----------
M = {m["id"]: m for m in PO["measures"]}
SHOW = ["cftc_sp500_managers", "cftc_sp500_hedge", "buybacks", "insiders_net", "opt_pc_equity"]
rows = [dict(r, direction="selling less") if r["measureId"] == "insiders_net" and r["direction"] == "adding to" and r["valueNow"] < 0 else
        dict(r, direction="selling more") if r["measureId"] == "insiders_net" and r["direction"] == "cutting" and r["valueNow"] < 0 else r for r in PO["say_vs_do"]["rows"]]
rows = [dict(r, note=r["note"].replace('"adding to" here means selling less / buying more than before.', '"Selling less" means the net figure rose: less selling or more buying than before.')) if r["measureId"] == "insiders_net" else r for r in rows if not r["measureId"].startswith("ici_") and r["measureId"] != "finra_margin"]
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
money = {"rows": rows, "measures": measures, "directionRule": PO["say_vs_do"]["directionRule"],
         "hidden": [["Margin debt: money brokerage customers borrowed against their stocks (FINRA, monthly)", "FINRA's terms restrict republishing its figures, and permission was not asked, so the series is not shown."],
                    ["Total money market fund assets (ICI, weekly)", "ICI's terms restrict republishing its figures, and permission was not asked, so the figure is not shown."],
                    ["Money into or out of stock mutual funds (ICI, monthly and weekly)", "The October 2026 reading (" + format(M["ici_equity_flows_monthly"]["latest"]["value"], ",.0f") +
                     " billion dollars) and a July 2025 reading are far outside the rest of the file and are not explained by the source; they look like a data problem, so the series is not shown."],
                    ["Nasdaq-100, Russell 2000 and Dow futures positions, and the dealer and small-trader groups", "Held in the same CFTC file; left out to keep the page to the S&P 500."],
                    ["Who owns U.S. stocks (Federal Reserve Z.1)", "Only the latest quarter is held, so it cannot show a change."],
                    ["Concentration of big managers' largest holdings (SEC 13F)", "Only nine quarters held, filed about 45 days late."]],
         "notes": [n for n in PO["notes"] if not re.search(r"FINRA|ICI|margin", n)], "sources": [x for x in PO["sources"] if not re.search(r"FINRA|ICI|Investment Company", x["name"])]}

# ---------- 3. economists and forecasters ----------
S = FC["surveys"]
L = S["livingston"]; LH = L["history"]
done = [r for r in LH["rows"] if r["level_at_target"] is not None]
above = sum(1 for r in done if r["level_at_target"] > r["median_12m"]); below = sum(1 for r in done if r["level_at_target"] < r["median_12m"])
forecasters = {"livingston": {"latest": L["latest"], "rows": LH["rows"], "first": LH["first_survey"], "n": len(done), "above": above, "below": below,
                              "series_change": LH["series_change"], "actual_src": LH["actual_level_source"], "file_url": LH["file_url"], "name": L["name"]},
               "spf": {"name": S["spf"]["name"], "latest": S["spf"]["latest"], "rows": S["spf"]["history"]["rows"], "page": S["spf"]["history"]["page"], "series": S["spf"]["history"]["series"]},
               "sme": {"name": S["new_york_fed_sme"]["name"], "latest": S["new_york_fed_sme"]["latest"]},
               "sep": {"name": S["fed_sep"]["name"], "latest": S["fed_sep"]["latest"]},
               "cfo": {"name": S["cfo_survey"]["name"], "latest": S["cfo_survey"]["latest"], "rows": S["cfo_survey"]["history"]["rows"], "file_url": S["cfo_survey"]["history"]["file_url"]},
               "nabe": {"name": S["nabe"]["name"], "latest": S["nabe"]["latest"]}, "not_included": S["not_included"], "notes": FC["notes"]}

# ---------- 6. odds ----------
def lo_of(q):
    m = re.search(r"([<>]?)\$([\d,]+)", q); v = int(m.group(2).replace(",", ""))
    return v - 0.5 if m.group(1) == "<" else v + 0.5 if m.group(1) == ">" else v
pm = FC["odds"]["polymarket"]; mk = {}
for k, m in pm["markets"].items():
    opts = m["options"]
    if k == "sp500_close_end_2026": opts = sorted(opts, key=lambda x: lo_of(x["question"]))
    mk[k] = {x: m[x] for x in ["title", "link", "end", "resolution_text", "date_read"]}; mk[k]["options"] = opts
odds = {"polymarket": {"terms": pm["terms"].replace(" Volumes are in U.S. dollars of shares traded.", ""), "how": pm["how_to_read"], "markets": mk, "not_found": pm["not_found"]},
        "kalshi": FC["odds"]["kalshi"], "cme": FC["odds"]["cme_fedwatch"]}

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
BOFA_READ = "More managers are overweight stocks than underweight."
# ---------- 7-9. from v2 (on-air trimmed to the calls plus counts) ----------
C = V2["onair"]["clips"]; shows = {}
for c in C:
    k = c["ch"] + " | " + (c["show"] or "Uploads"); s_ = shows.setdefault(k, {"ch": c["ch"], "show": c["show"] or "Uploads", "n": 0, "k": 0, "v": 0})
    s_["n"] += 1; s_["k"] += 1 if c.get("kind") else 0; s_["v"] += 1 if (c.get("kind") == "view" and c.get("who")) else 0
onair = {"n": len(C), "d0": min(c["d"] for c in C), "d1": max(c["d"] for c in C), "channels": len({c["ch"] for c in C}),
         "calls": [c for c in C if c.get("kind")], "shows": list(shows.values()), "feeds": V2["onair"]["feeds"], "instructions": V2["onair"]["instructions"], "check": V2["onair"]["check"]}
transcripts = {"summary": TR["summary"], "feeds": len(TR["feeds_dropped"]), "networks": sorted({x["network"] for x in TR["feeds_dropped"]}),
               "examples": sorted({(x["network"], x["terms_source"]) for x in TR["feeds_dropped"] if x["network"] in ("CNBC", "Bloomberg")})}

out = {"snapshot": "2026-12-18", "taken": ["2026-12-17", "2026-12-18"], "model": V2["model"],
       "spx": {"date": V2["spx"]["date"], "close": V2["spx"]["close"]},   # pinned to the snapshot day; the live market file moves on
       "outlooks": outlooks, "money": money, "forecasters": forecasters, "analysts": analysts,
       "board": {"strategists": [dict(x, note=WFS_NOTE) if x["firm"] == "Wells Fargo Securities" else dict(x, twelve_month=True) if x["firm"] == "Morgan Stanley" else x for x in V2["strategists"]], "context": V2["strategist_context"], "prior": V2["prior_range"], "history": history, "hidden": hidden_history, "recon": recon},
       "odds": odds, "surveys": [dict(x, read=BOFA_READ if x["key"] == "bofa" else x["read"], terms=x.get("terms", "").replace("This draft shows", "This page shows") or None, rows=[r for r in x["rows"] if "optimism" not in r[0].lower()]) for x in V2["surveys"] if any("optimism" not in r[0].lower() for r in x["rows"])], "surveys_not_used": [[a, b.replace("it is an emotion index.", "it is a blend of market measures, not a survey of stated views.").replace("Barron's feed answered 401 in round 2.", "Barron's feed refused automated access.")] for a, b in V2["surveys_not_used"]], "onair": onair, "transcripts": transcripts, "headlines": V2["headlines"]}

def selfcheck():
    assert analysts["close_date"] == "2026-12-10"
    assert all(r["unit"] in SHORT for r in recs), [r["unit"] for r in recs if r["unit"] not in SHORT]
    assert out["spx"]["close"] == V2["spx"]["close"] and out["spx"]["date"] == V2["spx"]["date"], "S&P close differs from v2"
    assert (above, below, len(done)) == (LH["n_level_above_median"], LH["n_level_below_median"], LH["n_surveys_with_outcome"]), (above, below, len(done))
    assert dict(count("risks")) == dict(T["most_named_risks"]), "risk counts differ from the file's tally"
    for k, v in T["most_favored"]: assert dict(count("favors"))[k] == v, k
    prim = [r for r in recs if r["type"] == "primary"]; d = {}
    for r in prim: x = (r["stocks"] or {}).get("direction") or "not stated"; d[x] = d.get(x, 0) + 1
    assert d == T["us_stocks_direction"], d
    hk = [r["fed"]["hikes_in_2027"] for r in recs if r["fed"] and r["fed"].get("hikes_in_2027") is not None]
    assert len(hk) == T["fed_hikes_in_2027"]["count"] and sorted(hk)[len(hk) // 2] >= 0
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
    assert sum(1 for r in prim if not r["fed"]) == 4, "Fed-silent documents"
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
