import { timingSafeEqual } from "node:crypto";
import { SyncBusyError } from "@/lib/eonet/sync-batch";
import { syncRecentEvents } from "@/lib/eonet/sync-service";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const headers = { "cache-control": "no-store" };

  if (!secret || expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return Response.json({ ok: false, code: "UNAUTHORIZED" }, { status: 401, headers });
  }

  try {
    const { id, status } = await syncRecentEvents();
    const ok = status === "success";
    return Response.json({ ok, id, status }, { status: ok ? 200 : 502, headers });
  } catch (error) {
    if (error instanceof SyncBusyError) {
      return Response.json({ ok: false, code: "SYNC_BUSY" }, { status: 409, headers });
    }
    console.error("EONET sync failed", error);
    return Response.json({ ok: false, code: "SYNC_FAILED" }, { status: 500, headers });
  }
}
