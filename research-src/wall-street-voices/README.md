# Wall Street voices

Source for `research/wall-street-voices.html` and its daily refresh. The page shows what professionals said and did about U.S. stocks going into 2027: firm outlooks, money moved, economists, company analysts, strategists, prediction-market odds, investor polls, on-air clip titles and headlines. Each group is shown on its own terms and nothing is merged into one number.

## What refreshes and what is kept by hand

The page refreshes once a day on the Mac mini, not in GitHub Actions, because the clip titles are read by the language
model served on that machine (llama-server, OpenAI-style API, 127.0.0.1:8781). `tools/voices_round.sh` runs the round;
`tools/com.marketmoods.voices.plist` is the LaunchAgent for it (06:30 local time, log in `~/MARKET_MOODS/logs/voices.log`;
written but not installed).

The round takes a lock (`voices-round.lock` in the repo's git directory) so two rounds never overlap; a lock older than
3 hours is taken over. The whole round has an outer limit (`VOICES_ROUND_MINUTES`, default 90), each model call 90
seconds, and model reading as a whole 20 minutes (`VOICES_READ_MINUTES`); clips not read in time wait for the next run.
`--overlay` always implies `--dry-run`. If the push is rejected because main moved, the worktree is thrown away and
the whole round (fetch, update, rebuild, check.js) runs once more; a second rejection gives up until the next day.
Commits are made as "Market Moods refresh (mini)" `<mac-mini@users.noreply.github.com>`, the address the mini's
other local commits use.

| Block | Source | How often | State file |
| --- | --- | --- | --- |
| On air | YouTube public Atom feeds (the list in `inputs/v2.json` `onair.feeds`), titles and descriptions only | daily | `inputs/onair_store.json` |
| Money moved | the site's own `data/who-trades.json`, `buybacks.json`, `insiders.json`, `options-activity.json` | daily (moves when they do) | `inputs/live.json` `money` |
| Odds | Polymarket Gamma API, the four markets in `inputs/forecasters.json` | daily | `inputs/live.json` `odds` |
| Individual investors | AAII's public survey page, latest week only (week to Dec 16, 2026) | kept by hand: AAII's site blocks automated reading, so the job never contacts aaii.com | `inputs/v2.json` `surveys` |
| S&P 500 close | `data/market.json`, last finished session | daily | `inputs/live.json` `spx` |
| Firm outlooks, strategists' board, economists, FactSet, Bank of America survey, headlines | hand-kept files below | never on their own; each shows its own date | `inputs/*.json` |
| Link watch | the outlook and board links, main page text hashed with dates and times blanked; finance.yahoo.com and cnbc.com links are skipped (their pages rotate) and are checked by hand | weekly | `inputs/watch.json`, `review_queue.json` |

Each block refreshes on its own. A block that fails keeps its last good data and its own date; the reason goes to the log
and the run still succeeds. Files are written only when their content changes, so a second run the same day writes
nothing. Each Polymarket market keeps two local dates: `price_changed` (the last time a price moved) and `read` (the last
successful read); the page's date for odds is `read`. The money block keeps, per row, the date of the source file the
row comes from and that file's normal cadence (CFTC 10 days, the others 3 or 7); a row whose file is more than its
cadence + 7 days old is tagged with its real date, and the block's date is its oldest source.
Each daily block records `checked`, the date of its last successful refresh (never the run date). If that date, or the
data it found, is more than 7 days old (for money: any source file past its cadence + 7 days), assemble.py marks the block `stale`: its section tag then says "not refreshed
since <date>" and the "What refreshes" line leaves it out of the "checked every day" list (assemble.py selfcheck covers this).

**On air.** Clips published in the last 30 days are kept (`WINDOW`, capped at `MAX_ITEMS`). Each clip is read once and
the reading is cached by video id. Reading is two steps with the local model (`RULES1`, then `RULES2` for anything marked
a call): kept only when the subject is `us_market`, `states_direction` is true and the two directions agree. The quoted
words must be found letter for letter in one clause of the title and be at least two words. A speaker is credited
only if the TITLE names them (whole words, case-insensitive): a two-word name, or a surname of 4+ letters; the
description may only expand a surname found in the title into the full name. A firm is kept only if the title names it.
Otherwise the call is shown without a name. On-air counts as refreshed (`read_ok`) only when at least 90% of the feeds
answered and every clip in the window is read; when any feed failed, the page says how many answered. The store is
written one clip per line so daily diffs stay small. Readings: `"n"` not a call, `"x"` set aside by the second check, `"w"` set aside because the words were not in the
title, or the call itself. If the model server is down, clips stay unread and are left out of every count. The 525 clips
of Nov 17 to Dec 18, 2026 (read by Claude, with a second Claude pass over every named call) are imported once from
`inputs/v2.json` with `"by": "dec"` and are never re-read; the 7 titles in `NOT_CALLS` (`assemble.py`) stay set aside
while they are in the window. Measured on those 525 titles (42 market calls): the two steps with the title-only speaker and quoted-words rules kept 28 and added 1; the
first step alone kept 37 and added 28. The feeds list only each channel's latest 15 uploads, so on busy days some clips
are never seen.

**Review queue.** `review_queue.json` lists firm, link and the date a change was noticed. Nothing from it is published:
a person reviews the page, updates the hand-kept input if the firm's view changed, and removes the line. It keeps at
most 200 entries (oldest dropped).

## Rebuild

    python3 -B research-src/wall-street-voices/update.py --selfcheck     # tests only
    python3 -B research-src/wall-street-voices/update.py                 # refresh (add --only odds,spx to run some blocks; --no-model to skip reading)
    python3 -B research-src/wall-street-voices/assemble.py --selfcheck   # checks only
    python3 -B research-src/wall-street-voices/assemble.py               # writes data/wall-street-voices.json and the hub card facts
    node research-src/wall-street-voices/build.mjs                        # writes research/wall-street-voices.html
    tools/voices_round.sh --dry-run                                       # the whole round in a throwaway worktree, no commit

`assemble.py` reads `inputs/` plus `data/market-cycle.json` (month-end closes). It also writes the three facts, the
summary and the date on the hub card (`research-src/hub/registry.json`, item `wall-street-voices`) from current data, so
the hub never shows a stale fact. `build.mjs` inlines `../buffett/styles.css`, `../smart-money/page.css`, `base.css` and
`page.css`, plus `../tools-shared/kit.js` and `page.js`.

## Hand-kept inputs

These are copies of the files the Dec 17 to 18, 2026 collection produced:
- `inputs/v2.json`: the strategist board, investor surveys, on-air clip reading and headline counts.
- `inputs/outlooks.json`: the firms' 2027 outlook documents.
- `inputs/outlooks_added.json`: further outlooks from the firms' own documents (17 records from two later passes, copied from `research-src/media-tone/v2/parts/outlooks_more.json` and `outlooks_more2.json`). Only own-document records were taken; the press-reported targets in those files were not. The file lists every edit made on the way in (`edits`): UBS's downgrade is a global view, so its U.S. direction is not stated; Deutsche Bank's direction is not stated (it had been inferred from its target); Barclays Private Bank's "upgrade" is shown as up, ordinary; Capital Group's "municipal bonds" label is dropped; the second Morgan Stanley Research record is left out (same unit), and its link is a second source on the existing row.
- `inputs/positioning.json`: CFTC, SEC, OCC, FINRA and ICI series as of Dec 18, 2026. The shown series are now recomputed daily (`inputs/live.json`); this file supplies only the notes and the reasons for the hidden series.
- `inputs/forecasters.json`: Livingston, SPF, NY Fed SME, Fed SEP, CFO Survey, NABE and Polymarket.
- `inputs/analysts.json`: FactSet, LSEG and the target history.
- `inputs/transcripts.json`: a trimmed note of why no show transcripts were read.

No raw downloads, PDFs, audio or feed XML are kept.

## Sources and terms cautions

- **FINRA margin debt and ICI money fund assets** are held in the inputs but not shown. Their terms restrict republishing, and permission was not asked. Do not add them back without written permission.
- **Kalshi:** links only. Its developer agreement bars storing or sharing prices.
- **Polymarket:** prices are read once a day through its documented public data service. Dollar volumes are not shown.
- **Firm outlooks, FactSet and AAII:** public pages for personal use. They are quoted briefly with credit and a link.
- **AAII:** only one week is shown, entered by hand from its public page; the job makes no requests to aaii.com. AAII shows the weekly reading publicly "for individual use"; the history is for members.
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
