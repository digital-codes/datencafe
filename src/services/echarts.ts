// Thin Apache ECharts adapter.
//
// All chart nodes render through this single code path (klimaDashboard
// pattern): the adapter provides per-element chart handles with the canvas
// renderer forced and theme defaults derived from the --dc-* CSS tokens.
// Live handles re-apply their options when the app theme (body.dark) flips.

import * as echarts from "echarts/core";
import { BarChart, type BarSeriesOption, LineChart, ScatterChart } from "echarts/charts";
import {
  AxisPointerComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { LegacyGridContainLabel } from "echarts/features";
import themePresetsFile from "@/assets/charts/themePresets.json";

echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  AxisPointerComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  CanvasRenderer,
  // grid.containLabel semantics (echarts v6 moved them behind a feature flag)
  LegacyGridContainLabel,
]);

// ---------------------------------------------------------------------------
// types

export interface ChartExportOptions {
  type?: "png" | "jpeg";
  pixelRatio?: number;
  backgroundColor?: string;
}

export interface ChartHandle {
  setOption(option: echarts.EChartsCoreOption): void;
  resize(): void;
  getDataURL(options?: ChartExportOptions): string;
  dispose(): void;
}

export interface ThemePreset {
  color?: string[];
  backgroundColor?: string;
  textStyle?: Record<string, unknown>;
  title?: Record<string, unknown>;
  legend?: Record<string, unknown>;
  xAxis?: Record<string, unknown>;
  yAxis?: Record<string, unknown>;
  tooltip?: Record<string, unknown>;
}

export interface ChartTheme {
  dark: boolean;
  tokens: Record<string, string>;
  preset: ThemePreset;
  // option fragment derived from the preset + live --dc-* tokens
  option: ThemePreset;
}

// declarative per-tile chart config (klimaDashboard pattern): a tile renders
// from its config JSON + translations, not bespoke per-render code
export interface ChartTileConfig {
  id: string;
  titleKey: string;
  xlabelKey: string;
  ylabelKey: string;
  series: {
    type: string;
    lineWidth?: number;
    showSymbol?: boolean;
    formatY?: string;
    stackable?: boolean;
    symbol?: string;
    symbolSize?: number;
    binned?: boolean;
    binMethod?: string;
    maxBins?: number;
  };
  tooltip: string;
}

type Deepish = unknown;

// ---------------------------------------------------------------------------
// theme presets (light/dark fallbacks when CSS tokens are unavailable)

interface ThemePresetFile {
  light: ThemePreset;
  dark: ThemePreset;
}

const themePresets = themePresetsFile as unknown as ThemePresetFile;

// --dc-* token names, short names used in chartTheme().tokens
const tokenNames: Record<string, string> = {
  "--dc-text": "text",
  "--dc-text-soft": "textSoft",
  "--dc-border": "border",
  "--dc-bg": "bg",
  "--dc-surface": "surface",
  "--dc-primary": "primary",
  "--dc-secondary": "secondary",
  "--dc-success": "success",
  "--dc-warning": "warning",
  "--dc-danger": "danger",
};

function isDarkActive(): boolean {
  return document.body.classList.contains("dark");
}

function resolveToken(token: string): string {
  const value = getComputedStyle(document.body).getPropertyValue(token).trim();
  return value === "" || value.startsWith("var(") ? "" : value;
}

// Build the chart theme: preset first (light/dark), then live --dc-* tokens.
// Derived only from document state so it stays deterministic in tests.
export function chartTheme(dark?: boolean): ChartTheme {
  const darkMode = dark ?? (typeof document === "undefined" ? false : isDarkActive());
  const preset = darkMode ? themePresets.dark : themePresets.light;

  const tokens: Record<string, string> = {};
  if (typeof document !== "undefined") {
    for (const [name, short] of Object.entries(tokenNames)) {
      const value = resolveToken(name);
      if (value !== "") {
        tokens[short] = value;
      }
    }
  }

  const option = JSON.parse(JSON.stringify(preset)) as ThemePreset;

  // series colour palette from theme tokens (when present)
  const palette = [tokens.primary, tokens.secondary, tokens.success, tokens.warning, tokens.danger].filter(
    (c) => c !== undefined
  ) as string[];
  if (palette.length > 0) {
    option.color = [...palette, ...(option.color ?? [])];
  }
  // text/tooltip/axes colours from tokens
  if (tokens.text !== undefined) {
    option.textStyle = { ...(option.textStyle ?? {}), color: tokens.text };
    option.xAxis = deepMerge(option.xAxis, {
      axisLabel: { color: tokens.text },
    }) as Record<string, unknown>;
    option.yAxis = deepMerge(option.yAxis, {
      axisLabel: { color: tokens.text },
    }) as Record<string, unknown>;
  }
  if (tokens.border !== undefined) {
    option.xAxis = deepMerge(option.xAxis, {
      axisLine: { lineStyle: { color: tokens.border } },
      splitLine: { lineStyle: { color: tokens.border } },
    }) as Record<string, unknown>;
    option.yAxis = deepMerge(option.yAxis, {
      splitLine: { lineStyle: { color: tokens.border } },
    }) as Record<string, unknown>;
  }
  if (tokens.surface !== undefined) {
    option.tooltip = deepMerge(option.tooltip, {
      backgroundColor: tokens.surface,
    }) as Record<string, unknown>;
  }
  return { dark: darkMode, tokens, preset, option };
}

