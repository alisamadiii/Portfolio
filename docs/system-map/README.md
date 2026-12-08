# System map

Open `index.html` in a browser. It documents the Client Hub and content-pilot: feature guides (step by step, with file paths), flows, the database map, pages, tRPC procedures, HTTP endpoints, notifications, background jobs.

- `pnpm system-map` regenerates the facts block (tables, procedures, pages, endpoints, notifications, emails, MCP tools) from the code. It reads content-pilot from `../content-pilot`.
- Explanations live in the `NOTES` block at the bottom of `index.html`. The generator never touches it.
- The generator prints a drift report: anything without notes, and notes pointing at files or ids that no longer exist. Keep it at zero.
