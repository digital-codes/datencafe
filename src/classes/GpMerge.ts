// gpMerge node class (change geo-bridge-nodes): takes a GeoJSON
// FeatureCollection on port A and a properties DataFrame on port B, and
// publishes a FeatureCollection whose features carry the DataFrame values —
// mode "merge" adds the columns next to the existing properties (colliding
// names keep the feature value), mode "overwrite" replaces the properties
// object with the DataFrame row. Association is positional (row i ↔ feature
// i); gpCopy's `feature` index column makes the pairing explicit.
//
// The input type requirement (exactly one featureset + one dataframe) is
// enforced twice: declaratively on the canvas (nodeTypes `in`/`out` kinds →
// dataPipes kind-mismatch connect refusal) and structurally here — a
// hand-written design document that wired two feature collections or two
// dataframes is rejected at compute time without publishing.

import { DcNode } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";
import { DelayTimer } from "@/services/DelayTimer";

export class GpMerge extends DcNode {
  // properties
  static _type = NodeSpec.PROC;
  static _display = false;

  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ["A", "B"];
    const edges: string[] = ["d"];
    const cfg = {
      pop: "mixed",
      options: [
        {
          id: "mode",
          type: "string",
          label: "Mode",
          select: true,
          value: ["merge", "overwrite"],
          column: false,
          current: "merge",
        },
      ],
    };
    super(id, "gpmerge", ports, edges, cfg as any);
    DcNode.print(GpMerge._type + " created");
    DcNode.providers.add(this.id);
  }
  // getters/setters
  get type() {
    return GpMerge._type;
  }
  get display() {
    return GpMerge._display;
  }
  // methods
  async configure(optionString: string) {
    const options = JSON.parse(optionString);
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i];
    }
    if (this.signals.length < 2) {
      return;
    }
    await this.updated(this.signals[0].signal);
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    if (this.signals.length < 2) {
      DcNode.print("Update. Too few sources for " + this.id);
      return;
    }
    const sigA = this.signals.find((s) => s.port == "A")!;
    const sigB = this.signals.find((s) => s.port == "B")!;
    const dtA = await DcNode.providers.getDataById(sigA.signal.split("-")[1]);
    const dtB = await DcNode.providers.getDataById(sigB.signal.split("-")[1]);
    if (!dtA || !dtB) {
      DcNode.print("No data on ports of " + this.id);
      return;
    }
    // structural type guard (see class comment): A must be a FeatureCollection,
    // B must be a DataFrame. Refuse without publishing.
    if ((dtA as any).type !== "FeatureCollection") {
      DcNode.print(
        "gpMerge rejected: port A carries " +
          ((dtA as any).type ?? "dataframe") +
          " — needs a FeatureCollection"
      );
      return;
    }
    if (!Array.isArray(dtA.features) || !Array.isArray(dtB)) {
      DcNode.print("gpMerge rejected: port B is not a dataframe");
      return;
    }
    const features = dtA.features as Array<{
      properties?: Record<string, unknown>;
    }>;

    const mode = String(this.config.options.find((o: any) => o.id == "mode").current);
    this.configured = true; // a successful publish is a completed pass
    const meta = await DcNode.providers.getMeta(this.id);
    const out = {
      ...dtA,
      features: features.map((f, i) => {
        const row = dtB[i] ?? {};
        // merge: feature properties WIN on collisions (the feature carries
        // the original data, the dataframe adds new columns)
        const properties =
          mode === "overwrite"
            ? { ...row }
            : { ...row, ...(f.properties ?? {}) };
        return { ...f, properties };
      }),
    };
    meta.date = new Date().toISOString();
    meta.storagetype = StorageTypes.FEATURESET;
    await DcNode.providers.update(this.id, out, meta);
    DcNode.print("gpMerge published " + out.features.length + " features on " + this.id);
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
