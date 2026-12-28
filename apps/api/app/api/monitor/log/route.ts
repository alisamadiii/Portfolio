import { NextResponse, type NextRequest } from "next/server";
import { lt, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@workspace/drizzle/pool";

import { hasBearer } from "@/lib/bearer";
import { monitorLog } from "@workspace/drizzle/schema";

const RETENTION_DAYS = 30;

const Body = z.object({
  rows: z
    .array(
      z.object({
        checkId: z.string(),
        name: z.string(),
        url: z.string().nullable(),
        ok: z.boolean(),
        httpStatus: z.number().int().nullable(),
        latencyMs: z.number().int().nullable(),
        detail: z.string().nullable(),
        probes: z
          .array(
            z.object({
              path: z.string(),
              status: z.number().int().nullable(),
              latencyMs: z.number(),
              error: z.string().optional(),
            })
          )
          .nullable(),
      })
    )
    .min(1)
    .max(100),
});

/**
 * Uptime monitor (Cloudflare Worker, apps/monitor) posts failing runs here;
 * the DB is private on the Coolify network, so the worker can't write it
 * directly. Auth: MONITOR_LOG_SECRET (the worker has the same value). Keeps 30 days.
 */
export async function POST(request: NextRequest) {
  if (!hasBearer(request, process.env.MONITOR_LOG_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  await db.insert(monitorLog).values(parsed.data.rows);
  await db.delete(monitorLog).where(lt(monitorLog.runAt, sql`now() - interval '${sql.raw(String(RETENTION_DAYS))} days'`));
  return NextResponse.json({ ok: true, inserted: parsed.data.rows.length });
}
