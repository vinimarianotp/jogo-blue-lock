// A sala do site (web/claude-web.js) com navegadores de verdade e corretor MQTT local.
// Cada "pessoa" é um contexto separado do Chromium. O corretor da porta 1886 não existe
// de propósito: a sala tem que funcionar com um corretor fora do ar.
// Uso: node tools/web/testa-sala.mjs
import { navegador, ok, ate, dormir, subirCorretor, subirPagina, clienteCru } from './comum.mjs';

// Ajudantes que rodam dentro da página de teste.
const ajudantes = () => {
  const T = (window.T = { salas: {} });
  T.entrar = async (nome) => {
    const room = await window.claude.use('room');
    const s = await room.join(nome);
    const reg = (T.salas[nome] = { s, mud: [], rec: [], con: [] });
    s.onPeers((c) => reg.mud.push({ em: Date.now(), joined: c.joined.map((p) => p.peer), updated: c.updated.map((p) => p.peer), left: c.left.map((p) => p.peer), n: c.peers.length, mesma: c.peers === s.peers() }));
    s.on('sinal', (m) => reg.rec.push({ ...m, em: Date.now() }));
    s.onConnection((v) => reg.con.push(v));
    return window.claude._interno.peer;
  };
  T.n = (nome) => T.salas[nome].s.peers().length;
  T.par = (nome, peer) => {
    const p = T.salas[nome].s.peers().find((x) => x.peer === peer);
    return p ? JSON.parse(JSON.stringify(p)) : null;
  };
  T.tentar = (promessa) => promessa.then(() => 'passou', (e) => (e && e.code) || 'erro sem code');
};
const pagina = (url) => {
  const portas = (url.searchParams.get('b') || '1885,1886').split(',');
  return `<!doctype html><meta charset="utf-8"><title>teste da sala</title>
<script>window.BDR_CONFIG = { brokers: ${JSON.stringify(portas.map((p) => `ws://localhost:${p}/mqtt`))} };</script>
<script src="/claude-web.js"></script>
<script>(${ajudantes})();</script>`;
};

let corretor = await subirCorretor(1885);
const reserva = await subirCorretor(1887);
const site = await subirPagina({ '/': pagina });
const b = await navegador();
const paginas = [];
const abrir = async (rotulo, consulta = '', relogioNaMao = false) => {
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  if (relogioNaMao) await p.clock.install(); // o tempo corre normal, mas o teste pode dar um salto nele
  p.rotulo = rotulo;
  p.avisos = [];
  p.erros = [];
  p.soquetes = [];
  p.on('websocket', (ws) => p.soquetes.push(ws));
  p.on('console', (m) => m.type() === 'warning' && p.avisos.push(m.text()));
  p.on('pageerror', (e) => p.erros.push(e.message));
  await p.goto(site.base + '/' + consulta);
  paginas.push(p);
  return p;
};
const S = 'teste-1';

try {
  console.log('— entrar e se enxergar');
  const A = await abrir('A');
  ok(await A.evaluate(async () => (await window.claude.use('qualquer-coisa')) === null && window.claude.web === true), 'capacidade desconhecida devolve null');
  ok(await A.evaluate(async () => {
    const r = await window.claude.use('room');
    return ['join', 'presence', 'peers', 'onPeers', 'emit', 'on', 'connected', 'onConnection'].every((k) => typeof r[k] === 'function') && r === (await window.claude.use('room')) && r.connected() === false;
  }), 'use("room") devolve o saguão com join/presence/peers/onPeers/emit/on/connected (sem conectar nada ainda)');
  let t0 = Date.now();
  const peerA = await A.evaluate((s) => window.T.entrar(s), S);
  ok(Date.now() - t0 < 2000, `join resolve em ${Date.now() - t0} ms com um dos dois corretores morto`);
  ok(await A.evaluate((s) => window.T.salas[s].s.connected() && window.T.salas[s].s.name === s, S), 'connected() é true com pelo menos um corretor; name é o nome da sala');
  const B = await abrir('B');
  t0 = Date.now();
  const peerB = await B.evaluate((s) => window.T.entrar(s), S);
  let ms = await ate(async () => (await A.evaluate((s) => window.T.n(s), S)) === 2 && (await B.evaluate((s) => window.T.n(s), S)) === 2, 2000);
  ok(ms >= 0, `A e B se enxergam em peers() ${Date.now() - t0} ms depois do B pedir pra entrar (< 2 s)`);
  ok(/^[a-z0-9]{16}$/.test(peerA) && /^[a-z0-9]{16}$/.test(peerB) && peerA !== peerB, 'cada aba tem seu peer de 16 caracteres');
  const forma = await A.evaluate((s) => {
    const sala = window.T.salas[s].s;
    const l = sala.peers();
    return { lista: JSON.parse(JSON.stringify(l)), congelado: Object.isFrozen(l) && l.every((p) => Object.isFrozen(p) && Object.isFrozen(p.presence)), mesma: sala.peers() === l };
  }, S);
  const euA = forma.lista.find((p) => p.peer === peerA);
  const outroA = forma.lista.find((p) => p.peer === peerB);
  ok(forma.congelado && forma.mesma, 'peers() é síncrono, congelado e devolve a mesma foto enquanto nada muda');
  ok(euA && euA.isMe && euA.sameTab && euA.by === null && euA.kind === 'viewer' && euA.guest === false && typeof euA.updatedAt === 'number', 'eu apareço na lista (isMe, sameTab, by null, viewer)');
  ok(outroA && !outroA.isMe && !outroA.sameTab && outroA.by === null && outroA.kind === 'viewer' && outroA.guest === false && JSON.stringify(outroA.presence) === '{}', 'o outro aparece com presença {} até publicar');
  const primeira = await A.evaluate((s) => new Promise((pronto) => {
    const sala = window.T.salas[s].s;
    let dentroDaChamada = true;
    let veio = null;
    const largar = sala.onPeers((c) => {
      veio = veio || { sinc: dentroDaChamada, joined: c.joined.length, n: c.peers.length, updated: c.updated.length, left: c.left.length, mesma: c.peers === sala.peers() };
    });
    dentroDaChamada = false;
    setTimeout(() => {
      largar();
      pronto(veio);
    }, 60);
  }), S);
  ok(primeira && !primeira.sinc && primeira.joined === 2 && primeira.n === 2 && primeira.updated === 0 && primeira.left === 0 && primeira.mesma, 'onPeers: a primeira entrega vem depois (não dentro da chamada), com todo mundo como joined');
  ok(await B.evaluate(({ s, peerA }) => window.T.salas[s].mud.some((m) => m.joined.includes(peerA)) && window.T.salas[s].mud.every((m) => m.mesma), { s: S, peerA }), 'onPeers avisou o B que o A chegou; change.peers === peers()');

  console.log('— presença');
  const meuAntes = await B.evaluate((s) => {
    window.euAntes = window.T.salas[s].s.peers().find((p) => p.isMe);
    return window.T.salas[s].mud.length;
  }, S);
  const mandou = await A.evaluate((s) => {
    const sala = window.T.salas[s].s;
    const t = Date.now();
    sala.presence({ n: 'Kaique', x: 1, fundo: { cor: ['a', 'b'] } });
    return { t, naHora: sala.peers().find((p) => p.isMe).presence.n };
  }, S);
  ok(mandou.naHora === 'Kaique', 'minha presença vale pra mim na hora, sem esperar a rede');
  ms = await ate(() => B.evaluate(({ s, peerA }) => (window.T.par(s, peerA) || { presence: {} }).presence.n === 'Kaique', { s: S, peerA }), 500, 5);
  // peers() já mostra na hora; o aviso do onPeers sai junto com o quadro (até ~16 ms depois)
  await ate(() => B.evaluate(({ s, peerA, de }) => window.T.salas[s].mud.slice(de).some((m) => m.updated.includes(peerA)), { s: S, peerA, de: meuAntes }), 500, 5);
  const chegou = await B.evaluate(({ s, peerA, de }) => window.T.salas[s].mud.slice(de).find((m) => m.updated.includes(peerA)), { s: S, peerA, de: meuAntes });
  ok(ms >= 0 && chegou && chegou.em - mandou.t < 500, `patch de presença chega no outro em ${chegou ? chegou.em - mandou.t : '?'} ms (< 500) e o onPeers conta como updated`);
  ok(chegou && chegou.joined.length === 0 && chegou.left.length === 0 && chegou.updated.length === 1, 'essa entrega traz só o A em updated');
  const parA = await B.evaluate(({ s, peerA }) => window.T.par(s, peerA), { s: S, peerA });
  ok(JSON.stringify(parA.presence) === JSON.stringify({ n: 'Kaique', x: 1, fundo: { cor: ['a', 'b'] } }) && parA.updatedAt >= mandou.t - 50, 'o objeto chega inteiro e updatedAt anda');
  ok(await B.evaluate((s) => window.T.salas[s].s.peers().find((p) => p.isMe) === window.euAntes, S), 'quem não mudou continua sendo o mesmo objeto (===) na foto nova');
  ok((await ate(() => A.evaluate(({ s, peerA }) => window.T.salas[s].mud.some((m) => m.updated.includes(peerA)), { s: S, peerA }), 500)) >= 0, 'o próprio A também recebe o updated dele');

  await A.evaluate((s) => window.T.salas[s].s.presence({ x: null, y: 2 }), S);
  ms = await ate(() => B.evaluate(({ s, peerA }) => {
    const p = window.T.par(s, peerA).presence;
    return !('x' in p) && p.y === 2 && p.n === 'Kaique';
  }, { s: S, peerA }), 500, 5);
  ok(ms >= 0, `null apaga a chave e o resto fica (merge), em ${ms} ms`);

  const limites = await A.evaluate(async (s) => {
    const sala = window.T.salas[s].s;
    const eu = () => sala.peers().find((p) => p.isMe).presence;
    const base = JSON.stringify({ ...eu(), g: '' }).length; // tudo ASCII: letras = bytes
    const r = {};
    r.grande = await window.T.tentar(sala.presence({ g: 'x'.repeat(5000) }));
    r.intacta = !('g' in eu());
    r.noLimite = await window.T.tentar(sala.presence({ g: 'x'.repeat(4096 - base) }));
    r.bytesNoLimite = new TextEncoder().encode(JSON.stringify(eu())).length;
    r.umAMais = await window.T.tentar(sala.presence({ g: 'x'.repeat(4097 - base) }));
    r.acentos = await window.T.tentar(sala.presence({ g: 'ã'.repeat(2060) })); // 2060 letras, 4120 bytes
    r.aindaNoLimite = eu().g.length === 4096 - base;
    r.naoObjeto = [await window.T.tentar(sala.presence('oi')), await window.T.tentar(sala.presence(null)), await window.T.tentar(sala.presence([1]))];
    const ciclo = {};
    ciclo.eu = ciclo;
    r.ciclo = await window.T.tentar(sala.presence({ ciclo }));
    return r;
  }, S);
  ok(limites.grande === 'invalid_argument' && limites.intacta, 'presença acima de 4 KiB rejeita invalid_argument e não é aplicada');
  ok(limites.noLimite === 'passou' && limites.bytesNoLimite === 4096 && limites.umAMais === 'invalid_argument' && limites.aindaNoLimite, 'exatos 4096 bytes passam; 4097 não');
  ok(limites.acentos === 'invalid_argument', 'o limite conta bytes UTF-8, não letras');
  ok(limites.naoObjeto.every((c) => c === 'invalid_argument') && limites.ciclo === 'invalid_argument', 'patch que não é objeto JSON rejeita (sem estourar)');
  ms = await ate(() => B.evaluate(({ s, peerA }) => (window.T.par(s, peerA).presence.g || '').length > 3900, { s: S, peerA }), 1000, 5);
  ok(ms >= 0, `presença de 4096 bytes atravessa a rede em ${ms} ms`);
  await A.evaluate((s) => window.T.salas[s].s.presence({ g: null }), S);

  console.log('— eventos (emit/on)');
  const sdp = 'v=0\r\no=- 4611731400430051336 2 IN IP4 127.0.0.1\r\n' + 'a=candidate:842163049 1 udp 1677729535 203.0.113.7 46154 typ srflx raddr 10.0.0.2 rport 46154 generation 0 ufrag Ef7q network-cost 999\r\n'.repeat(22);
  ok(sdp.length > 3000 && sdp.length < 3300, `texto de teste com ${sdp.length} letras (~3 KB, como um SDP)`);
  for (const [de, para, peerDe] of [[A, B, peerA], [B, A, peerB]]) {
    const antesDe = await de.evaluate((s) => window.T.salas[s].rec.length, S);
    const antesPara = await para.evaluate((s) => window.T.salas[s].rec.length, S);
    const t = await de.evaluate(({ s, sdp }) => {
      const agora = Date.now();
      window.T.salas[s].s.emit('sinal', { tipo: 'offer', sdp });
      return agora;
    }, { s: S, sdp });
    ms = await ate(() => para.evaluate(({ s, n }) => window.T.salas[s].rec.length > n, { s: S, n: antesPara }), 1000, 5);
    await dormir(250); // dá tempo de um repetido aparecer, se fosse aparecer
    const noOutro = await para.evaluate(({ s, n }) => window.T.salas[s].rec.slice(n), { s: S, n: antesPara });
    const emMim = await de.evaluate(({ s, n }) => window.T.salas[s].rec.slice(n), { s: S, n: antesDe });
    const m = noOutro[0];
    ok(noOutro.length === 1 && m.data.sdp === sdp && m.data.tipo === 'offer' && m.topic === 'sinal' && m.peer === peerDe && !m.isMe && !m.sameTab && m.by === null && m.kind === 'viewer', `${de.rotulo}→${para.rotulo}: 3 KB chegam inteiros, uma vez só, em ${m ? m.em - t : '?'} ms`);
    ok(emMim.length === 1 && emMim[0].data.sdp === sdp && emMim[0].peer === peerDe && emMim[0].isMe && emMim[0].sameTab, `${de.rotulo}: o meu emit volta pra mim (isMe, sameTab), uma vez só`);
  }
  const ev = await A.evaluate(async (s) => {
    const sala = window.T.salas[s].s;
    const r = {};
    r.topicoRuim = [await window.T.tentar(sala.emit('Sinal Ruim', 1)), await window.T.tentar(sala.emit('a/b', 1)), await window.T.tentar(sala.emit('', 1))];
    r.grande = await window.T.tentar(sala.emit('sinal', 'x'.repeat(20000)));
    r.funcao = await window.T.tentar(sala.emit('sinal', () => 1));
    let erroDoOn = null;
    const semEfeito = sala.on('tópico ruim', () => {}, (e) => (erroDoOn = e.code));
    r.semEfeito = typeof semEfeito === 'function' && typeof sala.on('sinal', 'não é função') === 'function';
    const vistos = [];
    const largar = sala.on('outro', (m) => vistos.push(m.data));
    await sala.emit('outro'); // sem dados
    await sala.emit('outro', 0);
    await new Promise((p) => setTimeout(p, 30));
    largar();
    largar();
    await sala.emit('outro', 'depois de largar');
    await new Promise((p) => setTimeout(p, 30));
    r.vistos = vistos;
    r.erroDoOn = erroDoOn;
    return r;
  }, S);
  ok(ev.topicoRuim.every((c) => c === 'invalid_argument') && ev.grande === 'invalid_argument' && ev.funcao === 'invalid_argument', 'emit com tópico inválido, dado grande demais ou que não é JSON rejeita invalid_argument');
  ok(ev.semEfeito && ev.erroDoOn === 'invalid_argument', 'on() nunca estoura: tópico inválido vai pro onError');
  ok(ev.vistos.length === 2 && ev.vistos[0] === undefined && ev.vistos[1] === 0, 'emit sem dados e com 0 chegam; depois de desligar o ouvinte não chega mais nada');

  console.log('— salas separadas');
  const S2 = 'teste-2.h';
  await A.evaluate((s) => window.T.entrar(s), S2);
  const C = await abrir('C');
  const peerC = await C.evaluate((s) => window.T.entrar(s), S2);
  await A.evaluate((s) => window.T.salas[s].s.presence({ so: 'na sala 2' }), S2);
  ms = await ate(() => C.evaluate(({ s, peerA }) => window.T.n(s) === 2 && (window.T.par(s, peerA) || { presence: {} }).presence.so === 'na sala 2', { s: S2, peerA }), 2000);
  ok(ms >= 0, 'C entrou em outra sala e enxerga o A lá');
  const recB = await B.evaluate((s) => window.T.salas[s].rec.length, S);
  await A.evaluate((s) => window.T.salas[s].s.emit('sinal', 'só pra sala 2'), S2);
  ms = await ate(() => C.evaluate((s) => window.T.salas[s].rec.some((m) => m.data === 'só pra sala 2'), S2), 1000, 5);
  await dormir(300);
  const mistura = {
    b: await B.evaluate(({ s, peerC }) => ({ n: window.T.n(s), c: window.T.par(s, peerC), rec: window.T.salas[s].rec.length, a: window.T.par(s, window.T.salas[s].s.peers().find((p) => !p.isMe).peer).presence }), { s: S, peerC }),
    c: await C.evaluate(({ s, peerB }) => ({ n: window.T.n(s), b: window.T.par(s, peerB) }), { s: S2, peerB }),
    a1: await A.evaluate((s) => window.T.salas[s].rec.filter((m) => m.data === 'só pra sala 2').length, S),
  };
  ok(ms >= 0 && mistura.b.rec === recB && mistura.a1 === 0, 'evento de uma sala não vaza pra outra');
  ok(mistura.b.n === 2 && mistura.b.c === null && mistura.c.n === 2 && mistura.c.b === null, 'quem está numa sala não aparece na outra');
  ok(mistura.b.a.n === 'Kaique' && !('so' in mistura.b.a), 'a presença é por sala');
  const nomes = await A.evaluate(async (s) => {
    const room = await window.claude.use('room');
    const r = {};
    r.mesma = (await room.join(s)) === window.T.salas[s].s;
    r.ruins = [];
    for (const n of ['', 'Com Maiuscula', '-comeca-errado', 'a'.repeat(49), 'tem espaço', 'a/b', 'a+b', '#', 42, null]) r.ruins.push(await window.T.tentar(room.join(n)));
    return r;
  }, S);
  ok(nomes.mesma, 'join() de um nome em que já estou devolve o mesmo objeto');
  ok(nomes.ruins.every((c) => c === 'invalid_argument'), 'nome de sala fora da regra rejeita invalid_argument');

  console.log('— saguão');
  const saguao = async (p, patch) => p.evaluate(async (patch) => {
    const room = await window.claude.use('room');
    window.saguaoMud = window.saguaoMud || [];
    if (!window.saguaoLigado) window.saguaoLigado = room.onPeers((c) => window.saguaoMud.push(c.peers.length));
    await room.presence(patch);
  }, patch);
  await saguao(A, { sala: 'abc12', n: 'A no saguão' });
  await saguao(B, { sala: 'abc12', n: 'B no saguão' });
  ms = await ate(async () => {
    const ver = (p) => p.evaluate(async () => (await window.claude.use('room')).peers().map((x) => x.presence.n).sort().join('|'));
    return (await ver(A)) === 'A no saguão|B no saguão' && (await ver(B)) === 'A no saguão|B no saguão';
  }, 2000);
  ok(ms >= 0, `o saguão (sala de nome fixo) também leva presença entre as abas, em ${ms} ms`);
  ok(await B.evaluate(({ s, peerA }) => window.T.par(s, peerA).presence.n === 'Kaique', { s: S, peerA }), 'e não se mistura com as salas com nome');

  console.log('— sair');
  let antes = await C.evaluate((s) => window.T.salas[s].mud.length, S2);
  const saiu = await A.evaluate(async (s) => {
    const sala = window.T.salas[s].s;
    await sala.leave();
    await sala.leave(); // de novo não faz mal
    return { n: sala.peers().length, con: sala.connected(), pres: await window.T.tentar(sala.presence({ a: 1 })), emit: await window.T.tentar(sala.emit('sinal', 1)) };
  }, S2);
  ms = await ate(() => C.evaluate((s) => window.T.n(s) === 1, S2), 1000, 5);
  ok(ms >= 0, `leave(): os outros tiram o peer em ${ms} ms (< 1 s)`);
  ok((await ate(() => C.evaluate(({ s, de, peerA }) => window.T.salas[s].mud.slice(de).some((m) => m.left.includes(peerA)), { s: S2, de: antes, peerA }), 500)) >= 0, 'onPeers conta como left');
  ok(saiu.n === 0 && saiu.con === false && saiu.pres === 'invalid_argument' && saiu.emit === 'invalid_argument', 'depois do leave() a sala velha não serve mais (chamadas rejeitam invalid_argument)');
  ok(await B.evaluate((s) => window.T.n(s) === 2, S), 'sair de uma sala não me tira das outras');
  await A.evaluate((s) => window.T.entrar(s), S2);
  ms = await ate(() => C.evaluate(({ s, peerA }) => window.T.n(s) === 2 && !!window.T.par(s, peerA), { s: S2, peerA }), 1000, 5);
  // espera o aviso de joined sair: entrar e sair dentro do mesmo quadro não conta nem como joined nem como left
  const msA = await ate(() => A.evaluate(({ s, peerC }) => window.T.n(s) === 2 && window.T.salas[s].mud.some((m) => m.joined.includes(peerC)), { s: S2, peerC }), 1000, 5);
  ok(ms >= 0 && msA >= 0, `entrar de novo na mesma sala funciona: C vê o A em ${ms} ms e o A reencontra o C em ${msA} ms`);

  await C.close();
  ms = await ate(() => A.evaluate((s) => window.T.n(s) === 1, S2), 1000, 5);
  ok(ms >= 0, `fechar a página: o tchau do pagehide tira o peer em ${ms} ms (< 1 s)`);
  ok((await ate(() => A.evaluate(({ s, peerC }) => window.T.salas[s].mud.some((m) => m.left.includes(peerC)), { s: S2, peerC }), 500)) >= 0, 'e o onPeers conta como left');

  console.log('— aba que morre sem avisar');
  const D = await abrir('D');
  const peerD = await D.evaluate((s) => window.T.entrar(s), S);
  ms = await ate(() => A.evaluate((s) => window.T.n(s) === 3, S), 2000);
  ok(ms >= 0, 'D entrou (3 na sala)');
  const cdp = await D.context().newCDPSession(D);
  t0 = Date.now();
  cdp.send('Page.crash').catch(() => {}); // derruba o processo da aba: não roda pagehide nenhum
  ms = await ate(() => A.evaluate((s) => window.T.n(s) === 2, S), 12000, 50);
  ok(ms >= 4500 && ms <= 9500, `aba morta sem tchau some pelo silêncio em ${(ms / 1000).toFixed(1)} s (~8 s, no máximo ~9)`);
  ok((await ate(() => A.evaluate(({ s, peerD }) => window.T.salas[s].mud.some((m) => m.left.includes(peerD)), { s: S, peerD }), 500)) >= 0, 'e o onPeers conta como left');

  console.log('— quem chega depois');
  const E = await abrir('E');
  t0 = Date.now();
  const peerE = await E.evaluate((s) => window.T.entrar(s), S);
  ms = await ate(() => E.evaluate(({ s, peerA, peerB }) => window.T.n(s) === 3 && (window.T.par(s, peerA) || { presence: {} }).presence.n === 'Kaique' && !!window.T.par(s, peerB), { s: S, peerA, peerB }), 2000, 5);
  ok(ms >= 0 && ms < 1000, `a terceira aba, chegando tarde, já enxerga as duas (com a presença delas) ${ms} ms depois de entrar (< 1 s)`);
  ms = await ate(async () => (await A.evaluate((s) => window.T.n(s), S)) === 3 && (await B.evaluate((s) => window.T.n(s), S)) === 3, 1000);
  ok(ms >= 0, 'e as duas enxergam a terceira');

  console.log('— aparelho que dorme e acorda (o relógio pula 1 minuto)');
  const H = await abrir('H', '', true);
  const peerH = await H.evaluate((s) => window.T.entrar(s), S);
  ms = await ate(async () => (await H.evaluate((s) => window.T.n(s), S)) === 4 && (await B.evaluate((s) => window.T.n(s), S)) === 4, 2000);
  ok(ms >= 0, 'H entrou (4 na sala)');
  await dormir(300);
  const deH = await H.evaluate((s) => window.T.salas[s].mud.length, S);
  const deB = await B.evaluate((s) => window.T.salas[s].mud.length, S);
  await H.clock.fastForward(60000); // como fechar a tampa do notebook por 1 minuto
  const logoDepois = await H.evaluate((s) => ({ n: window.T.n(s), con: window.T.salas[s].s.connected() }), S);
  ok(logoDepois.n === 4, 'ao acordar ninguém é dado como fora só porque o relógio pulou');
  ms = await ate(() => H.evaluate((s) => window.T.salas[s].s.connected(), S), 3000, 10);
  const histH = await H.evaluate((s) => window.T.salas[s].con.join(), S);
  ok(ms >= 0 && histH === 'true,false,true', `a conexão fica em dúvida até o corretor responder ao ping, e volta (${histH.replaceAll(',', ' → ')}, ${ms} ms)`);
  await dormir(5000); // passa da carência: se alguém fosse sumir, já teria sumido
  const acordou = await H.evaluate(({ s, de }) => ({ n: window.T.n(s), left: window.T.salas[s].mud.slice(de).flatMap((m) => m.left) }), { s: S, de: deH });
  ok(acordou.n === 4 && acordou.left.length === 0, 'e 5 s depois a sala segue inteira, sem nenhum left de mentira');
  ok(await B.evaluate(({ s, de, peerH }) => window.T.n(s) === 4 && !window.T.salas[s].mud.slice(de).some((m) => m.left.includes(peerH) || m.joined.includes(peerH)), { s: S, de: deB, peerH }), 'pros outros o H nunca saiu');

  console.log('— sem sala nenhuma, as conexões são devolvidas');
  const abertos = () => H.soquetes.filter((w) => !w.isClosed() && w.url().includes(':1885')).length;
  ok(abertos() === 1, 'em sala: uma conexão aberta com o corretor vivo');
  await H.evaluate((s) => window.T.salas[s].s.leave(), S);
  ms = await ate(() => B.evaluate((s) => window.T.n(s) === 3, S), 1000, 5);
  ok(ms >= 0, 'H saiu da única sala em que estava');
  await dormir(600);
  ok(abertos() === 1, 'logo depois de sair a conexão ainda fica (pode vir outra sala)');
  await H.clock.fastForward(31000);
  ms = await ate(() => abertos() === 0, 2000, 20);
  ok(ms >= 0, '30 s sem sala nenhuma: a conexão com o corretor é fechada');
  const totalAntes = H.soquetes.length;
  await H.clock.fastForward(40000);
  await dormir(1500);
  ok(H.soquetes.length === totalAntes, 'e ninguém fica tentando reconectar à toa');
  await H.evaluate((s) => window.T.entrar(s), S);
  ms = await ate(async () => (await H.evaluate((s) => window.T.n(s), S)) === 4 && (await B.evaluate((s) => window.T.n(s), S)) === 4, 2000);
  ok(ms >= 0 && abertos() === 1, `entrar de novo religa tudo sozinho (${ms} ms)`);
  await H.close();
  ms = await ate(() => B.evaluate((s) => window.T.n(s) === 3, S), 1000, 5);
  ok(ms >= 0, 'H fechou a aba (3 na sala)');

  console.log('— o que passa no fio (um cliente MQTT cru, de fora, olhando e escrevendo)');
  const SF = 'teste-fio';
  const FALSO = 'falsopeer0000001';
  const cru = await clienteCru(1885);
  await cru.assinar(`bdr1/${SF}/#`);
  const Wp = await abrir('W');
  const peerW = await Wp.evaluate((s) => window.T.entrar(s), SF);
  const doW = (de = 0) => cru.recebidos.slice(de).filter((m) => m.topico === `bdr1/${SF}/p/${peerW}`).map((m) => JSON.parse(m.corpo));
  ms = await ate(() => doW().length >= 1, 1000, 10);
  const ola = doW()[0];
  ok(ms >= 0 && ola && ola.h === 1 && typeof ola.s === 'number' && JSON.stringify(ola.p) === '{}', `ao entrar: bdr1/<sala>/p/<peer> com {"s","p","h":1} (${JSON.stringify(ola)})`);
  let corte = cru.recebidos.length;
  await Wp.evaluate((s) => window.T.salas[s].s.presence({ n: 'W', v: 1 }), SF);
  ms = await ate(() => doW(corte).length >= 1, 1000, 5);
  const cheia = doW(corte)[0];
  ok(ms >= 0 && cheia && cheia.s > ola.s && JSON.stringify(cheia.p) === '{"n":"W","v":1}' && !('h' in cheia), `ao mudar: a presença inteira com {"s","p"}, s maior (${JSON.stringify(cheia)})`);
  corte = cru.recebidos.length;
  await dormir(6600);
  const batidas = doW(corte);
  ok(batidas.length >= 2 && batidas.length <= 3 && batidas.every((m) => m.s === cheia.s && Object.keys(m).join() === 's'), `parado: só o sinal de vida {"s"} a cada ~2,5 s, sem repetir o objeto (${batidas.length} em 6,6 s)`);

  corte = cru.recebidos.length;
  await Wp.evaluate(async (s) => {
    const sala = window.T.salas[s].s;
    for (let i = 1; i <= 20; i++) sala.presence({ rajada: i }); // 20 mudanças no mesmo instante
    await new Promise((p) => setTimeout(p, 300));
    for (let i = 1; i <= 60; i++) {
      sala.presence({ cursor: i }); // e 60 seguidas, uma a cada 10 ms
      await new Promise((p) => setTimeout(p, 10));
    }
  }, SF);
  await dormir(300);
  const rajada = doW(corte).filter((m) => m.p);
  const daRajada = rajada.filter((m) => !('cursor' in m.p));
  const doCursor = rajada.filter((m) => 'cursor' in m.p);
  const porSegundo = doCursor.length / ((cru.recebidos.filter((m) => m.corpo.includes('"cursor":')).pop().em - cru.recebidos.find((m) => m.corpo.includes('"cursor":')).em) / 1000);
  ok(daRajada.length === 1 && daRajada[0].p.rajada === 20, `20 mudanças no mesmo instante viram 1 publicação, com o valor final (${daRajada.length})`);
  ok(doCursor.length >= 5 && doCursor.length < 60 && porSegundo <= 17 && doCursor[doCursor.length - 1].p.cursor === 60, `60 mudanças em sequência saem a no máximo ~15 por segundo (${doCursor.length} publicações, ${porSegundo.toFixed(1)}/s) e a última leva o valor final`);
  ok(rajada.every((m, i) => i === 0 || m.s > rajada[i - 1].s), 'cada publicação nova tem s maior que a anterior');
  await Wp.evaluate((s) => window.T.salas[s].s.presence({ rajada: null, cursor: null }), SF);
  await dormir(150);

  corte = cru.recebidos.length;
  const pedidos = (alvo, de) => cru.recebidos.slice(de).filter((m) => m.topico === `bdr1/${SF}/q/${alvo}`);
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":5}');
  ms = await ate(() => pedidos(FALSO, corte).length >= 1, 1000, 5);
  ok(ms >= 0 && pedidos(FALSO, corte)[0].corpo === '' && (await Wp.evaluate((s) => window.T.n(s), SF)) === 1, `sinal de vida de um peer desconhecido: a aba pede a presença em bdr1/<sala>/q/<peer> (${ms} ms) e ainda não o lista`);
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":5,"p":{"n":"Falso"}}');
  ms = await ate(() => Wp.evaluate(({ s, f }) => (window.T.par(s, f) || { presence: {} }).presence.n === 'Falso', { s: SF, f: FALSO }), 1000, 5);
  ok(ms >= 0, 'chegou a presença inteira: agora ele aparece');
  await dormir(1050);
  corte = cru.recebidos.length;
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":6}'); // a mudança nº 6 "se perdeu" no caminho
  ms = await ate(() => pedidos(FALSO, corte).length >= 1, 1000, 5);
  ok(ms >= 0 && (await Wp.evaluate(({ s, f }) => window.T.par(s, f).presence.n, { s: SF, f: FALSO })) === 'Falso', `sinal de vida com s maior que o conhecido (mudança perdida): pede de novo (${ms} ms)`);
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":6,"p":{"n":"Falso 2"}}');
  ms = await ate(() => Wp.evaluate(({ s, f }) => window.T.par(s, f).presence.n === 'Falso 2', { s: SF, f: FALSO }), 1000, 5);
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":4,"p":{"n":"velho"}}');
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":6,"p":{"n":"repetido"}}');
  await dormir(150);
  ok(ms >= 0 && (await Wp.evaluate(({ s, f }) => window.T.par(s, f).presence.n, { s: SF, f: FALSO })) === 'Falso 2', 'e se atualiza; mensagem com s antigo ou repetido não muda nada');

  corte = cru.recebidos.length;
  cru.publicar(`bdr1/${SF}/q/${peerW}`, '');
  ms = await ate(() => doW(corte).some((m) => m.p), 1000, 5);
  const republicada = doW(corte).find((m) => m.p) || {};
  ok(ms >= 0 && JSON.stringify(republicada.p) === '{"n":"W","v":1}' && republicada.s > cheia.s && !('h' in republicada), `pedido em q/<meu peer>: republico a presença inteira (${ms} ms)`);

  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":7,"x":1}');
  ms = await ate(() => Wp.evaluate((s) => window.T.n(s) === 1, SF), 1000, 5);
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":6,"p":{"n":"eco atrasado"}}');
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":7}');
  await dormir(200);
  ok(ms >= 0 && (await Wp.evaluate((s) => window.T.n(s), SF)) === 1, 'tchau {"s","x":1}: some na hora, e eco atrasado (s menor ou igual) não o traz de volta');
  corte = cru.recebidos.length;
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '{"s":9,"p":{"n":"voltei"},"h":1}');
  ms = await ate(() => Wp.evaluate(({ s, f }) => (window.T.par(s, f) || { presence: {} }).presence.n === 'voltei', { s: SF, f: FALSO }), 1000, 5);
  const respondeu = await ate(() => doW(corte).some((m) => m.p), 1000, 5);
  ok(ms >= 0 && respondeu >= 0, 'voltou com s maior e "h":1: entra de novo, e eu me reapresento pra ele');
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, '');
  ms = await ate(() => Wp.evaluate((s) => window.T.n(s) === 1, SF), 1000, 5);
  ok(ms >= 0, 'tchau de corpo vazio também vale');

  for (const lixo of ['isto não é json', '[1,2,3]', '{"s":"texto","p":{}}', '{"p":{"n":"sem s"}}', '{"s":3,"p":{"g":"' + 'x'.repeat(5000) + '"}}', 'null', '{"s":1e999,"p":{}}', '{"s":-1,"p":{}}', '{"s":1.5,"p":{}}']) cru.publicar(`bdr1/${SF}/p/${FALSO}`, lixo);
  cru.publicar(`bdr1/${SF}/p/PEER-INVALIDO`, '{"s":1,"p":{}}');
  cru.publicar(`bdr1/${SF}/p/${FALSO}/a-mais`, '{"s":1,"p":{}}');
  cru.publicar(`bdr1/${SF}/z/${FALSO}`, '{"s":1,"p":{}}');
  cru.publicar(`bdr1/${SF}/e/sinal`, 'lixo');
  cru.publicar(`bdr1/${SF}/e/sinal`, '{"f":"PEER-INVALIDO","n":1,"d":1}');
  cru.publicar(`bdr1/${SF}/e/sinal`, `{"f":"${peerW}","n":999999,"d":"fingindo ser a própria aba"}`);
  await dormir(250);
  ok((await Wp.evaluate((s) => window.T.n(s), SF)) === 1 && (await Wp.evaluate((s) => window.T.salas[s].rec.length, SF)) === 0 && Wp.erros.length === 0, 'lixo no fio (JSON quebrado, peer inválido, presença gigante, tópico estranho) é ignorado sem erro');
  const comPresencaArray = '{"s":20,"p":[1,2]}';
  cru.publicar(`bdr1/${SF}/p/${FALSO}`, comPresencaArray);
  ms = await ate(() => Wp.evaluate(({ s, f }) => JSON.stringify((window.T.par(s, f) || {}).presence) === '{}', { s: SF, f: FALSO }), 1000, 5);
  ok(ms >= 0, 'presença que não é objeto vira {}');

  corte = cru.recebidos.length;
  await Wp.evaluate((s) => window.T.salas[s].s.emit('sinal', { a: 1, texto: 'ação' }), SF);
  ms = await ate(() => cru.recebidos.slice(corte).some((m) => m.topico === `bdr1/${SF}/e/sinal`), 1000, 5);
  const evento = JSON.parse((cru.recebidos.slice(corte).find((m) => m.topico === `bdr1/${SF}/e/sinal`) || { corpo: '{}' }).corpo);
  ok(ms >= 0 && evento.f === peerW && typeof evento.n === 'number' && JSON.stringify(evento.d) === '{"a":1,"texto":"ação"}' && Object.keys(evento).join() === 'f,n,d', `emit(): bdr1/<sala>/e/<tópico> com {"f","n","d"} (${JSON.stringify(evento)})`);
  const recW = await Wp.evaluate((s) => window.T.salas[s].rec.length, SF);
  for (let i = 0; i < 3; i++) cru.publicar(`bdr1/${SF}/e/sinal`, `{"f":"${FALSO}","n":41,"d":"de fora"}`);
  cru.publicar(`bdr1/${SF}/e/sinal`, `{"f":"${FALSO}","n":42}`);
  await ate(() => Wp.evaluate(({ s, n }) => window.T.salas[s].rec.length >= n + 2, { s: SF, n: recW }), 1000, 5);
  await dormir(150);
  const deFora = await Wp.evaluate(({ s, n }) => window.T.salas[s].rec.slice(n).map((m) => [m.peer, m.data === undefined ? 'sem dados' : m.data, m.isMe]), { s: SF, n: recW });
  ok(JSON.stringify(deFora) === JSON.stringify([[FALSO, 'de fora', false], [FALSO, 'sem dados', false]]), 'evento vindo do fio: entregue uma vez por (f, n), mesmo publicado três vezes');
  corte = cru.recebidos.length;
  await Wp.evaluate((s) => window.T.salas[s].s.leave(), SF);
  ms = await ate(() => doW(corte).some((m) => m.x === 1), 1000, 5);
  const adeus = doW(corte).find((m) => m.x === 1);
  ok(ms >= 0 && adeus.s > cheia.s && !('p' in adeus), `leave(): tchau {"s","x":1} com s maior que todos os anteriores (${JSON.stringify(adeus)})`);
  cru.fechar();
  await Wp.close();

  console.log('— corretor cai e volta');
  antes = await B.evaluate((s) => window.T.salas[s].rec.length, S);
  await corretor.matar();
  t0 = Date.now();
  ms = await ate(async () => !(await A.evaluate((s) => window.T.salas[s].s.connected(), S)) && !(await B.evaluate((s) => window.T.salas[s].s.connected(), S)), 3000);
  ok(ms >= 0, `corretor morto: connected() vira false em ${ms} ms`);
  const fora = await A.evaluate(async (s) => {
    const sala = window.T.salas[s].s;
    const n = window.T.salas[s].rec.length;
    const r = { pres: await window.T.tentar(sala.presence({ fora: 'mudei sem rede' })), emit: await window.T.tentar(sala.emit('sinal', 'perdido')) };
    await new Promise((p) => setTimeout(p, 100));
    r.eco = window.T.salas[s].rec.length - n;
    return r;
  }, S);
  ok(fora.pres === 'passou' && fora.emit === 'passou' && fora.eco === 0, 'sem rede: presence() guarda pra depois; emit() resolve mas o recado se perde (sem eco)');
  await dormir(9500 - (Date.now() - t0));
  ok((await A.evaluate((s) => window.T.n(s), S)) === 3 && (await B.evaluate((s) => window.T.n(s), S)) === 3, 'sem rede por 9,5 s ninguém é dado como fora (a lista congela em vez de esvaziar)');
  corretor = await subirCorretor(1885);
  t0 = Date.now();
  ms = await ate(async () => (await A.evaluate((s) => window.T.salas[s].s.connected(), S)) && (await B.evaluate((s) => window.T.salas[s].s.connected(), S)) && (await E.evaluate((s) => window.T.salas[s].s.connected(), S)), 40000, 50);
  ok(ms >= 0, `corretor de volta: todos reconectam sozinhos em ${(ms / 1000).toFixed(1)} s`);
  ms = await ate(() => B.evaluate(({ s, peerA }) => (window.T.par(s, peerA) || { presence: {} }).presence.fora === 'mudei sem rede', { s: S, peerA }), 3000, 10);
  ok(ms >= 0, `a presença mudada durante a queda chega sozinha depois da volta (${ms} ms)`);
  await dormir(4500); // passa da carência: quem não reapareceu já teria sido tirado
  const depois = [await A.evaluate((s) => window.T.n(s), S), await B.evaluate((s) => window.T.n(s), S), await E.evaluate((s) => window.T.n(s), S)];
  ok(depois.join() === '3,3,3', 'os três continuam se enxergando depois da volta');
  const tPatch = await B.evaluate((s) => {
    const t = Date.now();
    window.T.salas[s].s.presence({ voltei: t });
    return t;
  }, S);
  ms = await ate(() => A.evaluate(({ s, peerB, t }) => (window.T.par(s, peerB) || { presence: {} }).presence.voltei === t, { s: S, peerB, t: tPatch }), 500, 5);
  ok(ms >= 0, `e um patch novo volta a propagar rápido (${ms} ms)`);
  ok(!(await B.evaluate((s) => window.T.salas[s].rec.slice(-3).some((m) => m.data === 'perdido'), S)), 'o emit feito sem rede não aparece depois (não fica em fila)');
  const con = await A.evaluate((s) => window.T.salas[s].con, S);
  ok(con.join() === 'true,false,true', `onConnection contou a história: ${con.join(' → ')}`);
  const esperados = (p) => p.avisos.filter((a) => a.startsWith('[sala]'));
  ok(esperados(A).length === 2 && esperados(A).filter((a) => a.includes(':1886')).length === 1 && esperados(A).filter((a) => a.includes(':1885')).length === 1, `um console.warn por queda de corretor, e só (${esperados(A).length} na aba A, que viu duas quedas)`);
  ok(esperados(E).length === 2, 'idem na aba E');
  void peerE;

  console.log('— três corretores (um morto): sem repetido e sem depender de um só');
  const S3 = 'teste-3';
  const F = await abrir('F', '?b=1885,1886,1887');
  const G = await abrir('G', '?b=1885,1886,1887');
  const peerF = await F.evaluate((s) => window.T.entrar(s), S3);
  await G.evaluate((s) => window.T.entrar(s), S3);
  ms = await ate(async () => (await F.evaluate((s) => window.T.n(s), S3)) === 2 && (await G.evaluate((s) => window.T.n(s), S3)) === 2, 2000);
  ok(ms >= 0, 'F e G se enxergam por dois corretores vivos');
  await dormir(700); // deixa os dois corretores conectarem nas duas abas
  const deG = await G.evaluate((s) => window.T.salas[s].mud.length, S3);
  await F.evaluate(async (s) => {
    const sala = window.T.salas[s].s;
    for (let i = 0; i < 25; i++) await sala.emit('sinal', i);
    await sala.presence({ rodada: 1 });
  }, S3);
  await ate(() => G.evaluate((s) => window.T.salas[s].rec.length >= 25, S3), 2000);
  await dormir(400);
  const rep = await G.evaluate(({ s, de, peerF }) => ({ rec: window.T.salas[s].rec.map((m) => m.data), upd: window.T.salas[s].mud.slice(de).filter((m) => m.updated.includes(peerF)).length }), { s: S3, de: deG, peerF });
  ok(rep.rec.join() === Array.from({ length: 25 }, (_, i) => i).join(), `25 eventos publicados em dois corretores chegam 25 vezes, na ordem (chegaram ${rep.rec.length})`);
  ok(rep.upd === 1, `uma mudança de presença vira um updated só, não um por corretor (${rep.upd})`);
  await corretor.matar();
  await dormir(1200);
  const semUm = await F.evaluate((s) => ({ con: window.T.salas[s].s.connected(), hist: window.T.salas[s].con.join() }), S3);
  ok(semUm.con && semUm.hist === 'true', 'matar um dos dois corretores vivos nem pisca o connected()');
  const tF = await F.evaluate(async (s) => {
    const t = Date.now();
    window.T.salas[s].s.presence({ rodada: t });
    window.T.salas[s].s.emit('sinal', 'pelo que sobrou');
    return t;
  }, S3);
  ms = await ate(() => G.evaluate(({ s, peerF, t }) => window.T.par(s, peerF).presence.rodada === t && window.T.salas[s].rec.some((m) => m.data === 'pelo que sobrou'), { s: S3, peerF, t: tF }), 500, 5);
  ok(ms >= 0, `presença e evento seguem chegando pelo corretor que sobrou (${ms} ms)`);
  await dormir(9000);
  ok((await F.evaluate((s) => window.T.n(s), S3)) === 2 && (await G.evaluate((s) => window.T.n(s), S3)) === 2, 'e 9 s depois ninguém foi dado como fora');

  for (const p of paginas) if (!p.isClosed() && p.rotulo !== 'D') ok(p.erros.length === 0, `aba ${p.rotulo}: nenhum erro solto na página${p.erros.length ? ': ' + p.erros.join(' | ') : ''}`);
} catch (e) {
  ok(false, 'o roteiro parou no meio: ' + (e && e.stack ? e.stack : e));
} finally {
  await b.close();
  site.fechar();
  await corretor.matar();
  await reserva.matar();
}
console.log(process.exitCode ? '\nSALA: TEM FALHA' : '\nSALA: tudo certo');
