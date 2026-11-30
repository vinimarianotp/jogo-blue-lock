// musica.js — o beat que toca: os do jogo (sintetizados) ou uma música que a
// pessoa escolhe do próprio aparelho. A música escolhida toca só neste aparelho
// (a página não consegue tocar link do YouTube/Spotify nem mandar áudio pros outros).
import { tocarBeat, pararBeat, beatTocando, volumes, destravarAudio, BEATS } from './audio.js?v=21b3c698';
import { BEATS_GRAVADOS } from './beats-gravados.js?v=21b3c698';
import { medirBpmDoAudio } from './bpm.js?v=21b3c698';

let ctx = null;
let faixa = null; // AudioBuffer da música escolhida
let nome = '';
let fonte = null;
let ganho = null;

let bpmDaFaixa = 0;

export const nomeDaMusica = () => (faixa ? nome : '');
/** BPM medido do beat que a pessoa colocou (0 se não deu pra medir). */
export const bpmDaMinhaMusica = () => (faixa ? bpmDaFaixa : 0);

/** Mede o BPM de um beat já decodificado (ver bpm.js). 0 se não der pra medir. */
export function medirBpm(buf) {
  const canais = [buf.getChannelData(0)];
  if (buf.numberOfChannels > 1) canais.push(buf.getChannelData(1));
  return medirBpmDoAudio(canais, buf.sampleRate);
}

export async function carregarMusica(arquivo) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error('sem áudio');
  ctx = ctx || new Ctx();
  const dados = await arquivo.arrayBuffer();
  faixa = await ctx.decodeAudioData(dados);
  bpmDaFaixa = medirBpm(faixa);
  nome = String(arquivo.name || 'minha música').replace(/\.[a-z0-9]+$/i, '').slice(0, 40);
  return nome;
}

export function tirarMusica() {
  cortarBeat({ fade: 0 });
  bpmDaFaixa = 0;
  faixa = null;
  nome = '';
}

function pararFaixa() {
  if (!fonte) return;
  try {
    fonte.stop();
  } catch {
    /* já parou */
  }
  fonte = null;
}

// ------------------------------------------------- beats gravados (instrumentais de verdade)
// Cada estilo tem um instrumental em site/audio/beats/, cortado num laço de compassos inteiros.
// Se o arquivo não carregar, o jogo cai no beat sintetizado.

const buffers = new Map(); // id -> AudioBuffer | Promise
let gravadoNoAr = '';
let fonteGravada = null;
let ganhoGravado = null;
let pedido = 0;

function contexto() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  ctx = ctx || new Ctx();
  return ctx;
}

/** Volume do beat: o controle vai até 200% (pra quem acha baixo, ou quando o aparelho abaixa o som ao abrir o microfone). */
let abafado = 1; // o beat abaixa enquanto o Robô fala, pra dar pra ouvir a voz dele
const volumeDoBeat = () => {
  const v = volumes();
  return Math.max(0, Math.min(2, (v.geral ?? 1) * (v.beat ?? 1))) * abafado;
};

/** Abaixa o beat (fator < 1) ou devolve o volume normal (1). */
export function abafarBeat(fator = 1) {
  abafado = Math.max(0.1, Math.min(1, fator));
  acertarVolume();
}

// Música baixa de fábrica (muito MP3 baixado vem assim) sobe até um nível de beat de verdade.
const niveis = new WeakMap();
function reforco(buf) {
  if (!buf) return 1;
  if (niveis.has(buf)) return niveis.get(buf);
  let soma = 0;
  let n = 0;
  for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) {
    const d = buf.getChannelData(c);
    const passo = Math.max(1, Math.floor(d.length / 200000));
    for (let i = 0; i < d.length; i += passo) {
      soma += d[i] * d[i];
      n += 1;
    }
  }
  const rms = n ? Math.sqrt(soma / n) : 0;
  const g = rms > 0.0005 ? Math.max(1, Math.min(4, 0.2 / rms)) : 1;
  niveis.set(buf, g);
  return g;
}

// Tudo que é beat passa por um limitador: dá pra subir o volume sem estourar a caixa.
let teto = null;
function saida() {
  if (teto && teto.context === ctx) return teto;
  teto = ctx.createDynamicsCompressor();
  teto.threshold.value = -6;
  teto.knee.value = 4;
  teto.ratio.value = 20;
  teto.attack.value = 0.003;
  teto.release.value = 0.12;
  teto.connect(ctx.destination);
  return teto;
}

