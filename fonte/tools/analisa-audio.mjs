// Mede duração, pico, RMS e envelope (RMS a cada 100 ms) de arquivos de áudio. Uso: node tools/analisa-audio.mjs arquivos...
import { execFileSync } from 'node:child_process';
const db = (x) => (x > 0 ? (20 * Math.log10(x)).toFixed(1) : '-inf');
for (const f of process.argv.slice(2)) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', '22050', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const s = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  let peak = 0, sum = 0;
  for (const v of s) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
  const rms = Math.sqrt(sum / s.length);
  const win = 2205, env = [];
  for (let i = 0; i < s.length; i += win) { let q = 0, n = 0; for (let j = i; j < Math.min(s.length, i + win); j++) { q += s[j] * s[j]; n++; } env.push(Math.sqrt(q / n)); }
  // centroide espectral aproximado via taxa de cruzamentos por zero
  let zc = 0; for (let i = 1; i < s.length; i++) if ((s[i - 1] < 0) !== (s[i] < 0)) zc++;
  const zcr = (zc / s.length) * 22050 / 2;
  const bars = env.map((e) => ' ▁▂▃▄▅▆▇█'[Math.min(8, Math.round((Math.max(-48, 20 * Math.log10(e + 1e-9)) + 48) / 6))]).join('');
  console.log(`${f.split('/').pop().padEnd(14)} ${(s.length / 22050).toFixed(2)}s pico ${db(peak)}dB rms ${db(rms)}dB zc~${zcr.toFixed(0)}Hz |${bars}|`);
}
