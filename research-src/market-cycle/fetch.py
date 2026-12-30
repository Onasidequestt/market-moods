#!/usr/bin/env python3
"""Writes data/market-cycle.json for research/market-cycle.html.

Sources (all public, no key):

  spx     S&P 500 index (^GSPC) daily closes since 30 December 1927, Yahoo Finance chart API (unofficial). One request a
          run, 8 second timeout, one try (this source throttles). Price only: dividends are not included.
            https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&period1=-1325635200&period2=<now>
  shiller Robert Shiller's monthly stock market data (ie_data.xls, sheet "Data"), the cyclically adjusted price to
          earnings ratio (CAPE) since 1881. The file is an old binary Excel file, read here with a small built-in reader.
            page https://shillerdata.com/  (the file link on that page; it moves when the file is updated)
  fred    (the key keeps this name; the page reads src.fred) monthly series from their publishers:
            GS10 (10-year Treasury yield), TB3MS (3-month Treasury bill, secondary market, discount basis), FEDFUNDS (effective
            federal funds rate): Federal Reserve H.15 monthly, Data Download Program csv
            PERMIT (new private housing units authorized, seasonally adjusted): Census permits_cust.xlsx
            UNRATE (unemployment rate): BLS API v1, one request a run (the latest 10 years laid over the stored history)
            USREC (recession months): derived from the NBER turning-point list kept in NBER below
            GZ (credit spread): the Federal Reserve Board's own monthly file, the Gilchrist-Zakrajsek spread: the average extra
            yield, over a Treasury with the same cash flows, of senior bonds of a large sample of U.S. non-financial companies,
            in percentage points, monthly since January 1973. It replaces Moody's Baa yield minus the 10-year Treasury yield, which
            came through FRED and is a private company's series.
              https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv  (public domain, cite the Board)
  margin  FINRA margin debt, read from data/borrowed-and-cash.json, already published on this site (since 1997).

A block that fails keeps its last published numbers and the reason goes to stderr. The file is written only when a
number changed, and never when a block is empty.

usage: fetch.py [--selfcheck]
"""
import json, os, re, struct, sys, time, urllib.request
from datetime import datetime, timezone, date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "market-cycle.json")
MARGIN = os.path.join(ROOT, "data", "borrowed-and-cash.json")
YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&period1=-1325635200&period2={end}"
SHILLER_PAGE = "https://shillerdata.com/"
GZ_URL = "https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv"
GZ_RISE = 0.45           # points: the credit-spread rule's bar, re-based from the old 0.5 on Baa minus GS10 (see README, "Credit spread rule")
BEAR, CORR = 0.20, 0.10          # the two round rules: a fall of 20% (bear market) and of 10% (correction)

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=60, ua="Mozilla/5.0 market-moods research", data=None, ctype=None):
    last = None
    for i in range(tries):
        try:
            hd = {"User-Agent": ua} if ua else {}
            if ctype: hd["Content-Type"] = ctype
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=hd), timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e
            if i < tries - 1: time.sleep(3 + 5 * i)
    raise last

def r2(x, d=2): return None if x is None else round(x, d)

# ---------- months ----------
def mnext(a, k=1):
    y, m = int(a[:4]), int(a[5:7]) - 1 + k
    return f"{y + m // 12}-{m % 12 + 1:02d}"

def mrange(a, b):
    out = []
    while a <= b: out.append(a); a = mnext(a)
    return out

# ---------- S&P 500 daily -> cycles ----------
def zigzag(dates, px, th=BEAR):
    """Turning points on closing prices: a peak is confirmed once the close falls th below the highest close since the
    last trough; a trough once it rises th above the lowest close since that peak. Returns ([(kind, index)], mode, the
    index of the running extreme). The last, unconfirmed extreme is not in the list."""
    pts, mode, ext = [], "up", 0
    for i in range(1, len(px)):
        if mode == "up":
            if px[i] > px[ext]: ext = i
            elif px[i] <= px[ext] * (1 - th): pts.append(("peak", ext)); mode, ext = "down", i
        else:
            if px[i] < px[ext]: ext = i
            elif px[i] >= px[ext] * (1 + th): pts.append(("trough", ext)); mode, ext = "up", i
    return pts, mode, ext

def days(a, b): return (date.fromisoformat(b) - date.fromisoformat(a)).days

def corrections(dates, px, a, b):
    """Falls of 10% or more (and less than 20%, since a and b bound one bull market) from the highest close since index
    a, between a and b. Each: [high date, low date, fall %, date the high was regained or None]."""
    out, hi, low, inn = [], a, None, False
    for i in range(a, b + 1):
        if px[i] > px[hi]:
            if inn: out.append([dates[hi], dates[low], r2(100 * (px[low] / px[hi] - 1), 1), dates[i]]); inn = False
            hi = i
        elif px[i] <= px[hi] * (1 - CORR):
            if not inn: inn, low = True, i
            elif px[i] < px[low]: low = i
    if inn: out.append([dates[hi], dates[low], r2(100 * (px[low] / px[hi] - 1), 1), None])
    return out

def lower_low(seq, px, k):
    """After the rally from trough seq[k] to peak seq[k+1]: does the index close below that trough before any later
    rally tops this one?"""
    lo, top = px[seq[k][1]], px[seq[k + 1][1]]
    for m in range(k + 2, len(seq), 2):
        if px[seq[m][1]] < lo: return True
        if m + 1 < len(seq) and px[seq[m + 1][1]] > top: return False
    return False

def merge(pts, px, mode, ext):
    """The added rule: a rise of 20% or more that stays below the bull-market high the decline began from, and is
    followed by a lower low (before any later rally tops it), is a rally inside the same bear market. Returns (merged turning points, rallies as
    [(bear peak index, rally low index, rally high index)])."""
    seq = list(pts) + ([("trough", ext)] if mode == "down" else [])      # a running decline can confirm a lower low
    out, ral, k = [seq[0]], [], 1
    while k < len(seq):
        T = seq[k]
        if k + 2 < len(seq) and px[seq[k + 1][1]] < px[out[-1][1]] and lower_low(seq, px, k):
            ral.append((out[-1][1], T[1], seq[k + 1][1])); k += 2; continue
        out.append(T)
        if k + 1 < len(seq): out.append(seq[k + 1])
        k += 2
    if mode == "down" and out[-1] == ("trough", ext): out.pop()
    return out, ral

def lowest(px, a, b): return min(range(a, b + 1), key=lambda i: (px[i], i))

def max_dd(px, a, b):
    hi, dd = a, 0.0
    for i in range(a, b + 1):
        if px[i] > px[hi]: hi = i
        dd = min(dd, px[i] / px[hi] - 1)
    return dd

def strict_list(dates, px, pts):
    out, prev = [], 0
    for k, i in pts:
        out.append([k[0], dates[prev], dates[i], days(dates[prev], dates[i]), r2(100 * (px[i] / px[prev] - 1), 1)]); prev = i
    return out

