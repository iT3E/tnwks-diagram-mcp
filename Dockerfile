# The diagram server of the agents (README.md). Node, Debian's Chromium, the
# packages and the bundle of the coe-diagram kit of tnwks-coe (kit/, a copy at
# the commit in kit/COMMIT), and the MCP server in src/. Nothing downloads at
# run time, and the pod has no egress.
FROM docker.io/library/node:24.22.3-trixie-slim@sha256:4d00acb4bcc42c454c4eb801526f7ad7f772ea3bd4fd168c5cc2e384abcbb9d4

ARG VERSION=dev
ARG REVISION=unknown

LABEL org.opencontainers.image.title="tnwks-diagram-mcp" \
      org.opencontainers.image.description="Renders Excalidraw scenes to SVG and PNG with Excalidraw's own exporter, over MCP Streamable HTTP" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"

# Chromium for puppeteer-core (render.cjs), and the fonts of the PNG.
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-liberation \
 && rm -rf /var/lib/apt/lists/*

# The kit: the same install and bundle as draw.py setup, and its stamp (the
# sha256 of package.json, entry.js and package-lock.json, as draw.py makes it).
WORKDIR /app/kit
COPY kit/package.json kit/package-lock.json kit/entry.js kit/render.cjs kit/COMMIT ./
RUN npm ci --no-audit --no-fund --ignore-scripts \
 && node_modules/.bin/esbuild entry.js --bundle --format=iife --outfile=build/bundle.js \
      --loader:.woff2=file --loader:.ttf=file \
      '--define:process.env.NODE_ENV="production"' --log-level=error \
 && cat package.json entry.js package-lock.json | sha256sum | cut -d' ' -f1 > stamp \
 && npm cache clean --force && rm -rf /root/.npm

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force && rm -rf /root/.npm
COPY src/ ./src/

# The root file system can be read-only: the server writes only in /tmp.
ENV NODE_ENV=production \
    HOME=/tmp \
    CHROME=/usr/bin/chromium \
    VERSION=${VERSION}
USER 1000:1000
EXPOSE 8080
ENTRYPOINT []
CMD ["node", "src/serve.mjs"]
