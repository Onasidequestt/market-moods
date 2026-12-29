# The Fed's Forecasts, and What Happened

- `fetch.py` writes `data/fed-forecasts.json` (about 70 KB): every Summary of Economic Projections since October 2007
  (77 rounds through December 2026) and the result for each year, measured the way the Fed defines each projection.
  Run by `.github/workflows/fedforecasts.yml`: on the afternoons the Fed publishes a round, every Friday for the
  results, and once a month with `--full`. `--selfcheck` runs its tests. `FF_CACHE=<dir>` keeps downloads for development.
  A normal run takes about 10 seconds (calendar page, the latest two rounds, one 35 MB BEA file, one BLS request);
  `--full` reads all 80 Fed pages again in about a minute.
- `build.mjs` writes `research/fed-forecasts.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.

## Sources and their terms (read 2026-12-28)

- **Federal Reserve Board**, federalreserve.gov. Table 1 and the dot chart of each round:
  `monetarypolicy/fomcprojtabl<yyyymmdd>.htm` from 2013 (one page is spelled `fomcprojtable20220316.htm`), and the
  Summary of Economic Projections inside the minutes, `monetarypolicy/fomcminutes<yyyymmdd>ep.htm`, for 2007 to 2012.
  For 2012 the dot chart comes from the `fomcprojtabl` page; December 2012 has none. New rounds are found on
  `monetarypolicy/fomccalendars.htm`. Board content is in the public domain; the Board asks to be cited
  (federalreserve.gov/disclaimer.htm). The site has no robots.txt (it answers 404). We use the same manners as
  `fed-statement/fetch.py`: the user agent `Mozilla/5.0 market-moods research`, one request at a time, 0.4 s apart.
- **Bureau of Economic Analysis**, `apps.bea.gov/national/Release/TXT/NipaDataQ.txt`, the flat file `ai-boom/fetch.py`
  also reads. Series A191RX (real GDP, chained dollars, table 1.1.6), DPCERG (PCE price index, table 2.3.4) and
  DPCCRG (the same without food and energy). U.S. government work, public domain; no reuse restriction on bea.gov.
- **Bureau of Labor Statistics**, public API v1, series LNS14000000 (unemployment rate, seasonally adjusted). No key;
  25 requests a day per address and 10 years per request. We send one request a run (two on the very first run, to
  reach back to 2007). BLS asks API users to state that BLS.gov cannot vouch for data or analyses after retrieval:
  the sentence is in the Sources box on the page. Keep it.
- **The federal funds target at each year end** is read from `data/fed-statement.json`, which
  `research-src/fed-statement/fetch.py` builds from the Fed's statements. If that file changes shape, `build_ffr` here
  must follow.
- **FRED is not used.** The task allowed its keyless CSV, but FRED's terms of use (fred.stlouisfed.org/legal/terms)
  forbid storing, caching or archiving FRED content and putting it in "any database, compilation, archive, cache, or
  other medium", and ask users not to scrape. `ai-boom/README.md` reached the same reading. Every result here
  comes from the agency that produces it.

## The JSON

- `sep`: one entry per round. `d` the day the meeting ended, `url` the page table 1 was read from, `v` the table:
  `v[variable][year or "lr"] = [median, central tendency low, high, range low, high]`, as printed. `median` is null
  before September 2015 (the Fed printed none). Variables: `gdp`, `un`, `pce`, `core`, `ffr` (`ffr` in table 1 from
  September 2015). `lr` is the longer-run column.
- `sep[].dots` (January 2012 on, except December 2012): `mid[year] = [middle dot, participants, lowest dot, highest dot]`,
  worked out from the dot chart's table. `step` is 0.25 through June 2014, when the dots were drawn to the nearest
  quarter point and a dot at 0.25 stood for the 0 to 0.25 range, and 0.125 after. Where table 1 prints a funds-rate
  median, the run fails for that round unless the middle dot agrees with it to within rounding.
- `bea`: `gdp`, `pce`, `core`: `year -> [percent to one decimal, to two decimals]`, fourth quarter over fourth
  quarter, from index levels. `through` is the latest quarter in the file.
- `bls.un`: `year -> [average of October to December to one decimal, to two decimals, months used]`. `gaps` lists months
  BLS shows with no value (October 2025: the survey was not run). Such a month is left out and the count is 2.
- `ffr.ffr`: `year -> [midpoint, low, high, date of the statement that set it]`, only for years that have ended.
- `stale`: `{block: reason}` when a source failed and its last numbers were kept. The page shows a notice.

Each round from January 2012 on (except December 2012) also has `act`: `{variable: {year: value}}`, the "Actual"
row of the data tables under the Fed's figure 1 on the same page. It is the result for each of the last five years
as the Fed knew it at that round. `fetch.py` reads it only when the table's central tendency for the round's own
year equals table 1 for that variable, so a changed table order is refused, not guessed. The page calls the value
from the first round held in the year after "the result as first printed by the Fed" (growth, inflation and
unemployment for 2011 on; core inflation for 2020 on). No first figure is rebuilt from any other source.

## How the page uses it

- The forecast followed is the median. Before September 2015 the page uses the midpoint of the central tendency,
  drawn hollow and marked `*`, and says it is our arithmetic. For the funds rate it uses the middle dot, which is
  exact (4.125) where table 1 is rounded (4.1).
- "One year ahead" = the last round of the year before (October or November from 2007 to 2011, December since).
  "Two years ahead" = the last round of the year before that.
- Gap = result minus forecast, in percentage points. No gap is called good or bad anywhere; the gap chart uses blue and
  violet, never red and green. Keep it that way.
- Funds-rate gaps start with the December 2014 forecast. The quarter-point dots of 2012 to mid-2014 are shown in the
  year view (hollow, marked `†`) but not used for gaps, because a dot at 0.25 cannot be told from a forecast of the
  0 to 0.25 range.
- A year with no published fourth quarter has no result: the page shows the forecast path and says the result is not in.

## How to re-check

- `python3 research-src/fed-forecasts/fetch.py --selfcheck`, then run it twice: the second run must print `no change`.
- `--full` prints a `note:` line whenever a table's "previous projection" row differs from the round before's own
  table. Every table repeats the round before, so this compares each number with a second copy typed by the Fed.
  Three notes are expected, all in 2012 minutes pages, and in all three our stored value matches the Fed's PDF:
  April 2012 core 2014 range (1.7 to 2.2), June 2012 longer-run unemployment range (4.9 to 6.3), June 2012 core 2014
  range (1.5 to 2.2). A new note means a new typo on one side: open the PDF and see which.
- Figure 1 of each `fomcprojtabl` page carries the same medians, central tendencies and ranges as table 1 in a
  separate table. On 2026-12-28 all 882 cells from 2012 on agreed with the JSON after one correction (below).
- The December 2026 figure 1 also prints the Fed's own "Actual" values for 2021 to 2025. All 20 matched ours.

## Known limits

- **One correction, in `CORRECTIONS`.** The minutes page for April 2012 prints the 2012 unemployment range as
  7.8 to 8.6; the Fed's release for that day (PDF and figure 1) says 7.8 to 8.2. We use 8.2. If the Fed fixes its
  page the correction stops applying by itself.
- Results are current, revised figures. BEA revises GDP and PCE prices every year and at times further back, so a gap
  here can differ by a tenth or more from one computed with the numbers known at the time. The page says so.
- The Fed's pages for past years do not link the projection tables, so the dates of the 77 rounds through 2026 are
  listed in `ROUNDS`. Rounds after that are found on the calendar page and then stay in the JSON with their address.
  If the Fed renames its pages, a new round will fail to load, the last file is kept and the log says why.
- The file is never replaced by one with fewer rounds or fewer result years (`shrank`).
- The 2026 funds-rate result appears on the first run after December 31; GDP and inflation for a year appear with
  BEA's first estimate of the fourth quarter, at the end of January.
- March 2020 has no round (the Fed cancelled it).
- Results are today's revised figures. The page says so beside the tiles, the gap chart and each table, shows the
  Fed's first printed figure where one exists, and gives the average gap both ways for the years that have both.
- Averages mix midpoints (forecasts made before September 2015) with medians. The page gives the counts and a
  median-years-only average beside each.
- Funds-rate dots from 2012 to mid-2014 were rounded to the nearest quarter point: a dot at 0.25 stood for a target
  range of 0 to 0.25. The Fed's page for the December 2012 round is no longer online, so it has no dots.
- With an even number of officials the middle dot is the average of the two middle dots (3.4375, shown as 3.44).
