import { DATASET_LOADGEO_FEATURE_MAX } from "@/services/generatedConstants";;
// csv node class, extends DcNode

import { DcNode } from "./DcNode"
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";
import { decodeText } from "@/services/textDecode";

import testFetch from "@/services/TestFetch";

import proj4 from 'proj4'
import { CRS_DEFS } from "@/services/geoCrs";
const EPSG25832 = CRS_DEFS["EPSG:25832"];
const EPSG4326 = CRS_DEFS["EPSG:4326"];
// Example coordinates in EPSG:25832
// const coordinates = [500000, 5700000];
// Perform the transformation
// const transformedCoordinates = proj4(EPSG25832, EPSG4326, coordinates);


export class LoadGeo extends DcNode {
  // properties
  static _display = false;
  static _type = NodeSpec.INPUT;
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
        }
      ],
    };
    super(id, "loadgeo", ports, edges, cfg as any);
    DcNode.print(LoadGeo._type + " created"); // no access to super._id etc here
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
    const parsed = JSON.parse(decodeText(new Uint8Array(fetchResult.data)))
    await this.saveContent(parsed)
  }
  // overwrite upload function
  async upload(files: any) {
    if (files.length < 1) {
      throw new Error("Invalid upload");
    }
    const name = files[0].name;
    if (!(name.endsWith(".json") || name.endsWith(".geojson"))) {
      alert("Not a JSON/GeoJSON file?");
      return;
    }
    const reader = new FileReader();
    // bytes, not text: readAsText would hardcode UTF-8 and lose the
    // windows-1252 fallback for latin-1 property names/values
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      reader.onload = () => {
        resolve(reader.result as ArrayBuffer);
      };
      reader.onerror = reject;

      reader.readAsArrayBuffer(files[0]);
    });

    const json = JSON.parse(decodeText(new Uint8Array(bytes)))
    await this.saveContent(json)
  }
  // save the stuff, if geojson
  async saveContent (data:any) {
    // standard validity check (owner review obs. 4): refuse anything that is
    // not a GeoJSON FeatureCollection — the old inverted check was dead code
    // (missing 'type' crashed with a TypeError, other types slipped through)
    const isFc = Object.keys(data ?? {}).includes("type")
      && String(data.type).toLowerCase() === "featurecollection";
    if (!isFc || !Array.isArray(data.features)) {
      console.warn("loadgeo: refused — not a GeoJSON FeatureCollection");
      alert("No Geo Feature Collection");
      try {
        // captured node warning: visible to getState/getPreview/peek AND the
        // agent loop (same pattern as the loadjson refusal)
        if (!(await DcNode.providers.exists(this.id ?? super.id))) {
          await DcNode.providers.add(this.id ?? super.id, true);
        }
        const wmeta = await DcNode.providers.getMeta(this.id ?? super.id)
        wmeta.warning = "No Geo Feature Collection — use loadgeo only for GeoJSON FeatureCollections"
        await DcNode.providers.setMeta(this.id ?? super.id, wmeta)
      } catch {
        /* provider unavailable: the alert already surfaced it */
      }
      return;
    }
    if (!(await DcNode.providers.exists(this.id))) {
      // create item in pubstore if not exists
      await DcNode.providers.add(this.id, true); // file loaders are root nodes
    }
    // features beyond the cap are truncated (stale "first 50" comment gone)
    const features = data.features;
    const maxFeatures = DATASET_LOADGEO_FEATURE_MAX;
    if (features.length > maxFeatures) {
      data.features = features.slice(0, maxFeatures);
      alert(`Only first ${maxFeatures} features are loaded.`);
    }
    // check crs: if not WGS84, transform to WGS84
    const crs = data.crs
    if (crs && crs.properties) {
      const crsName = crs.properties.name
      console.log("CRS:",crsName,crs)
      if (crsName && crsName.toLowerCase().includes("epsg") && crsName.includes("25832")) {
        console.log("Transforming from", crsName);
        
        for (const f of features) {
          //console.log("Feature",f)
          const geom = f.geometry;

          if (geom.type.toLowerCase() == "point") {
            const coords = geom.coordinates;
            const transformed = proj4(EPSG25832, EPSG4326, coords);
            geom.coordinates = transformed;
          }
          if (geom.type.toLowerCase() == "linestring") {
            const coords = geom.coordinates;
            for (let i = 0; i < coords.length; i++) {
              const transformed = proj4(EPSG25832, EPSG4326, coords[i]);
              coords[i] = transformed;
            }
          }
          if (geom.type.toLowerCase() == "polygon") {
            const coords = geom.coordinates;
            for (let j = 0; j < coords.length; j++) {
              for (let i = 0; i < coords[j].length; i++) {
                const transformed = proj4(EPSG25832, EPSG4326, coords[j][i]);
                coords[j][i] = transformed;
              }
            }
          }
        }
      }
    }    
    //await DcNode.providers.update(super.id, JSON.stringify(data));
    const meta = await DcNode.providers.getMeta(this.id)
    const dt = await new Date().toISOString()
    meta.date = dt
    // set storage type of this class
    meta.storagetype = StorageTypes.FEATURESET
    await DcNode.providers.update(this.id, data,meta);
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await super.messaging.emit((DcNode.signals.UPDPREFIX as string) + super.id);

  }

  // getters
  get type() {
    return LoadGeo._type;
  }
  get display() {
    return LoadGeo._display;
  }
}
