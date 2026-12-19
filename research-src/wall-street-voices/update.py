#!/usr/bin/env python3
"""Daily refresh for research/wall-street-voices.html. Runs on the Mac mini (tools/voices_round.sh), not in GitHub Actions,
because the clip titles are read by the language model served on this machine. Python standard library only.

Each block refreshes on its own and carries its own date. A block that fails keeps its last good data, the reason goes to
stderr, and the run still succeeds. A file is written only when its content changed, so a second run writes nothing.

  onair   YouTube's public Atom feeds (youtube.com/feeds/videos.xml, one per channel and show playlist, the list in
          inputs/v2.json onair.feeds): titles and descriptions only, no watch pages, no audio. Clips published in the last
          WINDOW days are kept in inputs/onair_store.json. Each clip is read once (cached by video id) by the local model
          (llama-server, OpenAI-style API at MODEL_URL) in two steps: a first reading (RULES1, kind/dir/strength/who/firm/
          words) and, for anything it marks as a call, a strict second check (RULES2): kept only when subject is
          us_market, states_direction is true and the direction agrees. A kept call must quote words found letter for
          letter in one clause of the title; a speaker is credited only if the TITLE names them. If the model server does
          not answer, nothing is read and the previous readings stand. The readings of Nov 17 to Dec 18, 2026 (read by
          Claude and checked by hand) are imported once from inputs/v2.json and never re-read.
  money   recomputed from the site's own files, refreshed by other tools: data/who-trades.json (CFTC futures),
          data/buybacks.json (SEC), data/insiders.json (SEC Form 4), data/options-activity.json (OCC).
  odds    Polymarket's documented public Gamma API (gamma-api.polymarket.com/events?slug=...), the four markets in
          inputs/forecasters.json. Price of Yes, best bid and ask, and the time read. Closed markets are dropped.
  spx     S&P 500 close from data/market.json (the site's own file): the last finished session.
  watch   once a week, the text of each firm-outlook and strategist-target link is fetched and hashed; a changed hash adds
          a line to review_queue.json (a to-do list for a hand review; nothing from it is published).

Writes inputs/onair_store.json, inputs/live.json, inputs/watch.json and review_queue.json.
usage: update.py [--selfcheck] [--only onair,money,odds,spx,watch] [--no-model]
"""
import concurrent.futures as cf, hashlib, html, json, os, re, statistics, sys, time, urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

H = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(H, "..", ".."))
P = os.path.join(H, "inputs")
STORE, LIVE, WATCH, QUEUE = (os.path.join(P, "onair_store.json"), os.path.join(P, "live.json"), os.path.join(P, "watch.json"),
                             os.path.join(H, "review_queue.json"))
UA = "market-moods research (marketmoods.io)"
MODEL_URL = os.environ.get("VOICES_MODEL_URL", "http://127.0.0.1:8781/v1/chat/completions")
WINDOW = 30            # days of clips kept
MAX_ITEMS = 8000       # hard cap on the store
WATCH_DAYS = 7
CALL_TIMEOUT = 90      # seconds per model call
READ_MINUTES = float(os.environ.get("VOICES_READ_MINUTES", "20"))   # overall budget for model reading; the rest waits for the next run
FEEDS_OK_SHARE = 0.9   # on-air counts as refreshed only when at least this share of feeds answered
QUEUE_MAX = 200
WATCH_SKIP = ("finance.yahoo.com", "cnbc.com")   # rotating pages; checked by hand
ET_ZONE = ZoneInfo("America/New_York")
TODAY = date.fromisoformat(os.environ["VOICES_TODAY"]) if os.environ.get("VOICES_TODAY") else date.today()

def log(*a): print("update:", *a, file=sys.stderr, flush=True)
def load(p, default=None):
    try:
        with open(p) as f: return json.load(f)
    except FileNotFoundError: return default
def dumps_lines(obj):
    """JSON with each entry of a top-level dict-of-dicts on its own line, in a stable order, so daily diffs stay small."""
    J = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    out = []
    for k in sorted(obj):
        v = obj[k]
        if isinstance(v, dict) and v:
            out.append(J(k) + ":{\n" + ",\n".join(J(a) + ":" + J(b) for a, b in sorted(v.items())) + "\n}")
        else: out.append(J(k) + ":" + J(v))
    return "{\n" + ",\n".join(out) + "\n}\n"
def save(p, obj, lines=False):
    """Write only when the content changed. Returns True if written."""
    s = dumps_lines(obj) if lines else json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    try:
        with open(p) as f:
            if f.read() == s: return False
    except FileNotFoundError: pass
    with open(p + ".tmp", "w") as f: f.write(s)
    os.replace(p + ".tmp", p); return True
def get(url, timeout=30):
    r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=timeout)
    if r.status != 200: raise RuntimeError("HTTP %s" % r.status)
    return r.read()

