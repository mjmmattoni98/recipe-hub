import "server-only";

import { auth } from "@/lib/auth";

export type GetSessionOptions = {
  disableCookieCache?: boolean;
  // For callers that can't set cookies. Renewing there would only move the
  // expiry in the database, and the browser's cookie would still run out.
  disableRefresh?: boolean;
};

export function getSessionFromHeaders(
  requestHeaders: Headers,
  options?: GetSessionOptions,
) {
  return auth.api.getSession({
    headers: requestHeaders,
    query: options,
  });
}
