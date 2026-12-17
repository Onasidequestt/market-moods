# How Many Options Change Hands

- `fetch.py` writes `data/options-activity.json` from OCC (every U.S. options exchange) and Cboe (Cboe Options
  Exchange only, plus Cboe's U.S. equities market volume for shares). Run by `.github/workflows/optionsactivity.yml`
  Tuesday to Saturday. `--selfcheck` runs its tests (one reads a real OCC month and checks it against OCC's own total).
- The first full run reads about 2,400 OCC days and 1,800 Cboe days one by one; it stops after `MAX_DAYS` of each and
  the next run carries on, so a lost JSON rebuilds over two or three runs. Later runs re-read only the newest
  `REFRESH` months. `OA_CACHE=<folder>` keeps past downloads on disk while developing.
- `build.mjs` writes `research/options-activity.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.

## Blocks

- `annual`: OCC yearly table, 1973-2007 (later years are summed from `occ`). Columns year, trading days, equity, index.
  Trading days = OCC total / OCC average daily volume.
- `occ`: OCC daily file summed by month since 2008 (`rows`), the last 260 days (`recent`) and the 15 busiest days
  (`top`, merged run to run). OCC's "equity" means stock and fund options; "index/others" includes a little currency.
- `cp`: OCC calls and puts by month since June 2017 (its daily totals start mid-May 2017).
- `cboe`: Cboe Options Exchange only, by month since July 2012: single-stock, fund (ETP), index and SPX contracts.
  Archive CSVs up to 2019-10-04, then one JSON per day. Cboe changed its categories on 2012-06-11, hence the start.
- `zdte`: the one same-day (0DTE) share Cboe states on its 0DTE page. Undated, no history; stored with the day read
  and kept until the figure changes. If the page changes shape the block keeps its last value and logs it.
- `shares`: shares traded per month since 2010, all venues (Cboe market_history files, same as who-trades).

## Terms

- Cboe's website terms (cboe.com/terms) allow viewing, printing and downloading one copy for personal non-commercial use;
  otherwise the materials may not be copied, reproduced, published or stored without Cboe's prior written consent,
  except as fair use allows.
- OCC's website terms (theocc.com/specialpages/legal/terms-and-conditions) say the services and data may not be
  reproduced, duplicated, copied, sold, resold or otherwise exploited for any commercial purpose.
- Whether to publish these figures is the owner's decision. Nothing here claims the use is permitted.
