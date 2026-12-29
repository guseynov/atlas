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
  map.flyTo({
    center: targetEvent.primaryCoordinate,
    zoom: Math.max(map.getZoom(), 4.4),
    essential: false,
    duration: motionDuration(900),
  });

  return true;
}

export function fitMapToEvents(
  map: maplibregl.Map,
  events: Event[],
) {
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
    const isVisible =
      point.x >= 0
      && point.x <= width
      && point.y >= 0
      && point.y <= height;

    return isVisible ? [event.id] : [];
  });
}

export function getViewportPadding() {
  if (typeof window === "undefined") {
    return 48;
  }

  return window.innerWidth >= 1024
    ? { top: 72, right: 76, bottom: 170, left: 76 }
    : { top: 72, right: 28, bottom: 150, left: 28 };
}
