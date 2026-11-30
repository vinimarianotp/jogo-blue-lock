// Som da batalha: torcida/efeitos (amostras em ../audio/*.mp3) e máquina de beats sintetizada em WebAudio.
// Módulo puro, sem imports. Nada aqui lança erro: sem AudioContext ou sem arquivo, tudo vira silêncio.
//
// API: destravarAudio, audioPronto, BEATS, tocarBeat, pararBeat, beatTocando, aoBater,
//      carregarSons, som, torcida, volumes   (+ _estado e _renderizarBeat, para diagnóstico e teste)

// ───────────────────────────── estado ─────────────────────────────

let ctx = null;
let nos = null;                    // { entradaBeat, busBeat, duck, busFx, master }
const vol = { geral: 0.9, beat: 1, efeitos: 0.8 };
const NIVEL_BEAT = 0.42;           // o beat fica abaixo da torcida mesmo com o volume no máximo

const NOMES_SONS = ['grito1', 'grito2', 'grito3', 'delirio', 'buzina', 'gongo', 'scratch', 'aplauso', 'bip', 'vitoria', 'vaia', 'rufar'];
const brutos = new Map();          // nome -> ArrayBuffer (baixado, ainda não decodificado)
const buffers = new Map();         // nome -> AudioBuffer
let carregando = null;
let vozesFx = 0;

let sessao = null;                 // beat tocando agora
let desejado = null;               // beat pedido antes do áudio destravar
const ouvintesBatida = new Set();

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const temJanela = typeof window !== 'undefined';

// ───────────────────────────── contexto ─────────────────────────────

function montarSaida(ac, v) {
  // beat: entrada -> compressor leve (cola a bateria) -> volume -> duck (abre espaço para a torcida) -> master
  const entradaBeat = ac.createGain();
  const busBeat = ac.createGain(); busBeat.gain.value = v.beat * NIVEL_BEAT;
  const duck = ac.createGain();
  const compBeat = ac.createDynamicsCompressor();
  compBeat.threshold.value = -16; compBeat.knee.value = 10; compBeat.ratio.value = 3;
  compBeat.attack.value = 0.008; compBeat.release.value = 0.16;
  const busFx = ac.createGain(); busFx.gain.value = v.efeitos;
  const master = ac.createGain(); master.gain.value = v.geral;
  const limitador = ac.createDynamicsCompressor();
  limitador.threshold.value = -4; limitador.knee.value = 3; limitador.ratio.value = 16;
  limitador.attack.value = 0.002; limitador.release.value = 0.12;
  entradaBeat.connect(compBeat); compBeat.connect(busBeat); busBeat.connect(duck); duck.connect(master);
  busFx.connect(master); master.connect(limitador); limitador.connect(ac.destination);
  return { entradaBeat, busBeat, duck, busFx, master };
}

/** Chamar dentro de um clique/toque: cria ou retoma o AudioContext compartilhado. */
export function destravarAudio() {
  try {
    if (!ctx) {
      const AC = temJanela && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return false;
      ctx = new AC({ latencyHint: 'interactive' });
      nos = montarSaida(ctx, vol);
      ctx.onstatechange = aoMudarEstado;
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => { if (sessao) tique(); });
        const retomar = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') { try { ctx.resume(); } catch {} } };
        document.addEventListener('pointerdown', retomar, { capture: true, passive: true });
        document.addEventListener('keydown', retomar, { capture: true, passive: true });
      }
    }
    if (ctx.state !== 'running') {
      const p = ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
    // iOS só libera o som depois de um buffer tocado dentro do gesto
    try {
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, 22050);
      s.connect(ctx.destination); s.start(0);
    } catch {}
    decodificarPendentes();
    aoMudarEstado();
    return true;
  } catch {
    return false;
  }
}

export function audioPronto() {
  return !!ctx && ctx.state === 'running';
}

function aoMudarEstado() {
  if (!audioPronto()) return;
  if (desejado && !sessao) {
    const d = DEFS[desejado.id];
    if (d) { try { iniciarSessao(d, desejado.inicioEm); } catch {} }
  }
}

/** Lê ou ajusta os volumes { geral, efeitos } (0..1) e beat (0..2). Devolve o estado atual. */
export function volumes(patch) {
  if (patch && typeof patch === 'object') {
    for (const k of ['geral', 'beat', 'efeitos']) {
      const x = Number(patch[k]);
      if (patch[k] != null && Number.isFinite(x)) vol[k] = clamp(x, 0, k === 'beat' ? 2 : 1); // o beat vai até 200%
    }
    if (ctx && nos) {
      try {
        const t = ctx.currentTime;
        nos.master.gain.setTargetAtTime(vol.geral, t, 0.03);
        nos.busBeat.gain.setTargetAtTime(vol.beat * NIVEL_BEAT, t, 0.03);
        nos.busFx.gain.setTargetAtTime(vol.efeitos, t, 0.03);
      } catch {}
    }
  }
  return { ...vol };
}

// ───────────────────────────── amostras ─────────────────────────────

function decodificar(ac, dados) {
  return new Promise((ok) => {
    let feito = false;
    const fim = (b) => { if (!feito) { feito = true; ok(b || null); } };
    try {
      const p = ac.decodeAudioData(dados, (b) => fim(b), () => fim(null));
      if (p && p.then) p.then(fim, () => fim(null));
    } catch { fim(null); }
  });
}

async function decodificarPendentes() {
  if (!ctx) return;
  const lote = [...brutos.entries()];
  brutos.clear();
  await Promise.all(lote.map(async ([nome, dados]) => {
    const b = await decodificar(ctx, dados);
    if (b) buffers.set(nome, b);
  }));
}

/** Pré-carrega as amostras. Pode ser chamado antes do gesto: baixa agora e decodifica quando o áudio destravar. */
export function carregarSons() {
  if (carregando) return carregando;
  carregando = (async () => {
    if (typeof fetch !== 'function') return false;
    await Promise.all(NOMES_SONS.map(async (nome) => {
      if (buffers.has(nome) || brutos.has(nome)) return;
      try {
        const r = await fetch(new URL(`../audio/${nome}.mp3`, import.meta.url));
        if (!r.ok) return;
        brutos.set(nome, await r.arrayBuffer());
      } catch {}
    }));
    try { await decodificarPendentes(); } catch {}
    return buffers.size > 0 || brutos.size > 0;
  })();
  // se nada chegou (rede caiu), deixa tentar de novo numa próxima chamada
  carregando.then((ok) => { if (!ok) carregando = null; }, () => { carregando = null; });
  return carregando;
}

