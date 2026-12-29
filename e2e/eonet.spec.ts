import { expect, test, type Page } from "@playwright/test";
import { dateOnly, shiftDate } from "../src/lib/calendar";
import { formatEventDateTime } from "../src/lib/formatters";

const detail = (page: Page, id: string) =>
  page.getByRole("link", { name: `View details for Wildfire EONET_${id}`, exact: true });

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
  await expect(page.getByText("Choose what to explore")).toBeVisible();
  const input = page.getByRole("textbox", { name: "Event search" });
  await expect(input).toBeDisabled();
  await page.getByRole("button", { name: "Wildfires", exact: true }).click();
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
  const start = page.getByRole("slider", { name: "Timeline start" });
  await start.press("ArrowRight");
  await expect(start).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(start).toHaveAttribute("aria-valuetext", shiftDate(dateOnly(), -87));
  await page.getByRole("button", { name: "Snow", exact: true }).click();
  await expect(detail(page, "0001")).toBeVisible();
});

test("opens the specific source record and latest 12 observations in UTC", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("/?category=wildfires");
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
  await detail(page, "0001").click();
  await page.getByRole("button", { name: "Save event" }).click();
  await page.getByRole("button", { name: "Add to compare" }).click();
  await page.getByRole("link", { name: "Saved 1" }).click();
  await expect(page.getByRole("article")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("article")).toContainText("EONET_0001");
  await page.getByRole("link", { name: "Explore", exact: true }).click();
  await page.getByRole("button", { name: "Wildfires" }).click();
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
  const list = page.getByRole("button", { name: /^List / });
  await list.click();
  const rail = page.getByRole("group", { name: "Event categories" });
  await expect(rail.getByRole("button")).toHaveCount(13);
  await expect(rail.getByRole("button", { name: "Wildfires" })).toBeInViewport({ ratio: 0.99 });
  await expect(page.getByRole("button", { name: "Filters" })).toBeVisible();
  await expect(page.getByRole("complementary").getByText("1,001", { exact: true })).toBeVisible();
  const scroll = page.getByRole("list", { name: "Scrollable event list" });
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const last = page.getByRole("button", { name: "Select Needle wildfire" });
  await expect(last).toBeVisible();
  const row = (await last.boundingBox())!;
  expect(row.y + row.height).toBeLessThan((await list.boundingBox())!.y);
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
  await page.getByRole("button", { name: "Select Wildfire EONET_0001" }).click();
  await expect(page.locator(".maplibregl-popup")).toContainText("EONET_0001");
  await page.getByRole("button", { name: "Search in this area" }).click();
  await page.getByRole("button", { name: "Clear map area" }).click();
  await expect(page.getByText("Clear map area")).toBeHidden();
  await page.getByRole("button", { name: /^atlas$/i }).click();
  await expect(page.getByRole("link", { name: "Powered by Esri" })).toBeHidden();
  await page.getByRole("button", { name: "Snow", exact: true }).click();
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
