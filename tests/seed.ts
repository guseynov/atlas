import { fixture, testDatabase } from "./fixtures";
import { eventCategoryOptions } from "../src/lib/api/event-query-builder";
import { normalizeEonetEvent } from "../src/lib/eonet/normalize-event";

async function seed() {
  const db = await testDatabase("atlas_e2e");
  const { changedEvents, writeChanges } = await import("../src/lib/eonet/mirror-writer");
  try {
    const rows = Array.from({ length: 1001 }, (_, i) =>
      normalizeEonetEvent(fixture(i + 1, i === 0 ? 14 : 1)),
    );
    await db.event.deleteMany();
    await db.category.deleteMany();
    await db.category.createMany({
      data: eventCategoryOptions
        .filter(({ value }) => value !== "all")
        .map(({ value: id, label: title }) => ({ id, title })),
    });
    const changes = await changedEvents(rows);
    for (let index = 0; index < changes.length; index += 25) {
      await db.$transaction((tx) => writeChanges(tx, changes.slice(index, index + 25)));
    }
  } finally {
    await db.$disconnect();
  }
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