function tocarBuffer(nome, { volume = 1, tom = 1, pan = 0, atraso = 0 } = {}) {
  const b = buffers.get(nome);
  if (!b || !audioPronto()) return false;
  try {
    const t = ctx.currentTime + atraso;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = clamp(tom, 0.5, 2);
    const g = ctx.createGain();
    g.gain.value = clamp(volume, 0, 1.5);
    s.connect(g);
    let saida = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p); saida = p;
    }
    saida.connect(nos.busFx);
    vozesFx++;
    s.onended = () => { vozesFx = Math.max(0, vozesFx - 1); try { saida.disconnect(); } catch {} };
    s.start(t);
    return true;
  } catch {
    return false;
  }
}

// ── reservas sintetizadas (quando a amostra não carregou) ──

let ruidoVivo = null;
function bufferRuido(ac, seg = 1.5) {
  const n = Math.floor(ac.sampleRate * seg);
  const b = ac.createBuffer(1, n, ac.sampleRate);
  const d = b.getChannelData(0);
  let s = 22222;
  for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 1073741823.5) - 1; }
  return b;
}

/** Torcida de reserva: ruído filtrado com "formantes" e envelope de onda. */
function gritoSintetico(nivel, { volume = 1, atraso = 0 } = {}) {
  if (!audioPronto()) return false;
  try {
    ruidoVivo = ruidoVivo || bufferRuido(ctx, 2);
    const t = ctx.currentTime + atraso + 0.005;
    const dur = nivel >= 3 ? 2.6 : nivel === 2 ? 1.2 : 0.7;
    const pico = (nivel >= 3 ? 0.6 : nivel === 2 ? 0.48 : 0.32) * volume;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(pico, t + 0.09);
    g.gain.setTargetAtTime(0.0001, t + dur * 0.35, dur * 0.22);
    for (const [f0, f1, q, ganho] of [[520, 900, 1.1, 1], [1500, 2300, 1.6, 0.55], [2900, 3400, 2.2, 0.25]]) {
      const s = ctx.createBufferSource();
      s.buffer = ruidoVivo; s.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, t);
      bp.frequency.linearRampToValueAtTime(f1, t + 0.18);
      bp.frequency.linearRampToValueAtTime(f0 * 0.9, t + dur);
      const gg = ctx.createGain(); gg.gain.value = ganho;
      s.connect(bp); bp.connect(gg); gg.connect(g);
      s.start(t, Math.random()); s.stop(t + dur + 0.6);
    }
    g.connect(nos.busFx);
    setTimeout(() => { try { g.disconnect(); } catch {} }, (dur + 1 + atraso) * 1000);
    return true;
  } catch {
    return false;
  }
}

function buzinaSintetica(volume = 1, atraso = 0) {
  if (!audioPronto()) return false;
  try {
    const t0 = ctx.currentTime + atraso + 0.005;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    const g = ctx.createGain(); g.gain.value = 0;
    [0, 0.2, 0.4].forEach((d, i) => {
      const a = t0 + d, fim = a + (i === 2 ? 0.55 : 0.13);
      g.gain.setValueAtTime(0.0001, a);
      g.gain.linearRampToValueAtTime(0.22 * volume, a + 0.012);
      g.gain.setValueAtTime(0.22 * volume, fim);
      g.gain.linearRampToValueAtTime(0.0001, fim + 0.04);
    });
    for (const f of [466, 587, 698]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.94, t0);
      o.frequency.linearRampToValueAtTime(f, t0 + 0.05);
      o.connect(lp); o.start(t0); o.stop(t0 + 1.1);
    }
    lp.connect(g); g.connect(nos.busFx);
    setTimeout(() => { try { g.disconnect(); } catch {} }, (1.4 + atraso) * 1000);
    return true;
  } catch {
    return false;
  }
}

function somSintetico(nome, volume, tom) {
  if (!audioPronto()) return false;
  try {
    const t = ctx.currentTime + 0.005;
    if (nome === 'bip') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 1320 * tom;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.28 * volume, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g); g.connect(nos.busFx); o.start(t); o.stop(t + 0.12);
      return true;
    }
    if (nome === 'gongo') {
      const g = ctx.createGain(); g.gain.value = 0.3 * volume; g.connect(nos.busFx);
      [[1, 1, 1.5], [2.76, 0.5, 1.0], [5.4, 0.3, 0.6], [8.93, 0.15, 0.35]].forEach(([m, a, d]) => {
        const o = ctx.createOscillator(), e = ctx.createGain();
        o.frequency.value = 540 * m * tom;
        e.gain.setValueAtTime(a, t); e.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(e); e.connect(g); o.start(t); o.stop(t + d + 0.05);
      });
      setTimeout(() => { try { g.disconnect(); } catch {} }, 2000);
      return true;
    }
    if (nome === 'scratch') {
      ruidoVivo = ruidoVivo || bufferRuido(ctx, 2);
      const s = ctx.createBufferSource(); s.buffer = ruidoVivo;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
      const g = ctx.createGain();
      [[0, 500], [0.09, 2400], [0.2, 600], [0.3, 2800], [0.42, 500]].forEach(([d, f], i) => {
        if (i === 0) bp.frequency.setValueAtTime(f, t); else bp.frequency.exponentialRampToValueAtTime(f, t + d);
      });
      g.gain.setValueAtTime(0.5 * volume, t); g.gain.setValueAtTime(0.5 * volume, t + 0.38);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.46);
      s.connect(bp); bp.connect(g); g.connect(nos.busFx); s.start(t); s.stop(t + 0.5);
      return true;
    }
    if (nome === 'rufar') {
      // batuque de suspense: toques de caixa cada vez mais juntos e uma pancada no fim (2,1 s)
      ruidoVivo = ruidoVivo || bufferRuido(ctx, 2);
      const toque = (quando, forca, grave) => {
        const s = ctx.createBufferSource(); s.buffer = ruidoVivo;
        const f = ctx.createBiquadFilter(); f.type = grave ? 'lowpass' : 'bandpass'; f.frequency.value = grave ? 220 : 1900; f.Q.value = grave ? 0.7 : 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(forca * volume, quando);
        g.gain.exponentialRampToValueAtTime(0.0001, quando + (grave ? 0.5 : 0.07));
        s.connect(f); f.connect(g); g.connect(nos.busFx); s.start(quando, Math.random()); s.stop(quando + (grave ? 0.55 : 0.09));
      };
      let q = 0;
      while (q < 1.95) {
        toque(t + q, 0.12 + 0.28 * (q / 1.95), false);
        q += 0.09 - 0.05 * (q / 1.95);
      }
      toque(t + 2.08, 0.9, true);
      toque(t + 2.08, 0.5, false);
      return true;
    }
    if (nome === 'buzina') return buzinaSintetica(volume);
    if (nome === 'vitoria') { gritoSintetico(3, { volume }); return buzinaSintetica(volume * 0.8, 0.15); }
    if (nome === 'delirio' || nome === 'aplauso') return gritoSintetico(3, { volume });
    if (nome === 'vaia') return gritoSintetico(1, { volume: volume * 0.7 });
    if (/^grito/.test(nome)) return gritoSintetico(2, { volume });
  } catch {}
  return false;
}

