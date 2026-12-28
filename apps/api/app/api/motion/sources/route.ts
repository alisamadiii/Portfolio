import { NextResponse, type NextRequest } from "next/server";
import { asc, desc, eq } from "drizzle-orm";

import { db } from "@workspace/drizzle/pool";

import { hasBearer } from "@/lib/bearer";
import { source, sourceFile } from "@workspace/drizzle/schema";

/**
 * Motion build feed: every animation source with its files, for
 * apps/motion/script/get-codes.ts (runs at motion build time). Premium
 * sources are included, so it is behind MOTION_BUILD_SECRET.
 */
export async function GET(request: NextRequest) {
  if (!hasBearer(request, process.env.MOTION_BUILD_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select({ source, file: sourceFile })
    .from(source)
    .leftJoin(sourceFile, eq(sourceFile.sourceId, source.id))
    .orderBy(asc(source.isPrivate), desc(source.createdAt));

  const order: (typeof source.$inferSelect)[] = [];
  const files = new Map<string, Map<string, typeof sourceFile.$inferSelect>>();
  for (const row of rows) {
    if (!files.has(row.source.id)) {
      files.set(row.source.id, new Map());
      order.push(row.source);
    }
    if (row.file) files.get(row.source.id)!.set(row.file.id, row.file);
  }

  return NextResponse.json({
    sources: order.map((s) => ({ ...s, files: [...files.get(s.id)!.values()] })),
  });
}
