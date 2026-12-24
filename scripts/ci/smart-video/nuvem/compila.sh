#!/bin/bash
# App de teste para um iPhone de VERDADE na nuvem (Firebase Test Lab: 5 rodadas por dia sem pagar). O simulador
# não tem o limite de memória do teclado nem o serviço de vídeo do iPhone em outro processo: só aqui dá para ver
# se o iPhone deixa o teclado reduzir um vídeo, quanto cada forma gasta e se o "Colar" recebe um arquivo grande.
# Não tem nada do KEYCON na tela, nem dados: os vídeos são feitos no próprio aparelho (app/Videos.swift).
# Uso (num Mac, com Xcode e XcodeGen): bash scripts/ci/smart-video/nuvem/compila.sh
#   NUVEM_XCODE=26.2  o Xcode da compilação: tem de ser um que a nuvem usa com o iOS do aparelho escolhido
#   NUVEM_ROBO=1      antes, confere o robô num simulador (NUVEM_IOS=18.6 escolhe a versão)
#   NUVEM_ESQUEMA=Medida  o teste simples: só mede cada forma de reduzir, dentro de um app comum e sem assinatura
# Deixa <esquema>-<xcode>.zip em $LAB_OUT: é ele que se envia em Test Lab › Run a test › XCTest.
set -uo pipefail
ESQUEMA="${NUVEM_ESQUEMA:-Nuvem}"
HERE="$(cd "$(dirname "$0")" && pwd)"; W="$(mktemp -d)"; OUT="${LAB_OUT:-$W/resultado}"; mkdir -p "$OUT"
since() { printf '%4ds  %s\n' $SECONDS "$*"; }
limite() { perl -e 'alarm shift; exec @ARGV' "$@"; }
ls -d /Applications/Xcode* | tr '\n' ' '; echo
XCODE="$(ls -d /Applications/Xcode_"${NUVEM_XCODE:-26.2}"*.app 2>/dev/null | sort -V | tail -1)"
[ -n "$XCODE" ] && export DEVELOPER_DIR="$XCODE/Contents/Developer"
VERSAO="$(xcodebuild -version | awk 'NR == 1 { print $2 }')"; since "Xcode $VERSAO"
cd "$HERE" && xcodegen generate -q || exit 1

