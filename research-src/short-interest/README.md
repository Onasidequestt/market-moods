# Short Selling, Company by Company

- `fetch.py` writes `data/short-interest.json` from FINRA consolidated short interest (Query API, every cycle since
  Dec 2017) and SEC cover-page share counts (XBRL frames, companyconcept fallback). Run by
  `.github/workflows/shortinterest.yml` after each FINRA publication. `--selfcheck` runs the arithmetic tests.
  Each run re-reads everything (about 2.5 minutes; SEC files are cached in `~/marketmoods-short-interest/cache` locally).
- `build.mjs` writes `research/short-interest.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser (plus `data/who-trades.json` and `data/smart-money.json` for Question 4).

## Blocks

- `dates`, `agg`: every settlement date; median and 90th percentile percent of all shares sold short (`med`, `p90`,
  only when 300+ companies have a share count), median days to cover (`dtc`), all shares short / all daily volume (`agg`).
- `rows`: one per S&P 500 company: `sh` shares short, `adv` FINRA average daily volume, `dtc` (ours, not floored at 1;
  `fdtc` is FINRA's), `pct` of all shares or null (`why`: `classes` = two listed classes, `noshares` = no usable count),
  `c1`/`c3` percent change in shares short since the last report / six reports back, `p1`/`p3` the change in
  percentage points of all shares, `h` = [[pct, dtc]] for the last 48 dates (`hdates`).