# ---------------------------------------------------------------- on air
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "m": "http://search.yahoo.com/mrss/"}
RULES1 = """You read the title of one business-TV clip and decide whether the TITLE ITSELF states which way the U.S. stock market, or a large part of it (the S&P 500, the Dow, the Nasdaq, "stocks", "the market", tech or chip stocks as a group), is moving or will move.
Answer with JSON only.
kind:
- "view": the title gives a person's or firm's outlook on where stocks are headed (up, down, or explicitly both).
- "report": the title says what the stock market did (rose, fell, wavered).
- "none": everything else. This is the usual answer.
Use "none" when: the title is about one company, the economy, the Fed, rates, bonds, oil, gold, crypto, housing, politics or company spending and not the direction of stocks; it asks a question without answering; it names a risk, a turning point, a theme or how investors feel without saying which way stocks go; it only promises a discussion ("on the markets", "market outlook", "what to watch"). When unsure, answer "none".
dir: "up", "down" or "mixed" ("" when kind is none). "mixed" only if the title itself states both or says stocks wavered or steadied.
strength: "strong" for words like surge, soar, rally of 1,000 points, rout, plunge, sharply, historic; else "ordinary".
who: the named person whose outlook it is, exactly as the title or description names them, else "".
firm: that person's firm as the title or description gives it, else "".
words: the exact words from the title that carry the direction (copied letter for letter), else \"\""""
SCHEMA1 = {"type": "object", "properties": {"kind": {"enum": ["view", "report", "none"]}, "dir": {"enum": ["up", "down", "mixed", ""]},
           "strength": {"enum": ["ordinary", "strong", ""]}, "who": {"type": "string"}, "firm": {"type": "string"}, "words": {"type": "string"}},
           "required": ["kind", "dir", "strength", "who", "firm", "words"]}
RULES2 = """You check one business-TV clip title. Answer with JSON only. First write "reason": one or two short sentences on what the direction words refer to.
subject: what the direction words in the title are about.
- "us_market": U.S. stocks as a whole or a large group of them (stocks, the market, Wall Street stocks, the S&P 500, the Dow, the Nasdaq, tech stocks, chip stocks, AI stocks).
- "one_company": a single company's shares (for example Nvidia, Micron, Oracle), even if a group is also mentioned in passing and the direction word belongs to the company.
- "foreign": stocks of another country or region (Asia, China, India, Europe, Japan, UK).
- "other": deals, the economy, the Fed, bonds, oil, crypto, politics, how investors feel, a survey of feelings, a company's products or spending.
If a title has several parts, choose "us_market" only when one part plainly says which way U.S. or unspecified "stocks"/"the market" moved or will move.
states_direction: true only if the title's own words say stocks rose, fell, wavered, or will rise or fall. False for a question, a risk, a turning point, "pessimism", "optimism", "scare", "what to watch", or advice to look elsewhere.
dir: "up", "down" or "mixed" for that statement, "" if none."""
SCHEMA2 = {"type": "object", "properties": {"reason": {"type": "string"}, "subject": {"enum": ["us_market", "one_company", "foreign", "other"]},
           "states_direction": {"type": "boolean"}, "dir": {"enum": ["up", "down", "mixed", ""]}}, "required": ["reason", "subject", "states_direction", "dir"]}

def chat(system, user, schema, max_tokens, seed=None):
    body = {"model": "local", "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}], "temperature": 0,
            "max_tokens": max_tokens, "response_format": {"type": "json_schema", "json_schema": {"name": "r", "schema": schema}},
            "chat_template_kwargs": {"enable_thinking": False}}   # thinking + json_schema returns empty content on this server
    if seed is not None: body["seed"] = seed
    r = urllib.request.urlopen(urllib.request.Request(MODEL_URL, json.dumps(body).encode(), {"Content-Type": "application/json"}), timeout=CALL_TIMEOUT)
    return json.loads(json.load(r)["choices"][0]["message"]["content"])
def model_up():
    try: urllib.request.urlopen(MODEL_URL.replace("/chat/completions", "/models"), timeout=5).read(); return True
    except Exception as e: log("model server not reachable:", e); return False

def read_one(it):
    """Two-step strict reading of one clip. Returns ("n", None) not a call, ("x", why) set aside by a check, or ("c", call)."""
    o = chat(RULES1, "Title: %s\nChannel: %s\nDescription: %s" % (it["t"], it["ch"], (it.get("desc") or "")[:300]), SCHEMA1, 200, seed=1)
    if o["kind"] == "none": return "n", None
    r = chat(RULES2, "Title: %s" % it["t"], SCHEMA2, 400)
    if not (r["subject"] == "us_market" and r["states_direction"] and r["dir"] == o["dir"]):
        return "x", "second check: %s, states direction %s, %s" % (r["subject"], r["states_direction"], r["dir"] or "no direction")
    return "c", o
CLAUSE = re.compile(r"[:|;\u2014\u2013?!]| - ")
def in_title(name, t):
    """name appears in t as whole words, case-insensitive (so 'Lee' never matches inside 'Fleet')."""
    return bool(name) and re.search(r"(?<![\w'])" + re.escape(name) + r"(?![\w])", t, re.I) is not None
