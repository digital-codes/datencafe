<template>
  <div class="dc-pad dsSearch" role="group" :aria-label="$t('standaloneSearch.title')" data-dc="dataset-search">
    <!-- picker mode overlays the list (component-local state switch) -->
    <template v-if="picker">
      <div class="dsHead">
        <button class="back" @click="picker = null">&larr; {{ $t("standaloneSearch.pickerBack") }}</button>
        <span class="ptitle">{{ picker.dataset.title || picker.dataset.package }}</span>
        <span class="pchip">{{ picker.dataset.portal }}</span>
      </div>
      <p v-if="picker.note" class="capnote">{{ picker.note }}</p>
      <p v-if="picker.loading" class="hint">{{ $t("standaloneSearch.resources") }} ...</p>
      <div class="rows">
        <label v-for="(r, i) in picker.resources" :key="r.url" class="dsrow" :class="{ off: !isPickable(r) }">
          <input v-model="picker.checked" type="checkbox" :value="r.url" :disabled="!isPickable(r)" />
          <span class="dsbody">
            <span class="dstitle">{{ i + 1 }} · {{ resourceLabel(r) }}</span>
            <span class="dsmeta" :class="{ unknown: !kindOf(r.mimetype) }">{{ kindOf(r.mimetype) || r.mimetype || "?" }}</span>
            <span class="dsurl">{{ r.url }}</span>
          </span>
        </label>
      </div>
      <div class="dsActions">
        <va-button size="small" :disabled="picker.checked.length === 0 || picker.creating" @click="confirmPicker">
          {{ $t("standaloneSearch.pickerConfirm", { n: picker.checked.length }) }}
        </va-button>
        <span v-if="picker.error" class="perr">{{ picker.error }}</span>
      </div>
    </template>

    <template v-else>
      <p class="dsTitle">{{ $t("standaloneSearch.title") }}</p>
      <div class="dsHead">
        <va-input
          v-model="query"
          type="text"
          :placeholder="$t('standaloneSearch.placeholder')"
          @keydown.enter="runSearch"
        />
        <va-button size="small" :loading="s.state.loading" @click="runSearch">
          {{ $t("standaloneSearch.searchBtn") }}
        </va-button>
      </div>
      <p v-if="s.state.rowsCapNote" class="capnote">{{ s.state.rowsCapNote }}</p>
      <p v-if="s.state.error" class="perr">{{ $t("standaloneSearch.error") }}: {{ s.state.error }}</p>

      <div v-if="s.state.selected.length" class="tray">
        <span class="trayTitle">{{ $t("standaloneSearch.trayTitle") }}</span>
        <span v-for="d in s.state.selected" :key="d.key" class="traychip">
          <span class="pchip">{{ d.portal }}</span>
          <span class="trayTitleText">{{ d.title || d.package }}</span>
          <button class="unsel" :aria-label="$t('standaloneSearch.close')" @click="toggle(d.key)">&times;</button>
        </span>
      </div>

      <p v-if="s.state.emptyResult" class="hint">{{ $t("standaloneSearch.empty") }}</p>
      <p v-else-if="!s.state.selected.length && !s.state.list.length" class="hint">
        {{ $t("standaloneSearch.nothingSelected") }}
      </p>

      <div class="rows">
        <div v-for="d in s.state.list" :key="d.key" class="dsrow">
          <input type="checkbox" :checked="s.isSelected(d.key)" @change="toggle(d.key)" />
          <span class="dsbody">
            <span class="rowline">
              <span class="pchip">{{ d.portal }}</span>
              <span class="dstitle">{{ d.title || d.package }}</span>
            </span>
            <span v-if="!infoOpen.has(d.key) && d.notes" class="dsnotes">{{ d.notes }}</span>
            <span v-if="infoOpen.has(d.key)" class="dsinfo">
              <span class="irow"><span class="ik">{{ $t("standaloneSearch.infoTitle") }}</span>{{ d.title }}</span>
              <span class="irow"><span class="ik">{{ $t("standaloneSearch.infoName") }}</span>{{ d.package }}</span>
              <span class="irow"><span class="ik">{{ $t("standaloneSearch.infoPortal") }}</span>{{ d.portal }}</span>
              <span class="irow"><span class="ik">{{ $t("standaloneSearch.infoNotes") }}</span><span class="iwrap">{{ d.notes }}</span></span>
              <span class="irow"><span class="ik">{{ $t("standaloneSearch.infoResources") }}</span></span>
              <span v-for="(r, i) in d.resources.slice(0, infoMax)" :key="r.url" class="irow ires">
                <span class="ik">{{ kindOf(r.mimetype) || r.mimetype || "?" }}</span>
                <span class="iwrap"><span class="rtitle">{{ i + 1 }} · {{ resourceDisplayLabel(r.title, r.url, d.title) }}</span>{{ r.url }}</span>
              </span>
              <span v-if="d.resources.length > infoMax" class="irow">
                <span class="ik">…</span>
                <span class="iwrap">{{ $t("standaloneSearch.infoMore", { n: d.resources.length - infoMax }) }}</span>
              </span>
            </span>
          </span>
          <button class="infoBtn" :title="$t('standaloneSearch.infoTitle')" @click="toggleInfo(d.key)">i</button>
          <va-button size="small" preset="secondary" class="loadBtn" @click="openPicker(d)">
            {{ $t("standaloneSearch.loadBtn") }}
          </va-button>
        </div>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { ref } from "vue";
