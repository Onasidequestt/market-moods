# Tariffs: What Is Being Charged, and What Has Changed

- `fetch.py` writes `data/tariffs.json` (about 205 KB). Run by `.github/workflows/tariffs.yml` on Tuesdays and Fridays,
  plus a deeper run on the 16th. `--selfcheck` runs its tests. A source that fails keeps its last numbers and the
  reason is stored under `stale` and shown at the top of the page.
  - The file is rewritten only when a number changed. File dates (`trade.lm`) and the run time are not numbers.
    A month is re-read only when its zip changed size or its file time moved by more than 15 minutes (Census
    servers report times a few seconds apart for the same file).
  - The size and date of each file already read are also kept in a small file outside the repository
    (`TARIFFS_STAMPS`, default `~/.cache/market-moods/tariffs-stamps.json`; the workflow keeps it in the runner
    cache). When Census reposts a month with the same numbers, only that file changes: nothing is committed or
    deployed, and the month is not read again next run. An entry counts only while the month's numbers match the
    ones it was written for. If the file is lost, such a month is read once more and nothing else happens.
  - Treasury, the Census exhibit file, the Fed G.17 download and BLS are read first. Trade months are saved one at a time. After `--budget` minutes (default
    40) no new month is started; the months not reached are written to `trade.todo` and the next run, deep or
    not, continues there. After the June annual revision a full catch-up takes about three runs. Until it is done
    the page mixes revised and unrevised months.
  - One month that cannot be read does not lose the others; it is retried next run and the page shows a notice.
  - `TARIFFS_CACHE=<dir> fetch.py --from 2017-01 --budget 0` recomputes every month from saved files without
    the network (needed after changing `GROUPS`, `SUBS` or `COUNTRIES`).
- `build.mjs` writes `research/tariffs.html` from `page.css`, `page.js`, `../tools-shared/kit.js` and `actions.json`.
  The page reads the JSON in the browser, so a data refresh needs no rebuild. **`actions.json` is written into the
  page at build time: after editing it, run `node research-src/tariffs/build.mjs`.**
- `actions.json` is the hand-kept list of tariff actions, the dated lines drawn on the charts (`marks`), other
  countries' tariffs (`abroad`), the Federal Reserve estimates, the plain explanation of each law (`laws`) and the
  four-line "What applies now" list near the top of the page (`summary`). Its `checked` date is shown prominently.
  The build stops if a `summary` line names an action that is gone or a count that no longer holds.
- `check_actions.py` re-opens every source in `actions.json` and looks for the quote or quotes stored beside it.
- Card layout: cards in a row share one height. The in-force group is laid out as one full-width card plus rows of
  three (13 cards). If the number of cards changes, look at the page at 1440, 1024 and 768 wide; `group()` in
  `build.mjs` holds the rule, and the order in `actions.json` is the order on the page.

## Sources and terms

- **Census Bureau monthly trade files** (`census.gov/trade/downloads/<year>/Merch/im_m/IMDB<yymm>.ZIP` and
  `ex_m/EXDB<yymm>.ZIP`), listed at census.gov/foreign-trade/data/dataproducts.html. Public domain, no key. Posted
  from January 2017 on, so the history starts there. Each zip is 100 to 300 MB; `fetch.py` reads the zip directory and
  pulls only the summary files by HTTP range request (about 3 MB a month, plus about 32 MB for the export detail file
  from 2024 on). The Census **trade API now requires a key for every request** (it redirects to `missing_key.html`), so
  it is not used. If the owner registers a free key, the same numbers could be read from the API instead.
  Census servers answer 404 now and then for files that exist, and the cache in front repeats the 404; `census()`
  retries, last with a throwaway query string. A month that still fails is tried again on the next run.
- **Treasury Fiscal Data API** (Monthly Treasury Statement table 4, Daily Treasury Statement). Open data, no key.
- **BLS public API v1**: no key; 25 requests a day per address, 25 series and 10 years per request. We send one request
  a run. BLS asks users of the API to state that BLS.gov cannot vouch for data or analyses after retrieval: the line is
  in the Sources box on the page. Keep it.
- **Census `exhibit_history.xlsx`** (seasonally adjusted, balance-of-payments basis, 1992 on) for goods exports, imports and balance, and the **Federal Reserve Data Download Program** G.17 table 4 (`IP.GMF.S`, manufacturing NAICS) for factory output. FRED is not used.

## Blocks in data/tariffs.json (money in millions of dollars)

