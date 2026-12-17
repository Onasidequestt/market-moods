# What Happens After Earnings

- `fetch.py` writes `data/after-earnings.json`: for each S&P 500 company (`data/companies.json`), every 8-K (or 8-K/A)
  with item 2.02 (results) of about the last three years from SEC EDGAR, and Yahoo Finance daily prices (unofficial chart
  feed). Run by `.github/workflows/afterearnings.yml` each weekday evening. `--selfcheck` runs its tests; `--full`
  ignores the events already in the JSON. Local download cache: `~/marketmoods-after-earnings/cache` (used only if it
  exists). Every run checks the result against `VERIFY` (known reaction days) and writes the score to `verify`.
- `build.mjs` writes `research/after-earnings.html` from `page.css`, `page.js` and `../tools-shared/kit.js` (plus the
  shared styles in `../buffett/styles.css` and `../smart-money/page.css`). The page reads the JSON in the browser.

## Rules (details in fetch.py's docstring and dedupe/release/habit)

- One filing per cluster (filings < 45 days after the cluster's first): most yearly anniversaries, then original over
  8-K/A, then items only 2.02/9.01, then the last. Kept filings < 60 days apart: drop the one without the yearly rhythm;
  if undecided and < 50 days apart, drop the earlier.
- Timing (New York time of acceptance): before 9:30am or a non-trading day -> next open ("f"). 9:30am-3:45pm -> released
  before that morning's open ("d", shown as "Results out by the open on ..."). 3:45pm or later -> after the close, unless
  two thirds of the company's (3+) such filings had the bigger gap that same morning ("h"). BRK-B: release = the
  Saturday on or before the 8-K, first open the Monday ("w").
- Prices: open x adjclose/close; the latest bar only if its last trade was at or after 4pm.
- Event row: `[yyyymmdd first reaction day, b|a, jump, day1, stock +1/+5/+20/+60, SPY +1/+5/+20/+60, days from release
  to reaction, how]`, basis points, from the first day's close; null while a window is open. The page shows stock minus
  SPY as "market-adjusted".
