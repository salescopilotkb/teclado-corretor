#!/bin/bash
# Testa no Mac o módulo que prepara os vídeos do teclado (ios/Shared/KeyconSmartVideo.m) com
# vídeos de verdade: cria os arquivos com o ffmpeg, prepara e confere o resultado.
# Uso (num Mac): bash scripts/ci/smart-video/run.sh
# O colar no WhatsApp só dá para conferir num iPhone; aqui é a análise e a conversão.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../../.."
W="$(mktemp -d)"; mkdir -p "$W/in" "$W/out" "$W/log"
since() { printf '%4ds  %s\n' $SECONDS "$*"; }

. "$HERE/ffmpeg.sh"; ffmpeg_pronto "$W/ffmpeg" || exit 1
clang -fobjc-arc -O1 -Wall -Wno-deprecated-declarations -I "$HERE/stubs" -I "$HERE/stubs-mac" -include "$HERE/stubs-mac/pasta.h" -I "$ROOT/ios/Shared" \
  "$HERE/main.m" "$ROOT/ios/Shared/KeyconSmartVideo.m" "$ROOT/ios/Shared/KeyconVideoEncoder.m" -o "$W/teste" \
  -framework Foundation -framework AVFoundation -framework CoreMedia -framework CoreVideo -framework AudioToolbox -framework CoreGraphics || exit 1
since "compilado"

ff() { ffmpeg -hide_banner -loglevel error -y "$@" || echo "ffmpeg falhou: ${*: -1}"; }
src() { echo "testsrc2=size=$1:rate=$2:duration=$3,noise=alls=${4:-30}:allf=t"; }
tone() { echo "sine=frequency=440:duration=$1:sample_rate=48000"; }
rate() { echo "-b:v $1 -minrate $1 -maxrate $1 -bufsize $1"; }
FAST="-c:v libx264 -preset ultrafast -pix_fmt yuv420p"
mkdir "$W/longos" "$W/o-longos" "$W/o-longos-teclado" "$W/o-giga"
mkdir "$W/sons" "$W/o-sons"
cd "$W/in"
# Poucos quadros por segundo: o que pesa na conversão são os quadros, não os MB, e o Mac da CI não
# tem placa de vídeo. Nomes com "serve" devem ir como estão; "quebrado" deve ser recusado; o resto, otimizado
ff -f lavfi -i "$(src 1280x720 30 8 5)" -f lavfi -i "$(tone 8)" $FAST -b:v 3M -maxrate 4M -bufsize 4M -c:a aac 01-serve.mp4 &
ff -f lavfi -i "$(src 1920x1080 15 8 60)" -f lavfi -i "$(tone 8)" $FAST $(rate 34M) -c:a aac 02-33mb.mp4 &
# Som de câmera (PCM): converte. MP3 dentro do MP4 o iPhone não lê: o pequeno vai como está, e o
# grande tem de ser recusado, porque sairia mudo
ff -f lavfi -i "$(src 1280x720 15 5 5)" -f lavfi -i "$(tone 5)" $FAST -b:v 3M -maxrate 4M -bufsize 4M -c:a pcm_s16le 03-som-pcm.mov &
ff -f lavfi -i "$(src 1280x720 15 5 5)" -f lavfi -i "$(tone 5)" $FAST -b:v 3M -maxrate 4M -bufsize 4M -c:a libmp3lame 12-mp3-serve.mp4 &
ff -f lavfi -i "$(src 1280x720 15 6 80)" -f lavfi -i "$(tone 6)" $FAST $(rate 42M) -c:a libmp3lame 13-mp3-quebrado.mp4 &
ff -f lavfi -i "$(src 1920x1080 15 8 80)" $FAST $(rate 62M) 04-sem-som-60mb.mp4 &
# iPhone 16: duas faixas do mesmo som, a segunda desligada (Áudio Espacial). A primeira é silêncio e
# a segunda, um apito: se o apito aparecer no resultado, as duas foram juntadas
ff -f lavfi -i "$(src 1280x720 15 6 80)" -f lavfi -i "anullsrc=r=48000:cl=stereo:d=6" -f lavfi -i "$(tone 6)" -map 0:v -map 1:a -map 2:a \
  $FAST $(rate 42M) -c:a aac -disposition:a:0 default -disposition:a:1 0 09-dois-sons.mov &
