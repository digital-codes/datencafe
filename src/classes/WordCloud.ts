import { UI_RESIZE_DEBOUNCE_MS, UI_WORD_CLOUD_ABORT_THRESHOLD, UI_WORD_CLOUD_FALLBACK_TEXT, UI_WORD_CLOUD_FONT_DIVISOR, UI_WORD_CLOUD_MAX_FONT_PX, UI_WORD_CLOUD_MIN_PX } from "@/services/generatedConstants";;
// display node class, extends DcNode
// word cloud over a word/count DataFrame (columns word + count), drawn with
// the vendored wordcloud2.js code (MIT, see src/vendor/wordcloud2.ts). The
// cloud fills the pane's rectangular area (polar-rectangle shape callback),
// horizontal text only, themed surface/text tokens so display panes and the
// PNG export look the same in light and dark mode. Body-class flips
// (theme toggle) and pane resizes re-render with fresh tokens (the echarts
// service observer pattern).

import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import i18n from "@/i18n";
import WordCloudLib from "@/vendor/wordcloud2";

// grid size used for the layout == the air between words (owner round:
// denser 5 packed words together)
const GRID_SIZE = 9;

// --dc-* token reader with light fallbacks (same guard idiom as
// flowTheme.ts / echarts.ts)
function resolveToken(token: string, fallback: string): string {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") {
    return fallback;
  }
  const v = getComputedStyle(document.body).getPropertyValue(token).trim();
  return v === "" || v.startsWith("var(") ? fallback : v;
}

// live-cloud registry + theme/resize observers (module-level singletons,
// mirroring the echarts service): a body.dark flip re-draws every live
// cloud with fresh theme tokens; pane resizes re-layout (debounced)
const liveClouds = new Set<WordCloud>();
let themeObserver: MutationObserver | null = null;
let resizeObserver: ResizeObserver | null = null;
const resizeTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

function ensureObservers(): void {
  if (typeof document === "undefined") return;
  if (themeObserver === null) {
    themeObserver = new MutationObserver(() => {
      for (const cloud of liveClouds) {
        cloud.retheme();
      }
    });
    themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  }
  // keep-alive activation: the WorkPage is deactivated while printing (PDF
  // route) and kept detached — a theme flip in that phase cannot repaint the
  // detached canvas, and re-activation alone may not fire a resize event.
  // The page announces its activation; clouds re-draw with fresh tokens.
  if (!(window as any).__dcWorkActivatedBound) {
    (window as any).__dcWorkActivatedBound = true;
    window.addEventListener("dc-work-activated", () => {
      for (const cloud of liveClouds) {
        cloud.repaintActivity();
      }
    });
  }
  if (resizeObserver === null && typeof ResizeObserver === "function") {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const target = entry.target as HTMLElement;
        if (!liveCloudHasTarget(target)) continue;
        const pending = resizeTimers.get(target);
        if (pending) clearTimeout(pending);
        // the layout pass is expensive (async multi-word placement) —
        // collapse resize bursts into one re-layout
        resizeTimers.set(target, setTimeout(() => {
          resizeTimers.delete(target);
          for (const cloud of liveClouds) {
            cloud.repaintIfTarget(target);
          }
        }, UI_RESIZE_DEBOUNCE_MS));
      }
    });
  }
}

function liveCloudHasTarget(target: HTMLElement): boolean {
  for (const cloud of liveClouds) {
    if (cloud.hasTarget(target)) return true;
  }
  return false;
}

