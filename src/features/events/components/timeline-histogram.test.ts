import { expect, it } from "vitest";
import { binSize, timelineBins } from "./timeline-histogram";

it("keeps skipped UTC days, including leap day, in the chart", () => {
  const bins = timelineBins({ from: "2024-02-28", to: "2024-03-01" }, "day", [
    { bucket: "2024-03-01", count: 4 },
  ]);
  expect(bins.map((row) => row.count)).toEqual([0, 0, 4]);
  expect(bins[1].start).toBe("2024-02-29");
});
it("clips partial ISO weeks and matches their Monday bucket", () => {
  const bins = timelineBins({ from: "2026-12-27", to: "2026-12-29" }, "week", [
    { bucket: "2026-12-21", count: 8 },
  ]);
  expect(bins).toEqual([
    { start: "2026-12-27", end: "2026-12-27", days: 1, count: 8 },
    { start: "2026-12-28", end: "2026-12-29", days: 2, count: 0 },
  ]);
});
it("partitions calendar months at the year boundary and limits chart density", () => {
  const bins = timelineBins({ from: "2025-12-30", to: "2026-02-01" }, "month", [
    { bucket: "2026-01", count: 5 },
  ]);
  expect(bins.map((row) => [row.days, row.count])).toEqual([
    [2, 0],
    [31, 5],
    [1, 0],
  ]);
  expect([29, 357, 1461].map(binSize)).toEqual(["day", "week", "month"]);
});
