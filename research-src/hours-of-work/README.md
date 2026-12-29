# Prices in Hours of Work (slug: hours-of-work)

- `fetch.py` writes `data/hours-of-work.json` (about 25 KB). Run by `.github/workflows/hoursofwork.yml` on the 9th,
  17th and 29th of each month, and with `--full` on the 21st. `--selfcheck` runs its tests. A normal run takes about
  10 seconds: one BLS request, two Census files, one NCES page.
- `build.mjs` writes `research/hours-of-work.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.
- `minwage.json` is the federal minimum wage by effective date, kept by hand (see below).

## Sources and their terms

| Block | Source | How it is read | Terms |
| --- | --- | --- | --- |
| `bls` | Bureau of Labor Statistics: wage CES0500000008; average prices APU000074714 (gasoline), APU0000708111 (eggs), APU0000709112 (milk), APU0000703112 (ground beef), APU0000702111 (white bread), APU000072610 (electricity), all U.S. city average | Public API v1, `https://api.bls.gov/publicAPI/v1/timeseries/data/`, no key | Public domain; BLS asks to be cited. API v1 limits: 25 requests a day, 25 series and 10 years a request. A normal run sends 1 request, `--full` sends 5. |
| `rent` | Census Bureau, Housing Vacancy Survey, historical table 11A, median asking rent, U.S. | `https://www.census.gov/housing/hvs/data/histtab11.xlsx` | Public domain; cite the Census Bureau. robots.txt allows the path (crawl delay 3 s; we make one request). |
| `home` | Census Bureau and HUD, New Residential Sales, table Q6, median sales price of new houses sold, U.S., quarterly sheet | `https://www.census.gov/construction/nrs/xls/pricereg_cust.xlsx` | Public domain; cite Census and HUD. |
| `nces` | NCES Digest of Education Statistics, table 330.10, public 4-year institutions, current dollars: tuition and required fees (column 5) and tuition, fees, room and board (column 2) | `https://nces.ed.gov/programs/digest/d<yy>/tables/dt<yy>_330.10.asp`; the newest edition that answers is used (2024 edition on 2026-12-28) | Public domain unless marked; cite NCES. robots.txt allows `/programs/digest/`. |
| `min` | Department of Labor, Wage and Hour Division, history of federal minimum wage rates | By hand into `minwage.json` from `https://www.dol.gov/agencies/whd/minimum-wage/history/chart` | Public domain. dol.gov answers 403 to automated readers, so it is not fetched. |

Routes that were checked and are NOT used:

- BLS flat files (`download.bls.gov/pub/time.series/`): 403 to scripts unless the request carries a contact email.
- FRED's keyless CSV: it carries the same BLS series (it was used once, on 2026-12-28, to cross-check the first
  build; every figure matched), but FRED's terms of use forbid storing FRED content in a database or archive, so the
  workflow does not read it.
- A new vehicle: BEA's "average expenditure per new car" is in an underlying-detail table reachable only through
  BEA's keyed API or its interactive tables. Left out.
- A share of the S&P 500: the index level belongs to S&P Dow Jones Indices. FRED may show only ten years; the
  site's market-cycle and narrow-market tools read Yahoo, whose terms do not grant redistribution. Left out.

## Data file

- `wage`: `{start: "1980-01", v: [...], id}` monthly dollars an hour. `min`: `[[effective date, rate], ...]`.
- `items.<key>`: `{start, v, f}`; `f` is `M` (monthly, start `YYYY-MM`), `Q` (quarterly, start `YYYY-Qn`) or `A`
  (school year, start = first calendar year, so 1980 means 1980-81). `null` = the source published nothing for that
  period (October 2025 in several BLS series; it is never filled in). Keys: gas, eggs, milk (from 1995-07), beef
  (from 1984-01), bread, elec, rent (from 1988-Q1), home, tuition, college.
- `digest`: the NCES edition read. `stale`: `{block: {since}}` for a block that could not be refreshed; the page
  shows a notice. The reason is in the run log only, so a repeated failure does not rewrite the file.
- The file is written only when something other than `generated_at` changed.

## How the page computes

- Work time = price / wage. Monthly prices use the same month's wage. Quarterly prices use the plain average of the
  wage in the quarter's three months. School-year prices use the average wage from July to June.
- "Then" = first 12 months (4 quarters, 1 school year) of the item's record; "now" = the latest 12 months
  (4 quarters, 1 school year). Each is the average price over the window divided by the average wage over the same
  periods. At least 9 of 12 months (3 of 4 quarters) must have a price or the item is not shown.
- Minimum-wage view: each month uses the federal rate in force on its first day.
- Bars are scaled to each item's own "then" (same length in every row); they do not compare items.

## Guards in fetch.py

- BLS: answers are laid over the stored months, so a normal run can never lose history; every series must be in
  every answer; the wage must start in 1980-01; values outside a wide believable range stop the block.
- Rent: 1988 Q1 must read 330; at least 150 quarters. Home: 1980 Q1 must read 63,700; the sheet heading is checked.
  NCES: 1980-81 must read 804 and 2,550 and "Current dollars" must be the first block of columns.
- A Census block with more than one figure fewer than the last file's, or an older or shorter NCES table, is refused.
- `minwage.json` out of order or malformed stops the run.

## How to re-check

- `python3 -B research-src/hours-of-work/fetch.py --selfcheck`, then run it twice: the second run prints `no change`.
- Spot-check a store price in the BLS series viewer, `https://data.bls.gov/timeseries/APU0000708111`.
- When Congress changes the federal minimum wage: add a row to `minwage.json`, set `checked`, run `fetch.py`.
- Once a year (NCES usually posts a new Digest table in winter): confirm the workflow picked up the new edition
  (`digest.year` in the JSON) and that column 2 and column 5 of the Public block still mean what they did.

## Known limits (also on the page)

- One wage cannot stand for everyone; it is before taxes and leaves out benefits. It is seasonally adjusted, the
  prices are not.
- The average wage jumps in spring 2020 because lower-paid jobs were lost (a mix effect).
- Rent is asking rent of vacant units, with counting changes in 1989, 1993 and 2002 and a two-month fourth quarter
  in 2025. House prices are for the houses sold, which have changed. College prices are published prices before aid
  and run about two years behind; board was counted differently before 1986-87.
- Bread is priced per pound, not per loaf.
- No judgement words, no score, no forecast: the page says what the numbers show.
