# syntax=docker/dockerfile:1
ARG NODE_IMAGE=node:24.22.3-bookworm-slim
ARG NGINX_IMAGE=nginx:1.28-alpine
FROM ${NODE_IMAGE} AS node-base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace

FROM node-base AS manifests
RUN corepack enable
ENV HUSKY=0 CI=true COREPACK_HOME=/opt/corepack
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/eslint-config/package.json packages/eslint-config/package.json
COPY packages/typescript-config/package.json packages/typescript-config/package.json

FROM manifests AS build
RUN pnpm install --frozen-lockfile --strict-peer-dependencies
COPY . .
RUN pnpm build:contracts

FROM build AS api-build
RUN pnpm --filter @corporate-web/api build

FROM build AS worker-build
RUN pnpm --filter @corporate-web/worker build

FROM build AS admin-build
ENV VITE_API_BASE_URL=/api/v1
RUN pnpm --filter @corporate-web/admin build

FROM build AS web-build
# These non-secret placeholders are only for Next build; localized routes are dynamic.
ENV NEXT_TELEMETRY_DISABLED=1 CMS_API_ORIGIN=http://127.0.0.1:4000 SITE_ORIGIN=https://site.example.invalid SITE_INDEXING_ENABLED=false PUBLIC_SUBMISSIONS_ENABLED=false
RUN pnpm --filter @corporate-web/web build

FROM manifests AS runtime-deps
# Production packages only. Native prebuilds are checked in the API target.
RUN pnpm --filter @corporate-web/api... --filter @corporate-web/worker... install --prod --frozen-lockfile --strict-peer-dependencies --ignore-scripts
COPY --from=build /workspace/packages/contracts/dist packages/contracts/dist

FROM node-base AS api
ENV NODE_ENV=production
COPY --from=runtime-deps --chown=node:node /workspace /workspace
COPY --from=api-build --chown=node:node /workspace/apps/api/dist apps/api/dist
WORKDIR /workspace/apps/api
USER node
RUN node --input-type=module -e 'import argon2 from "argon2"; import sharp from "sharp"; const h=await argon2.hash("build-probe"); if(!(await argon2.verify(h,"build-probe"))) process.exit(1); await sharp({create:{width:1,height:1,channels:3,background:"white"}}).png().toBuffer();'
EXPOSE 4000
CMD ["node", "dist/index.js"]

FROM node-base AS worker
ENV NODE_ENV=production
COPY --from=runtime-deps --chown=node:node /workspace /workspace
COPY --from=worker-build --chown=node:node /workspace/apps/worker/dist apps/worker/dist
WORKDIR /workspace/apps/worker
USER node
CMD ["node", "dist/index.js"]

# CLI and generated Prisma sources remain confined to the explicit operations image.
FROM api-build AS migrate
ENV NODE_ENV=production
RUN chown -R node:node /opt/corepack /workspace
USER node
WORKDIR /workspace/apps/api
CMD ["pnpm", "db:migrate:deploy"]

FROM node-base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=web-build --chown=node:node /workspace/apps/web/.next/standalone /workspace
COPY --from=web-build --chown=node:node /workspace/apps/web/.next/static /workspace/apps/web/.next/static
COPY --from=web-build --chown=node:node /workspace/apps/web/public /workspace/apps/web/public
WORKDIR /workspace/apps/web
USER node
EXPOSE 3000
CMD ["node", "server.js"]

FROM ${NGINX_IMAGE} AS admin
COPY deploy/nginx/admin.conf /etc/nginx/nginx.conf
COPY --from=admin-build /workspace/apps/admin/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]

FROM ${NGINX_IMAGE} AS edge
COPY deploy/nginx/edge.conf.template /etc/nginx/templates/default.conf.template
COPY deploy/nginx/proxy.conf /etc/nginx/proxy-corporate.conf
EXPOSE 8080 8443
