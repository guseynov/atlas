import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV === "development");

async function main() {
  const { syncBackfill, syncRecentEvents } = await import("../src/lib/eonet/sync-service");
  const { prisma } = await import("../src/lib/db");
  try {
    const result = await (process.argv.includes("--backfill") ? syncBackfill() : syncRecentEvents());
    console.log(JSON.stringify(result, null, 2));
    if (result.status !== "success") process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
