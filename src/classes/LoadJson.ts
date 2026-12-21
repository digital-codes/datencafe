// csv node class, extends DcNode

import { DcNode } from "./DcNode"
import { applyLoaderLabel, fileStem } from "@/services/loaderLabel";;
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";
import { decodeText } from "@/services/textDecode";

import testFetch from "@/services/TestFetch";

export class LoadJson extends DcNode {
  // properties
  static _display = false;
  static _type = NodeSpec.INPUT;
  private df = new DcNode.dfd.DataFrame();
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
    super(id, "loadjson", ports, edges, cfg as any);
    DcNode.print(LoadJson._type + " created"); // no access to super._id etc here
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
  async load(url: string) {
    DcNode.print("Load on " + String(super.name));
    if (url === undefined) throw new Error("Invalid URL");
    if (!url.includes("http")) {
      // local urls supported ... detect full host address with port number ...
      url = window.location.href.split(window.location.pathname)[0] + url;
    }
    const fetchResult = await DcNode.fetchFile(url, "json", this.id)
    if (!fetchResult.success) {
      alert("URL cannot be loaded directly. Log in or load locally");
      // (bridge signal owned by DcNode.fetchFile step 3 — no duplicate emit here)
      return;
    }
    // TestFetch hands back raw bytes (umlaut-safe decode, strict UTF-8 with
    // windows-1252 fallback) — parse here like the upload path
    const parsed = JSON.parse(decodeText(new Uint8Array(fetchResult.data)));
    if ((Object.keys(parsed).includes("type")) && (parsed.type.toLowerCase() == "FeatureCollection".toLowerCase() )) {
      // node warning CAPTURED (owner rule 2026-12-13): surface it in the
      // provider meta so getState/getPreview/peek show it to the user AND
      // the agent (self-correct loop) — the alert alone was invisible to
      // the loop and produced hallucinated post-build reports. The
      // provider must exist for the capture (LoadGeo refusal pattern);
      // at this point loadjson never registered it.
      if (!(await DcNode.providers.exists(this.id ?? super.id))) {
        await DcNode.providers.add(this.id ?? super.id, true);
      }
      const wmeta = await DcNode.providers.getMeta(this.id ?? super.id)
      const idx = this.config.options.findIndex((o: any) => o.id == "url")
      wmeta.warning = "FeatureCollection refused — this is GeoJSON: use the loadgeo loader (GeoJSON-Loader), not loadjson"
      if (idx !== -1 && this.config.options[idx].value) wmeta.url = this.config.options[idx].value
      await DcNode.providers.setMeta(this.id ?? super.id, wmeta)
      console.warn("loadjson: FeatureCollection refused -> loadgeo (warning captured in meta)")
      alert("Use GeoJson loader");
      return;
    }
    this.df = new DcNode.dfd.DataFrame(parsed)
    const label = await applyLoaderLabel(this.id, this.df, this.config.options, fileStem(url))
    this.df = label.df
    this.df.print();
    if (!(await DcNode.providers.exists(super.id))) {
      // create item in pubstore if not exists
      await DcNode.providers.add(super.id, true); // file loaders are root nodes
    }
    const meta = await DcNode.providers.getMeta(this.id)
    const dt = await new Date().toISOString()
    meta.date = dt
    // a previously captured warning (FeatureCollection refusal) is stale the
    // moment a valid load succeeds
    delete meta.warning
    // set storage type of this class
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(this.df),meta);
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await super.messaging.emit((DcNode.signals.UPDPREFIX as string) + super.id);
  }
  // overwrite upload function
  async upload(file: any) {
    if (file.length < 1) {
      throw new Error("Invalid upload");
    }
    const name = file[0].name;
    if (name.endsWith(".geojson")) {
      // owner review obs. 9: the URL path refuses FeatureCollections, the
      // upload path must equally refuse geo packages (same hint, no publish)
      alert("Use GeoJson loader");
      console.warn("loadjson upload: .geojson refused -> loadgeo (warning captured in meta)");
      try {
        const wmeta = await DcNode.providers.getMeta(this.id ?? super.id)
        wmeta.warning = "FeatureCollection refused — this is GeoJSON: use the loadgeo loader (GeoJSON-Loader), not loadjson"
        await DcNode.providers.setMeta(this.id ?? super.id, wmeta)
      } catch {
        /* provider not registered yet */
      }
      return;
    }
    if (!name.endsWith(".json")) {
      alert("Not a JSON/GeoJSON file?");
      return;
    }
    try {
      // bytes, not text: file.text() would hardcode UTF-8 and lose the
      // windows-1252 fallback for latin-1 column names/values
      const parsed = JSON.parse(decodeText(new Uint8Array(await file[0].arrayBuffer())))
      this.df = new DcNode.dfd.DataFrame(parsed)
      const label = await applyLoaderLabel(this.id, this.df, this.config.options, fileStem(name))
      this.df = label.df
      this.df.print();
      DcNode.print(JSON.stringify(DcNode.dfd.ctypes(this.df)));
      if (!(await DcNode.providers.exists(this.id))) {
        // create item in pubstore if not exists
        await DcNode.providers.add(this.id, true); // file loaders are root nodes
      }
      await DcNode.providers.update(this.id, DcNode.dfd.toJSON(this.df));
      await super.messaging.emit((DcNode.signals.UPDPREFIX as string) + this.id);
    } catch {
      alert("Cannot load this. Is it GeoJSON?")
    }
  }

  // getters
  get type() {
    return LoadJson._type;
  }
  get display() {
    return LoadJson._display;
  }
}
