// geoPublish.ts (add-geo-advanced-loaders): the shared FeatureCollection
// publish contract of the geo loader family — LoadGeo, LoadShapeZip and
// LoadWfs delegate here so validation, the feature cap and the
// EPSG:25832 transform stay one behavior (spec: LoadGeo publish contract
// reused verbatim by the advanced geo loaders).
import { DATASET_LOADGEO_FEATURE_MAX } from "@/services/generatedConstants";
import { DcNode } from "@/classes/DcNode";
import { StorageTypes } from "@/services/GlobalDefs";
import proj4 from "proj4";
import { CRS_DEFS } from "@/services/geoCrs";

const EPSG25832 = CRS_DEFS["EPSG:25832"];
const EPSG4326 = CRS_DEFS["EPSG:4326"];

// node-ish: a DcNode with id/messaging — typed loosely to avoid a class
// import cycle (the classes import this helper)
export async function publishGeoCollection(
  node: { id: string; messaging: DcNode["messaging"] },
  data: Record<string, unknown>,
  source: string
): Promise<boolean> {
  const isFc =
    Object.keys(data ?? {}).includes("type") &&
    String(data.type).toLowerCase() === "featurecollection";
  if (!isFc || !Array.isArray(data.features)) {
    console.warn(source + ": refused — not a GeoJSON FeatureCollection");
    alert("No Geo Feature Collection");
    try {
      if (!(await DcNode.providers.exists(node.id))) {
        await DcNode.providers.add(node.id, true);
      }
      const wmeta = await DcNode.providers.getMeta(node.id);
      wmeta.warning = "No Geo Feature Collection — " + source + " publishes FeatureCollections only";
      await DcNode.providers.setMeta(node.id, wmeta);
    } catch {
      /* provider unavailable: the alert already surfaced it */
    }
    return false;
  }
  if (!(await DcNode.providers.exists(node.id))) {
    await DcNode.providers.add(node.id, true); // loaders are root nodes
  }
  const features = data.features as Array<Record<string, unknown>>;
  const maxFeatures = DATASET_LOADGEO_FEATURE_MAX;
  if (features.length > maxFeatures) {
    data.features = features.slice(0, maxFeatures);
    alert(`Only first ${maxFeatures} features are loaded.`);
  }
  // check crs: if not WGS84, transform to WGS84
  const crs = data.crs as { properties?: { name?: string } } | undefined;
  if (crs && crs.properties) {
    const crsName = crs.properties.name;
    console.log("CRS:", crsName);
    if (crsName && crsName.toLowerCase().includes("epsg") && crsName.includes("25832")) {
      console.log("Transforming from", crsName);
      for (const f of features) {
        const geom = f.geometry as { type: string; coordinates: unknown } | null;
        if (!geom) continue;
        if (geom.type.toLowerCase() == "point") {
          geom.coordinates = proj4(EPSG25832, EPSG4326, geom.coordinates as number[]);
        }
        if (geom.type.toLowerCase() == "linestring") {
          const coords = geom.coordinates as number[][];
          for (let i = 0; i < coords.length; i++) {
            coords[i] = proj4(EPSG25832, EPSG4326, coords[i]);
          }
        }
        if (geom.type.toLowerCase() == "polygon") {
          const coords = geom.coordinates as number[][][];
          for (let j = 0; j < coords.length; j++) {
            for (let i = 0; i < coords[j].length; i++) {
              coords[j][i] = proj4(EPSG25832, EPSG4326, coords[j][i]);
            }
          }
        }
      }
    }
  }
  const meta = await DcNode.providers.getMeta(node.id);
  const dt = await new Date().toISOString();
  meta.date = dt;
  meta.storagetype = StorageTypes.FEATURESET;
  await DcNode.providers.update(node.id, data, meta);
  await node.messaging.emit(DcNode.signals.NODEANIMATE, node.id);
  await node.messaging.emit((DcNode.signals.UPDPREFIX as string) + node.id);
  return true;
}
