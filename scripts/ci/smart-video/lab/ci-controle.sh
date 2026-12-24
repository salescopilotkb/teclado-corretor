#!/bin/bash
# Só nos ramos de teste: roda o controle e guarda o que o serviço da área de transferência faz por dentro
[ "${1%%.*}" = 26 ] && export DEVELOPER_DIR="$(ls -d /Applications/Xcode_26*.app | sort -V | tail -1)/Contents/Developer"
xcodebuild -version
export LAB_OUT="$GITHUB_WORKSPACE/build-ios.log" LAB_CASES=controle LAB_IOS="$1"
bash "$(dirname "$0")/run.sh"
mkdir -p "$LAB_OUT/pasted"
find /Library/Developer/CoreSimulator/Volumes /Library/Developer/CoreSimulator/Profiles -path '*Pasteboard.framework/Support/pasted' 2>/dev/null | while read -r p; do
  n="$(echo "$p" | grep -oE 'iOS[ _][0-9][0-9A-Za-z.]*' | tail -1 | tr ' ' '_')"
  echo "      $n: $p"
  otool -arch x86_64 -tV "$p" > "$LAB_OUT/pasted/$n.txt" 2>&1
  otool -arch x86_64 -oV "$p" > "$LAB_OUT/pasted/$n-objc.txt" 2>&1
  strings -a "$p" > "$LAB_OUT/pasted/$n-textos.txt" 2>&1
done
