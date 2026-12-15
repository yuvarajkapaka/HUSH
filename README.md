# Hush

Ad-free music for you and your friends, running on your own laptop. Search, play at the best quality YouTube offers, build playlists, save songs for offline, and **Jam**: listen together in sync from different phones.

- **Audio:** Opus ~160 kbps (YouTube format 251), falling back to AAC 128 kbps (140) on browsers without Opus (older iPhones). Never transcoded to MP3.
- **Catalogue:** Spotify (search, albums, artwork, radio, playlist import). Each Spotify song is matched to its YouTube audio by ISRC, then title, artist and duration (±12 s); covers, live versions and remixes are rejected. While Spotify is unavailable (no keys yet, no Premium, an outage), Hush quietly uses YouTube Music and switches back by itself.
- **Audio:** JioSaavn first: official releases as **320 kbps AAC**, starting in under a second. A song is used only when title, artist and length (±4 s) match and it isn't a remix, live or lofi variant. Everything else comes from YouTube (Opus/AAC via yt-dlp). Uses jiosaavn.com's own web API, not an official public one, so it may stop working without notice; Hush then just uses YouTube. `JIOSAAVN=off` in `.env` turns it off.
- **Jam:** a 6-letter room code or QR. The server keeps the clock, and every phone corrects its own drift every 2 seconds, so you all hear the same second of the same song.

---

## 1. Setup (once)

