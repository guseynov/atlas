import type maplibregl from "maplibre-gl";
import type { EventPoint as Event } from "@/lib/api/event-schemas";
import { getEventBounds } from "../event-map-utils";

export function motionDuration(ms: number) {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;
}

export function focusMapOnRequest(
  map: maplibregl.Map,
  events: Event[],
  focusRequest: { id: string; token: number } | null,
) {
  if (!focusRequest) {
    return false;
  }

  const targetEvent = events.find((event) => event.id === focusRequest.id);

  if (!targetEvent?.primaryCoordinate) {
    return false;
  }

  map.stop();
  const padding = getViewportPadding();
  map.flyTo({
    offset:
      typeof padding === "number"
        ? [0, 0]
        : [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2],
    center: targetEvent.primaryCoordinate,
    zoom: Math.max(map.getZoom(), 4.4),
    essential: false,
    duration: motionDuration(900),
  });

  return true;
}

export function fitMapToEvents(map: maplibregl.Map, events: Event[]) {
  if (events.length === 0) {
    return false;
  }

  const bounds = getEventBounds(events);

  if (!bounds) {
    return false;
  }

  map.fitBounds(bounds, {
    padding: getViewportPadding(),
    duration: motionDuration(700),
    maxZoom: 3.8,
  });

  return true;
}

export function getVisibleEventIds(map: maplibregl.Map, events: Event[]) {
  const container = map.getContainer();
  const width = container.clientWidth;
  const height = container.clientHeight;

  return events.flatMap((event) => {
    if (!event.primaryCoordinate) {
      return [];
    }

    const point = map.project(event.primaryCoordinate);
    const isVisible = point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height;

    return isVisible ? [event.id] : [];
  });
}

export function getViewportPadding() {
  if (typeof window === "undefined") {
    return 48;
  }

  const map = document.querySelector("[data-testid=events-map]")?.getBoundingClientRect();
  const panel = document.querySelector("[data-explore-panel]")?.getBoundingClientRect();
  const timeline = document.querySelector("[data-map-overlay=timeline]")?.getBoundingClientRect();
  const desktop = window.innerWidth >= 1024;
  const side = desktop ? 56 : 24;
  const top = 84;
  const overlay = !desktop && panel?.height ? panel : timeline;
  const bottom =
    map?.height && overlay?.height
      ? Math.min(Math.max(24, map.bottom - overlay.top + 16), Math.max(24, map.height - top - 90))
      : desktop
        ? 170
        : 150;
  return {
    top,
    bottom,
    left: side,
    right: desktop && panel?.width ? panel.width + side : side,
  };
}

export function fitTrack(map: maplibregl.Map, positions: [number, number][]) {
  if (positions.length < 2) return;
  const [x, y] = positions[0];
  let west = x,
    east = x,
    south = y,
    north = y;
  for (const [lng, lat] of positions) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  // With world copies off, keep the latest point in focus across the date line.
  if (east - west > 180) return;
  const padding = getViewportPadding();
  if (typeof padding !== "number") {
    // Leave geographic context around both ends, especially the current location.
    // Reserve the zoom controls and half the width of the date label.
    if (map.getContainer().clientWidth < 640) padding.left += 30;
    const width = map.getContainer().clientWidth - padding.left - padding.right;
    const height = map.getContainer().clientHeight - padding.top - padding.bottom;
    const latest = positions[positions.length - 1][0];
    // More context around the latest observation on a wide map.
    const roomy = width > 600 && east > west;
    const extra = Math.max(0, width * (roomy ? 0.38 : 0.26));
    const leftShare = roomy ? 0.8 - (0.6 * (latest - west)) / (east - west) : 0.5;
    padding.left += extra * leftShare;
    padding.right += extra * (1 - leftShare);
    padding.bottom += Math.max(0, height * 0.1);
    padding.top += Math.max(0, height * 0.1);
  }
  map.stop();
  map.fitBounds([west, south, east, north], {
    padding,
    duration: motionDuration(700),
    maxZoom: 8,
  });
}
