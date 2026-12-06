import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Database = PostgresJsDatabase<typeof schema>;

// Reuse one client across hot reloads in development so we don't leak connections.
const globalForDb = globalThis as unknown as { __newsDb?: Database };

function createDb(): Database {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }

  const client = postgres(connectionString, {
    // Supabase's transaction pooler (port 6543) does not support prepared statements.
    prepare: false,
    // Serverless functions should hold very few connections each; the pooler fans out.
    max: process.env.NODE_ENV === "production" ? 5 : 10,
    idle_timeout: 20,
    connect_timeout: 10,
  });

  return drizzle(client, { schema });
}

function getDb(): Database {
  if (!globalForDb.__newsDb) {
    globalForDb.__newsDb = createDb();
  }
  return globalForDb.__newsDb;
}

// Lazily connect on first use so `next build` does not need a database.
export const db = new Proxy({} as Database, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});
