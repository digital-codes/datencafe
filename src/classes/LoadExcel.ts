// csv node class, extends DcNode

import { DcNode } from "./DcNode";
import { applyLoaderLabel, fileStem } from "@/services/loaderLabel";
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";

import testFetch from "@/services/TestFetch";
import { UserStore } from "@/services/UserStore";
const userStore = UserStore();

import { getWorksheetNames, readWorksheetByName } from "xlsxreader";

export class LoadExcel extends DcNode {
  // properties
  static _display = false;
  static _type = NodeSpec.INPUT;
  private df = new DcNode.dfd.DataFrame();
  // workbook cache for the config dialog: sheet names + raw bytes, so the
  // sheet config option can offer the real worksheet names as a select
  private sheetNames: string[] = [];
  private fileBytes: any = null;
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = [];
    const edges: string[] = ["d"];
    // keep config in instance, the values will be stored here too ...
    const cfg = {
      pop: "value",
      options: [
        {
          id: "url",
          type: "url",
          label: "URL",
          value: "",
        },
        {
          id: "sheet",
          type: "text",
          label: "Sheet",
          value: "",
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
      ],
    };
    super(id, "loadexcel", ports, edges, cfg as any);
    DcNode.print(LoadExcel._type + " created"); // no access to super._id etc here
    //setTimeout(() => {this.load(url)},1000)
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
  // ----------------------------  
  // config-dialog hook (WorkFlow): swap the sheet option from a free-text
  // input to a select listing the workbook's worksheet names once a file
  // was loaded; without a cached workbook the text fallback stays
  async prepareOptions(options: any[]) {
    const sheet = options.find((o) => o.id === "sheet");
    if (!sheet) return;
    if (this.sheetNames.length === 0 && this.fileBytes) {
      try {
        this.sheetNames = await getWorksheetNames(this.fileBytes);
      } catch {
        return; // unreadable bytes: keep the text input
      }
    }
    if (this.sheetNames.length > 0) {
      sheet.type = "select";
      sheet.choices = ["", ...this.sheetNames];
      if (sheet.value && !sheet.choices.includes(sheet.value)) {
        sheet.value = this.sheetNames[0];
      }
    }
  }

  async load(url: string) {
    DcNode.print("Load on " + String(this.name));
    if (url === undefined) throw new Error("Invalid URL");
    if (!url.includes("http")) {
      // local urls supported ... detect full host address with port number ...
      url = window.location.href.split(window.location.pathname)[0] + url;
    }

    // probably we have to use fetch to get an array buffer, which can be loaded by loadExcel
    // see https://docs.sheetjs.com/docs/solutions/input

    let corsRequired = false;
    let fileData;
    try {
      const fetchResult = await testFetch(url, "xls");
      if (!fetchResult.success) {
        const userStore = UserStore();
        if (userStore.exists()) {
          corsRequired = true;
        } else {
          alert("URL cannot be loaded directly. Log in or load locally");
          // bridge signal with the {id, url} object payload (fetchFile is not
          // used on this path — the manual-bridge handler needs both fields)
          await super.messaging.emit(DcNode.signals.URLOADPREFIX, { id: this.id ?? super.id, url });
          return;
        }
      }
      if (fetchResult.data) {
        fileData = fetchResult.data;
      }
    } catch (e) {
      alert("URL cannot be loaded directly2");
      return;
    }

    // maybe try cors as well
    if (corsRequired) {
      try {
        const fetchResult = await testFetch(url, "xls", true);
        if (!fetchResult.success) {
          alert("CORS loading failed. Check URL");
          return;
        }
        if (fetchResult.data) {
          fileData = fetchResult.data;
        } else {
          DcNode.print("No file data");
          return;
        }
      } catch (e) {
        alert("URL cannot be loaded. Check URL");
        return;
      }
    }
    await this.loadXls(fileData, url);
  }
  async loadXls(file: any, stemSource = "") {
    this.fileBytes = file;
    const wantedSheet = this.config.options[1].value;
    try {
      let sheetNames = await getWorksheetNames(file);
      this.sheetNames = sheetNames.map((s: string) => s);
      if (wantedSheet != "") {
        sheetNames = sheetNames.filter((s) => s == wantedSheet);
        if (sheetNames.length == 0) {
          alert("Invalid sheet name. CHeck Config")
          return
        }
      } else {
        if (sheetNames.length > 1) {
          alert(
            `Warning: Multiple sheets: ${JSON.stringify(
              sheetNames
            )}. Picking first one`
          );
          sheetNames = sheetNames.slice(0, 1);
        }
      }
      // xlsxreader parses the sheet into an array of arrays;
      // row 0 holds the headers (replace a missing first header with "Index")
      const data = (await readWorksheetByName(file, sheetNames[0])) as any;
      if (data.length < 2) {
        alert("Sheet without data rows");
        return;
      }
      if (data[0][0] === undefined) {
        data[0][0] = "Index";
      }
      // all rows must be of same length
      for (let i = 1; i < data.length; i++) {
        while (data[i].length < data[0].length) data[i].push(NaN);
        if (data[i].length > data[0].length) {
          data[i] = data[i].slice(0, data[0].length);
        }
      }
      // the XML parser delivers text for every cell, coerce number-looking
      // values so DataFrame dtypes match the former SheetJS behaviour
      for (let i = 1; i < data.length; i++) {
        for (let j = 0; j < data[i].length; j++) {
          const val = data[i][j];
          if (typeof val === "string" && val.trim() !== "" && Number.isFinite(Number(val))) {
            data[i][j] = Number(val);
          }
        }
      }
      // xlsxreader 0.2.0 never returns fully-empty rows or columns: styles-only
      // placeholders are stripped upstream, while empty cells inside retained
      // rows/columns come through here untouched (no loader-level cleaning)
      this.df = new DcNode.dfd.DataFrame(data.slice(1), data[0]);
      const label = await applyLoaderLabel(this.id, this.df, this.config.options, fileStem(stemSource));
      this.df = label.df;
    } catch (e) {
      await DcNode.print("xlsx failed:" + String(e));
      alert("xlsx failed:" + String(e));
      return;
    }
    this.df.print();
    DcNode.print(JSON.stringify(DcNode.dfd.ctypes(this.df)));

    const exists = await DcNode.providers.exists(this.id)
    if (!exists) {
      // create item in pubstore if not exists
      await DcNode.providers.add(this.id, true); // file loaders are root nodes
    }

    const meta = await DcNode.providers.getMeta(this.id)
    const dt = await new Date().toISOString()
    meta.date = dt
    // set storage type of this class
    meta.storagetype = StorageTypes.DATAFRAME
    // warnings that predate the strip-cleaned loader must not ride a reload
    // (designs saved under the removed row-cleaning toggle can carry them);
    // the label misuse capture (loaderLabel) is current and must survive
    if (meta.warning && !String(meta.warning).startsWith("Label misuse")) {
      delete meta.warning;
    }
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(this.df),meta)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await super.messaging.emit((DcNode.signals.UPDPREFIX as string) + this.id);
  }

