<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from "vue";

// pipeline canvas: dataPipes wrapped in PipelineCanvas (replaces cytoscape)
import PipelineCanvas from "@/components/PipelineCanvas.vue";
import type { EdgeConfig, NodeConfig } from "datapipes";

import { DataFrame } from "dflib";

// globals
import { Signals, Version, FlowSpec, PreFixes } from "@/services/GlobalDefs";
import eventBus from "@/services/eventBus";
import { StorageTypes } from "@/services/GlobalDefs";

// pipeline graph mapping + design-json flow shim
import {
  bridgeName,
  bridgePayloadOk,
  parseBridgeName,
} from "@/services/dataBridge";
import {
  portsMap,
  nodeVisuals,
  centrePlacement,
  edgeTypeString,
  nextEdgeLabel,
  peekDataFor,
  type PipeEdge,
} from "@/services/pipelineGraph";
// design document contract (0.8): validation, 0.7 migration, topological
// node ordering and the deterministic flow section builder
import {
  DESIGN_VERSION,
  validateDesign,
  hasErrors,
  migrateV07toV08,
  topoOrder,
  buildFlowSection,
  buildDesignDoc,
  type DesignClassInfo,
} from "@/services/designDoc";

// provider/subscriber
import { PubStore } from "@/services/PubStore";
import i18n from "@/i18n";
const providers = PubStore();

// user store
import { UserStore, UserInfo } from "@/services/UserStore";
import { useAgent } from "@/services/agent";
import { searchFilters } from "@/services/searchFilters";
const userStore = UserStore();

// change journal (phase 08): all design modifications — agent and manual —
// traced here at the chokepoints and undoable from the agent pane
import { useJournal, type JournalActor, type NodeSnapshot } from "@/services/journal";
import {
  useDesignOps,
  mapCurrents,
  validatePort,
  boundCatalogInfo,
  boundCatalogFunction,
  boundCatalogBrief,
  uniqueIdWithin,
  clipTableRows,
  agentProtocolHtml,
  escBr,
  printMeta,
} from "@/services/designOps";
import { PREVIEW_COLUMNS, PREVIEW_GEO_ROWS, PREVIEW_NODE_ITEMS, PREVIEW_ROWS, UI_IFRAME_CLOSE_WAIT_MS, UI_PAN_STEP, UI_PAN_TRANSLATE_MAX_X, UI_PAN_TRANSLATE_MAX_Y, UI_PAN_TRANSLATE_MIN, UI_SHELL_BREAKPOINT, UI_VIEWPORT_FALLBACK_H, UI_VIEWPORT_FALLBACK_W, UI_WAIT_MS, UI_WAIT_MS2, UI_WAIT_MS3, UI_WAIT_MS5 } from "@/services/generatedConstants";;
const designOps = useDesignOps();

// story labels (agent protocol headings) for the printable story
import labelsJson from "@/assets/stories/catsAndTags.json";
const journal = useJournal();

// delay timer
import { DelayTimer } from "@/services/DelayTimer";

// popovers
import ImportPopover from "@/components/popovers/ImportPopover.vue";
import PeekDialog from "@/components/popovers/PeekDialog.vue";
import InputselPopover from "@/components/popovers/InputselPopover.vue";
import NodesPopover from "@/components/popovers/NodesPopover.vue";
import CtxPopover from "@/components/popovers/CtxPopover.vue";
import SettingsPopover from "@/components/popovers/SettingsPopover.vue";
import DatasetSearchPopover from "@/components/popovers/DatasetSearchPopover.vue";

// config popups
import CfgValuePop from "@/components/popovers/CfgValuePopover.vue";
import CfgValueParms from "@/components/popovers/CfgValuePopover.vue";
import CfgSelectPop from "@/components/popovers/CfgSelectPopover.vue";
import CfgSelectParms from "@/components/popovers/CfgSelectPopover.vue";
import CfgMixedPop from "@/components/popovers/CfgMixedPopover.vue";
import CfgMixedParms from "@/components/popovers/CfgMixedPopover.vue";

// story pop
import StoryPop from "@/components/popovers/StoryPopover.vue";



// --------------------
import NodeSel from "@/components/popovers/NodeSel.vue";
import nodeTypes from "@/assets/nodes/nodeTypes.json";
import { createPipelineDag } from "@/services/pipelineDag";
import { computeLayeredLayout, snapPoint, isDisplayType } from "@/services/flowLayout";
type NodeTypeDef = { thumb: string; [key: string]: unknown };
const nodeTypeDefs = nodeTypes as unknown as Record<string, NodeTypeDef>;
import { nodeFactory } from "@/services/NodeFactory";
import { NodeSpec } from "@/services/GlobalDefs";
import { DcNode } from "@/classes/DcNode"; // base class of nodes

// documentation stuff
// html2canvas while we cannot get the pngs from the plots directly
import html2canvas from "html2canvas";
//
import router from "@/router";
import { PrintStore } from "@/services/PrintStore";
const printStore = PrintStore();

// activation
import { onActivated, onDeactivated, onUpdated } from "vue";
import { isDarkActive } from "@/services/theme";

// print test
import html from "@/assets/print/html.json";

onUpdated(() => {
  console.log("Updated");
  // called on initial mount
  // and every time it is re-inserted from the cache
});

onActivated(() => {
  console.log("WF Activated");
  // called on initial mount
  // and every time it is re-inserted from the cache
  // keep-alive round-trip (print page): re-fit the canvas to its container
  // and re-apply the live canvas palette (owner request: dark canvas, no
  // white large panes; export paths temporarily flip it to light)
  nextTick(() => {
    pipeline.value?.fitToContent();
    applyCanvasTheme();
  });
});

onDeactivated(() => {
  console.log("WF DeActivated");
  // called when removed from the DOM into the cache
  // and also when unmounted
});

// --------------------
// page change on ios modfiy layout. maybe due to animation
// try to restore when entering workspace
import { useRoute } from "vue-router";
const route = useRoute();

onUpdated(() => console.log("updated"));

watch(
  () => route.name,
  async (name) => {
    console.log(`WF: route is now : ${String(name ?? "")}`);
    if (name == "Workspace") {
      await nextTick();
      ww.value = window.innerWidth;
      wh.value = window.innerHeight;
      console.log("ww,wh", ww.value, wh.value);
      // set variable so we can toggle toolbar etc
      smallScreen.value = ww.value <= UI_SHELL_BREAKPOINT ? true : false;
      console.log("Small:", smallScreen.value);
      if (!flowWrap.value.style) flowWrap.value.style = {};
      const hf = smallScreen.value ? FlowSpec.SHEIGHT : FlowSpec.LHEIGHT;
      console.log("HF:", hf);
      flowWrap.value.style.height = String(wh.value * hf) + "px";
    }
  }
);
const blockStory = false;
const startStory = async () => {
  const story = await userStore.getStarter();
  console.log("Prepare for story ...", story);
  await userStore.setStarter("");
  await DelayTimer(50);
  if (blockStory) return;
  try {
    await clearFlow();
    await DelayTimer(UI_WAIT_MS);
    const r = await fetch(story);
    const design = await r.json();
    const flow = await initFlow(design);
    if (!flow) {
      console.log("Story load failed");
      alert("ERROR");
      await clearFlow();
    } else {
      console.log("Story loaded, nodes:", nodeList.value.length);
    }
  } catch (e) {
    console.log("Story start failed");
    await clearFlow();
  }
  // reset semaphore
  cyLoading.value = 0;
  await nextTick();
};
// -------------------------------

const props = defineProps<{ msg: string }>();

const emit = defineEmits(["addViz", "delViz", "pdf"]);

const count = ref(0);
const pipeline = ref<InstanceType<typeof PipelineCanvas> | null>(null);
const cyLoading = ref(0); // protection for story load ?

// input-port occupancy per node id (former cytoscape node data.ports map)
const portState = ref<Record<string, Record<string, boolean>>>({});

// ---- edge typing (change geo-bridge-nodes) --------------------------------
// the type of an edge is the source node's type: one node class produces
// exactly one output type, declared in the nodeTypes catalog (`out`, default
// "dataframe"); typed consumers declare their port kinds per catalog `in` —
// this makes the dataPipes kind-mismatch connection check a live sieve
type PortKind = "dataframe" | "featureset";

function catalogOutKind(classname: string): PortKind {
  const out = (nodeTypeDefs[classname] as any)?.out;
  return out === "featureset" ? "featureset" : "dataframe";
}

function canvasInputs(classname: string, ports: string[]): Array<{ id: string; kind?: PortKind }> {
  const inMap = (nodeTypeDefs[classname] as any)?.in as
    | Record<string, string>
    | undefined;
  return ports.map((p) => ({
    id: p,
    ...(inMap?.[p] ? { kind: inMap[p] as PortKind } : {}),
  }));
}

// pipeline DAG tracker (change pipeline-dag-tracking): per-node validity
// derived from the graph — sources/diffusion over edges instead of trusting
// every class to forward its own update signal
const dag = createPipelineDag({
  edges: () =>
    (pipeline.value?.getEdges() ?? []).map((e) => ({ from: e.from, to: e.to })),
  configured: (id) =>
    nodeList.value.find((n) => n.id === id)?.configured ?? false,
  // placement alone is NOT data: processor classes add themselves to the
  // store in their constructor — `loaded` flips true on the first publish.
  // Threading classes that never add() (e.g. the map display) read as
  // "no data" instead of throwing.
  hasData: (id) => {
    try {
      return providers.isLoaded(id);
    } catch {
      return false;
    }
  },
});

// paint the validity visuals: edges dotted while their source carries no
// valid data (star states are held by the canvas pulse counter)
async function applyEdgeStyles(): Promise<void> {
  const edges = pipeline.value?.getEdges() ?? [];
  for (const e of edges) {
    pipeline.value?.setEdgeStyle(e.id ?? "", {
      lineStyle: dag.edgeValid(e.from) ? "solid" : "dotted",
    });
  }
}

const ww = ref(UI_VIEWPORT_FALLBACK_W);
const wh = ref(UI_VIEWPORT_FALLBACK_H);
const flowWrap = ref();
const flowLoaded = ref(false);

const ctl = ref();
const fileInput = ref<any>(null);
const scrotDown = ref<any>(null);
const scrotData = ref<string | null>(null);

const popover = ref<PopCtl>({ open: false, dismiss: () => {} });
const inputselPop = ref({});

// next node/edge continuosly increase
const nextNode = ref(1);

const nodeList = ref<any[]>([]);

const nextInsertedX = ref(0);

const smallScreen = ref(false);

const animationStyled = ref(false);

type PopResult = { role: string; data?: any };
type PopCtl = { open: boolean; dismiss: (data: unknown, role?: string) => void };

const storyOpen = ref(false);
const settingsOpen = ref(false);
// standalone dataset search (decouple-agent-and-search): toolbar entry,
// works logged-out — the popover reads the shared standaloneSearch store
const searchOpen = ref(false);
const cfgValueOpen = ref(false);
const cfgSelectOpen = ref(false);
const cfgMixedOpen = ref(false);
// remount keys: the popover components snapshot options in onMounted, so a
// fresh mount per open is needed for currents/labels to match the node config
const cfgValueKey = ref(0);
const cfgSelectKey = ref(0);
const cfgMixedKey = ref(0);
const ctxOpen = ref(false);
const ctxHead = ref("");
const inputselOpen = ref(false);
const nodeOpen = ref(false);
const importOpen = ref(false);

const ctxChoices = ref<string[]>([]);
const inputselPorts = ref<Record<string, unknown>>({});
const cfgValueOptions = ref<any[]>([]);
const cfgSelectOptions = ref<any>({});
const cfgMixedOptions = ref<any[]>([]);
// node type head line in the config popovers (the symbol alone does not
// always say what a node is): "<label> (<classname>) · <group>"
const cfgValueHead = ref("");
const cfgSelectHead = ref("");
const cfgMixedHead = ref("");
const importDt = ref<any>(null);

let ctxDone: ((x: PopResult) => void) | null = null;
let inputselDone: ((x: PopResult) => void) | null = null;
let cfgValueDone: ((x: PopResult) => void) | null = null;
let cfgSelectDone: ((x: PopResult) => void) | null = null;
let cfgMixedDone: ((x: PopResult) => void) | null = null;
let nodeDone: ((x: PopResult) => void) | null = null;

