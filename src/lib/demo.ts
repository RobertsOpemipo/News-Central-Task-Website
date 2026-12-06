/**
 * Demo accounts shown as one-click logins on the sign-in page.
 * Shared by the seed script, the nightly reset job, and the login action.
 * No secrets here: the shared demo password comes from the DEMO_PASSWORD env var.
 */

export type DemoAccountRole = "ADMIN" | "UNIT_LEAD" | "MEMBER";

export interface DemoAccount {
  role: DemoAccountRole;
  name: string;
  email: string;
  unit: string;
  label: string;
  blurb: string;
}

export const DEMO_UNITS = [
  "Breaking & Wire Desk",
  "Investigative & Metro",
  "Broadcast & Control Room",
  "Digital & Social Distribution",
] as const;

export type DemoUnitName = (typeof DEMO_UNITS)[number];

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    role: "ADMIN",
    name: "Elena Rostova",
    email: "elena.editor@newshour.internal",
    unit: "Breaking & Wire Desk",
    label: "Managing Editor",
    blurb: "Full access: assign, edit, delete, drag-and-drop reschedule.",
  },
  {
    role: "UNIT_LEAD",
    name: "Marcus Vance",
    email: "marcus.desk@newshour.internal",
    unit: "Broadcast & Control Room",
    label: "Desk Lead",
    blurb: "Assigns and signs off stories for the Broadcast desk.",
  },
  {
    role: "MEMBER",
    name: "Amara Kalu",
    email: "amara.reporter@newshour.internal",
    unit: "Investigative & Metro",
    label: "Reporter",
    blurb: "Files proof of work for assigned stories.",
  },
  {
    role: "MEMBER",
    name: "David Okafor",
    email: "david.social@newshour.internal",
    unit: "Digital & Social Distribution",
    label: "Social Producer",
    blurb: "Files proof of work for assigned stories.",
  },
] as const;

/** The accounts offered as one-click logins (one per role). */
export const DEMO_LOGIN_ACCOUNTS = DEMO_ACCOUNTS.slice(0, 3);

export function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE === "true" && Boolean(process.env.DEMO_PASSWORD);
}