- `trade.months`, `trade.imp.tot` (`con` imports for consumption, `dut` calculated duty, `dv` dutiable value, `gen`
  general imports), `trade.imp.cty` (24 named countries plus "All other countries": they add up to the total),
  `trade.imp.eu` (the 27 EU countries together; overlaps the country rows, never add it to them), `trade.imp.grp`
  (16 product groups by tariff-code prefix, `GROUPS` in fetch.py: they add up to the total), `trade.imp.sub`
  (named parts of a group, `SUBS` in fetch.py: computers and computer parts inside electronics). `trade.exp` the same for
  total exports, plus `goods` (single goods such as soybeans, with exports to China from 2024 on) and `china.grp`.
  `trade.lm` holds each month's file size and time, which is how a revised month is noticed. `trade.todo` lists
  months a cut-short run still has to re-read.
- `treasury.mts`: month -> [gross receipts, refunds, net] for the "Customs Duties" line. `treasury.dts`: latest daily
  month-to-date customs deposit.
- `bop`: seasonally adjusted goods exports, imports, balance; `bop.ip` factory output index.
- `bls`: import price indexes, CPI series and manufacturing jobs from January 2024. `null` = not published (October 2025 CPI).

The rate charged at entry = `dut / con`. It is the Census Bureau's estimate of duty calculated at entry, before
refunds and without antidumping and countervailing duties; the page never calls it the rate "paid". `fetch.py` refuses a month whose country file and product file disagree.

## How to re-check the list of tariff actions

Do this at least once a month, and whenever a tariff change is in the news. Nothing here is automatic.

1. Run `python3 research-src/tariffs/check_actions.py`. Every line should say FOUND. MISSING means the page loaded but
   the quoted words are gone: read the page. FAILED means the site refused a script (congress.gov, canada.ca, usda.gov
   and stlouisfed.org do): open those links in a browser, or run with `TARIFFS_SCRAPER=http://localhost:3002`.
   This only proves the old sources still say what they said. It cannot find new actions.
2. Look for new actions since the `checked` date:
   - Federal Register, presidential documents and USTR notices, newest first:
     `https://www.federalregister.gov/api/v1/documents.json?conditions[term]=tariff&conditions[type][]=PRESDOCU&order=newest`
     and the same with `conditions[agencies][]=trade-representative-office-of-united-states`.
   - White House presidential actions (a proclamation appears there days before the Federal Register).
   - CBP: cbp.gov/trade/programs-administration/trade-remedies and its CSMS messages.
   - Court of International Trade slip opinions (cit.uscourts.gov) and its page on the refund class action.
   - Congressional Research Service R48435 and IF12595 as a cross-check and a map, never as the only source.
3. For each change, edit `actions.json`: rate, `started`/`ended`, `status`, `status_text`, and a source with a short
   exact quote in `q` (one quote or a list). Statuses: `in_force`, `struck_down`, `expired`, `refunds`, `paused`,
   `proposed`, `scheduled`. Groups: `now`, `ended`, `refunds`, `waiting`. `law_id` points into `laws`; put anything
   specific to the action in `law_note`. Then re-read the four `summary` lines and the chart `marks`. If an item cannot be confirmed in a primary source, leave it out.
4. Known dates to watch (as of the last check): lumber and furniture rates rise and the Nicaragua tariff goes to
   10% on January 1, 2027; anthracite coal tariff starts January 11, 2027; the pause on China ship fees and the China exclusions end January 9, 2027;
   comments on the proposed "excess capacity" tariffs (14 economies) close January 5, 2027, hearings from
   January 25; drone components step February 9, 2027. Court cases with no ruling at the last check: the class
   actions against the 60-economy Section 301 tariffs and the Section 338 Canada tariffs, the appeal on the
   Section 122 surcharge, and any appeal of the December 18, 2026 refund class order.
5. Set `checked` to today's date, run `node research-src/tariffs/build.mjs`, and look at the page.

Left out on purpose because a rate or status could not be confirmed in a primary source: the quartz countertop
safeguard (its rates sit in an annex published as an image), the EU's suspended counter-tariffs (confirmed only by a
member state's customs page), Congressional Budget Office estimates (cbo.gov refused automated reading), the
individual rates of China lists 3 and 4A, and the proposed "excess capacity" rates for economies other than China
(read only as headline figures). The goods lists for the Section 338 Canada tariffs are page images in the Federal
Register; the card's description of the goods rests on the Congressional Research Service report. The USDA report
on China opens only through the scraper (`TARIFFS_SCRAPER`), not through a plain script.

## Wording rules for this page

Measured, not causal: "since", "at the same time", never "because of the tariffs" unless an official source says so
and is quoted. No forecasts. Politically neutral: actions are named by date, law and rate. Compare the same months of
different years, or use seasonally adjusted series, and say which.
