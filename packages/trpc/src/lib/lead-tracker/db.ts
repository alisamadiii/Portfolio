import { TRPCError } from "@trpc/server";
import { Pool, type QueryResultRow } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __leadTrackerPool: Pool | undefined;
}

export const LEAD_TRACKER_NOT_CONNECTED = "Lead Tracker is not connected.";

/**
 * Pool for lead-finder's Postgres (agency-toolkit, Coolify), a different
 * database from the hub's. Made on first use so an api without
 * LEAD_TRACKER_DATABASE_URL still boots; only Admin › Clients needs it.
 */
const pool = () => {
  const connectionString = process.env.LEAD_TRACKER_DATABASE_URL;
  if (!connectionString) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: LEAD_TRACKER_NOT_CONNECTED,
    });
  }
  globalThis.__leadTrackerPool ??= new Pool({ connectionString, max: 3 });
  return globalThis.__leadTrackerPool;
};

export const leadTrackerQuery = async <T extends QueryResultRow>(
  sql: string,
  params: unknown[] = []
) => {
  const result = await pool().query<T>(sql, params);
  return result.rows;
};
