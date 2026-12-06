import { inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { units, users, tasks } from "./schema";
import { DEMO_ACCOUNTS, DEMO_UNITS, type DemoUnitName } from "@/lib/demo";

type Db = PostgresJsDatabase<typeof schema>;
type Day = "Sun" | "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat";
type Status = "PENDING" | "AWAITING_REVIEW" | "COMPLETED" | "FLAGGED";

const DAY_INDEX: Record<Day, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

interface DemoTask {
  title: string;
  description: string;
  day: Day;
  unit: DemoUnitName;
  assignee: string; // email
  status: Status;
  loggedSummary?: string;
  loggedHoursAgo?: number;
}

const DEMO_TASKS: DemoTask[] = [
  {
    title: "Weekend overnight AP/Reuters international wire review",
    description: "Synthesize geopolitical briefings and isolate 3 prime leads for the 6:00 AM bulletin.",
    day: "Sun",
    unit: "Breaking & Wire Desk",
    assignee: "amara.reporter@newshour.internal",
    status: "COMPLETED",
    loggedSummary: "Compiled 3-page summary. Top story: Pacific trade accord finalized.",
    loggedHoursAgo: 4,
  },
  {
    title: "Produce weekend top-5 video recap package for social feeds",
    description: "Assemble high-engagement cuts with captions for YouTube Shorts and TikTok.",
    day: "Sun",
    unit: "Digital & Social Distribution",
    assignee: "david.social@newshour.internal",
    status: "AWAITING_REVIEW",
    loggedSummary: "Exported 5 vertical clips at 1080x1920. Captions burned in.",
    loggedHoursAgo: 0.5,
  },
  {
    title: "PCR switchboard comms check with remote bureaus in Paris and Nairobi",
    description: "Test direct talkback loops on redundant IP links prior to live segment.",
    day: "Sun",
    unit: "Broadcast & Control Room",
    assignee: "marcus.desk@newshour.internal",
    status: "PENDING",
  },
  {
    title: "Verify Central Bank rate hike press brief with official ministry quote",
    description: "Cross-check raw quote with Ministry brief and provide lower-third inflation graphics.",
    day: "Mon",
    unit: "Breaking & Wire Desk",
    assignee: "amara.reporter@newshour.internal",
    status: "COMPLETED",
    loggedSummary: "Verified quotes with spokesperson. Graphic sent to studio switchboard.",
    loggedHoursAgo: 1,
  },
  {
    title: "Prime evening telecast rundown lock and anchor prompter sync",
    description: "Ensure all telecast package durations tally within the 58-minute slot window.",
    day: "Mon",
    unit: "Broadcast & Control Room",
    assignee: "marcus.desk@newshour.internal",
    status: "AWAITING_REVIEW",
    loggedSummary: "Prompter synced. Rundown duration locked at 57:45.",
    loggedHoursAgo: 1,
  },
  {
    title: "Investigative report: Port customs manifest audit",
    description: "Interview freight forwarding union representatives on persistent container backlog.",
    day: "Mon",
    unit: "Investigative & Metro",
    assignee: "amara.reporter@newshour.internal",
    status: "PENDING",
  },
  {
    title: "Legal counsel signoff: Financial audit whistleblower excerpt",
    description: "Obtain formal clearance on anonymous audio pitch before publishing exclusive report.",
    day: "Tue",
    unit: "Investigative & Metro",
    assignee: "amara.reporter@newshour.internal",
    status: "FLAGGED",
    loggedSummary: "Draft excerpt sent to counsel; awaiting written clearance.",
    loggedHoursAgo: 6,
  },
  {
    title: "Studio robotic pedestal camera recalibration",
    description: "Adjust tracking marks for anchor desk marks 1 through 3.",
    day: "Tue",
    unit: "Broadcast & Control Room",
    assignee: "marcus.desk@newshour.internal",
    status: "PENDING",
  },
  {
    title: "Midweek inflation infographic dispatch for web portal",
    description: "Publish interactive chart comparing domestic food price indices.",
    day: "Wed",
    unit: "Digital & Social Distribution",
    assignee: "david.social@newshour.internal",
    status: "PENDING",
  },
  {
    title: "Municipal infrastructure deep dive: Metro transit delays",
    description: "Review commuter ridership metrics following recent tariff adjustments.",
    day: "Thu",
    unit: "Investigative & Metro",
    assignee: "amara.reporter@newshour.internal",
    status: "PENDING",
  },
  {
    title: "Weekly documentary master reel ingest and LTO archive backup",
    description: "Transfer 4K broadcast footage to cold storage tape drive.",
    day: "Fri",
    unit: "Broadcast & Control Room",
    assignee: "marcus.desk@newshour.internal",
    status: "PENDING",
  },
  {
    title: "Saturday morning bulletin: weather and transport roundup",
    description: "Pull overnight Met Office warnings and rail disruption feeds for the 8:00 AM slot.",
    day: "Sat",
    unit: "Breaking & Wire Desk",
    assignee: "amara.reporter@newshour.internal",
    status: "PENDING",
  },
];

/** YYYY-MM-DD for the given weekday within the (Sunday-start) week containing `now`. */
export function dateInCurrentWeek(day: Day, now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay() + DAY_INDEX[day]);
  return d.toISOString().slice(0, 10);
}

