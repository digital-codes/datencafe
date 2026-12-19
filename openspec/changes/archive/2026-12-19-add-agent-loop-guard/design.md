# Design

## Context

`agent.ts` already enforces client-side run discipline: `repeatGuard()` (a
pure, exported function) refuses byte-identical repeated calls, a consecutive
tool-error stop exists, writes go through the `designOps` sink which returns
the full `DesignState` (nodes with option currents, edges, journal). The
owner's observed loops are writes with DIFFERENT arguments that leave the
design unchanged (oscillating configure values; add→remove→add). Full spec
motivation: see proposal.md.

## Goals / Non-Goals

**Goals:**
- Fail fast and honestly on unproductive write loops; real progress never
  triggers the guard.
- Pure, unit-testable guard logic beside the existing `repeatGuard`.

**Non-Goals:**
- No read-tool changes (already guarded), no prompt-protocol changes beyond
  the escalation note text, no new tools.

## Decisions

1. **Fingerprint = state shape, journal excluded** — `designFingerprint(state)`
   (pure, in `designOps.ts` beside `mapCurrents`): sorted per node
   `id|classname|sorted(option id=current)` + sorted edges
   `from|to|port`, joined to one string. Journal is excluded (it grows on
   every write including refusals) and specs/states excluded — option
   currents ARE the schema the user means by "repetitive node configs".
2. **Guard beside `repeatGuard`** — `progressGuard(state, {noopWrites,
   cycles})`-style pure function updated on every WRITE execution with the
   pre/post fingerprint: unchanged → increment no-progress counter; changed →
   reset and push to a bounded memory (last 8); recency check for a recurring
   fingerprint (cycle). Refusal text names that the write changed nothing.
3. **Escalation, not hard refusal on first offence** — same philosophy as the
   read guard: the first no-progress write executes but returns an honest note
   appended ("this call changed nothing — check getState before configuring
   again"); at the configured limit (`maxNoProgressWrites`, default 3) further
   writes are refused; a cycle detection always stops the run after one
   refused attempt (mirrors the tool-error stop path so the UI shows the
   graceful stop note).
4. **Config in prompts locale JSON** — `config.maxNoProgressWrites` and
   `config.maxStateCycles` (defaults 3 / 1 cycle worth of memory) in
   `prompts.en.json` + `prompts.de.json`, identical numbers; agent.ts reads
   them with sane fallbacks if absent (older locale files).
5. **Placement** — in the run loop where each call is dispatched (both the
   dispatch path at agent.ts:357+ and the main loop path), mirroring how
   `repeatGuard` is wired, so salvo writes are guarded uniformly.

## Risks / Trade-offs

- [Fingerprint too strict (cosmetic config markers count as change)] → only
  id/classname/option-currents/edges counted; the owner's cases (mode flips
  between equal/not-equal with identical filter, re-adding nodes) are caught.
- [Legit repeated sets during multi-node builds] → per run, unchanged
  fingerprint must repeat `maxNoProgressWrites` times before refusal; a build
  touching distinct nodes never hits it.
- [Memory growth] → bounded (last 8 fingerprints per run, run-scoped state).

## Migration Plan

Additive config with fallback defaults; behaviour change only fires on the
pathological loops. Rollback = revert the change.

## Open Questions

(none)
