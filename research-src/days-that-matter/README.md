# Announcement Days (slug: days-that-matter)

- `fetch.py` writes `data/days-that-matter.json`: event dates from the Federal Reserve's FOMC calendars and the BLS
  archives of Employment Situation and CPI releases (plus the BLS schedules and the FOMC calendar for coming dates),
  prices from Yahoo Finance (SPY daily since 1993, E-mini S&P 500 futures hourly for about two years).
  Run by `.github/workflows/daysthatmatter.yml` after each trading day. `--selfcheck` runs its tests; `--verify` checks
  30 dates spread over the years against the release documents themselves; `--fallback` also rewrites `fallback.csv`.
- `fallback.csv` is a hand-checkable copy of every event date with the page it came from. It is used only when the
  official pages and the dates already in the JSON are both unavailable.
- `build.mjs` writes `research/days-that-matter.html` from `page.css`, `page.js` and `../tools-shared/kit.js`
  (plus `../buffett/styles.css` and `../smart-money/page.css`). The page reads the JSON in the browser.

Rules: Fed decision day = last day of each scheduled meeting (the heading wins over the statement link, which is wrong
once, June 2007). Unscheduled Fed announcements (`fedx`) are kept out of both groups. A release on a market holiday
counts on the next trading day. Days whose Yahoo open is a copy of the close (wide range) keep their whole-day move but
not the overnight/daytime split (`noSplit`).
