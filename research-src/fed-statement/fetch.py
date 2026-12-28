#!/usr/bin/env python3
"""Writes data/fed-statement.json for research/fed-statement.html.

Source (public, no key): the Federal Reserve Board's website, federalreserve.gov.

  index    FOMC meeting calendars (the current and recent years) and one "historical materials" page per older year.
           Each meeting's row links its policy statement. Only the link the Fed labels "Statement" is taken, so the
           implementation note, the longer-run goals statement and other press releases stay out.
             https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm
             https://www.federalreserve.gov/monetarypolicy/fomchistorical2015.htm   (one per year, 1994 onward)
  text     The statement page itself, one per meeting, e.g.
             https://www.federalreserve.gov/newsevents/pressreleases/monetary20260128a.htm

For each statement: release date, meeting name as the Fed lists it, whether the meeting was unscheduled, the
paragraphs of the statement, the vote paragraph (kept apart), and the federal funds rate target read from the text.
The page works out the word changes between any two statements in the browser.

A normal run reads the calendar page and downloads only statements it does not have yet (old statements do not
change). --full reads every year page and every statement again. If the calendar cannot be read, or a new statement
cannot be parsed, the last published file is kept and the reason goes to stderr. The file is written only when a
statement was added or changed.

usage: fetch.py [--selfcheck] [--full]
       FS_CACHE=<dir> keeps downloaded pages in a folder and reads them from there (for development only).
"""
import hashlib, html, json, os, re, sys, time, urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "fed-statement.json")
BASE = "https://www.federalreserve.gov"
CAL = BASE + "/monetarypolicy/fomccalendars.htm"
YEAR = BASE + "/monetarypolicy/fomchistorical%d.htm"
FIRST_YEAR = 1994          # the Fed's first statement after a meeting is dated February 4, 1994
FIRST_RATE = "1999-06-30"  # the first statement that names an exact target for the federal funds rate
# Announcements from unscheduled meetings that are not a policy statement: narrow notices that say nothing on the
# economy or the rate decision. They stay in the list but are not used as the statement to compare with, and are
# left out of the charts. A later unscheduled announcement with no rate target in it is treated the same way.
NARROW = {"2007-08-10": "a two-sentence notice that the Fed is supplying cash to markets",
          "2007-08-17": "a three-sentence note on market strains; no rate decision",
          "2008-03-11": "a joint notice with other central banks about a securities lending program",
          "2010-05-09": "a joint notice with other central banks about dollar swap lines",
          "2019-10-11": "technical steps to keep bank reserves ample, by buying Treasury bills; no rate decision"}
REREAD = 3                 # on a normal run the latest few statements are read again, in case the Fed corrected one
CACHE = os.environ.get("FS_CACHE")
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=60):
    path = CACHE and os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest()[:16] + ".htm")
    if path and os.path.exists(path): return open(path, "rb").read()
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-moods research"})
            with urllib.request.urlopen(req, timeout=timeout) as r: raw = r.read()
            if path: open(path, "wb").write(raw)
            time.sleep(0.4)                      # be gentle with the Fed's server on a full run
            return raw
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def decode(raw):
    try: return raw.decode("utf-8")
    except UnicodeDecodeError: return raw.decode("cp1252", "replace")

