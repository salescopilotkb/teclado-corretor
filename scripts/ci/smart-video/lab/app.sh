#!/bin/bash
# O mesmo laboratório (run.sh) com o app e o teclado do KEYCON de verdade, em modo demonstração
# (sem login nem servidor), com vídeos de teste no Locker. Em duas vezes, porque um trabalho da CI
# não passa de 60 min e só compilar o app leva uns 40:
#   1ª  sem o app.zip: compila para o simulador e deixa app.zip no resultado;
#   2ª  com ele salvo nesta pasta: testa.
# Muda arquivos do projeto: só na CI. Uso: CI=true bash scripts/ci/smart-video/lab/app.sh
set -uo pipefail
[ "${CI:-}" = true ] || { echo "só na CI (muda index.js e a configuração)"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"
export LAB_OUT="${LAB_OUT:-$(mktemp -d)}"; mkdir -p "$LAB_OUT"
[ -f "$HERE/app.zip" ] && { LAB_APP=1 exec bash "$HERE/run.sh"; }
cd "$ROOT" || exit 1

sed -i '' 's/DEMO_MODE = false/DEMO_MODE = true/' src/config/demo.ts
# Para fingir a falta de memória e a conversão recusada (AppTests/testVideoPesado)
cp "$HERE/keyboard/Falhas.m" ios/CorretorKeyboardExtension/
cat >> index.js <<'JS'

// Laboratório (scripts/ci/smart-video/lab/app.sh): os arquivos de teste no Locker
const { Repo } = require('./src/storage/storage');
if (!Repo.isLoggedIn()) {
  const file = (id, type, mime, name, mb, n) => ({
    id, folderId: null, type, title: id, url: `http://127.0.0.1:8099/${name}`, mime, size: mb * 1048576,
    createdAt: new Date(Date.now() - n * 60000).toISOString(), shareToken: id.padEnd(32, '0'), inKeyboard: true,
  });
  const video = (id, name, mb, n) => ({ ...file(id, 'video', 'video/mp4', name, mb, n), duration: '0:30' });
  Repo.setAuthToken('test-web-token');
  Repo.setFiles({
    folders: [],
    files: [video('pequeno', '5.mp4', 5, 1), video('v33', '02-33mb.mp4', 33, 2), video('longo', '06-longo.mp4', 130, 3), video('gigante', '07-1gb.mp4', 1130, 4),
      // Leva uns 70 s para baixar: o app sai da frente e é fechado no meio
      video('devagar', 'arrasta/30.mp4', 30, 5),
      file('foto', 'image', 'image/jpeg', 'foto.jpg', 1, 6), file('pdf', 'pdf', 'application/pdf', 'folheto.pdf', 1, 7),
      file('audio', 'audio', 'audio/mp4', 'som.m4a', 1, 8)],
  });
  // A foto leva uns 2 min (servidor.py): o texto do produto tem de entrar antes
  Repo.setFolders([{ id: 'pasta1', name: 'Pasta', products: [{ id: 'p1', title: 'Produto azul', price: 10, shortDescription: 'Leve', datasheetUrl: '',
    videos: [], photos: [{ id: 'f1', type: 'photo', url: 'http://127.0.0.1:8099/lento/foto.jpg', title: 'foto' }] }] }]);
}
JS
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true" ios/CorretorKeyboardExtension/Info.plist
/usr/libexec/PlistBuddy -c "Set :NSAppTransportSecurity:NSAllowsArbitraryLoads true" ios/CorretorKeyboard/Info.plist

cd ios || exit 1
sed 's/^  preGenCommand:.*//' project.yml > project-lab.yml
xcodegen generate -q --spec project-lab.yml && pod install > "$LAB_OUT/pods.log" 2>&1 || { tail -40 "$LAB_OUT/pods.log"; exit 1; }
printf '%4ds  pods\n' $SECONDS
cd "$ROOT" && xcodebuild build -workspace ios/CorretorKeyboard.xcworkspace -scheme CorretorKeyboard -configuration Release -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath /tmp/app ARCHS="$(uname -m)" ONLY_ACTIVE_ARCH=NO \
  CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= COMPILER_INDEX_STORE_ENABLE=NO DEBUG_INFORMATION_FORMAT=dwarf \
  > "$LAB_OUT/compilacao-app.log" 2>&1
status=$?
printf '%4ds  app compilado (%s)\n' $SECONDS $status
[ $status = 0 ] || { grep -E "error:" "$LAB_OUT/compilacao-app.log" | sort -u | head -30; tail -30 "$LAB_OUT/compilacao-app.log"; exit 1; }
APP=/tmp/app/Build/Products/Release-iphonesimulator/CorretorKeyboard.app
codesign -d --entitlements - "$APP/PlugIns/CorretorKeyboardExtension.appex" 2>&1 | head -20
ditto -c -k --keepParent "$APP" "$LAB_OUT/app.zip" && ls -lh "$LAB_OUT/app.zip" && echo "LAB: APP COMPILADO"
