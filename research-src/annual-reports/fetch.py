#!/usr/bin/env python3
"""Writes data/annual-reports.json (a compact index) and data/annual-reports/<TICKER>.json (one file per company)
for research/annual-reports.html.

For every S&P 500 company in data/companies.json it compares "Item 1A. Risk Factors" in the company's two latest
annual reports (Form 10-K) and sorts each risk as added, dropped, rewritten or kept. No language model, no key:
plain text processing in the python standard library.

Sources (all SEC EDGAR, public, no key; the SEC asks automated readers to name themselves in the User-Agent):
  https://www.sec.gov/files/company_tickers.json                  ticker -> CIK
  https://data.sec.gov/submissions/CIK##########.json              each company's filings (form, accession, dates, main file)
  https://www.sec.gov/Archives/edgar/data/<cik>/<acc>/<file>       the 10-K's main document (HTML)

Steps per company
  1. The two latest 10-K filings in its submissions list. A 10-K/A (amendment) is used only when it is the only kind.
  2. Download the main documents (cached on disk; at most 3 SEC requests a second).
  3. Cut out Item 1A: from an "Item 1A" heading to the next "Item 1B", "Item 1C" or "Item 2" heading. The table of
     contents repeats those headings, so the longest span wins. A span that is short, or that sends the reader to an
     exhibit or another document, is listed as "could not be read" instead of guessed at.
  4. Split it into risks. Each risk starts with a one-sentence heading set in bold, italic or underline: the HTML
     styling finds them. Short styled lines with no full stop ("Risks Related to Our Business") are group titles.
     If styling finds fewer than 5 headings, a fallback takes short one-sentence paragraphs followed by a long one.
  5. Match this year's risks to last year's (see match()). Thresholds and why: research-src/annual-reports/README.md.

Incremental: a company is read again only when its newest 10-K accession number differs from the one stored in its
detail file. A run stops starting new companies after --minutes (default 45) and writes what it has, so each
scheduled run makes progress. A company that fails keeps its last published result.

usage: fetch.py [--selfcheck] [--minutes N] [--only TICKER,...]
"""
import difflib, html, json, os, re, sys, time, urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "annual-reports.json")
DETAIL = os.path.join(ROOT, "data", "annual-reports")
SEC_UA = os.environ.get("SEC_UA") or "Market Moods office@humblebusinessconsulting.com"
CACHE = os.environ.get("AR_CACHE") or os.path.expanduser("~/marketmoods-annual-reports/cache")
GAP = 0.34              # seconds between SEC requests: under 3 a second
VERSION = 9             # bump when the parsing or matching changes: every company is read again (from the cache)

# matching thresholds (README explains how they were chosen)
H_SAME = 0.80           # headings this close (difflib ratio) are the same risk
B_SAME = 0.40           # texts sharing this much vocabulary (Jaccard on word sets) are the same risk
H_PAIR, B_PAIR = 0.50, 0.30   # or both moderately close
P2_PHRASE = 0.15        # pass 2: a leftover pair sharing this share of three-word phrases is one risk reworded
P2_HEAD, P2_BODY = 0.20, 0.20  # or sharing heading words and body words
MOVED = 0.30            # a leftover new risk whose phrases appear this much in last year's whole section was moved or split
MERGED = 0.30           # a leftover old risk whose phrases appear this much in this year's whole section was merged
COARSE = 8              # fewer risk headings than this in either year: too few to compare
RANKED = 15             # at least this many in both years to appear in the "most new risks" ranking
WRAPPED = 0.30          # this share of headings glued together from separate lines: a wrapped-line filing (KKR)
REORG = 0.30            # kept share of last year's list below this: the list was reorganized; no risk-by-risk ranking
B_REWRITE = 0.50        # a matched pair whose texts keep less than this share of their word sequence was rewritten

def log(*a): print(*a, file=sys.stderr, flush=True)

_last = [0.0]
def sec_get(url, cache_name=None, max_age=None):
    """Bytes of an SEC url, cached on disk under cache_name. max_age (seconds) refetches older cache files."""
    path = os.path.join(CACHE, cache_name) if cache_name else None
    if path and os.path.exists(path) and (max_age is None or time.time() - os.path.getmtime(path) < max_age):
        with open(path, "rb") as f: return f.read()
    err = None
    for i in range(3):
        wait = GAP - (time.time() - _last[0])
        if wait > 0: time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(url, headers={"User-Agent": SEC_UA, "Accept-Encoding": "identity"})
            with urllib.request.urlopen(req, timeout=60) as r: b = r.read()
            if path:
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path + ".tmp", "wb") as f: f.write(b)
                os.replace(path + ".tmp", path)
            return b
        except Exception as e:
            err = e
            if getattr(e, "code", None) == 404: break
            time.sleep(3 + 6 * i)
    raise err

# ---------- HTML to styled blocks ----------
BLOCK = {"p", "div", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "br", "td", "body", "section", "center", "dd", "dt", "blockquote"}
STYLE_TAG = {"b": "b", "strong": "b", "i": "i", "em": "i", "u": "u", "h1": "b", "h2": "b", "h3": "b", "h4": "b", "h5": "b"}

def css_flags(st):
    """(flags, font size in pt or None, colour or None) from one inline style or css rule."""
    st = st.lower().replace(" ", "")
    f = set()
    if re.search(r"font-weight:(bold|bolder|[6-9]00)", st): f.add("b")
    if re.search(r"font-weight:(normal|[1-4]00)", st): f.add("-b")
    if "font-style:italic" in st: f.add("i")
    if "font-style:normal" in st: f.add("-i")
    if re.search(r"text-decoration(-line)?:[^;]*underline", st): f.add("u")
    m = re.search(r"font-size:([\d.]+)(pt|px)", st)
    size = round(float(m.group(1)) * (0.75 if m.group(2) == "px" else 1), 1) if m else None
    m = re.search(r"(?:^|;)color:(#[0-9a-f]{3,6}|rgb\([^)]*\)|[a-z]+)", st)
    return f, size, (m.group(1) if m else None)

