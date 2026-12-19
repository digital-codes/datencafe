// searchFilters (add-faceted-dataset-search): reactive facet-chip state of
// the agent pane — portal (single-select, null = all), locations and groups
// (toggle sets). Deliberately a STANDALONE module: the agent loop
// (agent.ts -> agentPrompts -> agentTools) and the pane both read it, so
// importing agent services here would close an import cycle.
//
// Contract: toggling a chip scapes the NEXT search deterministically —
// agentTools merges active() into every search_datasets call that lacks an
// explicit value for a dimension (explicit tool arguments win). Counts
// ride with the chip labels rendered by the pane; this store holds values
// only.

export interface SearchFiltersState {
  portal: string | null;
  locations: string[];
  groups: string[];
  // live scope (add-govdata-remote-search): when on, the NEXT search runs
  // against the LIVE CKAN catalog (GovData) instead of the indexed DB;
  // format + origin chips (res_format labels / organization slugs) ride
  // the live fq only
  live: boolean;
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

function setLive(value: boolean): void {
  state.live = value;
  if (!value) state.formats = [];
}

function setPortal(value: string | null): void {
  state.portal = value;
}

function clear(): void {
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
  portal?: string;
  locations?: string[];
  groups?: string[];
  live?: boolean;
  formats?: string[];
  orgs?: string[];
} {
  const out: Record<string, unknown> = {};
  if (state.portal) out.portal = state.portal;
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
    setLive,
    setPortal,
    clear,
    active,
  };
}