def confirm_who(who, t, desc):
    """A speaker is credited only if the TITLE names them: a two-word name, or a surname of 4+ letters. The description
    may only expand a surname found in the title into the full name. Returns the name to show, or ''."""
    parts = [p for p in re.split(r"\s+", who.strip()) if p]
    if not parts: return ""
    if len(parts) >= 2 and in_title(" ".join(parts), t): return " ".join(parts)
    sur = parts[-1]
    if len(re.sub(r"\W", "", sur)) < 4 or not in_title(sur, t): return ""
    m = re.search(r"\b([A-Z][\w.'-]+(?: [A-Z][\w.'-]+)?) " + re.escape(sur) + r"\b", desc or "")
    return m.group(0) if m and len(parts) >= 2 and m.group(0) == " ".join(parts) else sur
SUBJECT = re.compile(r"\b(?:stocks?|(?:the )?markets?|wall street|s&p(?: 500)?|dow|nasdaq|equities|(?:tech|chip|ai) stocks|bull market|bear market|rally)\b", re.I)
def expand_words(words, t):
    """A single direction word is widened to the shortest span of its own clause that also holds the subject
    (e.g. 'Fall' in 'Stocks Fall Ahead of ...' -> 'Stocks Fall'), at most 6 words; otherwise left as it is."""
    if not words or words not in t or len(words.split()) >= 2: return words
    i = t.index(words); cl = [m.end() for m in CLAUSE.finditer(t[:i])]; a = cl[-1] if cl else 0
    m = CLAUSE.search(t, i + len(words)); b = m.start() if m else len(t); clause = t[a:b]
    best = None
    for s_ in SUBJECT.finditer(clause):
        lo, hi = min(s_.start(), i - a), max(s_.end(), i - a + len(words))
        span = clause[lo:hi].strip()
        if span != words and len(span.split()) <= 6 and (best is None or len(span) < len(best)): best = span
    return best or words
def words_ok(words, t):
    """Quoted words: an exact substring of the title, at least two words, all inside one clause of it."""
    return bool(words) and words in t and len(words.split()) >= 2 and not CLAUSE.search(words)
def publishable(it, o):
    """The page's rules for a model reading: exact words from one clause, a named speaker only if the title names them."""
    t, desc = it["t"], it.get("desc") or ""
    words = expand_words((o.get("words") or "").strip(), t)
    if not words_ok(words, t): return None, "words not found in one clause of the title"
    if o["dir"] not in ("up", "down", "mixed"): return None, "no direction"
    who = confirm_who(o.get("who") or "", t, desc)
    firm = (o.get("firm") or "").strip()
    if not (len(re.sub(r"\W", "", firm)) >= 2 and in_title(firm, t)): firm = ""
    yr = re.search(r"\b20\d\d\b", t)
    view = o["kind"] == "view"
    return {"kind": o["kind"], "dir": o["dir"], "str": "strong" if o.get("strength") == "strong" else "ordinary", "who": who if view else "",
            "firm": firm if view else "", "words": words, "tf": yr.group(0) if yr else "", "by": "local"}, None

def fetch_feeds(feeds):
    seen, log_ = {}, []
    for name, url in feeds:
        try: root = ET.fromstring(get(url))
        except Exception as e: log_.append([name, str(e)[:80], 0]); log("feed", name, e); time.sleep(0.5); continue
        show = root.findtext("a:title", namespaces=NS) if "playlist_id" in url else ""
        n = 0
        for e in root.findall("a:entry", NS):
            vid = e.findtext("yt:videoId", namespaces=NS); pub = (e.findtext("a:published", namespaces=NS) or "")[:10]
            if not vid or not pub: continue
            g = e.find("m:group", NS); n += 1
            it = seen.setdefault(vid, {"id": vid, "t": e.findtext("a:title", namespaces=NS) or "", "d": pub, "ch": e.findtext("a:author/a:name", namespaces=NS) or name.split(" / ")[0],
                                       "show": "", "u": e.find("a:link", NS).get("href"), "desc": (g.findtext("m:description", namespaces=NS) or "")[:600] if g is not None else ""})
            if show and not it["show"]: it["show"] = show
        log_.append([name, "200", n]); time.sleep(0.5)
    return seen, log_

def seed_store(v2):
    """The first store: the 525 clips read Dec 17 to 18, 2026, with their hand-checked readings."""
    items, read = {}, {}
    for c in v2["onair"]["clips"]:
        vid = re.search(r"(?:v=|shorts/)([\w-]+)", c["u"]).group(1)
        items[vid] = [c["d"], c["ch"], c["show"] or "", c["t"], c["u"]]
        read[vid] = {k: c.get(k, "") for k in ("kind", "dir", "str", "who", "firm", "words", "tf")} if c.get("kind") else "n"
        if isinstance(read[vid], dict): read[vid]["by"] = "dec"
    return {"items": items, "read": read, "feeds": [], "fetched": "2026-12-17", "hand_checked_through": "2026-12-18"}

