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
