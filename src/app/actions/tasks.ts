// src/app/actions/tasks.ts
"use server";

import { db } from "@/db";
import { tasks, units, users } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getCurrentUser, type CurrentUserProfile } from "@/lib/auth";
import { ActionError, toActionFailure, type ActionResult } from "@/lib/errors";
import { assertRateLimit } from "@/lib/rate-limit";
import {
  canDeleteTask,
  canFileTask,
  canManageUnit,
  canRescheduleTask,
  canReviewTask,
} from "@/lib/permissions";
import {
  SubmitLogSchema,
  VerifyTaskSchema,
  CreateTaskSchema,
  UpdateTaskSchema,
  RescheduleTaskSchema,
  RescheduleTaskToDateSchema,
  DeleteTaskSchema,
  DayOfWeekEnum,
} from "@/lib/validations";

/*
 * Every exported function in a "use server" file is a public HTTP endpoint,
 * callable by anyone with any payload. So each action:
 *   1. authenticates the caller (never trusts client-side role flags),
 *   2. rate-limits per user,
 *   3. validates input with Zod,
 *   4. loads the target row and checks permissions against it,
 *   5. returns only safe, generic error messages.
 */

async function requireActor(): Promise<CurrentUserProfile> {
  const user = await getCurrentUser();
  if (!user) {
    throw new ActionError("Your session has expired. Please sign in again.");
  }
  return user;
}

async function loadTaskScope(taskId: string) {
  const [task] = await db
    .select({
      id: tasks.id,
      unitId: tasks.unitId,
      assignedToId: tasks.assignedToId,
      status: tasks.status,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    throw new ActionError("Story record not found.");
  }
  return task;
}

function refreshAllTaskViews() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/oversight");
  revalidatePath("/dashboard/schedule");
}

// 1. Fetch tasks for a selected day (any authenticated user)
export async function getDayTasks(day: "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun") {
  try {
    const validDay = DayOfWeekEnum.parse(day);
    const user = await getCurrentUser();
    if (!user) return [];

    return await db
      .select({
        id: tasks.id,
        title: tasks.title,
        description: tasks.description,
        dayOfWeek: tasks.dayOfWeek,
        scheduledFor: tasks.scheduledFor,
        status: tasks.status,
        loggedSummary: tasks.loggedSummary,
        loggedAt: tasks.loggedAt,
        unitId: tasks.unitId,
        unitName: units.name,
        assignedToId: tasks.assignedToId,
        assigneeName: users.name,
      })
      .from(tasks)
      .innerJoin(units, eq(tasks.unitId, units.id))
      .leftJoin(users, eq(tasks.assignedToId, users.id))
      .where(eq(tasks.dayOfWeek, validDay))
      .orderBy(desc(tasks.createdAt));
  } catch (error) {
    console.error("[getDayTasks]", error);
    return [];
  }
}

// 2. Submit proof of work for a task
export async function submitDailyLog(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    await assertRateLimit(`action:${user.id}`, 60, 60);
    const input = SubmitLogSchema.parse(rawInput);

    const task = await loadTaskScope(input.taskId);
    if (!canFileTask(user, task)) {
      throw new ActionError(
        task.status === "COMPLETED"
          ? "This story has already been signed off and is locked."
          : "You may only file proof for stories assigned to you or your desk."
      );
    }

    await db
      .update(tasks)
      .set({
        loggedSummary: input.loggedSummary,
        loggedAt: new Date(),
        status: "AWAITING_REVIEW",
        verifiedById: null,
        verifiedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, input.taskId));

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "submitDailyLog");
  }
}

// 3. Editorial verification (desk leads for their desk, admins for all)
export async function verifyTaskAction(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    await assertRateLimit(`action:${user.id}`, 60, 60);
    const input = VerifyTaskSchema.parse(rawInput);

    const task = await loadTaskScope(input.taskId);
    if (!canReviewTask(user, task)) {
      throw new ActionError(
        task.status === "PENDING"
          ? "Nothing has been filed for this story yet."
          : "Only the desk lead for this story, or an admin, can review it."
      );
    }

    await db
      .update(tasks)
      .set({
        status: input.approved ? "COMPLETED" : "FLAGGED",
        verifiedById: user.id,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, input.taskId));

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "verifyTaskAction");
  }
}

