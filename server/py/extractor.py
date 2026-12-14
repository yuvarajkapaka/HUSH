"""Warm yt-dlp downloader for Hush.

Keeps yt_dlp imported so each song skips Python start-up (~2-4 s on Windows) and
downloads with yt-dlp's own downloader (YouTube checks things a plain HTTP client misses).
Protocol: one JSON object per line.
  in : {"id": 1, "videoId": "dQw4w9WgXcQ", "format": "opus" | "m4a", "dest": "C:/.../x.download"}
       {"cancel": 1}
  out: {"id": 1, "type": "info", "formatId": "251", "ext": "webm", "size": 3433755}
       {"id": 1, "type": "progress", "bytes": 123456}
       {"id": 1, "type": "done"} | {"id": 1, "type": "error", "error": "..."}
Exits when stdin closes.
"""
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import yt_dlp

VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
FORMATS = {"opus": "251/140/bestaudio", "m4a": "140/bestaudio[ext=m4a]/bestaudio"}
out_lock = threading.Lock()
cancelled = set()


class Cancelled(Exception):
    pass


class QuietLogger:
    def debug(self, msg):
        pass

    def info(self, msg):
        pass

    def warning(self, msg):
        pass

    def error(self, msg):
        pass


def send(obj):
    line = json.dumps(obj, separators=(",", ":"))
    with out_lock:
        sys.stdout.write(line + "\n")
        sys.stdout.flush()


def download(req):
    rid = req.get("id")
    vid = req.get("videoId", "")
    fmt = req.get("format", "opus")
    dest = req.get("dest", "")
    if (
        not isinstance(vid, str)
        or not VIDEO_ID.match(vid)
        or fmt not in FORMATS
        or not isinstance(dest, str)
        or not os.path.isabs(dest)
        or not dest.endswith(".download")
    ):
        return send({"id": rid, "type": "error", "error": "invalid request"})

    state = {"info": False, "last": 0.0}

    def hook(d):
        if rid in cancelled:
            raise Cancelled("aborted")
        if d.get("status") not in ("downloading", "finished"):
            return
        if not state["info"]:
            info = d.get("info_dict") or {}
            size = info.get("filesize")  # exact only; an estimate would break Range maths
            send({
                "id": rid,
                "type": "info",
                "formatId": str(info.get("format_id") or "?"),
                "ext": info.get("ext") or "webm",
                "size": size if isinstance(size, int) and size > 0 else None,
            })
            state["info"] = True
        now = time.monotonic()
        if d.get("status") == "finished" or now - state["last"] >= 0.1:
            state["last"] = now
            send({"id": rid, "type": "progress", "bytes": int(d.get("downloaded_bytes") or 0)})

    opts = {
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "logger": QuietLogger(),
        "format": FORMATS[fmt],
        "noplaylist": True,
        "outtmpl": {"default": dest.replace("%", "%%")},
        "nopart": True,
        "fixup": "never",
        "updatetime": False,
        "overwrites": True,
        "progress_hooks": [hook],
        # Only the plain https audio formats are used; HLS/DASH manifests just cost time.
        "extractor_args": {"youtube": {"skip": ["hls", "dash"]}},
    }
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            code = ydl.download(["https://www.youtube.com/watch?v=" + vid])
        if rid in cancelled:
            send({"id": rid, "type": "error", "error": "aborted"})
        elif code != 0 or not state["info"]:
            send({"id": rid, "type": "error", "error": "download failed"})
        else:
            send({"id": rid, "type": "done"})
    except Exception as e:  # noqa: BLE001 — every failure goes back to Node as text
        msg = "aborted" if rid in cancelled else str(e).replace("\n", " ")[:500]
        send({"id": rid, "type": "error", "error": msg})
    finally:
        cancelled.discard(rid)


def main():
    send({"ready": True, "version": yt_dlp.version.__version__})
    with ThreadPoolExecutor(max_workers=3) as pool:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
            except ValueError:
                continue
            if not isinstance(req, dict):
                continue
            if "cancel" in req:
                cancelled.add(req["cancel"])
            else:
                pool.submit(download, req)


if __name__ == "__main__":
    main()
