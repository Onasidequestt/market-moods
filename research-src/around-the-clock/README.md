# The Market Around the Clock

- `fetch.py` writes `data/around-the-clock.json` (Yahoo Finance: SPY daily, E-mini S&P 500 futures hourly). Run by
  `.github/workflows/aroundtheclock.yml` after each trading day. `--selfcheck` runs its small tests.
- `build.mjs` writes `research/around-the-clock.html` from `page.css`, `page.js` and `../tools-shared/kit.js`
  (plus the shared styles in `../buffett/styles.css` and `../smart-money/page.css`). The page reads the JSON in the
  browser, so a data refresh needs no rebuild.
- Hub card: the `around-the-clock` item in `research-src/hub/registry.json`.

## The five windows (New York time)

after 4pm-6pm (and weekends, holidays) · asia 6pm-3am · europe 3am-8am · pre 8am-9:30am · us 9:30am-4pm.
The day's total and `us` come from SPY's open and close with the dividend added back; `after`, `asia`, `europe` from
futures prices on the hour; `pre` is what is left of SPY's overnight move. So a day's windows always add to SPY's move.

A night that cannot be split (a futures price is missing, the futures series jumps between two hours, or futures and SPY
disagree over the whole day: that is the quarterly contract roll-over) is carried whole in the last column and listed in
`clock.skipped`. Yahoo serves about two years of hourly prices; days already in the file are kept, so the record grows.
