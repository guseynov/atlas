import type { SyncRunStatus } from "@prisma/client";
import { dateOnly, isCalendarDate, shiftDate } from "@/lib/calendar";
import { prisma } from "@/lib/db";
import { changedEvents, writeChanges } from "./mirror-writer";
import { normalizeEonetEvent } from "./normalize-event";
import { startBatch, withLease } from "./sync-batch";
import { createEonetClient, type WindowQuery } from "./upstream-client";
import { upstreamEvent } from "./validation";
import { collectWindow } from "./windows";

function countDays(value: number) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 36_600) {
    throw new Error("Invalid sync window length.");
  }
  return value;
}

export function syncRecentEvents(options?: { recentDays?: number; openDays?: number }) {
  const end = dateOnly();
  const recent = countDays(options?.recentDays ?? Number(process.env.EONET_SYNC_RECENT_DAYS ?? 30));
  const open = countDays(options?.openDays ?? 365);
  return syncWindows(
    [
      { status: "all", start: shiftDate(end, 1 - recent), end },
      { status: "open", start: shiftDate(end, 1 - open), end },
    ],
    "incremental",
  );
}

export function syncBackfill(options?: { startDate?: string; endDate?: string; windowDays?: number }) {
  const first = options?.startDate ?? process.env.EONET_BACKFILL_START ?? "2018-01-01";
  const last = options?.endDate ?? dateOnly();
  const size = countDays(options?.windowDays ?? 31);
  if (!isCalendarDate(first) || !isCalendarDate(last) || first > last || last > dateOnly()) {
    throw new Error("Invalid backfill dates.");
  }

  const windows: WindowQuery[] = [];
  for (let start = first; start <= last; start = shiftDate(start, size)) {
    const end = shiftDate(start, size - 1);
    windows.push({ status: "all", start, end: end > last ? last : end });
  }
  return syncWindows(windows, "backfill");
}

function counters() {
  return { upstreamRequestCount: 0, eventsFetched: 0, eventsUpserted: 0, eventsRejected: 0 };
}

async function syncWindows(windows: WindowQuery[], type: "incremental" | "backfill") {
  let counts = counters();
  const client = createEonetClient(() => {
    counts.upstreamRequestCount++;
  });
  const { id: batchId } = await startBatch(type);
  const seen = new Set<string>();
  const categories: string[] = [];
  const runs: Array<ReturnType<typeof counters> & { id: string; step: string; status: SyncRunStatus }> =
    [];
  let status: SyncRunStatus = "failed";
  let rejection: string | null = null;

  async function step(name: string, work: () => Promise<void>, window?: WindowQuery) {
    counts = counters();
    rejection = null;
    const run = await withLease(batchId, (tx) =>
      tx.syncRun.create({
        data: {
          batchId,
          type,
          step: name,
          startedAt: new Date(),
          status: "running",
          windowStart: window ? new Date(window.start) : null,
          windowEnd: window ? new Date(window.end + "T23:59:59.999Z") : null,
        },
      }),
    );
    let error: string | null = null;
    try {
      await work();
      error = rejection;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "Unknown sync error";
    }
    const result = error ? (counts.eventsUpserted ? "partial" : "failed") : "success";
    await withLease(batchId, (tx) =>
      tx.syncRun.update({
        where: { id: run.id },
        data: { ...counts, status: result, error, finishedAt: new Date() },
      }),
    );
    runs.push({ id: run.id, status: result, step: name, ...counts });
    return result === "success";
  }

  let lastHeartbeat = Date.now();
  async function ingest(rows: unknown[]) {
    // Duplicate or unchanged windows can run for a long time without writes.
    if (Date.now() - lastHeartbeat >= 60_000) {
      await withLease(batchId, async () => {});
      lastHeartbeat = Date.now();
    }
    counts.eventsFetched += rows.length;
    const records = [];
    for (const row of rows) {
      const parsed = upstreamEvent.safeParse(row);
      if (!parsed.success) {
        counts.eventsRejected++;
        const id = typeof row === "object" && row && "id" in row ? String(row.id) : "unknown";
        const issue = parsed.error.issues[0];
        rejection = `Rejected ${id}: ${issue.path.join(".")} ${issue.code}`;
        console.warn(rejection);
        continue;
      }
      if (seen.has(parsed.data.id)) continue;
      seen.add(parsed.data.id);
      records.push(normalizeEonetEvent(parsed.data));
    }
    const changed = await changedEvents(records);
    // Commit a bounded group at a time. Only count committed writes.
    for (let index = 0; index < changed.length; index += 25) {
      const chunk = changed.slice(index, index + 25);
      await withLease(batchId, (tx) => writeChanges(tx, chunk));
      counts.eventsUpserted += chunk.length;
    }
  }

  try {
    const ready = await step("categories", async () => {
      const list = await client.categories();
      await withLease(batchId, async (tx) => {
        for (const category of list) {
          const data = { ...category, raw: category };
          await tx.category.upsert({ where: { id: category.id }, create: data, update: data });
          categories.push(category.id);
        }
      });
    });

    if (ready) {
      for (const window of windows) {
        await step(
          window.status,
          () => collectWindow(window, categories, client.events, ingest),
          window,
        );
      }

      // An old open event can close without another observation. Rotate through
      // absent IDs with a bounded request budget, never infer closure from absence.
      if (type === "incremental" && runs.every((run) => run.status === "success")) {
        await step("reconcile", async () => {
          const pending = await prisma.event.findMany({
            where: { status: "active", id: { notIn: [...seen] } },
            select: { id: true },
            orderBy: [{ lastCheckedAt: { sort: "asc", nulls: "first" } }, { id: "asc" }],
            take: 20,
          });
          for (const { id } of pending) {
            try {
              const row = await client.event(id);
              if (!row || typeof row !== "object" || !("id" in row) || row.id !== id) {
                throw new Error(`Unexpected response for ${id}`);
              }
              await ingest([row]);
            } catch (cause) {
              // Rotate even on failure so a removed ID cannot starve later IDs.
              rejection = `Check failed for ${id}: ${cause instanceof Error ? cause.message : "unknown"}`;
            }
            await withLease(batchId, (tx) =>
              tx.event.update({
                where: { id },
                data: { lastCheckedAt: new Date() },
              }),
            );
          }
        });
      }
    }

    status = runs.every((run) => run.status === "success")
      ? "success"
      : runs.some((run) => run.step !== "categories" && run.status !== "failed")
        ? "partial"
        : "failed";
    return { id: batchId, status, runs };
  } finally {
    await prisma.syncBatch.update({
      where: { id: batchId, activeKey: "eonet" },
      data: { status, activeKey: null, expiresAt: null, finishedAt: new Date() },
    });
  }
}
