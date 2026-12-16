// csv node class, extends DcNode

import { DcNode } from "./DcNode";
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
  // empty-row bookkeeping of the last load (drives the meta.warning report;
  // the dropEmpty toggle decides whether they are removed)
  private lastEmptyReport: { total: number; emptyCount: number; dropped: boolean } | null = null;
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
          // appended LAST: saved designs map configure() values positionally,
          // older 4-entry arrays keep mapping to url..attribution untouched
          id: "dropEmpty",
          type: "number",
          label: "Drop empty",
          value: "0",
          min: "0",
          max: "1"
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
          // emit iframe download signal for url 
          await super.messaging.emit(DcNode.signals.URLOADPREFIX, url)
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
    await this.loadXls(fileData);
  }
  async loadXls(file: any) {
    const wantedSheet = this.config.options[1].value;
    try {
      let sheetNames = await getWorksheetNames(file);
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
      // fully-empty rows (every cell empty after coercion) must not ride
      // along silently — real sheets (e.g. the RegioMovePort POI export)
      // carry thousands of styled-but-empty rows. The loader reports the
      // share and drops them ONLY when the dropEmpty toggle is set
      // explicitly (the assistant asks before cleaning; live session
      // 2026-12-16: 9351 of 9447 rows empty)
      const isEmptyRow = (row: any[]): boolean =>
        row.every((c) => c === null || c === undefined || String(c).trim() === "");
      const total = data.length - 1;
      const emptyCount = data.slice(1).filter(isEmptyRow).length;
      const drop = String(this.config.options.find((o: any) => o.id === "dropEmpty")?.value ?? "0") === "1";
      this.df = new DcNode.dfd.DataFrame(data.slice(1), data[0]);
      this.lastEmptyReport = { total, emptyCount, dropped: drop && emptyCount > 0 };
      if (drop && emptyCount > 0) {
        const kept = data.slice(1).filter((row: any[]) => !isEmptyRow(row));
        if (kept.length === 0) {
          alert("Sheet only carries empty rows — nothing left after cleaning");
          return;
        }
        this.df = new DcNode.dfd.DataFrame(kept, data[0]);
      }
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
    // empty-row report: rides meta.warning so getState/preview surface it
    // (the agent reads it and asks the user before cleaning)
    const rep = this.lastEmptyReport;
    if (rep && rep.emptyCount > 0) {
      const pct = Math.round((rep.emptyCount / Math.max(rep.total, 1)) * 100);
      meta.warning = rep.dropped
        ? `LoadExcel: dropped ${rep.emptyCount} empty row(s) of ${rep.total}`
        : `LoadExcel: ${rep.emptyCount} of ${rep.total} rows (${pct}%) are empty — consider dropping them (dropEmpty=1) before further processing`;
    } else {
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
    await fileReader.readAsArrayBuffer(file[0]);

    // Wait for the file to finish loading
    const buffer = await new Promise((resolve) => {
      fileReader.onload = (event) => {
        if (!event.target) throw new Error("onload error");
        resolve(event.target.result);
      };
    }).catch((error) => {
      throw new Error("Load failed");
    });

    if (!buffer) {
      throw new Error("Load failed2");
    }

    await this.loadXls(buffer);
  }

  // getters
  get type() {
    return LoadExcel._type;
  }
  get display() {
    return LoadExcel._display;
  }
}
