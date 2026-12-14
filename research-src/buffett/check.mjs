// Checks for the Buffett Letters research page. Run: node research-src/buffett/check.mjs
// 1. data integrity   2. provenance rules   3. calculator formulas   4. built page is current and sane
// Optional 5: if a local cache of the letter texts exists (BUFFETT_LETTERS=dir, with anchors.json beside it),
// every verified claim's anchor phrase is searched for in the letter it cites. The cache is never published.
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { data, resolve, page } from "./build.mjs";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const Lab = createRequire(import.meta.url)(join(root, "research/buffett-lab.js"));
let pass = 0; const fails = [];
const ok = (cond, msg) => { if (cond) pass++; else fails.push(msg); };
const near = (a, b, tol = 0.5) => a !== null && Math.abs(a - b) <= tol;

/* the rules, as a function, so the tests below can also prove that bad data is caught */
export function validate(d) {
  const e = [], ids = new Set();
  const uniq = (id, what) => { if (!id) e.push(`${what} without id`); else if (ids.has(id)) e.push(`duplicate id ${id}`); ids.add(id); };
  const themeIds = new Set(d.themes.map(t => t.id)), domIds = new Set(d.domains.map(x => x.id)), srcIds = new Set(d.sources.map(s => s.id));
  const STAT = ["candidate", "verified", "not_found", "contested"], KINDS = ["documented_observation", "editorial_synthesis", "original_hypothesis", "illustrative_example"], ETY = ["association", "hypothesized_causal", "mathematical"];
  d.domains.forEach(x => uniq(x.id, "domain"));
  d.themes.forEach(t => { uniq(t.id, "theme"); if (!domIds.has(t.domainId)) e.push(`${t.id}: unknown domain ${t.domainId}`); if (!t.subthemes?.length) e.push(`${t.id}: no subthemes`); t.subthemes.forEach(s => { uniq(s.id, "subtheme"); if (!s.id.startsWith(t.id + "-")) e.push(`${s.id}: subtheme id must start with ${t.id}-`); if (!s.mechanisms?.length) e.push(`${s.id}: no mechanisms`); }); });
  d.edges.forEach(x => { uniq(x.id, "edge"); if (!themeIds.has(x.from) || !themeIds.has(x.to)) e.push(`${x.id}: edge points at an unknown theme`); if (x.from === x.to) e.push(`${x.id}: self edge`); if (!ETY.includes(x.type)) e.push(`${x.id}: bad edge type ${x.type}`); if (!x.label) e.push(`${x.id}: edge without explanation`); });
  d.sources.forEach(s => { uniq(s.id, "source"); if (!STAT.includes(s.status)) e.push(`${s.id}: bad status`); if (!/^https:\/\//.test(s.url || "")) e.push(`${s.id}: needs an https url`); if (s.status === "verified" && !s.accessedAt) e.push(`${s.id}: verified source needs accessedAt`); });
  d.claims.forEach(c => {
    uniq(c.id, "claim");
    if (!KINDS.includes(c.kind)) e.push(`${c.id}: bad kind`);
    if (!STAT.includes(c.evidenceStatus)) e.push(`${c.id}: bad evidenceStatus`);
    if (!c.paraphrase) e.push(`${c.id}: no paraphrase`);
    if (!c.themeIds?.length) e.push(`${c.id}: no themes`);
    c.themeIds.forEach(t => { if (!themeIds.has(t)) e.push(`${c.id}: unknown theme ${t}`); });
    if (!c.sourceIds?.length) e.push(`${c.id}: no source`);
    c.sourceIds.forEach(s => { if (!srcIds.has(s)) e.push(`${c.id}: orphan source id ${s}`); });
    if (c.kind === "documented_observation" && c.evidenceStatus === "verified") {
      /* the integrity rule: nothing is "verified" unless every source is verified, official and located */
      c.sourceIds.forEach(s => { const src = d.sources.find(x => x.id === s); if (src && src.status !== "verified") e.push(`${c.id}: labeled verified but source ${s} is ${src.status}`); if (src && src.collection === "secondary") e.push(`${c.id}: verified claim rests on a secondary source`); });
      if (!c.locator) e.push(`${c.id}: verified claim needs a locator`);
    }
    if (c.kind !== "documented_observation" && c.evidenceStatus === "verified") e.push(`${c.id}: only a documented observation can be verified`);
  });
  const refs = [];
  const need = (owner, o) => { (o.themeIds || []).forEach(t => { if (!themeIds.has(t)) e.push(`${owner}: unknown theme ${t}`); }); (o.claimRefs || []).forEach(r => refs.push([owner, r])); };
  d.eras.forEach(x => { uniq(x.id, "era"); x.entries.forEach((en, i) => need(`${x.id}[${i}]`, en)); });
  d.cases.forEach(x => { uniq(x.id, "case"); need(x.id, x); });
  d.tensions.forEach(x => { uniq(x.id, "tension"); need(x.id, x); });
  d.essay.sections.forEach(x => { uniq(x.id, "essay section"); need(x.id, x); if (!x.takeaway) e.push(`${x.id}: no takeaway`); });
  d.hypotheses.forEach(x => { uniq(x.id, "hypothesis"); need(x.id, x); });
  d.propositions.forEach(x => { uniq(x.id, "proposition"); need(x.id, x); });
  d.diagrams.forEach(x => uniq(x.id, "diagram"));
  refs.forEach(([owner, r]) => { if (!d.claims.some(c => c.id === r || c.id.startsWith(r + "-"))) e.push(`${owner}: reference to unknown claim ${r}`); });
  return e;
}

/* 1 + 2: the real data */
const errs = validate(data);
ok(errs.length === 0, "data: " + errs.join("; "));
ok(data.domains.length === 5 && data.themes.length === 15, "expected 5 domains and 15 themes");
ok(data.propositions.length === 7 && data.diagrams.length === 7 && data.hypotheses.length === 7, "expected 7 propositions, 7 diagrams, 7 hypotheses");
ok(data.edges.length >= 15 && data.tensions.length === 10 && data.essay.sections.length === 18 && data.eras.length === 7 && data.cases.length === 9, "section counts");
ok(data.themes.every(t => data.claims.some(c => c.themeIds.includes(t.id) && c.evidenceStatus === "verified")), "every theme should have at least one verified passage");
ok(data.themes.every(t => data.edges.some(x => x.from === t.id || x.to === t.id)), "every theme should have a relationship");

/* 2b: the rules must actually reject bad data */
const clone = () => JSON.parse(JSON.stringify(data));
const breaks = (mut, re, what) => { const d = clone(); mut(d); ok(validate(d).some(m => re.test(m)), "validator should catch: " + what); };
breaks(d => { const c = d.claims.find(c => c.sourceIds[0] === "BPL-TILSON"); c.evidenceStatus = "verified"; }, /labeled verified but source/, "a claim marked verified on an unverified source");
breaks(d => { d.claims[20].sourceIds = ["NOPE"]; }, /orphan source id/, "an orphan source id");
breaks(d => { d.claims.find(c => c.evidenceStatus === "verified").locator = ""; }, /needs a locator/, "a verified claim with no locator");
breaks(d => { d.edges[0].to = "T99"; }, /unknown theme/, "an edge to an unknown theme");
breaks(d => { d.themes[1].id = "T01"; }, /duplicate id/, "a duplicate theme id");
breaks(d => { d.essay.sections[0].claimRefs.push("Z99"); }, /unknown claim/, "an essay reference to a missing claim");
breaks(d => { d.sources.find(s => s.id === "SEC-BERKSHIRELETTERS").status = "verified"; d.claims[20].sourceIds = ["SEC-BERKSHIRELETTERS"]; }, /secondary source|accessedAt/, "a verified claim resting on a secondary archive");

/* 3: formulas, against the figures in the specification, and the edge cases */
ok(near(Lab.futureValue(100000, 0.05, 30), 432194), "FV 5%");
ok(near(Lab.futureValue(100000, 0.10, 30), 1744940), "FV 10%");
ok(near(Lab.futureValue(100000, 0.15, 30), 6621177), "FV 15%");
ok(Lab.futureValue(100000, 0.1, 0) === 100000 && Lab.futureValue(0, 0.1, 10) === 0, "FV identities");
ok([Lab.futureValue(NaN, 0.1, 1), Lab.futureValue(1, Infinity, 1), Lab.futureValue(-1, 0.1, 1), Lab.futureValue(1, 0.1, -1), Lab.futureValue(1, -1, 1), Lab.futureValue("1", 0.1, 1)].every(v => v === null), "FV rejects bad input");
ok(Lab.futureValue(1e7, 0.3, 60) !== null && isFinite(Lab.futureValue(1e7, 0.3, 60)), "FV at the top of the allowed inputs is finite");
ok(Lab.growthPath(100, 0.1, 3).length === 4 && near(Lab.growthPath(100, 0.1, 3)[3], 133.1, 1e-9), "growth path");
const fr = Lab.friction(100000, 0.08, 0.02, 30);
ok(near(fr.gross, 1006266) && near(fr.net, 574349) && near(fr.lost, 431917, 1) && near(fr.lostShare, 0.4292, 0.0005), "friction defaults");
ok(Lab.friction(100000, 0.08, 0, 30).lost === 0 && Lab.friction(1, 0.08, -0.01, 3) === null && Lab.friction(0, 0.08, 0.02, 30).lostShare === null, "friction edges");
ok(Lab.friction(100000, 0.02, 0.05, 30).net < 100000, "friction larger than return shrinks capital, stays finite");
const fa = Lab.frictionAssetFee(100000, 0.08, 0.02, 30);
ok(near(fa.net, 100000 * Math.pow(1.08 * 0.98, 30), 1e-6) && fa.net < fr.net && Lab.frictionAssetFee(1, 0.08, 1, 3) === null, "asset-fee formulation is separate and slightly lower");
const ip = Lab.impliedPrice(100, 1.3);
ok(near(ip.price, 130, 1e-9) && near(ip.divergence, 0.3, 1e-9) && ip.state === "premium", "P = V*S default");
ok(Lab.impliedPrice(100, 1).state === "parity" && Lab.impliedPrice(100, 0.4).state === "discount", "parity and discount");
ok(Lab.impliedPrice(0, 1.3) === null && Lab.impliedPrice(-5, 1) === null && Lab.multiplier(130, 0) === null && near(Lab.multiplier(130, 100), 1.3, 1e-12), "zero or negative value has no multiplier");
ok(near(Lab.incrementalYield(500000, 5000000), 0.1, 1e-12) && near(Lab.incrementalYield(500000, 500000), 1, 1e-12), "incremental yield A and B");
ok(Lab.incrementalYield(500000, 0) === null && Lab.incrementalYield(500000, -1) === null && Lab.incrementalYield(0, 100) === 0, "zero denominator handled");
ok(Lab.ownerEarnings(1e6, 2e5, 3e5, 5e4) === 850000 && Lab.ownerEarnings(1, 2, NaN, 4) === null, "owner earnings");
ok(Lab.parseInput("100,000", 0, 1e6) === 100000 && Lab.parseInput("$1,000", 0, 1e6) === 1000 && Lab.parseInput("8%", 0, 20) === 8 && Lab.parseInput("", 0, 1) === null && Lab.parseInput("abc", 0, 1) === null && Lab.parseInput("1e3", 0, 1e6) === null && Lab.parseInput("99", 0, 10) === null && Lab.parseInput("-1", 0, 10) === null, "input parsing");

/* 4: the built page */
const out = join(root, "research/buffett-letters.html"), html = existsSync(out) ? readFileSync(out, "utf8") : "";
ok(html === page(), "research/buffett-letters.html is stale: run node research-src/buffett/build.mjs");
const idList = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]), dup = idList.filter((x, i) => idList.indexOf(x) !== i);
ok(dup.length === 0, "duplicate element ids in page: " + [...new Set(dup)].join(", "));
const anchors = [...html.matchAll(/href="#([^"]+)"/g)].map(m => m[1]).filter(a => !idList.includes(a));
ok(anchors.length === 0, "in-page links to missing anchors: " + [...new Set(anchors)].join(", "));
ok(!/\b(lorem|TODO|TBD|undefined|NaN)\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), "placeholder text or undefined/NaN in page");
ok(!/[—]/.test(html), "em dash in page copy");
/* a non-verified claim must never be rendered with the Verified badge */
for (const c of data.claims.filter(c => c.evidenceStatus !== "verified")) ok(!new RegExp(`data-claim="${c.id}"><span class="src"><span class="st st-verified"`).test(html), `${c.id} is rendered as verified`);
ok(data.claims.filter(c => ["not_found", "contested"].includes(c.evidenceStatus)).every(c => !html.includes(`data-claim="${c.id}"`)), "not-found or contested claims must only appear in the open-items table");
ok(/not affiliated with or endorsed by Warren Buffett or Berkshire Hathaway/.test(html) && /not investment advice/.test(html), "disclaimer present");
ok(data.sources.every(s => html.includes(s.url.replace(/&/g, "&amp;"))), "every source url appears in the page");
for (const f of ["../index.html", "../economy.html", "../theory.html", "../assets/humble_crest.png", "buffett-lab.js", "buffett-charts.js", "buffett-letters.js"]) ok(existsSync(join(root, "research", f)), "missing file linked from the page: " + f);
const deploy = readFileSync(join(root, "tools/commit_data.sh"), "utf8");
ok(/cp -R data assets research "\$site"\//.test(deploy), "tools/commit_data.sh does not publish the research folder: the page would 404 live");

/* 5: optional local anchor check */
const L = process.env.BUFFETT_LETTERS;
if (L && existsSync(join(L, "..", "..", "verify", "anchors.json"))) {
  const an = JSON.parse(readFileSync(join(L, "..", "..", "verify", "anchors.json"), "utf8")); let n = 0;
  for (const c of data.claims.filter(c => c.evidenceStatus === "verified" || c.evidenceStatus === "candidate")) {
    const a = an[c.id]; ok(!!a, `${c.id}: no anchor on file`); if (!a) continue;
    const src = data.sources.find(s => s.id === c.sourceIds[0]), want = src.fiscalYear ? `${src.fiscalYear}.txt` : "partnership.txt";
    ok(a.file === want, `${c.id}: anchor is in ${a.file} but the claim cites ${want}`);
    ok(readFileSync(join(L, a.file), "utf8").includes(a.anchor), `${c.id}: anchor phrase not found in ${a.file}`); n++;
  }
  console.log(`anchor check: ${n} claims searched in the local letter texts`);
} else console.log("anchor check skipped (set BUFFETT_LETTERS to the local letter-text folder to run it)");

if (fails.length) { console.error(`FAIL ${fails.length} of ${pass + fails.length}\n- ` + fails.join("\n- ")); process.exit(1); }
console.log(`ok: ${pass} checks passed`);
