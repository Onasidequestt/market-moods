# Margin Debt and Money Market Funds

- `fetch.py` writes `data/borrowed-and-cash.json` (about 35 KB) from FINRA Margin Statistics (xlsx linked on the
  page), the Fed's Z.1 zip, FRED's public CSV (RMFNS retail money funds from H.6; CPIAUCSL) and one Yahoo request for
  SPY month-end prices. Run by `.github/workflows/borrowedandcash.yml` on the 22nd and 28th. `--selfcheck` runs its
  tests. A full run takes about 25 seconds, so every run simply rereads everything.
- `build.mjs` writes `research/borrowed-and-cash.html` from `page.css`, `page.js` and `../tools-shared/kit.js`.

## Blocks

- `src.finra`: months 1997-01 on; billions: `debit` (margin debt), `credCash`, `credMargin` (null through 2010-01,
  when FINRA reported one combined free credit number in `credCash`).
- `src.z1`: quarters 1996 Q4 on; billions: `mkt` (LM883164115 public corporate equities, all domestic sectors),
  `mmf` (FL634090005 money market funds total financial assets).
- `src.fred`: `retail` (RMFNS, billions, monthly average) and `cpi`, each `{start, v}` monthly.
- `src.spy`: SPY month-end close by month.
- `m`: per FINRA month: `mkt` (Z.1 at quarter ends, SPY-scaled between), `exact` (1 = a Fed quarter end), `ratio`
  (margin debt as % of mkt). `proxyErr`: [mean, max abs % miss of the SPY fill, quarters checked].
