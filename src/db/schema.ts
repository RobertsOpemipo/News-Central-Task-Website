// src/db/schema.ts
import { pgTable, text, timestamp, uuid, pgEnum, date, integer } from "drizzle-orm/pg-core";

// Enums
export const userRoleEnum = pgEnum("user_role", ["MEMBER", "UNIT_LEAD", "ADMIN"]);

export const dayOfWeekEnum = pgEnum("day_of_week", [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "PENDING",
  "AWAITING_REVIEW",
  "COMPLETED",
  "FLAGGED",
]);

/*
 * Every table has Row Level Security enabled with NO policies.
 *
 * The app talks to Postgres through a direct server-side connection (Drizzle),
 * which runs as the table owner and is unaffected by RLS. Supabase also exposes
 * the `public` schema over its REST/GraphQL Data API using the public anon key
 * that ships to the browser. With RLS on and no policies, that API returns
 * nothing and accepts no writes, so the database can only be reached through
 * the authorised server actions in this app.
 */

// 1. Departments / Units Table
export const units = pgTable("units", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}).enableRLS();

// 2. Users Table (application profile; credentials live in Supabase Auth)
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  // Immutable link to the Supabase Auth user. Profiles are resolved by this id,
  // never by a self-asserted value such as an email address.
  authUserId: uuid("auth_user_id").unique(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: userRoleEnum("role").default("MEMBER").notNull(),
  unitId: uuid("unit_id").references(() => units.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}).enableRLS();

// 3. Daily Scheduled Tasks
export const tasks = pgTable("tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  dayOfWeek: dayOfWeekEnum("day_of_week").notNull(),
  scheduledFor: date("scheduled_for").defaultNow(),
  status: taskStatusEnum("status").default("PENDING").notNull(),
  loggedSummary: text("logged_summary"),
  loggedAt: timestamp("logged_at", { withTimezone: true }),
  unitId: uuid("unit_id")
    .references(() => units.id)
    .notNull(),
  assignedToId: uuid("assigned_to_id").references(() => users.id, { onDelete: "set null" }),
  verifiedById: uuid("verified_by_id").references(() => users.id, { onDelete: "set null" }),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}).enableRLS();

// 4. Rate limiting buckets (shared across all serverless instances)
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).defaultNow().notNull(),
}).enableRLS();
