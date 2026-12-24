#!/bin/bash
# Experimento (só num ramo de teste): compara a memória de cada jeito de converter, no Mac e no simulador.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../../.."
OUT="${LAB_OUT:-$(mktemp -d)}"; W="$(mktemp -d)"; mkdir -p "$OUT" "$W/in" "$W/out"
since() { printf '%4ds  %s\n' $SECONDS "$*"; }
limite() { perl -e 'alarm shift; exec @ARGV' "$@"; }
sysctl -n machdep.cpu.brand_string hw.ncpu hw.memsize; sw_vers | tr '\n' ' '; echo
. "$HERE/../ffmpeg.sh"; ffmpeg_pronto "$W/ffmpeg" || exit 1
SDK="$(xcrun --sdk iphonesimulator --show-sdk-path)"; ARCH="$(uname -m)"
FLAGS="-fobjc-arc -O1 -DKSV_MEDE -Wno-deprecated-declarations -I $ROOT/ios/Shared $HERE/memoria.m $ROOT/ios/Shared/KeyconVideoEncoder.m -framework Foundation -framework AVFoundation -framework CoreMedia -framework CoreVideo -framework AudioToolbox -framework CoreGraphics"
clang $FLAGS -o "$W/memoria-mac" || exit 1
xcrun --sdk iphonesimulator clang -target "$ARCH-apple-ios15.5-simulator" -isysroot "$SDK" $FLAGS -o "$W/memoria-sim" || exit 1
codesign -s - -f "$W/memoria-sim" 2>/dev/null
since compilado

ff() { ffmpeg -hide_banner -loglevel error -y "$@" || echo "ffmpeg falhou: ${*: -1}"; }
src() { echo "testsrc2=size=$1:rate=$2:duration=$3,noise=alls=${4:-30}:allf=t"; }
tone() { echo "sine=frequency=440:duration=$1:sample_rate=48000"; }
FAST="-c:v libx264 -preset ultrafast -pix_fmt yuv420p"
cd "$W/in"
ff -f lavfi -i "$(src 1920x1080 30 8 40)" -f lavfi -i "$(tone 8)" $FAST -b:v 34M -minrate 34M -maxrate 34M -bufsize 34M -c:a aac hd.mp4 &
# Como a câmera: deitado com a marca de rotação, 4K, 60 por segundo, HDR de 10 bits
( ff -f lavfi -i "$(src 3840x2160 60 3 10)" -f lavfi -i "$(tone 3)" -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -b:v 50M \
    -x265-params "log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc" \
    -color_primaries bt2020 -color_trc arib-std-b67 -colorspace bt2020nc -tag:v hvc1 -c:a aac "$W/h.mov"
  ff -display_rotation 90 -i "$W/h.mov" -c copy -tag:v hvc1 4k-hdr.mov ) &
( ff -f lavfi -i "$(src 1280x720 30 15 20)" -f lavfi -i "$(tone 15)" $FAST -b:v 8M -minrate 8M -maxrate 8M -bufsize 8M -c:a aac "$W/a.mp4"
  ff -stream_loop 5 -i "$W/a.mp4" -c copy 90s.mp4 ) &
wait; since "vídeos"; ls -l "$W/in" | awk 'NR > 1 { printf "      %-12s %7.1f MB\n", $9, $5 / 1048576 }'

defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
RT="$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
found = [r for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and r["name"].startswith("iOS")]
sdk = sys.argv[1].split(".")[0]
same = [r for r in found if r["version"].split(".")[0] == sdk] or found
print(sorted(same, key=lambda r: [int(n) for n in r["version"].split(".")])[-1]["identifier"])' "$(xcrun --sdk iphonesimulator --show-sdk-version)")"
UDID="$(xcrun simctl create Mem com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$RT")"
xcrun simctl boot "$UDID"; limite 420 xcrun simctl bootstatus "$UDID" -b > /dev/null; since "simulador $RT"
sleep 20

