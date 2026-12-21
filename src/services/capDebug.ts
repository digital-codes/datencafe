// cap-debug (owner request 2026-12-21): every capped/truncated surface of
// the agent stack reports its exact code location plus the clip settings
// while debug mode is ON. The flag rides the deployment config.ini
// [DEBUG] debug entry — agentChat.php echoes it with every reply and the
// agent store latches it (setCapDebug), so the alerting follows the
// server config with zero client-side configuration.
//
// Optimization (2026-12-21 live finding: one getCatalog build clipped
// ~30 classes -> pane flood + model confusion): cap notes are
// display-only (the store excludes them from the model wire), and the
// pane note per SITE fires once per session — repeats increment a
// per-run counter that lands in the run-end summary; console.warn keeps
// EVERY occurrence as the always-on trace.

let capDebugOn = false;

export function setCapDebug(on: unknown): void {
  const was = capDebugOn;
  capDebugOn = !!on;
  if (was !== capDebugOn && !capDebugOn) {
    alerted.clear();
    runSuppressed.clear();
  }
}

export function capDebugEnabled(): boolean {
  return capDebugOn;
}

// per-session dedupe: one pane note per site
const alerted = new Set<string>();
// per-run suppressed repeats (for the run-end summary)
const runSuppressed = new Map<string, number>();

// the run start forgets the previous run's suppression counts (the
// alerted-set persists so a site never spams the pane twice)
export function capResetRun(): void {
  runSuppressed.clear();
}

export function capSuppressedRepeats(): number {
  let n = 0;
  for (const v of runSuppressed.values()) n += v;
  runSuppressed.forEach((v, k) => {
    // the map holds the per-site count for the summary text
    void k;
  });
  return n;
}

export function capSuppressedSites(): number {
  return runSuppressed.size;
}

type CapSink = (site: string, detail: string) => void;
let sink: CapSink | null = null;

// the agent store registers the pane-visible sink once per run
export function setCapSink(fn: CapSink | null): void {
  sink = fn;
}

// report a clipped/capped surface: site = the exact code location,
// clip = the cap settings + what got clipped
export function capLog(site: string, clip: Record<string, unknown>): void {
  if (!capDebugOn) return;
  const detail = Object.entries(clip)
    .map(([k, v]) => `${k}=${Array.isArray(v) ? v.join(",") : String(v)}`)
    .join(" ");
  console.warn(`[cap] ${site} clipped ${detail}`);
  if (alerted.has(site)) {
    runSuppressed.set(site, (runSuppressed.get(site) ?? 0) + 1);
    return;
  }
  alerted.add(site);
  try {
    sink?.(site, detail);
  } catch {
    /* the pane note must never break the loop */
  }
}
