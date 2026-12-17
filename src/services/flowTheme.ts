// Dark-mode palette for the dataPipes flow canvas (owner decision
// 2026-12-17: no white large panes in dark mode). The canvas library draws
// its own colours from per-instance defaults (datapipes@0.2.2 dist:
// textColor "black", bgColor "white", borderColor "red", selectColor
// "yellow", created with defineProperty, writable + configurable). Themed
// here through those runtime fields behind a shape guard — if a future
// dataPipes version changes or hides them, theming degrades to the current
// light look instead of failing (a proper setTheme() API upstream is the
// registered follow-up). Node cards keep their kind colours and icons; only
// label/edge text and the selection highlight flip with the theme.

export interface FlowPalette {
  textColor: string;
  selectColor: string;
}

// --dc-text fallback: theme.css body.dark value (token read where available)
const DARK_TEXT_FALLBACK = "#f4f5f8";

interface FlowThemeTarget {
  getNodes: () => Array<{ id: unknown }>;
  modifyNodeStyle: (id: string, styles: Record<string, unknown>) => void;
  [key: string]: unknown;
}

function resolveTokenText(): string {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") {
    return DARK_TEXT_FALLBACK;
  }
  const v = getComputedStyle(document.body).getPropertyValue("--dc-text").trim();
  return v === "" || v.startsWith("var(") ? DARK_TEXT_FALLBACK : v;
}

// pure palette mapper: light keeps the library defaults; dark flips label /
// edge text (drawn with textColor) and keeps a visible warm selection fill
export function flowPalette(dark: boolean, darkText?: string): FlowPalette {
  return dark
    ? { textColor: darkText ?? resolveTokenText(), selectColor: "#ffd534" }
    : { textColor: "black", selectColor: "yellow" };
}

// guarded applier: writes only fields that exist as strings on the target
// (shape guard for the pinned dataPipes internals). Returns false when any
// field was missing or not writable — the caller keeps the default look.
export function applyFlowTheme(target: unknown, dark: boolean, darkText?: string): boolean {
  if (target === null || typeof target !== "object") return false;
  const rec = target as Record<string, unknown>;
  const palette = flowPalette(dark, darkText);
  let applied = true;
  for (const [key, value] of Object.entries(palette)) {
    if (typeof rec[key] !== "string") {
      applied = false;
      continue;
    }
    try {
      rec[key] = value;
    } catch {
      applied = false;
    }
  }
  return applied;
}

// re-render: modifyNodeStyle always triggers a full render() in dataPipes —
// a no-match sentinel id makes that a pure redraw (cheaper than looping all
// nodes, one render instead of n)
const REFLOW_SENTINEL = "::flowtheme::reflow::";

export function reflowFlow(target: unknown): void {
  if (target === null || typeof target !== "object") return;
  const t = target as Partial<FlowThemeTarget>;
  if (typeof t.modifyNodeStyle !== "function") return;
  t.modifyNodeStyle(REFLOW_SENTINEL, {});
}

// convenience: apply (guarded) + re-render; returns the guard result
export function setFlowTheme(target: unknown, dark: boolean, darkText?: string): boolean {
  const applied = applyFlowTheme(target, dark, darkText);
  reflowFlow(target);
  return applied;
}