  // overwrite upload function
  async upload(file: any) {
    if (file.length < 1) {
      throw new Error("Invalid upload");
    }
    const name = file[0].name;
    if (!(name.endsWith(".xls") || name.endsWith(".xlsx"))) {
      alert("Not a XLS/XLSX file?");
      return;
    }

    const fileReader = new FileReader();
    // NOTE: readAsArrayBuffer returns void — the onload promise below is
    // what waits (a stray `await` here was flagged in the lint-flags triage
    // 2026-12-17, todo item 2)
    fileReader.readAsArrayBuffer(file[0]);

    // Wait for the file to finish loading; a READ ERROR surfaces visibly
    // (owner review obs. 6 — the missing onerror left the promise pending
    // forever, the node silent)
    const buffer = await new Promise((resolve, reject) => {
      fileReader.onload = (event) => {
        if (!event.target) {
          reject(new Error("onload error"));
          return;
        }
        resolve(event.target.result);
      };
      fileReader.onerror = () => {
        alert("Excel upload: file could not be read (read error).");
        reject(new Error("File read error"));
      };
    }).catch((error) => {
      throw error instanceof Error ? error : new Error("Load failed");
    });

    if (!buffer) {
      throw new Error("Load failed2");
    }

    await this.loadXls(buffer, file[0].name);
  }

  // getters
  get type() {
    return LoadExcel._type;
  }
  get display() {
    return LoadExcel._display;
  }
}
