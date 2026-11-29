// Testa site/js/audio.js num Chromium sem tela:
//  - renderiza cada beat fora do tempo real e mede RMS, pico e se o bumbo cai na grade
//  - destrava o áudio com um clique de verdade, carrega as amostras e toca cada efeito
//  - repete com as amostras bloqueadas para exercitar as reservas sintetizadas
// Uso: node tools/testa-audio.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const MIME = { '.js': 'text/javascript', '.mp3': 'audio/mpeg', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json' };
const PAGINA = `<!doctype html><meta charset=utf8><button id=b>destravar</button>
<script type=module>
import * as A from './js/audio.js';
window.A = A;
document.getElementById('b').addEventListener('click', () => { window.destravou = A.destravarAudio(); });
window.pronto = true;
</script>`;

let bloquearMp3 = false;
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__teste.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGINA); }
  if (bloquearMp3 && u.pathname.endsWith('.mp3')) { res.writeHead(404); return res.end(); }
  const arq = path.join(raiz, path.normalize(u.pathname));
  if (!arq.startsWith(raiz) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(arq)] || 'application/octet-stream' });
  fs.createReadStream(arq).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;

const nav = await chromium.launch();
let falhas = 0;
const ok = (cond, msg) => { if (!cond) { falhas++; console.log('  FALHOU: ' + msg); } };

async function abrir() {
  const pg = await nav.newPage();
  const erros = [];
  pg.on('pageerror', (e) => erros.push(String(e)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) erros.push(m.text()); });
  await pg.goto(base + '/__teste.html');
  await pg.waitForFunction(() => window.pronto);
  return { pg, erros };
}

