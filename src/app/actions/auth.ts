"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ActionError, toActionFailure, type ActionResult } from "@/lib/errors";
import { assertRateLimit, getClientIp } from "@/lib/rate-limit";
import { DemoRoleSchema, LoginSchema, RegisterSchema } from "@/lib/validations";
import { DEMO_LOGIN_ACCOUNTS, isDemoModeEnabled } from "@/lib/demo";

const INVALID_CREDENTIALS = "Invalid email or password.";

export async function login(formData: FormData): Promise<ActionResult> {
  try {
    const input = LoginSchema.parse({
      email: formData.get("email"),
      password: formData.get("password"),
    });

    // Throttle by IP (spraying many accounts) and by account (guessing one password).
    const ip = await getClientIp();
    await assertRateLimit(`login:ip:${ip}`, 20, 15 * 60);
    await assertRateLimit(`login:email:${input.email}`, 10, 15 * 60);

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword(input);

    if (error) {
      if (error.code === "email_not_confirmed") {
        throw new ActionError("Please confirm your email address before signing in.");
      }
      // One generic message for every credential failure, so the form cannot be
      // used to discover which email addresses have accounts.
      throw new ActionError(INVALID_CREDENTIALS);
    }
  } catch (error) {
    return toActionFailure(error, "login");
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function register(formData: FormData): Promise<ActionResult> {
  try {
    // Only name, email and password are read. Role and desk are NEVER taken from
    // the form: every self-registered account starts as a MEMBER with no desk,
    // and only an admin can grant more access.
    const input = RegisterSchema.parse({
      name: formData.get("name"),
      email: formData.get("email"),
      password: formData.get("password"),
    });

    const ip = await getClientIp();
    await assertRateLimit(`register:ip:${ip}`, 5, 60 * 60);

    const genericFailure = "We couldn't create an account with those details.";

    // Refuse emails that already have a newsroom profile, so nobody can register
    // their way into an existing (possibly privileged) profile.
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${input.email}`)
      .limit(1);
    if (existing) {
      throw new ActionError(genericFailure);
    }

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { name: input.name } },
    });

    // When an auth account already exists, Supabase returns a user with no
    // identities instead of an error (to prevent enumeration). Treat it the same.
    if (error || !data.user || data.user.identities?.length === 0) {
      if (error && error.code !== "user_already_exists") {
        console.error("[register] signUp failed:", error.code, error.message);
      }
      throw new ActionError(error?.code === "weak_password" ? error.message : genericFailure);
    }

    await db
      .insert(users)
      .values({
        authUserId: data.user.id,
        name: input.name,
        email: input.email,
        role: "MEMBER",
        unitId: null,
      })
      .onConflictDoNothing();

    if (!data.session) {
      // Email confirmation is on: no session until the link is clicked.
      return {
        success: true,
        message: "Account created. Check your inbox to confirm your email, then sign in.",
      };
    }
  } catch (error) {
    return toActionFailure(error, "register");
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/**
 * One-click sign-in for portfolio visitors. Only works when DEMO_MODE=true and
 * DEMO_PASSWORD is set on the server; the password never reaches the browser.
 */
export async function demoLogin(rawRole: unknown): Promise<ActionResult> {
  try {
    if (!isDemoModeEnabled()) {
      throw new ActionError("Demo access is not enabled on this deployment.");
    }

    const role = DemoRoleSchema.parse(rawRole);
    const account = DEMO_LOGIN_ACCOUNTS.find((a) => a.role === role);
    if (!account) {
      throw new ActionError("Unknown demo role.");
    }

    const ip = await getClientIp();
    await assertRateLimit(`demo:ip:${ip}`, 20, 15 * 60);

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: account.email,
      password: process.env.DEMO_PASSWORD!,
    });

    if (error) {
      console.error("[demoLogin] demo sign-in failed:", error.code, error.message);
      throw new ActionError("The demo account is temporarily unavailable.");
    }
  } catch (error) {
    return toActionFailure(error, "demoLogin");
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
