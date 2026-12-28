// Secrets set via `wrangler secret put` (local dev: .dev.vars) — not in
// wrangler.jsonc, so `wrangler types` can't generate them. Merged into the
// generated Env interface.
interface Env {
  COOLIFY_API_TOKEN: string;
  DISCORD_WEBHOOK_URL: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  /** Same value as the api's MONITOR_LOG_SECRET — failing runs are POSTed to
   *  MONITOR_LOG_URL, which writes the monitor_log table (src/dblog.ts). */
  MONITOR_LOG_SECRET: string;
  /** wrangler.jsonc var (add it after `wrangler types` regenerates Env). */
  MONITOR_LOG_URL: string;
}
