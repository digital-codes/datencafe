// Leaflet tile configuration and map image export.
//
// Tile sources (OSM/Stadia/BKG basemapde) are declarative config; when the
// user is logged in, tiles are routed through the same-origin tile proxy
// instead of the public templates. The export helper composites base tiles +
// the vector overlay pane into one PNG dataURL (in-repo, no new dependency).

import { DEVPROXY } from "@/services/GlobalDefs";

export interface TileSource {
  name: string;
  url: string;
  attribution: string;
}

// BKG basemapde is the datencafe default (index 2, as before the Leaflet move)
export const TILE_SOURCES: TileSource[] = [
  {
    name: "osm",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors",
  },
  {
    name: "stadiaOsm",
    url: "https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}@2x.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>',
  },
  {
    name: "BaseMapDE",
    url: "https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png",
    attribution:
      '&copy; <a href="https://www.bkg.bund.de" target="_blank">GeoBasis-DE/BKG (' +
      new Date().getFullYear() +
      ')</a>|<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank">CC BY 4.0</a>',
  },
];

export const DEFAULT_TILE_INDEX = 2;

export interface LeafletTileConfig {
  url: string;
  attribution: string;
  maxZoom: number;
  // crossOrigin so canvas compositing stays untainted for CORS-enabled tiles
  crossOrigin: string;
}

// Tile-layer config for a template source. When a proxy token is present the
// url template is rewritten to the same-origin tile proxy (localhost variant
// kept for the php -S dev router).
export function tileLayerConfig(
  sourceIndex: number = DEFAULT_TILE_INDEX,
  proxy?: { token: string; hostname?: string }
): LeafletTileConfig {
  const source = TILE_SOURCES[Math.min(Math.max(sourceIndex, 0), TILE_SOURCES.length - 1)];
  let url = source.url;
  if (proxy !== undefined) {
    const parms = "?token=" + proxy.token + "&z={z}&x={x}&y={y}";
    const host = proxy.hostname ?? window.location.hostname;
    url = host.includes("localhost")
      ? DEVPROXY + "/php/tileProxy.php" + parms
      : "/php/tileProxy.php" + parms;
  }
  return {
    url,
    attribution: source.attribution,
    maxZoom: 18,
    crossOrigin: "anonymous",
  };
}

// ---------------------------------------------------------------------------
// image export: composite base tiles + vector overlay into one canvas.
// Leaflet's default SVG renderer keeps points/lines/polygons in the overlay
// pane; vector panes are serialised and rasterised through an <img>.

function drawTileImages(
  ctx: CanvasRenderingContext2D,
  pane: HTMLElement,
  offsetX: number,
  offsetY: number
): void {
  const tiles = pane.querySelectorAll("img");
  for (const tile of Array.from(tiles) as HTMLImageElement[]) {
    const rect = tile.getBoundingClientRect();
    if (!tile.complete) continue;
    try {
      ctx.drawImage(
        tile,
        rect.left - offsetX,
        rect.top - offsetY,
        rect.width,
        rect.height
      );
    } catch {
      // tainted or broken tile: skip it, keep the rest of the map
    }
  }
}

// rasterise one svg pane; resolved after the image was drawn
function rasterisePane(
  ctx: CanvasRenderingContext2D,
  svg: SVGElement,
  offsetX: number,
  offsetY: number
): Promise<void> {
  return new Promise((resolve) => {
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      resolve();
      return;
    }
    try {
      const xml = new XMLSerializer().serializeToString(svg);
      const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      const img = new Image();
      img.onload = () => {
        try {
          ctx.drawImage(img, rect.left - offsetX, rect.top - offsetY, rect.width, rect.height);
        } catch (e) {
          console.warn("Map export: overlay draw failed", e);
        }
        resolve();
      };
      img.onerror = () => {
        console.warn("Map export: overlay rasterisation failed");
        resolve();
      };
      img.src = src;
    } catch (e) {
      console.warn("Map export: overlay serialisation failed", e);
      resolve();
    }
  });
}

export async function exportMapImage(container: HTMLElement): Promise<string> {
  const width = container.clientWidth;
  const height = container.clientHeight;
  if (width === 0 || height === 0) {
    console.warn("Map export: container has no size");
    return "";
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    console.warn("Map export: no 2d context");
    return "";
  }
  const rect = container.getBoundingClientRect();
  const offsetX = rect.left;
  const offsetY = rect.top;

  // background
  const bg = getComputedStyle(document.body).getPropertyValue("--dc-bg").trim();
  ctx.fillStyle = bg === "" ? "#ffffff" : bg;
  ctx.fillRect(0, 0, width, height);

  // base tiles
  const tilePane = container.querySelector(".leaflet-tile-pane");
  if (tilePane !== null) {
    drawTileImages(ctx, tilePane as HTMLElement, offsetX, offsetY);
  }

  // vector overlays, painted before the final dataURL is produced
  const pending: Promise<void>[] = [];
  const overlayPane = container.querySelector(".leaflet-overlay-pane");
  if (overlayPane !== null) {
    const svgList = Array.from(overlayPane.querySelectorAll("svg")) as SVGElement[];
    for (const svg of svgList) {
      pending.push(rasterisePane(ctx, svg, offsetX, offsetY));
    }
  }
  await Promise.all(pending);

  try {
    return canvas.toDataURL("image/png");
  } catch (e) {
    console.warn("Map export: canvas is tainted, returning empty image", e);
    return "";
  }
}