const ctxResult = ref<PopResult | null>(null);
const inputselResult = ref<PopResult | null>(null);
const cfgValueResult = ref<PopResult | null>(null);
const cfgSelectResult = ref<PopResult | null>(null);
const cfgMixedResult = ref<PopResult | null>(null);
const nodeResult = ref<PopResult | null>(null);

// FIXME maybe the reason we need this is the duplicate mounting ...
watch(flowLoaded, async (a) => {
  console.log("loaded:", a);
  if (a) {
    // setTimeout(flowInit, 100);
    await nextTick(); // not enough
    await DelayTimer(UI_WAIT_MS);
    await flowInit();
    if (userStore.hasStarter()) {
      startStory();
    }
  }
});

// canvas event wiring: the PipelineCanvas component emits the dataPipes
// callback vocabulary; the handlers below carry the former cytoscape
// ehcomplete/taphold/remove semantics
async function onNodeHold(id: string) {
  const idx = nodeList.value.findIndex((e) => e.id == id);
  if (idx == -1) throw new Error("Invalid id");
  const instance = nodeList.value[idx];
  // peek on EVERY node: the preview seam reads the published store data
  // (configless publishers like gpcopy/gpmerge have no INPUT affordance,
  // their outputs still deserve the bounded table preview; empty ones show
  // the "no data" state)
  const options = ["config", "remove", "peek"];
  const isDisplay = isDisplayType(instance.type as string);
  switch (instance.type) {
    case NodeSpec.CHART:
    case NodeSpec.TABLE:
    case NodeSpec.MAP:
    case NodeSpec.OUTPUT:
      options.push("download");
      break;
    case NodeSpec.INPUT:
      options.push("upload");
      if (!isDisplay) options.push("connect");
      break;
    default:
      if (!isDisplay) options.push("connect");
  }
  const nodeAction = await openCtxPopover(options.sort(), nodeHead(instance));
  if (nodeAction.role != "button") return;
  console.log("Action:", nodeAction);
  switch (nodeAction.data) {
    case "config":
      await configNode(instance);
      break;
    case "upload":
      dataFileTarget.value = instance;
      dataFileInput.value.click();
      break;
    case "download":
      downloadData(instance);
      break;
    case "connect":
      pipeline.value?.startEdge(id);
      break;
    case "peek":
      openPeek(
        nodeHead(instance),
        peekDataFor((nid?: string) => designOps.getPreview(nid), { nodeId: id })
      );
      break;
    case "remove":
      await removeFlowNode(id);
      break;
    default:
      throw new Error("Invalid CTX action: " + nodeAction.data);
  }
}

async function onEdgeHold(edgeId: string) {
  const options = ["peek", "remove"];
  const action = await openCtxPopover(options.sort(), i18n.global.t("flow.ctx.edge") + " (" + String(edgeId) + ")");
  if (action.role != "button") return;
  switch (action.data) {
    case "peek": {
      openPeek(
        i18n.global.t("flow.ctx.edge") + " (" + String(edgeId) + ")",
        peekDataFor((nid?: string) => designOps.getPreview(nid), { edgeFrom: peekEdgeFrom(edgeId) })
      );
      break;
    }
    case "remove": {
      // capture the edge before removal so undo can re-add it
      const edge = (pipeline.value?.getEdges() ?? []).find((e) => String(e.id) === String(edgeId));
      await pipeline.value?.removeEdgeById(edgeId);
      if (edge) {
        journal.recordRemoveEdge("user", {
          id: String(edge.id),
          from: edge.from,
          to: edge.to,
          toPort: edge.toPort,
          label: edge.label,
        });
      }
      break;
    }
    default:
      throw new Error("Invalid CTX action: " + action.data);
  }
}

// shared edge-wiring path: canvas edge + port occupancy + messaging + kick.
// Used by the drag-connect flow (actor 'user'), the agent write tool
// (actor 'agent') and the journal undo executor (actor null = no journal).
// Returns the edge id or null when the canvas rejected the connection.
async function wireEdge(
  p: { from: string; to: string; toPort: string; label?: string },
  actor: JournalActor | null = "user"
): Promise<string | null> {
  const targetIdx = nodeList.value.findIndex((item) => item.id == p.to);
  if (targetIdx == -1) throw new Error("Invalid instance");
  const targetInstance = nodeList.value[targetIdx];

  // display/output nodes have no outgoing port: refuse at the single wire
  // choke point so EVERY creator (menu, drag, agent tool, journal undo)
  // hits the same contract (owner report 2026-12-16: an agent wired FROM a
  // barplot and it went through)
  const srcIdx = nodeList.value.findIndex((item) => item.id == p.from);
  if (srcIdx !== -1 && isDisplayType(nodeList.value[srcIdx].type as string)) {
    console.log("Edge refused: display/output nodes carry no outgoing port (" + p.from + " -> " + p.to + ")");
    return null;
  }

  // DAG invariant (change pipeline-dag-tracking): a wire that closes a cycle
  // would make the network non-computable — refuse for every creator
  // (manual drag, agent tool, journal undo) at this single choke point
  if (dag.edgeWouldCycle(p.from, p.to)) {
    console.log(
      "Edge refused: " + p.from + " -> " + p.to + " would create a loop"
    );
    alert(
      "Connection rejected: the pipeline must stay a directed acyclic graph — " +
        p.to +
        " already feeds " +
        p.from +
        ", this wire would create a loop."
    );
    return null;
  }
  // edge label numbering (owner rule 2026-12-13): the label's number is the
  // edge's ACTUAL canvas ordinal (id E-<idx>; the DataPipes counter is
  // max(suffixNumber(ids), edge count)) with the port suffix — shared by
  // manual drag, agent tool and journal undo, and the ALLOCATED label is
  // also the journal's captured label (undo re-adds reproduce it exactly;
  // collision suffix from label drift stays documented)
  const liveEdges = pipeline.value?.getEdges() ?? [];
  const takenLabels = liveEdges.map((e) => String(e.label));
  let edgeLabel = p.label ?? nextEdgeLabel(liveEdges, p.toPort);
  if (takenLabels.includes(edgeLabel)) {
    let k = 2;
    while (takenLabels.includes(`${edgeLabel}.${k}`)) k++;
    edgeLabel = `${edgeLabel}.${k}`;
  }
  const edgeId = await pipeline.value?.addEdge({
    from: p.from,
    to: p.to,
    toPort: p.toPort,
    label: edgeLabel,
  });
  if (!edgeId) {
    console.log("Edge rejected by canvas");
    return null;
  }
  // port occupied + downstream listens to the upstream update signal
  const ports = portState.value[p.to] ?? {};
  ports[p.toPort] = true;
  portState.value[p.to] = ports;
  const signal = Signals.UPDPREFIX + p.from;
  await targetInstance.msgOn(signal, p.toPort);
  // re-derive the validity states for the new edge (its feed renders
  // dotted until valid data flows — see pipeline-dag)
  dag.edgesChanged();
  await applyEdgeStyles();
  // kick data through if the source already carries data — a loaded root
  // (loadcsv configured before the wire) OR a published processing node:
  // wiring N3 -> N4-B from an already-computed selvalues must NOT require
  // an input reload to flow (owner report 2026-12-16, flow-x: "man muss
  // den input neu laden, sonst werden die kanten nicht getriggert")
  if (providers.exists(p.from) && providers.isLoaded(p.from)) {
    await eventBus.emit(signal);
  }
  if (actor !== null) {
    journal.recordConnect(actor, {
      id: String(edgeId),      from: p.from,
      to: p.to,
      toPort: p.toPort,
      label: edgeLabel, // journal parity: the ACTUAL allocated label
    });
  }
  return String(edgeId);
}

// former ehcomplete: the source is valid by construction (drag started on
// it); validate the target input, bind the port and switch on messaging
async function onEdgeTarget(p: { from: string; to: string; freeInputs: string[] }) {
  console.log("Edge drag target:", p.from, "->", p.to, ", free inputs:", p.freeInputs);

  let port: string | null = null;
  if (p.freeInputs.length == 0) {
    alert("No free input port on " + p.to);
  } else if (p.freeInputs.length == 1) {
    port = p.freeInputs[0];
  } else {
    // several inputs: let the user choose via the Inputsel popover
    const choice = Object.fromEntries(p.freeInputs.map((f) => [f, false]));
    const res = await openInputSel(choice);
    if (res.role != "button") {
      console.log("Selection cancelled");
    } else {
      port = String(res.data);
    }
  }
  if (port === null) return;

  await wireEdge({ from: p.from, to: p.to, toPort: port });
}

async function onEdgeRemoved(payload: { edges: Array<EdgeConfig> }) {
  for (const e of payload.edges) {
    // free the input port
    if (e.toPort && portState.value[e.to]) {
      portState.value[e.to][e.toPort] = false;
    }
    // detach messaging on the target instance — port-scoped: removing one of
    // two edges from the SAME source (e.g. geocreate A and B) must keep the
    // other port listening (msgOff without port = full detach, node removal)
    const dstIdx = nodeList.value.findIndex((item) => item.id == e.to);
    if (dstIdx == -1) continue; // node already gone (removeNode flow)
    const signal = Signals.UPDPREFIX + e.from;
    await nodeList.value[dstIdx].msgOff(signal, e.toPort);
  }
  dag.edgesChanged();
  await applyEdgeStyles();
}

function onEdgeRejected(payload: { reason: string; edge: { from?: string; to?: string; toPort?: string } }) {
  console.log("Edge rejected:", payload);
  alert("Connection rejected: " + payload.reason);
}

function onNodeSelect(id: string | null) {
  console.log("Node " + String(id) + " was " + (id ? "selected" : "deselected"));
}

function onEdgeCancel(from: string) {
  console.log("Edge draw cancelled on", from);
}

function onPointerUp(payload: { node: string; edge: string }) {
  console.log("Pointer up on", payload);
  // drag snap (owner request: nodes land on a grid, never arbitrary): the
  // canvas mutates positions internally on drag without a move callback —
  // the "up" event after a node drag is the hook; a plain click is snapped
  // in place (same position), so no drag-vs-click distinction is needed
  if (payload.node) snapNodeToGrid(payload.node);
}

function snapNodeToGrid(id: string) {
  const node = pipeline.value?.getNodes().find((n) => n.id === id);
  if (!node) return;
  const s = snapPoint({ x: node.x, y: node.y });
  if (s.x === node.x && s.y === node.y) return;
  node.x = s.x;
  node.y = s.y;
  pipeline.value?.modifyNodeStyle(id, {}); // Object.assign + re-render
}

// owner request (2026-12-16): ONE "arrange" button — layered placement
// (inputs left, displays right, processing between) on the snap grid; user
// arrangement stays free but snapped on drag release
function arrangeFlow() {
  const nodes = pipeline.value?.getNodes() ?? [];
  if (nodes.length === 0) return;
  const insts = new Map(nodeList.value.map((n: any) => [n.id, n]));
  const layoutNodes = nodes.map((n) => ({
    id: String(n.id),
    classname: String(insts.get(String(n.id))?.classname ?? n.id),
    type: String(insts.get(String(n.id))?.type ?? "proc"),
  }));
  const layoutEdges = (pipeline.value?.getEdges() ?? []).map((e) => ({
    from: String(e.from),
    to: String(e.to),
  }));
  const layout = computeLayeredLayout(layoutNodes, layoutEdges);
  for (const [id, pos] of Object.entries(layout)) {
    const node = nodes.find((n) => String(n.id) === id); // layout emits snapped values
    if (!node) continue;
    node.x = pos.x;
    node.y = pos.y;
    pipeline.value?.modifyNodeStyle(id, {});
  }
  pipeline.value?.fitToContent();
}

async function flowInit() {
  pipeline.value?.zoomLimits(FlowSpec.MINZOOM, FlowSpec.MAXZOOM);
  // canvas palette: match the app theme (dark canvas, no white large panes);
  // runs on every (re-)init — story load and import restore included
  pipeline.value?.applyTheme(isDarkActive());
  // finally set init
  userStore.setFlowrdy(true);
}

// theme reaction: TitleBar2 flips the mode through the store — the canvas
// palette follows (the ECharts adapter rethemes itself via body class)
watch(
  () => userStore.getDark(),
  () => applyCanvasTheme()
);

function applyCanvasTheme() {
  pipeline.value?.applyTheme(isDarkActive());
}

// export paths (print PDF / screenshot) always render the LIGHT palette:
// dark label text on the white export background — a dark canvas exported
// as-is would print invisible labels (owner rule: printed documents stay
// light). The live theme is restored right after the export.
function exportPngLight(options: { bg?: string; maxWidth?: number }): string {
  pipeline.value?.applyTheme(false);
  try {
    return pipeline.value?.png(options) ?? "";
  } finally {
    pipeline.value?.applyTheme(isDarkActive());
  }
}

