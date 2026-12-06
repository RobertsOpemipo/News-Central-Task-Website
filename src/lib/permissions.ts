/**
 * Pure authorization rules. Every server action calls these before touching the
 * database, and the UI calls the same functions to decide which controls to show,
 * so the two can never drift apart. Kept free of I/O so they are unit-testable.
 */

export type Role = "MEMBER" | "UNIT_LEAD" | "ADMIN";
export type TaskStatus = "PENDING" | "AWAITING_REVIEW" | "COMPLETED" | "FLAGGED";

export interface Actor {
  id: string;
  role: Role;
  unitId: string | null;
}

export interface TaskScope {
  unitId: string;
  assignedToId: string | null;
  status: TaskStatus;
}

const isAdmin = (actor: Actor) => actor.role === "ADMIN";
const leadsUnit = (actor: Actor, unitId: string) =>
  actor.role === "UNIT_LEAD" && actor.unitId !== null && actor.unitId === unitId;

/** Create a task in `unitId`, or edit a task currently in `unitId`. */
export function canManageUnit(actor: Actor, unitId: string): boolean {
  return isAdmin(actor) || leadsUnit(actor, unitId);
}

/** Whether the actor may create/edit tasks at all (used to show controls). */
export function canManageAnyTasks(actor: Actor | null): boolean {
  if (!actor) return false;
  return isAdmin(actor) || (actor.role === "UNIT_LEAD" && actor.unitId !== null);
}

/** Approve or flag a filed task. Leads may only review their own desk. */
export function canReviewTask(actor: Actor, task: Pick<TaskScope, "unitId" | "status">): boolean {
  if (task.status === "PENDING") return false; // nothing has been filed yet
  return canManageUnit(actor, task.unitId);
}

/**
 * File (or re-file) proof of work for a task.
 * - Completed tasks are locked: re-filing would silently undo an editor's sign-off.
 * - Members may file for tasks assigned to them, or unassigned tasks on their own desk.
 * - Leads may file for their own desk; admins for anything.
 */
export function canFileTask(actor: Actor, task: TaskScope): boolean {
  if (task.status === "COMPLETED") return false;
  if (canManageUnit(actor, task.unitId)) return true;
  if (task.assignedToId !== null) return task.assignedToId === actor.id;
  return actor.unitId !== null && actor.unitId === task.unitId;
}

/** Permanently delete a task. */
export function canDeleteTask(actor: Actor): boolean {
  return isAdmin(actor);
}

/** Drag-and-drop rescheduling on the master calendar. */
export function canRescheduleTask(actor: Actor): boolean {
  return isAdmin(actor);
}
