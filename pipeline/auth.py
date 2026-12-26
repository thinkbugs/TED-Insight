"""本地账号与用户资料体系：SQLite + PBKDF2 密码哈希 + 服务端会话 Cookie。

表：users（账号资料）/ sessions（会话）/ user_data（学习数据同步：收藏、生词、进度、演讲稿、设置…）/ user_insights（按用户隔离的 AI 深度解析缓存）
数据库文件：data/users.db
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_STATE_DIR = os.environ.get("TED_STATE_DIR")
DB_PATH = (Path(_STATE_DIR) / "users.db") if _STATE_DIR else (ROOT / "data" / "users.db")
SESSION_TTL = 30 * 24 * 3600  # 30 天
PBKDF2_ITER = 210_000
DATA_KEYS = {"settings", "progress", "history", "favTalks", "favorites", "vocab", "drafts", "notes"}
AVATAR_COLORS = ["#e62b1e", "#ff6a4d", "#bf5af2", "#5ac8fa", "#30d158", "#ff9f0a", "#ff375f", "#64d2ff"]
LEVELS = {"beginner", "intermediate", "advanced"}
_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def _conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, timeout=15)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA foreign_keys=ON")
    return con


def init_db() -> None:
    con = _conn()
    try:
        con.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            name TEXT NOT NULL DEFAULT '',
            avatar_emoji TEXT NOT NULL DEFAULT '',
            avatar_color TEXT NOT NULL DEFAULT '#e62b1e',
            bio TEXT NOT NULL DEFAULT '',
            goal TEXT NOT NULL DEFAULT '',
            level TEXT NOT NULL DEFAULT 'intermediate',
            interests TEXT NOT NULL DEFAULT '[]',
            daily_target INTEGER NOT NULL DEFAULT 15,
            created_at INTEGER NOT NULL,
            last_login INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS user_data (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            key TEXT NOT NULL,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (user_id, key)
        );
        CREATE TABLE IF NOT EXISTS user_insights (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            talk_id TEXT NOT NULL,
            data TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (user_id, talk_id)
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        """)
        con.commit()
    finally:
        con.close()


# ---------------------------------------------------------------- 密码 / 会话

def _hash(password: str, salt_hex: str) -> str:
    salt = bytes.fromhex(salt_hex)
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITER).hex()


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def validate_password(pw: str) -> None:
    if not isinstance(pw, str) or len(pw) < 8:
        raise ValueError("密码至少需要 8 位")
    if len(pw) > 128:
        raise ValueError("密码过长")


def validate_email(email: str) -> str:
    email = (email or "").strip().lower()
    if not _EMAIL_RE.match(email) or len(email) > 120:
        raise ValueError("请输入有效的邮箱地址")
    return email


def _public_user(row: sqlite3.Row) -> dict:
    try:
        interests = json.loads(row["interests"] or "[]")
    except Exception:  # noqa: BLE001
        interests = []
    return {
        "id": row["id"],
        "email": row["email"],
        "name": row["name"] or row["email"].split("@")[0],
        "avatarEmoji": row["avatar_emoji"] or "",
        "avatarColor": row["avatar_color"] or "#e62b1e",
        "bio": row["bio"] or "",
        "goal": row["goal"] or "",
        "level": row["level"] or "intermediate",
        "interests": interests if isinstance(interests, list) else [],
        "dailyTarget": row["daily_target"] or 15,
        "createdAt": row["created_at"],
        "lastLogin": row["last_login"],
    }


def create_user(email: str, password: str, name: str = "") -> dict:
    init_db()
    email = validate_email(email)
    validate_password(password)
    name = (name or "").strip()[:40] or email.split("@")[0][:40]
    salt = secrets.token_hex(16)
    pwh = _hash(password, salt)
    now = int(time.time())
    con = _conn()
    try:
        cur = con.execute(
            "INSERT INTO users(email,password_hash,salt,name,avatar_color,created_at,last_login) VALUES(?,?,?,?,?,?,?)",
            (email, pwh, salt, name, AVATAR_COLORS[now % len(AVATAR_COLORS)], now, now))
        con.commit()
        row = con.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()
        return _public_user(row)
    except sqlite3.IntegrityError as e:
        raise ValueError("该邮箱已注册，请直接登录") from e
    finally:
        con.close()


def verify_login(email: str, password: str) -> dict | None:
    init_db()
    email = (email or "").strip().lower()
    con = _conn()
    try:
        row = con.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if not row:
            return None
        if not hmac.compare_digest(_hash(password or "", row["salt"]), row["password_hash"]):
            return None
        con.execute("UPDATE users SET last_login=? WHERE id=?", (int(time.time()), row["id"]))
        con.commit()
        return _public_user(row)
    finally:
        con.close()


def create_session(user_id: int) -> str:
    init_db()
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    con = _conn()
    try:
        con.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
        con.execute("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)",
                    (_hash_token(token), user_id, now, now + SESSION_TTL))
        con.commit()
    finally:
        con.close()
    return token


def user_by_token(token: str | None) -> dict | None:
    if not token:
        return None
    try:
        init_db()
        con = _conn()
        try:
            row = con.execute(
                "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?",
                (_hash_token(token), int(time.time()))).fetchone()
            return _public_user(row) if row else None
        finally:
            con.close()
    except Exception:  # noqa: BLE001
        return None


