# Research section

Everything under /research/ on the site is built from this folder.

- `hub/registry.json` lists every study and tool. `node research-src/hub/build.mjs` writes `research/index.html` (the Research hub).
  Sections: letters, authors, books, tools. A section with no live item is not shown. Status `draft` keeps an item off the page.
- One folder per study, e.g. `buffett/`. Each has its own JSON data, a `build.mjs` that writes `research/<slug>.html`, and a `check.mjs`.
- Shared look: `buffett/styles.css` and `siteHeader()` in `buffett/build.mjs` (move both to `shared/` when the second study arrives).
- Light and dark: `assets/theme.js`; pages style light mode under `:root[data-theme="light"]`.

To add a study: copy the folder pattern, build the page into `research/`, add one item to `hub/registry.json`, rebuild the hub.
