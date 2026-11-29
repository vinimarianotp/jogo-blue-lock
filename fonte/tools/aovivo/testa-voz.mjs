// Testa site/js/aovivo.js com TRÊS páginas de verdade num Chromium sem tela
// (microfone de mentira que solta um bipe; o canal da sala é um BroadcastChannel).
// Uso: node tools/aovivo/testa-voz.mjs
import { servir, abrirNavegador, chromium, placar, dormir, ate, vigiar } from './comum.mjs';

const PAGINA = `<!doctype html><meta charset=utf8><title>voz</title>
<button id=toque>toque</button>
<script>
  // registra por fora do módulo tudo o que a página cria
  window.__pcs = []; window.__fluxos = []; window.__ctxs = 0;
  // ?semrede=1 : só aceita caminho por servidor TURN, e não há nenhum (como uma rede que barra tudo)
  { const O = window.RTCPeerConnection, semRede = new URLSearchParams(location.search).get('semrede');
    window.RTCPeerConnection = class extends O { constructor(c, ...a) { super(semRede ? { ...c, iceTransportPolicy: 'relay' } : c, ...a); window.__pcs.push(this); } }; }
  if (new URLSearchParams(location.search).get('semctx')) { delete window.AudioContext; delete window.webkitAudioContext; } // navegador sem WebAudio
  else { const O = window.AudioContext; window.AudioContext = class extends O { constructor(...a) { super(...a); window.__ctxs += 1; } }; }
  { const md = navigator.mediaDevices, o = md.getUserMedia.bind(md); md.getUserMedia = async (c) => { window.__pedido = JSON.stringify(c); const f = await o(c); window.__fluxos.push(f); return f; }; }
</script>
<script type=module>
  import { vozDisponivel, criarVozAoVivo } from '/js/aovivo.js';
  import { criarMedidorDeRitmo } from '/js/ritmo.js';
  window.criarMedidorDeRitmo = criarMedidorDeRitmo;
  const q = new URLSearchParams(location.search);
  const eu = q.get('eu');
  // a "sala": todo mundo no mesmo canal; quem emite também recebe o próprio recado (isMe), como na sala de verdade
  const bc = new BroadcastChannel('sala-de-teste' + (q.get('sala') || ''));
  const ouvintes = new Map();
  const sinal = window.__sinal = { enviados: 0, maior: 0, tipos: {}, sdp: [], ois: [] };
  const linha = window.__linha = []; // cada mudança de estado dos pares, com a hora
  const entregar = (m) => { for (const cb of ouvintes.get(m.topico) || []) cb({ peer: m.peer, data: m.data, isMe: m.peer === eu }); };
  bc.onmessage = (e) => entregar(e.data);
  const canal = {
    async emitir(topico, dados) {
      const m = { topico, peer: eu, data: JSON.parse(JSON.stringify(dados)) };
      sinal.enviados += 1; sinal.tipos[dados.t] = (sinal.tipos[dados.t] || 0) + 1;
      sinal.maior = Math.max(sinal.maior, JSON.stringify(dados).length);
      if (dados.t === 'sdp') sinal.sdp.push(dados.d.type);
      if (dados.t === 'oi') sinal.ois.push([Math.round(performance.now() / 1000), dados.n]);
      bc.postMessage(m); entregar(m);
    },
    escutar(topico, cb) { if (!ouvintes.has(topico)) ouvintes.set(topico, new Set()); ouvintes.get(topico).add(cb); return () => ouvintes.get(topico).delete(cb); },
  };
  window.mudancas = 0;
  window.vozDisponivel = vozDisponivel;
  window.voz = criarVozAoVivo({ canal, meuPeer: eu, ice: q.get('ice') === 'padrao' ? undefined : [], aoMudar: () => {
    window.mudancas += 1;
    const pares = JSON.stringify(window.voz.estado().pares);
    if (!linha.length || linha[linha.length - 1][1] !== pares) linha.push([Math.round(performance.now() / 1000), pares]);
  } });
  document.getElementById('toque').addEventListener('click', () => { window.tocou = (window.tocou || 0) + 1; window.voz.destravar(); });

  // maior nível visto de um par durante ms (o bipe do microfone de mentira vai e volta)
  window.pico = async (peer, ms) => { let m = 0; const fim = performance.now() + ms; while (performance.now() < fim) { m = Math.max(m, window.voz.nivelDe(peer)); await new Promise((r) => setTimeout(r, 20)); } return m; };
  const vivas = () => window.__pcs.filter((pc) => pc.connectionState !== 'closed');
  // pelo getStats, sem passar pelo módulo: o áudio que entra em cada ligação viva
  window.entrada = async () => {
    const r = [];
    for (const pc of vivas()) for (const s of (await pc.getStats()).values()) if (s.type === 'inbound-rtp' && s.kind === 'audio') r.push({ energia: s.totalAudioEnergy || 0, nivel: s.audioLevel || 0 });
    return r;
  };
  // quanto a energia cresceu em cada ligação durante ms, e o maior audioLevel visto
  window.ouvido = async (ms) => {
    const antes = await window.entrada(); let nivel = 0; const fim = performance.now() + ms;
    while (performance.now() < fim) { for (const e of await window.entrada()) nivel = Math.max(nivel, e.nivel); await new Promise((r) => setTimeout(r, 100)); }
    const depois = await window.entrada();
    return { cresceu: depois.map((d, i) => d.energia - (antes[i] ? antes[i].energia : 0)).sort((a, b) => b - a), nivel };
  };
  const audios = () => [...document.querySelectorAll('audio')];
  window.pcDe = (peer) => {
    const el = audios().find((a) => a.getAttribute('data-voz-ao-vivo') === peer);
    const id = el && el.srcObject && el.srcObject.getAudioTracks()[0].id;
    return vivas().find((pc) => pc.getReceivers().some((r) => r.track && r.track.id === id));
  };
  window.ufrag = (peer) => { const pc = window.pcDe(peer); const m = pc && /a=ice-ufrag:(\\S+)/.exec(pc.localDescription.sdp); return m ? m[1] : null; };
  window.fingirFalha = (peer) => {
    const pc = window.pcDe(peer);
    Object.defineProperty(pc, 'iceConnectionState', { get: () => 'failed', configurable: true });
    pc.dispatchEvent(new Event('iceconnectionstatechange'));
    return pc;
  };
  window.desfazerFalha = (peer) => { const pc = window.pcDe(peer); delete pc.iceConnectionState; pc.dispatchEvent(new Event('iceconnectionstatechange')); };
  window.resumo = () => ({
    audios: audios().map((a) => ({ peer: a.getAttribute('data-voz-ao-vivo'), mudo: a.muted, parado: a.paused, autoplay: a.autoplay, playsinline: a.hasAttribute('playsinline'), escondido: a.hidden, noCorpo: a.parentNode === document.body })),
    vivas: vivas().map((pc) => ({ estado: pc.connectionState, sinal: pc.signalingState, sentidos: pc.getTransceivers().map((t) => t.currentDirection), envia: pc.getSenders().map((s) => (s.track ? s.track.id : null)) })),
    fechadas: window.__pcs.length - vivas().length,
    contextos: window.__ctxs,
    faixas: window.__fluxos.flatMap((f) => f.getTracks().map((t) => ({ id: t.id, viva: t.readyState === 'live', aberta: t.enabled }))),
  });
  // o que foi combinado (sem imprimir SDP): codecs do áudio e os parâmetros que EU pedi pro outro lado
  window.combinado = (peer) => {
    const pc = window.pcDe(peer);
    const codecs = (sdp) => [...sdp.matchAll(/a=rtpmap:\\d+ ([^\\r\\n]+)/g)].map((m) => m[1]);
    const fmtp = (sdp) => (/a=fmtp:\\d+ ([^\\r\\n]+)/.exec(sdp) || [])[1] || '';
    return { local: codecs(pc.localDescription.sdp), remoto: codecs(pc.remoteDescription.sdp), pedidoDoOutro: fmtp(pc.remoteDescription.sdp), midias: (pc.localDescription.sdp.match(/^m=/gm) || []).length, servidores: pc.getConfiguration().iceServers.flatMap((s) => s.urls) };
  };
  // ?pares=a,b : a própria página lista os pares (sem o teste encostar nela: toda chamada do teste conta como toque)
  if (q.get('pares')) window.voz.definirPares(q.get('pares').split(','));
  window.pronto = true;
</script>`;

