#!/bin/bash
# Experiência (só no ramo de teste), ver retoma.m
HERE="$(cd "$(dirname "$0")" && pwd)"; W="$(mktemp -d)"; mkdir -p "$W/www" "$W/tmp"
head -c 20971520 /dev/urandom > "$W/www/20.mp4"
clang -fobjc-arc -Wall "$HERE/retoma.m" -o "$W/retoma" -framework Foundation || exit 1
liga="python3 '$HERE/servidor.py' '$W/www' 8098 >> '$W/servidor.log' 2>&1 &"
desliga="pkill -f 'servidor.py.*8098'"
eval "$liga"; sleep 2
TMPDIR="$W/tmp/" "$W/retoma" http://127.0.0.1:8098/ "$liga" "$desliga"
eval "$desliga"; echo "servidor:"; cat "$W/servidor.log"
