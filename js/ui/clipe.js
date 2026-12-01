// ui/clipe.js — tocar o clipe da batalha, salvar dentro do jogo, baixar em vídeo e publicar por link.
import { html, useState, useEffect, useRef, Icone, avisar, irPara } from './base.js?v=a847cb72';
import { montarRoteiro, prepararDesenho, desenhar, codificar, decodificar, validar, LARGURA, ALTURA } from '../clipe.js?v=a847cb72';
import { bufferDoBeat, cortarBeat, destravarMusica } from '../musica.js?v=a847cb72';
import { destravarAudio } from '../audio.js?v=a847cb72';
import { audioDaFala } from '../robo-voz.js?v=a847cb72';
import { guarda, copiar } from '../plataforma.js?v=a847cb72';
import { LINK_DA_PAGINA } from '../config.js?v=a847cb72';

// ------------------------------------------------------------------ galeria (fica neste aparelho)

const MAX_CLIPES = 20;
export const clipesSalvos = () => (guarda.ler('clipes', []) || []).map(validar).filter(Boolean);
export function salvarClipe(reg) {
  const lista = clipesSalvos().filter((c) => c.q !== reg.q);
  lista.unshift(reg);
  guarda.gravar('clipes', lista.slice(0, MAX_CLIPES));
}
export function apagarClipe(q) {
  guarda.gravar('clipes', clipesSalvos().filter((c) => c.q !== q));
}
const jaSalvo = (reg) => clipesSalvos().some((c) => c.q === reg.q);

export async function linkDoClipe(reg) {
  const base = LINK_DA_PAGINA.endsWith('/') ? LINK_DA_PAGINA : LINK_DA_PAGINA + '/';
  return base + '#clipe=' + (await codificar(reg));
}

// ------------------------------------------------------------------ tocador

// MP4 de verdade (H.264 + AAC) quando o navegador grava; senão WebM. MP4 genérico fica por último (pode sair com um formato que celular não abre).
const TIPOS_DE_VIDEO = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
export const podeGravarVideo = () => typeof MediaRecorder === 'function' && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';

/**
 * Toca o clipe no canvas, com o beat. Com { gravar: true } também grava em vídeo e devolve o arquivo no fim.
 * -> { fim: Promise<{ video?: Blob, ext?: string }>, parar(), total }
 */
async function tocarClipe(canvas, reg, { gravar = false, aoTempo } = {}) {
  const roteiro = montarRoteiro(reg);
  const comVoz = roteiro.cenas.filter((c) => c.fala); // versos do Robô: a voz gravada dele entra no clipe
  const [R, beat, vozes] = await Promise.all([prepararDesenho(reg), bufferDoBeat(reg.b).catch(() => null), Promise.all(comVoz.map((c) => audioDaFala(c.fala).catch(() => null)))]);
  const c2d = canvas.getContext('2d');
  let fonte = null;
  let ganho = null;
  let rec = null;
  let pedacos = [];
  let quadro = 0;
  let parou = false;
  let relogio = () => performance.now();
  let paraVozes = () => {};
  if (beat) {
    const ac = beat.ctx;
    if (ac.state === 'suspended') await ac.resume().catch(() => {});
    fonte = ac.createBufferSource();
    fonte.buffer = beat.buf;
    fonte.loop = true;
    fonte.loopEnd = beat.laco;
    ganho = ac.createGain();
    ganho.gain.value = Math.min(1.6, 0.85 * beat.ganho);
    fonte.connect(ganho);
    ganho.connect(ac.destination);
    const t0 = ac.currentTime + 0.05;
    relogio = () => (ac.currentTime - t0) * 1000;
    const cheio = ganho.gain.value;
    // a voz do Robô: cada fala no seu verso, com o beat abaixando na hora
    const ganhoVoz = ac.createGain();
    ganhoVoz.gain.value = 1.3;
    ganhoVoz.connect(ac.destination);
    const fontesDeVoz = [];
    comVoz.forEach((c, i) => {
      const buf = vozes[i];
      if (!buf) return;
      const quando = t0 + c.t / 1000 + 0.06;
      const v = ac.createBufferSource();
      v.buffer = buf;
      v.connect(ganhoVoz);
      v.start(quando);
      fontesDeVoz.push(v);
      ganho.gain.setTargetAtTime(cheio * 0.42, quando - 0.05, 0.04);
      ganho.gain.setTargetAtTime(cheio, quando + buf.duration, 0.1);
    });
    paraVozes = () => fontesDeVoz.forEach((v) => { try { v.stop(); } catch { /* já parou */ } });
    // o beat some nos últimos instantes
    ganho.gain.setTargetAtTime(0.0001, t0 + roteiro.total / 1000 - 0.7, 0.2);
    if (gravar) {
      const saida = ac.createMediaStreamDestination();
      ganho.connect(saida);
      ganhoVoz.connect(saida);
      const fluxo = canvas.captureStream(30);
      for (const t of saida.stream.getAudioTracks()) fluxo.addTrack(t);
      const tipo = TIPOS_DE_VIDEO.find((x) => MediaRecorder.isTypeSupported(x)) || '';
      rec = new MediaRecorder(fluxo, tipo ? { mimeType: tipo, videoBitsPerSecond: 3000000, audioBitsPerSecond: 128000 } : undefined);
      rec.ondataavailable = (e) => e.data && e.data.size && pedacos.push(e.data);
      rec.start(500);
    }
    fonte.start(t0);
  } else if (gravar) {
    const fluxo = canvas.captureStream(30);
    const tipo = TIPOS_DE_VIDEO.find((x) => MediaRecorder.isTypeSupported(x)) || '';
    rec = new MediaRecorder(fluxo, tipo ? { mimeType: tipo, videoBitsPerSecond: 3000000 } : undefined);
    rec.ondataavailable = (e) => e.data && e.data.size && pedacos.push(e.data);
    rec.start(500);
    const t0 = performance.now();
    relogio = () => performance.now() - t0;
  } else {
    const t0 = performance.now();
    relogio = () => performance.now() - t0;
  }
  let acabar;
  const fim = new Promise((ok) => {
    acabar = ok;
  });
  const fechar = (completo) => {
    if (parou) return;
    parou = true;
    cancelAnimationFrame(quadro);
    try {
      paraVozes();
      if (fonte) fonte.stop();
      if (ganho) ganho.disconnect();
    } catch {
      /* já parado */
    }
    if (rec && rec.state !== 'inactive') {
      rec.onstop = () => {
        const tipo = rec.mimeType || 'video/webm';
        acabar(completo ? { video: new Blob(pedacos, { type: tipo }), ext: tipo.includes('mp4') ? 'mp4' : 'webm' } : {});
      };
      rec.stop();
    } else acabar({});
  };
  const passo = () => {
    if (parou) return;
    const t = Math.max(0, relogio());
    desenhar(c2d, reg, roteiro, R, Math.min(t, roteiro.total - 1));
    if (aoTempo) aoTempo(t, roteiro.total);
    if (t >= roteiro.total) return fechar(true);
    quadro = requestAnimationFrame(passo);
  };
  desenhar(c2d, reg, roteiro, R, 0);
  quadro = requestAnimationFrame(passo);
  return { fim, parar: () => fechar(false), total: roteiro.total };
}

