#!/bin/bash
# Laboratório do envio de vídeos num simulador de iPhone: um teclado de verdade com o nosso código
# (baixar, converter, copiar) e um app que recebe o "Colar", usados como uma pessoa usaria.
# Mostra até que tamanho o iPhone copia, quanta memória o teclado gasta em cada modo de cópia e o
# que acontece se ele fechar no meio. O simulador não tem WhatsApp nem o limite de memória do
# iPhone: LAB_CASES=falhas finge a falta de memória e a conversão recusada (keyboard/Falhas.m), e
# LAB_CASES=fora sai da conversa no meio do envio e volta.
# Uso (num Mac, com Xcode e XcodeGen): bash scripts/ci/smart-video/lab/run.sh
# No GitHub, num ramo só de teste: troque o preGenCommand do ios/project.yml por
#   LAB_OUT="$GITHUB_WORKSPACE/build-ios.log" bash ../scripts/ci/smart-video/lab/run.sh; exit 1
# e rode o build-ios.yml nesse ramo. Ele acaba com erro de propósito, antes de compilar o app: o
# resultado sai no log do passo "Gerar projeto Xcode" e no artefato ios-build-log. Leva uns 50 min.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
# LAB_APP=1 (ver app.sh): em vez do teclado do laboratório, o app e o teclado do KEYCON
KEYBOARD=com.keycon.lab.keyboard; TEST=LabTests/testEnvio; PROCESS=LabKeyboard
# LAB_TESTE: só um dos testes de AppTests
[ "${LAB_APP:-}" ] && { KEYBOARD=com.keycon.app.keyboard; TEST="AppTests${LAB_TESTE:+/$LAB_TESTE}"; PROCESS=CorretorKeyboardExtension; }
# LAB_CASES=controle: poucos casos, para saber de quem é a culpa quando o "Colar" falha, e o app
# Mensagens da Apple no lugar do WhatsApp. LAB_IOS=26.0: a versão do iPhone (senão, a mais nova)
[ "${LAB_CASES:-}" = controle ] && TEST=LabTests
W="$(mktemp -d)"; OUT="${LAB_OUT:-$W/resultado}"; mkdir -p "$W/www" "$OUT"
since() { printf '%4ds  %s\n' $SECONDS "$*"; }
# limite <segundos> comando...: encerra o que passar do tempo
limite() { perl -e 'alarm shift; exec @ARGV' "$@"; }

