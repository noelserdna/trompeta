#!/bin/bash
# Maullidos y ronroneo del gato, de grabaciones reales de dominio público (Wikimedia Commons):
#   https://commons.wikimedia.org/wiki/File:NoTrip.ogg        → m-notrip.ogg
#   https://commons.wikimedia.org/wiki/File:Purring_cat.oga   → purr-cat.oga
# Uso: scripts/sonidos-gato.sh /carpeta/con/los/originales
set -e
out=web/public/audio
n=1
while read -r from dur; do
  fade=$(awk "BEGIN{print $dur-0.16}")
  ffmpeg -nostdin -y -v error -ss "$from" -t "$dur" -i "$1/m-notrip.ogg" -ac 1 -af "highpass=f=330,highpass=f=330,afftdn=nr=14:nf=-34,afade=t=in:d=0.03,afade=t=out:st=$fade:d=0.16,loudnorm=I=-17:TP=-1.5,aresample=44100" -c:a aac -b:a 96k "$out/miau$n.m4a"
  n=$((n + 1))
done <<'CORTES'
0.47 0.95
2.64 0.86
3.90 0.88
7.42 0.93
10.22 0.86
CORTES
# Un altavoz pequeño casi no da los graves: se realza la zona media, donde se oye el «rrr».
ffmpeg -nostdin -y -v error -ss 1.3 -t 5.5 -i "$1/purr-cat.oga" -ac 1 -af "highpass=f=70,equalizer=f=900:t=q:w=0.7:g=5,lowpass=f=5500,afade=t=in:d=0.5,afade=t=out:st=4.6:d=0.9,loudnorm=I=-17:TP=-1.5,aresample=44100" -c:a aac -b:a 96k "$out/ronroneo.m4a"
