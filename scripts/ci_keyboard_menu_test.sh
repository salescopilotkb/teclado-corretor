#!/usr/bin/env bash
# Teste do teclado no emulador Android (rodado pelo teste do emulador do build-android.yml, em ramos de teste):
# instala o APK, liga o teclado KEYCON, abre um campo de texto, toca na setinha do menu
# (recolher e mostrar) e guarda prints, um vídeo em quadros e as estatísticas de quadros
# (gfxinfo: quantos quadros atrasaram). Serve para ver se a animação fica lisa e se o
# teclado continua inteiro depois de recolher/mostrar o menu.
set -u
mkdir -p shots
PKG=com.keycon.app
APK=$(ls apk/*.apk | head -1)
echo "APK: $APK"
adb install -r "$APK" || { echo "falhou ao instalar"; exit 1; }

# Teclado KEYCON ligado e escolhido; o emulador tem teclado físico: mostra o da tela assim mesmo
sleep 10 # o Android demora a listar o teclado
IME=$(adb shell ime list -a -s | tr -d "\r" | grep -i "$PKG" | head -1)
echo "IME: $IME"
adb shell ime enable "$IME"
adb shell ime set "$IME"
adb shell settings put secure show_ime_with_hard_keyboard 1
adb logcat -c

shot() { adb exec-out screencap -p > "shots/$1.png"; }
shown() { adb shell dumpsys input_method | tr -d '\r' | grep -q "mInputShown=true"; }

# Um campo de texto: a busca das Configurações (abre já com o cursor no campo)
adb shell am start -a android.settings.APP_SEARCH_SETTINGS > /dev/null 2>&1 || true
adb shell am start -a android.search.action.SEARCH_SETTINGS > /dev/null 2>&1 || true
sleep 8
shown || adb shell input tap 540 220
# O JS do teclado carrega devagar no emulador (sem GPU de verdade)
sleep 40
if ! shown; then
  # Plano B: o login do app (campo de e-mail)
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1
  sleep 40
  adb shell uiautomator dump /sdcard/app.xml > /dev/null 2>&1
  adb pull /sdcard/app.xml shots/app.xml > /dev/null 2>&1
  B=$(python3 scripts/ci_find_edittext.py shots/app.xml || true)
  [ -n "$B" ] && adb shell input tap $B
  sleep 40
fi
adb shell dumpsys input_method | tr -d '\r' | grep -E "mInputShown|mCurMethodId" > shots/ime.txt
shot 01-teclado

toggle() {
  local name=$1
  local xy
  xy=$(python3 scripts/ci_find_toggle.py "shots/$2.png" || true)
  echo "$name: setinha em [$xy]" | tee -a shots/toggle.txt
  [ -z "$xy" ] && return 1
  adb shell dumpsys gfxinfo "$PKG" reset > /dev/null
  adb shell screenrecord --time-limit 4 --bit-rate 12000000 "/sdcard/$name.mp4" &
  local rec=$!
  sleep 1
  adb shell input tap $xy
  wait $rec
  sleep 1
  adb shell dumpsys gfxinfo "$PKG" > "shots/gfx-$name.txt"
  adb pull "/sdcard/$name.mp4" "shots/$name.mp4" > /dev/null 2>&1
  # Quadros do toque até 0,9 s depois, só a parte de baixo da tela (o teclado)
  ffmpeg -loglevel error -y -ss 0.9 -t 0.9 -i "shots/$name.mp4" \
    -vf "fps=15,crop=iw:ih*0.5:0:ih*0.5,scale=240:-1,tile=7x2" -frames:v 1 "shots/quadros-$name.png" || true
  shot "$3"
}

toggle recolher 01-teclado 02-recolhido
sleep 2
toggle mostrar 02-recolhido 03-mostrado
sleep 2
# Mais duas voltas para as estatísticas de quadros
toggle recolher2 03-mostrado 04-recolhido
sleep 2
toggle mostrar2 04-recolhido 05-mostrado

adb logcat -d > shots/logcat-full.txt
grep -E "AndroidRuntime|FATAL|ReactNativeJS|ReactNative|Invariant|TypeError" shots/logcat-full.txt > shots/logcat.txt || true
for f in shots/gfx-*.txt; do
  echo "== $f"; grep -E "Total frames rendered|Janky frames|50th percentile|90th percentile|99th percentile" "$f" | head -6
done | tee shots/resumo-quadros.txt
ls -la shots
