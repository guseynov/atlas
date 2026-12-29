import { format } from "date-fns";
import type { EventStatus } from "./api/event-schemas";

const utcDate = new Intl.DateTimeFormat("en-US", {
  year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
});

export function formatEventDateTime(dateUtc: string | null) {
  if (!dateUtc) return "Unavailable";
  const instant = new Date(dateUtc);
  return `${utcDate.format(instant)} · ${instant.toISOString().slice(11, 16)} UTC`;
}

export function formatEventDateLocal(dateLocal: string | null) {
  return dateLocal ? format(new Date(dateLocal), "MMM d, yyyy '·' p") : "Unavailable";
}

export function formatEventDateOnly(dateUtc: string | null) {
  return dateUtc ? utcDate.format(new Date(dateUtc)) : "Unavailable";
}

export function formatEventRangeLabel(from: string, to: string) {
  return `${formatEventDateOnly(from)} to ${formatEventDateOnly(to)}`;
}

export function getEventStatusLabel(status: EventStatus) {
  return status === "active" ? "Open in feed" : "Closed in feed";
}

export function getEventStatusTone(status: EventStatus) {
  return status === "active" ? "active" : "closed";
}

export function formatMagnitude(
  magnitudeValue: number | null,
  magnitudeUnit: string | null | undefined,
) {
  if (magnitudeValue == null) {
    return "Unavailable";
  }

  return magnitudeUnit
    ? `${magnitudeValue} ${magnitudeUnit}`
    : String(magnitudeValue);
}
