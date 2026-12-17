// Builds research/buffett-letters.html from the JSON data in this folder.
//   node research-src/buffett/build.mjs          write the page
//   node research-src/buffett/build.mjs --check  exit 1 if the page on disk is stale
// All content lives in the JSON files; this file only knows how to draw it. To add research, edit the JSON and rebuild.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "..", "..");
const require = createRequire(import.meta.url);
const Lab = require(join(root, "research/buffett-lab.js")), Ch = require(join(root, "research/buffett-charts.js"));
const J = f => JSON.parse(readFileSync(join(here, f), "utf8"));
export const data = { ...J("ontology.json"), ...J("history.json"), ...J("theory.json"), essay: J("essay.json"), claims: J("claims.json"), sources: J("sources.json") };
const { thesis, domains, themes, propositions, crossCutting, edges, eras, cases, tensions, diagrams, forces, layers, hypotheses, safeguards, essay, claims, sources } = data;

export const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "’");
const themeById = Object.fromEntries(themes.map(t => [t.id, t])), domById = Object.fromEntries(domains.map(d => [d.id, d])), srcById = Object.fromEntries(sources.map(s => [s.id, s]));
/* a reference like "B01" matches claim B01 and its per-year splits B01-1977, B01-1979 */
export const resolve = ref => claims.filter(c => c.id === ref || c.id.startsWith(ref + "-"));
const KIND = { documented_observation: ["k-doc", "Documented"], editorial_synthesis: ["k-edit", "Our interpretation"], original_hypothesis: ["k-hyp", "Market Moods hypothesis"], illustrative_example: ["k-ill", "Illustration"] };
const kind = k => `<span class="k ${KIND[k][0]}">${KIND[k][1]}</span>`;
const STATUS = { verified: "Verified", candidate: "Research lead", contested: "Narrower than claimed", not_found: "Not found" };
const st = s => `<span class="st st-${s}">${STATUS[s]}</span>`;

function glyph(shape, cls = "") {
  const p = { circle: '<circle cx="6" cy="6" r="5"/>', square: '<rect x="1.2" y="1.2" width="9.6" height="9.6"/>', triangle: '<path d="M6 .8 11.4 11H.6z"/>', diamond: '<path d="M6 .4 11.6 6 6 11.6 .4 6z"/>', pentagon: '<path d="M6 .6 11.5 4.6 9.4 11H2.6L.5 4.6z"/>' }[shape];
  return `<svg class="glyph ${cls}" viewBox="0 0 12 12" aria-hidden="true" fill="var(--d)">${p}</svg>`;
}
const themeTag = id => { const t = themeById[id], d = domById[t.domainId]; return `<li><a class="tag ${d.id}" href="#th-${id}" data-theme="${id}">${glyph(d.glyph)}${esc(t.title)}</a></li>`; };
const themeTags = ids => `<ul class="tags" aria-label="Related themes">${ids.map(themeTag).join("")}</ul>`;

