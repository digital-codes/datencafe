// gloabl definitions of types, const, enums

// design document version (phase 07 bumped the format to 0.8: dataPipes
// graph shape in `flow`; 0.7 documents are migrated on import, see
// src/services/designDoc.ts)
export const Version = "0.8"

// dev fallback host for the same-origin PHP proxies (login, dataset CORS
// proxy, tile proxy) when the app runs from the Vite dev server; the
// deployed app uses the same-origin paths
export const DEVPROXY = "http://localhost:9000"

export enum PreFixes {
  PLOTPREFIX = "DFPLOT-",
  LSTOKPREFIX = "DCTOK",
  LSKEYPREFIX = "DCKEY",
  LSLOCPREFIX = "DCLOC",

}

export enum Signals {
  UPDPREFIX = "UPD-",
  URLOADPREFIX = "IFRAME",
  RESIZE = "RESIZE",
  NODEANIMATE = "NODEANIMATE",
  TRIGGERSTORY = "TRIGGERSTORY",

}

export enum StorageTypes {
  DATAFRAME = "dataframe", // default
  FEATURESET = "featureset", // maps
  JSON = "json", // some raw json, not table-like
  TENSOR = "tensor",
  IMAGE = "image", // img source, b64
}

export enum NodeSpec {
  CHART = "chart",
  TABLE = "table",
  MAP = "map",
  LEAFLET = "leaflet",
  PROC = "proc",
  GEN = "gen",
  INPUT = "input",
  OUTPUT = "output"
}


export enum FlowSpec {
  ZOOM = 1,
  MINZOOM = .5,
  MAXZOOM = 10,
  SHEIGHT = .65,
  LHEIGHT = .75
}

