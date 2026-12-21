#!/usr/bin/env bash
# Compila o KEYCON (app + teclado) para o simulador do iPhone nas máquinas do VibeView
# (`vibeview build --cloud --profile preview`, ver vibeview.json). Release: o JS vai dentro
# do app e do teclado, então roda sem o Metro deste computador. Os mesmos passos do
# .github/workflows/build-ios.yml, mas para o simulador (arm64) e assinado só localmente.
set -euo pipefail

npm ci

cd ios
# XcodeGen na mesma versão das compilações do GitHub
curl -sSL -o /tmp/xcodegen.zip https://github.com/yonaskolb/XcodeGen/releases/download/2.41.0/xcodegen.zip
unzip -q -o /tmp/xcodegen.zip -d /tmp/xcodegen
XCODEGEN="$(find /tmp/xcodegen -type f -name xcodegen -perm -u+x | head -n 1)"
# Fonte Inter do Android (o XcodeGen confere a pasta antes do preGenCommand)
mkdir -p Fonts && cp ../android/app/src/main/assets/fonts/*.otf Fonts/
"$XCODEGEN" generate
# Sem o ML Kit (só a tradução): ele não tem versão para o simulador arm64 (ver ios/Podfile)
KEYCON_NO_MLKIT=1 pod install
cd ..

xcodebuild \
  -workspace ios/CorretorKeyboard.xcworkspace \
  -scheme CorretorKeyboard \
  -configuration Release \
  -sdk iphonesimulator \
  -arch arm64 \
  -derivedDataPath ios/build \
  -quiet \
  CODE_SIGN_IDENTITY=- \
  EXCLUDED_ARCHS= \
  'EXCLUDED_ARCHS[sdk=iphonesimulator*]=' \
  build
