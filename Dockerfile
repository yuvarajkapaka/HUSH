# Hush on Hugging Face Spaces (Docker SDK). Also runs on any Docker host: docker build -t hush . && docker run -p 7860:7860 hush
FROM node:22-bookworm-slim

# Python + yt-dlp (YouTube fallback), the backup helper, ffmpeg, and build tools for better-sqlite3.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg ca-certificates make g++ \
 && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/py \
 && /opt/py/bin/pip install --no-cache-dir -U "yt-dlp[default]" huggingface_hub "bgutil-ytdlp-pot-provider==2.0.2"
# Deno: yt-dlp needs it to solve YouTube's JavaScript challenges.
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno
# PO token server: cloud IPs get "Failed to extract any player response" from YouTube without one.
# The yt-dlp plugin above finds it on 127.0.0.1:4416 by itself.
COPY --from=brainicism/bgutil-ytdlp-pot-provider:2.0.2-node /app /opt/bgutil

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
# --include=dev: NODE_ENV=production would skip Vite (builds the app) and tsx (runs the server).
RUN npm ci --include=dev --no-audit --no-fund

COPY --chown=node . .
RUN npm run build -w client && mkdir -p /app/data

EXPOSE 7860
CMD ["sh", "deploy/start.sh"]