/** Chame num toque da pessoa: libera o som dos beats gravados. */
export function destravarMusica() {
  const c = contexto();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

/** Baixa e decodifica o beat antes da hora, pra ele entrar sem atraso. */
export function prepararBeat(id) {
  if (!BEATS_GRAVADOS[id]) return null;
  if (buffers.has(id)) return buffers.get(id);
  const c = contexto();
  if (!c) return null;
  const p = fetch(new URL('../audio/beats/' + id + '.mp3', import.meta.url))
    .then((r) => {
      if (!r.ok) throw new Error('beat');
      return r.arrayBuffer();
    })
    .then((dados) => c.decodeAudioData(dados))
    .then((buf) => {
      buffers.set(id, buf);
      return buf;
    })
    .catch(() => {
      buffers.delete(id);
      return null;
    });
  buffers.set(id, p);
  return p;
}

/** Beats que só existem gravados (não têm versão sintetizada). */
const SO_GRAVADOS = [{ id: 'detroit', nome: 'Detroit', estilo: 'detroit' }];

/** A lista que as telas mostram: os estilos do jogo, com o BPM medido no instrumental. */
export const LISTA_DE_BEATS = [...BEATS, ...SO_GRAVADOS]
  .filter((b) => BEATS.some((x) => x.id === b.id) || BEATS_GRAVADOS[b.id])
  .map((b) => ({ ...b, bpm: Math.round(BEATS_GRAVADOS[b.id] ? BEATS_GRAVADOS[b.id].bpm : b.bpm) }));

/** BPM de verdade do beat (medido no instrumental gravado), pro medidor de encaixe. */
export const bpmDoBeat = (id) => (faixa ? bpmDaFaixa : BEATS_GRAVADOS[id] ? BEATS_GRAVADOS[id].bpm : (BEATS.find((b) => b.id === id) || {}).bpm || 0);

function pararGravado(fade = 250) {
  pedido += 1;
  gravadoNoAr = '';
  const f = fonteGravada;
  const g = ganhoGravado;
  fonteGravada = null;
  ganhoGravado = null;
  if (!f || !ctx) return;
  try {
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + Math.max(0.02, fade / 1000));
    f.stop(t + Math.max(0.03, fade / 1000) + 0.02);
  } catch {
    /* já parou */
  }
}

function tocarGravado(id) {
  if (gravadoNoAr === id) return;
  pararGravado(0);
  pararBeat({ fade: 0 });
  gravadoNoAr = id;
  const meu = pedido;
  Promise.resolve(prepararBeat(id)).then((buf) => {
    if (pedido !== meu || gravadoNoAr !== id) return; // já mandaram parar ou trocar
    if (!buf || !ctx) {
      gravadoNoAr = '';
      tocarBeat(BEATS.some((b) => b.id === id) ? id : 'trap'); // sem o arquivo: beat sintetizado
      return;
    }
    destravarMusica();
    ganhoGravado = ctx.createGain();
    ganhoGravado.reforco = reforco(buf);
    ganhoGravado.gain.value = volumeDoBeat() * ganhoGravado.reforco;
    fonteGravada = ctx.createBufferSource();
    fonteGravada.buffer = buf;
    fonteGravada.loop = true;
    fonteGravada.loopStart = 0;
    fonteGravada.loopEnd = Math.min(buf.duration, BEATS_GRAVADOS[id].laco);
    fonteGravada.connect(ganhoGravado).connect(saida());
    fonteGravada.start();
  });
}

/**
 * Pro clipe: o áudio do beat, pronto pra tocar e gravar. É a sua música, se tiver uma carregada neste aparelho;
 * senão o instrumental do jogo (beat por link do YouTube não dá pra gravar: entra o boom bap no lugar).
 * -> { ctx, buf, laco (s), ganho, meu } | null
 */
export async function bufferDoBeat(id) {
  const c = contexto();
  if (!c) return null;
  if (faixa) return { ctx: c, buf: faixa, laco: faixa.duration, ganho: reforco(faixa), meu: true };
  const gid = BEATS_GRAVADOS[id] ? id : 'boombap';
  const buf = await prepararBeat(gid);
  return buf ? { ctx: c, buf, laco: Math.min(buf.duration, BEATS_GRAVADOS[gid].laco), ganho: reforco(buf), meu: false } : null;
}

/** Quando a pessoa mexe no volume, o beat que está tocando acompanha. */
export function acertarVolume() {
  // sobe e desce macio (sem estalo)
  const macio = (g) => {
    const alvo = volumeDoBeat() * (g.reforco || 1);
    try {
      g.gain.setTargetAtTime(alvo, ctx.currentTime, 0.08);
    } catch {
      g.gain.value = alvo;
    }
  };
  if (ganhoGravado) macio(ganhoGravado);
  if (ganho) macio(ganho);
  try {
    if (yt && ytTocando) yt.setVolume(Math.round(Math.min(1, volumeDoBeat()) * 100));
  } catch {
    /* player ainda carregando */
  }
}

