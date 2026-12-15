#!/usr/bin/env bash
# (Ramo de teste) No lugar do teste do vidro: o teste do teclado (recolher/mostrar o menu).
# As animações do sistema voltam ao normal (o emulador vem com elas desligadas).
pip install -q pillow || true
command -v ffmpeg > /dev/null || sudo apt-get install -y -qq ffmpeg > /dev/null || true
adb shell settings put global animator_duration_scale 1
adb shell settings put global window_animation_scale 1
adb shell settings put global transition_animation_scale 1
exec bash scripts/ci_keyboard_menu_test.sh
