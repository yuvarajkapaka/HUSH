#!/bin/sh
# Container start: bring back the saved database (Hugging Face wipes the disk on restart),
# apply any new database changes, then run Hush. `exec` so Hush gets the stop signal and saves.
set -e
mkdir -p /app/data
cd /app/server
python3 py/cloud_backup.py restore /app/data/hush.db /app/server/.session-secret || echo "[backup] restore failed; starting with what's on disk"
npx prisma migrate deploy
exec node --enable-source-maps dist/index.js
