#!/usr/bin/env bash
# Assina, arquiva e envia o KEYCON para o App Store Connect (TestFlight).
# Chamado pelo .github/workflows/testflight-ios.yml (na raiz do repositório):
#   bash scripts/ci/ios-testflight.sh           → assina, arquiva e envia
#   bash scripts/ci/ios-testflight.sh cleanup   → revoga o certificado e apaga o chaveiro
#
# A máquina do GitHub é nova a cada execução: um certificado criado pelo Xcode fica
# sem a chave privada na próxima vez ("Revoke certificate…"). Por isso cada execução
# cria um certificado Apple Development temporário pela API, usa e revoga no fim.
# A versão final (distribuição) é assinada na nuvem da Apple no envio.
#
# Ambiente: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, KEYCON_VERSION_NAME,
#           KEYCON_VERSION_CODE, RUNNER_TEMP
set -euo pipefail

TEAM=RGBLUKT3Z3
WORK="$RUNNER_TEMP/signing"
KEYCHAIN="$RUNNER_TEMP/keycon-ci.keychain-db"
CERT_ID_FILE="$RUNNER_TEMP/keycon-ci-cert-id"
ASC="node scripts/ci/asc.js"
SSL=/usr/bin/openssl   # LibreSSL do macOS: gera .p12 que o chaveiro aceita

if [ "${1:-}" = "cleanup" ]; then
  if [ -s "$CERT_ID_FILE" ]; then $ASC revoke-cert "$(cat "$CERT_ID_FILE")" || true; fi
  security delete-keychain "$KEYCHAIN" 2>/dev/null || true
  rm -rf "$WORK" "$CERT_ID_FILE"
  exit 0
fi

mkdir -p "$WORK"

echo "::group::Certificado temporário"
$SSL genrsa -out "$WORK/key.pem" 2048 2>/dev/null
$SSL req -new -key "$WORK/key.pem" -out "$WORK/csr.pem" \
  -subj "/CN=KEYCON CI/O=7Studio Digital Marketing Corp/C=US"
# Outro envio rodando ao mesmo tempo ainda tem o certificado dele (a Apple responde
# 409 "already have a current Development certificate"): espera ele terminar e tenta de novo
for attempt in $(seq 1 30); do
  if $ASC create-cert "$WORK/csr.pem" "$WORK/cert.cer" > "$CERT_ID_FILE" 2> "$WORK/cert.err"; then break; fi
  if ! grep -q "409" "$WORK/cert.err" || [ "$attempt" = 30 ]; then cat "$WORK/cert.err" >&2; exit 1; fi
  echo "Outro envio está com o certificado; esperando 60 s (tentativa $attempt de 30)..."
  sleep 60
done
echo "Certificado criado: $(cat "$CERT_ID_FILE")"
$SSL x509 -inform DER -in "$WORK/cert.cer" -out "$WORK/cert.pem"
P12_PASS=$(uuidgen)
$SSL pkcs12 -export -inkey "$WORK/key.pem" -in "$WORK/cert.pem" \
  -out "$WORK/cert.p12" -passout "pass:$P12_PASS"

KC_PASS=$(uuidgen)
security create-keychain -p "$KC_PASS" "$KEYCHAIN"
security set-keychain-settings -lut 21600 "$KEYCHAIN"
security unlock-keychain -p "$KC_PASS" "$KEYCHAIN"
curl -sSL -o "$WORK/wwdr.cer" https://www.apple.com/certificateauthority/AppleWWDRCAG3.cer
security import "$WORK/wwdr.cer" -k "$KEYCHAIN" -T /usr/bin/codesign 2>/dev/null || true
security import "$WORK/cert.p12" -k "$KEYCHAIN" -P "$P12_PASS" -f pkcs12 \
  -T /usr/bin/codesign -T /usr/bin/security -T /usr/bin/xcodebuild
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KC_PASS" "$KEYCHAIN" > /dev/null
security list-keychains -d user -s "$KEYCHAIN" $(security list-keychains -d user | tr -d '"')
security default-keychain -s "$KEYCHAIN"
security find-identity -v -p codesigning "$KEYCHAIN"
rm -f "$WORK/key.pem" "$WORK/cert.p12"
echo "::endgroup::"

AUTH=(-allowProvisioningUpdates
  -authenticationKeyPath "$ASC_KEY_PATH"
  -authenticationKeyID "$ASC_KEY_ID"
  -authenticationKeyIssuerID "$ASC_ISSUER_ID")

echo "::group::Arquivar"
set +e
xcodebuild \
  -workspace ios/CorretorKeyboard.xcworkspace \
  -scheme CorretorKeyboard \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$RUNNER_TEMP/KEYCON.xcarchive" \
  "${AUTH[@]}" \
  DEVELOPMENT_TEAM=$TEAM \
  CODE_SIGN_STYLE=Automatic \
  MARKETING_VERSION="$KEYCON_VERSION_NAME" \
  CURRENT_PROJECT_VERSION="$KEYCON_VERSION_CODE" \
  archive > archive.log 2>&1
set -e
grep -E "error:|\*\* ARCHIVE" archive.log | sort -u | head -40 || true
echo "::endgroup::"
if [ ! -d "$RUNNER_TEMP/KEYCON.xcarchive" ]; then
  echo "::error::O arquivo do app não foi gerado"
  grep -E "error:" archive.log | sort -u | head -30 | while IFS= read -r l; do echo "::error::${l:0:800}"; done
  exit 1
fi
echo "::notice::KEYCON $KEYCON_VERSION_NAME ($KEYCON_VERSION_CODE) arquivado"

echo "::group::Enviar"
cat > "$WORK/ExportOptions.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>RGBLUKT3Z3</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
PLIST
set +e
xcodebuild -exportArchive \
  -archivePath "$RUNNER_TEMP/KEYCON.xcarchive" \
  -exportOptionsPlist "$WORK/ExportOptions.plist" \
  -exportPath "$RUNNER_TEMP/export" \
  "${AUTH[@]}" > export.log 2>&1
STATUS=$?
set -e
tail -n 30 export.log
echo "::endgroup::"
if [ $STATUS -ne 0 ]; then
  grep -E "error:" export.log | sort -u | head -20 | while IFS= read -r l; do echo "::error::${l:0:900}"; done
  exit $STATUS
fi
echo "::notice::KEYCON $KEYCON_VERSION_NAME ($KEYCON_VERSION_CODE) enviado ao App Store Connect. Em ~15 min aparece no TestFlight."
