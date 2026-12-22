import { DATASET_LOADGEO_FEATURE_MAX } from "@/services/generatedConstants";;
// map node class, extends DcNode — Leaflet rewrite
// raster tile base from the tile template config (mapTiles.ts), GeoJSON
// points/lines/polygons overlay, chroma-js colour scales preserved; the
// EPSG:25832 -> 4326 pre-projection lives in LoadGeo (kept there).
// Map image export composites base tiles + overlay via the helper.

import * as L from "leaflet";
import "leaflet/dist/leaflet.css";

import { DcNode } from "./DcNode"
;
import { SigPort } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";

// user store
import { UserStore } from "@/services/UserStore";
const userStore = UserStore();

import chroma from "chroma-js";

// column-driven colour + popup derivations (change pointmap-columns)
import {
  NONE,
  propertyKeys,
  optionValues,
  rebuildOptions,
  colourStrategy,
  colourFor,
  popupText,
  featureBounds,
} from "@/services/mapColumns";

// tile template config + compositing export helper
import { tileLayerConfig, exportMapImage } from "@/services/mapTiles";

const tileIdx = 2 // which tiles to use (BKG basemapde)

// feature-truncation guard: 1000 features max (parity with LoadGeo)
const MAX_FEATURES = DATASET_LOADGEO_FEATURE_MAX;

