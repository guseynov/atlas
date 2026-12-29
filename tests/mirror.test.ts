import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { categories, fixture, testDatabase } from "./fixtures";
import { dateOnly, shiftDate } from "../src/lib/calendar";
import { createDefaultEventFilters } from "../src/lib/api/event-query-builder";

let db: Awaited<ReturnType<typeof testDatabase>>;
let service: typeof import("../src/lib/eonet/sync-service");
let repo: typeof import("../src/lib/eonet/repository");
let batches: typeof import("../src/lib/eonet/sync-batch");
const original = global.fetch;
const today = dateOnly();
const filters = createDefaultEventFilters();

before(async () => {
  db = await testDatabase("atlas_test");
  service = await import("../src/lib/eonet/sync-service");
  repo = await import("../src/lib/eonet/repository");
  batches = await import("../src/lib/eonet/sync-batch");
  process.env.EONET_REQUEST_DELAY_MS = "0";
  process.env.EONET_MAX_RETRIES = "0";
  process.env.EONET_API_BASE_URL = "https://example.invalid";
});
beforeEach(async () => {
  await db.syncRun.deleteMany();
  await db.syncBatch.deleteMany();
  await db.event.deleteMany();
  await db.source.deleteMany();
  await db.category.deleteMany();
});
after(async () => {
  global.fetch = original;
  await db?.$disconnect();
});

function upstream(events: (url: URL) => unknown) {
  global.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/categories") return Response.json({ categories });
    const data = events(url);
    return data instanceof Response ? data : Response.json(data);
  };
}

test("source links are event-specific, ordered, repeatable and updated independently", async () => {
  const a = fixture(1, 14);
  const b = fixture(2);
  a.sources!.push({ id: "FIRMS", url: "https://example.org/extra" });
  upstream(() => ({ events: [a, b] }));
  const first = await service.syncRecentEvents();
  assert.equal(first.status, "success");
  assert.equal(
    first.runs.reduce((n, r) => n + r.eventsUpserted, 0),
    2,
  );
  const previous = (await repo.queryEventRepositoryById(b.id))!;
  assert.equal(previous.sources[0].url, b.sources![0].url);
  assert.deepEqual(
    (await repo.queryEventRepositoryById(a.id))?.sources.map((s) => s.url),
    [a.sources![0].url, "https://example.org/extra"],
  );
  const record = await db.event.findUniqueOrThrow({ where: { id: b.id } });
  a.sources![0].url = "https://example.org/changed";
  const second = await service.syncRecentEvents();
  assert.equal(
    second.runs.reduce((n, r) => n + r.eventsUpserted, 0),
    1,
  );
  assert.equal((await repo.queryEventRepositoryById(a.id))?.sources[0].url, a.sources![0].url);
  assert.deepEqual(await repo.queryEventRepositoryById(b.id), previous);
  assert.deepEqual(await db.event.findUnique({ where: { id: b.id } }), record);
  assert.equal((await batches.getEventSyncStatus()).isStale, false);
});

test("range uses only actual observations, including secondary categories and undated gaps", async () => {
  const a = fixture(1, 14);
  const b = fixture(2);
  b.geometry![0].coordinates = [189, 7];
  b.geometry!.push({ date: shiftDate(today, -4), type: "Point", coordinates: [10, 20] });
  upstream(() => ({ events: [a, b] }));
  await service.syncRecentEvents();
  assert.equal((await repo.queryEventRepositoryById(b.id))?.primaryCoordinate, null);
  const day = shiftDate(today, -5);
  const query = { ...filters, from: day, to: day, category: "snow" };
  const page = await repo.queryEventRepositoryPage(query, 1);
  assert.equal(page.results.length, 1);
  assert.deepEqual(page.results[0].primaryCoordinate, [-109, 46]);
  assert.equal(page.results[0].latestDate?.slice(0, 10), day);
  assert.deepEqual(await repo.queryEventRepositoryTimeline(query, "day"), [{ bucket: day, count: 1 }]);
  assert.equal((await repo.queryEventRepositoryPage(filters, 1)).summary?.withoutCoordinates, 1);
  assert.equal(
    (await repo.queryEventRepositoryById(a.id))?.geometries[0].date?.slice(0, 10),
    shiftDate(today, -1),
  );
  assert.deepEqual(
    (await repo.queryEventRepositoryTimeline({ ...filters, category: "snow" }, "week")).every(
      ({ count }) => count === 1,
    ),
    true,
  );
  await db.eventGeometry.deleteMany({ where: { eventId: a.id, observedAt: new Date(day + "T23:30Z") } });
  assert.equal((await repo.queryEventRepositoryPage(query, 1)).count, 0);
});

