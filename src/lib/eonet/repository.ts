import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { shiftDate } from "@/lib/calendar";
import { EVENT_PAGE_SIZE, type EventListQueryParams } from "@/lib/api/event-query-builder";
import { eventSchema, type EventListPage, type EventPoint } from "@/lib/api/event-schemas";
import { formatCoordinateLabel } from "./geometry";
import { hasMirrorMigration } from "./mirror-schema";
import { getEventSyncStatus } from "./sync-batch";
import { upstreamEvent } from "./validation";

export function queryCategories() {
  return prisma.category.findMany({ select: { id: true, title: true }, orderBy: { title: "asc" } });
}

function observationFilters(filters: EventListQueryParams) {
  const { status, category, from, to, search } = filters;
  return Prisma.sql`
    g."observedAt" >= ${new Date(from)}::timestamp
    AND g."observedAt" < ${new Date(shiftDate(to, 1))}::timestamp
    ${status === "all" ? Prisma.empty : Prisma.sql`AND e.status = ${status}::"EventStatus"`}
    ${
      category === "all"
        ? Prisma.empty
        : Prisma.sql`AND (
      e."primaryCategoryId" = ${category} OR EXISTS (
        SELECT 1 FROM "EventCategory" c
        WHERE c."eventId" = e.id AND c."categoryId" = ${category}
      )
    )`
    }
    ${search ? Prisma.sql`AND strpos(e."searchText", ${search.toLowerCase()}) > 0` : Prisma.empty}
  `;
}

const orders = {
  newest: Prisma.sql`"latestDate" DESC`,
  oldest: Prisma.sql`"latestDate" ASC`,
  title: Prisma.sql`title ASC`,
  category: Prisma.sql`"categoryLabel" ASC, title ASC`,
};

type PointRow = Omit<EventPoint, "primaryCoordinate" | "coordinateLabel" | "latestDate"> & {
  latestDate: Date;
  longitude: number | null;
  latitude: number | null;
};

// One point per event, at the last observation INSIDE the selected UTC range.
// The map and the paginated list share the exact same order and search contract.
function matchingPoints(filters: EventListQueryParams) {
  return Prisma.sql`
    SELECT DISTINCT ON (e.id) e.id, e.title, e.status,
      COALESCE(e."primaryCategoryId", 'uncategorized') AS "categoryId",
      COALESCE(e."primaryCategoryTitle", 'Uncategorized') AS "categoryLabel",
      COALESCE(e."primarySourceTitle", e."primarySourceId", 'EONET') AS "sourceLabel",
      g."observedAt" AS "latestDate", g.longitude, g.latitude
    FROM "EventGeometry" g JOIN "Event" e ON e.id = g."eventId"
    WHERE ${observationFilters(filters)}
    ORDER BY e.id, g."observedAt" DESC, g.id DESC
  `;
}

function toPoint(row: PointRow): EventPoint {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    categoryId: row.categoryId,
    categoryLabel: row.categoryLabel,
    sourceLabel: row.sourceLabel,
    latestDate: row.latestDate.toISOString(),
    primaryCoordinate:
      row.longitude !== null && row.latitude !== null ? [row.longitude, row.latitude] : null,
  };
}

// Continuation requests only need compact points. Skip counts, sync metadata
// and provider joins, and bound each response independently of the list size.
export async function queryMapPoints(filters: EventListQueryParams, offset: number) {
  const limit = 3000;
  const rows = await prisma.$queryRaw<PointRow[]>`
    SELECT * FROM (${matchingPoints(filters)}) AS points
    ORDER BY ${orders[filters.sort]}, id
    LIMIT ${limit + 1} OFFSET ${offset}
  `;
  return {
    results: rows.slice(0, limit).map(toPoint),
    nextOffset: rows.length > limit ? offset + limit : null,
  };
}

export async function queryEventRepositoryPage(
  filters: EventListQueryParams,
  page: number,
  limit = EVENT_PAGE_SIZE,
): Promise<EventListPage> {
  const offset = (page - 1) * limit;
  const [rows, sync] = await Promise.all([
    prisma.$queryRaw<Array<PointRow & { total: number; missing: number; mirror: number }>>`
      WITH matching AS MATERIALIZED (${matchingPoints(filters)}),
      stats AS (
        SELECT count(*)::int AS total,
          count(*) FILTER (WHERE longitude IS NULL OR latitude IS NULL)::int AS missing,
          ${page === 1 ? Prisma.sql`(SELECT count(*)::int FROM "Event")` : Prisma.sql`0`} AS mirror
        FROM matching
      )
      SELECT stats.*, limited.*
      FROM stats LEFT JOIN (
        SELECT * FROM matching ORDER BY ${orders[filters.sort]}, id
        LIMIT ${limit} OFFSET ${offset}
      ) limited ON true
      ORDER BY ${orders[filters.sort]}, id
    `,
    page === 1 ? getEventSyncStatus() : null,
  ]);
  const { total, mirror, missing } = rows[0];
  const results = rows.filter((row) => row.id !== null).map(toPoint);
  return {
    count: total,
    page,
    pageSize: limit,
    nextPage: offset + limit < total ? page + 1 : null,
    previousPage: page > 1 ? page - 1 : null,
    results,
    ...(sync ? { summary: { mirrorCount: mirror, withoutCoordinates: missing, sync } } : {}),
  };
}

