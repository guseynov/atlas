import { expect, test, type Page } from "@playwright/test";
import { dateOnly, shiftDate } from "../src/lib/calendar";
import { formatEventDateTime } from "../src/lib/formatters";

const detail = (page: Page, id: string) =>
  page.getByRole("link", { name: `View details for Wildfire EONET_${id}`, exact: true });

async function showResults(page: Page) {
  await page.getByRole("button", { name: /^Show [\d,]+ events?$/ }).click();
}

async function category(page: Page, name: string) {
  await page.getByRole("button", { name: /^Category:/ }).click();
  await page.getByRole("button", { name, exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  // Isolate third-party tiles. MapLibre, the point layers and API are real.
  await page.route("https://demotiles.maplibre.org/**", (route) =>
    route.request().url().endsWith("tiles.json")
      ? route.fulfill({
          json: { tilejson: "3.0.0", tiles: ["https://demotiles.maplibre.org/{z}/{x}/{y}.pbf"] },
        })
      : route.fulfill({ status: 204 }),
  );
  await page.route("https://server.arcgisonline.com/**", (route) => route.fulfill({ status: 204 }));
});

test("loads all map points, searches and sorts past the first thousand", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('[data-testid="events-map"][data-ready="true"]')).toBeVisible();
  await expect(page.getByRole("complementary")).toHaveCount(0);
  const input = page.getByRole("textbox", { name: "Event search" });
  await expect(input).toBeEnabled();
  await category(page, "Wildfires");
  await showResults(page);
  await expect(page.getByRole("complementary").getByText("1,001", { exact: true })).toBeVisible();
  await expect(page.getByText("Updating events")).toBeHidden();
  await input.fill("Nee");
  await expect(page).toHaveURL(/search=Nee/);
  await expect(input).toBeFocused();
  await page.keyboard.type("dle");
  await expect(page).toHaveURL(/search=Needle/);
  await expect(page.getByRole("button", { name: "Select Needle wildfire" })).toBeVisible();
  await input.clear();
  await expect(page).not.toHaveURL(/search=/);
  await page.getByRole("combobox", { name: "Sort events" }).click();
  await page.getByRole("option", { name: "Oldest first" }).click();
  await expect(
    page
      .getByRole("listitem")
      .filter({ has: page.getByRole("button", { name: /^Select / }) })
      .first(),
  ).toContainText("Needle wildfire");
  await page.getByRole("button", { name: "Expand timeline" }).click();
  const start = page.getByRole("slider", { name: "Timeline start" });
  await start.press("ArrowRight");
  await expect(start).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(start).toHaveAttribute("aria-valuetext", shiftDate(dateOnly(), -87));
  await category(page, "Snow");
  await expect(detail(page, "0001")).toBeVisible();
});

test("opens the specific source record and latest 12 observations in UTC", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("/?category=wildfires");
  await showResults(page);
  await detail(page, "0001").click();
  await expect(page).toHaveURL(/\/events\/EONET_0001$/);
  await expect(page.getByRole("heading", { name: "Record profile" })).toBeVisible();
  await expect(page.getByRole("link", { name: "FIRMS" })).toHaveAttribute(
    "href",
    "https://example.org/EONET_0001",
  );
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(12);
  await expect(rows.first()).toContainText(
    formatEventDateTime(shiftDate(dateOnly(), -1) + "T23:30:00Z"),
  );
  await expect(rows.last()).toContainText(
    formatEventDateTime(shiftDate(dateOnly(), -12) + "T23:30:00Z"),
  );
  expect(errors).toEqual([]);
});

test("persists Saved and opens a two-event comparison on narrow screens", async ({ page }) => {
  await page.goto("/?category=wildfires");
  await showResults(page);
  await detail(page, "0001").click();
  await page.getByRole("button", { name: "Save event" }).click();
  await page.getByRole("button", { name: "Add to compare" }).click();
  await page.getByRole("link", { name: "Saved 1" }).click();
  await expect(page.getByRole("article")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("article")).toContainText("EONET_0001");
  await page.getByRole("link", { name: "Explore", exact: true }).click();
  await category(page, "Wildfires");
  await showResults(page);
  await detail(page, "0002").click();
  await page.getByRole("button", { name: "Add to compare" }).click();
  await page.getByRole("link", { name: "Compare 2" }).click();
  await expect(page).toHaveURL(/\/compare\?left=EONET_0002&right=EONET_0001/);
  await expect(page.getByRole("heading", { name: "Event comparison" })).toBeVisible();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByText("Observations")).toBeVisible();
    expect(
      await page
        .locator("dd, dt, h2")
        .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth)),
    ).toBe(true);
  }
});

