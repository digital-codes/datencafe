// csv node class, extends DcNode

import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";

function quantile(sorted: number[], q: number): number {
  if (sorted.length == 0) return NaN
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  if (lo == hi) return sorted[lo]
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo])
}

export class DataInfo extends DcNode {
  // properties
  static _display = false
  static _type = NodeSpec.PROC
  private updCnt = 0
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"]
    const edges: string[] = ["d"]
    // fill na option — value = the FILL VALUE (owner review obs. 8, clarified
    // 2026-12-19: a configured 4 fills NA cells with 4); 0 stays the off/
    // default state. min/max clamps removed so any number can be used.
    const cfg = {
      pop: "value",
      options: [
        {
          id: "fillna",
          type: "number",
          label: "FILL",
          value: "0"
        },
      ]
    }

    super(id, "datainfo", ports, edges,cfg)
    DcNode.print(DataInfo._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(super.id)
  }
  // getters/setters
  get type() { return DataInfo._type }
  get display() { return DataInfo._display }
  // methods
  async configure(options: any[]) {
    // we know the config structure here, so can just use the index
    const config = this.config
    for (let i = 0; i < options.length; i++) {
      // dual-field write: the value popover reads `.value` while the agent
      // seam (mapCurrents) writes `.current` — keep both in sync so state,
      // agent configuration and design export agree (owner review obs. 8)
      config.options[i].value = options[i]
      config.options[i].current = options[i]
    }
    // update
    this.config = config // update config
    // check if we have data already
    if (this.signals.length < 1) {
      return
    }
    DcNode.print("Updating with:" + this.signals[0].signal)
    await this.messaging.emit(this.signals[0].signal)
  }
  async updated(msg: string, y?: any) {
    // with a single source we are sure that update can deliver valid data
    // no need to check "hasData"
    this.updCnt++
    const src = msg.split("-")[1]
    DcNode.print(src + " updated " + this.id + ": " + String(this.updCnt))
    const dt = await DcNode.providers.getDataById(src)
    const df = await new DcNode.dfd.DataFrame(dt)
    // check fillna: the configured value IS the fill value (0 = off)
    const fillOpt = this.config.options[0]
    const fillValue = Number(fillOpt.current !== undefined && fillOpt.current !== "" ? fillOpt.current : fillOpt.value ?? "0")
    if (Number.isFinite(fillValue) && fillValue !== 0) {
      // NA values prevent describe — fill with the configured value (owner
      // clarification 2026-12-19: a given 4 means empty cells become 4)
      df.fillNA(fillValue)
    }
    // simple plot is missing row dlabels
    //df.describe().plot(divId).table()
    try {
      const ctypes = DcNode.dfd.ctypes(df)
      const numerics = ["int32", "float32"]
      const statLabels = ["count", "mean", "std", "median", "min", "max", "10%", "25%", "75%", "90%"]
      const ds1 = new DcNode.dfd.DataFrame({ "Type": statLabels })
      df.columnNames().forEach((c: string, i: number) => {
        if (numerics.includes(ctypes[i])) {
          const sorted = df.column(c).values.filter((v: any) => typeof v === "number" && !isNaN(v)) as number[]
          sorted.sort((a: number, b: number) => a - b)
          ds1.addColumn(c, [
            df.valueCount(c),
            df.mean(c),
            df.std(c),
            quantile(sorted, 0.5),
            df.min(c),
            df.max(c),
            quantile(sorted, 0.1),
            quantile(sorted, 0.25),
            quantile(sorted, 0.75),
            quantile(sorted, 0.9)
          ])
        } else {
          ds1.addColumn(c, statLabels.map(() => NaN))
        }
      })
      //await DcNode.providers.update(super.id,toJSON(this.df))
      const meta = await DcNode.providers.getMeta(this.id)
      meta.storagetype = StorageTypes.DATAFRAME
        await DcNode.providers.update(this.id, DcNode.dfd.toJSON(ds1),meta)
      //await subscribers.update(d.id,d.ep)
      await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
      await DelayTimer(20)
      await this.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
    } catch (e) {
      alert("Description failed — check the FILL option (fill value, 0 = off)")
      return
    }

  }
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }

}