def cycles(dates, px):
    """Bull and bear markets by the 20% rule plus the rally rule (merge). A bear market's low is the lowest close
    between the two bull-market highs around it."""
    pts, mode, ext = zigzag(dates, px)
    mp, ral = merge(pts, px, mode, ext)
    L = len(px) - 1
    peaks = [i for k, i in mp if k == "peak"]
    lows = [lowest(px, peaks[n], peaks[n + 1]) for n in range(len(peaks) - 1)]
    bulls, bears = [], []
    for n, p in enumerate(peaks):
        j = 0 if n == 0 else lows[n - 1]
        bulls.append({"s": dates[j], "e": dates[p], "d": days(dates[j], dates[p]), "g": r2(100 * (px[p] / px[j] - 1), 1), "cut": j == 0,
                      "lp": r2(px[j]), "hp": r2(px[p]), "corr": corrections(dates, px, j, p)})
    for n, t in enumerate(lows):
        p = peaks[n]
        bears.append({"s": dates[p], "e": dates[t], "d": days(dates[p], dates[t]), "g": r2(100 * (px[t] / px[p] - 1), 1),
                      "ral": [[dates[a], dates[b], r2(100 * (px[b] / px[a] - 1), 1)] for q, a, b in ral if q == p]})
    last = peaks[-1]
    if mode == "up":
        j = lowest(px, last, L); hi = max(range(j, L + 1), key=lambda i: (px[i], -i))
        bears.append({"s": dates[last], "e": dates[j], "d": days(dates[last], dates[j]), "g": r2(100 * (px[j] / px[last] - 1), 1),
                      "ral": [[dates[a], dates[b], r2(100 * (px[b] / px[a] - 1), 1)] for q, a, b in ral if q == last]})
        pv = peaks[-1]; passed = next((dates[i] for i in range(j, L + 1) if px[i] > px[pv]), None)
        cur = {"kind": "bull", "prevHi": dates[pv], "prevHiPx": r2(px[pv]), "passed": passed, "s": dates[j], "d": days(dates[j], dates[L]), "g": r2(100 * (px[L] / px[j] - 1), 1), "lp": r2(px[j]),
               "high": dates[hi], "hiPx": r2(px[hi]), "off": r2(100 * (px[L] / px[hi] - 1), 1), "dd": r2(100 * max_dd(px, j, L), 1),
               "corr": corrections(dates, px, j, L)}
    else:
        j = lowest(px, last, L)
        cur = {"kind": "bear", "s": dates[last], "d": days(dates[last], dates[L]), "g": r2(100 * (px[L] / px[last] - 1), 1),
               "low": dates[j], "loPx": r2(px[j]), "lowG": r2(100 * (px[j] / px[last] - 1), 1), "corr": [],
               "ral": [[dates[a], dates[b], r2(100 * (px[b] / px[a] - 1), 1)] for q, a, b in ral if q == last]}
    return bulls, bears, cur, strict_list(dates, px, pts)

def state_at(dates, px, i):
    """Price state on day i. Using the highest close of the past 365 days: 'f' (falling) if the close is 10% or more
    below it; otherwise 'r' (rising) if that high was set within the last 92 days, else 's' (sideways)."""
    d0 = date.fromisoformat(dates[i]); k = i; hi = i
    while k > 0 and (d0 - date.fromisoformat(dates[k - 1])).days <= 365:
        k -= 1
        if px[k] > px[hi]: hi = k
    if px[i] <= px[hi] * (1 - CORR): return "f", px[i] / px[hi] - 1, dates[hi]
    return ("r" if (d0 - date.fromisoformat(dates[hi])).days <= 92 else "s"), px[i] / px[hi] - 1, dates[hi]

def build_spx(old):
    raw = json.loads(get(YAHOO.format(end=int(time.time()) + 86400), tries=1, timeout=8))
    r = raw["chart"]["result"][0]; c = r["indicators"]["quote"][0]["close"]
    dates, px = [], []
    for t, x in zip(r["timestamp"], c):
        if x is None: continue
        d = datetime.fromtimestamp(t - 5 * 3600, timezone.utc).strftime("%Y-%m-%d")   # New York date of the session
        if dates and d == dates[-1]: px[-1] = x; continue
        dates.append(d); px.append(x)
    ny = datetime.now(timezone.utc) - timedelta(hours=5)            # New York time (standard; summer is an hour later)
    if dates and dates[-1] == ny.strftime("%Y-%m-%d") and ny.hour * 60 + ny.minute < 16 * 60 + 30:
        dates.pop(); px.pop()                                       # today's session is not closed yet: completed bars only
    if len(px) < 24000 or dates[0] > "1928-01-31": raise ValueError(f"spx: only {len(px)} days from {dates[0]}")
    blk = spx_block(dates, px); known_ok(blk["bears"]); return blk

KNOWN = {"1929-09": -86.2, "1937-03": -60.0, "2000-03": -49.1, "2007-10": -56.8}   # widely published falls, closing basis

def known_ok(bears):
    """The merged catalog must reproduce four well-known bear markets within 0.2 points."""
    got = {b["s"][:7]: b["g"] for b in bears}
    for m, g in KNOWN.items():
        assert m in got and abs(got[m] - g) <= 0.2, f"bear market from {m}: {got.get(m)} against {g}"

def spx_block(dates, px):
    bulls, bears, cur, strict = cycles(dates, px)
    ends = {}                                           # month -> index of its last trading day
    for i, d in enumerate(dates): ends[d[:7]] = i
    months = sorted(ends)
    st, close = [], []
    for m in months:
        i = ends[m]; s, _, _ = state_at(dates, px, i); st.append(s); close.append(round(px[i], 6))
    L = len(px) - 1; s, off, hid = state_at(dates, px, L)
    nxt = date.fromisoformat(dates[L]) + timedelta(days=1)
    while nxt.weekday() > 4: nxt += timedelta(days=1)
    partial = dates[L][:7] if nxt.strftime("%Y-%m") == dates[L][:7] else None     # the month is not over yet
    return {"months": months, "close": close, "state": "".join(st), "bulls": bulls, "bears": bears, "cur": cur, "strict": strict, "partial": partial,
            "last": dates[L], "lastPx": r2(px[L]), "now": {"state": s, "off12": r2(100 * off, 1), "hi12": hid},
            "first": dates[0]}

