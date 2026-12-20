// proc node class, extends DcNode
// (agent fold: the separate combine folded into joindata — ONE two-input combine node with
// the methods keys (default; keyed merge unchanged) and index (row-aligned
// combination over the implicit row position, identical row counts AND key
// order required, mismatch defers quietly))


import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";
import type { Row } from "dflib";

export class JoinData extends DcNode {
  // properties
  static _type = NodeSpec.PROC
  private updCnt = 0
  // recursion guard for the one-shot re-run after a rebuild with restored
  // saved selections (import path)
  private rerunning = false
  static _display = false
  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ['A', 'B']
    const edges: string[] = ['d']
    super(id, "joindata", ports, edges)
    DcNode.print(JoinData._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return JoinData._type }
  get display() { return JoinData._display }
  // -----------------------------------------------------------
  // method discovery: the serialized option contract is
  //   [method, ...rest]; a config WITHOUT a method entry is a legacy
  // keyed design and keeps behaving as keys (design decision 1).
  private requestedMethod(): "keys" | "index" {
    const o = this.config?.options as Array<Record<string, unknown>> | undefined
    if (o && o.length > 0 && o[0]?.id === "method")
      return o[0]?.current === "index" ? "index" : "keys"
    return "keys"
  }
  private layout(): "none" | "keys" | "index" | "legacy" {
    const o = this.config?.options as Array<Record<string, unknown>> | undefined
    if (!o || o.length === 0) return "none"
    if (o[0]?.id === "method") {
      if (o[1]?.id === "mode") return "keys"
      const first = o[1] as { shared?: boolean; column?: boolean } | undefined
      return first && typeof first.shared === "boolean" ? "index" : "none"
    }
    return "legacy" // keyed shape without the method entry
  }
  // ------------------------------------------------------------ methods
  async configure(optionString: string) {
    // we know the config structure here, so can just use the index
    const options = JSON.parse(optionString)
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i]
      DcNode.print("Set option:" + options[i])
    }
    // just use first signal to trigger an update
    DcNode.print("Updating with:" + this.signals[0].signal)
    // check if complete
    if (this.signals.length < 2) {
      // defer: keep the staged choices until the second input attaches
      return
    }
    // just use first signal to trigger an update
    DcNode.print("Updating with:" + this.signals[0].signal)
    //await this.messaging.emit(this.signals[0].signal)
    this.updated(this.signals[0].signal)
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    const storedOptions = this.config
      .options as Array<{ id: string; current?: unknown }>
    // update only when both ports attached
    // with 2 source we are neet to check if both are valid
    // check with "hasData"
    DcNode.print("Update for " + msg + ", " + this.id + "," + JSON.stringify(this.signals))
    // check ports
    if (this.signals.length < 2) {
      DcNode.print("Update. Too few sources for " + this.id)
      // defer: keep the stored options until the second input attaches
      // (import contract: never clear saved choices, phase 07)
      return
    }

    // both ports connected. check columns and create config
    // in this case, we need to iterate over the attached signals to find the sources
    // to be more precise, we need to find source for port a and b selectively
    const sigA = this.signals.find(s => s.port == "A")
    const sigB = this.signals.find(s => s.port == "B")
    if ((sigA == undefined) || (sigB === undefined))
      throw (new Error("Invalid signals"))
    // even if sources attached, data might not be available. check this first
    if (!DcNode.providers.hasData(sigA.signal.split("-")[1])) {
      DcNode.print("No data port A")
      // defer on missing input data
      return
    }
    if (!DcNode.providers.hasData(sigB.signal.split("-")[1])) {
      DcNode.print("No data port B")
      // defer on missing input data
      return
    }
    // -------
    // go ahead
    DcNode.print("Updating with input ports attached")
    this.updCnt++
    // retrieve data
    const dtA = await DcNode.providers.getDataById(sigA.signal.split("-")[1])
    const dfA = await new DcNode.dfd.DataFrame(dtA)
    const colsA = dfA.columnNames()
    const dtB = await DcNode.providers.getDataById(sigB.signal.split("-")[1])
    const dfB = await new DcNode.dfd.DataFrame(dtB)
    const colsB = dfB.columnNames()
    const oldSpecs = this.specs;
    const specs: DataSpecs[] = [
      {
        port: "A",
        columns: colsA,
        types: DcNode.dfd.ctypes(dfA),
      },
      {
        port: "B",
        columns: colsB,
        types: DcNode.dfd.ctypes(dfB),
      },
    ];
    const method = this.requestedMethod()
    const layout = this.layout()
    const schemaChanged = oldSpecs.length == 0 || this.specsChanged(specs)
    const shapeFlipped =
      (method === "index" && layout !== "index") ||
      (method === "keys" && layout !== "keys" && layout !== "legacy")
    if (schemaChanged || shapeFlipped) {
      this.specs = specs;
      if (method === "index") {
        this.rebuildIndexOptions(storedOptions, layout, msg)
      } else {
        this.rebuildKeysOptions(storedOptions, layout, msg, dfA, colsA)
      }
      // we're done (config rebuild cancels this update; the rerunning guard
      // re-enters once for restored import selections)
      DcNode.print("New config. cancel update")
      return
    }
    if (method === "index") {
      await this.runIndexCombine(dfA, dfB)
      return
    }
    // ------------------------
    /*
    get join columns (keys mode — unchanged by the fold)
    */
    const first = this.config.options.findIndex((c: any) => {return (c.column && c.current == "First")})
    const second = this.config.options.findIndex((c: any) => {return (c.column && c.current == "Second")})
    if (first == -1) return
    const joinCols: string[] = []
    joinCols.push(this.config.options[first].label)
    if (second !== -1)
      joinCols.push(this.config.options[second].label)

    const joinedDf = DcNode.dfd.merge(
      {
        left: dfA, right: dfB,
        on: joinCols, how: this.config.options[1].current
      })
      joinedDf.print(5)

    // put data into store then send message
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(joinedDf), meta)
    await DelayTimer(20)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await this.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
  }

  // ---------------------------------------------------------
  // keys-mode option rebuild — the historical keyed layout plus the new
  // method option as the FIRST serialized entry (design decision 4)
  private rebuildKeysOptions(
    storedOptions: Array<{ id: string; current?: unknown }>,
    layout: "none" | "keys" | "index" | "legacy",
    msg: string,
    dfA: InstanceType<any>,
    colsA: string[]
  ) {
    const config = this.config;
    config.pop = "mixed";
    config.options = []
    config.options.push(
      {
        id: "method",
        type: "string",
        label: "Method",
        column: false, // indicate no col value
        select: true,
        value: ["keys", "index"],
        current: "keys",
      }
    )
    config.options.push(
      {
        id: "mode",
        type: "string",
        label: "Mode",
        column: false, // indicate no col value
        select: true,
        value: ["inner","outer","left"],
        current: "inner",
      }
    )
    // push colsA
    for (const c of colsA) {
      config.options.push(
        {
          id: c,
          type: "string",
          label: c,
          column: true, // indicate col value
          select: true,
          value: ["Ignore","First","Second"],
          current: "Ignore",
        }
      )
    }
    // merge surviving saved selections (join keys) after the rebuild —
    // only still-existing options keep their stored current; selections
    // from an index-shaped config are NOT carried over (design decision 3)
    if (layout === "keys" || layout === "legacy")
      this.restoreCurrents(storedOptions, config.options);
    this.config = config;
    // import path: with saved selections restored the operation can run
    // at once — one re-run (the rebuild branch otherwise cancels and the
    // set pipeline would stay uncomputed in a legacy/spec-less document)
    if (
      Array.isArray(storedOptions) &&
      storedOptions.length > 0 &&
      (layout === "none" || layout === "legacy" || layout === "keys") &&
      !this.rerunning
    ) {
      this.rerunning = true;
      try {
        void msg;
        return this.updated("");
      } finally {
        this.rerunning = false
      }
    }
  }

  // ---------------------------------------------------------
  // index-mode option rebuild — the fold of the former positional picker
  // (shared: Ignore/Only-A/Only-B/Append; one-sided col_A/col_B:
  // Ignore/Append), method first (design decision 4)
  private rebuildIndexOptions(
    storedOptions: Array<{ id: string; current?: unknown }>,
    layout: "none" | "keys" | "index" | "legacy",
    msg: string
  ) {
    void msg
    const colsA = (this.specs.find((s: DataSpecs) => s.port === "A")?.columns ?? []) as string[]
    const colsB = (this.specs.find((s: DataSpecs) => s.port === "B")?.columns ?? []) as string[]
    const colsAB = colsA.filter((item: string) => colsB.includes(item)).sort()
    const colsAOnly = colsA.filter((item: string) => !colsB.includes(item)).map((n: string) => n + "_A").sort()
    const colsBOnly = colsB.filter((item: string) => !colsA.includes(item)).map((n: string) => n + "_B").sort()
    const config = this.config;
    config.pop = "mixed";
    config.options = []
    config.options.push(
      {
        id: "method",
        type: "string",
        label: "Method",
        column: false, // indicate no col value
        select: true,
        value: ["keys", "index"],
        current: "index",
      }
    )
    // push shared cols
    for (const c of colsAB) {
      config.options.push(
        {
          id: c,
          type: "string",
          shared: true, // is on both sides
          label: c,
          select: true,
          value: ["Ignore", "Only-A", "Only-B", "Append"],
          current: "Ignore",
        }
      )
    }
    // push one-sided cols (side markers baked into the labels)
    for (const c of [...colsAOnly, ...colsBOnly]) {
      config.options.push(
        {
          id: c,
          type: "string",
          shared: false, // is on one side only
          label: c,
          select: true,
          value: ["Ignore", "Append"],
          current: "Ignore",
        }
      )
    }
    // merge surviving saved selections after the rebuild — restored only
    // within the SAME method shape (design decision 3)
    if (layout === "index")
      this.restoreCurrents(storedOptions, config.options);
    this.config = config;
    // import path: with saved selections restored the operation can run
    // at once — one re-run (the rebuild branch otherwise cancels and the
    // set pipeline would stay uncomputed in a legacy/spec-less document)
    if (
      Array.isArray(storedOptions) &&
      storedOptions.length > 0 &&
      layout === "index" &&
      !this.rerunning
    ) {
      this.rerunning = true;
      try {
        return this.updated("");
      } finally {
        this.rerunning = false
      }
    }
  }

  // ---------------------------------------------------------
  // index-mode engine — the exact former positional combine
  // (parity by construction; the dfd.merge helper-key alternative was
  // evaluated and dropped: dflib's join deforms non-key shared columns to
  // `_r` copies — see design decision 2). Row-count mismatch defers
  // without publishing and without clearing stored selections.
  private async runIndexCombine(
    dfA: any,
    dfB: any
  ): Promise<void> {
    // assume we need same index on both dataframes
    if (dfA.count() != dfB.count()) {
      DcNode.print("Indices not same length")
      // defer: a transient row-count mismatch must not clear saved choices
      return
    }
    // we have 2 ports, save column lists, rename one-sided columns
    const colsA = dfA.columnNames()
    const colsB = dfB.columnNames()
    const colsAB = colsA.filter((item: string) => colsB.includes(item)).sort()
    const colsAOnly = colsA.filter((item: string) => !colsB.includes(item)).sort()
    const colsBOnly = colsB.filter((item: string) => !colsA.includes(item)).sort()
    // rename one-sided cols in A and B copies (marker labels per side)
    const colMapA: any = {}
    for (const idx in colsAOnly) {
      colMapA[colsAOnly[idx]] = colsAOnly[idx] + "_A"
      colsAOnly[idx] = colsAOnly[idx] + "_A"
    }
    const dfARenamed = new DcNode.dfd.DataFrame(dfA.toJSON(true) as Row[], dfA.columnNames())
    dfARenamed.renameColumns(colMapA)
    const colMapB: any = {}
    for (const idx in colsBOnly) {
      colMapB[colsBOnly[idx]] = colsBOnly[idx] + "_B"
      colsBOnly[idx] = colsBOnly[idx] + "_B"
    }
    const dfBRenamed = new DcNode.dfd.DataFrame(dfB.toJSON(true) as Row[], dfB.columnNames())
    dfBRenamed.renameColumns(colMapB)
    // here comes the real update: loop over all columns and check role
    const outCols: string[] = []
    const outVals: any[][] = []
    let seriesCounter = 0
    const pushSeries = (name: string, values: any[]) => {
      seriesCounter++
      let colName = name
      if (outCols.includes(colName)) {
        colName = `${colName}_${seriesCounter}`
      }
      outCols.push(colName)
      outVals.push(values)
    }
    for (const c of this.config.options) {
      switch (c.current) {
        case "Only-A":
          DcNode.print("A only")
          if (c.shared || c.label.endsWith("_A")) {
            pushSeries(c.label, dfARenamed.column(c.label).values)
          }
          break
        case "Only-B":
          DcNode.print("B only")
          if (c.shared || c.label.endsWith("_B")) {
            pushSeries(c.label, dfBRenamed.column(c.label).values)
          }
          break
        case "Append":
          DcNode.print("Append")
          if (!c.shared && c.label.endsWith("_A")) {
            pushSeries(c.label, dfARenamed.column(c.label).values)
          }
          if (!c.shared && c.label.endsWith("_B")) {
            pushSeries(c.label, dfBRenamed.column(c.label).values)
          }
          if (c.shared) {
            pushSeries(c.label, dfARenamed.column(c.label).values)
            pushSeries(c.label, dfBRenamed.column(c.label).values)
          }
          break
        default:
          // ignore case
          break
      }
    }
    if (outCols.length == 0) {
      DcNode.print("Nothing selected")
      return
    }
    const rowList: Row[] = []
    for (let i = 0; i < dfA.count(); i++) {
      const row: Row = {}
      for (let j = 0; j < outCols.length; j++) {
        row[outCols[j]] = outVals[j][i]
      }
      rowList.push(row)
    }
    const df = new DcNode.dfd.DataFrame(rowList, outCols)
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
