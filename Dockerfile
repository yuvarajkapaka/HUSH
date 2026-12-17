# Hush on Hugging Face Spaces (Docker SDK). Also runs on any Docker host: docker build -t hush . && docker run -p 7860:7860 hush
FROM node:22-bookworm-slim

# Python + yt-dlp (YouTube fallback), the backup helper, ffmpeg, and build tools for better-sqlite3.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg ca-certificates make g++ \
 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/py \
 && /opt/py/bin/pip install --no-cache-dir -U "yt-dlp[default]" huggingface_hub
# Deno: yt-dlp needs it to solve YouTube's JavaScript challenges.
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

ENV PATH=/opt/py/bin:$PATH \
    NODE_ENV=production \
    PORT=7860 \
    DATABASE_URL=file:/app/data/hush.db \
    CACHE_DIR=/app/data/cache \
    CACHE_MAX_GB=8

# Spaces run as user 1000 ("node" in this image).
WORKDIR /app
RUN chown node:node /app
USER node

# Dependencies first, so code changes don't reinstall everything.
COPY --chown=node package.json package-lock.json ./
COPY --chown=node shared/package.json shared/
COPY --chown=node client/package.json client/
COPY --chown=node server/package.json server/prisma.config.ts server/
COPY --chown=node server/prisma server/prisma
# --include=dev: NODE_ENV=production would skip Vite and esbuild, which build the app and the server.
RUN npm ci --include=dev --no-audit --no-fund

COPY --chown=node . .
# The server is prebuilt to one JS file so a cold start doesn't compile TypeScript.
RUN npm run build -w client && npm run build -w server && mkdir -p /app/data

EXPOSE 7860
CMD ["sh", "deploy/start.sh"]
