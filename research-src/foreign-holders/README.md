# Foreign Investors in U.S. Stocks and Treasuries

- `fetch.py` writes `data/foreign-holders.json` (about 45 KB) from U.S. Treasury TIC tables (slt_table1, slt_table3,
  mfhhis01), Treasury Fiscal Data (Monthly Statement of the Public Debt) and the Fed's Z.1 zip. Run by
  `.github/workflows/foreignholders.yml` on the 19th and 24th of each month. `--selfcheck` runs its tests. A full run
  takes under a minute (five downloads), so every run simply rereads everything.
- `build.mjs` writes `research/foreign-holders.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.

## Blocks

- `tic.months`: months with net purchases published (Treasury's current tables carry them from 2023-02).
  `tic.total`: billions of dollars, all foreign: sPos/sNet/sVal (U.S. corporate stocks incl. fund shares: holdings,
  net purchases, valuation change), tPos/tNet (all Treasuries, bills included), tVal (valuation change, notes and
  bonds only), tOff (foreign official Treasuries), sFund (fund shares inside sPos).
  `tic.countries`: one row per country (regions, "Of which" and "Memo" rows dropped): latest holdings `s`/`t`,
  monthly net purchases `sn`/`tn`, `fc` = on our financial-center list (`CENTERS` in fetch.py).
- `mfh`: year-end Treasury holdings 2002 onward for Japan, China, UK, Belgium and the total (history file has breaks).
- `debt`: total marketable Treasury debt held by the public, billions, by month (denominator for the share).
- `z1`: quarterly foreign share of U.S. equities (F.51.1) and of marketable Treasuries (F.3.2) since 1960.
