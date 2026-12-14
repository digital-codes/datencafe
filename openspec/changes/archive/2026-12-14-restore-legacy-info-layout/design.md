# Design

## Context

The shell was migrated from Ionic to Vuestic (split-01/06, see `app-shell` spec).
Side-by-side comparison on 2026-12-14 (deployed old version at
https://daten.cafe v0.7 rendered in headless Chromium vs the current Vite build):

- Old shell: hamburger menu drawer, closed by default, on every viewport
  (`ion-menu`); title bar right group = moon → **globe icon** → compact
  language select (`de ▾`, no input chrome) → login/user icon.
- New shell: `MainMenu.vue` renders a persistent 220px sidebar from
  `min-width 577px` up (`flex: 0 0 220px`), only the mobile breakpoint gets the
  drawer treatment. Title bar right group lost the globe icon.
- Old front page (`ion-card`): centered column — heading, grey image area with
  centered image (`ion-img { height: 150px }`), attribution under the image,
  centered date/link, justified body text clipped at 100px with hover/active
  expansion (verified in the deployed old CSS:
  `ion-card-content { max-height: 100px } ... :hover/:active { max-height: unset }`).
- New front page: `va-card-title` is a flex row, so heading/image/date/link
  end up side by side; `#container { text-align: center }` is still present but
  the title internals break out of it; `.image img { width: 100% }` stretches
  images edge-to-edge instead of the old centered image.
- Broken images: `info-md.json` stores percent-encoded URL segments
  (`Data%2C...jpg`, `GDPR%2C...jpg`). Vuestic preview/sirv serves the SPA HTML
  fallback for those paths (measured: `Content-Type: text/html`, images report
  `naturalWidth: 0` in Chromium); Apache decodes them correctly, so the defect
  is environment- and pipeline-fragile.
- Known pitfall (established during the select-input fixes, dataset-cards
  commit `f13a444`): scoped CSS rules targeting classes that land on Vuestic
  component *roots* never apply because the config-transport wrapper drops the
  component's `data-v-*` scope attribute. Any new `.dc-card`/`.lang-*` rules
  that must style a Vuestic root need unscoped style blocks.

## Goals / Non-Goals

**Goals:**
- Menu drawer closed by default on all viewports (overlay + backdrop), parity
  with the old hamburger UX.
- Front page reads like the legacy one: one card per info item, centered
  column, grey image block with centered image + attribution, centered
  date/link, clipped body text with hover/active expansion (parity, not a
  "fix").
- Info images load on dev server AND in the deployed environment.
- Globe icon in front of the compact language selector in `TitleBar2`.

**Non-Goals:**
- Changing info content (texts, links, image selection) or locales.
- Touching the workspace/print/agent panes, story pages, or the open-data page.
- Full text always visible on the cards (owner decision 2026-12-14, replacing
  the earlier legacy-parity plan of keeping the hover-expand clip).
- Replacing `fa-globe` with a Material design language icon; FA is already the
  shell's icon system.

## Decisions

1. **One drawer CSS for all viewports.** `MainMenu.vue` drops the
   `width: 220px / flex: 0 0 220px` desktop column and keeps only the existing
   mobile pattern (fixed, `translateX(-100%)`, `.open → translateX(0)`,
   backdrop) for every width. The hamburger already reflects state
   (bars/xmark) and route changes already close the drawer
   (`@update:open` emit in `MainMenu.vue`). No store changes needed.
   *Alternative considered*: keep the sidebar on desktop but collapsible —
   rejected: the old app never reserved the column, and the sidebar costs
   220px of flow width on the busy workspace page.
2. **Front page styling stays in `InfoPage.vue` internals.** Move the layout
   rules so the card title area is a block (`text-align: center`,
   `_self: stretch` break-out of the flex row), the image stays natural-width
   and centered (`width: auto; height: auto; max-height... ` capped like the
   old `ion-img { height: 150px }` — evaluate `height: 150px; width: auto`
   vs `object-fit: contain`; keep old exact look: natural aspect, 150px cap),
   attribution straight under the image, subtitle centered. Card surfaces:
   `va-card` already gives the surface; keep `.dc-card` max-width 996px
   centered. Because `va-card`/`va-card-title`/`va-card-content` are Vuestic
   roots, the rules that dress them go into an *unscoped* style block (same
   pattern as `.lang-select`).
3. **Raw filenames for info images.** The compiled
   `src/assets/info/info-md.json` keeps `image` URLs with the characters as on
   disk (`GDPR,_rappresentazione_grafica.jpg`). Check `mdCompiler.py` for the
   encoding step that produced `%2C/%28/%40` segments and drop it; regenerate
   the JSON. Both dev server and Apache serve raw-comma URLs fine; sirv/preview
   then matches too. No file renames needed (files already exist with raw
   names in `public/img/info/`).
4. **Globe icon: registered FA icon, inline in the action group.**
   `<font-awesome-icon :icon="['fas', 'globe']" />` (already registered,
   `faLanguage` also registered as an alternative if the owner prefers the
   translate glyph) placed directly before the `va-select` in `TitleBar2`
   action group. No localization text required.

## Risks / Trade-offs

- Drawer-on-desktop changes the workspace page's usable width gain — layout
  flows recalculate; the `Signals.RESIZE` bus message already fires on
  route changes and the canvas is width-elastic.
- Card content styling via unscoped CSS can leak; scope selectors under
  `.dc-card` / `#container` class prefixes to bound the blast radius
  (InfoPage is the only user of those names).
- Removing `%2C…` encodings must not touch *story* assets if their images are
  also encoded — only `src/assets/info/info-md.json` (and the compiler's
  encoding step) are in scope per the proposal; a quick grep for other
  percent-encoded asset URLs guides whether a wider sweep is needed (record
  result in the tasks).
- Old-visual parity for the clipped text stays as-is; if the owner wants
  always-expanded text later, that is a one-line follow-up in the same spec
  (explicitly out of scope here).
