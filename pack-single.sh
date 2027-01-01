#!/usr/bin/env bash
# 打单文件 exe：把 dist-win 里那个带版本号的目录塞进一个自解压 exe。
# 双击 → 静默解压到 %LOCALAPPDATA%\Kinsbuild\<版本> → 直接启动，无需管理员。
#
#   bash pack-single.sh            # 用 nsh.json 里的版本
#   bash pack-single.sh 1.27.0     # 指定版本
#
# 可用环境变量 MAKENSIS 指定 makensis.exe 的路径。
set -u

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

VER="${1:-$(node -e "console.log(require('./nsh.json').version)")}"
NAME="Kinsbuild-v${VER}"
SRC="dist-win/$NAME"
OUT="dist-win/${NAME}-单文件.exe"
MAKENSIS="${MAKENSIS:-makensis}"

if [ ! -x "$MAKENSIS" ]; then
  echo "找不到 makensis：$MAKENSIS（安装 NSIS 或设置环境变量 MAKENSIS）"
  exit 1
fi
if [ ! -d "$SRC" ]; then
  echo "没有 $SRC，先跑 bash pack.sh win"
  exit 1
fi

# NSIS 要 UTF-8 BOM，否则报 Bad text encoding
python - "$APP_DIR/single.nsi" <<'OFF'
import sys
p = sys.argv[1]
b = open(p, 'rb').read()
if not b.startswith(b'\xef\xbb\xbf'):
    open(p, 'wb').write(b'\xef\xbb\xbf' + b)
OFF

"$MAKENSIS" -V2 \
  -DVER="$VER" \
  -DSRC="$(cd "$SRC" && pwd -W 2>/dev/null || echo "$PWD/$SRC")" \
  -DOUTFILE="$(cd dist-win && pwd -W 2>/dev/null || echo "$PWD/dist-win")/${NAME}-单文件.exe" \
  "$APP_DIR/single.nsi" | tail -3

if [ -f "$OUT" ]; then
  echo "-- 单文件: $OUT ($(( $(stat -c %s "$OUT") / 1024 / 1024 )) MB)"
else
  echo "!! 编译失败"
  exit 1
fi
