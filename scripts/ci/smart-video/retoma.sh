#!/bin/bash
# Só no ramo de teste, ver sobras.m e espaco.m
HERE="$(cd "$(dirname "$0")" && pwd)"; SHARED="$HERE/../../../ios/Shared"
# Fora da pasta temporária do usuário: ela dá lugar a um disco de 40 MB no fim
W="/tmp/retoma.$$"; mkdir -p "$W/www"
head -c 20971520 /dev/urandom > "$W/www/20.mp4"; head -c 62914560 /dev/urandom > "$W/www/60.mp4"
sed "s#^        modo, _, nome = .*#        modo, _, nome = self.path.split('?')[0].lstrip('/').rpartition('/')#" "$HERE/lab/servidor.py" > "$W/servidor.py"
python3 "$W/servidor.py" "$W/www" 8098 >> "$W/servidor.log" 2>&1 & WEB=$!
for t in sobras espaco; do
  clang -fobjc-arc -Wall -Wno-deprecated-declarations -I "$HERE/stubs" -I "$HERE/stubs-mac" -I "$SHARED" \
    "$HERE/$t.m" "$SHARED/KeyconSmartVideo.m" "$SHARED/KeyconVideoEncoder.m" -o "$W/$t" \
    -framework Foundation -framework AVFoundation -framework CoreMedia -framework CoreVideo -framework AudioToolbox -framework CoreGraphics || exit 1
done
"$W/sobras" http://127.0.0.1:8098/
echo "== A conta do espaço"
"$W/espaco" http://127.0.0.1:8098/ conta
echo "== O disco enche no meio"
T="$(getconf DARWIN_USER_TEMP_DIR)"; echo "       pasta temporária: $T (TMPDIR=$TMPDIR)"
hdiutil create -quiet -size 40m -fs HFS+ -volname Cheio "$W/cheio.dmg"
if hdiutil attach -quiet -nobrowse -mountpoint "$T" "$W/cheio.dmg"; then
  df -h "$T" | tail -1
  "$W/espaco" http://127.0.0.1:8098/ cheio
  df -h "$T" | tail -1; ls -la "$T" | tail -8
  hdiutil detach -quiet -force "$T"
else
  echo "NÃO DEU para pôr o disco de 40 MB no lugar da pasta temporária"
fi
kill $WEB; echo "servidor:"; cat "$W/servidor.log"