test("mobile list keeps the last row above navigation", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/?category=wildfires");
  await page.getByRole("button", { name: /^Category:/ }).click();
  const rail = page.getByRole("group", { name: "Event categories" });
  await expect(rail.getByRole("button")).toHaveCount(14);
  await expect(rail.getByRole("button", { name: "Wildfires" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await showResults(page);
  await page.getByRole("button", { name: "Expand panel" }).click();
  await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
  await expect(page.getByRole("complementary").getByText("1,001", { exact: true })).toBeVisible();
  const scroll = page.getByRole("list", { name: "Scrollable event list" });
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const last = page.getByRole("button", { name: "Select Needle wildfire" });
  await expect(last).toBeVisible();
  const row = (await last.boundingBox())!;
  const sheet = (await page.locator(".explore-sheet").boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(sheet.y + sheet.height);
  await expect(page.getByRole("button", { name: "Reduce panel" })).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Reduce panel" }).click();
  await page.getByRole("button", { name: "Close list" }).click();
  await expect(page.getByRole("button", { name: "Expand timeline" })).toBeVisible();
});

test("blocked storage and unavailable WebGL leave the list usable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, kind: string, ...options: unknown[]) {
        return kind.startsWith("webgl") ? null : Reflect.apply(getContext, this, [kind, ...options]);
      },
    });
  });
  await page.goto("/?category=wildfires");
  await expect(page.getByText("Map unavailable")).toBeVisible();
  await expect(page.getByText(/Browser storage unavailable/)).toBeVisible();
  await showResults(page);
  await detail(page, "0001").click();
  await page.getByRole("button", { name: "Save event" }).click();
  await page.getByRole("link", { name: "Saved 1" }).click();
  await expect(page.getByRole("article")).toContainText("EONET_0001");
});

test("map selection, area reset and filters work without external tiles", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("https://server.arcgisonline.com/**", (route) => route.fulfill({ status: 503 }));
  await page.goto("/?category=wildfires");
  await expect(page.locator('[data-testid="events-map"][data-ready="true"]')).toBeVisible();
  await expect(page.getByText(/Some map tiles are unavailable/)).toBeVisible();
  await showResults(page);
  await page.getByRole("button", { name: "Select Wildfire EONET_0001" }).click();
  await expect(page.getByRole("heading", { name: "Wildfire EONET_0001" })).toBeVisible();
  await page.getByRole("button", { name: "Close event" }).click();
  await page.getByRole("button", { name: "Search in this area" }).click();
  await page.getByRole("button", { name: "Clear map area" }).click();
  await expect(page.getByText("Clear map area")).toBeHidden();
  await page.getByRole("button", { name: "Layers" }).click();
  await page.getByRole("button", { name: /^atlas$/i }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("link", { name: "Powered by Esri" })).toBeHidden();
  await category(page, "Snow");
  await expect(detail(page, "0001")).toBeVisible();
  await expect(detail(page, "0002")).toBeHidden();
});

test("HTTP routes reject public writes and invalid pagination", async ({ request }) => {
  expect((await request.get("/api/cron/eonet-sync?secret=ignored")).status()).toBe(401);
  expect((await request.post("/api/cron/eonet-sync")).status()).toBe(405);
  expect((await request.post("/api/events/sync")).status()).toBe(405);
  expect((await request.get("/api/events?limit=1001")).status()).toBe(400);
  expect((await request.get("/api/events/points?offset=-1")).status()).toBe(400);
  expect((await request.get("/api/events/timeline?from=2026-02-31")).status()).toBe(400);
  const page = await (await request.get("/api/events?category=wildfires")).json();
  expect(page.count).toBe(1001);
  expect(page.results).toHaveLength(250);
  expect(page).not.toHaveProperty("items");
  expect(page.results[0]).not.toHaveProperty("geometries");
});

