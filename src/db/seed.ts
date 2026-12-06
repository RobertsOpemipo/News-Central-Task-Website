/**
 * npm run db:seed
 *
 * Creates the demo desks, staff, and stories. If SUPABASE_SERVICE_ROLE_KEY and
 * DEMO_PASSWORD are set, it also creates (or updates) the matching Supabase Auth
 * accounts with confirmed emails, so the one-click demo logins work.
 *
 * Safe to re-run: it never deletes real (non-demo) users, but it DOES replace
 * every task with the demo set.
 */
import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";
import * as schema from "./schema";
import { resetDemoData } from "./demo-data";
import { DEMO_ACCOUNTS } from "../lib/demo";

async function ensureDemoAuthUsers(): Promise<Record<string, string>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const password = process.env.DEMO_PASSWORD;

  if (!url || !serviceKey || !password) {
    console.log(
      "ℹ️  Skipping Supabase Auth demo accounts (set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DEMO_PASSWORD to create them)."
    );
    return {};
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const existing = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) if (u.email) existing.set(u.email.toLowerCase(), u.id);
    if (data.users.length < 1000) break;
  }

  const ids: Record<string, string> = {};
  for (const account of DEMO_ACCOUNTS) {
    const id = existing.get(account.email);
    if (id) {
      const { error } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
      if (error) throw error;
      ids[account.email] = id;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: account.email,
        password,
        email_confirm: true,
        user_metadata: { name: account.name },
      });
      if (error) throw error;
      ids[account.email] = data.user.id;
    }
  }
  console.log(`🔐 Demo auth accounts ready: ${Object.keys(ids).length}`);
  return ids;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing from .env.local");
  }

  const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  const db = drizzle(client, { schema });

  try {
    console.log("📰 Seeding demo newsroom...");
    const authIds = await ensureDemoAuthUsers();
    await resetDemoData(db, authIds);
    console.log("✨ Demo desks, staff and stories are in place.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("❌ Seed failed:", error);
  process.exit(1);
});