def onair(no_model=False):
    v2 = load(os.path.join(P, "v2.json")); st = load(STORE) or seed_store(v2)
    feeds = [(f[1], f[2]) for f in v2["onair"]["feeds"] if f[0] == "200"]
    seen, flog = fetch_feeds(feeds)
    if not seen: raise RuntimeError("no feed answered")
    cut = (TODAY - timedelta(days=WINDOW)).isoformat()
    for vid, it in seen.items():
        if it["d"] < cut or it["d"] > TODAY.isoformat(): continue
        if vid in st["items"]:
            if it["show"] and not st["items"][vid][2]: st["items"][vid][2] = it["show"]
        else: st["items"][vid] = [it["d"], it["ch"], it["show"], it["t"], it["u"]]
    st["items"] = dict(sorted(((k, v) for k, v in st["items"].items() if v[0] >= cut), key=lambda kv: (kv[1][0], kv[0]))[-MAX_ITEMS:])
    st["read"] = {k: v for k, v in st["read"].items() if k in st["items"]}
    todo = [k for k in st["items"] if k not in st["read"]]
    up = bool(todo) and not no_model and model_up()
    if up:
        deadline = time.time() + READ_MINUTES * 60
        def one(vid):
            if time.time() > deadline: return vid, None   # out of time: left for the next run
            d, ch, show, t, u = st["items"][vid]; it = {"t": t, "ch": ch, "desc": seen.get(vid, {}).get("desc", "")}
            try:
                code, o = read_one(it)
                if code != "c": return vid, code if code == "n" else "x"
                call, why = publishable(it, o)
                return vid, call if call else "w"
            except Exception as e: log("reading failed", vid, e); return vid, None
        t0 = time.time()
        with cf.ThreadPoolExecutor(2) as ex:
            for vid, res in ex.map(one, todo):
                if res is not None: st["read"][vid] = res
        log("read %d of %d clips in %ds" % (sum(1 for k in todo if k in st["read"]), len(todo), time.time() - t0))
    st["feeds_failed"] = sorted(f[0] for f in flog if f[1] != "200"); st["feeds_n"] = len(flog); st.pop("feeds", None); st["fetched"] = TODAY.isoformat()
    feeds_ok = len(flog) - len(st["feeds_failed"]) >= FEEDS_OK_SHARE * len(flog)
    all_read = all(k in st["read"] for k in st["items"])
    if feeds_ok and all_read: st["read_ok"] = TODAY.isoformat()   # most feeds answered and every clip in the window is read
    else: log("on-air not counted as refreshed: %d of %d feeds answered, %d clips unread" % (len(flog) - len(st["feeds_failed"]), len(flog), sum(1 for k in st["items"] if k not in st["read"])))
    new_calls = [(k, st["items"][k][3], v) for k, v in st["read"].items() if isinstance(v, dict) and v.get("by") == "local"]
    return st, new_calls

# ---------------------------------------------------------------- money (site files)
def third_friday(y, m):
    d = date(y, m, 15); return d + timedelta((4 - d.weekday()) % 7)