// ───────────────────────────── áudios soltos (a voz gravada do Robô) ─────────────────────────────
const soltos = new Map(); // url -> AudioBuffer | Promise<AudioBuffer|null>

/** Baixa e prepara (uma vez só) um áudio qualquer do jogo. Devolve null se não der. */
export function carregarAudio(url) {
  if (!ctx) return Promise.resolve(null);
  const chave = String(url);
  if (soltos.has(chave)) return Promise.resolve(soltos.get(chave));
  const p = fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('sem arquivo'))))
    .then((dados) => ctx.decodeAudioData(dados))
    .then((buf) => {
      soltos.set(chave, buf);
      return buf;
    })
    .catch(() => {
      soltos.delete(chave);
      return null;
    });
  soltos.set(chave, p);
  return p;
}

/** Toca um áudio já carregado, no volume geral (não passa pelo volume da plateia). -> { fim: Promise, parar() } | null */
export function tocarAudio(buf, { volume = 1 } = {}) {
  if (!buf || !audioPronto()) return null;
  try {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = clamp(volume, 0, 2);
    s.connect(g);
    g.connect(nos.master);
    let acabou;
    const fim = new Promise((ok) => {
      acabou = ok;
    });
    s.onended = () => {
      try {
        g.disconnect();
      } catch {}
      acabou();
    };
    s.start();
    return { fim, parar: () => { try { s.stop(); } catch {} } };
  } catch {
    return null;
  }
}

/** Toca um efeito pelo nome. */
export function som(nome, { volume = 1, tom = 1 } = {}) {
  if (!audioPronto()) return false;
  if (buffers.has(nome)) return tocarBuffer(nome, { volume, tom });
  if (brutos.size) decodificarPendentes();
  return somSintetico(nome, volume, tom);
}

let ultimaTorcida = { quando: -1e9, nivel: 0 };
let ultimoGrito = '';

/** Reação da plateia. 1 = "ôôô" curto, 2 = grito forte, 3 = a casa caiu (delírio + buzina). */
export function torcida(nivel = 1) {
  nivel = clamp(Math.round(Number(nivel) || 1), 1, 3);
  if (!audioPronto()) return false;
  const agora = ctx.currentTime;
  // chamadas quase simultâneas viram uma só (vale a mais forte)
  if (agora - ultimaTorcida.quando < 0.12 && nivel <= ultimaTorcida.nivel) return false;
  ultimaTorcida = { quando: agora, nivel };
  if (vozesFx > 10 && nivel === 1) return false;

  const r = Math.random;
  const variante = () => {
    const op = ['grito1', 'grito2', 'grito3'].filter((n) => n !== ultimoGrito);
    ultimoGrito = op[Math.floor(r() * op.length)];
    return ultimoGrito;
  };
  const temAmostras = buffers.has('grito1') || buffers.has('grito2') || buffers.has('grito3');
  if (!temAmostras) {
    if (brutos.size) decodificarPendentes();
    gritoSintetico(nivel);
    if (nivel === 3) buzinaSintetica(0.7, 0.15);
    return true;
  }
  const g = (opts) => { const n = variante(); return buffers.has(n) ? tocarBuffer(n, opts) : gritoSintetico(1, opts); };
  if (nivel === 1) {
    g({ volume: 0.58 + r() * 0.15, tom: 0.95 + r() * 0.13, pan: (r() - 0.5) * 0.8 });
  } else if (nivel === 2) {
    g({ volume: 0.95, tom: 0.96 + r() * 0.1, pan: (r() - 0.5) * 0.5 });
    g({ volume: 0.55, tom: 0.9 + r() * 0.2, pan: (r() - 0.5) * 1.2, atraso: 0.05 + r() * 0.08 });
  } else {
    if (!tocarBuffer('delirio', { volume: 1, tom: 0.97 + r() * 0.06 })) gritoSintetico(3);
    g({ volume: 0.8, tom: 0.97 + r() * 0.08, pan: (r() - 0.5) * 0.9, atraso: 0.03 });
    if (!tocarBuffer('buzina', { volume: 0.7, tom: 0.98 + r() * 0.05, atraso: 0.16 })) buzinaSintetica(0.7, 0.16);
    // abre espaço: o beat abaixa um pouco enquanto a plateia explode
    try {
      nos.duck.gain.cancelScheduledValues(agora);
      nos.duck.gain.setTargetAtTime(0.55, agora, 0.04);
      nos.duck.gain.setTargetAtTime(1, agora + 1.4, 0.35);
    } catch {}
  }
  return true;
}

// ───────────────────────────── beats ─────────────────────────────

