// LoadShapeZip (add-geo-advanced-loaders): advanced loader for zipped
// ESRI shapefile archives — url/upload, in-house parse, publishes a
// GeoJSON FeatureCollection on the featureset port (LoadGeo contract:
// same validation via saveContent, cap + EPSG:25832 transform included).

import { DcNode } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { shapeZipToGeoJSON } from "@/services/shapefile";
import { publishGeoCollection } from "@/services/geoPublish";

export class LoadShapeZip extends DcNode {
  static _display = false;
  static _type = NodeSpec.INPUT;

  constructor(id: string, typeInfo: any) {
    const ports: string[] = [];
    const edges: string[] = ["d"];
    const cfg = {
      pop: "value",
      options: [
        { id: "url", type: "url", label: "URL", value: "" },
        { id: "license", type: "text", label: "License", value: "" },
        { id: "attribution", type: "text", label: "Attrib.", value: "" },
      ],
    };
    super(id, "loadshapezip", ports, edges, cfg as any);
    DcNode.print(LoadShapeZip._type + " created");
  }

  async configure(options: any[]) {
    const config = this.config;
    for (let i = 0; i < options.length; i++) {
      config.options[i].value = options[i];
    }
    this.config = config;
    if (options[0] != "") {
      await this.load(options[0]);
    }
    const exists = await DcNode.providers.exists(this.id);
    if (!exists) {
      await DcNode.providers.add(this.id, true);
    }
    const meta = await DcNode.providers.getMeta(this.id);
    for (const m of ["url", "license", "attribution"]) {
      const idx = this.config.options.findIndex((o: any) => o.id == m);
      const val = this.config.options[idx].value;
      if (val != "") meta[m] = val;
    }
    await DcNode.providers.setMeta(this.id, meta);
  }

  async load(url: string) {
    DcNode.print("Load on " + String(super.name));
    if (url === undefined) throw new Error("Invalid URL");
    if (!url.includes("http")) {
      url = window.location.href.split(window.location.pathname)[0] + url;
    }
    const fetchResult = await DcNode.fetchFile(url, "json", this.id);
    if (!fetchResult.success) {
      alert("URL cannot be loaded directly. Log in or load locally");
      return;
    }
    await this.publish(new Uint8Array(fetchResult.data as ArrayBuffer));
  }

  async upload(files: any) {
    if (files.length < 1) throw new Error("Invalid upload");
    if (!String(files[0].name ?? "").toLowerCase().endsWith(".zip")) {
      alert("Not a zipped shapefile (.zip)?");
      return;
    }
    const reader = new FileReader();
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = reject;
      reader.readAsArrayBuffer(files[0]);
    });
    await this.publish(new Uint8Array(bytes));
  }

  // parse + publish; failures answer the captured warning (spec: no
  // partial publish, honest member/code naming)
  private async publish(bytes: Uint8Array) {
    let collection: Record<string, unknown>;
    try {
      const ab = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
        ? (bytes.buffer as ArrayBuffer)
        : bytes.slice().buffer as ArrayBuffer;
      collection = await shapeZipToGeoJSON(ab);
    } catch (e) {
      console.warn("loadshapezip:", e instanceof Error ? e.message : e);
      alert("Shapefile archive could not be parsed: " + (e instanceof Error ? e.message : String(e)));
      try {
        if (!(await DcNode.providers.exists(this.id ?? super.id))) {
          await DcNode.providers.add(this.id ?? super.id, true);
        }
        const wmeta = await DcNode.providers.getMeta(this.id ?? super.id);
        wmeta.warning = "Shapefile archive could not be parsed — " + (e instanceof Error ? e.message : String(e));
        await DcNode.providers.setMeta(this.id ?? super.id, wmeta);
      } catch {
        /* provider unavailable: the alert already surfaced it */
      }
      return;
    }
    await this.saveContent(collection);
  }

  // the LoadGeo publish contract reused verbatim (validation, feature
  // cap, EPSG:25832 transform, featureset meta)
  private async saveContent(data: Record<string, unknown>) {
    await publishGeoCollection({ id: this.id, messaging: this.messaging }, data, "loadshapezip");
  }

  get type() {
    return LoadShapeZip._type;
  }
  get display() {
    return LoadShapeZip._display;
  }
}
