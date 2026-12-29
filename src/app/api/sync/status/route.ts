import { getEventSyncStatus } from "@/lib/eonet/sync-batch";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    return Response.json(await getEventSyncStatus(), { headers });
  } catch {
    return Response.json({ errorCode: "STATUS_UNAVAILABLE" }, { status: 503, headers });
  }
}