// ---------------------------------------------------------------------------
// pure helpers (unit-testable)

export function isPlainObject(value: Deepish): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

// deep merge: values from `override` win, `base` fills the rest.
// arrays are replaced (never merged index-wise).
export function deepMerge(base: Deepish, override: Deepish): Deepish {
  if (Array.isArray(base) || Array.isArray(override)) {
    return override !== undefined ? override : base;
  }
  if (isPlainObject(base) && isPlainObject(override)) {
    const out: Record<string, unknown> = { ...base };
    for (const [key, val] of Object.entries(override)) {
      if (val === undefined) continue;
      if (isPlainObject(val) && isPlainObject(out[key])) {
        out[key] = deepMerge(out[key], val);
      } else {
        out[key] = val;
      }
    }
    return out;
  }
  return override !== undefined ? override : base;
}

// Apply a chart theme to a user option. The option's own values win.
// Handles single axes and axis arrays (multi-axis tiles).
export function applyTheme(
  option: echarts.EChartsCoreOption,
  theme: ChartTheme
): echarts.EChartsCoreOption {
  const fragment = theme.option;
  const out: Record<string, unknown> = { ...(option as Record<string, unknown>) };

  for (const key of ["textStyle", "title", "legend", "tooltip", "color", "backgroundColor"] as const) {
    const value = fragment[key];
    if (value !== undefined) {
      out[key] = deepMerge(value as Deepish, out[key]);
    }
  }
  for (const axis of ["xAxis", "yAxis"] as const) {
    const fragmentAxis = fragment[axis];
    if (fragmentAxis === undefined) continue;
    const value = out[axis];
    if (Array.isArray(value)) {
      out[axis] = value.map((ax) => deepMerge(fragmentAxis, ax as Deepish));
    } else if (value !== undefined) {
      out[axis] = deepMerge(fragmentAxis, value as Deepish);
    } else {
      out[axis] = deepMerge(fragmentAxis, {});
    }
  }
  return out as echarts.EChartsCoreOption;
}

// histogram binning: bar-parity for the former Plotly histogram trace.
// empty input -> no bins; single value (or zero range) -> one bin;
// otherwise Freedman-Diaconis width with a Sturges fallback when the IQR
// collapses (clipped to at least one bin).
export interface HistogramBin {
  from: number;
  to: number;
  count: number;
}

export function histogramBins(values: ArrayLike<number>): HistogramBin[] {
  const xs = Array.from(values).filter((v) => typeof v === "number" && !isNaN(v));
  const n = xs.length;
  if (n === 0) return [];

  const sorted = xs.slice().sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[n - 1];

  // single value (or zero-range data): one bin covering the value
  if (max === min) {
    return [{ from: min, to: min + 1, count: n }];
  }

  const quantile = (p: number): number => {
    const pos = p * (n - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  };
  const iqr = quantile(0.75) - quantile(0.25);

  let bins = 0;
  if (iqr > 0) {
    // Freedman-Diaconis: bin width = 2 * IQR / n^(1/3)
    const width = (2 * iqr) / Math.cbrt(n);
    bins = Math.ceil((max - min) / width);
  }
  if (bins <= 0 || !isFinite(bins)) {
    // Sturges fallback
    bins = Math.max(1, Math.ceil(Math.log2(n) + 1));
  }
  bins = Math.max(1, Math.min(bins, 50));

  const step = (max - min) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (const v of xs) {
    // last bin includes max
    const idx = Math.min(bins - 1, Math.floor((v - min) / step));
    counts[idx] += 1;
  }
  return counts.map((count, i) => ({
    from: min + i * step,
    to: min + (i + 1) * step,
    count,
  }));
}

// full range label for histogram bars, e.g. "[1.00, 2.00)" — used in the
// tooltip where there is room; the axis ticks carry the shorter midpoint
export function histogramBinLabel(bin: HistogramBin): string {
  return `[${bin.from.toFixed(2)}, ${bin.to.toFixed(2)})`;
}

// short tick label for the category axis: the bin midpoint keeps the ticks
// separable even for wide ranges
export function histogramBinTick(bin: HistogramBin): string {
  const mid = (bin.from + bin.to) / 2;
  // match the data precision: more decimals for narrow bins
  const span = bin.to - bin.from;
  const digits = span < 1 ? 2 : span < 10 ? 1 : 0;
  return mid.toFixed(digits);
}

// bar series with midpoint ticks on the axis and the full bin range as an
// extra element for the tooltip (params.data[2])
export function buildHistogramSeries(name: string, bins: HistogramBin[]): BarSeriesOption {
  return {
    name,
    type: "bar",
    data: bins.map((bin) => ({
      value: [histogramBinTick(bin), bin.count, histogramBinLabel(bin)],
    })),
    barCategoryGap: "10%",
  } as unknown as BarSeriesOption;
}

// ---------------------------------------------------------------------------
// element-bound handles

interface HandleInternals extends ChartHandle {
  readonly el: HTMLElement;
  readonly instance: echarts.ECharts;
  raw(): echarts.EChartsCoreOption | null;
  retheme(): void;
  disposed(): boolean;
}

const liveHandles = new Map<HTMLElement, HandleInternals>();

// re-apply theme to every live chart (body.dark toggled)
function rethemeAll(): void {
  for (const handle of liveHandles.values()) {
    handle.retheme();
  }
}

let themeObserver: MutationObserver | null = null;
function ensureThemeObserver(): void {
  if (themeObserver !== null || typeof document === "undefined") return;
  themeObserver = new MutationObserver(() => {
    rethemeAll();
  });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
}

let resizeObserver: ResizeObserver | null = null;
function ensureResizeObserver(): ResizeObserver {
  if (resizeObserver === null) {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const handle = liveHandles.get(entry.target as HTMLElement);
        if (handle && !handle.disposed()) {
          handle.resize();
        }
      }
    });
  }
  return resizeObserver;
}

