# Study kit: "What <person> kept coming back to"

One study = one writer's public letters/memos/essays, counted for recurring ideas, with machine-checked quotations,
built into one page: research/<slug>.html. Finished examples: research/marks-memos.html (source in research-src/marks-themes)
and the kit example in _kit/example/ (study.json + themes.json: copy these as your starting point).

## Folders (touch only your own)
- Corpus, never published, outside the repo: ~/marketmoods-studies/<slug>/  with raw/ (downloads), corpus/<ID>.txt, meta.json
- Study config, in the repo: research-src/studies/<slug>/study.json and themes.json (data.json is generated)
- Output: research/<slug>.html (generated)
Do not edit _kit/, other studies, or any other repo file. No git commands. Do not start or stop servers or kill processes.
A preview server already serves the repo at http://127.0.0.1:8937/ .

## Sources: what is allowed
- Only writing by the person, published by them, their firm, a regulator, or a publisher's free public page.
- archive.org copies of pages the author/firm once published are fine; say so in the method notes.
- Not allowed: leaked client-only letters, anything behind a login or paywall, scraped books, third-party "collected quotes" pages.
- Third-party transcripts of public speeches/interviews are acceptable only where no first-party text exists; mark them in method notes.
- Fetch politely: curl with a normal browser User-Agent, about 0.6 s between requests. For discovery use the firecrawl-local MCP tools
  (mcp__firecrawl-local__firecrawl_search / firecrawl_scrape; load with ToolSearch if needed). Never put any personal or project details in requests.
- Minimum to build a page: 12 documents and 40,000 words by the person. If you cannot reach that from allowed sources, STOP and report; do not build a thin page.

## Corpus format
meta.json = list of {"id","date":"YYYY-MM-DD","year":int,"title","words":int,"src":"public URL of the document or its index page"}.
id = one capital letter + YYYYMMDD (add a lowercase letter if two share a date). Use the date the document is dated/published
(for an annual letter with no day, use the signing date if printed, else YYYY-12-31 of the year it covers; be consistent and say which).
corpus/<ID>.txt = plain text, whitespace collapsed, curly quotes/dashes normalised. Strip page footers, watermarks, legal disclosures,
financial tables and sections written by other people as far as practical. PDF text: ~/marketmoods-marks/.venv/bin/python has pymupdf
(see ~/marketmoods-marks/totext2.py for a working extractor that drops rotated watermark text). For scanned image-only PDFs, tesseract is at /opt/homebrew/bin/tesseract
(render pages to PNG with pymupdf at 300 dpi, then OCR). Read a sample of the OCR output; if it is too rough to quote from, skip those
documents. Say in the method notes which documents were read by OCR, and take quotations from clean text only.

## Themes (themes.json)
- 25 to 40 ideas in 6 to 8 families. One family must be about the person (who they cite, family, humour, mistakes, teachers); give it id "person".
- Family colours, one each: --c-ride --c-right --c-cut --c-stk --c-size --c-old --c-feel --c-world
- Each idea: id (letters only), family, label (short, plain), rx (case-insensitive regex), say (one or two plain sentences, our description), quotes.
- Tune each rx with find.py so it catches the idea and little else. A regex that matches nearly every document tells the reader nothing.
- 2 to 5 quotations per idea: the person's own sentences only (never a line where they are quoting someone else), under 300 characters,
  copied from find.py output, free of extraction junk. Format {"letter": "<ID>", "text": "..."}. analyze.py fails on any that is not an exact match.

## study.json
Copy _kit/example/study.json and replace every field. Text supports {N} {NT} {first} {last} {span} {wordsk} {n:themeid} {q:themeid:k}.
"cite": "title_year" | "year" | "title". "min": hits needed for a document to count (2 for long documents, 1 for short ones).
"eras": 4 to 7 periods covering every document year. "years": set to null if one document a year makes the chart pointless.
"people.family" must be "person". "hub" holds the Research-page card text. Title: "What <Name> kept coming back to".

## Writing rules for every word that reaches the page
- Plain language, short sentences. No hype, no em dashes, no investment advice, nothing implying the person endorses this site.
- Say only what the corpus supports. Any fact (dates, counts, firm history) must be checkable in the corpus or analyze.py output; if unsure, leave it out.
- Describe the source honestly (letters vs speeches vs essays) and name what was left out.
- The pronoun in fixed page text is "he"; all subjects here are men.

## Run
cd ~/mm-buffett
python3 -I research-src/studies/_kit/find.py ~/marketmoods-studies/<slug> patterns.txt 3      # exact sentences for quotes
python3 -I research-src/studies/_kit/analyze.py research-src/studies/<slug>                    # counts + quote check
python3 -I research-src/studies/_kit/build.py research-src/studies/<slug>                      # draft page (never pass --live)
export PW=/Users/humbleservicesinc./.hermes/hermes-agent/node_modules/playwright CHROME=/Users/humbleservicesinc./Library/Caches/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-mac-arm64/chrome-headless-shell
mkdir -p ~/marketmoods-studies/<slug>/shots && node research-src/studies/_kit/shoot.cjs <slug> ~/marketmoods-studies/<slug>/shots   # must print PASS
Then open three or four of the screenshots with the Read tool and fix anything that looks wrong.

## Report back (short)
Sources with URLs and document counts; what was excluded and why; total documents and words; the ten most frequent ideas with counts;
any doubts (attribution, extraction quality, thin periods, regexes you think are loose); whether shoot.cjs printed PASS.
