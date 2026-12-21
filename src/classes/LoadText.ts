// text file loader node class, extends DcNode
// loads a plain text .txt file (URL or upload) into a one-column DataFrame
// of non-empty lines with umlaut-safe decoding (UTF-8 strict, windows-1252
// fallback)

import { DcNode } from "./DcNode"
import { applyLoaderLabel, fileStem } from "@/services/loaderLabel";
import { NodeSpec } from '@/services/GlobalDefs';
import { StorageTypes } from "@/services/GlobalDefs";
import { decodeText } from "@/services/textDecode";

// metadata
export const meta =  {
        "group": "source",
        "thumb": "/img/widgets/TextFile.png",
        "consent": false,
        "en": {
            "label": "Load text file",
            "info": "Loads a plain text file (.txt) as one line column (URL or upload). Empty lines are dropped; umlauts from latin-1/windows-1252 files convert to correct UTF-8 automatically."
        },
        "de": {
            "label": "Textdatei laden",
            "info": "L\u00e4dt eine Textdatei (.txt) als Zeilenspalte (URL oder Upload). Leerzeilen fallen weg; Umlaute aus Latin-1-/Windows-1252-Dateien werden automatisch korrekt nach UTF-8 \u00fcbernommen."
        },
        "expert": false,
        "exturl": true,
        "backend": false
    }

//

export class LoadText extends DcNode {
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
        },
        {
          id: "labelvalue",
          type: "text",
          label: "Label value",
          value: ""
        }
      ]
    }
    super(id, "loadtext", ports, edges, cfg as any)
    DcNode.print(LoadText._type + " created") // no access to super._id etc here
  }
  // methods
  async configure(options: any[]) {
    // we know the config structure here, so can just use the index
    const config = this.config;
    for (let i = 0; i < options.length; i++) {
      config.options[i].value = options[i];
    }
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
    const fetchResult = await DcNode.fetchFile(url, "text", this.id)
    if (!fetchResult.success) {
      alert("URL cannot be loaded directly. Log in or load locally");
      // (bridge signal owned by DcNode.fetchFile step 3 — no duplicate emit here)
    } else {
      // bytes on purpose: the text-level fetch would hardcode UTF-8 and
      // never reach the windows-1252 fallback
      const bytes = fetchResult.data instanceof ArrayBuffer
        ? new Uint8Array(fetchResult.data)
        : fetchResult.data
      await this.loadBytes(bytes, url)
    }
  }
  // overwrite upload function
  async upload(file: any) {
    if (file.length < 1) {
      throw (new Error("Invalid upload"))
    }
    const name = file[0].name
    if (!name.endsWith(".txt")) {
      alert("Not a text file?")
      return
    }
    await this.loadBytes(new Uint8Array(await file[0].arrayBuffer()), file[0].name)
  }
  // bytes -> decode -> non-empty line frame -> publish (single path shared
  // by URL load and upload)
  async loadBytes(bytes: Uint8Array, stemSource = "") {
    this.df = this.linesFrame(decodeText(bytes))
    const label = await applyLoaderLabel(this.id, this.df, this.config.options, fileStem(stemSource))
    this.df = label.df
    DcNode.print(JSON.stringify(DcNode.dfd.ctypes(this.df)))
    if (!await DcNode.providers.exists(this.id)) {
      // create item in pubstore if not exists
      await DcNode.providers.add(this.id, true) // file loaders are root nodes
    }
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(this.df), meta)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await super.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
  }
  private linesFrame(text: string) {
    let lines = text.split(/\r\n|\r|\n/)
    // a trailing newline terminates the file, it is no extra empty line
    if (lines.length > 0 && lines[lines.length - 1] === "") {
      lines = lines.slice(0, -1)
    }
    // discard lines without visible content (LoadCsv strip semantics)
    const rows = lines.filter((l) => l.trim() !== "").map((l) => [l])
    if (rows.length === 0) {
      return new DcNode.dfd.DataFrame([], ["line"])
    }
    return new DcNode.dfd.DataFrame(rows, ["line"])
  }
  // getters
  get type() { return LoadText._type }
  get display() { return LoadText._display }

}
