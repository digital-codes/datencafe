// proc node class, extends DcNode
//
// SQL-style aggregation ("SELECT keys, AGG(...) FROM t GROUP BY keys"):
// every input column carries exactly one role — Group (key column, kept
// as-is), Ignore (dropped), or an aggregate (Sum/Count/Min/Max/Mean/Median,
// numeric columns only). A node-level fillna option (0 / Backfill /
// Forwardfill, default 0) resolves missing values in every AGGREGATE
// column before the aggregate is computed; Group columns stay raw.

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";
import type { Row } from "dflib";

const NUMERICS = ["int32", "float32"];
const AGG_OPS = ["Sum", "Count", "Min", "Max", "Mean", "Median"];
const FILLNA_ID = "fillna";
const FILLNA_VALUES = ["0", "Backfill", "Forwardfill"];
// record separator between key values so multi-column keys cannot collide
const KEY_SEP = "\u0001";

type FillMode = "zero" | "ffill" | "bfill";

// missing = NaN number, null or undefined (numeric aggregate columns)
function isMissing(v: any): boolean {
  return v === null || v === undefined || (typeof v === "number" && isNaN(v));
}

// dflib fillNA(value|ffill|bfill) semantics, applied to one aggregate
// column's values in row order: 0 replaces missing with 0, ffill carries
// the previous valid value forward, bfill the next valid value backward;
// values still missing at an edge stay NaN
function applyFill(values: any[], mode: FillMode): any[] {
  const out = values.slice();
  if (mode === "zero") {
    for (let i = 0; i < out.length; i++) {
      if (isMissing(out[i])) out[i] = 0;
    }
    return out;
  }
  if (mode === "ffill") {
    let last: any = NaN;
    for (let i = 0; i < out.length; i++) {
      if (isMissing(out[i])) out[i] = last;
      else last = out[i];
    }
    return out;
  }
  let next: any = NaN;
  for (let i = out.length - 1; i >= 0; i--) {
    if (isMissing(out[i])) out[i] = next;
    else next = out[i];
  }
  return out;
}

// aggregates skip values that remain missing after the fill; an empty
// valid set yields NaN (same contract as the dflib primitives)
function aggregate(op: string, values: any[]): number {
  const vals = values.filter((v) => !isMissing(v)) as number[];
  if (vals.length === 0) return NaN;
  switch (op) {
    case "Sum":
      return vals.reduce((a, b) => a + b, 0);
    case "Min":
      return Math.min(...vals);
    case "Max":
      return Math.max(...vals);
    case "Mean":
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    case "Median": {
      const sorted = [...vals].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
    }
    default:
      return NaN;
  }
}