# Som 3 s mais longo que a imagem, e imagem que começa 0,5 s depois do som: sem quadros pretos
ff -f lavfi -i "$(src 1280x720 15 5 5)" -f lavfi -i "$(tone 8)" $FAST -b:v 3M -c:a pcm_s16le 10-som-maior.mov &
ff -itsoffset 0.5 -f lavfi -i "$(src 1280x720 15 5 5)" -f lavfi -i "$(tone 5)" -map 0:v -map 1:a $FAST -b:v 3M -c:a pcm_s16le 11-imagem-depois.mov &
# Só para os casos: MOV que já serve
ff -f lavfi -i "$(src 1280x720 30 5 5)" -f lavfi -i "$(tone 5)" $FAST -b:v 2M -c:a aac "$W/serve.mov" &
# Em pé (gravado deitado, com a marca de rotação) e HDR (HLG de 10 bits), como a câmera do iPhone
( ff -f lavfi -i "$(src 1920x1080 60 6 40)" -f lavfi -i "$(tone 6)" -c:v libx265 -preset ultrafast -pix_fmt yuv420p10le \
  -b:v 40M -x265-params "log-level=error:strict-cbr=1:vbv-maxrate=40000:vbv-bufsize=40000:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc" \
  -color_primaries bt2020 -color_trc arib-std-b67 -colorspace bt2020nc -tag:v hvc1 -c:a aac "$W/h.mov"
  ff -display_rotation 90 -i "$W/h.mov" -c copy -tag:v hvc1 05-em-pe-hdr.mov ) &
# Em pé e já guardado assim, sem marca de rotação: como sai dos editores (CapCut, Instagram)
ff -f lavfi -i "$(src 1080x1920 15 8 30)" -f lavfi -i "$(tone 8)" $FAST $(rate 34M) -c:a aac 15-em-pe-editor.mp4 &
# Os longos: um trecho repetido, sem gerar tudo de novo (3 min; 1 min e 1 GB). A imagem é comum, e o
# resto do bitrate é enchimento: com ruído no lugar dele, nenhum codificador chegaria ao limite
CHEIO="-x264-params nal-hrd=cbr:force-cfr=1"
( ff -f lavfi -i "$(src 854x480 10 20 12)" -f lavfi -i "$(tone 20)" $FAST $(rate 6M) $CHEIO -c:a aac "$W/a.mp4"
  # 8 min em 5 MB: o mesmo aperto de uns 38 min em 24 MB. E 12 min, que não cabem nem na menor qualidade
  ff -stream_loop 23 -i "$W/a.mp4" -c copy "$W/longos/17-extremo.mp4"
  ff -stream_loop 35 -i "$W/a.mp4" -c copy "$W/longos/18-quebrado-longo.mp4"
  ff -stream_loop 8 -i "$W/a.mp4" -c copy 06-3min.mp4 ) &
( ff -f lavfi -i "$(src 1920x1080 10 10 12)" -f lavfi -i "$(tone 10)" $FAST $(rate 146M) $CHEIO -c:a aac "$W/b.mp4"
  ff -stream_loop 5 -i "$W/b.mp4" -c copy 07-1gb.mp4 ) &
