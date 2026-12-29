import { fitTrack } from "./map-camera";
import { describe, expect, it, vi } from "vitest";
import type { EventGeometry } from "@/lib/api/event-schemas";
import { observationTrack } from "./observation-track";

function point(x: number | null, type = "Point"): EventGeometry {
  return {
    date: "2026-12-12T00:00:00Z",
    type,
    primaryCoordinate: x === null ? null : [x, -18],
    magnitudeValue: null,
    coordinates: null,
  };
}

describe("observation track", () => {
  it("connects positions in time order, with labels at the two ends", () => {
    const track = observationTrack([point(4), point(3), point(3), point(2)]);
    expect(track.positions).toEqual([
      [2, -18],
      [3, -18],
      [4, -18],
    ]);
    expect(track.path.features.filter((f) => f.properties?.label)).toHaveLength(2);
    expect(track.path.features.at(-1)?.geometry).toEqual({
      type: "LineString",
      coordinates: track.positions,
    });
  });
  it("does not draw a line across the globe, invalid observations or polygon centres", () => {
    const { path } = observationTrack([
      point(179),
      point(-179),
      point(null),
      point(-165),
      point(-160, "Polygon"),
      point(-151),
    ]);
    expect(path.features.map((f) => f.geometry.type)).toEqual(["Point", "Point", "Point", "Point"]);
  });
  it("does not invent movement for a stationary event", () => {
    expect(observationTrack([point(2), point(2)]).path.features).toEqual([]);
  });
});

it("fits the track clear of zoom controls on a narrow screen", () => {
  const fitBounds = vi.fn();
  const map = {
    fitBounds,
    stop: vi.fn(),
    getContainer: () => ({ clientWidth: 320, clientHeight: 644 }),
  };
  vi.stubGlobal("innerWidth", 320);
  try {
    fitTrack(map as unknown as import("maplibre-gl").Map, [
      [64, -13.6],
      [49.6, -17.9],
    ]);
    expect(fitBounds.mock.calls[0][0]).toEqual([49.6, -17.9, 64, -13.6]);
    expect(fitBounds.mock.calls[0][1].padding.left).toBeGreaterThan(70);
  } finally {
    vi.unstubAllGlobals();
  }
});
