# Pinned to a specific LTS patch for deterministic, auditable builds.
FROM node:20.18.1-alpine

WORKDIR /app

# Copy manifests first so the dependency layer is cached when only source
# changes. npm ci installs exactly the committed lockfile (reproducible build).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# Drop root: the official node image ships an unprivileged "node" user.
USER node

EXPOSE 3000

CMD ["node", "src/server.js"]