async function assertAssigneeExists(assignedToId: string | null | undefined) {
  if (!assignedToId) return;
  const [assignee] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, assignedToId))
    .limit(1);
  if (!assignee) {
    throw new ActionError("The selected staff member does not exist.");
  }
}

async function assertUnitExists(unitId: string) {
  const [unit] = await db.select({ id: units.id }).from(units).where(eq(units.id, unitId)).limit(1);
  if (!unit) {
    throw new ActionError("The selected desk does not exist.");
  }
}

// 4. Schedule & assign a story
export async function createAssignedTask(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    await assertRateLimit(`action:${user.id}`, 60, 60);
    const input = CreateTaskSchema.parse(rawInput);

    if (!canManageUnit(user, input.unitId)) {
      throw new ActionError("You can only schedule stories for your own desk.");
    }
    await assertUnitExists(input.unitId);
    await assertAssigneeExists(input.assignedToId);

    await db.insert(tasks).values({
      title: input.title,
      description: input.description ?? null,
      dayOfWeek: input.dayOfWeek,
      unitId: input.unitId,
      assignedToId: input.assignedToId ?? null,
      status: "PENDING",
    });

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "createAssignedTask");
  }
}

// 5. Update story details
export async function updateTask(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    await assertRateLimit(`action:${user.id}`, 60, 60);
    const input = UpdateTaskSchema.parse(rawInput);

    const task = await loadTaskScope(input.taskId);
    // Must be allowed to manage the story where it is now AND where it is moving to.
    if (!canManageUnit(user, task.unitId) || (input.unitId && !canManageUnit(user, input.unitId))) {
      throw new ActionError("You can only edit stories on your own desk.");
    }
    if (input.unitId) await assertUnitExists(input.unitId);
    await assertAssigneeExists(input.assignedToId);

    const updatePayload: Partial<typeof tasks.$inferInsert> = {
      title: input.title,
      description: input.description ?? null,
      updatedAt: new Date(),
    };
    if (input.dayOfWeek) updatePayload.dayOfWeek = input.dayOfWeek;
    if (input.unitId) updatePayload.unitId = input.unitId;
    if (input.assignedToId !== undefined) updatePayload.assignedToId = input.assignedToId ?? null;

    await db.update(tasks).set(updatePayload).where(eq(tasks.id, input.taskId));

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "updateTask");
  }
}

export const updateTaskAction = updateTask;

// 6. Delete a story (admins only)
export async function deleteTask(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    if (!canDeleteTask(user)) {
      throw new ActionError("Only managing editors can remove stories from the rundown.");
    }
    await assertRateLimit(`action:${user.id}`, 60, 60);

    const payload = typeof rawInput === "string" ? { taskId: rawInput } : rawInput;
    const input = DeleteTaskSchema.parse(payload);

    await db.delete(tasks).where(eq(tasks.id, input.taskId));

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "deleteTask");
  }
}

export const deleteTaskAction = deleteTask;

// 7. Reschedule to a different weekday (admins only)
export async function rescheduleTaskAction(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    if (!canRescheduleTask(user)) {
      throw new ActionError("Only managing editors can reschedule broadcast packages.");
    }
    await assertRateLimit(`action:${user.id}`, 60, 60);
    const input = RescheduleTaskSchema.parse(rawInput);

    await db
      .update(tasks)
      .set({ dayOfWeek: input.targetDay, updatedAt: new Date() })
      .where(eq(tasks.id, input.taskId));

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "rescheduleTaskAction");
  }
}

// 8. Reschedule to an exact calendar date (admins only)
export async function rescheduleTaskToDateAction(rawInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireActor();
    if (!canRescheduleTask(user)) {
      throw new ActionError("Only managing editors can reschedule broadcast packages.");
    }
    await assertRateLimit(`action:${user.id}`, 60, 60);
    const input = RescheduleTaskToDateSchema.parse(rawInput);

    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
    const dayOfWeek = dayNames[new Date(`${input.targetDate}T00:00:00Z`).getUTCDay()];

    await db
      .update(tasks)
      .set({ scheduledFor: input.targetDate, dayOfWeek, updatedAt: new Date() })
      .where(eq(tasks.id, input.taskId));

    refreshAllTaskViews();
    return { success: true };
  } catch (error) {
    return toActionFailure(error, "rescheduleTaskToDateAction");
  }
}
