# pilots-and-planes

Page: `research/pilots-and-planes.html`. Data: `data/pilots-and-planes.json`. Refresh: `.github/workflows/pilotsandplanes.yml`.
Build the page (only when css, js or text change): `node research-src/pilots-and-planes/build.mjs`.
Refresh data: `python3 -B research-src/pilots-and-planes/fetch.py` (`--selfcheck` first). Stdlib only, no keys.

## Sources (all faa.gov; robots.txt allows /data_research/ and /sites/faa.gov/files)
- FAA U.S. Civil Airmen Statistics workbook (annual): Tables 1, 2, 5, 12, 12a, 13, 17. "Active" = certificate AND valid medical.
  The notes never mention BasicMed. No age block exists for 2024 (the table skips it), so the model uses the pairs that exist.
- FAA General Aviation and Part 135 Activity Survey (annual, chapters 1-3): registered vs active aircraft, aircraft age, use. A sample survey. No 2019 row in Table 1.1.
- FAA Aerospace Forecast, general aviation tables 28 and 30: shown as the FAA's own projection, never mixed into our calculation.
- Hand-kept (handkept.json, page numbers recorded, sums re-added by --selfcheck): FAA Medical Certification Statistical Handbook 2024 (tables 5, 15, 18) and the FAA report to Congress on BasicMed (March 10, 2023).
  RE-CHECK every January and July (the handbook sentence is on printed page 38) for a 2025 handbook (the 2025 URL returned 404 on 2026-12-30). Never type a number not read off the page.

## Not used
- registry.faa.gov (aircraft and airmen registry downloads): returns 403 to scripts. We do not disguise the reader. It would be the place for a count of all certificate holders; neither file has owner birth dates.
- NTSB avdata: Microsoft Access (.mdb) only, not readable with the stdlib, and covers accident pilots only.
- AOPA and other private surveys; FRED; BTS (not examined).

## Model (fetch.py, `model`)
Group: private + sport + recreational pilots aged 50+ at the end of the latest year. Band L at year t to band L+5 at t+5 (pooled, sum over sum). The FAA age tables have a break between the end-2015 and end-2016 counts (found in code: the one-year step where the 55+ bands move most); the early pool keeps only pairs that end before it (the crossing pair is dropped), and the page discloses the break. Recent pairs end 2021-2025; annual keep-rate by fifth root, interpolated, capped at 1. No newcomers. Output: stops per year, a window = years at or above 80% of the peak. The peak is the first year (group only shrinks), so the page speaks of a window, never a peak year. Aircraft illustration scales the same curve by personal-use aircraft per private-type pilot of any age (assumes any pilot is as likely as another to own one); owner ages are NOT public.

## Cannot be answered from public records
Owner ages; certificate holders who are not active; person vs company ownership; aircraft sales and turnover; BasicMed treatment in the counts; what pilots fly (airline vs general aviation); nationality; prices.
