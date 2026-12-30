# Companies That Earn Less Than Their Interest

Slug `interest-cover`. The page reports how many companies had operating income below interest expense in a year,
by count, by dollars of interest and for a fixed set of companies. Below 1 is not a failure to pay, and the page says so.

- `fetch.py` writes `data/interest-cover.json` (about 150 KB). Run by `.github/workflows/interestcover.yml` on the 6th
  of each month. `--selfcheck` runs its tests. `--sic-seed` rebuilds `sic.json` (run by hand, about once a year).
- `sic.json`: SEC company number (CIK) to industry code (SIC), about 17,000 companies, built from `sub.txt` in every
  quarterly SEC Financial Statement Data Set from 2009 q1 to the quarter in `through`. Derived, not hand-edited.
- `build.mjs` writes `research/interest-cover.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.

## Sources and their terms

| Source | Used for | Terms read (December 2026) |
| --- | --- | --- |
| SEC EDGAR XBRL frames API, `data.sec.gov/api/xbrl/frames/` | operating income, interest expense, revenue, total assets for every filer | No key. sec.gov/about/developer-resources ("Fair Access"): at most 10 requests a second in total, efficient scripting, declare a User-Agent. sec.gov privacy and dissemination page: information on sec.gov "is considered public information and may be copied or further distributed". |
| SEC company concept API, `data.sec.gov/api/xbrl/companyconcept/` | a company's total interest tags where the frame is incomplete (see below) | same |
| SEC submissions API, `data.sec.gov/submissions/` | SIC code for a company not in `sic.json` (at most 400 a run) | same |
| SEC Financial Statement Data Sets (`--sic-seed` only) | SIC codes | same; read with byte-range requests, about 3 requests and a few hundred KB per quarter |
| SEC `company_tickers.json` | ticker to CIK for the S&P 500 list | same |
| Federal Reserve Board, H.15, Data Download Program | daily Treasury constant-maturity yields | No key. federalreserve.gov/disclaimer.htm: information on the Board's site "is in the public domain and may be copied and distributed without permission"; cite the Board. |
| `data/companies.json` (this site) | today's S&P 500 members | members come from Wikipedia's list (see the main fetch) |

FRED is not used (its terms forbid storing its data). The script waits 1 s between SEC requests. `SEC_UA` overrides the declared User-Agent. On HTTP 429 or 403 the script waits ten minutes once in a run and
tries again; a second refusal ends the run. When a source fails, the last published numbers are kept and the run
prints a `::warning::` line with the reason.

## The rule

A company is counted in a year when all of these hold:

1. It has an `OperatingIncomeLoss` figure in frame `CY<year>` (fiscal years ending June 30 of that year to late June
   of the next).
2. Its SIC code is known and is not 6000 to 6799 (finance, insurance and real estate).
3. It has an interest expense above zero for the same fiscal year end under the first of `InterestExpense`,
   `InterestExpenseNonoperating`, `InterestAndDebtExpense` (three total tags), then `InterestExpenseDebt` (debt
   only), and that figure is at least $1 million (`MIN_INT`).
4. Its revenue for the same fiscal year end, the largest figure under the eleven tags in `REV`, is at least
   $10 million (`MIN_REV`).

Coverage ratio = operating income / interest expense. "Below 1" includes operating losses. Two filers with the same
year end, operating income and interest expense in a year (a parent and its subsidiary) are counted once (`dedupe()`).

## Data (`ic` block)

- `years`; `partial` (a year shown before it is final, or null); `reported` (partial year's filers as a share of the
  year before).
- `groups`: `all`, `sp` (today's S&P 500 members), `rest`, `sz0`..`sz3` (total assets under $100M, to $1B, to $10B,
  over), `s_<sector>` (thirteen SIC groups, `sector()` in fetch.py). Each has per-year lists: `n` companies counted,
  `below` ratio under 1, `loss` ratio under 0, `comfy` ratio over 5, `med` median ratio, `streak` below 1 in that
  year and the two before (null for the first two years), and dollar sums in $M: `ti` / `bi` interest expense of all
  counted / of those below 1, `to` operating income of all counted, `ta` / `ba` total assets of all / of those below 1.
- `funnel`: per-year counts of who was left out: `op` all companies with operating income, `fin`, `noSic`, `dup`, `noInt`,
  `lowInt`, `noRev`, `lowRev`, `q` counted (op minus the seven before it), `noAssets` counted but in no size band,
  `noOp` non-financial companies with an interest tag but no operating income (read from the frames only, so a
  floor: the page says "at least"), `cashOnly` / `cashBelow` companies
  with no interest-expense tag whose `InterestPaidNet` and revenue pass the floors, and how many of those are below 1;
  `foreign` counted companies located outside the U.S., `dec` counted companies with a December year end; `netOnly`
  companies with no interest-expense tag but a net interest tag (`NET`) of at least `MIN_INT` either way and revenue
  over the floor, `netBig` those with $10B+ of assets, `netNeg` those with a net cost (negative under the tag's
  definition), `netNegBelow` those below 1 against that net cost. `netSec`: `netOnly` by industry.
- `const`: `n` companies counted in every final year and `below` per year. `const2`: the same from `recFrom` (2018).
  `newc`: companies counted for the first time, per year. `exNew`: `n` / `below` leaving out companies first counted
  in `recFrom` or later.
- `tags`: counted companies by the interest tag used. `via`: how many came from the company-concept top-up.
- `sens[i][j]`: `n` and `below` per year with interest floor `rule.sInt[i]` and revenue floor `rule.sRev[j]`.
- `sp.members`: `s` ticker, `n` name, `g` sector from this site's list, `v` per year `[operating income $M, interest
  expense $M, ratio, 1 if counted]` or null (no operating income figure); interest and ratio null when no tag;
  `b` (optional, with `bs`: 1 where the interest label is the same on both sides) year indexes where interest changed more than 2.5 times from the year before with revenue within
  30% and the larger figure at least $100M (`breaks()`).
- `sicAdded`: SIC codes looked up in the submissions API in earlier runs (0 = none on file), kept so they are not
  asked again.
- `rates`: `years`, `m3`, `y10` (average of the daily 3-month and 10-year yields in each complete calendar year, our
  arithmetic), `days` (trading days averaged).

## Known limits

- **The frames for recent years are incomplete.** Companies moved from `InterestExpense` to
  `InterestExpenseNonoperating` from their 2023 reports, and in December 2026 the frame for the newer tag holds only
  facts from recent filings (CY2024: 495 companies), while the company files carry the earlier ones. `top_up()` reads
  the company-concept file for years from 2022 (`TOPUP_FROM`) for non-financial companies with no total interest tag
  in the frame, when they show any cash interest paid, a debt-only interest tag (from 2023), or an interest tag in
  an earlier year. No dollar floor is applied before asking, so the floors table and the funnel are complete. About
  3,100 requests in December 2026. Re-check each spring: if the SEC fixes the frames, the top-up finds nothing to ask.
- **The count share is not the debt share.** See the data file for the current count share and dollar share. The page
  leads with the dollar share and shows a fixed set of companies beside both.
- **Recent years are not settled.** First reports carry earlier years, so a year keeps gaining companies. The page
  marks years whose `newc` is under 60% of the usual.
- **Lending arms.** A company may tag its lending arm's interest with its own in some years and not in others (Ford:
  $7.6B for 2023, $1.1B for 2024). `breaks()` flags such jumps for the company view only; it also flags real changes
  in debt. The yearly counts take figures as tagged.
- **Net-interest-only companies are left out** (`netOnly`, `netBig`). The page gives the
  counts and a marked rough check; it does not mix the net figure into the main count.
- Parent and subsidiary filers are dropped only when their figures match exactly.
- `InterestPaidNet` (cash paid) is not used as interest expense. The page reports the side count.
- Quarterly counts were studied and dropped: frame `CY2023Q4` has 1,019 companies with operating income against
  4,652 in `CY2023Q3`, because the fourth quarter is rarely tagged on its own.
- 2009 and 2010 are left out: smaller companies began tagging with fiscal periods ending after June 15, 2011.
- Frames keep the most recently filed figure, so restated years replace the original ones. Reports of companies that
  listed later carry figures for years before they were listed.
- The S&P 500 group is today's members traced back (no historical membership). 98 of 500 are left out as finance or
  real estate and 67 have no operating income or interest figure under the tags used.
- A company whose SIC code changed is placed by its latest code in every year.
- Dollar floors and size bands are not adjusted for inflation.
- A first run with no cache makes about 3,900 SEC requests (about 370 frames, about 3,100 company files, the rest
  industry-code lookups) and takes 65 to 80 minutes. The workflow allows 130.

## Re-check by hand

Pick a company, open `https://data.sec.gov/api/xbrl/companyconcept/CIK<10 digits>/us-gaap/OperatingIncomeLoss.json`
and the same for the interest tag, find the entries whose `start` and `end` are the fiscal year, and divide. The
yearly totals can be rebuilt from the frame files with the rule above.

## Published research the page links

Read and checked in December 2026; the page quotes only what the text of each says.

- Federal Reserve, FEDS Note, December 3, 2020, "Interest Coverage Ratios: Assessing Vulnerabilities in Nonfinancial
  Corporate Credit".
- Federal Reserve, FEDS Note, July 30, 2021, on U.S. firms with a ratio below 1, high debt and falling sales.
- BIS Quarterly Review, September 2018, Banerjee and Hofmann.
