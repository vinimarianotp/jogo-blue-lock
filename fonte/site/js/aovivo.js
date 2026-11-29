// aovivo.js — a voz do MC ao vivo pra sala inteira (malha WebRTC, só áudio).
//
// Cada aba abre uma ligação direta (RTCPeerConnection) com cada outra aba da
// sala: até umas 10 pessoas isso aguenta. O som nunca passa por servidor; só a
// combinação entre as abas (quem liga pra quem, por qual caminho) viaja pelo
// `canal` que a sala entrega, num tópico só: 'rtc'.
//
// Módulo puro, sem imports. Onde não existe RTCPeerConnection, criarVozAoVivo
// devolve um objeto mudo (tudo responde false/null/0) e nada lança erro.
//
// COMO AS ABAS SE ACHAM (recados no tópico 'rtc', sempre com `para`)
//   { para, de, t, a, b, ... }   a = id desta ligação do meu lado, b = o id do outro lado que eu conheço
//   t:'oi'    cheguei / estou pronto (também é a resposta a um 'oi' de quem faz a oferta); n = quantas vezes já tentei
//   t:'sdp'   d: { type, sdp }   oferta ou resposta
//   t:'ice'   c: [candidatos]    caminhos de rede, em lotes
//   t:'gelo'  quem responde pede pra quem oferta refazer os caminhos (ICE restart)
//   t:'tchau' saí
// Papéis fixos pra ninguém ligar ao mesmo tempo: a aba de id MENOR faz a oferta,
// e só depois de ouvir o 'oi' da outra (prova de que ela já me escuta). Mesmo
// assim o tratamento de oferta e resposta segue a "negociação perfeita": se as
// duas ofertarem juntas, a de id maior cede.
// Cada ligação tem um id novo a cada recomeço; recado com id velho é ignorado,
// e um 'oi' com id desconhecido quer dizer que a outra aba renasceu: derrubo a
// ligação antiga e começo outra.
//
// API: vozDisponivel, criarVozAoVivo   (+ _afinarSdp, para teste)

const TOPICO = 'rtc';
const ICE_PADRAO = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
const LOTE_ICE_MS = 120; // junta os candidatos que saem quase juntos num recado só
const VIGIA_MS = 12000; // sem conectar nesse prazo: marca 'falhou' e recomeça do zero
const VIGIA_MAX_MS = 60000;
const FOLGA_DE_QUEM_RESPONDE_MS = 4000; // pros dois lados não recomeçarem juntos
const QUEDA_MS = 5000; // caiu e não voltou sozinho nesse tempo: refaz os caminhos
const ENTRE_GELOS_MS = 3000;
// O que cada navegador aceita como "toque" pra liberar som muda (no celular é o fim do toque, não o começo):
// escuto todos e tento de novo em cada um enquanto houver som barrado.
const GESTOS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const agoraMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

function classeRTC() {
  try {
    // só o nome sem prefixo: quem ainda depende de webkitRTCPeerConnection não tem o resto do que uso
    return typeof RTCPeerConnection === 'function' ? RTCPeerConnection : null;
  } catch {
    return null;
  }
}

function temMicrofone() {
  try {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';
  } catch {
    return false;
  }
}

/** Dá pra falar e ouvir ao vivo neste navegador? (WebRTC + microfone) */
export function vozDisponivel() {
  return !!classeRTC() && temMicrofone() && typeof document !== 'undefined';
}

function novoId() {
  let s = '';
  for (let i = 0; i < 8; i++) s += 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)];
  return s;
}

/**
 * Pede Opus mono com DTX a quem vai receber esta descrição (os parâmetros do fmtp são o que EU quero
 * receber): mono porque é voz, DTX porque quase todo mundo passa a batalha calado.
 * Mexe só na linha a=fmtp do Opus; qualquer surpresa, devolve o texto como veio.
 */
