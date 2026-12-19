<script setup lang="ts">
// Thin wrapper around the dataPipes canvas library: owns the instance
// lifecycle, translates the library callback vocabulary into Vue emits and
// exposes the graph operations WorkFlow.vue needs (phase 04: cytoscape out).
import { onMounted, onBeforeUnmount, ref } from "vue";
import DataPipes from "datapipes";
import type { EdgeConfig, NodeConfig, GraphJSON, NodeShape } from "datapipes";
import { setFlowTheme } from "@/services/flowTheme";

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

// NODEANIMATE: pulse-counted computing visual (pipeline-dag change). The
// former single setTimeout raced nested pulses and restored the star's own
// shape — the class shape is now captured once per pulse batch and the star
// leaves exactly when the last open pulse ends.
const classShape = new Map<string, NodeShape>();
const pulseCount = new Map<string, number>();
function beginPulse(id: string, durationMs = 1000): void {
  const p = pipe.value;
  if (!p) return;
  const node = p.getNodes().find((n) => n.id === id);
  if (!node) return;
  const n = (pulseCount.get(id) ?? 0) + 1;
  pulseCount.set(id, n);
  if (n === 1) {
    classShape.set(id, node.shape ?? "roundrect");
    p.modifyNodeStyle(id, { shape: "star" });
  }
  setTimeout(() => {
    const rest = Math.max(0, (pulseCount.get(id) ?? 1) - 1);
    pulseCount.set(id, rest);
    if (rest === 0) {
      const restore = classShape.get(id) ?? node.shape;
      if (restore) p.modifyNodeStyle(id, { shape: restore });
      classShape.delete(id);
    }
  }, durationMs);
}

// per-edge validity styling (native dataPipes >= 0.2.2 support):
// dotted marks edges whose source carries no valid data
function setEdgeStyle(id: string, style: Partial<EdgeConfig>): void {
  pipe.value?.modifyEdgeStyle(id, style);
}

function png(options: { bg?: string; maxWidth?: number } = {}): string {
  return pipe.value?.png(options) ?? "";
}

// dark-mode theming of the canvas drawing colours (flowTheme service —
// guarded writes to the instance's runtime colour fields + re-render).
// Returns false when the pinned dataPipes shape changed (light fallback).
function applyTheme(dark: boolean): boolean {
  return setFlowTheme(pipe.value, dark);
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
  beginPulse,
  setEdgeStyle,
  png,
  applyTheme,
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
  /* touch devices: the canvas owns its gestures (node drag, background pan,
     pinch zoom, long-press menu) — without touch-action:none the browser
     claims the touch for page scrolling and cancels the pointer mid-drag */
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
</style>