const fakePrint = false;
const htmlDocs = async () => {
  console.log("Make PDF via HTML");
  //alert("Preparing PDF. Current flow will be lost (sorry). Click HTTP_OK then wait a moment ...");
  // fake
  console.log("Preparing PDF ...");
  await nextTick();
  let htm;
  if (fakePrint) htm = html.part;
  else {
    // -----------------------------
    const story = userStore.getStory();
    const imgWidth = 160;

    // h1 braks article. don't put inside!
    htm = "<style '" + html.style.page + "'></style>\n";
    htm += "<div style='" + html.style.div + "'>\n";
    htm += "<h1 style='" + html.style.h1 + "'>Daten.Cafe</h1>\n";
    htm +=
      "<img  style='" +
      html.style.logoimg +
      "' src='/img/logo/datencafe.png'/>\n\n";
    htm += "<article style='" + html.style.article + "'> \n";
    htm += "<h2 style='" + html.style.h2 + "'>Story</h2>\n";
    // metadata prints flattened and escaped: legacy stories may still carry
    // VaSelect option objects under category/tags — printMeta/escBr keep any
    // object/undefined out of the document (owner PDF 2026-12-17)
    const metaLine = (label: string, value: unknown) =>
      "<li style='" + html.style.li + "'>" + escBr(label + ": " + printMeta(value)) + "</li>\n";
    htm += "<h3 style='" + html.style.h3 + "'>" + escBr(story.title) + "</h3>\n";
    htm += "<ul style='" + html.style.ul + "'>\n";
    htm += metaLine("Author", story.author);
    htm += metaLine("Date", story.date);
    htm += metaLine("Category", story.category);
    htm += metaLine("Tags", (story.tags ?? []).join(", "));
    htm += "</ul>\n";
    htm += "<p style='" + html.style.p + "'>" + escBr(story.text) + "</p>\n";
    // story (agent assistance): the FULL Du/Assistenz protocol in print —
    // the tasks-only list dropped every assistant reply, so the PDF showed
    // two lines where the story held the whole log (owner report 2026-12-16)
    const agentTasks: string[] = story.agentTasks ?? [];
    const agentReplies: string[] = story.agentReplies ?? [];
    const protocolLabels =
      (labelsJson as any)[userStore.getLang()]?.fields ??
      (labelsJson as any).en.fields;
    htm += agentProtocolHtml(
      agentTasks,
      agentReplies,
      protocolLabels,
      { h2: html.style.h2, ul: html.style.ul }
    );

    // add meta rsources
    htm += "<h2 style='" + html.style.h2 + "'>Resouce Information</h2>\n";
    htm += "<ul style='" + html.style.ul + "'>\n";
    for (const node of nodeList.value) {
      // we read all nodes as meta might be introduces at later stages as well
      // not only at input nodes
      if (providers.exists(node.id)) {
        const meta = providers.getMeta(node.id);
        for (const item of ["url", "date", "license", "attribution"]) {
          if (meta[item] !== undefined) {
            htm += metaLine(item, meta[item]);
          }
        }
      }
    }
    htm += "</ul>\n";
    htm += "</article>\n\n";

    htm += "<article style='" + html.style.article + "'>\n";

    htm += "<h2 style='" + html.style.h2 + "'>Workflow</h2>\n";
    // get flow image (fit to content first, as the former cy.fit + cy.png);
    // exported in the LIGHT palette — printed documents stay light
    pipeline.value?.fitToContent();
    const wf = exportPngLight({
      bg: "#ffffff",
      maxWidth: 1280,
    });

    htm +=
      "<img  style='" +
      html.style.docimg +
      "'class='docimg' src='" +
      wf +
      "'>\n\n";

    htm += "</article>\n\n";

    htm += "<h2 style='" + html.style.h2 + "'>Display</h2>\n";

    // get display nodes
    const displayNodes = nodeList.value.filter((i) => i.display);
    for (const instance of displayNodes) {
      htm += "<article style='" + html.style.article + "'>\n";
      const divName = instance.id.toUpperCase();
      htm += "<h3 style='" + html.style.h3 + "'>" + divName + "</h3>\n";
      //console.log("Instance:",instance,instance.getImage)
      const png = await instance.getImage();
      if (png) {
        htm += "<img  style='" + html.style.docimg + "' src='" + png + "'>\n\n";
      } else {
        // canvas-less display (e.g. the tabular view): embed the rendered
        // table markup directly — no canvas export exists for it, so an img
        // would render empty and the node silently vanished from the PDF
        // (owner live report 2026-12-13). Clipped to the visible scale
        // (first 10 data rows) — the print must not reproduce the whole
        // table (owner rule 2026-12-13).
        const displayEl = document.getElementById(PreFixes.PLOTPREFIX + instance.id);
        if (displayEl) {
          const clipped = clipTableRows(displayEl.innerHTML, 10);
          const note =
            clipped.clipped > 0
              ? "<p style='" + html.style.p + "'>" + i18n.global.t("flow.peek.pdfClip") + "</p>\n"
              : "";
          htm +=
            "<div style='" + html.style.div + "'>" + clipped.html + note + "</div>\n\n";
        }
      }

      htm += "</article>\n";
      htm += "</div>\n";
    }
    // -----------------------------
  }

  //console.log(htm)

  // push to print page
  await printStore.set(htm);
  await nextTick();
  await router.push({
    name: "PrintPage",
  });
};


// story popover
const handleStoryDismiss = (payload?: unknown, role?: string) => {
  if (!storyOpen.value) {
    return;
  }
  console.log("Dismiss: ", { role: role ?? "button", data: payload });
  storyOpen.value = false;
  popover.value.open = false;
};

const storyClosed = () => {
  if (popover.value.open) {
    console.log("Dismiss: ", { role: "backdrop", data: undefined });
    popover.value.open = false;
  }
};

const openStoryPop = async () => {
  console.log("Open Pop");
  console.log("Flow loaded, nodes:", nodeList.value.length);
  storyOpen.value = true;
  popover.value = { open: true, dismiss: handleStoryDismiss };
};

// setings popover
const handleSettingsDismiss = (payload?: unknown, role?: string) => {
  if (!settingsOpen.value) {
    return;
  }
  console.log("Dismiss: ", { role: role ?? "button", data: payload });
  settingsOpen.value = false;
  popover.value.open = false;
};

const settingsClosed = () => {
  if (popover.value.open) {
    console.log("Dismiss: ", { role: "backdrop", data: undefined });
    popover.value.open = false;
  }
};

const openSettingsPop = async () => {
  console.log("Open Pop");
  settingsOpen.value = true;
  popover.value = { open: true, dismiss: handleSettingsDismiss };
};

onMounted(async () => {
  //
  ww.value = window.innerWidth;
  wh.value = window.innerHeight;
  console.log("ww,wh", ww.value, wh.value);
  // set variable so we can toggle toolbar etc
  smallScreen.value = ww.value <= UI_SHELL_BREAKPOINT ? true : false;
  if (!flowWrap.value.style) flowWrap.value.style = {};
  const hf = smallScreen.value ? FlowSpec.SHEIGHT : FlowSpec.LHEIGHT;
  console.log("HF:", hf);
  flowWrap.value.style.height = String(wh.value * hf) + "px";

  flowLoaded.value = true;

  // subscribe on triggerstory
  eventBus.on(Signals.TRIGGERSTORY, async () => {
    const ids = await userStore.getFlowids();
    console.log("Stored ids:", ids);
    if (userStore.hasStarter()) {
      startStory();
    }
  });

  // subscribe on the manual download bridge signal (payload {id, url})
  eventBus.on(Signals.URLOADPREFIX, async (data: { id: string; url: string }) => {
    console.log("on bridge download:", data);
    await openIframe(data.url, data.id);
    setTimeout(closeIframe, UI_IFRAME_CLOSE_WAIT_MS);
  });

  // subscribe to resize
  eventBus.on(Signals.RESIZE, async () => {
    console.log("resize");
    await DelayTimer(UI_WAIT_MS2);
    pipeline.value?.fitToContent();
  });

  // subscribe to nodeanimate: a successful compute pulse — the DAG tracker
  // bumps the node's output version and re-derives the validity states
  eventBus.on(Signals.NODEANIMATE, async (id: string) => {
    console.log("animate", id);
    try {
      dag.pulse(id);
      pipeline.value?.beginPulse(id);
      await applyEdgeStyles();
      await dag.refresh();
      await applyEdgeStyles();
      console.log("Animated");
    } catch (e) {
      console.log("Node not there ...", id);
    }
  });

  //flowWrap.value.addEventListener("sel",()=>{console.log("sel")})
  //addEventListener("sel",flowWrap.value,(e)=>{console.log("sel",e)})
  eventBus.on("popUp", (data) => defaultPopupHandler(data));

});


const cfgValueFinish = (data: unknown, role?: string) => {
  cfgValueResult.value = { role: role ?? "button", data: data as any };
  cfgValueOpen.value = false;
  popover.value.open = false;
};

const cfgValueClosed = () => {
  if (cfgValueDone) {
    const done = cfgValueDone;
    cfgValueDone = null;
    done(cfgValueResult.value ?? { role: "backdrop", data: undefined });
    cfgValueResult.value = null;
  }
  popover.value.open = false;
};

const openCfgValuePopover = async (options: any, head = "") => {
  // set popup handler
  eventBus.off("popUp");
  eventBus.on("popUp", (data: unknown) => {
    console.log("Pop default signal:", data);
    const msg = data as { id: string; value?: string };
    switch (msg.id) {
      case "close":
        popover.value.dismiss(data, "button");
        break;
      case "cancel":
        popover.value.dismiss(data, "backdrop");
        break;
      default:
        console.log("Handle data here:", data);
    }
  });
  cfgValueResult.value = null;
  cfgValueKey.value++; // fresh popover state per open
  cfgValueOptions.value = options;
  cfgValueHead.value = head;
  cfgValueOpen.value = true;
  popover.value = { open: true, dismiss: cfgValueFinish };
  const x = await new Promise<PopResult>((resolve) => {
    cfgValueDone = resolve;
  });
  cfgValueOpen.value = false;
  eventBus.off("popUp");
  // restore default handler
  eventBus.on("popUp", (data: unknown) => defaultPopupHandler(data));
  return x;
};

const cfgSelectFinish = (data: unknown, role?: string) => {
  cfgSelectResult.value = { role: role ?? "button", data: data as any };
  cfgSelectOpen.value = false;
  popover.value.open = false;
};

const cfgSelectClosed = () => {
  if (cfgSelectDone) {
    const done = cfgSelectDone;
    cfgSelectDone = null;
    done(cfgSelectResult.value ?? { role: "backdrop", data: undefined });
    cfgSelectResult.value = null;
  }
  popover.value.open = false;
};

const openCfgSelectPopover = async (options: any, head = "") => {
  // set popup handler
  eventBus.off("popUp");
  eventBus.on("popUp", (data: unknown) => {
    console.log("Pop default signal:", data);
    const msg = data as { id: string; value?: string };
    switch (msg.id) {
      case "close":
        popover.value.dismiss(data, "button");
        break;
      case "cancel":
        popover.value.dismiss(data, "backdrop");
        break;
      default:
        console.log("Handle data here:", data);
    }
  });
  cfgSelectResult.value = null;
  cfgSelectKey.value++; // fresh popover state per open
  cfgSelectOptions.value = options;
  cfgSelectHead.value = head;
  cfgSelectOpen.value = true;
  popover.value = { open: true, dismiss: cfgSelectFinish };
  const x = await new Promise<PopResult>((resolve) => {
    cfgSelectDone = resolve;
  });
  cfgSelectOpen.value = false;
  eventBus.off("popUp");
  // restore default handler
  eventBus.on("popUp", (data: unknown) => defaultPopupHandler(data));
  return x;
};

const cfgMixedFinish = (data: unknown, role?: string) => {
  cfgMixedResult.value = { role: role ?? "button", data: data as any };
  cfgMixedOpen.value = false;
  popover.value.open = false;
};

const cfgMixedClosed = () => {
  if (cfgMixedDone) {
    const done = cfgMixedDone;
    cfgMixedDone = null;
    done(cfgMixedResult.value ?? { role: "backdrop", data: undefined });
    cfgMixedResult.value = null;
  }
  popover.value.open = false;
};

