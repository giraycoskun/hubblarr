FROM node:26.15.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM python:3.12-slim AS docs
WORKDIR /docs
ENV PIP_DISABLE_PIP_VERSION_CHECK=1
COPY mkdocs.yml requirements-docs.txt ./
COPY docs ./docs
RUN pip install --no-cache-dir -r requirements-docs.txt \
    && mkdocs build --strict --site-dir /docs-site

FROM node:26.15.1-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    HUBBLARR_DATA_DIR=/data \
    HUBBLARR_PORT=8787
COPY package.json package-lock.json ./
COPY LICENSE THIRD_PARTY_NOTICES.md ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=docs /docs-site ./dist/docs
RUN mkdir -p /data && chown -R node:node /app /data
USER node
EXPOSE 8787
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:8787/api/health >/dev/null || exit 1
CMD ["node", "dist/server/index.js"]
