# where-to-move

Page: `research/where-to-move.html` ("Where could an American move?"). Data: `data/where-to-move.json`, plus map files in `data/where-to-move/` (`geo/countries-110m.json`, `geo/idmap.json`, `geo/capitals.json`, `geo/LICENSE-world-atlas.txt`) and `data/where-to-move/sources.json` (the source and licence lines the page prints).
Build the page (only when `body.html`, `page.css` or `page.js` change): `node research-src/where-to-move/build.mjs`. The page reads the data files in the browser and makes no request to any other host.

## This is a hand-built, dated snapshot
There is no scheduled refresh and no GitHub workflow. The numbers are as of 2026-12-30 (`generated` in the json). Nothing on the page updates by itself. To update it, rebuild the data by hand (below), replace the json files, and change nothing else unless the wording needs it.

## How the data was made
`data/where-to-move.json` is a copy of `world.json` from the private study this page was moved from. It was produced by that study's `build_world.py` from three kinds of input:
- Public indicators per country, fetched once on 2026-12-30 by that study's `build_indicators.py` (standard library only, honest User-Agent, no disguised reader): World Bank (price level, GDP per person, homicide rate, governance indicators, Gini, life expectancy, health coverage, population, climate averages 1991-2020, capital location; CC BY 4.0), UNDP Human Development Index (CC BY 3.0 IGO), U.S. State Department travel advisories (public domain), Wikidata official languages (CC0), FVAP Overseas Citizen Population Analysis 2024 (U.S. Government work; only 11 countries are in a readable table), UN DESA International Migrant Stock 2024 (people born in the U.S., via Our World in Data, CC BY 4.0).
- A hand-kept answer per country for the three doors (buy a home, live long term, become a citizen), read from official pages where possible, each with its source page and, where quoted, a short passage (Wikipedia passages are CC BY-SA 4.0 and link to their article). Some answers were corrected after an independent review (`corrected_after_review`). Where a residency route could not be confirmed from a page the country is "not confirmed", not "closed".
- The scoring rules in the json itself (`weights`, `access_weights`, `zone_points`, `climate_mix`, `society_mix`, `ease_weights`, `door_points`, `tier_cap_rule`). The page computes nothing the json does not contain, except re-sorting when a reader moves the sliders.
- `climate_label` is derived by this study from country-average temperature and rain (rule in `climate_rule`); it is not an official climate class.
Source, licence and credit lines for every indicator are in `data/where-to-move/sources.json`. The page prints them under "Limits and sources". The full per-field table (coverage, years, known gaps) was in the study's `SOURCES.md`; the main points: a country average hides regional differences, some "latest" values are old (the page flags years of 2015 or earlier), and the UN and FVAP totals are estimates.

## Map files
- `countries-110m.json`: world-atlas 2.0.2 TopoJSON built from Natural Earth 1:110m countries (public domain; packaging ISC, see `LICENSE-world-atlas.txt`), downloaded 2026-12-30 from the jsDelivr copy of the npm package.
- `idmap.json`: ISO 3166-1 alpha-3 code to shape id, built by matching country names to shape names. Countries missing from it have no shape at 110m and are drawn as dots.
- `capitals.json`: capital longitude and latitude per ISO3 code from the World Bank country metadata (CC BY 4.0); Vatican City, Cook Islands and Niue added by hand. Used only to place the dots.
These were made by the study's `site/build_support.py` (not kept here; the three files are the output).

## What changed when the page was moved
- Re-skinned to the site frame: shared header, light/dark toggle (the page no longer has its own), "Research tool" eyebrow, footer. The old stand-alone top bar became a section nav under the header.
- All page css is wrapped under `.wm-page` by `build.mjs` so it cannot affect the site header; two page classes that clashed with site classes were renamed (`btn` to `wbtn`, `tag` to `wtag`).
- Colors of the page chrome now come from the site's light and dark palette. The tier, door and map colors are unchanged.
- Added a plain notice under the title: a calculation and a dated snapshot, not legal or immigration advice. The footer line no longer says "private study page".
- Fonts: the page loads Fraunces from Google the same way the other research pages do. That is its only outside request.
- Data and map files are fetched from `data/where-to-move*` instead of `../data/world.json` and `geo/`.
Every view, the wording of the lede, tiers, limits and source lines are unchanged.

## Known limits
See the page's own "What this page cannot tell you". Laws change; the page is a snapshot of 2026-12-30.
