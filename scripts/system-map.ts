// Regenerates the facts in docs/system-map/index.html (tables, FKs, tRPC
// procedures, pages, HTTP endpoints, notifications, emails, PostHog events,
// content-pilot) straight from the code, then prints what the hand-written
// NOTES block doesn't explain yet. Only the GENERATED block is rewritten.
//
//   pnpm system-map

import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");
const PILOT = path.resolve(ROOT, "../content-pilot");
const HTML = path.join(ROOT, "docs/system-map/index.html");
const START = "<!-- GENERATED:START -->";
const END = "<!-- GENERATED:END -->";

const require = createRequire(path.join(ROOT, "packages/trpc/package.json"));
const ts: typeof import("typescript") = require("typescript");

const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join("/");
const read = (abs: string) => readFileSync(abs, "utf8");

const walk = (dir: string, match: (f: string) => boolean, out: string[] = []): string[] => {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) continue;
    const abs = path.join(dir, name);
    if (statSync(abs).isDirectory()) walk(abs, match, out);
    else if (match(abs)) out.push(abs);
  }
  return out.sort();
};

const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;

/** First comment block of a file (// lines or a /** *\/ block), trimmed. */
const headerComment = (text: string) => {
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length && (lines[i]!.startsWith("import") || lines[i]!.trim() === "" || lines[i]!.startsWith('"use'))) {
    if (lines[i]!.startsWith("import") && !lines[i]!.includes(";") && !lines[i]!.includes(" from ")) {
      while (i < lines.length && !lines[i]!.includes(" from ")) i++;
    }
    i++;
  }
  for (; i < lines.length; i++) {
    const t = lines[i]!.trim();
    if (t.startsWith("//")) out.push(t.replace(/^\/\/\s?/, ""));
    else if (t.startsWith("/*") || t.startsWith("*")) out.push(t.replace(/^\/\*+\s?|\*\/$|^\*\s?/g, "").trim());
    else break;
  }
  return out.join(" ").replace(/\s+/g, " ").trim() || null;
};

const warnings: string[] = [];

// ─── Tables ────────────────────────────────────────────────────────

type Column = { name: string; type: string; pk?: boolean; notNull?: boolean; unique?: boolean; default?: boolean };
type Fk = { column: string; table: string; foreignColumn: string; onDelete: string };
type Table = {
  name: string;
  symbol: string;
  db: "hub" | "pilot";
  file: string;
  line: number;
  columns: Column[];
  pk: string[];
  fks: Fk[];
  uniques: string[];
  usedBy: string[];
};