const SEMITOM = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function midi(nota) {
  const m = /^([a-g])(#?)(-?\d)$/.exec(nota);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + SEMITOM[m[1]] + (m[2] ? 1 : 0);
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** "a1 . . c2>a1 . ..." -> [{ passo, f, alvo, len }] (len em passos, até a próxima nota) */
function linha(str, maxLen = 16) {
  const tk = str.trim().split(/\s+/);
  const ev = [];
  for (let i = 0; i < 16; i++) {
    const s = tk[i];
    if (!s || s === '.') continue;
    const [a, b] = s.split('>');
    const m = midi(a);
    if (m == null) continue;
    let len = 1;
    while (i + len < 16 && (tk[i + len] === '.' || tk[i + len] == null)) len++;
    ev.push({ passo: i, f: hz(m), alvo: b && midi(b) != null ? hz(midi(b)) : null, len: Math.min(len, maxLen) });
  }
  return ev;
}
const acorde = (passo, notas, len) => ({ passo, fs: notas.split(' ').map((n) => hz(midi(n))), len });

const DEFS = {};
function definir(d) {
  d.baixoEv = (d.baixo || []).map((s) => linha(s, d.baixoMax || 16));
  d.melEv = (d.melodia || []).map((s) => linha(s, d.melMax || 6));
  DEFS[d.id] = d;
}

// Cada padrão tem 4 compassos de 16 passos (semicolcheias). A melodia entra nos 4 compassos seguintes,
// então o desenho completo dura 8 compassos.
// bateria: X forte, x normal, - fraco, o chimbal aberto, r/R rufo de 2/3 toques no passo

definir({
  id: 'boombap', nome: 'Boom Bap', bpm: 90, estilo: 'boom bap', swing: 0.57, ganho: 1.06,
  kickTipo: 'boom', caixaTipo: 'boom', baixoTipo: 'sub', acordeTimbre: 'stab', melTimbre: 'flauta', reverb: 0.16,
  kick: ['X......x..x.....', 'X.........xx....', 'X......x..x.....', 'X.....x..xx...x.'],
  caixa: ['....X.......X...', '....X.......X..-', '....X.......X...', '....X..-....X-.x'],
  hat: ['x.x.x.x.x.x.x.x.', 'x.x.x.x-x.x.x.o.', 'x.x.x.x.x.x.x.x.', 'x.x-x.x.x.x.x.o.'],
  baixo: [
    'a1 . . . . . . a1 . . c2 . . . e2 .',
    'f1 . . . . . . . . . f1 f1 . . g1 .',
    'd2 . . . . . . d2 . . f2 . . . d2 .',
    'e1 . . . . . e1 . . e2 e1 . . . g#1 .',
  ],
  baixoMax: 5,
  acordes: [
    [acorde(0, 'a3 c4 e4 b4', 5), acorde(7, 'a3 c4 e4 g4', 2)],
    [acorde(0, 'f3 a3 c4 e4', 5), acorde(10, 'f3 a3 c4 e4', 2)],
    [acorde(0, 'd3 f3 a3 c4 e4', 5), acorde(7, 'd3 f3 a3 c4', 2)],
    [acorde(0, 'e3 g#3 d4 g4', 5), acorde(10, 'e3 g#3 d4 g4', 3)],
  ],
  melodia: [
    'e5 . . d5 c5 . a4 . . . . . . . . .',
    'c5 . . a4 . . . . . . . . . . . .',
    'd5 . . f5 e5 . d5 . . . . . . . . .',
    'e5 . . . . . . . g#4 . b4 . . . . .',
  ],
});

definir({
  id: 'trap', nome: 'Trap', bpm: 140, estilo: 'trap', swing: 0.5, ganho: 0.72,
  kickTipo: 'punch', caixaTipo: 'seca', baixoTipo: '808', acordeTimbre: 'pad', melTimbre: 'sino', reverb: 0.22,
  kickNoBaixo: true,
  clap: ['........X.......', '........X.......', '........X.......', '........X.......'],
  caixa: ['................', '...............-', '................', '.............-xx'],
  hat: ['x.x.x.x.x.x.x.x.', 'x.x.x.rrx.x.x.x.', 'x.x.x.x.x.x.xxxx', 'x.x.rrx.x.x.o.RR'],
  baixo: [
    'f1 . . . . . f1 . . . . . . . g#1 .',
    'f1 . . . . . . f1 . . . . d#1 . . .',
    'c#1 . . . . . c#1 . . . . . . . c1 .',
    'c1 . . . . . . c1 . . d#1 . . f1>c1 . .',
  ],
  baixoMax: 7,
  acordes: [
    [acorde(0, 'f3 g#3 c4', 16)], [acorde(0, 'f3 g#3 c4', 16)],
    [acorde(0, 'c#3 f3 g#3', 16)], [acorde(0, 'c3 e3 g3', 16)],
  ],
  melodia: [
    'f5 . . g#5 . . c6 . . . g#5 . . . . .',
    'f5 . . g#5 . . c6 . . . d#6 . c6 . . .',
    'c#5 . . f5 . . g#5 . . . f5 . . . . .',
    'c5 . . e5 . . g5 . . . e5 . g5 . . .',
  ],
  melSempre: true,
});

definir({
  id: 'funk', nome: 'Funk BR', bpm: 130, estilo: 'funk (tamborzão)', swing: 0.5, ganho: 1.15,
  kickTipo: 'funk', caixaTipo: 'seca', baixoTipo: 'sub', melTimbre: 'quadrada', reverb: 0.1,
  kick: ['X.......x.x.....', 'X.......x.x.....', 'X.......x.x.....', 'X.......x.x...x.'],
  tcha: ['...x..x.....X...', '...x..x.....X...', '...x..x.....X...', '...x..x.....X.x.'],
  tom: ['................', '..............-.', '................', '.............-xx'],
  shaker: ['-.x.-.x.-.x.-.x.', '-.x.-.x.-.x.-.x.', '-.x.-.x.-.x.-.x.', '-.x.-.x.-.x.-xx.'],
  baixo: [
    'a1 . . . . . . . a1 . a1 . . . . .',
    'a1 . . . . . . . a1 . a1 . . . . .',
    'g1 . . . . . . . g1 . g1 . . . . .',
    'f1 . . . . . . . f1 . e1 . . . . .',
  ],
  baixoMax: 3,
  melodia: [
    'a4 . . c5 . . a4 . . . e5 . d5 . . .',
    'a4 . . c5 . . a4 . . . g4 . . . . .',
    'g4 . . b4 . . g4 . . . d5 . c5 . . .',
    'f4 . . a4 . . f4 . . . e4 . g#4 . . .',
  ],
  melMax: 2,
});

definir({
  id: 'drill', nome: 'Drill', bpm: 142, estilo: 'drill', swing: 0.5, ganho: 0.72,
  kickTipo: 'punch', caixaTipo: 'seca', baixoTipo: '808', acordeTimbre: 'pad', melTimbre: 'pluck', reverb: 0.2,
  kickNoBaixo: true,
  caixa: ['........X.......', '.......-....X...', '........X.......', '............X..-'],
  hat: ['x..x..x.x..x..x.', 'x..x..x.x..xR.x.', 'x..x..x.x..x..x.', 'x..x..x.x.rx..xR'],
  baixo: [
    'g1 . . . . . . g1 . . . . . . a#1 .',
    'g1 . . g1 . . . . . . d2>g1 . . . . .',
    'd#1 . . . . . . d#1 . . . . . . f1 .',
    'd1 . . d1 . . . . . . a1>d1 . . . d2>d1 .',
  ],
  baixoMax: 6,
  acordes: [
    [acorde(0, 'g3 a#3 d4', 16)], [acorde(0, 'g3 a#3 d4', 16)],
    [acorde(0, 'd#3 g3 a#3', 16)], [acorde(0, 'd3 f#3 a3', 16)],
  ],
  melodia: [
    'g4 . . a#4 . . d5 . . . a#4 . . . . .',
    'g4 . . a#4 . . d5 . . . f5 . d#5 . d5 .',
    'd#4 . . g4 . . a#4 . . . g4 . . . . .',
    'd4 . . f#4 . . a4 . . . f#4 . a4 . c5 .',
  ],
  melSempre: true,
});

definir({
  id: 'lofi', nome: 'Lo-fi', bpm: 82, estilo: 'lo-fi', swing: 0.6, ganho: 1.03,
  kickTipo: 'suave', caixaTipo: 'lofi', baixoTipo: 'sub', acordeTimbre: 'epiano', melTimbre: 'sino', reverb: 0.25,
  filtro: 3400, chiado: true,
  kick: ['X.........x.....', 'X......x..x.....', 'X.........x.....', 'X......x.xx.....'],
  caixa: ['....X.......X...', '....X.......X...', '....X.......X...', '....X.......X..-'],
  hat: ['x.x-x.x.x.x-x.x.', 'x.x.x.x-x.x.x.x.', 'x.x-x.x.x.x-x.x.', 'x.x.x.x-x.x.x.o.'],
  baixo: [
    'd2 . . . . . . . . . d2 . . . a1 .',
    'g1 . . . . . . g1 . . g1 . . . b1 .',
    'c2 . . . . . . . . . c2 . . . e2 .',
    'a1 . . . . . . a1 . . a1 . . . c#2 .',
  ],
  baixoMax: 6,
  acordes: [
    [acorde(0, 'f3 a3 c4 e4', 9), acorde(10, 'f3 a3 c4 e4', 5)],
    [acorde(0, 'f3 a3 b3 e4', 9), acorde(10, 'f3 a3 b3 e4', 5)],
    [acorde(0, 'e3 g3 b3 d4', 9), acorde(10, 'e3 g3 b3 d4', 5)],
    [acorde(0, 'g3 c#4 f4', 9), acorde(10, 'g3 c#4 e4', 5)],
  ],
  melodia: [
    'e5 . . . d5 . c5 . . . a4 . . . . .',
    'b4 . . . a4 . g4 . . . e4 . . . . .',
    'g4 . . . b4 . d5 . . . e5 . . . . .',
    'c#5 . . . e5 . . . a4 . . . . . . .',
  ],
  melMax: 5,
});

/** Lista para o seletor de beat. */
export const BEATS = ['boombap', 'trap', 'funk', 'drill', 'lofi'].map((id) => {
  const d = DEFS[id];
  return { id: d.id, nome: d.nome, bpm: d.bpm, estilo: d.estilo };
});

const KICKS = {
  boom:  { f0: 150, f1: 52, queda: 0.085, dec: 0.25, nivel: 0.74, clique: 0.3 },
  punch: { f0: 190, f1: 58, queda: 0.05,  dec: 0.13, nivel: 0.6, clique: 0.32 },
  funk:  { f0: 150, f1: 50, queda: 0.1,   dec: 0.32, nivel: 0.8, clique: 0.26 },
  suave: { f0: 118, f1: 50, queda: 0.07,  dec: 0.22, nivel: 0.68, clique: 0.1 },
};
const CAIXAS = {
  boom: { bp: 1900, q: 0.7, hp: 500,  dec: 0.19, ruido: 0.5,  f: 200, tom: 0.34, decTom: 0.1 },
  seca: { bp: 2400, q: 0.6, hp: 1200, dec: 0.13, ruido: 0.46, f: 230, tom: 0.26, decTom: 0.07 },
  lofi: { bp: 1500, q: 0.8, hp: 350,  dec: 0.15, ruido: 0.3,  f: 185, tom: 0.2,  decTom: 0.08 },
};

// pseudoaleatório determinístico: a mesma variação em todos os aparelhos
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function impulso(ac, seg) {
  const n = Math.floor(ac.sampleRate * seg);
  const b = ac.createBuffer(1, n, ac.sampleRate);
  const d = b.getChannelData(0);
  let s = 7919;
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    d[i] = ((s / 1073741823.5) - 1) * Math.pow(1 - i / n, 3.2);
  }
  return b;
}

/** Instrumentos de um beat, ligados em `saida`. Funciona em AudioContext e OfflineAudioContext. */
function criarKit(ac, saida, def, registro) {
  const ruido = bufferRuido(ac, 1.5);
  const mix = ac.createGain();
  mix.gain.value = def.ganho ?? 1;   // acerto fino para todos os beats saírem no mesmo volume
  let fim = mix;
  if (def.filtro) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = def.filtro; lp.Q.value = 0.5;
    mix.connect(lp); fim = lp;
  }
  fim.connect(saida);

  const envio = ac.createGain();
  try {
    const rev = ac.createConvolver();
    rev.buffer = impulso(ac, 1.1);
    const rg = ac.createGain(); rg.gain.value = def.reverb ?? 0.15;
    envio.connect(rev); rev.connect(rg); rg.connect(mix);
  } catch {}

  const nodosFixos = [mix, fim, envio];

  if (def.chiado) {
    // chiado de vinil bem baixinho
    try {
      const s = ac.createBufferSource(); s.buffer = ruido; s.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.4;
      const g = ac.createGain(); g.gain.value = 0.012;
      s.connect(bp); bp.connect(g); g.connect(mix); s.start();
      nodosFixos.push(s);
    } catch {}
  }

  const fonteRuido = (t, dur, desloc) => {
    const s = ac.createBufferSource();
    s.buffer = ruido;
    s.start(t, (desloc * 0.37) % 1.2, dur + 0.03);
    return s;
  };
  const decai = (g, t, pico, dec, ataque = 0.002) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, pico), t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + ataque + dec);
  };

  const kit = {
    kick(t, vel, n = 0) {
      const p = KICKS[def.kickTipo] || KICKS.boom;
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(p.f0, t);
      o.frequency.exponentialRampToValueAtTime(p.f1, t + p.queda);
      decai(g, t, vel * p.nivel, p.dec);
      o.connect(g); g.connect(mix);
      o.start(t); o.stop(t + p.dec + 0.04);
      if (p.clique) {
        const s = fonteRuido(t, 0.014, n), hp = ac.createBiquadFilter(), cg = ac.createGain();
        hp.type = 'highpass'; hp.frequency.value = 1800;
        decai(cg, t, vel * p.clique, 0.014, 0.001);
        s.connect(hp); hp.connect(cg); cg.connect(mix);
      }
      if (registro) registro.push(t);
    },

    caixa(t, vel, n = 0) {
      const p = CAIXAS[def.caixaTipo] || CAIXAS.boom;
      const s = fonteRuido(t, p.dec, n);
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = p.bp; bp.Q.value = p.q;
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = p.hp;
      const g = ac.createGain();
      decai(g, t, vel * p.ruido * 1.6, p.dec);
      s.connect(bp); bp.connect(hp); hp.connect(g); g.connect(mix); g.connect(envio);
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(p.f * 1.15, t);
      o.frequency.exponentialRampToValueAtTime(p.f * 0.85, t + p.decTom);
      decai(og, t, vel * p.tom, p.decTom);
      o.connect(og); og.connect(mix);
      o.start(t); o.stop(t + p.decTom + 0.03);
    },

    clap(t, vel, n = 0) {
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1150; bp.Q.value = 0.9;
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      for (const d of [0, 0.011, 0.022]) {
        g.gain.setValueAtTime(vel * 0.9, t + d);
        g.gain.exponentialRampToValueAtTime(vel * 0.12, t + d + 0.009);
      }
      g.gain.setValueAtTime(vel * 0.85, t + 0.031);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      const s = fonteRuido(t, 0.22, n);
      s.connect(bp); bp.connect(hp); hp.connect(g); g.connect(mix); g.connect(envio);
    },

    hat(t, vel, aberto, n = 0) {
      const dec = aberto ? 0.24 : 0.04;
      const s = fonteRuido(t, dec, n);
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = aberto ? 6500 : 7500;
      const g = ac.createGain();
      decai(g, t, vel * (aberto ? 0.2 : 0.24), dec, 0.001);
      s.connect(hp); hp.connect(g); g.connect(mix);
    },

    shaker(t, vel, n = 0) {
      const s = fonteRuido(t, 0.06, n);
      const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5200;
      const g = ac.createGain();
      decai(g, t, vel * 0.13, 0.05, 0.008);
      s.connect(hp); hp.connect(g); g.connect(mix);
    },

    // "tcha" do tamborzão: tapa de atabaque + palma seca
    tcha(t, vel, n = 0) {
      const o = ac.createOscillator(), og = ac.createGain();
      o.frequency.setValueAtTime(340, t);
      o.frequency.exponentialRampToValueAtTime(250, t + 0.08);
      decai(og, t, vel * 0.5, 0.1);
      o.connect(og); og.connect(mix); o.start(t); o.stop(t + 0.13);
      const s = fonteRuido(t, 0.07, n);
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.1;
      const g = ac.createGain();
      decai(g, t, vel * 0.95, 0.06, 0.001);
      s.connect(bp); bp.connect(g); g.connect(mix); g.connect(envio);
    },

    tom(t, vel) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(190, t);
      o.frequency.exponentialRampToValueAtTime(105, t + 0.16);
      decai(g, t, vel * 0.5, 0.2);
      o.connect(g); g.connect(mix); o.start(t); o.stop(t + 0.24);
    },

    _ultimoBaixo: null,
    baixo(t, f, dur, vel, alvo) {
      // baixo é monofônico: a nota nova corta a anterior
      if (kit._ultimoBaixo) { try { kit._ultimoBaixo.gain.setTargetAtTime(0.0001, t, 0.008); } catch {} }
      const g = ac.createGain();
      const e808 = def.baixoTipo === '808';
      const pico = vel * (e808 ? 0.62 : 0.4);
      const tau = e808 ? 0.5 : 0.28;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(pico, t + 0.005);
      g.gain.setTargetAtTime(pico * 0.05, t + 0.005, tau);
      g.gain.setTargetAtTime(0.0001, t + dur, 0.05);
      const fimNota = t + dur + 0.4;
      const o = ac.createOscillator();
      if (e808) {
        o.frequency.setValueAtTime(f * 1.8, t);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
        if (alvo) {
          o.frequency.setValueAtTime(f, t + dur * 0.25);
          o.frequency.exponentialRampToValueAtTime(alvo, t + dur * 0.8);
        }
        // satura para o grave aparecer em alto-falante pequeno
        const sh = ac.createWaveShaper();
        sh.curve = kit._curva || (kit._curva = (() => {
          const c = new Float32Array(1024);
          for (let i = 0; i < 1024; i++) { const x = (i / 511.5) - 1; c[i] = Math.tanh(x * 4) / Math.tanh(4); }
          return c;
        })());
        const pos = ac.createGain(); pos.gain.value = 0.3;  // a saturação leva o sinal quase ao teto: devolve ao nível da mixagem
        o.connect(g); g.connect(sh); sh.connect(pos); pos.connect(mix);
      } else {
        o.frequency.setValueAtTime(f, t);
        const o2 = ac.createOscillator(), g2 = ac.createGain();
        o2.type = 'sawtooth'; o2.frequency.setValueAtTime(f * 2, t); g2.gain.value = 0.3;
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7;
        o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(mix);
        o2.start(t); o2.stop(fimNota);
      }
      o.start(t); o.stop(fimNota);
      kit._ultimoBaixo = g;
    },

    acorde(t, fs, dur, vel) {
      const timbre = def.acordeTimbre;
      const g = ac.createGain();
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
      const porNota = vel / Math.sqrt(fs.length);
      let cauda = 0.3;
      if (timbre === 'pad') {
        lp.frequency.value = 1100; cauda = 0.6;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.15 * porNota, t + 0.3);
        g.gain.setTargetAtTime(0.0001, t + dur, 0.2);
      } else if (timbre === 'epiano') {
        lp.frequency.value = 2100;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.36 * porNota, t + 0.008);
        g.gain.setTargetAtTime(0.11 * porNota, t + 0.008, 0.35);
        g.gain.setTargetAtTime(0.0001, t + dur, 0.09);
      } else { // stab: piano picotado
        lp.frequency.setValueAtTime(2400, t);
        lp.frequency.exponentialRampToValueAtTime(900, t + Math.max(0.1, dur));
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.38 * porNota, t + 0.004);
        g.gain.setTargetAtTime(0.1 * porNota, t + 0.004, 0.22);
        g.gain.setTargetAtTime(0.0001, t + dur, 0.03);
        cauda = 0.2;
      }
      fs.forEach((f, i) => {
        const formas = timbre === 'pad' ? [['sawtooth', -7, 1], ['sawtooth', 7, 1]]
          : timbre === 'epiano' ? [['sine', 0, 1], ['triangle', 3, 0.3]]
            : [['triangle', 0, 1], ['square', 5, 0.1]];
        for (const [tipo, det, nivel] of formas) {
          const o = ac.createOscillator(), og = ac.createGain();
          o.type = tipo; o.frequency.setValueAtTime(f, t); o.detune.setValueAtTime(det + (i % 2 ? 3 : -3), t);
          og.gain.value = nivel;
          o.connect(og); og.connect(lp);
          o.start(t); o.stop(t + dur + cauda + 0.3);
        }
      });
      lp.connect(g); g.connect(mix); g.connect(envio);
    },

    nota(t, f, dur, vel) {
      const timbre = def.melTimbre;
      const g = ac.createGain();
      if (timbre === 'sino') {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.19 * vel, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        for (const [m, a] of [[1, 1], [2, 0.3], [3.01, 0.12]]) {
          const o = ac.createOscillator(), og = ac.createGain();
          o.frequency.setValueAtTime(f * m, t); og.gain.value = a;
          o.connect(og); og.connect(g); o.start(t); o.stop(t + 0.8);
        }
      } else if (timbre === 'pluck') {
        const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t);
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.5;
        lp.frequency.setValueAtTime(3200, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + 0.16);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.22 * vel, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        o.connect(lp); lp.connect(g); o.start(t); o.stop(t + 0.46);
      } else if (timbre === 'quadrada') {
        const o = ac.createOscillator(); o.type = 'square'; o.frequency.setValueAtTime(f, t);
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900;
        const d = Math.max(0.06, dur * 0.85);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.12 * vel, t + 0.004);
        g.gain.setValueAtTime(0.12 * vel, t + d);
        g.gain.linearRampToValueAtTime(0.0001, t + d + 0.04);
        o.connect(lp); lp.connect(g); o.start(t); o.stop(t + d + 0.08);
      } else { // flauta
        const o = ac.createOscillator(); o.frequency.setValueAtTime(f, t);
        const lfo = ac.createOscillator(), lg = ac.createGain();
        lfo.frequency.value = 5.2; lg.gain.value = f * 0.006;
        lfo.connect(lg); lg.connect(o.frequency);
        const d = Math.max(0.12, dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.17 * vel, t + 0.035);
        g.gain.setTargetAtTime(0.0001, t + d, 0.07);
        o.connect(g); o.start(t); o.stop(t + d + 0.45);
        lfo.start(t); lfo.stop(t + d + 0.45);
      }
      g.connect(mix); g.connect(envio);
    },

    desligar() {
      for (const n of nodosFixos) { try { n.stop && n.stop(); } catch {} try { n.disconnect(); } catch {} }
    },
  };
  return kit;
}

