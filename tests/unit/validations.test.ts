import { describe, expect, it } from "vitest";
import {
  CreateTaskSchema,
  LoginSchema,
  RegisterSchema,
  RescheduleTaskToDateSchema,
  SubmitLogSchema,
} from "@/lib/validations";

const uuid = "4f6b0c1e-8c1a-4d3b-9a51-2b7f4c0d9e11";

describe("RegisterSchema", () => {
  it("strips a client-supplied role so nobody can self-register as admin", () => {
    const parsed = RegisterSchema.parse({
      name: "Mallory",
      email: "Mallory@Example.com ",
      password: "correct-horse",
      role: "ADMIN",
      unitId: uuid,
    });
    expect(parsed).toEqual({ name: "Mallory", email: "mallory@example.com", password: "correct-horse" });
    expect("role" in parsed).toBe(false);
  });

  it("rejects short passwords and bad emails", () => {
    expect(RegisterSchema.safeParse({ name: "Al", email: "a@b.co", password: "short" }).success).toBe(false);
    expect(RegisterSchema.safeParse({ name: "Al", email: "nope", password: "long-enough" }).success).toBe(false);
  });
});

describe("LoginSchema", () => {
  it("normalises the email", () => {
    expect(LoginSchema.parse({ email: " A@B.COM", password: "x" }).email).toBe("a@b.com");
  });
});

describe("task schemas", () => {
  it("rejects non-UUID ids (no raw strings reach SQL)", () => {
    expect(SubmitLogSchema.safeParse({ taskId: "1 OR 1=1", loggedSummary: "done the thing" }).success).toBe(false);
  });

  it("caps log length", () => {
    expect(SubmitLogSchema.safeParse({ taskId: uuid, loggedSummary: "x".repeat(2501) }).success).toBe(false);
  });

  it("validates real calendar dates", () => {
    expect(RescheduleTaskToDateSchema.safeParse({ taskId: uuid, targetDate: "2026-12-06" }).success).toBe(true);
    expect(RescheduleTaskToDateSchema.safeParse({ taskId: uuid, targetDate: "2026-02-30" }).success).toBe(false);
    expect(RescheduleTaskToDateSchema.safeParse({ taskId: uuid, targetDate: "2026-13-01" }).success).toBe(false);
  });

  it("requires a valid weekday and unit", () => {
    expect(CreateTaskSchema.safeParse({ title: "Story", dayOfWeek: "Funday", unitId: uuid }).success).toBe(false);
    expect(CreateTaskSchema.safeParse({ title: "Story", dayOfWeek: "Mon", unitId: uuid }).success).toBe(true);
  });
});
