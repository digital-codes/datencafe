// csv node class, extends DcNode

import { DcNode } from "./DcNode"
import { parseCsv } from "@/services/csvParse";
import { decodeText, toBytes } from "@/services/textDecode";
import { NodeSpec } from '@/services/GlobalDefs';
import { StorageTypes } from "@/services/GlobalDefs";

//import testFetch from "@/services/TestFetch"
import { UserStore } from "@/services/UserStore";
const userStore = UserStore()

// metadata 
export const meta =  {
        "group": "source",
        "thumb": "/img/widgets/CSVFile.png",
        "consent": false,
        "en": {
            "label": "Load CSV file",
            "info": "More text for a popup or tooltip"
        },
        "de": {
            "label": "CSV Datei laden",
            "info": "Mehr Text f\u00fcr den Tooltip. ieofhiwefhwifhweihfweifh. ndqienfn eiwpf"
        },
        "expert": false,
        "exturl": true,
        "backend": false
    }


//

export class LoadCsv extends DcNode {
  // properties
  static _display = false
  static _type = NodeSpec.INPUT
  private df = new DcNode.dfd.DataFrame()
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = []
    const edges: string[] = ["d"]
    // keep config in instance, the values will be stored here too ...
    const cfg = {
      pop: "value",
      options: [
        {
          id: "url",
          type: "url",
          label: "URL",
          value: ""
        },
        {
          id: "license",
          type: "text",
          label: "License",
          value: ""
        },
        {
          id: "attribution",
          type: "text",
          label: "Attrib.",
          value: ""
        },
        {
          id: "label",
          type: "text",
          label: "Label",
          value: ""
        }
      ]
    }
    super(id, "loadcsv", ports, edges, cfg as any)
    DcNode.print(LoadCsv._type + " created") // no access to super._id etc here
    //setTimeout(() => {this.load(url)},1000)
  }
  // methods
  async configure(options: any[]) {
    // we know the config structure here, so can just use the index
    const config = this.config;
    for (let i = 0; i < options.length; i++) {
      config.options[i].value = options[i];
    }
    // legacy 3-value callers (url/license/attribution) keep working —
    // the label option stays at its default (off)
    // update
    this.config = config; // update config
    if (options[0] != "") {
      await this.load(options[0]);
    }
    // check license and attribution
    // get old meta
    // without url, id has not been added yet ...
    const exists = await DcNode.providers.exists(this.id)
    if (!exists) {
      // create item in pubstore if not exists
      await DcNode.providers.add(this.id, true); // file loaders are root nodes
    }
    const meta = await DcNode.providers.getMeta(this.id)
    for (const m of ["url","license","attribution"]) {
      const idx = this.config.options.findIndex((o: any) => o.id == m)
      const val = this.config.options[idx].value
      if (val != "") {
        meta[m] = val // set meta
      }
    }
    await DcNode.providers.setMeta(this.id,meta)
  }
  async load(url: string) {
    DcNode.print("Load on " + String(this.name))
    if (url === undefined) throw (new Error("Invalid URL"))
    if (!url.includes("http")) {
      // local urls supported ... detect full host address with port number ...
      url = window.location.href.split(window.location.pathname)[0] + url
    }
    const fetchResult = await DcNode.fetchFile(url, "csv", this.id)
    if (!fetchResult.success) {
      alert("URL cannot be loaded directly. Log in or load locally");
      // (bridge signal owned by DcNode.fetchFile step 3 — no duplicate emit here)
    } else {
      const text = typeof fetchResult.data === "string"
        ? decodeText(toBytes(fetchResult.data))
        : decodeText(new Uint8Array(fetchResult.data))
      this.df = this.csvFrame(text)
      this.applyLabel(this.stemFromName(url))
      this.df.print()
      DcNode.print(JSON.stringify(DcNode.dfd.ctypes(this.df)))
      if (!await DcNode.providers.exists(this.id)) {
        // create item in pubstore if not exists
        await DcNode.providers.add(this.id, true) // file loaders are root nodes
      }
      const meta = await DcNode.providers.getMeta(this.id)
      const dt = await new Date().toISOString()
      meta.date = dt
      // set storage type of this class
      meta.storagetype = StorageTypes.DATAFRAME
      await DcNode.providers.update(this.id, DcNode.dfd.toJSON(this.df),meta)
      await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
      await super.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
    }
  }
  // overwrite upload function
  async upload(file: any) {
    if (file.length < 1) {
      throw (new Error("Invalid upload"))
    }
    const name = file[0].name
    if (!name.endsWith(".csv")) {
      alert("Not a CVS file?")
      return
    }
    // bytes, not text: file.text() would hardcode UTF-8 and lose the
    // windows-1252 fallback for latin-1 column names/values
    this.df = this.csvFrame(decodeText(new Uint8Array(await file[0].arrayBuffer())))
    this.applyLabel(this.stemFromName(name))
    this.df.print()
    DcNode.print(JSON.stringify(DcNode.dfd.ctypes(this.df)))
    if (!await DcNode.providers.exists(this.id)) {
      // create item in pubstore if not exists
      await DcNode.providers.add(this.id, true) // file loaders are root nodes
    }
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(this.df))
    await super.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)

  }
  // -------------------------------------------------------------
  // label column (add-try-plan-and-loader-label): df["<name>"] =
  // <file-name-stem>. The option text is the COLUMN NAME (empty = off —
  // today's behavior), the constant VALUE is the machine-knowable part:
  // the stem of the loaded URL / uploaded file name. Loaded columns keep
  // their names — a name conflict skips the label column.
  private labelName(): string {
    const o = this.config.options.find((x: any) => x.id === "label");
    return String(o?.value ?? "").trim();
  }

  private stemFromName(name: string): string {
    const base = String(name ?? "").split("?")[0].split("#")[0].split("/").pop() ?? "";
    return decodeURIComponent(base).replace(/\.[^.]*$/, "");
  }

  private applyLabel(stem: string): void {
    const name = this.labelName();
    if (name === "" || stem === "") return;
    const rows = DcNode.dfd.toJSON(this.df) as any[];
    if (!Array.isArray(rows) || rows.length === 0) return;
    if (Object.keys(rows[0]).includes(name)) return; // loaded columns win
    for (const row of rows) {
      row[name] = stem;
    }
    this.df = new DcNode.dfd.DataFrame(rows as any);
  }

  private csvFrame(text: string) {    const rows: any[][] = parseCsv(text).filter((row: string[]) => row.some((cell: string) => cell.trim() !== ""))
    if (rows.length === 0) {
      return new DcNode.dfd.DataFrame()
    }
    for (let i = 1; i < rows.length; i++) {
      for (let j = 0; j < rows[i].length; j++) {
        const val = rows[i][j]
        if (typeof val === "string" && val.trim() !== "" && Number.isFinite(Number(val))) {
          rows[i][j] = Number(val)
        }
      }
    }
    return new DcNode.dfd.DataFrame(rows.slice(1), rows[0])
  }
  // getters
  get type() { return LoadCsv._type }
  get display() { return LoadCsv._display }

}



