import type * as GeoJSON from "geojson";
import type { EventGeometry } from "@/lib/api/event-schemas";
import { formatEventDateOnly } from "@/lib/formatters";

// The details endpoint returns newest first. Connect only observed points,
// never polygon centres, missing positions or a jump across the date line.
export function observationTrack(observations: EventGeometry[]) {
  const path: GeoJSON.FeatureCollection<GeoJSON.Point | GeoJSON.LineString> = {
    type: "FeatureCollection",
    features: [],
  };
  let segment: [number, number][] = [];
  const finish = () => {
    if (segment.length > 1) {
      path.features.push({
        type: "Feature",
        geometry: { type: "LineString", coordinates: segment },
        properties: {},
      });
    }
    segment = [];
  };
  const positions: [number, number][] = [];
  for (const obs of observations.toReversed()) {
    const coordinate = obs.primaryCoordinate;
    if (!coordinate || obs.type !== "Point" || !obs.date) {
      finish();
      continue;
    }
    const last = segment.at(-1);
    if (last && Math.abs(last[0] - coordinate[0]) > 180) finish();
    if (last && last[0] === coordinate[0] && last[1] === coordinate[1]) continue;
    segment.push(coordinate);
    positions.push(coordinate);
    path.features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: coordinate },
      properties: { label: formatEventDateOnly(obs.date).split(",")[0] },
    });
  }
  finish();
  if (positions.length < 2) {
    path.features = [];
    positions.length = 0;
  } else {
    const points = path.features.filter((feature) => feature.geometry.type === "Point");
    for (const point of points.slice(1, -1)) point.properties = {};
  }
  return { path, positions };
}

export type ObservationTrack = ReturnType<typeof observationTrack>;