def pct_at_or_below(vals, v): return round(100 * sum(1 for x in vals if x <= v) / len(vals))
def money():
    D = lambda f: load(os.path.join(ROOT, "data", f))
    wt, oa, bb, ins = D("who-trades.json"), D("options-activity.json"), D("buybacks.json"), D("insiders.json")
    cols = wt["futures"]["cols"]; sp = next(m for m in wt["futures"]["markets"] if m["id"] == "sp500")["weeks"]
    CFTC_URL = "https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm"
    out = {"measures": {}, "rows": {}}
    for mid, col, grp, cov in (("cftc_sp500_managers", "managers", "Asset managers", "Large institutional investors such as mutual and pension fund managers"),
                               ("cftc_sp500_hedge", "hedge", "Leveraged funds (hedge funds)", "Hedge funds and other leveraged money managers")):
        i = cols.index(col); S = [[w[0], w[i]] for w in sp if w[i] is not None]; last = S[-1]
        then = S[-14]   # 13 weekly reports earlier
        vals = [p[1] for p in S]
        out["measures"][mid] = {"id": mid, "group": grp, "title": "S&P 500 futures: " + grp + " net position", "unit": "net long minus short, % of open interest (negative = net short)",
            "freq": "weekly (Tuesday positions)", "latest": {"date": last[0], "value": last[1]}, "threeMonthsAgo": {"date": then[0], "value": then[1]},
            "percentile": {"value": pct_at_or_below(vals, last[1]), "n": len(S), "from": S[0][0], "to": last[0], "basis": "share of weekly readings in the held history at or below the latest"},
            "min": min(vals), "max": max(vals), "series": S, "covers": cov, "sourceUrl": CFTC_URL,
            "describe": "Net position of " + cov[0].lower() + cov[1:] + " in S&P 500 futures as a share of all open contracts; weekly, from the CFTC Traders in Financial Futures report."}
        out["rows"][mid] = {"group": grp.split(" (")[0] if mid.endswith("managers") else "Hedge funds", "measure": "S&P 500 futures net position, " + grp.lower().split(" (")[0] + " (% of open interest)",
                            "measureId": mid, "unit": "% of open interest"}
    # buybacks: quarterly, previous quarter, quarter of a standard deviation of the 2015-onward history
    Q, B = bb["quarters"], bb["agg"]["buy"]; S = [[q, v] for q, v in zip(Q, B) if v is not None]; sd = statistics.pstdev([p[1] for p in S]); ch = S[-1][1] - S[-2][1]
    out["measures"]["buybacks"] = {"id": "buybacks", "group": "Companies", "title": "S&P 500 companies: money spent buying back their own shares",
        "unit": "billions of dollars per quarter, fixed set of %d companies" % bb["agg"]["set"], "freq": "quarterly", "latest": {"date": S[-1][0], "value": S[-1][1]},
        "threeMonthsAgo": {"date": S[-2][0], "value": S[-2][1]}, "percentile": {"value": pct_at_or_below([p[1] for p in S], S[-1][1]), "n": len(S), "from": S[0][0], "to": S[-1][0],
        "basis": "share of quarters since %s at or below the latest" % S[0][0]}, "min": min(p[1] for p in S), "max": max(p[1] for p in S), "series": S[-12:],
        "seriesNote": "series trimmed to the last 3 years; percentile uses all %d quarters since %s" % (len(S), S[0][0]),
        "describe": "Cash that a fixed set of S&P 500 companies paid to repurchase their own stock each calendar quarter, from SEC cash-flow filings.",
        "covers": "%d S&P 500 companies with every quarter reported" % bb["agg"]["set"], "sourceUrl": "https://www.sec.gov/search-filings/edgar-application-programming-interfaces"}
    out["rows"]["buybacks"] = {"group": "Companies themselves (buybacks)", "measure": "S&P 500 buybacks, quarterly (billions)", "measureId": "buybacks", "latest": S[-1][1], "latestDate": S[-1][0],
        "unit": "$ billions per quarter", "comparedWith": "previous quarter (%s)" % S[-2][0], "valueThen": S[-2][1], "valueNow": S[-1][1], "change": round(ch, 2),
        "direction": "about unchanged" if abs(ch) <= sd / 4 else ("adding to" if ch > 0 else "cutting"), "percentile": out["measures"]["buybacks"]["percentile"]["value"],
        "percentileBasis": out["measures"]["buybacks"]["percentile"]["basis"], "note": None}
    # insiders: monthly net (bought - sold), last full month; 3-month average against the 3 months before
    mc = ins["monthCols"]; ib, is_ = mc.index("dollarsBought"), mc.index("dollarsSold")
    months = sorted(ins["monthly"]); asof = ins["asOf"]
    full = [m for m in months if m < asof[:7] or (date.fromisoformat(asof) + timedelta(days=1)).month != int(asof[5:7])]
    part = [m for m in months if m not in full]
    net = {m: round((ins["monthly"][m][ib] - ins["monthly"][m][is_]) / 1e9, 3) for m in months}
    F = [[m, net[m]] for m in full]; sd = statistics.pstdev([p[1] for p in F])
    now3 = sum(p[1] for p in F[-3:]) / 3; then3 = sum(p[1] for p in F[-6:-3]) / 3; ch = now3 - then3
    out["measures"]["insiders_net"] = {"id": "insiders_net", "group": "Company insiders", "title": "Insider open-market buying minus selling, S&P 500 companies",
        "unit": "billions of dollars per month (negative = sold more than bought)", "freq": "monthly", "latest": {"date": F[-1][0], "value": F[-1][1]},
        "partialMonth": {"date": part[-1], "value": net[part[-1]]} if part else None, "threeMonthsAgo": {"date": F[-4][0], "value": F[-4][1]},
        "percentile": {"value": pct_at_or_below([p[1] for p in F], F[-1][1]), "n": len(F), "from": F[0][0], "to": F[-1][0], "basis": "share of full months since %s at or below the latest" % F[0][0]},
        "min": min(p[1] for p in F), "max": max(p[1] for p in F), "series": [[m, net[m]] for m in months],
        "describe": "Dollars of company stock that officers and directors of S&P 500 companies bought minus sold, from SEC Form 4 filings. Much selling is pre-scheduled under 10b5-1 plans (share shown separately).",
        "covers": "Officers, directors and 10% owners of S&P 500 companies", "sourceUrl": "https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets"}
    out["rows"]["insiders_net"] = {"group": "Company insiders", "measure": "Insider buying minus selling, 3-month average (billions per month)", "measureId": "insiders_net",
        "latest": F[-1][1], "latestDate": F[-1][0], "unit": "$ billions per month", "comparedWith": "average of the 3 months before", "valueThen": round(then3, 2), "valueNow": round(now3, 2),
        "change": round(ch, 2), "direction": "about unchanged" if abs(ch) <= sd / 4 else ("adding to" if ch > 0 else "cutting"),
        "percentile": out["measures"]["insiders_net"]["percentile"]["value"], "percentileBasis": out["measures"]["insiders_net"]["percentile"]["basis"],
        "note": "Net is negative in nearly every month because selling far exceeds buying; \"adding to\" here means selling less / buying more than before. Part of selling is scheduled 10b5-1 plans."}
    # options: equity puts per call, last full month
    cc = oa["cp"]["cols"]; rows = oa["cp"]["rows"]; ca, pu = cc.index("eqCalls"), cc.index("eqPuts"); oasof = oa["occ"]["asOf"]
    lastfull = oasof[:7] if (date.fromisoformat(oasof) + timedelta(days=1)).month != int(oasof[5:7]) else (date.fromisoformat(oasof[:8] + "01") - timedelta(days=1)).isoformat()[:7]
    S = [[r[0], round(r[pu] / r[ca], 3)] for r in rows if r[ca]]; Fo = [p for p in S if p[0] <= lastfull]; po = [p for p in S if p[0] > lastfull]
    three = Fo[-4]
    out["measures"]["opt_pc_equity"] = {"id": "opt_pc_equity", "group": "Options traders", "title": "Equity options: puts traded per call traded", "unit": "ratio (puts per call)", "freq": "monthly",
        "latest": {"date": Fo[-1][0], "value": Fo[-1][1]}, "partialMonth": {"date": po[-1][0], "value": po[-1][1], "tradingDays": rows[-1][cc.index("days")]} if po else None,
        "threeMonthsAgo": {"date": three[0], "value": three[1]}, "percentile": {"value": pct_at_or_below([p[1] for p in Fo], Fo[-1][1]), "n": len(Fo), "from": Fo[0][0], "to": Fo[-1][0],
        "basis": "share of full-month readings held (since %s) at or below the latest" % Fo[0][0]}, "min": min(p[1] for p in S), "max": max(p[1] for p in S), "series": S,
        "describe": "Puts divided by calls traded on U.S. listed single-stock and ETF options (Options Clearing Corporation), monthly. A higher number means more puts relative to calls traded; it counts contracts traded by everyone, not net positions.",
        "covers": "All OCC-cleared U.S. listed options traders", "sourceUrl": "https://www.theocc.com/market-data/market-data-reports/volume-and-open-interest/historical-volume-statistics"}
    for k in list(out["measures"]):
        out["measures"][k] = {a: b for a, b in out["measures"][k].items() if b is not None}
    out["files"] = {"who-trades": wt["futures"]["asOf"], "buybacks": bb["lastQ"], "insiders": ins["asOf"], "options-activity": oasof}
    # per row: the date of the source file it comes from and that file's normal cadence in days (the CFTC report is weekly
    # and published 3 days after its Tuesday; the other files are refreshed daily by their own tools)
    bdate = bb.get("readET") or bb["generated_at"][:10]
    out["sources"] = {"cftc_sp500_managers": {"file": "who-trades.json", "date": wt["futures"]["asOf"], "cadence": 10},
                      "cftc_sp500_hedge": {"file": "who-trades.json", "date": wt["futures"]["asOf"], "cadence": 10},
                      "buybacks": {"file": "buybacks.json", "date": bdate, "cadence": 7},
                      "insiders_net": {"file": "insiders.json", "date": ins["asOf"], "cadence": 3},
                      "opt_pc_equity": {"file": "options-activity.json", "date": oasof, "cadence": 3}}
    out["as_of"] = min(x["date"] for x in out["sources"].values())   # the block is only as fresh as its oldest source
    return out

