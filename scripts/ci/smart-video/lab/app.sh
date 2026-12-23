#!/bin/bash
# O mesmo laboratório (run.sh) com o app e o teclado do KEYCON de verdade, em modo demonstração
# (sem login nem servidor), com vídeos de teste no Locker. Muda arquivos do projeto: só na CI.
# Uso: CI=true bash scripts/ci/smart-video/lab/app.sh
set -uo pipefail
[ "${CI:-}" = true ] || { echo "só na CI (muda index.js e a configuração)"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../../.." && pwd)"
export LAB_OUT="${LAB_OUT:-$(mktemp -d)}"; mkdir -p "$LAB_OUT"
cd "$ROOT" || exit 1

sed -i '' 's/DEMO_MODE = false/DEMO_MODE = true/' src/config/demo.ts
cat >> index.js <<'JS'

// Laboratório (scripts/ci/smart-video/lab/app.sh): os vídeos de teste no Locker
const { Repo } = require('./src/storage/storage');
if (!Repo.isLoggedIn()) {
  const video = (id, name, mb, n) => ({
    id, folderId: null, type: 'video', title: id, url: `http://127.0.0.1:8099/${name}`, mime: 'video/mp4', size: mb * 1048576,
    duration: '0:30', createdAt: new Date(Date.now() - n * 60000).toISOString(), shareToken: id.padEnd(32, '0'), inKeyboard: true,
  });
  Repo.setAuthToken('test-web-token');
  Repo.setFiles({
    folders: [],
    files: [video('pequeno', '5.mp4', 5, 1), video('v33', '02-33mb.mp4', 33, 2), video('longo', '06-longo.mp4', 260, 3), video('gigante', '07-1gb.mp4', 1000, 4)],
  });
}
JS
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true" ios/CorretorKeyboardExtension/Info.plist
/usr/libexec/PlistBuddy -c "Set :NSAppTransportSecurity:NSAllowsArbitraryLoads true" ios/CorretorKeyboard/Info.plist

cd ios || exit 1
sed 's/^  preGenCommand:.*//' project.yml > project-lab.yml
xcodegen generate -q --spec project-lab.yml && pod install > "$LAB_OUT/pods.log" 2>&1 || { tail -40 "$LAB_OUT/pods.log"; exit 1; }
printf '%4ds  pods\n' $SECONDS
LAB_APP=1 exec bash "$HERE/run.sh"
