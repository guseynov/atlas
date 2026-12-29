import { dateOnly, isCalendarDate, shiftDate } from "@/lib/calendar";
import type { Event, FavoriteEvent } from "./event-schemas";

export const EVENT_PAGE_SIZE = 250;
export const DEFAULT_TIMELINE_DAYS = 90;
export const TIMELINE_DOMAIN_START = "2018-01-01";

export const EventStatusFilter = {
  All: "all",
  Active: "active",
  Closed: "closed",
} as const;

export const EventSortOption = {
  Newest: "newest",
  Oldest: "oldest",
  Title: "title",
  Category: "category",
} as const;

export const eventStatusOptions = Object.values(EventStatusFilter);
export const eventSortOptions = Object.values(EventSortOption);

export const eventCategoryOptions = [
  { value: "all", label: "All categories" },
  { value: "wildfires", label: "Wildfires" },
  { value: "severeStorms", label: "Severe storms" },
  { value: "floods", label: "Floods" },
  { value: "volcanoes", label: "Volcanoes" },
  { value: "seaLakeIce", label: "Sea and lake ice" },
  { value: "drought", label: "Drought" },
  { value: "dustHaze", label: "Dust and haze" },
  { value: "earthquakes", label: "Earthquakes" },
  { value: "landslides", label: "Landslides" },
  { value: "manmade", label: "Manmade" },
  { value: "snow", label: "Snow" },
  { value: "tempExtremes", label: "Temperature extremes" },
  { value: "waterColor", label: "Water color" },
] as const;

export type EventStatusFilterValue =
  (typeof eventStatusOptions)[number];
export type EventSortOptionValue =
  (typeof eventSortOptions)[number];

export type EventListQueryParams = {
  status: EventStatusFilterValue;
  category: string;
  from: string;
  to: string;
  sort: EventSortOptionValue;
  search: string;
};

type EventListQueryInput = Partial<Record<keyof EventListQueryParams, string>>;

export const MAX_SEARCH_LENGTH = 200;

export function createDefaultEventFilters(now = new Date()): EventListQueryParams {
  return {
    status: EventStatusFilter.All,
    category: "all",
    from: shiftDate(dateOnly(now), 1 - DEFAULT_TIMELINE_DAYS),
    to: dateOnly(now),
    sort: EventSortOption.Newest,
    search: "",
  };
}

export function getTimelineDomain(now = new Date()) {
  return {
    min: TIMELINE_DOMAIN_START,
    max: dateOnly(now),
  };
}

export function normalizeEventDateRange(
  from: string | undefined,
  to: string | undefined,
  now = new Date(),
) {
  const defaults = createDefaultEventFilters(now);
  const domain = getTimelineDomain(now);
  const safeFrom = isCalendarDate(from) ? from : defaults.from;
  const safeTo = isCalendarDate(to) ? to : defaults.to;
  const ordered = safeFrom <= safeTo
    ? { from: safeFrom, to: safeTo }
    : { from: safeTo, to: safeFrom };

  return {
    from: clampDateOnly(ordered.from, domain.min, domain.max),
    to: clampDateOnly(ordered.to, domain.min, domain.max),
  };
}

export function normalizeEventFilters(
  partial: EventListQueryInput,
  now = new Date(),
): EventListQueryParams {
  const defaults = createDefaultEventFilters(now);
  const range = normalizeEventDateRange(partial.from, partial.to, now);

  return {
    status: isEventStatusFilter(partial.status) ? partial.status : defaults.status,
    category: partial.category?.trim().slice(0, 80) || defaults.category,
    from: range.from,
    to: range.to,
    sort: isEventSortOption(partial.sort) ? partial.sort : defaults.sort,
    search: partial.search?.trim().slice(0, MAX_SEARCH_LENGTH) ?? "",
  };
}

export function parseEventSearchParams(
  searchParams: URLSearchParams,
  now = new Date(),
) {
  return normalizeEventFilters(
    {
      status: searchParams.get("status") ?? undefined,
      category: searchParams.get("category") ?? undefined,
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
      search: searchParams.get("search") ?? undefined,
    },
    now,
  );
}

export function stringifyEventSearchParams(
  filters: EventListQueryParams,
  now = new Date(),
) {
  const params = new URLSearchParams();
  const defaults = createDefaultEventFilters(now);

  if (filters.status !== defaults.status) {
    params.set("status", filters.status);
  }
  if (filters.category !== defaults.category) {
    params.set("category", filters.category);
  }
  if (filters.from !== defaults.from) {
    params.set("from", filters.from);
  }
  if (filters.to !== defaults.to) {
    params.set("to", filters.to);
  }
  if (filters.sort !== defaults.sort) {
    params.set("sort", filters.sort);
  }
  if (filters.search) {
    params.set("search", filters.search);
  }

  return params;
}

export function getEventSortLabel(sort: EventSortOptionValue) {
  switch (sort) {
    case EventSortOption.Oldest:
      return "Oldest first";
    case EventSortOption.Title:
      return "Title";
    case EventSortOption.Category:
      return "Category";
    case EventSortOption.Newest:
    default:
      return "Newest first";
  }
}

export function toFavoriteEvent(event: Event): FavoriteEvent {
  return {
    id: event.id,
    title: event.title,
    description: event.description ?? null,
    status: event.status,
    latestDate: event.latestDate,
    categoryId: event.categoryId,
    categoryLabel: event.categoryLabel,
    sourceLabel: event.sourceLabel,
    coordinateLabel: event.coordinateLabel ?? null,
    primaryCoordinate: event.primaryCoordinate,
    magnitudeValue: event.magnitudeValue,
    magnitudeUnit: event.magnitudeUnit ?? null,
  };
}

function isEventStatusFilter(value: string | undefined): value is EventStatusFilterValue {
  return eventStatusOptions.includes((value ?? "") as EventStatusFilterValue);
}

function isEventSortOption(value: string | undefined): value is EventSortOptionValue {
  return eventSortOptions.includes((value ?? "") as EventSortOptionValue);
}

function clampDateOnly(value: string, min: string, max: string) {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }

  return value;
}
