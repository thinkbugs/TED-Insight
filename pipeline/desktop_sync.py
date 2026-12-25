"""桌面端数据增量更新。

远端以静态站点的 data/update-manifest.json 为索引（每文件 size + sha256 前缀），
与内置内容包的 update-manifest.json 比对：只下载新增/变更文件到可写覆盖层
（state/overlay/data/...），相同则复用内置文件；支持删除过期覆盖文件并热刷新缓存。
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MANIFEST_URL = "https://callmind.yunti.uno/TED-Insight/data/update-manifest.json"
ALLOWED_PREFIX = "data/"
_LOCK = threading.RLock()
_STATUS = {
    "state": "idle", "progress": 0, "done": 0, "total": 0,
    "message": "", "error": "", "updated": 0, "bytes": 0,
    "remoteVersion": "", "finishedAt": 0,
}
_LAST_CHECK: dict | None = None
_LAST_CHECK_AT = 0.0
_CHECK_TTL = 120.0


def _base_data() -> Path:
    return Path(os.environ.get("TED_DATA_DIR") or (ROOT / "data"))


def _state_dir() -> Path:
    return Path(os.environ.get("TED_STATE_DIR") or _base_data())


def _overlay_dir() -> Path:
    return Path(os.environ.get("TED_OVERLAY_DIR") or (_state_dir() / "overlay"))


def _sync_state_path() -> Path:
    return _state_dir() / "sync-state.json"


def manifest_url() -> str:
    return os.environ.get("TED_UPDATE_MANIFEST_URL") or DEFAULT_MANIFEST_URL


def _http_get(url: str, timeout: float = 30.0) -> bytes:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "TED-Insight-Desktop/1.0", "Cache-Control": "no-cache"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 - 仅 http/https
        return r.read()


def _read_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return None


def _write_json_atomic(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def _safe_rel(rel: str) -> bool:
    if not rel.startswith(ALLOWED_PREFIX):
        return False
    return all(seg not in ("", ".", "..") for seg in rel.split("/"))


def _hash_prefix(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


def _load_state() -> dict:
    s = _read_json(_sync_state_path()) or {}
    if not isinstance(s.get("files"), dict):
        s["files"] = {}
    return s


def local_info() -> dict:
    base = _read_json(_base_data() / "update-manifest.json") or {}
    st = _load_state()
    overlay_dir = _overlay_dir()
    n_overlay = 0
    if overlay_dir.is_dir():
        for p in (overlay_dir / "data").rglob("*.json"):
            if p.is_file():
                n_overlay += 1
    return {
        "version": base.get("version", ""),
        "generatedAt": base.get("generatedAt", 0),
        "files": len(base.get("files", {})),
        "overlayVersion": st.get("remoteVersion", ""),
        "overlayFiles": n_overlay,
        "appliedAt": st.get("appliedAt", 0),
    }


def _compute_plan(remote: dict) -> dict:
    base = _read_json(_base_data() / "update-manifest.json") or {}
    base_files = base.get("files", {}) if isinstance(base.get("files"), dict) else {}
    remote_files = remote.get("files", {}) if isinstance(remote.get("files"), dict) else {}
    if not base_files:
        raise RuntimeError("当前内容包缺少 data/update-manifest.json，无法增量同步")
    state = _load_state()
    overlay_dir = _overlay_dir()
    kept: dict[str, dict] = {}
    downloads: list[dict] = []
    prunes: list[str] = []

    for rel, meta in remote_files.items():
        if not isinstance(meta, dict) or not _safe_rel(rel):
            continue
        size = int(meta.get("s") or 0)
        h = str(meta.get("h") or "")
        bm = base_files.get(rel) or {}
        ov_file = overlay_dir / rel
        if int(bm.get("s") or -1) == size and str(bm.get("h") or "") == h:
            # 与内置内容包一致：不需要覆盖层文件
            if ov_file.exists() or rel in state["files"]:
                prunes.append(rel)
            continue
        prev = state["files"].get(rel) or {}
        if (
            ov_file.is_file()
            and ov_file.stat().st_size == size
            and str(prev.get("h") or "") == h
        ):
            kept[rel] = {"s": size, "h": h}
            continue
        downloads.append({"path": rel, "s": size, "h": h})

    # 覆盖层中已不被远端清单包含的旧文件：移除，回退到内置内容
    for rel in state["files"].keys():
        if rel not in remote_files and (rel not in prunes):
            prunes.append(rel)
    kept = {k: v for k, v in kept.items() if k not in prunes}

    return {
        "downloads": downloads,
        "prunes": prunes,
        "kept": kept,
        "bytes": sum(d["s"] for d in downloads),
        "base": base,
        "remote": remote,
    }


def check(force: bool = False) -> dict:
    global _LAST_CHECK, _LAST_CHECK_AT
    with _LOCK:
        if not force and _LAST_CHECK is not None and (time.time() - _LAST_CHECK_AT) < _CHECK_TTL:
            return dict(_LAST_CHECK)
    url = manifest_url()
    try:
        raw = _http_get(url, timeout=20)
        remote = json.loads(raw.decode("utf-8"))
        if not isinstance(remote, dict) or remote.get("schema") != 1:
            raise RuntimeError("远端清单格式不支持")
        plan = _compute_plan(remote)
    except Exception as e:  # noqa: BLE001
        return {
            "ok": False,
            "error": f"检查更新失败：{str(e)[:200]}",
            "manifestUrl": url,
            "local": local_info(),
        }
    res = {
        "ok": True,
        "manifestUrl": url,
        "baseUrl": remote.get("baseUrl") or url.rsplit("/data/", 1)[0] + "/",
        "local": local_info(),
        "remote": {
            "version": remote.get("version", ""),
            "generatedAt": remote.get("generatedAt", 0),
            "files": len(remote.get("files", {})),
            "talks": (remote.get("counts") or {}).get("talks", 0),
        },
        "updateAvailable": bool(plan["downloads"] or plan["prunes"]),
        "changes": len(plan["downloads"]),
        "prunes": len(plan["prunes"]),
        "bytes": plan["bytes"],
    }
    with _LOCK:
        _LAST_CHECK = dict(res)
        _LAST_CHECK_AT = time.time()
    return res


def _download_one(url: str, meta: dict, overlay_dir: Path) -> tuple[str, int]:
    last_err: Exception | None = None
    for _attempt in range(3):
        try:
            data = _http_get(url, timeout=45)
            if len(data) != int(meta["s"]):
                raise RuntimeError(f"大小不一致 {len(data)} != {meta['s']}")
            if _hash_prefix(data) != meta["h"]:
                raise RuntimeError("sha256 校验失败")
            target = overlay_dir / meta["path"]
            target.parent.mkdir(parents=True, exist_ok=True)
            tmp = target.with_name(target.name + ".part")
            tmp.write_bytes(data)
            os.replace(tmp, target)
            return meta["path"], len(data)
        except Exception as e:  # noqa: BLE001
            last_err = e
            time.sleep(0.4)
    raise RuntimeError(f"{meta['path']}: {last_err}")


def _prune(overlay_dir: Path, rels: list[str]) -> None:
    for rel in rels:
        p = overlay_dir / rel
        try:
            if p.is_file():
                p.unlink()
            parent = p.parent
            while parent != overlay_dir and overlay_dir in parent.parents:
                try:
                    parent.rmdir()
                except OSError:
                    break
                parent = parent.parent
        except Exception:  # noqa: BLE001
            pass


def _clear_caches() -> None:
    try:
        from pipeline import insight as INS
        INS._CATALOG = None  # type: ignore[attr-defined]
        INS._CAT_BY_ID = None  # type: ignore[attr-defined]
        INS._I18N = None  # type: ignore[attr-defined]
        INS._TITLE_MT = None  # type: ignore[attr-defined]
        INS._THUMBS = None  # type: ignore[attr-defined]
        try:
            INS._CTX = None  # type: ignore[attr-defined]
        except Exception:  # noqa: BLE001
            pass
    except Exception:  # noqa: BLE001
        pass
    try:
        from pipeline import thumbs as TH
        TH._CACHE = None  # type: ignore[attr-defined]
    except Exception:  # noqa: BLE001
        pass


def _set_status(**kw) -> None:
    with _LOCK:
        _STATUS.update(kw)


def status() -> dict:
    with _LOCK:
        out = dict(_STATUS)
    out["local"] = local_info()
    out["manifestUrl"] = manifest_url()
    return out


def _apply_worker() -> None:
    global _LAST_CHECK, _LAST_CHECK_AT
    try:
        _set_status(state="checking", progress=0, done=0, total=0, message="正在检查远端数据…", error="")
        url = manifest_url()
        remote = json.loads(_http_get(url, timeout=20).decode("utf-8"))
        if not isinstance(remote, dict) or remote.get("schema") != 1:
            raise RuntimeError("远端清单格式不支持")
        base_url = (remote.get("baseUrl") or (url.rsplit("/data/", 1)[0] + "/")).rstrip("/") + "/"
        plan = _compute_plan(remote)
        downloads = plan["downloads"]
        total = len(downloads)
        _set_status(
            state="downloading" if total else "applying",
            total=total, done=0, progress=0,
            message=f"正在下载 {total} 个变更文件…" if total else "正在应用更新…",
            remoteVersion=str(remote.get("version", "")),
        )
        overlay_dir = _overlay_dir()
        overlay_dir.mkdir(parents=True, exist_ok=True)
        kept = dict(plan["kept"])
        done = 0
        bytes_done = 0
        errors: list[str] = []
        if total:
            with ThreadPoolExecutor(max_workers=8) as ex:
                futs = {
                    ex.submit(_download_one, base_url + urllib.parse.quote(meta["path"]), meta, overlay_dir): meta
                    for meta in downloads
                }
                for fut in as_completed(futs):
                    meta = futs[fut]
                    try:
                        rel, n = fut.result()
                        kept[rel] = {"s": meta["s"], "h": meta["h"]}
                        bytes_done += n
                    except Exception as e:  # noqa: BLE001
                        errors.append(str(e)[:160])
                    done += 1
                    _set_status(
                        done=done, progress=int(done * 100 / total),
                        message=f"正在下载 {done}/{total}…",
                    )
        _set_status(state="applying", progress=99, message="正在应用更新…")
        _prune(overlay_dir, plan["prunes"])
        st = {
            "remoteVersion": str(remote.get("version", "")),
            "remoteGeneratedAt": remote.get("generatedAt", 0),
            "appliedAt": int(time.time()),
            "files": kept,
        }
        _write_json_atomic(_sync_state_path(), st)
        _clear_caches()
        with _LOCK:
            _LAST_CHECK = None
            _LAST_CHECK_AT = 0.0
        if errors:
            _set_status(
                state="error", progress=100, message="部分文件更新失败",
                error="；".join(errors[:3]) + (f" 等 {len(errors)} 项" if len(errors) > 3 else ""),
                updated=len(kept), bytes=bytes_done, finishedAt=int(time.time()),
            )
        else:
            _set_status(
                state="done", progress=100, done=total, total=total,
                message=("数据已更新" if (total or plan["prunes"]) else "数据已是最新"),
                error="", updated=len(kept), bytes=bytes_done,
                finishedAt=int(time.time()),
            )
    except Exception as e:  # noqa: BLE001
        _set_status(state="error", message="更新失败", error=str(e)[:240], finishedAt=int(time.time()))


def start_apply() -> dict:
    with _LOCK:
        if _STATUS.get("state") in ("checking", "downloading", "applying"):
            return {"ok": False, "error": "已有更新任务在进行中", "status": dict(_STATUS)}
        _STATUS.update({"state": "checking", "progress": 0, "done": 0, "total": 0, "message": "准备更新…", "error": "", "updated": 0, "bytes": 0})
    t = threading.Thread(target=_apply_worker, name="ted-data-sync", daemon=True)
    t.start()
    return {"ok": True, "started": True}