import { DATASET_STANDALONE_INFO_RESOURCES } from "@/services/generatedConstants";
import { useDesignOps } from "@/services/designOps";
import {
  fetchPackageResources,
  loaderClassFor,
  resourceDisplayLabel,
  standaloneSearch,
  type StandaloneDataset,
  type StandaloneResource,
} from "@/services/standaloneSearch";

const s = standaloneSearch();
interface PickerState {
  dataset: StandaloneDataset;
  resources: StandaloneResource[];
  checked: string[];
  note: string;
  loading: boolean;
  error: string;
  creating: boolean;
}
const picker = ref<PickerState | null>(null);
// the store state is a readonly view (searchFilters idiom) — the query
// binds to a local ref and reaches the store through setQuery
const query = ref("");
// expanded full-info blocks (title/name/portal/notes/url) per dataset row
const infoOpen = ref(new Set<string>());
const infoMax = DATASET_STANDALONE_INFO_RESOURCES;

async function toggleInfo(key: string): Promise<void> {
  const next = new Set(infoOpen.value);
  if (next.has(key)) { next.delete(key); infoOpen.value = next; return; }
  next.add(key);
  infoOpen.value = next;
  // a preview with a single search-window row under-informs on
  // multi-resource datasets: the same bounded package fetch the picker
  // uses fills the resource list (entry onclick marks the listed row)
  const d = s.state.list.find((x) => x.key === key);
  if (d && d.resources.length <= 1) {
    try {
      const full = await fetchPackageResources(d.package);
      s.enrichSelected(d.package, full.resources);
    } catch { /* the preview keeps the grouping-window resources */ }
  }
}

function runSearch(): void {
  s.setQuery(query.value);
  void s.search();
}

async function toggle(key: string): Promise<void> {
  await s.toggleSelected(key);
}

function kindOf(mimetype: string): string {
  const c = loaderClassFor(mimetype);
  return c ? c.replace(/^load/, "").toLowerCase() : "";
}

function resourceLabel(r: StandaloneResource): string {
  return resourceDisplayLabel(r.title, r.url, picker.value?.dataset.title || "");
}

function isPickable(r: StandaloneResource): boolean {
  return loaderClassFor(r.mimetype) !== null;
}

// rows come from the readonly store view — the picker works on a mutable
// shallow copy (enrichSelected keeps the TRAY entry enriched in place)
type ListDataset = {
  readonly portal: string;
  readonly package: string;
  readonly key: string;
  readonly title: string;
  readonly notes: string;
  readonly resources: readonly StandaloneResource[];
};

async function openPicker(d: ListDataset): Promise<void> {
  picker.value = { dataset: { ...d, resources: [...d.resources] }, resources: [], checked: [], note: "", loading: true, error: "", creating: false };
  try {
    const r = await fetchPackageResources(d.package);
    // the full resource list enriches the selection (the lock carries the
    // complete resource set, not just the 60-row search window)
    const sel = s.enrichSelected(d.package, r.resources);
    picker.value.dataset = sel ? { ...sel } : picker.value.dataset;
    picker.value.resources = r.resources;
    picker.value.note = r.note;
  } catch (e) {
    picker.value.error = e instanceof Error ? e.message : String(e);
  } finally {
    if (picker.value) picker.value.loading = false;
  }
}

