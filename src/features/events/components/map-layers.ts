import type maplibregl from "maplibre-gl";
import type { AtlasMapMode } from "../map-config";
import { EVENT_CATEGORY_COLORS, type EventFeatureCollection } from "../event-map-utils";

export const TRACK_SOURCE_ID = "observation-track";
export const SOURCE_ID = "events-source";
export const SELECTED_SOURCE_ID = "events-selected-source";
export const CLUSTER_LAYER_ID = "events-clusters";
const CLUSTER_COUNT_LAYER_ID = "events-cluster-count";
const HALO_LAYER_ID = "events-halo";
export const POINT_LAYER_ID = "events-points";
const SELECTED_GLOW_LAYER_ID = "events-selected-glow";
const SELECTED_RING_LAYER_ID = "events-selected-ring";

export function addEventLayers(
  map: maplibregl.Map, features: EventFeatureCollection, selected: EventFeatureCollection,
) {
  map.setProjection({ type: "mercator" });
  applyMapMode(map, "hybrid");

  // Min and max agree only for a single-category cluster.
  const colors = Object.values(EVENT_CATEGORY_COLORS);
  const colorIndex = ["index-of", ["get", "markerColor"], ["literal", colors]] as maplibregl.ExpressionSpecification;
  map.addSource(SOURCE_ID, {
    type: "geojson",
    data: features,
    cluster: true,
    clusterRadius: 40,
    clusterProperties: { firstColor: ["min", colorIndex], lastColor: ["max", colorIndex] },
  });

  map.addSource(SELECTED_SOURCE_ID, {
    type: "geojson",
    data: selected,
  });

  map.addLayer({
    id: CLUSTER_LAYER_ID,
    type: "circle",
    source: SOURCE_ID,
    filter: ["has", "point_count"],
    paint: {
      "circle-color": "#091410",
      "circle-opacity": 0.92,
      "circle-radius": [
        "step",
        ["get", "point_count"],
        16,
        12,
        19,
        32,
        23,
      ],
      "circle-stroke-width": 2,
      "circle-stroke-color": [
        "case", ["==", ["get", "firstColor"], ["get", "lastColor"]],
        ["to-color", ["at", ["get", "firstColor"], ["literal", colors]]],
        "#66d4b1",
      ],
    },
  });

  map.addLayer({
    id: CLUSTER_COUNT_LAYER_ID,
    type: "symbol",
    source: SOURCE_ID,
    filter: ["has", "point_count"],
    layout: {
      "text-field": "{point_count_abbreviated}",
      "text-size": 12,
      "text-font": ["Open Sans Semibold"],
    },
    paint: {
      "text-color": "#eaf4ef",
    },
  });

  map.addLayer({
    id: HALO_LAYER_ID,
    type: "circle",
    source: SOURCE_ID,
    filter: [
      "all",
      ["!", ["has", "point_count"]],
      ["==", ["get", "status"], "active"],
    ],
    paint: {
      "circle-color": ["get", "markerColor"],
      "circle-radius": 13,
      "circle-opacity": 0.16,
      "circle-blur": 0.45,
    },
  });

  map.addLayer({
    id: POINT_LAYER_ID,
    type: "circle",
    source: SOURCE_ID,
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": ["get", "markerColor"],
      "circle-radius": 5.5,
      "circle-stroke-width": 1.5,
      "circle-stroke-color": "rgba(255,255,255,0.9)",
    },
  });

  map.addSource(TRACK_SOURCE_ID, {
    type: "geojson", data: { type: "FeatureCollection", features: [] },
  });
  map.addLayer({
    id: "track-path", type: "line", source: TRACK_SOURCE_ID,
    filter: ["==", ["geometry-type"], "LineString"],
    paint: { "line-color": "#ffffff", "line-width": 2.5 },
  });
  map.addLayer({
    id: "track-positions", type: "circle", source: TRACK_SOURCE_ID,
    filter: ["==", ["geometry-type"], "Point"],
    paint: { "circle-color": "#ffffff", "circle-radius": 5, "circle-stroke-width": 1, "circle-stroke-color": "#122521" },
  });
  map.addLayer({
    id: "track-dates", type: "symbol", source: TRACK_SOURCE_ID,
    filter: ["has", "label"],
    layout: {
      "text-field": ["get", "label"], "text-size": 13, "text-font": ["Open Sans Semibold"],
      "text-offset": [0, 1.6], "text-padding": 16,
    },
    paint: { "text-color": "#fff", "text-halo-color": "#07110f", "text-halo-width": 1.5 },
  });

  map.addLayer({
    id: SELECTED_GLOW_LAYER_ID,
    type: "circle",
    source: SELECTED_SOURCE_ID,
    paint: {
      "circle-color": ["get", "markerColor"],
      "circle-radius": 16,
      "circle-opacity": 0.18,
      "circle-blur": 0.6,
    },
  });

  map.addLayer({
    id: SELECTED_RING_LAYER_ID,
    type: "circle",
    source: SELECTED_SOURCE_ID,
    paint: {
      "circle-radius": 11,
      "circle-stroke-width": 4,
      "circle-stroke-color": ["get", "markerColor"],
      "circle-color": "rgba(0,0,0,0)",
    },
  });
}

export function applyMapMode(map: maplibregl.Map, mode: AtlasMapMode) {
  if (map.getLayer("atlas-imagery")) {
    map.setLayoutProperty(
      "atlas-imagery",
      "visibility",
      mode === "hybrid" ? "visible" : "none",
    );
  }

  if (map.getLayer("atlas-land")) {
    map.setPaintProperty(
      "atlas-land",
      "fill-opacity",
      mode === "hybrid" ? 0.08 : 0.96,
    );
  }

  if (map.getLayer("atlas-coast")) {
    map.setPaintProperty(
      "atlas-coast",
      "line-color",
      mode === "hybrid" ? "#9ab9ae" : "#49665d",
    );
  }

  if (map.getLayer("atlas-country-labels")) {
    map.setPaintProperty(
      "atlas-country-labels",
      "text-color",
      mode === "hybrid" ? "#eaf4ef" : "#9aaea5",
    );
  }
}