def destroy_session(token: str | None) -> None:
    if not token:
        return
    try:
        init_db()
        con = _conn()
        try:
            con.execute("DELETE FROM sessions WHERE token_hash=?", (_hash_token(token),))
            con.commit()
        finally:
            con.close()
    except Exception:  # noqa: BLE001
        pass


def update_profile(user_id: int, patch: dict) -> dict:
    init_db()
    con = _conn()
    try:
        row = con.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise ValueError("用户不存在")
        fields = {}
        if "name" in patch:
            name = str(patch["name"] or "").strip()
            if not name:
                raise ValueError("昵称不能为空")
            fields["name"] = name[:40]
        if "bio" in patch:
            fields["bio"] = str(patch["bio"] or "").strip()[:300]
        if "goal" in patch:
            fields["goal"] = str(patch["goal"] or "").strip()[:200]
        if "level" in patch:
            lv = str(patch["level"] or "intermediate")
            fields["level"] = lv if lv in LEVELS else "intermediate"
        if "interests" in patch:
            arr = patch["interests"]
            if isinstance(arr, list):
                arr = [str(x)[:40] for x in arr if isinstance(x, (str, int))][:24]
            else:
                arr = []
            fields["interests"] = json.dumps(arr, ensure_ascii=False)
        if "dailyTarget" in patch:
            try:
                n = int(patch["dailyTarget"])
            except Exception:  # noqa: BLE001
                n = 15
            fields["daily_target"] = max(3, min(180, n))
        if "avatarEmoji" in patch:
            emoji = str(patch["avatarEmoji"] or "").strip()
            if len(emoji) > 8:
                emoji = emoji[:8]
            fields["avatar_emoji"] = emoji
        if "avatarColor" in patch:
            color = str(patch["avatarColor"] or "").strip()
            fields["avatar_color"] = color if re.fullmatch(r"#[0-9a-fA-F]{6}", color) else row["avatar_color"]
        if fields:
            sets = ", ".join(f"{k}=?" for k in fields)
            con.execute(f"UPDATE users SET {sets} WHERE id=?", (*fields.values(), user_id))
            con.commit()
        row = con.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        return _public_user(row)
    finally:
        con.close()


def change_password(user_id: int, old_password: str, new_password: str) -> None:
    init_db()
    validate_password(new_password)
    con = _conn()
    try:
        row = con.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        if not row:
            raise ValueError("用户不存在")
        if not hmac.compare_digest(_hash(old_password or "", row["salt"]), row["password_hash"]):
            raise ValueError("当前密码不正确")
        salt = secrets.token_hex(16)
        con.execute("UPDATE users SET password_hash=?, salt=? WHERE id=?", (_hash(new_password, salt), salt, user_id))
        con.commit()
    finally:
        con.close()


# ---------------------------------------------------------------- 学习数据

def get_user_data(user_id: int) -> dict:
    init_db()
    con = _conn()
    try:
        rows = con.execute("SELECT key, value FROM user_data WHERE user_id=?", (user_id,)).fetchall()
    finally:
        con.close()
    out = {}
    for r in rows:
        if r["key"] in DATA_KEYS:
            try:
                out[r["key"]] = json.loads(r["value"])
            except Exception:  # noqa: BLE001
                continue
    return out


def set_user_data(user_id: int, key: str, value) -> None:
    if key not in DATA_KEYS:
        raise ValueError(f"不支持的数据键：{key}")
    raw = json.dumps(value, ensure_ascii=False)
    if len(raw) > 2_500_000:
        raise ValueError("数据过大")
    init_db()
    con = _conn()
    try:
        con.execute(
            "INSERT INTO user_data(user_id,key,value,updated_at) VALUES(?,?,?,?) "
            "ON CONFLICT(user_id,key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            (user_id, key, raw, int(time.time())))
        con.commit()
    finally:
        con.close()


# ---------------------------------------------------------------- 按用户 AI 解析缓存

def get_user_insight(user_id: int, talk_id: str) -> dict | None:
    init_db()
    con = _conn()
    try:
        row = con.execute(
            "SELECT data FROM user_insights WHERE user_id=? AND talk_id=?",
            (user_id, str(talk_id))).fetchone()
    finally:
        con.close()
    if not row:
        return None
    try:
        data = json.loads(row["data"])
        return data if isinstance(data, dict) else None
    except Exception:  # noqa: BLE001
        return None


def save_user_insight(user_id: int, talk_id: str, data: dict) -> None:
    raw = json.dumps(data, ensure_ascii=False)
    if len(raw) > 2_500_000:
        raise ValueError("解析结果过大")
    init_db()
    con = _conn()
    try:
        con.execute(
            "INSERT INTO user_insights(user_id,talk_id,data,updated_at) VALUES(?,?,?,?) "
            "ON CONFLICT(user_id,talk_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at",
            (user_id, str(talk_id), raw, int(time.time())))
        con.commit()
    finally:
        con.close()


def delete_user_insight(user_id: int, talk_id: str) -> None:
    init_db()
    con = _conn()
    try:
        con.execute("DELETE FROM user_insights WHERE user_id=? AND talk_id=?", (user_id, str(talk_id)))
        con.commit()
    finally:
        con.close()


def stats() -> dict:
    init_db()
    con = _conn()
    try:
        n = con.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
        s = con.execute("SELECT COUNT(*) AS c FROM sessions WHERE expires_at>?", (int(time.time()),)).fetchone()["c"]
        return {"users": n, "activeSessions": s}
    finally:
        con.close()
