// LoadWfs (add-geo-advanced-loaders): advanced WFS source node — layer
// select from GetCapabilities, bounded GetFeature as FeatureCollection
// on the featureset port (LoadGeo publish contract). The layer option
// is a select whose entries fill once a service url is configured
// (LoadExcel worksheet-select idiom).

import { DcNode } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { wfsLayers, wfsFeatureCollection } from "@/services/wfs";
import { publishGeoCollection } from "@/services/geoPublish";

export class LoadWfs extends DcNode {
  static _display = false;
  static _type = NodeSpec.INPUT;

  constructor(id: string, typeInfo: any) {
    const ports: string[] = [];
    const edges: string[] = ["d"];
    const cfg = {
      pop: "value",
      options: [
        { id: "url", type: "url", label: "URL", value: "" },
        {
          id: "layer",
          type: "select",
          label: "Layer",
          value: "",
          select: [] as Array<{ text: string; value: string }>,
        },
        { id: "license", type: "text", label: "License", value: "" },
        { id: "attribution", type: "text", label: "Attrib.", value: "" },
      ],
    };
    super(id, "loadwfs", ports, edges, cfg as any);
    DcNode.print(LoadWfs._type + " created");
  }

  async configure(options: any[]) {
    const config = this.config;
    for (let i = 0; i < options.length; i++) {
      config.options[i].value = options[i];
    }
    this.config = config;
    if (options[0] != "") {
      await this.load(options[0], String(options[1] ?? ""));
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

  // url only: fill the layer select from capabilities (the popover
  // re-renders the select; publish waits for the layer choice)
  async fetchLayers(url: string): Promise<Array<{ text: string; value: string }>> {
    const layers = await wfsLayers(url);
    const entries = layers.map((l) => ({ text: l.title || l.name, value: l.name }));
    const config = this.config;
    const layer = config.options.find((o: any) => o.id === "layer");
    if (layer) {
      layer.select = entries;
      if (!entries.some((e) => e.value === String(layer.value))) {
        layer.value = entries[0]?.value ?? "";
      }
      this.config = config;
    }
    return entries;
  }

  async load(url: string, layer: string) {
    DcNode.print("Load on " + String(super.name));
    if (url === undefined) throw new Error("Invalid URL");
    if (!url.includes("http")) {
      url = window.location.href.split(window.location.pathname)[0] + url;
    }
    if (!layer) {
      // layer not chosen yet: fill the select; the user picks and the
      // next configure loads (same staged contract as LoadExcel sheets)
      try {
        await this.fetchLayers(url);
        return;
      } catch (e) {
        alert(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    let collection: Record<string, unknown>;
    try {
      // the probe decides version + advertised json outputFormat
      collection = await wfsFeatureCollection(url, "", layer);
    } catch (e) {
      console.warn("loadwfs:", e instanceof Error ? e.message : e);
      alert("WFS load failed: " + (e instanceof Error ? e.message : String(e)));
      try {
        if (!(await DcNode.providers.exists(this.id ?? super.id))) {
          await DcNode.providers.add(this.id ?? super.id, true);
        }
        const wmeta = await DcNode.providers.getMeta(this.id ?? super.id);
        wmeta.warning = "WFS load failed — " + (e instanceof Error ? e.message : String(e));
        await DcNode.providers.setMeta(this.id ?? super.id, wmeta);
      } catch {
        /* provider unavailable: the alert already surfaced it */
      }
      return;
    }
    if ((collection.features as unknown[]).length === 0) {
      alert("WFS layer has no features");
      return;
    }
    await this.publish(collection);
  }

  // the LoadGeo publish contract reused verbatim
  private async publish(collection: Record<string, unknown>) {
    await publishGeoCollection({ id: this.id, messaging: this.messaging }, collection, "loadwfs");
  }

  get type() {
    return LoadWfs._type;
  }
  get display() {
    return LoadWfs._display;
  }
  // import-time signal booking (design-import initFlow calls msgOn when
  // the document carries sigs; the gpcopy/gpmerge family pattern)
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
}
