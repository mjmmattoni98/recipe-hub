import "server-only";

import { createHydrationHelpers } from "@trpc/react-query/rsc";
import { headers } from "next/headers";
import { cache } from "react";

import { createRscCaller, type RscRouter } from "@/server/api/rsc-router";
import { createTRPCContext } from "@/server/api/trpc";
import { getFreshServerSession, getServerSession } from "@/server/auth/session";
import { createQueryClient } from "./query-client";

/**
 * This wraps the `createTRPCContext` helper and provides the required context for the tRPC API when
 * handling a tRPC call from a React Server Component. It supplies `getServerSession` lazily so
 * public procedures that do not need auth skip session resolution, while procedures that do need
 * it still share one `React.cache` lookup per render.
 */
const createContext = cache(async () => {
  const heads = new Headers(await headers());
  heads.set("x-trpc-source", "rsc");

  return createTRPCContext({
    headers: heads,
    getSession: (options) =>
      options?.disableCookieCache
        ? getFreshServerSession()
        : getServerSession(),
  });
});

export const getQueryClient = cache(createQueryClient);
const caller = createRscCaller(createContext);

export const { trpc: api, HydrateClient } = createHydrationHelpers<RscRouter>(
  caller,
  getQueryClient,
);
