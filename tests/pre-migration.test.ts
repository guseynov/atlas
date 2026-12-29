import assert from "node:assert/strict";
import { test } from "node:test";
import { eventListPageSchema } from "../src/lib/api/event-schemas";
import { createDefaultEventFilters } from "../src/lib/api/event-query-builder";
import { fixture, testDatabase } from "./fixtures";

test("the first page and details work on the original mirror before migrations", async () => {
  const db = await testDatabase("atlas_legacy");
  try {
    const { queryEventRepositoryById, queryEventRepositoryPage } = await import("../src/lib/eonet/repository");
    const { GET: status } = await import("../src/app/api/sync/status/route");
    const row = fixture(1);
    const report = row.sources![0].url;
    row.sources!.push({ id: "FIRMS", url: "javascript:invalid" });
    await db.event.deleteMany();
    await db.$executeRaw`
      INSERT INTO "Event" (id, title, status, "searchText", raw, "updatedAt")
      VALUES (${row.id}, ${row.title}, 'active', 'wildfire', ${JSON.stringify(row)}::jsonb, NOW())
    `;
    await db.eventGeometry.create({
      data: { eventId: row.id, observedAt: new Date(row.geometry![0].date!), coordinateHash: "point", raw: {} },
    });
    const page = eventListPageSchema.parse(await queryEventRepositoryPage(createDefaultEventFilters(), 1));
    assert.equal(page.results[0].id, row.id);
    assert.equal(page.summary?.sync.status, "unavailable");
    assert.equal(page.summary?.sync.isStale, true);
    assert.equal(page.summary?.sync.lastSuccessfulSyncAt, null);
    assert.equal((await status()).status, 503);

    const detail = await queryEventRepositoryById(row.id);
    assert.deepEqual(detail?.sources.map((source) => source.url), [report]);
    assert.equal(detail && "raw" in detail, false);
  } finally {
    await db.$disconnect();
  }
});
