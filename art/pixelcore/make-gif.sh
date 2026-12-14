#!/bin/sh
# Grava um ciclo da página pixelcore como GIF transparente: final + depth por quadro (shot.mjs), o céu (depth preto)
# vira transparência. Uso: make-gif.sh <pasta-do-projeto> "<query>" <segundos> <fps> <saida.gif>
set -e
DIR=$1; QUERY=$2; SECS=$3; FPS=$4; OUT=$5
S=$(cd "$(dirname "$0")/../../.claude/skills/pixelcore" && pwd)
TMP=$(mktemp -d)
N=$(python3 -c "print(round($SECS*$FPS))")
cd "$DIR"
i=0
while [ $i -lt $N ]; do
  t=$(python3 -c "print($i/$FPS)")
  node "$S/scripts/shot.mjs" "index.html?$QUERY" --out "$TMP/f$(printf %03d $i).png" --view final,depth --t "$t" >/dev/null
  i=$((i+1))
done
DELAY=$(python3 -c "print(round(100/$FPS))")
for f in "$TMP"/f???.png; do
  b=${f%.png}
  ffmpeg -v error -y -i "$f" -i "${b}_depth.png" -filter_complex "[1]format=gray,lut=y='if(gt(val,0),255,0)'[m];[0][m]alphamerge" "${b}_rgba.png"
done
ffmpeg -v error -y -framerate "$FPS" -i "$TMP/f%03d_rgba.png" -filter_complex "split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=dither=none:alpha_threshold=128" -loop 0 -final_delay "$DELAY" "$OUT"
rm -rf "$TMP"
echo "gif: $OUT ($N quadros a $FPS fps)"
