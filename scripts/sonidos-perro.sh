#!/bin/bash
# Ladridos y sonido de contento del perro yorkshire, generados con ForgeGUI (guau1..5.mp3, contento1.mp3).
# Mismo tratamiento que los del gato (scripts/sonidos-gato.sh): mono, sin silencio delante, fundidos y volumen igualado.
# Uso: scripts/sonidos-perro.sh /carpeta/con/los/originales
set -e
out=web/public/audio
for n in 1 2 3 4 5; do
  ffmpeg -nostdin -y -v error -i "$1/guau$n.mp3" -ac 1 -af "silenceremove=start_periods=1:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_threshold=-40dB,areverse,highpass=f=200,afade=t=in:d=0.01,loudnorm=I=-17:TP=-1.5,aresample=44100" -c:a aac -b:a 96k "$out/guau$n.m4a"
done
ffmpeg -nostdin -y -v error -i "$1/contento1.mp3" -ac 1 -af "highpass=f=90,afade=t=in:d=0.3,afade=t=out:st=4.3:d=0.7,loudnorm=I=-19:TP=-2,aresample=44100" -c:a aac -b:a 96k "$out/contento.m4a"
