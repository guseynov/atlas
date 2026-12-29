import { dateOnly, shiftDate } from "../src/lib/calendar";
import type { EonetEventRaw } from "../src/lib/eonet/types";

export const categories = [
  { id: "wildfires", title: "Wildfires" },
  { id: "snow", title: "Snow" },
];

export function fixture(index: number, observations = 1): EonetEventRaw {
  const id = `EONET_${String(index).padStart(4, "0")}`;
  const last = shiftDate(dateOnly(), index === 1001 ? -60 : index <= 2 ? -index : -4);
  return {
    id,
    title: index === 1001 ? "Needle wildfire" : `Wildfire ${id}`,
    categories: index === 1 ? categories : [categories[0]],
    sources: [{ id: "FIRMS", url: `https://example.org/${id}` }],
    geometry: Array.from({ length: observations }, (_, offset) => ({
      date: shiftDate(last, -offset) + "T23:30:00.000Z",
      type: "Point",
      coordinates: [-110 + (index % 30), 50 - offset],
    })),
  };
}

// Require an explicit disposable database. Never derive a test target from
// the application URL. Also check the connected server before any writes.
export async function testDatabase(name: "atlas_test" | "atlas_e2e" | "atlas_legacy") {
  const target = process.env.ATLAS_TEST_DATABASE_URL;
  if (!target) throw new Error("ATLAS_TEST_DATABASE_URL is required.");
  const url = new URL(target);
  if (
    url.pathname !== "/" + name ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    (url.searchParams.has("host") && !url.searchParams.get("host")?.startsWith("/"))
  ) {
    throw new Error(`Use a disposable local ${name} database.`);
  }
  if (process.env.VERCEL_ENV) throw new Error("Run database tests outside Vercel.");
  process.env.DATABASE_URL = target;
  const { prisma } = await import("../src/lib/db");
  const [db] = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (db.name !== name) throw new Error("Unexpected database.");
  return prisma;
}
