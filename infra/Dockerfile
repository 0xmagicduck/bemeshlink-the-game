# syntax=docker/dockerfile:1
FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/client/package.json apps/client/
COPY apps/server/package.json apps/server/
COPY packages/content/package.json packages/content/
COPY packages/shared/package.json packages/shared/
RUN npm ci --no-audit --no-fund

FROM deps AS client
COPY tsconfig.json ./
COPY packages packages
COPY assets/brand assets/brand
COPY apps/client apps/client
RUN npm run build

FROM node:26-alpine AS server-deps
WORKDIR /app
COPY --from=deps /app ./
RUN rm -rf node_modules && npm ci --omit=dev --workspace @bml/server --include-workspace-root --no-audit --no-fund

# Node runs the TypeScript sources as they are.
FROM node:26-alpine AS server
WORKDIR /app
ENV NODE_ENV=production BML_HOST=0.0.0.0 BML_PORT=7410
COPY --from=server-deps /app/node_modules node_modules
COPY package.json ./
COPY packages packages
COPY apps/server apps/server
USER node
EXPOSE 7410
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s CMD ["wget", "-qO-", "http://127.0.0.1:7410/healthz"]
CMD ["node", "apps/server/src/main.ts"]

FROM caddy:2-alpine AS web
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=client /app/apps/client/dist /srv
# The binary carries a capability to bind port 80, which a container without privileges refuses to run.
RUN apk add --no-cache libcap-setcap && setcap -r /usr/bin/caddy && apk del libcap-setcap && chown -R 1000:1000 /data /config
USER 1000:1000
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s CMD ["wget", "-qO-", "http://127.0.0.1:8080/icon.svg"]
