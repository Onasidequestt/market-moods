# Who Owns the U.S. Stock Market

- `fetch.py` writes `data/who-owns.json` (about 50 KB) from the Fed's Z.1 zip, the same file `foreign-holders/fetch.py`
  reads: table F51.1.s (corporate equities, holders; numbered L.224 before June 2026) and table S1M.e.b (household
  balance sheet with equity detail; B.101.e before June 2026). Run by `.github/workflows/whoowns.yml` around each
  quarterly release. `--selfcheck` runs its tests. One download, under a minute.
- `build.mjs` writes `research/who-owns.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page reads
  the JSON in the browser, so a data refresh needs no rebuild.

## Data (`z1` block, all values in millions of dollars as published)

- `q`: period labels. Year-end only from 1945 to `annualUntil` (1951 Q4), quarterly after that.
- `total`: line 35, all holders. `groups`: the page's seven groups (hh, mf, etf, pen, ins, row, other); `GROUPS` in
  fetch.py maps each of the 22 holder lines to one group. The fetch fails (and keeps the last file) if the groups do
  not add up to the total in every period.
- `parts`: the single lines inside pen, ins and other. `memo`: latest publicly traded, closely held and foreign issues.
- `hh`: `both` = directly and indirectly held equities (LM153064475), `fa` = household financial assets,
  `pctFA` = the Fed's published percentage (FL153064486), `latest` = the indirect routes in the latest quarter.

## Notes

- The foreign figure (`groups.row`, LM263064105) and the total are the same series the foreign-holders page uses, so
  the two pages show the same foreign share.
- Hedge funds have their own line only from 2012 Q4; companies' holdings of other companies' shares from 1963 Q1.
  The page says so. Caveats on the page are taken from the Fed's table descriptions (instruments, sectors,
  supplementary) and the notes under the two tables; reread them if the Fed renumbers or redefines the tables.
- Fed data is in the public domain; the Fed asks to be cited as the source (federalreserve.gov/disclaimer.htm).
