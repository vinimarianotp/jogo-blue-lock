// Bancada do medidor de BPM: roda site/js/bpm.js nos beats do jogo (cortados e brutos) e compara com o real.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { medirBpmDoAudio } from '../site/js/bpm.js';
const REAL = { boombap: 89.98, trap: 140, funk: 130, drill: 142.02, lofi: 82, detroit: 100.02 };
const pcm = (arq) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', arq, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.byteLength >> 2); };
let erros = 0;
for (const pasta of ['site/audio/beats', 'tools/beats-brutos']) {
  for (const f of readdirSync(pasta).filter((x) => x.endsWith('.mp3'))) {
    const id = f.replace('.mp3', '');
    if (!REAL[id]) continue;
    const t = Date.now();
    const bpm = medirBpmDoAudio([pcm(`${pasta}/${f}`)], 44100);
    const real = REAL[id];
    const certo = [real, real * 2, real / 2].some((r) => r >= 84 && r < 171 && Math.abs(bpm - r) < 0.5);
    if (!certo) erros++;
    console.log((certo ? '  ok  ' : 'ERROU ') + `${pasta.split('/').pop()}/${id}`.padEnd(26), 'medido', String(bpm).padEnd(7), 'real', real, `(${Date.now() - t} ms)`);
  }
}
console.log(erros ? `${erros} erro(s)` : 'todos certos');
process.exitCode = erros ? 1 : 0;
