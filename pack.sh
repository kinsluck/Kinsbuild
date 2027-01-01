#!/usr/bin/env bash
# 一条命令出包：读 nsh.json 的版本号，打包后把目录 / exe / zip / web 带上版本号。
#
#   bash pack.sh          # Windows 桌面包 + Web 包
#   bash pack.sh win      # 只出 Windows 包
#   bash pack.sh web      # 只出 Web 包
#
# 可用环境变量 NSH 指定 nsh.sh 的路径。
set -u

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

VER="$(node -e "console.log(require('./nsh.json').version)")"
NAME="Kinsbuild-v${VER}"
NSH="${NSH:-nsh}"
TARGET="${1:-all}"

echo "== 版本 $VER → $NAME"

if [ "$TARGET" = "all" ] || [ "$TARGET" = "win" ]; then
  rm -rf dist-win 2>/dev/null || true
  bash "$NSH" package . --target windows --out dist-win || exit 1

  OUT="dist-win"
  [ -d "$OUT/Kinsbuild" ] && mv "$OUT/Kinsbuild" "$OUT/$NAME"
  [ -f "$OUT/$NAME/Kinsbuild.exe" ] && mv "$OUT/$NAME/Kinsbuild.exe" "$OUT/$NAME/$NAME.exe"
  cp README.md "$OUT/$NAME/" 2>/dev/null || true
  rm -f "$OUT"/*.iss 2>/dev/null || true
  rm -f "$OUT/Kinsbuild.zip" 2>/dev/null || true

  python mkzip.py "$OUT/$NAME" "$OUT/$NAME-win.zip"
  echo "-- Windows: $OUT/$NAME/$NAME.exe"
fi

if [ "$TARGET" = "all" ] || [ "$TARGET" = "web" ]; then
  rm -rf dist 2>/dev/null || true
  bash "$NSH" package . --target web --out dist || exit 1
  [ -d "dist/Kinsbuild" ] && mv "dist/Kinsbuild" "dist/${NAME}-web"
  echo "-- Web: dist/${NAME}-web/index.html"
fi
