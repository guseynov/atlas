import type maplibregl from "maplibre-gl";
import type { EventPoint as Event } from "@/lib/api/event-schemas";
import { formatEventDateTime, getEventStatusLabel } from "@/lib/formatters";
import { getViewportPadding } from "./map-camera";

export function syncPersistentPopup(
  map: maplibregl.Map,
  events: Event[],
  selectedEventId: string | null,
  popup: maplibregl.Popup | null,
) {
  if (!popup || !selectedEventId) {
    popup?.remove();
    return;
  }

  const selectedEvent = events.find((event) => event.id === selectedEventId);

  if (!selectedEvent?.primaryCoordinate) {
    popup.remove();
    return;
  }

  popup.options.padding = getPopupSafeAreaPadding(map.getContainer());

  popup
    .setOffset(getPopupOffset(18))
    .setLngLat(selectedEvent.primaryCoordinate)
    .setHTML(buildPopupHtml({
      id: selectedEvent.id,
      title: selectedEvent.title,
      categoryLabel: selectedEvent.categoryLabel,
      status: selectedEvent.status,
      latestDate: selectedEvent.latestDate,
      sourceLabel: selectedEvent.sourceLabel,
    }))
    .addTo(map);
}

export function getPopupOffset(
  distance: number,
): NonNullable<maplibregl.PopupOptions["offset"]> {
  return {
    center: [0, 0],
    top: [0, distance],
    "top-left": [0, distance],
    "top-right": [0, distance],
    bottom: [0, -distance],
    "bottom-left": [0, -distance],
    "bottom-right": [0, -distance],
    left: [distance, 0],
    right: [-distance, 0],
  };
}

export function buildPopupHtml(properties: Record<string, unknown> | null | undefined) {
  const id = typeof properties?.id === "string" ? properties.id : null;
  const title = typeof properties?.title === "string" ? properties.title : "Event";
  const category = typeof properties?.categoryLabel === "string"
    ? properties.categoryLabel
    : "Uncategorized";
  const status = typeof properties?.status === "string"
    ? getEventStatusLabel(properties.status as Event["status"])
    : "Unknown";
  const latestDate = typeof properties?.latestDate === "string"
    ? formatEventDateTime(properties.latestDate)
    : "Unavailable";
  const sourceLabel = typeof properties?.sourceLabel === "string"
    ? properties.sourceLabel
    : "EONET";
  const detailsHref = id ? `/events/${encodeURIComponent(id)}` : null;

  return `
    <div class="space-y-2">
      <div class="text-xs font-semibold text-[#9be9ce]">${escapeHtml(category)}</div>
      <div class="text-sm font-semibold text-white">${escapeHtml(title)}</div>
      <div class="text-xs text-[#d8e7e0]">${escapeHtml(latestDate)}</div>
      <div class="text-xs text-[#9aaea5]">${escapeHtml(status)} · ${escapeHtml(sourceLabel)}</div>
      ${detailsHref ? `<a class="event-map-popup__link" href="${escapeHtml(detailsHref)}">View event details <span aria-hidden="true">→</span></a>` : ""}
    </div>
  `;
}

export function getPopupSafeAreaPadding(mapContainer: HTMLElement) {
  const rawFallback = getViewportPadding();
  const fallback = typeof rawFallback === "number"
    ? {
        top: rawFallback,
        right: rawFallback,
        bottom: rawFallback,
        left: rawFallback,
      }
    : rawFallback;

  if (typeof document === "undefined") {
    return fallback;
  }

  const mapRect = mapContainer.getBoundingClientRect();
  const timelineTop = [...document.querySelectorAll<HTMLElement>("[data-map-overlay='timeline']")]
    .map((element) => element.getBoundingClientRect())
    .filter(
      (rect) =>
        rect.width > 0
        && rect.height > 0
        && rect.right > mapRect.left
        && rect.left < mapRect.right
        && rect.bottom > mapRect.top
        && rect.top < mapRect.bottom,
    )
    .reduce<number | null>(
      (top, rect) => (top === null ? rect.top : Math.min(top, rect.top)),
      null,
    );

  if (timelineTop === null) {
    return fallback;
  }

  return {
    ...fallback,
    bottom: Math.max(
      fallback.bottom,
      Math.ceil(mapRect.bottom - timelineTop + 16),
    ),
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
