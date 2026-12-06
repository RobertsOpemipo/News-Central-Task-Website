import { describe, expect, it } from "vitest";
import { buildDemoTaskRows, dateInCurrentWeek } from "@/db/demo-data";
import { DEMO_ACCOUNTS, DEMO_LOGIN_ACCOUNTS, DEMO_UNITS } from "@/lib/demo";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

describe("dateInCurrentWeek", () => {
  it("maps weekdays into the Sunday-start week containing the date", () => {
    const wednesday = new Date("2026-12-09T15:00:00Z");
    expect(dateInCurrentWeek("Sun", wednesday)).toBe("2026-12-06");
    expect(dateInCurrentWeek("Wed", wednesday)).toBe("2026-12-09");
    expect(dateInCurrentWeek("Sat", wednesday)).toBe("2026-12-12");
  });
});

describe("demo data", () => {
  const unitIds = Object.fromEntries(DEMO_UNITS.map((name, i) => [name, `unit-${i}`]));
  const userIds = Object.fromEntries(DEMO_ACCOUNTS.map((a, i) => [a.email, `user-${i}`]));
  const rows = buildDemoTaskRows(unitIds, userIds, new Date("2026-12-09T12:00:00Z"));

  it("references only known desks and staff", () => {
    for (const row of rows) {
      expect(Object.values(unitIds)).toContain(row.unitId);
      expect(Object.values(userIds)).toContain(row.assignedToId);
    }
  });

  it("dates every story on its weekday", () => {
    for (const row of rows) {
      const day = new Date(`${row.scheduledFor}T00:00:00Z`).getUTCDay();
      expect(DAY_NAMES[day]).toBe(row.dayOfWeek);
    }
  });

  it("only has proof on filed stories", () => {
    for (const row of rows) {
      expect(Boolean(row.loggedSummary)).toBe(row.status !== "PENDING");
    }
  });

  it("offers exactly one demo login per role", () => {
    expect(DEMO_LOGIN_ACCOUNTS.map((a) => a.role).sort()).toEqual(["ADMIN", "MEMBER", "UNIT_LEAD"]);
  });
});