export class PointMap extends DcNode {
  // properties
  static _display = true;
  static _type = NodeSpec.MAP;
  private updCnt = 0;
  private map: L.Map | null = null;
  private tileLayer: L.TileLayer | null = null;
  private layer: L.GeoJSON | null = null;
  private geoData: any = {};
  // memoized property-key signature of the rendered collection (config
  // rebuild trigger, change pointmap-columns)
  private keySig = "";
  // the port feed of the last rendered collection (configure → re-render)
  private lastSrc = "";
  // rendered-set signature of the last view fit (src:count) — re-renders
  // with the same set keep the user's panned/zoomed view
  private lastFitSig = "";
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"];
    const edges: string[] = ["d"];
    // column options (colour + up to three popup columns): select lists are
    // rebuilt from the loaded collection's property keys at render time
    const keyList = optionValues([]);
    const cfg = {
      pop: "mixed",
      options: [
        { id: "color", type: "string", label: "Colour col", select: true, value: keyList, column: false, current: NONE },
        { id: "text1", type: "string", label: "Popup text 1", select: true, value: keyList, column: false, current: NONE },
        { id: "text2", type: "string", label: "Popup text 2", select: true, value: keyList, column: false, current: NONE },
        { id: "text3", type: "string", label: "Popup text 3", select: true, value: keyList, column: false, current: NONE },
      ],
    };
    super(id, "pointmap", ports, edges, cfg as any);
    DcNode.print(PointMap._type + " created"); // no access to super._id etc here
  }
  // getters/setters
  get type() {
    return PointMap._type;
  }
  get display() {
    return PointMap._display;
  }
  // methods
  // apply config selections and re-render the CURRENT collection (the map
  // node renders live provider data; no full updated() round trip needed)
  async configure(options: any) {
    const values = typeof options === "string" ? JSON.parse(options) : options;
    if (!Array.isArray(values)) return;
    for (let i = 0; i < this.config.options.length; i++) {
      if (values[i] !== undefined) this.config.options[i].current = values[i];
    }
    this.configured = true;
    if (this.lastSrc === "") return; // nothing rendered yet — next update draws
    await this.updated("UPD-" + this.lastSrc);
  }
  // --------------------------------------------------
  // create or re-attach the leaflet map on the display div
  private ensureMap(divId: string): L.Map {
    if (this.map !== null && this.map.getContainer().isConnected) {
      // login state can flip the tile source between public and proxy
      void this.refreshTiles(this.map);
      return this.map;
    }
    const target = document.getElementById(divId);
    if (target === undefined || target == null) {
      DcNode.print("DOM element not found for " + divId + ", skipping map");
      return this.map as L.Map;
    }
    // init (same center/zoom as the former mapbox layout)
    const map = L.map(target, {
      center: [49.0, 8.4],
      zoom: 12,
      attributionControl: true,
    });
    this.map = map;
    void this.refreshTiles(map);
    return map;
  }

  // tile base from the template config: public tiles, or the same-origin
  // tile proxy path when logged in (proxy hardening stays phase 05)
  private async refreshTiles(map: L.Map): Promise<void> {
    let proxy: { token: string } | undefined = undefined;
    if (userStore.exists()) {
      const token = await userStore.getToken();
      if (token !== "") {
        proxy = { token };
      }
    }
    const cfg = tileLayerConfig(tileIdx, proxy);
    if (this.tileLayer !== null) {
      map.removeLayer(this.tileLayer);
    }
    this.tileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      crossOrigin: cfg.crossOrigin as any, // keep canvas export untainted
    });
    this.tileLayer.addTo(map);
    this.tileLayer.bringToBack();
  }

  async updated(msg: string, y?: any) {
    this.updCnt++;
    const src = msg.split("-")[1];
    this.lastSrc = src; // remember the feed for configure-triggered rerenders
    DcNode.print(src + " updated " + super.id + ": " + String(this.updCnt));
    const dt = DcNode.providers.getDataById(src);
    const divId = DcNode.pre.PLOTPREFIX + super.id;
    const map = this.ensureMap(divId);

    // copy data
    this.geoData = dt;
    // clear previous overlay
    if (this.layer !== null) {
      map.removeLayer(this.layer);
      this.layer = null;
    }
    if (!this.geoData || this.geoData.type !== "FeatureCollection") {
      // empty state for nodes without GeoJSON
      console.warn("PointMap: no FeatureCollection on", this.id);
      await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
      return;
    }

    // feature-truncation guard: 1000 features max
    let features: any[] = this.geoData.features ?? [];
    if (features.length > MAX_FEATURES) {
      features = features.slice(0, MAX_FEATURES);
      alert(`Only first ${MAX_FEATURES} features are drawn.`);
    }

    // chroma index scale (legacy default: red -> blue over the feature
    // position) — used whenever no colour column is selected
    const numFeatures = features.length;
    const indexScale = chroma.scale(["#ff0000", "#0000ff"]).domain([0, numFeatures]);

    for (let idx = 0; idx < features.length; idx++) {
      const element = features[idx];
      if (element.properties === undefined) {
        element.properties = {};
      }
      element.properties.__dcIdx = idx;

      // polygon parity: multipolygon data only uses the first set
      if (element.geometry?.type?.toLowerCase() == "polygon") {
        if (element.geometry.coordinates.length > 1) {
          alert("Multiploygon. Read only first set");
          element.geometry.coordinates = [element.geometry.coordinates[0]];
        }
      }
    }

    // ---- column configuration (colour + popup text) ---------------------
    // the select lists rebuild from the collection's property keys whenever
    // the key set changes; still-valid selections survive (restoreCurrents
    // rule applied inline by rebuildOptions)
    const keys = propertyKeys(features);
    const sig = keys.join("|");
    if (sig !== this.keySig) {
      this.keySig = sig;
      const rebuilt = rebuildOptions(this.config.options ?? [], keys);
      this.config.options = rebuilt.map((o) => {
        const option = (this.config.options ?? []).find((x: any) => x.id == o.id) ?? {};
        return { ...option, ...o };
      });
      this.config.pop = "mixed";
      this.configured = true;
    }
    const sel = (id: string): string => {
      const o = (this.config.options ?? []).find((x: any) => x.id == id);
      return o && o.current && o.current !== NONE ? String(o.current) : "";
    };
    const colourColumn = sel("color") || null;
    const textColumns = [sel("text1"), sel("text2"), sel("text3")].filter((c) => c !== "");
    const strategy = colourStrategy(features, colourColumn, indexScale);

    const style = (feature?: any): L.PathOptions => {
      const geometry = feature?.geometry?.type?.toLowerCase();
      if (geometry === "point") {
        // points carry their own (higher-contrast) styling from pointToLayer
        return {};
      }
      // strokes fully opaque for contrast on raster tiles, fills light
      const { stroke, fill } = colourFor(strategy, feature, colourColumn);
      return {
        color: stroke,
        weight: 2.5,
        fillColor: fill,
        fillOpacity: 1, // alpha carried by the fill color itself
      };
    };

    // popup text: the selected columns (points + polygons); the colour
    // column's value appends on the polygon line set
    const popupFor = (feature: any): string | null =>
      popupText(feature.properties, textColumns, colourColumn);

    // points: red core + white ring stays visible over dark tile art
    const pointToLayer = (feature: any, latlng: L.LatLng): L.Layer => {
      const marker = L.circleMarker(latlng, {
        radius: 10, // former plotly marker size 20 = radius 10
        color: "#ffffff",
        weight: 2,
        fillColor: "#ff0000",
        fillOpacity: 0.9,
      });
      const text = popupFor(feature) ?? "Marker";
      marker.bindPopup(String(text));
      return marker;
    };

    const onEachFeature = (feature: any, layer: L.Layer): void => {
      if (feature.geometry?.type?.toLowerCase() !== "point") {
        const text = popupFor(feature);
        if (text !== null && text !== "") {
          (layer as L.Path).bindPopup(String(text));
        }
      }
    };

    // geoJSON overlay takes the projected (WGS84) FeatureCollection
    this.layer = L.geoJSON(
      { type: "FeatureCollection", features } as any,
      {
        style: style as any,
        pointToLayer,
        onEachFeature,
      }
    );
    this.layer.addTo(map);

    // centre the view on the data (owner request 2026-12-16: the map
    // defaulted to Karlsruhe while POIs can be anywhere). Fit the rendered
    // set's bounding box — once per new collection (source or feature
    // count changed); re-renders (configure) keep the user's view
    const fitSig = `${src}:${features.length}`;
    if (fitSig !== this.lastFitSig) {
      this.lastFitSig = fitSig;
      const box = featureBounds(features);
      if (box !== null) {
        map.fitBounds(
          L.latLngBounds(
            L.latLng(box.south, box.west),
            L.latLng(box.north, box.east)
          ),
          { padding: [24, 24], maxZoom: 14 } // single points must not zoom to street level
        );
      }
    }

    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
  }

  // rest
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
  // overwrite consent
  get consent() {
    return true;
  }
  async getImage() {
    const divId = DcNode.pre.PLOTPREFIX + this.id;
    const container = document.getElementById(divId);
    if (container === null || this.map === null) {
      DcNode.print("Empty map");
      return "";
    }
    // composite base tiles + overlay into one raster image
    return exportMapImage(container);
  }
}