const duracaoPasso = (def) => 60 / def.bpm / 4;
/** Instante (s) do passo n contado de t0; passos ímpares atrasam conforme o swing. */
function tempoDoPasso(def, t0, n) {
  const dp = duracaoPasso(def);
  return t0 + n * dp + (n % 2 ? (def.swing - 0.5) * 2 * dp : 0);
}

const VEL = { X: 1, x: 0.8, '-': 0.42 };

/** Agenda tudo o que soa no passo `passo` (semicolcheia contada desde o início). */
function agendarPasso(def, kit, passo, t) {
  const dp = duracaoPasso(def);
  const comp = Math.floor(passo / 16), i = passo % 16;
  const b = comp % 4;
  const segundaMetade = comp % 8 >= 4;
  const h = (k) => 0.9 + rnd(passo * 7 + k) * 0.2;      // variação pequena de dinâmica
  const c = (trilha) => (trilha ? trilha[b][i] : '.');

  let ch = c(def.kick);
  if (VEL[ch]) kit.kick(t, VEL[ch] * h(1), passo);

  ch = c(def.caixa);
  if (VEL[ch]) kit.caixa(t, VEL[ch] * h(2), passo);

  ch = c(def.clap);
  if (VEL[ch]) kit.clap(t, VEL[ch] * h(3), passo);

  ch = c(def.tcha);
  if (VEL[ch]) kit.tcha(t, VEL[ch] * h(4), passo);

  ch = c(def.tom);
  if (VEL[ch]) kit.tom(t, VEL[ch] * h(5));

  ch = c(def.shaker);
  if (VEL[ch]) kit.shaker(t, VEL[ch] * h(6), passo);

  ch = c(def.hat);
  if (ch === 'o') kit.hat(t, 0.8, true, passo);
  else if (ch === 'r') { kit.hat(t, 0.7, false, passo); kit.hat(t + dp / 2, 0.5, false, passo + 3); }
  else if (ch === 'R') { for (let k = 0; k < 3; k++) kit.hat(t + (k * dp) / 3, 0.7 - k * 0.12, false, passo + k); }
  else if (VEL[ch]) kit.hat(t, VEL[ch] * h(7) * (i % 4 === 0 ? 1 : 0.85), false, passo);

  for (const ev of def.baixoEv[b] || []) {
    if (ev.passo !== i) continue;
    kit.baixo(t, ev.f, ev.len * dp * 0.95, h(8), ev.alvo);
    if (def.kickNoBaixo) kit.kick(t, 0.95, passo);
  }

  for (const ev of (def.acordes && def.acordes[b]) || []) {
    if (ev.passo === i) kit.acorde(t, ev.fs, ev.len * dp, h(9));
  }

  if (def.melSempre || segundaMetade) {
    const vel = def.melSempre && !segundaMetade ? 0.7 : 1;
    for (const ev of def.melEv[b] || []) {
      if (ev.passo === i) kit.nota(t, ev.f, ev.len * dp, vel * h(10));
    }
  }
}

