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

function setPortal(value: string | null): void {
  state.portal = value;
}

function clear(): void {
  state.portal = null;
  state.locations = [];
  state.groups = [];
}

// payload-shaped read for the search call merging: untouched dimensions
// stay undefined so agentTools can distinguish "not set" from "set empty"
function active(): {
  portal?: string;
  locations?: string[];
  groups?: string[];
} {
  const out: Record<string, unknown> = {};
  if (state.portal) out.portal = state.portal;
  if (state.locations.length) out.locations = [...state.locations];
  if (state.groups.length) out.groups = [...state.groups];
  return out;
}

export function searchFilters() {
  return {
    state: readonly(state),
    toggleLocation,
    toggleGroup,
    setPortal,
    clear,
    active,
  };
}
