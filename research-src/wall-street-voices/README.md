# Wall Street voices

Source for `research/wall-street-voices.html`. The page shows what professionals said and did about U.S. stocks going into 2027: firm outlooks, money moved, economists, company analysts, strategists, prediction-market odds, investor polls, on-air clip titles and headlines. Each group is shown on its own terms and nothing is merged into one number.

## A one-time snapshot

The data was collected Dec 17 to 18, 2026, and it does not update. There is no fetch script and no scheduled job. The page says this in its stamp, deck and Method section.

## Rebuild

    python3 -B research-src/wall-street-voices/assemble.py --selfcheck   # checks only
    python3 -B research-src/wall-street-voices/assemble.py               # writes data/wall-street-voices.json
    node research-src/wall-street-voices/build.mjs                        # writes research/wall-street-voices.html

`assemble.py` reads only `inputs/` plus `data/market.json` and `data/market-cycle.json` (S&P 500 closes). `build.mjs` inlines `../buffett/styles.css`, `../smart-money/page.css`, `base.css` and `page.css`, plus `../tools-shared/kit.js` and `page.js`.

## Inputs

These are copies of the files the collection produced:
- `inputs/v2.json`: the strategist board, investor surveys, on-air clip reading and headline counts.
- `inputs/outlooks.json`: the firms' 2027 outlook documents.
- `inputs/outlooks_added.json`: further outlooks from the firms' own documents (17 records from two later passes, copied from `research-src/media-tone/v2/parts/outlooks_more.json` and `outlooks_more2.json`). Only own-document records were taken; the press-reported targets in those files were not. The file lists every edit made on the way in (`edits`): UBS's downgrade is a global view, so its U.S. direction is not stated; Deutsche Bank's direction is not stated (it had been inferred from its target); Barclays Private Bank's "upgrade" is shown as up, ordinary; Capital Group's "municipal bonds" label is dropped; the second Morgan Stanley Research record is left out (same unit), and its link is a second source on the existing row.
- `inputs/positioning.json`: CFTC, SEC, OCC, FINRA and ICI series.
- `inputs/forecasters.json`: Livingston, SPF, NY Fed SME, Fed SEP, CFO Survey, NABE and Polymarket.
- `inputs/analysts.json`: FactSet, LSEG and the target history.
- `inputs/transcripts.json`: a trimmed note of why no show transcripts were read.

No raw downloads, PDFs, audio or feed XML are kept.

## Sources and terms cautions

- **FINRA margin debt and ICI money fund assets** are held in the inputs but not shown. Their terms restrict republishing, and permission was not asked. Do not add them back without written permission.
- **Kalshi:** links only. Its developer agreement bars storing or sharing prices.
- **Polymarket:** prices were read once through its public data service. Dollar volumes are not shown.
- **Firm outlooks, FactSet and AAII:** public pages for personal use. They are quoted briefly with credit and a link.
- **AAII:** only the latest week is shown.
- **On-air wording** is the channel's clip title, not a transcript. The networks' terms forbid automated download or mining of audio, so none was downloaded.
- **Strategist targets** come from news roundups (CNBC, TKer, Business Insider via Yahoo Finance), not the firms' own notes.
- **Left out as doubtful:**
  - medians seen only in search snippets
  - a chart-read Bloomberg figure
  - target years before 2022
  - the ICI stock mutual fund flows, which have unexplained outliers

## Review fixes (Dec 18, 2026) and back-office detail kept off the page

- **Futures expiry weeks.** S&P 500 futures expire on the third Friday of March, June, September and December. In each expiry week the CFTC asset-manager net position (from `data/who-trades.json`, `futures.markets`, copied into `inputs/positioning.json`) dips 2.5 to 7.4 points and recovers 8.6 to 12.7 points the next week (all 11 complete cases since Dec 2023, e.g. 2026-09-15 37.0 then 09-22 49.4); dealers' figure (not shown) moves the other way: up in the expiry week, then back the next. A separate measurement found leveraged funds (hedge funds) NOT clearly affected: in 8 of 11 expiry weeks their move was smaller than a typical week's. Expiry weeks are still left out of both rows so the two are compared on the same weeks. `assemble.py` (`expiry_row`) leaves expiry weeks out of both sides: 4-week average of the last 4 non-expiry weeks against the 4 non-expiry weeks ending 13 weeks earlier, threshold a quarter of the population standard deviation of non-expiry weeks; place-in-history is the share of non-expiry weeks at or below the last non-expiry reading. Snapshot result: asset managers 43.1 on 2026-12-08 (raw 2026-12-14 expiry reading 35.7), cutting (43.1 vs 45.65), 23% of 145 weeks (was "cutting, 3% of 157" with expiry weeks in); leveraged funds -10.6, less short than before (-11.1 vs -15.25), 96% (was 100%).
- **On-air reclassification.** `NOT_CALLS` in `assemble.py` sets 7 named clip titles to "not a market call" after a second AI pass (Claude) re-read every named call against the rule "the title states which way U.S. stocks as a whole, or a large part of them, are going": El-Erian, Boockvar, Parker (reviewer), plus Toomey, Davis, Stockton and Lavorgna. Named calls: 17 before, 10 after (6 up, 3 down, 1 mixed).
- **Polymarket.** Read through the documented Gamma API (docs.polymarket.com/market-data; terms at polymarket.com/tos), 2-second gaps, about 12 requests. The fed-cuts rows for 4 to 12+ cuts are summed into one "4 or more" row. Settlement text is cut to one sentence or a plain summary (`RES_SHORT`).
- **Kalshi.** Series tickers KXINXY, KXRECSSNBER, KXRATECUTCOUNT; Developer Agreement v1.1 section 3.1 bars storing prices; the terms page returned HTTP 429.
- **Other sources behind the page:** CFTC via `data/who-trades.json`, OCC via `data/options-activity.json`, SEC buybacks via `data/buybacks.json`, SEC Form 4 via `data/insiders.json`, 13F and Z.1 via `data/smart-money.json`; S&P closes from `data/market.json` and `data/market-cycle.json`; YouTube clip titles from `youtube.com/feeds/videos.xml` per channel/playlist; network terms for audio: iheart.com/legal/terms (Bloomberg) and nbcuniversal.com/terms/prohibited-actions (CNBC).
- **Outlook review fixes.** Publication dates re-checked against each linked page (Janus Henderson Dec 9, Allianz Nov 24, Capital Group Dec 3, MFS Dec 9, Northern Trust Dec 8, J.P. Morgan Global Research Dec 7 from page metadata, Morgan Stanley podcast Nov 18; LPL's report shows no date). The 10-year column is "10-year yield in 2027": each figure carries `kind` (`end` = point for the end of 2027, `average`, `range`); the strip's middle counts each range by its midpoint and the note gives the count of each kind (5 end, 4 range, 1 average; middle 4.85%). Lazard's "raise rates to 4.25%-4.5% in the first quarter" counts as one 2027 increase, the same rule as RBC (11 documents with a count, middle 1). Lazard and Barclays Private Bank link the chapter that holds the quoted words; their other chapters are listed in `pages`.
