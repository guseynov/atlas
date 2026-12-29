import { prisma } from "@/lib/db";

// A deployment can start serving requests before the mirror migration runs.
// Only cache success so the running app picks up an upgrade without a restart.
let upgraded = false;

export async function hasMirrorMigration() {
  if (upgraded) return true;
  const [schema] = await prisma.$queryRaw<Array<{ ready: boolean }>>`
    SELECT to_regclass('"SyncBatch"') IS NOT NULL AND EXISTS (
      SELECT 1 FROM pg_attribute
      WHERE attrelid = to_regclass('"EventSource"') AND attname = 'urls' AND NOT attisdropped
    ) AS ready
  `;
  upgraded = schema.ready;
  return upgraded;
}
