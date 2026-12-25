#!/usr/bin/env bash
# 真实 .app（WKWebView）自动冒烟：首页数据 → 详情页 → 原生 HLS 起播 → 字幕 → localStorage
# 用法：bash scripts/smoke-macos.sh [path/to/TED Insight.app]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="${1:-$ROOT/src-tauri/target/release/bundle/macos/TED Insight.app}"
BIN="$APP/Contents/MacOS/ted-insight-desktop"
LOG="${TED_SMOKE_LOG:-$(mktemp -t ted-smoke)}"
: > "$LOG"

if [ ! -x "$BIN" ]; then
  echo "未找到可执行文件：$BIN" >&2
  exit 1
fi

TED_SMOKE_LOG="$LOG" "$BIN" >/dev/null 2>&1 &
PID=$!
trap 'kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 90); do
  grep -q "\(done\|smoke_error\)=" "$LOG" && break
  sleep 1
done

echo "---- WKWebView smoke report ----"
cat "$LOG"
if ! grep -q "done=1" "$LOG"; then
  echo "SMOKE FAILED: no done=1 within 90s" >&2
  exit 1
fi