// ── 1. beats fora do tempo real ──
{
  const { pg, erros } = await abrir();
  const beats = await pg.evaluate(() => window.A.BEATS);
  console.log('BEATS:', beats.map((b) => `${b.id}@${b.bpm}`).join(', '));
  ok(beats.length >= 5, 'menos de 5 beats');
  for (const b of beats) {
    for (const seg of [8, 26]) {
      const r = await pg.evaluate(async ({ id, seg }) => {
        const out = await window.A._renderizarBeat(id, seg, 44100);
        const x = out.canal, sr = out.taxa;
        let pico = 0, soma = 0, nan = 0;
        for (let i = 0; i < x.length; i++) { const v = x[i]; if (v !== v) nan++; const a = Math.abs(v); if (a > pico) pico = a; soma += v * v; }
        // banda grave (< ~150 Hz): dois polos em cascata
        const g = new Float32Array(x.length);
        const k = 1 - Math.exp(-2 * Math.PI * 150 / sr);
        let y1 = 0, y2 = 0;
        for (let i = 0; i < x.length; i++) { y1 += k * (x[i] - y1); y2 += k * (y1 - y2); g[i] = y2; }
        const energia = (a, b) => { let s = 0; const i0 = Math.max(0, Math.floor(a * sr)), i1 = Math.min(x.length, Math.floor(b * sr)); for (let i = i0; i < i1; i++) s += g[i] * g[i]; return s / Math.max(1, i1 - i0); };
        const lat = 0.012; // os dois compressores atrasam ~6 ms cada
        const razoes = out.kicks.filter((t) => t + 0.1 < seg).map((t) => {
          const depois = energia(t + lat, t + lat + 0.06), antes = energia(t + lat - 0.07, t + lat - 0.01);
          return { t, razao: depois / (antes + 1e-9), depois };
        });
        // equilíbrio: grave (<150 Hz), agudo (>4 kHz) e o meio, em relação ao total
        let sg = 0, sa = 0, h1 = 0, h2 = 0;
        const ka = 1 - Math.exp(-2 * Math.PI * 4000 / sr);
        for (let i = 0; i < x.length; i++) { sg += g[i] * g[i]; h1 += ka * (x[i] - h1); h2 += ka * (h1 - h2); const a = x[i] - h2; sa += a * a; }
        return { pico, rms: Math.sqrt(soma / x.length), nan, kicks: out.kicks, razoes, grave: Math.sqrt(sg / x.length), agudo: Math.sqrt(sa / x.length) };
      }, { id: b.id, seg });
      const db = (v) => (20 * Math.log10(v + 1e-12)).toFixed(1);
      // grade esperada: todo bumbo tem de cair num múltiplo do passo (com o atraso do swing nos ímpares)
      const dp = 60 / b.bpm / 4;
      let foraDaGrade = 0, maxDesvio = 0;
      for (const t of r.kicks) {
        const n = Math.round((t - 0.05) / dp);
        const desvios = [0, 1].map((par) => Math.abs(t - (0.05 + n * dp + (par ? 0 : 0))));
        // passos ímpares podem estar atrasados em até 0.25 passo (swing)
        const frac = ((t - 0.05) / dp) - Math.floor((t - 0.05) / dp + 1e-6);
        const d = Math.min(frac, 1 - frac) * dp;
        const impar = Math.floor((t - 0.05) / dp + 1e-6) % 2 === 1;
        const aceito = d < 0.002 || (impar && frac < 0.26);
        if (!aceito) foraDaGrade++;
        maxDesvio = Math.max(maxDesvio, Math.min(...desvios));
      }
      const fortes = r.razoes.filter((z) => z.razao > 1.25 || z.depois > 1e-3).length;
      const tempo1 = r.kicks.filter((t) => { const c = (t - 0.05) / (dp * 16); return Math.abs(c - Math.round(c)) < 1e-3; }).length;
      console.log(`  ${b.id.padEnd(8)} ${String(seg).padStart(2)}s rms ${db(r.rms)} dB  pico ${db(r.pico)} dB  bumbos ${r.kicks.length} (no tempo 1: ${tempo1})  com energia grave no ataque: ${fortes}/${r.razoes.length}  fora da grade: ${foraDaGrade}  | grave ${db(r.grave / r.rms)} médio ${db(Math.sqrt(Math.max(1e-12, r.rms * r.rms - r.grave * r.grave - r.agudo * r.agudo)) / r.rms)} agudo ${db(r.agudo / r.rms)} dB rel.`);
      ok(r.nan === 0, `${b.id}: NaN na saída`);
      ok(r.pico < 0.95, `${b.id}: pico alto (${db(r.pico)} dB)`);
      ok(r.rms > 0.089 && r.rms < 0.15, `${b.id}: RMS fora da faixa -21..-16,5 dB (${db(r.rms)} dB)`);
      ok(r.pico < 0.71, `${b.id}: pico acima de -3 dB (${db(r.pico)} dB)`);
      ok(foraDaGrade === 0, `${b.id}: ${foraDaGrade} bumbos fora da grade`);
      ok(tempo1 >= Math.floor((seg - 0.2) / (dp * 16)), `${b.id}: falta bumbo no tempo 1`);
      ok(fortes >= r.razoes.length * 0.9, `${b.id}: bumbo sem energia grave (${fortes}/${r.razoes.length})`);
    }
  }
  ok(erros.length === 0, 'erros no console: ' + erros.join(' | '));
  await pg.close();
}

