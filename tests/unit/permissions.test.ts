import { describe, expect, it } from "vitest";
import {
  canDeleteTask,
  canFileTask,
  canManageAnyTasks,
  canManageUnit,
  canRescheduleTask,
  canReviewTask,
  type Actor,
  type TaskScope,
} from "@/lib/permissions";

const BROADCAST = "unit-broadcast";
const DIGITAL = "unit-digital";

const admin: Actor = { id: "u-admin", role: "ADMIN", unitId: null };
const lead: Actor = { id: "u-lead", role: "UNIT_LEAD", unitId: BROADCAST };
const orphanLead: Actor = { id: "u-orphan", role: "UNIT_LEAD", unitId: null };
const reporter: Actor = { id: "u-rep", role: "MEMBER", unitId: BROADCAST };
const otherReporter: Actor = { id: "u-other", role: "MEMBER", unitId: DIGITAL };

const task = (overrides: Partial<TaskScope> = {}): TaskScope => ({
  unitId: BROADCAST,
  assignedToId: reporter.id,
  status: "AWAITING_REVIEW",
  ...overrides,
});

describe("canManageUnit", () => {
  it("lets admins manage every desk", () => {
    expect(canManageUnit(admin, BROADCAST)).toBe(true);
    expect(canManageUnit(admin, DIGITAL)).toBe(true);
  });

  it("limits desk leads to their own desk", () => {
    expect(canManageUnit(lead, BROADCAST)).toBe(true);
    expect(canManageUnit(lead, DIGITAL)).toBe(false);
  });

  it("gives a desk lead with no desk no management rights", () => {
    expect(canManageUnit(orphanLead, BROADCAST)).toBe(false);
    expect(canManageAnyTasks(orphanLead)).toBe(false);
  });

  it("never lets members manage", () => {
    expect(canManageUnit(reporter, BROADCAST)).toBe(false);
    expect(canManageAnyTasks(reporter)).toBe(false);
    expect(canManageAnyTasks(null)).toBe(false);
  });
});

describe("canReviewTask", () => {
  it("lets the desk lead review filed work on their desk", () => {
    expect(canReviewTask(lead, task())).toBe(true);
  });

  it("blocks a desk lead from reviewing another desk", () => {
    expect(canReviewTask(lead, task({ unitId: DIGITAL }))).toBe(false);
  });

  it("blocks members from reviewing, even their own work", () => {
    expect(canReviewTask(reporter, task())).toBe(false);
  });

  it("refuses to review a task that has not been filed", () => {
    expect(canReviewTask(admin, task({ status: "PENDING" }))).toBe(false);
  });
});

describe("canFileTask", () => {
  it("lets a member file for a story assigned to them", () => {
    expect(canFileTask(reporter, task({ status: "PENDING" }))).toBe(true);
  });

  it("blocks a member from filing someone else's story", () => {
    expect(canFileTask(otherReporter, task({ status: "PENDING" }))).toBe(false);
  });

  it("allows unassigned stories only for members of that desk", () => {
    const unassigned = task({ assignedToId: null, status: "PENDING" });
    expect(canFileTask(reporter, unassigned)).toBe(true);
    expect(canFileTask(otherReporter, unassigned)).toBe(false);
  });

  it("locks completed stories so a sign-off cannot be silently undone", () => {
    const done = task({ status: "COMPLETED" });
    expect(canFileTask(reporter, done)).toBe(false);
    expect(canFileTask(admin, done)).toBe(false);
  });

  it("lets a reporter re-file a flagged story", () => {
    expect(canFileTask(reporter, task({ status: "FLAGGED" }))).toBe(true);
  });
});

describe("admin-only operations", () => {
  it("restricts delete and reschedule to admins", () => {
    expect(canDeleteTask(admin)).toBe(true);
    expect(canRescheduleTask(admin)).toBe(true);
    for (const actor of [lead, reporter]) {
      expect(canDeleteTask(actor)).toBe(false);
      expect(canRescheduleTask(actor)).toBe(false);
    }
  });
});