export function _afinarSdp(sdp) {
  try {
    const m = /^a=rtpmap:(\d+) opus\/48000/im.exec(sdp);
    if (!m) return sdp;
    const quero = ['stereo=0', 'sprop-stereo=0', 'usedtx=1'];
    const linha = new RegExp('^a=fmtp:' + m[1] + ' ([^\\r\\n]*)', 'm');
    if (linha.test(sdp)) {
      return sdp.replace(linha, (_, params) => {
        const p = params.split(';').map((x) => x.trim()).filter((x) => x && !/^(stereo|sprop-stereo|usedtx)=/.test(x));
        return 'a=fmtp:' + m[1] + ' ' + [...p, ...quero].join(';');
      });
    }
    return sdp.replace(new RegExp('^(a=rtpmap:' + m[1] + ' opus\\/48000[^\\r\\n]*)', 'im'), '$1\r\na=fmtp:' + m[1] + ' ' + quero.join(';'));
  } catch {
    return sdp;
  }
}

/** Na ligação só entra Opus: é o que todo navegador fala e deixa a oferta pequena pro canal. */
function soOpus(tr) {
  try {
    if (typeof tr.setCodecPreferences !== 'function' || typeof RTCRtpReceiver === 'undefined' || !RTCRtpReceiver.getCapabilities) return;
    const opus = RTCRtpReceiver.getCapabilities('audio').codecs.filter((c) => /\/opus$/i.test(c.mimeType));
    if (opus.length) tr.setCodecPreferences(opus);
  } catch {
    /* navegador sem essa escolha: vai com o padrão dele, que também é Opus */
  }
}

const nivelDeRms = (rms) => (rms > 0 ? clamp((20 * Math.log10(rms) + 60) / 60, 0, 1) : 0);

function vozMuda() {
  return {
    ligarMic: async () => false,
    micLigado: () => false,
    desligarMic() {},
    transmitir: () => false,
    definirPares: () => false,
    ouvirSo: () => false,
    estado: () => ({ mic: 'sem', transmitindo: false, pares: {}, travado: false }),
    fluxoDoMic: () => null,
    nivelDe: () => 0,
    destravar: () => false,
    sair: () => false,
  };
}

/**
 * canal: { emitir(topico, dados), escutar(topico, cb({ peer, data, isMe })) -> cancelar }
 * meuPeer: id desta aba. ice: RTCIceServer[] (padrão: dois STUN públicos; [] = só rede local).
 * aoMudar(): chamado (sem argumentos, fora da pilha de quem mexeu) quando estado() muda.
 */
