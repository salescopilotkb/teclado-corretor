# ffmpeg e ffprobe prontos, para criar e conferir os vídeos dos testes: o Homebrew não tem mais o
# pacote para Mac Intel (o da CI) e levaria mais de uma hora compilando.
# Uso: . ffmpeg.sh; ffmpeg_pronto <pasta>
ffmpeg_pronto() {
  command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null && return
  local dir="$1" base=https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1 name sum
  mkdir -p "$dir"
  while read -r name sum; do
    case "$name" in *-"$(uname -m | sed s/x86_64/x64/)") ;; *) continue;; esac
    curl -fsSL --retry 3 -o "$dir/pacote.gz" "$base/$name.gz" && echo "$sum  $dir/pacote.gz" | shasum -a 256 -c - >/dev/null \
      || { echo "ffmpeg: não baixou ($name)"; return 1; }
    gunzip -c "$dir/pacote.gz" > "$dir/${name%%-*}" && chmod +x "$dir/${name%%-*}"
  done <<'LIST'
ffmpeg-darwin-x64 929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106
ffprobe-darwin-x64 d4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186
ffmpeg-darwin-arm64 8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa
ffprobe-darwin-arm64 d986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be
LIST
  export PATH="$dir:$PATH"
}