You need **Node 20+**, **Python 3**, **yt-dlp** and **Deno** (yt-dlp uses Deno to read YouTube's player).

```bash
# Windows
winget install DenoLand.Deno
python -m pip install -U "yt-dlp[default]"

# macOS
brew install deno node python
python3 -m pip install -U "yt-dlp[default]"
```

Then, in this folder:

```bash
cp .env.example .env      # Windows PowerShell: copy .env.example .env
npm run setup             # installs packages and creates the database
```

**Invite code:** leave `INVITE_CODE` in `.env` empty. Hush makes a fresh random code, like `K7QM-X2PD-R9TW`, every time it starts. (Set your own text there if you'd rather have a fixed code.)

## 2. Run it

**While developing** (hot reload, on your laptop):

```bash
npm run dev
```

Open http://localhost:5190. Phones on the same Wi-Fi can use `http://<your-laptop-ip>:5190`.

**For friends** (the fast, optimised build):

```bash
npm run serve             # builds the app, then serves everything on http://localhost:3001
```

The terminal shows this run's **invite code** (it's also saved in `server/invite-code.txt`). Each device enters it once. A restart makes a new code for new people, but anyone already in stays in. To sign everyone out, delete `server/.session-secret` and restart. Friends can also get a link that fills the code in for them: `https://<your-link>/invite?code=K7QM-X2PD-R9TW`.

## 3. Share it over the internet (free, no router setup)

Use a [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/). You don't need an account or open ports, and it gives you HTTPS, which phones need for lock-screen controls and "Add to Home Screen".

```bash
# install once
winget install Cloudflare.cloudflared     # Windows
brew install cloudflared                  # macOS

# with `npm run serve` running in another terminal:
cloudflared tunnel --url http://localhost:3001
```

It prints a link like `https://random-words.trycloudflare.com`. Send it, plus the invite code, to your friends. The link changes each time you start the tunnel. For a fixed address, set up a named tunnel with a free Cloudflare account.

**On phones:** open the link → Share → **Add to Home Screen**. Hush then opens full-screen like an app.

### Fixed link and the Android app (Tailscale Funnel)

Tailscale Funnel gives this laptop a link that never changes, like `https://<machine>.<tailnet>.ts.net` (see `tailscale status`). The Android app opens exactly that link, so set it up before you share the APK.

```bash
# once: Tailscale is installed and signed in; also turn Funnel on for your account (link printed by the next command)
tailscale funnel --bg 3001      # keeps running in the background, survives restarts
npm run serve                   # Hush itself; the APK needs this running
```

**Hush.apk** (in this folder) is a ~500 KB Android app that opens the link above full screen. It runs on Chrome's engine, so background play, lock-screen controls and downloads work like the web app. Send the file to friends; they allow "install unknown apps" once, then enter the invite code on first launch. Jam links (`…/jam/CODE`) open straight in the app.

- Build for your link: `powershell -File android\build.ps1 -HushHost <machine>.<tailnet>.ts.net`. The address is saved in the gitignored `android/local.properties`, so later rebuilds can skip `-HushHost`. Bump `versionCode` in `android/app/build.gradle` first when sharing an update.
- **Back up `android/hush-release.jks` and `android/keystore.properties`.** They sign the app; without them, phones won't accept updates and friends would have to uninstall first. They're gitignored, so they exist only on this laptop.
- The server publishes `/.well-known/assetlinks.json` (from `android/assetlinks.json`); that's what lets Android drop the browser bar.

## 3b. Host it on Render (laptop can be off)

Hush runs free on **Render** as a Docker web service (`render.yaml`), so it works when your computer is off.

1. On huggingface.co (free account): create a **Write** access token (Settings → Access Tokens). It's only used for the backup.
2. Optional, once: copy your current data (accounts, playlists, history) into the backup:
   `powershell -ExecutionPolicy Bypass -File deploy\seed-data.ps1`
3. Sign in to render.com with GitHub, open `https://render.com/deploy?repo=https://github.com/<you>/HUSH`, paste the token as `HF_TOKEN`, and click **Deploy Blueprint**. Render rebuilds on every push to GitHub.

The invite code is in the service's **Logs** (new on every start), or set a fixed one with an `INVITE_CODE` environment variable.

**How data survives:** Render's free disk is wiped on restart, so the database and sign-in secret are saved to a **private** Hugging Face dataset (`<username>/hush-data`) every 3 minutes when they change and on shutdown, and restored on start. **Free services sleep** after about 15 minutes without visitors; the next visit wakes it in about a minute. YouTube often blocks cloud servers, so songs not on JioSaavn may fail there. (The same image also runs as a Hugging Face Docker Space, which now needs HF PRO: `deploy\push-to-hf.ps1`.)

## 4. Spotify catalogue

1. Go to https://developer.spotify.com/dashboard → **Create app** (any name; redirect URI `http://127.0.0.1:3001` and "Web API").
2. Copy the **Client ID** and **Client secret** into `.env`:
   ```
   SPOTIFY_CLIENT_ID=...
   SPOTIFY_CLIENT_SECRET=...
   ```
3. Restart.

**Spotify requires Premium:** it only serves its catalogue to apps whose owner has an active Premium subscription, and a change can take a few hours to apply. Until then, Search shows a small note and uses YouTube Music. Hush checks Spotify again every few minutes and moves over on its own. Playlist import works either way, even with no keys: if Spotify's API refuses, Hush reads the playlist's public page (public playlists only, up to 100 songs) and fetches each song's own cover.

Spotify only supplies song information. Its API has no audio, so playback always comes from YouTube.

## 5. Keeping it working

YouTube changes often. When songs stop starting (the app shows a calm "new songs may be slow" banner), update yt-dlp:

```bash
npm run update:ytdlp
```

## Good to know

| | |
|---|---|
| Audio cache | `server/cache/`, up to 5 GB (`CACHE_MAX_GB`). The least recently played songs are deleted first. Songs stream while they download: a new song takes ~5 s to start (a warm yt-dlp helper skips Python start-up; the top search result is prepared before you tap it), and replays are instant. |
| Offline | Download any playlist, album or Liked songs to the phone (the ⬇ button). Downloads include lyrics and play with no connection. |
| Sound | Now Playing → sliders icon: 5-band EQ, presets, and "Even out volume" (compressor). iPhones skip EQ so lock-screen playback keeps working. |
| Lyrics | Synced lyrics from [LRCLIB](https://lrclib.net). Tap a line to jump to it. |
| Accounts | Pick a name and a 4–6 digit PIN. Log in on any phone (or after reinstalling) to get your likes, playlists and history back. Tap your avatar on Home to set or change the PIN, or log out. Five wrong PINs lock that account for 15 minutes. |
| Sleep timer | Now Playing → moon icon: 15–90 minutes or "end of this song". The music fades out, on your device only. |
| Keyboard | <kbd>Space</kbd>/<kbd>K</kbd> play/pause · <kbd>←</kbd>/<kbd>→</kbd> 5 seconds · <kbd>Shift</kbd>+<kbd>←</kbd>/<kbd>→</kbd> previous/next · <kbd>/</kbd> search · <kbd>Esc</kbd> close Now Playing |
| Limits | Per visitor: 60 searches/min, 300 audio requests/min, 40 new extractions/min, 10 wrong invite codes per 15 min. |
| Data | `server/hush.db` (SQLite). Accounts are just a name and colour; there are no passwords. Your identity is a random id kept in the browser. |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Server (3001) and client (5190) with hot reload |
| `npm run serve` | Build and run production on 3001 |
| `npm run build` / `npm start` | The two halves of `serve` |
| `npm run typecheck` | Strict TypeScript check of server and client |
| `powershell -File android\build.ps1` | Rebuild the Android app (`Hush.apk`) |
| `npm test` | Unit tests (song matching, byte ranges, lyrics, invite codes and redirects, PINs) |
| `npm run update:ytdlp` | Update yt-dlp |
| `npm run db:migrate` | Apply database migrations |

## Project layout

```
shared/types.ts          Track, RoomState and every socket event, shared by both sides
server/src/
  sources/               youtube.ts (youtubei.js + yt-dlp), spotify.ts, matcher.ts
  cache/                 stream-while-downloading cache with LRU eviction
  routes/                search, stream, library, imports, lyrics, health
  jam/                   rooms and the Socket.IO protocol
  lib/invite.ts          the invite gate
client/src/
  audio/                 audio engine (EQ, analyser, offline), Media Session
  jam/                   clock sync + drift correction
  stores/                Zustand stores (player, library, jam, downloads)
  screens/, components/  UI
```

Hush is for personal use with friends. Respect the terms of the services it talks to, and don't run it as a public service.
