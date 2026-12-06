import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { users, units } from "@/db/schema";
import type { Actor, Role } from "@/lib/permissions";

export interface CurrentUserProfile extends Actor {
  name: string;
  email: string;
  unitName: string;
}

/**
 * Resolve the signed-in user's application profile.
 *
 * Identity comes from `supabase.auth.getUser()`, which re-validates the session
 * with Supabase Auth (unlike `getSession()`, which trusts the cookie). The profile
 * row is then looked up by the immutable Supabase user id.
 *
 * Legacy rows created before `auth_user_id` existed are linked once, by email,
 * but only when Supabase has confirmed that the user owns that email address.
 * This stops someone from signing up as "editor@newsroom" and inheriting a
 * pre-existing admin profile.
 *
 * Wrapped in React `cache()` so layouts, pages, and actions in one request share
 * a single lookup.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUserProfile | null> => {
  const supabase = await createClient();
  const {
    data: { user: authUser },
    error,
  } = await supabase.auth.getUser();

  if (error || !authUser?.email) {
    return null;
  }

  const selection = {
    id: users.id,
    name: users.name,
    email: users.email,
    role: users.role,
    unitId: users.unitId,
    unitName: units.name,
  };

  let [row] = await db
    .select(selection)
    .from(users)
    .leftJoin(units, eq(users.unitId, units.id))
    .where(eq(users.authUserId, authUser.id))
    .limit(1);

  if (!row && authUser.email_confirmed_at) {
    const email = authUser.email.trim().toLowerCase();
    const linked = await db
      .update(users)
      .set({ authUserId: authUser.id })
      .where(and(sql`lower(${users.email}) = ${email}`, isNull(users.authUserId)))
      .returning({ id: users.id });

    if (linked.length > 0) {
      [row] = await db
        .select(selection)
        .from(users)
        .leftJoin(units, eq(users.unitId, units.id))
        .where(eq(users.authUserId, authUser.id))
        .limit(1);
    }
  }

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as Role,
    unitId: row.unitId,
    unitName: row.unitName ?? "General Newsroom",
  };
});

/** For server components: send unauthenticated visitors to the login page. */
export async function requireUser(): Promise<CurrentUserProfile> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?reason=profile");
  }
  return user;
}
