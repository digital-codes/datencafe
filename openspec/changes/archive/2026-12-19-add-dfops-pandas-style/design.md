# Design

## Context

`AddCols.updated()` builds a per-common-column picker whose value list
gains `Add/Sub/Mul/Div` for numeric column pairs, applying arithmetic
row-wise across the two inputs (`AddCols.ts:160-161, 256-287`). The
`dfmath` catalog entry carries de/en labels ("Math operations on 2
datasets") and `implemented: false`; the `DfMath.ts`/`ScalarMath.ts`
class files are constructor-only stubs (dfmath: ports A+B, scalarmath:
A+S). The config popover vocabulary (pop `mixed` options with
`select`/`column`/`string` controls) is what nodes use to render option
rows. dflib column access is the datencafe standard (`DcNode.dfd`), and
node classes rebuild configs from the input schema, restoring saved
selections via `restoreCurrents`.

## Goals / Non-Goals

**Goals:**

- One pandas-flavoured node for derived columns and dtype fixes, with a
  guided three-line UI.
- AddCols reduced to its structural merge role.

**Non-Goals:**

- No new dflib engines beyond row-wise numeric ops + parse/format; no
  expression parser; no multi-line chaining between lines (three
  independent passes over the same input frame); scalarmath stays parked;
  no agent-tool surface changes beyond the generic configure path.

## Decisions

1. **Node identity**: implement `DfOps` behind the `dfmath` catalog entry
   (owner decision) — class file `src/classes/DfMath.ts` repurposed, class
   name `DfOps`, superclass ports reduced to `["A"]`, output kind
   `dataframe`. The parked `scalarmath` entry/stub stays untouched.
   Catalog labels change to the derived-column wording (de/en).
   **Icon**: owner-determined — the `dfmath` thumb is
   `/img/widgets/FeatureConstructor.png` and the packaging is
   `expert: true` (picker shows the class in expert mode); catalog labels
   describe the derived-column role.
2. **Option model — one compact block per line (owner revision after the
   population review: the 21-control mode-gated form was too large and
   its Close unreachable)**. Each line i (1..3) maps to six options:
   `line{i}_col` (select from the input columns — the primary column),
   `line{i}_col2` (select with an EMPTY first choice `""` labelled as the
   derived-column hint — optional second column), `line{i}_op` (select
   `+ - * /`), `line{i}_scalar` (number input), `line{i}_conv` (select
   `off / to-number / to-string / round / floor / ceil`), `line{i}_target`
   (string, prefilled name). 18 controls total, no separate mode select —
   the mode RESOLVES from the state: `col2` set → two-column operator
   line; else `conv != off` → conversion; else `scalar` set → scalar
   math; otherwise the line is idle. The CfgMixedPopover gains a Close
   button directly under the head (top, always visible without scrolling)
   in addition to the bottom one, so tall popovers stay closable.
   Only currently-existing columns are offered; the config rebuilds on
   schema change with `restoreCurrents` semantics.
3. **Proposal defaults** ("typical and useful"): line 1 proposes two-
   column division of the first two numeric columns with target
   `<a>_div_<b>`; line 2 proposes the first numeric column times a scalar
   (`2`), target `<col>_mul_2`; line 3 proposes a conversion: parse
   (`to-number`) for the first string column whose sampled values are
   numeric-looking, else `round` for the first float column, else
   `to-string` for the first integer column (round/floor/ceil are never
   proposed for integer columns — owner rule). Sampled values come from
   up to 20 rows of the current input.
3a. **Target-name prefill rule**: two-column lines prefill
   `<colA>_<opname>_<colB>`, scalar lines `<col>_<opname>_<scalar>`
   (opnames `add/sub/mul/div` — no symbols in column names, grep-friendly,
   round-trips as category keys). Conversion lines prefill the target
   with the source column (in-place) — an edited target turns the
   conversion into a copy (pandas `df["y"] = df["x"].astype(...)`). The
   prefill regenerates whenever that line's columns, scalar, operator or
   conversion change — but only while the field holds the previous
   auto-generated name (dirty-flag: a user-typed name like `ratio` is
   never overwritten).
4. **Evaluation semantics** per line, in line order, each against the
   (possibly already extended) frame: operator lines coerce operands via
   `numOrNaN`, `0/0` and `x/0` yield NaN; conversion parse yields NaN for
   unparseable; `to-year-string` formats integral floats without decimal
   point (drop trailing `.0`). Conversion is applied in place; operator
   lines append with collision-suffixed names (`name_2` idiom, same as
   AddCols `pushSeries`).
5. **AddCols arithmetic removal**: delete the four cases and drop the
   values from the rebuilt value list. No fallback code is needed:
   `DcNode.restoreCurrents` applies a stored select current only when it
   is still in the rebuilt value list (`DcNode.ts:303-306`), so legacy
   selections and journal re-configures carrying `Add/Sub/Mul/Div`
   automatically land on the rebuilt default (`Ignore`) — pin this
   behaviour with a regression test (import of a legacy document with an
   arithmetic current).
6. **Schema propagation** follows the existing node contract: derivative
   columns adopt float32/string dtypes derived by dflib inference; the
   node publishes via `providers.update` with `StorageTypes.DATAFRAME`
   exactly like AddCols.
7. **Cold-start rebuild** (found in e2e verification, N2_STATE len 0):
   the import may attach the signal AFTER the upstream published (the
   generator's first burst rebuilds nothing), leaving `config.options`
   empty until the next upstream tick — the config popover then opens
   empty. Fix in class: `msgOn` schedules one `updated()` when the option
   blocks are still empty (rebuild + proposals), and `configure`
   rebuild-and-return when it arrives on an empty schema, so the popover
   never shows an unmappable empty form.

## Risks / Trade-offs

- [Fixed three lines may feel limiting for longer derivations] → teaching
  pipelines chain nodes instead of stacking expressions; three lines keep
  the UI guided (owner framing).
- [Popover cannot visually gate mode-dependent controls] → non-selected
  controls stay visible but inert; acceptable first pass, tighten later if
  the mixed popover learns gating.
- [Legacy addcols documents with operator values] → `Ignore` fallback
  keeps them importable; the merge semantics the documents relied on for
  arithmetic disappear intentionally (breaking change for those rows,
  acknowledged by the owner's cleanup request).
- [Proposal heuristics mislead on unusual schemas] → proposals are only
  prefills, one select away from manual configuration.

## Migration Plan

1. Implement DfOps (class + catalog relabel) behind the dfmath entry.
2. Shrink AddCols (value list + case removal + restore-current fallback).
3. Tests: dfOps lines/proposals/idle; AddCols merge-only + legacy
   fallback (new `tests/dfOps.test.ts`, AddCols regression in the
   existing suite files).
4. Gate + docs sync; no dependency changes; no data-migration script
   (fallback covers compat).

## Open Questions

None — open points were settled with the owner (dfmath reuse; new-column
targets with prefills).
