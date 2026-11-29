#!/usr/bin/env bash
# Gritos de plateia mais longos (pedido do dono do jogo): pega os brutos de tools/sfx-longos/*.raw.mp3
# (gerados no ElevenLabs), limpa o silêncio do começo, nivela o volume e grava em site/audio/.
set -euo pipefail
cd "$(dirname "$0")/.."
pos() { # nome, filtro extra, duração máxima, fade de saída, volume alvo (LUFS)
  local d
  ffmpeg -v error -y -i "tools/sfx-longos/$1.raw.mp3" -af "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.01,$2,atrim=0:$3" -ac 1 -ar 44100 /tmp/bdr-$1.wav
  d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 /tmp/bdr-$1.wav)
  ffmpeg -v error -y -i /tmp/bdr-$1.wav -af "afade=t=in:d=0.01,afade=t=out:st=$(node -e "console.log(Math.max(0, $d - $4).toFixed(3))"):d=$4,loudnorm=I=$5:TP=-1.5:LRA=11" -ac 1 -ar 44100 -b:a 88k "site/audio/$1.mp3"
  echo "$1 $(ffprobe -v error -show_entries format=duration -of csv=p=0 site/audio/$1.mp3) s"
  rm -f /tmp/bdr-$1.wav
}
pos grito1  "highpass=f=90" 4.2 0.7 -14
pos grito2  "highpass=f=90" 4.2 0.7 -14
pos grito3  "highpass=f=90" 4.2 0.7 -14
pos delirio "highpass=f=70" 7.6 1.4 -13
# vitória = delírio comprido + buzina
ffmpeg -v error -y -i site/audio/delirio.mp3 -i site/audio/buzina.mp3 -filter_complex "[1:a]adelay=120|120,volume=0.9[b];[0:a][b]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-13:TP=-1.5:LRA=11" -ac 1 -ar 44100 -b:a 88k site/audio/vitoria.mp3
echo "vitoria $(ffprobe -v error -show_entries format=duration -of csv=p=0 site/audio/vitoria.mp3) s"
