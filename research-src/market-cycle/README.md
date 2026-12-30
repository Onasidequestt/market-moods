# Market Cycles Since 1928: Where Today Sits (slug: market-cycle)

- `fetch.py` writes `data/market-cycle.json` (about 230 KB) from one Yahoo request for daily ^GSPC closes since
  1927-12-30, Robert Shiller's `ie_data.xls` (CAPE; read by a small built-in OLE/BIFF8 reader, no dependencies), the Fed's H.15 monthly download (GS10, TB3MS discount basis, FEDFUNDS), Census building permits (PERMIT), the BLS API v1 (UNRATE, one request a run), the NBER turning-point list kept in `fetch.py` (USREC) and FRED's CSV for BAA only, and FINRA margin debt from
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
  months; FEDFUNDS 1+ point above a year earlier; BAA-GS10 0.5+ point wider than a year earlier; CAPE in the top fifth
  of readings since 1881 up to that month; month-end close below its 10-month average; PERMIT 3-month average 20%+
  below a year earlier; margin debt 30%+ above a year earlier (not in the count).

## Blocks

- `src.spx`: `months`, `close` (month-end), `state` (one letter per month), `bulls`/`bears` ({s, e, d days, g %,
  corr [[high, low, fall %, regained]]}), `cur` (run under way), `now` (state on `last`).
- `src.shiller` (CAPE by month), `src.fred` ({s, v} per series), `src.margin`.
- `a`: per-month condition values `v`, flags `f`, 12-month windows `w`, `stats` (peaks hit, other bull-market months),
  `tally` (count of the seven long-record conditions), `fwd` (next-12-month change by state), `ph` (B bull, P 12 months
  up to a peak, D bear, C current run), `rec` (NBER), `asof` (latest real reading per condition), `gaps` (filled months).
