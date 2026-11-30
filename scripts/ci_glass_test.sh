#!/usr/bin/env bash
# Teste visual do liquid glass no emulador (rodado por .github/workflows/glass-test.yml).
# Instala o APK, abre keycon://glass-test (tela de teste, sem login), tira prints antes e
# depois de rolar os cards por baixo da barra e guarda o registro do Android (logcat).
set -u
mkdir -p shots
APK=$(ls apk/*.apk | head -1)
echo "APK: $APK"
adb install -r "$APK" || { echo "falhou ao instalar"; exit 0; }
adb logcat -c
adb shell am start -W -a android.intent.action.VIEW -d "keycon://glass-test" com.keycon.app
# O JS carrega devagar no emulador (sem GPU de verdade)
sleep 40
adb exec-out screencap -p > shots/glass-1.png
# Rola os cards para passarem por baixo da barra
adb shell input swipe 540 1500 540 900 700
sleep 4
adb exec-out screencap -p > shots/glass-2.png
adb logcat -d > shots/logcat-full.txt
grep -i -E "LiquidGlass|AndroidRuntime|FATAL|ReactNativeJS|SkiaPicture|RenderEffect|RuntimeShader" shots/logcat-full.txt > shots/logcat.txt || true
adb shell getprop ro.build.version.sdk > shots/sdk.txt
ls -la shots