const loadTables = async (schemaIndex: string, pkgJson: string, db: Table["db"]): Promise<Table[]> => {
  const req = createRequire(pkgJson);
  const pgCore = await import(pathToFileURL(req.resolve("drizzle-orm/pg-core")).href);
  const drizzle = await import(pathToFileURL(req.resolve("drizzle-orm")).href);
  const mod = await import(pathToFileURL(schemaIndex).href);
  const schemaDir = path.dirname(schemaIndex);
  const schemaFiles = walk(schemaDir, (f) => f.endsWith(".ts")).map((f) => ({ f, text: read(f) }));
  const tables: Table[] = [];
  for (const [symbol, value] of Object.entries(mod)) {
    if (!drizzle.is(value, pgCore.PgTable)) continue;
    const cfg = pgCore.getTableConfig(value);
    const decl = new RegExp(`export const ${symbol}\\s*=`);
    const hit = schemaFiles.find((s) => decl.test(s.text));
    const columns: Column[] = cfg.columns.map((c: any) => ({
      name: c.name,
      type: (c.getSQLType?.() ?? c.columnType ?? "").replace(/\(.*\)$/, (m: string) => (m.length < 12 ? m : "")),
      ...(c.primary ? { pk: true } : {}),
      ...(c.notNull ? { notNull: true } : {}),
      ...(c.isUnique ? { unique: true } : {}),
      ...(c.hasDefault ? { default: true } : {}),
    }));
    const pk = [
      ...cfg.columns.filter((c: any) => c.primary).map((c: any) => c.name),
      ...cfg.primaryKeys.flatMap((p: any) => p.columns.map((c: any) => c.name)),
    ];
    const fks: Fk[] = cfg.foreignKeys.map((fk: any) => {
      const ref = fk.reference();
      return {
        column: ref.columns.map((c: any) => c.name).join(","),
        table: pgCore.getTableConfig(ref.foreignTable).name,
        foreignColumn: ref.foreignColumns.map((c: any) => c.name).join(","),
        onDelete: fk.onDelete ?? "no action",
      };
    });
    const uniques = cfg.indexes
      .filter((i: any) => i.config.unique)
      .map((i: any) =>
        i.config.columns.map((c: any) => c?.name ?? "expr").join(", ") + (i.config.where ? " (partial)" : "")
      );
    tables.push({
      name: cfg.name,
      symbol,
      db,
      file: hit ? rel(hit.f) : rel(schemaIndex),
      line: hit ? lineOf(hit.text, hit.text.search(decl)) : 1,
      columns,
      pk,
      fks,
      uniques,
      usedBy: [],
    });
  }
  return tables.sort((a, b) => a.name.localeCompare(b.name));
};

/** Files that import a table's drizzle symbol from the schema package. */
const attachUsage = (tables: Table[], files: string[], importFrom: RegExp) => {
  const bySymbol = new Map(tables.map((t) => [t.symbol, t]));
  for (const f of files) {
    const text = read(f);
    for (const m of text.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
      if (!importFrom.test(m[2]!)) continue;
      for (const raw of m[1]!.split(",")) {
        const name = raw.trim().replace(/^type\s+/, "").split(/\s+as\s+/)[0]!.trim();
        const t = bySymbol.get(name);
        if (t && !t.usedBy.includes(rel(f))) t.usedBy.push(rel(f));
      }
    }
  }
};

// ─── tRPC (static parse, no env or DB needed) ─────────────────────

type Procedure = {
  path: string;
  kind: "query" | "mutation" | "subscription";
  builder: string;
  base: string;
  file: string;
  line: number;
  doc: string | null;
  tables: string[];
};

const ROUTERS = path.join(ROOT, "packages/trpc/src/routers");
const INIT = path.join(ROOT, "packages/trpc/src/init.ts");
const sourceCache = new Map<string, import("typescript").SourceFile>();
const sourceOf = (abs: string) => {
  let sf = sourceCache.get(abs);
  if (!sf) {
    sf = ts.createSourceFile(abs, read(abs), ts.ScriptTarget.Latest, true);
    sourceCache.set(abs, sf);
  }
  return sf;
};

const resolveImport = (fromFile: string, spec: string): string | null => {
  let base: string;
  if (spec.startsWith("@workspace/trpc/")) base = path.join(ROOT, "packages/trpc/src", spec.slice("@workspace/trpc/".length));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
};

/** Where a local name comes from: a top-level const in this file, or an import. */
const findBinding = (file: string, name: string): { file: string; init?: import("typescript").Expression } | null => {
  const sf = sourceOf(file);
  for (const st of sf.statements) {
    if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === name && d.initializer) return { file, init: d.initializer };
      }
    }
    if (ts.isImportDeclaration(st) && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings)) {
      for (const el of st.importClause.namedBindings.elements) {
        if (el.name.text !== name) continue;
        const target = resolveImport(file, (st.moduleSpecifier as import("typescript").StringLiteral).text);
        if (!target) return null;
        return findBinding(target, (el.propertyName ?? el.name).text);
      }
    }
  }
  return null;
};

