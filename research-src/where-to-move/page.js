/* Where could an American move? Everything shown is computed from ../data/where-to-move.json at load. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var NF = new Intl.NumberFormat('en-US');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (n) { return NF.format(Math.round(n)); };
  var NA = 'not available';

  /* ---- fixed vocabulary (labels only; no data values) ---- */
  var FACTORS = [
    { k: 'access', label: 'Access', short: 'Access', why: 'Can an American buy a home, live long term and become a citizen?' },
    { k: 'safety', label: 'Safety', short: 'Safety', why: 'Violent crime, the U.S. travel advisory level and political stability.' },
    { k: 'society', label: 'Balanced society', short: 'Society', why: 'Rule of law, low corruption, government that works, human development, health and fairness.' },
    { k: 'climate', label: 'Climate', short: 'Climate', why: 'Warmer climates score higher; tropical and warm temperate get the bonus.' },
    { k: 'afford', label: 'Affordability', short: 'Afford', why: 'How prices compare with prices in the United States.' }
  ];
  var DOORS = [
    { k: 'property', label: 'Buy a home', short: 'Buy', icon: 'i-home', map: { yes: 'open', restricted: 'part', no: 'shut' },
      words: { open: 'Foreigners can buy', part: 'Buying is restricted', shut: 'Foreigners cannot buy', nc: 'Not confirmed' } },
    { k: 'residency', label: 'Live long term', short: 'Live', icon: 'i-live', map: { accessible: 'open', limited: 'part', no_practical_route: 'shut' },
      words: { open: 'A route is open', part: 'Only a limited route', shut: 'No practical route', nc: 'Not confirmed' } },
    { k: 'citizenship', label: 'Become a citizen', short: 'Citizen', icon: 'i-cit', map: { possible: 'open', very_hard: 'part', no: 'shut' },
      words: { open: 'Possible', part: 'Very hard', shut: 'Not open to foreigners', nc: 'Not confirmed' } }
  ];
  var STATE_WORD = { open: 'Open', part: 'Partly', shut: 'Closed', nc: 'Not confirmed' };
  var GLYPH = { open: '✓', part: '◐', shut: '✕', nc: '?' };
  var STATE_ORDER = { open: 0, part: 1, shut: 2, nc: 3 };
  var CLIM = { tropical: 'Tropical', warm_temperate_subtropical: 'Warm temperate', arid: 'Dry', cool_temperate: 'Cool temperate', cold_continental: 'Cold', subpolar_or_polar: 'Subpolar', subpolar: 'Subpolar' };
  var REGION = { europe: 'Europe', americas: 'The Americas', mena_central_asia: 'Middle East and Central Asia', africa_west_central: 'West and Central Africa', africa_east_south: 'East and Southern Africa', asia: 'Asia', oceania: 'Oceania' };
  var VISA = { visa_free: 'visa-free', evisa: 'online visa (e-visa)', visa_on_arrival: 'visa on arrival', visa_required: 'visa needed before travel' };
  var ROUTE = { retirement_or_passive_income: 'retirement or steady income', self_employment_or_business: 'self-employment or business', employment: 'a job', investment: 'investment', digital_nomad: 'remote work', family: 'family ties', study: 'study', property_purchase: 'buying property' };

  var D, TOPO, IDMAP, CAPS, SRC, C, ISO, W0, V, W = null, selIso = null, lastFocus = null;

  function factorLabel(k) { var f = FACTORS.filter(function (x) { return x.k === k; })[0]; return f ? f.label.toLowerCase() : k; }
  function pretty(s) { return String(s || '').replace(/_/g, ' '); }
  function regionName(g) { return REGION[g] || pretty(g).replace(/^./, function (c) { return c.toUpperCase(); }); }
  function climLabel(c) { var z = c && c.climate_label; return z ? (CLIM[z] || pretty(z)) : NA; }
  function climPoints(c) { var z = c.climate_label; return z && z in D.zone_points ? D.zone_points[z] : null; }
  function doorState(c, d) { var s = c[d.k] && c[d.k].status; if (d.k === 'citizenship' && s === 'possible' && c.citizenship.dual_allowed === 'no') return 'part'; return d.map[s] || 'nc'; }
  var DUAL = 'possible, but U.S. citizenship must be given up';
  function noteOf(c, d) { return d.k === 'citizenship' && c.citizenship.status === 'possible' && c.citizenship.dual_allowed === 'no' ? DUAL : ''; }
  function money(n) { return '$' + fmt(n); }
  function nameOf(iso) { return (C[iso] && C[iso].name) || (CAPS[iso] && CAPS[iso][2]) || iso; }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } }
  function pct(x) { return Math.round(x * 100); }

  /* ---- scoring (same formula as build_world.py) ---- */
  function compute(w) {
    var ranked = ISO.filter(function (k) { return C[k].bucket === 'ranked'; });
    var out = {};
    ranked.forEach(function (k) {
      var p = C[k].pillars, num = 0, den = 0, have = 0;
      FACTORS.forEach(function (f) { if (p[f.k] != null) { have++; num += p[f.k] * w[f.k]; den += w[f.k]; } });
      var s = (p.access == null || have < 4) ? null : (den > 0 ? num / den : 0);
      out[k] = { score: s == null ? 0 : s, raw: s == null ? 0 : s };
    });
    ranked.sort(function (a, b) { return out[b].raw - out[a].raw || C[a].name.localeCompare(C[b].name); });
    var n = ranked.length;
    ranked.forEach(function (k, i) { out[k].rank = i + 1; out[k].tier = Math.min(5, 1 + Math.floor(5 * i / n)); if (out[k].tier === 1 && C[k].residency.status !== 'accessible') { out[k].tier = 2; out[k].capped = true; } });
    return { map: out, order: ranked };
  }
  function defaultView() {
    var order = ISO.filter(function (k) { return C[k].bucket === 'ranked'; }).sort(function (a, b) { return C[a].rank - C[b].rank; });
    var map = {}; order.forEach(function (k) { map[k] = { score: C[k].score, raw: C[k].score_raw != null ? C[k].score_raw : C[k].score, rank: C[k].rank, tier: C[k].tier, capped: !!C[k].tier_capped }; });
    return { map: map, order: order };
  }
  function isDefaultW() { return FACTORS.every(function (f) { return Math.abs(W[f.k] - W0[f.k]) < 1e-9; }); }
  function normShare(w, k) { var t = FACTORS.reduce(function (a, f) { return a + w[f.k]; }, 0); return t ? w[k] / t : 0; }
  function refresh() {
    V = isDefaultW() ? defaultView() : compute(W);
    paintMap(); renderTop(); renderTiers(); renderTable(); renderWeightsState(); if (selIso && $('#drawer').classList.contains('on')) openDrawer(selIso, true);
  }

  /* ---- small html bits ---- */
  function tierBadge(iso) {
    var c = C[iso];
    if (c.bucket === 'ranked') return '<span class="tbadge t' + V.map[iso].tier + '">Tier ' + V.map[iso].tier + '</span>';
    return c.bucket === 'closed' ? '<span class="tbadge closed">Closed</span>' : '<span class="tbadge nc">Not confirmed</span>';
  }
  function doorMark(d, st, uc, note) {
    var lbl = d.label + ': ' + (note || STATE_WORD[st]) + (uc ? ' (could not be confirmed at the final check)' : '');
    return '<span class="dm' + (uc ? ' uc' : '') + '" data-s="' + st + '" role="img" aria-label="' + esc(lbl) + '" title="' + esc(lbl) + '"><svg aria-hidden="true"><use href="#' + d.icon + '"/></svg><span class="gl" aria-hidden="true">' + GLYPH[st] + '</span></span>';
  }
  function doors3(c) { return '<span class="doors3">' + DOORS.map(function (d) { return doorMark(d, doorState(c, d), ucOf(c, d), noteOf(c, d)); }).join('') + '</span>'; }
  function ucOf(c, d) { return d.k === 'residency' && c.residency.top_check_failed === true; }
  function pillarBars(c) {
    return '<span class="pb5" role="img" aria-label="' + esc(FACTORS.map(function (f) { return f.label + ' ' + (c.pillars[f.k] == null ? NA : Math.round(c.pillars[f.k])); }).join(', ')) + '">' +
      FACTORS.map(function (f) {
        var v = c.pillars[f.k];
        return v == null ? '<span class="pb na" title="' + f.label + ': ' + NA + '"></span>' : '<span class="pb" title="' + f.label + ': ' + Math.round(v) + ' of 100"><b style="height:' + v + '%"></b></span>';
      }).join('') + '</span>';
  }
  function climCell(c) { var p = climPoints(c); var star = p != null && p === 1 ? ' <span title="Full climate points (bonus)" aria-label="bonus climate">★</span>' : ''; return esc(climLabel(c)) + star; }

  /* ---- projection (Equal Earth) and map ---- */
  var A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, SQ = Math.sqrt(3) / 2, K = 150;
  function proj(lon, lat) {
    var l = lon * Math.PI / 180, p = lat * Math.PI / 180, t = Math.asin(SQ * Math.sin(p)), t2 = t * t, t6 = t2 * t2 * t2;
    return [K * 2 * Math.sqrt(3) * l * Math.cos(t) / (3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1)), -K * t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))];
  }
  var SHAPES = [], VB = null, SVGNS = 'http://www.w3.org/2000/svg';
  function decodeTopo(t) {
    var sc = t.transform.scale, tr = t.transform.translate;
    var arcs = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * sc[0] + tr[0], y * sc[1] + tr[1]]; }); });
    function ring(idx) {
      var pts = [];
      idx.forEach(function (i) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts = pts.concat(pts.length ? a.slice(1) : a); });
      return pts;
    }
    var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    t.objects.countries.geometries.forEach(function (g) {
      var id = g.id || g.properties.name;
      if (id === '010' || id === '260') return; /* Antarctica and French southern lands: not drawn */
      var polys = g.type === 'Polygon' ? [g.arcs] : g.arcs, d = '';
      polys.forEach(function (poly) {
        poly.forEach(function (r) {
          var raw = ring(r), span = false;
          for (var j = 1; j < raw.length; j++) if (Math.abs(raw[j][0] - raw[j - 1][0]) > 180) { span = true; break; }
          var variants = span ? [raw.map(function (p) { return [p[0] < 0 ? p[0] + 360 : p[0], p[1]]; })] : [raw];
          if (span) variants.push(variants[0].map(function (p) { return [p[0] - 360, p[1]]; }));
          variants.forEach(function (vr) {
            var last = null, first = true;
            vr.forEach(function (p0) {
              var p = proj(p0[0], p0[1]), x = Math.round(p[0] * 10) / 10, y = Math.round(p[1] * 10) / 10;
              if (last && last[0] === x && last[1] === y) return; last = [x, y];
              d += (first ? 'M' : 'L') + x + ' ' + y; first = false;
              if (p0[0] >= -180 && p0[0] <= 180) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; }
            });
            d += 'Z';
          });
        });
      });
      SHAPES.push({ id: id, name: g.properties.name, d: d });
    });
    VB = [minx - 6, miny - 6, maxx - minx + 12, maxy - miny + 12];
  }
  function mk(tag, attrs, parent) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }

  var shapeToIso = {}, noShape = [], pathByIso = {}, dotByIso = {};
  function buildMapIndex() {
    Object.keys(IDMAP).forEach(function (iso) { shapeToIso[IDMAP[iso]] = iso; });
    noShape = ISO.filter(function (k) { return !IDMAP[k]; });
  }
  function classOf(iso) { var c = C[iso]; if (!c) return 'none'; if (c.bucket === 'closed') return 'closed'; if (c.bucket === 'not_confirmed') return 'nc'; return 't' + V.map[iso].tier; }
  function buildMain() {
    var svg = $('#map'); svg.setAttribute('viewBox', VB.join(' ')); svg.innerHTML = '';
    mk('rect', { x: VB[0], y: VB[1], width: VB[2], height: VB[3], fill: 'transparent' }, svg);
    var g = mk('g', {}, svg);
    SHAPES.forEach(function (s) {
      var iso = shapeToIso[s.id];
      var p = mk('path', { d: s.d, class: 'c none', 'data-iso': iso || '', 'data-shape': s.name }, g);
      if (iso) pathByIso[iso] = p;
    });
    var dg = mk('g', {}, svg);
    noShape.forEach(function (iso) {
      var cp = CAPS[iso]; if (!cp) return; var xy = proj(cp[0], cp[1]);
      var hit = mk('circle', { cx: xy[0], cy: xy[1], r: 9, fill: 'transparent', 'data-iso': iso, style: 'cursor:pointer' }, dg);
      var dot = mk('circle', { cx: xy[0], cy: xy[1], r: 3.6, class: 'dot', 'data-iso': iso }, dg);
      dotByIso[iso] = dot; hit.addEventListener('pointerenter', function () { }, { passive: true });
    });
  }
  function paintLegend() {
    var cnt = {}; ISO.forEach(function (k) { var c = classOf(k); cnt[c] = (cnt[c] || 0) + 1; });
    var lg = [1, 2, 3, 4, 5].map(function (t) { return '<span class="k"><span class="sw t' + t + '"></span>Tier ' + t + (t === 1 ? ' (highest scores)' : t === 5 ? ' (lowest scores)' : '') + ' <b>' + (cnt['t' + t] || 0) + '</b></span>'; }).join('');
    lg += '<span class="k"><span class="sw"><svg viewBox="0 0 22 13" preserveAspectRatio="none"><rect width="22" height="13" fill="url(#p-closed)"/></svg></span>Closed <b>' + (cnt.closed || 0) + '</b></span>';
    lg += '<span class="k"><span class="sw"><svg viewBox="0 0 22 13" preserveAspectRatio="none"><rect width="22" height="13" fill="url(#p-nc)"/></svg></span>Not confirmed <b>' + (cnt.nc || 0) + '</b></span>';
    lg += '<span class="k"><span class="sw" style="background:var(--land0)"></span>Not in this study</span>';
    $('#legend').innerHTML = lg;
  }
  function paintMap() {
    paintLegend();
    Object.keys(pathByIso).forEach(function (iso) { pathByIso[iso].setAttribute('class', 'c ' + classOf(iso) + (iso === selIso ? ' sel' : '')); });
    Object.keys(dotByIso).forEach(function (iso) { dotByIso[iso].setAttribute('class', 'dot ' + classOf(iso) + (iso === selIso ? ' sel' : '')); });
    $$('#smallchips .chip i').forEach(function (i) { var c = classOf(i.getAttribute('data-iso')); i.style.background = c === 'closed' ? 'var(--closed-a)' : c === 'nc' ? 'var(--surface)' : 'var(--' + c + ')'; });
  }

  /* ---- tooltip shared by both maps ---- */
  function tipHTML(iso, shapeName) {
    var c = C[iso];
    if (!c) return '<h4>' + esc(shapeName || nameOf(iso)) + '</h4><div class="muted">Not part of this study.</div>';
    var h = '<h4>' + esc(c.name) + '</h4><div>' + tierBadge(iso);
    if (c.bucket === 'ranked') h += 'Score ' + V.map[iso].score.toFixed(1) + ' &middot; rank ' + V.map[iso].rank;
    h += '</div>';
    if (c.bucket === 'closed') h += '<div class="muted" style="margin-top:4px">' + esc(c.closed_reasons.join('; ')) + '</div>';
    if (c.bucket === 'not_confirmed') h += '<div class="muted" style="margin-top:4px">Not ranked: a residency route was not confirmed.</div>';
    h += '<div class="doors">' + DOORS.map(function (d) { var s = doorState(c, d); return '<div>' + doorMark(d, s, ucOf(c, d), noteOf(c, d)) + '<span>' + d.label + ': ' + esc(noteOf(c, d) || d.words[s]) + '</span></div>'; }).join('') + '</div>';
    return h;
  }
  function attachTip(svg, tip, htmlFn, onSelect) {
    var wrap = svg.parentNode, pinned = null;
    function isoOf(t) { var e = t.closest ? t.closest('[data-iso]') : null; return e && (e.getAttribute('data-iso') || e.getAttribute('data-shape') || '') ? e : null; }
    function place(x, y) {
      tip.style.display = 'block'; var w = tip.offsetWidth, h = tip.offsetHeight;
      var left = Math.min(Math.max(8, x + 14), window.innerWidth - w - 8), top = y + 18 + h > window.innerHeight - 8 ? y - h - 12 : y + 18;
      tip.style.left = left + 'px'; tip.style.top = Math.max(8, top) + 'px';
    }
    svg.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || pinned) return;
      var el = isoOf(e.target); if (!el) { tip.style.display = 'none'; return; }
      tip.classList.remove('dock'); tip.style.right = 'auto'; tip.style.bottom = 'auto';
      tip.innerHTML = htmlFn(el.getAttribute('data-iso'), el.getAttribute('data-shape')); place(e.clientX, e.clientY);
    });
    svg.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !pinned) tip.style.display = 'none'; });
    svg.addEventListener('click', function (e) {
      var el = isoOf(e.target); if (!el) { pinned = null; tip.style.display = 'none'; return; }
      var iso = el.getAttribute('data-iso');
      if (e.pointerType === 'mouse' || e.detail > 0 && matchMedia('(hover:hover)').matches) { if (C[iso]) onSelect(iso); return; }
      pinned = iso; tip.classList.add('dock'); tip.style.left = ''; tip.style.top = ''; tip.style.right = ''; tip.style.bottom = '';
      tip.innerHTML = htmlFn(iso, el.getAttribute('data-shape')) + (C[iso] ? '<button type="button" data-open="' + iso + '">See details</button>' : '');
      tip.style.display = 'block';
      var b = tip.querySelector('button'); if (b) b.addEventListener('click', function () { onSelect(iso); });
    });
    document.addEventListener('click', function (e) { if (pinned && !wrap.contains(e.target)) { pinned = null; tip.style.display = 'none'; } });
  }

  /* ---- first screen ---- */
  function renderHead() {
    var counts = { ranked: 0, closed: 0, not_confirmed: 0 };
    ISO.forEach(function (k) { counts[C[k].bucket]++; });
    $('#asof').textContent = 'Snapshot of ' + D.generated;
    $('#lede').textContent = 'A calculation across ' + ISO.length + ' places, from five stated factors: access, safety, a balanced society, climate and affordability. Warmer climates score higher. It is a way to see where a move might make the most sense, not advice.';
    $('#quick').innerHTML = '<b>' + counts.ranked + '</b> ranked <i>&middot;</i> <b>' + counts.closed + '</b> closed <i>&middot;</i> <b>' + counts.not_confirmed + '</b> not confirmed<div id="quick3"></div>';
    $('#stats').innerHTML = [['ranked', counts.ranked, 'ranked in five tiers'], ['closed', counts.closed, 'closed'], ['nc', counts.not_confirmed, 'not confirmed']].map(function (s) { return '<div class="stat"><b>' + s[1] + '</b><span>' + s[2] + '</span></div>'; }).join('');
    $('#legendnote').textContent = 'Color shows the tier, from the score. Source: this study’s calculation; shapes from Natural Earth. Hover or tap a country.';
    $('#smallsum').textContent = 'Small countries with no shape on the map (' + noShape.length + ')';
    $('#smallchips').innerHTML = noShape.map(function (k) { return '<button type="button" class="chip" data-iso="' + k + '"><i data-iso="' + k + '"></i>' + esc(C[k].name) + '</button>'; }).join('');
    $('#smallchips').addEventListener('click', function (e) { var b = e.target.closest('.chip'); if (b) openDrawer(b.getAttribute('data-iso')); });
    $('#finddl').innerHTML = ISO.slice().sort(function (a, b) { return C[a].name.localeCompare(C[b].name); }).map(function (k) { return '<option value="' + esc(C[k].name) + '">'; }).join('');
    $('#find').addEventListener('keydown', function (e) { if (e.key === 'Enter') this.dispatchEvent(new Event('change')); });
    $('#find').addEventListener('change', function () {
      var v = this.value.trim().toLowerCase(); var k = ISO.filter(function (i) { return C[i].name.toLowerCase() === v; })[0] || ISO.filter(function (i) { return C[i].name.toLowerCase().indexOf(v) === 0; })[0];
      if (k) { openDrawer(k); this.value = ''; }
    });
    attachTip($('#map'), $('#tip'), tipHTML, function (iso) { openDrawer(iso); });
    var msvg = $('#map'), kpos = -1, ktip = $('#tip');
    msvg.setAttribute('tabindex', '0'); msvg.setAttribute('aria-label', 'World map. Use the arrow keys to step through ranked countries in rank order, Enter to open details.');
    function kshow() { var iso = V.order[kpos]; selIso = iso; paintMap(); ktip.classList.add('dock'); ktip.style.left = ktip.style.top = ktip.style.right = ktip.style.bottom = ''; ktip.innerHTML = tipHTML(iso) + '<div class="tiny" style="margin-top:6px">Rank ' + (kpos + 1) + ' of ' + V.order.length + '. Arrow keys move; Enter opens details.</div>'; ktip.style.display = 'block'; }
    msvg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); kpos = Math.min(V.order.length - 1, kpos + 1); kshow(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); kpos = Math.max(0, kpos < 0 ? 0 : kpos - 1); kshow(); }
      else if (e.key === 'Enter' && kpos >= 0) { e.preventDefault(); openDrawer(V.order[kpos]); }
      else if (e.key === 'Escape') { ktip.style.display = 'none'; selIso = null; paintMap(); }
    });
    msvg.addEventListener('focus', function () { if (!msvg.matches(':focus-visible')) return; if (kpos < 0) { kpos = 0; kshow(); } });
    msvg.addEventListener('blur', function () { if (kpos < 0) return; ktip.style.display = 'none'; if (!$('#drawer').classList.contains('on')) { selIso = null; paintMap(); } });
  }
  function renderTop() {
    var top = V.order.slice(0, 10);
    $('#topnote').textContent = 'Highest scores out of ' + V.order.length + ' ranked countries';
    $('#topten').innerHTML = top.map(function (k) {
      var c = C[k], v = V.map[k];
      return '<li><button class="tt" type="button" data-iso="' + k + '"><span class="n">' + v.rank + '</span><span class="nm">' + esc(c.name) + '</span><span class="sc">' + v.score.toFixed(1) + '</span>' +
        '<span class="sub"><span class="tbadge t' + v.tier + '">Tier ' + v.tier + '</span><span>' + climCell(c) + '</span>' + doors3(c) + '</span></button></li>';
    }).join('');
    $('#quick3').innerHTML = 'Top three: ' + top.slice(0, 3).map(function (k, i) { return (i + 1) + '. ' + esc(C[k].name); }).join(' &nbsp; ');
    var ev = { official: 0, other: 0, none: 0 };
    top.forEach(function (k) { var e = evidence(C[k].residency); if (e === 'official page') ev.official++; else if (e === 'advisory guide' || e === 'encyclopedia' || e === 'other web page') ev.other++; else ev.none++; });
    $('#topevid').textContent = 'Residency answers for these ' + top.length + ': ' + ev.official + ' from an official page, ' + ev.other + ' from an advisory guide, encyclopedia or other page' + (ev.none ? ', ' + ev.none + ' first-pass and not re-checked' : '') + '.';
    var wb = $('#wbadge');
    if (isDefaultW()) { wb.className = 'wbadge'; wb.innerHTML = ''; }
    else { wb.className = 'wbadge on'; wb.innerHTML = 'Showing your weights, not the default. <button type="button" id="wb-reset">Reset</button>'; $('#wb-reset').onclick = resetWeights; }
  }

  /* ---- tiers ---- */
  function renderTiers() {
    var n = V.order.length;
    $('#tierlede').textContent = 'The ranked list is cut into five equal groups by score, so Tier 1 holds the highest-scoring fifth. ' + (isDefaultW() ? 'Under the default weights' : 'Under your weights') + ', ' + n + ' countries are ranked. Closed and not-confirmed countries are listed further down. One rule applies: a ranked country with no open way to live there cannot be above tier 2, even if its score is higher; its rank still follows its score. Why do some rich, cool countries sit low? Climate and affordability together are ' + pct(D.weights.climate + D.weights.afford) + '% of the score, affordability is the economy-wide price level (not housing costs), and most of those countries offer residency to Americans only through work or family.';
    $('#tierkey').innerHTML = '<span class="kk"><strong>Doors:</strong></span>' + DOORS.map(function (d) { return '<span class="kk">' + doorMark(d, 'open') + d.label + '</span>'; }).join('') +
      '<span class="kk">' + ['open', 'part', 'shut', 'nc'].map(function (s) { return '<span class="dm" data-s="' + s + '"><span class="gl">' + GLYPH[s] + '</span></span> ' + STATE_WORD[s]; }).join(' &nbsp; ') + '</span>' +
      '<span class="kk"><span class="pb5" aria-hidden="true">' + FACTORS.map(function () { return '<span class="pb"><b style="height:60%"></b></span>'; }).join('') + '</span> Bars: ' + FACTORS.map(function (f) { return f.short; }).join(', ') + ' (0 to 100)</span>' +
      '<span class="kk">★ full climate points</span><span class="kk"><span class="dm uc" data-s="open"><span class="gl">\u2713</span></span> dotted outline: residency answer could not be confirmed at the final check</span>';
    var html = '', jump = '';
    for (var t = 1; t <= 5; t++) {
      var list = V.order.filter(function (k) { return V.map[k].tier === t; });
      var lo = list.length ? list[list.length - 1] : null, hi = list[0];
      jump += '<a href="#tier-' + t + '"><span class="tbadge t' + t + '">Tier ' + t + '</span></a>';
      html += '<div class="tier" id="tier-' + t + '"><div class="tierhead"><span class="big">Tier ' + t + '</span><span class="tbadge t' + t + '">' + (t === 1 ? 'Highest scores' : t === 5 ? 'Lowest scores' : 'Tier ' + t) + '</span><span class="muted small">' +
        list.length + ' countries' + (list.length ? ' &middot; ranks ' + V.map[hi].rank + ' to ' + V.map[lo].rank + ' &middot; scores ' + V.map[hi].score.toFixed(1) + ' to ' + V.map[lo].score.toFixed(1) : '') + '</span></div><ul class="rows">';
      list.forEach(function (k) {
        var c = C[k], v = V.map[k];
        html += '<li><button class="row" type="button" data-iso="' + k + '"><span class="rk">' + v.rank + '</span><span class="nm">' + esc(c.name) + '<small>' + esc(regionName(c.group)) + (v.capped ? ' <span class="miss">Held at tier 2: no open way to live there was found</span>' : '') + (c.missing_pillars.length ? ' <span class="miss" title="Left out of the average, not counted as zero">missing: ' + esc(c.missing_pillars.map(factorLabel).join(', ')) + '</span>' : '') + '</small></span><span class="sc">' + v.score.toFixed(1) + '</span><span class="sbar" role="presentation"><b class="t' + v.tier + '" style="width:' + v.score + '%"></b></span><span class="cl">' + climCell(c) + '</span>' + doors3(c) + pillarBars(c) + '</button></li>';
      });
      html += '</ul></div>';
    }
    $('#tierjump').innerHTML = jump; $('#tierlist').innerHTML = html;
  }

  /* ---- how the score works ---- */
  function buildScore() {
    $('#defbars').innerHTML = FACTORS.map(function (f) { return '<div class="fbar"><span>' + f.label + '</span><span class="tr"><b style="width:' + pct(D.weights[f.k] / maxW() ) + '%"></b></span><span class="v">' + pct(D.weights[f.k]) + '%</span></div>'; }).join('') + '<p class="tiny">Share of the final score. Key: bar length is the weight; the five add up to 100%.</p>';
    var aw = D.access_weights;
    var desc = {
      access: 'The three doors, weighted: buy a home ' + pct(aw.property) + '%, live long term ' + pct(aw.residency) + '%, become a citizen ' + pct(aw.citizenship) + '%. Open scores full, partly open scores part, closed scores zero. An unconfirmed home or citizenship answer counts as ' + pct(D.unknown_door_points) + '% of an open one instead of being left out; a residency route that could not be confirmed at the final check earns ' + pct(D.unconfirmed_route_points) + '% of an open one.',
      safety: 'An even mix of the murder rate, the U.S. State Department travel advisory level, and a political stability measure.',
      society: 'A blend of ' + Object.keys(D.society_mix).map(function (k) { return k + ' (' + pct(D.society_mix[k]) + '%)'; }).join(', ') + '.',
      climate: 'The climate label\u2019s points below (' + pct(D.climate_mix.zone) + '%), plus warmth of the country (' + pct(D.climate_mix.warmth) + '%).',
      afford: 'The country’s general price level compared with the United States. Cheaper scores higher.'
    };
    $('#defs').innerHTML = FACTORS.map(function (f) { return '<li><b>' + f.label + '.</b> ' + esc(desc[f.k]) + '</li>'; }).join('');
    var zp = D.zone_points, keys = Object.keys(zp).sort(function (a, b) { return zp[b] - zp[a]; }), mx = Math.max.apply(null, keys.map(function (k) { return zp[k]; }));
    var full = keys.filter(function (k) { return zp[k] === 1; }).map(function (k) { return CLIM[k]; });
    $('#climtxt').textContent = 'Every country gets a climate label from its whole-country temperature and rain averages. ' + full.join(' and ') + ' climates get the bonus: full points. The step is sharp: a country just under the warm line (a yearly average of 13 C) gets many fewer climate points than one just over it, and a country average hides warm regions inside cool countries. Drier, cooler and colder labels get less. Climate counts for ' + pct(D.weights.climate) + '% of the default score. ' + D.climate_rule;
    $('#climbars').innerHTML = keys.map(function (k) { var inz = ISO.filter(function (i) { return C[i].climate_label === k; }), n = inz.length, nna = inz.filter(function (i) { return C[i].pillars.climate == null; }).length; return '<div class="fbar wide"><span>' + (CLIM[k] || pretty(k)) + (zp[k] === 1 ? ' ★' : '') + '</span><span class="tr"><b style="width:' + pct(zp[k] / mx) + '%"></b></span><span class="v">' + pct(zp[k]) + '%</span></div><div class="tiny" style="margin:-4px 0 4px 158px">' + n + (n === 1 ? ' country' : ' countries') + (nna ? ' (the score calculation has no points for this label, so the climate factor is left out for ' + nna + ')' : '') + '</div>'; }).join('') + '<p class="tiny">Key: bar = points as a share of full climate points Source: zone points from this study.</p>';
    var nR = ISO.filter(function (k) { return C[k].bucket === 'ranked'; }).length;
    $('#tierrule').textContent = 'A country needs the access factor and at least four of the five factors to get a score. The ' + nR + ' ranked countries are sorted by score, then split into five equal groups. A country whose residency route is not open (only limited) is held at tier 2 even if its score puts it in tier 1. The order uses the unrounded score, so two countries can show the same score and still be in a fixed order; exact ties are broken by name. A missing factor is left out of the average, which can flatter a country (for example, one with no price data).';
    $('#sliders').innerHTML = FACTORS.map(function (f) {
      return '<div class="slid"><label for="w-' + f.k + '">' + f.label + '<span id="wv-' + f.k + '"></span></label><input type="range" id="w-' + f.k + '" min="0" max="100" step="1" value="' + Math.round(D.weights[f.k] * 100) + '"><div class="why">' + esc(f.why) + '</div></div>';
    }).join('');
    FACTORS.forEach(function (f) { $('#w-' + f.k).addEventListener('input', function () { W[f.k] = (+this.value) / 100; if (FACTORS.every(function (g) { return W[g.k] === 0; })) { W[f.k] = 0.01; this.value = 1; } refresh(); }); });
    $('#wreset').addEventListener('click', resetWeights);
  }
  function maxW() { return Math.max.apply(null, FACTORS.map(function (f) { return D.weights[f.k]; })); }
  function resetWeights() { W = JSON.parse(JSON.stringify(W0)); FACTORS.forEach(function (f) { $('#w-' + f.k).value = Math.round(W0[f.k] * 100); }); refresh(); }
  function renderWeightsState() {
    var def = isDefaultW(); var st = $('#wstate'); st.textContent = def ? 'Default' : 'Your weights'; st.className = 'state' + (def ? '' : ' on');
    $('#wreset').disabled = def;
    FACTORS.forEach(function (f) { $('#wv-' + f.k).textContent = pct(normShare(W, f.k)) + '% of the score'; });
    var dv = defaultView(), moved = V.order.filter(function (k) { return V.map[k].tier !== dv.map[k].tier; }).length;
    $('#wsummary').textContent = def ? 'These are the default weights. Move a slider to try your own.' : moved + ' of ' + V.order.length + ' ranked countries change tier under your weights.';
    $('#wtop').innerHTML = '<li><strong>Top five ' + (def ? 'by default' : 'with your weights') + '</strong><span></span></li>' + V.order.slice(0, 5).map(function (k) {
      var d = dv.map[k].rank - V.map[k].rank; var ch = def || d === 0 ? '' : (d > 0 ? ' (up ' + d + ' from rank ' + dv.map[k].rank + ')' : ' (down ' + (-d) + ' from rank ' + dv.map[k].rank + ')');
      return '<li><span>' + V.map[k].rank + '. ' + esc(C[k].name) + '<span class="muted small">' + ch + '</span></span><span>' + V.map[k].score.toFixed(1) + '</span></li>';
    }).join('');
  }

  /* ---- doors table ---- */
  var sortK = 'name', sortDir = 1;
  function buildFilters() {
    var st = [['', 'All']].concat([1, 2, 3, 4, 5].map(function (t) { return ['t' + t, 'Tier ' + t]; })).concat([['closed', 'Closed'], ['not_confirmed', 'Not confirmed']]);
    $('#f-b').innerHTML = st.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
    ['p', 'r', 'c'].forEach(function (x) { $('#f-' + x).innerHTML = '<option value="">Any</option>' + ['open', 'part', 'shut', 'nc'].map(function (s) { return '<option value="' + s + '">' + STATE_WORD[s] + '</option>'; }).join(''); });
    var cl = {}; ISO.forEach(function (k) { cl[climLabel(C[k])] = 1; });
    $('#f-cl').innerHTML = '<option value="">Any</option>' + Object.keys(cl).sort().map(function (k) { return '<option>' + esc(k) + '</option>'; }).join('');
    var gs = {}; ISO.forEach(function (k) { gs[C[k].group] = 1; });
    $('#f-g').innerHTML = '<option value="">Any</option>' + Object.keys(gs).sort(function (a, b) { return regionName(a).localeCompare(regionName(b)); }).map(function (g) { return '<option value="' + g + '">' + esc(regionName(g)) + '</option>'; }).join('');
    $$('#filters input,#filters select').forEach(function (e) { e.addEventListener('input', renderTable); });
    $$('#dtable th button').forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-k'); if (sortK === k) sortDir = -sortDir; else { sortK = k; sortDir = 1; } renderTable(); }); });
    $('#tkey').innerHTML = 'Marks: ' + ['open', 'part', 'shut', 'nc'].map(function (s) { return '<span class="dm" data-s="' + s + '"><span class="gl">' + GLYPH[s] + '</span></span> ' + STATE_WORD[s]; }).join(' &nbsp; ') + '. Buy: foreigners can own a home. Live: a long-term residency route. Citizen: naturalization. A partly mark on Citizen can also mean possible, but U.S. citizenship must be given up.';
    $('#tbody').addEventListener('click', function (e) { var r = e.target.closest('tr'); if (r) openDrawer(r.getAttribute('data-iso')); });
    $('#tbody').addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('tr')) { e.preventDefault(); openDrawer(e.target.closest('tr').getAttribute('data-iso')); } });
  }
  function sortVal(k, iso) {
    var c = C[iso];
    switch (k) {
      case 'name': return c.name.toLowerCase();
      case 'group': return regionName(c.group).toLowerCase();
      case 'tier': return c.bucket === 'ranked' ? V.map[iso].tier + V.map[iso].rank / 1000 : c.bucket === 'closed' ? 6 : 7;
      case 'score': return c.bucket === 'ranked' ? V.map[iso].raw : null;
      case 'climate': return climLabel(c) === NA ? null : climLabel(c).toLowerCase();
      default: var d = DOORS.filter(function (x) { return x.k === k; })[0]; return STATE_ORDER[doorState(c, d)];
    }
  }
  function renderTable() {
    var q = $('#f-q').value.trim().toLowerCase(), fb = $('#f-b').value, fp = $('#f-p').value, fr = $('#f-r').value, fc = $('#f-c').value, fcl = $('#f-cl').value, fg = $('#f-g').value;
    var rows = ISO.filter(function (k) {
      var c = C[k];
      if (q && c.name.toLowerCase().indexOf(q) < 0) return false;
      if (fb) { if (fb[0] === 't') { if (c.bucket !== 'ranked' || V.map[k].tier !== +fb.slice(1)) return false; } else if (c.bucket !== fb) return false; }
      if (fp && doorState(c, DOORS[0]) !== fp) return false;
      if (fr && doorState(c, DOORS[1]) !== fr) return false;
      if (fc && doorState(c, DOORS[2]) !== fc) return false;
      if (fcl && climLabel(c) !== fcl) return false;
      if (fg && c.group !== fg) return false;
      return true;
    });
    rows.sort(function (a, b) {
      var x = sortVal(sortK, a), y = sortVal(sortK, b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      var r = x < y ? -1 : x > y ? 1 : 0; if (sortK === 'score') r = -r; return (r || (C[a].name.localeCompare(C[b].name))) * (sortK === 'score' ? sortDir : sortDir);
    });
    if (sortK === 'score') rows.sort(function (a, b) { var x = sortVal('score', a), y = sortVal('score', b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (y - x) * sortDir; });
    $('#tcount').textContent = 'Showing ' + rows.length + ' of ' + ISO.length + ' countries';
    $$('#dtable th').forEach(function (th) { var b = th.querySelector('button'), on = b.getAttribute('data-k') === sortK, desc = sortK === 'score' ? sortDir > 0 : sortDir < 0; th.setAttribute('aria-sort', on ? (desc ? 'descending' : 'ascending') : 'none'); b.setAttribute('aria-pressed', on); var tn = b.querySelector('.hl') || b; var base = tn.textContent.replace(/ [\u25B2\u25BC]$/, ''); tn.textContent = base + (on ? (desc ? ' \u25BC' : ' \u25B2') : ''); });
    $('#tbody').innerHTML = rows.map(function (k) {
      var c = C[k];
      return '<tr data-iso="' + k + '" tabindex="0"><td><span class="nmx">' + esc(c.name) + '</span><span class="stline">' + tierBadge(k).replace('>Not confirmed<', ' title="Not confirmed">Unconfirmed<') + '</span></td><td class="col-reg">' + esc(regionName(c.group)) + '</td><td class="col-st">' + tierBadge(k).replace('>Not confirmed<', ' title="Not confirmed">Unconfirmed<') + '</td><td class="num">' + (c.bucket === 'ranked' ? V.map[k].score.toFixed(1) : '—') + '</td><td class="col-cl">' + esc(climLabel(c)) + '</td>' +
        DOORS.map(function (d) { return '<td>' + doorMark(d, doorState(c, d), ucOf(c, d), noteOf(c, d)) + '</td>'; }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="8" style="padding:20px">No countries match these filters.</td></tr>';
  }

  /* ---- ease ---- */
  function moneyLine(c) {
    var r = c.residency, b = c.ease_money_basis, unc = r.amount_unconfirmed ? ' (unconfirmed)' : '';
    if (r.amount_text) return (b === 'investment' ? 'Needs an investment: ' : '') + r.amount_text;
    if (r.min_income_usd_month && b !== 'investment') return 'Income from about ' + money(r.min_income_usd_month) + ' a month' + unc;
    if (r.min_investment_usd) return 'Needs an investment of about ' + money(r.min_investment_usd) + unc;
    if (b === 'income') return 'Income amount not confirmed';
    if (b === 'investment') return 'Needs an investment (amount not confirmed)';
    return 'No amount found';
  }
  function renderEase() {
    var list = ISO.filter(function (k) { return C[k].bucket === 'ranked' && C[k].ease != null; }).sort(function (a, b) { return C[b].ease - C[a].ease || C[a].name.localeCompare(C[b].name); });
    var top = list.slice(0, 10);
    $('#easelede').textContent = 'These are the ranked countries where the move looks simplest on paper, out of ' + list.length + ' where a residency route is open. It is a separate calculation from the main score.';
    $('#easelist').innerHTML = top.map(function (k, i) {
      var c = C[k], r = c.residency, why = [];
      why.push(moneyLine(c));
      why.push(c.property.status === 'yes' ? 'Foreigners can buy a home' : c.property.status === 'restricted' ? 'Buying is restricted' : c.property.status === 'no' ? 'Foreigners cannot buy' : 'Buying not confirmed');
      var en = c.ind.english_official.value; why.push(en === true ? 'English is official' : en === false ? 'English is not official' : 'English status ' + NA);
      if (c.visa && c.visa.days != null) why.push('Tourist stay: ' + (c.visa.days >= 365 ? 'up to a year' : c.visa.days + ' days') + ', ' + (VISA[c.visa.category] || pretty(c.visa.category))); else why.push('Tourist stay ' + NA);
      var us = D.un_all[k]; why.push(us != null ? fmt(us) + ' U.S.-born residents' : 'U.S.-born residents ' + NA);
      return '<li><button class="ez" type="button" data-iso="' + k + '"><span class="n">' + (i + 1) + '</span><span class="nm">' + esc(c.name) + '</span><span class="sc">' + c.ease.toFixed(1) + ' / 100</span><span class="bar"><b style="width:' + c.ease + '%"></b></span><span class="why">' + why.map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('') + '</span></button></li>';
    }).join('');
    $('#easenote').textContent = 'How ease is calculated: only countries with an open residency route get a score. It is a weighted average of ' + Object.keys(D.ease_weights).map(function (k) { return k + ' (' + pct(D.ease_weights[k]) + '%)'; }).join(', ') + '. Key: bar = ease score out of 100. Money rule: a stated monthly income scores best when it is low; a route that needs an investment scores low; when no figure was found the money part is scored cautiously (30 of 100). Sources: this study’s legal research, World Bank, UN DESA, U.S. State Department.';
  }

  /* ---- closed and not confirmed ---- */
  function renderLists() {
    var cl = ISO.filter(function (k) { return C[k].bucket === 'closed'; }).sort(function (a, b) { return C[a].name.localeCompare(C[b].name); });
    var onlyAdv = cl.filter(function (k) { return C[k].closed_reasons.length === 1 && /do not travel/.test(C[k].closed_reasons[0]); }).length;
    $('#closedlede').textContent = cl.length + ' places are closed for one of two kinds of reason: there is no practical way in (no long-term residency route, or both buying and citizenship shut), or the State Department says do not travel (Level 4). ' + onlyAdv + ' of them are closed only by the travel advisory, so a route may exist on paper. Names only; the reasons are tags.';
    $('#closedlist').innerHTML = cl.map(function (k) { return '<li>' + esc(C[k].name) + '<small>' + C[k].closed_reasons.map(function (r) { return '<span class="wtag' + (/do not travel/.test(r) ? ' adv' : '') + '">' + esc(r) + '</span>'; }).join('') + '</small></li>'; }).join('');
    var od = ISO.filter(function (k) { return C[k].bucket === 'ranked' && C[k].closed_reasons.length; }).sort(function (a, b) { return C[a].name.localeCompare(C[b].name); });
    $('#h-onedoor').hidden = $('#onedoorlede').hidden = $('#onedoorlist').hidden = !od.length;
    $('#onedoorlede').textContent = od.length + ' countries are ranked because a residency route exists, but one door is shut. They stay in the tiers with that door marked closed.';
    $('#onedoorlist').innerHTML = od.map(function (k) { return '<li>' + esc(C[k].name) + '<small>' + C[k].closed_reasons.map(function (r) { return '<span class="wtag">' + esc(r) + '</span>'; }).join('') + '</small></li>'; }).join('');
    var nc = ISO.filter(function (k) { return C[k].bucket === 'not_confirmed'; }).sort(function (a, b) { return C[a].name.localeCompare(C[b].name); });
    var ncA = nc.filter(function (k) { return C[k].unranked_reason !== 'too_little_data'; }), ncB = nc.filter(function (k) { return C[k].unranked_reason === 'too_little_data'; });
    var li = function (k) { return '<li>' + esc(C[k].name) + '</li>'; };
    var ex = ['Australia', 'Belgium', 'Denmark', 'Morocco'].filter(function (n) { return ncA.concat(ncB).some(function (k) { return C[k].name === n; }); });
    $('#nclede').textContent = 'These ' + nc.length + ' countries are not ranked. They are in two groups. Not ranked because we could not confirm something is not the same as bad' + (ex.length ? ': ' + ex.join(', ') + ' are in this list, so their absence from the tiers is not a verdict' : '') + '. They may well have a route.';
    $('#nclist').innerHTML = '<li class="grp">Residency route not confirmed (' + ncA.length + '). Research could not confirm a route from a page we could read.</li>' + ncA.map(li).join('') + (ncB.length ? '<li class="grp">Too little data to score (' + ncB.length + '). Too many factors are missing to calculate a score.</li>' + ncB.map(li).join('') : '');
  }

  /* ---- Americans abroad ---- */
  function renderAbroad() {
    var un = {}, terr = D.un_us_territories || {}, terrN = Object.keys(terr).reduce(function (a, k) { return a + terr[k]; }, 0); Object.keys(D.un_all).forEach(function (k) { if (!(k in terr)) un[k] = D.un_all[k]; }); var tot = D.un_total_excl_territories, f = D.fvap || {}, fw = f.world_total_2024;
    var mxT = Math.max(tot, fw || 0);
    $('#abroadlede').textContent = 'Two counts of Americans living outside the United States, from two different agencies. They measure different things, so they do not match.';
    $('#totals').innerHTML = '<div class="card tot"><div class="tiny">United Nations, ' + D.un_year + ': people born in the U.S. living outside the U.S. and its territories</div><b>' + fmt(tot) + '</b><div class="bar"><i style="width:' + pct(tot / mxT) + '%;background:var(--accent)"></i></div><div class="tiny">Source: UN DESA, International Migrant Stock 2024, with processing by Our World in Data (CC BY 4.0). Left out: ' + fmt(terrN) + ' U.S.-born people counted in U.S. territories (' + Object.keys(terr).map(nameOf).join(', ') + '); with them the UN table totals ' + fmt(D.un_total) + '.</div></div>' +
      (fw ? '<div class="card tot"><div class="tiny">U.S. voting agency (FVAP), ' + esc((f.edition || '').replace(/^OCPA /, 'OCPA ')) + ': U.S. citizens living abroad</div><b>' + fmt(fw) + '</b><div class="bar"><i style="width:' + pct(fw / mxT) + '%;background:var(--ink)"></i></div><div class="tiny">Source: Federal Voting Assistance Program, public domain. A modeled estimate.</div></div>' : '');
    var diff = fw ? Math.abs(fw - tot) : null;
    $('#abcaution').innerHTML = '<strong>Why the two totals differ.</strong> The UN counts people <em>born</em> in the U.S. wherever they live. That leaves out U.S. citizens who were born abroad and naturalized citizens who moved away, and it includes U.S.-born people who are not, or are no longer, citizens. The voting agency estimates U.S. <em>citizens</em> of all birthplaces' + (diff != null ? '. The two totals are ' + fmt(diff) + ' apart' : '') + '. Neither is a head count. <span id="mexnote"></span>';
    var arr = Object.keys(un).filter(function (k) { return un[k] > 0; }).sort(function (a, b) { return un[b] - un[a]; });
    var top = arr.slice(0, 20), mx = un[arr[0]];
    $('#abtop').textContent = 'Top twenty countries by U.S.-born residents (UN, ' + D.un_year + ')'; $('#abtop').insertAdjacentHTML('afterend', '<p class="tiny" id="terrnote">U.S. territories are left out of these bars and the map and shown only in the note on the total.</p>');
    var fv = f.by_country || {}, mb = Math.max(mx, Math.max.apply(null, Object.keys(fv).map(function (k) { return fv[k].citizens_total; }).concat([0])));
    $('#abbars').innerHTML = top.map(function (k) {
      var h = '<div class="abar"><span class="l" title="' + esc(nameOf(k)) + '">' + esc(nameOf(k)) + '</span><span class="tr"><b style="width:' + (un[k] / mb * 100) + '%"></b></span><span class="v">' + fmt(un[k]) + '</span></div>';
      if (fv[k]) h += '<div class="abar" style="margin-top:-2px"><span class="l tiny">U.S. citizens (FVAP)</span><span class="tr"><b class="f" style="width:' + (fv[k].citizens_total / mb * 100) + '%;background:var(--ink);opacity:.7"></b></span><span class="v tiny">' + fmt(fv[k].citizens_total) + '</span></div>';
      return h;
    }).join('');
    $('#abbarkey').innerHTML = '<span class="k"><span class="sw" style="background:var(--accent)"></span>U.S.-born residents (UN)</span><span class="k"><span class="sw" style="background:var(--ink);opacity:.7"></span>U.S. citizens (FVAP estimate, printed only for the largest countries and one more)</span>';
    if (arr.slice(0, 20).indexOf('MEX') >= 0 && C.MEX) $('#mexnote').textContent = 'For ' + C.MEX.name + ' the UN figure includes many U.S.-born children of Mexican families, so it is not a count of American adults who moved there.';
    else $('#mexnote').textContent = 'The UN figure can include U.S.-born children of families from the country they live in, so it is not a count of American adults who moved.';
    /* map */
    var svg = $('#abmap'); svg.setAttribute('viewBox', VB.join(' ')); svg.innerHTML = '';
    var g = mk('g', {}, svg); SHAPES.forEach(function (s) { mk('path', { d: s.d, class: 'land' }, g); });
    var sc = 38 / Math.sqrt(mx), bg = mk('g', {}, svg), missing = [];
    arr.forEach(function (k) {
      var cp = CAPS[k]; if (!cp) { missing.push(k); return; } var xy = proj(cp[0], cp[1]);
      var c = mk('circle', { cx: xy[0], cy: xy[1], r: Math.max(1.6, sc * Math.sqrt(un[k])), class: 'bub', 'data-iso': k, 'data-shape': nameOf(k) }, bg);
    });
    var base = Math.pow(10, Math.floor(Math.log10(mx))), lv = [base, base / 10];
    function abLegend() {
      var ratio = svg.getBoundingClientRect().width / VB[2];
      $('#ablegend').innerHTML = '<span class="k">Bubble area is proportional to people:</span>' + lv.map(function (v) { var r = Math.max(1.6, sc * Math.sqrt(v)) * ratio; return '<span class="k"><svg width="' + (2 * r + 4) + '" height="' + (2 * r + 4) + '" aria-hidden="true"><circle cx="' + (r + 2) + '" cy="' + (r + 2) + '" r="' + r + '" class="bub"/></svg>' + fmt(v) + '</span>'; }).join('') + '<span class="k tiny">Each bubble sits on the capital city. Source: UN DESA via Our World in Data.</span>';
    }
    abLegend(); window.addEventListener('resize', abLegend);
    var tip = $('#abtip');
    attachTip(svg, tip, function (iso) { var v = un[iso], fv1 = fv[iso]; return '<h4>' + esc(nameOf(iso)) + '</h4><div>' + fmt(v) + ' U.S.-born residents (UN, ' + D.un_year + ')</div>' + (fv1 ? '<div>' + fmt(fv1.citizens_total) + ' U.S. citizens (FVAP estimate)</div>' : '') + (C[iso] ? '<div class="tiny" style="margin-top:4px">Select for country details</div>' : ''); }, function (iso) { openDrawer(iso); });
    /* trend */
    var tr = (f.by_region_2010_2024 || {}).Total || {}, yrs = Object.keys(tr), tmx = Math.max.apply(null, yrs.map(function (y) { return tr[y]; }));
    if (yrs.length) {
      $('#trendtitle').textContent = 'Voting agency estimate of U.S. citizens abroad, ' + yrs[0] + ' to ' + yrs[yrs.length - 1];
      $('#trend').innerHTML = yrs.map(function (y) { return '<div><span>' + (tr[y] / 1e6).toFixed(2) + 'M</span><b style="height:' + (tr[y] / tmx * 80) + '%" title="' + y + ': ' + fmt(tr[y]) + '"></b><span>' + y + '</span></div>'; }).join('');
      $('#trendsrc').textContent = 'Key: bar height = estimated U.S. citizens abroad, in millions (M). Estimates are published every two years. Source: Federal Voting Assistance Program (FVAP), public domain.';
    } else $('#trendtitle').parentNode.hidden = true;
    D._noCap = missing;
  }

  /* ---- limits, sources, diagnostics ---- */
  function renderLimits() {
    $('#limitlist').innerHTML = [
      'Laws change. This is a dated snapshot from ' + esc(D.generated) + ', not legal or immigration advice. Check the current rules with the country’s own government before any decision.',
      'Many residency answers come from advisory guides, because official government sites would not load for our research. Each country’s detail panel says how well sourced each answer is: official page, advisory guide, encyclopedia, or first-pass and not re-checked.',
      'A country-wide climate average hides regions. A mountain, a coast and a desert in one country are averaged into one label.',
      'Indicators are national averages and come from different years. The year is shown beside each one in the detail panel. Some countries have missing values, shown as “not available”, never as zero.',
      'Small countries and places with little data can swing a lot. A missing factor is left out rather than counted as zero, and a country needs at least four of the five.',
      'The score is one reasonable weighting, not a fact. The ranking is a calculation from stated factors. Change the weights in the score section and the order changes.',
      'The two counts of Americans abroad measure different things. Neither is a precise head count.'
    ].map(function (t) { return '<li>' + t + '</li>'; }).join('');
    var groups = {}, order = [];
    function add(o) {
      if (!o || !o.credit || /^n\/a/i.test(o.credit) || /^NOT USED/i.test(o.license || '')) return;
      var m = /^(The World Bank: [^:]+)(?:: (.*))?$/.exec(o.credit), key = m ? m[1] : o.credit, series = m && m[2] ? m[2] : null;
      if (!groups[key]) { groups[key] = { head: key, lic: o.license, url: o.url, series: [] }; order.push(key); }
      if (series && groups[key].series.indexOf(series) < 0) groups[key].series.push(series);
    }
    Object.keys(SRC.indicators).forEach(function (k) { add(SRC.indicators[k]); });
    Object.keys(SRC.other).forEach(function (k) { add(SRC.other[k]); });
    var items = order.map(function (k) { return groups[k]; });
    $('#srclist').innerHTML = items.map(function (o) { return '<li>' + esc(o.head) + (o.series.length ? '<span class="lic">Series used: ' + esc(o.series.join('; ')) + '</span>' : '') + '<span class="lic" title="' + esc(o.lic) + '">License: ' + esc(o.lic) + (o.url && /^https?:/.test(o.url) ? ' &middot; <a href="' + esc(o.url) + '" target="_blank" rel="noopener noreferrer">' + esc(host(o.url)) + '</a>' : '') + '</span></li>'; }).join('');
    $('#foot').textContent = 'Data snapshot ' + D.generated + '. A calculation, not legal or immigration advice.';
  }

  /* ---- detail drawer ---- */
  function evidence(d) {
    if (!d || d.status === 'unknown' || d.basis === 'none') return 'no source';
    if (d.basis === 'first_pass_official' || d.basis === 'first_pass_unofficial') return 'first-pass, not re-checked';
    var kind = d.source_kind, u = (d.sources || [])[0] || '';
    if (kind === 'official') return 'official page';
    if (kind === 'property_guide' || kind === 'advisory' || kind === 'guide') return 'advisory guide';
    if (kind === 'other') return 'other web page';
    if (kind === 'encyclopedia') return 'encyclopedia';
    if (/wikipedia\.org/.test(u)) return 'encyclopedia';
    if (/state\.gov|\.gov(\/|$|\.)|\.gouv|\.gob|\.go\.|\.govt|\.gv\.|europa\.eu|uscode\.house\.gov/.test(host(u))) return 'official page';
    return 'advisory guide';
  }
  function doorCard(c, d) {
    var o = c[d.k], st = doorState(c, d), rows = [];
    if (o.visa_name) rows.push(['Permit', o.visa_name]);
    if (o.routes && o.routes.length) rows.push(['Routes', o.routes.map(function (r) { return ROUTE[r] || pretty(r); }).join(', ')]);
    if (d.k === 'residency') rows.push(['Money needed', moneyLine(c)]);
    else { if (o.min_income_usd_month) rows.push(['Income needed', money(o.min_income_usd_month) + ' a month']); if (o.min_investment_usd) rows.push(['Investment', 'about ' + money(o.min_investment_usd)]); }
    if (d.k === 'citizenship') {
      if (o.years_of_residence != null && o.years_of_residence !== '') rows.push(['Years of residence', String(o.years_of_residence)]);
      rows.push(['Keep U.S. citizenship', o.dual_allowed === 'yes' ? 'Yes, dual citizenship is allowed' : o.dual_allowed === 'no' ? 'No, the country does not allow dual citizenship' : NA]);
      if (o.by_investment) rows.push(['By investment', 'A route by investment exists']);
    }
    var src = (o.sources || [])[0], wiki = src && /wikipedia\.org/.test(src);
    return '<div class="door"><div class="hd"><span style="display:inline-flex;gap:8px;align-items:center">' + doorMark(d, st, false, noteOf(c, d)) + d.label + '</span><span class="st">' + esc(noteOf(c, d) || d.words[st]) + '</span></div>' +
      (o.note ? '<div>' + esc(o.note) + '</div>' : '<div class="muted">Not confirmed. Research could not confirm this from a page.</div>') +
      (rows.length ? '<dl>' + rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' : '') +
      (o.remark ? '<div class="tiny" style="margin-top:6px">Note: ' + esc(o.remark) + '</div>' : '') + (o.quote && String(o.quote).trim() && st !== 'nc' ? '<blockquote>“' + esc(o.quote) + '”' + (wiki ? ' (Wikipedia, CC BY-SA 4.0)' : '') + '</blockquote>' : '') +
      '<div style="margin-top:8px" class="small"><span class="ev">' + esc(evidence(o)) + '</span>' + (d.k === 'residency' && o.top_checked === true && o.top_check_failed !== true ? '<span class="ev">re-checked at the end</span>' : '') + (d.k === 'residency' && o.top_check_failed === true ? '<span class="ev warn">could not be confirmed at the final check' + (o.top_check_remark ? ': ' + esc(o.top_check_remark) : '') + '</span>' : '') + (src ? '<a href="' + esc(src) + '" target="_blank" rel="noopener noreferrer">Source: ' + esc(host(src)) + '</a>' : '') + '</div></div>';
  }
  var INDS = [
    ['price_level_ratio', 'Prices compared with the U.S.', function (v) { return pct(v) + '% of U.S. prices'; }],
    ['gdp_per_capita_usd', 'Average income per person', function (v) { return money(v); }],
    ['homicide_rate_per_100k', 'Murders per 100,000 people', function (v) { return v.toFixed(1); }],
    ['travel_advisory_level', 'U.S. travel advisory', function (v) { return 'Level ' + v + ' of 4'; }],
    ['wgi_rule_of_law', 'Rule of law (-2.5 to +2.5)', function (v) { return v.toFixed(2); }],
    ['wgi_political_stability', 'Political stability (-2.5 to +2.5)', function (v) { return v.toFixed(2); }],
    ['wgi_control_of_corruption', 'Control of corruption (-2.5 to +2.5)', function (v) { return v.toFixed(2); }],
    ['wgi_government_effectiveness', 'Government effectiveness (-2.5 to +2.5)', function (v) { return v.toFixed(2); }],
    ['wgi_voice_accountability', 'Voice and accountability (-2.5 to +2.5)', function (v) { return v.toFixed(2); }],
    ['gini', 'Income inequality (Gini, 0 equal to 100 unequal)', function (v) { return v.toFixed(1); }],
    ['life_expectancy', 'Life expectancy', function (v) { return v.toFixed(1) + ' years'; }],
    ['uhc_service_index', 'Health service coverage (0 to 100)', function (v) { return fmt(v); }],
    ['hdi', 'Human development index (0 to 1)', function (v) { return v.toFixed(3); }],
    ['population', 'Population', function (v) { return fmt(v); }],
    ['temp_mean_annual_c', 'Average temperature', function (v) { return (v * 9 / 5 + 32).toFixed(1) + ' °F (' + v.toFixed(1) + ' °C)'; }],
    ['temp_coldest_month_c', 'Coldest month, average', function (v) { return (v * 9 / 5 + 32).toFixed(1) + ' °F (' + v.toFixed(1) + ' °C)'; }],
    ['temp_warmest_month_c', 'Warmest month, average', function (v) { return (v * 9 / 5 + 32).toFixed(1) + ' °F (' + v.toFixed(1) + ' °C)'; }],
    ['precip_annual_mm', 'Yearly rain and snow', function (v) { return fmt(v / 25.4) + ' in (' + fmt(v) + ' mm)'; }],
    
    ['english_official', 'English official language', function (v) { return v ? 'Yes' : 'No'; }],
    ['capital_latitude', 'Capital latitude', function (v) { return Math.abs(v).toFixed(1) + '° ' + (v >= 0 ? 'N' : 'S'); }]
  ];
  function openDrawer(iso, keep) {
    var c = C[iso]; if (!c) return; selIso = iso;
    if (!keep) lastFocus = document.activeElement;
    var h = '<div class="tiny">' + esc(regionName(c.group)) + '</div><h2 id="dname">' + esc(c.name) + '</h2><div>' + tierBadge(iso) + (c.bucket === 'ranked' ? '<span class="small">Rank ' + V.map[iso].rank + ' of ' + V.order.length + ' &middot; score ' + V.map[iso].score.toFixed(1) + (isDefaultW() ? '' : ' (your weights)') + '</span>' : '') + '</div>';
    $('#dtitle').innerHTML = h;
    var b = '';
    if (c.bucket === 'ranked' && V.map[iso].capped) b += '<p class="tiny miss">Held at tier 2: no open way to live there was found, so the tier is capped even though the score is higher.</p>';
    if (c.corrected_after_review) b += '<p class="tiny"><span class="ev">corrected after review</span> One or more answers for this country were changed after an independent review.</p>';
    if (c.flag) b += '<div class="worth"><strong>Worth knowing</strong>' + esc(c.flag) + '</div>';
    if (c.closed_reasons.length) b += '<div>' + c.closed_reasons.map(function (r) { return '<span class="wtag">' + esc(r) + '</span>'; }).join('') + '</div>';
    if (c.bucket === 'not_confirmed') b += '<p class="muted">Not ranked: a residency route was not confirmed from a page. That does not mean there is none.</p>';
    b += '<div class="dsec"><h3>The three doors</h3>' + DOORS.map(function (d) { return doorCard(c, d); }).join('') + '</div>';
    if (c.visa && c.visa.category) b += '<div class="dsec"><h3>Tourist stay</h3><p>' + esc('Americans: ' + (VISA[c.visa.category] || pretty(c.visa.category)) + (c.visa.days != null ? ', up to ' + c.visa.days + ' days' : '')) + '. ' + (c.visa.source ? '<a href="' + esc(c.visa.source) + '" target="_blank" rel="noopener noreferrer">Source: ' + esc(host(c.visa.source)) + '</a> (CC BY-SA 4.0)' : '') + '</p></div>';
    b += '<div class="dsec"><h3>The five factors (0 to 100)</h3>' + FACTORS.map(function (f) { var v = c.pillars[f.k]; return '<div class="prow"><span>' + f.label + '</span><span class="tr"><b style="width:' + (v || 0) + '%"></b></span><span>' + (v == null ? 'n/a' : Math.round(v)) + '</span></div>'; }).join('') + (c.missing_pillars.length ? '<p class="tiny miss">missing: ' + c.missing_pillars.map(factorLabel).join(', ') + '. Left out of the average, not counted as zero, which can flatter the country.</p>' : '') + '</div>';
    b += '<div class="dsec"><h3>Indicators</h3><table class="itab"><tbody>' + INDS.map(function (r) {
      var o = c.ind[r[0]]; var v = o && o.value; var show = v == null ? '<span class="muted">' + NA + '</span>' : esc(r[2](v));
      var yr = o && o.year ? (r[0] === 'travel_advisory_level' && c.advisory_date ? c.advisory_date : o.year) : '';
      return '<tr><td>' + esc(r[1]) + (yr && v != null ? '<span class="yr">' + esc(yr) + (/^\d{4}$/.test(String(yr)) && +yr <= 2015 ? ' <b class="old">old figure</b>' : '') + '</span>' : '') + '</td><td>' + show + '</td></tr>';
    }).join('') + '<tr><td>Climate label</td><td>' + esc(climLabel(c)) + '</td></tr><tr><td>U.S.-born residents (UN ' + D.un_year + ')</td><td>' + (c.us_born_residents_un != null ? fmt(c.us_born_residents_un) : '<span class="muted">' + NA + '</span>') + '</td></tr></tbody></table><p class="tiny">National averages; years differ. Sources are listed at the bottom of the page.</p></div>';
    $('#dbody').innerHTML = b;
    var dr = $('#drawer'); dr.classList.add('on'); dr.setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on');
    if (!keep) { $('#dbody').scrollTop = 0; setTimeout(function () { $('#dclose').focus(); }, 30); }
    paintMap();
  }
  function closeDrawer() {
    var dr = $('#drawer'); dr.classList.remove('on'); dr.setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('on');
    selIso = null; paintMap(); if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function wireDrawer() {
    $('#dclose').addEventListener('click', closeDrawer); $('#scrim').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) {
      var dr = $('#drawer'); if (!dr.classList.contains('on')) return;
      if (e.key === 'Escape') closeDrawer();
      if (e.key === 'Tab') { var f = $$('button,a[href],input,select,[tabindex="0"]', dr).filter(function (x) { return x.offsetParent !== null; }); if (!f.length) return; var a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    });
    ['#topten', '#tierlist', '#easelist'].forEach(function (s) { $(s).addEventListener('click', function (e) { var b = e.target.closest('[data-iso]'); if (b) openDrawer(b.getAttribute('data-iso')); }); });
  }

  /* ---- section nav (light/dark is the site's own toggle) ---- */
  function wireChrome() {
    var links = $$('#nav a'), secs = links.map(function (a) { return $(a.getAttribute('href')); });
    function spy() { var y = window.scrollY + 90, cur = 0; secs.forEach(function (s, i) { if (s && s.offsetTop <= y) cur = i; }); var nv = $('#nav'); if (links[cur] && nv.scrollWidth > nv.clientWidth && !links[cur].classList.contains('on')) { nv.scrollLeft += links[cur].getBoundingClientRect().left - nv.getBoundingClientRect().left - (nv.clientWidth - links[cur].offsetWidth) / 2; }
      links.forEach(function (a, i) { a.classList.toggle('on', i === cur); if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }
    window.addEventListener('scroll', spy, { passive: true }); spy();
  }

  function fail(msg) { $('#lede').textContent = msg; }
  wireChrome();
  Promise.all(['../data/where-to-move.json', '../data/where-to-move/geo/countries-110m.json', '../data/where-to-move/geo/idmap.json', '../data/where-to-move/geo/capitals.json', '../data/where-to-move/sources.json'].map(function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); }); })).then(function (r) {
    D = r[0]; TOPO = r[1]; IDMAP = r[2]; CAPS = r[3]; SRC = r[4]; C = D.countries; ISO = Object.keys(C);
    W0 = JSON.parse(JSON.stringify(D.weights)); W = JSON.parse(JSON.stringify(W0)); V = defaultView();
    decodeTopo(TOPO); buildMapIndex();
    buildMain(); renderHead(); buildScore(); buildFilters(); renderEase(); renderLists(); renderAbroad(); renderLimits(); wireDrawer();
    refresh();
  }).catch(function (e) { fail('The data could not be loaded (' + e.message + '). Reload the page; if it keeps failing, the data file may be temporarily unavailable.'); console.error(e); });
})();
