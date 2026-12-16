// gpCopy node class (change geo-bridge-nodes): extracts the properties of a
// GeoJSON FeatureCollection into a DataFrame in feature order, plus a
// numeric `feature` index column so a copy → process → gpMerge round trip
// stays re-associatable. Configless (deterministic behavior).

import { DcNode } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";
import { DelayTimer } from "@/services/DelayTimer";

export class GpCopy extends DcNode {
  // properties
  static _type = NodeSpec.PROC;
  static _display = false;

  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ["A"];
    const edges: string[] = ["d"];
    super(id, "gpcopy", ports, edges);
    DcNode.print(GpCopy._type + " created");
    DcNode.providers.add(this.id);
  }
  // getters/setters
  get type() {
    return GpCopy._type;
  }
  get display() {
    return GpCopy._display;
  }
  // methods
  async updated(msg: string, y?: any) {
    if (this.signals.length < 1) {
      DcNode.print("Update. Too few sources for " + this.id);
      return;
    }
    const src = msg.split("-")[1];
    const dt = await DcNode.providers.getDataById(src);
    if (!dt || (dt as any).type !== "FeatureCollection") {
      // structural defence in depth: the port is declared featureset, a
      // hand-written document may still wire anything
      DcNode.print("gpCopy needs a FeatureCollection on " + this.id);
      return;
    }
    const features = (dt as any).features as Array<{
      properties?: Record<string, unknown>;
    }>;

    // union of property keys in first-seen feature order
    const keys: string[] = [];
    for (const f of features) {
      for (const k of Object.keys(f.properties ?? {})) {
        if (!keys.includes(k)) keys.push(k);
      }
    }
    // the index column name must not shadow a property (owner contract:
    // numeric `feature` column) — suffix on collision
    let idxName = "feature";
    let k = 2;
    while (keys.includes(idxName)) idxName = "feature_" + k++;

    const columns = [...keys, idxName];
    const rows = features.map((f, i) => {
      const row: Record<string, unknown> = { [idxName]: i };
      for (const key of keys) {
        row[key] = (f.properties ?? {})[key] ?? null;
      }
      return row;
    });

    const meta = await DcNode.providers.getMeta(this.id);
    this.configured = true; // configless node: publishing IS its activation

    meta.date = new Date().toISOString();
    meta.storagetype = StorageTypes.DATAFRAME;
    await DcNode.providers.update(this.id, rows, meta);

    DcNode.print("gpCopy published " + rows.length + " rows on " + this.id);
    await DelayTimer(20);
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
    await this.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id);
  }
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
}
