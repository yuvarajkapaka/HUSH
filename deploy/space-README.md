---
title: Hush
emoji: 🎧
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 7860
pinned: false
short_description: Ad-free music with friends, in sync.
---

# Hush

Personal music app for friends.

Settings → Variables and secrets:
- `HF_TOKEN` (secret, required): a write token. Keeps the database in a private dataset across restarts.
- `HUSH_BACKUP_REPO` (variable, optional): dataset to use, default `<you>/hush-data`.
- `INVITE_CODE` (secret, optional): a fixed invite code. Empty = a new code every start (see Logs).
- `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` (secrets, optional).
