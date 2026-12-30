# Market Cycles Since 1928: Where Today Sits (slug: market-cycle)

- `fetch.py` writes `data/market-cycle.json` (about 230 KB) from one Yahoo request for daily ^GSPC closes since
  1927-12-30, Robert Shiller's `ie_data.xls` (CAPE; read by a small built-in OLE/BIFF8 reader, no dependencies), the Fed's H.15 monthly download (GS10, TB3MS discount basis, FEDFUNDS), the Federal Reserve Board's own monthly credit spread file (GZ, `ebp_csv.csv`, column `gz_spread`, read by header name), Census building permits (PERMIT), the BLS API v1 (UNRATE, one request a run), the NBER turning-point list kept in `fetch.py` (USREC), and FINRA margin debt from
  `data/borrowed-and-cash.json`. Run by `.github/workflows/marketcycle.yml` on weekday evenings. `--selfcheck` runs its
  tests. A full run takes about 70 seconds (mostly Yahoo and the Fed download), so every run rereads everything.
- `build.mjs` writes `research/market-cycle.html` from `page.css`, `page.js` and `../tools-shared/kit.js`.

## Rules (fixed round numbers, not fitted)

- Bear market: daily close 20% below the highest close since the last trough; ends at the lowest close before a 20%
  rise. Rally rule: a 20%+ rise that stays below the bear's starting high and is followed by a lower low (before any
  later rally tops it) is folded into the bear (`ral`); a bear's low is the lowest close between the two bull highs.
  `known_ok` asserts 1929-32 -86.2, 1937-42 -60.0, 2000-02 -49.1, 2007-09 -56.8. The bare 20% list is `strict`.
  Bull market: trough to the next confirmed peak. Correction: a 10%+ fall from the high since the bull began.
- Pre-peak window: the 12 months ending the month before the peak month.
- Price state at a date (12-month = 365 days): pulled back ('f') if 10%+ below the 12-month high close; else rising if that high
  is at most 92 days old; else sideways.
- Conditions (monthly): GS10 < TB3MS; UNRATE 3-month average 0.5+ above its lowest 3-month average of the prior 12
  months; FEDFUNDS 1+ point above a year earlier; GZ credit spread 0.45+ point wider than a year earlier (see below); CAPE in the top fifth
  of readings since 1881 up to that month; month-end close below its 10-month average; PERMIT 3-month average 20%+
  below a year earlier; margin debt 30%+ above a year earlier (not in the count).

## Credit spread rule (changed 2026-12-30)

- It used Moody's Baa yield minus the 10-year Treasury yield, read through FRED. FRED's terms forbid storing its data and Moody's
  is a private company, so the rule now reads the Federal Reserve Board's GZ spread (Gilchrist and Zakrajsek 2012, "Credit
  Spreads and Business Cycle Fluctuations", American Economic Review 102(4)): the simple average, over a large sample of senior
  bonds of U.S. non-financial companies, of each bond's yield minus the yield of a synthetic Treasury with the same cash flows,
  in percentage points, monthly since January 1973. File: https://www.federalreserve.gov/econres/notes/feds-notes/ebp_csv.csv
  (updated monthly; the Board's disclaimer page says information on its website is in the public domain, please cite the Board).
  Only the `date` and `gz_spread` columns are read; the file's `ebp` and `est_prob` columns are not used.
- The bar was re-based, not carried over. 0.5 point on Baa minus GS10 was met in 117 of the 635 months (18.4%) from 1974-01 to 2026-11
  that both series cover. On GZ the 12-month widening that is met in the same share of months lies between 0.441 and 0.444 point;
  it is set to 0.45, which (levels rounded to 2 decimals first, as the code does) is met in 117 of the same 635 months (18.4%). Method: same share of months over the common period, rounded to 0.05.
- Effect (full comparison saved with the build report): the rule's on/off state differs from the old one in 68 of 636 common months (to 2026-12, the last month carried)
  (10.7%), half each way; the two 12-month changes correlate at 0.82. Today it is off on both (GZ 1.08 points, up 0.13 on a year
  earlier). The S&P 500 phases, bull/bear dates and 12-month forward figures do not use the rule and are unchanged. The count of conditions present
  today is 2 either way. Because the series starts in 1973, the count can be made from December 1974 (it was February 1962), so it
  covers 6 bull-market peaks instead of 9 and the spread rule alone covers 6 peaks instead of 11.

## Blocks

- `src.spx`: `months`, `close` (month-end), `state` (one letter per month), `bulls`/`bears` ({s, e, d days, g %,
  corr [[high, low, fall %, regained]]}), `cur` (run under way), `now` (state on `last`).
- `src.shiller` (CAPE by month), `src.fred` ({s, v} per series), `src.margin`.
- `a`: per-month condition values `v`, flags `f`, 12-month windows `w`, `stats` (peaks hit, other bull-market months),
  `tally` (count of the seven long-record conditions), `fwd` (next-12-month change by state), `ph` (B bull, P 12 months
  up to a peak, D bear, C current run), `rec` (NBER), `asof` (latest real reading per condition), `gaps` (filled months).