// confirm: one typed loader node per checked resource, url pre-filled —
// the SAME seam the toolbar and the agent addNode use (actor "user");
// nodes stay unconnected, wiring is manual or via the agent
async function confirmPicker(): Promise<void> {
  const p = picker.value;
  if (!p) return;
  p.creating = true;
  p.error = "";
  const ops = useDesignOps();
  try {
    for (const url of p.checked) {
      const res = p.resources.find((r) => r.url === url);
      const cls = res ? loaderClassFor(res.mimetype) : null;
      if (!cls) continue;
      const id = await ops.addNode(cls, "user");
      await ops.configureNode(id, { url }, "user");
    }
    picker.value = null;
  } catch (e) {
    p.error = e instanceof Error ? e.message : String(e);
  } finally {
    p.creating = false;
  }
}
</script>

<style scoped>
.dsSearch {
  max-width: 560px;
  width: min(560px, 92vw);
  max-height: min(72vh, 640px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.dsTitle {
  font-weight: 600;
  margin: 0;
}
.dsHead {
  display: flex;
  gap: 8px;
  align-items: center;
}
.dsHead .va-input-wrapper {
  flex: 1;
}
.back {
  border: none;
  background: none;
  cursor: pointer;
  padding: 4px;
  color: inherit;
}
.ptitle {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 60px;
}
.dsrow {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 6px;
  border: 1px solid var(--dc-border, #ccc4);
  border-radius: 6px;
  cursor: pointer;
}
.dsrow.off {
  opacity: 0.55;
}
.dsbody {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}
.pchip {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  border: 1px solid var(--dc-border, #ccc4);
  border-radius: 4px;
  padding: 0 4px;
  margin-right: 6px;
}
.dstitle {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsnotes,
.dsurl,
.dsmeta {
  font-size: 12px;
  color: inherit;
  opacity: 0.82;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: block;
}
.dsurl {
  font-family: ui-monospace, monospace;
  font-size: 11px;
}
.dsmeta {
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-size: 10px;
  opacity: 0.75;
}
.dsmeta.unknown {
  opacity: 0.45;
}
.iwrap {
  overflow-wrap: anywhere;
  min-width: 0;
}
.ires .rtitle {
  font-weight: 600;
}
.loadBtn {
  flex-shrink: 0;
}
.rowline {
  display: flex;
  gap: 4px;
  align-items: baseline;
  min-width: 0;
}
.infoBtn {
  border: 1px solid var(--dc-border, #ccc4);
  border-radius: 999px;
  background: none;
  cursor: pointer;
  font-size: 11px;
  font-style: italic;
  padding: 1px 7px;
  flex-shrink: 0;
  color: inherit;
}
.dsinfo {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  min-width: 0;
}
.irow {
  display: flex;
  gap: 6px;
}
.ik {
  font-weight: 700;
  flex-shrink: 0;
  min-width: 72px;
}
.iwrap {
  overflow-wrap: anywhere;
  min-width: 0;
}
.ires .iwrap {
  display: block;
  line-height: 1.35;
}
.rtitle {
  display: block;
  font-weight: 600;
}
.tray {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding: 6px;
  border: 1px dashed var(--dc-border, #ccc4);
  border-radius: 6px;
}
.trayTitle {
  font-size: 12px;
  font-weight: 700;
}
.traychip {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  border: 1px solid var(--dc-border, #ccc4);
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 12px;
  max-width: 320px;
}
.trayTitleText {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.unsel {
  border: none;
  background: none;
  cursor: pointer;
  padding: 0 2px;
  font-size: 14px;
}
.hint {
  font-size: 12px;
  color: var(--dc-surface-light, #666);
  margin: 0;
}
.capnote {
  font-size: 12px;
  color: var(--dc-surface-light, #666);
  margin: 0;
}
.perr {
  font-size: 12px;
  color: #b04a4a;
  margin: 0;
}
.dsActions {
  display: flex;
  gap: 8px;
  align-items: center;
}
</style>