class Blocks(HTMLParser):
    """Text blocks in reading order. Each chunk of text keeps whether it is bold, italic or underlined and its font
    size and colour, so a heading set apart only by size or colour (Intel's) can be found too."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.cur, self.stack, self.skip, self.css, self.in_style = [], [], [], 0, {}, False
    def flush(self):
        if self.cur and "".join(c[0] for c in self.cur).strip(): self.out.append(self.cur)
        self.cur = []
    def handle_starttag(self, tag, attrs):
        if tag == "style": self.in_style = True; return
        if tag in ("script", "head", "title", "ix:header"): self.skip += 1; return
        if tag in BLOCK: self.flush()
        if tag in ("br", "img", "hr", "meta", "link", "input", "col"): return
        a = dict(attrs)
        f, size, color = set(), None, None
        for c in (a.get("class") or "").split():
            if c in self.css:
                f2, s2, c2 = self.css[c]; f |= f2; size = s2 or size; color = c2 or color
        f2, s2, c2 = css_flags(a.get("style") or "")
        f |= f2; size = s2 or size; color = c2 or color
        if STYLE_TAG.get(tag): f.add(STYLE_TAG[tag])
        self.stack.append((tag, f, size, color))
    def handle_startendtag(self, tag, attrs):
        if tag in BLOCK: self.flush()
    def handle_endtag(self, tag):
        if tag == "style": self.in_style = False; return
        if tag in ("script", "head", "title", "ix:header"): self.skip = max(0, self.skip - 1); return
        if tag in BLOCK: self.flush()
        for k in range(len(self.stack) - 1, -1, -1):
            if self.stack[k][0] == tag: del self.stack[k:]; break
    def handle_data(self, d):
        if self.in_style:
            for m in re.finditer(r"\.([\w-]+)\s*\{([^}]*)\}", d): self.css[m.group(1)] = css_flags(m.group(2))
            return
        if self.skip: return
        on, size, color = {"b": False, "i": False, "u": False}, None, None
        for _, f, sz, co in self.stack:
            for k in "biu":
                if k in f: on[k] = True
                if "-" + k in f: on[k] = False
            size = sz or size; color = co or color
        self.cur.append((d, on["b"] or on["i"] or on["u"], size, color))

BLACK = {None, "#000", "#000000", "black", "windowtext", "#231f20", "#212529", "#333333", "#1a1a1a", "rgb(0,0,0)", "inherit"}

def blocks_of(raw):
    """[(text, share of letters styled, styled lead-in text)] for the whole document."""
    text = raw.decode("utf-8", "replace")
    low = text[:20000].lower()
    if "<html" not in low and "<body" not in low and "<p" not in low and "<div" not in low:
        # a plain-text 10-K: paragraphs split on blank lines, no styling
        return [(re.sub(r"\s+", " ", p).strip(), 0.0, "") for p in re.split(r"\n\s*\n", text) if p.strip()]
    p = Blocks(); p.feed(text); p.close(); p.flush()
    L = lambda t: len(re.sub(r"\W", "", t))
    # the body text's usual size and colour; larger or coloured text counts as styled
    sizes, colors = {}, {}
    for blk in p.out:
        for t, _, sz, co in blk:
            sizes[sz] = sizes.get(sz, 0) + L(t); colors[co] = colors.get(co, 0) + L(t)
    body_size = max(sizes, key=sizes.get) if sizes else None
    body_color = max(colors, key=colors.get) if colors else None
    def styled(c):
        return c[1] or (c[2] and body_size and c[2] >= body_size + 1) or (c[3] not in BLACK and c[3] != body_color)
    out = []
    for blk in p.out:
        txt = re.sub(r"\s+", " ", "".join(c[0] for c in blk)).strip()
        if not txt: continue
        letters = sum(L(c[0]) for c in blk) or 1
        sty = sum(L(c[0]) for c in blk if styled(c))
        pre = ""
        for c in blk:
            if styled(c) or not c[0].strip(): pre += c[0]
            else: break
        out.append((txt, sty / letters, re.sub(r"\s+", " ", pre).strip()))
    return out

# ---------- Item 1A ----------
START = re.compile(r"^\W*(part\s+i\W+)?item\s*1\W{0,3}a\b\W*(risk\s+factors)?", re.I)
START2 = re.compile(r"^\W*risk\s+factors\W*$", re.I)
END = re.compile(r"^\W*(part\s+i\W+)?item\s*(1\W{0,3}b|1\W{0,3}c|2|3)\b", re.I)
REFER = re.compile(r"can be found in|annual report to (share|stock)holders|incorporated\b.{0,40}\bby reference|incorporated\s+(herein\s+)?by\s+reference|exhibit\s+99|see\s+the\s+(information|discussion)\s+(set\s+forth\s+)?under|are\s+set\s+forth\s+in|included\s+in\s+exhibit", re.I)

def words(t): return len(t.split())

END2 = re.compile(r"^\W*(item\s*\d+[a-c]?\b.*|unresolved staff comments|properties|legal proceedings|cybersecurity|management.s discussion.*|(cautionary|special) (note|statement).*forward.looking.*|forward.looking (statements|information)|quantitative and qualitative.*|financial statements.*|glossary.*|exhibits.*|market for (the )?registrant.*|mine safety disclosures|controls and procedures|executive officers.*|form 10-k cross.reference.*|supervision and regulation|selected financial data|business|overview)\W*$", re.I)

def item1a(blocks):
    """(list of blocks in Item 1A, reason or None). The longest span from an Item 1A heading to the next item.
    Some reports (GE, Intel, McDonald's) use a cross-reference index instead of item headings: then the longest span
    from a "Risk Factors" title to the next section title is used."""
    n = len(blocks)
    def spans(starts, end):
        best, bw = None, 0
        for s in starts:
            j = s + 1
            while j < n and not end(blocks[j]): j += 1
            if j >= n: continue   # never reached the next section: a mention in running text, not the heading
            w = sum(words(t) for t, *_ in blocks[s + 1:j])
            if w > bw: best, bw = (s + 1, j), w
        return best, bw
    starts = [i for i, (t, *_) in enumerate(blocks) if len(t) <= 120 and (START.match(t) or (START2.match(t) and i and re.match(r"^\W*item\s*1\W{0,3}a\W*$", blocks[i - 1][0], re.I)))]
    best, bw = spans(starts, lambda b: len(b[0]) < 160 and END.match(b[0]))
    if bw < 400:
        # a "Risk Factors" title on its own line, or as the bold lead-in of a paragraph (GE: "RISK FACTORS. The ...")
        st2 = [i for i, (t, _, pre) in enumerate(blocks) if START2.match(t) or (START2.match(pre) and words(t) > 20)]
        b2, w2 = spans([i - 1 for i in st2], lambda b: (len(b[0]) < 160 and END.match(b[0])) or (len(b[0]) < 80 and END2.match(b[0])) or (b[2] and len(b[2]) < 80 and END2.match(b[2]) and words(b[0]) > 20))
        if w2 >= 400 and w2 < 60000: best, bw = b2, w2
    if not best: return None, "nohead"
    sec = blocks[best[0]:best[1]]
    if bw < 400:
        txt = " ".join(t for t, *_ in sec)
        if REFER.search(txt): return None, "elsewhere"
        return None, "short"
    return sec, None

# ---------- risks ----------
GROUP = re.compile(r"^\W*(risks?\s+(related|relating|associated|pertaining|regarding|concerning|specific|inherent|arising)\b|general\s+risks?|other\s+risks?|summary\s+of\b|[\w ,&’'/-]{0,70}\brisks?(\s+factors)?\W*$)", re.I)
PAGE = re.compile(r"^(\d{1,3}|page \d+|table of contents|[ivx]+|.{0,40}\|\s*\d+|part\s+[iv]+|item\s*1a\W*|.{0,60}annual report on form 10-k.{0,20}|•|●|·|-|.{0,60}\b10-k\b.{0,10})$", re.I)

def is_styled(t, sty): return sty >= 0.75 and 2 <= words(t) <= 90 and not PAGE.match(t)

# lines that introduce or close the section, not risks
INTRO = re.compile(r"^\W*(the (above|foregoing|following) (summary|risk|discussion)|(our|the company.s) (business|operations|results|financial)[\w ,]{0,40} (is|are) subject to (various|a number of|many)|you should (carefully )?(consider|read)|in addition to the other information|investing in our|an investment in our|this section|set forth below|we are subject to a variety of risks|summary of (the )?(principal |material |key )?risk|risk factors? summary|the risks (and uncertainties )?described)", re.I)
VERBISH = re.compile(r"\b(may|might|could|can|will|would|is|are|was|were|be|been|has|have|had|depend\w*|face\w*|rel(y|ies|ied)|subject|affect\w*|impact\w*|harm\w*|requir\w*|expos\w*|involv\w*|fail\w*|result\w*|incur\w*|need\w*|compet\w*|experienc\w*|generat\w*|lose|loss|declin\w*|increas\w*|reduc\w*|limit\w*|chang\w*|disrupt\w*)\b", re.I)
CONNECT = re.compile(r"(\b(and|or|of|the|to|in|on|for|with|by|a|an|our|its|that|which|as|from|including|such)|[,\-–—(])\s*$", re.I)

def is_group(t):
    return words(t) <= 14 and bool(GROUP.match(t)) and not t.rstrip().endswith(".")

def subtitle(t):
    """A short label with no verb ("Plan Design and CPA", "Competition in the technology sector"): a sub-section title."""
    return words(t) <= 8 and not t.rstrip().endswith(".") and not VERBISH.search(t)

def clean_h(t):
    return re.sub(r"\s+", " ", re.sub(r"^[\s▪•●·◦\-–—*\"“”'’]+|[\s\"“”]+$", "", t)).strip()

def runin(t, pre):
    """A bold or italic first sentence that runs straight into plain text in the same paragraph
    (Chevron: "Chevron is exposed to ... prices Chevron is primarily ...", Union Pacific: "... capacity – Significant ...")."""
    pre = pre.strip()
    if 4 <= words(pre) <= 90 and words(t) > words(pre) + 15 and not START2.match(pre) and not re.match(r"^[▪•●·◦\-–\d(]", pre) \
            and not INTRO.match(pre) and not subtitle(pre): return pre.rstrip(" –—-:")
    return None

def split_risks(sec, loose=False):
    """[{h: heading, b: body text, g: group title}] from the blocks of Item 1A."""
    seen = {}
    for b in sec: seen[b[0]] = seen.get(b[0], 0) + 1
    # a short line printed three times or more is a running page header ("THERMO FISHER SCIENTIFIC INC.")
    raw = [(b[0], b[1], b[2] if len(b) > 2 else "") for b in sec if not PAGE.match(b[0]) and not (seen[b[0]] >= 3 and words(b[0]) <= 12)]
    sec, joined = [], set()
    for b in raw:   # a styled heading broken over two lines or a page break: join the pieces
        if sec and b[1] >= 0.75 and sec[-1][1] >= 0.75 and words(sec[-1][0]) <= 90 and not re.search(r"[.?!:]$", sec[-1][0]) \
                and (re.match(r"^[a-z(]", b[0]) or CONNECT.search(sec[-1][0])):
            sec[-1] = (sec[-1][0] + " " + b[0], 1.0, sec[-1][0] + " " + b[0]); joined.add(sec[-1][0]); continue
        sec.append(b)
    n = len(sec)
    sty = [is_styled(t, s) for t, s, _ in sec]
    ends = [t.rstrip().rstrip("”\"")[-1:] in ".?!" for t, _, _ in sec]
    cands = [i for i in range(n) if sty[i] and words(sec[i][0]) >= 4]
    # in a document whose risk headings are sentences, a short styled line with no full stop is a group or sub-title
    sentences = sum(ends[i] for i in cands) >= 0.5 * len(cands) if cands else False
    def nxt_sty(i): return i + 1 < n and sty[i + 1]
    def grp_line(i):   # "Risks related to ..." is a group title only when a heading follows; with its own body it is a risk
        return is_group(sec[i][0]) and nxt_sty(i)
    def head_ok(i):
        t = sec[i][0]
        return (sty[i] and words(t) >= 4 and len(t) >= 25 and not re.match(r"^[a-z]", clean_h(t)) and not grp_line(i)
                and not INTRO.match(clean_h(t)) and (loose or not subtitle(t)) and (ends[i] or not sentences or words(t) >= 9)
                and (loose or bool(VERBISH.search(t) or re.search(r"\brisks?\b", t, re.I))) and not re.match(r"^\d+\s", t))
    heads, grp, ri = [], [False] * n, {}
    for i in range(n):
        if head_ok(i) and not (nxt_sty(i) and not ends[i] and head_ok(i + 1) and words(sec[i][0]) < 9): heads.append(i)
        elif sty[i] and (grp_line(i) or (nxt_sty(i) and words(sec[i][0]) <= 14 and not ends[i])): grp[i] = True
        elif not sty[i]:
            r = runin(sec[i][0], sec[i][2])
            if r: heads.append(i); ri[i] = r
    method = "styled"
    if len(heads) < 5 and not loose:
        # a report whose headings are all short topic labels (Pfizer: "MANAGED CARE TRENDS"): accept them
        alt, m2 = split_risks(sec, True)
        if m2 != "fallback": return alt, "topics"
    if len(heads) < 5:
        method = "fallback"; grp = [False] * n; ri = {}
        heads = [i for i, (t, s, _) in enumerate(sec[:-1]) if 6 <= words(t) <= 60 and ends[i] and len(re.findall(r"[.?!](\s|$)", t)) == 1
                 and words(sec[i + 1][0]) >= 60 and not INTRO.match(t) and not re.match(r"^[a-z]", t)]
    elif ri: method = "styled+runin" if len(ri) < len(heads) else "runin"
    risks, group, cur, hs = [], "", None, set(heads)
    for i, (t, s, _) in enumerate(sec):
        if START.match(t) or START2.match(t): continue
        if sty[i] and cur is not None and not cur["b"] and re.match(r"^[a-z]", t):
            cur["h"] += " " + t; continue     # the tail of a heading cut by a page break
        if i in hs:
            if i in ri: cur = {"h": ri[i], "b": [t[len(ri[i]):].strip()] if t.startswith(ri[i]) else [t], "g": group}
            else: cur = {"h": t, "b": [], "g": group}
            risks.append(cur)
        elif grp[i]:
            group = t; cur = None
        elif cur is not None:
            cur["b"].append(t)
    out, best = [], {}
    for r in risks:
        h, body = clean_h(r["h"]), " ".join(r["b"])
        if words(body) < 15 and words(h) < 25: continue      # a line of a summary list, or a title with nothing under it
        if INTRO.match(h) or re.match(r"^\d+\s", h) or not (loose or VERBISH.search(h) or re.search(r"\brisks?\b", h, re.I)): continue
        k = norm_h(h)
        x = {"h": h, "b": body, "g": r["g"], "j": r["h"] in joined}
        if k in best:                                         # the same heading twice (summary list + body): keep the longer
            if words(body) > words(out[best[k]]["b"]): out[best[k]] = x
            continue
        best[k] = len(out); out.append(x)
    return out, method

# ---------- matching ----------
STOP = set("a an the and or of to in on for with by from as at be is are was were been being this that these those it its our we us may could can will would might should not no any such other than which who whom their there they into upon also including include includes certain more most if".split())
def toks(t): return [w for w in re.findall(r"[a-z0-9]+", t.lower().replace("’", "'")) if w not in STOP and len(w) > 1]
def jacc(a, b): return len(a & b) / len(a | b) if a and b else 0.0
def norm_h(t): return " ".join(toks(t))

def match(new, old):
    """Pairs each new risk with at most one old risk. Returns (pairs [(i, j, hs, bs)], unmatched new, unmatched old)."""
    nh = [norm_h(r["h"]) for r in new]; oh = [norm_h(r["h"]) for r in old]
    nb = [set(toks(r["h"] + " " + r["b"])) for r in new]; ob = [set(toks(r["h"] + " " + r["b"])) for r in old]
    cand = []
    for i in range(len(new)):
        for j in range(len(old)):
            bs = jacc(nb[i], ob[j])
            if nh[i] == oh[j]: hs = 1.0
            else:
                sm = difflib.SequenceMatcher(None, nh[i], oh[j], autojunk=False)
                hs = sm.ratio() if sm.real_quick_ratio() >= H_PAIR and sm.quick_ratio() >= H_PAIR else 0.0
            if hs >= H_SAME or bs >= B_SAME or (hs >= H_PAIR and bs >= B_PAIR):
                cand.append((max(hs, bs) + 0.5 * min(hs, bs), i, j, hs, bs))
    cand.sort(reverse=True)
    ui, uj, pairs = set(), set(), []
    for _, i, j, hs, bs in cand:
        if i in ui or j in uj: continue
        ui.add(i); uj.add(j); pairs.append((i, j, round(hs, 3), round(bs, 3)))
    return pairs, [i for i in range(len(new)) if i not in ui], [j for j in range(len(old)) if j not in uj]

def trim(t, n=220):
    t = re.sub(r"\s+", " ", t).strip()
    return t if len(t) <= n else t[:n].rsplit(" ", 1)[0].rstrip(",;:") + "…"

def kept_share(a, b):
    """How much of the word sequence two texts have in common, 0 to 1 (difflib on word lists)."""
    x, y = re.findall(r"\w+", a.lower()), re.findall(r"\w+", b.lower())
    return difflib.SequenceMatcher(None, x, y, autojunk=False).ratio() if x and y else 0.0

def grams(t):
    """The set of three-word phrases in a text: shared phrases show text carried over even when reordered."""
    w = re.findall(r"[a-z0-9]+", t.lower())
    return {" ".join(w[i:i + 3]) for i in range(len(w) - 2)}

def contained(a, b):
    """Share of a's three-word phrases that also appear in b (0 to 1)."""
    return len(a & b) / len(a) if a else 0.0

def compare(new, old):
    """Sorts risks into added, dropped, rewritten, kept, plus counts of moved and merged text (see README).
    Pass 1: close heading or close vocabulary (match()). Pass 2: each leftover new risk with the best leftover old risk
    when they share topic words or phrases (a reworded heading over the same subject). Pass 3: a leftover new risk whose
    phrases mostly already appeared somewhere in last year's section is moved or split text, not a new risk; a leftover
    old risk whose phrases mostly survive somewhere this year was merged, not dropped."""
    pairs, add, drop = match(new, old)
    T = lambda r: r["h"] + " " + r["b"]
    gn = [grams(T(r)) for r in new]; go = [grams(T(r)) for r in old]
    vn = [set(toks(T(r))) for r in new]; vo = [set(toks(T(r))) for r in old]
    hn = [set(toks(r["h"])) for r in new]; ho = [set(toks(r["h"])) for r in old]
    cand = []
    for i in add:
        for j in drop:
            sc = max(contained(gn[i], go[j]), contained(go[j], gn[i]))
            hj, bj = jacc(hn[i], ho[j]), jacc(vn[i], vo[j])
            if sc >= P2_PHRASE or (hj >= P2_HEAD and bj >= P2_BODY):
                cand.append((sc + hj + bj, i, j))
    cand.sort(reverse=True)
    ui, uj, second = set(), set(), []
    for _, i, j in cand:
        if i in ui or j in uj: continue
        ui.add(i); uj.add(j); second.append((i, j))
    add = [i for i in add if i not in ui]; drop = [j for j in drop if j not in uj]
    allo = set().union(*go) if go else set(); alln = set().union(*gn) if gn else set()
    moved = [i for i in add if contained(gn[i], allo) >= MOVED]
    merged = [j for j in drop if contained(go[j], alln) >= MERGED]
    add = [i for i in add if i not in moved]; drop = [j for j in drop if j not in merged]
    rew = [(i, j) for i, j, hs, bs in pairs if kept_share(T(new[i]), T(old[j])) < B_REWRITE] + second
    kept = len(pairs) - (len(rew) - len(second))
    return {"added": [new[i]["h"] for i in add], "dropped": [old[j]["h"] for j in drop],
            "rewritten": [new[i]["h"] for i, j in rew] + [new[i]["h"] for i in moved], "kept": kept,
            "merged": len(merged), "moved": len(moved)}

# ---------- strict "new" test ----------
# Words that say nothing about what a risk is about ("could adversely affect our business and results of operations").
RISKY = set(("adversely adverse affect affected affects affecting impact impacted impacts result results resulting operations operating "
             "operate financial condition conditions business businesses risk risks could subject ability significant significantly "
             "materially material negatively negative harm harmed harming harms related relating relate future failure fail fails failed "
             "change changes cash flows flow company companies reputation reputational cause causes caused effect effects certain "
             "various number additional continue continued potential potentially increase increased increasing increases "
             "substantial substantially successfully successful able unable new well whether being uncertainties uncertain "
             "subjects exposes expose exposed involve involves inc corporation corp co holdings group plc ltd limited").split())

def stems(t, name=()):
    """Content words of a text cut to 6 letters (tariff/tariffs, regulation/regulatory), without stop words, the
    company's own name or the boilerplate in RISKY."""
    return {w[:6] for w in toks(t) if w not in RISKY and w not in name and not w.isdigit() and len(w) > 2 or w == "ai"}

def name_words(n):
    """The words of a company name ("Eaton Corporation plc" -> eaton), so "Eaton serves" and "we serve" compare equal."""
    n = re.sub(r"\(.*?\)", " ", n)
    w = [x for x in toks(n) if x not in ("inc", "corp", "corporation", "co", "company", "plc", "ltd", "holdings", "group", "the")]
    return ({x for x in toks(n)} | {"".join(w)}) - {"inc", "corp", "corporation", "co", "company", "plc", "ltd", "holdings", "group", "the"}

FILLER = set("we there assurance guarantee extent event events way any all".split())

def opening(t, name=()):
    """The first five words with the company's name and we/us/our made the same ("Operating globally subjects Eaton
    to" = "Operating globally subjects us to"); None when they are mostly filler ("We may not be able")."""
    w = ["we" if x in name or x in ("us", "our", "its", "it", "company", "the") else x for x in re.findall(r"[a-z0-9]+", t.lower().replace("’", "'"))[:5]]
    return " ".join(w) if len(w) == 5 and sum(x not in STOP and x not in RISKY and x not in FILLER and len(x) > 2 for x in w) >= 1 else None

def newness(r, old, name=()):
    """Three measures of whether new risk r is about a topic last year's list did not have (all 0 to 1):
    hs: the largest share of its heading's content words (weighted by rarity in last year's section) found in one
        last-year heading together with the first 60 words of that risk's text (a reworded or renamed heading);
    bc: the largest share of its text's repeated content words found in one last-year risk (a risk split out of a
        larger one);
    nv: the share of its heading's content words found nowhere in last year's section (a topic that is truly new)."""
    import math
    N = len(old)
    ob = [stems(o["b"], name) | stems(o["h"], name) for o in old]
    df = {}
    for s in ob:
        for w in s: df[w] = df.get(w, 0) + 1
    W = lambda w: math.log((N + 1) / (df.get(w, 0) + 0.5))
    H = stems(r["h"], name)
    if not H: return 1.0, 1.0, 0.0
    tot = sum(W(w) for w in H)
    heads = [stems(o["h"], name) | stems(" ".join(o["b"].split()[:60]), name) for o in old]
    hs = max((sum(W(w) for w in H & h) / tot for h in heads), default=0.0)
    lead = opening(r["h"], name)
    if lead and any(opening(x, name) == lead for o in old for x in [o["h"]] + re.split(r"(?<=[.;:])\s+", o["b"])): hs = 1.0
    cnt = {}
    for w in toks(r["b"]):
        if w not in RISKY and w not in name and len(w) > 2: cnt[w[:6]] = cnt.get(w[:6], 0) + 1
    B = {w for w, c in cnt.items() if c >= 2} | H
    btot = sum(W(w) for w in B) or 1
    bc = max((sum(W(w) for w in B & s) / btot for s in ob), default=0.0)
    allo = set().union(*ob) if ob else set()
    nv = sum(W(w) for w in H - allo) / tot
    return round(hs, 3), round(bc, 3), round(nv, 3)

CUT_END = re.compile(r"(\b(and|or|of|the|a|an|to|in|for|with|by|its|our|which|that|at|as|from|on)|[-–—,(;“\"])\s*$", re.I)
ACRO = {"ai": "AI", "u.s.": "U.S.", "u.s": "U.S.", "covid-19": "COVID-19", "esg": "ESG", "sec": "SEC", "fda": "FDA", "eu": "EU", "uk": "UK", "it": "IT"}

def quote_ok(h):
    """False for a heading that is a fragment: it starts in lower case or mid-sentence, or ends on a word that needs
    more after it ("and", "of", a hyphen), or has an unclosed quote. The page never shows those in quotes."""
    if not h or re.match(r"^[^A-Z“\"‘']", h) or CUT_END.search(h.rstrip(".")) or h.count("“") != h.count("”"): return False
    if re.match(r"^(see also|see\b)", h, re.I): return False
    return True

def tidy(h):
    """ALL-CAPS headings in sentence case (acronyms kept)."""
    if sum(c.isupper() for c in h) > 0.6 * sum(c.isalpha() for c in h):
        w = h.lower().split()
        w = [ACRO.get(x.strip(",.;:"), x) if x.strip(",.;:") in ACRO and x.strip(",.;:") != "it" else x for x in w]
        h = " ".join(w); h = h[:1].upper() + h[1:]
    return h

# Held-out check (README, "New risks"): 10 companies whose listed headings were labeled by reading both filings
# before the strict test was run on them. Of the headings the test kept as new, this many were truly new.
CHECKED = {"companies": ["RKT", "CEG", "APA", "DASH", "ARE", "MLM", "SOLV", "BE", "DECK", "ATO"], "kept": 17, "right": 15, "truly_new": 24}

NEW_HS = 0.45   # heading: at most this weighted share of its content words in one last-year heading and its opening
NEW_BC = 0.45   # text: at most this weighted share of its repeated content words inside one last-year risk

def strict_new(new, old, added, name=()):
    """Of the risks compare() listed as added, the ones that pass the strict test (see README, "New risks"):
    the heading is not a reworded last-year heading, the text is not a piece split out of one last-year risk, and
    no last-year heading already named the same theme (AI, tariffs ...)."""
    out = []
    by = {r["h"]: r for r in new}
    th = [(term_rx(terms)) for _, _, terms in THEMES]
    for h in added:
        hs, bc, nv = newness(by[h], old, name)
        if hs >= NEW_HS or bc >= NEW_BC: continue
        if any(R.search(h) and any(R.search(o["h"]) for o in old) for R in th): continue
        out.append(h)
    return out

# ---------- SEC lists ----------
def ciks():
    d = json.loads(sec_get("https://www.sec.gov/files/company_tickers.json", "company_tickers.json", max_age=86400))
    return {v["ticker"].upper().replace(".", "-"): v["cik_str"] for v in d.values()}

# Companies that moved to a new holding company with a new SEC number: the earlier reports are under the old one.
PREDECESSOR = {"XOM": 34088}   # Exxon Mobil Corp, before the 2026 holding-company reorganization

def tenks(cik, ticker=None):
    rows = filings(cik)
    if ticker in PREDECESSOR and sum(x["form"] != "10-K/A" for x in rows) < 2: rows += filings(PREDECESSOR[ticker])
    full = [x for x in rows if x["form"] != "10-K/A"]
    use = full if full else rows
    use.sort(key=lambda x: (x["filed"], x["acc"]), reverse=True)
    return use[:2]

def filings(cik):
    d = json.loads(sec_get("https://data.sec.gov/submissions/CIK%010d.json" % cik, "sub/CIK%010d.json" % cik, max_age=6 * 3600))
    def pick(r):
        return [{"cik": cik, "form": r["form"][i], "acc": r["accessionNumber"][i], "period": r["reportDate"][i], "filed": r["filingDate"][i], "doc": r["primaryDocument"][i]}
                for i in range(len(r["form"])) if r["form"][i] in ("10-K", "10-K405", "10-KT", "10-K/A")]
    rows = pick(d["filings"]["recent"])
    for extra in d["filings"].get("files", []):   # very busy filers: older filings are in extra pages
        if sum(x["form"] != "10-K/A" for x in rows) >= 2: break
        rows += pick(json.loads(sec_get("https://data.sec.gov/submissions/" + extra["name"], "sub/" + extra["name"], max_age=30 * 86400)))
    return rows

def doc_url(cik, f): return "https://www.sec.gov/Archives/edgar/data/%d/%s/%s" % (cik, f["acc"].replace("-", ""), f["doc"])
def index_url(cik, f): return "https://www.sec.gov/Archives/edgar/data/%d/%s/%s-index.htm" % (cik, f["acc"].replace("-", ""), f["acc"])

def read_report(cik, f):
    raw = sec_get(doc_url(cik, f), "doc/%s_%s" % (f["acc"], re.sub(r"[^\w.-]", "_", f["doc"])))
    sec, why = item1a(blocks_of(raw))
    if why: return None, why, 0
    risks, method = split_risks(sec)
    w = sum(words(t) for t, *_ in sec)
    if len(risks) < 3 or w > 2500 * len(risks): return None, "split", w   # a few "risks" of thousands of words: not the real headings
    return {"risks": risks, "method": method}, None, w

def do_company(c, cik, prev):
    fs = tenks(cik, c["s"])
    base = {"s": c["s"], "n": c["n"], "sec": c.get("sec"), "cik": cik}
    if len(fs) < 2: return dict(base, fail="It has filed fewer than two annual reports under its current SEC registration, usually because it is newly listed or newly separated from another company", accs=[f["acc"] for f in fs], kind="new")
    accs = [fs[0]["acc"], fs[1]["acc"]]
    if prev and prev.get("accs") == accs and prev.get("v") == VERSION: return None   # nothing new
    meta = [{"acc": f["acc"], "form": f["form"], "period": f["period"], "filed": f["filed"], "url": index_url(f["cik"], f), "doc": doc_url(f["cik"], f)} for f in fs]
    base.update(accs=accs, v=VERSION, new=meta[0], old=meta[1])
    a, why_a, wa = read_report(fs[0]["cik"], fs[0])
    b, why_b, wb = read_report(fs[1]["cik"], fs[1])
    if why_a or why_b:
        why = why_a or why_b
        return dict(base, fail=FAIL[why] + (" (latest report)" if why_a else " (previous report)"), kind="elsewhere" if why == "elsewhere" else "reader")
    cmp = compare(a["risks"], b["risks"])
    found = len(cmp["added"])
    cmp["added"] = strict_new(a["risks"], b["risks"], cmp["added"], name_words(c["n"]))
    heads = [r["h"] for r in a["risks"] + b["risks"]]
    frag = sum(not quote_ok(h) for h in heads)
    joined = max(sum(r.get("j", False) for r in x["risks"]) / len(x["risks"]) for x in (a, b))
    for k in ("added", "dropped", "rewritten"): cmp[k] = [tidy(h) for h in cmp[k] if quote_ok(h)]
    base.update(words=[wa, wb], n_risks=[len(a["risks"]), len(b["risks"])], method=a["method"] if a["method"] == b["method"] else "mixed",
                found=found, frag=frag, joined=round(joined, 2), **cmp)
    n = min(len(a["risks"]), len(b["risks"]))
    # almost nothing carried over unchanged: the company rewrote and regrouped its whole list
    if len(b["risks"]) >= 8 and cmp["kept"] < REORG * len(b["risks"]):
        base["flag"] = "It rewrote and regrouped almost its whole list, so the program cannot tell new risks from old ones reworded"
    elif joined >= WRAPPED or frag >= max(4, 0.1 * len(heads)):
        base["flag"] = "Its headings are broken across lines in the filing, so the program cannot read them reliably"
    elif n < COARSE:
        base["coarse"] = True   # a handful of long headings ("Business and operating risks"): too few to compare
    return base

FAIL = {"nohead": "Our reader could not find where the risk section starts",
        "elsewhere": "The company puts its risk factors in another document, usually its annual report to shareholders, which this page does not read",
        "short": "The risk section is too short to read",
        "split": "Our reader could not tell the risk headings apart from the text"}

# ---------- themes ----------
THEMES = [  # (id, label, terms). Whole words, case ignored; a term ending in * is a stem ("tariff*" = tariff, tariffs).
    # Chosen by reading `words` in the output (words found in many companies' new headings).
    ("ai", "Artificial intelligence", ["artificial intelligence", "AI", "generative", "machine learning"]),
    ("tariff", "Tariffs and trade", ["tariff*", "trade policy", "trade policies", "trade restriction*", "trade war*", "export control*"]),
    ("cyber", "Cyber attacks and data", ["cyber*", "security breach*", "data breach*", "data privacy", "data protection", "ransomware"]),
    ("climate", "Climate and weather", ["climate", "weather", "greenhouse", "sustainability", "ESG"]),
    ("geo", "Wars and world politics", ["geopolitic*", "war", "wars", "armed conflict*", "Ukraine", "Russia", "Israel", "Middle East", "terroris*"]),
    ("gov", "Government policy and spending", ["government shutdown*", "government spending", "government funding", "federal budget", "executive order*"]),
    ("rates", "Interest rates and inflation", ["interest rate*", "inflation*", "recession*", "macroeconomic"]),
    ("tax", "Taxes", ["tax", "taxes", "taxation", "tax law*"]),
    ("supply", "Supply chains", ["supply chain*", "supplier*", "shortage*", "raw material*"]),
    ("people", "Hiring and keeping staff", ["talent", "key personnel", "employees", "workforce", "labor"]),
    ("pandemic", "Pandemics", ["COVID", "COVID-19", "pandemic*", "epidemic*", "outbreak*"]),
    ("energy", "Energy and data centers", ["power supply", "electricity", "energy cost*", "energy price*", "data center*"]),
]

def term_rx(terms):
    return re.compile("|".join(r"\b" + re.escape(t.rstrip("*")) + (r"\w*" if t.endswith("*") else r"\b") for t in terms), re.I)

def themes(rows):
    out = []
    for tid, label, terms in THEMES:
        R = term_rx(terms)
        # each company once, with its first matching heading (trimmed) so the page can list them without more files
        add = [[r["s"], trim(next(x for x in r["added"] if R.search(x)), 160)] for r in rows if any(R.search(x) for x in r["added"])]
        out.append({"id": tid, "label": label, "terms": terms, "added": add})
    out.sort(key=lambda t: -len(t["added"]))
    return out

BOILER = set("adversely adverse affect affected affecting impact impacted results result operations operating financial condition business businesses risks risk have has subject ability significant materially material negatively harm could related future failure changes".split())

def top_words(rows, n=25):
    """The words most often found in added headings but not in the same company's dropped or kept headings, by company count."""
    cnt = {}
    for r in rows:
        before = set(toks(" ".join(r["dropped"] + r["rewritten"])))
        seen = set()
        for x in r["added"]:
            for w in set(toks(x)):
                if len(w) > 3 and w not in before and w not in BOILER and not w.isdigit(): seen.add(w)
        for w in seen: cnt[w] = cnt.get(w, 0) + 1
    return sorted(cnt.items(), key=lambda kv: (-kv[1], kv[0]))[:n]

# ---------- main ----------
def summary_row(d):
    r = {"s": d["s"], "n": short_name(d["n"]), "sec": d.get("sec")}
    if d.get("fail"):
        r["fail"] = d["fail"]; r["kind"] = d.get("kind", "reader")
        if d.get("new"): r["url"] = d["new"]["url"]
        return r
    r.update(p=[d["new"]["period"], d["old"]["period"]], f=d["new"]["filed"], url=d["new"]["url"], w=d["words"], k=d["n_risks"],
             a=len(d["added"]))
    if d.get("flag"): r["flag"] = d["flag"]; del r["a"]
    elif d.get("coarse"): r["coarse"] = 1; del r["a"]
    elif min(d["n_risks"]) >= RANKED: r["rk"] = 1
    return r

def short_name(n):
    """"Mosaic Company (The)" -> "Mosaic"; "Alphabet Inc. (Class A)" -> "Alphabet Inc." """
    if "(The)" in n: n = re.sub(r"\s+(Company|Corporation)$", "", n.replace("(The)", "").strip())
    return re.sub(r"\s*\((Class [A-Z]|The)\)", "", n).strip()

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    minutes = float(sys.argv[sys.argv.index("--minutes") + 1]) if "--minutes" in sys.argv else 45
    only = set(sys.argv[sys.argv.index("--only") + 1].upper().split(",")) if "--only" in sys.argv else None
    t0 = time.time()
    os.makedirs(CACHE, exist_ok=True); os.makedirs(DETAIL, exist_ok=True)
    comps = json.load(open(os.path.join(ROOT, "data", "companies.json")))["companies"]
    try: old = json.load(open(OUT))
    except Exception: old = {}
    try: cik = ciks()
    except Exception as e:
        log("company_tickers.json failed, nothing done:", repr(e)); return
    seen_cik, changed, done, failed_net = {}, 0, 0, 0
    for c in comps:
        if only and c["s"] not in only: continue
        k = cik.get(c["s"])
        if not k: log("no CIK for", c["s"]); continue
        if k in seen_cik: continue   # a second share class (GOOG, FOX, NWS, BRK-B...) shares the first one's report
        seen_cik[k] = c["s"]
        if time.time() - t0 > minutes * 60: log("time is up: the rest waits for the next run"); break
        path = os.path.join(DETAIL, c["s"] + ".json")
        prev = None
        try: prev = json.load(open(path))
        except Exception: pass
        try: d = do_company(c, k, prev)
        except Exception as e:
            failed_net += 1; log(c["s"], "failed, keeping the last result:", repr(e))
            if failed_net > 40: log("too many failures: stopping"); break
            continue
        done += 1
        if d is None: continue
        if prev and json.dumps(prev, sort_keys=True) == json.dumps(d, sort_keys=True): continue
        with open(path, "w") as f: json.dump(d, f, separators=(",", ":"))
        changed += 1
        log(c["s"], d.get("fail") or "added %d dropped %d rewritten %d kept %d (%s)" % (len(d["added"]), len(d["dropped"]), len(d["rewritten"]), d["kept"], d["method"]))
    # rebuild the index from every detail file of a company still in the list
    names = {c["s"] for c in comps}
    details = []
    for fn in sorted(os.listdir(DETAIL)):
        if fn.endswith(".json") and fn[:-5] in names:
            try: details.append(json.load(open(os.path.join(DETAIL, fn))))
            except Exception as e: log("bad detail file", fn, e)
    ok = [d for d in details if not d.get("fail")]
    if not ok: log("no company could be read: not writing"); sys.exit(1)
    order = {c["s"]: i for i, c in enumerate(comps)}
    rows = sorted((summary_row(d) for d in details), key=lambda r: order.get(r["s"], 9999))
    total = len({cik.get(c["s"]) for c in comps if cik.get(c["s"])})
    cmp_ok = [d for d in ok if not d.get("flag") and not d.get("coarse")]
    out = {"companies": rows, "themes": themes(cmp_ok), "words": top_words(cmp_ok), "checked": CHECKED,
           "cover": {"listed": total, "read": len(ok), "compared": len(cmp_ok), "coarse": sum(1 for d in ok if d.get("coarse")),
                     "flagged": sum(1 for d in ok if d.get("flag")), "failed": len(details) - len(ok), "waiting": max(0, total - len(details))},
           "thresholds": {"h_same": H_SAME, "b_same": B_SAME, "h_pair": H_PAIR, "b_pair": B_PAIR, "b_rewrite": B_REWRITE,
                          "p2_phrase": P2_PHRASE, "p2_head": P2_HEAD, "p2_body": P2_BODY, "moved": MOVED, "merged": MERGED, "reorg": REORG,
                          "new_hs": NEW_HS, "new_bc": NEW_BC, "coarse": COARSE, "ranked": RANKED, "wrapped": WRAPPED}}
    if old and json.dumps({k: old.get(k) for k in out}, sort_keys=True) == json.dumps(out, sort_keys=True): log("no change"); return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, "read", len(ok), "failed", len(details) - len(ok), "of", total, "changed", changed, "in %.0f s" % (time.time() - t0))

