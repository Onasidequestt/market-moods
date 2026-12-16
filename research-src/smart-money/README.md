# Where the Smart Money Agrees

- `fetch.py` writes `data/smart-money.json` (SEC 13F, Fed Z.1, CFTC). Run by `.github/workflows/smartmoney.yml` a few times a week.
  `--quarters 9` rebuilds the whole history (about 30 minutes without a cache; a cache is used when `~/marketmoods-smartmoney/cache` exists).
- `funds.json` is the list of managers (name + SEC CIK numbers; a second CIK is an older filer of the same firm).
- `names.json` holds display names by ticker where the SEC's name reads badly. `tickers.json` is a generated CUSIP to ticker cache.
- `build.mjs` writes `research/smart-money.html` from `page.css` and `page.js`. The page reads the JSON in the browser,
  so a data refresh needs no rebuild.
- Hub card: the `smart-money` item in `research-src/hub/registry.json`.

## Bets against (put options)

`f13.against` lists stocks where at least three managers hold put options covering more of the issuer's stock than their shares and call options on it together, each bet covering at least $1 million (`BET`) of stock. Funds and index products are left out. It is the nearest public stand-in for short positions, which are not reported by name.
