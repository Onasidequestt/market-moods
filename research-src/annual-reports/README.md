# What Companies Now Say Could Go Wrong

- `fetch.py` writes `data/annual-reports.json` (compact index: counts, word counts, themes) and
  `data/annual-reports/<TICKER>.json` (one per company: every added, dropped and rewritten heading, accession numbers,
  links). Sources: SEC EDGAR only (`company_tickers.json`, `data.sec.gov/submissions`, the 10-K main document).
  Run by `.github/workflows/annualreports.yml` every morning. `--selfcheck` runs its tests; `--only AAPL,MSFT` reads a
  few companies; `--minutes N` stops starting new companies after N minutes.
- `build.mjs` writes `research/annual-reports.html` from `page.css`, `page.js` and `../tools-shared/kit.js` (plus the
  shared styles in `../buffett/styles.css` and `../smart-money/page.css`). The page reads the JSON in the browser.
- Downloads are cached in `~/marketmoods-annual-reports/cache` (or `$AR_CACHE`); at most 3 SEC requests a second.

## Incremental runs

Each detail file stores the two accession numbers it was built from and a `v` (parser version). A company is read again
only when its newest 10-K accession changes or `VERSION` in fetch.py is raised. A normal day costs one submissions
request per company (~500 requests, about 3 minutes) plus two documents for each company that filed a new 10-K.
A first run from nothing takes about 35 minutes; it stops starting new companies after `--minutes` and commits.

## Cutting out Item 1A

