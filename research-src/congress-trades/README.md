# What Members of Congress Report Trading

- `fetch.py` writes `data/congress-trades.json` (the page's numbers) and `data/congress-trades/`:
  `filings-<h|s>-<year>.json` (the parsed record: every Periodic Transaction Report read, with its trades),
  `m/<member id>.json` (one member's trades) and `c/<TICKER>.json` (one S&P 500 company's trades). Run by
  `.github/workflows/congresstrades.yml` each weekday evening. `--selfcheck` runs its tests.
- `build.mjs` writes `research/congress-trades.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.
- Needs `pypdf` (pip) to read House PDFs; everything else is the standard library.

## Sources

- House: `https://disclosures-clerk.house.gov/public_disc/financial-pdfs/<YEAR>FD.zip` (index, FilingType P) and
  `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/<YEAR>/<DocID>.pdf`. Typed PDFs are read by column position;
  scanned paper reports (no text) are listed as "filed on paper, not read".
- Senate: `https://efdsearch.senate.gov` — accept the statutory notice (POST `prohibition_agreement=1` with the CSRF
  token), then `/search/report/data/` (report_types [11], filer_types [1], one query per state) and
  `/search/view/ptr/<uuid>/` (HTML table). `/search/view/paper/<uuid>/` reports are images: listed, not read.
- Neither site has a robots.txt (both return 404). Both quote 5 U.S.C. app. 105(c): no unlawful or commercial use
  (news media excepted), no credit rating, no solicitation. The page is free, has no ads, and says so.

## Incremental runs

- Filings already in `filings-*.json` are never downloaded again. Each run reads the House index for this year and last
  year (older years only if missing) and the Senate list from 45 days before the newest Senate report on record.
- `CT_BUDGET` (seconds, default 1200) stops new downloads; the rest wait for the next run. One request every 0.6 s.
- `CT_FULL=1` re-reads every index (not the reports already parsed). To rebuild from scratch, delete
  `data/congress-trades/` (about 4,000 reports, 1.5 to 2 hours; several scheduled runs, or one local run with a large
  `CT_BUDGET`). Local cache: `~/marketmoods-congress-trades/cache` (or `CT_CACHE`) when the folder exists.

## Why data/congress-trades/ is large (~15 MB)

GitHub Actions has no download cache, so the parsed record (`filings-*.json`) must live in the repo: it is what lets a
scheduled run skip the ~4,000 reports already read. `m/` and `c/` are rebuilt from it each run for the page's lookups.

## People

`assign_people()` joins name variants (titles and suffixes dropped; same cleaned last name and state; first names
sharing a word or initial), across chambers. Every join is written to `merges.txt`; read it after changes. `--selfcheck`
fails if two different ids share last name, first initial and state, unless the pair is in `EXCEPTIONS`.
