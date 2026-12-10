// map node class, extends DcNode — Leaflet rewrite
// raster tile base from the tile template config (mapTiles.ts), GeoJSON
// points/lines/polygons overlay, chroma-js colour scales preserved; the
// EPSG:25832 -> 4326 pre-projection lives in LoadGeo (kept there).
// Map image export composites base tiles + overlay via the helper.

import * as L from "leaflet";
import "leaflet/dist/leaflet.css";

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";

// user store
import { UserStore } from "@/services/UserStore";
const userStore = UserStore();

import chroma from "chroma-js";

// tile template config + compositing export helper
import { tileLayerConfig, exportMapImage } from "@/services/mapTiles";

const tileIdx = 2 // which tiles to use (BKG basemapde)

// feature-truncation guard: 1000 features max (parity with LoadGeo)
const MAX_FEATURES = 1000;

export class PointMap extends DcNode {
  // properties
  static _display = true;
  static _type = NodeSpec.MAP;
  private updCnt = 0;
  private map: L.Map | null = null;
  private tileLayer: L.TileLayer | null = null;
  private layer: L.GeoJSON | null = null;
  private geoData: any = {};
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"];
    const edges: string[] = ["d"];
    super(id, "pointmap", ports, edges);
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
      throw new Error("Invalid ID: " + String(divId));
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

    // chroma colour scale over the feature indices (preserved from the
    // plotly version: red -> blue domain, 0.1 alpha fills)
    const numFeatures = features.length;
    const cs = chroma.scale(["#ff0000", "#0000ff"]).domain([0, numFeatures]);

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

    const style = (feature?: any): L.PathOptions => {
      const geometry = feature?.geometry?.type?.toLowerCase();
      if (geometry === "point") {
        // points carry their own (higher-contrast) styling from pointToLayer
        return {};
      }
      const idx: number = feature?.properties?.__dcIdx ?? 0;
      // strokes fully opaque for contrast on raster tiles, fills light
      const stroke = cs(idx).css();
      const fill = cs(idx).alpha(0.15).css();
      return {
        color: stroke,
        weight: 2.5,
        fillColor: fill,
        fillOpacity: 1, // alpha carried by the fill color itself
      };
    };

    // points: red core + white ring stays visible over dark tile art
    const pointToLayer = (feature: any, latlng: L.LatLng): L.Layer => {
      const marker = L.circleMarker(latlng, {
        radius: 10, // former plotly marker size 20 = radius 10
        color: "#ffffff",
        weight: 2,
        fillColor: "#ff0000",
        fillOpacity: 0.9,
      });
      const text =
        feature.properties?.popupContent ??
        feature.properties?.NAME ??
        "Marker";
      marker.bindPopup(String(text));
      return marker;
    };

    const onEachFeature = (feature: any, layer: L.Layer): void => {
      if (feature.geometry?.type?.toLowerCase() !== "point") {
        const text = feature.properties?.name ?? "";
        if (text !== "") {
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

    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
  }

  // rest
  msgOn(x: string, y: string) {
    // set event listener for signal
    DcNode.print("msg ON for " + x + " on port " + y);
    super.messaging.on(x, (y: any) => {
      this.updated(x, y);
    });
    const sigs = this.signals;
    if (sigs.find((s) => s.signal == x) === undefined) {
      sigs.push({ signal: x, port: y } as SigPort);
    }
    this.signals = sigs;
    DcNode.print("Signals now: " + JSON.stringify(this.signals));
  }
  msgOff(x: string) {
    // set event listener for signal
    DcNode.print("msg OFF for " + x);
    super.messaging.off(x);
    const sigs = this.signals;
    const idx = sigs.findIndex((s) => s.signal == x);
    if (idx == -1) throw new Error("Invalid signal");
    sigs.splice(idx, 1);
    this.signals = sigs;
    DcNode.print("Signals now: " + JSON.stringify(this.signals));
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
