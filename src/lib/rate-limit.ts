import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { ActionError } from "@/lib/errors";

/**
 * Fixed-window rate limiter backed by Postgres.
 *
 * An in-memory Map does not work on serverless: every function instance has its
 * own memory, so limits reset on each cold start and are never shared. Storing the
 * counter in the database makes the limit global, with one atomic upsert per check.
 *
 * If the limiter itself fails (e.g. the table is missing), it fails open and logs,
 * so an infrastructure hiccup never locks every user out of the app.
 */
export async function isRateLimited(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const rows = await db.execute<{ count: number }>(sql`
      insert into rate_limits (key, count, window_start)
      values (${key}, 1, now())
      on conflict (key) do update set
        count = case
          when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
            then 1
          else rate_limits.count + 1
        end,
        window_start = case
          when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds})
            then now()
          else rate_limits.window_start
        end
      returning count
    `);
    const count = Number(rows[0]?.count ?? 0);
    return count > limit;
  } catch (error) {
    console.error("[rate-limit] limiter unavailable, failing open:", error);
    return false;
  }
}

export async function assertRateLimit(key: string, limit: number, windowSeconds: number) {
  if (await isRateLimited(key, limit, windowSeconds)) {
    throw new ActionError("Too many requests. Please wait a moment and try again.");
  }
}

/** Best-effort client IP. On Vercel, x-forwarded-for is set by the platform edge. */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "unknown";
}