videos() {
  . "$HERE/../ffmpeg.sh"; ffmpeg_pronto "$W/ffmpeg" || return 1
  cd "$W/www" || return 1
  ff() { ffmpeg -hide_banner -loglevel error -y "$@" || echo "ffmpeg falhou: ${*: -1}"; }
  ff -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=6" -f lavfi -i "sine=frequency=440:duration=6:sample_rate=48000" \
    -c:v libx264 -preset ultrafast -pix_fmt yuv420p -b:v 2M -c:a aac "$W/base.mp4"
  ff -f lavfi -i "testsrc2=size=1280x720:duration=1" -frames:v 1 foto.jpg
  ff -f lavfi -i "sine=frequency=440:duration=8" -c:a aac som.m4a
  printf '%%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%%%EOF\n' > folheto.pdf
  # O mesmo vídeo em vários tamanhos exatos: o resto do arquivo é um bloco vazio ("free")
  local sizes="5 10 15 20 30 50 64 100 250 500 1000"; [ "${LAB_CASES:-}" ] && sizes="5 10"
  python3 - "$W/base.mp4" $sizes <<'PY'
import os, struct, sys
base, noise = open(sys.argv[1], 'rb').read(), os.urandom(1 << 20)
for mb in map(int, sys.argv[2:]):
    pad = mb * 1048576 - 65536 - len(base)
    with open('%d.mp4' % mb, 'wb') as f:
        f.write(base + struct.pack('>I4sQ', 1, b'free', pad))
        left = pad - 16
        while left > 0:
            f.write(noise[:left]); left -= len(noise)
PY
  # Estes o teclado converte de verdade. Poucos quadros por segundo: o Mac da CI não tem placa de
  # vídeo, e o que pesa na conversão são os quadros, não os MB. O longo (3 min) dá tempo de sair no meio.
  # Imagem comum, e o resto do bitrate é enchimento (CBR), como num vídeo de verdade
  cheio() { # tamanho, quadros por segundo, segundos, ruído, bits por segundo, saída
    ff -f lavfi -i "testsrc2=size=$1:rate=$2:duration=$3,noise=alls=$4:allf=t" -f lavfi -i "sine=frequency=440:duration=$3:sample_rate=48000" \
      -c:v libx264 -preset ultrafast -pix_fmt yuv420p -b:v $5 -minrate $5 -maxrate $5 -bufsize $5 -x264-params nal-hrd=cbr:force-cfr=1 -c:a aac "$6"
  }
  if [ "${LAB_CASES:-}" != controle ]; then
    cheio 1920x1080 15 8 30 34M 02-33mb.mp4 &
    ( cheio 1280x720 15 20 10 6M "$W/a.mp4"; ff -stream_loop 8 -i "$W/a.mp4" -c copy 06-longo.mp4 ) &
  fi
  if [ "${LAB_APP:-}" ]; then ( cheio 1920x1080 10 10 12 146M "$W/b.mp4"; ff -stream_loop 6 -i "$W/b.mp4" -c copy 07-1gb.mp4 ) & fi
  wait
  ls -l | awk 'NR > 1 { printf "      %-14s %8.1f MB\n", $9, $5 / 1048576 }'
  shasum -a 256 [0-9]*.mp4 foto.jpg som.m4a folheto.pdf | awk '{ print substr($1, 1, 12), $2 }' > "$OUT/arquivos.txt"
  since "arquivos prontos"
}

simulador() {
  defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
  xcrun simctl list runtimes devicetypes > "$OUT/simuladores.txt"
  local runtime
  runtime="$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
sdk, wanted = sys.argv[1].split(".")[0], sys.argv[2]
found = [r for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and r["name"].startswith("iOS")]
same = [r for r in found if wanted and r["version"].startswith(wanted)] or [r for r in found if r["version"].split(".")[0] == sdk] or found
print(sorted(same, key=lambda r: [int(n) for n in r["version"].split(".")])[-1]["identifier"])' "$(xcrun --sdk iphonesimulator --show-sdk-version)" "${LAB_IOS:-}")"
  UDID="$(xcrun simctl create Lab com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime")" || return 1
  echo "$UDID" > "$W/udid"
  xcrun simctl boot "$UDID"; limite 420 xcrun simctl bootstatus "$UDID" -b > /dev/null
  since "simulador ligado ($runtime)"
}

compila() {
  cd "$HERE" && xcodegen generate -q && xcodebuild build-for-testing -project Lab.xcodeproj -scheme Lab -sdk iphonesimulator \
    -destination 'generic/platform=iOS Simulator' -derivedDataPath "$W/dd" ARCHS="$(uname -m)" ONLY_ACTIVE_ARCH=NO \
    > "$OUT/compilacao.log" 2>&1
  local status=$?
  grep -E "error:|warning: .*(MediaPasteboard|Keycon)" "$OUT/compilacao.log" | sort -u | head -30
  since "compilado ($status)"
  [ $status = 0 ] && [ "${LAB_APP:-}" ] || return $status
  ditto -x -k "$HERE/app.zip" "$W/app"
}

videos & V=$!
simulador & S=$!
compila & C=$!
wait $C || { echo "LAB: NÃO COMPILOU"; tail -30 "$OUT"/compilacao*.log; kill $V $S 2>/dev/null; exit 1; }
wait $S || { echo "LAB: SEM SIMULADOR"; exit 1; }
UDID="$(cat "$W/udid")"; DATA="$HOME/Library/Developer/CoreSimulator/Devices/$UDID/data"