# ---------------------------------------------------------------- odds (Polymarket Gamma API)
def odds(prev):
    FC = load(os.path.join(P, "forecasters.json")); pm = FC["odds"]["polymarket"]["markets"]; out = {}
    for k, m in pm.items():
        time.sleep(2)
        ev = json.loads(get("https://gamma-api.polymarket.com/events?slug=" + m["event_slug"]))
        if not ev: raise RuntimeError("no event " + m["event_slug"])
        ev = ev[0]; opts = []
        for q in ev["markets"]:
            if q.get("closed") or not q.get("active", True): continue
            pr = json.loads(q["outcomePrices"]) if isinstance(q.get("outcomePrices"), str) else q.get("outcomePrices")
            if not pr: continue
            yp = float(pr[0]); assert 0 <= yp <= 1, yp
            opts.append({"question": q["question"], "yes_price": round(yp, 4), "best_bid": q.get("bestBid"), "best_ask": q.get("bestAsk"), "volume_usd": round(float(q.get("volumeNum") or q.get("volume") or 0))})
        if ev.get("closed") or not opts: log("odds:", k, "closed, dropped"); continue
        old = (prev or {}).get("markets", {}).get(k)
        same = old and "price_changed" in old and [(o["question"], o["yes_price"]) for o in old["options"]] == [(o["question"], o["yes_price"]) for o in opts]
        out[k] = dict(old) if same else {"title": m["title"], "event_slug": m["event_slug"], "link": m["link"], "end": ev.get("endDate") or m["end"],
                                         "resolution_text": ev.get("description") or m["resolution_text"], "options": opts, "price_changed": TODAY.isoformat()}
        out[k].pop("date_read", None); out[k]["read"] = TODAY.isoformat()   # local dates: last price move, last successful read
    if not out: raise RuntimeError("no open market")
    return {"markets": out, "as_of": max(x["read"] for x in out.values())}

# AAII is not read by this job: its site blocks automated reading, so the AAII card is kept by hand (inputs/v2.json).

