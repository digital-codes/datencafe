// node class

// store and messaging
import eventBus from "@/services/eventBus";
// globals
import { Signals } from "@/services/GlobalDefs";
import { PreFixes } from "@/services/GlobalDefs";
// provider/subscriber
import { PubStore } from "@/services/PubStore";
import testFetch from "@/services/TestFetch";
import { UserStore } from "@/services/UserStore";
const userStore = UserStore();
// i18n for the unconfigured placeholder
import i18n from "@/i18n";


// dataframe
import DataFrame, { Series } from "dflib";
import { stringifyCsv } from "@/services/csvParse";

// dtype adapter: dflib dtypes -> the app's int32|float32|string vocabulary
export function ctypesOf(df: DataFrame): string[] {
  return df.columnNames().map((col) => {
    const dtype = df.getDtypes()[col];
    if (dtype === "number") {
      const values = df.column(col).values;
      const numerics = values.filter(
        (v: any) => typeof v === "number" && !isNaN(v)
      ) as number[];
      const allInt =
        numerics.length > 0 && numerics.every((v) => Number.isInteger(v));
      return allInt ? "int32" : "float32";
    }
    if (dtype === "number-with-nan" || dtype === undefined) {
      // NaN-containing numeric columns lost their inferred type
      return "float32";
    }
    return "string";
  });
}

