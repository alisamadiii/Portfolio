import path from "node:path";
import { config } from "dotenv";

// Tests that touch the engine import the DB pool, which needs DATABASE_URL at
// import time. The api app's local .env (testing Neon branch) is the source.
config({ path: path.resolve(__dirname, "../../../../apps/api/.env") });
process.env.CHAT_EMAIL_DRY_RUN = "1";
