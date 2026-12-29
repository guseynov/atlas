ALTER TYPE "SyncRunStatus" ADD VALUE 'partial';
ALTER TABLE "Event" ADD COLUMN "importFingerprint" TEXT;
ALTER TABLE "Event" ADD COLUMN "lastCheckedAt" TIMESTAMP(3);

-- Preserve the old column for rolling deployments. Never copy the provider's
-- first URL to other events. Events without usable raw links keep an empty list.
ALTER TABLE "EventSource" ADD COLUMN "urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
WITH links AS (
  SELECT e.id, item->>'id' AS provider,
         array_agg(btrim(item->>'url') ORDER BY pos) AS urls
  FROM "Event" e
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(e.raw->'sources') = 'array'
         THEN e.raw->'sources' ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS source(item, pos)
  WHERE btrim(item->>'url') ~* '^https?://[^[:space:]]+'
  GROUP BY e.id, item->>'id'
)
UPDATE "EventSource" es SET urls = links.urls
FROM links WHERE es."eventId" = links.id AND es."sourceId" = links.provider;

CREATE TABLE "SyncBatch" (
  "id" TEXT PRIMARY KEY,
  "type" "SyncRunType" NOT NULL,
  "status" "SyncRunStatus" NOT NULL DEFAULT 'running',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "activeKey" TEXT,
  "expiresAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "SyncBatch_activeKey_key" ON "SyncBatch"("activeKey");
CREATE INDEX "SyncBatch_type_status_finishedAt_idx" ON "SyncBatch"("type","status","finishedAt");
ALTER TABLE "SyncRun" ADD COLUMN "batchId" TEXT,
                      ADD COLUMN "step" TEXT,
                      ADD COLUMN "eventsRejected" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "SyncRun_batchId_idx" ON "SyncRun"("batchId");
ALTER TABLE "SyncRun" ADD CONSTRAINT "SyncRun_batchId_fkey"
  FOREIGN KEY ("batchId") REFERENCES "SyncBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
