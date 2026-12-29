import { EventApiError } from "@/lib/api/errors";
import { parseEventRequest } from "@/lib/api/event-request";
import { queryEventStoreTimeline } from "@/lib/api/event-store";

export async function GET(request: Request) {
  try {
    const { filters, bucket } = parseEventRequest(new URL(request.url).searchParams);
    const buckets = await queryEventStoreTimeline(filters, bucket);

    return Response.json(
      {
        bucket,
        range: {
          from: filters.from,
          to: filters.to,
        },
        buckets,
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

    return Response.json({ message: "Unexpected timeline data error." }, { status: 500 });
  }
}
