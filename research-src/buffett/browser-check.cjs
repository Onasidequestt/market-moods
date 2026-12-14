// Browser checks for the Buffett Letters page. Needs Playwright and a static server on the repo root:
//   python3 -m http.server 8937 &   then   PW=/path/to/node_modules/playwright node research-src/buffett/browser-check.cjs [shots-dir]
const { chromium } = require(process.env.PW || "playwright");
const BASE = process.env.BASE || "http://localhost:8937", SHOTS = process.argv[2];
(async () => {
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  let pass = 0; const fails = [];
  const ok = (c, m) => { c ? pass++ : fails.push(m); };
  const url = BASE + "/research/buffett-letters.html";
  for (const [w, h] of [[375, 740], [768, 1000], [1440, 900]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); const errs = [];
    p.on("console", m => { if (m.type() === "error") errs.push(m.text()); }); p.on("pageerror", e => errs.push(String(e)));
    p.on("requestfailed", r => errs.push("request failed " + r.url()));
    await p.goto(url); await p.waitForTimeout(500);
    const m = await p.evaluate(() => {
      const de = document.documentElement, vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden"; };
      const off = [...document.querySelectorAll("main *, header *, footer")].filter(e => vis(e) && !e.closest(".tw, nav.rail, .eq, svg, .tip") && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1)).slice(0, 5).map(e => e.tagName + "." + e.className + ":" + e.textContent.slice(0, 30));
      const small = [...document.querySelectorAll("main p, main li, main td, main a, main button, main label, main summary")].filter(e => vis(e) && parseFloat(getComputedStyle(e).fontSize) < 11).length;
      return { sw: de.scrollWidth, iw: innerWidth, off, small, h: de.scrollHeight };
    });
    ok(m.sw <= m.iw, `${w}: horizontal page overflow ${m.sw} > ${m.iw}`); ok(m.off.length === 0, `${w}: elements off screen: ${m.off.join(" | ")}`); ok(m.small === 0, `${w}: ${m.small} text elements under 11px`);
    ok(errs.length === 0, `${w}: console/network errors: ${errs.join(" | ")}`);
    if (SHOTS) {
      await p.screenshot({ path: `${SHOTS}/top-${w}.jpg`, type: "jpeg", quality: 82 });
      for (const id of ["atlas", "propositions", "mechanisms", "history", "lab", "tensions", "essay", "hypotheses", "library"]) { await p.evaluate(i => document.getElementById(i).scrollIntoView({ behavior: "instant" }), id); await p.waitForTimeout(250); await p.screenshot({ path: `${SHOTS}/${id}-${w}.jpg`, type: "jpeg", quality: 82 }); }
    }
    await p.evaluate(() => scrollTo(0, 0));
    if (w === 1440) {
      // overlapping nodes in the atlas
      const ov = await p.evaluate(() => { const n = [...document.querySelectorAll("#graph a.node > rect")].map(r => r.getBoundingClientRect()); let c = 0; for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) if (n[i].left < n[j].right && n[j].left < n[i].right && n[i].top < n[j].bottom && n[j].top < n[i].bottom) c++; return [n.length, c]; });
      ok(ov[0] === 15 && ov[1] === 0, `atlas: ${ov[0]} nodes, ${ov[1]} overlaps`);
      // select by click
      await p.click('#graph a.node[data-theme="T07"]'); await p.waitForTimeout(150);
      ok((await p.textContent("#panelBody h3")).includes("Risk and survival"), "panel shows selected theme");
      ok(p.url().includes("theme=T07"), "selected theme kept in URL");
      ok(await p.evaluate(() => document.querySelectorAll("#graph .edge.on").length) === 2, "T07 highlights its 2 relationships");
      if (SHOTS) { await p.evaluate(() => document.getElementById("atlas").scrollIntoView({ behavior: "instant" })); await p.waitForTimeout(200); await p.screenshot({ path: `${SHOTS}/atlas-selected-1440.jpg`, type: "jpeg", quality: 82 }); }
      // keyboard: tab to a node and press Enter
      await p.focus('#graph a.node[data-theme="T01"]'); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
      ok((await p.textContent("#panelBody h3")).includes("Price and intrinsic value"), "Enter on a focused node selects it");
      const fv = await p.evaluate(() => { const a = document.querySelector('#graph a.node[data-theme="T03"]'); a.focus(); return getComputedStyle(a.querySelector(":scope > rect")).strokeWidth; });
      ok(parseFloat(fv) >= 2, "focused node has a visible focus ring");
      // related-theme link inside the panel
      await p.click('#panelBody a[data-theme="T05"]'); await p.waitForTimeout(150);
      ok((await p.textContent("#panelBody h3")).includes("Capital allocation"), "related theme link selects it");
      // shared link restores selection
      const p2 = await b.newPage({ viewport: { width: w, height: h } }); await p2.goto(url + "?theme=T12#atlas"); await p2.waitForTimeout(300);
      ok((await p2.textContent("#panelBody h3")).includes("Accounting"), "theme restored from URL"); await p2.close();
      // search
      await p.fill("#q", "leverage"); await p.waitForTimeout(100);
      const s1 = await p.evaluate(() => [document.querySelectorAll("details.th:not([hidden])").length, document.getElementById("qCount").textContent]);
      ok(s1[0] > 0 && s1[0] < 15 && /themes? and/.test(s1[1]), "search narrows themes: " + s1.join(" / "));
      await p.fill("#q", "1986"); await p.waitForTimeout(100);
      ok(await p.evaluate(() => /Fear, greed/.test(document.getElementById("qTimeline").textContent)), "year search finds the 1986 timeline entry");
      await p.fill("#q", "zzzz"); await p.waitForTimeout(100);
      ok((await p.textContent("#qCount")).startsWith("0 themes"), "empty search says so");
      await p.click("#reset"); await p.waitForTimeout(100);
      ok(await p.evaluate(() => document.querySelectorAll("details.th:not([hidden])").length === 15 && !location.search && document.querySelector("#panelBody .empty")), "reset clears search, selection and URL");
      // diagram toggle
      await p.click('figure[data-fig="dg-leverage"] .seg button:nth-child(2)');
      ok(await p.evaluate(() => { const f = document.querySelector('figure[data-fig="dg-leverage"]'); return f.querySelector('.variant[data-v="v-lev"]').hidden && !f.querySelector('.variant[data-v="v-nolev"]').hidden && f.querySelector(".seg button:nth-child(2)").getAttribute("aria-pressed") === "true"; }), "diagram view toggle");
      // timeline
      await p.selectOption("#tlTheme", "T13"); await p.waitForTimeout(100);
      const t1 = await p.evaluate(() => [document.querySelectorAll(".entry:not([hidden])").length, document.querySelectorAll(".era:not([hidden])").length]);
      ok(t1[0] > 0 && t1[0] < 12 && t1[1] < 7, "timeline theme filter: " + t1);
      await p.click("#tlReset"); await p.click('.axis button[data-era="era3"]'); await p.waitForTimeout(100);
      ok(await p.evaluate(() => document.querySelectorAll(".era:not([hidden])").length === 1 && !document.getElementById("era3").hidden), "era selection");
      await p.click("#tlReset");
      // lab
      await p.fill("#c-n", "10"); await p.waitForTimeout(100);
      ok((await p.textContent("#lab-compound [data-rows]")).includes("$259,374"), "compounding recalculates (10 years at 10%)");
      await p.fill("#c-P", "5"); await p.waitForTimeout(100);
      ok(/must be a number/.test(await p.textContent("#compound-err")) && (await p.getAttribute("#c-P", "aria-invalid")) === "true", "invalid input is reported, not computed");
      ok(!/NaN|Infinity|undefined/.test(await p.textContent("#lab-compound")), "no NaN after invalid input");
      await p.click('[data-reset="compound"]'); await p.waitForTimeout(100);
      ok((await p.textContent("#lab-compound [data-rows]")).includes("$6,621,177") && (await p.textContent("#compound-err")) === "", "reset restores defaults");
      await p.fill("#k-cB", "0"); await p.waitForTimeout(100);
      ok(/Not defined/.test(await p.textContent("#lab-capital [data-rows]")), "zero added capital is handled");
      await p.fill("#d-S", "0.8"); await p.waitForTimeout(100);
      ok(/\$80/.test(await p.textContent("#lab-divergence [data-rows]")) && /discount/.test(await p.textContent("#lab-divergence [data-rows]")), "divergence shows a discount");
      await p.evaluate(() => { const r = document.getElementById("f-f-r"); r.value = "1"; r.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(100);
      ok((await p.inputValue("#f-f")) === "1" && (await p.textContent("#lab-friction [data-rows]")).includes("$761,226"), "slider drives the number box and result");
      // hover tooltip
      const box = await p.locator("#lab-compound [data-chart] svg").boundingBox();
      await p.evaluate(() => document.getElementById("lab-compound").scrollIntoView({ behavior: "instant", block: "center" })); const bb = await p.locator("#lab-compound [data-chart] svg").boundingBox();
      await p.mouse.move(bb.x + bb.width * 0.4, bb.y + bb.height * 0.5); await p.waitForTimeout(100);
      ok(/Year \d+/.test(await p.textContent("#lab-compound .tip")), "chart hover shows values");
      // library
      await p.selectOption("#srcC", "partnership"); await p.waitForTimeout(100);
      ok((await p.textContent("#srcCount")).startsWith("1 of"), "source filter");
      // every in-page link target exists and external links are https
      const links = await p.evaluate(() => [...document.querySelectorAll("a[href]")].map(a => a.getAttribute("href")));
      ok(links.filter(h => /^http:/.test(h)).length === 0, "no plain-http links");
      // tab order: first tab stop is the skip link
      const p3 = await b.newPage({ viewport: { width: w, height: h } }); await p3.goto(url); await p3.keyboard.press("Tab");
      ok(await p3.evaluate(() => document.activeElement.className === "skip"), "skip link is first in tab order"); await p3.close();
      // heading order never skips a level
      const hs = await p.evaluate(() => [...document.querySelectorAll("main h1, main h2, main h3, main h4")].filter(h => !h.closest("#panelBody")).map(h => +h.tagName[1]));
      ok(hs[0] === 1 && hs.every((l, i) => i === 0 || l - hs[i - 1] <= 1), "heading levels do not skip");
      // local links resolve
      for (const f of ["../index.html", "../economy.html", "../theory.html", "buffett-lab.js"]) { const r = await p.request.get(new URL(f, url).href); ok(r.ok(), "link target missing: " + f); }
    }
    if (w === 375) {
      ok(await p.evaluate(() => getComputedStyle(document.getElementById("graph")).display === "none" && document.querySelectorAll("details.th").length === 15), "mobile: graph replaced by the theme list");
      await p.click("#th-T02 summary"); await p.waitForTimeout(150);
      ok(await p.evaluate(() => document.getElementById("th-T02").open && location.search.includes("T02")), "mobile: opening a theme card selects it");
      ok(await p.evaluate(() => { const f = document.querySelector('figure[data-fig="dg-cycle"]'); return getComputedStyle(f.querySelector(".only-wide")).display === "none" && f.querySelector(".steps li") !== null; }), "mobile: loop shown as a step list");
      await p.click('.tag[data-theme="T06"]'); await p.waitForTimeout(400);
      ok(await p.evaluate(() => document.getElementById("th-T06").open), "mobile: theme tag opens its card");
    }
    await p.close();
  }
  // without JavaScript the content is all there
  const c = await b.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } }), n = await c.newPage(); await n.goto(url);
  const nj = await n.evaluate(() => ({ essay: document.querySelectorAll(".es").length, src: document.querySelectorAll('#srcT a[href^="https://www.berkshirehathaway.com"]').length, hidden: [...document.querySelectorAll(".needs-js")].every(e => getComputedStyle(e).display === "none"), res: document.querySelector("#lab-compound [data-rows]").textContent, themes: document.querySelectorAll("details.th").length }));
  ok(nj.essay === 18 && nj.src === 49 && nj.hidden && nj.res.includes("$6,621,177") && nj.themes === 15, "no-JS render: " + JSON.stringify(nj).slice(0, 200));
  if (SHOTS) await n.screenshot({ path: `${SHOTS}/nojs-1280.jpg`, type: "jpeg", quality: 80 });
  await c.close();
  // the rest of the site still loads
  for (const pg of ["index", "economy", "theory"]) { const p = await b.newPage({ viewport: { width: 390, height: 800 } }); const errs = []; p.on("pageerror", e => errs.push(String(e))); await p.goto(`${BASE}/${pg}.html`); await p.waitForTimeout(pg === "theory" ? 400 : 1500);
    const r = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth })); ok(r.sw <= r.iw && errs.length === 0, `${pg}.html regression: overflow ${r.sw}>${r.iw} errors ${errs.join("|")}`);
    if (pg === "theory") { ok(await p.evaluate(() => !!document.querySelector('a[href="research/buffett-letters.html"]')), "theory page links to the research"); if (SHOTS) await p.screenshot({ path: `${SHOTS}/theory-390.jpg`, type: "jpeg", quality: 80 }); }
    await p.close(); }
  await b.close();
  if (fails.length) { console.error(`FAIL ${fails.length} of ${pass + fails.length}\n- ` + fails.join("\n- ")); process.exit(1); }
  console.log(`ok: ${pass} browser checks passed`);
})();
