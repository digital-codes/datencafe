import { DATA_SEARCH_HISTORY_CAP } from "@/services/generatedConstants";;
// URL provenance registry for the agent tool seam (add-url-provenance-guard):
// the assistant must copy loader URLs byte-for-byte from search/inspection
// results, the curated catalogue or the user's chat link — never invent one.
// The registry records what the session has really seen; agentTools refuses
// untracked `url` option writes with an honest error. Pure session state,
// never persisted; module instance = one browser session.

// where a tracked URL came from:
// - search     surfaced by a discovery/inspection tool (bounded, evictable)
// - catalogue  curated resource link from datasets.template.json (sticky)
// - user       extracted from a user chat message (sticky — user intent)
// ("design" urls are collected fresh from the node state at check time,
// not stored here)
export type UrlSource = "search" | "catalogue" | "user";

// search-sourced entries are bounded (FIFO); user/catalogue entries are
// never evicted — few, and user intent must stay sticky for the session

const SEARCH_CAP = DATA_SEARCH_HISTORY_CAP;

const known = new Map<string, UrlSource>();

// ---- normalisation (strict exact match — no prefix/substring logic: a
// known portal BASE url must never vouch for an invented path under it)

// characters that end a chat-sourced URL but are not part of it
const TRAILING_JUNK = ".,;:!?";

// symmetric wrappers and the opener each closing character belongs to
const WRAPPER_PAIRS: Array<[string, string]> = [
  ["<", ">"], ["(", ")"], ["[", "]"], ["{", "}"],
  ["\u201c", "\u201d"], ["\u00ab", "\u00bb"], ['"', '"'], ["'", "'"],
];
const CLOSE_TO_OPEN: Record<string, string> = Object.fromEntries(
  WRAPPER_PAIRS.map(([o, c]) => [c, o])
);

function countOf(s: string, ch: string): number {
  return s.split(ch).length - 1;
}

// strip chat wrappers and trailing punctuation from a URL as typed/pasted
function cleanUrlText(raw: string): string {
  let s = raw.trim();
  // symmetric wrappers first: <url>, (url), "url", «url» …
  for (let guard = 0; guard < 3 && s.length >= 2; guard++) {
    const first = s[0];
    const last = s[s.length - 1];
    if (WRAPPER_PAIRS.some(([o, c]) => first === o && last === c)) {
      s = s.slice(1, -1).trim();
      continue;
    }
    break;
  }
  // trailing junk: plain punctuation always; closers/quotes only when
  // unbalanced — "(https://a.de/x)" keeps its (balanced) parens
  for (let guard = 0; guard < 16; guard++) {
    const last = s.slice(-1);
    if (!last) break;
    if (TRAILING_JUNK.includes(last)) {
      s = s.slice(0, -1);
      continue;
    }
    const opener = CLOSE_TO_OPEN[last];
    if (opener && countOf(s, last) > countOf(s, opener)) {
      s = s.slice(0, -1);
      continue;
    }
    break;
  }
  return s;
}

// canonical key for a URL, null when NOT a trackable http(s) value:
// lowercase scheme+host (via URL), fragment dropped, query verbatim,
// empty path collapses ("https://h/" == "https://h")
export function normalizeUrl(value: string): string | null {
  const s = cleanUrlText(value);
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.protocol}//${u.host}${path}${u.search}`;
  } catch {
    // not parseable — fall back to the cleaned text so pasted oddities
    // still compare equal to themselves
    return s;
  }
}

function keyOf(url: string): string | null {
  const key = normalizeUrl(url);
  if (key === null) return null;
  return key;
}

// ---- registry

function evictSearchEntries(): void {
  if (known.size <= SEARCH_CAP) return;
  for (const [k, v] of known) {
    if (v === "search") known.delete(k);
    if (known.size <= SEARCH_CAP) return;
  }
}

// record a seen URL; returns false when the value is not trackable http(s).
// A sticky (user/catalogue) entry is never downgraded to "search".
export function noteUrl(url: string, source: UrlSource): boolean {
  const key = keyOf(url);
  if (key === null) return false;
  const existing = known.get(key);
  if (existing === "user" || existing === "catalogue") return true;
  known.set(key, source);
  evictSearchEntries();
  return true;
}

// is this URL one the session has legitimately seen?
export function isKnownUrl(url: string): boolean {
  const key = keyOf(url);
  return key !== null && known.has(key);
}

// pull http(s) URLs out of chat text (trailing punctuation/wrappers
// cleaned); used by the agent loop for user messages — assistant and tool
// messages are NEVER sourced (the model must not whitewash its own text)
export function extractUrls(text: string): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)) {
    const cleaned = cleanUrlText(m[0]);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

// fresh session state (tests; a page load starts a new module instance)
export function resetProvenance(): void {
  known.clear();
}

// inspect the registry (diagnostics/tests)
export function provenanceSize(): number {
  return known.size;
}