def clean(s):
    """HTML fragment -> plain text. Typographic characters are made plain so that a change of typeface between two
    years is not shown as a change of words: non-breaking hyphens and spaces, curly quotes."""
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(s)
    for a, b in (("‑", "-"), ("‐", "-"), ("­", ""), (" ", " "), ("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"'), ("\u0092", "'"), ("\u0096", "-"), ("\u0097", "—")):
        s = s.replace(a, b)
    s = re.sub(r"\s+", " ", s).strip()
    return re.sub(r" ([,.;:])(?= |$)", r"\1", s)

# ---------- index: which statement belongs to which meeting ----------

def index_year(text, year):
    """Historical year page -> [(url, meeting name, unscheduled)]. A panel heading reads 'March 15 (unscheduled)
    Meeting - 2020', 'January 3 Conference Call - 2001' or 'June 29-30 Meeting - 2004'."""
    heads = [(m.start(), clean(m.group(1))) for m in re.finditer(r"<h5[^>]*>(.*?)</h5>", text, re.S)]
    out = []
    for m in re.finditer(r'<a[^>]*href="([^"]+)"[^>]*>\s*Statement\s*</a>', text):
        before = [h for h in heads if h[0] < m.start()]
        if not before: continue
        name = re.sub(r"\s*-\s*%d$" % year, "", before[-1][1]).strip()
        unsched = not re.search(r"Meeting$", name) or "unscheduled" in name.lower()
        name = re.sub(r"\s*\(unscheduled\)", "", name)
        name = re.sub(r"\s+Meeting$", "", name)
        out.append((absolute(m.group(1)), name, unsched))
    return out

def index_calendar(text):
    """Calendar page -> [(url, meeting name, unscheduled)] for meetings that already have a statement."""
    out = []
    for row in re.split(r'<div class="[^"]*\brow fomc-meeting"', text)[1:]:
        m = re.search(r"<strong>\s*Statement:\s*</strong>(.*?)(?:<strong>|Implementation Note|</div>)", row, re.S)
        if not m: continue
        a = re.search(r'href="([^"]+monetary\d{8}a\.htm)"', m.group(1))
        mon = re.search(r'fomc-meeting__month[^>]*>(.*?)</div>', row, re.S); day = re.search(r'fomc-meeting__date[^>]*>(.*?)</div>', row, re.S)
        if not (a and mon and day): continue
        d = clean(day.group(1)); unsched = bool(re.search(r"unscheduled|notation", d, re.I))
        d = re.sub(r"\s*\(.*?\)|\*", "", d).strip()
        out.append((absolute(a.group(1)), clean(mon.group(1)) + " " + d, unsched))
    return out

def absolute(href):
    href = href if href.startswith("http") else BASE + href
    # the Fed moved its 2006-2010 press releases; the old address only redirects
    return re.sub(r"/newsevents/press/monetary/(\d{8}[a-z]\.htm)$", r"/newsevents/pressreleases/monetary\1", href)

def url_date(url):
    ds = re.findall(r"(?<!\d)((?:19|20)\d\d)(\d\d)(\d\d)(?!\d)", url)
    return "%s-%s-%s" % ds[-1] if ds else None

# ---------- one statement page ----------

SKIP = re.compile(r"^(For immediate release|For release at|Release Date|For media inquiries|Implementation Note issued|\d{4} Monetary policy|Last update|Home \||Share$|Statement Regarding|Frequently Asked Questions|Related (Information|Statement)|Attachment|Information on Actions Taken by Other Central Banks)", re.I)

def parse_statement(text):
    """Statement page -> dict(date, title, paras, vote). Works for the three page designs the Fed has used."""
    title = None
    i = text.find('id="article"')
    if i >= 0:
        dm = re.search(r'class="article__time">(.*?)</p>', text[i:], re.S)
        tm = re.search(r'<h3 class="title">(.*?)</h3>', text[i:], re.S); title = clean(tm.group(1)) if tm else None
        parts = text[i:].split('<div class="col-xs-12 col-sm-8 col-md-8">')
        if len(parts) < 2: raise ValueError("statement body not found")
        body = parts[1]
        end = re.search(r'<div class="col-xs-12 col-sm-4 col-md-4">|id="lastUpdate"|<h\d>\s*Related Information|<div id="relatedItems"', body)
        body = body[:end.start()] if end else body
    else:
        dm = re.search(r"Release Date:\s*(.*?)</", text, re.S | re.I)
        b = re.search(r"For immediate release", text, re.I)
        if not b: raise ValueError("no 'For immediate release' line")
        body = text[b.end():]
        end = re.search(r'<hr|<div class="footer"|<a href="[^"]*"[^>]*>\s*\d{4} Monetary policy|Last update:', body, re.I)
        body = body[:end.start()] if end else body
    if not dm: raise ValueError("no release date")
    date = to_iso(clean(dm.group(1)))
    body = re.sub(r"<!--.*?-->|<script.*?</script>|<style.*?</style>", " ", body, flags=re.S | re.I)
    body = re.sub(r"<br\s*/?>\s*(?:&nbsp;)?\s*<br\s*/?>", "\n\n", body, flags=re.I)
    body = re.sub(r"</?(p|div|li|ul|ol|tr|table|h\d|blockquote)\b[^>]*>", "\n\n", body, flags=re.I)
    # a paragraph that is only links (other central banks' announcements, a New York Fed notice, FAQs) is not statement text
    raw = [p for p in body.split("\n\n") if re.search(r"[A-Za-z]{3}", clean(re.sub(r"<a\b.*?</a>", " ", p, flags=re.S | re.I)))]
    paras = [clean(p) for p in raw]
    paras = [p for p in paras if p and not SKIP.search(p) and "KB PDF)" not in p and not re.match(r"Statements by Other Central Banks", p)]
    # the vote: the roll call, and from July 2026 the opening line "approved the following statement ... by a 9 - 3 vote:"
    vote = [p for p in paras if re.match(r"Voting (\(by notation\) )?(for|against|in favor of)\b", p) or re.search(r"approved the following statement for release by", p)]
    paras = [p for p in paras if p not in vote]
    if not paras or sum(len(p) for p in paras) < 150: raise ValueError("statement text too short")
    return {"date": date, "title": title, "paras": paras, "vote": vote}

def to_iso(s):
    m = re.search(r"(%s) (\d{1,2}), (\d{4})" % "|".join(MONTHS), s)
    if not m: raise ValueError("date not understood: " + s[:40])
    return "%s-%02d-%02d" % (m.group(3), MONTHS.index(m.group(1)) + 1, int(m.group(2)))

# ---------- the rate, read from the statement's own words ----------

FR = r"(\d+[- ]\d/\d|\d/\d|\d+(?:\.\d+)?)"

def frac(s):
    """'3-1/2' -> 3.5, '1/4' -> 0.25, '6' -> 6.0"""
    s = s.replace(" ", "-")
    whole, _, f = s.rpartition("-") if "/" in s else (s, "", "")
    v = float(whole) if whole else 0.0
    if f: n, d = f.split("/"); v += int(n) / int(d)
    return v

def rate(paras):
    """-> dict(lo, hi, text, moved) or None. lo == hi before December 2008, when the target was one number.
    moved: the change the statement itself states, in hundredths of a percentage point, or None."""
    t = " ".join(paras)
    m = re.search(r"target range for the federal funds rate(?: (?:by|of|at|to)\b[^.;]*?| )(?:at|to|of) " + FR + " to " + FR + " percent", t) \
        or re.search(r"target range for the federal funds rate[^.;]*? " + FR + " to " + FR + " percent", t) \
        or re.search(r"the current " + FR + " to " + FR + " percent target range for the federal funds rate", t) \
        or re.search(r"maintain the federal funds rate in a target range of " + FR + " to " + FR + " percent", t)
    if m: lo, hi, txt = frac(m.group(1)), frac(m.group(2)), m.group(1) + " to " + m.group(2) + " percent"
    else:
        m = re.search(r"(?:target for the federal funds rate|federal funds rate target|targeted federal funds rate|intended federal funds rate)[^.;]*? (?:to|at|of)(?: about| around)? " + FR + " percent", t)
        if not m: return None
        lo = hi = frac(m.group(1)); txt = m.group(1).replace(" ", "-") + " percent"
    if not (0 <= lo <= hi <= 20): return None
    seg = m.group(0); moved = None
    b = re.search(r"(\d+)[ -]basis[ -]points?", seg); p = re.search(r"by " + FR + " percentage point", seg)
    if b: moved = int(b.group(1))
    elif p: moved = round(frac(p.group(1)) * 100)
    if moved is not None and re.search(r"\b(lower|reduce|cut|decrease|reduction|decline)", t[max(0, m.start() - 160):m.end()]): moved = -moved
    return {"lo": lo, "hi": hi, "text": txt, "moved": moved}

def rate_quote(paras):
    """Before mid-1999 a statement gives the rate only roughly ('from about 6 percent to about 5-3/4 percent').
    -> that sentence, word for word, or None."""
    for s in re.split(r"(?<=[.:]) (?=[A-Z\"])", " ".join(paras)):
        if re.search(r"federal funds rate", s) and re.search(r"(?:about|around) " + FR + " percent", s): return s
    return None

# ---------- the vote ----------

NAME = r"[A-Z][a-z]+(?: [A-Z]\.)?(?: [A-Z][a-z]+)? (?:[A-Z][a-z]+ )?[A-Z][A-Za-z'-]+(?:, Jr\.)?"

SUFFIX = r", (?:Jr\.|Sr\.|II|III|IV)"

def vote_for(vote):
    """Names in the 'Voting for ... were' list. The list ends where the next sentence starts ('Voting against',
    'Absent and not voting', '... voted as an alternate'), not at a full stop: 'Jamie B. Stewart, Jr.' ends in one."""
    t = " ".join(vote)
    m = re.search(r"Voting (?:\(by notation\) )?(?:for|in favor of) [^:]*?(?:were|was):? (.*)$", t)
    if not m: return []
    seg = re.split(r"Voting against|Absent and not voting", m.group(1))[0]
    seg = re.sub(r"(?:^|(?<=[a-z]\. )|(?<=II\. )|(?<=IV\. ))(?:Mr\. |Ms\. |Mrs\. )?[A-Z][A-Za-z.' ]*? voted as (?:an|the) alternate.*$", "", seg)
    # the Fed's own punctuation varies (a comma where a semicolon belongs), so split on both
    seg = re.sub(r",? (Vice Chairman|Vice Chair|Chairman|Chairwoman|Chair)\b", ";", seg)
    seg = re.sub(SUFFIX, lambda x: "\x00" + x.group(0)[2:], seg)
    out = []
    for part in re.split(r"[;,]| and (?=[A-Z])", seg):
        part = re.sub(r"^\s*and\s+", "", part.strip()).strip()
        part = re.sub(r"\.$", "", part) if not re.search(r"\x00(?:Jr|Sr)\.$", part) else part
        part = part.replace("\x00", ", ")
        if re.match(r"[A-Z]", part) and 2 <= len(part.split()) <= 5: out.append(part)
    return out

def name_count(vote):
    """A second, plainer count to check vote_for against: every piece of the 'voting for' sentence between
    semicolons, commas and 'and', with nothing thrown away for its shape. If vote_for dropped a piece, the two differ."""
    t = " ".join(vote)
    m = re.search(r"Voting (?:\(by notation\) )?(?:for|in favor of) [^:]*?(?:were|was):? (.*)$", t)
    if not m: return 0
    seg = re.split(r"Voting against|Absent and not voting", m.group(1))[0]
    seg = re.sub(r"(?:^|(?<=[a-z]\. )|(?<=II\. )|(?<=IV\. ))(?:Mr\. |Ms\. |Mrs\. )?[A-Z][A-Za-z.' ]*? voted as (?:an|the) alternate.*$", "", seg)
    seg = re.sub(SUFFIX + r"|,? (?:Vice Chairman|Vice Chair|Chairman|Chairwoman|Chair)\b", "", seg)
    return len([p for p in re.split(r";|,| and ", seg) if re.search(r"[A-Za-z]{2}", p)])

def vote_against(vote, roster):
    """Names in the sentences that start 'Voting against'. roster: every name seen in any 'voting for' list."""
    t = " ".join(vote); out = []
    for m in re.finditer(r"Voting against[^:]*?(?:were|was):? (.*?)(?=Voting for|$)", t):
        # stop before "Absent and not voting was ..." and "... voted as an alternate member": those are not votes against
        seg = re.split(r"Absent and not voting|(?:(?<=[a-z]\. )|^)[A-Z][A-Za-z.' ]+? voted as (?:an|the) alternate", m.group(1))[0]
        found = [(seg.find(n), n) for n in roster if n in seg]
        found += [(x.start(), x.group(0)) for x in re.finditer(r"[A-Z][a-z]+ [A-Z]\. [A-Z][A-Za-z'-]+(?:" + SUFFIX + ")?", seg)]
        for _, n in sorted(found):
            if n not in out and not any(n != o and n in o for o in out): out.append(n)
    return out

def build_one(url, name, unsched):
    s = parse_statement(decode(get(url)))
    d = url_date(url)
    if d and abs((datetime.strptime(d, "%Y-%m-%d") - datetime.strptime(s["date"], "%Y-%m-%d")).days) > 12:   # the address of the June 28, 2007 statement says 20070618
        raise ValueError("release date %s does not fit the address %s" % (s["date"], url))
    r = rate(s["paras"])
    return {"d": s["date"], "url": url, "meeting": name, "unsched": unsched, "title": s["title"], "p": s["paras"], "vote": s["vote"],
            "rate": [r["lo"], r["hi"]] if r else None, "rate_text": r["text"] if r else None, "moved": r["moved"] if r else None,
            "rate_quote": None if r else rate_quote(s["paras"])}

def tally(vote):
    """'approved the following statement for release by a 9 - 3 vote' -> [9, 3], else None"""
    m = re.search(r"by an? (\d+) ?[-\u2013\u2014] ?(\d+) vote", " ".join(vote))
    return [int(m.group(1)), int(m.group(2))] if m else None

def finish(items):
    """Sort, add the vote names (needs the whole roster), and check the set as a whole."""
    items = sorted(items, key=lambda s: (s["d"], s["url"]))
    roster = set()
    for s in items:
        s["for"] = vote_for(s["vote"]); roster.update(s["for"])
    for s in items:
        if any(re.search(r" [A-Z]$", n) for n in s["for"]): raise ValueError("a name was cut short in the roll call for " + s["d"])
        if s["for"] and len(s["for"]) != name_count(s["vote"]): raise ValueError("roll call does not add up for %s: %d names read, %d counted" % (s["d"], len(s["for"]), name_count(s["vote"])))
    prev = None
    for s in items:
        s["against"] = vote_against(s["vote"], roster); s["tally"] = tally(s["vote"])
        # "decided today to leave its target for the federal funds rate unchanged", with no number (two statements in 1999; the number is the one from the statement before)
        s["carried"] = False
        if s["rate"] is None and prev and re.search(r"leave its target for the federal funds rate unchanged|made no change today in its target for the federal funds rate", " ".join(s["p"])):
            s["rate"] = prev; s["carried"] = True
        # an unscheduled meeting's announcement that sets no rate (a lending program, bond buying): listed, not compared by default
        s["other"] = NARROW.get(s["d"]) or bool(s["unsched"] and s["rate"] is None and s["d"] >= FIRST_RATE)
        if s["rate"]: prev = s["rate"]
    return items

def lost(prior, items):
    """Addresses of statements that are in the published file but not in this run's result."""
    now = {s["url"] for s in items}
    return sorted(u for u in prior if u not in now)

def selfcheck():
    assert lost({"a": 1, "b": 2}, [{"url": "a"}, {"url": "c"}]) == ["b"] and lost({"a": 1}, [{"url": "a"}, {"url": "c"}]) == [] and lost({}, []) == []
    assert frac("3-1/2") == 3.5 and frac("1/4") == 0.25 and frac("6") == 6.0 and frac("5-1/4") == 5.25 and frac("0") == 0.0
    r = rate(["In support of its goals, the Committee decided to maintain the target range for the federal funds rate at 3-1/2 to 3-3/4 percent."])
    assert (r["lo"], r["hi"], r["moved"], r["text"]) == (3.5, 3.75, None, "3-1/2 to 3-3/4 percent"), r
    r = rate(["the Committee decided to lower the target range for the federal funds rate by 1/4 percentage point to 3-1/2 to 3-3/4 percent."])
    assert (r["lo"], r["hi"], r["moved"]) == (3.5, 3.75, -25), r
    r = rate(["the Committee decided to raise the target range for the federal funds rate to 5-1/4 to 5-1/2 percent."]); assert (r["lo"], r["hi"]) == (5.25, 5.5)
    r = rate(["The Federal Open Market Committee decided today to raise its target for the federal funds rate by 25 basis points to 1-1/4 percent."])
    assert (r["lo"], r["hi"], r["moved"]) == (1.25, 1.25, 25), r
    r = rate(["The Federal Open Market Committee decided today to lower its target for the federal funds rate 50 basis points to 2 percent."]); assert (r["lo"], r["moved"]) == (2.0, -50), r
    r = rate(["The Federal Open Market Committee decided today to establish a target range for the federal funds rate of 0 to 1/4 percent."]); assert (r["lo"], r["hi"]) == (0.0, 0.25)
    r = rate(["The Committee decided to keep its target for the federal funds rate at 5-1/4 percent. Inflation near 2 percent."]); assert r["lo"] == 5.25 and r["moved"] is None
    assert rate(["The Committee seeks inflation at the rate of 2 percent over the longer run."]) is None
    r = rate(["decided today to keep its target for the federal funds rate unchanged at 1 3/4 percent."]); assert (r["lo"], r["text"]) == (1.75, "1-3/4 percent"), r
    r = rate(["the Committee today reaffirmed its view that the current 0 to 1/4 percent target range for the federal funds rate remains appropriate."]); assert (r["lo"], r["hi"]) == (0.0, 0.25), r
    assert vote_for(["Voting for the monetary policy action were Jerome H. Powell, Chair, John C. Williams, Vice Chair; Donald L. Kohn, Robert D. McTeer, Jr.; Anthony M. Santomero, and Gary H. Stern. Voting against the action were James Bullard."]) == ["Jerome H. Powell", "John C. Williams", "Donald L. Kohn", "Robert D. McTeer, Jr.", "Anthony M. Santomero", "Gary H. Stern"]
    v = ["Voting for the FOMC monetary policy action were Alan Greenspan, Chairman; Mark W. Olson; and Jamie B. Stewart, Jr.", "Voting against the action was Robert T. Parry. President Parry preferred a 50 basis point reduction."]
    assert vote_for(v) == ["Alan Greenspan", "Mark W. Olson", "Jamie B. Stewart, Jr."] and name_count(v) == 3, vote_for(v)       # June 25, 2003
    v = ["Voting for the action were A B. Cee, Chair; John Q. Public, III; D E. Eff, Sr.; and G H. Eye, II. Ms. Eye voted as the alternate for J K. Ell."]
    assert vote_for(v) == ["A B. Cee", "John Q. Public, III", "D E. Eff, Sr.", "G H. Eye, II"] and name_count(v) == 4, (vote_for(v), name_count(v))
    r = rate(['"Effective March 23, 2020, the Federal Open Market Committee directs the Desk to undertake open market operations as necessary to maintain the federal funds rate in a target range of 0 to 1/4 percent.']); assert (r["lo"], r["hi"]) == (0.0, 0.25)
    assert rate_quote(["Something else. Today's action will be reflected in a 25 basis point decline in the federal funds rate from about 6 percent to about 5-3/4 percent."]).startswith("Today's action") and rate_quote(["Inflation is about 2 percent."]) is None
    v = ["Voting for the monetary policy action were Jerome H. Powell, Chair; and Christopher J. Waller. Austan D. Goolsbee voted as an alternate member at this meeting."]
    assert vote_for(v) == ["Jerome H. Powell", "Christopher J. Waller"] and name_count(v) == 2, vote_for(v)
    assert tally(["The Federal Open Market Committee approved the following statement for release by a 9 \u2013 3 vote:"]) == [9, 3] and tally(["Voting for"]) is None
    assert vote_for(["Voting (by notation) for the monetary policy action were Jerome H. Powell, Chair; and Randal K. Quarles."]) == ["Jerome H. Powell", "Randal K. Quarles"]
    v = ["Voting for the FOMC monetary policy action were: Alan Greenspan, Chairman; Timothy F. Geithner, Vice Chairman; Ben S. Bernanke; Roger W. Ferguson, Jr.; and William Poole."]
    assert vote_for(v) == ["Alan Greenspan", "Timothy F. Geithner", "Ben S. Bernanke", "Roger W. Ferguson, Jr.", "William Poole"], vote_for(v)
    v = ["Voting for the monetary policy action were Jerome H. Powell, Chair; John C. Williams, Vice Chair; Neel Kashkari; and Anna Paulson. Voting against this action were Stephen I. Miran and Christopher J. Waller, who preferred to lower the target range for the federal funds rate by 1/4 percentage point at this meeting."]
    assert vote_for(v) == ["Jerome H. Powell", "John C. Williams", "Neel Kashkari", "Anna Paulson"], vote_for(v)
    assert vote_against(v, {"Christopher J. Waller", "Neel Kashkari"}) == ["Stephen I. Miran", "Christopher J. Waller"]
    assert vote_against(["Voting for the action were A B. Voting against was Neel Kashkari, who preferred no change. Mr. Kashkari said so."], {"Neel Kashkari"}) == ["Neel Kashkari"]
    assert vote_against(["Voting against this action were Michelle W. Bowman and Christopher J. Waller, who preferred to lower. Absent and not voting was Adriana D. Kugler."], set()) == ["Michelle W. Bowman", "Christopher J. Waller"]
    assert vote_against(["Voting against this action was James Bullard, who preferred 1/2 to 3/4 percent. Patrick Harker voted as an alternate member at this meeting."], {"Patrick Harker", "James Bullard"}) == ["James Bullard"]
    assert clean("3‑1/2&nbsp;to <b>3‑3/4</b>  percent ; the Committee’s") == "3-1/2 to 3-3/4 percent; the Committee's"
    assert to_iso("January 28, 2026") == "2026-01-28" and url_date(BASE + "/boarddocs/press/monetary/2004/20040630/default.htm") == "2004-06-30"
    assert absolute("/newsevents/press/monetary/20081216b.htm") == BASE + "/newsevents/pressreleases/monetary20081216b.htm"
    page = ('<div id="article"><div class="heading col-xs-12 col-sm-8 col-md-8"><p class="article__time">January 28, 2026</p><h3 class="title">Federal Reserve issues FOMC statement</h3>'
            '<p class="releaseTime">For release at 2:00 p.m. EST</p></div><div class="col-xs-12 col-sm-8 col-md-8"><p>' + "Economic activity has been expanding at a solid pace. " * 4 + '</p><p>Voting for the monetary policy action were A B. Cee; and D E. Eff.</p>'
            '<p>For media inquiries, please email x or call 202-452-2955.</p><p><a href="/newsevents/pressreleases/monetary20260128a1.htm">Implementation Note issued January 28, 2026</a></p></div><div class="col-xs-12 col-sm-4 col-md-4"></div>')
    s = parse_statement(page); assert s["date"] == "2026-01-28" and len(s["paras"]) == 1 and len(s["vote"]) == 1 and s["title"].endswith("FOMC statement"), s
    old = ('<I>Release Date: June 30, 2004</I></FONT><P><FONT SIZE="+1">For immediate release</FONT><P><TABLE><TR><TD><p>' + "The Committee decided today to raise its target. " * 4 + '<P>Voting for the FOMC monetary policy action were: A B. Cee.<br>'
           '<p><a href="../default.htm">2004 Monetary policy</a><HR NOSHADE>Home</TD></TR></TABLE>')
    s = parse_statement(old); assert s["date"] == "2004-06-30" and len(s["paras"]) == 1 and len(s["vote"]) == 1, s
    yr = ('<h5 class="panel-heading">March 2 (unscheduled) Meeting - 2020</h5><p><a href="/newsevents/pressreleases/monetary20200303a.htm">Statement</a></p>'
          '<h5 class="x">April 28-29 Meeting - 2020</h5><a href="/newsevents/pressreleases/monetary20200429a.htm">Statement</a> <a href="/newsevents/pressreleases/monetary20200827a.htm">Statement on Longer-Run Goals and Monetary Policy Strategy</a>'
          '<h5>January 3 Conference Call - 2001</h5><a href="/boarddocs/press/general/2001/20010103/">Statement</a>')
    assert index_year(yr, 2020) == [(BASE + "/newsevents/pressreleases/monetary20200303a.htm", "March 2", True), (BASE + "/newsevents/pressreleases/monetary20200429a.htm", "April 28-29", False), (BASE + "/boarddocs/press/general/2001/20010103/", "January 3 Conference Call - 2001", True)]
    cal = ('<div class="row fomc-meeting" "><div class="fomc-meeting__month col-xs-5"><strong>January</strong></div><div class="fomc-meeting__date col-xs-4">27-28</div><div><strong>Statement:</strong><br>'
           '<a href="/monetarypolicy/files/monetary20260128a1.pdf">PDF</a> | <a href="/newsevents/pressreleases/monetary20260128a.htm">HTML</a><br><a href="/newsevents/pressreleases/monetary20260128a1.htm">Implementation Note</a></div>'
           '<a href="/newsevents/pressreleases/monetary20260128b.htm">Statement on Longer-Run Goals</a></div>'
           '<div class="fomc-meeting--shaded row fomc-meeting" "><div class="fomc-meeting--shaded fomc-meeting__month col-xs-5"><strong>March</strong></div><div class="fomc-meeting__date">17-18*</div><strong>Statement:</strong><br><a href="x.pdf">PDF</a> | <a href="/newsevents/pressreleases/monetary20260318a.htm">HTML</a><br></div>'
           '<div class="row fomc-meeting"><div class="fomc-meeting__month"><strong>April</strong></div><div class="fomc-meeting__date">28-29</div></div>')
    assert index_calendar(cal) == [(BASE + "/newsevents/pressreleases/monetary20260128a.htm", "January 27-28", False), (BASE + "/newsevents/pressreleases/monetary20260318a.htm", "March 17-18", False)], index_calendar(cal)
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    full = "--full" in sys.argv
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    before = json.dumps(old.get("statements"), sort_keys=True)     # taken now: finish() rewrites the derived fields in place
    prior = {s["url"]: s for s in old.get("statements", [])}
    have = {} if full else dict(prior)
    for s in sorted(prior.values(), key=lambda s: s["d"])[-REREAD:]: have.pop(s["url"], None)
    try:
        cal = decode(get(CAL)); index = index_calendar(cal)
        if len(index) < 20: raise ValueError("only %d statements on the calendar page" % len(index))
        cal_years = sorted({int(y) for y in re.findall(r">(\d{4}) FOMC Meetings<", cal)})
        if not cal_years: raise ValueError("no years on the calendar page")
        have_years = set() if full else {s["d"][:4] for s in prior.values()}
        for y in range(FIRST_YEAR, cal_years[0]):
            if str(y) in have_years: continue          # a past year's list does not change
            index += index_year(decode(get(YEAR % y)), y)
    except Exception as e:
        log("index failed, keeping the last published statements:", repr(e)); return
    items, failed = [], 0
    listed = {u for u, _, _ in index}
    for url, name, unsched in index:
        if url in have: items.append(have[url]); continue
        try: items.append(build_one(url, name, unsched)); log("read", items[-1]["d"], url)
        except Exception as e:
            failed += 1
            if url in prior: items.append(prior[url]); log("statement could not be read again, keeping the last copy:", url, repr(e))
            else: log("statement failed, left out for now:", url, repr(e))
    items += [s for u, s in prior.items() if u not in listed and not full]      # past years not listed again on a normal run
    items = finish(items)
    gone = lost(prior, items)       # on every kind of run, --full included: a year page that comes back short must not drop statements
    if gone: log("%d published statement(s) missing from this run, e.g. %s: not writing, keeping the file" % (len(gone), gone[0])); sys.exit(1)
    if len(items) < 150: log("too few statements (%d): not writing" % len(items)); sys.exit(1)
    if old and before == json.dumps(items, sort_keys=True): log("no change"); return
    out = {"generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "as_of": items[-1]["d"],
           "source": {"name": "Board of Governors of the Federal Reserve System", "calendar": CAL, "terms": BASE + "/disclaimer.htm"}, "statements": items}
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    log("wrote", OUT, len(items), "statements,", items[0]["d"], "to", items[-1]["d"], f"{os.path.getsize(OUT) / 1024:.0f} KB", "(%d failed)" % failed if failed else "")

if __name__ == "__main__": main()
