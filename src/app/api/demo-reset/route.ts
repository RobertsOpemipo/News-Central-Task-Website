import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { resetDemoData } from "@/db/demo-data";
import { isDemoModeEnabled } from "@/lib/demo";

/**
 * Nightly reset of the public demo, triggered by the Vercel schedule in vercel.json.
 *
 * Visitors get real admin powers in the demo, so they can delete or reshuffle
 * stories. This puts everything back once a day. The route is public, so it
 * requires `Authorization: Bearer $CRON_SECRET`, which Vercel's scheduler sends
 * automatically and nobody else knows.
 */
export const dynamic = "force-dynamic";

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;

  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(header);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

async function handle(request: Request) {
  if (!isAuthorized(request)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!isDemoModeEnabled()) {
    return Response.json({ skipped: true, reason: "DEMO_MODE is off" });
  }

  try {
    await resetDemoData(db);
    return Response.json({ ok: true, resetAt: new Date().toISOString() });
  } catch (error) {
    console.error("[demo-reset] failed:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
