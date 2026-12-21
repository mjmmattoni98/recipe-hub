import "server-only";

import { auth } from "@/lib/auth";

export type GetSessionOptions = {
  disableCookieCache?: boolean;
};

export function getSessionFromHeaders(
  requestHeaders: Headers,
  options?: GetSessionOptions,
) {
  return auth.api.getSession({
    headers: requestHeaders,
    ...(options?.disableCookieCache
      ? { query: { disableCookieCache: true } }
      : {}),
  });
}
