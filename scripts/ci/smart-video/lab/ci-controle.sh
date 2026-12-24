#!/bin/bash
# Só nos ramos de teste: roda o controle e guarda o que o serviço da área de transferência faz por dentro
[ "${1%%.*}" = 26 ] && export DEVELOPER_DIR="$(ls -d /Applications/Xcode_26*.app | sort -V | tail -1)/Contents/Developer"
xcodebuild -version
export LAB_OUT="$GITHUB_WORKSPACE/build-ios.log" LAB_CASES=controle LAB_IOS="$1"
bash "$(dirname "$0")/run.sh"
