#!/bin/sh
# Container start: bring back the saved database (Hugging Face wipes the disk on restart),
# apply any new database changes, then run Hush. `exec` so Hush gets the stop signal and saves.
set -e
mkdir -p /app/data
cd /app/server
python3 py/cloud_backup.py restore /app/data/hush.db /app/server/.session-secret || echo "[backup] restore failed; starting with what's on disk"
npx prisma migrate deploy
# PO token server for YouTube (localhost only). Hush still runs if it fails to start.
if [ -f /opt/bgutil/build/main.js ]; then
  node /opt/bgutil/build/main.js --port 4416 &
  echo "[pot] token server starting (pid $!)"
fi
exec node --import tsx src/index.ts
