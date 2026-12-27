// searchFilters (add-faceted-dataset-search; agent-pane-reset-scope-chips;
// structured-only-search): reactive facet-chip state of the agent pane —
// scope (kategorie chips: "db" = indexed corpus, "govdata" = live CKAN,
// "genesis" = destatis live), locations and groups (toggle sets).
// Structured-only searching is UNCONDITIONAL since structured-only-search:
// the former structured chip/store field/echo are gone (dataset-search:
// structured-only searching — the app never surfaces files it cannot
// load).
// Deliberately a STANDALONE module: the agent loop (agent.ts ->
// agentPrompts -> agentTools) and the pane both read it, so importing
// agent services here would close an import cycle.
//
// Contract: toggling a chip scapes the NEXT search deterministically —
// agentTools merges active() into every search_datasets call that lacks
// an explicit value for a dimension (explicit tool arguments win). The
// scope maps onto the established tool dimensions (govdata -> the live
// scope, genesis -> the portal "genesis" dispatch), the structured
// filter narrows per scope (agentTools consumer). Counts ride with the
// chip labels rendered by the pane; this store holds values only.

export type SearchScope = "db" | "govdata" | "genesis";

// structured data = the file-loader kinds (single source of truth; a new
// loader like WFS joins this constant). Plain .txt (LoadText) is NOT
// structured for the chip — it stays on the "alle" side.
export const STRUCTURED_FORMATS = ["csv", "json", "geojson", "xlsx", "shapezip", "wfs"] as const;

export interface SearchFiltersState {
  scope: SearchScope;
  portal: string | null;
  locations: string[];
  groups: string[];
  // live scope (add-govdata-remote-search; kept for merge compatibility):
  // when true the NEXT search runs against the LIVE CKAN catalog
  // (GovData); set by setScope("govdata"), cleared by the other scopes
  live: boolean;
  // formats/orgs stay as TOOL-ARGUMENT dimensions (agentTools merges
  // them into the govdata fq) but no longer render as pane chips
  formats: string[];
  orgs: string[];
}

export interface ChipOption {
  value: string;
  count: number;
  label?: string;
}

import { reactive, readonly } from "vue";

const state = reactive<SearchFiltersState>({
  scope: "db",
  portal: null,
  locations: [],
  groups: [],
  live: false,
  formats: [],
  orgs: [],
});

function toggleLocation(value: string): void {
  state.locations = state.locations.includes(value)
    ? state.locations.filter((v) => v !== value)
    : [...state.locations, value];
}

function toggleGroup(value: string): void {
  state.groups = state.groups.includes(value)
    ? state.groups.filter((v) => v !== value)
    : [...state.groups, value];
}

function toggleFormat(value: string): void {
  state.formats = state.formats.includes(value)
    ? state.formats.filter((v) => v !== value)
    : [...state.formats, value];
}

function toggleOrg(value: string): void {
  state.orgs = state.orgs.includes(value)
    ? state.orgs.filter((v) => v !== value)
    : [...state.orgs, value];
}

function setScope(value: SearchScope): void {
  state.scope = value;
  // live remains the merge-contract dimension for the govdata scope
  state.live = value === "govdata";
  if (value !== "genesis") {
    state.portal = null;
  }
  if (!value || value !== "govdata") state.formats = [];
  if (value === "genesis") {
    state.formats = [];
    state.orgs = [];
  }
}

function setLive(value: boolean): void {
  setScope(value ? "govdata" : "db");
}

function setPortal(value: string | null): void {
  state.portal = value;
}

function clear(): void {
  state.scope = "db";
  state.portal = null;
  state.locations = [];
  state.groups = [];
  state.live = false;
  state.formats = [];
  state.orgs = [];
}

// payload-shaped read for the search call merging: untouched dimensions
// stay undefined so agentTools can distinguish "not set" from "set empty"
function active(): {
  scope?: SearchScope;
  portal?: string;
  locations?: string[];
  groups?: string[];
  live?: boolean;
  formats?: string[];
  orgs?: string[];
} {
  const out: Record<string, unknown> = {};
  if (state.scope !== "db") out.scope = state.scope;
  if (state.portal && state.scope !== "genesis") out.portal = state.portal;
  if (state.locations.length) out.locations = [...state.locations];
  if (state.groups.length) out.groups = [...state.groups];
  if (state.live) out.live = true;
  if (state.formats.length) out.formats = [...state.formats];
  if (state.orgs.length) out.orgs = [...state.orgs];
  return out;
}

export function searchFilters() {
  return {
    state: readonly(state),
    toggleLocation,
    toggleGroup,
    toggleFormat,
    toggleOrg,
    setScope,
    setLive,
    setPortal,
    clear,
    active,
  };
}
