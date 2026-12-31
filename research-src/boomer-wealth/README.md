# boomer-wealth (DRAFT, not in the hub registry)

Page: `research/boomer-wealth.html`. Data: `data/boomer-wealth.json`. Workflow: `.github/workflows/boomerwealth.yml`.
Build: `node research-src/boomer-wealth/build.mjs`. Fetch: `python3 -B research-src/boomer-wealth/fetch.py` (run `--selfcheck` first).
All sources are US government files, no keys. The script sends the User-Agent `Market Moods research reader (marketmoods.io)` and
pauses 3 s between requests to one host. It never pretends to be a browser.

## Sources (and the terms read)
- Fed Distributional Financial Accounts zip: https://www.federalreserve.gov/releases/z1/dataviz/download/zips/dfa.zip
  Fed web content is public domain; the Fed's robots.txt returns 404. Generations: Silent = born before 1946, Boomer 1946-1964,
  Gen X 1965-1980, Millennial 1981+. Files used: generation levels (+detail, +shares), age levels, wealth-group (`dfa-networth-levels.csv`).
- Census population estimates by single age and sex, vintage 2025: https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/national/asrh/nc-est2025-agesex-res.csv
- Census 2023 national projections, in `.../popproj/datasets/2023/2023-popproj/`: `np2023_a4.csv` (survival ratios), `np2023_d1_mid.csv`
  (projected population: the survival cross-check and people aged 25 to 44), `np2023_d3_mid.csv` (projected deaths of everyone).
- Census Housing Vacancy Survey Table 12: https://www.census.gov/housing/hvs/data/histtab12.xlsx (2025 is 11 months: October was not collected, federal funding lapse; the reader ties this to the asterisk on the chosen year's header).
- Census Annual Business Survey, business owners: https://www2.census.gov/programs-surveys/abs/data/2024/AB2400CSCBO.zip (19 MB, streamed, read on every run; 2024 survey, 2023 data).
- Fed SCF 2025 bulletin tables: https://www.federalreserve.gov/econres/files/scf2025_tables_public_nominal_historical.xlsx, sheet "Table 9 25 %s & medians"
  (the reader asserts it is inside the "Percentage of families holding asset" block, before the medians).
All Census and Fed data above are U.S. federal government works, public domain; cite the agency.

## Labels from the DFA's own documentation
`dfa-data-definitions.txt`: "Unincorporated Business: Proprietors' equity in noncorporate business (Includes non-publicly traded businesses and
real estate owned by households for renting out to others) and equity investment in funding corporations under PPIP". The DFA announcement of
June 18, 2026: the line "Private businesses" was relabeled "Unincorporated businesses" to reflect "the distinction made in the Financial Accounts between
corporate equities, which includes equity of both publicly traded and privately held corporations, and proprietors' equity in noncorporate business."
So: the page calls the business line "unincorporated business and rental property" (shares in privately held corporations are NOT in it) and the
stock line "corporate shares and mutual funds" (listed and privately held, outside retirement plans). The announcements page also says the quarters after
2025Q3 are extrapolated until the next SCF; the page says so.

## Could not be used
- SSA life tables and all ssa.gov pages: 403 to scripts. CDC www.cdc.gov: 403. ftp.cdc.gov NCHS life tables: robots.txt disallows everything, so the tool does not read it.
- ABS owner-age API: needs a key (bulk zip used). data.census.gov tables: JavaScript only. Nonemployer statistics by demographics: no age field.
- SCF inheritance data: microdata only, not read. No government record of what heirs do with inherited homes or businesses. No employees-by-owner-age table.
- Optional extras not read: Census new-home completions, Business Formation Statistics.

## Model (all in fetch.py)
Boomer weight by age on the population date (July 1, 2025): 61-78 count 1, 60 and 79 count 0.5. Moved to the nearest July 1 to the middle of the latest DFA
quarter (`dfa_base`, derived from the data, so no quarter is hard-coded). Census projected survival by sex and single age: SRAT_x in `np2023_a4.csv` is
survival INTO age x, so a person aged a is moved with SRAT_(a+1) (an earlier version read it one age too young; `census_base_check` and `--selfcheck` now guard this).
No migration or births. Wealth: DFA boomer net worth split equally and released at each person's death (individual), or when the last person in the household dies
(household; couples = people minus households, same-age spouses, independent deaths). Homes: HVS owner households by age band times the boomer share of
people in the band. "Busiest years" = every year at least 80% (`BAND_FRAC`) of the highest year; single peak years are not headlines. Sensitivity runs
(boundary ages whole; wealthier boomers dying like people 2 and 4 years younger) are stored in `model.sensitivity` and shown on the page.

## Checks built into every run
`--selfcheck` (33 checks, including the SRAT_(a+1) rule, a toy-world census-base test that fails on a one-age slip, date derivation, reader guards).
`census_base_check`: the projection file's own 2025 population aged 60-79 moved five years against its own 2030 population aged 65-84; `sanity()` fails the run beyond 0.5%.
If any model input (DFA, population, survival, projected population, projected deaths, HVS) fails to load, nothing is written (new Fed numbers never sit beside an old model).
SCF and ABS keep their last block on failure. Status strings and reasons are never written to the file (reasons go to the log), so a failed fetch cannot cause an empty commit.

## Known limits
HVS 2025 is 11 months. ABS counts owners, not firms, and about 48% gave no age; its age groups are not birth years. The household pairing is a rough derivation
(the Fed's 43.1M boomer households vs about 39.7M from the Census table). Equal split ignores concentration (top 10% of all households hold about two thirds).
Survival ratios are projections with assumed longevity gains. The population estimate is about 1.7% above the projection file's own 2025 base for ages 60-79 (the projection was built on older data).
The DFA business line includes rental real estate.

## Re-check dates (the vintage URLs are hard-coded, so a new vintage is never picked up by itself)
No hand-kept tables exist. Re-check by 2027-03-31, then every March: the Census population-estimate vintage (2020-2025 path), the 2023 projections
(a newer set replaces them), the ABS survey year (2024 path), the HVS table, and the SCF edition (next SCF expected for 2028 data). Also re-check the
Census and Fed robots.txt and terms on those dates.
