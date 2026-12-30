#!/usr/bin/env python3
"""Writes data/first-print.json for research/first-print.html.

Source (public, no key): Federal Reserve Bank of Philadelphia, Real-Time Data Set for Macroeconomists.
  https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/real-time-data-set-for-macroeconomists

  employ_level_first_second_third.xlsx   nonfarm payroll jobs, change on the month before, thousands (BLS figures)
  routput_first_second_third.xlsx        real GNP/GDP, growth on the quarter before at an annual rate, percent (BEA figures)
  hstarts_first_second_third.xlsx        housing starts, thousands of homes at an annual rate (Census Bureau figures)
  rucQvMd.xlsx                           unemployment rate, percent (BLS figures): every past edition of the series,
                                         one column for the middle of each quarter since late 1965

The first three files give, for every period, the value on first release, on second release, on third release, and in
the newest edition ("Most_Recent"). We copy them; nothing is filled in. Where the Philadelphia Fed left a release
blank (for example around a government shutdown), it stays blank here.

The unemployment file has no ready-made first-release column, so we read it off the editions: the edition for the
middle of February, May, August and November holds the rate for January, April, July and October as it was first
published a week or two earlier. That gives a true first print for one month in each quarter. The other eight months
of the year are left out, because the edition they first appear in was collected after a later report. An edition
whose newest month is not the expected one (a late report) gives no first print at all.

Each series is checked and kept apart: if one download or check fails, that series keeps its last published numbers
and the reason goes to stderr. A series is never replaced by one with fewer periods. The file is written only when a
number changed.

usage: fetch.py [--selfcheck]
"""
import io, json, os, re, sys, time, urllib.request, zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = os.path.join(ROOT, "data", "first-print.json")
BASE = "https://www.philadelphiafed.org/-/media/FRBP/Assets/Surveys-And-Data/real-time-data/data-files/xlsx/"
HOME = "https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/real-time-data-set-for-macroeconomists"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"

# GDP keeps three decimals so the page can do its arithmetic before rounding; it shows one.
# id: file, kind of file, decimals kept, fewest periods accepted, first period expected, largest believable |value|
SERIES = {
    "jobs":   {"file": "employ_level_first_second_third.xlsx", "kind": "fst", "dec": 0, "min": 740, "start": "1964-11", "cap": 30000,
               "page": "https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/employ"},
    "gdp":    {"file": "routput_first_second_third.xlsx", "kind": "fst", "dec": 3, "min": 240, "start": "1965-Q3", "cap": 60,
               "page": "https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/routput"},
    "unemp":  {"file": "rucQvMd.xlsx", "kind": "vintages", "dec": 1, "min": 230, "start": "1965-10", "cap": 30,
               "page": "https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/ruc"},
    "starts": {"file": "hstarts_first_second_third.xlsx", "kind": "fst", "dec": 0, "min": 700, "start": "1968-01", "cap": 4000,
               "page": "https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/hstarts"},
}

def log(*a): print(*a, file=sys.stderr, flush=True)

def get(url, tries=3, timeout=120):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 market-moods research"})
            with urllib.request.urlopen(req, timeout=timeout) as r: return r.read()
        except Exception as e:
            last = e; time.sleep(3 + 5 * i)
    raise last

def col_index(ref):
    n = 0
    for ch in re.match(r"[A-Z]+", ref).group(): n = n * 26 + ord(ch) - 64
    return n - 1

def xlsx_sheets(blob):
    """An .xlsx file -> [sheet, ...] in workbook order; a sheet is a list of rows; a row is {column index: text}."""
    z = zipfile.ZipFile(io.BytesIO(blob)); shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(NS + "si"):
            shared.append("".join(t.text or "" for t in si.iter(NS + "t")))
    names = sorted((n for n in z.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)), key=lambda n: int(re.search(r"\d+", n).group()))
    out = []
    for n in names:
        rows = []
        for r in ET.fromstring(z.read(n)).iter(NS + "row"):
            row = {}
            for c in r.findall(NS + "c"):
                v = c.find(NS + "v")
                if v is not None: val = shared[int(v.text)] if c.get("t") == "s" else v.text
                else:
                    inline = c.find(NS + "is"); val = "".join(t.text or "" for t in inline.iter(NS + "t")) if inline is not None else None
                if val is not None: row[col_index(c.get("r"))] = val
            rows.append(row)
        out.append(rows)
    return out