const openCfgMixedPopover = async (options: any, head = "") => {
  // set popup handler
  eventBus.off("popUp");
  eventBus.on("popUp", (data: unknown) => {
    console.log("Pop default signal:", data);
    const msg = data as { id: string; value?: string };
    switch (msg.id) {
      case "close":
        popover.value.dismiss(data, "button");
        break;
      case "cancel":
        popover.value.dismiss(data, "backdrop");
        break;
      default:
        console.log("Handle data here:", data);
    }
  });
  cfgMixedResult.value = null;
  cfgMixedKey.value++; // fresh popover state per open
  cfgMixedOptions.value = options;
  cfgMixedHead.value = head;
  cfgMixedOpen.value = true;
  popover.value = { open: true, dismiss: cfgMixedFinish };
  const x = await new Promise<PopResult>((resolve) => {
    cfgMixedDone = resolve;
  });
  cfgMixedOpen.value = false;
  eventBus.off("popUp");
  // restore default handler
  eventBus.on("popUp", (data: unknown) => defaultPopupHandler(data));
  return x;
};

const ctxFinish = (data: unknown, role?: string) => {
  ctxResult.value = { role: role ?? "button", data: data as any };
  ctxOpen.value = false;
  popover.value.open = false;
};

const ctxClosed = () => {
  if (ctxDone) {
    const done = ctxDone;
    ctxDone = null;
    done(ctxResult.value ?? { role: "backdrop", data: undefined });
    ctxResult.value = null;
  }
  popover.value.open = false;
};

// peek preview (general feature, owner request 2026-12-13 after the agent
// peek_dataset): read-only tabular dialog for source nodes and edges — an
// edge shows the data its source node puts on the wire (<= 5 rows). Reads
// never journal and never change the design.
const peekOpen = ref(false);
const peekTitle = ref("");
const peekCols = ref<string[]>([]);
const peekRows = ref<Array<Record<string, unknown>>>([]);
function openPeek(
  title: string,
  data: { id: string | number; columns: string[]; rows: unknown[] } | null
) {
  console.log(
    "peek:",
    title,
    "->",
    data ? `${data.columns.length} cols / ${data.rows.length} rows (id ${String(data.id)})` : "NO DATA"
  );
  peekTitle.value = i18n.global.t("flow.peek.head") + " · " + title;
  peekCols.value = data?.columns ?? [];
  peekRows.value = (data?.rows ?? []) as Array<Record<string, unknown>>;
  peekOpen.value = true;
}
function peekEdgeFrom(edgeId: string): string | null {
  const edge = (pipeline.value?.getEdges() ?? []).find((e) => String(e.id) === String(edgeId));
  return edge ? String(edge.from) : null;
}

const openCtxPopover = async (options: any, head = "") => {  ctxResult.value = null;
  ctxChoices.value = options;
  ctxHead.value = head;
  ctxOpen.value = true;
  popover.value = { open: true, dismiss: ctxFinish };
  const x = await new Promise<PopResult>((resolve) => {
    ctxDone = resolve;
  });
  ctxOpen.value = false;
  return x;
};

//const openInputSel = async (ev: Event) => {
const inputselFinish = (data: unknown, role?: string) => {
  inputselResult.value = { role: role ?? "button", data: data as any };
  inputselOpen.value = false;
  popover.value.open = false;
};

// explicit Cancel action of the port-choice widget: resolves without a
// port (no edge wired); the widget ignores outside clicks by design
const inputselDismiss = () => {
  inputselFinish(undefined, "backdrop");
};

const inputselClosed = () => {
  if (inputselDone) {
    const done = inputselDone;
    inputselDone = null;
    done(inputselResult.value ?? { role: "backdrop", data: undefined });
    inputselResult.value = null;
  }
  popover.value.open = false;
};

const openInputSel = async (ports: Record<string, unknown>) => {
  inputselResult.value = null;
  inputselPorts.value = ports;
  // distinct step: mount the widget only after the drop tap's synthesized
  // click has been fully dispatched — that click must dismiss nothing
  // (touch click events land after pointerup, i.e. after edgeTarget fires)
  await new Promise((r) => setTimeout(r, UI_WAIT_MS3));
  inputselOpen.value = true;
  popover.value = { open: true, dismiss: inputselFinish };
  const x = await new Promise<PopResult>((resolve) => {
    inputselDone = resolve;
  });
  inputselOpen.value = false;
  return x;
};

const nodeFinish = (data: unknown, role?: string) => {
  nodeResult.value = { role: role ?? "button", data: data as any };
  nodeOpen.value = false;
  popover.value.open = false;
};

const nodeClosed = () => {
  if (nodeDone) {
    const done = nodeDone;
    nodeDone = null;
    done(nodeResult.value ?? { role: "backdrop", data: undefined });
    nodeResult.value = null;
  }
  popover.value.open = false;
};

const handleNodeDismiss = (payload?: unknown) => {
  nodeFinish(payload, "button");
};

const handleImportDismiss = (payload?: unknown, role?: string) => {
  if (!importOpen.value) {
    return;
  }
  importOpen.value = false;
  popover.value.open = false;
};

const importClosed = () => {
  if (popover.value.open) {
    popover.value.open = false;
  }
};

const openNodeSel = async () => {
  nodeResult.value = null;
  nodeOpen.value = true;
  popover.value = { open: true, dismiss: nodeFinish };
  const x = await new Promise<PopResult>((resolve) => {
    nodeDone = resolve;
  });
  nodeOpen.value = false;
  console.log(x);
  console.log("Dismiss: ", x);
  if (x.role == "button") {
    const nt = x.data as string;
    console.log("Type from popup:", nt);
    // find node
    return nt;
  } else {
    return "";
  }
};

const openPopover = async (ev: Event) => {
  // create dummy dataframe for test
  const df = new DataFrame({
    x1: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    y1: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    z1: [
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
    ],
    x2: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    y2: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    z2: [
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
    ],
  });
  // test json to/ftom
  const dfj = df.toJSON(true);
  console.log("JSON:", dfj);
  const df2 = new DataFrame(dfj);
  df2.print();

  importDt.value = df;
  importOpen.value = true;
  popover.value = { open: true, dismiss: handleImportDismiss };
};

const createEvent = async () => {
  console.log("Create event");
  await openNodeSel();
};


// pan dims are 2000x1000. also size at zoom=1
// larger zoom size becomes smaller

function panLeft() {
  if (pipeline.value!.getView().translateX > UI_PAN_TRANSLATE_MIN) {
    pipeline.value?.pan(-UI_PAN_STEP, 0);
  }
  return pipeline.value?.getView();
}
function panRight() {
  if (pipeline.value!.getView().translateX < UI_PAN_TRANSLATE_MAX_X) {
    pipeline.value?.pan(UI_PAN_STEP, 0);
  }
  return pipeline.value?.getView();
}
function panDown() {
  if (pipeline.value!.getView().translateY < UI_PAN_TRANSLATE_MAX_Y) {
    pipeline.value?.pan(0, UI_PAN_STEP);
  }
  return pipeline.value?.getView();
}
function panUp() {
  if (pipeline.value!.getView().translateY > UI_PAN_TRANSLATE_MIN) {
    pipeline.value?.pan(0, -UI_PAN_STEP);
  }
  return pipeline.value?.getView();
}

function zoomIn() {
  pipeline.value?.zoomIn();
  return pipeline.value?.getView().scale;
}
function zoomOut() {
  pipeline.value?.zoomOut();
  return pipeline.value?.getView().scale;
}
function zoomFit() {
  // owner merge (2026-12-16): "zoom full" ARRANGES first — layered
  // placement (inputs left, displays right, processing between) on the
  // snap grid, then fits the view; the former separate arrange button is
  // gone. arrangeFlow itself ends with fitToContent.
  arrangeFlow();
  return pipeline.value?.getView().scale;
}
function extent() {
  return pipeline.value?.getViewRect();
}

async function removeFlowNode(id: string, actor: JournalActor | null = "user") {
  console.log("Remove node:", id);
  // capture the full undo snapshot BEFORE anything is torn down: instance
  // json, referencing edges, provider item (data!) and canvas position
  const idx = nodeList.value.findIndex((item) => item.id == id);
  if (idx == -1) {
    throw new Error("Invalid instance");
  }
  const instance = nodeList.value[idx];
  const snapshotEdges = (pipeline.value?.getEdges() ?? [])
    .filter((e) => e.from === id || e.to === id)
    .map((e) => ({
      id: String(e.id),
      from: e.from,
      to: e.to,
      toPort: e.toPort,
      label: e.label,
    }));
  const storedItems = providers.json().filter((i: any) => i.id === id);
  const nodeSnapshot: NodeSnapshot = {
    json: instance.json(),
    edges: snapshotEdges,
    storedItem: storedItems.length > 0 ? JSON.parse(JSON.stringify(storedItems[0])) : undefined,
    position: pipeline.value?.nodePos(id) ?? { x: 0, y: 0 },
  };
  if (actor !== null) {
    journal.recordRemove(actor, nodeSnapshot);
  }
  // edges to/from the node drop inside the canvas; the canvas reports each
  // via edge-removed (-> onEdgeRemoved) while the instances are still listed
  pipeline.value?.removeNode(id);
  if (instance.display) {
    emit("delViz", instance.id);
  }
  if (instance.type == NodeSpec.GEN) {
    // stop generators
    console.log("Stopping generator on ", instance.id);
    await instance.stop();
  }
  delete portState.value[id];
  nodeList.value.splice(idx, 1);
  // the tracker drops the node's bookkeeping and re-derives the downstream
  // states (its former feeds are gone — dependent nodes show the pause)
  dag.forget(id);
  dag.edgesChanged();
  await applyEdgeStyles();
}

// head line from nodeTypes definitions: localized label + classname + group
function nodeHead(instance: any): string {
  const defs: any = (nodeTypeDefs as any)[instance.classname] ?? {};
  const texts = defs[userStore.getLang()] ?? defs.en ?? {};
  const label = String(texts.label ?? instance.classname);
  const base = `${label} (${instance.classname})`;
  const groupKey = defs.group ? `flow.groups.${defs.group}` : "";
  const group = groupKey ? i18n.global.t(groupKey) : "";
  return group && !group.startsWith("flow.groups") ? `${base} · ${group}` : base;
}

async function configNode(instance: any) {
  console.log("Node config:", instance.id);
  console.log("Config:", instance.config);
  if (instance.config.pop === undefined) {
    console.log("No config");
    return;
  }
  // optional per-class hook (LoadExcel): sheets known -> selects prepared
  // before the dialog opens; failures must never block the dialog
  if (typeof (instance as any).prepareOptions === "function") {
    try {
      await (instance as any).prepareOptions(instance.config.options);
    } catch (e) {
      console.log("prepareOptions failed:", e);
    }
  }
  // capture the pre-change options so the journal can restore them on undo
  const prevOptions = JSON.parse(JSON.stringify(instance.config.options ?? []));
  let config: any = {};
  switch (instance.config.pop) {
    case "value":
      config = await openCfgValuePopover(instance.config.options, nodeHead(instance));
      if (config.role == "button") {
        config = JSON.parse(config.data.value);
        console.log("Updating instance with ", config);
        instance.configure(config); // value array
        journal.recordConfigure("user", instance.id, prevOptions);
        // configured node may resolve its own needs-config pause and its
        // downstream continues (pipeline-dag tracking)
        dag.configChanged(instance.id);
        await applyEdgeStyles();
      }
      break;
    case "select":
      config = await openCfgSelectPopover(instance.config.options, nodeHead(instance));
      if (config.role == "button") {
        config = config.data.value;
        console.log("Updating instance with ", config);
        instance.configure(config); // value array
        journal.recordConfigure("user", instance.id, prevOptions);
        dag.configChanged(instance.id);
        await applyEdgeStyles();
      }
      break;
    case "mixed":
      console.log(instance.config.options);
      config = await openCfgMixedPopover(instance.config.options, nodeHead(instance));
      if (config.role == "button") {
        config = config.data.value;
        console.log("Updating instance with ", config);
        instance.configure(config); // value array
        journal.recordConfigure("user", instance.id, prevOptions);
        dag.configChanged(instance.id);
        await applyEdgeStyles();
      }
      break;
    default:
      throw new Error("Invalid config pop");
  }
  //const url = "https://raw.githubusercontent.com/digital-codes/datencafe/main/public/data/d3-date-sample.csv"
  //const url = "https://transparenz.karlsruhe.de/dataset/cc50eb96-6c3d-4d6f-9dcd-c56c4969ff59/resource/565c1c6e-a50c-46d2-8638-22896d21096f/download/altersstruktur-der-bevolkerung-unter-3-jahrige-nach-geschlecht.csv"
  //await instance.load(url)
}

