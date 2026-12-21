import "server-only";

import { getSessionFromHeaders } from "@/server/auth/get-session";
import { headers } from "next/headers";
import { cache } from "react";

export const getServerSession = cache(async () => {
  return getSessionFromHeaders(await headers());
});

// Authoritative DB-backed session check for sensitive server pages (e.g. /admin).
export const getFreshServerSession = cache(async () => {
  return getSessionFromHeaders(await headers(), { disableCookieCache: true });
});
