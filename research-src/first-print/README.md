# First Number, Latest Number

How much the big economic figures change after they are first announced: monthly job growth, quarterly GDP growth,
the unemployment rate and housing starts, each as first published beside the figure now in the source.

Slug, file names and the `fp-` prefix stay `first-print`. The visible title is "First Number, Latest Number": no
figure on the page is final.

- `fetch.py` writes `data/first-print.json` (about 60 KB) from four files of the Philadelphia Fed's Real-Time Data
  Set for Macroeconomists. Standard library only, no key. Run by `.github/workflows/firstprint.yml` once each weekday
  evening. `--selfcheck` runs its tests. Four downloads (under 1 MB in total), about ten seconds.
- `build.mjs` writes `research/first-print.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.

## Source and terms

Federal Reserve Bank of Philadelphia, Real-Time Data Set for Macroeconomists (RTDSM):
<https://www.philadelphiafed.org/surveys-and-data/real-time-data-research/real-time-data-set-for-macroeconomists>

| Series | File (under `/-/media/FRBP/Assets/Surveys-And-Data/real-time-data/data-files/xlsx/`) | Agency behind the figures |
|---|---|---|
| `jobs` | `employ_level_first_second_third.xlsx` | Bureau of Labor Statistics |
| `gdp` | `routput_first_second_third.xlsx` | Bureau of Economic Analysis |
| `starts` | `hstarts_first_second_third.xlsx` | Census Bureau |
| `unemp` | `rucQvMd.xlsx` (every edition, one per quarter) | Bureau of Labor Statistics |

Read on 2026-12-28:

- `robots.txt` disallows only `/404`, `/502`, `/api/`, `/error` and the search pages. The data files are allowed.
- The files download without a key, a cookie or a login, with the project's plain user agent
  (`Mozilla/5.0 market-moods research`). Tested from this Mac only; a GitHub runner has not been tried yet. The site
  sits behind Akamai, so watch the first scheduled run. If it is refused, `fetch.py` keeps the last numbers and logs why.
- The RTDSM page sends questions about permitted use to the bank's "Online Terms of Use and Privacy Notice"
  (`/about-us/privacy-notice`). Its "Appropriate Use" section says, in full: "The content provided on this website
  may be used for informational, educational, and research purposes only. Some of the content on this website may be
  copyrighted. Permission to use such copyrighted material must be obtained from the owner. We do not permit the use
  of our name in any advertising, as an endorsement for any product or service, or for any other commercial purpose."
  It also says: "You may not access this website in a manner that could interfere with or disrupt the site. Without
  limiting the foregoing, you may not engage in excessive access to the website in a way that could adversely affect
  the site for others." The site footer reads "Copyright 2026. All rights reserved." There is no stated open license
  for the data files. (An earlier draft of this file said the terms held no limit on use. That was wrong.)
- What this tool does about it: four small downloads once each weekday; the page credits the bank by name with
  links only as the source, uses no logo, and its footer says it is not affiliated with or endorsed by the bank.
  **The page is built without the consulting firm's promotional credit in the header** (`siteHeader(false, false)`,
  as `congress-trades` does), so the bank's name does not sit beside an advertisement. Keep it that way.
- **Open point for the owner:** whether a free research page on this site counts as "informational, educational, and
  research purposes" is the owner's call before publishing. The figures inside the files are U.S. government
  statistics (public domain); the selection of first, second and third releases is the bank's work, and a Federal
  Reserve Bank is not a federal agency. If a written OK is wanted, the RTDSM page lists the contacts.
- The bank asks researchers to cite Croushore and Stark, "A Real-Time Data Set for Macroeconomists", Journal of
  Econometrics 105 (November 2001), in technical papers. The page's Sources list carries that reference.

Sources looked at and not used by `fetch.py`:

- **ALFRED** (St. Louis Fed). The API needs a key. The keyless chart download
  (`alfred.stlouisfed.org/graph/alfredgraph.csv?id=PAYEMS&vintage_date=...`) answered once and then refused eight
  requests in a row, so it is not dependable and is not used. The one answer (edition of 2020-01-10) gave December
  2019 job growth as +145,000 on first release, the same as the Philadelphia Fed file.
- **BLS news release archive** (`bls.gov/news.release/archives/empsit_*.htm`). Returns 403 to automated readers, so
  first prints could not be compared with the release pages themselves. The BLS public API v1 (keyless,
  `api.bls.gov/publicAPI/v1/timeseries/data/CES0000000001`) gives only current values; it was used once as a check
  (see below).
- **BEA news releases** (`bea.gov/news/...`). Open to the plain user agent. Used once as a check (see below).

## Data (`series.<id>`)

- `rows`: `[period, first, second, third, now]`. `period` is `YYYY-MM` or `YYYY-Qn`. A blank is `null` and is never
  filled in. `now` is the source's `Most_Recent` column: the value in the newest edition the bank had loaded.
- `jobs`: change in total nonfarm payroll employment on the month before, thousands, seasonally adjusted. `first` is
  the change that month's first report gave (the level of the new month minus the level of the month before, both
  from the same edition). Because it is a change, the yearly benchmark revision, which shifts the level of jobs for
  many months at once, does not swamp it.
- `gdp`: real GNP/GDP growth on the quarter before, annual rate, percent, **stored to three decimals**. The bank
  computes it from the dollar levels in each edition, to four decimals; the page does its arithmetic on the stored
  figures and rounds to one decimal only for display. A rate computed from levels can differ by 0.1 from the rate in
  BEA's news release (2011 Q1: 1.7 here, 1.8 announced); the page says so and heads the GDP columns "from levels". `first` is BEA's advance estimate. Real GNP before
  the edition of December 1991, real GDP after; fixed-weight before 1996, chain-weight after.
- `starts`: housing starts, thousands of homes, seasonally adjusted annual rate (a level, not a change).
- `unemp`: unemployment rate, percent. Built by `read_vintages()` from the per-quarter editions (`RUCyyQq`, collected
  on the 15th of February, May, August and November). The newest month in an edition (January, April, July,
  October) is its first print. Only those four months a year are kept: `second` and `third` are always `null`. An
  edition whose newest month is not the expected one (2025 Q4, after the shutdown) gives no row.
- `updated`: the "Last updated on" line of the file's cover sheet. `edition` (unemployment): the newest column name.
- `url`, `page`: the file and the bank's page for the series.

Change detection compares the `series` block only. A no-change run writes nothing.

## Checks in fetch.py

- Each series must have at least a floor number of periods, start where it always has, have no gap between periods,
  a current value in every row, a first release in at least 95% of rows, and no value outside a wide believable range.
- Shrink guard: a series is refused if it has fewer periods than the published one or ends earlier.
- A cell that is not a number, a blank or `#N/A` stops the series. Nothing is guessed.
- One series failing keeps that series' last published block; the others still update. Jobs and GDP must exist.