# ---------- Shiller xls (OLE2 + BIFF8), minimal reader ----------
def ole_stream(data, want=("Workbook", "Book")):
    ss = 1 << struct.unpack_from("<H", data, 30)[0]
    nfat, dir0 = struct.unpack_from("<I", data, 44)[0], struct.unpack_from("<I", data, 48)[0]
    difat0, ndifat = struct.unpack_from("<I", data, 68)[0], struct.unpack_from("<I", data, 72)[0]
    sect = lambda n: data[512 + n * ss: 512 + (n + 1) * ss]
    fsecs = list(struct.unpack_from("<109I", data, 76)); d = difat0
    for _ in range(ndifat):
        blk = struct.unpack(f"<{ss // 4}I", sect(d)); fsecs += blk[:-1]; d = blk[-1]
    fat = []
    for n in fsecs[:nfat]: fat += struct.unpack(f"<{ss // 4}I", sect(n))
    def chain(n):
        out = bytearray(); seen = 0
        while n < 0xFFFFFFFA and seen < len(fat): out += sect(n); n = fat[n]; seen += 1
        return bytes(out)
    dirs = chain(dir0)
    for k in range(0, len(dirs), 128):
        e = dirs[k:k + 128]; nl = struct.unpack_from("<H", e, 64)[0]
        name = e[:max(0, nl - 2)].decode("utf-16-le", "replace")
        if name in want: return chain(struct.unpack_from("<I", e, 116)[0])[:struct.unpack_from("<I", e, 120)[0]]
    raise ValueError("xls: no Workbook stream")

def rk(v):
    x = struct.unpack("<d", struct.pack("<Q", (v & 0xFFFFFFFC) << 32))[0] if not v & 2 else float(v >> 2 if v < 1 << 31 else (v >> 2) - (1 << 30))
    return x / 100 if v & 1 else x

def biff_records(wb, pos=0):
    while pos + 4 <= len(wb):
        t, n = struct.unpack_from("<HH", wb, pos); yield t, wb[pos + 4: pos + 4 + n]; pos += 4 + n

def read_sst(chunks):
    """Shared strings from the SST record and its CONTINUE records."""
    ci, p = 0, 8; total = struct.unpack_from("<I", chunks[0], 4)[0]; out = []
    def need(k):
        nonlocal ci, p
        if p + k > len(chunks[ci]) and p >= len(chunks[ci]): ci += 1; p = 0
    for _ in range(total):
        if ci >= len(chunks): break
        need(3); c = chunks[ci]
        nch = struct.unpack_from("<H", c, p)[0]; fl = c[p + 2]; p += 3
        rt = ext = 0
        if fl & 8: rt = struct.unpack_from("<H", c, p)[0]; p += 2
        if fl & 4: ext = struct.unpack_from("<I", c, p)[0]; p += 4
        s, left, wide = [], nch, fl & 1
        while left:
            c = chunks[ci]; room = (len(c) - p) // (2 if wide else 1)
            if room <= 0: ci += 1; p = 0; wide = chunks[ci][0] & 1; p = 1; continue
            k = min(left, room)
            s.append(c[p:p + k * 2].decode("utf-16-le") if wide else c[p:p + k].decode("latin-1")); p += k * (2 if wide else 1); left -= k
        skip = rt * 4 + ext
        while skip:
            c = chunks[ci]; k = min(skip, len(c) - p); p += k; skip -= k
            if skip: ci += 1; p = 0
        out.append("".join(s))
    return out