test("a capped overlapping window stores all IDs, page 1001 is searchable and sortable", async () => {
  const records = Array.from({ length: 1001 }, (_, i) => fixture(i + 1));
  upstream(({ searchParams: q }) => ({
    events: records
      .filter((e) => {
        const day = e.geometry![0].date!.slice(0, 10);
        return day >= q.get("start")! && day <= q.get("end")!;
      })
      .slice(0, Number(q.get("limit"))),
  }));
  const result = await service.syncRecentEvents();
  assert.equal(result.status, "success");
  assert.ok(result.runs.find((run) => run.step === "open")!.upstreamRequestCount > 1);
  assert.equal(await db.event.count(), 1001);
  const page = await repo.queryEventRepositoryPage(filters, 1, 1000);
  assert.equal(page.nextPage, 2);
  const { GET } = await import("../src/app/api/events/points/route");
  const request = (offset: number) => new Request("http://localhost/api/events/points?offset=" + offset);
  assert.equal((await GET(request(-1))).status, 400);
  const batch = await (await GET(request(250))).json();
  assert.equal(batch.results.length, 751);
  assert.equal(batch.nextOffset, null);
  assert.deepEqual(batch.results.slice(0, 750), page.results.slice(250));
  assert.equal(batch.results.at(-1).id, "EONET_1001");
  assert.equal((await (await GET(request(0))).json()).results.length, 1001);
  const last = await repo.queryEventRepositoryPage(filters, 2, 1000);
  assert.equal(last.results.length, 1);
  assert.equal(last.results[0].id, "EONET_1001");
  assert.equal((await repo.queryEventRepositoryPage({ ...filters, search: "Needle" }, 1)).count, 1);
  assert.equal(
    (await repo.queryEventRepositoryPage({ ...filters, sort: "oldest" }, 1)).results[0].id,
    "EONET_1001",
  );
  assert.equal(new Set([...page.results, ...last.results].map((e) => e.id)).size, 1001);
});

test("failures never advance freshness or expose internal errors", async () => {
  const { GET } = await import("../src/app/api/cron/eonet-sync/route");
  const { GET: status } = await import("../src/app/api/sync/status/route");
  process.env.CRON_SECRET = "local-test-only";
  const request = new Request("http://localhost/", {
    headers: { authorization: "Bearer local-test-only" },
  });
  global.fetch = async () => Response.json({});
  assert.equal((await GET(request)).status, 502);
  assert.equal(await db.syncRun.count({ where: { step: "categories", status: "failed" } }), 1);
  upstream(() => new Response(null, { status: 503 }));
  assert.equal((await GET(request)).status, 502);
  assert.equal(
    await db.syncRun.count({
      where: { step: { in: ["open", "all"] }, status: "failed", upstreamRequestCount: 1 },
    }),
    2,
  );
  const response = await (await status()).json();
  assert.deepEqual(response, {
    status: "failed",
    lastSuccessfulSyncAt: null,
    isStale: true,
    errorCode: "SYNC_INCOMPLETE",
  });
  upstream(() => ({ events: [] }));
  await service.syncBackfill({ startDate: today });
  assert.equal((await batches.getEventSyncStatus()).lastSuccessfulSyncAt, null);
  upstream((u) => (u.searchParams.get("status") === "open" ? {} : { events: [fixture(1)] }));
  assert.equal((await service.syncRecentEvents()).status, "partial");
  assert.equal((await batches.getEventSyncStatus()).lastSuccessfulSyncAt, null);
});

