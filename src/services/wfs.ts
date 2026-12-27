// wfs.ts (add-geo-advanced-loaders): in-house WFS client — capabilities
// probe (version-tolerant 2.0.0 -> 1.1.0 -> 1.0.0), FeatureTypeList
// layers, and bounded GetFeature (outputFormat taken from the ADVERTISED
// GetFeature formats; strict deployments reject the plain json
// shorthand — freiburg geoportal verified). Fetches ride the TestFetch
// chain (direct, same-origin php-proxy fallback where deployed);
// failures answer explicit errors naming the failing stage.

import testFetch from "@/services/TestFetch";
import { decodeText } from "@/services/textDecode";
import { DATASET_LOADGEO_FEATURE_MAX, GEO_WFS_CAP_TIMEOUT, GEO_WFS_FEATURE_TIMEOUT } from "@/services/generatedConstants";

const VERSIONS = ["2.0.0", "1.1.0", "1.0.0"] as const;
export type WfsLayer = { name: string; title: string };

function joinUrl(base: string, param: string): string {
  return base + (base.includes("?") ? "&" : "?") + param;
}

async function fetchWithTimeout(url: string, kind: "text" | "json", timeout: number): Promise<string> {
  const bytes = await Promise.race([
    (async () => {
      const r = await testFetch(url, kind);
      return r.success ? new Uint8Array(r.data as ArrayBuffer) : null;
    })(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), timeout * 1000)),
  ]);
  if (bytes === null) throw new Error("WFS request failed or timed out (" + timeout + "s)");
  return decodeText(bytes);
}

function localText(xml: string, tag: string): string {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const nodes = Array.from(doc.getElementsByTagName(tag));
  return nodes.length > 0 ? (nodes[0].textContent ?? "").trim() : "";
}

// the capabilities probe: the version whose document yields a
// FeatureTypeList wins; the GetFeature outputFormat parameter is read
// for the json-flavoured entry (strict services advertise the full
// "application/json; subtype=geojson" literal)
async function probeWfs(baseUrl: string): Promise<{ version: string; xml: string; jsonFormat: string }> {
  for (const version of VERSIONS) {
    const url = joinUrl(baseUrl, "service=WFS&request=GetCapabilities&version=" + version);
    try {
      const xml = await fetchWithTimeout(url, "text", GEO_WFS_CAP_TIMEOUT);
      if (!xml.trim().startsWith("<")) continue;
      const doc = new DOMParser().parseFromString(xml, "text/xml");
      const types = Array.from(doc.getElementsByTagName("*")).filter(
        (el) => el.localName === "FeatureType"
      );
      if (types.length === 0) continue;
      // advertised GetFeature outputFormat values: pick a json one
      let jsonFormat = "";
      const ops = Array.from(doc.getElementsByTagName("*")).filter(
        (el) => el.localName === "Operation" && (el.getAttribute("name") ?? "") === "GetFeature"
      );
      for (const op of ops) {
        const params = Array.from(op.getElementsByTagName("*")).filter(
          (el) => el.localName === "Parameter" && (el.getAttribute("name") ?? "") === "outputFormat"
        );
        for (const p of params) {
          const values = Array.from(p.getElementsByTagName("*"))
            .filter((el) => el.localName === "Value")
            .map((el) => (el.textContent ?? "").trim());
          jsonFormat = values.find((v) => v.toLowerCase().includes("json")) ?? "";
        }
      }
      return { version, xml, jsonFormat };
    } catch {
      /* try the next version spelling */
    }
  }
  throw new Error("WFS GetCapabilities failed (no versions answered with a feature type list)");
}

export async function wfsLayers(baseUrl: string): Promise<WfsLayer[]> {
  const probe = await probeWfs(baseUrl);
  const doc = new DOMParser().parseFromString(probe.xml, "text/xml");
  const types = Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "FeatureType");
  return types
    .map((t) => {
      const children = Array.from(t.children);
      const pick = (local: string): string => {
        const c = children.find((ch) => ch.localName.toLowerCase() === local);
        return (c?.textContent ?? "").trim();
      };
      return { name: pick("name"), title: pick("title") || pick("name") };
    })
    .filter((l) => l.name !== "");
}

export async function wfsFeatureCollection(baseUrl: string, versionHint: string, typeName: string): Promise<Record<string, unknown>> {
  const probe = await probeWfs(baseUrl);
  const version = VERSIONS.includes(versionHint as (typeof VERSIONS)[number]) || probe.version;
  const ver = VERSIONS.includes(version as (typeof VERSIONS)[number]) ? version : probe.version;
  const typeParam = ver === "2.0.0" ? "typeNames" : "typeName";
  const format = probe.jsonFormat || "json";
  const url = joinUrl(
    baseUrl,
    "service=WFS&request=GetFeature&version=" + ver + "&" + typeParam + "=" + encodeURIComponent(typeName)
      + "&outputFormat=" + encodeURIComponent(format) + "&count=" + DATASET_LOADGEO_FEATURE_MAX
  );
  const body = await fetchWithTimeout(url, "json", GEO_WFS_FEATURE_TIMEOUT);
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error("WFS GetFeature answered no JSON (format unsupported or WAF page)");
  }
  const d = data as Record<string, unknown>;
  if (!d || String(d["type"] ?? "").toLowerCase() !== "featurecollection" || !Array.isArray(d["features"])) {
    throw new Error("WFS GetFeature answered no FeatureCollection");
  }
  const features = d["features"] as unknown[];
  if (features.length === DATASET_LOADGEO_FEATURE_MAX) {
    // bound is honest: the node texts + warning name it
    console.warn("loadwfs: feature cap reached (" + DATASET_LOADGEO_FEATURE_MAX + ")");
  }
  return d;
}