/** O clipe em tela cheia, com os botões de salvar, baixar e publicar. */
export function ClipeTela({ reg, aoFechar }) {
  const tela = useRef(null);
  const tocando = useRef(null);
  const [fase, setFase] = useState('carregando'); // carregando | tocando | parado | gravando
  const [tempo, setTempo] = useState([0, 1]);
  const [salvo, setSalvo] = useState(() => jaSalvo(reg));
  const [video, setVideo] = useState(null); // { url, arquivo }
  const vivo = useRef(true);
  const tocar = async (gravar) => {
    if (tocando.current) tocando.current.parar();
    destravarAudio();
    destravarMusica();
    cortarBeat({ fade: 100 });
    setFase('carregando');
    let ultimo = 0;
    const t = await tocarClipe(tela.current, reg, {
      gravar,
      aoTempo: (a, total) => {
        if (a - ultimo > 250) {
          ultimo = a;
          setTempo([a, total]);
        }
      },
    });
    if (!vivo.current) return t.parar();
    tocando.current = t;
    setFase(gravar ? 'gravando' : 'tocando');
    const r = await t.fim;
    if (tocando.current === t) tocando.current = null;
    if (!vivo.current) return undefined;
    setFase('parado');
    if (r.video && r.video.size) {
      const nome = `batalha-de-rima-${reg.A[0]}-x-${reg.B[0]}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60) + '.' + r.ext;
      const arquivo = new File([r.video], nome, { type: r.video.type });
      setVideo({ url: URL.createObjectURL(r.video), arquivo, nome });
    } else if (gravar) avisar('A gravação parou antes do fim. Deixa o clipe tocar até acabar, sem sair da tela.', 6000);
    return undefined;
  };
  useEffect(() => {
    vivo.current = true;
    tocar(false);
    return () => {
      vivo.current = false;
      if (tocando.current) tocando.current.parar();
    };
  }, [reg.q]);
  useEffect(() => () => video && URL.revokeObjectURL(video.url), [video]);
  const salvar = () => {
    salvarClipe(reg);
    setSalvo(true);
    avisar('Clipe salvo. Ele fica em Clipes, no menu.', 4500);
  };
  const publicar = async () => {
    const link = await linkDoClipe(reg);
    const copiou = await copiar(link);
    let mandou = false;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${reg.A[0]} x ${reg.B[0]} · Batalha de Rima`, text: 'Olha essa batalha:', url: link });
        mandou = true;
      }
    } catch {
      /* fechou o compartilhar: o link já está copiado */
    }
    if (!mandou) avisar(copiou ? 'Link do clipe copiado. Quem abrir assiste dentro do jogo.' : 'Não deu pra copiar o link sozinho.', 6000);
  };
  const compartilharVideo = async () => {
    try {
      await navigator.share({ files: [video.arquivo], title: 'Batalha de Rima' });
    } catch {
      /* fechou o compartilhar */
    }
  };
  const podeMandarArquivo = !!(video && navigator.canShare && navigator.canShare({ files: [video.arquivo] }));
  const seg = (ms) => Math.max(0, Math.round(ms / 1000));
  return html`<div class="clipe-tela" role="dialog" aria-label="Clipe da batalha">
    <canvas ref=${tela} width=${LARGURA} height=${ALTURA} onClick=${() => fase !== 'gravando' && (tocando.current ? tocando.current.parar() : tocar(false))}></canvas>
    <div class="clipe-botoes">
      ${fase === 'gravando'
        ? html`<p class="dica-acao">Gravando o vídeo: ${seg(tempo[0])} de ${seg(tempo[1])} s. Fica nessa tela até acabar.</p>
            <button type="button" class="btn fantasma pequeno" onClick=${() => tocando.current && tocando.current.parar()}>Cancelar</button>`
        : html`<div class="linha-botoes" style="justify-content:center">
              <button type="button" class="btn pequeno" onClick=${() => tocar(false)}><${Icone} n="tocar" /> ${fase === 'tocando' ? 'Do começo' : 'Ver de novo'}</button>
              ${!salvo && html`<button type="button" class="btn pequeno ciano" onClick=${salvar}><${Icone} n="certo" /> Salvar no jogo</button>`}
              <button type="button" class="btn pequeno rosa" onClick=${publicar}><${Icone} n="megafone" /> Publicar (link)</button>
              ${podeGravarVideo() && !video && html`<button type="button" class="btn pequeno fantasma" onClick=${() => tocar(true)}>Baixar em vídeo</button>`}
              ${video && html`<a class="btn pequeno fantasma" href=${video.url} download=${video.nome}>Baixar o vídeo</a>`}
              ${podeMandarArquivo && html`<button type="button" class="btn pequeno fantasma" onClick=${compartilharVideo}>Mandar o vídeo</button>`}
              <button type="button" class="btn pequeno fantasma" onClick=${aoFechar}>Fechar</button>
            </div>
            ${String(reg.b).startsWith('yt:') && html`<small class="muted">Beat por link do YouTube não dá pra pôr no clipe: entrou o boom bap do jogo.</small>`}`}
    </div>
  </div>`;
}

