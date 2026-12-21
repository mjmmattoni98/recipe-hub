import "server-only";

import { getFreshServerSession, getServerSession } from "@/server/auth/session";
import { redirect } from "next/navigation";

export async function requireServerSession(
  redirectTo?: string,
  options?: { fresh?: boolean },
) {
  const session = options?.fresh
    ? await getFreshServerSession()
    : await getServerSession();

  if (!session?.user) {
    const callback = redirectTo
      ? `?redirect=${encodeURIComponent(redirectTo)}`
      : "";
    redirect(`/sign-in${callback}`);
  }

  return session;
}