test("opens a record in place, saves, compares and restores the list", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("/?category=wildfires&from=" + shiftDate(dateOnly(), -6));
  await expect(page.getByRole("slider")).toHaveCount(0);
  await showResults(page);
  await page.getByRole("button", { name: "Select Wildfire EONET_0001" }).click();
  const panel = page.getByRole("complementary", { name: "Event preview" });
  await expect(panel.getByRole("heading", { name: "Observation history 6" })).toBeVisible();
  await expect(panel.getByRole("link", { name: "FIRMS" })).toHaveAttribute(
    "href",
    "https://example.org/EONET_0001",
  );
  await panel.getByRole("button", { name: "Save" }).click();
  await panel.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByRole("link", { name: "Saved 1" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Compare 1" })).toBeVisible();
  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Exit full screen" }).click();
  await panel.getByRole("button", { name: /events$/ }).click();
  await expect(page.getByRole("button", { name: "Select Wildfire EONET_0001" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page).toHaveURL(/category=wildfires/);
  expect(errors).toEqual([]);
});

test("plays daily observations without losing the selected dates", async ({ page }) => {
  await page.goto("/?category=wildfires");
  await page.getByRole("button", { name: "7D" }).click();
  const start = shiftDate(dateOnly(), -6);
  await expect(page).toHaveURL(new RegExp(start));
  await page.getByRole("button", { name: "Play timeline" }).click();
  const bins = page.getByRole("group", { name: /Events with observations per day/ });
  await expect(bins.getByRole("button")).toHaveCount(29);
  await expect(page.getByRole("button", { name: "Show 1 event" })).toBeVisible();
  // 998 events with just this date, plus the multi-observation event.
  await expect(page.getByRole("button", { name: "Show 999 events" })).toBeVisible({ timeout: 12000 });
  await page.getByRole("button", { name: "Pause playback" }).click();
  await expect(bins.locator('[aria-current="date"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Stop playback" }).click();
  await expect(page.getByRole("button", { name: "Show 1,000 events" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Timeline start" })).toHaveAttribute(
    "aria-valuetext",
    start,
  );
  await expect(page).toHaveURL(new RegExp(start));
  await bins
    .getByRole("button")
    .last()
    .click({ position: { x: 3, y: 8 } });
  await expect(page.getByRole("slider", { name: "Timeline start" })).toHaveAttribute(
    "aria-valuetext",
    dateOnly(),
  );
  await expect(page.getByRole("button", { name: "Show 0 events" })).toBeVisible();
});

test("the mobile sheet snaps on drag and leaves map and time controls reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator('[data-testid="events-map"][data-ready="true"]')).toBeVisible();
  const sheet = page.locator(".explore-sheet");
  async function drag(distance: number) {
    const grip = sheet.locator(".sheet-handle");
    await grip.hover(); // Wait for the previous snap to finish before measuring.
    const handle = (await grip.boundingBox())!;
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + distance, {
      steps: 5,
    });
    await page.mouse.up();
  }
  for (const [distance, snap] of [
    [-120, "half"],
    [-90, "full"],
    [120, "half"],
    [90, "peek"],
  ] as const) {
    await drag(distance);
    await expect(sheet).toHaveAttribute("data-snap", snap);
  }
  await page.getByRole("button", { name: "Expand timeline" }).click();
  await page.getByRole("button", { name: "7D" }).click();
  await expect(page.getByRole("slider", { name: "Timeline start" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("textbox")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("searches all categories and filters source status without leaving the map", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("textbox").fill("Needle");
  await expect(page.getByRole("button", { name: "Select Needle wildfire" })).toBeVisible();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByText("Closed", { exact: true }).click();
  await expect(page).toHaveURL(/status=closed/);
  await expect(page.getByText("No search results")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.getByRole("textbox")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Select Wildfire EONET_0001" })).toBeVisible();
});

test("brushes a range across the histogram and adjusts it with the keyboard", async ({ page }) => {
  await page.goto("/?from=" + shiftDate(dateOnly(), -6));
  await page.getByRole("button", { name: "Expand timeline" }).click();
  const chart = page.getByRole("group", { name: /Events with observations per day/ });
  const bars = chart.getByRole("button");
  await expect(bars).toHaveCount(29);
  const from = (await bars.nth(13).boundingBox())!;
  const to = (await bars.nth(19).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 8, { steps: 6 });
  await page.mouse.up();
  const start = page.getByRole("slider", { name: "Timeline start" });
  await expect(start).toHaveAttribute("aria-valuetext", shiftDate(dateOnly(), -15));
  await expect(page.getByRole("slider", { name: "Timeline end" })).toHaveAttribute(
    "aria-valuetext",
    shiftDate(dateOnly(), -9),
  );
  await start.press("ArrowRight");
  await expect(start).toHaveAttribute("aria-valuetext", shiftDate(dateOnly(), -14));
});