// shared node-creation path: instance + canvas placement + viz + list.
// Used by the toolbar (user) and the agent's addNode tool (agent).
// Returns the new instance or null when the type is unknown.
async function createFlowNode(
  nodeType: string,
  actor: JournalActor | null = "user",
  position?: { x: number; y: number }
) {
  // hard id/n uniqueness: imports/undo can collide with the blind counter
  const proposed = "N" + String(nextNode.value++);
  const free = uniqueIdWithin(nodeList.value.map((n) => n.id), proposed);
  const newId = free.id;
  if (free.changed) {
    console.log("node id collision:", proposed, "->", newId);
    nextNode.value = Math.max(nextNode.value, Number(newId.replace(/^N/, "")) + 1);
  }
  const nodeIcon = nodeTypeDefs[nodeType]?.thumb;
  const instance: any = await nodeFactory(newId, nodeTypeDefs[nodeType]);
  const place = position ?? centrePlacement(pipeline.value?.getViewRect() ?? { x1: 0, y1: 0, w: 400, h: 300 }, nextInsertedX.value++);
  const visual = nodeVisuals(instance.type);
  const cfg: NodeConfig = {
    id: newId,
    x: place.x,
    y: place.y,
    size: visual.size,
    shape: visual.pipes,
    borderColor: visual.border,
    label: newId,
    outputKind: catalogOutKind(nodeType),
    inputs: canvasInputs(nodeType, instance.ports as string[]),
  };
  if (nodeIcon) cfg.icon = nodeIcon;
  pipeline.value?.addNode(cfg);
  portState.value[newId] = Object.fromEntries(
    (instance.ports as string[]).map((p: string) => [p, false])
  );
  console.log("New node:", newId);
  // check if we need to create a new diagram element
  if (instance.display) {
    emit("addViz", { id: instance.id, name: instance.name, type: instance.type });
  }
  // add to list
  nodeList.value.push(instance);
  if (actor !== null) {
    journal.recordAdd(actor, newId);
  }
  return instance;
}

async function newNode() {
  console.log("Add node");
  const nodeType = await openNodeSel();
  if (nodeType == "") {
    console.log("Cancelled.");
    return;
  }
  console.log("Type selected:", nodeType);
  try {
    await createFlowNode(nodeType, "user");
  } catch (err) {
    alert("Invalid instance:" + (err as Error).message);
    clearFlow();
    return;
  }
}

function defaultPopupHandler(data: unknown) {
  console.log("on PopUp:", data);
  // test if we can do something else while popover is active ..
  // allow to close on specific return value. only if open
  if (popover.value.open) {
    popover.value.dismiss(data, "button");
  }
}

function loadFlow() {
  console.log("Load flow");
  fileInput.value.click();
}

async function handleFlowUpload(event: Event) {
  const files = (event.target as HTMLInputElement).files!;
  console.log("Files loaded:", files.length);
  console.log(files[0]);
  // Do something with the uploaded files
  const reader = new FileReader();
  reader.onload = async () => {
    const text = reader.result;
    //const df = new DataFrame(text, { delimiter: delimiter.value });
    //dataframe.value = df;
    const design = JSON.parse(text as string);
    console.log("design loaded:", design);
    const flow = await initFlow(design);
    if (flow == false) {
      clearFlow();
    }
  };
    // readAsText returns void — the onload handler above does the work
    // (stray `await` dropped, lint-flags triage 2026-12-17 / todo item 2)
    reader.readAsText(files[0]);
  }

// class information for document validation: nodeTypes.json knows every
// implemented classname (the ports live in the class constructors, so the
// edge toPort check runs against instance.ports during instantiation)
const designClassInfo: Record<string, DesignClassInfo> = Object.fromEntries(
  Object.keys(nodeTypeDefs).map((k) => [k, {}])
);

async function initFlow(design: any) {
  // ---- validation and migration happen before anything mutates the
  // workspace, so a refused document leaves the current design unchanged
  let doc: any = design;
  if (design?.version === "0.7") {
    // one-shot in-memory migration of the cytoscape-shaped flow (phase 04
    // format); the migrated document is never written back as 0.7
    try {
      doc = migrateV07toV08(design);
      console.log("Migrated design 0.7 -> " + DESIGN_VERSION);
    } catch (e) {
      alert("Import failed: " + (e as Error).message);
      return false;
    }
  }
  const issues = validateDesign(doc, designClassInfo);
  if (issues.length > 0) {
    const errors = issues.filter((i) => i.severity === "error");
    for (const i of issues) {
      console.log(
        "Design " + i.severity + " [" + i.section + "]: " + i.message
      );
    }
    if (errors.length > 0) {
      alert(
        "Import refused.\n" +
          errors.map((e) => "[" + e.section + "] " + e.message).join("\n")
      );
      return false;
    }
  }
  const flowEdges = doc.flow.edges as PipeEdge[];
  // pre-import journal snapshot: the live workspace as it is right now
  // (validation passed, nothing has been mutated yet)
  const preImport = await captureLiveDesign();
  // set next id
  nextNode.value = doc.next;
  // set story
  const story = doc.story;
  await userStore.setTitle(story.title);
  await userStore.setAuthor(story.author);
  await userStore.setDate(story.date);
  await userStore.setEmail(story.email);
  await userStore.setLink(story.link);
  await userStore.setCategory(story.category);
  await userStore.setTags(story.tags);
  await userStore.setText(story.text);
  userStore.resetAgentTasks(); // project switch: the story tasks reset (the imported file keeps its own list)
  resetAgentPane(); // design import: the agent pane starts a fresh conversation

  // set flow (0.8 dataPipes-native graph shape, see designDoc; stored
  // visuals are applied, the per-node loop below re-styles known classes
  // from the class defs)
  try {
    pipeline.value?.fromJSON({
      nodes: (doc.flow.nodes as any[]).map(
        (n: any): NodeConfig => ({
          id: n.id,
          x: n.position?.x ?? 0,
          y: n.position?.y ?? 0,
          label: n.id,
          size: 30, // per-node style loop applies the class-derived size
          ...(n.visuals?.shape ? { shape: n.visuals.shape } : {}),
          ...(n.visuals?.border ? { borderColor: n.visuals.border } : {}),
          ...(n.visuals?.icon ? { icon: n.visuals.icon } : {}),
        })
      ),
      edges: flowEdges.map(
        (e: any): EdgeConfig => ({
          id: e.id,
          from: e.from,
          to: e.to,
          ...(e.toPort !== undefined ? { toPort: e.toPort } : {}),
          ...(e.label !== undefined && e.label !== "" ? { label: e.label } : {}),
        })
      ),
    });
    console.log("Setting flow HTTP_OK");
    pipeline.value?.fitToContent();
  } catch (e) {
    console.log("Setting flow failed:", (e as Error).message);
    return false;
  }
  try {
    await providers.init(doc.data);
    console.log("Setting data HTTP_OK");
  } catch (e) {
    console.log("Setting data failed:", (e as Error).message);
    return false;
  }
  const consentOk = await userStore.getConsent();
  try {
    // dependency-ordered instantiation: nodes that depend on the schema or
    // data of upstream nodes are configured only after them, whatever order
    // the document lists them in (cycle members keep document order; the
    // deferred-configuration mechanism in the node classes keeps them safe)
    const orderedNodes = topoOrder<any>(doc.nodes, flowEdges);
    for (const n of orderedNodes) {
      console.log("Node:", n.id, n.classname);
      // create the class instance
      try {
        const instance: any = await nodeFactory(n.id, nodeTypeDefs[n.classname]);
        console.log("instance:", instance);
        if (instance.consent && !consentOk) {
          alert("Flow needs GDPR/DSGVO consent. Go to settings!");
          return false;
        }
        if (instance.display) {
          await emit("addViz", {
            id: instance.id,
            name: instance.name,
            type: instance.type,
          });
        }
        // edges into this node must use ports the class actually declares
        // (nodeTypes.json carries no ports, so this is the real check)
        const incoming = flowEdges.filter((e: any) => e.to === n.id);
        for (const e of incoming) {
          if (
            e.toPort !== undefined &&
            !(instance.ports as string[]).includes(e.toPort)
          ) {
            throw new Error(
              'Edge "' +
                e.id +
                '" uses port "' +
                e.toPort +
                '" which node "' +
                n.id +
                '" (' +
                n.classname +
                ") does not declare"
            );
          }
        }
        // visuals on the canvas (shape/border/icon from the node type) and
        // port occupancy seeded from the imported edges
        const visual = nodeVisuals(instance.type);
        const thumb = nodeTypeDefs[n.classname]?.thumb;
        if (!pipeline.value?.hasNode(n.id)) {
          // defensive: instance without a graph node (hand-written design)
          const view = pipeline.value?.getViewRect() ?? { x1: 0, y1: 0, w: 400, h: 300 };
          const place = centrePlacement(view, 0);
          const nodeCfg: NodeConfig = {
            id: n.id, x: place.x, y: place.y, size: visual.size,
            shape: visual.pipes, borderColor: visual.border, label: n.id,
            outputKind: catalogOutKind(n.classname),
            inputs: canvasInputs(n.classname, instance.ports as string[]),
          };
          if (thumb) nodeCfg.icon = thumb;
          pipeline.value?.addNode(nodeCfg);
        } else {
          const styles: Partial<NodeConfig> = {
            shape: visual.pipes,
            borderColor: visual.border,
            size: visual.size,
            label: n.id,
            outputKind: catalogOutKind(n.classname),
            inputs: canvasInputs(n.classname, instance.ports as string[]),
          };
          if (thumb) styles.icon = thumb;
          pipeline.value?.modifyNodeStyle(n.id, styles);
        }
        portState.value[n.id] = portsMap(instance.ports as string[], n.id, incoming);
        // configure + specs restore: the serialised specs mean the first
        // update finds the input schema already set and does not rebuild
        // (and thereby not reset) the saved options when nothing changed
        instance.config = n.config;
        if (Array.isArray(n.specs)) {
          instance.specs = n.specs;
        }
        // a configuration loaded from the store activates the node at once
        // (visualization nodes otherwise wait for an explicit configure)
        if (n.config?.options?.length > 0) {
          instance.configured = true;
        }
        // FIXME check running state on generator
        if (instance.type == NodeSpec.GEN && instance.classname != "realtime") {
          // realtime never auto-connects on import (phase 05 spec): the
          // stored config is restored, the user connects explicitly
          const runIdx = instance.config.options.findIndex((item: any) => {
            return item.id == "run";
          });
          if (runIdx == -1) throw new Error("Invalid config at run");
          if (parseInt(instance.config.options[runIdx].value) != 0) {
            //console.log("Starting generator on ", instance.id);
            instance.run();
          }
        }
        // signalling (sigs are optional in a validated document)
        for (const s of n.sigs ?? []) {
          //n.sigs.forEach(async (s) => {
          //console.log("Signal on for ", s);
          await instance.msgOn(s.signal, s.port);
        }
        // add to list
        nodeList.value.push(instance);
      } catch (e) {
        console.log(
          "Instance constructor failed:",
          (e as Error).message,
          n.id,
          n.classname
        );
        return false;
      }
    }
    console.log("Nodes created: ", nodeList.value.length);
  } catch (e) {
    console.log("Setting nodes failed:", (e as Error).message);
    return false;
  }
  // every instantiation step above was awaited and the node list is
  // dependency-ordered, so the old blanket DelayTimer(1000) race is gone;
  // only the small per-root settle delays remain for event propagation
  const roots = await providers.getLoadedRoots();
  //console.log("Roots:",roots)
  for (const n of roots) {
    //console.log("Root id:",n.id)
    const signal = Signals.UPDPREFIX + n.id;
    await eventBus.emit(signal);
    await DelayTimer(50);
  }
  // journal: the import as ONE snapshot entry (undo clears the workspace and
  // re-imports the captured pre-import design)
  journal.recordImport("user", { design: preImport });
  // derived validity settle: sources with data are valid, everything
  // downstream starts stale and the tracker percolates configured chains
  dag.resetAll();
  await applyEdgeStyles();
  await dag.refresh();
  await applyEdgeStyles();
  return true;
}


