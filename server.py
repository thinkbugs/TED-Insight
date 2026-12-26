#!/usr/bin/env python3
"""本地服务器：静态站点 / 精读播放器 / API（Range 音视频、AI 解析与演讲稿、封面懒加载）。"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.parse
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

DATA = Path(os.environ.get("TED_DATA_DIR") or (ROOT / "data"))
STATE = Path(os.environ.get("TED_STATE_DIR") or DATA)
OVERLAY = Path(os.environ["TED_OVERLAY_DIR"]) if os.environ.get("TED_OVERLAY_DIR") else None


def data_path(*parts) -> Path:
    """数据文件定位（覆盖层优先，其次内置内容包）。"""
    if OVERLAY is not None:
        p = OVERLAY.joinpath(*parts)
        if p.exists():
            return p
    return DATA.joinpath(*parts)


MIME = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
    ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
    ".m4a": "audio/mp4", ".mp4": "video/mp4", ".mp3": "audio/mpeg",
    ".vtt": "text/vtt; charset=utf-8",
}

_RANGE = re.compile(r"bytes=(\d*)-(\d*)")


class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, **MIME}

    def log_message(self, fmt, *args):  # 安静一点
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    # ------------------------------------------------------------ send_head（Range）
    def translate_path(self, path):
        """静态文件定位：可写覆盖层（增量更新）优先，其次内置内容包目录。"""
        p = super().translate_path(path)
        if OVERLAY is not None and self.directory:
            try:
                rel = os.path.relpath(p, self.directory)
                if rel and not rel.startswith("..") and rel != ".":
                    cand = OVERLAY / rel
                    if cand.is_file():
                        return str(cand)
            except Exception:  # noqa: BLE001
                pass
        return p

    def send_head(self):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            # / → 站点首页（桌面静态包为根 index.html；旧站点为 site/index.html）；/web/ 保持旧播放器
            if self.path in ("/", ""):
                root = Path(self.directory or ROOT)
                self.path = "/index.html" if (root / "index.html").is_file() else "/site/index.html"
                return super().send_head()
            return super().send_head()
        if not os.path.exists(path):
            self.send_error(404, "Not found")
            return None
        rng = self.headers.get("Range")
        if not rng:
            return super().send_head()
        m = _RANGE.match(rng)
        if not m:
            return super().send_head()
        size = os.path.getsize(path)
        start = int(m.group(1)) if m.group(1) else 0
        end = int(m.group(2)) if m.group(2) else size - 1
        end = min(end, size - 1)
        if start > end:
            self.send_error(416, "Requested Range Not Satisfiable")
            return None
        f = open(path, "rb")
        f.seek(start)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.end_headers()
        self._range_left = end - start + 1
        return f

    def copyfile(self, source, outputfile):
        left = getattr(self, "_range_left", None)
        if left is None:
            return super().copyfile(source, outputfile)
        self._range_left = None
        while left > 0:
            chunk = source.read(min(64 * 1024, left))
            if not chunk:
                break
            outputfile.write(chunk)
            left -= len(chunk)

    # ------------------------------------------------------------ API helpers
    def _send_json(self, status: int, obj, extra_headers: dict | None = None):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _read_raw_body(self) -> bytes:
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            n = 0
        if n <= 0 or n > 2_000_000:
            return b""
        try:
            return self.rfile.read(n)
        except Exception:  # noqa: BLE001
            return b""

    def _read_body(self) -> dict:
        raw = getattr(self, "_raw_body", None)
        if raw is None:
            raw = self._read_raw_body()
        if not raw:
            return {}
        try:
            data = json.loads(raw.decode("utf-8", "replace"))
            return data if isinstance(data, dict) else {}
        except Exception:  # noqa: BLE001
            return {}

    def _cookies(self) -> dict:
        out = {}
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            if "=" in part:
                k, v = part.strip().split("=", 1)
                out[k] = v
        return out

    def _token(self) -> str | None:
        auth = self.headers.get("Authorization") or ""
        if auth.lower().startswith("bearer "):
            return auth[7:].strip() or None
        return self._cookies().get("ted_session")

    def _current_user(self):
        from pipeline import auth as AUTH
        return AUTH.user_by_token(self._token())

    def _session_cookie(self, token: str, clear: bool = False) -> str:
        from pipeline import auth as AUTH
        if clear:
            return "ted_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        return f"ted_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={AUTH.SESSION_TTL}"

    def _api(self, method: str, path: str, query: dict):
        from pipeline import auth as AUTH
        from pipeline import insight as INS
        from pipeline import thumbs as TH

        # ---------------------------------------------------------- Desktop（数据增量更新）
        if path.startswith("/api/desktop/"):
            if not os.environ.get("TED_DESKTOP"):
                return self._send_json(404, {"ok": False, "error": "desktop only"})
            from pipeline import desktop_sync as DS
            if path.startswith("/api/desktop/window/") and method == "POST":
                action = path.rsplit("/", 1)[-1]
                if action not in ("drag", "minimize", "toggle-maximize", "close"):
                    return self._send_json(400, {"ok": False, "error": "unknown window action"})
                STATE.mkdir(parents=True, exist_ok=True)
                tmp = STATE / "window-request.json.tmp"
                tmp.write_text(json.dumps({"action": action, "at": time.time()}), encoding="utf-8")
                os.replace(tmp, STATE / "window-request.json")
                return self._send_json(200, {"ok": True, "action": action})
            if path == "/api/desktop/app/status" and method == "GET":
                st = {}
                try:
                    st = json.loads((STATE / "app-status.json").read_text(encoding="utf-8"))
                except Exception:  # noqa: BLE001
                    st = {}
                if not isinstance(st, dict):
                    st = {}
                st.setdefault("version", os.environ.get("TED_APP_VERSION", ""))
                if not isinstance(st.get("update"), dict):
                    st["update"] = {"state": "idle"}
                return self._send_json(200, {"ok": True, **st})
            if path == "/api/desktop/app/check" and method == "POST":
                STATE.mkdir(parents=True, exist_ok=True)
                (STATE / "app-request.json").write_text(json.dumps({"action": "check", "at": int(time.time())}), encoding="utf-8")
                return self._send_json(200, {"ok": True, "requested": "check"})
            if path == "/api/desktop/app/install" and method == "POST":
                STATE.mkdir(parents=True, exist_ok=True)
                (STATE / "app-request.json").write_text(json.dumps({"action": "install", "at": int(time.time())}), encoding="utf-8")
                return self._send_json(200, {"ok": True, "requested": "install"})
            if path == "/api/desktop/update/status" and method == "GET":
                return self._send_json(200, {"ok": True, **DS.status()})
            if path == "/api/desktop/update/check" and method == "GET":
                force = bool(query.get("force"))
                return self._send_json(200, DS.check(force=force))
            if path == "/api/desktop/update/apply" and method == "POST":
                return self._send_json(200, DS.start_apply())
            return self._send_json(404, {"ok": False, "error": f"unknown api {method} {path}"})

        # ---------------------------------------------------------- Auth & User
        if path == "/api/auth/me" and method == "GET":
            return self._send_json(200, {"ok": True, "user": self._current_user()})

        if path == "/api/auth/register" and method == "POST":
            body = self._read_body()
            try:
                user = AUTH.create_user(body.get("email", ""), body.get("password", ""),
                                        body.get("name", ""))
                token = AUTH.create_session(user["id"])
                self._send_json(200, {"ok": True, "user": user},
                                {"Set-Cookie": self._session_cookie(token)})
            except ValueError as e:
                self._send_json(400, {"ok": False, "error": str(e)})
            return None

        if path == "/api/auth/login" and method == "POST":
            body = self._read_body()
            user = AUTH.verify_login(body.get("email", ""), body.get("password", ""))
            if not user:
                return self._send_json(401, {"ok": False, "error": "邮箱或密码不正确"})
            token = AUTH.create_session(user["id"])
            return self._send_json(200, {"ok": True, "user": user},
                                   {"Set-Cookie": self._session_cookie(token)})

        if path == "/api/auth/logout" and method == "POST":
            AUTH.destroy_session(self._token())
            return self._send_json(200, {"ok": True}, {"Set-Cookie": self._session_cookie("", clear=True)})

        if path == "/api/auth/profile" and method == "POST":
            user = self._current_user()
            if not user:
                return self._send_json(401, {"ok": False, "error": "请先登录"})
            body = self._read_body()
            try:
                updated = AUTH.update_profile(user["id"], body)
                return self._send_json(200, {"ok": True, "user": updated})
            except ValueError as e:
                return self._send_json(400, {"ok": False, "error": str(e)})

        if path == "/api/auth/password" and method == "POST":
            user = self._current_user()
            if not user:
                return self._send_json(401, {"ok": False, "error": "请先登录"})
            body = self._read_body()
            try:
                AUTH.change_password(user["id"], body.get("oldPassword", ""), body.get("newPassword", ""))
                return self._send_json(200, {"ok": True})
            except ValueError as e:
                return self._send_json(400, {"ok": False, "error": str(e)})

        if path == "/api/user/data" and method == "GET":
            user = self._current_user()
            if not user:
                return self._send_json(401, {"ok": False, "error": "请先登录"})
            return self._send_json(200, {"ok": True, "data": AUTH.get_user_data(user["id"])})

        if path == "/api/user/data" and method == "POST":
            user = self._current_user()
            if not user:
                return self._send_json(401, {"ok": False, "error": "请先登录"})
            body = self._read_body()
            try:
                items = body.get("items") if isinstance(body.get("items"), dict) else None
                if items:
                    for k, v in items.items():
                        AUTH.set_user_data(user["id"], k, v)
                    return self._send_json(200, {"ok": True, "saved": list(items.keys())})
                key = body.get("key")
                if key:
                    AUTH.set_user_data(user["id"], key, body.get("value"))
                    return self._send_json(200, {"ok": True, "saved": [key]})
                return self._send_json(400, {"ok": False, "error": "缺少 key 或 items"})
            except ValueError as e:
                return self._send_json(400, {"ok": False, "error": str(e)})

        # POST /api/translate/<id>  — 现场为缺失中文的 talk 生成 MT 字幕
        m = re.match(r"^/api/translate/([^/]+)$", path)
        if m and method == "POST":
            tid = urllib.parse.unquote(m.group(1))
            try:
                from pipeline import build as B
                from pipeline import mt as MT
                from pipeline.segment import Sentence, estimate_word_timings
                from pipeline.align import layout
                from pipeline import qa as Q

                talk = INS.load_talk(tid)
                raw_sents = talk.get("sentences") or []
                sents = [Sentence(index=s["id"], start_ms=s["startMs"], end_ms=s["endMs"],
                                  text=s.get("en", ""), zh=s.get("zh", ""),
                                  zh_source=s.get("zhSource", "")) for s in raw_sents]
                for s in sents:
                    s.words = estimate_word_timings(s.text, s.start_ms, s.end_ms)
                n, fails = MT.fill_sentence_objects(sents)
                for s, raw in zip(sents, raw_sents):
                    if s.zh and (s.zh_source == "mt" or not raw.get("zh")):
                        layout(s, s.zh, 32)
                        raw["zh"] = s.zh
                        raw["zhSource"] = s.zh_source or "mt"
                        raw["units"] = [u.to_dict() for u in s.units]
                if n:
                    zm = talk.setdefault("zhMeta", {})
                    if not zm.get("tag"):
                        zm["tag"] = "mt"
                    zm["mt"] = int(zm.get("mt") or 0) + n
                    zm["note"] = f"MT 翻译补齐 {zm['mt']} 句"
                    talk["qa"] = Q.check_talk(talk)
                    B._write_json_atomic(DATA / "talks" / f"{tid}.json", talk)
                    B.rebuild_index(DATA)
                return self._send_json(200, {"ok": True, "translated": n, "failed": len(fails),
                                             "talk": talk})
            except FileNotFoundError:
                return self._send_json(404, {"ok": False, "error": f"talk {tid} not found"})
            except Exception as e:  # noqa: BLE001
                return self._send_json(500, {"ok": False, "error": str(e)[:240]})

        # GET /api/health
        if path == "/api/health" and method == "GET":
            try:
                n = len(json.loads(data_path("index.json").read_text(encoding="utf-8"))["talks"])
            except Exception:  # noqa: BLE001
                n = 0
            try:
                from pipeline import auth as AUTH
                ustats = AUTH.stats()
            except Exception:  # noqa: BLE001
                ustats = {}
            data_meta = {}
            try:
                data_meta = json.loads(data_path("manifest.json").read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                data_meta = {}
            root0 = Path(self.directory or ROOT)
            site_entry = "index.html" if (root0 / "index.html").is_file() else "site/index.html"
            return self._send_json(200, {
                "ok": True, "talks": n, "site": site_entry, "users": ustats,
                "desktop": bool(os.environ.get("TED_DESKTOP")),
                "appVersion": os.environ.get("TED_APP_VERSION", ""),
                "dataVersion": data_meta.get("version", ""),
                "dataGeneratedAt": data_meta.get("generatedAt", 0),
                "stateDir": str(STATE),
                "overlay": bool(OVERLAY),
            })

        # GET /api/thumb/<slug>
        m = re.match(r"^/api/thumb/([a-z0-9_]+)$", path)
        if m and method == "GET":
            slug = m.group(1)
            try:
                thumb = TH.get_thumb(slug, fetch=True)
            except Exception:  # noqa: BLE001
                thumb = None
            if not thumb:
                return self._send_json(404, {"ok": False, "error": "no thumbnail"})
            if query.get("w"):
                try:
                    w = int(query["w"][0])
                    h = int((query.get("h") or [round(w * 9 / 16)])[0])
                    thumb = TH.hd_url(thumb, max(120, min(w, 1920)), max(68, min(h, 1080)))
                except Exception:  # noqa: BLE001
                    pass
            if query.get("json"):
                return self._send_json(200, {"ok": True, "slug": slug, "thumb": thumb})
            self.send_response(302)
            self.send_header("Location", thumb)
            self.send_header("Cache-Control", "public, max-age=86400")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None

        # /api/insight/<id>
        m = re.match(r"^/api/insight/([^/]+)$", path)
        if m:
            from pipeline import auth as AUTH
            tid = urllib.parse.unquote(m.group(1))
            user = self._current_user()
            uid = user["id"] if user else None
            if method == "GET":
                try:
                    if uid:
                        personal = AUTH.get_user_insight(uid, tid)
                        if personal:
                            had_vm = isinstance(personal.get("valueModel"), dict) and bool(personal["valueModel"].get("layers"))
                            if not had_vm:
                                talk = INS.load_talk(tid)
                                INS.ensure_value_model(personal, talk, INS.talk_meta(talk))
                                if personal.get("valueModel"):
                                    AUTH.save_user_insight(uid, tid, personal)
                            return self._send_json(200, {"ok": True, "insight": personal, "cached": True, "scope": "user"})
                        legacy = INS.load_cached_insight(tid)
                        if legacy and legacy.get("engine") == "ai" and legacy.get("cacheScope") != "guest":
                            # v1.1.0 及更早的共享 AI 缓存：首次访问时迁移到当前账号，避免丢结果/跨账号泄漏
                            talk = INS.load_talk(tid)
                            INS.ensure_value_model(legacy, talk, INS.talk_meta(talk))
                            try:
                                AUTH.save_user_insight(uid, tid, legacy)
                                INS.delete_cached_insight(tid)
                            except Exception:  # noqa: BLE001
                                pass
                            return self._send_json(200, {"ok": True, "insight": legacy, "cached": True, "scope": "user"})
                        # 已登录用户绝不读取访客共享 AI 缓存，只返回本地解析或自己的缓存
                        data = INS.get_or_build_local_insight(tid, allow_ai=False)
                        return self._send_json(200, {"ok": True, "insight": data, "scope": "local"})
                    data = INS.get_or_build_local_insight(tid)
                    return self._send_json(200, {
                        "ok": True, "insight": data,
                        "scope": "guest" if data.get("engine") == "ai" else "local",
                    })
                except FileNotFoundError:
                    return self._send_json(404, {"ok": False, "error": f"talk {tid} not found"})
                except Exception as e:  # noqa: BLE001
                    return self._send_json(500, {"ok": False, "error": str(e)[:300]})
            if method == "POST":
                body = self._read_body()
                force = bool(body.get("force"))
                cfg = body.get("settings") or body.get("cfg") or {}
                try:
                    talk = INS.load_talk(tid)
                    meta = INS.talk_meta(talk)
                except FileNotFoundError:
                    return self._send_json(404, {"ok": False, "error": f"talk {tid} not found"})
                global_cached = INS.load_cached_insight(tid)
                cached = None
                scope = "local"
                migrated_legacy = False
                if uid:
                    cached = AUTH.get_user_insight(uid, tid)
                    if cached:
                        scope = "user"
                    elif global_cached and global_cached.get("engine") == "ai" and global_cached.get("cacheScope") != "guest":
                        cached = global_cached
                        scope = "user"
                        migrated_legacy = True
                else:
                    cached = global_cached
                    if cached and cached.get("engine") == "ai":
                        scope = "guest"
                if cached:
                    had_vm = isinstance(cached.get("valueModel"), dict) and bool(cached["valueModel"].get("layers"))
                    INS.ensure_value_model(cached, talk, meta)
                    if uid and scope == "user":
                        try:
                            AUTH.save_user_insight(uid, tid, cached)
                            if migrated_legacy:
                                INS.delete_cached_insight(tid)
                        except Exception:  # noqa: BLE001
                            pass
                    elif not uid and not had_vm and cached.get("valueModel"):
                        try:
                            INS.save_insight(tid, cached)
                        except Exception:  # noqa: BLE001
                            pass
                if cached and cached.get("engine") == "ai" and not force:
                    return self._send_json(200, {"ok": True, "insight": cached, "cached": True, "scope": scope})
                local = (cached if cached and cached.get("engine") == "local" else None) or \
                    INS.build_local_insight(talk, meta)
                has_key = bool((cfg.get("apiKey") or cfg.get("api_key") or os.environ.get("OPENAI_API_KEY")))
                if not has_key:
                    return self._send_json(200, {
                        "ok": True, "insight": cached or local, "cached": bool(cached),
                        "scope": scope if cached else "local",
                        "warning": "未配置 AI Key：当前展示本地规则解析。到「我的 → 设置」填写 OpenAI 兼容 Key 后可生成 AI 深度解析。",
                    })
                try:
                    data = INS.generate_ai_insight(talk, meta, cfg, local=local)
                    data["cacheScope"] = "user" if uid else "guest"
                    if uid:
                        AUTH.save_user_insight(uid, tid, data)
                        final_scope = "user"
                    else:
                        INS.save_insight(tid, data)
                        final_scope = "guest"
                    return self._send_json(200, {"ok": True, "insight": data, "cached": False, "scope": final_scope})
                except Exception as e:  # noqa: BLE001
                    return self._send_json(200, {
                        "ok": True, "insight": cached or local, "cached": bool(cached),
                        "scope": scope if cached else "local",
                        "warning": f"AI 生成失败，已回退本地解析：{str(e)[:240]}",
                    })

        # /api/english/ai/<id>  — 英语工坊 AI 精读包（按用户隔离持久化；访客缓存独立）
        m = re.match(r"^/api/english/ai/([^/]+)$", path)
        if m:
            from pipeline import auth as AUTH
            from pipeline import english as EN
            tid = urllib.parse.unquote(m.group(1))
            cache_key = f"english:{tid}"
            user = self._current_user()
            uid = user["id"] if user else None
            if method == "GET":
                try:
                    if uid:
                        pack = AUTH.get_user_insight(uid, cache_key)
                        if pack:
                            return self._send_json(200, {"ok": True, "pack": pack, "cached": True, "scope": "user"})
                        return self._send_json(200, {"ok": True, "pack": None, "scope": "local"})
                    pack = EN.load_guest_pack(STATE, tid)
                    if pack:
                        return self._send_json(200, {"ok": True, "pack": pack, "cached": True, "scope": "guest"})
                    return self._send_json(200, {"ok": True, "pack": None, "scope": "local"})
                except Exception as e:  # noqa: BLE001
                    return self._send_json(500, {"ok": False, "error": str(e)[:300]})
            if method == "POST":
                body = self._read_body()
                force = bool(body.get("force"))
                cfg = body.get("settings") or body.get("cfg") or {}
                try:
                    talk = INS.load_talk(tid)
                    meta = INS.talk_meta(talk)
                except FileNotFoundError:
                    return self._send_json(404, {"ok": False, "error": f"talk {tid} not found"})
                cached = AUTH.get_user_insight(uid, cache_key) if uid else EN.load_guest_pack(STATE, tid)
                if cached and not force:
                    return self._send_json(200, {"ok": True, "pack": cached, "cached": True,
                                                 "scope": "user" if uid else "guest"})
                has_key = bool((cfg.get("apiKey") or cfg.get("api_key") or os.environ.get("OPENAI_API_KEY")))
                if not has_key:
                    return self._send_json(400, {"ok": False, "error": "未配置 AI Key：请到「我的空间 → 偏好与 AI」填写 API Key"})
                try:
                    insight = INS.get_or_build_local_insight(tid, allow_ai=False)
                    pack = EN.generate_ai_english_pack(talk, meta, insight, cfg)
                    pack["cacheScope"] = "user" if uid else "guest"
                    if uid:
                        AUTH.save_user_insight(uid, cache_key, pack)
                    else:
                        EN.save_guest_pack(STATE, tid, pack)
                    return self._send_json(200, {"ok": True, "pack": pack, "cached": False,
                                                 "scope": "user" if uid else "guest"})
                except Exception as e:  # noqa: BLE001
                    return self._send_json(200, {"ok": False, "error": f"AI 生成失败：{str(e)[:260]}"})

        # POST /api/english/create — 英语工坊英文创作（演讲 / 短文 / 摘要 / 社交帖）
        if path == "/api/english/create" and method == "POST":
            from pipeline import english as EN
            body = self._read_body()
            cfg = body.get("settings") or body.get("cfg") or {}
            has_key = bool((cfg.get("apiKey") or cfg.get("api_key") or os.environ.get("OPENAI_API_KEY")))
            if not has_key:
                return self._send_json(400, {"ok": False, "error": "未配置 AI Key：请到「我的空间 → 偏好与 AI」填写 API Key"})
            ref_id = str(body.get("referenceId") or body.get("talkId") or "").strip()
            ref_talk, ref_meta, ref_insight = None, {}, {}
            if ref_id:
                try:
                    ref_talk = INS.load_talk(ref_id)
                    ref_meta = INS.talk_meta(ref_talk)
                    ref_insight = INS.get_or_build_local_insight(ref_id, allow_ai=False)
                except Exception:  # noqa: BLE001
                    ref_talk, ref_meta, ref_insight = None, {}, {}
            try:
                doc = EN.generate_english_creation(body, cfg, ref_talk, ref_meta, ref_insight)
                return self._send_json(200, {"ok": True, "doc": doc})
            except Exception as e:  # noqa: BLE001
                return self._send_json(200, {"ok": False, "error": f"AI 创作失败：{str(e)[:260]}"})

        # POST /api/speech
        if path == "/api/speech" and method == "POST":
            body = self._read_body()
            cfg = body.get("settings") or body.get("cfg") or {}
            req = {k: body.get(k) for k in ("topic", "audience", "durationMin", "tone",
                                            "language", "goal", "referenceId")}
            ref_talk, ref_insight = None, None
            ref_id = req.get("referenceId")
            if ref_id:
                try:
                    ref_talk = INS.load_talk(str(ref_id))
                    ref_insight = INS.load_cached_insight(str(ref_id)) or INS.build_local_insight(
                        ref_talk, INS.talk_meta(ref_talk))
                except Exception:  # noqa: BLE001
                    ref_talk, ref_insight = None, None
            has_key = bool((cfg.get("apiKey") or cfg.get("api_key") or os.environ.get("OPENAI_API_KEY")))
            if has_key:
                try:
                    data = INS.generate_ai_speech(req, cfg, ref_talk, ref_insight)
                    return self._send_json(200, {"ok": True, "speech": data})
                except Exception as e:  # noqa: BLE001
                    local = INS.build_local_speech(req, ref_talk, ref_insight)
                    return self._send_json(200, {"ok": True, "speech": local,
                                                 "warning": f"AI 生成失败，已回退本地模板：{str(e)[:240]}"})
            local = INS.build_local_speech(req, ref_talk, ref_insight)
            return self._send_json(200, {"ok": True, "speech": local,
                                         "warning": "未配置 AI Key：已生成结构模板稿。到「我的 → 设置」配置 Key 后可生成完整 AI 演讲稿。"})

        # POST /api/ai/test
        if path == "/api/ai/test" and method == "POST":
            body = self._read_body()
            cfg = body.get("settings") or body.get("cfg") or body
            return self._send_json(200, INS.test_connection(cfg))

        # POST /api/trends/ai
        if path == "/api/trends/ai" and method == "POST":
            body = self._read_body()
            cfg = body.get("settings") or body.get("cfg") or {}
            force = bool(body.get("force"))
            cache_p = STATE / "site" / "trends_ai.json"
            cached = None
            if cache_p.exists() and not force:
                try:
                    cached = json.loads(cache_p.read_text(encoding="utf-8"))
                except Exception:  # noqa: BLE001
                    cached = None
            has_key = bool((cfg.get("apiKey") or cfg.get("api_key") or os.environ.get("OPENAI_API_KEY")))
            if cached and cached.get("engine") == "ai" and not force:
                return self._send_json(200, {"ok": True, "brief": cached, "cached": True})
            try:
                trends = json.loads(data_path("site", "trends.json").read_text(encoding="utf-8"))
            except Exception:  # noqa: BLE001
                return self._send_json(404, {"ok": False, "error": "先运行 site-build"})
            local_brief = {
                "engine": "local", "engineLabel": "本地趋势统计", "model": "",
                "headline": "TED 内容趋势速览",
                "summary": "基于全站演讲的主题分布与近两年新演讲占比计算。配置 AI Key 后可生成跨主题的趋势研判。",
                "signals": [{"title": x["title"], "detail": x["text"], "topic": x.get("topic", "")}
                            for x in trends.get("insights", [])],
                "outlook": "AI 与科技议题的占比持续提升，同时公众对心理、关系与社会影响的关注同步上升。",
            }
            if not has_key:
                return self._send_json(200, {"ok": True, "brief": local_brief, "cached": False})
            top = {
                "stats": trends.get("stats"),
                "rising": [{k: r.get(k) for k in ("name", "nameZh", "total", "recent", "momentum", "recentShare")}
                           for r in trends.get("rising", [])[:12]],
                "topTopics": trends.get("topics", [])[:20],
                "categories": [{"name": c.get("name"), "nameZh": c.get("nameZh"), "count": c.get("count")}
                               for c in trends.get("categories", [])],
            }
            try:
                txt = INS.call_chat(cfg, [
                    {"role": "system", "content": "你是趋势洞察分析师，擅长从内容平台数据中提炼跨主题趋势与学习机会。只输出 JSON。"},
                    {"role": "user", "content": "以下是 TED 全站 7772 场演讲的统计摘要：\n" + json.dumps(top, ensure_ascii=False) +
                     "\n\n请输出 JSON：{\"headline\":\"趋势标题\",\"summary\":\"150字总评\",\"signals\":[{\"title\":\"信号标题\",\"detail\":\"数据支撑的解读\",\"topic\":\"主题slug\"}],\"outlook\":\"未来1-2年展望与学习建议\"}。全部简体中文，4-5 条 signals，必须引用给定数据，不要编造。"},
                ], temperature=0.4, max_tokens=4096, json_mode=True)
                ai = INS.parse_json_response(txt)
                brief = {"engine": "ai", "engineLabel": "AI 趋势研判", "model": INS._cfg(cfg)["model"],
                         "headline": ai.get("headline") or local_brief["headline"],
                         "summary": ai.get("summary") or local_brief["summary"],
                         "signals": ai.get("signals") or local_brief["signals"],
                         "outlook": ai.get("outlook") or local_brief["outlook"]}
                cache_p.parent.mkdir(parents=True, exist_ok=True)
                cache_p.write_text(json.dumps(brief, ensure_ascii=False), encoding="utf-8")
                return self._send_json(200, {"ok": True, "brief": brief, "cached": False})
            except Exception as e:  # noqa: BLE001
                return self._send_json(200, {"ok": True, "brief": local_brief, "cached": False,
                                             "warning": f"AI 生成失败，已回退本地统计：{str(e)[:200]}"})

        return self._send_json(404, {"ok": False, "error": f"unknown api {method} {path}"})

    def _is_api(self) -> str | None:
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path.startswith("/api/"):
            self._api_query = urllib.parse.parse_qs(parsed.query)
            return parsed.path
        return None

    def _smoke_hook(self, parsed) -> bool:
        """自动化探针：仅当设置 TED_SMOKE_LOG 时把 /__smoke?key=value 追加写入日志。"""
        log_path = os.environ.get("TED_SMOKE_LOG")
        if not log_path or parsed.path != "/__smoke":
            return False
        try:
            with open(log_path, "a", encoding="utf-8") as f:
                f.write(urllib.parse.unquote(parsed.query or "") + "\n")
        except Exception:  # noqa: BLE001
            pass
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()
        return True

    def do_GET(self):
        if self._smoke_hook(urllib.parse.urlsplit(self.path)):
            return
        api_path = self._is_api()
        if api_path:
            try:
                self._api("GET", api_path, getattr(self, "_api_query", {}))
            except Exception as e:  # noqa: BLE001
                try:
                    self._send_json(500, {"ok": False, "error": str(e)[:300]})
                except Exception:  # noqa: BLE001
                    pass
            return
        super().do_GET()

    def do_HEAD(self):
        api_path = self._is_api()
        if api_path:
            try:
                self._api("HEAD", api_path, getattr(self, "_api_query", {}))
            except Exception:  # noqa: BLE001
                pass
            return
        super().do_HEAD()

    def do_POST(self):
        # 统一预读请求体：避免未消费 body 污染 HTTP/1.1 keep-alive 的下一条请求
        self._raw_body = self._read_raw_body()
        api_path = self._is_api()
        if api_path:
            try:
                self._api("POST", api_path, getattr(self, "_api_query", {}))
            except Exception as e:  # noqa: BLE001
                try:
                    self._send_json(500, {"ok": False, "error": str(e)[:300]})
                except Exception:  # noqa: BLE001
                    pass
            return
        self.send_error(405, "Method Not Allowed")


def _watch_parent() -> None:
    """桌面端启动时传入父进程 PID；应用异常退出后 sidecar 自动退出，避免孤儿进程占用端口。"""
    raw = os.environ.get("TED_PARENT_PID")
    if not raw:
        return
    try:
        parent = int(raw)
    except ValueError:
        return
    import threading

    if os.name == "nt":
        import ctypes
        kernel32 = ctypes.windll.kernel32

        def alive(pid: int) -> bool:
            h = kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
            if not h:
                return False
            try:
                return kernel32.WaitForSingleObject(h, 0) == 0x102  # WAIT_TIMEOUT
            finally:
                kernel32.CloseHandle(h)
    else:
        def alive(pid: int) -> bool:
            try:
                os.kill(pid, 0)
                return True
            except OSError:
                return False

    def loop():
        while True:
            time.sleep(2.0)
            if not alive(parent):
                os._exit(0)

    threading.Thread(target=loop, name="ted-parent-watch", daemon=True).start()


def _win_clean_path(value) -> Path:
    """Windows 扩展路径前缀与 http.server 的根路径拼接不兼容，统一还原为普通路径。"""
    p = Path(value)
    if os.name == "nt":
        s = str(p)
        if s.startswith("\\\\?\\UNC\\"):
            p = Path("\\\\" + s[8:])
        elif s.startswith("\\\\?\\"):
            p = Path(s[4:])
    return p


def run_server(port: int = 8765, root: Path | str = ROOT, host: str = "127.0.0.1") -> None:
    root = _win_clean_path(root)
    _watch_parent()

    def factory(*a, **kw):
        return Handler(*a, directory=str(root), **kw)

    httpd = ThreadingHTTPServer((host, port), factory)
    httpd.daemon_threads = True
    print(f"TED 新站点已启动: http://{host}:{port}/")
    print(f"旧精读播放器: http://{host}:{port}/web/index.html")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=int(os.environ.get("TED_PORT") or 8765))
    ap.add_argument("--host", default=os.environ.get("TED_HOST") or "127.0.0.1")
    ap.add_argument("--root", default=os.environ.get("TED_WEB_ROOT") or None)
    ap.add_argument("--data", default=os.environ.get("TED_DATA_DIR") or None)
    ap.add_argument("--state", default=os.environ.get("TED_STATE_DIR") or None)
    ap.add_argument("--overlay", default=os.environ.get("TED_OVERLAY_DIR") or None)
    a = ap.parse_args()
    if a.data:
        DATA = _win_clean_path(a.data)
        os.environ["TED_DATA_DIR"] = str(DATA)
    if a.state:
        STATE = _win_clean_path(a.state)
        STATE.mkdir(parents=True, exist_ok=True)
        os.environ["TED_STATE_DIR"] = str(STATE)
    else:
        STATE = DATA
    if a.overlay:
        OVERLAY = _win_clean_path(a.overlay)
        os.environ["TED_OVERLAY_DIR"] = str(OVERLAY)
    elif a.state:
        OVERLAY = STATE / "overlay"
        os.environ["TED_OVERLAY_DIR"] = str(OVERLAY)
    root = _win_clean_path(a.root) if a.root else ROOT
    run_server(port=a.port, root=root, host=a.host)