## Numbers on the page

All arithmetic is in `page.js`, at stored precision, and is named on the page: change = now minus first; "typical" =
median of the absolute changes; "direction changed" = first and now on opposite sides of zero.

Periods left out of every count, median and sentence (the page says which):

- **Not yet revised in the source**: no later release and `now` equal to `first` (unemployment: the newest row). The
  figure "now" is only the first release again, so it is never counted as "same". Drawn as a dashed ring.
- **Fewer than two later editions**: the newest rows whose third release is still blank (unemployment: the newest
  two rows). Named in a "Not counted" sentence under the chart.
- Any period without a first release.
- The headline tiles and Questions 2 and 3 also leave out the newest 12 months (not yet through a yearly review).
  The tile says so, because the table it links to lists every month.

Each chart and table carries a sentence that the newest periods lag the agency, with that series' own file date;
the hero shows one date chip per series. Ties are stated (unemployment's largest change is shared by many months).

The chart cuts its scale when a few periods would flatten the rest (spring 2020). Those are marked with a triangle
at the edge and a label on the chart with the first number ("Apr 2020: -20.5M"); neighbors on the same side share one
mark and one label, and the scale keeps clear air between that edge and the nearest value drawn. All are also listed
in words under the chart.

## How to re-check

- `python3 -B research-src/first-print/fetch.py --selfcheck`, then run it twice: the second run must log `no change`.
- Jobs first prints can be recomputed from the bank's full edition file `employMvMd.xlsx`: in the first column that
  holds a month, that month's level minus the month before. On 2026-12-28 all 742 first prints and current values
  matched. GDP: the same with `ROUTPUTQvQd.xlsx` and `100*((x/x_prev)^4-1)`; 241 of 242 quarters matched, and the one
  difference (current value of 2026 Q3) is the quarterly file being one edition behind the monthly one.
- 16 GDP first prints (2019 Q1, 2020 Q2, 2021 Q1, 2022 Q1 to 2025 Q1) were compared with BEA's advance-estimate
  news releases: all equal. 33 current monthly job changes (2024-02 to 2026-10) were compared with the BLS API
  series CES0000000001: 31 equal; September and October 2026 differ because BLS had already published its next
  report (November 2026) and the bank's file, updated November 9, had not loaded it yet.

## Known limits

- The bank says it updates these files at the end of each month (stamps seen: November 9, 18 and 25, 2026), so the
  newest periods lag the agencies. On 2026-12-28 the jobs file was seven weeks old and BLS had already published
  later figures for September and October 2026. The page says so under each chart and shows each file's date. The
  workflow still runs each weekday: a run with nothing new costs four small downloads and writes nothing.
- "Now" is not final. Recent periods have had less time to be revised.
- First, second or third releases are blank around the 1995, 2013, 2018 and 2025 shutdowns and for a few early GDP
  quarters. The bank's reasons are in its "Documentation: First-, Second-, and Third-Release Values".
- GDP growth computed from levels can differ by 0.1 from the rate in BEA's own release.
- Unemployment is comparable for four months a year only.
- The sentence on the page about the cross-checks ("We compared 16 ... and 31 ...") is fixed text in `build.mjs`.
  Change it if the checks are repeated with different counts.
