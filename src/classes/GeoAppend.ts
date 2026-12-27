import { DATASET_LOADGEO_FEATURE_MAX } from "@/services/generatedConstants";

// GeoAppend (add-geo-append-node): the addrows-analog for the geo path —
// stacks the FeatureCollections of the two featureset inputs into ONE
// published FeatureCollection (A's features followed by B's). Per-feature
// properties pass through untouched (heterogeneous schemas allowed);
// A's crs metadata rides. Configless processor (gpcopy/gpmerge family:
// pop mixed, no options). Publishes only when BOTH ports carry valid
// FeatureCollections — rejections answer with honest port diagnostics.

import { DcNode } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";
import { DelayTimer } from "@/services/DelayTimer";

export class GeoAppend extends DcNode {
  // properties
  static _type = NodeSpec.PROC;
  static _display = false;

  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ["A", "B"];
    const edges: string[] = ["d"];
    const cfg = {
      pop: "mixed",
      options: [],
    };
    super(id, "geoappend", ports, edges, cfg as any);
    DcNode.print(GeoAppend._type + " created");
    DcNode.providers.add(this.id);
  }
  // getters/setters
  get type() {
    return GeoAppend._type;
  }
  get display() {
    return GeoAppend._display;
  }
  // methods
  async configure(optionString: string) {
    // configless: a configure pass is only the (re)publish trigger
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
    // structural type guards: BOTH ports must carry FeatureCollections.
    // Refuse without publishing; the diagnostic names the offending port
    // and the payload kind it found (spec: honest port diagnostics).
    const isFc = (d: any) =>
      !!d && String(d.type ?? "").toLowerCase() === "featurecollection" && Array.isArray(d.features);
    if (!isFc(dtA)) {
      DcNode.print(
        "geoAppend rejected: port A carries " +
          ((dtA as any).type ?? "dataframe") +
          " — needs a FeatureCollection"
      );
      return;
    }
    if (!isFc(dtB)) {
      DcNode.print(
        "geoAppend rejected: port B carries " +
          ((dtB as any).type ?? "dataframe") +
          " — needs a FeatureCollection"
      );
      return;
    }
    // stack A then B; per-feature properties pass through untouched
    const combined: Array<Record<string, unknown>> = [
      ...(dtA as any).features,
      ...(dtB as any).features,
    ];
    let truncated = false;
    const maxFeatures = DATASET_LOADGEO_FEATURE_MAX;
    if (combined.length > maxFeatures) {
      combined.length = maxFeatures;
      truncated = true;
    }
    const out: Record<string, unknown> = {
      ...(dtA as Record<string, unknown>),
      features: combined,
    };
    this.configured = true; // a successful publish is a completed pass
    const meta = await DcNode.providers.getMeta(this.id);
    meta.date = new Date().toISOString();
    meta.storagetype = StorageTypes.FEATURESET;
    await DcNode.providers.update(this.id, out, meta);
    if (truncated) {
      console.warn("geoAppend: combined set truncated at the geo feature cap");
      alert(`Only first ${maxFeatures} features are loaded.`);
    }
    DcNode.print("geoAppend published " + combined.length + " features on " + this.id);
    await DelayTimer(20);
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
    await this.messaging.emit((DcNode.signals.UPDPREFIX as string) + this.id);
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