// pane session reset (agent-pane-reset-scope-chips): the agent
// conversation belongs to the current flow design — clearing or loading a
// design starts a fresh session (the store reset aborts an in-flight run
// first, clears messages/plan/trace and the search filters, and flips the
// greeting back so the pane greets afresh)
function resetAgentPane(): void {
  useAgent().reset();
  searchFilters().clear();
}

async function clearFlow(resetJournal: boolean = true) {
  console.log("Clear flow");
  userStore.resetAgentTasks(); // project erased: the story tasks reset
  resetAgentPane();
  // silent canvas reset (no per-edge events; messaging is cleared below)
  pipeline.value?.clear();
  portState.value = {};
  dag.resetAll();
  // clear storage
  providers.clear();
  // remove node messaging
  console.log("also remove charts");
  for (const n of nodeList.value) {
    // remove listeners
    n.signals.forEach((s: { signal: string }) => n.msgOff(s.signal));
    // remove charts
    if (n.display) {
      emit("delViz", n.id);
    }
    if (n.type == NodeSpec.GEN) {
      const runIdx = n.config.options.findIndex((item: any) => {
        return item.id == "run";
      });
      if (runIdx == -1) throw new Error("Invalid config at run");
      if (parseInt(n.config.options[runIdx].value) != 0) {
        console.log("Stopping generator on ", n.id);
        n.stop();
      }
    }
  }
  // remove all nodes
  nodeList.value = [];
  // clear story
  await userStore.clearStory();
  console.log(userStore.getStory());
  // a user-initiated clear invalidates the journal (the undone entries
  // reference dead nodes). The journal's own undo path calls clearFlow(false),
  // so its snapshot restore is never reset mid-undo.
  if (resetJournal) journal.reset();
}

async function screenShot() {
  console.log("Screenshot");
  pipeline.value?.fitToContent();
  // screenshot renders in the LIGHT palette (downloaded artifact, white bg)
  scrotData.value = exportPngLight({
    bg: "#ffffff",
    maxWidth: 1920,
  });
  await DelayTimer(UI_WAIT_MS);
  await scrotDown.value.click();
}

// journal executor: the DesignExecutor implementation over the existing
// validated WorkFlow paths. Registered at setup — the page owns the graph;
// the journal (agent tools + undo button) calls only these operations.
// Undo paths pass no journal-actor so inverses are never re-recorded.
async function reAddNode(node: NodeSnapshot): Promise<boolean> {
  try {
    const json = node.json as any;
    // hard id uniqueness: undo must RESTORE the captured id; if a live
    // node already owns it (import/counter reuse), the restoration is a
    // hard refusal (journal reports the drift) — never a rename
    if (nodeList.value.some((n) => n.id == json.id)) {
      console.log("reAddNode: id already in use:", json.id);
      return false;
    }
    const instance: any = await nodeFactory(json.id, nodeTypeDefs[json.classname]);
    instance.config = json.config;
    instance.specs = json.specs ?? [];
    if (Array.isArray(json.sigs)) {
      for (const s of json.sigs) {
        await instance.msgOn(s.signal, s.port);
      }
    }
    if (instance.config?.options?.length > 0) {
      instance.configured = true;
    }
    // visuals on the canvas at the captured position
    const visual = nodeVisuals(instance.type);
    const thumb = nodeTypeDefs[json.classname]?.thumb;
    const pos = node.position ?? { x: 0, y: 0 };
    const nodeCfg: NodeConfig = {
      id: json.id,
      x: pos.x,
      y: pos.y,
      size: visual.size,
      shape: visual.pipes,
      borderColor: visual.border,
      label: json.id,
      outputKind: catalogOutKind(json.classname),
      inputs: canvasInputs(json.classname, instance.ports as string[]),
    };
    if (thumb) nodeCfg.icon = thumb;
    pipeline.value?.addNode(nodeCfg);
    portState.value[json.id] = Object.fromEntries(
      (instance.ports as string[]).map((p: string) => [p, false])
    );
    if (instance.display) {
      emit("addViz", {
        id: instance.id,
        name: instance.name,
        type: instance.type,
      });
    }
    // restore the captured store item (offline: no refetch)
    if (node.storedItem) {
      providers.pushItem(node.storedItem as any);
    }
    // replay the captured edges
    for (const e of node.edges ?? []) {
      await wireEdge(
        { from: e.from, to: e.to, toPort: e.toPort ?? "A", label: e.label },
        null
      );
    }
    nodeList.value.push(instance);
    console.log("Journal: node restored:", json.id);
    return true;
  } catch (e) {
    console.log("Journal: node restore failed:", (e as Error).message);
    return false;
  }
}

journal.registerExecutor({
  async addNode(spec: { node: import("@/services/journal").NodeSnapshot }) {
    return await reAddNode(spec.node);
  },
  async configureNode(spec: { id: string; options: unknown[] }) {
    const inst = nodeList.value.find((n) => n.id == spec.id);
    if (!inst) return false;
    // restore the captured options wholesale, then run the app's own
    // configure path (index-aligned values) so data recomputes.
    // Same width contract as configNode(): pop "value" classes take the
    // plain value array, "mixed"/"select" classes take the JSON string.
    (inst as any).config = { ...(inst as any).config, options: JSON.parse(JSON.stringify(spec.options)) };
    const values = ((inst as any).config.options ?? []).map((o: any) => o.current ?? o.value ?? "");
    const payload = (inst as any).config?.pop === "value" ? values : JSON.stringify(values);
    try {
      await (inst as any).configure(payload);
    } catch (e) {
      console.log("Journal: configure restore failed:", (e as Error).message);
      return false;
    }
    return true;
  },
  async connectNode(edge: import("@/services/journal").JournalEdge) {
    const edgeId = await wireEdge(
      { from: edge.from, to: edge.to, toPort: edge.toPort ?? "A", label: edge.label },
      null
    );
    return edgeId !== null;
  },
  async removeNode(spec: { id: string }) {
    try {
      await removeFlowNode(spec.id, null);
      return true;
    } catch (e) {
      console.log("Journal: node removal failed:", (e as Error).message);
      return false;
    }
  },
  async removeEdge(spec: { id: string }) {
    const exists = (pipeline.value?.getEdges() ?? []).some((e) => String(e.id) === String(spec.id));
    if (!exists) return false;
    await pipeline.value?.removeEdgeById(spec.id);
    // canvas reports removal (-> onEdgeRemoved handles port/signalling cleanup)
    return true;
  },
  async clearWorkspace(): Promise<boolean> {
    // undo path: keep the journal (the reversal entry is appended after)
    await clearFlow(false);
    return true;
  },
  async importSnapshot(spec: { design: unknown }) {
    const ok = await initFlow(spec.design);
    if (!ok) {
      // failed restore: clear to avoid a half-configured state
      await clearFlow(false);
      return false;
    }
    return true;
  },
});

// design-operations sink for the agent tools (reads; the validated writes
// reuse wireEdge/removeFlowNode/createFlowNode/configure with the agent
// actor, so the journal records agent-labelled entries like manual ones)

// two-tier model catalog closure (shared by the sink's getCatalog/getClass)
const catalogMethods = (() => {
  const catalogEntries = (classid?: string, detail = false) => {
    // two-tier model catalog (2026-12-21): the digest answer carries
    // BRIEF lines (short info, no fn:) so the anchor and the tool result
    // fit the context budget; getClass(classid) (and getCatalog with the
    // optional classid) answers ONE class with the FULL fn: contract
    // (420 bound) once it is selected for planning
    const INPUT_PORTS: Record<string, string[]> = {
      loadcsv: [], loadjson: [], loadgeo: [], loadexcel: [], loadtext: [], loadshapezip: [], loadwfs: [],
      randomgen: [], realtime: [],
      datainfo: ["A"], tableplot: ["A"], wordcloud: ["A"], lineplot: ["A"], barplot: ["A"],
      scatterplot: ["A"], histoplot: ["A"], linregress: ["A"],
      kmeanscluster: ["A"], pointmap: ["A"], pyramidplot: ["A"],
      addrows: ["A", "B"], joindata: ["A", "B"],
      renamecols: ["A"], grpitems: ["A"], aggvalues: ["A"], bagofwords: ["A", "B"], selrows: ["A", "B"], selvalues: ["A"],
      geocreate: ["A", "B"], gpcopy: ["A"], gpmerge: ["A", "B"], geoappend: ["A", "B"],
    };
    const all = Object.entries(nodeTypeDefs)
      .filter(([, defs]) => (defs as any).implemented !== false)
      .map(([id, defs]) => {
        const texts = ((defs as any).en ?? (defs as any)[userStore.getLang()] ?? {}) as {
          label?: string;
          info?: string;
        };
        const inKinds = (defs as any).in as Record<string, string> | undefined;
        return {
          id,
          group: String((defs as any).group ?? ""),
          display: (defs as any).display === true,
          label: String(texts.label ?? id),
          info: boundCatalogInfo(String(texts.info ?? "")),
          fn: boundCatalogFunction((defs as any).function as string | undefined),
          inputs: (INPUT_PORTS[id] ?? []).map((p) => ({
            id: p,
            ...(inKinds?.[p] ? { kind: inKinds[p] } : {}),
          })),
          out: catalogOutKind(id),
        };
      });
    if (classid !== undefined && classid !== "") {
      const hit = all.find((e) => e.id === classid);
      if (!hit) {
        throw new Error(
          `unknown class "${classid}" — registered: ${all.map((e) => e.id).join(", ")}`
        );
      }
      return { classnames: [{ ...hit, function: hit.fn }] };
    }

    // digest answer: BRIEF — short info, the fn: contract rides the
    // per-class detail fetch (boundCatalogBrief caps at 110 chars)
    return {
      classnames: all.map((e) => ({
        id: e.id,
        group: e.group,
        display: e.display,
        label: e.label,
        info: boundCatalogBrief(e.info),
        inputs: e.inputs,
        out: e.out,
      })),
    };
  };
  return {
    getCatalog: (classid?: string) => catalogEntries(classid),
  };
})();