# Som pesado (ruído, 192 kbps) num limite de 5 MB: o mesmo aperto de uns 4 min em 24 MB
mkdir "$W/som"
ff -f lavfi -i "$(src 1280x720 15 45 12)" -f lavfi -i "anoisesrc=d=45:c=pink:r=48000:a=0.6" $FAST $(rate 8M) $CHEIO -c:a aac -b:a 192k "$W/som/14-som-alto.mp4" &
# E um longo para esse limite: a conta já dá 360p
ff -f lavfi -i "$(src 1280x720 30 60 12)" -f lavfi -i "$(tone 60)" $FAST $(rate 5M) $CHEIO -c:a aac "$W/som/16-longo.mp4" &
head -c 3000000 /dev/urandom > 08-quebrado.mp4
# Áudios: como o app grava (M4A mono), MP3 e WAV em dois canais, AAC puro, de meio minuto e de um segundo; um de
# 30 min, que aperta mas cabe em 24 MB; e um de 50 min, que não cabe
som() { ff -f lavfi -i "sine=frequency=440:duration=$1:sample_rate=48000" "${@:2}"; }
som 30 -ac 1 -c:a aac -b:a 96k "$W/sons/1-gravado.m4a" &
som 30 -ac 2 -c:a libmp3lame -b:a 192k "$W/sons/2-musica.mp3" &
som 30 -ac 2 "$W/sons/3-som.wav" &
som 30 -ac 2 -c:a aac "$W/sons/4-puro.aac" &
som 1 -ac 1 -c:a aac "$W/sons/5-curto.m4a" &
som 1800 -ac 1 -c:a aac -b:a 64k "$W/sons/6-meia-hora.m4a" &
som 3000 -ac 1 -c:a aac -b:a 64k "$W/sons/7-quebrado-50min.m4a" &
wait
since "vídeos criados"; ls -l "$W/in" | awk 'NR > 1 { printf "      %-22s %7.1f MB\n", $9, $5 / 1048576 }'

# Cada parte num processo, com as pastas dela, todas ao mesmo tempo
LIMIT="${LIMIT:-600}"
part() { # nome, argumentos do teste
  local name="$1" log="$W/log/$1" pid i; shift
  mkdir -p "$W/tmp-$name"
  TMPDIR="$W/tmp-$name/" "$W/teste" "$@" > "$log" 2>&1 & pid=$!
  for ((i = 0; i < LIMIT; i++)); do kill -0 $pid 2>/dev/null || break; sleep 1; done
  if kill -0 $pid 2>/dev/null; then
    echo "    FALHOU: não terminou em $LIMIT s" >> "$log"
    kill -9 $pid
  fi
  wait $pid 2>/dev/null; echo $? > "$log.fim"
}
mkdir "$W/curtos" "$W/teclado" "$W/o-teclado" "$W/o-sozinho" "$W/o-som" "$W/longo" "$W/giga"
ln 0[1-5]* 08* 09* 1* "$W/curtos/"; ln 0[1-5]* 08* 09* 10* 13* 15* "$W/teclado/"; ln 06* "$W/longo/"; ln 07* "$W/giga/"
part 1-casos casos "$W/in/06-3min.mp4" "$W/in/02-33mb.mp4" "$W/serve.mov" "$W/in/03-som-pcm.mov" &
part a-sons sons "$W/sons" "$W/o-sons" &
part 2-app-24MB videos "$W/curtos" "$W/out" 24 app &
# 3 min em 12 MB: o mesmo aperto de 6 min em 24 MB
part 3-app-12MB-3min videos "$W/longo" "$W/out" 12 app &
part 4-app-24MB-1GB videos "$W/giga" "$W/out" 24 app &
part 5-teclado-24MB videos "$W/teclado" "$W/o-teclado" 24 teclado &
part 6-teclado-sozinho-24MB videos "$W/teclado" "$W/o-sozinho" 24 sozinho &
part 7-app-5MB-longos videos "$W/longos" "$W/o-longos" 5 app &
part 9-teclado-5MB-longos videos "$W/longos" "$W/o-longos-teclado" 5 teclado &
part 0-teclado-24MB-1GB videos "$W/giga" "$W/o-giga" 24 teclado &
part 8-teclado-5MB videos "$W/som" "$W/o-som" 5 teclado &
wait
FAIL=0
for log in "$W"/log/?-*; do
  case "$log" in *.fim) continue;; esac
  echo "== $(basename "$log")"; cat "$log"
  [ "$(cat "$log.fim")" = 0 ] || FAIL=1
done
since "convertidos"

