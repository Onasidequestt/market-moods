#!/usr/bin/env node
/* Builds research/index.html, the Research hub, from registry.json.
   To add a study or tool: build its page into research/<slug>.html, then add one item to registry.json
   (status "live" shows it; "draft" keeps it off the page). A section with no live items is not shown. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { siteHeader, esc } from "../buffett/build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
export const people = JSON.parse(readFileSync(join(here, "people.json"), "utf8"));
export const registry = JSON.parse(readFileSync(join(here, "registry.json"), "utf8"));

export function validate(r = registry) {
  const errs = [], secs = new Set(r.sections.map(s => s.id)), ids = new Set();
  for (const it of r.items) {
    if (ids.has(it.id)) errs.push(`duplicate id ${it.id}`); ids.add(it.id);
    if (!secs.has(it.section)) errs.push(`${it.id}: unknown section ${it.section}`);
    if (!["live", "draft"].includes(it.status)) errs.push(`${it.id}: status must be live or draft`);
    for (const k of ["title", "summary", "href", "kind"]) if (!it[k]) errs.push(`${it.id}: missing ${k}`);
    if (it.status === "live" && !/^https?:/.test(it.href) && !existsSync(join(root, "research", it.href))) errs.push(`${it.id}: research/${it.href} does not exist`);
  }
  return errs;
}

export function page(r = registry) {
  const css = readFileSync(join(here, "..", "buffett", "styles.css"), "utf8");
  const live = r.items.filter(i => i.status === "live");
  const desc = "Research from Market Moods: long-form studies and tools on market psychology and economic reality. Independent research; not investment advice.";
  const card = i => `<li><a class="card study" href="${esc(i.href)}"><span class="kind">${esc(i.kind)}</span><h3>${esc(i.title)}</h3>${i.subtitle ? `<p class="sub">${esc(i.subtitle)}</p>` : ""}${people[i.id] ? `<p class="who"><b>Who:</b> ${esc(people[i.id].who)}</p>` : ""}<p>${esc(i.summary)}</p>${i.facts ? `<ul class="facts">${i.facts.map(f => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}<span class="open">Open &rsaquo;</span></a></li>`;
  const groups = r.sections.map(s => ({ s, its: live.filter(i => i.section === s.id) })).filter(g => g.its.length);
  const jump = `<nav class="jump" aria-label="Sections on this page">${groups.map(g => `<a class="c-${g.s.color || "s1"}" href="#h-${g.s.id}"><i aria-hidden="true"></i>${esc(g.s.short || g.s.title)} <b>${g.its.length}</b></a>`).join("")}</nav>`;
  const sections = groups.map(({ s, its }) => `<section class="sec grp c-${s.color || "s1"}" aria-labelledby="h-${s.id}"><div class="wrap"><div class="band"><p class="eyebrow gk"><i aria-hidden="true"></i>${its.length} ${its.length === 1 ? "page" : "pages"}</p><h2 class="h2" id="h-${s.id}">${esc(s.title)}</h2><p class="lede">${esc(s.blurb)}</p></div><ul class="studies">${its.map(card).join("")}</ul></div></section>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>Research | Market Moods</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,400&display=swap">
<meta property="og:title" content="Research | Market Moods">
<meta property="og:description" content="${esc(desc)}">
<meta name="description" content="${esc(desc)}">
<style>
${css}
  .c-s1 { --c: var(--s1); } .c-s2 { --c: var(--s2); } .c-s3 { --c: var(--s3); } .c-s4 { --c: #2aa893; }
  .jump { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
  .jump a { display: inline-flex; align-items: center; gap: 9px; padding: 9px 16px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--c) 55%, transparent); background: color-mix(in srgb, var(--c) 12%, transparent); color: var(--ink); text-decoration: none; font-size: 15px; font-weight: 600; }
  .jump a:hover { background: color-mix(in srgb, var(--c) 22%, transparent); }
  .jump a:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
  .jump i, .gk i { width: 10px; height: 10px; border-radius: 50%; background: var(--c); display: inline-block; }
  .jump b { font-weight: 500; color: var(--ink-2); }
  section.grp { scroll-margin-top: 16px; }
  section.grp .band { padding: 22px 0 0 22px; border-left: 4px solid var(--c); border-top: 1px solid color-mix(in srgb, var(--c) 45%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--c) 10%, transparent), transparent 85%); border-top-left-radius: 6px; }
  section.grp .band .lede { margin-bottom: 0; padding-bottom: 6px; }
  .gk { display: flex; align-items: center; gap: 9px; margin: 0 0 10px; color: var(--ink-2); }
  section.grp a.study { border-top: 3px solid var(--c); background: color-mix(in srgb, var(--c) 5%, var(--glass)); }
  section.grp a.study:hover { border-color: var(--c); }
  section.grp a.study .kind { color: color-mix(in srgb, var(--c) 78%, var(--ink)); }
  .studies { list-style: none; margin: 26px 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 18px; }
  a.study { display: flex; flex-direction: column; height: 100%; padding: 22px 22px 18px; color: var(--ink); text-decoration: none; transition: border-color .2s ease, transform .2s ease; }
  a.study:hover { transform: translateY(-2px); }
  a.study:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
  a.study .kind { font-size: 11px; font-weight: 600; letter-spacing: .2em; text-transform: uppercase; color: var(--ink-3); }
  a.study h3 { margin: 10px 0 0; font-family: var(--serif); font-variation-settings: "opsz" 144; font-weight: 500; font-size: 28px; line-height: 1.1; }
  a.study .sub { margin: 6px 0 0; font-family: var(--serif); font-style: italic; font-size: 17px; color: var(--ink-2); }
  a.study p { margin: 12px 0 0; font-size: 15px; line-height: 1.55; color: var(--ink-2); }
  a.study .who { font-size: 14px; padding-left: 10px; border-left: 2px solid var(--line-2); }
  a.study .who b { color: var(--ink); font-weight: 600; }
  a.study .facts { list-style: none; margin: 16px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
  a.study .facts li { font-size: 12px; padding: 3px 9px; border: 1px solid var(--line); border-radius: 999px; color: var(--ink-2); }
  a.study .open { margin-top: auto; padding-top: 18px; font-size: 14px; font-weight: 600; }
</style>
</head>
<body class="js">
<a class="skip" href="#main">Skip to the research list</a>
<div class="glow" aria-hidden="true"></div>
${siteHeader(true)}
<main id="main">
<section class="hero"><div class="wrap"><p class="eyebrow">Market Moods</p><h1 class="h2" style="margin-top:14px;font-size:clamp(38px,6vw,64px)">${esc(r.title)}</h1><p class="lede" style="max-width:44rem">${esc(r.lede)}</p>${jump}</div></section>
${sections}
<div class="wrap"><div class="end"><div class="go"><a class="btn main" href="../theory.html">The Energetic Theory of Markets &rsaquo;</a><a class="btn" href="../index.html">See the markets move &rsaquo;</a><a class="btn" href="../economy.html">See the economy &rsaquo;</a></div></div></div>
</main>
<footer>Educational analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by the people and companies studied.</footer>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errs = validate(); if (errs.length) { console.error(errs.join("\n")); process.exit(1); }
  const out = join(root, "research/index.html"), html = page();
  if (process.argv.includes("--check")) { if (!existsSync(out) || readFileSync(out, "utf8") !== html) { console.error("research/index.html is stale: run node research-src/hub/build.mjs"); process.exit(1); } console.log("hub is up to date"); }
  else { writeFileSync(out, html); console.log("wrote research/index.html", (html.length / 1024).toFixed(0) + " KB"); }
}
