# Proposal

## Why

The Vuestic migration (split-01) changed the shell layout and front page in ways that visibly regress against the version still running at https://daten.cafe (old v0.7, Ionic). Rendered side-by-side (old desktop + mobile screenshots vs new build on 2026-12-14), the new version shows: the main menu permanently open as a 220px sidebar on desktop, the info front page collapsed into broken rows (heading, image, date and link squeezed into one horizontal card-title row), two of six info images fail to load (comma-encoded asset paths), and the language selector lost its globe icon (old: moon + globe + "de ▾" + user icon). These are the most visible layout defects reported by the owner.

## What Changes

- **Main menu is closed by default on ALL viewports** — the always-visible 220px sidebar (>=576px) is replaced by the overlay drawer that the mobile viewport already uses: hamburger toggles, drawer slides in over the page with a backdrop, selection closes it (parity with the old Ionic menu).
- **Info front page card layout restored** — each info item renders as one card with: centered heading, image block (grey placeholder area, image centered at natural width capped at 150px height, attribution caption below the image), centered date and link line underneath, then the justified body text fully visible (owner decision 2026-12-14: no clip/expand, unlike the legacy hover-expand).
- **Info images load reliably** — the two info images whose URLs contain percent-encoded commas/at-signs (`Data%2C_...jpg`, `GDPR%2C_...jpg`) are referenced with their raw on-disk filenames; the md-compiler pipeline stops re-encoding image URL segments so compiled JSONs match disk assets everywhere (verified broken: vite preview/sirv serves HTML instead of the image for `%2C` paths — production Apache decodes, but the reference point is fragile either way).
- **Language selector gets its globe icon** — a globe icon (Material "world"-style, implemented as the registered FA `fa-globe` or `fa-language`) sits between the dark-mode toggle and the compact language select, matching the old title bar order: moon → globe → de ▾ → user.

Out of scope: any behavior change of the info content itself (text, links, image choice), the workspace/prinf layout, agent pane, the already-shipped chip/trace and select-input fixes.

## Capabilities

### New Capabilities
- `info-page`: presentation of the info/front page — card structure, image blocks with attribution, date/link lines, and the text clip/expand behavior for the rendered info items.

### Modified Capabilities
- `app-shell`: adds shell-level requirements for the main menu drawer (closed by default, overlay + backdrop on all viewports) and the title bar action group composition (globe affordance in front of the language selector).

## Impact

- `src/App.vue` + `src/components/MainMenu.vue` — menu default state/CSS (`position: fixed` drawer at all widths instead of persistent sidebar column).
- `src/views/InfoPage.vue` — card layout CSS (block-level card title area, centered content, image sizing), image path handling.
- `src/assets/info/info-md.json` (+ how `mdCompiler.py` writes `image` fields) — raw filenames instead of percent-encoded segments.
- `src/components/TitleBar2.vue` — globe icon in the action group; escalates the known scoping pitfall: classes styled on Vuestic component roots need unscoped CSS (already documented for `.lang-select`).
- No API, build-tooling or locale-file changes; i18n keys unchanged (icon is non-textual).