designOps.register({
  async addNode(type: string, actor: JournalActor = "agent"): Promise<string | null> {
    if (!nodeTypeDefs[type]) return null;
    const instance: any = await createFlowNode(type, actor);
    return instance.id;
  },
  async configureNode(id, currents, actor = "agent"): Promise<boolean> {
    const instance = nodeList.value.find((n) => n.id == id);
    if (!instance) return false;
    const liveOptions = instance.config?.options ?? [];
    const prevOptions = JSON.parse(JSON.stringify(liveOptions));
    // map the agent's {optionId -> value} onto the live option list
    const mapped = mapCurrents(liveOptions, currents);
    if (!mapped.ok) {
      console.log("DesignOps: invalid option for", id);
      return false;
    }
    (instance as any).config = { ...(instance as any).config, options: mapped.nextOptions };
    // width contract of the app's own popovers (configNode()): pop "value"
    // classes (randomgen, loadcsv, ...) take the plain value array,
    // "mixed"/"select" classes (charts, ...) take the JSON string
    const values = mapped.nextOptions.map((o: any) => o.current ?? o.value ?? "");
    const payload = (instance as any).config?.pop === "value" ? values : JSON.stringify(values);
    // configure() exceptions surface as-is (the model should see the real
    // cause, e.g. "Invalid config at run"); journaling only on success
    await (instance as any).configure(payload);
    journal.recordConfigure(actor, id, prevOptions);
    return true;
  },
  async connectNode(from, to, toPort, actor = "agent"): Promise<string | null> {
    // validate the port against the target class (toPort declaration check)
    const target = nodeList.value.find((n) => n.id == to);
    if (!target) return null;
    const declared = (target.ports as string[]) ?? [];
    const picked = validatePort(declared, portState.value[to], toPort);
    if (!picked.ok || !picked.port) return null;
    return await wireEdge({ from, to, toPort: picked.port }, actor);
  },
  async removeNode(id, actor = "agent"): Promise<boolean> {
    try {
      await removeFlowNode(id, actor);
      return true;
    } catch (e) {
      console.log("DesignOps: removal failed:", (e as Error).message);
      return false;
    }
  },
  async removeEdge(id, actor = "agent"): Promise<boolean> {
    // same contract as the manual edge removal: capture the edge for the
    // journal (undo re-adds it) before the pipeline drops it
    const edge = (pipeline.value?.getEdges() ?? []).find((e) => String(e.id) === String(id));
    if (!edge) return false;
    await pipeline.value?.removeEdgeById(String(id));
    journal.recordRemoveEdge(actor, {
      id: String(edge.id),
      from: edge.from,
      to: edge.to,
      toPort: edge.toPort,
      label: edge.label,
    });
    return true;
  },
  getState() {
    return {
      nodes: nodeList.value.map((inst: any) => {
        // captured node warnings ridegetState (read-only meta field): the
        // agent's read loop must see load-level refusals (loadjson vs
        // FeatureCollection -> loadgeo) to respect instead of hallucinating
        let warning: string | undefined;
        try {
          const wmeta = providers.getMeta(String(inst.id));
          if (wmeta?.warning) warning = String(wmeta.warning);
        } catch { /* no meta (node without stored data) */ }
        return {
          id: inst.id,
          classname: inst.classname,
          type: inst.type,
          display: !!inst.display,
          options: inst.config?.options ?? [],
          sigs: inst.signals,
          specs: inst.specs ?? [],
          ...(warning ? { warning } : {}),
        };
      }),
      edges: (pipeline.value?.getEdges() ?? []).map((e) => ({
        id: String(e.id),
        from: e.from,
        to: e.to,
        toPort: e.toPort,
        label: e.label,
      })),
      journal: journal.tail(8),
    };
  },
  getPreview(nodeId?: string) {
    const items = nodeId
      ? providers.json().filter((i: any) => i.id === nodeId)
      : providers.json();
    // bounded preview (spec: ≤10 items, ≤5 rows) is the app's read
    // CONTEXT contract, not a clip — cap-debug does NOT alert here
    // (owner 2026-12-21: "previewing 5 rows is not clipping")
    return items.slice(0, PREVIEW_NODE_ITEMS).map((i: any) => {
      const warning = (i.meta?.warning as string) ?? undefined;
      const data = i.data;
      if (Array.isArray(data)) {
        // tabular frame: rows are objects
        const rows = data.slice(0, PREVIEW_ROWS);
        return {
          id: i.id,
          columns: rows.length > 0 ? Object.keys(rows[0]) : [],
          rows,
          ...(warning ? { warning } : {}),
        };
      }
      if (data && typeof data === "object" && Array.isArray((data as any).features)) {
        // geo FeatureSet (FeatureCollection): the carried data is features,
        // not rows — preview the feature properties (bounded) so the peek
        // seam never claims "no data" while features are loaded (owner
        // live report 2026-12-13: loadgeo preview showed empty)
        const feats = ((data as any).features as Array<any>).slice(0, PREVIEW_GEO_ROWS);
        const rows = feats.map((f) => ({
          ...(f?.properties ?? {}),
          geometry: f?.geometry?.type ?? "?",
        }));
        const columns: string[] = [];
        for (const r of rows) {
          for (const k of Object.keys(r)) {
            if (!columns.includes(k) && columns.length < PREVIEW_COLUMNS) columns.push(k);
          }
        }
        return { id: i.id, columns, rows, ...(warning ? { warning } : {}) };
      }
      return { id: i.id, columns: [], rows: [], ...(warning ? { warning } : {}) };
    });
  },
  ...catalogMethods,
  getPorts(classname: string): string[] {
    // static default ports per class (loadcsv A, joindata A/B, ...);
    // classes export them from their constructor constants indirectly —
    // read from a live instance when available, else from classData defaults
    const live = nodeList.value.find((n) => n.classname === classname);
    return live ? ((live as any).ports as string[]) : [];
  },
});


// this way the computation is repeated always.
// compute only after button click
const downUrl = ref();
const downName = ref("")


// capture the live workspace as a 0.8 design document (buildFlowSection +
// per-node json incl. specs + store + story) — used for the journal's
// pre-import snapshot entry
async function captureLiveDesign(): Promise<import("@/services/designDoc").DesignDocV8> {
  const flowNodes = nodeList.value.map((inst) => {
    const visual = nodeVisuals(inst.type);
    const thumb = nodeTypeDefs[inst.classname]?.thumb ?? null;
    const pos = pipeline.value?.nodePos(inst.id) ?? { x: 0, y: 0 };
    return {
      id: inst.id,
      x: pos.x,
      y: pos.y,
      visual: { shape: visual.pipes, border: visual.border, icon: thumb },
      classname: inst.classname,
    };
  });
  const flowEdges = (pipeline.value?.getEdges() ?? []).map((e) => ({
    id: e.id as string,
    from: e.from,
    to: e.to,
    toPort: e.toPort as string | undefined,
    label: e.label ?? (e.toPort ? edgeTypeString(e.toPort) : ""),
  }));
  const flow = buildFlowSection(flowNodes, flowEdges);
  const nodes = [];
  for (const n of nodeList.value) {
    nodes.push(await n.json());
  }
  const data = await providers.json();
  const story = await userStore.getStory();
  return buildDesignDoc(flow, nodes, data, nextNode.value, story);
}


const urlComplete = ref(false);
const flowLink = ref();
const flowLinkSm = ref();
const flowLinkLg = ref();
const generateFlowUrl = async () => {
  if (nodeList.value.length == 0) {
    console.log("Flow empty");
    return "/#";
  }
  urlComplete.value = false;
  await DelayTimer(50);
  console.log("Save flow");

  // flow export in the 0.8 design document shape (deterministic, see
  // designDoc): visuals follow the class defs, port occupancy is derived
  // from the edges on import, instance info lives in the nodes section
  const flowNodes = nodeList.value.map((inst) => {
    const visual = nodeVisuals(inst.type);
    const thumb = nodeTypeDefs[inst.classname]?.thumb ?? null;
    const pos = pipeline.value?.nodePos(inst.id) ?? { x: 0, y: 0 };
    return {
      id: inst.id,
      x: pos.x,
      y: pos.y,
      visual: { shape: visual.pipes, border: visual.border, icon: thumb },
      classname: inst.classname,
    };
  });
  const graphEdges = pipeline.value?.getEdges() ?? [];
  const flowEdges = graphEdges.map((e) => ({
    id: e.id as string,
    from: e.from,
    to: e.to,
    toPort: e.toPort as string | undefined,
    label: e.label ?? (e.toPort ? edgeTypeString(e.toPort) : ""),
  }));
  const flow = buildFlowSection(flowNodes, flowEdges);
  //console.log("Flow",flow)
  const nodes = [];
  for (const n of nodeList.value) {
    nodes.push(await n.json());
  }
  //console.log("Nodes",nodes)
  const fullSize = await userStore.getFullsize();
  const data = await providers.json();
  if (!fullSize) {
    // delete all data
    for (const i in data) {
      data[i].data = {};
      data[i].loaded = false;
    }
  }
  // https://stackoverflow.com/questions/72997146/how-to-push-data-to-local-json-file-on-button-click-using-javascript
  try {
    const contentType = "application/json";
    const story = await userStore.getStory();
    console.log("Story:", story);
    const flowData = await JSON.stringify(
      {
        version: Version,
        flow: flow,
        nodes: nodes,
        data: data,
        next: nextNode.value,
        story: story,
      },
      null,
      2
    );
    const blob = await new Blob([flowData], { type: contentType });
    const newUrl = await window.URL.createObjectURL(blob);
    downName.value = "flow.json" // set name for flow
    await DelayTimer(50);
    downUrl.value = newUrl;
    //console.log("downurl updated");
    // Simulate a click on the download link
    await DelayTimer(UI_WAIT_MS);

    if (!smallScreen.value) {
      //console.log("Click Large")
      // document.getElementById("downRefLg").click()
      flowLinkLg.value.click();
    } else {
      //console.log("Click Small")
      // document.getElementById("downRefSm").click()
      flowLinkSm.value.click();
    }
    // flowLink.value.click();
  } catch (e) {
    console.log("Failed: ", (e as Error).message);
    return "/";
  }
};


// tooltips
const tooltipsOpen = ref(false);
const closeTooltips = () => {
  tooltipsOpen.value = false;
};
const openTooltips = () => {
  tooltipsOpen.value = true;
};
const toggleTooltips = () => {
  tooltipsOpen.value = !tooltipsOpen.value;
  console.log("Toggle:", tooltipsOpen);
};

// data upload
const dataFileInput = ref<any>(null); // button id
const dataFileTarget = ref<any>(null); // instance

async function handleDataUpload(event: Event) {
  const files = await (event.target as HTMLInputElement).files;
  if (!files || files.length < 1) return;
  // bridge convention first: datencafe-<nodeId>-<name> routes back to the
  // node that requested the manual download (no target picker)
  const parsed = parseBridgeName(files[0].name);
  if (parsed) {
    const idx = nodeList.value.findIndex((i) => i.id === parsed.nodeId);
    if (idx === -1) {
      alert("File could not be assigned: node " + parsed.nodeId + " is not in this flow");
      return;
    }
    console.log("Bridge upload routed to", parsed.nodeId);
    await nodeList.value[idx].upload(files);
    return;
  }
  await dataFileTarget.value.upload(files);
}

// data download
const dataDownLoad = ref();

async function downloadData(instance: DcNode) {
  // find source node via port A. assume we are on display node
  // with single input
  const src = instance.signals;
  if (src.length == 0) {
    alert("No data available");
    return;
  }
  // get first src
  const srcId = src[0].signal.split("-")[1];
  // read data
  if (!providers.exists(srcId)) throw new Error("Invalid ID");
  const dt = providers.getDataById(srcId);
  const meta = providers.getMeta(srcId);
  console.log("Meta:",meta)
  let df
  let contentType, dData, blob
  switch (meta.storagetype) {
    case StorageTypes.DATAFRAME:
      df = new DcNode.dfd.DataFrame(dt);
      // we can send csv or json
      try {
        // use selected node for filename
        DcNode.dfd.toCSV(df, {
          fileName: "datencafe-" + String(instance.id) + ".csv",
          download: true,
        });
      } catch (e) {
        alert("Sorry, download failed: " + String(e));
        return;
      }
      break;

      case StorageTypes.FEATURESET:
        try {
          contentType = 'application/json'
          dData = JSON.stringify(dt, null, 2)
          console.log("dt:",dData)
          blob = new Blob([dData], { type: contentType })
          downName.value = "datencafe-" + srcId + ".geojson" // set name for download
          downUrl.value = window.URL.createObjectURL(blob)
          await DelayTimer(UI_WAIT_MS);
          if (!smallScreen.value) {
            flowLinkLg.value.click();
          } else {
            flowLinkSm.value.click();
          }
        } catch (e) {
          alert("Sorry, download failed: " + String(e));
          return;
        }
      break;
    default:
      alert("Storagetype not implemented for download: " + meta.storagetype);
      return;
  }
}

// download ifram stuff
const wrapIframe = ref();
const iframeUrl = ref();
const showIframe = ref(false);
const linkIframe = ref();
const closeIframe = () => {
  showIframe.value = false;
  iframeUrl.value = "";
};
const iframeDownload = ref("");

const openIframe = async (url: string, nodeId = "") => {
  console.log("Bridge download for", nodeId, url);
  if (!bridgePayloadOk({ id: nodeId, url })) {
    // malformed payload (historical bare-string double-emits): ignore it
    // instead of clicking an undefined href — the object emit from
    // DcNode.fetchFile step 3 is the one that counts
    showIframe.value = false;
  } else {
    // tag the download with the requesting node so the bridge upload is
    // routed back automatically (datencafe-<nodeId>-<name>)
    const suggested = bridgeName(nodeId, url);
    iframeDownload.value = nodeId ? suggested : "";
    iframeUrl.value = url;
    showIframe.value = true;
    await DelayTimer(UI_WAIT_MS2);
    linkIframe.value.click();
    // upload hint (owner review obs. 5): the download alone left users
    // without the "what now" — name the node and the routed filename
    if (nodeId) {
      alert(
        `Bridge: download started. The file was suggested as "${suggested}" — upload it via node ${nodeId} (its upload/input) and the pipeline resumes automatically.`
      );
    }
  }
  await DelayTimer(UI_WAIT_MS5);
  return;
};

// settings
const openSettings = () => {
  console.log("Settings");
};

// dev-only HMR boundary: workspace modules keep module-scope singletons
// (providers netlist, journal) — the default in-place SFC patch clears the
// work pane but leaves orphaned display-pane visuals and stale netlist state
// (owner report 2026-12-19). A full reload resets the design netlist and
// both panes. Vite strips import.meta.hot from production builds.
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    window.location.reload();
  });
}
</script>