export async function queryEventRepositoryTimeline(
  filters: EventListQueryParams,
  bucket: "day" | "week" | "month",
) {
  // One event contributes at most once per UTC bucket, including a partial week.
  return prisma.$queryRaw<Array<{ bucket: string; count: number }>>`
    SELECT to_char(date_trunc(${bucket}, g."observedAt"),
                   ${bucket === "month" ? "YYYY-MM" : "YYYY-MM-DD"}) AS bucket,
           count(DISTINCT e.id)::int AS count
    FROM "EventGeometry" g JOIN "Event" e ON e.id = g."eventId"
    WHERE ${observationFilters(filters)}
    GROUP BY 1 ORDER BY 1
  `;
}

// Before EventSource.urls exists, only the event's own raw record can
// identify the correct report. The provider's shared URL may belong to another event.
function sourcesFromRaw(raw: Prisma.JsonValue) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Array.isArray(raw.sources)) return [];
  return raw.sources.flatMap((item) => {
    const parsed = upstreamEvent.shape.sources.element.safeParse(item);
    if (!parsed.success) return [];
    const { id, title, url } = parsed.data;
    return [{ id, title, url }];
  });
}

export async function queryEventRepositoryById(id: string) {
  const select = {
    id: true,
    title: true,
    description: true,
    status: true,
    closedAt: true,
    primaryCategoryId: true,
    primaryCategoryTitle: true,
    primarySourceId: true,
    primarySourceTitle: true,
    categories: { select: { category: { select: { id: true, title: true, description: true } } } },
    geometries: {
      orderBy: [{ observedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      select: {
        observedAt: true,
        geometryType: true,
        longitude: true,
        latitude: true,
        magnitudeValue: true,
        magnitudeUnit: true,
      },
    },
  } satisfies Prisma.EventSelect;
  const event = (await hasMirrorMigration())
    ? await prisma.event.findUnique({
        where: { id },
        select: {
          ...select,
          sources: {
            select: { urls: true, source: { select: { id: true, title: true } } },
            orderBy: { sourceId: "asc" },
          },
        },
      })
    : await prisma.event.findUnique({ where: { id }, select: { ...select, raw: true } });
  if (!event) return null;
  const geometries = event.geometries.map((g) => {
    const coordinates = g.longitude !== null && g.latitude !== null ? [g.longitude, g.latitude] : null;
    return {
      date: g.observedAt?.toISOString() ?? null,
      type: g.geometryType ?? "Unknown",
      coordinates,
      primaryCoordinate: coordinates,
      magnitudeValue: g.magnitudeValue,
      magnitudeUnit: g.magnitudeUnit,
    };
  });
  const latest = geometries[0] ?? null;
  const primaryCoordinate = latest?.primaryCoordinate
    ? ([latest.primaryCoordinate[0], latest.primaryCoordinate[1]] as const)
    : null;
  return eventSchema.parse({
    id: event.id,
    title: event.title,
    description: event.description,
    status: event.status,
    closedAt: event.closedAt?.toISOString() ?? null,
    categories: event.categories.map(({ category }) => category),
    sources: "raw" in event
      ? sourcesFromRaw(event.raw)
      : event.sources.flatMap(({ source, urls }) => {
          const valid = urls.filter((url) => /^https?:\/\//i.test(url) && URL.canParse(url));
          return (valid.length ? valid : [null]).map((url) => ({ ...source, url }));
        }),
    geometries,
    latestDate: latest?.date ?? null,
    latestGeometry: latest,
    primaryCoordinate,
    coordinateLabel: formatCoordinateLabel(primaryCoordinate),
    magnitudeValue: latest?.magnitudeValue ?? null,
    magnitudeUnit: latest?.magnitudeUnit ?? null,
    sourceLabel: event.primarySourceTitle ?? event.primarySourceId ?? "EONET",
    categoryLabel: event.primaryCategoryTitle ?? "Uncategorized",
    categoryId: event.primaryCategoryId ?? "uncategorized",
  });
}