# ---------------------------------------------------------------- S&P 500 close (data/market.json)
def spx():
    m = load(os.path.join(ROOT, "data", "market.json")); x = next(i for i in m["indexes"] if i["key"] == "sp500")
    daily = [p for p in x["daily"] if p[1]]
    last = daily[-1]
    if last[0] == x.get("session_date"):   # today's session counts only once it has closed (16:00 New York)
        closed = datetime.fromtimestamp(x["last_time"], ET_ZONE) >= datetime.fromisoformat(last[0] + "T16:00").replace(tzinfo=ET_ZONE)
        if not closed: last = daily[-2]
    if last[0] > TODAY.isoformat(): raise RuntimeError("close dated in the future")
    return {"date": last[0], "close": round(last[1], 2), "as_of": last[0]}

# ---------------------------------------------------------------- watch (hand-kept outlooks and board)
WATCH_V = 2
MONTHS = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?"
def page_text(b):
    """Main text only: scripts, styles, header, nav, footer, aside and forms removed; dates and times blanked, so a
    page whose only change is a clock, a 'last updated' line or a rotating side block keeps its hash."""
    t = b.decode("utf-8", "replace")
    t = re.sub(r"(?is)<(script|style|noscript|svg|header|nav|footer|aside|form|iframe)\b[^>]*>.*?</\1>", " ", t)
    m = re.search(r"(?is)<(main|article)\b[^>]*>(.*)</\1>", t)
    if m: t = m.group(2)
    t = re.sub(r"(?s)<[^>]+>", " ", t); t = html.unescape(t)
    t = re.sub(r"\b" + MONTHS + r"\s+\d{1,2}(?:,\s*\d{4})?", "<date>", t)
    t = re.sub(r"\b\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}\b", "<date>", t)
    t = re.sub(r"\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp]\.?[Mm]\.?)?(?:\s*[A-Z]{2,4})?", "<time>", t)
    t = re.sub(r"\b\d+\s+(?:minutes?|hours?|days?)\s+ago\b", "<ago>", t, flags=re.I)
    return re.sub(r"\s+", " ", t).strip()
def watch():
    W = load(WATCH) or {"links": {}, "checked": None}
    fresh = W.get("v") != WATCH_V   # a new way of hashing: take new hashes without flagging changes
    if fresh: W = {"links": {}, "checked": None, "v": WATCH_V}
    if W["checked"] and (TODAY - date.fromisoformat(W["checked"])).days < WATCH_DAYS: return W, []
    v2, ol, oa = load(os.path.join(P, "v2.json")), load(os.path.join(P, "outlooks.json")), load(os.path.join(P, "outlooks_added.json"))
    links = {}
    for r in ol["records"] + oa["records"]:
        if r.get("link"): links.setdefault(r["link"], r["firm"])
        t = r.get("sp500_target_end_2027") or {}
        if t.get("link"): links.setdefault(t["link"], r["firm"] + " (target)")
    for s in v2["strategists"]:
        if s.get("src"): links.setdefault(s["src"], s["firm"] + " (strategist board)")
    queue = []
    for u, firm in sorted(links.items()):
        if not u.startswith("http") or any(d in u for d in WATCH_SKIP): continue
        try: hx = hashlib.sha256(page_text(get(u, timeout=25)).encode()).hexdigest()[:16]
        except Exception as e: log("watch skip", u[:80], str(e)[:60]); time.sleep(1); continue
        old = W["links"].get(u)
        if old and old != hx and not fresh: queue.append({"firm": firm, "link": u, "noticed": TODAY.isoformat()})
        W["links"][u] = hx; time.sleep(1)
    W["checked"] = TODAY.isoformat()
    return W, queue