/** Walk a builder chain (x.use().input()) down to its root identifier. */
const rootIdentifier = (expr: import("typescript").Expression): string | null => {
  let e: import("typescript").Expression = expr;
  while (true) {
    if (ts.isCallExpression(e)) e = e.expression;
    else if (ts.isPropertyAccessExpression(e)) e = e.expression;
    else if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e)) e = e.expression;
    else break;
  }
  return ts.isIdentifier(e) ? e.text : null;
};

/** Follow local procedure aliases (`const writeProcedure = inboxProcedure.use(...)`) to an init.ts builder. */
const baseBuilder = (file: string, name: string, depth = 0): string => {
  if (depth > 10) return name;
  const b = findBinding(file, name);
  if (!b?.init) return name;
  if (path.resolve(b.file) === INIT) return name;
  const next = rootIdentifier(b.init);
  return next && next !== name ? baseBuilder(b.file, next, depth + 1) : name;
};

const leadingDoc = (node: import("typescript").Node) => {
  const sf = node.getSourceFile();
  const ranges = ts.getLeadingCommentRanges(sf.text, node.getFullStart()) ?? [];
  const text = ranges
    .map((r) => sf.text.slice(r.pos, r.end))
    .join("\n")
    .split("\n")
    .map((l) => l.trim().replace(/^\/\*\*?|\*\/$|^\*\s?|^\/\/\s?/g, "").trim())
    .map((l) => l.replace(/─+/g, "").trim())
    .filter(Boolean)
    .join(" ");
  return text || null;
};

const schemaImports = (file: string) => {
  const names = new Set<string>();
  const text = read(file);
  for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']@workspace\/drizzle\/schema["']/g)) {
    for (const raw of m[1]!.split(",")) {
      const n = raw.trim().replace(/^type\s+/, "").split(/\s+as\s+/).pop()!.trim();
      if (n) names.add(n);
    }
  }
  return names;
};