function srcLabel(c) {
  const s = srcById[c.sourceIds[0]];
  if (s.collection === "partnership") return `Partnership letter${c.letterDate ? ", " + esc(c.letterDate.replace(/\s*\(.*$/, "")) : ""} (third-party compilation)`;
  return `Berkshire letter for fiscal ${s.fiscalYear}`;
}
/* evidence shown beside themes, essay sections and timeline entries: verified passages and labeled leads only */
function evidence(refs, { empty = "", compact = false } = {}) {
  const list = [...new Map(refs.flatMap(resolve).map(c => [c.id, c])).values()].filter(c => c.evidenceStatus === "verified" || c.evidenceStatus === "candidate");
  if (!list.length) return empty;
  return `<ul class="ev">${list.map(c => {
    const s = srcById[c.sourceIds[0]], loc = c.locator ? ` · ${esc(c.locator)}` : "";
    return `<li data-claim="${c.id}"><span class="src">${st(c.evidenceStatus)} <a href="${esc(s.url)}" rel="noopener">${srcLabel(c)}</a>${loc}</span>${compact ? esc(c.paraphrase.match(/^.*?[.!?](?=\s+[A-Z“‘'"]|$)/s)?.[0] || c.paraphrase) : esc(c.paraphrase) + (c.qualifications.length ? `<span class="q">${c.qualifications.map(esc).join(" ")}</span>` : "")}</li>`;
  }).join("")}</ul>`;
}
const evDetails = (refs, label = "Passages in the letters") => { const e = evidence(refs, { compact: true }); const n = (e.match(/<li /g) || []).length; return e ? `<details class="x"><summary>${label} (${n})</summary><div class="xb">${e}</div></details>` : ""; };

/* ---------- atlas graph ---------- */
const POS = { T12: [302, 66], T01: [458, 66], T11: [302, 118], T06: [458, 118], T07: [678, 262], T05: [678, 314], T03: [482, 500], T14: [638, 500], T13: [560, 552], T04: [137, 500], T09: [293, 500], T08: [137, 552], T15: [293, 552], T02: [82, 262], T10: [82, 314] };
const DLBL = { DB: [380, 28], DD: [678, 224], DE: [560, 462], DC: [215, 462], DA: [82, 224] };
const CX = 380, CY = 290;
const NW = 148, NH = 44;
function clip([cx, cy], [tx, ty], pad = 3) {
  const dx = tx - cx, dy = ty - cy, hw = NW / 2 + pad, hh = NH / 2 + pad;
  const s = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return [cx + dx * s, cy + dy * s];
}
function atlasSVG() {
  const o = [`<svg viewBox="-24 0 808 590" role="group" aria-labelledby="atlasT atlasD"><title id="atlasT">Philosophy atlas</title><desc id="atlasD">Fifteen themes grouped into five domains around a central idea, perception and economic reality. Lines between themes show fifteen relationships. Every theme and relationship is also listed as text below the diagram.</desc>`];
  o.push(`<defs><marker id="arw" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0 1 9 5 0 9z" fill="context-stroke"/></marker><marker id="sq" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7"><rect x="1" y="1" width="8" height="8" fill="context-stroke"/></marker></defs>`);
  o.push(`<g class="center" aria-hidden="true"><ellipse cx="${CX}" cy="${CY}" rx="92" ry="32"/><text x="${CX}" y="${CY - 4}" text-anchor="middle">Perception and</text><text x="${CX}" y="${CY + 14}" text-anchor="middle">economic reality</text></g>`);
  for (const e of edges) {
    const a = POS[e.from], b = POS[e.to], p = clip(a, b), q = clip(b, a, e.type === "association" ? 3 : 6);
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    /* bend away from the centre label so lines do not run through it */
    let nx = -(q[1] - p[1]) / len, ny = (q[0] - p[0]) / len; if ((mx + nx - CX) ** 2 + (my + ny - CY) ** 2 < (mx - nx - CX) ** 2 + (my - ny - CY) ** 2) { nx = -nx; ny = -ny; }
    const k = len > 120 ? Math.min(70, len * 0.16) : 0;
    o.push(`<path class="edge ${e.type}" data-from="${e.from}" data-to="${e.to}" d="M${p[0].toFixed(1)} ${p[1].toFixed(1)}Q${(mx + nx * k).toFixed(1)} ${(my + ny * k).toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}"${e.type === "hypothesized_causal" ? ' marker-end="url(#arw)"' : e.type === "mathematical" ? ' marker-end="url(#sq)"' : ""}><title>${esc(themeById[e.from].title)} to ${esc(themeById[e.to].title)}: ${esc(e.label)}</title></path>`);
  }
  for (const d of domains) o.push(`<text class="dl" x="${DLBL[d.id][0]}" y="${DLBL[d.id][1]}" text-anchor="middle">${d.code} · ${esc(d.title)}</text>`);
  for (const t of themes) {
    const [x, y] = POS[t.id], d = domById[t.domainId];
    o.push(`<a class="node ${d.id}" href="#th-${t.id}" data-theme="${t.id}" aria-label="${esc(t.title)}, ${esc(d.title)}"><rect x="${x - NW / 2}" y="${y - NH / 2}" width="${NW}" height="${NH}" rx="10"/><g transform="translate(${x - NW / 2 + 11} ${y - 6})" fill="var(--d)">${glyph(d.glyph).replace(/<svg[^>]*>|<\/svg>/g, "")}</g><text x="${x - NW / 2 + 30}" y="${y - 3}">${esc(t.short[0])}</text><text x="${x - NW / 2 + 31}" y="${y + 13}">${esc(t.short[1])}</text></a>`);
  }
  o.push("</svg>");
  return o.join("");
}
const EDGE_TY = { association: "Conceptual association", hypothesized_causal: "Causal hypothesis", mathematical: "Mathematical relationship" };
function themeBody(t) {
  const d = domById[t.domainId], out = edges.filter(e => e.from === t.id), inn = edges.filter(e => e.to === t.id);
  const rel = e => { const other = themeById[e.from === t.id ? e.to : e.from]; return `<li><span class="ty">${EDGE_TY[e.type]}</span><br>${e.from === t.id ? "→" : "←"} <a href="#th-${other.id}" data-theme="${other.id}">${esc(other.title)}</a>: ${esc(e.label)}</li>`; };
  const ev = evidence(claims.filter(c => c.themeIds.includes(t.id)).map(c => c.id));
  const es = essay.sections.filter(s => s.themeIds.includes(t.id));
  return `<div class="thBody ${d.id}">
<p>${kind("editorial_synthesis")} ${esc(t.summary)}</p>
<h4>Subthemes and mechanisms</h4>
<ul class="sub">${t.subthemes.map(s => `<li data-sub="${s.id}"><b>${esc(s.title)}</b><ul>${s.mechanisms.map(m => `<li>${esc(m)}</li>`).join("")}</ul></li>`).join("")}</ul>
<h4>Relationships</h4>
<ul class="rel">${[...out, ...inn].map(rel).join("") || "<li>None recorded yet.</li>"}</ul>
<h4>In the essay</h4>
<ul class="rel">${es.map(s => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join("")}</ul>
<h4>${kind("documented_observation")} Passages in the letters</h4>
${ev || '<p class="q">No passage has been checked for this theme yet.</p>'}
</div>`;
}
const domainCards = () => domains.map(d => `<div class="card domain ${d.id}"><h3>${glyph(d.glyph)}<span>${esc(d.title)}</span> <small>DOMAIN ${d.code}</small></h3><p>${esc(d.summary)}</p>
${themes.filter(t => t.domainId === d.id).map(t => `<details class="th" id="th-${t.id}" data-theme="${t.id}"><summary><small>${t.id}</small>${esc(t.title)}</summary>${themeBody(t)}</details>`).join("\n")}</div>`).join("\n");

/* ---------- mechanism diagrams ---------- */
const wrapText = (s, n) => { const w = s.split(" "), L = [""]; for (const x of w) { if ((L[L.length - 1] + " " + x).trim().length > n && L[L.length - 1]) L.push(x); else L[L.length - 1] = (L[L.length - 1] + " " + x).trim(); } return L; };
let loopN = 0;
function loopSVG(v, title) {
  const mid = "la" + (++loopN);
  const n = v.nodes.length, W = 600, H = 400, cx = W / 2, cy = H / 2, rx = 205, ry = 142, bw = 158;
  const pts = v.nodes.map((label, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; const lines = wrapText(label, 21); const mark = v.marks?.[i]; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), lines, mark, h: 16 + 15 * lines.length + (mark ? 15 : 0) }; });
  const edge = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, hw = bw / 2 + 4, hh = a.h / 2 + 4, s = Math.min(dx ? hw / Math.abs(dx) : 1e9, dy ? hh / Math.abs(dy) : 1e9); return [a.x + dx * s, a.y + dy * s]; };
  const o = [`<svg class="dg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}: ${esc(v.label)}. ${esc(v.nodes.join(", then "))}${v.broken ? "" : ", then back to the start"}."><defs><marker id="${mid}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 1 9 5 0 9z" fill="#f4ecf7"/></marker></defs>`];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n], a = edge(p, q), b = edge(q, p), last = i === n - 1;
    if (last && v.broken) { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; o.push(`<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="rgba(244,236,247,.4)" stroke-width="1.5" stroke-dasharray="3 6" fill="none"/><path d="M${mx - 7} ${my - 7}l14 14m0 -14l-14 14" stroke="#f4ecf7" stroke-width="2.5"/>`); }
    else o.push(`<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}" stroke="#f4ecf7" stroke-opacity=".75" stroke-width="1.5" fill="none" marker-end="url(#${mid})"/>`);
  });
  pts.forEach((p, i) => {
    o.push(`<rect x="${(p.x - bw / 2).toFixed(1)}" y="${(p.y - p.h / 2).toFixed(1)}" width="${bw}" height="${p.h}" rx="10" fill="#130c19" stroke="rgba(244,236,247,${p.mark ? ".3" : ".3"})"${p.mark ? ' stroke-dasharray="4 4"' : ""}/>`);
    p.lines.forEach((l, k) => o.push(`<text x="${p.x.toFixed(1)}" y="${(p.y - p.h / 2 + 22 + 15 * k).toFixed(1)}" text-anchor="middle" font-size="13">${esc(l)}</text>`));
    if (p.mark) o.push(`<text x="${p.x.toFixed(1)}" y="${(p.y + p.h / 2 - 9).toFixed(1)}" text-anchor="middle" font-size="11.5" font-style="italic" fill-opacity=".7">${esc(p.mark)}</text>`);
  });
  o.push("</svg>");
  return o.join("");
}
const stepsList = v => `<ol class="steps">${v.nodes.map((n, i) => `<li>${esc(n)}${v.marks?.[i] ? `<em>${esc(v.marks[i])}</em>` : ""}</li>`).join("")}</ol><p class="back">${v.broken ? "✕ The loop does not close." : "↺ Returns to the first stage."}</p>`;

