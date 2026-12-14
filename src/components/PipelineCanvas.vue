<script setup lang="ts">
// Thin wrapper around the dataPipes canvas library: owns the instance
// lifecycle, translates the library callback vocabulary into Vue emits and
// exposes the graph operations WorkFlow.vue needs (phase 04: cytoscape out).
import { onMounted, onBeforeUnmount, ref } from "vue";
import DataPipes from "datapipes";
import type { EdgeConfig, NodeConfig, GraphJSON, NodeShape } from "datapipes";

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
  patchEdgeRendering();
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

// ---- edge validity styling bridge ---------------------------------------
// dataPipes ~0.2.1 has no per-edge style field; the render path is patched
// here until the owner release ships `lineStyle`/`lineColor` natively
// (design plan B in change pipeline-dag-tracking). Remove this shim once
// the library supports it and drop the local types.
type StyledEdgeConfig = EdgeConfig & {
  lineStyle?: "solid" | "dotted";
  lineColor?: string;
};

function patchEdgeRendering(): void {
  const proto = DataPipes.prototype as unknown as Record<string, unknown>;
  if (proto.__dcEdgeStylePatched) return;
  proto.__dcEdgeStylePatched = true;
  proto.drawEdgeLine = function (
    this: {
      selectedEdge: unknown;
      borderColor: string;
      textColor: string;
      edgeWidth: number;
      textSize: number;
    },
    ctx: CanvasRenderingContext2D,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    edge: StyledEdgeConfig
  ): void {
    const selected = this.selectedEdge === edge;
    ctx.strokeStyle =
      edge.lineColor ?? (selected ? this.borderColor : this.textColor);
    ctx.lineWidth = selected ? this.edgeWidth + 2 : this.edgeWidth;
    ctx.setLineDash(edge.lineStyle === "dotted" ? [4, 6] : []);
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);
    const midX = (startX + endX) / 2;
    const midY = (startY + endY) / 2;
    if (edge.label) {
      ctx.fillStyle = this.textColor;
      ctx.font = `${this.textSize}px Arial`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = this.borderColor;
      ctx.fillText(edge.label, midX + 8, midY - 8);
    }
    const len = Math.hypot(endX - startX, endY - startY) || 1;
    const arrowOffsetX = ((endX - startX) / len) * 20;
    const arrowOffsetY = ((endY - startY) / len) * 20;
    const arrowSize = 16;
    const angle = Math.atan2(endY - startY, endX - startX);
    ctx.beginPath();
    ctx.moveTo(midX + arrowOffsetX, midY + arrowOffsetY);
    ctx.lineTo(
      midX + arrowOffsetX - arrowSize * Math.cos(angle - Math.PI / 6),
      midY + arrowOffsetY - arrowSize * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      midX + arrowOffsetX - arrowSize * Math.cos(angle + Math.PI / 6),
      midY + arrowOffsetY - arrowSize * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fillStyle = this.textColor;
    ctx.fill();
  };
}

function setEdgeStyle(id: string, style: Partial<StyledEdgeConfig>): void {
  pipe.value?.modifyEdgeStyle(id, style);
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
  beginPulse,
  setEdgeStyle,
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