export function buildDemoTaskRows(
  unitIds: Record<string, string>,
  userIds: Record<string, string>,
  now: Date = new Date()
): (typeof tasks.$inferInsert)[] {
  return DEMO_TASKS.map((t) => ({
    title: t.title,
    description: t.description,
    dayOfWeek: t.day,
    scheduledFor: dateInCurrentWeek(t.day, now),
    unitId: unitIds[t.unit]!,
    assignedToId: userIds[t.assignee] ?? null,
    status: t.status,
    loggedSummary: t.loggedSummary ?? null,
    loggedAt: t.loggedHoursAgo !== undefined ? new Date(now.getTime() - t.loggedHoursAgo * 3_600_000) : null,
  }));
}

/**
 * Restore the demo newsroom to a known state:
 * - creates any missing demo desks and demo staff profiles (never deletes real users),
 * - replaces all tasks with the demo set, dated in the current week.
 *
 * `authUserIds` (email -> Supabase user id) links demo profiles to their auth accounts.
 */
export async function resetDemoData(db: Db, authUserIds: Record<string, string> = {}) {
  await db.transaction(async (tx) => {
    // Desks
    const existingUnits = await tx
      .select({ id: units.id, name: units.name })
      .from(units)
      .where(inArray(units.name, [...DEMO_UNITS]));
    const unitIds: Record<string, string> = Object.fromEntries(existingUnits.map((u) => [u.name, u.id]));

    const missingUnits = DEMO_UNITS.filter((name) => !unitIds[name]);
    if (missingUnits.length > 0) {
      const inserted = await tx
        .insert(units)
        .values(missingUnits.map((name) => ({ name })))
        .returning({ id: units.id, name: units.name });
      for (const u of inserted) unitIds[u.name] = u.id;
    }

    // Staff profiles (restore role/desk in case a demo admin changed them)
    const userIds: Record<string, string> = {};
    for (const account of DEMO_ACCOUNTS) {
      const authUserId = authUserIds[account.email];
      const [row] = await tx
        .insert(users)
        .values({
          name: account.name,
          email: account.email,
          role: account.role,
          unitId: unitIds[account.unit],
          ...(authUserId ? { authUserId } : {}),
        })
        .onConflictDoUpdate({
          target: users.email,
          set: {
            name: account.name,
            role: account.role,
            unitId: unitIds[account.unit],
            ...(authUserId ? { authUserId } : {}),
          },
        })
        .returning({ id: users.id });
      userIds[account.email] = row!.id;
    }

    // Tasks
    await tx.delete(tasks);
    await tx.insert(tasks).values(buildDemoTaskRows(unitIds, userIds));

    // Old rate-limit buckets are just noise once their window has passed.
    await tx.execute(sql`delete from rate_limits where window_start < now() - interval '1 day'`);
  });
}
