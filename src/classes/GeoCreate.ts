// geoCreate node class (change geo-bridge-nodes): builds a GeoJSON
// FeatureCollection of point features from a properties DataFrame (port A)
// and a coordinates DataFrame (port B); CRS of the coordinate frame is a
// configuration (default WGS84), transformed to WGS84 on publish.

import { DcNode } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { StorageTypes } from "@/services/GlobalDefs";
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer";
import { toWGS84, CRS_DEFS } from "@/services/geoCrs";

export class GeoCreate extends DcNode {
  // properties
  static _type = NodeSpec.PROC;
  static _display = false;
  private rerunning = false;

  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ["A", "B"];
    const edges: string[] = ["d"];
    // static config: the CRS select; the lat/lon selects are rebuilt from
    // the coordinate frame's columns once both inputs carry data
    const cfg = {
      pop: "mixed",
      options: [
        {
          id: "lat",
          type: "string",
          label: "Latitude col",
          select: true,
          value: [] as string[],
          column: true,
          current: "",
        },
        {
          id: "lon",
          type: "string",
          label: "Longitude col",
          select: true,
          value: [] as string[],
          column: true,
          current: "",
        },
        {
          id: "crs",
          type: "string",
          label: "CRS",
          select: true,
          value: Object.keys(CRS_DEFS),
          column: false,
          current: "EPSG:4326",
        },
      ],
    };
    super(id, "geocreate", ports, edges, cfg as any);
    DcNode.print(GeoCreate._type + " created");
    DcNode.providers.add(this.id);
  }
  // getters/setters
  get type() {
    return GeoCreate._type;
  }
  get display() {
    return GeoCreate._display;
  }
  // methods
  async configure(optionString: string) {
    // pop "mixed": the popover returns the positional values as JSON string
    const options = JSON.parse(optionString);
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i];
    }
    if (this.signals.length < 2) {
      // defer: keep the staged choices until both inputs attach
      return;
    }
    DcNode.print("Updating with:" + this.signals[0].signal);
    await this.updated(this.signals[0].signal);
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    // both ports need to be attached: A = properties frame, B = coordinates
    if (this.signals.length < 2) {
      // signal the missing input loudly (same source on both ports is fine)
      const haveB = this.signals.some((s) => s.port == "B");
      const meta = await DcNode.providers.getMeta(this.id);
      meta.warning = haveB
        ? "geoCreate: properties input (port A) missing — no output"
        : "geoCreate: coordinates input (port B) missing — connect a coordinate frame (connecting the same source to both ports is fine); no output";
      await DcNode.providers.setMeta(this.id, meta);
      DcNode.print("Update. Too few sources for " + this.id);
      return;
    }
    const storedOptions = this.config
      .options as Array<{ id: string; current?: unknown }>;
    const sigA = this.signals.find((s) => s.port == "A")!;
    const sigB = this.signals.find((s) => s.port == "B")!;
    const srcA = sigA.signal.split("-")[1];
    const srcB = sigB.signal.split("-")[1];
    const dtA = await DcNode.providers.getDataById(srcA);
    const dtB = await DcNode.providers.getDataById(srcB);
    if (!dtA || !dtB) {
      DcNode.print("No data on " + srcA + " or " + srcB);
      return;
    }
    const dfProps = await new DcNode.dfd.DataFrame(dtA);
    const dfCoords = await new DcNode.dfd.DataFrame(dtB);
    const colsProps = dfProps.columnNames();
    const colsCoords = dfCoords.columnNames();
    const oldSpecs = this.specs;
    const specs: DataSpecs[] = [
      { port: "A", columns: colsProps, types: DcNode.dfd.ctypes(dfProps) },
      { port: "B", columns: colsCoords, types: DcNode.dfd.ctypes(dfCoords) },
    ];
    if (oldSpecs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs;
      // rebuild the config so the selects key on the real columns
      const config = this.config;
      config.pop = "mixed";
      const setOpt = (id: string, current?: string) => {
        const o = config.options.find((x: any) => x.id == id);
        o.value = colsCoords;
        // restore a VALID stored choice only; an unknown/empty current stays
        // empty (explicit configure required). Never guess colsCoords[0]:
        // for a same-source frame that would map the first (often id-like)
        // column as coordinates and publish a silent garbage map
        o.current =
          current ?? (o.current && colsCoords.includes(o.current) ? o.current : "");
      };
      setOpt("lat", undefined);
      setOpt("lon", undefined);
      this.restoreCurrents(storedOptions, config.options);
      this.config = config;
      // import path: run once so the collection publishes from the restored
      // selections (the rebuild branch otherwise cancels the update)
      if (
        Array.isArray(storedOptions) &&
        storedOptions.length > 0 &&
        !this.rerunning
      ) {
        this.rerunning = true;
        try {
          await this.updated(msg);
        } finally {
          this.rerunning = false;
        }
      }
      DcNode.print("New config. cancel update");
      return;
    }

    // resolve the selections
    const latOpt = this.config.options.find((o: any) => o.id == "lat");
    const lonOpt = this.config.options.find((o: any) => o.id == "lon");
    const crsOpt = this.config.options.find((o: any) => o.id == "crs");
    const latCol = String(latOpt.current);
    const lonCol = String(lonOpt.current);
    if (!colsCoords.includes(latCol) || !colsCoords.includes(lonCol)) {
      // unconfigured (e.g. imported design with empty selections): publish
      // nothing rather than a guessed garbage map
      const meta = await DcNode.providers.getMeta(this.id);
      meta.warning =
        "geoCreate: coordinate columns not configured — configure lat and lon from the coordinate frame's columns";
      await DcNode.providers.setMeta(this.id, meta);
      DcNode.print("Coordinate columns not configured for " + this.id);
      return;
    }
    const crs = String(crsOpt.current);

    const rowsProps = dfProps.count();
    const rowsCoords = dfCoords.count();
    const count = Math.min(rowsProps, rowsCoords);
    const meta = await DcNode.providers.getMeta(this.id);
    meta.date = new Date().toISOString();
    const warnings: string[] = [];
    if (rowsProps !== rowsCoords) {
      // positional association: truncate to the shorter frame, notice loudly
      warnings.push(
        "geoCreate: row counts differ (" +
          rowsProps +
          " properties vs " +
          rowsCoords +
          " coordinates) — truncated to " +
          count
      );
    }

    const features: any[] = [];
    const skipped: number[] = [];
    // coordinate cell eligibility: null/empty cells (raw xlsx) are NOT
    // coordinates — Number(null) === 0 would pin "empty" markers on (0,0),
    // Null Island (live session 2026-12-16: 9351 of 9447 POI rows empty)
    const isCoordinate = (v: unknown): boolean =>
      v !== null &&
      v !== undefined &&
      String(v).trim() !== "" &&
      Number.isFinite(Number(v));
    for (let i = 0; i < count; i++) {
      const latRaw = dfCoords.column(latCol).values[i];
      const lonRaw = dfCoords.column(lonCol).values[i];
      if (!isCoordinate(latRaw) || !isCoordinate(lonRaw)) {
        skipped.push(i);
        continue;
      }
      const lat = Number(latRaw);
      const lon = Number(lonRaw);
      const [lng, latT] = toWGS84(lon, lat, crs);
      const properties: Record<string, unknown> = {};
      for (const c of colsProps) {
        properties[c] = dfProps.column(c).values[i];
      }
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [lng, latT] }, // GeoJSON order: [lon, lat]
        properties,
      });
    }
    // non-numeric rows are skipped, not fatal (e.g. units rows like
    // "Breitengrad"): the valid rows publish, the warning names the skip
    if (skipped.length > 0) {
      const shown =
        skipped
          .slice(0, 5)
          .map((i) => String(i))
          .join(", ") + (skipped.length > 5 ? ", …" : "");
      warnings.push(
        "geoCreate: skipped " +
          skipped.length +
          " row(s) with non-numeric coordinates (rows: " +
          shown +
          ")" +
          (features.length === 0 ? " — no numeric coordinates, empty output" : "")
      );
    }
    if (warnings.length > 0) meta.warning = warnings.join("; ");
    else delete meta.warning; // clear stale unfed-input/skip warnings on a clean pass

    this.configured = true; // a successful publish is a completed pass
    const fc = { type: "FeatureCollection", features };
    const dt = await new Date().toISOString();
    meta.date = dt;
    meta.storagetype = StorageTypes.FEATURESET;
    meta.crs = "EPSG:4326"; // published geometry is always WGS84
    await DcNode.providers.update(this.id, fc, meta);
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
