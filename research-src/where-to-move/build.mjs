#!/usr/bin/env node
/* Builds research/where-to-move.html. The page reads data/where-to-move.json (and data/where-to-move/geo/*, data/where-to-move/sources.json)
   in the browser, so a hand-made data update needs no rebuild. Rebuild only when body.html, page.css or page.js change.
   Page css is written for a stand-alone page; scope() below puts every rule under .wm-page so it cannot touch the site header. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const rd = (...p) => readFileSync(join(here, ...p), "utf8");

/* the part of the shared site css that styles the header, the page frame and the footer (not the Buffett page's own widgets) */
const lines = rd("..", "buffett", "styles.css").split("\n");
const cut = (a, b) => lines.slice(lines.findIndex((l) => l.includes(a)), b ? lines.findIndex((l) => l.includes(b)) : undefined).join("\n");
const frame = [
  cut(":root {", "/* section rail */"),
  lines.filter((l) => /^\s*(main \{|\.wrap \{|\.eyebrow|\.end|footer \{|\.tag \{)/.test(l)).join("\n"),
  cut("/* ---- light mode", ':root[data-theme="light"] .graph').replace(/\n\s*:root\[data-theme="light"\] nav\.rail[^\n]*/, ""),
  lines.filter((l) => /^\s*:root\[data-theme="light"\] \.btn:hover/.test(l)).join("\n"),
].join("\n");

/* scope page.css under .wm-page */
function scope(css) {
  const mapSel = (s) => {
    s = s.trim();
    if (s === ":root") return ".wm-page";
    if (s === "html[data-theme=dark]") return ':root:not([data-theme="light"]) .wm-page';
    if (s === "body") return ".wm-page";
    if (s === "*") return ".wm-page, .wm-page *";
    return ".wm-page " + s;
  };
  let out = "", i = 0;
  const block = (src) => {
    let o = "", k = 0;
    while (k < src.length) {
      const br = src.indexOf("{", k); if (br < 0) { o += src.slice(k); break; }
      const head = src.slice(k, br).trim();
      let d = 1, j = br + 1; while (d && j < src.length) { if (src[j] === "{") d++; else if (src[j] === "}") d--; j++; }
      const inner = src.slice(br + 1, j - 1);
      if (head.startsWith("@media")) o += head + "{" + block(inner) + "}\n";
      else o += head.split(",").map(mapSel).join(",") + "{" + inner + "}\n";
      k = j;
    }
    return o;
  };
  return block(css.replace(/\/\*[\s\S]*?\*\//g, ""));
}
const css = frame + "\n" + scope(rd("page.css"));
const js = rd("page.js");
const body = rd("body.html");
const title = "Where Could an American Move? 198 Places, Tiers, and the Three Doors";
const desc = "A calculation across 198 places: whether an American can buy a home, live long term or become a citizen, scored on access, safety, a balanced society, climate and affordability, with every country in five tiers, a map, adjustable weights and the places that are closed or not confirmed. A dated snapshot from public sources. Not legal or immigration advice.";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>${esc(title)} | Market Moods Research</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/where-to-move.html">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,400&display=swap">
<meta property="og:title" content="${esc(title)} | Market Moods Research">
<meta property="og:description" content="${esc(desc)}">
<meta name="description" content="${esc(desc)}">
<style>
${css}
</style>
</head>
<body class="js">
<a class="skip" href="#main">Skip to the page</a>
<div class="glow" aria-hidden="true"></div>
${siteHeader(false)}
<main id="main">
<div class="wm-page">
<noscript><div class="card noscript">This page draws its map and lists in the browser. Please turn on JavaScript to see them.</div></noscript>
${body}
</div>
<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="./">All research &rsaquo;</a></div></div></div>
</main>
<footer><span id="foot"></span> Independent research by Market Moods, not affiliated with or endorsed by any government named on this page.</footer>
<script>
${js}
</script>
</body>
</html>
`;
writeFileSync(join(root, "research", "where-to-move.html"), html);
console.log("wrote research/where-to-move.html", (html.length / 1024).toFixed(0) + " KB");
