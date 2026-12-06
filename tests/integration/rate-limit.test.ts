/**
 * Runs against a real Postgres when DATABASE_URL is set (CI provides one).
 *   DATABASE_URL=postgres://... npm test
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("isRateLimited (Postgres)", async () => {
  const { isRateLimited } = await import("@/lib/rate-limit");
  const { db } = await import("@/db");
  const { sql } = await import("drizzle-orm");
  const key = `test:${Date.now()}:${Math.random()}`;

  afterAll(async () => {
    await db.execute(sql`delete from rate_limits where key = ${key}`);
  });

  it("allows requests up to the limit, then blocks", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 4; i++) results.push(await isRateLimited(key, 3, 60));
    expect(results).toEqual([false, false, false, true]);
  });

  it("counts concurrent requests atomically", async () => {
    const burstKey = `${key}:burst`;
    const results = await Promise.all(Array.from({ length: 10 }, () => isRateLimited(burstKey, 5, 60)));
    expect(results.filter((limited) => !limited)).toHaveLength(5);
    await db.execute(sql`delete from rate_limits where key = ${burstKey}`);
  });

  it("starts a fresh window once the old one expires", async () => {
    await db.execute(sql`update rate_limits set window_start = now() - interval '2 minutes' where key = ${key}`);
    expect(await isRateLimited(key, 3, 60)).toBe(false);
  });
});
