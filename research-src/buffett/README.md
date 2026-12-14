# The Buffett Letters: research exhibit

Page: `research/buffett-letters.html` (live path `/research/buffett-letters`). Linked from the Theory page.

## Files
| File | What it is |
|---|---|
| `ontology.json` | Thesis, 5 domains, 15 themes with subthemes and mechanisms, 7 propositions, relationship edges |
| `claims.json` | One record per checked passage: paraphrase, kind, status, source, locator, qualifications |
| `sources.json` | Source registry: every letter, with link, status and date checked |
| `history.json` | Eras and timeline entries, nine cases, ten tensions |
| `theory.json` | Seven mechanism diagrams, four forces, hypotheses H1 to H7, safeguards |
| `essay.json` | The 18-section essay |
| `styles.css` | Page styles (inlined into the page at build) |
| `build.mjs` | Draws the page from the JSON |
| `check.mjs` | Data, provenance, formula and page checks |
| `browser-check.cjs` | Browser checks at 375, 768 and 1440 px |
| `../../research/buffett-lab.js` | Calculator formulas (pure functions) |
| `../../research/buffett-charts.js` | Chart drawing (pure functions) |
| `../../research/buffett-letters.js` | Page behaviour |

## Adding research
1. Edit the JSON. Other records refer to a claim by id; a reference `B01` also matches `B01-1977`, `B01-1979`.
2. `node research-src/buffett/build.mjs`
3. `node research-src/buffett/check.mjs`

## Rules the checks enforce
- A claim may be `verified` only if it is a documented observation, has a locator, and every source it cites is
  itself `verified` and is not a secondary archive.
- `not_found` and `contested` claims appear only in the open-items table, never beside the text.
- No orphan ids, no duplicate ids, no edge to an unknown theme, no stale page.
- Do not add counts, node sizes or rankings that imply how often a theme occurs. If counts are ever added, publish
  the denominator, coding unit, inclusion rules, multi-label handling, coverage dates and review method with them.

## Browser checks
```
python3 -m http.server 8937 --bind 127.0.0.1 &
PW=<path to node_modules/playwright> node research-src/buffett/browser-check.cjs [folder for screenshots]
```

## Publishing
`tools/commit_data.sh` copies the `research/` folder to Cloudflare Pages with the rest of the site, so the page
goes live at the first data round after the branch is merged to `main`. `research-src/` is not published.
The letter texts used for checking are kept outside the repository and are never published.