# O teclado ligado, como em Ajustes › Geral › Teclado. O do laboratório dispensa o Acesso Total (o
# simulador não prende o teclado como o iPhone); o do KEYCON confere, e quem liga é o robô (AppTests)
xcrun simctl install "$UDID" "$W/dd/Build/Products/Debug-iphonesimulator/LabHost.app"
[ "${LAB_APP:-}" ] && xcrun simctl install "$UDID" "$W/app/CorretorKeyboard.app"
GRUPO="$(xcrun simctl get_app_container "$UDID" com.keycon.lab group.com.keycon.app)"; echo "      App Group: $GRUPO"
APPDATA=""; [ "${LAB_APP:-}" ] && APPDATA="$(xcrun simctl get_app_container "$UDID" com.keycon.app data)"
xcrun simctl spawn "$UDID" defaults write -g AppleKeyboards -array $KEYBOARD "en_US@sw=QWERTY;hw=Automatic"
xcrun simctl spawn "$UDID" defaults write -g AppleKeyboardsExpanded -int 1
xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true
xcrun simctl privacy "$UDID" grant photos com.keycon.lab
sqlite3 "$DATA/Library/TCC/TCC.db" "INSERT OR REPLACE INTO access (service, client, client_type, auth_value, auth_reason, auth_version, flags) \
  VALUES ('kTCCServiceKeyboardNetwork', '$KEYBOARD', 0, 2, 2, 1, 0);" || sqlite3 "$DATA/Library/TCC/TCC.db" ".schema access"
# Reiniciar só a tela inicial basta para o teclado novo valer (reiniciar tudo leva uns 6 min na CI)
xcrun simctl spawn "$UDID" launchctl stop com.apple.SpringBoard; sleep 20
since "teclado ligado"
wait $V
[ "${LAB_CASES:-}" ] && cp "$W"/www/{foto.jpg,som.m4a,5.mp4} "$GRUPO/"
python3 "$HERE/servidor.py" "$W/www" 8099 > "$OUT/servidor.log" 2>&1 & WEB=$!

# O iPhone cheio (caso "cheio"): um disco de 40 MB no lugar da pasta temporária do teclado
cheio() {
  local pasta
  while true; do
    hdiutil create -quiet -ov -size 40m -fs HFS+ -volname Cheio "$W/cheio.dmg"
    until [ -s "$GRUPO/lab-disk.json" ]; do sleep 1; done
    pasta="$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["path"])' "$GRUPO/lab-disk.json")"
    hdiutil attach -quiet -nobrowse -mountpoint "$pasta" "$W/cheio.dmg" && echo '{"on": true}' > "$GRUPO/lab-disk-on.json"
    while [ -s "$GRUPO/lab-disk.json" ]; do df -h "$pasta" | tail -1 >> "$OUT/cheio.txt"; sleep 1; done
    ls -l "$pasta" >> "$OUT/cheio.txt"
    hdiutil detach -quiet -force "$pasta"; rm -f "$GRUPO/lab-disk-on.json"
  done
}
cheio & DISCO=$!

# O iPhone mata o teclado do KEYCON no meio (AppTests), como quando a memória acaba
( while true; do sleep 0.5; [ -e "$GRUPO/lab-mata.json" ] && { rm -f "$GRUPO/lab-mata.json"; pkill -9 -f "$PROCESS.appex"; }; done ) & MATA=$!

# Uma foto da tela a cada 10 s, para ver depois
( n=0; while true; do sleep 10; n=$((n + 1)); xcrun simctl io "$UDID" screenshot "$OUT/tela-$(printf %03d $n).png" >/dev/null 2>&1; done ) & SHOTS=$!
testa() {
  # O trabalho da CI acaba aos 60 min e leva o resultado junto: termina antes
  local resta=$((3200 - SECONDS))
  TEST_RUNNER_GRUPO="$GRUPO" TEST_RUNNER_APPDATA="$APPDATA" TEST_RUNNER_OUT="$OUT" TEST_RUNNER_LAB_CASES="${LAB_CASES:-}" limite $((resta < 2100 ? resta : 2100)) xcodebuild test-without-building -project "$HERE/Lab.xcodeproj" -scheme Lab -destination "id=$UDID" -derivedDataPath "$W/dd" \
    -collect-test-diagnostics never -only-testing:LabUITests/$TEST > "$OUT/teste.log" 2>&1
  since "teste terminado ($?)"
}
testa
if grep -qE "LAB\|O TECLADO.*NÃO ABRIU" "$OUT/teste.log"; then
  echo "O teclado não abriu: reinicia o simulador inteiro e tenta de novo"
  xcrun simctl shutdown "$UDID"; xcrun simctl boot "$UDID"; limite 420 xcrun simctl bootstatus "$UDID" -b > /dev/null
  cp "$OUT/teste.log" "$OUT/teste-1.log"; testa