// Página onde o WebRTC foi apagado ANTES do módulo carregar (o jogo também roda numa caixa sem nada disso).
const INERTE = `<!doctype html><meta charset=utf8><title>inerte</title>
<script>
  const q = new URLSearchParams(location.search);
  if (q.get('sem') === 'rtc' || q.get('sem') === 'tudo') { delete window.RTCPeerConnection; }
  if (q.get('sem') === 'mic') { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); }
  if (q.get('sem') === 'tudo') {
    delete window.webkitRTCPeerConnection; delete window.AudioContext; delete window.webkitAudioContext;
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  }
</script>
<script type=module>
  import { vozDisponivel, criarVozAoVivo } from '/js/aovivo.js';
  import { criarMedidorDeRitmo, encaixeDosAtaques } from '/js/ritmo.js';
  const r = { tem: typeof RTCPeerConnection, disponivel: vozDisponivel() };
  try {
    const recados = [];
    const voz = criarVozAoVivo({ canal: { emitir: (t, d) => { recados.push(d.t); }, escutar: () => () => {} }, meuPeer: 'a', aoMudar: () => {} });
    r.definir = voz.definirPares(['b', 'c']);
    r.mic = await voz.ligarMic();
    r.ligado = voz.micLigado();
    r.transmitir = voz.transmitir(true);
    r.ouvirSo = voz.ouvirSo(['b']);
    r.estado = voz.estado();
    r.fluxo = voz.fluxoDoMic();
    r.nivel = [voz.nivelDe('b'), voz.nivelDe('a')];
    r.destravar = voz.destravar();
    r.sair = voz.sair();
    r.depois = voz.estado();
    r.recados = recados;
    // sem canal nenhum também não pode lançar
    const sozinha = criarVozAoVivo({ meuPeer: 'a' });
    sozinha.definirPares(['b']); sozinha.sair();
    criarVozAoVivo().sair();
    r.medidor = criarMedidorDeRitmo({ fluxo: null });
    r.medidorSemNada = criarMedidorDeRitmo();
    r.conta = encaixeDosAtaques([0, 1, 2], 90, 0).encaixe;
    r.audios = document.querySelectorAll('audio').length;
  } catch (e) { r.erro = String(e && e.stack || e); }
  window.resultado = r;
</script>`;

const { base, fechar } = await servir({ '/voz.html': PAGINA, '/inerte.html': INERTE });
const nav = await abrirNavegador();
const ctx = await nav.newContext();
const p = placar();
const erros = [];
const avisos = [];
const abrir = async (eu, extra = '', contexto = ctx) => {
  const pg = vigiar(await contexto.newPage(), eu, erros);
  pg.on('console', (m) => m.type() === 'warning' && avisos.push(`${eu} ${m.text()}`));
  await pg.goto(`${base}/voz.html?eu=${eu}${extra}`);
  await pg.waitForFunction(() => window.pronto);
  return pg;
};
const estado = (pg) => pg.evaluate(() => window.voz.estado());
const resumo = (pg) => pg.evaluate(() => window.resumo());
const pico = (pg, peer, ms) => pg.evaluate(([a, b]) => window.pico(a, b), [peer, ms]);
const ouvido = (pg, ms) => pg.evaluate((a) => window.ouvido(a), ms);
const n3 = (x) => Number(x).toFixed(3);
const e6 = (v) => v.map((x) => x.toExponential(1)).join(' / ');
const todosLigados = (paginas, ids, prazo = 15000) =>
  ate(async () => {
    for (let i = 0; i < paginas.length; i++) {
      const e = await estado(paginas[i]);
      for (const outro of ids) if (outro !== ids[i] && e.pares[outro] !== 'conectado') return false;
    }
    return true;
  }, prazo);

