#!/bin/bash
# Testa no Mac o módulo que prepara os vídeos do teclado (ios/Shared/KeyconSmartVideo.m) com
# vídeos de verdade: cria os arquivos com o ffmpeg, prepara e confere o resultado.
# Uso (num Mac): bash scripts/ci/smart-video/run.sh
# O colar no WhatsApp só dá para conferir num iPhone; aqui é a análise e a conversão.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../.."
W="$(mktemp -d)"; mkdir -p "$W/in" "$W/out" "$W/kbd"
command -v ffmpeg >/dev/null || HOMEBREW_NO_AUTO_UPDATE=1 brew install -q ffmpeg >/dev/null 2>&1
ff() { ffmpeg -hide_banner -loglevel error -y "$@" || echo "ffmpeg falhou: ${*: -1}"; }
src() { echo "testsrc2=size=$1:rate=$2:duration=$3,noise=alls=${4:-30}:allf=t"; }
tone() { echo "sine=frequency=440:duration=$1:sample_rate=48000"; }
FAST="-c:v libx264 -preset ultrafast -pix_fmt yuv420p"
cd "$W/in"
# Nomes com "serve" devem ir como estão; "quebrado" deve ser recusado; o resto, otimizado
ff -f lavfi -i "$(src 1280x720 30 8 5)" -f lavfi -i "$(tone 8)" $FAST -b:v 3M -maxrate 4M -bufsize 4M -c:a aac 01-serve.mp4 &
ff -f lavfi -i "$(src 1920x1080 30 30)" -f lavfi -i "$(tone 30)" $FAST -b:v 9M -minrate 9M -maxrate 9M -bufsize 9M -c:a aac 02-33mb.mp4 &
ff -f lavfi -i "$(src 1280x720 30 5 5)" -f lavfi -i "$(tone 5)" $FAST -b:v 3M -maxrate 4M -bufsize 4M -c:a libmp3lame 03-audio-mp3.mp4 &
ff -f lavfi -i "$(src 1920x1080 30 25)" $FAST -b:v 20M -minrate 20M -maxrate 20M -bufsize 20M 04-sem-som-60mb.mp4 &
wait
# Em pé (gravado deitado, com a marca de rotação) e HDR (HLG de 10 bits), como a câmera do iPhone
ff -f lavfi -i "testsrc2=size=1920x1080:rate=60:duration=20" -f lavfi -i "$(tone 20)" -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le \
  -b:v 40M -x265-params "log-level=error:strict-cbr=1:vbv-maxrate=40000:vbv-bufsize=40000:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc" \
  -color_primaries bt2020 -color_trc arib-std-b67 -colorspace bt2020nc -tag:v hvc1 -c:a aac h.mov &
ff -f lavfi -i "$(src 1280x720 30 360 20)" -f lavfi -i "$(tone 360)" $FAST -b:v 6M -minrate 6M -maxrate 6M -bufsize 6M -c:a aac 06-6min-250mb.mp4 &
wait
ff -display_rotation 90 -i h.mov -c copy -tag:v hvc1 05-em-pe-hdr.mov; rm -f h.mov
ff -f lavfi -i "$(src 1920x1080 30 120 60)" -f lavfi -i "$(tone 120)" $FAST -b:v 72M -minrate 72M -maxrate 72M -bufsize 72M -c:a aac 07-1gb.mp4
head -c 3000000 /dev/urandom > 08-quebrado.mp4
ls -l "$W/in"

clang -fobjc-arc -O1 -Wall -Wno-deprecated-declarations -I "$HERE/stubs" -I "$HERE/stubs-mac" -I "$ROOT/ios/Shared" \
  "$HERE/main.m" "$ROOT/ios/Shared/KeyconSmartVideo.m" -o "$W/teste" \
  -framework Foundation -framework AVFoundation -framework CoreMedia -framework CoreVideo -framework AudioToolbox -framework CoreGraphics || exit 1

FAIL=0
echo "== APP, limite 24 MB"; "$W/teste" "$W/in" "$W/out" 24 app || FAIL=1
echo "== TECLADO, limite 24 MB, só os curtos"; mkdir "$W/short"; ln "$W"/in/0[1-5]* "$W/short/"
"$W/teste" "$W/short" "$W/kbd" 24.0001 teclado || FAIL=1
echo "== APP, limite 64 MB (o 02 cabe como está)"; mkdir "$W/one" "$W/o64"; ln "$W/in/04-sem-som-60mb.mp4" "$W/one/04-serve-64.mp4"; ln "$W/in/07-1gb.mp4" "$W/one/"
"$W/teste" "$W/one" "$W/o64" 64 app || FAIL=1

echo "== Por fora (ffprobe): índice no começo do arquivo e a imagem na posição certa"
for f in "$W"/out/0[2-7]*; do
  n="$(basename "$f")"; o="$(ls "$W"/in/"${n%.*}".*)"
  order="$(ffprobe -v trace "$f" 2>&1 | grep -oE "type:'(moov|mdat)'" | awk '!s[$0]++' | tr '\n' ' ')"
  size="$(ffprobe -v error -select_streams v -show_entries stream=codec_name,profile,width,height,color_transfer -of csv=p=0 "$f")"
  ssim="$(ffmpeg -hide_banner -ss 2 -i "$f" -ss 2 -i "$o" -frames:v 1 -lavfi "[0:v]scale=270:-2,format=yuv420p[a];[1:v][0:v]scale2ref=270:-2[b][c];[c]nullsink;[b]format=yuv420p[d];[a][d]ssim" -f null - 2>&1 | grep -oE 'All:[0-9.]+' )"
  echo "$n | $order | $size | semelhança $ssim"
  case "$order" in "type:'moov'"*) ;; *) echo "    FALHOU: índice no fim"; FAIL=1;; esac
done
rm -rf "$W"
[ $FAIL = 0 ] && echo "SMART VIDEO: APROVADO" || echo "SMART VIDEO: REPROVADO"
exit $FAIL