export class WordCloud extends DcNode {
  // properties
  static _display = true
  static _type = NodeSpec.CHART
  private updCnt = 0
  private canvas: HTMLCanvasElement | null = null
  // state for theme-flip / pane-resize re-renders
  private lastTarget: HTMLElement | null = null
  private lastList: Array<[string, number]> = []
  private lastW = 0
  private lastH = 0
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"]
    const edges: string[] = ["d"]
    super(id, "wordcloud", ports, edges)
    DcNode.print(WordCloud._type + " created") // no access to super._id etc here
  }
  // getters
  get type() { return WordCloud._type }
  get display() { return WordCloud._display }
  // methods
  async updated(msg: string, y?: any) {
    this.updCnt++
    const src = msg.split("-")[1]
    DcNode.print(src + " updated " + super.id + ": " + String(this.updCnt) + "..." + String(y))
    const dt = await DcNode.providers.getDataById(src)
    const df = new DcNode.dfd.DataFrame(dt)
    const divId = DcNode.pre.PLOTPREFIX + super.id
    const target = await document.getElementById(divId)
    if ((target === undefined) || (target == null)) {
      DcNode.print("DOM element not found for " + divId + ", skipping cloud")
      return
    }

    const cols = df.columnNames()
    if (cols.length == 0) {
      // explicit empty state for nodes without data
      target.innerHTML =
        "<p class='dfEmpty'>" + String(i18n.global.t("charts.table.empty")) + "</p>"
      this.canvas = null
      await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
      return
    }

    const list = this.wordList(df, cols)
    if (list.length == 0) {
      target.innerHTML =
        "<p class='dfEmpty'>" + String(i18n.global.t("charts.table.empty")) + "</p>"
      this.canvas = null
      await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
      return
    }

    this.draw(target, list)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
  }
  // prefer the word/count column names, else first string + first numeric
  private wordList(df: any, cols: string[]): Array<[string, number]> {
    const types = DcNode.dfd.ctypes(df) as string[];
    const wordCol = cols.includes("word")
      ? "word"
      : cols[types.findIndex((t) => t === "string")] ?? cols[0];
    const countCol = cols.includes("count")
      ? "count"
      : cols.find((_, i) => types[i] === "int32" || types[i] === "float32");
    if (!wordCol || !countCol || wordCol === countCol) {
      return [];
    }
    const words = df.column(wordCol).values as any[];
    const counts = df.column(countCol).values as any[];
    const out: Array<[string, number]> = [];
    for (let i = 0; i < words.length; i++) {
      const w = words[i] === null || words[i] === undefined ? "" : String(words[i]);
      const c = Number(counts[i]);
      if (w === "" || !Number.isFinite(c) || c <= 0) continue;
      out.push([w, c]);
    }
    return out;
  }
  // draw the cloud into the display pane (canvas mode of the vendored
  // wordcloud code; a re-call stops the previous async render loop itself)
  private draw(target: HTMLElement, list: Array<[string, number]>) {
    this.lastTarget = target
    this.lastList = list
    ensureObservers()
    liveClouds.add(this)
    if (resizeObserver) {
      // observe the pane element itself (idempotent per element) so pane
      // size changes (tab switch, window resize) trigger a re-layout
      resizeObserver.observe(target)
    }
    const dpr = window.devicePixelRatio || 1
    let canvas = this.canvas
    if (!canvas || canvas.parentElement !== target) {
      target.innerHTML = ""
      canvas = document.createElement("canvas")
      target.appendChild(canvas)
      this.canvas = canvas
    }
    if (canvas === null) {
      return
    }
    // device-pixel backbuffer, CSS-scaled to the pane
    const w = Math.max(target.clientWidth, UI_WORD_CLOUD_MIN_PX)
    const h = Math.max(target.clientHeight, UI_WORD_CLOUD_MIN_PX)
    canvas.width = Math.floor(w * dpr)
    canvas.height = Math.floor(h * dpr)
    canvas.style.width = "100%"
    canvas.style.height = "100%"
    this.lastW = w
    this.lastH = h

    const bg = resolveToken("--dc-surface", "#ffffff")
    // per-word palette: theme text + primary/accent/secondary tokens, cycled
    // per PLACED word (upstream calls the color callback once per drawn word,
    // placement order spirals outward) so neighbouring words differ; every
    // entry is readable on the pane surface in light and dark mode
    const palette = [
      resolveToken("--dc-text", UI_WORD_CLOUD_FALLBACK_TEXT),
      resolveToken("--dc-primary", "#3880ff"),
      resolveToken("--dc-accent", "#2f6f4f"),
      resolveToken("--dc-secondary", "#3dc2ff"),
    ].map((c) => (c === "" ? UI_WORD_CLOUD_FALLBACK_TEXT : c))
    const maxCount = Math.max(...list.map(([, c]) => c))
    // area-based font scale so the cloud uses the rectangular pane: the
    // largest word targets ~1/3 of the pane diagonal, mid counts follow a
    // sub-linear curve (sqrt-ish) for a denser, better-spread cloud
    const maxFont = Math.max(UI_WORD_CLOUD_MAX_FONT_PX, Math.floor(Math.sqrt(w * h) / UI_WORD_CLOUD_FONT_DIVISOR))
    let colorIdx = 0

    WordCloudLib(canvas as any, {
      list: list.slice(),
      // rectangular fill: polar equation of the pane box — for every
      // direction the boundary distance of the axis-aligned rectangle, so
      // the whole rectangular area is visited (no round mask)
      shape: (theta: number) => {
        const ngx = Math.ceil(canvas.width / GRID_SIZE)
        const ngy = Math.ceil(canvas.height / GRID_SIZE)
        const maxRadius = Math.floor(Math.sqrt(ngx * ngx + ngy * ngy))
        const ax = ngx / 2
        const ay = ngy / 2
        const c = Math.abs(Math.cos(theta))
        const s = Math.abs(Math.sin(theta))
        const t = Math.min(
          c > 1e-9 ? ax / c : Infinity,
          s > 1e-9 ? ay / s : Infinity
        )
        return maxRadius > 0 ? t / maxRadius : 0
      },
      ellipticity: 1,
      // horizontal text only, like every other display node
      rotateRatio: 0,
      minRotation: 0,
      maxRotation: 0,
      shuffle: false,
      // grid cell size == the air between words: raised from the earlier
      // dense packing (owner round: "little gap between words")
      gridSize: 9,
      minSize: 9,
      weightFactor: (weight: number) =>
        Math.max(9, Math.pow(weight / maxCount, 0.6) * maxFont),
      clearCanvas: true,
      backgroundColor: bg,
      color: () => palette[colorIdx++ % palette.length],
      fontFamily: "sans-serif",
      drawOutOfBound: false,
      shrinkToFit: true,
      abortThreshold: UI_WORD_CLOUD_ABORT_THRESHOLD,
    })
  }
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
  // ---- theme/resize plumbing (registry callbacks, module observers) ----
  // registry helpers
  hasTarget(el: HTMLElement): boolean {
    return this.canvas !== null && this.lastTarget === el &&
      this.lastList.length > 0;
  }
