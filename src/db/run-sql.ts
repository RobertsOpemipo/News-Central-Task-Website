/**
 * Runs a SQL file against DATABASE_URL.
 *   npm run db:migrate  -> supabase/migrations/001_auth_link_and_rate_limits.sql
 *   npm run db:harden   -> supabase/security.sql (also prints RLS status)
 */
import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing from .env.local");

  const file = process.argv[2];
  if (!file) throw new Error("Usage: tsx src/db/run-sql.ts <path/to/file.sql>");
  const sqlText = readFileSync(join(process.cwd(), file), "utf8");
  console.log(`▶ Running ${file}`);
  const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} });

  try {
    const results = await client.unsafe(sqlText);
    const last = (Array.isArray(results.at(-1)) ? results.at(-1) : results) as unknown as Record<string, unknown>[];
    const status = last.filter((r) => r && "rls_enabled" in r) as { table_name: string; rls_enabled: boolean }[];
    if (status.length === 0) {
      console.log("✅ Done.");
      return;
    }
    console.table(status);
    const unprotected = status.filter((r) => !r.rls_enabled);
    if (unprotected.length > 0) {
      console.error("❌ Tables without RLS:", unprotected.map((r) => r.table_name).join(", "));
      process.exitCode = 1;
    } else {
      console.log("✅ All public tables have Row Level Security enabled.");
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("❌ Hardening failed:", error);
  process.exit(1);
});
