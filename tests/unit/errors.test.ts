import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ActionError, GENERIC_ERROR_MESSAGE, toActionFailure } from "@/lib/errors";

describe("toActionFailure", () => {
  it("passes user-safe ActionError messages through", () => {
    expect(toActionFailure(new ActionError("Not allowed."), "test")).toEqual({
      success: false,
      message: "Not allowed.",
    });
  });

  it("returns the first validation message for Zod errors", () => {
    const result = z.object({ a: z.string().min(3, "Too short.") }).safeParse({ a: "x" });
    expect(result.success).toBe(false);
    expect(toActionFailure(result.error, "test").message).toBe("Too short.");
  });

  it("hides internal errors (e.g. database messages) from the client", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = toActionFailure(
      new Error('insert or update on table "tasks" violates foreign key constraint "tasks_unit_id_units_id_fk"'),
      "test"
    );
    expect(failure.message).toBe(GENERIC_ERROR_MESSAGE);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
