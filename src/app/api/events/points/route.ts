import { EventApiError } from "@/lib/api/errors";
import { parseEventRequest } from "@/lib/api/event-request";
import { queryMapPoints } from "@/lib/eonet/repository";

export async function GET(request: Request) {
  try {
    const { filters, offset } = parseEventRequest(new URL(request.url).searchParams);
    return Response.json(await queryMapPoints(filters, offset), {
      headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" },
    });
  } catch (error) {
    if (error instanceof EventApiError) {
      return Response.json({ message: error.message }, { status: error.status });
    }
    return Response.json({ message: "Unable to load map points." }, { status: 500 });
  }
}