/** Menu > Clipes: os que você salvou neste aparelho. */
export function ClipesTela() {
  const [lista, setLista] = useState(clipesSalvos);
  const [aberto, setAberto] = useState(null);
  const data = (q) => {
    try {
      return new Date(q).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };
  return html`<div class="pagina">
    <div><span class="rotulo">Clipes</span><h1 class="titulo">Suas batalhas em clipe</h1></div>
    ${lista.length === 0 && html`<section class="placa"><p class="muted">Ainda não tem clipe salvo. No fim de cada batalha aparece o botão <b>Ver o clipe</b>: de lá dá pra salvar aqui, baixar em vídeo e publicar o link.</p></section>`}
    ${lista.map((c) => html`<section class="placa clipe-cartao" key=${c.q}>
      <h2><span class="a">${c.A[0]}</span> <small>x</small> <span class="b">${c.B[0]}</span></h2>
      <p class="muted" style="font-size:14px">${data(c.q)} · levou ${c[c.w][0]}${c.r.length > 1 ? ` por ${Math.max(c.s[0], c.s[1])} a ${Math.min(c.s[0], c.s[1])}` : ''}${c.bv ? ' · bate-volta' : ''}</p>
      <div class="linha-botoes">
        <button type="button" class="btn pequeno" onClick=${() => setAberto(c)}><${Icone} n="tocar" /> Assistir</button>
        <button type="button" class="btn pequeno fantasma" onClick=${() => { apagarClipe(c.q); setLista(clipesSalvos()); }}>Apagar</button>
      </div>
    </section>`)}
    ${aberto && html`<${ClipeTela} reg=${aberto} aoFechar=${() => setAberto(null)} />`}
  </div>`;
}

/** Abriram um link de clipe: assiste aqui dentro do jogo. */
export function ClipeDoLink({ dados }) {
  const [reg, setReg] = useState(undefined);
  useEffect(() => {
    let vivo = true;
    decodificar(dados).then((r) => vivo && setReg(r));
    return () => {
      vivo = false;
    };
  }, [dados]);
  if (reg === undefined) return html`<div class="pagina"><p class="dica-acao">Abrindo o clipe…</p></div>`;
  if (!reg) return html`<div class="pagina"><section class="placa"><h2>Esse link de clipe não abriu</h2><p class="muted">Ele pode ter sido cortado na hora de copiar. Pede o link de novo.</p><button type="button" class="btn" onClick=${() => irPara('')}>Ir pro jogo</button></section></div>`;
  return html`<div class="pagina"><${ClipeTela} reg=${reg} aoFechar=${() => irPara('')} /></div>`;
}
