# What Changed in the Fed's Statement

- `fetch.py` writes `data/fed-statement.json` (about 700 KB, 248 statements, February 1994 on) from federalreserve.gov:
  the FOMC calendar page, one "historical materials" page per older year, and each statement's own page. Only the
  link the Fed labels "Statement" is taken, so implementation notes and other releases stay out. Run by
  `.github/workflows/fedstatement.yml` on weekday afternoons and twice a day as a catch-up. A normal run reads the
  calendar page, downloads any statement it does not have and reads the latest three again (a correction by the Fed
  is picked up); the Sunday run uses `--full`. `--full` reads everything again (about 280 pages, 3 minutes); a page that fails
  keeps its last copy. Every roll call is counted twice (`vote_for` against `name_count`) and the run stops if they differ. `--selfcheck` runs its tests. `FS_CACHE=<dir>` keeps downloaded pages for development.
- `build.mjs` writes `research/fed-statement.html` from `page.css`, `page.js` and `../tools-shared/kit.js`. The page
  reads the JSON in the browser, so a data refresh needs no rebuild.
- The word comparison (sentences matched, then words) lives in `page.js` and runs in the browser, so any two
  statements can be compared. `node -e 'require("./research-src/fed-statement/page.js")'` exposes `compare` for tests.

## One statement in the JSON

`d` release date, `url` the original, `meeting` the meeting as the Fed names it, `unsched` unscheduled meeting or
conference call, `p` the paragraphs, `vote` the vote paragraphs (kept out of the comparison), `for` / `against` names,
`tally` [for, against] when the statement gives the count in its first line (from June 2026), `rate` [low, high] in
percent (equal before December 2008), `rate_text` the Fed's wording, `moved` the change the statement states (hundredths
of a point), `carried` true for two 1999 statements that say "unchanged" without a number, `rate_quote` the sentence that gives the
rate only roughly (seven statements, 1995 to 1998), `other` a short reason (or true) for a narrow unscheduled notice
that is not a policy statement (`NARROW` in fetch.py; left out of the charts and of the default comparison).

## Rules

- Show what changed. Never label a statement or score its tone.
- Federal Reserve Board text is in the public domain; the Board asks to be cited (federalreserve.gov/disclaimer.htm).
- Typographic characters are made plain in `clean()` (non-breaking hyphen, curly quotes) so they do not show as changes.
- Statements before June 30, 1999 name no exact target, so `rate` is null there.