test("invalid records are counted separately and valid records survive a partial run", async () => {
  upstream(() => ({ events: [fixture(1), { id: "bad" }] }));
  const result = await service.syncRecentEvents();
  assert.equal(result.status, "partial");
  assert.equal(result.runs[1].eventsRejected, 1);
  assert.equal(result.runs[1].eventsUpserted, 1);
  assert.equal(await db.event.count(), 1);
  assert.equal((await batches.getEventSyncStatus()).lastSuccessfulSyncAt, null);
});

test("only one worker can start and expired leases can be recovered", async () => {
  const results = await Promise.allSettled([
    batches.startBatch("incremental"),
    batches.startBatch("backfill"),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.ok(results.some((r) => r.status === "rejected" && r.reason instanceof batches.SyncBusyError));
  const old = await db.syncBatch.findFirstOrThrow();
  await db.syncBatch.update({ where: { id: old.id }, data: { expiresAt: new Date(0) } });
  await batches.startBatch("incremental");
  assert.equal((await db.syncBatch.findUniqueOrThrow({ where: { id: old.id } })).status, "failed");
  await assert.rejects(batches.withLease(old.id, async () => true));
});

test("reconciliation checks old open events by ID instead of guessing their status", async () => {
  const old = fixture(3);
  old.geometry![0].date = "2019-02-05T12:00:00Z";
  upstream(() => ({ events: [old] }));
  await service.syncBackfill({ startDate: "2019-02-05", endDate: "2019-02-05" });
  upstream((url) => (url.pathname.endsWith(old.id) ? { ...old, closed: today } : { events: [] }));
  assert.equal((await service.syncRecentEvents()).status, "success");
  assert.equal((await repo.queryEventRepositoryById(old.id))?.status, "closed");
});

test("a failed sub-window retains committed counts and the previous successful timestamp", async () => {
  upstream(() => ({ events: [] }));
  await service.syncRecentEvents();
  const before = await batches.getEventSyncStatus();
  assert.ok(before.lastSuccessfulSyncAt);
  let first = true;
  upstream(() => {
    if (!first) return new Response(null, { status: 503 });
    first = false;
    return { events: Array.from({ length: 1000 }, (_, i) => fixture(1 + (i % 30))) };
  });
  const result = await service.syncRecentEvents();
  assert.equal(result.status, "partial");
  assert.equal(result.runs[1].eventsUpserted, 30);
  assert.equal(result.runs[1].upstreamRequestCount, 2);
  assert.equal(await db.event.count(), 30);
  const status = await batches.getEventSyncStatus();
  assert.equal(status.lastSuccessfulSyncAt, before.lastSuccessfulSyncAt);
  assert.equal(status.errorCode, "SYNC_INCOMPLETE");
  await db.syncBatch.updateMany({ where: { status: "success" }, data: { finishedAt: new Date(0) } });
  assert.equal((await batches.getEventSyncStatus()).isStale, true);
});

test("an unavailable old ID does not prevent reconciliation of other events", async () => {
  upstream(() => ({ events: [fixture(1), fixture(2)] }));
  await service.syncBackfill({ startDate: today });
  upstream(({ pathname }) => {
    if (pathname.endsWith("0001")) return new Response(null, { status: 404 });
    if (pathname.endsWith("0002")) return { ...fixture(2), closed: today };
    return { events: [] };
  });
  assert.equal((await service.syncRecentEvents()).status, "partial");
  assert.equal((await repo.queryEventRepositoryById("EONET_0001"))?.status, "active");
  assert.equal((await repo.queryEventRepositoryById("EONET_0002"))?.status, "closed");
});

test("equal titles and dates use the same stable ID order on each page and on the map", async () => {
  const rows = [5, 3, 4].map((index) => ({ ...fixture(index), title: "Shared title" }));
  upstream(() => ({ events: rows }));
  await service.syncRecentEvents();
  for (const sort of ["title", "oldest", "newest", "category"] as const) {
    const query = { ...filters, sort };
    const first = await repo.queryEventRepositoryPage(query, 1, 2);
    const last = await repo.queryEventRepositoryPage(query, 2, 2);
    assert.deepEqual(
      [...first.results, ...last.results].map((e) => e.id),
      ["EONET_0003", "EONET_0004", "EONET_0005"],
    );
    assert.deepEqual((await repo.queryMapPoints(query, 2)).results, last.results);
  }
});