const collectProcedures = (symbolToTable: Map<string, string>) => {
  const procedures: Procedure[] = [];
  const routerFiles = new Set<string>();

  const visitRouter = (file: string, expr: import("typescript").Expression, prefix: string) => {
    routerFiles.add(rel(file));
    if (ts.isIdentifier(expr)) {
      const b = findBinding(file, expr.text);
      if (b?.init) visitRouter(b.file, b.init, prefix);
      else warnings.push(`tRPC: can't resolve router ${expr.text} in ${rel(file)}`);
      return;
    }
    if (!ts.isCallExpression(expr) || !ts.isIdentifier(expr.expression) || expr.expression.text !== "createTRPCRouter") {
      warnings.push(`tRPC: unexpected router shape at ${rel(file)}:${lineOf(expr.getSourceFile().text, expr.getStart())}`);
      return;
    }
    const obj = expr.arguments[0];
    if (!obj || !ts.isObjectLiteralExpression(obj)) return;
    const schemaNames = schemaImports(file);
    for (const prop of obj.properties) {
      if (ts.isSpreadAssignment(prop)) {
        // ...stripeRouter._def.procedures
        const id = rootIdentifier(prop.expression);
        const b = id ? findBinding(file, id) : null;
        if (b?.init) visitRouter(b.file, b.init, prefix);
        continue;
      }
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = prop.name.getText().replace(/^["']|["']$/g, "");
      const full = prefix ? `${prefix}.${key}` : key;
      const init = prop.initializer;
      if (
        ts.isIdentifier(init) ||
        (ts.isCallExpression(init) && ts.isIdentifier(init.expression) && init.expression.text === "createTRPCRouter")
      ) {
        visitRouter(file, init, full);
        continue;
      }
      if (ts.isCallExpression(init) && ts.isPropertyAccessExpression(init.expression)) {
        const kind = init.expression.name.text;
        if (kind !== "query" && kind !== "mutation" && kind !== "subscription") {
          warnings.push(`tRPC: ${full} ends in .${kind}()`);
          continue;
        }
        const builder = rootIdentifier(init) ?? "?";
        const body = init.getText();
        const tables = [...schemaNames]
          .filter((n) => symbolToTable.has(n) && new RegExp(`\\b${n}\\b`).test(body))
          .map((n) => symbolToTable.get(n)!);
        const sf = prop.getSourceFile();
        procedures.push({
          path: full,
          kind,
          builder,
          base: baseBuilder(file, builder),
          file: rel(file),
          line: lineOf(sf.text, prop.getStart()),
          doc: leadingDoc(prop),
          tables: [...new Set(tables)],
        });
      }
    }
  };

  const app = path.join(ROUTERS, "_app.ts");
  const b = findBinding(app, "appRouter");
  if (b?.init) visitRouter(app, b.init, "");
  return { procedures, routerFiles: [...routerFiles].sort() };
};

// ─── Pages ─────────────────────────────────────────────────────────

type Page = {
  app: "hub" | "admin";
  url: string;
  file: string;
  groups: string[];
  doc: string | null;
  calls: string[];
  redirect: string | null;
};

const urlFromAppPath = (appDir: string, file: string) => {
  const parts = path.relative(appDir, path.dirname(file)).split(path.sep).filter(Boolean);
  const groups = parts.filter((p) => p.startsWith("(")).map((p) => p.slice(1, -1));
  const segs = parts.filter((p) => !p.startsWith("(") && !p.startsWith("@"));
  return { url: "/" + segs.join("/"), groups };
};

const TRPC_CALL = /trpc\.([a-zA-Z0-9_.]+?)\.(?:queryOptions|mutationOptions|infiniteQueryOptions|queryKey|pathKey|queryFilter|pathFilter|useQuery|useMutation)\b/g;

const localImports = (appRoot: string, file: string): string[] => {
  const out: string[] = [];
  for (const m of read(file).matchAll(/from\s*["'](@\/[^"']+|\.{1,2}\/[^"']+)["']/g)) {
    const spec = m[1]!;
    const base = spec.startsWith("@/") ? path.join(appRoot, spec.slice(2)) : path.resolve(path.dirname(file), spec);
    if (/components\/(ui|ds)\//.test(base)) continue;
    for (const c of [base, `${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
      if (existsSync(c) && statSync(c).isFile()) {
        out.push(c);
        break;
      }
    }
  }
  return out;
};

/** tRPC calls in a page and the local components it pulls in (3 levels). */
const callsFrom = (appRoot: string, file: string) => {
  const seen = new Set<string>();
  const calls = new Set<string>();
  let frontier = [file];
  for (let depth = 0; depth < 4 && frontier.length; depth++) {
    const next: string[] = [];
    for (const f of frontier) {
      if (seen.has(f)) continue;
      seen.add(f);
      for (const m of read(f).matchAll(TRPC_CALL)) calls.add(m[1]!);
      next.push(...localImports(appRoot, f));
    }
    frontier = next;
  }
  return [...calls].sort();
};

const collectPages = () => {
  const pages: Page[] = [];
  for (const app of ["hub", "admin"] as const) {
    const appRoot = path.join(ROOT, "apps", app);
    const appDir = path.join(appRoot, "app");
    for (const f of walk(appDir, (x) => /\/page\.tsx?$/.test(x))) {
      const { url, groups } = urlFromAppPath(appDir, f);
      const text = read(f);
      const redirect = /^\s*(?:return\s+)?(?:permanentRedirect|redirect)\(\s*["'`]([^"'`]+)/m.exec(text)?.[1] ?? null;
      pages.push({ app, url, file: rel(f), groups, doc: headerComment(text), calls: callsFrom(appRoot, f), redirect });
    }
  }
  return pages;
};

// ─── HTTP endpoints ────────────────────────────────────────────────

type Endpoint = { service: "api" | "hub" | "pilot"; methods: string[]; path: string; file: string; doc: string | null };

const collectEndpoints = (service: Endpoint["service"], appDir: string) => {
  const out: Endpoint[] = [];
  for (const f of walk(appDir, (x) => /\/route\.tsx?$/.test(x))) {
    const text = read(f);
    const methods = new Set<string>();
    for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\b/g)) methods.add(m[1]!);
    for (const m of text.matchAll(/export\s*\{([^}]*)\}/g))
      for (const part of m[1]!.split(",")) {
        const n = part.split(/\s+as\s+/).pop()!.trim();
        if (/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)$/.test(n)) methods.add(n);
      }
    for (const m of text.matchAll(/export\s+const\s*\{([^}]*)\}/g))
      for (const part of m[1]!.split(",")) {
        const n = part.split(":").pop()!.trim();
        if (/^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)$/.test(n)) methods.add(n);
      }
    const { url } = urlFromAppPath(appDir, f);
    out.push({ service, methods: [...methods], path: url, file: rel(f), doc: headerComment(text) });
  }
  return out;
};

