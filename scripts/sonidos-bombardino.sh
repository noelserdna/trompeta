#!/bin/bash
# Sonido del bombardino. No hay grabaciones libres de bombardino, así que se parte del trombón de
# VSCO 2 CE (CC0, github.com/sgossner/VSCO-2-CE, Brass/OldTrombone/Sustain, intensidad v2) y se
# redondea: menos agudos brillantes y más cuerpo, que es lo que distingue a los dos timbres.
# Uso: scripts/sonidos-bombardino.sh carpeta   (con F1_v2.wav, A1_v2.wav, C2_v2.wav, Ds2_v2.wav…)
set -e
out="$(dirname "$0")/../web/public/audio"
make() { # nota midi agudos
  ffmpeg -nostdin -y -v error -i "$1/$2_v2.wav" -ac 1 -af "silenceremove=start_periods=1:start_threshold=-38dB,atrim=0:2.6,lowpass=f=$4:p=1,lowpass=f=$(($4 * 2)),equalizer=f=320:t=q:w=0.8:g=4,equalizer=f=2600:t=q:w=1:g=-5,afade=t=in:d=0.025,afade=t=out:st=2.1:d=0.5,loudnorm=I=-17:TP=-1.5,aresample=44100" -c:a aac -b:a 96k "$out/b$3.m4a"
}
make "$1" F1 41 1100
make "$1" A1 45 1200
make "$1" C2 48 1300
make "$1" Ds2 51 1400
make "$1" G2 55 1500
make "$1" As2 58 1700
make "$1" D3 62 1900
make "$1" F3 65 2100
