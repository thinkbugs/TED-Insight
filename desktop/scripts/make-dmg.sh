#!/usr/bin/env bash
# 打包 macOS DMG（稳定方案：hdiutil create -srcfolder；不依赖 Finder AppleScript 布局）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/src-tauri/target/release/bundle/macos/TED Insight.app"
VERSION="$(node -p "require('$ROOT/package.json').version")"
ARCH="${TED_ARCH:-$(uname -m)}"
OUT_DIR="${TED_DIST_DIR:-$ROOT/../dist}"
OUT="$OUT_DIR/TED-Insight-macOS-${ARCH}-${VERSION}.dmg"

if [ ! -d "$APP" ]; then
  echo "未找到应用：$APP（请先执行 tauri build --bundles app）" >&2
  exit 1
fi
mkdir -p "$OUT_DIR"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"

hdiutil create -volname "TED Insight" -srcfolder "$STAGE" -ov -format UDZO "$OUT" >/dev/null
echo "DMG 已生成：$OUT"
ls -lh "$OUT"

# 自动更新产物（Tauri updater：.app.tar.gz + .sig）
TAR="$(ls "$ROOT/src-tauri/target/release/bundle/macos/"*.app.tar.gz 2>/dev/null | head -1 || true)"
if [ -n "$TAR" ] && [ -f "${TAR}.sig" ]; then
  cp "$TAR" "$OUT_DIR/TED-Insight-macOS-${ARCH}-${VERSION}.app.tar.gz"
  cp "${TAR}.sig" "$OUT_DIR/TED-Insight-macOS-${ARCH}-${VERSION}.app.tar.gz.sig"
  echo "更新包已复制：$OUT_DIR/TED-Insight-macOS-${ARCH}-${VERSION}.app.tar.gz"
fi