def num(x, dec):
    """A cell -> number rounded to dec places, or None for a blank or #N/A. Anything else is an error, never a guess."""
    x = (x or "").strip()
    if x in ("", "#N/A"): return None
    v = round(float(x), dec)
    if dec == 0: return int(v)
    return 0.0 if v == 0 else v

def period(lab):
    """'2026:10' -> '2026-10', '2026:Q3' -> '2026-Q3'; None if the cell is not a period label."""
    m = re.fullmatch(r"(\d{4}):(Q[1-4]|0[1-9]|1[0-2])", (lab or "").strip())
    return m.group(1) + "-" + m.group(2) if m else None

def step(p):
    """The period after p."""
    y, s = int(p[:4]), p[5:]
    if s[0] == "Q": return f"{y + (s == 'Q4')}-Q{int(s[1]) % 4 + 1}"
    return f"{y + (s == '12')}-{int(s) % 12 + 1:02d}"

def read_fst(sheets, dec):
    """A first/second/third file -> (rows [[period, first, second, third, latest], ...], 'Last updated on' text or None)."""
    stamp = None
    for r in sheets[0]:
        m = re.match(r"Last updated on:\s*(.+)", (r.get(0) or "").strip())
        if m: stamp = m.group(1).strip()
    data = sheets[1]; head = None
    for i, r in enumerate(data):
        if [(r.get(k) or "").strip() for k in range(5)] == ["Date", "First", "Second", "Third", "Most_Recent"]: head = i; break
    if head is None: raise ValueError("the Date / First / Second / Third / Most_Recent header is not where it was")
    rows = []
    for r in data[head + 1:]:
        p = period(r.get(0))
        if p is None:
            if any((r.get(k) or "").strip() for k in range(5)): raise ValueError(f"unreadable row {r}")
            continue
        rows.append([p] + [num(r.get(k), dec) for k in (1, 2, 3, 4)])
    return rows, stamp

def read_vintages(sheets, dec):
    """The unemployment editions -> rows [[month, first, None, None, latest], ...] for the month just before each
    mid-quarter edition, when that month is the newest one in the edition. Also returns the newest edition's name."""
    data = sheets[0]; H = data[0]
    if (H.get(0) or "").strip() != "DATE": raise ValueError("the DATE header is not where it was")
    cols = sorted(k for k in H if k > 0)
    body = [(period(r.get(0)), r) for r in data[1:] if period(r.get(0))]
    last_col = cols[-1]; rows = []; seen = None
    for c in cols:
        m = re.fullmatch(r"RUC(\d\d)Q([1-4])", H[c].strip())
        if not m: raise ValueError(f"unexpected column {H[c]}")
        yy = int(m.group(1)); year = 1900 + yy if yy >= 65 else 2000 + yy
        if seen is not None and (year, int(m.group(2))) <= seen: raise ValueError("editions are out of order")
        seen = (year, int(m.group(2)))
        want = f"{year}-{[1, 4, 7, 10][int(m.group(2)) - 1]:02d}"
        newest = None
        for p, r in body:
            if num(r.get(c), dec) is not None: newest = (p, r)
        if newest is None or newest[0] != want: continue        # a late report: no first print from this edition
        rows.append([want, num(newest[1].get(c), dec), None, None, num(newest[1].get(last_col), dec)])
    return rows, H[last_col].strip()

def check(sid, rows):
    S = SERIES[sid]
    if len(rows) < S["min"]: raise ValueError(f"{sid}: only {len(rows)} periods")
    if rows[0][0] != S["start"]: raise ValueError(f"{sid}: starts at {rows[0][0]}, not {S['start']}")
    for a, b in zip(rows, rows[1:]):
        if S["kind"] == "fst":
            if b[0] != step(a[0]): raise ValueError(f"{sid}: {b[0]} follows {a[0]}")
        elif not b[0] > a[0]: raise ValueError(f"{sid}: {b[0]} follows {a[0]}")
    for r in rows:
        if r[4] is None: raise ValueError(f"{sid}: {r[0]} has no current value")
        if any(v is not None and abs(v) > S["cap"] for v in r[1:]): raise ValueError(f"{sid}: {r[0]} has a value out of range: {r}")
    have = sum(1 for r in rows if r[1] is not None)
    if have < 0.95 * len(rows): raise ValueError(f"{sid}: only {have} of {len(rows)} periods have a first release")

