# syntax=docker/dockerfile:1
# Self-hosted (Coolify) build for the alisamadii.com agency site (package "alisamadii-site").
# Build context = monorepo ROOT; Dockerfile path = apps/alisamadii-astro-project/Dockerfile.
# Pages are prerendered to static files; the @astrojs/node standalone server (server.mjs) serves them plus
# the on-demand /showcase routes and sitemap.xml.
# Runtime env (Coolify): SHOWCASE_R2_ENDPOINT, SHOWCASE_R2_ACCESS_KEY_ID, SHOWCASE_R2_SECRET_ACCESS_KEY,
# SHOWCASE_R2_BUCKET. Optional: PORT (default 4321).
FROM node:22-slim AS base
RUN corepack enable
WORKDIR /app

# 1. Prune the workspace to just this app + its dependency graph
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.10.6 prune alisamadii-site --docker

# 2. Install (cached on lockfile) then build via turbo
FROM base AS builder
COPY --from=pruner /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile
COPY --from=pruner /app/out/full/ .
RUN --mount=type=cache,id=turbo-alisamadii-site,target=/app/.turbo \
    pnpm turbo build --filter=alisamadii-site

# 3. Node runtime: the standalone server needs the built output + node_modules
FROM base AS runner
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
WORKDIR /app
COPY --from=builder /app ./
WORKDIR /app/apps/alisamadii-astro-project
EXPOSE 4321
CMD ["node", "./server.mjs"]
