// Pega os instrumentais gerados (tools/beats-brutos/*.mp3), mede o BPM real, acha o primeiro tempo forte
// e corta um laço com número inteiro de compassos em site/audio/beats/. Gera site/js/beats-gravados.js.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const NOMINAL = { boombap: 90, trap: 140, funk: 130, drill: 142, lofi: 82, detroit: 100 };
const TAXA = 22050;
const PASSO = 128; // ~5,8 ms por quadro
mkdirSync(raiz + 'site/audio/beats', { recursive: true });

function envelope(arquivo) {
  const bruto = execFileSync('ffmpeg', ['-v', 'error', '-i', arquivo, '-ac', '1', '-ar', String(TAXA), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const pcm = new Float32Array(bruto.buffer, bruto.byteOffset, bruto.byteLength >> 2);
  const n = Math.floor(pcm.length / PASSO) - 2;
  const energia = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < PASSO * 2; k++) s += pcm[i * PASSO + k] ** 2;
    energia[i] = Math.log(1e-7 + s);
  }
  const env = new Float32Array(n); // só as subidas de energia (ataques)
  for (let i = 1; i < n; i++) env[i] = Math.max(0, energia[i] - energia[i - 1]);
  return { env, quadro: PASSO / TAXA, duracao: pcm.length / TAXA };
}

const amostra = (env, pos) => {
  const i = Math.floor(pos);
  if (i < 0 || i + 1 >= env.length) return 0;
  const f = pos - i;
  return env[i] * (1 - f) + env[i + 1] * f;
};

/** Nota de um par (bpm, fase): soma dos ataques nas posições das semicolcheias, pesando mais os tempos. */
function nota(env, quadro, bpm, fase) {
  const sub = 60 / bpm / 4 / quadro; // semicolcheia em quadros
  let s = 0;
  for (let k = 0, pos = fase / quadro; pos < env.length - 2; k++, pos = fase / quadro + k * sub) {
    s += amostra(env, pos) * (k % 4 === 0 ? 2 : k % 2 === 0 ? 1 : 0.5);
  }
  return s;
}

const gravados = {};
for (const [id, nominal] of Object.entries(NOMINAL)) {
  const arquivo = `${raiz}tools/beats-brutos/${id}.mp3`;
  const { env, quadro, duracao } = envelope(arquivo);
  let melhor = { n: -1 };
  // procura o BPM perto do pedido (±6%), em passos finos, e a fase do tempo dentro de um tempo
  for (let bpm = nominal * 0.94; bpm <= nominal * 1.06; bpm += 0.02) {
    const tempo = 60 / bpm;
    for (let fase = 0; fase < tempo; fase += tempo / 48) {
      const n = nota(env, quadro, bpm, fase);
      if (n > melhor.n) melhor = { n, bpm, fase };
    }
  }
  const bpm = Math.round(melhor.bpm * 100) / 100;
  const tempo = 60 / bpm;
  const compasso = tempo * 4;
  // começa num tempo, depois de qualquer silêncio inicial, e pega o máximo de blocos de 4 compassos que couber
  let inicio = melhor.fase;
  while (inicio < 0.06) inicio += tempo;
  // alinha o começo com o tempo "1": entre as 4 fases de compasso possíveis, a que concentra mais ataque
  let fase1 = 0;
  let forca = -1;
  for (let b = 0; b < 4; b++) {
    let s = 0;
    for (let t = inicio + b * tempo; t < duracao - 1; t += compasso) s += amostra(env, t / quadro) + amostra(env, t / quadro + 1) + amostra(env, t / quadro - 1);
    if (s > forca) { forca = s; fase1 = b; }
  }
  inicio += fase1 * tempo;
  const blocos = Math.floor((duracao - inicio - 0.6) / (compasso * 4));
  const laco = blocos * 4 * compasso;
  const saida = `${raiz}site/audio/beats/${id}.mp3`;
  // 0,4 s de sobra depois do fim do laço, pra emenda cair em áudio de verdade (o jogo usa loopEnd exato)
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', inicio.toFixed(4), '-t', (laco + 0.4).toFixed(4), '-i', arquivo, '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=in:d=0.004', '-ac', '2', '-ar', '44100', '-b:a', '112k', saida]);
  gravados[id] = { bpm, laco: Math.round(laco * 10000) / 10000 };
  console.log(id.padEnd(8), 'bpm', bpm, '(pedido', nominal + ')', 'começa em', inicio.toFixed(3), 's', blocos * 4, 'compassos', laco.toFixed(2), 's');
}
writeFileSync(raiz + 'site/js/beats-gravados.js', `// Gerado por tools/cortar-beats.mjs — não edite à mão.\n// Instrumentais de verdade (gerados com ElevenLabs Music): bpm medido e duração exata do laço, em segundos.\nexport const BEATS_GRAVADOS = ${JSON.stringify(gravados, null, 2)};\n`);