Longest span from an "Item 1A" heading to the next "Item 1B / 1C / 2 / 3" heading; the table of contents gives a
short span and loses. A span that never reaches a next item is a mention in running text and is ignored. Reports
built on a cross-reference index (GE, Intel, McDonald's) have no "Item 1A" heading: then the longest span from a
"Risk Factors" title (or bold lead-in, GE's "RISK FACTORS. The ...") to the next section title is used. Under 400
words means the risks are elsewhere (Wells Fargo puts them in its annual report to shareholders, an exhibit): listed
as "could not be read" with the reason, never guessed.

## Splitting into risks

A heading is a block whose letters are at least 75% bold, italic, underlined, larger than the body text, or in a
colour other than the body's (Intel uses blue type, not bold). Styled lines followed at once by another heading, or
reading "Risks related to ...", are group titles. If most headings in a report are full sentences, a styled line
with no full stop is a sub-title, not a risk (Microsoft). A bold first sentence running into plain text in the same
paragraph is a heading too (Chevron, Union Pacific, GE). Lines repeated three or more times (running page headers)
and page numbers are dropped. With fewer than 5 headings found, a fallback uses short one-sentence paragraphs
followed by a long paragraph.

## Splitting: what is not a risk

Intro and closing lines ("The above summary is subject in its entirety ...", "Our operations and financial results are
subject to various risks ..."), lines of a summary list (no body under them), sub-titles of four to eight words with no
verb ("Plan Design and CPA", "Competition in the technology sector"), lines with neither a verb nor the word "risk",
footnotes, and running page headers are left out. Pieces of one heading cut by a line or page break are joined (the
next piece starts in lower case, or the first ends on a connector word). "Risks related to ..." is a group title only
when another heading follows at once; with its own body it is a risk (J&J, Corning). Duplicate headings keep the
longer body. Leading bullets and quotes are stripped.

## Matching (three passes)

1. Close heading (difflib ratio >= H_SAME 0.80) or close vocabulary (Jaccard on word sets >= B_SAME 0.40), or both
   moderately close (H_PAIR 0.50 and B_PAIR 0.30). Greedy, best first.
2. Leftover new risks against leftover old risks of the same company: paired (as rewritten) when either text has at
   least P2_PHRASE 0.15 of its three-word phrases in the other, or headings and bodies both share 20% of their words
   (P2_HEAD, P2_BODY). This catches a reworded heading over the same subject (JPMorgan "Conduct failure ...",
   PayPal "ESG ..." vs "Environmental, social and governance ...").
3. A leftover new risk with at least MOVED 0.30 of its phrases somewhere in last year's whole section was moved or
   split out of another risk: counted as rewritten, not added (Edwards "Health care legislation", 0.94). A leftover old
   risk with at least MERGED 0.30 of its phrases surviving somewhere this year was merged: not listed as dropped
   (Regeneron "Obtaining and maintaining regulatory approval", 0.88). On the check set, false "dropped" risks sat at
   0.32-0.43 and real ones mostly under 0.28, so 0.30 was chosen; it costs one real removal (JPMorgan's immigration
   risk, 0.34). Topic-label reports (Pfizer: "MANAGED CARE TRENDS") are read with the verb rule off when strict
   rules find fewer than five headings.

Rewritten: a pass-1 pair whose word sequences keep less than half in common (B_REWRITE 0.50), and every pass-2 pair.
Measured on the first 70 companies, genuinely new risks almost all had under 0.20 of their phrases anywhere in last
year's section (Kimberly-Clark's merger risks 0.00-0.10, J&J's separation risks 0.06-0.16, Apple's AI risk 0.16).

Flagged: a company that rewrote and regrouped its whole list (fewer than REORG 0.30 of last year's risks, at least 8,
kept unchanged), or whose headings are broken across lines (WRAPPED 0.30 of headings glued from separate lines, or many
fragments), gets `flag`. It is left out of every count on the page; its card shows only the reason and the filing link.
Fewer than COARSE 8 headings in either year: `coarse`, also left out of every count. The ranking uses only companies with
at least RANKED 15 risks in both years.

## New risks (strict test)

compare() only proposes candidates. strict_new() keeps a candidate as new only if all of these hold (newness()):
- heading: with the company's name and we/us/our treated alike and stock words (RISKY: "adversely affect our business"...)
  ignored, less than NEW_HS 0.45 of its subject words (weighted by rarity in last year's section) appear in any one
  last-year heading plus the first 60 words of that risk; and its first five words do not open any sentence of last
  year's section (Eaton: "Operating globally subjects Eaton to");
- text: less than NEW_BC 0.45 of its repeated subject words appear inside any one last-year risk (a split, KKR);
- theme: no last-year heading already matches the same THEMES entry (AI, tariffs...).
Headings that fail quote_ok() (lowercase start, cut-off end, unclosed quote) are never shown; ALL-CAPS ones are tidied.
Rewritten and dropped lists are kept only inside each company's card; they are not reliable and are counted nowhere.

## Check sets

Tuning: the 20 companies of the first review (AAPL, KMB, JPM, CDNS, EW, PYPL, GEV, JNJ, GLW, REGN, MSFT, NVDA, TSLA, ORCL,
PANW, INTC, UNP, AVGO, V, LRCX) plus the final reviewer's 12 (ETN, KKR, FLEX, EBAY, CVX, AXP, CNP, CRL, SWK, MCHP, FDS, FIX).
Held out (CHECKED in fetch.py): RKT, CEG, APA, DASH, ARE, MLM, SOLV, BE, DECK, ATO. All 32 candidate headings were labeled
by reading both filings before the strict test was run on them. The test kept 17, of which 15 were truly new (88%), and
found 15 of the 24 truly new risks: it misses real new risks more often than it lists wrong ones. Two of the ten (ARE,
DECK) are now flagged and not counted. An independent check on 16 other companies found 79 of 81 listed new risks truly new.

## Themes

`THEMES` in fetch.py: whole words (a trailing * marks a stem), looked for only in the new headings of companies that are
compared (not flagged or coarse). Because of the theme rule above, a long-standing theme (cyber, climate) rarely counts.
Chosen by reading `words`.

## Predecessor filers

`PREDECESSOR` maps a ticker to the SEC number used before a holding-company change (ExxonMobil, 34088), so its earlier
report is found.
