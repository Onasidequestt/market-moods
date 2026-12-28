/* fed-statement page: reads ../data/fed-statement.json and draws everything. Uses MM from tools-shared/kit.js.
   The word changes between two statements are worked out here, in the browser, so any two can be compared.
   Nothing on this page rates or scores a statement: it shows which words were added and which were dropped. */
var FS = (function () {
  "use strict";

  /* ---------- text: sentences, words, differences ---------- */
  var NOSPLIT = /(?:^|[\s(])(?:U\.S|Mr|Ms|Mrs|Dr|St|Jr|No|vs|[A-Z])\.$/;
  function sentences(par) {
    var out = [], re = /[.!?]["')]?\s+(?=["(]?[A-Z0-9])/g, last = 0, m, end;
    while ((m = re.exec(par))) {
      end = m.index + m[0].replace(/\s+$/, "").length;
      if (NOSPLIT.test(par.slice(Math.max(0, end - 6), end))) continue;
      out.push(par.slice(last, end)); last = m.index + m[0].length;
    }
    if (last < par.length) out.push(par.slice(last));
    return out;
  }
  /* a token is a word (letters, digits, with inner - / . ' kept, so "3-1/2" and "longer-run" are one word) or one mark */
  function tokens(text) {
    var re = /[A-Za-z0-9]+(?:[-\/.'][A-Za-z0-9]+)*|[^\sA-Za-z0-9]/g, out = [], m;
    while ((m = re.exec(text))) out.push({ t: m[0], w: /[A-Za-z0-9]/.test(m[0]), sp: m.index > 0 && /\s/.test(text.charAt(m.index - 1)) });
    return out;
  }
  function prep(st) {
    if (st._s) return st._s;
    var S = [];
    st.p.forEach(function (par, pi) { sentences(par).forEach(function (sn) { var tk = tokens(sn); S.push({ text: sn, par: pi, tk: tk, words: tk.filter(function (x) { return x.w; }).map(function (x) { return x.t; }) }); }); });
    st._s = S; st._words = S.reduce(function (a, s) { return a + s.words.length; }, 0);
    return S;
  }
  function lcsLen(a, b) {
    var n = a.length, m = b.length, prev = new Uint16Array(m + 1), cur = new Uint16Array(m + 1), i, j, t;
    for (i = 1; i <= n; i++) { for (j = 1; j <= m; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : (prev[j] > cur[j - 1] ? prev[j] : cur[j - 1]); t = prev; prev = cur; cur = t; cur[0] = 0; }
    return prev[m];
  }
  function sim(a, b) {
    if (a.text === b.text) return 1;
    var n = a.words.length, m = b.words.length; if (!n || !m) return 0;
    if (2 * Math.min(n, m) / (n + m) < MATCH) return 0;
    return 2 * lcsLen(a.words, b.words) / (n + m);
  }
  var MATCH = 0.5;   // two sentences are treated as the same sentence, reworded, when at least half their words line up in order
  /* word-level difference of two token lists -> [[kind, token]] with kind "=", "-", "+" */
  function wordDiff(a, b) {
    var n = a.length, m = b.length, L = [], i, j, out = [];
    for (i = 0; i <= n; i++) L.push(new Uint16Array(m + 1));
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) L[i][j] = a[i].t === b[j].t ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    i = 0; j = 0;
    while (i < n && j < m) {
      if (a[i].t === b[j].t) { out.push(["=", b[j], a[i]]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) out.push(["-", a[i++]]);
      else out.push(["+", b[j++]]);
    }
    while (i < n) out.push(["-", a[i++]]); while (j < m) out.push(["+", b[j++]]);
    return out;
  }
  /* compare(A, B): A is the earlier statement, B the later one. -> { ops, added, dropped, wordsA, wordsB }
     ops in reading order: {k:"same"|"pair"|"add"|"del", a: sentence of A, b: sentence of B, d: word difference (pair)} */
  function compare(A, B) {
    var SA = prep(A), SB = prep(B), n = SA.length, m = SB.length, i, j, s, W = [], sc = [], ops = [], added = 0, dropped = 0;
    for (i = 0; i <= n; i++) { sc.push(new Float64Array(m + 1)); W.push(new Float64Array(m + 1)); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) {
      s = sim(SA[i], SB[j]); W[i][j] = s;
      sc[i][j] = Math.max(sc[i + 1][j], sc[i][j + 1], s >= MATCH ? sc[i + 1][j + 1] + s : 0);
    }
    i = 0; j = 0;
    while (i < n && j < m) {
      s = W[i][j];
      if (s >= MATCH && sc[i][j] === sc[i + 1][j + 1] + s) {
        if (SA[i].text === SB[j].text) ops.push({ k: "same", a: SA[i], b: SB[j] });
        else { var d = wordDiff(SA[i].tk, SB[j].tk); d.forEach(function (x) { if (x[1].w) { if (x[0] === "+") added++; else if (x[0] === "-") dropped++; } }); ops.push({ k: "pair", a: SA[i], b: SB[j], d: d }); }
        i++; j++;
      } else if (sc[i][j] === sc[i + 1][j]) { ops.push({ k: "del", a: SA[i] }); dropped += SA[i].words.length; i++; }
      else { ops.push({ k: "add", b: SB[j] }); added += SB[j].words.length; j++; }
    }
    while (i < n) { ops.push({ k: "del", a: SA[i] }); dropped += SA[i].words.length; i++; }
    while (j < m) { ops.push({ k: "add", b: SB[j] }); added += SB[j].words.length; j++; }
    return { ops: ops, added: added, dropped: dropped, wordsA: A._words, wordsB: B._words };
  }
  /* rows for the page: one row per paragraph of the later statement. A dropped sentence goes in the row where the
     rest of its own paragraph went; a paragraph dropped whole gets a row to itself. */
  function rows(cmp) {
    var ops = cmp.ops, home = {}, out = [], by = {};
    ops.forEach(function (o) { if ((o.k === "same" || o.k === "pair") && !home[o.a.par]) home[o.a.par] = []; if (o.k === "same" || o.k === "pair") home[o.a.par].push(o); });
    ops.forEach(function (o, n) {
      var key, k, near = null;
      if (o.k !== "del") key = "b" + o.b.par;
      else if (!home[o.a.par]) key = "a" + o.a.par;
      else {
        for (k = n + 1; k < ops.length && !near; k++) if (ops[k].k !== "add" && ops[k].k !== "del" && ops[k].a.par === o.a.par) near = ops[k];
        for (k = n - 1; k >= 0 && !near; k--) if (ops[k].k !== "add" && ops[k].k !== "del" && ops[k].a.par === o.a.par) near = ops[k];
        key = "b" + near.b.par;
      }
      if (!by[key]) { by[key] = { ops: [], gone: key.charAt(0) === "a" }; out.push(by[key]); }
      by[key].ops.push(o);
    });
    return out;
  }

  /* ---------- subjects: how often a few plain words appear ---------- */
  var SUBJECTS = [
    { id: "inf", name: "Inflation and prices", re: /\b(?:inflation(?:ary)?|disinflation|deflation|prices|price (?!stability))\b/gi },
    { id: "job", name: "Jobs", re: /\b(?:employment|unemployment|labor|jobs?|payrolls?|hiring|workforce)\b/gi },
    { id: "gro", name: "Growth", re: /\b(?:growth|economic activity|economic expansion|recovery|output)\b/gi },
    { id: "rsk", name: "Risks and uncertainty", re: /\b(?:risks?|uncertain|uncertainty|uncertainties)\b/gi },
    { id: "bal", name: "Balance sheet", re: /\b(?:balance sheet|securities|purchases|holdings|reinvest\w*)\b/gi }];
  function mentions(st) {
    var t = st.p.join(" "), o = {};
    SUBJECTS.forEach(function (s) { var m = t.match(s.re); o[s.id] = m ? m.length : 0; });
    return o;
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { sentences: sentences, tokens: tokens, compare: compare, rows: rows, mentions: mentions, prep: prep, SUBJECTS: SUBJECTS };
  if (typeof document === "undefined") return {};

  /* ---------- page ---------- */
  var $ = MM.$, h = MM.h, s = MM.s, S, cur, base, view = null, range = null, TL = null;

  function pct2(v) { return v.toFixed(2) + "%"; }
  function rateText(st) { if (!st.rate) return null; return st.rate[0] === st.rate[1] ? pct2(st.rate[0]) : pct2(st.rate[0]) + " to " + pct2(st.rate[1]); }
  function prevRate(i) { for (var k = i - 1; k >= 0; k--) if (S[k].rate) return S[k]; return null; }
  /* change against the statement before, in hundredths of a point; falls back to the change the statement itself states */
  function moved(i) { var st = S[i], p = prevRate(i); if (!st.rate) return null; if (p) return Math.round((st.rate[1] - p.rate[1]) * 100); return st.moved; }
  function movedText(c) { if (c == null) return ""; if (c === 0) return "No change"; return (c > 0 ? "Raised by " : "Lowered by ") + (Math.abs(c) / 100).toFixed(2) + " percentage point"; }
  function movedShort(c) { if (c == null) return ""; if (c === 0) return "no change"; return (c > 0 ? "+" : "−") + (Math.abs(c) / 100).toFixed(2); }
  function voteCount(st) { if (st.tally) return st.tally; if (st["for"].length) return [st["for"].length, st.against.length]; return null; }
  function defBase(i) { for (var k = i - 1; k >= 0; k--) if (!S[k].other) return k; return -1; }
  function label(st) { return MM.day(st.d); }
  function kind(st) { return st.other ? "Unscheduled meeting, other announcement (" + (typeof st.other === "string" ? st.other : "sets no rate") + ")" : st.unsched ? "Unscheduled meeting" : "Scheduled meeting"; }

  function span(tag, cls, toks) {
    var e = h(tag, { cls: cls }), txt = "";
    toks.forEach(function (t, i) { txt += (i && t.sp ? " " : "") + t.t; });
    e.textContent = txt; return e;
  }
  /* draw a run of [kind, token] into el; want: which side to show ("a" earlier text, "b" later text, "ab" both) */
  function run(el, d, want) {
    var i = 0, k, grp, first = true;
    while (i < d.length) {
      k = d[i][0]; grp = [];
      while (i < d.length && d[i][0] === k) { grp.push(d[i][1]); i++; }
      if ((k === "+" && want === "a") || (k === "-" && want === "b")) continue;
      if (!first && grp[0].sp) el.appendChild(document.createTextNode(" "));
      if (k === "=") el.appendChild(document.createTextNode(grp.map(function (t, j) { return (j && t.sp ? " " : "") + t.t; }).join("")));
      else el.appendChild(span(k === "+" ? "ins" : "del", k === "+" ? "fs-add" : "fs-del", grp));
      first = false;
    }
  }
  function sentenceNode(o, want) {
    var e = h("span", { cls: "fs-s" });
    if (o.k === "same") e.textContent = (want === "a" ? o.a : o.b).text;
    else if (o.k === "pair") run(e, o.d, want);
    else if (o.k === "add") e.appendChild(h("ins", { cls: "fs-add", text: o.b.text }));
    else e.appendChild(h("del", { cls: "fs-del", text: o.a.text }));
    return e;
  }
  function para(ops, want) {
    var p = h("p"), n = 0;
    ops.forEach(function (o) {
      if ((want === "a" && o.k === "add") || (want === "b" && o.k === "del")) return;
      if (n++) p.appendChild(document.createTextNode(" "));
      p.appendChild(sentenceNode(o, want));
    });
    return n ? p : null;
  }

  function drawDiff() {
    var A = S[base], B = S[cur], box = $("diff"), cmp, R;
    box.textContent = ""; box.className = "fs-diff " + (view === "two" ? "fs-two" : "fs-one");
    if (base < 0 || !A) { $("diff-sum").textContent = cur === 0 ? "This is the first statement on record here, so there is nothing earlier to compare it with." : "No earlier statement is chosen."; B.p.forEach(function (t) { box.appendChild(h("p", { text: t })); }); $("diff-head").hidden = true; return; }
    cmp = compare(A, B); R = rows(cmp);
    $("diff-head").hidden = view !== "two";
    $("dh-a").textContent = label(A) + ", the earlier statement"; $("dh-b").textContent = label(B);
    R.forEach(function (r) {
      if (view === "two") {
        var L = para(r.ops, "a"), Rt = para(r.ops, "b");
        box.appendChild(h("div", { cls: "fs-row" }, h("div", { cls: "fs-cell fs-a" + (L ? "" : " fs-none") }, L || h("p", { cls: "fs-gap", text: "Not in the earlier statement" })), h("div", { cls: "fs-cell fs-b" + (Rt ? "" : " fs-none") }, Rt || h("p", { cls: "fs-gap", text: "Dropped" }))));
      } else box.appendChild(para(r.ops, "ab"));
    });
    var share = cmp.wordsB ? 100 * cmp.added / cmp.wordsB : 0, same = !cmp.added && !cmp.dropped;
    $("diff-sum").textContent = same ? "The two statements use the same words." :
      MM.num(cmp.added, 0) + (cmp.added === 1 ? " word" : " words") + " added and " + MM.num(cmp.dropped, 0) + " dropped, going from the " + label(A) + " statement (" + MM.num(cmp.wordsA, 0) + " words) to the " + label(B) + " statement (" + MM.num(cmp.wordsB, 0) + " words). " + MM.pct(share, 0) + " of the later statement is new wording.";
    return cmp;
  }

  function drawHead() {
    var st = S[cur], c = moved(cur), v = voteCount(st), cmp, A = S[base];
    $("m-date").textContent = label(st);
    $("m-kind").textContent = kind(st) + (st.meeting ? ": " + st.meeting.replace(/ Conference Call.*$/, " (conference call)").replace(/\s*\(notation vote\)/, " (vote taken in writing)") : "");
    /* rate */
    $("g-rate").textContent = st.rate ? rateText(st) : "No exact target";
    $("g-rate").className = "sm-num" + (st.rate ? (st.rate[0] !== st.rate[1] ? " fs-range" : "") : " fs-small");
    $("g-rate-say").textContent = st.rate ? (c && prevRate(cur).rate[0] === prevRate(cur).rate[1] && st.rate[0] !== st.rate[1] ?
        (c > 0 ? "Raised" : "Lowered") + " from " + rateText(prevRate(cur)) + " to a range of " + rateText(st) + ". Measured to the top of the range, that is " + (Math.abs(c) / 100).toFixed(2) + " percentage point." :
        movedText(c) + (c ? " from " + rateText(prevRate(cur)) + "." : c === 0 ? " from the statement before." : "")) :
      (st.rate_quote ? "The statement gives the rate only roughly. The Fed’s statements name an exact target from June 1999 on." : st.other ? "This announcement came between regular meetings and did not set the rate." : "This statement names no number for the federal funds rate. The Fed’s statements name an exact target from June 1999 on.");
    $("g-rate-delta").textContent = st.rate ? (st.carried ? "The statement says the target was left unchanged and names no number. The number shown is from the statement before." :
      "In the statement’s words: “" + st.rate_text + ".”" + (st.rate[0] !== st.rate[1] ? " The Fed has set a range, not one number, since December 2008." : "")) : (st.rate_quote ? "In the statement’s words: “" + st.rate_quote + "”" : "");
    /* vote */
    $("g-vote").textContent = v ? v[0] + " to " + v[1] : "Not given";
    $("g-vote").className = "sm-num" + (v ? "" : " fs-small");
    $("g-vote-say").textContent = v ? (v[1] === 0 ? (st.other ? "Every voting member voted for it." : "Every voting member voted for the decision.") : v[1] + (v[1] === 1 ? " member" : " members") + " voted against: " + st.against.join(", ") + ".") :
      (st.other ? "This announcement lists no vote." : "The Fed’s statements list the vote from March 2002 on.");
    var vb = $("vote"); vb.textContent = "";
    $("vote-wrap").hidden = !st.vote.length;
    st.vote.forEach(function (t) {
      var p = h("p"), i = t.indexOf("Voting against");
      if (i > 0) { p.appendChild(document.createTextNode(t.slice(0, i))); p.appendChild(h("b", { text: t.slice(i) })); } else if (i === 0) p.appendChild(h("b", { text: t })); else p.textContent = t;
      vb.appendChild(p);
    });
    /* words */
    cmp = drawDiff();
    if (cmp) {
      $("g-new").textContent = MM.pct(cmp.wordsB ? 100 * cmp.added / cmp.wordsB : 0, 0);
      $("g-new-say").textContent = "of the words are new, compared with the " + label(A) + " statement: " + MM.num(cmp.added, 0) + " added, " + MM.num(cmp.dropped, 0) + " dropped.";
    } else { $("g-new").textContent = "n/a"; $("g-new-say").textContent = "There is no earlier statement to compare with."; }
    /* sources */
    var src = $("src"); src.textContent = "";
    src.appendChild(document.createTextNode("Read the originals on federalreserve.gov: "));
    src.appendChild(h("a", { href: st.url, target: "_blank", rel: "noopener", text: label(st) + " statement" }));
    if (A) { src.appendChild(document.createTextNode(" and ")); src.appendChild(h("a", { href: A.url, target: "_blank", rel: "noopener", text: label(A) + " statement" })); }
    src.appendChild(document.createTextNode("."));
    $("prev").disabled = cur <= 0; $("next").disabled = cur >= S.length - 1;
    $("vs-none").hidden = $("vs-none").disabled = cur !== 0;      // only the first statement has nothing before it
    $("pick").value = String(cur); $("pick-vs").value = String(base);
    $("vs-note").textContent = base >= 0 && base !== defBase(cur) ? "You chose the statement to compare with. " : (base >= 0 && base !== cur - 1 ? "The statement just before this one was an announcement of another kind, so the comparison skips it. " : "");
    if (TL) TL.mark();
    try { history.replaceState(null, "", "#d=" + st.d + (base >= 0 && base !== defBase(cur) ? "&vs=" + S[base].d : "")); } catch (e) { /* file:// */ }
  }
  function open(k) { go(k); $("latest").scrollIntoView({ behavior: window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }
  function go(i, b) { cur = Math.max(0, Math.min(S.length - 1, i)); base = b == null ? defBase(cur) : b; drawHead(); }

  function fillPick(sel, withNone) {
    sel.textContent = ""; var grp = null, y = null;
    for (var i = S.length - 1; i >= 0; i--) {
      if (S[i].d.slice(0, 4) !== y) { y = S[i].d.slice(0, 4); grp = h("optgroup", { label: y }); sel.appendChild(grp); }
      grp.appendChild(h("option", { value: String(i), text: MM.day(S[i].d) + (S[i].rate ? " · " + rateText(S[i]) : "") + (S[i].other ? " · other announcement" : S[i].unsched ? " · unscheduled" : "") }));
    }
    if (withNone) sel.appendChild(h("option", { value: "-1", id: "vs-none", text: "Nothing earlier: this is the first statement" }));
  }
  function setView(v) { view = v; Array.prototype.forEach.call($("view").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === v ? "true" : "false"); }); }

  /* ---------- through time ---------- */
  function timeline() {
    var idx = [], M = [], i, c;
    for (i = 0; i < S.length; i++) if (!S[i].other) idx.push(i);
    idx.forEach(function (k) {
      var b = defBase(k), cm = b >= 0 ? compare(S[b], S[k]) : null; prep(S[k]);
      M.push({ k: k, st: S[k], share: cm ? 100 * cm.added / cm.wordsB : null, added: cm ? cm.added : null, dropped: cm ? cm.dropped : null, words: S[k]._words, against: voteCount(S[k]) ? voteCount(S[k])[1] : null, men: mentions(S[k]) });
    });
    var box = $("tl"), hover = -1;
    function shown() { var y0 = range === "all" ? "0" : String(+S[S.length - 1].d.slice(0, 4) - (+range) + 1); return M.filter(function (m) { return m.st.d.slice(0, 4) >= y0; }); }
    function readout(m) {
      var r = $("tl-read"), c = moved(m.k), v = voteCount(m.st), b; r.textContent = "";
      r.appendChild(h("b", { text: label(m.st) + (m.st.unsched ? " (unscheduled)" : "") + ". " }));
      r.appendChild(document.createTextNode((m.st.rate ? "Target " + rateText(m.st) + (c != null ? ", " + movedText(c).toLowerCase() : "") + ". " : "No exact target named. ") +
        (m.share != null ? MM.pct(m.share, 0) + " of its words were new. " : "") + MM.num(m.words, 0) + " words. " + (v ? (v[1] ? v[1] + (v[1] === 1 ? " vote" : " votes") + " against. " : "No votes against. ") : "")));
      b = h("button", { type: "button", cls: "btn fs-open", text: "Show its changes ↑" }); b.addEventListener("click", function () { open(m.k); });
      r.appendChild(b);
    }
    function draw() {
      var D = shown(), n = D.length, w = Math.max(300, box.clientWidth), small = w < 560, mL = 40, mR = small ? 6 : 14, pw = w - mL - mR, cw = pw / n, bw = Math.max(1, Math.min(14, cw - (cw > 4 ? 1.5 : cw > 2 ? 0.6 : 0)));
      var P = [{ id: "rate", t: "Target for the federal funds rate", ht: small ? 110 : 140, lane: 16 }, { id: "share", t: small ? "Share of words that were new" : "Share of each statement’s words that were new", ht: 74 }, { id: "words", t: "Length of the statement, in words", ht: 64 }, { id: "against", t: "Votes against the decision", ht: 40 }];
      var y = 0, gap = 34; P.forEach(function (p) { p.y = y + 20 + (p.lane || 0); y = p.y + p.ht + gap - 20; });
      var my = y + 4, strip = 12, mgap = 22, ht = my + 18 + SUBJECTS.length * (strip + mgap) + 22;
      box.textContent = "";
      var svg = s("svg", { viewBox: "0 0 " + w + " " + ht, width: w, height: ht, role: "img", "aria-label": "Five charts sharing one time line, one column per statement: the rate target, the share of new words, the length, the votes against, and how often five subjects are mentioned. The table below has every number." });
      box.appendChild(svg);
      function X(i) { return mL + cw * (i + 0.5); }
      function txt(x, yy, str, cls, anchor) { var t = s("text", { x: x, y: yy, "class": cls || "", "text-anchor": anchor || "start" }); t.textContent = str; svg.appendChild(t); return t; }
      function axis(p, max, fmt, T) { T.forEach(function (v) { var yy = p.y + p.ht * (1 - v / max); svg.appendChild(s("line", { x1: mL, x2: mL + pw, y1: yy, y2: yy, "class": v === 0 ? "zero" : "grid" })); txt(mL - 6, yy + 4, fmt(v), "", "end"); }); }
      P.forEach(function (p) { txt(mL, p.y - 8 - (p.lane || 0), p.t, "fs-pt"); });
      /* rate: a band from the low to the high end of the range, a line along the top */
      var p = P[0], rmax = Math.max.apply(null, D.map(function (m) { return m.st.rate ? m.st.rate[1] : 0; })); rmax = Math.max(2, Math.ceil(rmax));
      axis(p, rmax, function (v) { return v + "%"; }, MM.ticks(0, rmax, 4).filter(function (v) { return v <= rmax; }));
      var line = "", band = "", run = false, lastT = -99, up = false;
      D.forEach(function (m, i) {
        /* unscheduled meetings: a small triangle in its own lane above the rate; neighbours step up so they stay apart */
        if (m.st.unsched) { up = X(i) - lastT < 9 ? !up : false; lastT = X(i); svg.appendChild(s("path", { d: "M" + (X(i) - 3.5).toFixed(1) + " " + (p.y - (up ? 16 : 8)) + "h7l-3.5 6z", "class": "fs-un" })); }
        if (!m.st.rate) { run = false; return; }
        var x0 = mL + cw * i, x1 = x0 + cw, yh = p.y + p.ht * (1 - m.st.rate[1] / rmax), yl = p.y + p.ht * (1 - m.st.rate[0] / rmax);
        line += (run ? "L" : "M") + x0.toFixed(1) + " " + yh.toFixed(1) + "L" + x1.toFixed(1) + " " + yh.toFixed(1); run = true;
        if (m.st.rate[0] !== m.st.rate[1]) band += "M" + x0.toFixed(1) + " " + yh.toFixed(1) + "H" + x1.toFixed(1) + "V" + yl.toFixed(1) + "H" + x0.toFixed(1) + "Z";
      });
      svg.appendChild(s("path", { d: band, "class": "fs-band" })); svg.appendChild(s("path", { d: line, "class": "ln", style: "stroke:var(--c-small)" }));
      /* bars */
      function bars(p, get, max, cls, T, fmt) {
        axis(p, max, fmt, T);
        D.forEach(function (m, i) { var v = get(m); if (v == null || v <= 0) return; var bh = Math.max(1.5, p.ht * v / max); svg.appendChild(s("rect", { x: (X(i) - bw / 2).toFixed(1), y: (p.y + p.ht - bh).toFixed(1), width: bw.toFixed(1), height: bh.toFixed(1), "class": cls })); });
      }
      bars(P[1], function (m) { return m.share; }, 100, "fs-b1", [0, 50, 100], function (v) { return v + "%"; });
      var wmax = Math.ceil(Math.max.apply(null, D.map(function (m) { return m.words; })) / 200) * 200;
      bars(P[2], function (m) { return m.words; }, wmax, "fs-b2", [0, wmax / 2, wmax], function (v) { return MM.num(v, 0); });
      var amax = Math.max(2, Math.max.apply(null, D.map(function (m) { return m.against || 0; })));
      bars(P[3], function (m) { return m.against; }, amax, "fs-b3", [0, amax], function (v) { return String(v); });
      var firstVote = -1; D.some(function (m, i) { if (m.against != null) { firstVote = i; return true; } return false; });
      if (firstVote > 0) { svg.appendChild(s("rect", { x: mL, y: P[3].y, width: (cw * firstVote).toFixed(1), height: P[3].ht, "class": "fs-na" })); if (cw * firstVote > 150) txt(mL + 6, P[3].y + P[3].ht / 2 + 4, "Vote not listed before March 2002", "fs-nat"); }
      /* subjects: one strip each, darker = more mentions in that statement */
      txt(mL, my + 4, small ? "Mentions of each subject (darker = more)" : "How often each subject is mentioned (darker = more often)", "fs-pt");
      SUBJECTS.forEach(function (sb, r) {
        var yy = my + 18 + r * (strip + mgap) + 14, mx = Math.max.apply(null, D.map(function (m) { return m.men[sb.id]; })) || 1;
        txt(mL, yy - 5, sb.name + ", up to " + mx + (small ? " a statement" : " in one statement"), "fs-sl");
        svg.appendChild(s("rect", { x: mL, y: yy, width: pw, height: strip, "class": "fs-track" }));
        D.forEach(function (m, i) { var v = m.men[sb.id]; if (!v) return; svg.appendChild(s("rect", { x: (mL + cw * i).toFixed(1), y: yy, width: (cw + 0.3).toFixed(1), height: strip, "class": "fs-heat", "fill-opacity": (0.12 + 0.88 * v / mx).toFixed(2) })); });
      });
      /* years */
      var lastX = -99, yb = ht - 6;
      D.forEach(function (m, i) { if (i && m.st.d.slice(0, 4) === D[i - 1].st.d.slice(0, 4)) return; var x = mL + cw * i; if (x - lastX < (small ? 38 : 44)) return; lastX = x; svg.appendChild(s("line", { x1: x, x2: x, y1: P[0].y, y2: yb - 14, "class": "fs-yr" })); txt(x + 3, yb, m.st.d.slice(0, 4)); });
      /* pointer */
      var cross = s("rect", { y: P[0].y, height: yb - 14 - P[0].y, width: Math.max(2, cw).toFixed(1), "class": "fs-cross", visibility: "hidden" }), sel = s("rect", { y: P[0].y - 2, height: yb - 12 - P[0].y, width: Math.max(2, cw).toFixed(1), "class": "fs-sel", visibility: "hidden" });
      svg.appendChild(sel); svg.appendChild(cross);
      var hit = s("rect", { x: mL, y: 0, width: pw, height: ht - 20, fill: "transparent", tabindex: 0, "class": "fs-hit", "aria-label": "Move across the charts with the left and right arrow keys; press Enter to show that statement’s changes." }); svg.appendChild(hit);
      function at(i, e) {
        i = Math.max(0, Math.min(n - 1, i)); hover = i; var m = D[i], r = svg.getBoundingClientRect(), c = moved(m.k);
        cross.setAttribute("x", (mL + cw * i).toFixed(1)); cross.setAttribute("visibility", "visible"); readout(m);
        var rowsT = [["var(--c-small)", "Target", m.st.rate ? rateText(m.st) + (c ? " (" + movedShort(c) + ")" : "") : "no exact target"], ["var(--c-pens)", "New words", m.share != null ? MM.pct(m.share, 0) : "n/a"], ["var(--c-rest)", "Length", MM.num(m.words, 0) + " words"], ["var(--c-hedge)", "Votes against", m.against != null ? String(m.against) : "not listed"]];
        SUBJECTS.forEach(function (sb) { rowsT.push(["var(--c-foreign)", sb.name, String(m.men[sb.id])]); });
        if (e && e.pointerType === "touch") { MM.hideTip(); return; }      // on a phone the readout under the charts carries the numbers
        MM.showTip(MM.tipRows(label(m.st) + (m.st.unsched ? " · unscheduled" : ""), rowsT), e ? e.clientX : r.left + (mL + cw * i) * r.width / w, e ? e.clientY : r.top + 60);
      }
      function iAt(e) { var r = svg.getBoundingClientRect(); return Math.floor(((e.clientX - r.left) * w / r.width - mL) / cw); }
      hit.addEventListener("pointermove", function (e) { at(iAt(e), e); });
      hit.addEventListener("pointerleave", function () { cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
      /* a mouse click opens the statement above; a tap on a phone only reads it out, and the button below opens it */
      hit.addEventListener("click", function (e) { var i = Math.max(0, Math.min(n - 1, iAt(e))); at(i, e); MM.hideTip(); if (e.pointerType === "touch" || e.pointerType === "pen") return; open(D[i].k); });
      hit.addEventListener("keydown", function (e) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); at((hover < 0 ? n - 1 : hover) + (e.key === "ArrowLeft" ? -1 : 1)); }
        else if (e.key === "Enter" && hover >= 0) open(D[hover].k);
      });
      hit.addEventListener("blur", function () { cross.setAttribute("visibility", "hidden"); MM.hideTip(); });
      TL.mark = function () { var i = -1; D.forEach(function (m, j) { if (m.k === cur) i = j; }); if (i < 0) { sel.setAttribute("visibility", "hidden"); return; } sel.setAttribute("x", (mL + cw * i).toFixed(1)); sel.setAttribute("visibility", "visible"); };
      TL.mark();
    }
    TL = { mark: function () {}, draw: draw };
    function setRange(r) { range = r; Array.prototype.forEach.call($("tl-range").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-r") === r ? "true" : "false"); }); draw(); var L = M[M.length - 1]; readout(L); }
    Array.prototype.forEach.call($("tl-range").children, function (b) { b.addEventListener("click", function () { setRange(b.getAttribute("data-r")); }); });
    setRange(box.clientWidth < 560 ? "10" : "all");
    if (window.ResizeObserver) { var lw = box.clientWidth; new ResizeObserver(function () { if (Math.abs(box.clientWidth - lw) > 2) { lw = box.clientWidth; draw(); } }).observe(box); }

    /* what the charts say, in plain numbers */
    var withShare = M.filter(function (m) { return m.share != null && m.st.d >= "2000"; }), big = withShare.slice().sort(function (a, b) { return b.share - a.share; }), longest = M.slice().sort(function (a, b) { return b.words - a.words; })[0];
    var ten = withShare.slice(-80), same = ten.filter(function (m) { return m.share < 10; }).length, votes = S.filter(function (x) { return voteCount(x); }).map(function (x) { return { st: x, against: voteCount(x)[1] }; }), dis = votes.filter(function (m) { return m.against > 0; }).length, most = votes.slice().sort(function (a, b) { return b.against - a.against; })[0];
    $("tl-say").textContent = "Most statements repeat most of the one before. In " + same + " of the last " + ten.length + " statements, fewer than 10% of the words were new. In " + big.filter(function (m) { return m.share > 50; }).length + " of the " + withShare.length + " statements since 2000, more than half of the words were new. The longest statement was " + label(longest.st) + ", at " + MM.num(longest.words, 0) + " words; the latest has " + MM.num(M[M.length - 1].words, 0) + ". " +
      "Of the " + votes.length + " statements that list a vote, " + dis + " record at least one vote against; the most in one statement was " + most.against + ".";
    /* table */
    var tb = $("all-tbl"); tb.textContent = "";
    for (i = S.length - 1; i >= 0; i--) (function (k) {
      var st = S[k], m = null, v = voteCount(st), b; M.forEach(function (x) { if (x.k === k) m = x; }); c = moved(k);
      b = h("button", { type: "button", cls: "fs-link", text: MM.day(st.d) }); b.addEventListener("click", function () { open(k); });
      tb.appendChild(h("tr", null, h("td", null, b), h("td", { text: st.other ? "Unscheduled, other" : st.unsched ? "Unscheduled" : "Scheduled" }), h("td", { cls: "n", text: st.rate ? rateText(st) : "" }), h("td", { cls: "n", text: st.rate && c != null ? movedShort(c) : "" }),
        h("td", { cls: "n", text: v ? v[0] + " to " + v[1] : "" }), h("td", { cls: "n", text: m && m.share != null ? MM.pct(m.share, 0) : "" }), h("td", { cls: "n", text: MM.num(prep(st) && st._words, 0) }), h("td", null, h("a", { href: st.url, target: "_blank", rel: "noopener", text: "Original" }))));
    })(i);
  }

  function start(D) {
    S = D.statements;
    var L = S[S.length - 1], st = $("stamp"), yrs = {}; S.forEach(function (x) { yrs[x.d.slice(0, 4)] = 1; });
    st.textContent = "";
    [["Latest statement: ", MM.day(L.d)], [S.length + " statements since ", MM.day(S[0].d).replace(/^.*, /, "")], ["Source: ", "federalreserve.gov"]].forEach(function (p) { st.appendChild(h("li", null, p[0], h("b", { text: p[1] }))); });
    $("n-all").textContent = String(S.length); $("n-other").textContent = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"][S.filter(function (x) { return x.other; }).length] || String(S.filter(function (x) { return x.other; }).length); $("first-day").textContent = MM.day(S[0].d);
    fillPick($("pick")); fillPick($("pick-vs"), true);
    $("pick").addEventListener("change", function () { go(+this.value); });
    $("pick-vs").addEventListener("change", function () { var b = +this.value; if (b === cur || (b < 0 && cur !== 0)) { this.value = String(base); return; } if (b > cur) { var t = cur; cur = b; b = t; } go(cur, b); });
    $("prev").addEventListener("click", function () { go(cur - 1); }); $("next").addEventListener("click", function () { go(cur + 1); });
    $("latest-btn").addEventListener("click", function () { go(S.length - 1); });
    Array.prototype.forEach.call($("view").children, function (b) { b.addEventListener("click", function () { setView(b.getAttribute("data-v")); drawDiff(); }); });
    setView(window.innerWidth >= 900 ? "two" : "one");
    var m = /d=(\d{4}-\d\d-\d\d)(?:&vs=(\d{4}-\d\d-\d\d))?/.exec(location.hash), i0 = S.length - 1, b0 = null;
    if (m) S.forEach(function (x, i) { if (x.d === m[1]) i0 = i; });
    if (m && m[2]) S.forEach(function (x, i) { if (x.d === m[2] && i < i0) b0 = i; });
    go(i0, b0);
    setTimeout(function () { timeline(); }, 30);   // about 240 comparisons; after the first paint so the page shows at once
  }
  MM.load("../data/fed-statement.json", [start]);
  return {};
})();
