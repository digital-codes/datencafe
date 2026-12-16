// proc node class, extends DcNode


import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";
import type { Row } from "dflib";

function numOrNaN(v: any): number {
  return typeof v === "number" ? v : NaN
}

export class AddCols extends DcNode {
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
    super(id, "addcols", ports, edges)
    DcNode.print(AddCols._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return AddCols._type }
  get display() { return AddCols._display }
  // methods
  async configure(optionString: string) {
    // we know the config structure here, so can just use the index
    const options = JSON.parse(optionString)
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i]
      DcNode.print("Set option:" + options[i])
    }
    // now check the sources and make the operation
    // both ports need to be connect, so we must have 2 signals
    DcNode.print("Signals attached:" + JSON.stringify(this.signals))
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
    // ------------------------
    /* old
    // check mode
    const mode = this.config.options[0].current
    if (mode == "") {
      DcNode.print("Mode not configured")
      return
    } 
    */


    // go ahead
    DcNode.print("Updating with input ports attached")
    this.updCnt++
    // retrieve data
    const dtA = await DcNode.providers.getDataById(sigA.signal.split("-")[1])
    const dfA = await new DcNode.dfd.DataFrame(dtA)
    const dtB = await DcNode.providers.getDataById(sigB.signal.split("-")[1])
    const dfB = await new DcNode.dfd.DataFrame(dtB)
    // assume we need same index on both dataframes
    if (dfA.count() != dfB.count()) {
      DcNode.print("Indices not same length")
      // defer: a transient row-count mismatch must not clear saved choices
      return
    }
    // we have 2 ports, save type of columns, update config
    // get A and B columns
    const colsA = dfA.columnNames()
    const colsB = dfB.columnNames()
    const colsAB = colsA.filter((item: string) => colsB.includes(item)).sort()
    const colsAOnly = colsA.filter((item: string) => !colsB.includes(item)).sort()
    const colsBOnly = colsB.filter((item: string) => !colsA.includes(item)).sort()
    // rename colsA and B, in Dtaaframe and list!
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

    const colsAll = [...colsAB, ...colsAOnly, ...colsBOnly].sort()
    let currentCols: any[] = []
    if (this.config.options && (this.config.options.length > 0))
      currentCols = this.config.options.map((o: any) => o.label).sort()

    const haveSameElements = currentCols.every((value: any, index: number) => value === colsAll[index]);
    if (!haveSameElements || (currentCols.length == 0)) {
      // redo config here ...
      const config:any = {} // this.config;
      config.pop = "mixed";

      config.options = []
      // push common cols
      const typesA = DcNode.dfd.ctypes(dfA)
      const typesB = DcNode.dfd.ctypes(dfB)
      for (const c of colsAB) {
        // check datatype for numerics
        const idxA = colsA.findIndex((n: string) => n == c)
        const idxB = colsB.findIndex((n: string) => n == c)
        const numerics = ["int32", "float32"]
        let valueList = ["Ignore", "Only-A", "Only-B", "Append"]
        if (numerics.includes(typesA[idxA]) && numerics.includes(typesB[idxB])) {
          valueList = [...valueList, "Add", "Sub", "Mul", "Div"]
        }
        config.options.push(
          {
            id: c,
            type: "string",
            shared: true, // is on both sides
            label: c,
            select: true,
            value: valueList,
            current: "Ignore",
          }
        )
      }
      // push a and b only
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
      // merge surviving saved selections after the rebuild — only
      // still-existing options keep their stored current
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
    // here comes the real update
    /*
    loop over all columns and check mode
    */
    //         value: ["Ignore", "Only-A", "Only-B", "Append", "Add", "Sub", "Mul", "Div"],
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
    const dataCols = this.config.options
    for (const c of dataCols) {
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
        case "Add":
          DcNode.print("Add")
          {
            const av = dfARenamed.column(c.label).values
            const bv = dfBRenamed.column(c.label).values
            pushSeries(c.label, av.map((a: any, i: number) => numOrNaN(a) + numOrNaN(bv[i])))
          }
          break
        case "Sub":
          DcNode.print("Sub")
          {
            const av = dfARenamed.column(c.label).values
            const bv = dfBRenamed.column(c.label).values
            pushSeries(c.label, av.map((a: any, i: number) => numOrNaN(a) - numOrNaN(bv[i])))
          }
          break
        case "Mul":
          DcNode.print("Mul")
          {
            const av = dfARenamed.column(c.label).values
            const bv = dfBRenamed.column(c.label).values
            pushSeries(c.label, av.map((a: any, i: number) => numOrNaN(a) * numOrNaN(bv[i])))
          }
          break
        case "Div":
          DcNode.print("Div")
          {
            const av = dfARenamed.column(c.label).values
            const bv = dfBRenamed.column(c.label).values
            pushSeries(c.label, av.map((a: any, i: number) => numOrNaN(a) / numOrNaN(bv[i])))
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
    /* old ...
      // finally add string columns
      df = DcNode.dfd.concat({ dfList: [dfA.selectDtypes(['string']), df], axis: 1 })
    }
    */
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
