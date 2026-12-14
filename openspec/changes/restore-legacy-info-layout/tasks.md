# Tasks

## 1. Menu drawer on all viewports

- [x] 1.1 `src/components/MainMenu.vue`: remove the persistent desktop sidebar (`width/flex` column) and apply the fixed overlay drawer pattern (fixed position, `translateX(-100%)` closed, `.open → translateX(0)`) to all viewports; keep the backdrop logic (visible only while open) outside the mobile media query.
- [x] 1.2 Verified on desktop and mobile widths (headless Chromium): no navigation column on load (drawer at `translateX(-220px)`), hamburger opens the drawer (`x: 0`) with backdrop, selecting a menu item navigates and auto-closes the drawer; z-index stays at the documented `60`. Note: the open drawer overlays the title-bar hamburger — closing happens via backdrop or a menu item (as specified).
- [x] 1.3 Typecheck + full test suite green (231 passed).

## 2. Info front page cards

- [x] 2.1 `src/views/InfoPage.vue`: card title area stacked vertically (display block via `.dc-card .va-card-title.va-card__title` — triple specificity to beat the scoped `.va-card__title[data-v]` flex rule), heading rendered as a real h3 (24px, no uppercase micro-caps); `#container` centered column kept; body text fully visible (owner decision — the hover-expand clip is REMOVED, replacing the earlier legacy-parity plan).
- [x] 2.2 Image block: grey placeholder area, image centered at natural width (`max-width: 100%`, `max-height: 150px` cap like legacy `ion-img`), attribution directly under the image; `width:100%`/`object-fit:cover` stretching removed.
- [x] 2.3 Vuestic-root classes dressed from an UNSCOPED style block scoped by `.dc-card` prefixes (config-transport scope-attribute pitfall) — this was the root cause of "no cards": the scoped `.dc-card` surface rules never applied. The unscoped rules also fix the identical card markup on Data/Stories pages (verified `/open` renders a proper card). No dark-mode gaps (attribution colors get a `body.dark` override).
- [x] 2.4 Visual check vs `tmp/old-*.png` on desktop 1400px + mobile 390px: cards with grey surface + vertical margins (`margin: 1.25rem auto`), ordering heading → image+attribution → date/link → full text, centered layout in both widths.

## 3. Info image paths

- [x] 3.1 `info-md.json`, `infoItems.json`, `de-meta.json`, `en-meta.json`: `image` URL segments decoded to raw on-disk filenames (no re-encoder found in `mdCompiler.py` — the encoding came from the source dataset itself; compiler path left untouched).
- [x] 3.2 Sweep result: only `src/assets/stories/corsdemo.json` still carries percent-encoded URLs — recorded as a finding (stories asset upgrade happens separately); no info-scope encodings remain.
- [x] 3.3 All six info images load (`naturalWidth > 0` in headless Chromium) including `Data,_Information,...jpg` and `GDPR,_rappresentazione_grafica.jpg` (previously `text/html` fallback on vite preview/sirv).

## 4. Language selector globe icon

- [x] 4.1 `TitleBar2.vue`: registered `fa-globe` between theme toggle and language select (order moon → globe → de ▾ → user), colored with `--dc-text-soft` so it stays legible in light and dark.
- [x] 4.2 Not needed — owner accepted the globe glyph (the registered `fa-language` remains a one-line swap).
- [x] 4.3 Compact select unchanged (`4rem`, unscoped rules) with the globe icon beside it.

## 5. Verification and docs

- [x] 5.1 `npm run typecheck && npm test` green (231 tests); production build emits (no new warnings).
- [x] 5.2 Side-by-side comparison of built frontend vs `tmp/old-*.png` (desktop + mobile): menu drawer, card layout, image loading, globe icon all match the legacy version; screenshots in `/tmp/opencode/v2-*.png`.
- [x] 5.3 Docs: `docs/` has no sidebar/info-page layout references (grep); the Vuestic-root scoping pitfall is documented inline in the affected style blocks (InfoPage/TitleBar2) as the established convention.
