#!/usr/bin/env python3
"""构建桌面端 Python 后端 sidecar（PyInstaller 单文件）。

产物：desktop/backend-dist/ted-server（Windows 为 ted-server.exe）
用法：python3 desktop/scripts/build-sidecar.py

- 若当前 Python 未安装 PyInstaller，会在 desktop/.build-venv 创建独立虚拟环境并安装；
- 构建完成后在 macOS 上对 sidecar 做 ad-hoc 签名（Apple Silicon 要求至少 ad-hoc）；
- 该二进制由 Tauri 作为资源打包到 Resources/backend/，应用启动时自动拉起。
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

DESKTOP = Path(__file__).resolve().parents[1]
ROOT = DESKTOP.parent
DIST = DESKTOP / "backend-dist"
BUILD = DESKTOP / ".build" / "pyinstaller"
VENV = DESKTOP / ".build-venv"

HIDDEN_IMPORTS = [
    "pipeline.auth",
    "pipeline.insight",
    "pipeline.thumbs",
    "pipeline.desktop_sync",
    "pipeline.mt",
    "pipeline.build",
    "pipeline.segment",
    "pipeline.align",
    "pipeline.qa",
    "pipeline.vtt",
    "pipeline.translate",
    "pipeline.ted_source",
    "pipeline.catalog",
    "pipeline.i18n",
    "pipeline.sitebuild",
]


def _venv_python() -> Path:
    return VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def _has_pyinstaller() -> bool:
    try:
        import PyInstaller  # noqa: F401
        return True
    except Exception:  # noqa: BLE001
        return False


def _prepare_venv() -> Path:
    py = _venv_python()
    ok = py.exists() and subprocess.run(
        [str(py), "-c", "import PyInstaller"], capture_output=True
    ).returncode == 0
    if not ok:
        if not py.exists():
            print(f"[sidecar] 创建构建虚拟环境：{VENV}", flush=True)
            subprocess.check_call([sys.executable, "-m", "venv", str(VENV)])
        print("[sidecar] 安装 PyInstaller…", flush=True)
        subprocess.check_call([str(py), "-m", "pip", "install", "-q", "--upgrade", "pip"])
        subprocess.check_call([str(py), "-m", "pip", "install", "-q", "pyinstaller"])
    return py


def build() -> int:
    DIST.mkdir(parents=True, exist_ok=True)
    (BUILD / "work").mkdir(parents=True, exist_ok=True)
    out_name = "ted-server.exe" if os.name == "nt" else "ted-server"
    target = DIST / out_name
    if target.exists():
        target.unlink()

    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--noconfirm", "--clean", "--onefile",
        "--name", "ted-server",
        "--distpath", str(DIST),
        "--workpath", str(BUILD / "work"),
        "--specpath", str(BUILD),
        "--paths", str(ROOT),
        "--collect-submodules", "pipeline",
    ]
    for mod in HIDDEN_IMPORTS:
        cmd += ["--hidden-import", mod]
    cmd.append(str(ROOT / "server.py"))
    print("[sidecar] PyInstaller 构建中…", flush=True)
    subprocess.check_call(cmd, cwd=str(ROOT))

    if not target.is_file():
        print(f"[sidecar] 未找到产物：{target}", file=sys.stderr)
        return 1
    os.chmod(target, 0o755)

    if sys.platform == "darwin":
        subprocess.run(["codesign", "--force", "--sign", "-", str(target)], check=False)
    size_mb = target.stat().st_size / 1e6
    print(f"[sidecar] 完成：{target}（{size_mb:.1f} MB）", flush=True)
    return 0


def main() -> int:
    # Windows 控制台默认编码可能不是 UTF-8，避免中文日志导致 UnicodeEncodeError
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            pass
    if not _has_pyinstaller():
        py = _prepare_venv()
        if Path(sys.prefix).resolve() != VENV.resolve():
            return subprocess.call([str(py), str(Path(__file__).resolve())])
    return build()


if __name__ == "__main__":
    raise SystemExit(main())
