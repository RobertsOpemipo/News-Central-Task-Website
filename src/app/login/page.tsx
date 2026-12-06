import type { Metadata } from "next";
import { DEMO_LOGIN_ACCOUNTS, isDemoModeEnabled } from "@/lib/demo";
import { LoginForm, type DemoOption } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  profile:
    "You're signed in, but your account has no newsroom profile yet. Sign in with another account or contact a managing editor.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  // Only names and labels go to the browser; credentials stay on the server.
  const demoOptions: DemoOption[] = isDemoModeEnabled()
    ? DEMO_LOGIN_ACCOUNTS.map(({ role, name, label, blurb }) => ({ role, name, label, blurb }))
    : [];

  return <LoginForm demoOptions={demoOptions} notice={reason && Object.hasOwn(NOTICES, reason) ? NOTICES[reason] : null} />;
}