export class AggValues extends DcNode {
  // properties
  static _type = NodeSpec.PROC
  private updCnt = 0
  // recursion guard for the one-shot re-run after a rebuild with restored
  // saved selections (import path)
  private rerunning = false
  static _display = false
  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ['A']
    const edges: string[] = ['d']
    super(id, "aggvalues", ports, edges)
    DcNode.print(AggValues._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return AggValues._type }
  get display() { return AggValues._display }
  // methods
  // --------------------------------------------------
  async configure(optionString: string) {
    // we know the config structure here, so can just use the index
    const options = JSON.parse(optionString);
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i];
      DcNode.print("Set option:" + options[i]);
    }
    if (this.signals.length < 1) {
      // defer: keep the staged choices until the input attaches
      return;
    }
    // just use first signal to trigger an update
    DcNode.print("Updating with:" + this.signals[0].signal)
    this.updated(this.signals[0].signal)
  }
  // --------------------------------------------------
  async updated(msg: string, y?: any) {
    const storedOptions = this.config
      .options as Array<{ id: string; current?: unknown }>
    this.updCnt++;
    DcNode.print("Update for " + msg + ", " + this.id + "," + JSON.stringify(this.signals))
    // check ports
    if (this.signals.length < 1) {
      DcNode.print("Update. Too few sources for " + this.id)
      // defer: keep the stored options until the input attaches
      return
    }

    const src = msg.split("-")[1];
    const dt = await DcNode.providers.getDataById(src);
    const df = await new DcNode.dfd.DataFrame(dt);
    const cols = df.columnNames();
    const oldSpecs = this.specs;
    const specs: DataSpecs[] = [
      {
        port: "A",
        columns: cols,
        types: DcNode.dfd.ctypes(df),
      },
    ];
    if (oldSpecs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs;
      // -------
      // set config from columns: the fill strategy first, then one role
      // select per column (numeric columns aggregate, the rest only carry)
      const types = DcNode.dfd.ctypes(df);
      const config = this.config;
      config.pop = "mixed";
      config.options = [
        {
          id: FILLNA_ID,
          type: "string",
          label: "Fill NA (aggregates)",
          select: true,
          value: FILLNA_VALUES,
          current: "0",
        },
      ];
      for (let i = 0; i < cols.length; i++) {
        const numeric = NUMERICS.includes(types[i]);
        config.options.push({
          id: cols[i],
          type: "string",
          label: cols[i],
          select: true,
          value: numeric ? ["Group", "Ignore", ...AGG_OPS] : ["Group", "Ignore"],
          current: numeric ? "Sum" : "Group",
        });
      }
      // merge the saved choices after the rebuild — kept only when the
      // column still exists and the value is in the (new) option list
      // (import contract, phase 07)
      this.restoreCurrents(storedOptions, config.options);
      this.config = config;
      // import path: with saved selections restored the operation can run
      // at once — one re-run (the rebuild branch otherwise cancels and the
      // set pipeline would stay uncomputed in a legacy/spec-less document)
      if (
        Array.isArray(storedOptions) &&
        storedOptions.length > 0 &&
        !this.rerunning
      ) {
        this.rerunning = true;
        try {
          await this.updated(msg)
        } finally {
          this.rerunning = false
        }
      }
      // we're done
      DcNode.print("New config. cancel update")
      return
    }

    // roles from the live options (input column order, fillna skipped)
    const roleOpts = (this.config.options as Array<any>).filter(
      (o: any) => o.id !== FILLNA_ID
    );
    const known = new Set(cols);
    const liveRoles = roleOpts.filter((o: any) => known.has(o.id));
    const groupCols = liveRoles
      .filter((o: any) => o.current === "Group")
      .map((o: any) => o.id);
    if (groupCols.length === 0) {
      // loud empty output: no keys configured — never pass the input through
      DcNode.print("No group column configured, empty output")
      const outCols = liveRoles
        .filter((o: any) => o.current !== "Ignore")
        .map((o: any) => o.id);
      await this.publish(new DcNode.dfd.DataFrame([], outCols as string[]));
      return;
    }

    // fill strategy for the aggregate columns
    const mode: FillMode = this.readFillMode();

    // raw column values, materialised once per column
    const raw = new Map<string, any[]>();
    const columnOf = (c: string) => {
      if (!raw.has(c)) raw.set(c, df.column(c).values);
      return raw.get(c)!;
    };

    // bucket the row indices by the key combination (first-appearance order)
    const buckets = new Map<string, number[]>();
    for (let i = 0; i < df.count(); i++) {
      const key = groupCols.map((c) => String(columnOf(c)[i])).join(KEY_SEP);
      const b = buckets.get(key);
      if (b === undefined) buckets.set(key, [i]);
      else b.push(i);
    }

    // one output row per key combination: keys first, then the value
    // columns in input order
    const valueOpts = liveRoles.filter(
      (o: any) => o.current !== "Group" && o.current !== "Ignore"
    ); // i.e. the aggregate roles
    const rows: Row[] = [];
    for (const idxs of buckets.values()) {
      const row: Row = {};
      for (const c of groupCols) row[c] = columnOf(c)[idxs[0]];
      for (const o of valueOpts) {
        const col = o.id as string;
        const slice = idxs.map((i) => columnOf(col)[i]);
        switch (o.current) {
          case "Count":
            // every row of the group counts
            row[col] = idxs.length;
            break;
          default:
            // Sum/Min/Max/Mean/Median on the filled column slice
            row[col] = aggregate(o.current as string, applyFill(slice, mode));
            break;
        }
      }
      rows.push(row);
    }
    const outCols = [
      ...groupCols,
      ...valueOpts.map((o: any) => o.id as string),
    ];
    await this.publish(new DcNode.dfd.DataFrame(rows, outCols));
  }
  // ------------
  private readFillMode(): FillMode {
    const opt = (this.config.options as Array<any>).find(
      (o: any) => o.id === FILLNA_ID
    );
    if (!opt) return "zero";
    switch (opt.current) {
      case "Forwardfill":
        return "ffill";
      case "Backfill":
        return "bfill";
      default:
        return "zero";
    }
  }
  // ------------
  private async publish(df: any) {
    // put data into store then send message
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(df), meta)
    await DelayTimer(20)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await this.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
  }
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
}