/* deterministic, hand-shaped illustrative series: not data */
function divergenceSVG() {
  const W = 620, H = 330, m = { l: 20, r: 20, t: 26, b: 34 }, N = 120;
  const V = t => 100 + 0.34 * t - 15 * Math.exp(-(((t - 62) / 13) ** 2)) + 5 * Math.sin(t / 19);
  const P = t => V(t) * (1 + 0.24 * Math.sin(t / 8.3 + 0.9) * (0.6 + 0.4 * Math.sin(t / 31)) + 0.07 * Math.sin(t / 2.7) + 0.05 * Math.sin(t / 5.1 + 2));
  const x = t => m.l + t / N * (W - m.l - m.r), y = v => m.t + (175 - v) / 110 * (H - m.t - m.b);
  const pv = [], pp = []; for (let t = 0; t <= N; t++) { pv.push([x(t), y(V(t))]); pp.push([x(t), y(P(t))]); }
  const line = a => a.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  const o = [`<svg class="dg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="dvT"><title id="dvT">Illustrative chart of a price line moving irregularly around an estimated-value line, with premiums and discounts shaded.</title>`];
  o.push(`<defs><pattern id="dh" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="#d28e05" stroke-width="2.4"/></pattern><clipPath id="above"><path d="${line(pv)}L${x(N)} 0L${x(0)} 0Z"/></clipPath><clipPath id="below"><path d="${line(pv)}L${x(N)} ${H}L${x(0)} ${H}Z"/></clipPath></defs>`);
  const band = line(pp) + pv.slice().reverse().map(p => "L" + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("") + "Z";
  o.push(`<path d="${band}" fill="#338ced" fill-opacity=".3" clip-path="url(#above)"/><path d="${band}" fill="url(#dh)" fill-opacity=".75" clip-path="url(#below)"/>`);
  o.push(`<path d="${line(pv)}" fill="none" stroke="#f4ecf7" stroke-width="2" stroke-dasharray="7 4"/><path d="${line(pp)}" fill="none" stroke="#f4ecf7" stroke-width="2"/>`);
  o.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" stroke="rgba(244,236,247,.3)"/><text x="${m.l}" y="${H - 12}" font-size="12.5" fill-opacity=".72">Time →</text><text x="${W - m.r}" y="${H - 12}" font-size="12.5" text-anchor="end" fill-opacity=".72">Illustrative: not market data</text>`);
  o.push(`<g font-size="12.5"><line x1="${m.l}" x2="${m.l + 26}" y1="12" y2="12" stroke="#f4ecf7" stroke-width="2"/><text x="${m.l + 32}" y="16">Price</text><line x1="${m.l + 78}" x2="${m.l + 104}" y1="12" y2="12" stroke="#f4ecf7" stroke-width="2" stroke-dasharray="7 4"/><text x="${m.l + 110}" y="16">Estimated value</text><rect x="${m.l + 226}" y="6" width="16" height="12" fill="#338ced" fill-opacity=".45"/><text x="${m.l + 248}" y="16">Premium</text><rect x="${m.l + 316}" y="6" width="16" height="12" fill="url(#dh)"/><text x="${m.l + 338}" y="16">Discount</text></g>`);
  o.push("</svg>");
  return o.join("");
}
function inversionSVG() {
  const W = 620, H = 310, m = { l: 26, r: 26, t: 22, b: 44 }, sig = u => 1 / (1 + Math.exp(-7 * (u - 0.5)));
  const x = u => m.l + u * (W - m.l - m.r), y = v => m.t + (1 - v) * (H - m.t - m.b);
  const mk = f => Array.from({ length: 61 }, (_, i) => { const u = i / 60; return (i ? "L" : "M") + x(u).toFixed(1) + " " + y(f(u)).toFixed(1); }).join("");
  return `<svg class="dg" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="ivT"><title id="ivT">Conceptual sketch: perceived attractiveness rises from fear to euphoria while valuation opportunity falls, with fundamentals held unchanged.</title>
<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" stroke="rgba(244,236,247,.3)"/>
<path d="${mk(u => 0.08 + 0.84 * sig(u))}" fill="none" stroke="#338ced" stroke-width="2.5"/><path d="${mk(u => 0.92 - 0.84 * sig(u))}" fill="none" stroke="#d28e05" stroke-width="2.5" stroke-dasharray="8 5"/>
<g font-size="13"><text x="${x(1)}" y="${y(0.92) - 10}" text-anchor="end">Perceived attractiveness</text><text x="${x(0)}" y="${y(0.92) - 10}">Valuation opportunity</text>
<text x="${x(0)}" y="${H - 22}" fill-opacity=".8">← Fear</text><text x="${x(0.5)}" y="${H - 22}" text-anchor="middle" fill-opacity=".8">Collective sentiment</text><text x="${x(1)}" y="${H - 22}" text-anchor="end" fill-opacity=".8">Euphoria →</text>
<text x="${x(0.5)}" y="${H - 5}" text-anchor="middle" font-size="12" fill-opacity=".62">Conceptual sketch, fundamentals held unchanged. No units.</text></g></svg>`;
}
function convergeSVG(d) {
  const W = 620, rowH = 46, H = d.inputs.length * rowH + 50, tx = 420, ty = (d.inputs.length * rowH) / 2 + 4;
  const o = [`<svg class="dg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.inputs.join(", "))} each lead to ${esc(d.target)}."><defs><marker id="ca" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 1 9 5 0 9z" fill="#f4ecf7"/></marker></defs>`];
  d.inputs.forEach((s, i) => { const y = 8 + i * rowH; o.push(`<rect x="4" y="${y}" width="250" height="34" rx="9" fill="#130c19" stroke="rgba(244,236,247,.3)"/><text x="18" y="${y + 22}" font-size="13.5">${esc(s)}</text><path d="M258 ${y + 17}C340 ${y + 17} 340 ${ty} ${tx - 6} ${ty}" fill="none" stroke="#f4ecf7" stroke-opacity=".6" stroke-width="1.4" marker-end="url(#ca)"/>`); });
  o.push(`<rect x="${tx}" y="${ty - 34}" width="190" height="68" rx="12" fill="#21162b" stroke="#f4ecf7"/><text x="${tx + 95}" y="${ty - 4}" text-anchor="middle" font-size="14.5" font-weight="600">Future freedom</text><text x="${tx + 95}" y="${ty + 15}" text-anchor="middle" font-size="14.5" font-weight="600">of action</text>`);
  o.push(`<text x="4" y="${H - 12}" font-size="12.5" font-style="italic" fill-opacity=".72">${esc(d.cost)}</text></svg>`);
  return o.join("");
}
function figure(d) {
  const head = `<div>${kind("editorial_synthesis")}</div><h3 id="${d.id}">${esc(d.title)}</h3>`;
  const tail = `<figcaption>Original interpretive visualization. ${esc(d.caption)}</figcaption><details class="x"><summary>Assumptions and text description</summary><div class="xb"><ul>${d.assumptions.map(a => `<li>${esc(a)}</li>`).join("")}</ul><p>${esc(d.alt)}</p></div></details>`;
  if (d.kind === "loop") {
    return `<figure class="card fig" data-fig="${d.id}">${head}
<div class="seg needs-js" role="group" aria-label="${esc(d.title)}: choose a view">${d.variants.map((v, i) => `<button type="button" aria-pressed="${i === 0}" data-v="${v.id}">${esc(v.label)}</button>`).join("")}</div>
${d.variants.map((v, i) => `<div class="variant" data-v="${v.id}"${i ? " data-alt" : ""}><p class="vnote"><b>${esc(v.label)}.</b> ${esc(v.note)}</p><div class="only-wide">${loopSVG(v, d.title)}</div><div class="only-narrow">${stepsList(v)}</div></div>`).join("\n")}
${tail}</figure>`;
  }
  const svg = d.kind === "divergence" ? divergenceSVG() : d.kind === "inversion" ? inversionSVG() : convergeSVG(d);
  const narrow = d.kind === "converge" ? `<div class="only-narrow"><ul class="steps" style="list-style:none">${d.inputs.map(s => `<li>${esc(s)}</li>`).join("")}</ul><p class="back">↓ Each supports: <b>${esc(d.target)}</b>. ${esc(d.cost)}.</p></div>` : "";
  return `<figure class="card fig" data-fig="${d.id}">${head}<div ${narrow ? 'class="only-wide"' : 'class="sx" tabindex="0" role="group" aria-label="Diagram, scrolls sideways on small screens"'}>${svg}</div>${narrow}${tail}</figure>`;
}
function forcesSVG() {
  const o = [`<svg class="dg" viewBox="0 0 700 380" role="img" aria-label="Four forces, economic fundamentals, collective psychology, financial structure and institutional incentives, each with a hypothesized influence on market price and on real economic activity, which also influence each other."><defs><marker id="fa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 1 9 5 0 9z" fill="#f4ecf7"/></marker></defs>`];
  const T = [[470, 96, "Market price"], [470, 250, "Real economic activity"]];
  forces.forEach((f, i) => { const y = 14 + i * 88; T.forEach(t => o.push(`<path d="M246 ${y + 30}C350 ${y + 30} 360 ${t[1] + 28} ${t[0] - 6} ${t[1] + 28}" fill="none" stroke="#f4ecf7" stroke-opacity=".55" stroke-width="1.3" stroke-dasharray="5 5" marker-end="url(#fa)"/>`)); o.push(`<rect x="6" y="${y}" width="238" height="60" rx="11" fill="#130c19" stroke="rgba(244,236,247,.3)"/><text x="20" y="${y + 25}" font-size="14" font-weight="600">${i + 1}. ${esc(f.title)}</text><text x="20" y="${y + 44}" font-size="11.5" fill-opacity=".7">${esc(f.items[0] + ", " + f.items.slice(1, 3).join(", ").toLowerCase())}…</text>`); });
  T.forEach(t => o.push(`<rect x="${t[0]}" y="${t[1]}" width="220" height="56" rx="12" fill="#21162b" stroke="#f4ecf7"/><text x="${t[0] + 110}" y="${t[1] + 33}" text-anchor="middle" font-size="14.5" font-weight="600">${t[2]}</text>`));
  o.push(`<path d="M560 158V244" stroke="#f4ecf7" stroke-opacity=".55" stroke-width="1.3" stroke-dasharray="5 5" marker-end="url(#fa)" marker-start="url(#fa)" fill="none"/><text x="572" y="205" font-size="12" fill-opacity=".8">feedback</text>`);
  o.push(`<line x1="6" x2="46" y1="368" y2="368" stroke="#f4ecf7" stroke-opacity=".7" stroke-width="1.3" stroke-dasharray="5 5" marker-end="url(#fa)"/><text x="56" y="372" font-size="12.5" fill-opacity=".85">Every arrow is a hypothesized relationship. None has been tested.</text></svg>`);
  return o.join("");
}

/* ---------- lab (defaults drawn at build time; the browser redraws on input) ---------- */
const $ = Ch.money;
function labHTML() {
  const P = 100000, rates = [0.05, 0.10, 0.15], n = 30;
  const c1 = Ch.lineChart(640, 320, rates.map(r => ({ name: Ch.pct(r) + " a year", values: Lab.growthPath(P, r, n) })), { label: "Growth of $100,000 over 30 years at three annual rates" });
  const fr = Lab.friction(P, 0.08, 0.02, n);
  const c2 = Ch.lineChart(640, 320, [{ name: "Before costs", values: Lab.growthPath(P, 0.08, n) }, { name: "After costs", values: Lab.growthPath(P, 0.06, n) }], { band: "Lost to costs", label: "Growth of $100,000 over 30 years before and after a 2 point annual cost" });
  const ip = Lab.impliedPrice(100, 1.3);
  const num = (id, label, val, min, max, step, unit, range = true) => `<label for="${id}"><span><b>${label}</b>${unit ? ` (${unit})` : ""}</span><span class="row">${range ? `<input type="range" id="${id}-r" min="${min}" max="${max}" step="${step}" value="${val}" aria-label="${label}, slider" data-for="${id}">` : "<span></span>"}<input type="number" inputmode="decimal" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}" data-min="${min}" data-max="${max}"></span></label>`;
  const acts = id => `<div class="acts needs-js"><button type="button" class="btn" data-reset="${id}">Reset to defaults</button></div><p class="err" id="${id}-err" role="status" aria-live="polite"></p>`;
  const sw = k => `<i class="sw" style="border-color:${Ch.COLORS[k]};border-top-style:${["solid", "dashed", "dotted"][k]}"></i>`;
  return `
<article class="card lab" id="lab-compound" data-lab="compound"><header><div>${kind("illustrative_example")}</div><h3>Compounding and time</h3><p class="eq">FV = P × (1 + r)<sup>n</sup></p></header>
<form class="ctl" novalidate onsubmit="return false">${num("c-P", "Starting capital P", 100000, 1000, 10000000, 1000, "dollars")}
<fieldset style="border:0;padding:0;margin:0"><legend style="padding:0;font-size:13.5px;color:var(--ink-2);margin-bottom:5px"><b style="color:var(--ink)">Annual return r</b> (percent, three rates to compare)</legend><span class="trio">${[5, 10, 15].map((r, i) => `<input type="number" inputmode="decimal" id="c-r${i}" aria-label="Rate ${i + 1}, percent a year" min="0" max="30" step="0.5" value="${r}" data-min="0" data-max="30">`).join("")}</span></fieldset>
${num("c-n", "Years n", 30, 1, 60, 1, "")}${acts("compound")}</form>
<div class="out"><div class="chart" data-chart>${c1}</div>
<table class="res"><caption>Result at the end of the period</caption><thead><tr><th scope="col">Annual return</th><th scope="col" class="n">Ending balance</th><th scope="col" class="n">More than the lowest rate</th></tr></thead><tbody data-rows>${rates.map((r, i) => { const v = Lab.futureValue(P, r, n); return `<tr><td>${sw(i)}${Ch.pct(r)}</td><td class="n">${$(v)}</td><td class="n">${i ? "+" + $(v - Lab.futureValue(P, rates[0], n)) : "–"}</td></tr>`; }).join("")}</tbody></table></div>
<details class="x"><summary>Assumptions</summary><div class="xb"><ul><li>One starting amount. No further contributions or withdrawals.</li><li>The same return every year. Real returns vary, and the order of good and bad years matters.</li><li>No taxes, fees or inflation.</li><li>The rates are inputs for comparison. They are not forecasts of any investment.</li></ul></div></details></article>

<article class="card lab" id="lab-friction" data-lab="friction"><header><div>${kind("illustrative_example")}</div><h3>Recurring investment friction</h3><p class="eq">gross = P × (1 + r)<sup>n</sup> &nbsp;·&nbsp; net = P × (1 + r − f)<sup>n</sup> &nbsp;·&nbsp; lost = gross − net</p></header>
<form class="ctl" novalidate onsubmit="return false">${num("f-P", "Starting capital P", 100000, 1000, 10000000, 1000, "dollars")}${num("f-r", "Gross annual return r", 8, 0, 20, 0.5, "percent")}${num("f-f", "Annual return reduction f", 2, 0, 5, 0.1, "percentage points")}${num("f-n", "Years n", 30, 1, 60, 1, "")}${acts("friction")}</form>
<div class="out"><div class="chart" data-chart>${c2}</div>
<table class="res"><caption>Result at the end of the period</caption><tbody data-rows><tr><th scope="row">${sw(0)}Before costs</th><td class="n">${$(fr.gross)}</td></tr><tr><th scope="row">${sw(1)}After costs</th><td class="n">${$(fr.net)}</td></tr><tr><th scope="row">Ending wealth lost to costs</th><td class="n">${$(fr.lost)} (${Ch.pct(fr.lostShare)})</td></tr><tr><th scope="row">Separate formulation: fee of f charged on assets each year</th><td class="n">${$(Lab.frictionAssetFee(P, 0.08, 0.02, n).net)}</td></tr></tbody></table></div>
<details class="x"><summary>Assumptions</summary><div class="xb"><ul><li><i>f</i> is a simplified cut in the annual return. It is not an exact model of a fee charged on assets under management.</li><li>The last row uses a separate formulation, net = P × ((1 + r) × (1 − f))<sup>n</sup>, in which the fee is taken as a share of assets each year. The two give slightly different answers.</li><li>Constant return, no contributions, no taxes, no inflation.</li><li>A cost can be worth paying. The model shows only its arithmetic.</li></ul></div></details></article>

<article class="card lab" id="lab-divergence" data-lab="divergence"><header><div>${kind("original_hypothesis")} <span class="tag">Not a Buffett equation</span></div><h3>Price, intrinsic value and valuation divergence</h3><p class="eq">P<sub>t</sub> = V<sub>t</sub> × S<sub>t</sub> &nbsp;·&nbsp; S<sub>t</sub> = P<sub>t</sub> / V<sub>t</sub> &nbsp;(V<sub>t</sub> &gt; 0)</p></header>
<form class="ctl" novalidate onsubmit="return false">${num("d-V", "Estimated value V", 100, 25, 200, 1, "dollars")}${num("d-S", "Valuation multiplier S", 1.3, 0.4, 2, 0.05, "")}${acts("divergence")}</form>
<div class="out"><div class="chart" data-chart>${Ch.valueBars(640, 300, 100, ip.price)}</div>
<table class="res"><caption>Result</caption><tbody data-rows><tr><th scope="row">Implied price P</th><td class="n">${$(ip.price)}</td></tr><tr><th scope="row">Divergence from estimated value</th><td class="n">+${Ch.pct(ip.divergence)} (premium)</td></tr></tbody></table></div>
<details class="x" open><summary>Read this before using the model</summary><div class="xb"><ul><li><i>S</i> is a <b>valuation multiplier</b>. It is not a directly observed measure of sentiment.</li><li><i>S</i> can reflect interest rates, liquidity, information, risk premiums, error in the value estimate and other factors, as well as mood.</li><li>If <i>S</i> is calculated from <i>P</i> / <i>V</i>, the identity is true by definition. It describes; it does not predict.</li><li>It would gain predictive content only with an independent measure of <i>S</i> and empirical testing. Neither exists yet.</li><li>This is an original Market Moods conceptual extension. It does not appear in the letters.</li></ul></div></details></article>

<article class="card lab" id="lab-capital" data-lab="capital"><header><div>${kind("illustrative_example")}</div><h3>Capital efficiency and productive growth</h3><p class="eq">simple incremental earnings yield = added annual earnings ÷ added invested capital</p></header>
<form class="ctl" novalidate onsubmit="return false">${num("k-eA", "Company A: added annual earnings", 500000, 0, 5000000, 10000, "dollars", false)}${num("k-cA", "Company A: added invested capital", 5000000, 0, 50000000, 10000, "dollars", false)}${num("k-eB", "Company B: added annual earnings", 500000, 0, 5000000, 10000, "dollars", false)}${num("k-cB", "Company B: added invested capital", 500000, 0, 50000000, 10000, "dollars", false)}${acts("capital")}</form>
<div class="out"><div class="chart" data-chart>${Ch.yieldBars(640, [{ name: "Company A", value: 0.1 }, { name: "Company B", value: 1 }])}</div>
<table class="res"><caption>Two invented companies, each starting from $1,000,000 of annual earnings</caption><thead><tr><th scope="col">Company</th><th scope="col" class="n">Added earnings</th><th scope="col" class="n">Added capital</th><th scope="col" class="n">Simple yield</th></tr></thead><tbody data-rows><tr><td>A</td><td class="n">$500,000</td><td class="n">$5,000,000</td><td class="n">10%</td></tr><tr><td>B</td><td class="n">$500,000</td><td class="n">$500,000</td><td class="n">100%</td></tr></tbody></table></div>
<details class="x"><summary>Assumptions</summary><div class="xb"><ul><li>Both companies are invented. These are not real company figures.</li><li>This is a simple incremental earnings yield before further adjustments. It is not a full return-on-invested-capital calculation.</li><li>It ignores timing, risk, taxes, financing and whether the added earnings last.</li></ul></div></details>
<details class="x"><summary>Optional: approximate owner earnings</summary><div class="xb"><p class="eq" style="white-space:normal">owner earnings ≈ reported earnings + relevant non-cash charges − maintenance capital expenditures − necessary additional working capital</p>
<form class="ctl" novalidate onsubmit="return false" data-lab="owner" id="lab-owner" style="max-width:520px">${num("o-e", "Reported earnings", 1000000, -100000000, 100000000, 10000, "dollars", false)}${num("o-n", "Non-cash charges", 200000, 0, 100000000, 10000, "dollars", false)}${num("o-m", "Maintenance capital expenditures", 300000, 0, 100000000, 10000, "dollars", false)}${num("o-w", "Additional working capital", 50000, -100000000, 100000000, 10000, "dollars", false)}<p style="margin:0">Approximate owner earnings: <b data-owner>${$(Lab.ownerEarnings(1e6, 2e5, 3e5, 5e4))}</b></p><p class="err" id="owner-err" role="status" aria-live="polite"></p></form>
<p>Two of these inputs are estimates. How much capital spending merely maintains a business, and how much working capital growth needs, are judgments that differ by industry. That is why accounting earnings and cash generation part ways, and why the figure should not be used without industry-specific adjustments.</p>${evidence(["B10"])}</div></details></article>`;
}

/* ---------- page sections ---------- */
const counts = { verified: 0, candidate: 0, contested: 0, not_found: 0 }; claims.forEach(c => counts[c.evidenceStatus]++);
const lettersChecked = new Set(claims.filter(c => c.evidenceStatus === "verified").map(c => c.sourceIds[0])).size;
const SECTIONS = [["overview", "Overview"], ["atlas", "Atlas"], ["propositions", "Propositions"], ["mechanisms", "Mechanisms"], ["history", "Timeline"], ["lab", "Laboratory"], ["tensions", "Tensions"], ["essay", "Essay"], ["hypotheses", "Hypotheses"], ["library", "Library"]];
const secHead = (n, t) => `<div class="no">${String(n).padStart(2, "0")}</div><h2>${t}</h2>`;

function timelineHTML() {
  const total = 2024 - 1957 + 1;
  return `<p class="intro">${esc(data.note)}</p>
<div class="toolbar needs-js"><label class="field" style="max-width:300px"><span class="vh">Filter the timeline by theme</span><select id="tlTheme"><option value="">All themes</option>${themes.map(t => `<option value="${t.id}">${t.id} · ${esc(t.title)}</option>`).join("")}</select></label><button type="button" class="btn" id="tlReset">Show all eras</button><span class="count" id="tlCount" role="status" aria-live="polite"></span></div>
<div class="axis needs-js" role="group" aria-label="Choose an era">${eras.map(e => `<button type="button" aria-pressed="false" data-era="${e.id}" style="flex:${Math.max(9, e.to - e.from + 1)} 1 0"><b>${esc(e.label)}</b><span>${e.from}–${String(e.to).slice(2)}</span></button>`).join("")}</div>
<div class="eras">${eras.map(e => `<section class="card era" id="${e.id}" data-era="${e.id}" aria-labelledby="${e.id}-h"><h3 id="${e.id}-h">${esc(e.label)} <span>${e.from}–${e.to}</span></h3><p>${kind("editorial_synthesis")} ${esc(e.interpretation)}</p>
${e.entries.map(en => `<div class="entry" data-themes="${en.themeIds.join(" ")}"><div class="yr">${en.years}</div><div><h4>${esc(en.label)}</h4>${themeTags(en.themeIds)}</div>${evidence(en.claimRefs, { empty: '<p class="q ev">No passage checked yet.</p>' })}</div>`).join("")}</section>`).join("\n")}</div>
<h3 class="h3b">Nine cases</h3><p class="intro">Each case pairs our reading with what the letters themselves record.</p>
<div class="cases">${cases.map(c => `<details class="x" id="${c.id}"><summary>${esc(c.title)}</summary><div class="xb"><p>${kind("editorial_synthesis")} ${esc(c.reading)}</p>${themeTags(c.themeIds)}<h4 style="margin:14px 0 0;font:600 11px/1.3 var(--sans);letter-spacing:.2em;text-transform:uppercase;color:var(--ink-3)">What the letters record</h4>${evidence(c.claimRefs)}</div></details>`).join("")}</div>`;
}
const tensionsHTML = () => `<div class="tens">${tensions.map(t => `<article class="card ten" id="${t.id}"><h3>${esc(t.a)}<em>and yet</em>${esc(t.b)}</h3><div><p>${kind("editorial_synthesis")} ${esc(t.reading)}</p>${themeTags(t.themeIds)}</div>${evDetails(t.claimRefs)}</article>`).join("")}</div>`;
function essayHTML() {
  return `<div class="essayGrid"><nav class="card toc" aria-labelledby="tocH"><h3 id="tocH">In this essay</h3><ol>${essay.sections.map(s => `<li><a href="#${s.id}">${esc(s.title)}</a></li>`).join("")}</ol></nav>
<article class="essay"><p class="lead">${kind("editorial_synthesis")} ${esc(essay.intro)}</p>
${essay.sections.map((s, i) => `<section class="es" id="${s.id}" aria-labelledby="${s.id}-h"><h3 id="${s.id}-h"><span class="n">${String(i + 1).padStart(2, "0")}</span>${esc(s.title)}</h3><p class="take"><b>In plain terms</b>${esc(s.takeaway)}</p>
${s.paragraphs.map(p => `<p>${esc(p)}</p>`).join("\n")}
${s.matrix ? `<table class="mx"><caption>${esc(s.matrix.caption)}</caption><thead><tr><td></td>${s.matrix.cols.map(c => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${s.matrix.rows.map(r => `<tr><th scope="row">${esc(r.label)}</th>${r.cells.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}
<div class="meta">${themeTags(s.themeIds)}</div>${evDetails(s.claimRefs, "Sources for this section")}</section>`).join("\n")}
</article></div>`;
}
function libraryHTML() {
  const pending = claims.filter(c => c.evidenceStatus !== "verified");
  return `<div class="libGrid">
<div class="card note"><h3>What was read</h3><p>All 48 letters on the official Berkshire Hathaway index, fiscal 1977 through 2024, were retrieved from berkshirehathaway.com on 13 December 2026. For the partnership years we used one third-party compilation.</p><p>We then looked for specific passages. ${counts.verified} passages in ${lettersChecked} Berkshire letters were located and checked against the official text. Letters with no checked passage are marked in the table.</p></div>
<div class="card note"><h3>What this is not</h3><p>This is not a complete, coded reading of every letter. No theme here is claimed to be the most frequent, and nothing on this page is sized or ranked by how often it appears.</p><p>The official index begins with fiscal 1977. Earlier Berkshire letters, 1965 to 1976, were not examined. The first partnership letter is missing from the compilation we used.</p></div>
<div class="card note"><h3>How a passage is checked</h3><p>Find the letter on the official index. Locate the passage. Record the fiscal year, the section heading, the link and the date checked. Write what it says in our own words.</p><p>We paraphrase and link. We do not republish the letters, which remain the copyright of their author.</p></div>
<div class="card note"><h3>Status labels</h3><ul class="key" style="margin:0"><li>${st("verified")}<span>Found in the official letter and matches our paraphrase.</span></li><li>${st("candidate")}<span>A lead. Found only in an unauthenticated copy, or not yet checked.</span></li><li>${st("contested")}<span>The passage exists but says less than our draft claimed.</span></li><li>${st("not_found")}<span>We searched the letter and did not find it.</span></li></ul></div></div>

<h3 class="h3b" id="queue">Open items: ${pending.length} claims not verified</h3>
<p class="intro">Listed in full so that nothing uncertain is hidden. The first group was in our draft and did not survive checking.</p>
<div class="card tw" tabindex="0" role="region" aria-label="Claims not verified, scrollable table"><table><caption class="vh">Claims that could not be verified, with what the check found</caption><thead><tr><th scope="col">Claim</th><th scope="col">Status</th><th scope="col">Source</th><th scope="col">What we found</th></tr></thead><tbody>
${pending.sort((a, b) => (a.evidenceStatus === "candidate") - (b.evidenceStatus === "candidate")).map(c => `<tr><td>${c.id}</td><td>${st(c.evidenceStatus)}</td><td><a href="${esc(srcById[c.sourceIds[0]].url)}" rel="noopener">${srcLabel(c)}</a></td><td>${esc(c.paraphrase)}${c.qualifications.length ? `<span class="q">${c.qualifications.map(esc).join(" ")}</span>` : ""}</td></tr>`).join("\n")}
</tbody></table></div>

<h3 class="h3b" id="registry">Source registry</h3>
<div class="filters needs-js"><label>Search sources<input type="search" id="srcQ" placeholder="Year or title" autocomplete="off"></label><label>Collection<select id="srcC"><option value="">All collections</option><option value="berkshire">Berkshire letters</option><option value="partnership">Partnership letters</option><option value="secondary">Secondary archives</option></select></label><label>Status<select id="srcS"><option value="">Any status</option><option value="verified">Official text retrieved</option><option value="candidate">Research lead</option></select></label><button type="button" class="btn" id="srcReset">Reset</button><span class="count" id="srcCount" role="status" aria-live="polite"></span></div>
<div class="card tw" tabindex="0" role="region" aria-label="Source registry, scrollable table"><table id="srcT"><caption class="vh">Every source consulted, with its status and the number of checked passages</caption><thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col">Published</th><th scope="col">Checked passages</th><th scope="col">Notes</th></tr></thead><tbody>
${sources.map(s => { const n = claims.filter(c => c.sourceIds.includes(s.id) && c.evidenceStatus === "verified").length, lead = claims.filter(c => c.sourceIds.includes(s.id) && c.evidenceStatus === "candidate").length; return `<tr data-c="${s.collection}" data-s="${s.status}"><td><a href="${esc(s.url)}" rel="noopener">${esc(s.fiscalYear ? "Fiscal " + s.fiscalYear + " letter" : s.title)}</a></td><td>${s.status === "verified" ? '<span class="st st-verified">Official text</span>' : st(s.status)}</td><td>${esc(s.publicationDate || "–")}</td><td>${n || (lead ? lead + " leads" : "–")}</td><td>${esc(s.notes || "")}${s.accessedAt ? ` <span class="q">Accessed ${s.accessedAt}.</span>` : ""}</td></tr>`; }).join("\n")}
</tbody></table></div>`;
}

const HEAD_MARK = readFileSync(join(root, "theory.html"), "utf8").match(/<a class="lock".*?<\/a>/s)[0].replace('href="index.html"', 'href="../index.html"');
export const siteHeader = (here, credit = true) => `<header class="site">
  <div class="brand">
    ${HEAD_MARK}
    <div class="tag">Global markets · daily</div>
  </div>
  ${credit ? `<a class="credit" href="https://humblebusinessconsulting.com/" target="_blank" rel="noopener"><img src="../assets/humble_crest.png" alt="Humble Services Business Consulting" width="416" height="520"><span>A complimentary tool provided by Humble Services Business Consulting for your eyes on the global markets.</span></a>` : `<span class="credit" aria-hidden="true"></span>`}
  <nav class="tools" aria-label="Market Moods pages">
    <a class="btn" href="../index.html">&lsaquo; Stocks</a>
    <a class="btn" href="../economy.html">Economy</a>
    <a class="btn" href="../theory.html">Theory</a>
    <a class="btn on" href="./"${here ? ' aria-current="page"' : ""}>Research</a>
    <button class="btn" type="button" data-theme-toggle aria-label="Switch to light mode"><span aria-hidden="true">&#9728;&#xFE0E;</span><span class="tl"> Light</span></button>
  </nav>
</header>`;
export function page() {
  loopN = 0;
  const css = readFileSync(join(here, "styles.css"), "utf8");
  const desc = "An interactive research exhibit on the recurring ideas in Warren Buffett's partnership and Berkshire Hathaway shareholder letters, 1957 to 2024, and the questions they raise for Market Moods. Independent research; not investment advice.";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a0610">
<script src="../assets/theme.js"></script>
<title>The Buffett Letters: A Map of Market Psychology and Economic Reality | Market Moods</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230a0610'/%3E%3Ctext x='16' y='24' text-anchor='middle' font-family='Fraunces,Georgia,serif' font-size='24' font-weight='500' fill='%23f4ecf7'%3EM%3C/text%3E%3C/svg%3E">
<link rel="canonical" href="https://marketmoods.io/research/buffett-letters">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;1,9..144,400&display=swap">
<meta property="og:type" content="article">
<meta property="og:title" content="The Buffett Letters: A Map of Market Psychology and Economic Reality">
<meta property="og:description" content="${esc(desc)}">
<meta name="author" content="Market Moods">
<meta name="description" content="${esc(desc)}">
<style>
${css}</style>
</head>
<body class="nojs">
<script>document.body.className = "js";</script>
<a class="skip" href="#main">Skip to the research</a>
<div class="glow" aria-hidden="true"></div>
<div class="bar" id="bar" aria-hidden="true"></div>
${siteHeader(false)}
<nav class="rail" aria-label="Sections of this research"><ol>${SECTIONS.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join("")}</ol></nav>

<main id="main">
<section class="hero wrap" id="overview">
  <div class="heroGrid"><div>
    <div class="eyebrow">Research · preliminary edition</div>
    <h1 class="title">The Buffett Letters</h1>
    <p class="deck">A longitudinal map of market psychology and economic reality</p>
    <div class="by"><span>By <b>Market Moods</b></span><span>Partnership letters from 1957 · Berkshire letters, fiscal 1977 to 2024</span></div>
    <div class="lede">
      <p>For nearly seven decades Warren Buffett wrote to the people whose money he managed, first as partners and then as shareholders of Berkshire Hathaway. Read together, the letters keep returning to a small number of ideas about how businesses create value and how people misjudge it.</p>
      <p class="thesis">${esc(thesis.text)}</p>
      <p>This page maps those ideas, shows how we think they connect, follows them through time, and then sets out what Market Moods would like to test. The organizing thesis above is ours. It is not a quotation from the letters and it is not an empirical finding.</p>
    </div>
    <div class="jump"><a class="btn main" href="#atlas">Open the atlas &rsaquo;</a><a class="btn" href="#history">Timeline</a><a class="btn" href="#library">Sources and method</a></div>
  </div>
  <aside class="card note" aria-labelledby="keyH"><h2 id="keyH">How to read this page</h2>
    <p>Three different things appear here, and each is marked wherever it occurs.</p>
    <ul class="key">
      <li>${kind("documented_observation")}<span>Something a letter says, in our paraphrase, with a link to the letter.</span></li>
      <li>${kind("editorial_synthesis")}<span>How we read and organize what the letters say. Buffett did not publish these groupings.</span></li>
      <li>${kind("original_hypothesis")}<span>An original Market Moods idea. Untested, and not Buffett’s.</span></li>
      <li>${kind("illustrative_example")}<span>An invented example with made-up numbers, for teaching.</span></li>
    </ul>
    <p style="margin-top:14px">This is a qualitative synthesis. It is not a complete or coded reading of every letter: ${counts.verified} passages have been checked against the official text so far, and <a href="#queue">${claims.length - counts.verified} items remain open</a>. Market Moods is independent. It is not affiliated with or endorsed by Warren Buffett or Berkshire Hathaway, and nothing here is investment advice.</p>
  </aside></div>
</section>

<section class="sec" id="atlas" aria-labelledby="atlasH"><div class="wrap">
  <div class="no">01</div><h2 id="atlasH">Philosophy atlas</h2>
  <p class="intro">${kind("editorial_synthesis")} Fifteen recurring themes in five domains. Every theme is drawn the same size because we have not measured how often each appears. Choose a theme to see its mechanisms, its relationships and the passages behind it.</p>
  <div class="toolbar needs-js"><label class="field"><span class="vh">Search themes, mechanisms and years</span><input type="search" id="q" placeholder="Search themes or a year" autocomplete="off"></label><button type="button" class="btn" id="reset">Reset</button><span class="count" id="qCount" role="status" aria-live="polite"></span></div>
  <div class="atlasGrid needs-js">
    <div class="card graph" id="graph">${atlasSVG()}
      <ul class="legend" aria-label="Legend">
        ${domains.map(d => `<li class="${d.id}">${glyph(d.glyph)}${d.code} ${esc(d.title)}</li>`).join("")}
        <li><svg viewBox="0 0 44 12" aria-hidden="true"><line x1="1" y1="6" x2="43" y2="6" stroke="#f4ecf7" stroke-width="1.4" stroke-dasharray="5 5"/></svg>Conceptual association</li>
        <li><svg viewBox="0 0 44 12" aria-hidden="true"><line x1="1" y1="6" x2="36" y2="6" stroke="#f4ecf7" stroke-width="1.4"/><path d="M34 2 43 6 34 10z" fill="#f4ecf7"/></svg>Causal hypothesis</li>
        <li><svg viewBox="0 0 44 12" aria-hidden="true"><line x1="1" y1="6" x2="36" y2="6" stroke="#f4ecf7" stroke-width="2.2" stroke-dasharray="1.5 4" stroke-linecap="round"/><rect x="36" y="2.5" width="7" height="7" fill="#f4ecf7"/></svg>Mathematical relationship</li>
      </ul>
    </div>
    <div class="card panel" id="panel" aria-live="polite" aria-labelledby="panelH" tabindex="-1"><p class="eyebrow" id="panelH">Selected theme</p><div id="panelBody"><p class="empty">Nothing selected. Choose any theme in the diagram, or open one in the list below.</p></div></div>
  </div>
  <div id="qTimeline" class="needs-js" hidden></div>
  <div class="domains" id="themeList">${domainCards()}</div>
</div></section>

<section class="sec" id="propositions" aria-labelledby="propH"><div class="wrap">
  <div class="no">02</div><h2 id="propH">Seven higher-order propositions</h2>
  <p class="intro">${kind("editorial_synthesis")} A layer of synthesis above the fifteen themes. These are our summary statements. They are not seven rules that Buffett published.</p>
  <ol class="props">${propositions.map(p => `<li id="${p.id}"><div><p>${esc(p.text)}</p>${themeTags(p.themeIds)}</div></li>`).join("")}</ol>
  <h3 class="h3b">Four ideas that cut across them</h3>
  <div class="cross">${crossCutting.map(c => `<div class="card"><h4>${esc(c.title)}</h4><p>${esc(c.text)}</p></div>`).join("")}</div>
</div></section>

<section class="sec" id="mechanisms" aria-labelledby="mechH"><div class="wrap">
  <div class="no">03</div><h2 id="mechH">Behavioral mechanisms</h2>
  <p class="intro">Seven diagrams of how the themes might interact. All are original interpretive visualizations by Market Moods. The loops are hypotheses about cause and effect, not established findings, and each lists its assumptions.</p>
  <div class="figs">${diagrams.map(figure).join("\n")}</div>
</div></section>

<section class="sec" id="history" aria-labelledby="histH"><div class="wrap">
  <div class="no">04</div><h2 id="histH">Historical evolution, 1957 to 2024</h2>
  ${timelineHTML()}
</div></section>

<section class="sec" id="lab" aria-labelledby="labH"><div class="wrap">
  <div class="no">05</div><h2 id="labH">Economic laboratory</h2>
  <p class="intro">Four small models to make the arithmetic visible. Every number is hypothetical and every result follows mechanically from the inputs. Nothing here uses live prices, describes a real portfolio or forecasts anything.</p>
  <noscript><p class="intro">The controls need JavaScript. The results shown are for the default inputs.</p></noscript>
  <div class="labs">${labHTML()}</div>
</div></section>

<section class="sec" id="tensions" aria-labelledby="tenH"><div class="wrap">
  <div class="no">06</div><h2 id="tenH">Intellectual tensions</h2>
  <p class="intro">Ten places where the letters, or the record, appear to pull in two directions. Each card offers an interpretation to investigate. We do not claim every tension is resolved; some may reflect real changes of view.</p>
  ${tensionsHTML()}
</div></section>

<section class="sec" id="essay" aria-labelledby="essH"><div class="wrap">
  <div class="no">07</div><h2 id="essH">Research essay</h2>
  ${essayHTML()}
</div></section>

<section class="sec" id="hypotheses" aria-labelledby="hypH"><div class="wrap">
  <div class="no">08</div><h2 id="hypH">From Buffett’s observations to Market Moods hypotheses</h2>
  <p class="intro">${kind("original_hypothesis")} Everything in this section is original to Market Moods. The letters prompted these questions; they do not propose them, support them or endorse them. None has been tested, and none is a trading strategy.</p>
  <h3 class="h3b" style="margin-top:30px">Four layers we keep apart</h3>
  <div class="layers">${layers.map(l => `<div class="card"><h4>${esc(l.title)}</h4><p>${esc(l.text)}</p></div>`).join("")}</div>
  <h3 class="h3b">Four interacting forces</h3>
  <figure class="card fig forces" style="margin-top:14px"><div class="only-wide">${forcesSVG()}</div>
    <div class="only-narrow"><ul class="steps" style="list-style:none">${forces.map((f, i) => `<li>${i + 1}. ${esc(f.title)}</li>`).join("")}</ul><p class="back">↓ Each has a hypothesized influence on <b>market price</b> and on <b>real economic activity</b>, which also feed back on each other. None of these arrows has been tested.</p></div>
    <figcaption>Original Market Moods model. ${forces.map((f, i) => `<b>${i + 1}. ${esc(f.title)}:</b> ${esc(f.items.join(", ").toLowerCase())}.`).join(" ")}</figcaption></figure>
  <h3 class="h3b">Seven hypotheses for future testing</h3>
  <div class="hyps">${hypotheses.map(h => `<article class="card hyp" id="${h.id}"><h4>${h.id} ${kind("original_hypothesis")}</h4><p>${esc(h.text)}</p><p class="ag"><b>What would count against it:</b> ${esc(h.against)}</p>${themeTags(h.themeIds)}</article>`).join("")}</div>
  <h3 class="h3b">Safeguards we commit to</h3>
  <ul class="safe">${safeguards.map(s => `<li>${esc(s)}</li>`).join("")}</ul>
</div></section>

<section class="sec" id="library" aria-labelledby="libH"><div class="wrap">
  <div class="no">09</div><h2 id="libH">Research library</h2>
  <p class="intro">Where every documented statement on this page comes from, how it was checked, and what remains uncertain.</p>
  ${libraryHTML()}
  <div class="end"><div class="go"><a class="btn main" href="../theory.html">The Energetic Theory of Markets &rsaquo;</a><a class="btn" href="../index.html">See the markets move &rsaquo;</a><a class="btn" href="../economy.html">The economy &rsaquo;</a></div></div>
</div></section>
</main>
<footer>Educational historical analysis, not investment advice. Independent research by Market Moods, not affiliated with or endorsed by Warren Buffett or Berkshire Hathaway. The letters are quoted only in brief paraphrase and remain the copyright of their author; follow the links to read them in full at their source.</footer>
<script src="buffett-lab.js"></script>
<script src="buffett-charts.js"></script>
<script src="buffett-letters.js"></script>
</body>
</html>
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = join(root, "research/buffett-letters.html"), html = page();
  if (process.argv.includes("--check")) {
    if (!existsSync(out) || readFileSync(out, "utf8") !== html) { console.error("research/buffett-letters.html is stale: run node research-src/buffett/build.mjs"); process.exit(1); }
    console.log("page is up to date");
  } else { writeFileSync(out, html); console.log("wrote research/buffett-letters.html", (html.length / 1024).toFixed(0) + " KB"); }
}
