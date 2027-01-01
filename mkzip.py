import os
import sys
import zipfile

# 用 dir 的父目录做压缩根，这样解压出来是一个带版本号的文件夹
src, out = sys.argv[1], sys.argv[2]
root = os.path.dirname(os.path.abspath(src))
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for base, _, files in os.walk(src):
        for f in files:
            p = os.path.join(base, f)
            z.write(p, os.path.relpath(p, root))
print("zip:", out, round(os.path.getsize(out) / 1024 / 1024, 1), "MB")