def selfcheck():
    doc = (b"<html><body><p>Table of Contents</p><p>Item 1A. Risk Factors 12</p><p>Item 1B. Unresolved 20</p>"
           b"<p style='font-weight:bold'>Item 1A. Risk Factors</p><p><b>Risks Related to Our Business</b></p>"
           + b"".join(b"<p><span style='font-weight:700'>%s could hurt our results.</span></p><p>" % w + b" ".join(b"%s%d" % (w.split()[0].lower(), k) for k in range(80)) + b"</p>" for w in (b"Weather", b"Competition", b"Lawsuits", b"Currency moves", b"Key suppliers", b"Labor strikes"))
           + b"<p><b>Item 1B. Unresolved Staff Comments</b></p><p>None.</p></body></html>")
    sec, why = item1a(blocks_of(doc))
    assert why is None and sec, why
    risks, method = split_risks(sec)
    assert method == "styled" and len(risks) == 6, (method, len(risks))
    assert risks[0]["g"] == "Risks Related to Our Business" and risks[0]["h"].startswith("Weather"), risks[0]
    new = [dict(r) for r in risks[:5]] + [{"h": "Artificial intelligence may disrupt our business model.", "b": "brand new text " * 20, "g": ""}]
    new[1] = {"h": risks[1]["h"], "b": "completely different words now describe this risk in fresh language " * 3, "g": ""}
    c = compare(new, risks)
    assert c["added"] == ["Artificial intelligence may disrupt our business model."], c
    assert c["dropped"] == [risks[5]["h"]] and c["rewritten"] == [risks[1]["h"]] and c["kept"] == 4, c
    assert c["kept"] + len(c["rewritten"]) + len(c["added"]) == len(new)
    assert c["kept"] + len(c["rewritten"]) - c["moved"] + len(c["dropped"]) + c["merged"] == len(risks)
    assert abs(jacc({"a", "b"}, {"b", "c"}) - 1 / 3) < 1e-9 and jacc(set(), {"a"}) == 0
    short, why = item1a(blocks_of(b"<p>Item 1A. Risk Factors</p><p>The information under Risk Factors in Exhibit 99.1 is incorporated herein by reference.</p><p>Item 2. Properties</p>"))
    assert short is None and why == "elsewhere", why
    t = themes([{"s": "X", "added": ["Our use of AI may fail."], "dropped": []}, {"s": "Y", "added": ["New tariffs hurt."], "dropped": ["AI risk"]}])
    ai = next(x for x in t if x["id"] == "ai"); assert ai["added"] == [["X", "Our use of AI may fail."]], ai
    R = term_rx(dict((x[0], x[2]) for x in THEMES)["geo"]); assert R.search("a war in Europe") and not R.search("warrants and warranties")
    R = term_rx(dict((x[0], x[2]) for x in THEMES)["people"]); assert not R.search("Laboratory costs") and R.search("labor costs")
    assert trim("word " * 100, 20).endswith("…") and len(trim("word " * 100, 20)) <= 21
    # strict test: a heading reworded with the company's name, and a heading that opens a sentence of last year's text
    nm = name_words("Eaton Corporation plc")
    old = [{"h": "Volatility of end markets that Eaton serves could affect our results.", "b": "words " * 40},
           {"h": "Changes in laws could hurt us.", "b": "Operating globally subjects Eaton to changes in government rules. More text follows here."}]
    new = [{"h": "Volatility of end markets that we serve could affect our results.", "b": "words " * 40},
           {"h": "Operating globally subjects us to risks beyond our control.", "b": "other " * 40},
           {"h": "Quantum computing may break our encryption.", "b": "qubits quantum encryption " * 10}]
    assert strict_new(new, old, [r["h"] for r in new], nm) == ["Quantum computing may break our encryption."]
    assert not quote_ok("business and competitive position will be harmed.") and not quote_ok("Our future financial condition and")
    assert quote_ok("Our use of AI may fail.") and tidy("MANAGED CARE TRENDS AND AI") == "Managed care trends and AI"
    assert short_name("Mosaic Company (The)") == "Mosaic" and short_name("Alphabet Inc. (Class A)") == "Alphabet Inc."
    print("selfcheck ok")

if __name__ == "__main__": main()
