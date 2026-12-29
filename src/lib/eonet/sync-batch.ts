import type { Prisma, SyncRunType, SyncRunStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hasMirrorMigration } from "./mirror-schema";

const activeKey = "eonet";
const leaseEnd = () => new Date(Date.now() + 5 * 60_000);

export class SyncBusyError extends Error {}

export async function startBatch(type: SyncRunType) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const expired = await tx.syncBatch.updateManyAndReturn({
      where: { activeKey, expiresAt: { lte: now } },
      data: { status: "failed", activeKey: null, finishedAt: now },
      select: { id: true },
    });
    for (const { id } of expired) {
      await tx.syncRun.updateMany({
        where: { batchId: id, status: "running" },
        data: { status: "failed", finishedAt: now, error: "Lease expired" },
      });
    }
    const [batch] = await tx.syncBatch.createManyAndReturn({
      data: [{ type, activeKey, expiresAt: leaseEnd() }],
      skipDuplicates: true,
    });
    if (!batch) throw new SyncBusyError("Sync already running.");
    return batch;
  });
}

// Lock the lease row in the same transaction as the writes. A worker that
// outlived its lease cannot overwrite a newer batch.
export async function withLease<T>(id: string, write: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      const renewed = await tx.syncBatch.updateMany({
        where: { id, activeKey, expiresAt: { gt: new Date() } },
        data: { expiresAt: leaseEnd() },
      });
      if (!renewed.count) throw new Error("Sync lease expired.");
      return write(tx);
    },
    { timeout: 30_000 },
  );
}

export async function getEventSyncStatus() {
  if (!(await hasMirrorMigration())) {
    return {
      status: "unavailable" as const,
      lastSuccessfulSyncAt: null,
      isStale: true,
      errorCode: "STATUS_UNAVAILABLE",
    };
  }

  const [success, latest] = await Promise.all([
    prisma.syncBatch.findFirst({
      where: { type: "incremental", status: "success" },
      orderBy: { finishedAt: "desc" },
      select: { finishedAt: true },
    }),
    prisma.syncBatch.findFirst({
      where: { type: "incremental" },
      orderBy: { startedAt: "desc" },
      select: { status: true, expiresAt: true },
    }),
  ]);

  const finished = success?.finishedAt;
  const expired = latest?.status === "running" && latest.expiresAt && latest.expiresAt <= new Date();
  const status: SyncRunStatus | "never" = expired ? "failed" : (latest?.status ?? "never");
  return {
    status,
    lastSuccessfulSyncAt: finished?.toISOString() ?? null,
    // Daily cron with a two-hour allowance for scheduling and ingestion.
    isStale: !finished || Date.now() - finished.getTime() > 26 * 3_600_000,
    errorCode: status === "failed" || status === "partial" ? "SYNC_INCOMPLETE" : null,
  };
}
