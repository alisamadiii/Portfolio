// Validates update JSON files with the same schema the hub saves with.
// Usage (repo root): npx tsx .claude/skills/client-update/scripts/validate.ts <file.json> [...]
import { readFileSync } from "node:fs";

import { answeredCount, parseUpdateJson } from "../../../../packages/trpc/src/lib/client-updates-shared";

let failed = false;
for (const file of process.argv.slice(2)) {
  const result = parseUpdateJson(readFileSync(file, "utf8"));
  if ("error" in result) {
    failed = true;
    console.log(`FAIL ${file}\n  ${result.error}`);
    continue;
  }
  const { total } = answeredCount(result.data.sections, {});
  console.log(`OK   ${file}  (${result.data.sections.length} sections, ${total} questions)`);
}
process.exit(failed ? 1 : 0);
