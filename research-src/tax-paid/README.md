# The Tax Rate Companies Pay

- `fetch.py` writes `data/tax-paid.json` from SEC XBRL company facts (one file per S&P 500 company,
  `data.sec.gov/api/xbrl/companyfacts/CIK##########.json`), joined with this site's `data/companies.json` (the list and
  each company's sector). Run weekly by `.github/workflows/taxpaid.yml`. `--selfcheck` runs the arithmetic tests.
  About 500 SEC requests per run at 0.4 s apart (4 to 8 minutes with no cache). Locally the company files are cached
  on disk; the default folder is the buybacks tool's (`~/marketmoods-buybacks/cache`, same URLs, same file names), or
  set `TP_CACHE`.
- `build.mjs` writes `research/tax-paid.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page reads
  the JSON in the browser, so a data refresh needs no rebuild.

## Source and terms

- **SEC EDGAR XBRL APIs** (`data.sec.gov/api/xbrl/companyfacts`, and `www.sec.gov/files/company_tickers.json` for
  ticker to CIK). Keyless. Read on 2026-12-28:
  - "Accessing EDGAR Data" (sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data): anyone can access
    and download the information for free; maximum 10 requests a second; "please declare your user agent in request
    headers" (company name and contact address); download only what you need.
  - SEC privacy and security policy (sec.gov/privacy): the same limit of 10 requests a second in total, however many
    machines are used; excess requests may be limited for a brief period.
  - "EDGAR Application Programming Interfaces": the JSON is updated through the day as filings arrive; no key.
  - This tool sends the declared `SEC_UA` (same handling as `smart-money/fetch.py`; the workflow can override it with
    the `SEC_UA` environment variable) and stays under 3 requests a second.
  - Filings are public information from a U.S. government agency. Cite: SEC EDGAR. The page says it is not affiliated
    with or endorsed by the SEC.
- The XBRL `frames` API was looked at and not used; the reason is at the top of `fetch.py`.
- **FRED is not used** (its terms forbid storing its data).
- Federal statutory rate (35% for tax years beginning before 2018, 21% after): Public Law 115-97, section 13001. Kept
  in `STAT` in `fetch.py`; it changes only when Congress changes it.

## What is read

Annual figures only: facts from a 10-K or 10-K/A covering 350 to 380 days. When several filings give the same year, values
within 1% of the latest, or for small figures within the rounding of the coarser one (Nvidia 14.615 and 15.0), are
treated as one figure and the one with the most significant digits is used (Apple 2025:
43,369 in the 10-K, 43,400 in a later rounded tag); a latest value more than 1% away is a restatement and wins (row
field `rs`). A fiscal year ending July to December counts in that calendar year; January to June in the calendar year
before, the one it began in (seven days are taken off first, so 52/53-week years ending in the first week of July or
January stay with their neighbours). So Microsoft's year ended June 2026 (its "fiscal 2026") is slot 2025. The page
heads the column "Counted in" and shows each year's real end date (row field `e`).

### Sign of taxes paid

Companies flip the sign of `IncomeTaxesPaidNet` between filings (line headed "cash paid" one year, "cash received
(paid)" the next). `resolve_signs` finds every year where filings agree on the size but not the sign and picks the
set of filings to turn over that leaves the fewest disagreements, checked against the sign of current tax expense;
turned filings are turned for every year and every jurisdiction part they report. Unsettled years are left out
(null, shown as "not read"). `overrides.json` holds hand-kept rulings (`s`, `year`, `sign` 1 / -1 / 0 = leave out,
`reason`, `source`); a ruling wins over the automatic reading. Present rulings: Diamondback 2022-2024 are payments
(its cash flow line is headed "cash received (paid)"; federal tax paid and current tax expense are positive);
Hartford 2014-2016 and PG&E 2017-2018 are left out (filings contradict each other and current tax expense is near
zero). Checked by reading the report: Xcel Energy's 2025 10-K tax note says "Cash received for income taxes:
federal, net 671 / 633 / 104" and "Cash paid for income taxes: state (30) / (45) / (12)", total 641 / 588 / 92
received, so 2023-2025 are net receipts. Nvidia's year ended January 2013 (slot 2012) is ruled a
refund, -38.6: two later reports agree, and the FY2014 10-K shows 14,615 / (38,608) / 58,328 under the heading
"Cash (received) paid", so brackets within that one filing mean cash received. An unreadable or malformed
`overrides.json` fails the run and the last published file stays (`load_overrides`, with a selfcheck case).
Weak automatic results that were kept, for a later reader to re-check: PG&E 2016 (-231, two of three filings,
current tax -105), WEC 2017 (-5.2, two of three filings, current tax +112), Carnival 2012-2014 ($4-5 million),
Principal 2018 (-96.2, most filings, no current tax expense tagged to compare). The data
file's `signs` lists every disputed year: `[symbol, year, latest-filed value, value used or null, how]`.

### When no rate is given

`ok_year`: pre-tax profit at least $50 million and at least 20% (`PART`) of the best of the five years ending then.
`ok_window`: at least $50 million a year on average, and the five-year profit at least 25% (`QUARTER`) of five times
the best year. A loss year inside the five does not by itself remove the rate (that clause hid Berkshire, Amazon,
AT&T and 43 others with sound rates). Otherwise the band is `x` and the page shows the dollars and says why no rate
is shown. With these two tests no five-year rate is over 100% (highest: Bristol Myers 80.8%) and no 2025 rate is
(highest: Trimble 83.9%); 25% for the single year hid Pfizer 2024-2025, 15% lets CVS 101.4% and Estee Lauder 103.5%
through. Pfizer 2023 (pre-tax $1.06 billion, 3% of its best year, 297%) stays without a rate. Removed artifacts:
Albemarle 223.7%, Smucker 163.3%, Kraft Heinz 139.2% (five years), Genuine Parts 423.6% (2025 alone).

### Health Care: why cash paid is far above tax booked (read in the 10-Ks for fiscal 2025)

- Pfizer (accession 0000078003-26-000026, Note 5): elected "to pay our initial estimated $15 billion repatriation tax
  liability ... over eight years through 2026. The seventh annual installment was paid by its April 15, 2025 due
  date"; final $2.6 billion due April 15, 2026.
- Johnson & Johnson (0000200406-26-000016, income tax note): the 2017 tax "is payable over 8 years";
  "The final payment of $2.5 billion was made in fiscal year 2025"; federal taxes paid "includes TCJA foreign
  undistributed earnings payments of $2.5 billion, $2.0 billion and $1.5 billion in fiscal years 2025, 2024 and
  2023"; deferred tax asset "R&D capitalized for tax" 4,752 (2024: 4,398).
- Bristol Myers Squibb (0000014272-26-000004): income tax payments included "$991 million in 2025, $799 million in
  2024 and $567 million in 2023, for the transition tax", $244 million left for 2026; deferred tax asset
  "Capitalized research expenditures" 4,366; 2024 rate "primarily impacted by a $12.1 billion one-time, non-tax
  deductible charge for the acquisition of Karuna" and "a release of income tax reserves of $644 million"; 2025 a
  $1.4 billion non-tax deductible charge (Orbital Therapeutics).
- Eli Lilly (0000059478-26-000013): effective tax rates "unfavorably impacted by non-deductible acquired IPR&D charges";
  deferred tax asset "Capitalized research and development" 4,518 (2024: 4,599).
- AbbVie (0001551152-26-000008): "one-time transition tax liability was $1.1 billion, which is classified as a
  current liability as of December 31, 2025"; rate reconciliation line "Nondeductible R&D charges".
- Johnson & Johnson's pre-tax profit for 2021 and 2022 is restated in later 10-Ks without Kenvue (22,776 to 19,178
  and 21,725 to 19,359, $ millions) while taxes paid (4,768 and 5,223) are as first reported.
- Lilly and AbbVie 10-Ks for 2025: the 2025 law (OBBBA) restored "immediate deductibility of U.S. research and
  development expenses" / "expensing for domestic research and development costs".
The page states only these causes. It does not say how much of the gap each one explains; the filings do not either.

| figure | tag, in order of preference |
| --- | --- |
| `paid` cash income taxes | `IncomeTaxesPaidNet`; else `IncomeTaxesPaid` (before refunds; year listed in the row's `g`) |
| `pre` profit before income taxes | `IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest` (a); else `...MinorityInterestAndIncomeLossFromEquityMethodInvestments` (b); else `...Domestic` + `...Foreign` (c); `...Domestic` alone (d) only when no foreign figure is tagged and it agrees with the company's own rate |
| `exp` income tax expense | `IncomeTaxExpenseBenefit`; else `IncomeTaxExpenseBenefitContinuingOperations` |
| check only | `EffectiveIncomeTaxRateContinuingOperations`: where tagged, the first pre-tax candidate whose `exp / pre` is within one percentage point of it is used |
| split by government (latest year) | `IncomeTaxPaidFederalAfterRefundReceived`, `IncomeTaxPaidStateAndLocalAfterRefundReceived`, `IncomeTaxPaidForeignAfterRefundReceived` |

Sanity checks: a paid figure more than 25 times both the expense and the pre-tax profit is dropped as a scale error
(none in the current data); the file is not written if fewer than 400 companies were read, if the fixed set is under
200, or if the number of companies with figures falls below 90% of the published file. Nothing is estimated or
filled in: a figure that cannot be read is `null` and shows as "not read".

## Fields of `data/tax-paid.json`

- `years`: the calendar-year slots, 2012 to `last`. `last` = the latest year for which at least 85% of the companies
  with any data have both pre-tax profit and taxes paid. `win` = 5 (years in the multi-year figure). `small` = 50
  ($ million a year: below it no rate is worked out).
- `stat`: `[[first year, rate %]]` federal statutory rate steps.
- `agg`: `set` = number of companies with all three figures in every year; `pre`, `exp`, `paid` = their sums per
  year, $ billions.
- `sectors`: per sector, `n` companies with all three figures in each of the last five years; `pre`, `exp`, `paid`
  five-year sums and `pre1`, `exp1`, `paid1` latest-year sums, $ billions.
- `jur`: latest-year split for the `n` companies that tag the federal figure, the state figure and a net total:
  `fed`, `state`, `rest` (= total - fed - state), `total`, $ billions; `withForeign` = how many also tag a foreign
  total (it must match `rest` within 2% of the total, else the company is counted in `off` and left out).
- `rows`: one per company. `s` symbol, `n` name, `sec` sector, `cik`, `y` = `[pre, exp, paid]` in $ millions per
  entry of `years` (null = not read), `fy` fiscal year-end month, `end` the latest year-end shown, `fix` 1 if in the
  fixed set, `w` five-year sums `[pre, exp, paid]` when complete, `b1` / `b5` the band for the latest year / five
  years (`r` net refund, `0` under 10%, `1` 10-20, `2` 20-30, `3` 30-40, `4` 40% or more, `x` loss or profit under
  the `small` line, `m` figures missing; `x` now means no meaningful rate, see above), `e` the real
  fiscal year-end date per year, `ok` one character per year (1 = a rate is given), `ok5` the same for the five
  years, `later` the end date of a filed year beyond `last`, `rs` years where taxes paid were restated, `sg`
  `[[year, readable]]` years whose sign was in dispute, `po` 1 = latest year has the parts by government but no
  total, `stale` 1 = row carried over from the previous file because the SEC read failed, `g` years where the before-refunds tag was used, `alt` years where pre-tax
  candidate b, c or d was used, `j` = `[fed, state, rest]` $ millions.
- `checks`: company-years where the chosen pre-tax figure agreed / did not agree with the company's tagged rate, and
  scale errors dropped, `restated` company-years, `lost` fixed-set companies that suddenly lost history. `quarter`
  = 0.25. `signs`, `partsOnly`, `later`, `stale` = lists / counts for the page's notes. `companies`, `withData` counts. `generated_at`, `readET`.

## How to re-check

- `python3 -B research-src/tax-paid/fetch.py --selfcheck`, then run it twice: the second run prints `no change`.
- One company by hand: open its companyfacts JSON, find the 10-K fact for the fiscal year-end under the three tags
  above, compare with `rows[].y` ($ millions). Checked this way on 2026-12-28: Apple 2021 to 2025, JPMorgan 2024 and
  2025, Walmart 2025, Microsoft 2017 and 2025.
- The combined figures: sum `y` over rows with `fix` = 1 and compare with `agg`.

## Known limits

- Cash paid is to all governments (federal, state, foreign) and often relates to other years' profit. The page says
  so in several places; the federal rate is a reference line only.
- Today's S&P 500 looked at backward (survivorship): companies that left the list are not in earlier years.
- About 35 companies have no latest-year figure: they report taxes paid or pre-tax profit under their own labels or
  only inside a note, or (from 2025) tag only the split by government without a total. Nothing is summed up from the
  parts for them, because some companies tag payments as negative numbers and some omit a part.
- A net refund and a payment tagged with a minus sign can only be told apart when filings disagree with each other
  or a ruling is hand-kept (see "Sign of taxes paid"). A company that tags a payment with a minus sign in every
  filing, as Diamondback did, is not caught automatically.
- Restated pre-tax profit (for example after a business is sold) is used with the cash paid as first reported.
- The split by government covers about 295 companies and one year; "the rest" is a subtraction.
- Companies with fiscal years ending January to June are counted in the year before; their 2017/2018 straddle year
  had a blended federal rate.