// Singleton accessor: chart(el) -> handle bound to that element.
// Repeated calls return the same handle; a detached element is re-initialised.
export function chart(el: HTMLElement): ChartHandle {
  const existing = liveHandles.get(el);
  if (existing !== undefined) {
    if (existing.disposed()) {
      liveHandles.delete(el);
    } else if (el.isConnected) {
      return existing;
    } else {
      // element was removed and re-inserted by the display container
      existing.dispose();
    }
  }

  ensureThemeObserver();

  const instance = echarts.init(el, undefined, { renderer: "canvas" });
  const handle = makeHandle(el, instance);
  ensureResizeObserver().observe(el);
  return handle;
}

function makeHandle(el: HTMLElement, instance: echarts.ECharts): HandleInternals {
  let rawOption: echarts.EChartsCoreOption | null = null;
  let isDisposed = false;

  const handle: HandleInternals = {
    el,
    instance,
    raw(): echarts.EChartsCoreOption | null {
      return rawOption;
    },
    setOption(option: echarts.EChartsCoreOption): void {
      rawOption = option;
      // notMerge: every draw replays complete state (series may shrink)
      instance.setOption(applyTheme(option, chartTheme()), { notMerge: true });
    },
    resize(): void {
      instance.resize();
    },
    getDataURL(options: ChartExportOptions = {}): string {
      const theme = chartTheme();
      const {
        type = "png",
        pixelRatio = 2,
        backgroundColor = theme.dark ? "#121212" : "#ffffff",
      } = options;
      try {
        return instance.getDataURL({ type, pixelRatio, backgroundColor });
      } catch (e) {
        console.warn("Chart export failed:", e);
        return "";
      }
    },
    dispose(): void {
      if (isDisposed) return;
      isDisposed = true;
      rawOption = null;
      ensureResizeObserver().unobserve(el);
      instance.dispose();
      liveHandles.delete(el);
    },
    retheme(): void {
      if (isDisposed || rawOption === null) return;
      instance.setOption(applyTheme(rawOption, chartTheme()), { notMerge: true });
    },
    disposed(): boolean {
      return isDisposed;
    },
  };

  liveHandles.set(el, handle);
  return handle;
}

// dispose the chart bound to a (to-be-removed) display div
export function disposeChart(el: HTMLElement | null): void {
  if (el === null) return;
  liveHandles.get(el)?.dispose();
}

// read-only inspection for tests/smoke: the option the node last handed to
// the adapter (pre-theme) — "echarts displays what it gets"
export function lastChartOption(el: HTMLElement | null): echarts.EChartsCoreOption | null {
  if (el === null) return null;
  return liveHandles.get(el)?.raw() ?? null;
}

// read-only access to the live instance (merged option via getOption())
export function chartInstance(el: HTMLElement | null): echarts.ECharts | null {
  if (el === null) return null;
  return liveHandles.get(el)?.instance ?? null;
}

// number of live handles (smoke checks)
export function liveChartCount(): number {
  return liveHandles.size;
}
