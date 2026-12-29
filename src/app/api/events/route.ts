import { EventApiError } from "@/lib/api/errors";
import { parseEventRequest } from "@/lib/api/event-request";
import { queryEventStorePage } from "@/lib/api/event-store";

export async function GET(request: Request) {
  try {
    const { filters, page, limit } = parseEventRequest(new URL(request.url).searchParams);
    const events = await queryEventStorePage(filters, page, limit);
    return Response.json(
      {
        ...events,
        range: { from: filters.from, to: filters.to },
        source: "database",
      },
      {
        headers: {
          "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600",
        },
      },
    );
  } catch (error) {
    if (error instanceof EventApiError) {
      return Response.json({ message: error.message }, { status: error.status });
    }

    return Response.json({ message: "Unexpected event data error." }, { status: 500 });
  }
}
