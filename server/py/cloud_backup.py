"""Hush cloud backup for Hugging Face Spaces.

A free Space loses its disk whenever it restarts or wakes from sleep, so Hush keeps two files in a
PRIVATE Hugging Face dataset: the database (accounts, likes, playlists, history) and the secret that
signs "already invited" cookies. Nothing runs unless HF_TOKEN is set.

  python cloud_backup.py restore <db_path> <secret_path>   # on start, before the server opens the DB
  python cloud_backup.py upload <file> <name>              # name: hush.db or session-secret

The dataset is HUSH_BACKUP_REPO, or <your username>/hush-data by default. It is created private, and
uploads are refused if it is ever public, so the database can't leak.
"""

import os
import shutil
import sys
import tempfile

NAMES = ("hush.db", "session-secret")


def log(msg: str) -> None:
    print(f"[backup] {msg}", flush=True)


def connect():
    token = os.environ.get("HF_TOKEN", "").strip()
    if not token:
        return None, None
    from huggingface_hub import HfApi

    api = HfApi(token=token)
    repo = os.environ.get("HUSH_BACKUP_REPO", "").strip() or f"{api.whoami()['name']}/hush-data"
    api.create_repo(repo, repo_type="dataset", private=True, exist_ok=True)
    if not api.repo_info(repo, repo_type="dataset").private:
        raise SystemExit(f"[backup] {repo} is PUBLIC. Make it private on huggingface.co; backup is off until then.")
    return api, repo


def restore(db_path: str, secret_path: str) -> None:
    api, repo = connect()
    if api is None:
        log("HF_TOKEN not set: no backup, data lives only until the next restart")
        return
    from huggingface_hub import hf_hub_download

    try:
        from huggingface_hub.errors import EntryNotFoundError
    except ImportError:  # older huggingface_hub
        from huggingface_hub.utils import EntryNotFoundError

    targets = {"hush.db": db_path, "session-secret": secret_path}
    with tempfile.TemporaryDirectory() as tmp:
        for name, dest in targets.items():
            try:
                got = hf_hub_download(repo, name, repo_type="dataset", local_dir=tmp, token=api.token)
            except EntryNotFoundError:
                log(f"no {name} in {repo} yet (first start)")
                continue
            os.makedirs(os.path.dirname(os.path.abspath(dest)), exist_ok=True)
            shutil.copyfile(got, dest)
            if name == "session-secret":
                os.chmod(dest, 0o600)
            log(f"restored {name} ({os.path.getsize(dest)} bytes) from {repo}")


def upload(path: str, name: str) -> None:
    if name not in NAMES:
        raise SystemExit(f"[backup] refusing unknown file name {name!r}")
    api, repo = connect()
    if api is None:
        return
    api.upload_file(path_or_fileobj=path, path_in_repo=name, repo_id=repo, repo_type="dataset", commit_message=f"Backup {name}")
    # Keep only the latest copy, so the dataset doesn't grow with every snapshot.
    try:
        api.super_squash_history(repo_id=repo, repo_type="dataset")
    except Exception:  # noqa: BLE001 - an old client or a busy repo; the backup itself succeeded
        pass
    log(f"saved {name} ({os.path.getsize(path)} bytes) to {repo}")


if __name__ == "__main__":
    try:
        if len(sys.argv) == 4 and sys.argv[1] == "restore":
            restore(sys.argv[2], sys.argv[3])
        elif len(sys.argv) == 4 and sys.argv[1] == "upload":
            upload(sys.argv[2], sys.argv[3])
        else:
            raise SystemExit(__doc__)
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001 - report and let the caller decide
        log(f"failed: {type(exc).__name__}: {exc}")
        sys.exit(1)
