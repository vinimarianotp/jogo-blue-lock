#!/usr/bin/env bash
# Gera os efeitos sonoros de site/audio/ (torcida, buzina, gongo...).
# 1) gera o bruto com a API de efeitos sonoros da ElevenLabs (a chave é injetada pelo proxy da sessão)
# 2) pós-processa com ffmpeg: corta silêncio, fades, normaliza, mono, mp3
# Rodar de novo NÃO gasta créditos: quem já tem bruto em tools/sfx-raw/ é pulado.
# Uso: tools/make-sfx.sh gen   (gera os brutos que faltam)
#      tools/make-sfx.sh post  (só pós-processa)
set -euo pipefail
cd "$(dirname "$0")/.."
RAW=tools/sfx-raw
OUT=site/audio
LOG=$RAW/chamadas.log
LIMITE=14
mkdir -p "$RAW" "$OUT"
touch "$LOG"

gen() { # nome duracao influencia "prompt"
  local nome=$1 dur=$2 infl=$3 texto=$4
  if [ -s "$RAW/$nome.mp3" ]; then echo "= $nome (já existe)"; return 0; fi
  local n; n=$(wc -l < "$LOG")
  if [ "$n" -ge "$LIMITE" ]; then echo "! limite de $LIMITE chamadas atingido, pulando $nome"; return 0; fi
  echo "$(date -u +%FT%TZ) $nome ${dur}s" >> "$LOG"
  local corpo; corpo=$(node -e 'console.log(JSON.stringify({text:process.argv[1],duration_seconds:+process.argv[2],prompt_influence:+process.argv[3]}))' "$texto" "$dur" "$infl")
  local code; code=$(curl -sS -m 90 -o "$RAW/$nome.tmp" -w '%{http_code}' -X POST \
    'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128' \
    -H 'Content-Type: application/json' -H 'xi-api-key: proxy-injected' -d "$corpo")
  if [ "$code" = "200" ]; then mv "$RAW/$nome.tmp" "$RAW/$nome.mp3"; echo "+ $nome ok ($(stat -c%s "$RAW/$nome.mp3") bytes)";
  else echo "! $nome falhou http $code: $(head -c 300 "$RAW/$nome.tmp")"; rm -f "$RAW/$nome.tmp"; return 1; fi
}

gerar_todos() {
  gen grito1  2   0.45 "Small street crowd of about twenty young people reacting to a great punchline at a rap battle, one short collective hyped shout 'ohhh!', energetic, outdoors, no music"
  gen grito2  2   0.45 "Small group of hyped people shouting 'woo!' and 'yeah!' together in a short burst at a freestyle rap battle, close and loud, outdoors, no music"
  gen grito3  2   0.45 "Group of friends bursting out with an amazed 'daaamn!' and laughing shouts after a savage rap line, short burst, outdoors, no music"
  gen delirio 4   0.4  "Big crowd suddenly erupting and going absolutely wild at a rap battle, loud screaming, cheering and whistles, rising then sustained, no music"
  gen buzina  2   0.6  "Classic reggae dancehall DJ air horn, three quick loud blasts, dry, no reverb"
  gen gongo   2.5 0.6  "Single boxing ring bell strike, one clear metallic ding with natural ring out, dry, close"
  gen scratch 1.5 0.6  "Hip hop DJ vinyl record scratch, quick baby scratch back and forth, dry, no beat"
  gen aplauso 4.5 0.4  "Crowd cheering and applauding with whistles at the end of a show, enthusiastic, medium sized outdoor crowd, no music"
  gen vaia    1.5 0.45 "Small crowd letting out a short disappointed 'ooh' groan, unimpressed reaction, brief, no music"
}

# mede RMS (dB) de um wav
rms_db() {
  ffmpeg -v error -i "$1" -ac 1 -f f32le - | node -e '
    const ch=[];process.stdin.on("data",c=>ch.push(c)).on("end",()=>{const b=Buffer.concat(ch);const s=new Float32Array(b.buffer,b.byteOffset,b.byteLength>>2);let q=0;for(const v of s)q+=v*v;console.log((10*Math.log10(q/s.length+1e-12)).toFixed(2))})'
}

# pos nome "filtros extra" duracao_max fade_out rms_alvo_dB
# corta silêncio -> limita duração -> ganho até o RMS alvo -> limitador em -1.5 dBFS -> fades -> mp3 mono 88k
pos() {
  local nome=$1 extra=$2 max=$3 fo=$4 alvo=$5
  [ -s "$RAW/$nome.mp3" ] || { echo "- sem bruto para $nome"; return 0; }
  local tmp=$RAW/$nome.trim.wav
  ffmpeg -v error -y -i "$RAW/$nome.mp3" -ac 1 -ar 44100 \
    -af "silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.01,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse${extra:+,$extra},atrim=0:$max" "$tmp"
  local d; d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$tmp")
  local st; st=$(node -e 'console.log(Math.max(0,+process.argv[1]-+process.argv[2]).toFixed(3))' -- "$d" "$fo")
  local g; g=$(node -e 'console.log(Math.max(-24,Math.min(24,+process.argv[1]-+process.argv[2])).toFixed(2))' -- "$alvo" "$(rms_db "$tmp")")
  ffmpeg -v error -y -i "$tmp" \
    -af "volume=${g}dB,alimiter=limit=0.84:attack=2:release=60:level=disabled,afade=t=in:d=0.006,afade=t=out:st=$st:d=$fo" \
    -ac 1 -ar 44100 -c:a libmp3lame -b:a 88k "$OUT/$nome.mp3"
  rm -f "$tmp"
}

posprocessar() {
  pos grito1  "highpass=f=90"  1.9 0.25 -14
  pos grito2  "highpass=f=90"  1.9 0.25 -14
  pos grito3  "highpass=f=90"  1.9 0.25 -14
  pos delirio "highpass=f=70"  3.9 0.6  -13
  pos buzina  "highpass=f=120" 1.9 0.12 -13
  pos gongo   "highpass=f=150" 2.4 0.5  -19
  pos scratch "highpass=f=100" 1.3 0.08 -14
  pos aplauso "highpass=f=80"  4.4 0.9  -15
  pos vaia    "highpass=f=90"  1.5 0.3  -17
  # bip: sintetizado (tique de contagem)
  ffmpeg -v error -y -f lavfi -i "sine=frequency=1320:duration=0.11" \
    -af "volume=5,afade=t=in:d=0.004,afade=t=out:st=0.03:d=0.08" -ac 1 -ar 44100 -c:a libmp3lame -b:a 64k "$OUT/bip.mp3"
  # vitoria: buzina + delírio em camadas
  if [ -s "$OUT/buzina.mp3" ] && [ -s "$OUT/delirio.mp3" ]; then
    ffmpeg -v error -y -i "$OUT/delirio.mp3" -i "$OUT/buzina.mp3" \
      -filter_complex "[1:a]volume=0.8[b];[0:a]adelay=250,volume=1.0[d];[d][b]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.84:attack=2:release=60:level=disabled" \
      -ac 1 -ar 44100 -c:a libmp3lame -b:a 88k "$OUT/vitoria.mp3"
  fi
}

case "${1:-all}" in
  gen) gerar_todos ;;
  post) posprocessar ;;
  all) gerar_todos; posprocessar ;;
esac
echo "chamadas de geração usadas: $(wc -l < "$LOG")/$LIMITE"
