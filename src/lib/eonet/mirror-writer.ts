import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { NormalizedEonetEvent } from "./types";

function fingerprint(event: NormalizedEonetEvent) {
  // Increment when changing derived fields so unchanged records are rebuilt.
  return createHash("sha256")
    .update("v2:" + JSON.stringify(event.raw))
    .digest("hex");
}

export async function changedEvents(events: NormalizedEonetEvent[]) {
  if (!events.length) return [];
  const existing = await prisma.event.findMany({
    where: { id: { in: events.map((event) => event.id) } },
    select: { id: true, importFingerprint: true },
  });
  const hashes = new Map(existing.map((row) => [row.id, row.importFingerprint]));
  return events.flatMap((event) => {
    const importFingerprint = fingerprint(event);
    return hashes.get(event.id) === importFingerprint
      ? []
      : [{ event, importFingerprint, existing: hashes.has(event.id) }];
  });
}

// The sync lease serializes writers. Keep existing event identities, and
// replace their dependent rows in the same transaction as the event changes.
export async function writeChanges(
  tx: Prisma.TransactionClient,
  changes: Awaited<ReturnType<typeof changedEvents>>,
) {
  const newEvents: Prisma.EventCreateManyInput[] = [];
  const updated: string[] = [];
  const categories = new Map<string, Prisma.CategoryCreateManyInput>();
  const sources = new Map<string, Prisma.SourceCreateManyInput>();
  const categoryLinks: Prisma.EventCategoryCreateManyInput[] = [];
  const sourceLinks: Prisma.EventSourceCreateManyInput[] = [];
  const observations: Prisma.EventGeometryCreateManyInput[] = [];

  for (const { event, existing, importFingerprint } of changes) {
    const { id, categories: tags, sources: providers, geometries, ...fields } = event;
    const data = { ...fields, importFingerprint, lastCheckedAt: new Date() };
    if (existing) {
      updated.push(id);
      await tx.event.update({ where: { id }, data, select: { id: true } });
    } else {
      newEvents.push({ id, ...data });
    }

    for (const category of tags) {
      categories.set(category.id, category);
      categoryLinks.push({ eventId: id, categoryId: category.id });
    }
    const links = new Map<string, string[]>();
    for (const { id: sourceId, title, sourceUrl } of providers) {
      sources.set(sourceId, { id: sourceId, title });
      const urls = links.get(sourceId) ?? [];
      if (sourceUrl) urls.push(sourceUrl);
      links.set(sourceId, urls);
    }
    for (const [sourceId, urls] of links) sourceLinks.push({ eventId: id, sourceId, urls });
    for (const geometry of geometries) observations.push({ eventId: id, ...geometry });
  }

  if (updated.length) {
    const where = { eventId: { in: updated } };
    await tx.eventCategory.deleteMany({ where });
    await tx.eventSource.deleteMany({ where });
    await tx.eventGeometry.deleteMany({ where });
  }
  if (newEvents.length) await tx.event.createMany({ data: newEvents });
  if (categories.size) {
    await tx.category.createMany({ data: [...categories.values()], skipDuplicates: true });
    await tx.eventCategory.createMany({ data: categoryLinks, skipDuplicates: true });
  }
  if (sources.size) {
    await tx.source.createMany({ data: [...sources.values()], skipDuplicates: true });
    await tx.eventSource.createMany({ data: sourceLinks });
  }
  if (observations.length) await tx.eventGeometry.createMany({ data: observations });
}
