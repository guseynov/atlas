import { EventsExplorer } from "@/features/events/components/events-explorer";
import { queryCategories, queryEventStorePage } from "@/lib/api/event-store";
import { parseEventSearchParams } from "@/lib/api/event-query-builder";

export default async function HomePage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const searchParams = await props.searchParams;
  const filters = parseEventSearchParams(buildSearchParams(searchParams));
  const [firstPage, categories] = await Promise.all([
    queryEventStorePage(filters, 1),
    queryCategories(),
  ]);

  return (
    <EventsExplorer
      initialData={firstPage}
      initialFilters={filters}
      categories={categories}
    />
  );
}

function buildSearchParams(
  params: Record<string, string | string[] | undefined>,
) {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") {
      searchParams.set(key, value);
    }
  }

  return searchParams;
}