echo "== iPhone 16: som do resultado (deve ser silêncio)"
for d in out o-teclado o-sozinho; do
  loud="$(ffmpeg -hide_banner -i "$W/$d/09-dois-sons.mp4" -af volumedetect -vn -f null - 2>&1 | grep -oE 'max_volume: [-0-9.]+' | grep -oE '[-0-9.]+$')"
  echo "$d: ${loud:-?} dB"
  awk -v v="${loud:-0}" 'BEGIN { exit !(v < -60) }' || { echo "    FALHOU: juntou a faixa desligada"; FAIL=1; }
done

echo "== Áudios: o som continua lá, no mesmo volume"
for f in "$W"/sons/[1-6]*; do
  volume() { ffmpeg -hide_banner -i "$1" -af volumedetect -vn -f null - 2>&1 | grep -oE 'mean_volume: [-0-9.]+' | grep -oE '[-0-9.]+$'; }
  was="$(volume "$f")"; now="$(volume "$W/o-sons/$(basename "$f").mp4")"
  echo "$(basename "$f"): de ${was:-?} para ${now:-?} dB"
  awk -v a="${was:-0}" -v b="${now:--99}" 'BEGIN { d = a - b; exit !(d < 4 && d > -4) }' || { echo "    FALHOU: o som mudou"; FAIL=1; }
done

echo "== Quadros pretos no começo e no fim (não pode ter)"
for f in "$W"/out/1[01]* "$W"/o-teclado/10* "$W"/o-sozinho/10*; do
  black="$(ffmpeg -hide_banner -i "$f" -an -vf blackframe=90:40 -f null - 2>&1 | grep -c 'pblack:')"
  frames="$(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,start_time,duration -of csv=p=0 "$f")"
  echo "$(basename "$(dirname "$f")")/$(basename "$f") | $black pretos | início, duração e quadros: $frames"
  [ "$black" = 0 ] || { echo "    FALHOU: quadros pretos"; FAIL=1; }
done
[ "$(ls "$W"/out/1[01]* 2>/dev/null | wc -l)" -eq 2 ] || { echo "    FALHOU: faltou um dos vídeos"; FAIL=1; }

echo "== Por fora (ffprobe): índice no começo do arquivo e a imagem na posição certa"
for f in "$W"/out/{0[2-79],15}* "$W"/o-teclado/{0[235],15}* "$W"/o-sozinho/{0[235],15}*; do
  n="$(basename "$f")"; o="$(ls "$W"/in/"${n%.*}".*)"
  order="$(ffprobe -v trace "$f" 2>&1 | grep -oE "type:'(moov|mdat)'" | awk '!s[$0]++' | tr '\n' ' ')"
  size="$(ffprobe -v error -select_streams v -show_entries stream=codec_name,profile,width,height,color_transfer -of csv=p=0 "$f")"
  small="$(ffprobe -v error -select_streams v -show_entries stream=width,height -of csv=p=0 "$f" | awk -F, '{ printf "scale=270:%d,format=yuv420p", int(270 * $2 / $1 / 2 + 0.5) * 2 }')"
  ssim="$(ffmpeg -hide_banner -ss 2 -i "$f" -ss 2 -i "$o" -frames:v 1 -lavfi "[0:v]$small[a];[1:v]$small[b];[a][b]ssim" -f null - 2>&1 | grep -oE 'All:[0-9.]+' )"
  echo "$(basename "$(dirname "$f")")/$n | $order | $size | semelhança $ssim"
  case "$order" in "type:'moov'"*) ;; *) echo "    FALHOU: índice no fim"; FAIL=1;; esac
  # De cabeça para baixo, espelhada ou preta, a imagem dá menos de 0,4; certa, mais de 0,75
  awk -v v="${ssim#All:}" 'BEGIN { exit !(v + 0 >= 0.6) }' || { echo "    FALHOU: a imagem não é a do vídeo"; FAIL=1; }
done
since "fim"
rm -rf "$W"
[ $FAIL = 0 ] && echo "SMART VIDEO: APROVADO" || echo "SMART VIDEO: REPROVADO"
exit $FAIL