# ---------------------------------------------------------------- main
def main():
    only = set(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else {"onair", "money", "odds", "spx", "watch"}
    live = load(LIVE) or {}; failed = []
    live.pop("aaii", None)   # no longer read automatically
    for k, fn in (("money", money), ("odds", lambda: odds(live.get("odds"))), ("spx", spx)):
        if k not in only: continue
        try:
            new = fn(); new.pop("refreshed_ok", None); new["checked"] = TODAY.isoformat(); live[k] = new   # last successful check
        except Exception as e:
            failed.append(k); log(k, "failed, keeping the last good data:", repr(e)[:200])
    if save(LIVE, live): log("wrote", LIVE)
    if "onair" in only:
        try:
            st, new_calls = onair("--no-model" in sys.argv)
            if save(STORE, st, lines=True): log("wrote", STORE, len(st["items"]), "clips,", sum(1 for v in st["read"].values()), "read")
            for vid, t, c in new_calls: log("model call:", c["kind"], c["dir"], c["who"] or "-", "|", c["words"], "|", t)
        except Exception as e: failed.append("onair"); log("onair failed, keeping the last good data:", repr(e)[:200])
    if "watch" in only:
        try:
            W, q = watch()
            save(WATCH, W)
            if q:
                Q = load(QUEUE) or []; have = {(x["link"], x["noticed"]) for x in Q}
                Q += [x for x in q if (x["link"], x["noticed"]) not in have]; save(QUEUE, Q[-QUEUE_MAX:]); log("review queue: %d new" % len(q))
        except Exception as e: failed.append("watch"); log("watch failed:", repr(e)[:200])
    log("done" + (", failed blocks: " + ",".join(failed) if failed else ", all blocks ok"))

def selfcheck():
    assert third_friday(2026, 12) == date(2026, 12, 18) and third_friday(2027, 3) == date(2027, 3, 19)
    assert pct_at_or_below([1, 2, 3, 4], 2) == 50
    it = {"t": "Stocks will rally into 2027, says Acme's Jane Roe", "desc": ""}
    c, why = publishable(it, {"kind": "view", "dir": "up", "strength": "ordinary", "who": "Jane Roe", "firm": "Acme", "words": "Stocks will rally"})
    assert c and c["who"] == "Jane Roe" and c["firm"] == "Acme" and c["tf"] == "2027", c
    c, why = publishable(it, {"kind": "view", "dir": "up", "strength": "ordinary", "who": "John Doe", "firm": "Acme", "words": "Stocks will rally"})
    assert c and c["who"] == "" and c["firm"] == "Acme", c   # a name not in the title is dropped; the firm in the title stays
    c, why = publishable(it, {"kind": "view", "dir": "up", "strength": "ordinary", "who": "Jane Roe", "firm": "", "words": "stocks surge"})
    assert c is None and "words" in why
    V = lambda who, firm, words: {"kind": "view", "dir": "up", "strength": "ordinary", "who": who, "firm": firm, "words": words}
    # no name in the title, the description lists a guest -> unattributed
    c, _ = publishable({"t": "Stocks will keep climbing in 2027", "desc": "Jane Roe, chief strategist at Acme, joins to discuss."}, V("Jane Roe", "Acme", "Stocks will keep climbing"))
    assert c and c["who"] == "" and c["firm"] == "", c
    # partial matches inside other words are rejected: 'Lee' in 'Fleeting', 'Tom' in 'Tomorrow'
    c, _ = publishable({"t": "Fleeting dip: stocks set to rally Tomorrow", "desc": "Tom Lee of Fundstrat"}, V("Tom Lee", "Fundstrat", "stocks set to rally"))
    assert c and c["who"] == "" and c["firm"] == "", c
    c, _ = publishable({"t": "Lee says stocks set to rally", "desc": "Tom Lee of Fundstrat"}, V("Tom Lee", "", "stocks set to rally"))
    assert c and c["who"] == "", c   # a 3-letter surname alone is too short to confirm
    # a correct title: full name and firm in the title
    c, _ = publishable({"t": "This is a great entry point for stocks, says Fundstrat's Tom Lee", "desc": ""}, V("Tom Lee", "Fundstrat", "great entry point for stocks"))
    assert c and c["who"] == "Tom Lee" and c["firm"] == "Fundstrat", c
    # surname in the title, the description expands it
    c, _ = publishable({"t": "Stocks have more room to run, says Yardeni", "desc": "Ed Yardeni, president of Yardeni Research"}, V("Ed Yardeni", "Yardeni Research", "Stocks have more room to run"))
    assert c and c["who"] == "Ed Yardeni" and c["firm"] == "", c
    # a firm alone in the title is kept with no person
    c, _ = publishable({"t": "Goldman sees stocks rising 10% in 2027", "desc": ""}, V("", "Goldman", "sees stocks rising"))
    assert c and c["who"] == "" and c["firm"] == "Goldman", c
    # words: one word, or words that cross a clause break, are refused
    assert publishable({"t": "Turmoil: Rally", "desc": ""}, V("", "", "Rally"))[0] is None   # one word, no subject beside it
    assert publishable({"t": "Stocks Fall Ahead of Fed Decision", "desc": ""}, V("", "", "Fall"))[0]["words"] == "Stocks Fall"
    assert expand_words("Fall", "Oil Rises: Stocks Fall") == "Stocks Fall" and expand_words("Rises", "Oil Rises: Stocks Fall") == "Rises"
    assert publishable({"t": "Rally: stocks climb", "desc": ""}, V("", "", "Rally: stocks"))[0] is None
    s = seed_store(load(os.path.join(P, "v2.json")))
    assert len(s["items"]) == 525 and sum(1 for v in s["read"].values() if isinstance(v, dict)) == 49, sum(1 for v in s["read"].values() if isinstance(v, dict))
    x = {"items": {"b": [1, "y"], "a": [2, "x"]}, "n": 3, "read": {}}; assert json.loads(dumps_lines(x)) == x and dumps_lines(x).count("\n") == 8, dumps_lines(x)
    assert page_text(b"<p>a<script>x</script> b &amp; c</p>") == "a b & c"
    assert page_text(b"<nav>menu</nav><main>Outlook <b>2027</b>, updated Dec 18, 2026 at 9:30 AM ET</main><footer>f</footer>") == "Outlook 2027 , updated <date> at <time>"
    assert page_text(b"<main>x 12/18/2026 3 hours ago</main>") == page_text(b"<main>x 12/19/2026 5 hours ago</main>")
    print("selfcheck ok")

if __name__ == "__main__":
    if "--selfcheck" in sys.argv: selfcheck()
    else: main()