def xls_sheet(data, sheet):
    """{(row, col): value} for one sheet: numbers, cached formula numbers and shared strings."""
    wb = ole_stream(data); sheets, sst, chunks, last = {}, [], None, None
    for t, b in biff_records(wb):
        if t == 0x85: sheets[b[8:8 + b[6]].decode("latin-1") if not b[7] & 1 else b[8:8 + 2 * b[6]].decode("utf-16-le")] = struct.unpack_from("<I", b)[0]
        elif t == 0xFC: chunks = [b]; last = 0xFC
        elif t == 0x3C and last == 0xFC: chunks.append(b)
        else:
            if chunks is not None and not sst and last == 0xFC: sst = read_sst(chunks)
            last = t
        if t == 0x0A: break
    if sheet not in sheets: raise ValueError(f"xls: no sheet {sheet}: {list(sheets)}")
    cells = {}
    for t, b in biff_records(wb, sheets[sheet]):
        if t == 0x0A: break
        if t == 0x203: rr, cc = struct.unpack_from("<HH", b); cells[(rr, cc)] = struct.unpack_from("<d", b, 6)[0]
        elif t == 0x27E: rr, cc = struct.unpack_from("<HH", b); cells[(rr, cc)] = rk(struct.unpack_from("<I", b, 6)[0])
        elif t == 0xBD:
            rr, c0 = struct.unpack_from("<HH", b)
            for k in range((len(b) - 6) // 6): cells[(rr, c0 + k)] = rk(struct.unpack_from("<I", b, 4 + 6 * k + 2)[0])
        elif t == 0xFD: rr, cc = struct.unpack_from("<HH", b); cells[(rr, cc)] = sst[struct.unpack_from("<I", b, 6)[0]] if sst else ""
        elif t == 0x06:
            rr, cc = struct.unpack_from("<HH", b)
            if b[12:14] != b"\xff\xff": cells[(rr, cc)] = struct.unpack_from("<d", b, 6)[0]
    return cells

def parse_shiller(cells):
    """{YYYY-MM: CAPE}. Finds the header cell 'CAPE' and the date column (values like 1881.01)."""
    hdr = [k for k, v in cells.items() if isinstance(v, str) and v.strip().upper() == "CAPE"
           and str(cells.get((k[0], 0), "")).strip() == "Date"]          # the header row starts with "Date"
    if len(hdr) != 1: raise ValueError(f"shiller: CAPE header not found once: {hdr}")
    hr, cc = hdr[0]; out = {}
    for (rr, c), v in cells.items():
        if c != 0 or rr <= hr or not isinstance(v, float) or not 1800 < v < 2200: continue
        y = int(v); mo = int(round((v - y) * 100))
        if not 1 <= mo <= 12: continue
        x = cells.get((rr, cc))
        if isinstance(x, float) and 1 < x < 100: out[f"{y}-{mo:02d}"] = round(x, 2)
    return out

def build_shiller(old):
    page = get(SHILLER_PAGE).decode("utf8", "replace")
    hit = re.search(r'href="([^"]*ie_data\.xls[^"]*)"', page)
    if not hit: raise ValueError("shiller: no ie_data.xls link on the page")
    url = hit.group(1).replace("&amp;", "&"); url = "https:" + url if url.startswith("//") else url
    cape = parse_shiller(xls_sheet(get(url, timeout=120), "Data"))
    ms = sorted(cape)
    if len(ms) < 1500 or ms[0] > "1882": raise ValueError(f"shiller: only {len(ms)} CAPE months")
    return {"months": ms, "cape": [cape[m] for m in ms], "url": url.split("?")[0]}

# ---------- the publishers' own files (the series FRED used to supply) ----------
# H.15 monthly (Federal Reserve Data Download), Census building permits, BLS, and NBER's turning-point table. The key
# "fred" stays in the file because the page reads src.fred; the numbers no longer come from FRED.
H15M = ("https://www.federalreserve.gov/datadownload/Output.aspx?rel=H15&series=d7e27b7b09a3a7feae95b9c61781fcd8&lastobs=&from=&to="
        "&filetype=csv&label=include&layout=seriescolumn&type=package")
H15_COLS = {"GS10": "RIFLGFCY10_N.M", "TB3MS": "RIFSGFSM03_N.M", "FEDFUNDS": "RIFSPFF_N.M"}   # 10-year constant maturity; 3-month bill secondary market, DISCOUNT basis; effective funds rate
PERMITS = "https://www.census.gov/construction/nrc/xls/permits_cust.xlsx"
BLS = "https://api.bls.gov/publicAPI/v1/timeseries/data/"
BLS_FROM = 1948        # first year of the unemployment rate
# NBER business cycle turning points (https://www.nber.org/research/data/us-business-cycle-expansions-and-contractions, "Permission to
# copy is granted, provided attribution of source is given."): (peak month, trough month). The table was last updated 03/14/2023;
# add a pair here when the NBER's committee dates a new one.
NBER = [("1857-06", "1858-12"), ("1860-10", "1861-06"), ("1865-04", "1867-12"), ("1869-06", "1870-12"), ("1873-10", "1879-03"),
        ("1882-03", "1885-05"), ("1887-03", "1888-04"), ("1890-07", "1891-05"), ("1893-01", "1894-06"), ("1895-12", "1897-06"),
        ("1899-06", "1900-12"), ("1902-09", "1904-08"), ("1907-05", "1908-06"), ("1910-01", "1912-01"), ("1913-01", "1914-12"),
        ("1918-08", "1919-03"), ("1920-01", "1921-07"), ("1923-05", "1924-07"), ("1926-10", "1927-11"), ("1929-08", "1933-03"),
        ("1937-05", "1938-06"), ("1945-02", "1945-10"), ("1948-11", "1949-10"), ("1953-07", "1954-05"), ("1957-08", "1958-04"),
        ("1960-04", "1961-02"), ("1969-12", "1970-11"), ("1973-11", "1975-03"), ("1980-01", "1980-07"), ("1981-07", "1982-11"),
        ("1990-07", "1991-03"), ("2001-03", "2001-11"), ("2007-12", "2009-06"), ("2020-02", "2020-04")]
NBER_FIRST = "1854-12"    # the first trough in the table: the series starts there

def parse_fed(text, col):
    """{YYYY-MM: value} of the column whose Unique Identifier ends in /<col> from a Federal Reserve Data Download csv
    (5 header rows, then 'Time Period'); 'ND' and blanks are dropped."""
    import csv, io
    rows = list(csv.reader(io.StringIO(text.lstrip("\ufeff"))))
    i = next((k for k, u in enumerate(rows[4] if len(rows) > 5 else []) if u.strip().endswith("/" + col)), None)
    if i is None: raise ValueError(f"Federal Reserve Data Download: no column {col} (the file's layout changed)")
    out = {}
    for r in rows[6:]:
        try: out[r[0][:7]] = float(r[i])
        except (ValueError, IndexError): pass
    return out

def xlsx_rows(b, sheet):
    """[(row number, {column letter: text})] of one sheet of an .xlsx (zip + xml, stdlib only). The sheet's file is found through the
    workbook's own relationships, inline strings are read, and phonetic runs are ignored."""
    import io, zipfile, posixpath, xml.etree.ElementTree as ET
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    rid = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    z = zipfile.ZipFile(io.BytesIO(b))
    def text(si):      # <t> directly, or the <t> of each run <r>; never the phonetic <rPh>
        return "".join((c.text or "") if c.tag == ns + "t" else "".join((t.text or "") for t in c.findall(ns + "t")) if c.tag == ns + "r" else "" for c in si)
    ss = [text(si) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(ns + "si")] if "xl/sharedStrings.xml" in z.namelist() else []
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    sh = next((s for s in ET.fromstring(z.read("xl/workbook.xml")).find(ns + "sheets") if s.get("name") == sheet), None)
    if sh is None: raise ValueError(f"the workbook has no sheet '{sheet}'")
    t = rels[sh.get(rid)]; path = t.lstrip("/") if t.startswith("/") else posixpath.normpath("xl/" + t)
    rows = []
    for r in ET.fromstring(z.read(path)).iter(ns + "row"):
        row = {}
        for c in r.findall(ns + "c"):
            col = re.match(r"[A-Z]+", c.get("r")).group(0)
            if c.get("t") == "inlineStr":
                i = c.find(ns + "is")
                if i is not None: row[col] = text(i)
                continue
            v = c.find(ns + "v")
            if v is not None: row[col] = ss[int(v.text)] if c.get("t") == "s" else v.text
        rows.append((int(r.get("r")), row))
    return rows

def parse_permits(rows):
    """{YYYY-MM: thousands of units, seasonally adjusted annual rate} from the 'Seasonally Adjusted' sheet: column A is an Excel date, B the US total."""
    out = {}
    for _, r in rows:
        a = r.get("A") or ""
        if a.isdigit() and r.get("B"):
            try: out[(date(1899, 12, 30) + timedelta(days=int(a))).strftime("%Y-%m")] = float(r["B"])
            except ValueError: pass
    return out

SOURCE_OF = {"GS10": "Federal Reserve H.15, " + H15M, "TB3MS": "Federal Reserve H.15, " + H15M, "FEDFUNDS": "Federal Reserve H.15, " + H15M,
             "PERMIT": "Census Bureau, " + PERMITS, "UNRATE": "BLS, " + BLS, "USREC": "NBER turning points (hand-kept list)", "GZ": "Federal Reserve Board, " + GZ_URL}

def parse_bls(doc):
    """{YYYY-MM: value}. A refusal (daily quota) says so in `message`: raise, never return an empty series."""
    if doc.get("status") != "REQUEST_SUCCEEDED": raise ValueError("BLS: " + "; ".join(doc.get("message") or [str(doc.get("status"))])[:200])
    if not (doc.get("Results") or {}).get("series") or not doc["Results"]["series"][0].get("data"): raise ValueError("BLS: empty answer")
    return {f"{d['year']}-{d['period'][1:]}": float(d["value"]) for d in doc["Results"]["series"][0]["data"]
            if re.fullmatch(r"M(0[1-9]|1[0-2])", d["period"]) and d["value"] not in ("-", "")}

def bls_unrate(have, call=None):
    """BLS API v1 (no key, 25 calls a day per IP, 10 years per call). A normal run asks ONE call for the latest 10 years and lays it over the
    stored history. With no stored history it walks back in 10-year windows to 1948 (one-off backfill). A refusal raises."""
    call = call or (lambda y0, y1: parse_bls(json.loads(get(BLS, tries=1, data=json.dumps({"seriesid": ["LNS14000000"], "startyear": str(y0), "endyear": str(y1)}).encode(), ctype="application/json"))))
    y = datetime.now(timezone.utc).year; out = dict(have); y1 = y
    while True:
        y0 = max(BLS_FROM, y1 - 9)
        out.update(call(y0, y1))
        if len(have) >= 400 or y0 <= BLS_FROM: break
        y1 = y0 - 1; time.sleep(1)
    return out

def usrec(last):
    """{YYYY-MM: 0 or 1} from the turning points: 1 from the month after a peak through its trough month (the NBER's convention), 0 elsewhere,
    from December 1854 through `last`."""
    rec = {NBER_FIRST}     # the table opens on a trough: that month ends a contraction whose peak it does not list
    for pk, tr in NBER: rec.update(mrange(mnext(pk), tr))
    return {m: 1.0 if m in rec else 0.0 for m in mrange(NBER_FIRST, last)}

def _block(d, start):
    ms = sorted(m for m in d if m >= start)
    return {"s": ms[0], "v": [d.get(m) for m in mrange(ms[0], ms[-1])]}

def not_shorter(sid, new, old):
    """Raise if a block would end earlier, start later or hold fewer months than the stored one: stored history never shrinks."""
    if not old: return new
    n_end = mnext(new["s"], len(new["v"]) - 1); o_end = mnext(old["s"], len(old["v"]) - 1)
    if n_end < o_end or new["s"] > old["s"] or len(new["v"]) < len(old["v"]):
        raise ValueError(f"{sid}: the publisher's file runs {new['s']} to {n_end} but the stored numbers run {old['s']} to {o_end}")
    return new

def build_fred(old):
    old = old or {}; out = {}
    def keep(sid, why):
        log("market-cycle source for", sid, f"({SOURCE_OF.get(sid, '?')}) failed, keeping the last numbers:", f"{type(why).__name__}: {why}")
        if not old.get(sid): raise why
        out[sid] = old[sid]
    start = lambda sid: (old.get(sid) or {}).get("s", "0000")          # each series keeps the first month it already shows
    try:
        txt = get(H15M, timeout=90).decode("utf-8"); time.sleep(1)
        for sid, col in H15_COLS.items():
            d = parse_fed(txt, col)
            if len(d) < 400: raise ValueError(f"{sid}: too few months")
            out[sid] = not_shorter(sid, _block(d, start(sid)), old.get(sid))
    except Exception as e:
        for sid in H15_COLS:
            if sid not in out: keep(sid, e)
    try:
        d = parse_permits(xlsx_rows(get(PERMITS, timeout=90), "Seasonally Adjusted")); time.sleep(1)
        if len(d) < 400: raise ValueError("PERMIT: too few months")
        out["PERMIT"] = not_shorter("PERMIT", _block(d, start("PERMIT")), old.get("PERMIT"))
    except Exception as e: keep("PERMIT", e)
    try:
        have = {m: v for m, v in zip(mrange(old["UNRATE"]["s"], mnext(old["UNRATE"]["s"], len(old["UNRATE"]["v"]) - 1)), old["UNRATE"]["v"]) if v is not None} if old.get("UNRATE") else {}
        d = bls_unrate(have)
        if len(d) < 400: raise ValueError("UNRATE: too few months")
        out["UNRATE"] = not_shorter("UNRATE", _block(d, BLS_FROM and f"{BLS_FROM}-01"), old.get("UNRATE"))
    except Exception as e: keep("UNRATE", e)
    try:
        if "GS10" not in out: raise ValueError("no month axis")
        last = mnext(out["GS10"]["s"], len(out["GS10"]["v"]) - 1)
        d = usrec(last); out["USREC"] = {"s": NBER_FIRST, "v": [d[m] for m in mrange(NBER_FIRST, last)]}
    except Exception as e: keep("USREC", e)
    try:
        d = parse_gz(get(GZ_URL, timeout=60).decode("utf-8-sig"))
        if len(d) < 600: raise ValueError("GZ: too few months")
        out["GZ"] = not_shorter("GZ", _block(d, start("GZ")), old.get("GZ"))
    except Exception as e: keep("GZ", e)
    return out

def parse_gz(text):
    """{YYYY-MM: spread in percentage points} from the Board's ebp_csv.csv. The header is checked by name (the file also carries the
    excess bond premium and a recession-probability column, which are not read), every month must be a first-of-month date, the
    months must run without a gap and the values must be plausible: a changed layout raises rather than reading the wrong column."""
    lines = text.strip().splitlines()
    head = [h.strip() for h in lines[0].split(",")]
    if "date" not in head or "gz_spread" not in head: raise ValueError("GZ: header has no date and gz_spread: " + lines[0][:80])
    ci, cv = head.index("date"), head.index("gz_spread"); out = {}
    for ln in lines[1:]:
        p = ln.split(",")
        if len(p) <= max(ci, cv) or not p[cv].strip(): continue
        if not re.fullmatch(r"\d{4}-\d\d-01", p[ci].strip()): raise ValueError("GZ: unexpected date " + p[ci][:20])
        v = float(p[cv])
        if not -1 < v < 15: raise ValueError(f"GZ: implausible spread {v} in {p[ci]}")
        out[p[ci].strip()[:7]] = v
    if out and sorted(out) != mrange(min(out), max(out)): raise ValueError("GZ: the monthly series has a gap")
    return out

def build_margin(old):
    F = json.load(open(MARGIN))["src"]["finra"]
    return {"s": F["months"][0], "v": F["debit"]}

# ---------- conditions ----------
def series(block, months):
    """A FRED-style {s, v} block laid onto the month axis (None outside it)."""
    ms = mrange(block["s"], mnext(block["s"], len(block["v"]) - 1)); d = dict(zip(ms, block["v"]))
    return [d.get(m) for m in months]

def ago(a, i, k): return a[i - k] if i >= k else None

def avg(xs): xs = [x for x in xs]; return None if not xs or any(x is None for x in xs) else sum(xs) / len(xs)

def cond_curve(gs10, tb3):
    v = [None if a is None or b is None else round(a - b, 2) for a, b in zip(gs10, tb3)]
    return v, [None if x is None else int(x < 0) for x in v]

def cond_jobs(u):
    """Unemployment's 3-month average minus the lowest 3-month average of the previous 12 months; present at 0.5+."""
    a3 = [avg(u[i - 2:i + 1]) if i >= 2 else None for i in range(len(u))]
    v = []
    for i in range(len(u)):
        prev = [a3[k] for k in range(i - 12, i) if k >= 0]
        v.append(None if a3[i] is None or len(prev) < 12 or any(p is None for p in prev) else round(a3[i] - min(prev), 2))
    return v, [None if x is None else int(x >= 0.5 - 1e-9) for x in v]

def cond_change(a, need, pct=False):
    """Change over 12 months (points, or percent if pct); present when it is at least `need` (or at most, if negative)."""
    v = []
    for i in range(len(a)):
        b = ago(a, i, 12)
        if a[i] is None or b is None or (pct and not b): v.append(None)
        else: v.append(round(100 * (a[i] / b - 1), 1) if pct else round(a[i] - b, 2))
    return v, [None if x is None else int(x >= need - 1e-9 if need > 0 else x <= need + 1e-9) for x in v]

def cond_cape(months, sh):
    """CAPE, and whether it is in the top fifth of all readings since 1881 up to that month (needs 20 years of history)."""
    d = dict(zip(sh["months"], sh["cape"])); hist = sorted(v for m, v in d.items() if m < months[0])
    v, f = [], []
    import bisect
    for m in months:
        x = d.get(m); v.append(x)
        if x is None: f.append(None); continue
        bisect.insort(hist, x)
        f.append(None if len(hist) < 240 else int(bisect.bisect_left(hist, x) >= 0.8 * len(hist)))
    return v, f

def cond_trend(close):
    v = []
    for i in range(len(close)):
        a = avg(close[i - 9:i + 1]) if i >= 9 else None
        v.append(None if a is None or close[i] is None else round(100 * (close[i] / a - 1), 1))
    return v, [None if x is None else int(x < 0) for x in v]

def window(f):
    """Present at any point in the 12 months up to and including each month (None until 12 months of data)."""
    out = []
    for i in range(len(f)):
        w = f[max(0, i - 11):i + 1]
        if f[i] is None or i < 11 or any(x is None for x in w): out.append(None)
        else: out.append(int(any(w)))
    return out

def peak_months(spx): return [b["e"][:7] for b in spx["bulls"]]

def phases(spx, months):
    """Per month: 'B' inside a completed bull market, 'P' in the 12 months before a bull-market peak's month and that month,
    'D' in a bear market, 'C' in the current run (its end is unknown, so it is left out of the comparisons)."""
    ph = ["D"] * len(months); ix = {m: i for i, m in enumerate(months)}
    for b in spx["bulls"]:
        a, e = ix.get(b["s"][:7], 0), ix[b["e"][:7]]
        for i in range(a, e + 1): ph[i] = "B"
        for i in range(max(a, e - 12), e + 1): ph[i] = "P"         # the 12 months before the peak month, and that month
    if spx["cur"]["kind"] == "bull":
        for i in range(ix[spx["cur"]["s"][:7]], len(months)): ph[i] = "C"
    return "".join(ph)

def cond_stats(w, months, ph, peaks):
    ix = {m: i for i, m in enumerate(months)}
    at = [[p, w[ix[p] - 1]] for p in peaks if p in ix and ix[p] > 0 and w[ix[p] - 1] is not None]   # 12 months ending the month before
    other = [w[i] for i in range(len(months)) if ph[i] == "B" and w[i] is not None]
    return {"peaks": at, "hit": sum(x for _, x in at), "n": len(at), "other": len(other), "otherOn": sum(other)}

def tally(ws, months):
    out = []
    for i in range(len(months)):
        col = [w[i] for w in ws]
        out.append(None if any(x is None for x in col) else sum(col))
    return out

def fwd(close, st, ph=None):
    """12-month price change after each month end, grouped by state. Stats: n, mean, share up, standard error of the
    mean using n/12 (the 12-month windows overlap, so only about one in twelve is independent)."""
    g = {"all": [], "r": [], "s": [], "f": []}
    for i in range(len(close) - 12):
        if close[i] is None or close[i + 12] is None: continue
        x = 100 * (close[i + 12] / close[i] - 1); g["all"].append(x); g[st[i]].append(x)
    out = {}
    for k, xs in g.items():
        n = len(xs)
        if n < 24: out[k] = None; continue
        mu = sum(xs) / n; sd = (sum((x - mu) ** 2 for x in xs) / (n - 1)) ** .5
        out[k] = {"n": n, "mean": round(mu, 1), "up": round(100 * sum(1 for x in xs if x > 0) / n, 1), "se": round(sd / (n / 12) ** .5, 1),
                  "med": round(sorted(xs)[n // 2], 1)}
    return out

COND = [  # key, short name, unit
    ("curve", "Yield curve inverted"), ("jobs", "Unemployment rising"), ("fed", "Fed raising rates"),
    ("spread", "Credit spread widening"), ("cape", "Valuation in top fifth"), ("trend", "Index below 10-month average"),
    ("permits", "Building permits falling"), ("margin", "Margin debt surging"),
]
TALLY = ["curve", "jobs", "fed", "spread", "cape", "trend", "permits"]

def fill_gaps(a, most=2):
    """Carry the previous reading into a gap of at most `most` months inside a series (a release that was never
    published, such as October 2025 during the federal shutdown). Returns (values, indexes filled)."""
    a = list(a); filled = []; known = [i for i, x in enumerate(a) if x is not None]
    if not known: return a, filled
    i = known[0]
    while i <= known[-1]:
        if a[i] is None:
            j = i
            while a[j] is None: j += 1
            if j - i <= most:
                for k in range(i, j): a[k] = a[i - 1]; filled.append(k)
            i = j
        i += 1
    return a, filled

def carry_tail(f, most=3):
    """For the latest months only: a condition with no reading yet keeps its latest reading, at most `most` months old.
    Returns (flags, index of the latest real reading)."""
    f = list(f); last = max((i for i, x in enumerate(f) if x is not None), default=None)
    if last is None: return f, None
    for k in range(last + 1, min(len(f), last + most + 1)): f[k] = f[last]
    return f, last

def analyse(src):
    spx, fr = src["spx"], src["fred"]
    months = spx["months"]; close = spx["close"]; gaps = {}
    def S(k):
        v, g = fill_gaps(series(fr[k], months))
        if g: gaps[k] = [months[i] for i in g]
        return v
    v, f = {}, {}
    v["curve"], f["curve"] = cond_curve(S("GS10"), S("TB3MS"))
    v["jobs"], f["jobs"] = cond_jobs(S("UNRATE"))
    v["fed"], f["fed"] = cond_change(S("FEDFUNDS"), 1.0)
    gz = S("GZ")
    v["spread"], f["spread"] = cond_change([None if a is None else round(a, 2) for a in gz], GZ_RISE)
    v["spreadLvl"] = [None if a is None else round(a, 2) for a in gz]
    v["cape"], f["cape"] = cond_cape(months, src["shiller"])
    v["trend"], f["trend"] = cond_trend(close)
    v["permits"], f["permits"] = cond_change([avg(x) for x in [S("PERMIT")[max(0, i - 2):i + 1] if i >= 2 else [None] for i in range(len(months))]], -20, pct=True)
    v["margin"], f["margin"] = cond_change(series(src["margin"], months), 30, pct=True)
    v["unrate"], v["fedfunds"] = S("UNRATE"), S("FEDFUNDS")
    ph, peaks = phases(spx, months), peak_months(spx)
    asof = {}
    for k, _ in COND: f[k], li = carry_tail(f[k]); asof[k] = months[li]
    W = {k: window(f[k]) for k, _ in COND}
    stats = {k: cond_stats(W[k], months, ph, peaks) for k, _ in COND}
    T = tally([W[k] for k in TALLY], months)
    tl = max(i for i, x in enumerate(T) if x is not None)
    ix = {m: i for i, m in enumerate(months)}
    tP = [[p, T[ix[p] - 1]] for p in peaks if p in ix and ix[p] > 0 and T[ix[p] - 1] is not None]
    tB = [T[i] for i in range(len(months)) if ph[i] == "B" and T[i] is not None]
    rec = S("USREC")
    return {"months": months, "ph": ph, "rec": "".join("1" if x == 1 else "0" for x in rec),
            "v": v, "f": {k: f[k] for k, _ in COND}, "w": W, "stats": stats,
            "tally": T, "tallyLast": months[tl], "tallyPeaks": tP, "tallyBull": [tB.count(k) for k in range(len(TALLY) + 1)],
            "fwd": fwd(close, spx["state"]), "asof": asof, "gaps": gaps, "cond": [[k, n] for k, n in COND], "tallyKeys": TALLY}

# ---------- self check ----------
def selfcheck():
    assert mnext("2026-12") == "2027-01" and mnext("2026-01", 13) == "2027-02" and mrange("2025-11", "2026-02") == ["2025-11", "2025-12", "2026-01", "2026-02"]
    D = [f"2000-01-{i + 1:02d}" for i in range(12)]
    P = [100, 110, 120, 100, 95, 96, 110, 115, 130, 104, 103, 104]
    pts, mode, ext = zigzag(D, P)
    assert pts == [("peak", 2), ("trough", 4), ("peak", 8)] and mode == "down" and ext == 10, (pts, mode, ext)
    b, br, cur, strict = cycles(D, P)
    assert b[0]["g"] == 20.0 and b[0]["cut"] and b[1]["g"] == r2(100 * (130 / 95 - 1), 1) and br[0]["g"] == -20.8 and cur["kind"] == "bear" and cur["low"] == D[10], (b, br, cur)
    c = corrections(D, [100, 89, 95, 101, 90, 99], 0, 5)
    assert c == [[D[0], D[1], -11.0, D[3]], [D[3], D[4], -10.9, None]], c
    dd = ["2000-01-03", "2000-03-01", "2000-06-01", "2000-07-01"]
    assert state_at(dd, [100, 99, 95, 89], 3)[0] == "f" and state_at(dd, [100, 99, 95, 92], 3)[0] == "s" and state_at(dd, [90, 100, 95, 99], 3)[0] == "s" and state_at(dd[:3] + ["2000-05-15"], [90, 100, 95, 99], 3)[0] == "r"
    assert state_at(dd, [100, 99, 95, 90], 3)[0] == "f"            # exactly 10% below counts as falling
    assert rk((1234 << 2) | 2) == 1234.0 and rk((1234 << 2) | 3) == 12.34
    assert rk(struct.unpack("<Q", struct.pack("<d", 2.5))[0] >> 32 & 0xFFFFFFFC) == 2.5
    assert cond_curve([4.0, 3.0], [3.5, 3.2]) == ([0.5, -0.2], [0, 1])
    u = [4.0] * 14 + [4.5, 4.6, 4.7]
    v, f = cond_jobs(u)
    assert v[13] is None and v[14] == 0.17 and v[16] == 0.6 and f[16] == 1 and f[15] == 0 and v[10] is None, v
    v, f = cond_change([1.0] * 12 + [2.0, 1.5], 1.0)
    assert v[12] == 1.0 and f[12] == 1 and f[13] == 0 and v[11] is None
    v, f = cond_change([100.0] * 12 + [80.0, 81.0], -20, pct=True)
    assert v[12] == -20.0 and f[12] == 1 and f[13] == 0
    v, f = cond_trend([10.0] * 9 + [9.0, 20.0])
    assert v[9] == -9.1 and f[9] == 1 and v[10] == round(100 * (20 / 10.9 - 1), 1) and f[10] == 0 and v[8] is None
    assert window([0] * 11 + [1] + [0] * 12) == [None] * 11 + [1] * 12 + [0]
    sh = {"months": [f"{1850 + i // 12}-{i % 12 + 1:02d}" for i in range(300)], "cape": [float(i) for i in range(300)]}
    sh2 = {"months": sh["months"] + ["1875-01", "1875-02"], "cape": sh["cape"] + [1000.0, 10.0]}
    v, f = cond_cape(["1875-01", "1875-02"], sh2); assert f == [1, 0], f
    assert tally([[1, 0, None], [1, 1, 1]], ["a", "b", "c"]) == [2, 1, None]
    st = "r" * 30 + "f" * 30
    fw = fwd([100.0 + i for i in range(60)], st)
    assert fw["all"]["n"] == 48 and fw["r"]["n"] == 30 and fw["f"] is None and fw["s"] is None   # 18 falling months: under 24
    assert fw["r"]["mean"] == round(sum(100 * (112 + i) / (100 + i) - 100 for i in range(30)) / 30, 1) and fw["r"]["up"] == 100.0
    gzt = "date,gz_spread,ebp,est_prob\n2026-09-01,0.9268,-0.38,0.09\n2026-10-01,1.0178,-0.26,0.12\n2026-11-01,1.0847,-0.07,0.17\n"
    assert parse_gz(gzt) == {"2026-09": 0.9268, "2026-10": 1.0178, "2026-11": 1.0847}
    assert parse_gz("est_prob,ebp,gz_spread,date\n0.1,-0.3,0.9,2026-09-01\n") == {"2026-09": 0.9}      # columns are found by name, not by position
    for bad_gz in ("date,spread,ebp\n2026-09-01,1,2\n", "date,gz_spread\n2026-09-15,1.0\n", "date,gz_spread\n2026-09-01,1.0\n2026-11-01,1.1\n", "date,gz_spread\n2026-09-01,250\n"):
        try: parse_gz(bad_gz); raise AssertionError("a bad Board file was accepted: %r" % bad_gz)
        except ValueError: pass
    gzv, gzf = cond_change([1.0] * 12 + [1.44, 1.45], GZ_RISE)
    assert gzv[12] == 0.44 and gzf[12] == 0 and gzv[13] == 0.45 and gzf[13] == 1     # the bar is 0.45 point or more, inclusive
    h15 = "Series Description,a,b\nUnit:,x,x\nMultiplier:,1,1\nCurrency:,NA,NA\nUnique Identifier:,H15/H15/RIFLGFCY10_N.M,H15/H15/RIFSGFSM03_N.M\nTime Period,RIFLGFCY10_N.M,RIFSGFSM03_N.M\n2026-10,4.99,4.05\n2026-11,4.97,ND\n"
    assert parse_fed(h15, "RIFLGFCY10_N.M") == {"2026-10": 4.99, "2026-11": 4.97} and parse_fed(h15, "RIFSGFSM03_N.M") == {"2026-10": 4.05}
    assert parse_permits([(5, {"A": "Month"}), (7, {"A": "21916", "B": "1092"}), (8, {"A": "21947", "B": "1088"}), (9, {"A": "note"})]) == {"1960-01": 1092.0, "1960-02": 1088.0}
    bl = {"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"data": [{"year": "2026", "period": "M11", "value": "4.0"}, {"year": "2026", "period": "M13", "value": "4.2"}, {"year": "2025", "period": "M10", "value": "-"}]}]}}
    assert parse_bls(bl) == {"2026-11": 4.0}
    try: parse_bls({"status": "REQUEST_NOT_PROCESSED", "message": ["daily threshold reached"]}); assert False
    except ValueError: pass
    # an .xlsx whose second sheet lives in sheet9.xml (found through the workbook relationships), with an inline string and a phonetic run
    import io as io_, zipfile as zf_
    nsx = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    zb_ = io_.BytesIO()
    with zf_.ZipFile(zb_, "w") as z_:
        z_.writestr("xl/workbook.xml", '<workbook %s xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="One" sheetId="1" r:id="rId7"/><sheet name="Two" sheetId="2" r:id="rId3"/></sheets></workbook>' % nsx)
        z_.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="worksheets/sheet1.xml"/><Relationship Id="rId3" Target="worksheets/sheet9.xml"/></Relationships>')
        z_.writestr("xl/sharedStrings.xml", '<sst %s><si><t>Plain</t></si><si><r><t>Ru</t></r><r><t>n</t></r><rPh><t>PHONETIC</t></rPh></si></sst>' % nsx)
        z_.writestr("xl/worksheets/sheet1.xml", '<worksheet %s><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>' % nsx)
        z_.writestr("xl/worksheets/sheet9.xml", '<worksheet %s><sheetData><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="inlineStr"><is><t>inline</t></is></c><c r="C2"><v>7</v></c></row></sheetData></worksheet>' % nsx)
    assert xlsx_rows(zb_.getvalue(), "Two") == [(2, {"A": "Run", "B": "inline", "C": "7"})] and xlsx_rows(zb_.getvalue(), "One") == [(1, {"A": "Plain"})]
    try: xlsx_rows(zb_.getvalue(), "Nope"); raise AssertionError("missing sheet accepted")
    except ValueError: pass
    try: parse_bls({"status": "REQUEST_SUCCEEDED", "Results": {"series": [{"data": []}]}}); raise AssertionError("empty BLS answer accepted")
    except ValueError as e_: assert "empty answer" in str(e_)
    try: parse_fed(h15, "NOPE"); raise AssertionError("missing column accepted")
    except ValueError as e_: assert "NOPE" in str(e_)
    old_ = {"s": "2026-01", "v": [1, 2, 3, 4]}
    assert not_shorter("X", {"s": "2026-01", "v": [1, 2, 3, 4, 5]}, old_)["v"][-1] == 5 and not_shorter("X", old_, None) is old_
    for bad_ in ({"s": "2026-01", "v": [1, 2, 3]}, {"s": "2026-02", "v": [2, 3, 4, 5]}, {"s": "2025-12", "v": [0, 1, 2]}):
        try: not_shorter("X", bad_, old_); raise AssertionError("a shorter block accepted: %r" % (bad_,))
        except ValueError: pass
    calls = []
    def fake(y0, y1): calls.append((y0, y1)); return {f"{y1}-01": 1.0}
    bls_unrate({f"{1948 + i // 12}-{i % 12 + 1:02d}": 5.0 for i in range(500)}, fake)
    assert len(calls) == 1, calls                                    # a normal run: one call
    calls.clear(); bls_unrate({}, fake)
    assert calls[0][1] == datetime.now(timezone.utc).year and calls[-1][0] == 1948 and all(a[0] == a[1] - 9 or a[0] == 1948 for a in calls) and len(calls) <= 9, calls   # a one-off backfill walks 10 years at a time
    u = usrec("2020-06")
    assert u["1854-12"] == 1 and u["1855-01"] == 0 and u["1857-06"] == 0 and u["1857-07"] == 1 and u["1858-12"] == 1 and u["1859-01"] == 0 and u["2020-03"] == 1 and u["2020-04"] == 1 and u["2020-05"] == 0
    assert u["2020-02"] == 0 and u["2008-01"] == 1 and sum(u.values()) > 500
    assert series({"s": "2020-01", "v": [1, 2, 3]}, ["2019-12", "2020-02", "2020-04"]) == [None, 2, None]
    sp = {"bulls": [{"s": "2000-02-01", "e": "2001-06-01"}], "cur": {"kind": "bull", "s": "2002-01-05"}}
    ms = mrange("2000-01", "2002-03"); ph = phases(sp, ms)
    assert ph[0] == "D" and ph[1:5] == "BBBB" and ph[5:18] == "P" * 13 and ph[18:24] == "D" * 6 and ph[24:] == "CCC", ph
    w = [0] * len(ms); w[17] = 1; w[16] = 1; w[3] = 1     # the peak month itself (17) must not count
    s = cond_stats(w, ms, ph, ["2001-06"]); assert s == {"peaks": [["2001-06", 1]], "hit": 1, "n": 1, "other": 4, "otherOn": 1}, s
    assert fill_gaps([None, 1, None, 3, None, None, None, 7, None]) == ([None, 1, 1, 3, None, None, None, 7, None], [2])
    assert carry_tail([1, 0, None, None, None, None, None]) == ([1, 0, 0, 0, 0, None, None], 1)
    # rally rule: 100 -> 70 (bear), +25% to 87.5 (below 100), then a lower low 60 -> one bear market, the rally kept apart
    Q = [100, 70, 87.5, 60, 80, 110, 85]
    b, br, cur, strict = cycles([f"2000-01-{i + 1:02d}" for i in range(7)], Q)
    assert [x["g"] for x in br] == [-40.0] and br[0]["ral"] == [["2000-01-02", "2000-01-03", 25.0]] and len(strict) == 5, (br, strict)
    assert b[1]["s"] == "2000-01-04" and cur["kind"] == "bear" and cur["s"] == "2000-01-06", (b, cur)
    try:
        pub = json.load(open(OUT))["src"]["spx"]
        if "strict" in pub: known_ok(pub["bears"]); print("published bear markets match the four known falls")
    except FileNotFoundError: pass
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    src, failed = {}, set()
    for key, fn in (("spx", build_spx), ("shiller", build_shiller), ("fred", build_fred), ("margin", build_margin)):
        try: src[key] = fn(old.get("src", {}).get(key))
        except Exception as e:
            log(key, "failed, keeping the last numbers:", repr(e)); src[key] = old.get("src", {}).get(key); failed.add(key)
    if not all(src.get(k) for k in ("spx", "shiller", "fred", "margin")): log("a block has no data at all: not writing"); sys.exit(1)
    age = (date.today() - date.fromisoformat(src["spx"]["last"])).days
    stale = "spx" in failed and age > 5          # the run must show as failed: the page would go on showing old prices
    out = {"src": src, "a": analyse(src)}
    if old and all(json.dumps(old.get(k), sort_keys=True) == json.dumps(out[k], sort_keys=True) for k in out):
        log("no change")
        if stale: log(f"S&P 500 close is {age} days old and Yahoo failed"); sys.exit(1)
        return
    out["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, "spx to", src["spx"]["last"], "cape to", src["shiller"]["months"][-1], f"{os.path.getsize(OUT) / 1024:.0f} KB")
    if stale: log(f"S&P 500 close is {age} days old and Yahoo failed"); sys.exit(1)

if __name__ == "__main__": main()