function emitirBatida(dados) {
  for (const cb of ouvintesBatida) { try { cb(dados); } catch {} }
}

function tique() {
  const s = sessao;
  if (!s || !ctx) return;
  try {
    const agora = ctx.currentTime;
    const oculto = typeof document !== 'undefined' && document.hidden;
    const horizonte = agora + (oculto ? 1.8 : 0.2);
    let guarda = 0;
    while (tempoDoPasso(s.def, s.t0, s.passo) < horizonte && guarda++ < 400) {
      const t = tempoDoPasso(s.def, s.t0, s.passo);
      if (t >= agora - 0.01) {
        const quando = Math.max(t, agora + 0.004);
        agendarPasso(s.def, s.kit, s.passo, quando);
        if (s.passo % 4 === 0) {
          const dados = { batida: (s.passo / 4) % 4, compasso: Math.floor(s.passo / 16) };
          const id = setTimeout(() => { s.timers.delete(id); if (sessao === s) emitirBatida(dados); }, Math.max(0, (quando - agora) * 1000));
          s.timers.add(id);
        }
      }
      s.passo++;
    }
  } catch {}
}

function iniciarSessao(def, inicioEm) {
  encerrarSessao(60);
  const agora = ctx.currentTime;
  const ganho = ctx.createGain();
  ganho.gain.setValueAtTime(0.0001, agora);
  ganho.gain.linearRampToValueAtTime(1, agora + 0.03);
  ganho.connect(nos.entradaBeat);
  const kit = criarKit(ctx, ganho, def);
  const dp = duracaoPasso(def);
  let t0 = typeof inicioEm === 'number' && Number.isFinite(inicioEm) ? agora + (inicioEm - Date.now()) / 1000 : agora + 0.08;
  let passo = 0;
  const minimo = agora + 0.05;
  if (t0 < minimo) passo = Math.ceil((minimo - t0) / dp);   // entrou atrasado: pega o bonde no passo certo
  sessao = { id: def.id, def, kit, ganho, t0, passo, timers: new Set(), intervalo: 0 };
  sessao.intervalo = setInterval(tique, 25);
  tique();
}

