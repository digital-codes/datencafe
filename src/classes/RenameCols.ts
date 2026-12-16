// proc node class, extends DcNode


import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";

export class RenameCols extends DcNode {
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
    super(id, "renamecols", ports, edges)
    DcNode.print(RenameCols._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return RenameCols._type }
  get display() { return RenameCols._display }
  // methods
  // methods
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
    //await this.messaging.emit(this.signals[0].signal)
    this.updated(this.signals[0].signal)
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    const storedOptions = this.config
      .options as Array<{ id: string; current?: unknown }>
    DcNode.print("Update for " + msg + ", " + this.id + "," + JSON.stringify(this.signals))
    // check ports
    if (this.signals.length < 1) {
      DcNode.print("Update. Too few sources for " + this.id)
      // defer: keep the stored options until the input attaches
      return
    }

    const src = msg.split("-")[1];
    const dt = await DcNode.providers.getDataById(src);
    let df = await new DcNode.dfd.DataFrame(dt);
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
      // set new config
      // -------
      // set config from columns
      const config = this.config;
      config.pop = "mixed";
      config.options = []
      // push cols
      for (const c of cols) {
        config.options.push(
          {
            id: c,
            type: "string",
            label: c,
            select: false,
            value: c,
            current: c
          }
        )
      }
      // merge surviving saved renames after the rebuild — a stored current
      // is restored onto the still-existing column (free-form option rule).
      // An EMPTY stored target (a DROP) must survive too — the generic
      // restoreCurrents skips empty currents by design, so it is re-applied
      // here explicitly (owner report 2026-12-14: drops vanished on import)
      this.restoreCurrents(storedOptions, config.options);
      for (const o of config.options) {
        const prev = (storedOptions ?? []).find((s) => s.id === o.id);
        if (prev && prev.current === "") {
          o.current = "";
        }
      }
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
          await this.updated(msg);
        } finally {
          this.rerunning = false;
        }
      }
      // we're done
      DcNode.print("New config. cancel update")
      return
    }

    // check if current different to label or empty
    const colMap: any = {}
    const drops = [] as string[]
    for (const o of this.config.options) {
      if (o.current == "") {
        drops.push(o.label)
      } else {
        if (o.current != o.label) {
          colMap[o.label] = o.current
        }
      }
    }
    df.renameColumns(colMap);
    if (drops.length > 0) {
      df = df.dropCols(drops)
    }
    // await df.print()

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
