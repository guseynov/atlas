import {
  EVENT_PAGE_SIZE,
  stringifyEventSearchParams,
  type EventListQueryParams,
} from "./event-query-builder";
import { EventApiError } from "./errors";
import {
  pointBatchSchema,
  timelineSchema,
  eventListPageSchema,
  eventSchema,
} from "./event-schemas";

const BROWSER_API_BASE_URL = "/api/events";

type Parser<T> = { parse: (value: unknown) => T };

async function requestBrowserJson<T>(path: string, parser: Parser<T>, signal?: AbortSignal) {
  const response = await fetch(`${BROWSER_API_BASE_URL}${path}`, {
    signal,
    headers: {
      accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new EventApiError(
      `Event request failed with status ${response.status}.`,
      response.status,
    );
  }

  return parser.parse((await response.json()) as unknown);
}

export function fetchEventsPage(filters: EventListQueryParams, page: number, signal?: AbortSignal) {
  const params = stringifyEventSearchParams(filters);
  params.set("page", String(page));
  params.set("limit", String(EVENT_PAGE_SIZE));

  return requestBrowserJson(`?${params.toString()}`, eventListPageSchema, signal);
}

export function fetchEventById(id: string, signal?: AbortSignal) {
  return requestBrowserJson(`/${encodeURIComponent(id)}`, eventSchema, signal);
}
export function fetchRemainingPoints(filters: EventListQueryParams, offset: number, signal: AbortSignal) {
  const params = stringifyEventSearchParams(filters);
  params.set("offset", String(offset));
  return requestBrowserJson(`/points?${params}`, pointBatchSchema, signal);
}

export function fetchTimeline(filters: EventListQueryParams, bucket: "day" | "week" | "month", signal: AbortSignal) {
  const params = stringifyEventSearchParams(filters);
  params.set("bucket", bucket);
  return requestBrowserJson(`/timeline?${params}`, timelineSchema, signal);
}