# De dentro para fora, como o Xcode faz: bibliotecas, teclado, teste e os dois apps. Sem certificado ("-"): a nuvem
# troca pela assinatura dela, mas recusou o pacote sem nenhuma
assina() {
  local item id
  find "$1" -depth \( -name '*.framework' -o -name '*.dylib' -o -name '*.xctest' -o -name '*.appex' -o -name '*.app' \) | while read -r item; do
    case "$item" in
      *.app | *.appex | *.xctest)
        id="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$item/Info.plist")"
        rm -f "$W/direitos.plist"
        /usr/libexec/PlistBuddy -c "Add :application-identifier string LABVIDEO00.$id" -c "Add :com.apple.developer.team-identifier string LABVIDEO00" \
          -c "Add :get-task-allow bool true" "$W/direitos.plist" > /dev/null
        codesign --force --sign - --timestamp=none --generate-entitlement-der --entitlements "$W/direitos.plist" "$item" ;;
      *) codesign --force --sign - --timestamp=none "$item" ;;
    esac
  done
  for item in "$1"/*.app; do codesign --verify --deep --strict "$item" && echo "assinado: $(basename "$item")"; done
}

aparelho() {
  xcodebuild build-for-testing -project Nuvem.xcodeproj -scheme "$ESQUEMA" -configuration Debug -sdk iphoneos -destination 'generic/platform=iOS' \
    -derivedDataPath "$W/dev" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY= ONLY_ACTIVE_ARCH=NO > "$OUT/compilacao-aparelho.log" 2>&1
  local status=$? p="$W/dev/Build/Products"
  since "compilado para o iPhone ($status)"
  [ $status = 0 ] || { grep -E "error:" "$OUT/compilacao-aparelho.log" | sort -u | head -30; return 1; }
  # A nuvem assina tudo de novo, e as cópias soltas a atrapalham
  rm -rf "$p"/Debug-iphoneos/*.appex "$p"/Debug-iphoneos/*.swiftmodule
  find "$p/Debug-iphoneos" -name '*.dSYM' -prune -exec rm -rf {} +
  [ "$ESQUEMA" = Nuvem ] && assina "$p/Debug-iphoneos" 2>&1 | sort | uniq -c
  python3 - "$p"/*.xctestrun <<'PY'
import plistlib, sys
def limpa(o):
    if isinstance(o, dict):
        if 'DependentProductPaths' in o: o['DependentProductPaths'] = [x for x in o['DependentProductPaths'] if not x.endswith('.appex')]
        for v in o.values(): limpa(v)
    elif isinstance(o, list):
        for v in o: limpa(v)
with open(sys.argv[1], 'rb') as f: d = plistlib.load(f)
limpa(d)
with open(sys.argv[1], 'wb') as f: plistlib.dump(d, f)
PY
  ( cd "$p" && zip -qr "$OUT/$ESQUEMA-$VERSAO.zip" Debug-iphoneos ./*.xctestrun && cp ./*.xctestrun "$OUT/" && find Debug-iphoneos -maxdepth 3 | head -30 && du -sh Debug-iphoneos/* )
  ls -l "$OUT/$ESQUEMA-$VERSAO.zip"
}

simulador() {
  xcodebuild build-for-testing -project Nuvem.xcodeproj -scheme "$ESQUEMA" -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$W/sim" ARCHS="$(uname -m)" ONLY_ACTIVE_ARCH=NO > "$OUT/compilacao-simulador.log" 2>&1
  local status=$?
  since "compilado para o simulador ($status)"
  [ $status = 0 ] || { grep -E "error:" "$OUT/compilacao-simulador.log" | sort -u | head -30; return 1; }
}

liga() {
  defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
  local runtime
  runtime="$(xcrun simctl list runtimes -j | python3 -c '
import json, sys
sdk, wanted = sys.argv[1].split(".")[0], sys.argv[2]
found = [r for r in json.load(sys.stdin)["runtimes"] if r["isAvailable"] and r["name"].startswith("iOS")]
same = [r for r in found if wanted and r["version"].startswith(wanted)] or [r for r in found if r["version"].split(".")[0] == sdk] or found
print(sorted(same, key=lambda r: [int(n) for n in r["version"].split(".")])[-1]["identifier"])' "$(xcrun --sdk iphonesimulator --show-sdk-version)" "${NUVEM_IOS:-}")"
  xcrun simctl create Nuvem com.apple.CoreSimulator.SimDeviceType.iPhone-16 "$runtime" > "$W/udid" || return 1
  xcrun simctl boot "$(cat "$W/udid")"; limite 420 xcrun simctl bootstatus "$(cat "$W/udid")" -b > /dev/null
  since "simulador ligado ($runtime)"
}

[ "${NUVEM_ROBO:-}" ] && { liga & L=$!; }
aparelho || exit 1
[ "${NUVEM_ROBO:-}" ] || { echo "NUVEM: PRONTO"; exit 0; }
simulador || exit 1
wait $L || { echo "NUVEM: SEM SIMULADOR"; exit 1; }
UDID="$(cat "$W/udid")"
( n=0; while true; do sleep 10; n=$((n + 1)); xcrun simctl io "$UDID" screenshot "$OUT/tela-$(printf %03d $n).png" >/dev/null 2>&1; done ) & FOTOS=$!
TEST_RUNNER_OUT="$OUT" limite 1800 xcodebuild test-without-building -project Nuvem.xcodeproj -scheme "$ESQUEMA" -destination "id=$UDID" -derivedDataPath "$W/sim" \
  -collect-test-diagnostics never > "$OUT/teste.log" 2>&1
since "robô terminado ($?)"
kill $FOTOS 2>/dev/null; wait $FOTOS 2>/dev/null
echo "== Resultado"; grep -oE "LAB\|.*" "$OUT/teste.log" | sed 's/^LAB|//'
grep -E "error:|failed" "$OUT/teste.log" | sort -u | cut -c1-300 | head -12
echo "== Internet"
grep -q "LAB|fim" "$OUT/teste.log" && echo "NUVEM: ROBÔ TERMINOU" || { echo "NUVEM: O ROBÔ NÃO TERMINOU"; tail -30 "$OUT/teste.log"; }
xcrun simctl delete "$UDID"; rm -rf "$W"
