<script setup lang="ts">
// Thin wrapper around the dataPipes canvas library: owns the instance
// lifecycle, translates the library callback vocabulary into Vue emits and
// exposes the graph operations WorkFlow.vue needs (phase 04: cytoscape out).
import { onMounted, onBeforeUnmount, ref } from "vue";
import DataPipes from "datapipes";
import type { EdgeConfig, NodeConfig, GraphJSON } from "datapipes";

interface EdgeTargetPayload {
  from: string;
  to: string;
  freeInputs: string[];
}
interface EdgeRemovedPayload {
  edges: Array<EdgeConfig>;
}
interface EdgeRejectedPayload {
  reason: string;
  edge: { from?: string; to?: string; toPort?: string };
}

const emit = defineEmits([
  "node-hold",
  "edge-hold",
  "edge-target",
  "edge-cancel",
  "edge-removed",
  "edge-rejected",
  "node-select",
  "up",
]);

const props = defineProps<{
  canvasWidth?: number;
  canvasHeight?: number;
  holdMs?: number;
}>();

const canvasHost = ref<HTMLElement | null>(null);
const pipe = ref<DataPipes | null>(null);

onMounted(() => {
  if (!canvasHost.value) return;
  pipe.value = new DataPipes(
    canvasHost.value,
    props.canvasWidth ?? 2000,
    props.canvasHeight ?? 2000,
    (payload: Record<string, any>) => {
      switch (payload.state) {
        case "nodeHold":
          emit("node-hold", payload.node);
          break;
        case "edgeHold":
          emit("edge-hold", payload.edge);
          break;
        case "edgeTarget":
          emit("edge-target", {
            from: payload.from,
            to: payload.to,
            freeInputs: payload.freeInputs ?? [],
          } as EdgeTargetPayload);
          break;
        case "edgeCancel":
          emit("edge-cancel", payload.from);
          break;
        case "edgeRemoved":
          emit("edge-removed", { edges: payload.edges ?? [] } as EdgeRemovedPayload);
          break;
        case "edgeRejected":
          emit("edge-rejected", {
            reason: payload.reason,
            edge: payload.edge ?? {},
          } as EdgeRejectedPayload);
          break;
        case "nodeSelect":
          emit("node-select", payload.node ?? null);
          break;
        case "up":
          emit("up", { node: payload.node, edge: payload.edge });
          break;
        default:
          break; // "init" and unknown states are library-internal
      }
    },
    { holdMs: props.holdMs ?? 600 }
  );
});

onBeforeUnmount(() => {
  // canvas + wrapper live inside canvasHost; removal is handled by Vue
  pipe.value = null;
});

// ---------------- graph operations ----------------

function addNode(cfg: NodeConfig): string {
  return pipe.value!.addNode(cfg);
}

function removeNode(id: string): void {
  pipe.value!.removeNode(id);
}

function addEdge(cfg: EdgeConfig): string | null {
  return pipe.value!.addEdge(cfg);
}

function removeEdge(from: string, to: string): void {
  pipe.value!.removeEdge(from, to);
}

function removeEdgeById(id: string): void {
  pipe.value!.removeEdgeById(id);
}

function modifyNodeStyle(id: string, styles: Partial<NodeConfig>): void {
  pipe.value!.modifyNodeStyle(id, styles);
}

function hasNode(id: string): boolean {
  return !!pipe.value?.getNodes().some((n) => n.id === id);
}

function nodePos(id: string): { x: number; y: number } {
  const n = pipe.value?.getNodes().find((n) => n.id === id);
  return n ? { x: n.x, y: n.y } : { x: 0, y: 0 };
}

function getNodes(): NodeConfig[] {
  return pipe.value?.getNodes() ?? [];
}

function getEdges(): EdgeConfig[] {
  return pipe.value?.getEdges() ?? [];
}

function freeInputs(id: string): string[] {
  return pipe.value?.freeInputs(id) ?? [];
}

function startEdge(id: string): void {
  pipe.value!.startEdge(id);
}

function cancelEdge(): void {
  pipe.value?.cancelEdge();
}

function clear(): void {
  // silent reset (no per-edge removal events): fromJSON emits nothing
  pipe.value?.fromJSON({ nodes: [], edges: [] });
}

function fromJSON(json: GraphJSON): void {
  pipe.value?.fromJSON(json);
}

function toJSON(): GraphJSON {
  return pipe.value!.toJSON();
}

// ---------------- viewport + export ----------------

function fitToContent(padding?: number): void {
  pipe.value?.fitToContent(padding);
}

function zoomIn(): void {
  pipe.value?.zoomin();
}

function zoomOut(): void {
  pipe.value?.zoomout();
}

function zoomLimits(min: number, max: number): void {
  pipe.value?.zoomLimits(min, max);
}

function pan(dx: number, dy: number): void {
  pipe.value?.pan(dx, dy);
}

function getView(): { scale: number; translateX: number; translateY: number } {
  return pipe.value?.getView() ?? { scale: 1, translateX: 0, translateY: 0 };
}

function getViewRect(): { x1: number; y1: number; w: number; h: number } {
  return (
    pipe.value?.getViewRect() ?? { x1: 0, y1: 0, w: 0, h: 0 }
  );
}

// NODEANIMATE: temporary star-shape flicker (a shape flicker parity with the
// former cytoscape node.style("shape","star") trick)
function animateNode(id: string, durationMs = 1000): void {
  const p = pipe.value;
  if (!p) return;
  const node = p.getNodes().find((n) => n.id === id);
  if (!node) return;
  const oldShape = node.shape;
  p.modifyNodeStyle(id, { shape: "star" });
  setTimeout(() => {
    p.modifyNodeStyle(id, { shape: oldShape });
  }, durationMs);
}

function png(options: { bg?: string; maxWidth?: number } = {}): string {
  return pipe.value?.png(options) ?? "";
}

defineExpose({
  addNode,
  removeNode,
  addEdge,
  removeEdge,
  removeEdgeById,
  modifyNodeStyle,
  hasNode,
  nodePos,
  getNodes,
  getEdges,
  freeInputs,
  startEdge,
  cancelEdge,
  clear,
  fromJSON,
  toJSON,
  fitToContent,
  zoomIn,
  zoomOut,
  zoomLimits,
  pan,
  getView,
  getViewRect,
  animateNode,
  png,
});
</script>

<template>
  <div ref="canvasHost" class="pipeline-canvas"></div>
</template>

<style scoped>
.pipeline-canvas {
  width: 100%;
  height: 100%;
  display: block;
  position: relative;
}
</style>