function encerrarSessao(fadeMs) {
  const s = sessao;
  if (!s) return;
  sessao = null;
  clearInterval(s.intervalo);
  for (const id of s.timers) clearTimeout(id);
  s.timers.clear();
  const fade = Math.max(0.02, fadeMs / 1000);
  try {
    const agora = ctx.currentTime;
    s.ganho.gain.cancelScheduledValues(agora);
    s.ganho.gain.setValueAtTime(s.ganho.gain.value, agora);
    s.ganho.gain.linearRampToValueAtTime(0.0001, agora + fade);
  } catch {}
  setTimeout(() => {
    try { s.kit.desligar(); } catch {}
    try { s.ganho.disconnect(); } catch {}
  }, fade * 1000 + 150);
}

/**
 * Começa (ou troca) o beat em loop. `inicioEm` = instante (Date.now, ms) do tempo 1 do compasso 1:
 * quem começar depois entra em fase. Antes do áudio destravar, o pedido fica guardado e toca ao destravar.
 */
export function tocarBeat(id, { inicioEm } = {}) {
  const def = DEFS[id] || DEFS.boombap;
  desejado = { id: def.id, inicioEm: typeof inicioEm === 'number' ? inicioEm : null };
  if (!audioPronto()) return false;
  try { iniciarSessao(def, desejado.inicioEm); return true; } catch { return false; }
}