// CSV download over toArray(true) (replaces danfojs dfd.toCSV download path)
export function toCsvDownload(
  df: DataFrame,
  options: { fileName?: string; download?: boolean; delimiter?: string } = {}
): void {
  if (!options.download) return;
  const csv = stringifyCsv(df.toArray(true), options.delimiter ?? ",");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = options.fileName ?? "datencafe-export.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Vuestic va-select emits the full { text, value } option object as its
// model value — configs store plain scalars. Normalize at every config
// boundary (popover payload -> configure -> stored currents).
export function normConfigValue(v: unknown): unknown {
  if (
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    "value" in (v as Record<string, unknown>)
  ) {
    const out = (v as Record<string, unknown>).value;
    // a nested object keeps the text/value wrapping in Vuestic versions
    return normConfigValue(out);
  }
  return v;
}

// Column pick for numeric-only charts (histogram, regression, clustering):
// keep the selection when it is numeric, else fall back to the first numeric
// column. Without this, defaults that land on a text column (e.g. randomgen
// "2 numeric + 1 text" flow) silently render empty charts. An invalid
// selection (stale config: -1 or out-of-range) is treated like a text pick.
export function pickNumericCol(
  ctypes: string[],
  preferred: number,
  exclude?: number
): number {
  const valid =
    preferred >= 0 &&
    preferred < ctypes.length &&
    ctypes[preferred] !== "string" &&
    preferred !== exclude;
  if (valid) {
    return preferred;
  }
  for (let i = 0; i < ctypes.length; i++) {
    if (ctypes[i] !== "string" && i !== exclude) {
      return i;
    }
  }
  return Math.max(preferred, 0);
}

// nodeTypes
//const typeFile = "../assets/nodes/nodeTypes.json"

export interface SigPort {
  signal: string;
  port: string;
}

export interface DataSpecs {
  port:string
  columns: string []
  types: string[]
}

export class DcNode {
  // properties"
  // ports and edges are specific. define here
  readonly _cls: string;
  readonly _ports: string[];
  readonly _edges: string[];
  private _specs: DataSpecs [] // data specs
  _name: string;
  readonly _id: string;
  _icon: string | null = null;
  _data: any = {};
  _config: any = {};
  _signals: SigPort[] = []; // listening to
  _root = false;
  _valid = false;
  // visualization nodes render nothing until configured — either via the
  // config popover or by loading a configuration from a stored design
  _configured = false;
  _eval: (...parms: any[]) => any = () => {
    alert("eval function undefined");
  };
  static debug = true; // false;
  // store/messaging
  // static part
  static readonly consent = false // normally not needed
  static readonly providers = PubStore();
  static readonly signals = Signals;
  static readonly pre = PreFixes;
  static readonly dfd = {
    DataFrame: DataFrame,
    Series: Series,
    toJSON: (df: DataFrame) => df.toJSON(true),
    toCSV: toCsvDownload,
    concat: DataFrame.concat.bind(DataFrame),
    merge: (o: {
      left: DataFrame;
      right: DataFrame;
      on: string | string[];
      how?: "inner" | "left" | "outer";
    }) => o.left.join(o.right, o.on, o.how ?? "inner"),
    ctypes: ctypesOf,
  }; // dfd
  //static readonly dfd = dfd
  // instance part
  readonly _messaging = eventBus;
  // --------
  // constructor
  constructor(
    id?: string,
    cls?: string,
    ports: string[] = ["A"],
    edges: string[] = ["d"],
    cfg = {}
  ) {
    if (id == undefined) {
      throw new Error("Can't create instance without id");
    }
    if (cls == undefined) {
      throw new Error("Can't create instance without classname");
    }
    this._id = id;
    this._cls = cls;
    this._ports = ports;
    this._edges = edges;
    this._config = cfg;
    this._specs = [] as DataSpecs []
    this._name = id; // initialize with id as name
    DcNode.print("Created: " + this._id + " as " + this._name);
  }
  // --------
  // messaging
  // mitt's off(type) drops the handlers of every node registered for the type
  // ("UPD-<source>" is shared by all downstream nodes) — node classes go
  // through listenSignal/unlistenSignal so removing one edge only detaches
  // that node's own handler (owner fix after phase 04 testing)
  private _signalHandlers = new Map<string, (payload?: any) => void>();

  protected listenSignal(x: string, y?: string): void {
    // replace any previous handler for this signal (single handler per node)
    const previous = this._signalHandlers.get(x);
    if (previous) this._messaging.off(x, previous);
    const handler = (payload: any) => {
      // `updated` is implemented by every concrete node class
      (this as unknown as { updated: (msg: string, y?: any) => void }).updated(x, payload);
    };
    this._signalHandlers.set(x, handler);
    this._messaging.on(x, handler);
    // signals are booked PER PORT: the same source may feed two input ports
    // of one node (e.g. geocreate with a single table on A properties and B
    // coordinates) — one entry per signal name silently dropped the second
    // port and left the node thinking an input was missing (live session
    // 2026-12-16, tmp/flow-geo-fail.json)
    const sigs = this.signals;
    if (sigs.find((s) => s.signal == x && s.port == (y ?? "")) === undefined) {
      sigs.push({ signal: x, port: y ?? "" } as SigPort);
    }
    this.signals = sigs;
    DcNode.print("msg ON for " + x + " on port " + String(y));
    DcNode.print("Signals now: " + JSON.stringify(this.signals));
  }

  protected unlistenSignal(x: string, y?: string): void {
    // port-scoped detach: with y, only that port's entry goes — while OTHER
    // ports of the same signal remain booked, the shared handler stays
    // attached (edge removal of A must not silence B); without y the whole
    // signal detaches (node removal path, backwards compatible)
    const sigs = this.signals;
    const remaining = y === undefined
      ? 0
      : sigs.filter((s) => s.signal == x && s.port != (y ?? "")).length;
    if (y !== undefined && remaining > 0) {
      const idx = sigs.findIndex((s) => s.signal == x && s.port == (y ?? ""));
      if (idx != -1) {
        sigs.splice(idx, 1);
        this.signals = sigs;
      }
      DcNode.print("msg OFF for " + x + " port " + String(y) + " (others still listening)");
      DcNode.print("Signals now: " + JSON.stringify(this.signals));
      return;
    }
    const handler = this._signalHandlers.get(x);
    if (handler) {
      this._messaging.off(x, handler);
      this._signalHandlers.delete(x);
    }
    // full detach: drop every port entry of this signal
    let idx = sigs.findIndex((s) => s.signal == x);
    while (idx != -1) {
      sigs.splice(idx, 1);
      idx = sigs.findIndex((s) => s.signal == x);
    }
    this.signals = sigs;
    DcNode.print("msg OFF for " + x + (handler ? "" : " (not listening)"));
    DcNode.print("Signals now: " + JSON.stringify(this.signals));
  }

  // instance methods
  // draw gate: visualization nodes without a configuration show a placeholder
  // instead of a chart built from arbitrary defaults
  awaitConfiguration(el: HTMLElement | null): boolean {
    if (this._configured) {
      return false;
    }
    if (el !== null) {
      el.innerHTML =
        "<p class='dfEmpty'>" +
        String(i18n.global.t("charts.common.unconfigured")) +
        "</p>";
    }
    return true;
  }

  // merge surviving currents from a stored/imported config after the node
  // rebuilt its option list (export/import contract: config must become
  // active when loaded from the store). The stored options must be captured
  // BEFORE config.options is replaced.
  // Rules by option kind:
  // - select (value list): restore the stored current when still an option
  // - number: restore when within the (new) min/max range
  // - free-form (no select, no number range): restore the stored current
  //   when the option id (e.g. the column) still exists — the rename case
  restoreCurrents(
    storedOptions: Array<{ id: string; current?: unknown }> | undefined,
    newOptions: Array<{
      id: string;
      current?: unknown;
      value?: unknown;
      min?: unknown;
      max?: unknown;
      type?: string;
      select?: boolean;
    }>
  ): void {
    if (!Array.isArray(storedOptions)) {
      return;
    }
    for (const opt of newOptions) {
      const prev = storedOptions.find((o) => o.id === opt.id);
      if (prev === undefined || prev.current === undefined || prev.current === "") {
        continue;
      }
      // normalize Vuestic {text,value} currents from older saved designs
      const prevVal = normConfigValue(prev.current);
      if (prevVal === undefined || prevVal === "") {
        continue;
      }
      if (Array.isArray(opt.value)) {
        if (opt.value.includes(prevVal)) {
          opt.current = prevVal;
        }
      } else if (opt.type === "number") {
        const num = Number(prevVal);
        const min = opt.min === undefined ? -Infinity : Number(opt.min);
        const max = opt.max === undefined ? Infinity : Number(opt.max);
        if (!isNaN(num) && num >= min && num <= max) {
          opt.current = num;
        }
      } else if (opt.select !== true) {
        // free-form option (e.g. rename target): keep the stored input as
        // long as the underlying option still exists
        opt.current = prevVal;
      }
    }
  }
  // static methods
  // data specs
  specsChanged(specs: DataSpecs[]) {
    const changed = true
    // number of items
    if (this.specs.length != specs.length) return changed
    // individuals
    for (const s of specs) {
      const old:DataSpecs | undefined = this.specs.find((o:DataSpecs) => o.port == s.port)
      if (old === undefined) return changed
      // column names
      if (!s.columns.every((value: any, index: number) => value === old.columns[index])) return changed
      // dtypes
      if (!s.types.every((value: any, index: number) => value === old.types[index])) return changed
    }
    return !changed
  }
  // debugging
  setDebug(dbg: boolean) {
    DcNode.debug = dbg;
  }
  // 
  static print(x: string) {
    if (DcNode.debug) {
      console.log("--------------------------------");
      console.log(x);
      console.log("--------------------------------");
    }
  }
  // 3-step dataset load strategy (phase 05):
  // (1) direct browser fetch, (2) authenticated same-origin proxy — only when
  // a token exists, (3) manual download/upload bridge — reachable in EVERY
  // failing case: the event carries the requesting node's id so the manual
  // download gets tagged `datencafe-<nodeId>-<name>` and a later upload is
  // routed back automatically (see src/services/dataBridge.ts).
  static async fetchFile(url: string, type = "csv", id = "") {
    let fetchResult: any;
    // (1) direct
    try {
      fetchResult = await testFetch(url, type);
      if (fetchResult.success) {
        return fetchResult
      }
      console.log("Load strategy: direct failed for " + url);
    } catch (e: any) {
      console.log("Load strategy: direct error: " + String(e));
    }
    // (2) proxy (login present)
    if (userStore.exists()) {
      try {
        fetchResult = await testFetch(url, type, true);
        if (fetchResult.success) {
          return fetchResult
        }
        console.log("Load strategy: proxy failed for " + url);
      } catch (e: any) {
        console.log("Load strategy: proxy error: " + String(e));
      }
    }
    // (3) manual download/upload bridge — always available
    console.log("Load strategy: offering manual download for " + url);
    await eventBus.emit(DcNode.signals.URLOADPREFIX, { id: id, url: url });
    return { success: false };
  }
  // methods
  json() {
    // return props with config and specs. Data fails due to wrong json
    // method but not methods
    const j = {
      id: this.id,
      name: this.name,
      classname: this.classname,
      config: this.config,
      sigs: this.signals,
      // data specs (port/columns/types) let an import detect an unchanged
      // input schema and skip the option rebuild — saved choices survive
      // (phase 07 design exchange)
      specs: this.specs,
    };
    DcNode.print("Object: " + JSON.stringify(j));
    return j;
  }
  setFunction(f: (...parms: any[]) => any) {
    this._eval = f;
    DcNode.print("Set function to: " + this._eval);
  }
  run(...args: any[]) {
    if (args == undefined) console.log("No args");
    DcNode.print("Evaluating with parms: " + JSON.stringify(args));
    return this._eval(...args);
  }
  // dummy up
  upload(file: any) {
    DcNode.print("upload");
  }
  // getters/setters
  // readonly first
  get id() {
    return this._id;
  }
  get specs() {
    return this._specs
  }
  set specs(x) {
    this._specs = x
  }
  get classname() {
    return this._cls;
  }
  get ports() {
    return this._ports;
  }
  get edges() {
    return this._edges;
  }
  //
  get name() {
    return this._name;
  }
  set name(x) {
    this._name = x;
  }
  get signals() {
    return this._signals.filter((s) => s.signal);
  }
  protected set signals(x) {
    this._signals = x;
  }
  get data(): any {
    return this._data;
  }
  set data(x) {
    this._data = x;
  }
  get config(): any {
    return this._config;
  }
  protected set config(x) {
    this._config = x;
  }
  get root(): boolean {
    return this._root;
  }
  set root(x) {
    this._root = x;
  }
  get valid(): boolean {
    return this._valid;
  }
  set valid(x) {
    this._valid = x;
  }
  get configured(): boolean {
    return this._configured;
  }
  set configured(x: boolean) {
    this._configured = x;
  }
  get icon(): string | null {
    return this._icon;
  }
  set icon(x) {
    this._icon = x;
  }
  get messaging() {
    return this._messaging;
  }
  get consent() {
    return DcNode.consent;
  }
}
