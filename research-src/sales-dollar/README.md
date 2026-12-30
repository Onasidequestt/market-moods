# Where a Dollar of Sales Goes (`sales-dollar`)

- `fetch.py` writes `data/sales-dollar.json` (about 385 KB) from SEC XBRL company facts, one file per company
  (`data.sec.gov/api/xbrl/companyfacts/CIK##########.json`), joined with this site's `data/companies.json` (the S&P 500
  list and its sectors). Run weekly by `.github/workflows/salesdollar.yml`. `--selfcheck` runs the arithmetic tests.
  About 400 SEC requests on a cold run, 0.4 s apart (under 3 a second), 4-8 minutes. Locally everything is cached in
  `~/marketmoods-sales-dollar/cache` when that folder exists (`SD_CACHE` overrides); a cached company file is reused
  for 5 days. The cache uses the same file names as the buybacks tool's cache, so it can be seeded from it.
- `build.mjs` writes `research/sales-dollar.html` from `page.css`, `page.js`, `../tools-shared/kit.js` and the shared
  styles (`../buffett/styles.css`, `../smart-money/page.css`). The page reads the JSON in the browser, so a data
  refresh needs no rebuild.
- The file is rewritten only when a number changed. The run time and the date the company list was last checked
  (`listAt`) do not count. If the SEC fails, the last published file stays. A run in which fewer than 200 companies
  pass, or 10% fewer than the published file for the same fiscal year, writes nothing and exits 1.
- The frames API (`api/xbrl/frames`) was considered and not used: it gives one tag per call for calendar-aligned
  periods. This tool needs about forty tags for each company's own fiscal year (a retailer's year ending in late
  January is not a calendar frame), so one company-facts file per company is fewer requests and exact periods.

## What is in the file

