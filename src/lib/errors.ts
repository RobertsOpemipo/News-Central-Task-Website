import { ZodError } from "zod";

/**
 * An error whose message is safe to show to the end user.
 * Anything that is NOT an ActionError (or a validation error) is treated as an
 * internal failure: it is logged on the server and replaced by a generic message,
 * so database errors, stack details, or constraint names never reach the client.
 */
export class ActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionError";
  }
}

export type ActionResult = { success: true; message?: string } | { success: false; message: string };

export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

export function toActionFailure(error: unknown, context: string): { success: false; message: string } {
  if (error instanceof ActionError) {
    return { success: false, message: error.message };
  }

  if (error instanceof ZodError) {
    return { success: false, message: error.issues[0]?.message ?? "Invalid input." };
  }

  console.error(`[${context}]`, error);
  return { success: false, message: GENERIC_ERROR_MESSAGE };
}
