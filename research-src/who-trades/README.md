# Who Is Trading: Individuals and Professionals

- `fetch.py` writes `data/who-trades.json` (FINRA OTC Transparency, Cboe market volume, CFTC, Yahoo Finance). Run by
  `.github/workflows/whotrades.yml` twice a week. `--selfcheck` runs its small tests. The first run reads every week
  FINRA has (about 20 minutes); later runs re-read only the newest six weeks.
- `build.mjs` writes `research/who-trades.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page reads
  the JSON in the browser, so a data refresh needs no rebuild.
- Hub card: the `who-trades` item in `research-src/hub/registry.json`.

## The five firms

`WHOLESALERS` in `fetch.py`: the firms named as venues on the large retail brokers' SEC Rule 606 reports. Their
non-ATS volume is the stand-in for individuals' trading. It is an estimate: they also trade for professional clients,
and some individual orders go to exchanges. Changing the list changes every number in `flow` and `stocks`; delete
`data/who-trades.json` before the next run so the history is rebuilt on the same list.

## Blocks

- `flow.weeks`: percent of dollars traded on exchanges / in dark pools (ATS) / at the five firms / at other dealers.
  Cboe gives the total and the off-exchange part; FINRA's split is scaled onto it (`gap` = how far FINRA's off-exchange
  total was from Cboe's, percent; weeks beyond `GAP` are dropped).
- `stocks`: latest tier-1 week, S&P 500 companies from `data/companies.json`, shares through the five firms / all shares
  traded (Yahoo). A stock Yahoo does not answer for is left out.
- `futures`: ten markets, weekly net position of leveraged funds, asset managers, dealers and non-reportable (small)
  traders as a percent of open interest; `smallShare` / `microSmallShare` = small traders' share of all positions.

## Futures expiry weeks

Stock-index futures expire on the third Friday of March, June, September and December. `page.js` treats a CFTC report
dated 0 to 4 days before that Friday as an expiry week (computed from the date, so new weeks need nothing). Measured on
the three years in the file (11 complete cases, Dec 2023 to Sep 2026): S&P 500 asset managers move -2.5 to -7.0 points
that week (typical week 0.8) and return the next week 11 of 11 times; S&P 500 dealers +1.3 to +7.8, back 11 of 11;
Nasdaq-100 asset managers -1.4 to -8.9, back 11 of 11. No other market or group was that regular (S&P 500 hedge funds
8 of 11 and smaller than a typical week; Russell, Dow, VIX, Treasuries, currencies and bitcoin nothing clear on
quarterly or monthly cycles). `EXPIRY` in `page.js` lists the treated markets: their tile, rows and sentences use the
latest non-expiry week, history comparisons leave expiry weeks out, charts mark them with open circles and tables tag
them. The data file is unchanged.