// ------------------------------------------------------------ beat do YouTube (só no site)
// O id do beat vira "yt:<id do vídeo>". Cada pessoa toca o vídeo no próprio aparelho.

let yt = null; // player
let ytPronto = null; // promessa da API
let ytVideo = '';
let ytTocando = false;

export const podeYouTube = () => !!(window.claude && window.claude.web);
export const ehLink = (id) => String(id || '').startsWith('yt:');
export const linkDoBeat = (id) => 'https://www.youtube.com/watch?v=' + String(id).slice(3);

/** Tira o id do vídeo de um link do YouTube (ou devolve '' se não for um). */
export function idDoYouTube(link) {
  const m = String(link || '').match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{11}$/.test(String(link || '').trim()) ? String(link).trim() : '';
}

function carregarYouTube() {
  if (ytPronto) return ytPronto;
  ytPronto = new Promise((ok, falha) => {
    const antes = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (antes) antes();
      ok(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => falha(new Error('youtube'));
    document.head.appendChild(s);
    setTimeout(() => falha(new Error('youtube demorou')), 12000);
  }).catch((e) => {
    ytPronto = null;
    throw e;
  });
  return ytPronto;
}

async function tocarYouTube(video) {
  let caixa = document.getElementById('beat-youtube');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.id = 'beat-youtube';
    caixa.className = 'beat-youtube';
    caixa.innerHTML = '<span>Beat do YouTube · se não tocar, aperte o play</span><div id="beat-youtube-player"></div>';
    document.body.appendChild(caixa);
  }
  caixa.hidden = false;
  ytTocando = true;
  const volume = Math.round(Math.min(1, volumeDoBeat()) * 100);
  try {
    const YT = await carregarYouTube();
    if (!ytTocando) return;
    if (!yt) {
      yt = await new Promise((ok) => {
        const p = new YT.Player('beat-youtube-player', { width: 200, height: 113, videoId: video, playerVars: { playsinline: 1, rel: 0, loop: 1, playlist: video }, events: { onReady: () => ok(p) } });
      });
      ytVideo = video;
    } else if (ytVideo !== video) {
      ytVideo = video;
      yt.loadVideoById(video);
    }
    yt.setVolume(volume);
    yt.seekTo(0, true);
    yt.playVideo();
  } catch {
    /* sem YouTube: fica sem beat */
  }
}

function pararYouTube() {
  ytTocando = false;
  const caixa = document.getElementById('beat-youtube');
  if (caixa) caixa.hidden = true;
  try {
    if (yt) yt.pauseVideo();
  } catch {
    /* player ainda carregando */
  }
}

/** Solta o beat: a música do aparelho, se tiver uma escolhida; senão o beat do jogo. */
export function soltarBeat(id) {
  if (!faixa && String(id).startsWith('yt:')) {
    // No site o vídeo toca dentro do jogo. Dentro do Claude a página não pode tocar vídeo de fora:
    // ali o jogo usa o beat padrão.
    if (!podeYouTube()) {
      tocarGravado('boombap');
      return true;
    }
    pararGravado(0);
    pararBeat({ fade: 0 });
    tocarYouTube(String(id).slice(3));
    return true;
  }
  if (!faixa && BEATS_GRAVADOS[id]) {
    tocarGravado(id);
    return true;
  }
  if (!faixa) return tocarBeat(id);
  pararGravado(0);
  destravarAudio();
  pararBeat({ fade: 0 });
  if (fonte) return true;
  try {
    ctx.resume();
    ganho = ctx.createGain();
    ganho.reforco = reforco(faixa);
    ganho.gain.value = volumeDoBeat() * ganho.reforco;
    fonte = ctx.createBufferSource();
    fonte.buffer = faixa;
    fonte.loop = true;
    fonte.connect(ganho).connect(saida());
    fonte.start();
  } catch {
    fonte = null;
    return tocarBeat(id);
  }
  return true;
}

export function cortarBeat(opcoes) {
  pararFaixa();
  pararGravado(opcoes && opcoes.fade != null ? opcoes.fade : 400);
  if (ytTocando) pararYouTube();
  return pararBeat(opcoes);
}

/** id do beat no ar (pra música do aparelho devolve o id pedido, pra ninguém tentar tocar de novo). */
export const beatNoAr = (id) => (fonte || ytTocando ? id : gravadoNoAr || beatTocando());