def guard(sid, old_rows, rows):
    """Refuse a series that lost periods, or that now starts or ends earlier than the one already published."""
    if not old_rows: return
    if len(rows) < len(old_rows): raise ValueError(f"{sid}: {len(rows)} periods, fewer than the {len(old_rows)} already published")
    if rows[-1][0] < old_rows[-1][0]: raise ValueError(f"{sid}: ends at {rows[-1][0]}, before the published {old_rows[-1][0]}")

def build(sid, blob):
    S = SERIES[sid]; sheets = xlsx_sheets(blob)
    if S["kind"] == "fst": rows, stamp = read_fst(sheets, S["dec"]); out = {"rows": rows, "updated": stamp}
    else: rows, ed = read_vintages(sheets, S["dec"]); out = {"rows": rows, "edition": ed}
    check(sid, rows)
    out["url"] = BASE + S["file"]; out["page"] = S["page"]
    return out

def selfcheck():
    assert col_index("A1") == 0 and col_index("Z9") == 25 and col_index("AA10") == 26 and col_index("ABQ2") == 744
    assert num("#N/A", 0) is None and num("", 1) is None and num(None, 1) is None
    assert num("162.0000", 0) == 162 and num("-701.0000", 0) == -701 and num("1.5005", 1) == 1.5 and num("-0.0400", 1) == 0.0 and num("3.3702", 1) == 3.4
    try: num("n.a.", 1); assert False
    except ValueError: pass
    assert period("2026:10") == "2026-10" and period("1965:Q3") == "1965-Q3" and period("Date") is None and period("2026:13") is None
    assert step("2025-12") == "2026-01" and step("2026-09") == "2026-10" and step("2025-Q4") == "2026-Q1" and step("2026-Q1") == "2026-Q2"

    def xlsx(*sheets):   # a tiny workbook with inline strings, the same cell layout the real files use
        b = io.BytesIO(); z = zipfile.ZipFile(b, "w")
        for n, rows in enumerate(sheets, 1):
            x = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            for i, row in enumerate(rows, 1):
                x += f'<row r="{i}">' + "".join(f'<c r="{chr(65 + j)}{i}" t="inlineStr"><is><t>{v}</t></is></c>' for j, v in enumerate(row) if v is not None) + "</row>"
            z.writestr(f"xl/worksheets/sheet{n}.xml", x + "</sheetData></worksheet>")
        z.close(); return b.getvalue()

    # a first/second/third file: values copied, blanks kept blank, the stamp read from the cover sheet
    cover = [["Real GNP/GDP"], ["Last updated on: November 25, 2026"]]
    body = [["Real GNP/GDP (ROUTPUT)"], [], ["Date", "First", "Second", "Third", "Most_Recent"],
            ["2025:Q4", "#N/A", "#N/A", "#N/A", "1.4421"], ["2026:Q1", "1.9901", "1.6227", "2.0897", "2.4917"],
            ["2026:Q2", "1.5005", "1.4838", "2.2197", "2.2197"], ["2026:Q3", "3.3702", "4.2821", "#N/A", "4.2821"]]
    rows, stamp = read_fst(xlsx_sheets(xlsx(cover, body)), 1)
    assert stamp == "November 25, 2026"
    assert rows == [["2025-Q4", None, None, None, 1.4], ["2026-Q1", 2.0, 1.6, 2.1, 2.5], ["2026-Q2", 1.5, 1.5, 2.2, 2.2], ["2026-Q3", 3.4, 4.3, None, 4.3]], rows
    try: read_fst(xlsx_sheets(xlsx(cover, [["Date", "First", "Third", "Second", "Most_Recent"]])), 1); assert False
    except ValueError: pass
    try: read_fst(xlsx_sheets(xlsx(cover, body + [["2026:Q4", "about 2", None, None, "2.0"]])), 1); assert False
    except ValueError: pass

    # unemployment editions: only the newest month of an on-time edition is a first print
    ed = [["DATE", "RUC25Q3", "RUC25Q4", "RUC26Q1", "RUC26Q2"],
          ["2025:06", "4.1000", "4.1000", "4.2000", "4.2000"], ["2025:07", "4.2000", "4.2000", "4.3000", "4.3000"],
          ["2025:08", "#N/A", "4.3000", "4.3000", "4.3000"], ["2025:09", "#N/A", "#N/A", "4.4000", "4.4000"],
          ["2025:10", "#N/A", "#N/A", "#N/A", "#N/A"], ["2025:11", "#N/A", "#N/A", "4.5000", "4.5000"],
          ["2025:12", "#N/A", "#N/A", "4.4000", "4.4000"], ["2026:01", "#N/A", "#N/A", "4.3000", "4.4000"],
          ["2026:02", "#N/A", "#N/A", "#N/A", "4.4000"], ["2026:03", "#N/A", "#N/A", "#N/A", "4.3000"], ["2026:04", "#N/A", "#N/A", "#N/A", "4.3000"]]
    rows, name = read_vintages(xlsx_sheets(xlsx(ed)), 1)
    assert name == "RUC26Q2"
    # 2025 Q4's edition ends in August, not October: it gives nothing. July 2025 was first 4.2 and is 4.3 now.
    assert rows == [["2025-07", 4.2, None, None, 4.3], ["2026-01", 4.3, None, None, 4.4], ["2026-04", 4.3, None, None, 4.3]], rows
    try: read_vintages(xlsx_sheets(xlsx([["DATE", "RUC26Q2", "RUC26Q1"], ["2026:01", "4.3", "4.3"]])), 1); assert False
    except ValueError: pass

    # checks and the shrink guard
    good = [["1965-Q3", 5.2, 5.6, 5.6, 9.2]]
    while len(good) < 240: good.append([step(good[-1][0]), 1.0, 1.1, None, 1.2])
    check("gdp", good)
    for bad in (good[:100], good[:50] + good[51:], [r[:4] + [None] for r in good], good[:-1] + [[good[-1][0], 99.0, None, None, 1.0]], [[r[0], None] + r[2:] for r in good]):
        try: check("gdp", bad); assert False, "a bad series passed"
        except ValueError: pass
    guard("gdp", good, good); guard("gdp", [], good[:3]); guard("gdp", good, good + [[step(good[-1][0]), 1.0, None, None, 1.0]])
    for bad in (good[:-1], [["1965-Q2", 1.0, None, None, 1.0]] + good[:-1]):      # fewer periods; same count but ending earlier
        try: guard("gdp", good, bad); assert False, "a shrunken series passed"
        except ValueError: pass
    print("selfcheck ok")