- `year`: the latest fiscal year that at least 85% of the companies read have an annual report for.
- `rows`: one per company (dual share classes count once). `y` = `{fiscal year: [sales, run, rd, da, int, tax, ni, oth,
  dividends, buybacks, capital spending]}` in whole millions of dollars, only for years that passed both checks.
  Items 1 to 7 add up to item 0 exactly (a `null` counts as 0). `rd`, `da` and `int` are `null` when the company
  reports no such line or the figure is held out: the amount is then inside `run`. `null` in the last three = unknown
  or not reported. `null` is never shown as zero.
  For the latest year: `end` (fiscal year end), `tag` (the sales tag used), `how` (`t` sales confirmed, `u` sales as
  tagged), `ih` (`e` interest expense, `p` cash interest paid, empty = none tagged), `dh` (how depreciation was read:
  `t` a total tag, `s` depreciation + amortization of intangibles, `a` a total + amortization of intangibles, `d`
  depreciation alone, empty = nothing standard tagged), `pd` (1 = profit before tax derived), `nh` (net income
  fallback used: `pl-nci`, `common`, or `pl` = net income including the partners' share), `fx` (1 = in the fixed set).
  For all years: `bad` = `{year: reason}` for years left out; `hold` = `{year: [lines]}` for lines held out by the
  hold rule (`rd`, `da`, `int`) or payment lines not reported (`div`, `buy`); `ip` = years whose interest figure is
  cash interest paid.
- `now`: sums for the latest year, all companies and per sector: `n`, `v` (sales and the seven parts), `k`
  (`[companies with a research figure, with a depreciation figure, with an interest figure, then the sales of each of
  those three groups]`), `cash` (`[n, sales, profit, dividends, buybacks, capital spending]` over companies with all
  three payments known), plus the counts shown on the page (`int`, `held` = `[rd, da, int, div, buy]` held or not
  reported in the latest year, `tested`, `preDerived`, `niOther`).
- `hist`: `any` = every company that passed in each year; `fixed` = the companies that pass in every year from
  `since`; `bad` = company-years left out per year.
- `left`: companies left out of the latest year: `[ticker, name, sector, reason, sales as tagged in $M or null]`.
- `cov`: the coverage counts. `why`: the plain text for each reason code. `tol`: the tolerance of both checks.

## The seven parts

| part | how it is read |
|---|---|
| `run` costs of goods, staff and running the business | sales - profit before tax - `int` - `rd` - `da`. Net of other income (interest earned, gains and losses outside the main business) |
| `rd` research and development | the largest of `ResearchAndDevelopmentExpense`, `...ExcludingAcquiredInProcessCost`, `...SoftwareExcludingAcquiredInProcessCost` (Johnson & Johnson tags a side figure under the plain tag); `null` when none (it then sits in `run`) |
| `da` depreciation | the largest reading of the company's depreciation and amortization line: (1) the largest of the total tags `DepreciationDepletionAndAmortization`, `DepreciationAmortizationAndAccretionNet`, `DepreciationAndAmortization`, `CostOfGoodsAndServicesSoldDepreciationAndAmortization`, `CostOfGoodsSoldDepreciationDepletionAndAmortization`, `CostOfGoodsSoldDepreciationAndAmortization`, `UtilitiesOperatingExpenseDepreciationAndAmortization`, `OtherDepreciationAndAmortization`; (2) `Depreciation` (or `DepreciationNonproduction`) + `AmortizationOfIntangibleAssets` when that is more; (3) the largest total + `AmortizationOfIntangibleAssets` when the amortization alone exceeds the "total" and no depreciation line is tagged. Amortization of intangibles with nothing beside it is a part, not the line: `null`. `null` when nothing standard is tagged |
| `int` interest | the largest of `InterestExpense`, `InterestExpenseNonoperating`, `InterestAndDebtExpense`, `InterestExpenseDebt`, `InterestExpenseBorrowings`, `InterestExpenseLongTermDebt`, `InterestExpenseRelatedParty`; else cash paid (`InterestPaidNet`, else `InterestPaid`); else `null` |
| `tax` income taxes | `IncomeTaxExpenseBenefit`, else `IncomeTaxExpenseBenefitContinuingOperations` |
| `ni` profit | `NetIncomeLoss`; else `ProfitLoss` - `NetIncomeLossAttributableToNoncontrollingInterest`; else `NetIncomeLossAvailableToCommonStockholdersBasic`; else `ProfitLoss` |
| `oth` other costs and items | sales - the six parts above = profit before tax - tax - net income |

Sales: `Revenues`, `RevenueFromContractWithCustomerExcludingAssessedTax`, `...IncludingAssessedTax`, `SalesRevenueNet`,
`RegulatedAndUnregulatedOperatingRevenue`, `HealthCareOrganizationRevenue`; `SalesRevenueGoodsNet` +
`SalesRevenueServicesNet` only when none of those exists. Profit before tax:
`IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest`, or
`...MinorityInterestAndIncomeLossFromEquityMethodInvestments`; else the domestic (+ foreign) split; else, only when no
discontinued operation is tagged, net income (with partners' share) + tax.
Payments: dividends `PaymentsOfDividendsCommonStock`, `PaymentsOfDividends`, `PaymentsOfOrdinaryDividends`; buybacks
`PaymentsForRepurchaseOfCommonStock`, `PaymentsForRepurchaseOfEquity`; capital spending
`PaymentsToAcquirePropertyPlantAndEquipment`, `PaymentsToAcquireProductiveAssets`,
`PaymentsToAcquireOilAndGasPropertyAndEquipment`, `PaymentsToAcquireOtherPropertyPlantAndEquipment`,
`PaymentsForCapitalImprovements`.

## Rules

- Only annual-report forms (10-K, 10-K/A, 10-KT) and periods of 350 to 380 days. For each period the most recently
  filed value wins (restatements). Fiscal year label: a year ending June to December carries that year's number, one
  ending January to May the year before. Two period ends in one fiscal year: the one that passes is kept, else the later.
- Financials and Real Estate (as the site's list assigns sectors) are left out whole and counted.
- Check 1, sales against costs (`check_top`): each distinct sales figure is tested against gross profit, total costs
  and expenses, operating expenses, benefits and expenses, and cost of sales + selling and office costs (with R&D,
  depreciation and amortization where shown). A figure within 0.5% of sales of one of these is confirmed (`t`).
  If none is confirmed: several different figures = left out (`sales`, or `ambig` when nothing could be tested),
  except that `Revenues`, when it is the largest, stands as the lone figure (the contract-revenue tags are by
  definition a part of it). A lone figure is used as tagged (`u`) unless it is more than 20% of sales away from
  every line that is a total by definition (gross profit, total costs and expenses, benefits and expenses): `far`.
- Check 2, profit (`check_bottom`): profit before tax - tax - net income must be explained, within 0.5% of sales, by
  the items tagged between them (noncontrolling interest, discontinued operations, equity-method income, preferred
  dividends, each with either sign since filers sign them both ways).
- `parts`: interest + R&D + depreciation larger than all costs = left out.
- Hold rule (`hold`), for `rd`, `da` and `int`. Every reading of these lines is a lower bound (a company can tag a
  part where other years carry the whole), so only drops are held. A figure is held (set to `null`, listed in
  `hold`, left inside `run`) when (1) for a stretch of one to three years it is more than 2.5 times below both the
  year before the stretch and the year after it, and those two years are within 2.5 times of each other; or (2) for a
  stretch of one to three years at the start or end of the company's record it is more than 2.5 times below the
  nearest year outside the stretch and was read from a different tag than that year. Both only while sales are
  within 1.5 times of the years compared and the gap is at least 0.5% of sales. Interest is never held when the cash
  interest paid tagged for the same year is within 2.5 times of it. A lower level that lasts longer, or that keeps
  its tag at the end of the record, is taken as real. Held as of 2026-12-28: Ford interest 2014-2016 and 2024-2025
  (car business alone, without Ford Credit) and depreciation 2016; Broadcom depreciation 2020-2022 (amortization of
  intangibles not tagged those years); United Rentals depreciation 2017; Zebra interest 2021; Estee Lauder and
  EchoStar interest 2010.
- Company-level depreciation reading: when a company's amortization of intangibles exceeds its "total" in any year
  with no depreciation line tagged, the total is read as its depreciation line in every year, and amortization is
  added in every year (Cisco, Jacobs, Broadridge, Verisk). This keeps the record from stepping in the year the
  amortization crosses the total.
- `HELD_BY_HAND` in `fetch.py`: known under-reads the rules cannot see, shown as "held" with the usual flag. One
  entry: AMD 2022 depreciation. The standard tags give 626; the amortization of the Xilinx intangibles (about 3.5
  billion) is that year only under a general amortization tag this tool does not read, and 2023 reads 3,241. It is
  the last low year before a real step up, so the hold rule does not catch it.
- A payment line absent from a filed cash-flow statement is zero, unless the company tagged an amount on that line
  the year before: then it is not reported (`null`, listed in `hold` as `div` or `buy`), and the company-year is out
  of the payments sums. A tagged 0 stays 0. Buybacks are also unknown (not zero) when the cash tag is absent and an
  equity-statement tag shows $100 million or more of shares bought back.
- One figure on the page is typed in by hand (`AMZN` in `build.mjs`): Amazon's "technology and infrastructure" line,
  which carries a tag of Amazon's own and is not in the company-facts file. Update it from the income statement of
  Amazon's newest annual report.
- `PRED` maps a new holding-company CIK to the CIK that filed before it (Exxon Mobil, Bunge, Sysco). Add a line when
  a company on the list reorganizes under a new CIK and its history disappears.

## Terms of use, as read on 2026-12-28

- SEC webmaster FAQ (sec.gov/about/webmaster-frequently-asked-questions): "...sec.gov and EDGAR public filing content
  are free to access and reuse." Automated readers must declare a user agent ("User-Agent: Sample Company Name
  AdminContact@<sample company domain>"): `SEC_UA` handling as in `smart-money/fetch.py`.
- Fair access (sec.gov/about/developer-resources and sec.gov/about/privacy-information): "no more than 10 requests
  per second, regardless of the number of machines used". This tool stays under 3 a second, one request per company.
- EDGAR APIs page (sec.gov/search-filings/edgar-application-programming-interfaces): keyless JSON, updated through
  the day; robots.txt does not disallow `data.sec.gov/api` or `/files/company_tickers.json`.
- FRED is not used (its terms forbid storing its data). bls.gov is not used.

## How to re-check

- `python3 -B research-src/sales-dollar/fetch.py --selfcheck`, then run it twice: the second run says `no change`.
- Open one company's 10-K income statement and cash-flow statement and compare with its row on the page (cents =
  line / sales). Checked this way on 2026-12-28 from the raw SEC files: Microsoft, Kroger, Apple and Walmart, all
  eleven figures each; and research, depreciation and interest for Johnson & Johnson, Cisco, Salesforce, PG&E, Ford,
  Amazon and Apple.
- Scan the tags again after a change to the tag lists: no row may show depreciation below the company's
  `Depreciation` or `AmortizationOfIntangibleAssets` figure alone, and no row may show 0 where a line is not tagged.
- When the page year moves to fiscal 2026, update the `AMZN` constant and `AMZN_URL` in `build.mjs` from Amazon's
  annual report for 2026 (the sentence under the sector chart names the year), then rebuild.
- Every row must satisfy `sum(v[1:8]) == v[0]`; `now.all.v` must equal the sum of the rows.

## Known limits

- Staff pay cannot be separated: U.S. filers are not required to tag total pay, and most do not.
- 64 of 386 sales figures (fiscal 2025) are used as tagged (`u`): the filing's cost lines do not form a total to test.
- Running costs are a remainder, net of other income; one-time gains and losses move them.
- Some companies label a line with their own tag instead of a standard one. Then the line is missing here: Amazon's
  technology spending is not tagged as R&D (171 of 386 companies, 56% of sales, have no research line for fiscal
  2025); Microsoft's cash-flow depreciation line is its own tag, so depreciation plus amortization of intangibles
  from its notes is used; PG&E, Carvana and CrowdStrike tag no standard depreciation line for fiscal 2025; L3Harris
  and APA tag no standard sales figure for fiscal 2025 and are left out; Apple no longer tags interest expense.
- Depreciation is a lower bound where part of the line carries a company tag: Cisco's figure is its depreciation
  line plus amortization of purchased intangibles and leaves out other amortization the company reports.
- The hold rule can hold a real drop (Zebra's 2021 interest may be one) and cannot see a line that is under-read in
  every year.
- A buyback or dividend line that disappears after a year with a payment is shown as not reported, although for
  many companies it is a true zero (54 company-years of buybacks and 12 of dividends since 2010). Those companies are
  out of the payments chart for that year, which leaves that chart slightly tilted toward companies still paying.
- For oil companies the sales tag is total revenues and other income.
- A company can tag interest with a narrower tag in one year than in another (Ford with and without its lending arm).
- Restatements reach back only two or three years, so a company's older years can include a business its newer years
  exclude (Johnson Controls), and a reverse merger breaks a record (T-Mobile US before 2011 is MetroPCS).
- The fixed set is today's members followed backward (survivors only).
- Sector labels are today's, from the site's list.
