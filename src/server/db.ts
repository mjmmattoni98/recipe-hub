import { env } from "@/env";
import { PrismaPg } from "@prisma/adapter-pg";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";
import { PrismaClient } from "../../generated/prisma/client";

const createPrismaClient = () => {
  // Keep a small warm pool across normal browsing pauses (30s vs pg's 10s
  // default) and register it with Vercel Fluid Compute so idle connections are
  // closed cleanly before an instance is suspended.
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    idleTimeoutMillis: 30_000,
    max: 5,
    keepAlive: true,
  });
  attachDatabasePool(pool);

  const adapter = new PrismaPg(pool, { disposeExternalPool: true });

  return new PrismaClient({
    adapter,
  });
};

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db = globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") globalForPrisma.prisma = db;
