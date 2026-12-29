# The Government's Daily Checkbook

Page: `research/daily-checkbook.html`. Data: `data/daily-checkbook.json`. Workflow: `.github/workflows/dailycheckbook.yml`.

The page turns the Daily Treasury Statement into plain groups: where the money came from, where it went, the gap
between the two, the cash balance day by day, and how the gap was covered (debt sold against debt repaid). It
reports. It does not score, predict or advise.

## Source and terms

U.S. Treasury, Bureau of the Fiscal Service, Fiscal Data API. No key, no sign-up.

    https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/
      operating_cash_balance                           Table I
      deposits_withdrawals_operating_cash              Table II
      income_tax_refunds_issued                        Table V     refund checks issued
      adjustment_public_debt_transactions_cash_basis   Table III-B discount on Treasury bills sold

Dataset page: https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/

Terms: a work of the U.S. government, in the public domain. Fiscal Data says its data is "offered free, without
restriction, and available to copy, adapt, redistribute, or otherwise use for non-commercial or commercial
purposes." `fiscaldata.treasury.gov/robots.txt` allows all paths; the API host publishes no robots file.
A normal run makes about 9 requests, one at a time, with a generic client name.

Timing: each statement is published by 4:00 p.m. Eastern on the next business day. Weekend and holiday
transactions are in the next business day's statement.

## Files

- `fetch.py` reads the API, sorts the lines, checks the sums, writes the data file. Standard library only.
- `build.mjs` writes the page (inlines `page.css`, `page.js` and the shared kit).
- `page.js` draws everything from the data file. `page.css` holds the `dc-` styles.

Rebuild the page: `node research-src/daily-checkbook/build.mjs`.

## The mapping

The lists `DEP_GROUPS` and `WD_GROUPS` at the top of `fetch.py` are the whole mapping: each plain group and the
exact Treasury line names in it. The page prints the same mapping, line by line, under "How this is put together".

- The two debt lines, "Public Debt Cash Issues (Table IIIB)" and "Public Debt Cash Redemp. (Table IIIB)", are
  kept apart from money in and money out. "Money in" and "money out" on the page never include them.
- "Other lines" (key `other`) = published total, minus the debt line, minus the named groups. So the groups always
  add up to the published total exactly. The fetch also adds up the lines that fall into "other lines" and refuses
  the day if that sum is more than 15 million (day) or 25 million (year to date) away. The Treasury rounds each
  line to the nearest million, which is where a few millions of difference come from.
- A line name the file has never seen goes into "other lines", is listed under `unmapped` in the data file,
  printed in the log, and shown in a note on the page. It does not stop the run. To sort it, add its name to a
  group or to `KNOWN_OTHER_DEP` / `KNOWN_OTHER_WD`.
- Rows whose name starts with "Total" or "Sub-Total" are never added to anything. The day's totals come from the
  rows whose account type is "Treasury General Account Total Deposits" / "Total Withdrawals".
