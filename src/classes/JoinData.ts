// proc node class, extends DcNode


import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";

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
  // methods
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
    if (oldSpecs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs;
      // set new config, default pick first column as x
      const config = this.config;
      config.pop = "mixed";
      config.options = []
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
      // only still-existing options keep their stored current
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
    // ------------------------
    /*
    get join columns
    */
    const first = this.config.options.findIndex((c: any) => {return (c.column && c.current == "First")})
    const second = this.config.options.findIndex((c: any) => {return (c.column && c.current == "Second")})
    //         value: ["Ignore", "Only-A", "Only-B", "Append", "Add", "Sub", "Mul", "Div"],
    /*
    */
    if (first == -1) return
    const joinCols: string[] = []
    joinCols.push(this.config.options[first].label) 
    if (second !== -1) 
      joinCols.push(this.config.options[second].label)

    const joinedDf = DcNode.dfd.merge(
      {
        left: dfA, right: dfB,
        on: joinCols, how: this.config.options[0].current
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
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
} 