<template>
  <div style="display: none !important">
    <input
      ref="dataFileInput"
      type="file"
      style="display: none"
      @change="handleDataUpload"
    />
    <button>Upload File</button>
  </div>
  <div style="display: none !important">
    <a
      ref="dataDownLoad"
      href="#"
      download="datencafe.csv"
      style="display: none"
    ></a>
  </div>
  <div ref="wrapIframe" style="display: none !important">
    <div v-if="showIframe">
      <a :href="iframeUrl" :download="iframeDownload || undefined" target="_blank" ref="linkIframe"></a>
    </div>
  </div>
  <div ref="flowWrap" class="wrap">
    <input
      ref="fileInput"
      type="file"
      style="display: none"
      @change="handleFlowUpload"
    />
    <a
      ref="scrotDown"
      style="display: none"
      :href="scrotData ?? undefined"
      download="flow.png"
    ></a>

    <div v-if="!smallScreen" class="toolbar">
      <div id="helpRef" class="tb-actions start hide-sm-down question">
        <va-button preset="secondary" aria-label="tooltips" @click="toggleTooltips">
          <font-awesome-icon
            :icon="['fas', 'question']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions start hide-sm-down question">
        <va-dropdown
          v-model="settingsOpen"
          :trigger="'none'"
          placement="bottom-start"
          stick-to-edges
          :close-on-content-click="false"
          @close="settingsClosed"
        >
          <template #anchor>
            <va-button id="settingsRef" preset="secondary" aria-label="settings" @click="openSettingsPop">
              <font-awesome-icon
                :icon="['fas', 'gear']"
                size="2x"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <SettingsPopover signal="popUp" @dismiss="handleSettingsDismiss($event)" />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="zoom fit" @click="zoomFit">
          <font-awesome-icon
            :icon="['fas', 'expand']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="searchOpen"
          :trigger="'none'"
          placement="bottom-start"
          stick-to-edges
          :close-on-content-click="false"
        >
          <template #anchor>
            <va-button id="searchRef" preset="secondary" aria-label="find datasets" @click="searchOpen = !searchOpen">
              <font-awesome-icon
                :icon="['fas', 'magnifying-glass']"
                size="2x"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <DatasetSearchPopover />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="storyOpen"
          :trigger="'none'"
          placement="bottom-start"
          stick-to-edges
          :close-on-content-click="false"
          @close="storyClosed"
        >
          <template #anchor>
            <va-button id="storyRef" preset="secondary" aria-label="story" @click="openStoryPop">
              <font-awesome-icon
                :icon="['fas', 'pen-to-square']"
                size="2x"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <StoryPop signal="popUp" @dismiss="handleStoryDismiss($event)" />
          </div>
        </va-dropdown>
      </div>
      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="pdf" :disabled="false" @click="htmlDocs">
          <font-awesome-icon
            :icon="['fas', 'file-pdf']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="screenshot" :disabled="nodeList.length == 0" @click="screenShot">
          <font-awesome-icon
            :icon="['fas', 'image']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="clear flow" :disabled="nodeList.length == 0" @click="clearFlow">
          <font-awesome-icon
            :icon="['fas', 'trash-can']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="download flow" :disabled="nodeList.length == 0" @click="generateFlowUrl">
          <font-awesome-icon
            :icon="['fas', 'download']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
        <a
          style="display: none !important"
          id="downRefLg"
          ref="flowLinkLg"
          :download="downName"
          :href="downUrl"
        >
        </a>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="upload flow" :disabled="nodeList.length > 0" @click="loadFlow">
          <font-awesome-icon
            :icon="['fas', 'upload']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button id="newRef" preset="secondary" aria-label="new node" @click="newNode">
          <font-awesome-icon
            :icon="['fas', 'wand-magic-sparkles']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
    </div>
    <div v-if="smallScreen" class="toolbar-sm">
      <div class="tb-actions start question_sm">
        <va-button id="helpRef" preset="secondary" aria-label="tooltips" @click="toggleTooltips">
          <font-awesome-icon
            :icon="['fas', 'question']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
  <va-dropdown
    v-model="settingsOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    @close="settingsClosed"
  >
          <template #anchor>
            <va-button id="settingsRef" preset="secondary" aria-label="settings" @click="openSettingsPop">
              <font-awesome-icon
                :icon="['fas', 'gear']"
                size="xs"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <SettingsPopover signal="popUp" @dismiss="handleSettingsDismiss($event)" />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="zoom fit" @click="zoomFit">
          <font-awesome-icon
            :icon="['fas', 'expand']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="searchOpen"
          :trigger="'none'"
          placement="bottom-start"
          stick-to-edges
          :close-on-content-click="false"
        >
          <template #anchor>
            <va-button id="searchRef" preset="secondary" aria-label="find datasets" @click="searchOpen = !searchOpen">
              <font-awesome-icon
                :icon="['fas', 'magnifying-glass']"
                size="xs"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <DatasetSearchPopover />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="storyOpen"
          :trigger="'none'"
          placement="bottom-start"
          stick-to-edges
          :close-on-content-click="false"
          @close="storyClosed"
        >
          <template #anchor>
            <va-button id="storyRef" preset="secondary" aria-label="story" @click="openStoryPop">
              <font-awesome-icon
                :icon="['fas', 'pen-to-square']"
                size="xs"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <StoryPop signal="popUp" @dismiss="handleStoryDismiss($event)" />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="pdf" :disabled="false" @click="htmlDocs">
          <font-awesome-icon
            :icon="['fas', 'file-pdf']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="screenshot" :disabled="nodeList.length == 0" @click="screenShot">
          <font-awesome-icon
            :icon="['fas', 'image']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="clear flow" :disabled="nodeList.length == 0" @click="clearFlow">
          <font-awesome-icon
            :icon="['fas', 'trash-can']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="download flow" :disabled="nodeList.length == 0" @click="generateFlowUrl">
          <font-awesome-icon
            :icon="['fas', 'download']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
        <a
          style="display: none !important"
          id="downRefSm"
          ref="flowLinkSm"
          :download="downName"
          :href="downUrl"
        >
        </a>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="upload flow" :disabled="nodeList.length > 0" @click="loadFlow">
          <font-awesome-icon
            :icon="['fas', 'upload']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button id="newRef" preset="secondary" aria-label="new node" @click="newNode">
          <font-awesome-icon
            :icon="['fas', 'wand-magic-sparkles']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
    </div>

    <PipelineCanvas
      ref="pipeline"
      class="flow"
      @node-hold="onNodeHold"
      @edge-hold="onEdgeHold"
      @edge-target="onEdgeTarget"
      @edge-cancel="onEdgeCancel"
      @edge-removed="onEdgeRemoved"
      @edge-rejected="onEdgeRejected"
      @node-select="onNodeSelect"
      @up="onPointerUp"
    />
    <span class="flow-anchor" aria-hidden="true"></span>
  </div>

  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#settingsRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.settings") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#fitRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.fit") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#storyRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.story") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#pdfRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.pdf") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#captureRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.capture") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#trashRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.trash") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#downRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.down") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#upRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.up") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#newRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.new") }}</div>
  </va-dropdown>

  <va-dropdown
    v-model="cfgValueOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="cfgValueClosed"
  >
    <div class="pop-panel">
      <CfgValuePop :key="cfgValueKey" signal="popUp" :options="cfgValueOptions" :head="cfgValueHead" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="cfgSelectOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="cfgSelectClosed"
  >
    <div class="pop-panel">
      <CfgSelectPop :key="cfgSelectKey" signal="popUp" :options="cfgSelectOptions" :head="cfgSelectHead" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="cfgMixedOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="cfgMixedClosed"
  >
    <div class="pop-panel">
      <CfgMixedPop :key="cfgMixedKey" signal="popUp" :options="cfgMixedOptions" :head="cfgMixedHead" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="ctxOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    anchor-selector=".flow-anchor"
    @close="ctxClosed"
  >
    <div class="pop-panel">
      <CtxPopover signal="popUp" :options="ctxChoices" :head="ctxHead" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="inputselOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="inputselClosed"
  >
    <div class="pop-panel">
      <InputselPopover
        msg="Select Input"
        signal="popUp"
        :ports="inputselPorts"
        @dismiss="inputselDismiss"
      />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="nodeOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    anchor-selector="#newRef"
    @close="nodeClosed"
  >
    <div class="pop-panel">
      <NodesPopover msg="Select Input" signal="popUp" @dismiss="handleNodeDismiss($event)" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="importOpen"
    :trigger="'none'"
    placement="bottom-start"
    stick-to-edges
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="importClosed"
  >
    <div class="pop-panel">
      <ImportPopover msg="Select Option" :dt="importDt" @dismiss="handleImportDismiss($event)" />
    </div>
  </va-dropdown>
  <!-- peek panel: intentionally OUTSIDE any va-dropdown — dropdowns share
       the .flow-anchor (opening one closes the others); the peek preview
       must be independent and sit on top of the canvas/popover stack -->
  <PeekDialog v-model="peekOpen" :title="peekTitle" :columns="peekCols" :rows="peekRows" />
</template>

<style scoped>
.pop-panel {
  background-color: var(--dc-bg);
  border: 1px solid var(--dc-border);
  border-radius: 0.25rem;
  padding: 0.25rem;
  box-shadow: 0 0.25rem 0.5rem rgba(0, 0, 0, 0.12);
}

.pop-tip {
  background-color: var(--dc-bg-alt);
  border-radius: 8px;
  line-height: 1rem;
  overflow: clip;
  padding: 1rem;
}

.wrap {
  position: relative;
  background-color: var(--dc-bg-alt);
  height: 100%;
}

.toolbar {
  background: var(--dc-bg-alt);
  position: absolute;
  top: 0;
  left: 0;
  z-index: var(--z-canvas-overlay);
  border: 3px solid var(--dc-border);
  display: flex;
  align-items: center;
}

.toolbar-sm {
  background: var(--dc-surface, #fff);
  color: var(--dc-text, #000);
  position: absolute;
  top: 0;
  left: 0;
  z-index: var(--z-canvas-overlay);
  border: 3px solid var(--dc-border, #000);
  display: flex;
  align-items: center;
}
.toolbar-sm > div {
  background: var(--dc-surface, #fff);
  color: inherit;
  margin: 0 0.1rem;
}

.toolbar-sm > div:last-child {
  margin-right: 0;
}

/* mobile fit (owner report 2026-12-17: icons clipped on narrow devices):
   one tuning point for the small-screen toolbar — smaller icons and tighter
   button padding so all icon groups fit ~320px viewports; spacing uses
   explicit margins (flex gap is ignored by iOS < 14.5) */
.toolbar-sm .toolbtn {
  font-size: 0.75rem;
  width: 1em;
  height: 1em;
}

.toolbar-sm :deep(.va-button) {
  min-width: 0;
  min-height: 0;
  padding: 0.15rem;
}

.toolbar-sm :deep(.va-button__content) {
  padding: 0 0.1rem;
}

.tb-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.tb-actions.start {
  margin-right: 0.25rem;
}

.tb-actions.end {
  margin-left: auto;
}

.flow-anchor {
  position: absolute;
  left: 50%;
  top: 45%;
  width: 1px;
  height: 1px;
  pointer-events: none;
}

.question {
  margin-right: 1rem;
}

.question_sm {
  margin-right: .2rem;
}

.flow {
  /* canvas pane behind the dataPipes canvas: follows the theme (the canvas
     itself is re-themed at runtime by flowTheme, node cards keep white) */
  background: var(--dc-bg-alt, #fff);
  width: 100%;
  min-width: 300px;
  height: 100%;
  min-height: 300px;
  display: block;
}

.node {
  color: #f00;
}

.edge {
  color: #00f;
}

.t1 {
  display: none;
}
</style>

<style>

.t1 {
  display: none;
}

.flow canvas {
  left: 0;
}

/* canvas pane background (owner check 2026-12-17: the theme flipped label
   and edge colour but the pane stayed white — dataPipes render() repaints
   its wrapper div with the instance bgColor, an inline style, on EVERY
   render; stylesheet !important beats inline). The instance bgColor itself
   must stay "white": it doubles as the default node-card fill, and dark
   cards would swallow the dark #333 node icons. Cards stay white on the
   themed pane; label/edge colours are themed by flowTheme. */
.flow > div {
  background: var(--dc-bg-alt, #fff) !important;
}


.ctx-menu {
  background-color: #422;
  padding: 3px;
}

.ctx-item {
  background-color: #f0f;
  padding: 3px;
  margin: 3px;
}
</style>

<style>
</style>
