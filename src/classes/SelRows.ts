// proc node class, extends DcNode


import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";
import type { Row } from "dflib";

export class SelRows extends DcNode {
  // properties
  static _type = NodeSpec.PROC
  private updCnt = 0
  static _display = false
  // recursion guard for the one-shot re-run after a rebuild with restored
  // saved selections (import path)
  private rerunning = false
  // column the current port-B-less filter list was built from (dirty flag
  // for the 2026-12-12 owner change: port B is optional — without it the
  // filter choices are the DISTINCT values of the selected column of A,
  // so a single input turns the first column into a data class selector)
  private lastFilterCol = ""
  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ['A', 'B']
    const edges: string[] = ['d']
    super(id, "selrows", ports, edges)
    DcNode.print(SelRows._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return SelRows._type }
  get display() { return SelRows._display }
  // methods
  async configure(optionString: string) {
    // port B is optional: one attached data source is enough to configure.
    // With no source attached the staged choices are KEPT (defer, never
    // clear — phase-07 import contract) until the input attaches.
    DcNode.print("Signals attached:" + JSON.stringify(this.signals))
    if (!Array.isArray(this.config.options)) {
      // same fresh-node normalization as in updated(): configure() must
      // never crash on an options-less storage shape
      this.config = { ...this.config, options: [] }
    }
    if (this.signals.length < 1) {
      return
    }
    const options = JSON.parse(optionString)
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i]
      DcNode.print("Set option:" + options[i])
    }
    // just use first signal to trigger an update
    DcNode.print("Updating with:" + this.signals[0].signal)
    //await this.messaging.emit(this.signals[0].signal)
    this.updated(this.signals[0].signal)
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    // port A is the data to filter; port B (optional) supplies the filter
    // value list. Without B the choices are the distinct values of the
    // selected column of A — the column acts as its data class. Rebuild
    // that list whenever the selected column changes.
    DcNode.print("Update for " + msg + ", " + this.id + "," + JSON.stringify(this.signals))
    // fresh proc nodes carry NO options array (config = the type info, the
    // storage shape exports {}); the rebuild below reads config.options —
    // normalize once here, otherwise the reveal dies on a silent async
    // TypeError ("reading 'some'") and the node stays unconfigurable
    // FOREVER (owner report 2026-12-16, flow-x: selrows after agent build)
    if (!Array.isArray(this.config.options)) {
      this.config = { ...this.config, options: [] }
      DcNode.print("Normalized empty config for " + this.id)
    }
    // check ports
    if (this.signals.length < 1) {
      DcNode.print("Update. Too few sources for " + this.id)
      // defer: keep the stored options until the input attaches
      // (never clear — a transient missing input must not wipe choices)
      return
    }

    // find the source for port a (b selectively, it may be unattached)
    const sigA = this.signals.find(s => s.port == "A")
    const sigB = this.signals.find(s => s.port == "B")
    if (sigA == undefined)
      throw (new Error("Invalid signals"))
    // even if source attached, data might not be available. check this first
    if (!DcNode.providers.hasData(sigA.signal.split("-")[1])) {
      DcNode.print("No data port A")
      // defer, never clear (phase-07 import contract)
      return
    }
    if (sigB !== undefined && !DcNode.providers.hasData(sigB.signal.split("-")[1])) {
      DcNode.print("No data port B")
      // defer, never clear (phase-07 import contract)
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
    // port B value list (optional single-column data class source)
    let valueList: unknown[] = []
    let dfB: any = null
    if (sigB !== undefined) {
      const dtB = await DcNode.providers.getDataById(sigB.signal.split("-")[1])
      dfB = await new DcNode.dfd.DataFrame(dtB)
      const colsB = dfB.columnNames()
      if (colsB.length != 1) {
        alert("Invalid data on port B. Expect exactly 1 column")
        DcNode.print("Invalid data on port B. Expect exactly 1 column")
        return
      }
      valueList = dfB.column(colsB[0]).values as unknown[]
    }
    const oldSpecs = this.specs;
    const specs: DataSpecs[] = [
      {
        port: "A",
        columns: colsA,
        types: DcNode.dfd.ctypes(dfA),
      },
    ];
    if (dfB !== null) {
      specs.push({
        port: "B",
        columns: dfB.columnNames(),
        types: DcNode.dfd.ctypes(dfB),
      });
    }
    // the option list must carry the three filter options; an imported
    // document that obeys the old clear-on-missing behaviour ships specs
    // with WIPED options — treat that as needing a rebuild too
    const haveFilterOptions = ["mode", "columns", "filter"].every((id) =>
      (this.config.options as Array<any>).some((o) => o.id === id)
    )
    if (oldSpecs.length == 0 || this.specsChanged(specs) || !haveFilterOptions) {
      this.specs = specs;
      const storedOptions = this.config
        .options as Array<{ id: string; current?: unknown }>
      // set new config, default pick first column as filter column
      const config = this.config;
      config.pop = "mixed";
      config.options = []
      const firstCol = colsA[0]
      const firstList = sigB !== undefined
        ? valueList
        : (Array.from(new Set(dfA.column(firstCol).values as unknown[])))
      config.options.push(
        {
          id: "mode",
          type: "string",
          label: "Mode",
          select: true,
          value: ["equal", "not equal", "less", "less or equal", "greater", "greater or equal"],
          current: "equal",
        }
      )
      // push columns 
      config.options.push(
        {
          id: "columns",
          type: "string",
          label: "Columns",
          select: true,
          value: colsA,
          current: firstCol,
        }
      )
      // push filters
      config.options.push(
        {
          id: "filter",
          type: "string",
          label: "Filter",
          select: true,
          value: firstList,
          current: (firstList[0] as unknown) ?? "",
        }
      )
      // merge surviving saved choices after the rebuild — select currents
      // are kept only when still in the value list (import contract)
      this.restoreCurrents(storedOptions, config.options);
      // the filter list must match the (possibly restored) filter column
      const colOpt = config.options.find((o: any) => o.id === "columns")
      const filterCol = (colOpt.current as string) ?? firstCol
      if (filterCol !== firstCol) {
        const list = sigB !== undefined
          ? valueList
          : (Array.from(new Set(dfA.column(filterCol).values as unknown[])))
        const filterOpt = config.options.find((o: any) => o.id === "filter")
        filterOpt.value = list
        if (!(list as unknown[]).includes(filterOpt.current)) {
          filterOpt.current = (list[0] as unknown) ?? ""
        }
      }
      this.lastFilterCol = filterCol
      this.config = config;
      // import path: with restored saved selections the operation can run
      // at once — one re-run (the rebuild branch otherwise cancels and the
      // set pipeline would stay uncomputed)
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
    // ------------------------
    // get column and mode
    const filterCol = this.config.options.find((o: any) => o.id == "columns").current
    let filterVal = this.config.options.find((o: any) => o.id == "filter").current
    const mode = this.config.options.find((o: any) => o.id == "mode").current
    // port B absent: the filter list is the distinct values of the selected
    // column (its data classes). Keep it in sync when the column changes —
    // and fall through, so ONE configure round applies the filter.
    if (sigB === undefined) {
      const distinct = Array.from(new Set(dfA.column(filterCol).values as unknown[]))
      const filterOpt = this.config.options.find((o: any) => o.id == "filter")
      if (this.lastFilterCol !== filterCol || !distinct.includes(filterVal)) {
        filterOpt.value = distinct
        if (!distinct.includes(filterVal)) filterOpt.current = (distinct[0] as unknown) ?? ""
        this.lastFilterCol = filterCol
        filterVal = this.config.options.find((o: any) => o.id == "filter").current
        DcNode.print("Filter list rebuilt for column " + filterCol)
      }
    }
    // find index in columns
    const colIdx = colsA.findIndex((c: string) => c == filterCol)
    const filterType = DcNode.dfd.ctypes(dfA)[colIdx]
    switch (filterType) {
      case "int32":
        if (typeof(filterVal) == "string")
        filterVal = parseInt(filterVal)
        break;
      case "float32":
        if (typeof(filterVal) == "string")
        filterVal = parseFloat(filterVal)
        break;
        case "string":
          if (typeof(filterVal) != "string")
          filterVal = String(filterVal)
          break;
        default:
        break;
    }

    let newDf = dfA
    switch (mode) {
      case "equal":
        {
          const mask = dfA.column(filterCol).eq(filterVal).values as boolean[]
          newDf = new DcNode.dfd.DataFrame((dfA.toJSON(true) as Row[]).filter((_, i) => mask[i]), dfA.columnNames())
        }
        break;
      case "not equal":
        {
          const mask = dfA.column(filterCol).ne(filterVal).values as boolean[]
          newDf = new DcNode.dfd.DataFrame((dfA.toJSON(true) as Row[]).filter((_, i) => mask[i]), dfA.columnNames())
        }
        break;
      case "less":
        {
          const mask = dfA.column(filterCol).lt(filterVal).values as boolean[]
          newDf = new DcNode.dfd.DataFrame((dfA.toJSON(true) as Row[]).filter((_, i) => mask[i]), dfA.columnNames())
        }
        break;
      case "less or equal":
        {
          const mask = dfA.column(filterCol).le(filterVal).values as boolean[]
          newDf = new DcNode.dfd.DataFrame((dfA.toJSON(true) as Row[]).filter((_, i) => mask[i]), dfA.columnNames())
        }
        break;
      case "greater":
        {
          const mask = dfA.column(filterCol).gt(filterVal).values as boolean[]
          newDf = new DcNode.dfd.DataFrame((dfA.toJSON(true) as Row[]).filter((_, i) => mask[i]), dfA.columnNames())
        }
        break;
      case "greater or equal":
        {
          const mask = dfA.column(filterCol).ge(filterVal).values as boolean[]
          newDf = new DcNode.dfd.DataFrame((dfA.toJSON(true) as Row[]).filter((_, i) => mask[i]), dfA.columnNames())
        }
        break;
      default:
        newDf = dfA
        break;
    }
    newDf.print()

    // put data into store then send message
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(newDf), meta)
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
