# When Insiders Buy and Sell

- `fetch.py` writes `data/insiders.json` and one file per company, `data/insiders/<TICKER>.json` (last 12 months of
  trades, read by the page's company lookup). Sources: SEC Insider Transactions Data Sets (quarterly zips), EDGAR daily
  form indexes plus each Form 4 filing for the weeks since the newest zip, SEC company_tickers.json. Run by
  `.github/workflows/insiders.yml` each weekday evening. `--selfcheck` runs its tests.
- `build.mjs` writes `research/insiders.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page reads the
  JSON in the browser, so a data refresh needs no rebuild.

## What counts

Form 4 and 4/A rows with transaction code P or S, of common stock (`is_common`), acquired (P) or disposed (S). Rows of
one code in one filing add into one trade. A joint filing counts once, under its first owner. A 4/A replaces earlier
trades of the same code by the same owner, company and period of report. A sale is "planned" when the filing ticks the
10b5-1 box (`aff10b5One`, newer forms) or a footnote on that row or the remarks mention 10b5-1.

## Incremental runs

- `monthly`: months older than the 13-month window are frozen (`state.frozenThru`); a run re-reads only the quarterly
  zips that reach into the window (about five, ~45 MB).
- EDGAR: `state.edgarDays` lists days already read; their trades live in the company files and are reloaded from there.
  A run reads new days for at most `INS_BUDGET` seconds (default 1200) and leaves the rest for the next run. When a new
  quarterly zip appears, EDGAR days inside it are dropped and the zip takes over.
- To rebuild from scratch, delete `data/insiders.json` and `data/insiders/` (first run: about 15-25 minutes with no cache;
  `INS_BUDGET=2400` lets it finish in one go).
- Local cache: `~/marketmoods-insiders/cache` (or `INS_CACHE`) when the folder exists; GitHub Actions has none.