elif [ -z "${LAB_APP:-}" ] && [ $SECONDS -lt 1500 ] && ! grep -q "LAB|fim" "$OUT/teste.log"; then
  echo "O simulador travou no começo: tenta de novo"
  cp "$OUT/teste.log" "$OUT/teste-1.log"; testa
fi
kill $SHOTS $WEB $DISCO $MATA 2>/dev/null; wait $SHOTS $WEB $DISCO $MATA 2>/dev/null
# Tudo sobre o processo do teclado, para saber por que ele fechou (o sistema registra o motivo)
xcrun simctl spawn "$UDID" log show --last 25m --style compact --info \
  --predicate 'process == "'$PROCESS'" OR eventMessage CONTAINS "'$KEYBOARD'" OR eventMessage CONTAINS "'$PROCESS'"' 2>/dev/null | cut -c1-400 | tail -8000 > "$OUT/teclado.log"
# O serviço da Apple que guarda o que foi copiado: se ele quebrar, nenhum app cola
xcrun simctl spawn "$UDID" log show --last 25m --style compact --info --predicate 'process == "pasted"' 2>/dev/null | cut -c1-500 | tail -6000 > "$OUT/pasted.log"
find ~/Library/Logs/DiagnosticReports -newer "$W/udid" -type f 2>/dev/null | while read -r f; do echo "      falha registrada: $(basename "$f")"; cp "$f" "$OUT/"; done
cp "$DATA"/Containers/Shared/AppGroup/*/Library/Caches/smart-video-report.json "$OUT/" 2>/dev/null

echo "== Acesso Total no simulador"; sqlite3 "$DATA/Library/TCC/TCC.db" "SELECT client, client_type, auth_value, auth_reason, auth_version, flags FROM access WHERE service = 'kTCCServiceKeyboardNetwork';"
echo "== Arquivos (sha)"; cat "$OUT/arquivos.txt"
echo "== Resultado"; grep -oE "LAB\|.*" "$OUT/teste.log" | sed 's/^LAB|//'
echo "== Internet ruim (servidor)"; grep -vE "bytes=0-1$" "$OUT/servidor.log" | head -45
echo "== Pedaços de downloads no disco (o \"velho\" tem de ter saído; de envio cancelado não pode sobrar nada)"
find "$DATA/Containers/Data" -name 'CFNetworkDownload_*' -exec stat -f '%z bytes, %Sm, %N' {} + 2>/dev/null | sed -E "s#$DATA/Containers/Data/##" | head -20
echo "== A área de transferência do iPhone quebrou?"; grep -iE "assert|exception|invalid parameter|fault" "$OUT/pasted.log" | cut -c1-460 | sort -u -k4 | head -12
echo "== O teclado fechou?"; grep -iE "exited|terminat|killed|crash|jetsam|watchdog|exit reason" "$OUT/teclado.log" | cut -c1-330 | head -25
grep -E "error:|XCTAssert|failed" "$OUT/teste.log" | sort -u | head -20
if ! grep -q "LAB|fim" "$OUT/teste.log"; then echo "LAB: NÃO TERMINOU"; tail -40 "$OUT/teste.log"
elif grep -q "LAB|REPROVADO" "$OUT/teste.log"; then echo "LAB: REPROVADO"; grep -oE "REPROVADO\|.*" "$OUT/teste.log"
else echo "LAB: APROVADO"; fi
xcrun simctl delete "$UDID"; rm -rf "$W"
