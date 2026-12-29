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
  if (from === to) return formatEventDateOnly(from);
  if (from.slice(0, 7) === to.slice(0, 7)) {
    return `${formatEventDateOnly(from).split(",")[0]} – ${Number(to.slice(8))}, ${to.slice(0, 4)}`;
  }
  const first = formatEventDateOnly(from);
  return `${from.slice(0, 4) === to.slice(0, 4) ? first.split(",")[0] : first} – ${formatEventDateOnly(to)}`;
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


export function eventCountLabel(count: number) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? "event" : "events"}`;
}