// ─── Notifications, emails, PostHog ────────────────────────────────

const TRPC_SRC = path.join(ROOT, "packages/trpc/src");
const API_SRC = path.join(ROOT, "apps/api");
const codeFiles = [
  ...walk(TRPC_SRC, (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)),
  ...walk(API_SRC, (f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)),
  ...walk(path.join(ROOT, "packages/auth/src"), (f) => /\.tsx?$/.test(f)),
];

const collectNotifications = () => {
  const file = path.join(TRPC_SRC, "lib/notifications/templates.ts");
  const text = read(file);
  const types: { type: string; label: string; title: string | null; dedupe: string | null; line: number; triggers: { file: string; line: number }[] }[] = [];
  const re = /^\s*"([a-z]+\.[a-z_]+|test)":\s*template\(\s*"[^"]+",\s*"([^"]+)"/gm;
  const hits = [...text.matchAll(re)];
  hits.forEach((m, i) => {
    const chunk = text.slice(m.index!, hits[i + 1]?.index ?? text.length);
    types.push({
      type: m[1]!,
      label: m[2]!,
      title: /title:\s*(`[^`]*`|"[^"]*")/.exec(chunk)?.[1]?.slice(1, -1) ?? null,
      dedupe: /dedupeKey:\s*(`[^`]*`|"[^"]*")/.exec(chunk)?.[1]?.slice(1, -1) ?? null,
      line: lineOf(text, m.index!),
      triggers: [],
    });
  });
  const byType = new Map(types.map((t) => [t.type, t]));
  // Any file that uses the templates and names a type as a string literal
  // (direct lookup, ternary, or an alias like `const t = notificationTemplates`).
  for (const f of codeFiles) {
    if (f === file) continue;
    const src = read(f);
    if (!src.includes("notificationTemplates")) continue;
    for (const t of types) {
      const i = src.search(new RegExp(`["'\`]${t.type.replace(".", "\\.")}["'\`]`));
      if (i >= 0) t.triggers.push({ file: rel(f), line: lineOf(src, i) });
    }
  }
  return { file: rel(file), types };
};

const collectEmails = () => {
  const dir = path.join(ROOT, "packages/email/src/emails");
  return walk(dir, (f) => /\.tsx$/.test(f) && path.dirname(f) === dir).map((f) => {
    const id = path.basename(f, ".tsx");
    const text = read(f);
    const exported = /export\s+(?:default\s+)?(?:function|const)\s+([A-Z][A-Za-z0-9]+)/.exec(text)?.[1] ?? null;
    const sentFrom: { file: string; line: number }[] = [];
    const patterns = [new RegExp(`emails/${id}["']`)];
    if (exported) patterns.push(new RegExp(`\\b${exported}\\b`));
    for (const c of codeFiles) {
      const src = read(c);
      const idx = patterns.map((p) => src.search(p)).find((i) => i >= 0);
      if (idx !== undefined && idx >= 0) sentFrom.push({ file: rel(c), line: lineOf(src, idx) });
    }
    return { id, component: exported, file: rel(f), sentFrom };
  });
};

const collectPostHog = () => {
  const file = path.join(ROOT, "packages/posthog/src/events.ts");
  const text = read(file);
  const block = /interface PostHogEvents\s*\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? "";
  const events: { name: string; doc: string | null; props: string; line: number; firedFrom: { file: string; line: number }[] }[] = [];
  const re = /(?:\/\*\*\s*([\s\S]*?)\*\/\s*)?\n\s*([a-z_]+):\s*\{([\s\S]*?)\};/g;
  for (const m of block.matchAll(re)) {
    events.push({
      name: m[2]!,
      doc: m[1]?.replace(/\s*\*\s?/g, " ").trim() ?? null,
      props: m[3]!.replace(/\s+/g, " ").trim(),
      line: lineOf(text, text.indexOf(`${m[2]}:`)),
      firedFrom: [],
    });
  }
  const files = [...codeFiles, ...walk(path.join(ROOT, "apps/hub"), (f) => /\.tsx?$/.test(f))];
  for (const f of files) {
    const src = read(f);
    for (const e of events) {
      if (!/\b(capture|track)\(/.test(src)) continue;
      const i = src.search(new RegExp(`["']${e.name}["']`));
      if (i >= 0) e.firedFrom.push({ file: rel(f), line: lineOf(src, i) });
    }
  }
  if (existsSync(PILOT))
    for (const f of walk(path.join(PILOT, "src"), (x) => /\.tsx?$/.test(x) && !/\.test\./.test(x))) {
      const src = read(f);
      for (const e of events) {
        const i = src.search(new RegExp(`["']${e.name}["']`));
        if (i >= 0 && e.name.startsWith("mcp_")) e.firedFrom.push({ file: "../content-pilot/" + path.relative(PILOT, f), line: lineOf(src, i) });
      }
    }
  return { file: rel(file), events };
};

// ─── content-pilot ─────────────────────────────────────────────────

const collectPilot = async () => {
  if (!existsSync(PILOT)) return null;
  const pilotRel = (abs: string) => "../content-pilot/" + path.relative(PILOT, abs).split(path.sep).join("/");
  const tables = await loadTables(path.join(PILOT, "src/db/schema.ts"), path.join(PILOT, "package.json"), "pilot");
  const pilotFiles = walk(path.join(PILOT, "src"), (f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  attachUsage(tables, pilotFiles, /db\/schema|\.\/schema/);
  for (const t of tables) {
    t.file = pilotRel(path.join(ROOT, t.file));
    t.usedBy = t.usedBy.map((u) => pilotRel(path.join(ROOT, u)));
  }
  const endpoints = collectEndpoints("pilot", path.join(PILOT, "src/app")).map((e) => ({ ...e, file: pilotRel(path.join(ROOT, e.file)) }));
  const tools: { name: string; title: string | null; description: string | null; file: string; line: number }[] = [];
  for (const f of walk(path.join(PILOT, "src/mcp"), (x) => /\.ts$/.test(x) && !/\.test\./.test(x))) {
    const src = read(f);
    for (const m of src.matchAll(/registerTool\(\s*['"]([a-z_]+)['"]\s*,\s*\{([\s\S]*?)inputSchema/g)) {
      const body = m[2]!;
      const str = (key: string) => {
        const r = new RegExp(`${key}:\\s*((?:'(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"|\`[^\`]*\`)(?:\\s*\\+\\s*(?:'(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"))*)`).exec(body);
        if (!r) return null;
        return [...r[1]!.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`([^`]*)`/g)]
          .map((x) => (x[1] ?? x[2] ?? x[3] ?? "").replace(/\\'/g, "'"))
          .join("");
      };
      tools.push({ name: m[1]!, title: str("title"), description: str("description"), file: pilotRel(f), line: lineOf(src, m.index!) });
    }
  }
  const migrations = walk(path.join(PILOT, "drizzle"), (f) => /\/\d{4}_[^/]+\.sql$/.test(f)).map((f) => path.basename(f, ".sql"));
  return { tables, endpoints, tools, latestMigration: migrations.at(-1) ?? null, migrationCount: migrations.length };
};

// ─── NOTES drift check ─────────────────────────────────────────────

const readNotes = (html: string): any => {
  const m = /<script id="notes">([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  const sandbox: { window: { NOTES?: unknown } } = { window: {} };
  vm.runInNewContext(m[1]!, sandbox);
  return sandbox.window.NOTES ?? null;
};

// ─── Main ──────────────────────────────────────────────────────────

const main = async () => {
  const hubTables = await loadTables(
    path.join(ROOT, "packages/drizzle/src/schema/index.ts"),
    path.join(ROOT, "packages/drizzle/package.json"),
    "hub"
  );
  const consumerFiles = [
    ...codeFiles,
    ...walk(path.join(ROOT, "apps/hub"), (f) => /\.tsx?$/.test(f)),
    ...walk(path.join(ROOT, "apps/admin"), (f) => /\.tsx?$/.test(f)),
  ];
  attachUsage(hubTables, consumerFiles, /^@workspace\/drizzle\/(schema|index)$/);

  const symbolToTable = new Map(hubTables.map((t) => [t.symbol, t.name]));
  const { procedures, routerFiles } = collectProcedures(symbolToTable);
  const pages = collectPages();
  const endpoints = [
    ...collectEndpoints("api", path.join(ROOT, "apps/api/app")),
    ...collectEndpoints("hub", path.join(ROOT, "apps/hub/app")),
  ];
  const notifications = collectNotifications();
  const emails = collectEmails();
  const posthog = collectPostHog();
  const pilot = await collectPilot();
  if (!pilot) warnings.push("content-pilot repo not found next to Portfolio; pilot data kept from the last run");

  const migrations = walk(path.join(ROOT, "packages/drizzle/drizzle"), (f) => /\/\d{4}_[^/]+\.sql$/.test(f)).map((f) =>
    path.basename(f, ".sql")
  );

  const html = read(HTML);
  const prev = (() => {
    const m = /<script id="generated" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
    try {
      return m ? JSON.parse(m[1]!) : null;
    } catch {
      return null;
    }
  })();

  const data = {
    generatedAt: new Date().toISOString(),
    repoRoot: ROOT,
    pilotRoot: PILOT,
    migrations: { latest: migrations.at(-1) ?? null, count: migrations.length, dir: "packages/drizzle/drizzle" },
    tables: hubTables,
    procedures,
    routerFiles,
    pages,
    endpoints,
    notifications,
    emails,
    posthog,
    pilot: pilot ?? prev?.pilot ?? null,
  };

  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const block = `${START}\n<script id="generated" type="application/json">${json}</script>\n${END}`;
  const s = html.indexOf(START);
  const e = html.indexOf(END);
  if (s < 0 || e < 0) throw new Error(`Markers ${START} / ${END} missing in ${rel(HTML)}`);
  writeFileSync(HTML, html.slice(0, s) + block + html.slice(e + END.length));

  // Drift: facts with no hand-written explanation, and notes about things that are gone.
  const notes = readNotes(html) ?? {};
  const missing = (label: string, ids: string[], known: Record<string, unknown> | undefined) => {
    const gone = ids.filter((id) => !known || !(id in known));
    if (gone.length) console.log(`\n${label} without notes (${gone.length}):\n  ${gone.join("\n  ")}`);
    return gone.length;
  };
  const dead = (label: string, keys: string[], ids: Set<string>) => {
    const d = keys.filter((k) => !ids.has(k));
    if (d.length) console.log(`\n${label} notes pointing at nothing (${d.length}):\n  ${d.join("\n  ")}`);
    return d.length;
  };
  const allTables = [...hubTables, ...(data.pilot?.tables ?? [])];
  const tableIds = allTables.map((t: Table) => (t.db === "pilot" ? `pilot.${t.name}` : t.name));
  let drift = 0;
  drift += missing("Tables", tableIds, notes.tables);
  drift += missing("Notification types", notifications.types.map((t) => t.type), notes.notifications);
  drift += missing("Endpoints", [...new Set([...endpoints, ...(data.pilot?.endpoints ?? [])].map((e: Endpoint) => e.path))], notes.endpoints);
  const featurePages = new Set<string>((notes.features ?? []).flatMap((f: any) => [...(f.pages ?? []), ...(f.variants ?? []).flatMap((v: any) => v.pages ?? [])]));
  const pageGone = pages.filter((p) => !p.redirect && !featurePages.has(p.url) && !(notes.pageNotes && p.url in notes.pageNotes)).map((p) => `${p.app} ${p.url}`);
  if (pageGone.length) console.log(`\nPages no feature guide or pageNotes explains (${pageGone.length}):\n  ${pageGone.join("\n  ")}`);
  drift += pageGone.length;
  const featureRefs = new Set<string>();
  for (const f of notes.features ?? []) for (const p of f.procedures ?? []) featureRefs.add(p);
  const routers = [...new Set(procedures.map((p) => p.path.split(".").slice(0, p.path.startsWith("cms.") || p.path.startsWith("project.business") ? 2 : 1).join(".")))];
  const coveredRouters = routers.filter((r) => [...featureRefs].some((p) => p === r || p.startsWith(`${r}.`)));
  const uncoveredRouters = routers.filter((r) => !coveredRouters.includes(r));
  if (uncoveredRouters.length) console.log(`\nRouters no feature guide mentions (${uncoveredRouters.length}):\n  ${uncoveredRouters.join("\n  ")}`);
  drift += uncoveredRouters.length;
  const procPrefixes = new Set(procedures.flatMap((p) => p.path.split(".").map((_, i, a) => a.slice(0, i + 1).join("."))));
  drift += dead("Feature procedure", [...featureRefs], procPrefixes);
  drift += dead("Table", Object.keys(notes.tables ?? {}), new Set(tableIds));
  drift += dead("Notification", Object.keys(notes.notifications ?? {}), new Set(notifications.types.map((t) => t.type)));
  const fileRefs = new Set<string>();
  const scan = (v: unknown) => {
    if (typeof v === "string" && /^(\.\.\/content-pilot\/)?(apps|packages|scripts|src|docs)\/[\w./\-\[\]()@]+\.(tsx?|js|json|css|md)$/.test(v)) fileRefs.add(v);
    else if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === "object") Object.values(v).forEach(scan);
  };
  scan(notes);
  const deadFiles = [...fileRefs].filter((f) => !existsSync(path.resolve(ROOT, f)));
  if (deadFiles.length) console.log(`\nFile paths in notes that don't exist (${deadFiles.length}):\n  ${deadFiles.join("\n  ")}`);
  drift += deadFiles.length;

  for (const w of warnings) console.log(`warn: ${w}`);
  const fkCount = hubTables.reduce((n, t) => n + t.fks.length, 0);
  console.log(
    `\nsystem-map: ${hubTables.length} hub tables (${fkCount} FKs, ${data.migrations.latest}), ${procedures.length} procedures in ${routers.length} routers, ` +
      `${pages.length} pages, ${endpoints.length} endpoints, ${notifications.types.length} notification types, ${emails.length} emails` +
      (data.pilot ? `, pilot: ${data.pilot.tables.length} tables / ${data.pilot.endpoints.length} endpoints / ${data.pilot.tools.length} MCP tools` : "") +
      `\n${drift ? `${drift} drift item(s) above` : "notes cover everything"}. Wrote ${rel(HTML)}`
  );
};

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
