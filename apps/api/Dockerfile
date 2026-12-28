# syntax=docker/dockerfile:1
# Self-hosted (Coolify) build for the `api` app. Build context = monorepo ROOT.
FROM node:22-slim AS base
RUN corepack enable
WORKDIR /app

# 1. Prune workspace to just this app + its dependency graph
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.10.6 prune api --docker

# 2. Install (cached on lockfile) then build via turbo (^build compiles tsup packages first)
FROM base AS builder
COPY --from=pruner /app/out/json/ .
# --ignore-scripts: out/json has no src yet, so lifecycle scripts like
# package `prepare` scripts (tsup) would fail; turbo ^build compiles them later.
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
COPY --from=pruner /app/out/full/ .
RUN --mount=type=cache,id=turbo-api,target=/app/.turbo \
    --mount=type=cache,id=next-api,target=/app/apps/api/.next/cache \
    pnpm turbo build --filter=api

# 3. Minimal runtime from Next standalone output
FROM base AS runner
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=builder /app/apps/api/.next/standalone ./
COPY --from=builder /app/apps/api/.next/static ./apps/api/.next/static
# Standalone output excludes public/ — copy it so static files (leads.js, contact.js) serve.
COPY --from=builder /app/apps/api/public ./apps/api/public
# Migrations run at start, not build: the DB is private on the Coolify network.
# A failed migration stops the container, so Coolify keeps the old one serving.
COPY --from=builder /app/packages/drizzle/dist/migrate.mjs ./packages/drizzle/dist/migrate.mjs
COPY --from=builder /app/packages/drizzle/drizzle ./packages/drizzle/drizzle
EXPOSE 3000
CMD ["sh", "-c", "node packages/drizzle/dist/migrate.mjs && exec node apps/api/server.js"]
