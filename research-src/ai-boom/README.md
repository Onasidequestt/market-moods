# The AI Build-Out, Measured (`ai-boom`)

- `fetch.py` writes `data/ai-boom.json` (about 130 KB). Run `python3 -B research-src/ai-boom/fetch.py [--selfcheck]`.
  Weekly via `.github/workflows/aiboom.yml`. A cold run is about 500 SEC requests (0.4 s apart) plus about 500 Yahoo
  requests (0.3 s apart), roughly 6-8 minutes; locally everything is cached in `~/marketmoods-ai-boom/cache` (`AIB_CACHE`).
- `build.mjs` writes `research/ai-boom.html` from `body.html`, `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.
- `companies.json`: the AI list, its inclusion rule, layers, and the reason for each company. Edit by hand.
- `facts.json`: hand-checked quotes from filings and publications (customer concentration, private-company stakes,
  leases not yet commenced, Apollo/NASA anchors, history notes). Read on the date in `read`; update when a newer filing
  replaces one. The fetcher copies it into the JSON unchanged. `scale` holds the per-household and banknote anchors
  (Census P60-286 median income, BEP note weight).
- `hsus.json`: static series hand-read from Historical Statistics of the United States, Colonial Times to 1970 (Census,
  1975; scanned PDF, chapters Q and S): Q 565 aircraft built, Q 585 domestic airline passenger-miles, Q 329 railroad miles
  built, S 44 electricity produced, S 109 homes with electric service. Each series carries its table number, printed
  page and PDF link. The fetcher copies it into the JSON as `hsus`. It never changes; re-read the scan to correct it.

## Blocks

`sec` (quarters, per-company quarterly lines in $M for the listed companies, `all` = every S&P 500 company
[symbol, name, sector, market value $B, capex 4q $M, revenue 4q $M, last quarter], `sp` = fixed-set S&P 500 capex),
`bea` (quarterly and annual NIPA series by BEA code), `census` (monthly construction, $B annual rate), `eia`, `cities`,
`hsus` (static history), `mkt` (estimated month-end market values, $B, by layer, and the gain since Nov 2022), `facts`, `layers`, `rule`.

## Rules

Quarter derivation copies research-src/buybacks/fetch.py (year-to-date differences, latest filing wins, calendar
placement by end - 45 days, a fiscal year whose quarters do not add up is dropped). A cash-flow line absent from a filed
statement is zero (also when the company never uses the tag: Microsoft has no tagged debt issuance, Amazon pays no
dividend). A company whose tag stops (Equinix capex after Q1 2026, Digital Realty's whole file after Q1 2026) shows blanks,
never zeros, and is left out of totals that need it. Debt = the largest of LongTermDebt, LongTermDebtNoncurrent,
LongTermDebtAndCapitalLeaseObligations, DebtLongtermAndShorttermCombinedAmount on the latest date. Two share classes of
one company (Alphabet, Fox, News Corp) are counted once, with the larger listed value: the site list gives each class the
whole company's value. New shares sold = ProceedsFromIssuanceOfCommonStock plus the preferred
lines (convertible preferred, preferred and preference stock): Alphabet's 2026 mandatory convertible preferred is in it.
Cities: `us` is the sum of the 50 states and D.C. in the same Census file. Past market value = today's value x price then / price now (share-count changes ignored).

## Terms of use, as read on 2026-12-17

- SEC: "All Government-created content on sec.gov and EDGAR public filing content are free to access and reuse"
  (sec.gov webmaster FAQ). Fair access: no more than 10 requests a second (sec.gov/privacy.htm); we use under 3.
- BEA: U.S. government work, public domain; no reuse restriction found on bea.gov. Data read directly from BEA's own
  flat files (apps.bea.gov/national/Release/TXT/), not FRED.
- FRED: NOT used. Its terms forbid republishing or compiling FRED content without permission, so every economic series
  comes from the originating agency instead.
- Census: public data; API terms allow retrieving and displaying data (census.gov/data/developers/about/terms-of-service).
  We download the published xlsx and csv files, no API key.
- EIA: "U.S. government publications are in the public domain ... You may use and/or distribute any of our data"
  (eia.gov/about/copyrights_reuse.php); attribution "Source: U.S. Energy Information Administration" is on the page.
- Yahoo Finance: its terms bar automated collection and commercial reuse. It is used here, as by other tools on this
  site, only to compute share-of-market estimates; no Yahoo prices are shown. Flagged for the owner.
- The Planetary Society (Apollo cost) and the Congressional Research Service (NASA budget): one short attributed figure
  each, linked. Smithsonian (aviation) and Richmond Fed (telecom): one short quote each, linked.
- Historical Statistics of the United States: a U.S. government (Census Bureau) publication, public domain.
- BEP (banknote weight) and NASA: U.S. government pages, public domain; one figure each, linked.