// ── 2. ao vivo: destravar, amostras, torcida, beat em tempo real ──
async function aoVivo(rotulo) {
  const { pg, erros } = await abrir();
  const antes = await pg.evaluate(() => ({ pronto: window.A.audioPronto(), som: window.A.som('grito1'), t: window.A.torcida(2), beat: window.A.tocarBeat('trap') }));
  ok(antes.pronto === false && antes.som === false && antes.t === false && antes.beat === false, `${rotulo}: antes do gesto deveria ser tudo falso/silencioso`);
  const carga = pg.evaluate(() => window.A.carregarSons());
  await pg.click('#b');
  await carga;
  await pg.waitForFunction(() => window.A.audioPronto(), null, { timeout: 5000 });
  await pg.waitForTimeout(600);
  const r = await pg.evaluate(async () => {
    const A = window.A, out = {};
    out.destravou = window.destravou;
    out.amostras = A._estado().amostras.length;
    out.beatPendente = A.beatTocando();            // o pedido feito antes do gesto tem de ter começado
    const batidas = [];
    const cancelar = A.aoBater((b) => batidas.push({ ...b, em: performance.now() }));
    A.tocarBeat('boombap', { inicioEm: Date.now() - 1000 });
    out.beat = A.beatTocando();
    await new Promise((r) => setTimeout(r, 2300));
    cancelar();
    out.batidas = batidas;
    out.torcida = [A.torcida(1), A.torcida(1), A.torcida(3)];   // a 2ª cai no limite de 120 ms; a 3ª é mais forte e passa
    await new Promise((r) => setTimeout(r, 200));
    out.torcida2 = A.torcida(2);
    out.sons = {};
    for (const n of ['grito1', 'grito2', 'grito3', 'delirio', 'buzina', 'gongo', 'scratch', 'aplauso', 'bip', 'vitoria', 'vaia', 'inexistente']) out.sons[n] = A.som(n, { volume: 0.5 });
    out.torcidaLotada = A.torcida(1);   // com muitas vozes soando, o grito fraco é descartado (só vale com amostras)
    out.vol = A.volumes({ beat: 0.3, geral: 2, efeitos: -1 });
    A.pararBeat({ fade: 100 });
    out.depois = A.beatTocando();
    return out;
  });
  console.log(`  [${rotulo}] destravou=${r.destravou} beat pendente=${r.beatPendente} beat=${r.beat} batidas=${r.batidas.map((b) => `${b.compasso}.${b.batida}`).join(' ')}`);
  console.log(`  [${rotulo}] sons: ${Object.entries(r.sons).map(([k, v]) => `${k}=${v ? 1 : 0}`).join(' ')}  torcida=${r.torcida} ${r.torcida2}  vol=${JSON.stringify(r.vol)}`);
  ok(r.destravou === true, `${rotulo}: destravarAudio falhou`);
  console.log(`  [${rotulo}] amostras decodificadas: ${r.amostras}`);
  ok(r.amostras === (bloquearMp3 ? 0 : 11), `${rotulo}: amostras decodificadas = ${r.amostras}`);
  ok(r.beatPendente === 'trap', `${rotulo}: beat pedido antes do gesto não começou`);
  ok(r.beat === 'boombap' && r.depois === null, `${rotulo}: beatTocando errado`);
  // 90 bpm = 667 ms por tempo; em 2,3 s têm de chegar 3 ou 4 batidas espaçadas direito
  const ds = r.batidas.slice(1).map((b, i) => b.em - r.batidas[i].em);
  ok(r.batidas.length >= 3 && ds.every((d) => Math.abs(d - 666.7) < 60), `${rotulo}: batidas fora do ritmo (${ds.map((d) => d.toFixed(0))})`);
  // começou 1 s atrasado: a primeira batida ouvida não pode ser a 0 do compasso 0
  ok(r.batidas[0] && !(r.batidas[0].compasso === 0 && r.batidas[0].batida === 0), `${rotulo}: não entrou em fase`);
  for (const [n, v] of Object.entries(r.sons)) ok(n === 'inexistente' ? v === false : v === true, `${rotulo}: som('${n}') = ${v}`);
  ok(r.torcida[0] === true && r.torcida[1] === false && r.torcida[2] === true && r.torcida2 === true, `${rotulo}: limite de torcida`);
  ok(r.vol.beat === 0.3 && r.vol.geral === 1 && r.vol.efeitos === 0, `${rotulo}: volumes`);
  ok(erros.length === 0, `${rotulo}: erros no console: ` + erros.join(' | '));
  await pg.close();
}
await aoVivo('com amostras');
bloquearMp3 = true;
await aoVivo('sem amostras (reservas sintetizadas)');

await nav.close();
srv.close();
console.log(falhas ? `\n${falhas} FALHA(S)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);