// body.dark flip: re-draw with freshly resolved tokens (bg inverts, the
// word palette follows the theme tokens — "colormap adjusted", same look
// contract as the echarts displays)
retheme(): void {
  if (!this.lastTarget || this.lastList.length === 0 || !this.canvas) return;
  // keep-alive: a deactivated WorkPage keeps its DOM detached — skip now,
  // the re-activation resize event re-draws with fresh tokens
  if (!this.lastTarget.isConnected) return;
  this.draw(this.lastTarget, this.lastList);
}
// pane resize: re-layout only on an actual size change (debounced by the
// module observer)
repaintIfTarget(el: HTMLElement): void {
  if (el !== this.lastTarget || this.lastList.length === 0) return;
  // detached pane (keep-alive deactivate): keep the state, wait for the
  // re-activation size change — never clear it, or nothing redraws later
  if (!el.isConnected) return;
  const w = Math.max(el.clientWidth, UI_WORD_CLOUD_MIN_PX)
  const h = Math.max(el.clientHeight, UI_WORD_CLOUD_MIN_PX)
  if (Math.abs(w - this.lastW) < 2 && Math.abs(h - this.lastH) < 2) return;
  this.draw(el, this.lastList);
}
// work page re-activated after keep-alive (print trip): re-draw with fresh
// tokens + sizes — heals theme flips and pane changes that happened while
// the page was detached
repaintActivity(): void {
  if (!this.lastTarget || this.lastList.length === 0) return;
  if (!this.lastTarget.isConnected) return;
  this.draw(this.lastTarget, this.lastList);
}
  async getImage() {
    // raster export from the cloud canvas (bg is painted by the renderer)
    if (!this.canvas) {
      DcNode.print("Word cloud has no canvas, empty image export")
      return ""
    }
    return this.canvas.toDataURL("image/png")
  }
}
