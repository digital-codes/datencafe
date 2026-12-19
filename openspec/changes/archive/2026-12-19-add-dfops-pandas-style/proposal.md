# Proposal

## Why

Dataframe operations are scattered and over-loaded today: the AddCols node
mixes column merging (Ignore/Only-A/Only-B/Append) with per-column
arithmetic (Add/Sub/Mul/Div across two inputs), and the catalog's
`dfmath` entry ("Math operations on 2 datasets", class stub `DfMath`/
`ScalarMath`) is unimplemented. Teaching data cleaning the pandas way
(`df["ratio"] = df["amount"]/df["area"]`, dtype fixes like parsing
numeric columns read as strings, or formatting year numbers to strings
for categorical use) has no dedicated, discoverable node.

## What Changes

- **New DfOps node** implemented behind the existing `dfmath` catalog
  entry (class file stays `src/classes/DfMath.ts`, class name repurposed
  to `DfOps`; the parked `scalarmath` stub stays unimplemented). Single
  dataframe input → dataframe output. The config offers **three
  operation lines**; each line is one of:
  - **two columns + operator** (`+ - * /`) → result written to a new
    column whose name is prefilled (e.g. `amount_div_area`),
  - **column + scalar + operator** (`+ - * /`) → new column, name
    prefilled,
  - **column + conversion**: string→number (parse), number→string,
    number→formatted string (e.g. years as categorical strings);
    conversion writes back to the same column (pandas `astype` style).
  Each line starts with a typical, useful proposal so the default
  configuration is already meaningful; any line can be left idle (off).
- **AddCols cleanup**: drop Add/Sub/Mul/Div — the picker per common
  column shrinks to Ignore / Only-A / Only-B / Append. Saved selections
  with removed values fall back to the safe default (`Ignore`) via the
  existing `restoreCurrents` value-list guard, and old design documents
  carrying them import cleanly.
- Catalog relabel: the `dfmath` entry gets de/en labels describing the
  derived-column role (pivot table examples: "Spalten ableiten
  (df['x'] = ...)").
- Out of scope: the parked `scalarmath`/`selcols`/`selcell` stubs,
  renamecols/addrows/aggvalues behaviour, agent tool surface (node
  configure flows through the existing generic configure path), and any
  new dflib capabilities beyond what the lines need (column-wise
  arithmetic coerced to float, string→number parsing, string formatting
  already exist or are trivially built on dflib).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `data-engine`: the DataFrame-operations requirement gains the
  derived-column operation lines (2-col, 1-col+scalar, conversion) with
  prefilled names/pandas-style in-place conversion, and the addcols merge
  node is restricted to column merging (no per-column arithmetic).

## Impact

- `src/classes/DfMath.ts` — full `DfOps` implementation (config build
  from the input schema, configure/updated flow, three line types).
- `src/classes/AddCols.ts` — remove the four arithmetic cases.
- `src/assets/nodes/nodeTypes.json` — relabel `dfmath`; (generateClassList
  conventions respected).
- Popovers — the config popover renders the three-line structure (existing
  `CfgMixedPopover` option vocabulary if sufficient; otherwise a row-group
  idiom).
- Tests — new `tests/dfOps.test.ts` (three line kinds, proposals, idle
  lines, overwrite safety) + AddCols regression for the shrunken picker
  and legacy-selection fallback.
- Journal/design compat: stored addcols selections with removed operator
  values survive import (fallback to Ignore); journal re-configures of
  dfmath become valid for the first time (previously a stub).