export function criarVozAoVivo({ canal, meuPeer, ice, aoMudar } = {}) {
  const RTC = classeRTC();
  if (!RTC || typeof document === 'undefined') return vozMuda();

  const eu = String(meuPeer == null ? '' : meuPeer);
  const servidores = Array.isArray(ice) ? ice : ICE_PADRAO;
  const ligacoes = new Map(); // peer -> ligação
  let saiu = false;
  let mic = 'sem';
  let quer = false; // transmitir(true) pedido (vale assim que o microfone existir)
  let faixa = null; // a faixa que vai pra rede: abre e fecha com transmitir()
  let fluxoRede = null; // o que o getUserMedia devolveu (dono de `faixa`)
  let fluxoLocal = null; // cópia sempre aberta, só pra medir aqui dentro (ritmo, VU)
  let pedindo = null;
  let filtro = null; // Set dos peers que posso ouvir, ou null = todos
  let travado = false; // o navegador barrou o som sem toque
  let ctx = null; // AudioContext dos medidores de nível (só nasce se alguém pedir nível)
  let querCtx = false;
  let ultimoAcordar = 0;
  let meuNivel = null;
  let foto = '';
  let avisoMarcado = false;

  // ------------------------------------------------------------ estado

  function estado() {
    const pares = {};
    for (const [peer, l] of ligacoes) pares[peer] = l.estado;
    return { mic, transmitindo: !!(faixa && faixa.readyState === 'live' && faixa.enabled), pares, travado };
  }

  function avisar() {
    if (typeof aoMudar !== 'function' || avisoMarcado) return;
    avisoMarcado = true;
    Promise.resolve().then(() => {
      avisoMarcado = false;
      const f = JSON.stringify(estado());
      if (f === foto) return;
      foto = f;
      try {
        aoMudar();
      } catch (e) {
        console.error(e);
      }
    });
  }

  // Nunca escrevo SDP nem candidato no console: só o nome do erro.
  const aviso = (onde, e) => console.warn('voz ao vivo: ' + onde, (e && e.name) || 'erro');

  // ------------------------------------------------------------- canal

  function emitir(l, t, extra) {
    if (saiu || !canal || typeof canal.emitir !== 'function') return;
    try {
      const r = canal.emitir(TOPICO, { para: l.peer, de: eu, t, a: l.id, b: l.idRemoto, ...(t === 'oi' ? { n: l.tentativas } : null), ...extra });
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch {
      /* canal fora do ar: a vigia tenta de novo */
    }
  }

  function aoReceber(msg) {
    try {
      if (saiu || !msg || msg.isMe) return;
      const d = msg.data;
      if (!d || typeof d !== 'object' || d.para !== eu) return;
      const de = typeof msg.peer === 'string' && msg.peer ? msg.peer : d.de;
      if (typeof de !== 'string' || de === eu) return;
      const l = ligacoes.get(de);
      if (!l) return; // quem não está em definirPares não combina nada comigo
      // um recado de cada vez por ligação: oferta, resposta e candidatos não se atropelam
      l.fila = l.fila.then(() => tratar(l, d)).catch((e) => aviso('recado', e));
    } catch {
      /* recado torto */
    }
  }

  async function tratar(l, d) {
    if (saiu || l.morta || typeof d.a !== 'string' || !d.a) return;
    if (d.t === 'tchau') {
      if (d.a === l.idRemoto) {
        derrubar(l);
        l.idRemoto = null;
        rearmarVigia(l);
        avisar();
      }
      return;
    }
    if (d.t === 'oi') {
      if (d.a !== l.idRemoto) {
        // a outra aba chegou agora, renasceu ou está tentando de novo: o que eu tinha com ela não vale mais
        const insistindo = l.idRemoto !== null && l.estado !== 'conectado' && Date.now() - l.desde > VIGIA_MS / 2;
        derrubar(l);
        l.idRemoto = d.a;
        l.desde = Date.now();
        const n = Number(d.n) > 0 ? Math.min(20, Math.floor(Number(d.n))) : 0;
        if (n) {
          // ela desistiu de uma tentativa e começou outra: a espera cresce junto, e se eu também
          // estava há tempos tentando, pra mim também falhou (até fechar de verdade)
          l.tentativas = Math.max(l.tentativas, n);
          if (insistindo) l.estado = 'falhou';
        } else {
          l.tentativas = 0;
          l.estado = 'conectando';
        }
        rearmarVigia(l);
        if (l.ofertante) abrir(l);
        else emitir(l, 'oi');
        avisar();
      } else if (l.ofertante) {
        if (!l.pc) abrir(l);
      } else if (d.b !== l.id) {
        emitir(l, 'oi'); // quem oferta ainda não sabe o meu id
      }
      return;
    }
    if (d.b !== l.id) return; // recado pra uma ligação minha que já não existe
    if (d.a !== l.idRemoto) {
      // perdi o 'oi' dela, mas ela já fala com a minha ligação atual: adoto
      derrubar(l);
      l.idRemoto = d.a;
      l.desde = Date.now();
    }
    if (d.t === 'sdp') await receberSdp(l, d.d);
    else if (d.t === 'ice') await receberIce(l, d.c);
    else if (d.t === 'gelo' && l.ofertante) refazerCaminhos(l);
  }

  // ---------------------------------------------------------- ligações

  function novaLigacao(peer) {
    return {
      peer,
      id: novoId(),
      idRemoto: null,
      ofertante: eu < peer,
      estado: 'conectando',
      pc: null,
      tr: null,
      fila: Promise.resolve(),
      ofertando: false,
      ignorarOferta: false,
      respostaPendente: false,
      entrada: [], // candidatos que chegaram antes da descrição remota
      saida: [],
      lote: 0,
      vigia: 0,
      queda: 0,
      tentativas: 0,
      desde: Date.now(), // quando comecei a combinar com a ligação atual do outro lado
      ultimoGelo: 0,
      audio: null,
      fluxo: null,
      medidor: null,
      nivel: 0,
      nivelEm: 0,
      morta: false,
    };
  }

  function abrir(l) {
    let pc;
    try {
      pc = new RTC({ iceServers: servidores, bundlePolicy: 'max-bundle' });
    } catch (e) {
      aviso('ligação', e);
      l.estado = 'falhou';
      avisar();
      return null;
    }
    l.pc = pc;
    l.ofertando = false;
    l.ignorarOferta = false;
    l.respostaPendente = false;
    pc.onicecandidate = (e) => {
      if (l.pc !== pc || !e.candidate || !e.candidate.candidate) return;
      const c = e.candidate;
      l.saida.push({ candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex, usernameFragment: c.usernameFragment });
      if (!l.lote) l.lote = setTimeout(() => despacharIce(l), LOTE_ICE_MS);
    };
    pc.ontrack = (e) => {
      if (l.pc === pc && e.track && e.track.kind === 'audio') tocarRemoto(l, e.track);
    };
    const mudou = () => {
      if (l.pc === pc) aoMudarLigacao(l);
    };
    pc.onconnectionstatechange = mudou;
    pc.oniceconnectionstatechange = mudou;
    pc.onnegotiationneeded = () => {
      if (l.pc === pc) ofertar(l, pc);
    };
    // Quem oferta já nasce com o único transceptor de áudio, nos dois sentidos, com ou sem microfone:
    // quando o microfone chegar é só trocar a faixa (replaceTrack), sem combinar nada de novo.
    if (l.ofertante) {
      try {
        l.tr = pc.addTransceiver(faixaViva() || 'audio', { direction: 'sendrecv' });
        soOpus(l.tr);
      } catch (e) {
        aviso('transceptor', e);
      }
    }
    return pc;
  }

  /** Fecha a ligação de rede, mas mantém o par na lista (pronto pra recomeçar). */
  function derrubar(l) {
    const pc = l.pc;
    l.pc = null;
    l.tr = null;
    clearTimeout(l.lote);
    clearTimeout(l.queda);
    l.lote = 0;
    l.queda = 0;
    l.saida = [];
    l.entrada = [];
    soltarMedidor(l);
    if (l.audio) {
      try {
        l.audio.pause();
        l.audio.srcObject = null;
        l.audio.remove();
      } catch {
        /* já fora */
      }
      l.audio = null;
    }
    l.fluxo = null;
    if (pc) {
      pc.onicecandidate = pc.ontrack = pc.onnegotiationneeded = pc.onconnectionstatechange = pc.oniceconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        /* já fechada */
      }
    }
    if (l.estado === 'conectado') l.estado = 'conectando';
    conferirTrava();
  }

  function matar(l) {
    l.morta = true;
    clearTimeout(l.vigia);
    l.vigia = 0;
    derrubar(l);
  }

  function despacharIce(l) {
    l.lote = 0;
    if (!l.saida.length || !l.pc) return;
    const c = l.saida;
    l.saida = [];
    emitir(l, 'ice', { c });
  }

  function mandarSdp(l, pc) {
    const d = pc.localDescription;
    if (d && d.sdp) emitir(l, 'sdp', { d: { type: d.type, sdp: _afinarSdp(d.sdp) } });
  }

  async function descreverLocal(pc) {
    try {
      await pc.setLocalDescription(); // o navegador escolhe: oferta ou resposta
    } catch (e) {
      if (!(e instanceof TypeError)) throw e;
      // navegador antigo, que exige a descrição na mão
      const d = pc.signalingState === 'have-remote-offer' ? await pc.createAnswer() : await pc.createOffer();
      await pc.setLocalDescription(d);
    }
  }

  async function ofertar(l, pc) {
    // Papel fixo: a primeira oferta é sempre de quem tem o id menor. Depois de combinada,
    // qualquer lado pode pedir de novo (e a colisão se resolve em receberSdp).
    if (!l.ofertante && !pc.remoteDescription) return;
    try {
      l.ofertando = true;
      await descreverLocal(pc);
      if (l.pc === pc && pc.signalingState === 'have-local-offer') mandarSdp(l, pc);
    } catch (e) {
      aviso('oferta', e);
    } finally {
      l.ofertando = false;
    }
  }

  async function receberSdp(l, d) {
    if (!d || (d.type !== 'offer' && d.type !== 'answer') || typeof d.sdp !== 'string') return;
    let pc = l.pc;
    if (!pc) {
      if (d.type !== 'offer') return;
      pc = abrir(l);
      if (!pc) return;
    }
    // --- negociação perfeita: quem oferta por papel (id menor) não cede; o outro desfaz a própria oferta
    const pronta = !l.ofertando && (pc.signalingState === 'stable' || l.respostaPendente);
    const colisao = d.type === 'offer' && !pronta;
    l.ignorarOferta = l.ofertante && colisao;
    if (l.ignorarOferta) return;
    if (d.type === 'answer' && pc.signalingState !== 'have-local-offer') return; // resposta de uma oferta que já caiu
    l.respostaPendente = d.type === 'answer';
    try {
      try {
        await pc.setRemoteDescription(d); // em colisão, desfaz a minha oferta sozinho (rollback implícito)
      } catch (e) {
        if (d.type !== 'offer' || pc.signalingState !== 'have-local-offer') throw e;
        await pc.setLocalDescription({ type: 'rollback' }); // navegador antigo: desfaz na mão
        await pc.setRemoteDescription(d);
      }
    } finally {
      l.respostaPendente = false;
    }
    if (l.pc !== pc) return;
    // agora sim os candidatos que chegaram cedo podem entrar
    const cedo = l.entrada;
    l.entrada = [];
    for (const c of cedo) await somarIce(l, pc, c);
    if (d.type !== 'offer') return;
    await prepararResposta(l, pc);
    await descreverLocal(pc);
    if (l.pc === pc) mandarSdp(l, pc);
  }

  /** Quem responde usa o transceptor que a oferta criou: nos dois sentidos, só Opus, com a minha faixa se houver. */
  async function prepararResposta(l, pc) {
    const todos = pc.getTransceivers().filter((t) => t.receiver && t.receiver.track && t.receiver.track.kind === 'audio' && t.currentDirection !== 'stopped');
    const tr = todos.find((t) => t.mid !== null) || todos[0];
    if (!tr) return;
    // sobrou um transceptor meu de uma oferta desfeita? fica um só
    for (const t of todos) {
      if (t !== tr && t.mid === null) {
        try {
          t.stop();
        } catch {
          /* deixa */
        }
      }
    }
    l.tr = tr;
    if (tr.direction !== 'sendrecv') tr.direction = 'sendrecv';
    soOpus(tr);
    const f = faixaViva();
    if (f && tr.sender.track !== f) await tr.sender.replaceTrack(f).catch(() => {});
  }

  async function receberIce(l, lista) {
    if (!Array.isArray(lista)) return;
    for (const c of lista) {
      if (!c || typeof c.candidate !== 'string') continue;
      const pc = l.pc;
      if (pc && pc.remoteDescription) await somarIce(l, pc, c);
      else if (l.entrada.length < 64) l.entrada.push(c); // guarda até a descrição remota chegar
    }
  }

  async function somarIce(l, pc, c) {
    try {
      await pc.addIceCandidate(c);
    } catch {
      /* candidato de uma oferta ignorada ou de caminhos já trocados: não faz falta */
    }
  }

  function aoMudarLigacao(l) {
    const pc = l.pc;
    if (!pc) return;
    const cs = pc.connectionState;
    const ic = pc.iceConnectionState;
    const ligada = cs ? cs === 'connected' : ic === 'connected' || ic === 'completed';
    if (ligada && ic !== 'failed' && ic !== 'disconnected') {
      l.estado = 'conectado';
      l.tentativas = 0;
      clearTimeout(l.vigia);
      clearTimeout(l.queda);
      l.vigia = 0;
      l.queda = 0;
    } else if (ic === 'failed' || cs === 'failed') {
      l.estado = 'falhou';
      refazerCaminhos(l);
      armarVigia(l);
    } else {
      if (l.estado === 'conectado') l.estado = 'conectando';
      if ((ic === 'disconnected' || cs === 'disconnected') && !l.queda) {
        // costuma voltar sozinha; se demorar, troca os caminhos
        l.queda = setTimeout(() => {
          l.queda = 0;
          if (l.pc === pc && l.estado !== 'conectado') refazerCaminhos(l);
        }, QUEDA_MS);
      }
      armarVigia(l);
    }
    avisar();
  }

  /** ICE restart: quem oferta refaz; quem responde pede. */
  function refazerCaminhos(l) {
    const pc = l.pc;
    if (!pc || saiu) return;
    const agora = Date.now();
    if (agora - l.ultimoGelo < ENTRE_GELOS_MS) return;
    l.ultimoGelo = agora;
    if (!l.ofertante) return emitir(l, 'gelo');
    try {
      if (typeof pc.restartIce === 'function') return pc.restartIce(); // dispara negotiationneeded -> oferta com caminhos novos
    } catch {
      /* cai no jeito antigo */
    }
    l.fila = l.fila
      .then(async () => {
        if (l.pc !== pc || pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(await pc.createOffer({ iceRestart: true }));
        if (l.pc === pc) mandarSdp(l, pc);
      })
      .catch((e) => aviso('caminhos', e));
  }

  /** Se a ligação não fechar no prazo, recomeça do zero com id novo (o outro lado derruba a dele ao ver o 'oi'). */
  function armarVigia(l) {
    if (l.vigia || saiu || l.morta) return;
    // um pouco de sorteio no prazo: numa sala cheia as tentativas não saem todas no mesmo instante pelo canal
    const prazo = Math.min(VIGIA_MAX_MS, VIGIA_MS * Math.pow(1.6, l.tentativas)) + (l.ofertante ? 0 : FOLGA_DE_QUEM_RESPONDE_MS) + Math.random() * 2000;
    l.vigia = setTimeout(() => {
      l.vigia = 0;
      if (saiu || l.morta || l.estado === 'conectado') return;
      l.tentativas += 1;
      l.estado = 'falhou';
      derrubar(l);
      l.id = novoId();
      l.idRemoto = null;
      emitir(l, 'oi');
      armarVigia(l);
      avisar();
    }, prazo);
  }

  function rearmarVigia(l) {
    clearTimeout(l.vigia);
    l.vigia = 0;
    armarVigia(l);
  }

  // ------------------------------------------------------- som que chega

  const podeOuvir = (peer) => !filtro || filtro.has(peer);

  function tocarRemoto(l, track) {
    let el = l.audio;
    if (!el) {
      el = document.createElement('audio');
      el.autoplay = true;
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.hidden = true;
      el.setAttribute('data-voz-ao-vivo', l.peer);
      (document.body || document.documentElement).appendChild(el);
      l.audio = el;
    }
    soltarMedidor(l);
    l.fluxo = new MediaStream([track]);
    el.muted = !podeOuvir(l.peer);
    el.srcObject = l.fluxo;
    tocar(el);
  }

  function tocar(el) {
    try {
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(conferirTrava, (e) => {
          if (e && e.name === 'NotAllowedError') {
            travado = true; // precisa de um toque: quem usa chama destravar() num clique
            avisar();
          }
        });
      }
    } catch {
      /* elemento já removido */
    }
  }

  function conferirTrava() {
    if (!travado) return;
    for (const l of ligacoes.values()) if (l.audio && l.audio.paused && l.audio.srcObject) return;
    travado = false;
    avisar();
  }

  /** Chamar dentro de um clique/toque: solta o som que o navegador barrou. Pode chamar à vontade. */
  function destravar() {
    if (saiu) return false;
    for (const l of ligacoes.values()) if (l.audio && l.audio.paused && l.audio.srcObject) tocar(l.audio);
    acordarCtx(true);
    return true;
  }

  const aoGesto = () => {
    if (travado || (querCtx && (!ctx || ctx.state === 'suspended'))) destravar();
  };

  // ---------------------------------------------------- nível (0..1)

  function acordarCtx(emGesto) {
    try {
      if (!ctx) {
        if (!querCtx) return null;
        const ua = typeof navigator !== 'undefined' ? navigator.userActivation : null;
        // fora de um toque o contexto nasce parado (e o navegador reclama no console): espero o toque
        if (!emGesto && !(ua && ua.hasBeenActive) && !faixaViva()) return null;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC({ latencyHint: 'interactive' });
      }
      // com o microfone aberto o navegador costuma deixar acordar sem toque; tento uma vez por segundo
      if (ctx.state === 'suspended' && (emGesto || (faixaViva() && Date.now() - ultimoAcordar > 1000))) {
        ultimoAcordar = Date.now();
        const r = ctx.resume();
        if (r && r.catch) r.catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }

  function soltarMedidor(dono) {
    const m = dono && dono.medidor;
    if (!m) return;
    dono.medidor = null;
    try {
      m.fonte.disconnect();
    } catch {
      /* contexto fechado */
    }
  }

  /** Nível pelo som decodificado (precisa do AudioContext rodando). null = não deu. */
  function nivelDoSom(dono) {
    const c = acordarCtx(false);
    if (!c || c.state !== 'running' || !dono.fluxo) return null;
    if (!dono.medidor) {
      const fonte = c.createMediaStreamSource(dono.fluxo);
      const analisador = c.createAnalyser();
      analisador.fftSize = 1024;
      fonte.connect(analisador);
      dono.medidor = { fonte, analisador, amostras: new Float32Array(1024) };
    }
    const { analisador, amostras } = dono.medidor;
    if (typeof analisador.getFloatTimeDomainData !== 'function') return null;
    analisador.getFloatTimeDomainData(amostras);
    let soma = 0;
    for (let i = 0; i < amostras.length; i++) soma += amostras[i] * amostras[i];
    return nivelDeRms(Math.sqrt(soma / amostras.length));
  }

  /** Sem AudioContext: o nível que vem anotado nos próprios pacotes de áudio. */
  function nivelDosPacotes(l) {
    const rx = l.tr && l.tr.receiver;
    if (!rx || typeof rx.getSynchronizationSources !== 'function') return 0;
    const agora = agoraMs();
    const relogio = agora + (performance.timeOrigin || 0);
    let rms = 0;
    for (const f of rx.getSynchronizationSources()) {
      if (typeof f.audioLevel !== 'number') continue;
      const idade = Math.min(Math.abs(relogio - f.timestamp), Math.abs(agora - f.timestamp));
      if (idade < 400 && f.audioLevel > rms) rms = f.audioLevel; // pacote velho = a pessoa calou (DTX)
    }
    return nivelDeRms(rms);
  }

  /** 0..1: o quanto esse par está soando agora (ou o meu microfone, com peer === meuPeer). Barato: pode chamar todo quadro. */
  function nivelDe(peer) {
    if (saiu) return 0;
    try {
      querCtx = true;
      const dono = peer === eu ? meuNivel : ligacoes.get(peer);
      if (!dono || !dono.fluxo) return 0;
      const agora = agoraMs();
      if (agora - dono.nivelEm < 15) return dono.nivel;
      dono.nivelEm = agora;
      let v = nivelDoSom(dono);
      if (v === null) v = peer === eu ? 0 : nivelDosPacotes(dono);
      dono.nivel = v;
      return v;
    } catch {
      return 0;
    }
  }

  // ---------------------------------------------------------- microfone

  const faixaViva = () => (faixa && faixa.readyState === 'live' ? faixa : null);

  function trocarFaixaNasLigacoes(f) {
    const esperas = [];
    for (const l of ligacoes.values()) {
      if (l.tr && l.tr.sender && l.tr.sender.track !== f) esperas.push(l.tr.sender.replaceTrack(f).catch(() => {}));
    }
    return Promise.all(esperas);
  }

  function largarMic() {
    for (const f of [fluxoRede, fluxoLocal]) {
      if (!f) continue;
      for (const t of f.getTracks()) {
        t.onended = null;
        try {
          t.stop();
        } catch {
          /* já parada */
        }
      }
    }
    soltarMedidor(meuNivel);
    meuNivel = null;
    faixa = null;
    fluxoRede = null;
    fluxoLocal = null;
  }

  /** Chamar dentro de um clique: pede o microfone. Resolve true/false. A faixa nasce FECHADA (ninguém ouve até transmitir(true)). */
  function ligarMic() {
    if (saiu) return Promise.resolve(false);
    if (faixaViva()) return Promise.resolve(true);
    if (pedindo) return pedindo;
    if (!temMicrofone()) {
      mic = 'negado';
      avisar();
      return Promise.resolve(false);
    }
    mic = 'pedindo';
    avisar();
    pedindo = (async () => {
      try {
        const fluxo = await navigator.mediaDevices.getUserMedia(MIC);
        const t = fluxo.getAudioTracks()[0];
        if (saiu || !t) {
          for (const x of fluxo.getTracks()) x.stop();
          throw new Error('sem faixa');
        }
        largarMic();
        t.enabled = quer;
        fluxoRede = fluxo;
        faixa = t;
        // Cópia que fica sempre aberta, só pra medir aqui dentro (ritmo.js, VU): o que os outros
        // ouvem é `faixa`, que só abre com transmitir(true).
        try {
          const copia = t.clone();
          copia.enabled = true;
          fluxoLocal = new MediaStream([copia]);
        } catch {
          fluxoLocal = fluxo; // sem clone(): o fluxo local fica mudo enquanto não transmito
        }
        meuNivel = { fluxo: fluxoLocal, medidor: null, nivel: 0, nivelEm: 0 };
        t.onended = () => {
          // tiraram o microfone (ou a permissão) no meio
          if (faixa !== t) return;
          largarMic();
          mic = 'sem';
          trocarFaixaNasLigacoes(null);
          avisar();
        };
        mic = 'pronto';
        await trocarFaixaNasLigacoes(t);
        acordarCtx(false);
        return true;
      } catch {
        if (!saiu) mic = 'negado';
        return false;
      } finally {
        pedindo = null;
        avisar();
      }
    })();
    return pedindo;
  }

  // ------------------------------------------------------------ começo

  let pararDeEscutar = null;
  try {
    if (canal && typeof canal.escutar === 'function') pararDeEscutar = canal.escutar(TOPICO, aoReceber);
  } catch {
    /* sem canal: fico só com o microfone local */
  }
  for (const g of GESTOS) document.addEventListener(g, aoGesto, { capture: true, passive: true });

  return {
    ligarMic,
    micLigado: () => !!faixaViva(),
    /** Solta o microfone de vez (ex.: ele estava atrapalhando o reconhecimento de voz neste aparelho). */
    desligarMic() {
      if (!faixa && !fluxoRede) return;
      largarMic();
      mic = 'sem';
      trocarFaixaNasLigacoes(null);
      avisar();
    },
    /** Abre ou fecha o que os outros ouvem do meu microfone (faixa.enabled). Devolve se está no ar agora. */
    transmitir(sim) {
      if (saiu) return false;
      quer = !!sim;
      if (faixa) faixa.enabled = quer;
      avisar();
      return !!(faixaViva() && quer);
    },
    /** Com quem devo estar ligado (ids das outras abas). Abre e fecha ligações pra bater com a lista. */
    definirPares(peers) {
      if (saiu) return false;
      const quero = new Set();
      for (const p of Array.isArray(peers) ? peers : []) if (typeof p === 'string' && p && p !== eu) quero.add(p);
      let mexeu = false;
      for (const [peer, l] of ligacoes) {
        if (quero.has(peer)) continue;
        emitir(l, 'tchau');
        matar(l);
        ligacoes.delete(peer);
        mexeu = true;
      }
      for (const peer of quero) {
        if (ligacoes.has(peer)) continue;
        const l = novaLigacao(peer);
        ligacoes.set(peer, l);
        emitir(l, 'oi');
        armarVigia(l);
        mexeu = true;
      }
      if (mexeu) avisar();
      return true;
    },
    /** null = ouço todo mundo; lista = só esses tocam (os outros ficam mudos aqui). */
    ouvirSo(peersOuNull) {
      if (saiu) return false;
      filtro = Array.isArray(peersOuNull) ? new Set(peersOuNull) : null;
      for (const l of ligacoes.values()) if (l.audio) l.audio.muted = !podeOuvir(l.peer);
      return true;
    },
    estado,
    /** MediaStream do meu microfone pra medir aqui (ritmo.js), ou null. Não depende de transmitir(). */
    fluxoDoMic: () => (faixaViva() ? fluxoLocal : null),
    nivelDe,
    destravar,
    /** Fecha tudo: ligações, microfone, elementos de áudio. Depois disso o objeto fica mudo. */
    sair() {
      if (saiu) return false;
      for (const l of ligacoes.values()) {
        emitir(l, 'tchau');
        matar(l);
      }
      ligacoes.clear();
      saiu = true;
      try {
        if (pararDeEscutar) pararDeEscutar();
      } catch {
        /* canal já fechado */
      }
      for (const g of GESTOS) document.removeEventListener(g, aoGesto, { capture: true });
      largarMic();
      mic = 'sem';
      quer = false;
      travado = false;
      if (ctx) {
        try {
          const r = ctx.close();
          if (r && r.catch) r.catch(() => {});
        } catch {
          /* já fechado */
        }
        ctx = null;
      }
      avisar();
      return true;
    },
  };
}
