#!/bin/sh
# 見出しの書体から、ゲームで使う文字だけを抜き出して css/ に置く（文言を変えたら実行し直す）
# 必要なもの: pip install fonttools brotli
set -e
cd "$(dirname "$0")/.."
tmp=$(mktemp -d); (cd "$tmp" && npm pack @expo-google-fonts/dela-gothic-one@0.4.1 >/dev/null && tar xzf ./*.tgz)
cat js/i18n.js js/main.js index.html scripts/store.js > "$tmp/text"
pyftsubset "$tmp/package/400Regular/DelaGothicOne_400Regular.ttf" --text-file="$tmp/text" --unicodes="U+20-7E,U+A0-17F,U+2010-2026,U+3000-30FF" --flavor=woff2 --output-file=css/dela-gothic-one.woff2
rm -r "$tmp"
