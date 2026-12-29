import { isCalendarDate } from "@/lib/calendar";
import { EventApiError } from "./errors";
import {
  EVENT_PAGE_SIZE,
  MAX_SEARCH_LENGTH,
  parseEventSearchParams,
  eventSortOptions,
  eventStatusOptions,
} from "./event-query-builder";

function integer(params: URLSearchParams, name: string, fallback: number, max: number) {
  const value = params.get(name);
  if (value === null || (name === "offset" && value === "0")) return fallback;
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max) {
    throw new EventApiError(`Invalid ${name}.`, 400);
  }
  return Number(value);
}

export function parseEventRequest(params: URLSearchParams) {
  for (const field of ["from", "to"]) {
    if (params.has(field) && !isCalendarDate(params.get(field))) {
      throw new EventApiError("Invalid calendar date.", 400);
    }
  }
  if (
    (params.get("search")?.length ?? 0) > MAX_SEARCH_LENGTH ||
    (params.get("category")?.length ?? 0) > 80 ||
    (params.has("status") && !eventStatusOptions.some((s) => params.get("status") === s)) ||
    (params.has("sort") && !eventSortOptions.some((s) => params.get("sort") === s))
  ) {
    throw new EventApiError("Invalid event filters.", 400);
  }
  const bucket = params.get("bucket") ?? "day";
  if (bucket !== "day" && bucket !== "week" && bucket !== "month") {
    throw new EventApiError("Invalid time bucket.", 400);
  }

  return {
    filters: parseEventSearchParams(params),
    offset: integer(params, "offset", 0, 10_000_000),
    page: integer(params, "page", 1, 1_000_000),
    limit: integer(params, "limit", EVENT_PAGE_SIZE, 1_000),
    bucket,
  } as const;
}
