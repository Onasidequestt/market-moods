# Companies Buying Their Own Shares

- `fetch.py` writes `data/buybacks.json` from SEC XBRL company facts (one file per S&P 500 company,
  `data.sec.gov/api/xbrl/companyfacts/CIK##########.json`), joined with this site's `data/companies.json` (market value)
  and the insiders tool's `data/insiders.json` + `data/insiders/<TICKER>.json`. Run weekly by
  `.github/workflows/buybacks.yml`. `--selfcheck` runs the arithmetic tests. About 500 SEC requests per run (5-8 minutes
  with no cache; cached in `~/marketmoods-buybacks/cache` locally, or `BB_CACHE`).
- The XBRL frames API was tried first and is not enough: frames hold only periods matching a calendar quarter, while
  10-Q cash flows are year-to-date, so second- and third-quarter frames list only ~130 companies.
- `build.mjs` writes `research/buybacks.html` from `body.html`, `page.css`, `page.js` and `../tools-shared/kit.js`.
  The page reads the JSON in the browser, so a data refresh needs no rebuild.

## Blocks

- `quarters`, `agg`: calendar quarters since 2015Q1; `agg.buy`/`agg.div` in billions for a fixed set (`agg.set`) of
  companies with every quarter known.
- `hq`: the last 20 calendar quarters. `rows`: one per company (CIK; extra listed classes in `also`): `cap` market value
  ($M; where two classes are listed, each carries the whole company's value, so the larger one is used, never the sum), `q` = [[buybacks, dividends, cash from operations] in $M per `hq` quarter, null = gap], `sc` shares (millions)
  at the last count inside each quarter, `b4`/`d4`/`s4` the four latest reported quarters (`b4q` when they end before
  `lastQ`), `b20`/`s20` five-year sums, `sh5` five-year % change in shares (`shThen`, `shNow`; `shWhy` when blank),
  `fy` fiscal year-end month, `tag` when the buyback tag is not PaymentsForRepurchaseOfCommonStock,
  `ins` = [[quarter, start, end, buybacks $M, sellers, $ sold, $ sold under 10b5-1, buyers, $ bought, sellers that are firms]].

## Rules

Quarter = YTD minus the previous YTD with the same start (latest filing wins for each period); tags merged by priority per
period; a line absent from a filed cash-flow statement is zero; a negative derived payment is dropped; a fiscal quarter goes
to the calendar quarter of (end - 45 days), the later of two colliding quarters moves on one. Split jumps near a whole
ratio are adjusted; other jumps of 40%+ cut the share record. `PRED` maps new holding-company CIKs to their predecessors.
