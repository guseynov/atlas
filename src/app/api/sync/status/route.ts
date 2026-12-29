import { getEventSyncStatus } from "@/lib/eonet/sync-batch";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    const sync = await getEventSyncStatus();
    return Response.json(sync, { headers, status: sync.status === "unavailable" ? 503 : 200 });
  } catch {
    return Response.json({ errorCode: "STATUS_UNAVAILABLE" }, { status: 503, headers });
  }
}