roda() { # onde, jeito, vídeo, lado, limite
  local onde="$1" jeito="$2" video="$3" lado="$4" mb="$5" name="$1-${2//:/-}-${3%.*}-$4-$5" pid i
  if [ "$onde" = mac ]; then limite 240 "$W/memoria-mac" "$jeito" "$W/in/$video" "$W/out/$name.mp4" "$lado" "$mb" > "$W/$name.log" 2>&1 & else
    limite 240 xcrun simctl spawn "$UDID" "$W/memoria-sim" "$jeito" "$W/in/$video" "$W/out/$name.mp4" "$lado" "$mb" > "$W/$name.log" 2>&1 & fi
  pid=$!
  # No meio da conversão: de que é a memória, e quem está trabalhando
  if [ "${OLHA:-}" ]; then
    sleep "$OLHA"
    i="$(pgrep -f "memoria-$onde $jeito" | tail -1)"
    { echo "== $name"; footprint "$i" 2>/dev/null | head -45; ps -Ao pid,pcpu,rss,comm | sort -k2 -rn | head -8; sample "$i" 1 2>/dev/null | grep -oE '(Fig|VT|FAR|remaker|Remaker|H264|avc|vImage|GLT|MTL)[A-Za-z0-9_]{3,60}' | sort | uniq -c | sort -rn | head -25; } >> "$OUT/meio.txt" 2>&1
  fi
  wait $pid; i=$?
  grep '^R|' "$W/$name.log" | sed "s/^R/$onde/" || { echo "$onde|$jeito|$video|$lado|$mb MB|NÃO TERMINOU ($i)"; tail -3 "$W/$name.log"; }
}
echo "== Resultado"
for onde in sim mac; do
  OLHA=4 roda $onde atual hd.mp4 720 24
  roda $onde atual hd.mp4 480 24
  OLHA=4 roda $onde enxuto hd.mp4 720 24
  roda $onde enxuto hd.mp4 480 24
  OLHA=4 roda $onde servico:AVAssetExportPreset1280x720 hd.mp4 720 24
  roda $onde servico:AVAssetExportPreset960x540 hd.mp4 540 24
  roda $onde servico:AVAssetExportPreset640x480 hd.mp4 480 24
  roda $onde servico:AVAssetExportPresetMediumQuality hd.mp4 480 24
  since "$onde hd"
  roda $onde atual 4k-hdr.mov 480 24
  roda $onde enxuto 4k-hdr.mov 480 24
  roda $onde servico:AVAssetExportPreset640x480 4k-hdr.mov 480 24
  roda $onde servico:AVAssetExportPreset960x540 4k-hdr.mov 540 24
  since "$onde 4k"
  # O limite de tamanho do serviço baixa a qualidade ou corta o vídeo?
  for mb in 0 24 12 6 3; do roda $onde servico:AVAssetExportPreset640x480 90s.mp4 480 $mb; done
  for mb in 0 24 12 6; do roda $onde servico:AVAssetExportPreset960x540 90s.mp4 540 $mb; done
  roda $onde servico:AVAssetExportPreset1280x720 90s.mp4 720 24
  roda $onde servico:AVAssetExportPresetMediumQuality 90s.mp4 480 12
  roda $onde servico:AVAssetExportPresetLowQuality 90s.mp4 240 0
  since "$onde 90s"
done
echo "== Imagem (semelhança com o original, na mesma posição)"
for f in "$W"/out/sim-*-{hd,4k-hdr}-*.mp4; do
  n="$(basename "$f")"; case "$n" in *4k-hdr*) o="$W/in/4k-hdr.mov";; *) o="$W/in/hd.mp4";; esac
  s="$(ffprobe -v error -select_streams v -show_entries stream=width,height,color_transfer:stream_side_data=rotation -of csv=p=0 "$f" | tr '\n' ' ')"
  sc="scale=270:480,format=yuv420p"; case "$n" in *-hd-*) sc="scale=480:270,format=yuv420p";; esac
  q="$(ffmpeg -hide_banner -ss 1 -i "$f" -ss 1 -i "$o" -frames:v 1 -lavfi "[0:v]$sc[a];[1:v]$sc[b];[a][b]ssim" -f null - 2>&1 | grep -oE 'All:[0-9.]+')"
  echo "$n | $s | $q"
  ffmpeg -hide_banner -loglevel error -y -ss 1 -i "$f" -frames:v 1 -vf "scale=iw/2:-2" "$OUT/${n%.mp4}.jpg"
done
echo "== No meio"; cat "$OUT/meio.txt"
since fim