try {
  // ------------------------------------------------------------------
  // Dois que nunca vão conseguir se ligar (rede barrada) ficam tentando numa sala à parte enquanto o resto roda;
  // são conferidos na etapa 15.
  const barrados = await Promise.all([abrir('x1', '&sala=5&semrede=1&pares=x2'), abrir('x2', '&sala=5&semrede=1&pares=x1')]);

  p.titulo('1. três páginas se ligam, cada par com UM transceptor de áudio nos dois sentidos');
  let t0 = Date.now();
  const [A, B, c1] = await Promise.all([abrir('a'), abrir('b'), abrir('c', '&semctx=1')]);
  let C = c1; // o C fecha e reabre na etapa 5
  p.ok(await A.evaluate(() => window.vozDisponivel()), 'vozDisponivel() é true');
  p.ok(JSON.stringify(await estado(A)) === '{"mic":"sem","transmitindo":false,"pares":{},"travado":false}', 'estado inicial', JSON.stringify(await estado(A)));
  // em tempos diferentes de propósito: A chama quando ninguém ainda quer saber dele
  await A.evaluate(() => window.voz.definirPares(['b', 'c']));
  await dormir(300);
  await B.evaluate(() => window.voz.definirPares(['a', 'c']));
  await dormir(300);
  await C.evaluate(() => window.voz.definirPares(['a', 'b', 'c', '', null, 7]));
  p.ok(await todosLigados([A, B, C], ['a', 'b', 'c']), 'todos os pares chegam em conectado', `${Date.now() - t0} ms depois da primeira chamada`);
  await dormir(500);
  for (const [nome, pg] of [['A', A], ['B', B], ['C', C]]) {
    const r = await resumo(pg);
    p.ok(r.vivas.length === 2 && r.vivas.every((v) => v.estado === 'connected' && v.sinal === 'stable' && v.sentidos.join() === 'sendrecv'), `${nome}: 2 ligações, cada uma com um transceptor sendrecv`, JSON.stringify(r.vivas.map((v) => v.sentidos)));
    p.ok(r.audios.length === 2 && r.audios.every((a) => a.autoplay && a.playsinline && a.escondido && a.noCorpo && !a.parado && !a.mudo), `${nome}: 2 <audio autoplay playsinline> escondidos no body, tocando`, JSON.stringify(r.audios.map((a) => a.peer)));
    p.ok(r.vivas.every((v) => v.envia.join() === ''), `${nome}: sem microfone, nenhuma faixa sai`);
  }
  const sdps = await Promise.all([A, B, C].map((pg) => pg.evaluate(() => window.__sinal.sdp.join())));
  p.ok(sdps.join('|') === 'offer,offer|answer,offer|answer,answer', 'quem tem o id menor oferta, uma vez só (a→b, a→c, b→c)', sdps.join(' | '));
  const comb = await A.evaluate(() => window.combinado('b'));
  p.ok(comb.midias === 1 && comb.local.join() === 'opus/48000/2' && comb.remoto.join() === 'opus/48000/2', 'uma mídia só, só Opus', JSON.stringify([comb.local, comb.remoto]));
  p.ok(/usedtx=1/.test(comb.pedidoDoOutro) && /stereo=0/.test(comb.pedidoDoOutro) && !/stereo=1/.test(comb.pedidoDoOutro), 'pedido de mono com DTX', comb.pedidoDoOutro);
  p.ok((await A.evaluate(() => window.mudancas)) > 0, 'aoMudar foi chamado');
  // um intruso que ninguém listou: os recados dele são ignorados (ele fica aberto, insistindo, até a etapa 4)
  const D = await abrir('d');
  await D.evaluate(() => window.voz.definirPares(['a', 'b', 'c']));
  const chegouD = Date.now();
  await dormir(1500);
  const rd = await resumo(D);
  const ra = await resumo(A);
  p.ok(JSON.stringify((await estado(D)).pares) === '{"a":"conectando","b":"conectando","c":"conectando"}' && rd.vivas.length === 0 && ra.vivas.length === 2, 'quem não está em definirPares não consegue ligação', JSON.stringify((await estado(D)).pares));

  // ------------------------------------------------------------------
  p.titulo('2. A liga o microfone e transmite: B e C ouvem');
  await B.click('#toque'); // B mede o nível pelo som decodificado; C nasceu sem AudioContext e mede pelos pacotes
  const sdpAntes = await Promise.all([A, B, C].map((pg) => pg.evaluate(() => window.__sinal.sdp.length)));
  const ligou = await A.evaluate(async () => {
    const pedido = window.voz.ligarMic();
    const pedindo = window.voz.estado().mic;
    return { ok: await pedido, pedindo, depois: window.voz.estado(), ligado: window.voz.micLigado(), restricoes: window.__pedido, duasVezes: await window.voz.ligarMic(), fluxos: window.__fluxos.length };
  });
  p.ok(ligou.ok === true && ligou.pedindo === 'pedindo' && ligou.depois.mic === 'pronto' && ligou.ligado, 'ligarMic() resolve true; mic: pedindo → pronto');
  p.ok(ligou.restricoes === '{"audio":{"echoCancellation":true,"noiseSuppression":true,"autoGainControl":true}}', 'getUserMedia com as restrições combinadas', ligou.restricoes);
  p.ok(ligou.duasVezes === true && ligou.fluxos === 1, 'chamar de novo não pede outro microfone');
  let r = await resumo(A);
  p.ok(r.faixas.length === 1 && r.faixas[0].viva && r.faixas[0].aberta === false && ligou.depois.transmitindo === false, 'a faixa nasce FECHADA');
  p.ok(r.vivas.every((v) => v.envia.join() === r.faixas[0].id), 'a faixa entrou nas duas ligações por replaceTrack');
  const sdpDepois = await Promise.all([A, B, C].map((pg) => pg.evaluate(() => window.__sinal.sdp.length)));
  p.ok(sdpAntes.join() === sdpDepois.join(), 'sem combinar nada de novo quando o microfone chega', sdpDepois.join());
  const local = await A.evaluate(() => {
    const f = window.voz.fluxoDoMic();
    window.__local = f;
    return { faixas: f.getAudioTracks().map((t) => ({ viva: t.readyState === 'live', aberta: t.enabled, outra: t.id !== window.__fluxos[0].getAudioTracks()[0].id })) };
  });
  p.ok(local.faixas.length === 1 && local.faixas[0].viva && local.faixas[0].aberta && local.faixas[0].outra, 'fluxoDoMic() é uma cópia sempre aberta (pro ritmo.js medir mesmo sem transmitir)');
  let [qb, qc, ob, oc] = await Promise.all([pico(B, 'a', 1500), pico(C, 'a', 1500), ouvido(B, 1500), ouvido(C, 1500)]);
  p.ok(qb < 0.01 && qc < 0.01, 'antes de transmitir: nivelDe(a) em silêncio', `B ${n3(qb)}, C ${n3(qc)}`);
  p.ok(ob.cresceu[0] < 1e-6 && oc.cresceu[0] < 1e-6 && ob.nivel < 0.001 && oc.nivel < 0.001, 'antes de transmitir: getStats em silêncio', `energia B ${e6(ob.cresceu)}, C ${e6(oc.cresceu)}`);
  const meu = await pico(A, 'a', 1500);
  p.ok(meu > 0.01, 'nivelDe(meuPeer) mostra o meu microfone mesmo sem transmitir', n3(meu));
  // o caminho da roda presencial: microfone aberto, nada transmitido, e o ritmo.js medindo o fluxo local
  const med = await A.evaluate(async () => {
    const m = window.criarMedidorDeRitmo({ fluxo: window.voz.fluxoDoMic() });
    if (!m) return null;
    m.comecar({ bpm: 60, inicio: performance.now() });
    let vu = 0;
    const fim = performance.now() + 5000;
    while (performance.now() < fim) { vu = Math.max(vu, m.nivel()); await new Promise((ok) => setTimeout(ok, 50)); }
    const res = m.parar();
    m.encerrar();
    return { r: res, vu, transmitindo: window.voz.estado().transmitindo };
  });
  p.ok(med && med.transmitindo === false && med.r.ataques >= 3 && med.vu > 0.3 && med.r.falando > 0, 'ritmo.js mede o fluxoDoMic() com transmitir(false): acha os bipes do microfone de mentira', med ? `${med.r.ataques} ataques em 5 s, nível ${med.vu.toFixed(2)}, falando ${med.r.falando}%` : 'medidor não nasceu');

  p.ok((await A.evaluate(() => window.voz.transmitir(true))) === true && (await estado(A)).transmitindo === true, 'transmitir(true): estado.transmitindo');
  await dormir(400);
  [qb, qc, ob, oc] = await Promise.all([pico(B, 'a', 2500), pico(C, 'a', 2500), ouvido(B, 2500), ouvido(C, 2500)]);
  p.ok(qb > 0.01 && qc > 0.01, 'transmitindo: nivelDe(a) > 0,01 em B e C', `B ${n3(qb)}, C ${n3(qc)}`);
  p.ok(ob.cresceu[0] > 1e-4 && oc.cresceu[0] > 1e-4 && ob.nivel > 0.01 && oc.nivel > 0.01, 'transmitindo: getStats (inbound-rtp) com energia crescendo e audioLevel > 0,01', `energia B ${e6(ob.cresceu)}, C ${e6(oc.cresceu)}; audioLevel B ${n3(ob.nivel)}, C ${n3(oc.nivel)}`);
  p.ok((ob.cresceu[1] || 0) < 1e-6 && (oc.cresceu[1] || 0) < 1e-6, 'a outra ligação de cada um (com quem não transmite) segue em silêncio', `energia ${e6([ob.cresceu[1] || 0, oc.cresceu[1] || 0])}`);
  const [cb, cc] = await Promise.all([B, C].map((pg) => pg.evaluate(() => window.__ctxs)));
  p.ok(cb === 1 && cc === 0, 'os dois jeitos de medir nível foram exercitados (B pelo som decodificado, C pelos pacotes)', `AudioContexts: B ${cb}, C ${cc}`);
  const [nb, nc] = await Promise.all([pico(B, 'c', 600), pico(B, 'ninguem', 100)]);
  p.ok(nb < 0.01 && nc === 0, 'quem está calado ou não existe dá nível 0');

  // ------------------------------------------------------------------
  p.titulo('3. transmitir(false) volta o silêncio');
  p.ok((await A.evaluate(() => window.voz.transmitir(false))) === false && (await estado(A)).transmitindo === false, 'transmitir(false): estado.transmitindo');
  await dormir(700);
  [qb, qc, ob, oc] = await Promise.all([pico(B, 'a', 1500), pico(C, 'a', 1500), ouvido(B, 1500), ouvido(C, 1500)]);
  p.ok(qb < 0.01 && qc < 0.01, 'nivelDe(a) < 0,01 em B e C', `B ${n3(qb)}, C ${n3(qc)}`);
  p.ok(ob.cresceu[0] < 1e-6 && oc.cresceu[0] < 1e-6 && ob.nivel < 0.001 && oc.nivel < 0.001, 'getStats em silêncio de novo', `energia B ${e6(ob.cresceu)}, C ${e6(oc.cresceu)}`);

  // ------------------------------------------------------------------
  p.titulo('4. ouvirSo');
  await A.evaluate(() => window.voz.transmitir(true));
  await B.evaluate(() => window.voz.ouvirSo(['c']));
  r = await resumo(B);
  p.ok(r.audios.find((a) => a.peer === 'a').mudo === true && r.audios.find((a) => a.peer === 'c').mudo === false, 'ouvirSo([c]) em B: o <audio> de A fica mudo, o de C não');
  qb = await pico(B, 'a', 2000);
  p.ok(qb > 0.01, 'o nível de A continua sendo medido mesmo mudo', n3(qb));
  await B.evaluate(() => window.voz.ouvirSo(null));
  r = await resumo(B);
  p.ok(r.audios.every((a) => !a.mudo), 'ouvirSo(null): todos tocam');

  p.titulo('4b. o intruso D: sem resposta vira falhou; quando A passa a listar, liga');
  await dormir(Math.max(0, 19000 - (Date.now() - chegouD)));
  const ed = await estado(D);
  p.ok(JSON.stringify(ed.pares) === '{"a":"falhou","b":"falhou","c":"falhou"}', "depois de ~16 s sem resposta: 'falhou' (e segue tentando)", JSON.stringify(ed.pares));
  p.ok((await resumo(A)).vivas.length === 2 && (await todosLigados([A, B, C], ['a', 'b', 'c'], 100)), 'a insistência dele não mexeu com ninguém');
  await A.evaluate(() => window.voz.definirPares(['b', 'c', 'd']));
  p.ok(await ate(async () => (await estado(D)).pares.a === 'conectado' && (await estado(A)).pares.d === 'conectado', 8000), 'A passa a listar D: os dois ligam (falhou → conectado)');
  qb = await pico(D, 'a', 2000);
  p.ok(qb > 0.01, 'e D ouve A', n3(qb));
  await A.evaluate(() => window.voz.definirPares(['b', 'c']));
  p.ok(await ate(async () => (await estado(D)).pares.a !== 'conectado' && (await resumo(D)).audios.length === 0, 3000), "A tira D da lista: D recebe o 'tchau' e solta o <audio>");
  p.ok(JSON.stringify(Object.keys((await estado(A)).pares)) === '["b","c"]', 'A voltou a ter só b e c');
  await D.close();

  // ------------------------------------------------------------------
  p.titulo('5. C fecha a página; A e B atualizam os pares');
  await C.close();
  await Promise.all([A.evaluate(() => window.voz.definirPares(['b'])), B.evaluate(() => window.voz.definirPares(['a']))]);
  await dormir(300);
  // ligações já fechadas: em A, a de D (etapa 4b) e agora a de C; em B, só a de C
  for (const [nome, pg, outro, fechadas] of [['A', A, 'b', 2], ['B', B, 'a', 1]]) {
    const e = await estado(pg);
    r = await resumo(pg);
    p.ok(JSON.stringify(e.pares) === `{"${outro}":"conectado"}` && r.audios.length === 1 && r.audios[0].peer === outro && r.vivas.length === 1 && r.fechadas === fechadas, `${nome}: C sumiu do estado, do DOM e a ligação foi fechada`, `${JSON.stringify(e.pares)}, ${r.fechadas} fechadas`);
  }
  qb = await pico(B, 'a', 2000);
  p.ok(qb > 0.01, 'A e B seguem se ouvindo', n3(qb));

  // ------------------------------------------------------------------
  p.titulo('6. C reabre e todo mundo religa');
  t0 = Date.now();
  C = await abrir('c', '&semctx=1');
  await C.evaluate(() => { window.voz.ouvirSo(['b']); window.voz.definirPares(['a', 'b']); });
  await Promise.all([A.evaluate(() => window.voz.definirPares(['b', 'c'])), B.evaluate(() => window.voz.definirPares(['a', 'c']))]);
  p.ok(await todosLigados([A, B, C], ['a', 'b', 'c']), 'todos conectados de novo', `${Date.now() - t0} ms`);
  qc = await pico(C, 'a', 2500);
  p.ok(qc > 0.01, 'o C novo ouve A (a faixa do microfone entrou na ligação nova)', n3(qc));
  r = await resumo(C);
  p.ok(r.audios.find((a) => a.peer === 'a').mudo && !r.audios.find((a) => a.peer === 'b').mudo, 'ouvirSo pedido antes da ligação existir vale pra ela');
  await C.evaluate(() => window.voz.ouvirSo(null));

  p.titulo('7. B recarrega sem ninguém avisar A e C (par que reaparece)');
  t0 = Date.now();
  await B.reload();
  await B.waitForFunction(() => window.pronto);
  await B.evaluate(() => window.voz.definirPares(['a', 'c']));
  p.ok(await todosLigados([A, B, C], ['a', 'b', 'c']), 'A e C derrubam a ligação velha e religam com o B novo', `${Date.now() - t0} ms`);
  await dormir(300);
  r = await resumo(A);
  p.ok(r.vivas.length === 2 && r.audios.length === 2, 'A ficou com 2 ligações vivas e 2 <audio> (a velha foi fechada)', `fechadas: ${r.fechadas}`);
  ob = await ouvido(B, 2500);
  p.ok(ob.cresceu[0] > 1e-4, 'o B novo ouve A', e6(ob.cresceu));

  // ------------------------------------------------------------------
  p.titulo('8. ICE restart quando a ligação falha (falha fingida no estado da RTCPeerConnection)');
  // queda sem falha (b–c): se não voltar sozinha em 5 s, quem oferta troca os caminhos
  let antes = await Promise.all([B.evaluate(() => window.ufrag('c')), C.evaluate(() => window.ufrag('b'))]);
  await B.evaluate(() => {
    const pc = window.pcDe('c');
    Object.defineProperty(pc, 'iceConnectionState', { get: () => 'disconnected', configurable: true });
    pc.dispatchEvent(new Event('iceconnectionstatechange'));
  });
  await dormir(50);
  p.ok((await estado(B)).pares.c === 'conectando', "ligação caída ('disconnected'): estado volta pra 'conectando'");
  let novo = await ate(async () => {
    const agora = await Promise.all([B.evaluate(() => window.ufrag('c')), C.evaluate(() => window.ufrag('b'))]);
    return agora[0] !== antes[0] && agora[1] !== antes[1] ? agora : null;
  }, 9000);
  p.ok(!!novo, 'depois de 5 s caída: caminhos refeitos (ufrag novo dos dois lados)');
  await B.evaluate(() => window.desfazerFalha('c'));
  p.ok(await ate(async () => (await estado(B)).pares.c === 'conectado', 5000), "e volta pra 'conectado'");
  // lado que oferta (A, na ligação a–b)
  antes = await Promise.all([A.evaluate(() => window.ufrag('b')), B.evaluate(() => window.ufrag('a'))]);
  await A.evaluate(() => { window.fingirFalha('b'); });
  await dormir(50);
  p.ok((await estado(A)).pares.b === 'falhou', "ligação falhada ('failed'): estado vira 'falhou'");
  novo = await ate(async () => {
    const agora = await Promise.all([A.evaluate(() => window.ufrag('b')), B.evaluate(() => window.ufrag('a'))]);
    return agora[0] !== antes[0] && agora[1] !== antes[1] ? agora : null;
  }, 8000);
  p.ok(!!novo, 'quem oferta refez os caminhos: ufrag novo dos dois lados');
  await A.evaluate(() => window.desfazerFalha('b'));
  p.ok(await ate(async () => (await estado(A)).pares.b === 'conectado', 5000), "e volta pra 'conectado'");
  // lado que responde (C, na ligação a–c): ele pede, A refaz
  antes = await Promise.all([A.evaluate(() => window.ufrag('c')), C.evaluate(() => window.ufrag('a'))]);
  await C.evaluate(() => { window.fingirFalha('a'); });
  novo = await ate(async () => {
    const agora = await Promise.all([A.evaluate(() => window.ufrag('c')), C.evaluate(() => window.ufrag('a'))]);
    return agora[0] !== antes[0] && agora[1] !== antes[1] ? agora : null;
  }, 8000);
  p.ok(!!novo, "quem responde pede ('gelo') e quem oferta refaz: ufrag novo dos dois lados");
  await C.evaluate(() => window.desfazerFalha('a'));
  p.ok(await ate(async () => (await estado(C)).pares.a === 'conectado', 5000), "C volta pra 'conectado'");

  p.titulo('9. oferta dos dois lados ao mesmo tempo (negociação perfeita)');
  const ofertasDeC = await C.evaluate(() => window.__sinal.sdp.filter((x) => x === 'offer').length);
  antes = await Promise.all([B.evaluate(() => window.ufrag('c')), C.evaluate(() => window.ufrag('b'))]);
  await Promise.all([B.evaluate(() => window.pcDe('c').restartIce()), C.evaluate(() => window.pcDe('b').restartIce())]);
  novo = await ate(async () => {
    const agora = await Promise.all([B.evaluate(() => window.ufrag('c')), C.evaluate(() => window.ufrag('b'))]);
    return agora[0] !== antes[0] && agora[1] !== antes[1] ? agora : null;
  }, 8000);
  await dormir(1000);
  const colidiu = (await C.evaluate(() => window.__sinal.sdp.filter((x) => x === 'offer').length)) > ofertasDeC;
  const [rb, rc] = await Promise.all([resumo(B), resumo(C)]);
  p.ok(colidiu, 'C (id maior) também ofertou: houve colisão');
  p.ok(!!novo && [...rb.vivas, ...rc.vivas].every((v) => v.sinal === 'stable' && v.estado === 'connected' && v.sentidos.join() === 'sendrecv'), 'as duas pontas terminam estáveis, conectadas, com um transceptor só');
  [qb, qc] = await Promise.all([pico(B, 'a', 2500), pico(C, 'a', 2500)]);
  p.ok(qb > 0.01 && qc > 0.01, 'depois de tudo isso A continua sendo ouvido', `B ${n3(qb)}, C ${n3(qc)}`);

  p.titulo('9b. o microfone some no meio (aparelho desconectado) e volta');
  await A.evaluate(() => window.__fluxos[0].getAudioTracks()[0].dispatchEvent(new Event('ended')));
  await dormir(300);
  const ea = await estado(A);
  r = await resumo(A);
  p.ok(ea.mic === 'sem' && ea.transmitindo === false && r.vivas.every((v) => v.envia.join() === '') && (await A.evaluate(() => window.voz.fluxoDoMic() === null && !window.voz.micLigado())), "faixa encerrada: mic volta pra 'sem' e sai das ligações", JSON.stringify(ea));
  await dormir(500);
  qb = await pico(B, 'a', 1200);
  p.ok(qb < 0.01, 'B deixa de ouvir', n3(qb));
  p.ok((await A.evaluate(() => window.voz.ligarMic())) === true && (await estado(A)).transmitindo === true, 'ligarMic() de novo: como a vez ainda era dele (transmitir(true) pedido antes), já volta no ar');
  [qb, qc] = await Promise.all([pico(B, 'a', 2500), pico(C, 'a', 2500)]);
  p.ok(qb > 0.01 && qc > 0.01, 'B e C voltam a ouvir, sem renegociar', `B ${n3(qb)}, C ${n3(qc)}`);

  // ------------------------------------------------------------------
  p.titulo('10. sair()');
  const sinais = await Promise.all([A, B, C].map((pg) => pg.evaluate(() => window.__sinal)));
  await A.evaluate(() => window.voz.sair());
  p.ok(await ate(async () => (await estado(B)).pares.a !== 'conectado' && (await resumo(B)).audios.length === 1, 3000), "B percebe na hora que A saiu ('tchau')", JSON.stringify((await estado(B)).pares));
  await Promise.all([B.evaluate(() => window.voz.sair()), C.evaluate(() => window.voz.sair())]);
  await dormir(200);
  for (const [nome, pg] of [['A', A], ['B', B], ['C', C]]) {
    r = await resumo(pg);
    const e = await estado(pg);
    p.ok(r.audios.length === 0 && r.vivas.length === 0 && r.faixas.every((f) => !f.viva), `${nome}: nenhum <audio>, nenhuma ligação, nenhuma faixa viva`, `${r.fechadas} ligações fechadas`);
    p.ok(JSON.stringify(e) === '{"mic":"sem","transmitindo":false,"pares":{},"travado":false}', `${nome}: estado zerado`);
  }
  const resto = await A.evaluate(async () => ({
    copia: window.__local.getTracks().every((t) => t.readyState === 'ended'),
    fluxo: window.voz.fluxoDoMic(),
    depois: [await window.voz.ligarMic(), window.voz.micLigado(), window.voz.transmitir(true), window.voz.definirPares(['b']), window.voz.ouvirSo(null), window.voz.nivelDe('b'), window.voz.destravar(), window.voz.sair()],
    pcs: window.__pcs.length,
  }));
  p.ok(resto.copia && resto.fluxo === null, 'a cópia local do microfone também parou');
  p.ok(resto.depois.join() === 'false,false,false,false,false,0,false,false', 'depois de sair, tudo responde false/0 e nada lança', resto.depois.join());
  console.log(`    sinalização por aba até aqui: ${sinais.map((s) => `${s.enviados} recados (${JSON.stringify(s.tipos)}), maior ${s.maior} bytes`).join('\n      ')}`);
  await Promise.all([A.close(), B.close(), C.close()]);

  // ------------------------------------------------------------------
  p.titulo('11. servidores ICE padrão (STUN do Google, inalcançável aqui) não atrapalham');
  t0 = Date.now();
  const [E, F] = await Promise.all([abrir('e', '&ice=padrao&sala=2'), abrir('f', '&ice=padrao&sala=2')]);
  await Promise.all([E.evaluate(() => window.voz.definirPares(['f'])), F.evaluate(() => window.voz.definirPares(['e']))]);
  p.ok(await todosLigados([E, F], ['e', 'f']), 'liga com a configuração padrão', `${Date.now() - t0} ms`);
  const serv = (await E.evaluate(() => window.combinado('f'))).servidores;
  p.ok(serv.join() === 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302', 'padrão = os dois STUN combinados', serv.join());
  await Promise.all([E.close(), F.close()]);

  // ------------------------------------------------------------------
  p.titulo('12. onde não tem WebRTC o módulo fica mudo');
  for (const sem of ['rtc', 'tudo']) {
    const pg = vigiar(await ctx.newPage(), 'inerte-' + sem, erros);
    await pg.goto(`${base}/inerte.html?sem=${sem}`);
    await pg.waitForFunction(() => window.resultado);
    const x = await pg.evaluate(() => window.resultado);
    p.ok(x.tem === 'undefined' && x.disponivel === false && !x.erro, `sem=${sem}: RTCPeerConnection apagado antes do módulo, vozDisponivel() false, nada lançou`, x.erro || '');
    p.ok([x.definir, x.mic, x.ligado, x.transmitir, x.ouvirSo, x.destravar, x.sair].join() === 'false,false,false,false,false,false,false' && x.fluxo === null && x.nivel.join() === '0,0', `sem=${sem}: funções devolvem false/null/0`);
    p.ok(JSON.stringify(x.estado) === '{"mic":"sem","transmitindo":false,"pares":{},"travado":false}' && x.recados.length === 0 && x.audios === 0, `sem=${sem}: estado parado, nenhum recado, nenhum <audio>`);
    p.ok(x.medidorSemNada === null && x.medidor === null && x.conta === null, `sem=${sem}: ritmo.js também quieto`);
    await pg.close();
  }
  {
    const pg = vigiar(await ctx.newPage(), 'inerte-mic', erros);
    await pg.goto(`${base}/inerte.html?sem=mic`);
    await pg.waitForFunction(() => window.resultado);
    const x = await pg.evaluate(() => window.resultado);
    p.ok(x.disponivel === false && !x.erro && x.definir === true && x.mic === false && x.estado.mic === 'negado', 'com WebRTC mas sem getUserMedia: vozDisponivel() false, dá pra ouvir, ligarMic() devolve false (mic: negado)', x.erro || JSON.stringify(x.estado));
    p.ok(x.recados.join() === 'oi,oi,tchau,tchau' && JSON.stringify(x.depois.pares) === '{}', 'manda oi ao listar os pares e tchau ao sair', x.recados.join());
    await pg.close();
  }

  // ------------------------------------------------------------------
  p.titulo('13. som barrado pelo navegador até um toque (autoplay)');
  // Chromium com a política normal de autoplay. Em H o teste não encosta até o som chegar
  // (cada evaluate do Playwright vale como toque): a página lista os pares sozinha.
  const nav2 = await chromium.launch({ ignoreDefaultArgs: ['--autoplay-policy=no-user-gesture-required'], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=document-user-activation-required'] });
  try {
    const ctx2 = await nav2.newContext();
    const H = vigiar(await ctx2.newPage(), 'h', erros);
    await H.goto(`${base}/voz.html?eu=h&sala=3&pares=g`);
    const G = await abrir('g', '&sala=3&pares=h', ctx2);
    await G.evaluate(async () => { await window.voz.ligarMic(); window.voz.transmitir(true); });
    p.ok(await ate(async () => (await estado(G)).pares.h === 'conectado', 10000), 'G e H ligados sem o teste encostar em H');
    await dormir(1200);
    const barrado = await estado(H);
    const elBarrado = (await resumo(H)).audios[0];
    p.ok(barrado.pares.g === 'conectado' && barrado.travado === true && elBarrado.parado, 'sem toque: estado.travado = true e o <audio> parado', JSON.stringify(barrado));
    await H.mouse.click(300, 300); // um toque em qualquer lugar: o próprio módulo destrava
    p.ok(await ate(async () => !(await estado(H)).travado && !(await resumo(H)).audios[0].parado, 3000), 'depois de um toque qualquer na página: destravou e está tocando');
    const oh = await ouvido(H, 2500);
    p.ok(oh.cresceu[0] > 1e-4, 'e o som chega', e6(oh.cresceu));
    await ctx2.close();
  } finally {
    await nav2.close();
  }

  // ------------------------------------------------------------------
  p.titulo('13b. permissão do microfone negada');
  const nav3 = await chromium.launch({ args: ['--use-fake-device-for-media-stream'] }); // sem aceitar sozinho: o pedido é negado
  try {
    const pg = vigiar(await (await nav3.newContext()).newPage(), 'negado', erros);
    await pg.goto(`${base}/voz.html?eu=n&sala=6&pares=z`);
    await pg.waitForFunction(() => window.pronto);
    const x = await pg.evaluate(async () => ({ ok: await window.voz.ligarMic(), estado: window.voz.estado(), ligado: window.voz.micLigado(), fluxo: window.voz.fluxoDoMic(), tx: window.voz.transmitir(true), depois: window.voz.estado().transmitindo, denovo: await window.voz.ligarMic() }));
    p.ok(x.ok === false && x.estado.mic === 'negado' && x.ligado === false && x.fluxo === null && x.tx === false && x.depois === false && x.denovo === false, "ligarMic() devolve false, mic: 'negado', nada transmite", JSON.stringify(x.estado));
  } finally {
    await nav3.close();
  }

  // ------------------------------------------------------------------
  p.titulo('14. sala cheia: 10 páginas, todas listando os pares ao mesmo tempo (45 ligações)');
  {
    const ids = Array.from({ length: 10 }, (_, i) => 'mc' + i);
    t0 = Date.now();
    const sala = await Promise.all(ids.map((id) => abrir(id, `&sala=4&pares=${ids.filter((x) => x !== id).join(',')}`)));
    p.ok(await todosLigados(sala, ids, 30000), 'as 45 ligações fecham', `${Date.now() - t0} ms desde abrir as páginas`);
    // As páginas se ligaram sozinhas, antes de qualquer toque: o navegador pode ter barrado os primeiros <audio>.
    const barradas = (await Promise.all(sala.map(estado))).filter((e) => e.travado).length;
    await Promise.all(sala.map((pg) => pg.mouse.click(200, 200))); // um toque em cada página solta tudo
    p.ok(await ate(async () => (await Promise.all(sala.map(resumo))).every((x) => x.audios.length === 9 && x.audios.every((a) => !a.parado)) && (await Promise.all(sala.map(estado))).every((e) => !e.travado), 5000), 'depois de um toque em cada página, os 90 <audio> estão tocando', `${barradas} páginas tinham som barrado`);
    await sala[4].evaluate(async () => { await window.voz.ligarMic(); window.voz.transmitir(true); });
    await dormir(500);
    const ouvidos = await Promise.all(sala.filter((_, i) => i !== 4).map((pg) => ouvido(pg, 2500)));
    p.ok(ouvidos.every((o) => o.cresceu[0] > 1e-4 && (o.cresceu[1] || 0) < 1e-6), 'os outros 9 ouvem o MC (e só ele)', `menor energia ${Math.min(...ouvidos.map((o) => o.cresceu[0])).toExponential(1)}`);
    const daSala = await Promise.all(sala.map((pg) => pg.evaluate(() => window.__sinal)));
    const total = daSala.reduce((n, x) => n + x.enviados, 0);
    console.log(`    sinalização pra sala inteira ligar: ${total} recados ao todo, ${Math.min(...daSala.map((x) => x.enviados))} a ${Math.max(...daSala.map((x) => x.enviados))} por aba, maior ${Math.max(...daSala.map((x) => x.maior))} bytes`);
    p.ok(daSala.every((x) => x.sdp.length === 9), 'cada aba mandou exatamente 9 descrições (uma por par, sem renegociar)');
    await Promise.all(sala.map((pg) => pg.evaluate(() => window.voz.sair())));
    await Promise.all(sala.map((pg) => pg.close()));
  }

  // ------------------------------------------------------------------
  p.titulo('15. rede barrada: os dois lados marcam falhou, continuam tentando cada vez mais devagar, sem piscar');
  {
    const [x1, x2] = await Promise.all(barrados.map((pg) => pg.evaluate(() => ({ linha: window.__linha, ois: window.__sinal.ois, agora: Math.round(performance.now() / 1000), vivas: window.__pcs.filter((pc) => pc.connectionState !== 'closed').length }))));
    console.log(`    x1 (oferta):   ${x1.linha.map(([t, e]) => `${t}s ${e}`).join(' → ')}; 'oi' em ${x1.ois.map(([t, n]) => `${t}s(n=${n})`).join(', ')}; agora ${x1.agora}s`);
    console.log(`    x2 (responde): ${x2.linha.map(([t, e]) => `${t}s ${e}`).join(' → ')}; 'oi' em ${x2.ois.map(([t, n]) => `${t}s(n=${n})`).join(', ')}`);
    const so = (l) => l.linha.map(([, e]) => e).join(' ');
    p.ok(so(x1) === '{"x2":"conectando"} {"x2":"falhou"}' && so(x2) === '{"x1":"conectando"} {"x1":"falhou"}', "os dois passam de 'conectando' pra 'falhou' uma vez só");
    p.ok(x1.linha[1][0] >= 11 && x1.linha[1][0] <= 16 && x2.linha[1][0] <= 17, 'em 12 a 14 s', `${x1.linha[1][0]} s e ${x2.linha[1][0]} s`);
    const novas = x1.ois.filter(([, n]) => n > 0).map(([t]) => t);
    p.ok(novas.length >= 2 && novas[1] - novas[0] >= 17, 'quem oferta tenta de novo com espera crescente (12 s, depois ~19 s, ~31 s… até 60 s)', novas.join(' s, ') + ' s');
    // os relógios das duas páginas começam quase juntos: resposta = 'oi' de x2 no mesmo segundo (±1) de um 'oi' de x1
    const respostas = x2.ois.filter(([, n]) => n > 0).map(([t]) => t);
    p.ok([0, 1].includes(x2.ois.length - x1.ois.length) && respostas.length === novas.length && respostas.every((t, i) => Math.abs(t - novas[i]) <= 1), 'quem responde só responde: não dispara tentativas próprias', `x1 mandou ${x1.ois.length} 'oi', x2 ${x2.ois.length}`);
    p.ok(x1.vivas <= 1 && x2.vivas <= 1, 'as tentativas antigas foram fechadas (no máximo uma ligação viva por lado)');
    await Promise.all(barrados.map((pg) => pg.close()));
  }

  p.titulo('console');
  p.ok(erros.length === 0, 'nenhum erro de página ou de console', erros.join(' || '));
  p.ok(!avisos.some((a) => /a=|candidate:|v=0/.test(a)), 'nenhum SDP ou candidato no console', `${avisos.length} avisos`);
  if (avisos.length) console.log('    avisos:', [...new Set(avisos)].join(' | '));
} catch (e) {
  p.ok(false, 'o roteiro quebrou', String((e && e.stack) || e));
} finally {
  await nav.close();
  await fechar();
}
process.exit(p.fim() ? 1 : 0);