def main():
    if "--selfcheck" in sys.argv: return selfcheck()
    old = {}
    try: old = json.load(open(OUT))
    except Exception: pass
    old_s = old.get("series") or {}
    series, failed = {}, []
    for sid, S in SERIES.items():
        try:
            new = build(sid, get(BASE + S["file"]))
            guard(sid, (old_s.get(sid) or {}).get("rows"), new["rows"])
            series[sid] = new
        except Exception as e:
            failed.append(sid)
            if sid in old_s: series[sid] = old_s[sid]; log(f"{sid} failed, keeping the last numbers:", repr(e))
            else: log(f"{sid} failed and there is no earlier copy: left out:", repr(e))
        time.sleep(1)
    if not series: log("nothing could be read and there is no earlier file: not writing"); sys.exit(1)
    if "jobs" not in series or "gdp" not in series: log("jobs or GDP is missing and there is no earlier copy: not writing"); sys.exit(1)
    if old_s and json.dumps(old_s, sort_keys=True) == json.dumps(series, sort_keys=True): log("no change" + (f" ({', '.join(failed)} failed)" if failed else "")); return
    out = {"generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "source": {"name": "Federal Reserve Bank of Philadelphia, Real-Time Data Set for Macroeconomists", "url": HOME},
           "series": series}
    with open(OUT, "w") as f: json.dump(out, f, separators=(",", ":"))
    log("wrote", OUT, ", ".join(f"{k} {len(v['rows'])} ({v['rows'][0][0]} to {v['rows'][-1][0]})" for k, v in series.items()),
        f"{os.path.getsize(OUT) / 1024:.0f} KB", f"({', '.join(failed)} failed)" if failed else "")

if __name__ == "__main__": main()
