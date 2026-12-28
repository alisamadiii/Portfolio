/**
 * Applies pending SQL migrations from ./drizzle to DATABASE_URL.
 *
 * Runs when the api container starts on Coolify: the api build bundles this
 * file (`bundle:migrate` -> dist/migrate.mjs) and the Dockerfile CMD runs it
 * before the server, so deploying migrates the target DB — no SQL editor. Not
 * at build time: the DB is private on the Coolify network, which docker
 * build can't reach. Local workflow stays: edit schema
 * -> `pnpm db:generate` -> `pnpm db:migrate` (against the testing
 * DATABASE_URL) -> commit the generated drizzle/ files.
 *
 * Both existing DBs were baselined (0000_baseline marked as applied without
 * executing) since the schema predates the migration journal.
 */

import * as path from "path";
import { fileURLToPath } from "url";
import * as dotenv from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, "../.env") });

if (!process.env.DATABASE_URL) {
  console.error("[migrate] DATABASE_URL is not set");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

console.log("[migrate] applying pending migrations...");
await migrate(db, { migrationsFolder: path.resolve(here, "../drizzle") });
console.log("[migrate] up to date");
await pool.end();
process.exit(0);
