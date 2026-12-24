#!/bin/bash
# Só no ramo de teste, ver sobras.m
HERE="$(cd "$(dirname "$0")" && pwd)"; SHARED="$HERE/../../../ios/Shared"; W="$(mktemp -d)"; mkdir -p "$W/www"
head -c 20971520 /dev/urandom > "$W/www/20.mp4"
sed "s#^        modo, _, nome = .*#        modo, _, nome = self.path.split('?')[0].lstrip('/').rpartition('/')#" "$HERE/servidor.py" > "$W/servidor.py"
python3 "$W/servidor.py" "$W/www" 8098 >> "$W/servidor.log" 2>&1 & WEB=$!
clang -fobjc-arc -Wall -Wno-deprecated-declarations -I "$HERE/stubs" -I "$HERE/stubs-mac" -I "$SHARED" \
  "$HERE/sobras.m" "$SHARED/KeyconSmartVideo.m" "$SHARED/KeyconVideoEncoder.m" -o "$W/sobras" \
  -framework Foundation -framework AVFoundation -framework CoreMedia -framework CoreVideo -framework AudioToolbox -framework CoreGraphics || exit 1
"$W/sobras" http://127.0.0.1:8098/
kill $WEB; echo "servidor:"; cat "$W/servidor.log"
