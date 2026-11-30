#!/usr/bin/env bash
# Grava a voz do Robô MC (ElevenLabs) pra cada fala do repertório e dá o timbre metálico.
# Uso: bash tools/gravar-voz-do-robo.sh   (precisa do acesso ao api.elevenlabs.io desta sessão de trabalho)
# Sai: site/audio/robo/<chave>.mp3 e site/js/robo-falas.js (duração de cada fala, em ms).
set -uo pipefail
cd "$(dirname "$0")/.."
VOZ="SOYHLrjzK2X1ezoPC6cr" # "Harry - Fierce Warrior" (voz pronta da ElevenLabs)
node -e "import('./site/js/robo.js').then((m)=>{const l=[...m.FALAS_DE_ABERTURA.map((t,i)=>['a'+i,t]),...m._BARRAS.map((t,i)=>['b'+i,t])];for(const [k,t] of l)console.log(k+'\t'+t)})" 2>/dev/null > tools/voz-do-robo/lista.tsv
uma() {
  local k="$1" t="$2" bruto="tools/voz-do-robo/$1.raw.mp3" saida="site/audio/robo/$1.mp3"
  if [ ! -s "$bruto" ]; then
    local corpo
    corpo=$(python3 -c "import json,sys; print(json.dumps({'text': sys.argv[1], 'model_id': 'eleven_multilingual_v2', 'voice_settings': {'stability': 0.35, 'similarity_boost': 0.8, 'style': 0.6, 'speed': 1.08}}))" "$t")
    for tentativa in 1 2 3; do
      codigo=$(curl -sS --max-time 90 -o "$bruto" -w "%{http_code}" -X POST "https://api.elevenlabs.io/v1/text-to-speech/$VOZ?output_format=mp3_44100_64" -H "xi-api-key: sk_dummy_0000000000000000000000000000000000000000" -H "Content-Type: application/json" -d "$corpo")
      [ "$codigo" = "200" ] && break
      rm -f "$bruto"; sleep $((tentativa * 3))
    done
  fi
  [ -s "$bruto" ] || { echo "FALHOU $k"; return; }
  ffmpeg -v error -y -i "$bruto" -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,highpass=f=100,flanger=delay=3:depth=2:regen=25:width=55:speed=0.25,acrusher=level_in=1:level_out=1:bits=11:mode=log:aa=1,loudnorm=I=-14:TP=-1.5:LRA=11" -ac 1 -ar 44100 -b:a 56k "$saida" || echo "FALHOU ffmpeg $k"
}
export -f uma
export VOZ
# duas de cada vez (limite da conta)
while IFS=$'\t' read -r k t; do printf '%s\0%s\0' "$k" "$t"; done < tools/voz-do-robo/lista.tsv | xargs -0 -n 2 -P 2 bash -c 'uma "$0" "$1"'
# tabela de durações
{
  echo "// robo-falas.js — gerado por tools/gravar-voz-do-robo.sh: quanto dura (ms) cada fala gravada do Robô MC."
  echo "export const DURACAO_DAS_FALAS = {"
  for f in site/audio/robo/*.mp3; do k=$(basename "$f" .mp3); d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f"); echo "  $k: $(python3 -c "print(round(float('$d')*1000))"),"; done
  echo "};"
} > site/js/robo-falas.js
echo "gravadas: $(ls site/audio/robo/*.mp3 | wc -l) · $(du -sh site/audio/robo | cut -f1)"
