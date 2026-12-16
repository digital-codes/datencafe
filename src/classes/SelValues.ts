// proc node class, extends DcNode (2026-12-12, owner-approved flow):
// "Gruppenwerte auswählen" — emits the DISTINCT values of one input column
// as a single-column dataframe. Its output is the data-class list (e.g.
// districts) that feeds SelectRows' port B, exactly the recipe
// "filter-by-data-class" (src/assets/agent/recipes.*.json).

import { DcNode } from "./DcNode"
import { NodeSpec } from "@/services/GlobalDefs"
import { DataSpecs } from "./DcNode"
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs"

export class SelValues extends DcNode {
  // properties
  static _type = NodeSpec.PROC
  static _display = false
  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ["A"]
    const edges: string[] = ["d"]
    super(id, "selvalues", ports, edges)
    DcNode.print(SelValues._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() {
    return SelValues._type
  }
  get display() {
    return SelValues._display
  }
  // methods
  async configure(optionString: string) {
    DcNode.print("Signals attached:" + JSON.stringify(this.signals))
    if (this.signals.length < 1) {
      this.config.options = []
      this.specs = []
      return
    }
    const options = JSON.parse(optionString)
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i]
      DcNode.print("Set option:" + options[i])
    }
    this.updated(this.signals[0].signal)
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    DcNode.print("Update for " + msg + ", " + this.id + "," + JSON.stringify(this.signals))
    // check ports
    const sigA = this.signals.find(s => s.port == "A")
    if (sigA == undefined) {
      DcNode.print("Update. Too few sources for " + this.id)
      return
    }
    // even if source attached, data might not be available. check this first
    if (!DcNode.providers.hasData(sigA.signal.split("-")[1])) {
      DcNode.print("No data port A")
      this.config.options = []
      return
    }
    // -------
    DcNode.print("Updating with input ports attached")
    // retrieve data
    const dtA = await DcNode.providers.getDataById(sigA.signal.split("-")[1])
    const dfA = await new DcNode.dfd.DataFrame(dtA)
    const colsA = dfA.columnNames()
    const oldSpecs = this.specs
    const specs: DataSpecs[] = [
      {
        port: "A",
        columns: colsA,
        types: DcNode.dfd.ctypes(dfA),
      },
    ]
    if (oldSpecs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs
      // set new config: choose the class column (default first)
      const config = this.config
      config.pop = "mixed"
      config.options = []
      config.options.push(
        {
          id: "columns",
          type: "string",
          label: "Columns",
          select: true,
          value: colsA,
          current: colsA[0],
        }
      )
      this.config = config
      // we're done — the next signal/configure applies the selection
      DcNode.print("New config. cancel update")
      return
    }
    // ------------------------
    // selected column -> distinct values (the "group values")
    const selCol = this.config.options.find((o: any) => o.id == "columns").current
    const distinct = Array.from(new Set(dfA.column(selCol).values as unknown[]))
    const rows = distinct.map((v: unknown) => ({ [selCol]: v }))
    const outDf = new DcNode.dfd.DataFrame(rows as any, [selCol])

    // put data into store then send message
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(outDf), meta)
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