- The customs line was renamed on 2025-11-10 ("DHS - Customs and Certain Excise Taxes" to "DHS - Customs Duties,
  Taxes, and Fees"). Both names are in the customs group. The running total carried over.
- "Defense Department" is four lines: DoD misc, DoD Health, Military Active Duty Pay, Military Retirement.
- "Medicare" is three lines: the Hospital Insurance trust fund, the Supplementary Medical Insurance trust fund,
  and Medicare Prescription Drugs.
- The Treasury's own "Unclassified" lines (deposits and payments it has not yet sorted) are a named group on
  each side, `unclass`, not part of "other lines".
- Named on both sides, with the same key: Postal Service, Education, Thrift Savings Plan (federal workers'
  retirement savings moving in and out), foreign military sales, Housing and Urban Development, State, Energy,
  Agriculture. On the money-out side Agriculture leaves out SNAP, WIC and child nutrition (the `food` group).
- FUTA and Railroad Retirement taxes are their own group, `payroll`. "Estate, gift and miscellaneous taxes" is
  the two IRS estate and gift lines only. "Paid directly" (`direct`) includes self-employment tax (SECA).
- About 50 small lines a side stay in "other lines" (6.7% of money out on 2026-12-24). The page names the largest.

## Two figures that are beside the groups and in no total

- `billDisc`: the discount on Treasury bills sold, fiscal year to date (Table III-B, "Bills (-)" / "Discount on
  New Issues"). Bills are sold for less than they pay back; the difference is the interest. The Table II interest
  line is cash interest only (mostly notes and bonds), so the page shows "interest paid in cash" and "interest
  with the bill discount" side by side, and ranks and per-dollar sentences use the fuller figure and state both.
  The discount is NOT a Table II withdrawal line. It is never added to money out, to a group, or to a share.
  The selfcheck asserts that money out is the sum of the Table II groups alone.
- `refundChecks`: refund checks issued, individual plus business, fiscal year to date (Table V). Shown in the
  refund row's note; not added to the refund group (direct deposit lines only) or to any total.

If either table has no usable row for a day, the run is refused and the last file is kept.

## Data file fields

All amounts are millions of dollars, as published.

- `through` date of the latest statement. `fy` its fiscal year (October 1 to September 30, named for the year it ends).
- `fyOpen` the account balance at the start of each fiscal year in the daily window.
- `days` one column per statement day, this fiscal year and the one before:
  `d` date, `open` / `close` Treasury General Account balance, `in` / `out` deposits and withdrawals without debt,
  `debtIn` / `debtOut` debt sold and debt repaid (cash basis), and `ytd` the Treasury's own fiscal-year-to-date
  running totals for the same four plus each group (`ytd.dep.<group>`, `ytd.wd.<group>`).
- `recent` the latest 30 statements line by line: `[Treasury name, group, year to date on the latest day, [daily amounts]]`.
- `groups` the group keys and plain names, in page order.
- `years` one record per full fiscal year from 2024 on, read from the last statement of that year.
- `days.ytd.billDisc`, `days.ytd.refundChecks`, and `billDisc` / `refundChecks` in each `years` record: the two
  side figures above, fiscal year to date. In no total.
- `unmapped` line names not in the mapping (normally empty).

## How to re-check

    python3 -B research-src/daily-checkbook/fetch.py --selfcheck   # tests, then re-checks the published file
    python3 -B research-src/daily-checkbook/fetch.py               # a second run in a row must say "no change"

By hand: open the statement PDF for the `through` date at https://fiscal.treasury.gov/reports-statements/dts/ .
Table II "Total Deposits" and "Total Withdrawals" (the lines that exclude debt) should equal `in` and `out`,
for the day and for the fiscal year to date. Table I gives the opening and closing balance.

Every day in the file must satisfy: groups + debt line = published total, and opening balance + deposits -
withdrawals = closing balance (within 2 million, rounding), and each day opens where the day before closed.

## Known limits

- This is cash through one account, the Treasury General Account. It is not the official budget deficit, which
  comes from the Monthly Treasury Statement and counts some things differently.
- The interest line is interest paid in cash, mostly on notes and bonds. The bill discount is counted by the
  Treasury on the day a bill is sold, not as it builds up, so "interest with the bill discount" mixes two timings.
  Small discounts on notes and bonds and the inflation increment on TIPS (also in Table III-B) are not counted.
- The equation tiles (gap = borrowing and cash change) are worked out by `dcCover` in `page.js`; `build.mjs`
  tests it with made-up numbers for every mix of signs and stops the build if one reads wrong.
- Tax refunds in Table II are the direct-deposit lines. Refund checks have no separate line there; the page shows
  the Table V figure in the refund row and does not add it.
- Agency lines are who paid, not what for. "Defense Department" is not the same as the defense budget function.
- History starts with fiscal 2024 (`FIRST_FY`). The Treasury changed the line layout on 2023-10-02, and earlier
  years do not map onto the same groups.
- Year-to-date figures are the Treasury's running totals. They can differ from the sum of the daily figures,
  because the Treasury corrects earlier days through the running total.
- A day's figure for one line can be negative (a correction or a reversal). It is shown as published.
- If the API is down or a check fails, the file keeps its last numbers; the page shows the date they run through.
