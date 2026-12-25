import "server-only";

import { getSessionFromHeaders } from "@/server/auth/get-session";
import { headers } from "next/headers";
import { cache } from "react";

// Page renders can't set cookies, so they leave renewal to the tRPC route
export const getServerSession = cache(async () => {
  return getSessionFromHeaders(await headers(), { disableRefresh: true });
});

// Authoritative DB-backed session check for sensitive server pages (e.g. /admin).
export const getFreshServerSession = cache(async () => {
  return getSessionFromHeaders(await headers(), {
    disableCookieCache: true,
    disableRefresh: true,
  });
});