export function pararBeat({ fade = 400 } = {}) {
  desejado = null;
  try { encerrarSessao(Number(fade) >= 0 ? Number(fade) : 400); } catch {}
}

/** id do beat que está tocando, ou null. */
export function beatTocando() {
  return sessao ? sessao.id : null;
}

/** cb({ batida: 0..3, compasso }) a cada tempo (semínima), no ritmo. Devolve a função que cancela. */
export function aoBater(cb) {
  if (typeof cb !== 'function') return () => {};
  ouvintesBatida.add(cb);
  return () => { ouvintesBatida.delete(cb); };
}

/** Diagnóstico: o que está carregado e tocando. */
export function _estado() {
  return { contexto: ctx ? ctx.state : null, amostras: [...buffers.keys()], aguardandoDecodificar: [...brutos.keys()], beat: beatTocando(), pedido: desejado ? desejado.id : null };
}

/**
 * Gancho de teste: renderiza um beat fora do tempo real com o mesmo agendador e a mesma cadeia de saída.
 * Devolve { canal: Float32Array, taxa, kicks: [segundos] }.
 */
export async function _renderizarBeat(id, segundos = 8, taxa = 44100) {
  const def = DEFS[id];
  const OAC = temJanela && (window.OfflineAudioContext || window.webkitOfflineAudioContext);
  if (!def || !OAC) return null;
  const ac = new OAC(1, Math.floor(segundos * taxa), taxa);
  const saida = montarSaida(ac, { geral: 1, beat: 1, efeitos: 1 });
  const kicks = [];
  const kit = criarKit(ac, saida.entradaBeat, def, kicks);
  const t0 = 0.05;
  for (let n = 0; ; n++) {
    const t = tempoDoPasso(def, t0, n);
    if (t >= segundos) break;
    agendarPasso(def, kit, n, t);
  }
  const buf = await ac.startRendering();
  return { canal: buf.getChannelData(0), taxa, kicks };
}
