# A Few Giants and the S&P 500 (slug narrow-market)

- `fetch.py` writes `data/narrow-market.json`: SPY's daily holdings from State Street (xlsx, read with the standard
  library) and Yahoo Finance daily prices for SPY, RSP and each holding. Run by `.github/workflows/narrowmarket.yml` on
  weekday evenings. `--selfcheck` runs its tests; `--full` refetches prices back to 2002 (first run only).
- `build.mjs` writes `research/narrow-market.html` from `page.css`, `page.js` and `../tools-shared/kit.js` (plus the shared
  styles in `../buffett/styles.css` and `../smart-money/page.css`). The page reads the JSON in the browser.

Blocks: `now` (ten largest today), `record` (the page's own day-by-day top-ten share, from the first run on), `funds`
(SPY vs RSP since May 2003), `years` (how many of today's members beat SPY each calendar year: survivorship-biased,
stated on the page), `ytd` (estimated start-of-year weights x total return, with the unexplained remainder).
Completed years before last year are kept from the JSON; each run fetches about two years of prices.
