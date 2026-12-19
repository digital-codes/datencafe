// node-tagged download/upload bridge (phase 05): serverless downloads carry
// the requesting node's id so a later upload can be routed back
// automatically — `datencafe-<nodeId>-<originalName>`.

// download tag for a node that requested an external dataset
export function bridgeName(nodeId: string, url: string): string {
  let name = "data";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
    try {
      const path = new URL(url).pathname;
      const base = path.split("/").filter(Boolean).pop();
      if (base) name = decodeURIComponent(base);
    } catch {
      // un-parseable URL: fall back to the generic name
    }
  }
  // keep the extension (the readers switch on it), drop anything path-like
  name = name.replace(/[\/\\]+/g, "-");
  return `datencafe-${nodeId}-${name}`;
}

// parse an uploaded file name produced by bridgeName; returns null for
// anything not following the convention (misnamed files never load into the
// wrong node)
export function parseBridgeName(name: string): { nodeId: string; rest: string } | null {
  const m = /^datencafe-(N\d+)-(.+)$/i.exec(name.trim());
  if (!m) return null;
  return { nodeId: m[1], rest: m[2] };
}

// payload guard for the bridge handler (owner review obs. 5): the bridge
// signal must carry an object payload {id, url} with a usable url — earlier
// loaders double-emitted a bare url string, and the handler's `url == ""`
// check let `undefined` through to a garbage download click. Exported for
// tests.
export function bridgePayloadOk(
  payload: unknown
): payload is { id: string; url: string } {
  if (payload === null || typeof payload !== "object") return false;
  const p = payload as Record<string, unknown>;
  if (typeof p.url !== "string" || p.url.trim() === "") return false;
  if (typeof p.id !== "string" || p.id.trim() === "") return false;
  return true;
}
