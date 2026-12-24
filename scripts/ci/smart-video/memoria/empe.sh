#!/bin/bash
# Experimento: que tamanho sai pelo serviço do iPhone num vídeo gravado em pé, com e sem a composição.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../../.."
OUT="${LAB_OUT:-$(mktemp -d)}"; W="$(mktemp -d)"; mkdir -p "$OUT" "$W/in" "$W/out"
since() { printf '%4ds  %s\n' $SECONDS "$*"; }
limite() { perl -e 'alarm shift; exec @ARGV' "$@"; }
liga() {
  local rt
  rt="$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
found = [r for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and r["name"].startswith("iOS")]
sdk = sys.argv[1].split(".")[0]
same = [r for r in found if r["version"].split(".")[0] == sdk] or found
print(sorted(same, key=lambda r: [int(n) for n in r["version"].split(".")])[-1]["identifier"])' "$(xcrun --sdk iphonesimulator --show-sdk-version)")"
  xcrun simctl create Mem com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$rt" > "$W/udid"
  xcrun simctl boot "$(cat "$W/udid")"; limite 420 xcrun simctl bootstatus "$(cat "$W/udid")" -b > /dev/null; since "simulador $rt"
}
liga & L=$!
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
for v in deitado:1920x1080 empe:1080x1920 quadrado:1080x1080 quatro-cinco:1080x1350 empe720:720x1280; do
  ff -f lavfi -i "$(src "${v#*:}" 30 4 20)" -f lavfi -i "$(tone 4)" $FAST -b:v 20M -minrate 20M -maxrate 20M -bufsize 20M -c:a aac "${v%:*}.mp4" &
done
( ff -f lavfi -i "$(src 3840x2160 60 2 10)" -f lavfi -i "$(tone 2)" -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le -b:v 50M \
    -x265-params "log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc" \
    -color_primaries bt2020 -color_trc arib-std-b67 -colorspace bt2020nc -tag:v hvc1 -c:a aac "$W/h.mov"
  ff -display_rotation 90 -i "$W/h.mov" -c copy -tag:v hvc1 4k-hdr.mov ) &
( ff -f lavfi -i "$(src 720x1280 30 10 12)" -f lavfi -i "$(tone 10)" $FAST -b:v 12M -minrate 12M -maxrate 12M -bufsize 12M -x264-params nal-hrd=cbr:force-cfr=1 -c:a aac "$W/a.mp4"
  ff -stream_loop 3 -i "$W/a.mp4" -c copy longo-empe.mp4 ) &
wait $(jobs -p | grep -v "^$L$"); since "vídeos"
P=AVAssetExportPreset; H=${P}HighestQuality
roda() { # onde, jeito, vídeo, lado, limite
  local onde="$1" jeito="$2" video="$3" lado="$4" mb="$5" name; name="$1-${2//:/-}-${3%.*}-$4-$5"
  if [ "$onde" = mac ]; then limite 200 "$W/memoria-mac" "$jeito" "$W/in/$video" "$W/out/$name.mp4" "$lado" "$mb" > "$W/$name.log" 2>&1
  else limite 200 xcrun simctl spawn "$(cat "$W/udid")" "$W/memoria-sim" "$jeito" "$W/in/$video" "$W/out/$name.mp4" "$lado" "$mb" > "$W/$name.log" 2>&1; fi
  local fim=$?
  grep -a -oE 'R\|(atual|enxuto|servico|composto).*' "$W/$name.log" | tail -1 | sed "s/^/$onde /" | grep . || { echo "$onde|$jeito|$video|$lado|$mb MB|NÃO TERMINOU ($fim)"; tail -3 "$W/$name.log"; }
}
bateria() {
  local onde="$1" v
  for v in empe quadrado quatro-cinco empe720; do
    roda $onde servico:${P}1280x720 $v.mp4 720 24
    roda $onde servico:${P}960x540 $v.mp4 540 24
    roda $onde composto:$H $v.mp4 720 24
  done
  roda $onde servico:${P}1920x1080 empe.mp4 1080 24
  roda $onde composto:${P}1280x720 empe.mp4 720 24
  roda $onde composto:$H empe.mp4 480 24
  roda $onde servico:${P}1280x720 deitado.mp4 720 24
  roda $onde composto:$H deitado.mp4 720 24
  roda $onde composto:$H deitado.mp4 480 24
  roda $onde servico:${P}1280x720 4k-hdr.mov 720 24
  roda $onde composto:$H 4k-hdr.mov 720 24
  roda $onde composto:$H 4k-hdr.mov 480 24
  # O limite vale também com a composição? E o bitrate pedido por ele?
  for mb in 24 12; do roda $onde composto:$H longo-empe.mp4 720 $mb; done
  roda $onde composto:$H longo-empe.mp4 480 8
  roda $onde servico:${P}960x540 longo-empe.mp4 540 24
  since "$onde"
}
echo "== Resultado"
bateria mac
wait $L; bateria sim
echo "== Imagem"
for f in "$W"/out/*.mp4; do
  n="$(basename "$f")"; o=""; for v in "$W"/in/*; do case "$n" in *"-$(basename "${v%.*}")-"*) o="$v";; esac; done
  s="$(ffprobe -v error -select_streams v -show_entries stream=codec_name,profile,width,height,color_transfer,r_frame_rate:stream_side_data=rotation -of csv=p=0 "$f" | tr '\n' ' ')"
  d="$(ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 "$o" | head -1)"
  sc="scale=270:480,format=yuv420p"; case "$n" in *quadrado*) sc="scale=360:360,format=yuv420p";; *deitado*) sc="scale=480:270,format=yuv420p";; *quatro-cinco*) sc="scale=360:450,format=yuv420p";; esac
  q="$(ffmpeg -hide_banner -ss 1 -i "$f" -ss 1 -i "$o" -frames:v 1 -lavfi "[0:v]$sc[a];[1:v]$sc[b];[a][b]ssim" -f null - 2>&1 | grep -oE 'All:[0-9.]+')"
  echo "$n | $s | de $d | $q"
done
xcrun simctl delete "$(cat "$W/udid")"; since fim
