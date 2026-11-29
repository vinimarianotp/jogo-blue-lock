// Ditado, voz e IA do site (web/claude-web.js) com dublês no lugar dos serviços de verdade:
// um webkitSpeechRecognition e um speechSynthesis de mentira, postos pela página de teste
// antes do claude-web.js, e a API do Gemini respondida pelo page.route (o Google não é
// alcançável daqui). O que se confere é o contrato que o jogo usa (dictation.d.ts,
// tts.d.ts e sample.d.ts). Uso: node tools/web/testa-voz-ia.mjs
import { navegador, ok, ate, dormir, subirPagina } from './comum.mjs';
import { dubles, semNada } from './dubles.mjs';

// Ajudantes do teste, depois do claude-web.js.
const ajudantes = () => {
  const T = (window.T = { estados: [], parciais: [], finais: [], fala: [] });
  T.codigo = (promessa) => promessa.then((v) => ({ passou: true, valor: v === undefined ? null : v }), (e) => ({ code: e && e.code, reason: e && e.reason, message: e && e.message, text: e && e.text, simples: !!e && Object.getPrototypeOf(e) === Object.prototype }));
  T.ligarDitado = async () => {
    const d = (T.d = await window.claude.use('dictation'));
    d.onState((e) => T.estados.push(e.reason ? e.state + ':' + e.reason : e.state));
    d.onPartial((e) => T.parciais.push(e.text));
    d.onFinal((e) => T.finais.push(e.text));
    // o microfone abre no clique, sem esperar nada antes
    document.getElementById('mic').addEventListener('click', () => {
      window.dentroDoClique = true;
      T.inicio = T.codigo(d.start(T.opcoes === undefined ? { language: 'pt-BR' } : T.opcoes));
      window.dentroDoClique = false;
    });
  };
  T.ligarFala = async () => {
    const f = (T.f = await window.claude.use('tts'));
    f.onState((e) => T.fala.push(e.reason ? e.state + ':' + e.reason : e.state));
  };
  T.ia = async (entrada, opc, json) => {
    const s = await window.claude.use('sample');
    const textos = [];
    let dentro = true;
    const o = opc === 'cru' ? undefined : { ...(opc || {}), onText: (u) => textos.push({ ...u, sinc: dentro }) };
    const p = json ? s.json(entrada, o) : s(entrada, o);
    dentro = false;
    const r = await T.codigo(p);
    r.textos = textos.slice();
    await new Promise((x) => setTimeout(x, 20));
    r.textosDepois = textos.length - r.textos.length;
    return r;
  };
};

const pagina = (antes) => `<!doctype html><meta charset="utf-8"><title>teste de voz e IA</title>
<button id="mic">mic</button>
<script>(${antes})();</script>
<script src="/claude-web.js"></script>
<script>(${ajudantes})();</script>`;

const site = await subirPagina({ '/': pagina(dubles), '/sem': pagina(semNada) });
const b = await navegador();
const CHAVE = 'AIzaSyTESTE-chave_de_mentira_0123456789';

try {
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  const console_ = [];
  const erros = [];
  p.on('console', (m) => console_.push(m.type() + ': ' + m.text()));
  p.on('pageerror', (e) => erros.push(e.message));
  await p.goto(site.base + '/');

  // ==================================================================== ditado
  console.log('— ditado (Web Speech API de mentira)');
  await p.evaluate(() => window.T.ligarDitado());
  ok(await p.evaluate(() => ['start', 'stop', 'active', 'onPartial', 'onFinal', 'onState'].every((k) => typeof window.T.d[k] === 'function') && window.T.d.active() === false), 'use("dictation") devolve start/stop/active/onPartial/onFinal/onState');
  await p.click('#mic');
  const ch = await p.evaluate(() => window.FalsoReconhecedor.chamadas[0]);
  ok(ch && ch.noClique === true, 'start() abre o reconhecedor dentro do próprio clique (síncrono)');
  ok(ch && ch.lang === 'pt-BR' && ch.continuous === true && ch.interimResults === true, 'com lang pt-BR, continuous e interimResults ligados');
  ok((await p.evaluate(() => window.T.estados.join())) === 'starting' && (await p.evaluate(() => window.T.d.active())), 'estado "starting" na hora, active() já é true');
  let r = await p.evaluate(() => window.T.inicio);
  ok(r.passou && (await p.evaluate(() => window.T.estados.join())) === 'starting,listening', 'a promessa do start() resolve quando passa a "listening"');
  ok((await p.evaluate(() => window.T.codigo(window.T.d.start()))).passou && (await p.evaluate(() => window.FalsoReconhecedor.todos.length)) === 1, 'start() de novo, já ouvindo, resolve na hora sem abrir outro reconhecedor');

  await p.evaluate(() => {
    window.mic().interino('cheguei na');
    window.mic().interino('cheguei na batalha');
  });
  ok((await p.evaluate(() => window.T.parciais.join('|'))) === 'cheguei na|cheguei na batalha' && (await p.evaluate(() => window.T.finais.length)) === 0, 'onPartial recebe o palpite ao vivo, cada um no lugar do anterior');
  await p.evaluate(() => window.mic().final('Cheguei na batalha.'));
  ok((await p.evaluate(() => JSON.stringify(window.T.finais))) === '["Cheguei na batalha."]', 'onFinal recebe o trecho fechado (o primeiro sem espaço na frente)');
  ok((await p.evaluate(() => window.T.parciais[window.T.parciais.length - 1])) === '', 'e o onPartial vai pra "" quando a frase fecha');
  await p.evaluate(() => {
    window.mic().interino(' com o flow');
    window.mic().final(' com o   flow afiado');
  });
  ok((await p.evaluate(() => JSON.stringify(window.T.finais))) === '["Cheguei na batalha."," com o flow afiado"]', 'o trecho seguinte já vem com UM espaço na frente, pronto pra emendar');

  // o navegador encerra sozinho por silêncio: religa sem a página perceber
  await p.evaluate(() => window.mic().silencio());
  let ms = await ate(() => p.evaluate(() => window.FalsoReconhecedor.todos.length === 2 && !!window.mic()), 2000, 10);
  ok(ms >= 0, `o navegador encerrou por silêncio e o ditado religou sozinho (${ms} ms)`);
  ok((await p.evaluate(() => window.T.estados.join())) === 'starting,listening', 'sem a página ver nenhuma mudança de estado (no-speech não é erro)');
  await p.evaluate(() => {
    window.mic().interino('terceiro');
    window.mic().final('terceiro verso');
  });
  ok((await p.evaluate(() => JSON.stringify(window.T.finais))) === '["Cheguei na batalha."," com o flow afiado"," terceiro verso"]', 'depois de religar: nada repetido, e o resultado nº 0 da sessão nova não se confunde com o da antiga');
  await dormir(1100); // sessão que durou mais de 1 s religa na hora
  const tSil = Date.now();
  await p.evaluate(() => window.mic().silencio());
  ms = await ate(() => p.evaluate(() => window.FalsoReconhecedor.todos.length === 3 && !!window.mic()), 1000, 5);
  ok(ms >= 0 && Date.now() - tSil < 200, `sessão longa religa sem intervalo (${ms} ms)`);
  ok(await p.evaluate(() => window.FalsoReconhecedor.chamadas.every((c) => c.lang === 'pt-BR' && c.continuous && c.interimResults)), 'as sessões religadas mantêm idioma e modo contínuo');

  // stop(): as últimas palavras chegam antes do idle
  await p.evaluate(() => window.mic().interino('quarto verso sem fechar'));
  r = await p.evaluate(async () => {
    const antes = window.T.finais.length;
    const pronto = window.T.d.stop();
    const logoDepois = { estado: window.T.estados[window.T.estados.length - 1], ativo: window.T.d.active() };
    await pronto;
    return { logoDepois, finaisNaVolta: window.T.finais.slice(antes), estados: window.T.estados.join(), ativo: window.T.d.active() };
  });
  ok(r.logoDepois.estado === 'finishing' && r.logoDepois.ativo, 'stop() passa por "finishing"');
  ok(JSON.stringify(r.finaisNaVolta) === '[" quarto verso sem fechar"]', 'e só resolve depois de entregar as últimas palavras no onFinal');
  ok(r.estados === 'starting,listening,finishing,idle:stopped' && !r.ativo, 'termina em idle com reason "stopped"; active() volta a false');
  ok((await p.evaluate(() => window.T.codigo(window.T.d.stop()))).passou, 'stop() parado resolve na hora');
  await dormir(400);
  ok((await p.evaluate(() => window.FalsoReconhecedor.todos.length)) === 3, 'depois do stop() não religa mais');

  // palpite pendurado que o navegador não fechou: vale como dito
  await p.evaluate(() => {
    window.T.estados.length = 0;
    window.micNaoFecha = true;
  });
  await p.click('#mic');
  await p.evaluate(() => window.T.inicio);
  await p.evaluate(() => window.mic().interino('quinto verso'));
  await p.evaluate(() => window.T.d.stop());
  ok((await p.evaluate(() => window.T.finais[window.T.finais.length - 1])) === ' quinto verso' && (await p.evaluate(() => window.T.parciais[window.T.parciais.length - 1])) === '', 'palpite que sobrou no fim da sessão vira trecho final (nenhuma palavra some)');
  await p.evaluate(() => (window.micNaoFecha = false));

  // onState registrado no meio: recebe o estado atual logo em seguida
  await p.click('#mic');
  await p.evaluate(() => window.T.inicio);
  r = await p.evaluate(() => new Promise((pronto) => {
    const visto = [];
    let dentro = true;
    const largar = window.T.d.onState((e) => visto.push({ state: e.state, sinc: dentro }));
    dentro = false;
    setTimeout(() => {
      largar();
      pronto(visto);
    }, 30);
  }));
  ok(r.length === 1 && r[0].state === 'listening' && r[0].sinc === false, 'onState registrado com o ditado no ar recebe o estado atual logo depois de voltar');

  // erro no meio da sessão: encerra de vez, com o motivo
  await p.evaluate(() => {
    window.T.estados.length = 0;
    window.mic().morrer('not-allowed');
  });
  await dormir(450);
  ok((await p.evaluate(() => window.T.estados.join())) === 'idle:not_granted' && !(await p.evaluate(() => !!window.mic())), 'microfone bloqueado no meio: idle com reason "not_granted", sem religar');

  // erros na largada
  for (const [modo, codigo] of [['not-allowed', 'not_granted'], ['service-not-allowed', 'not_granted'], ['language-not-supported', 'unavailable'], ['network', 'upstream_error'], ['audio-capture', 'upstream_error']]) {
    await p.evaluate((modo) => {
      window.T.estados.length = 0;
      window.modoDoMic = modo;
    }, modo);
    await p.click('#mic');
    r = await p.evaluate(() => window.T.inicio);
    const estados = await p.evaluate(() => window.T.estados.join());
    ok(r.code === codigo && r.simples && estados === 'starting,idle:' + codigo, `erro "${modo}" do navegador → start() rejeita { code: "${codigo}" } e o estado volta a idle com esse motivo`);
  }
  await p.evaluate(() => (window.modoDoMic = 'ok'));

  // stop() no meio da abertura
  await p.evaluate(() => (window.T.estados.length = 0));
  await p.click('#mic');
  await p.evaluate(() => window.T.d.stop());
  r = await p.evaluate(() => window.T.inicio);
  ok(r.code === 'stopped' && (await p.evaluate(() => window.T.estados.join())) === 'starting,idle:stopped', 'stop() durante a abertura: o start() rejeita "stopped"');

  // religar em falso várias vezes seguidas: desiste em vez de ficar em laço
  await p.evaluate(() => (window.T.estados.length = 0));
  await p.click('#mic');
  await p.evaluate(() => window.T.inicio);
  for (let i = 0; i < 6; i++) {
    const tinha = await ate(() => p.evaluate(() => !!window.mic()), 3000, 20);
    if (tinha < 0) break;
    await p.evaluate(() => window.mic().silencio());
  }
  ms = await ate(() => p.evaluate(() => !window.T.d.active()), 3000, 20);
  ok(ms >= 0 && (await p.evaluate(() => window.T.estados.join())) === 'starting,listening,idle:upstream_error', 'sessões morrendo na largada 5 vezes seguidas: desiste com "upstream_error" (não fica em laço)');

  r = await p.evaluate(async () => [await window.T.codigo(window.T.d.start({ language: 42 })), await window.T.codigo(window.T.d.start({ language: 'português do Brasil' })), await window.T.codigo(window.T.d.start('pt-BR'))]);
  ok(r.every((x) => x.code === 'invalid_argument') && !(await p.evaluate(() => window.T.d.active())), 'language inválida rejeita invalid_argument sem abrir nada');
  await p.evaluate(() => (window.T.opcoes = null));
  await p.click('#mic');
  await p.evaluate(() => window.T.inicio);
  ok((await p.evaluate(() => window.FalsoReconhecedor.chamadas.pop().lang)) === 'pt-BR', 'sem language, o padrão é pt-BR');
  await p.evaluate(() => window.T.d.stop());

  // ======================================================================= voz
  console.log('— voz (speechSynthesis de mentira)');
  await p.evaluate(() => window.T.ligarFala());
  ok(await p.evaluate(() => ['speak', 'stop', 'onState'].every((k) => typeof window.T.f[k] === 'function')), 'use("tts") devolve speak/stop/onState');
  r = await p.evaluate(async () => {
    const promessa = window.T.codigo(window.T.f.speak('Cheguei na batalha com o flow afiado\nTeu verso é fraco, tá todo enferrujado', { rate: 1.15 }));
    await new Promise((x) => setTimeout(x, 120));
    const antes = { fila: window.falso.fila.length + (window.falso.atual ? 1 : 0), estados: window.T.fala.join() };
    window.falso.chegarVozes(window.VOZES); // a lista de vozes chega atrasada, como no Chrome
    const fim = await promessa;
    return { antes, fim, faladas: window.falso.faladas.splice(0), estados: window.T.fala.join() };
  });
  ok(r.antes.fila === 0 && r.antes.estados === 'starting', 'sem lista de vozes ainda: espera o voiceschanged em "starting"');
  ok(r.faladas.length === 2 && r.faladas[0].texto === 'Cheguei na batalha com o flow afiado' && r.faladas[1].texto === 'Teu verso é fraco, tá todo enferrujado', 'fala os versos na ordem, um trecho por linha');
  ok(r.faladas.every((f) => f.voz === 'Google português do Brasil' && f.lang === 'pt-BR'), 'escolhe a voz pt-BR quando existe');
  ok(r.faladas.every((f) => f.rate === 1.15), 'respeita o rate pedido');
  ok(r.fim.passou && typeof r.fim.valor.playedMs === 'number' && r.fim.valor.playedMs >= 60, `speak() resolve quando terminou de falar ({ playedMs: ${r.fim.passou && r.fim.valor.playedMs} })`);
  ok(r.estados === 'starting,speaking,idle:completed', 'onState: starting → speaking → idle (completed)');

  // um speak novo toma o lugar do que estava no ar
  r = await p.evaluate(async () => {
    window.T.fala.length = 0;
    window.falso.duracao = 400;
    const cancelAntes = window.falso.cancelamentos;
    const primeira = window.T.codigo(window.T.f.speak('Primeira fala, bem comprida\ncom segunda linha'));
    await new Promise((x) => setTimeout(x, 60));
    window.falso.duracao = 30;
    const segunda = window.T.codigo(window.T.f.speak('Fala nova'));
    const a = await primeira;
    const b2 = await segunda;
    return { a, b: b2, faladas: window.falso.faladas.splice(0).map((f) => f.texto), cancelou: window.falso.cancelamentos - cancelAntes, estados: window.T.fala.join() };
  });
  ok(r.a.code === 'stopped' && r.a.reason === 'replaced' && r.a.simples, 'speak() novo: a fala anterior rejeita { code: "stopped", reason: "replaced" }');
  ok(r.b.passou && r.faladas.join('|') === 'Fala nova' && r.cancelou >= 1, 'a anterior é cancelada e só a nova é falada até o fim');
  ok(r.estados === 'starting,speaking,idle:replaced,starting,speaking,idle:completed', 'onState conta a troca: … idle (replaced) → starting → speaking → idle (completed)');

  // stop()
  r = await p.evaluate(async () => {
    window.T.fala.length = 0;
    window.falso.duracao = 400;
    const fala = window.T.codigo(window.T.f.speak('Vou ser cortado no meio'));
    await new Promise((x) => setTimeout(x, 60));
    const parou = await window.T.codigo(window.T.f.stop());
    const a = await fala;
    window.falso.duracao = 30;
    await new Promise((x) => setTimeout(x, 30));
    return { a, parou, faladas: window.falso.faladas.splice(0).length, estados: window.T.fala.join(), paradoDeNovo: await window.T.codigo(window.T.f.stop()) };
  });
  ok(r.a.code === 'stopped' && r.a.reason === 'stopped' && r.parou.passou && r.faladas === 0, 'stop() corta a fala: a promessa do speak() rejeita { code: "stopped", reason: "stopped" }');
  ok(r.estados === 'starting,speaking,idle:stopped' && r.paradoDeNovo.passou, 'estado volta a idle (stopped); stop() em silêncio resolve');

  // erros
  for (const [erro, codigo, motivo] of [['synthesis-failed', 'upstream_error', 'upstream_error'], ['not-allowed', 'no_gesture', 'not_granted'], ['voice-unavailable', 'unavailable', 'unavailable'], ['audio-busy', 'busy', 'interrupted']]) {
    r = await p.evaluate(async (erro) => {
      window.T.fala.length = 0;
      window.falso.erro = erro;
      const a = await window.T.codigo(window.T.f.speak('isso não vai sair'));
      return { a, estados: window.T.fala.join() };
    }, erro);
    ok(r.a.code === codigo && r.a.simples && r.estados === 'starting,idle:' + motivo, `erro "${erro}" do navegador → speak() rejeita { code: "${codigo}" }, idle (${motivo})`);
  }
  r = await p.evaluate(async () => {
    window.T.fala.length = 0;
    const invalidos = [await window.T.codigo(window.T.f.speak('')), await window.T.codigo(window.T.f.speak('   \n ')), await window.T.codigo(window.T.f.speak(123)), await window.T.codigo(window.T.f.speak('oi', { language: 7 }))];
    const rapido = await window.T.codigo(window.T.f.speak('rápido demais', { rate: 9 }));
    const ingles = await window.T.codigo(window.T.f.speak('hello there', { language: 'en-US', rate: 'x' }));
    const linhas = await window.T.codigo(window.T.f.speak([{ text: 'linha um' }, { text: 'line two', language: 'en-US', rate: 0.2 }]));
    return { invalidos, rapido, ingles, linhas, faladas: window.falso.faladas.splice(0), estados: window.T.fala.join() };
  });
  ok(r.invalidos.every((x) => x.code === 'invalid_argument'), 'speak() sem texto (ou com language que não é texto) rejeita invalid_argument');
  ok(r.rapido.passou && r.faladas[0].rate === 1.5 && r.faladas[1].rate === 1 && r.faladas[1].voz === 'Samantha' && r.faladas[1].lang === 'en-US', 'rate fora da faixa é trazido pra 0,7–1,5 (inválido vira 1); language troca a voz');
  ok(r.linhas.passou && r.faladas[2].voz === 'Google português do Brasil' && r.faladas[3].voz === 'Samantha' && r.faladas[3].rate === 0.7, 'lista de linhas: cada uma com sua língua e seu ritmo');

  // ======================================================================== IA
  console.log('— IA (Gemini respondido pelo page.route)');
  const pedidos = [];
  let roteiro = () => ({ status: 200, corpo: {} });
  const resposta = (texto, fim = 'STOP') => ({ candidates: [{ content: { role: 'model', parts: [{ text: texto }] }, finishReason: fim }] });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
  await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const modelo = (/models\/([^:/?]+)/.exec(req.url()) || [])[1];
    pedidos.push({ url: req.url(), metodo: req.method(), cabecalhos: req.headers(), corpo: req.postDataJSON(), modelo });
    const x = roteiro({ modelo, n: pedidos.length });
    if (x.demora) await dormir(x.demora);
    if (x.abortar) return route.abort();
    await route.fulfill({ status: x.status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(x.corpo ?? {}) }).catch(() => {});
  });

  ok(await p.evaluate(async () => window.claude.temChaveIA() === false && (await window.claude.use('sample')) === null), 'sem chave guardada: temChaveIA() é false e use("sample") devolve null');
  r = await p.evaluate((chave) => ({ guardou: window.claude.guardarChaveIA('  ' + chave + ' \n'), bruto: localStorage.getItem('bdr:gemini'), tem: window.claude.temChaveIA() }), CHAVE);
  ok(r.guardou === true && r.bruto === JSON.stringify(CHAVE) && r.tem, 'guardarChaveIA() grava em bdr:gemini como texto JSON (sem os espaços das pontas)');
  ok(await p.evaluate(async () => {
    const s = await window.claude.use('sample');
    return typeof s === 'function' && typeof s.json === 'function' && typeof s.limits === 'function' && s === (await window.claude.use('sample')) && (await s.limits()).maxPromptBytes === 262144;
  }), 'com chave: use("sample") devolve a função, com .json e .limits');

  // 404 no primeiro modelo → cai pro segundo
  const VERSOS = 'Cheguei na batalha com o flow afiado\nTeu verso é fraco, tá todo enferrujado\n\nJURADO: 7, boa métrica.';
  roteiro = ({ modelo }) => (modelo === 'gemini-flash-latest' ? { status: 404, corpo: { error: { code: 404, status: 'NOT_FOUND' } } } : { status: 200, corpo: resposta(VERSOS) });
  r = await p.evaluate(() => window.T.ia('Responda na rima: salve'));
  ok(r.passou && r.valor.text === VERSOS && r.valor.truncated === false, 'sample(texto) resolve { text, truncated: false }');
  ok(pedidos.length === 2 && pedidos[0].modelo === 'gemini-flash-latest' && pedidos[1].modelo === 'gemini-2.5-flash', '404 no primeiro modelo: tenta o seguinte da lista');
  ok(pedidos.every((q) => q.url === `https://generativelanguage.googleapis.com/v1beta/models/${q.modelo}:generateContent` && q.metodo === 'POST'), 'POST em /v1beta/models/<modelo>:generateContent, sem nada a mais no endereço');
  ok(pedidos.every((q) => q.cabecalhos['x-goog-api-key'] === CHAVE && !q.url.includes(CHAVE) && !q.url.includes('key=') && !JSON.stringify(q.corpo).includes(CHAVE)), 'a chave vai só no cabeçalho x-goog-api-key (nunca no endereço nem no corpo)');
  ok(JSON.stringify(pedidos[1].corpo) === JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Responda na rima: salve' }] }] }) && /application\/json/.test(pedidos[1].cabecalhos['content-type']), 'o texto vira um turno "user" em contents');
  ok(r.textos.length === 1 && r.textos[0].text === VERSOS && r.textos[0].delta === VERSOS && r.textos[0].sinc === false && r.textosDepois === 0, 'onText é chamado uma vez, com { text, delta } inteiros, antes de resolver (nunca dentro da chamada nem depois)');

  pedidos.length = 0;
  r = await p.evaluate(() => window.T.ia([{ role: 'user', content: 'Regras: responda curto.' }, { role: 'user', content: 'oi' }, { role: 'assistant', content: 'e aí' }, { role: 'user', content: 'manda a rima' }], 'cru'));
  ok(r.passou && pedidos.length === 1 && pedidos[0].modelo === 'gemini-2.5-flash', 'o modelo que funcionou fica lembrado: a chamada seguinte vai direto nele');
  ok(JSON.stringify(pedidos[0].corpo.contents) === JSON.stringify([{ role: 'user', parts: [{ text: 'Regras: responda curto.\n\noi' }] }, { role: 'model', parts: [{ text: 'e aí' }] }, { role: 'user', parts: [{ text: 'manda a rima' }] }]), 'lista de turnos: assistant vira "model" e turnos seguidos do mesmo lado viram um');

  // sample.json: leitura tolerante
  const NOTA = { flow: 7, rima: 6, punchline: 5, fatality: 0, comentario: 'Boa métrica, faltou golpe final.' };
  for (const [nome, texto] of [['resposta inteira', JSON.stringify(NOTA)], ['dentro de uma cerca de código', 'Aqui está:\n```json\n' + JSON.stringify(NOTA, null, 2) + '\n```\nEspero ter ajudado.'], ['com uma frase antes e outra depois', 'Segue a avaliação: ' + JSON.stringify(NOTA) + ' Valeu!']]) {
    pedidos.length = 0;
    roteiro = () => ({ status: 200, corpo: resposta(texto) });
    r = await p.evaluate(() => window.T.ia('Avalie <verso>\num\ndois\n</verso>', null, true));
    ok(r.passou && JSON.stringify(r.valor) === JSON.stringify(NOTA), `sample.json: JSON como ${nome}`);
  }
  ok(pedidos[0].corpo.generationConfig && pedidos[0].corpo.generationConfig.responseMimeType === 'application/json', 'sample.json pede resposta em JSON pro modelo (responseMimeType)');
  roteiro = () => ({ status: 200, corpo: resposta('Não consigo avaliar isso agora, foi mal.') });
  r = await p.evaluate(() => window.T.ia('Avalie', null, true));
  ok(r.code === 'invalid_json' && r.text === 'Não consigo avaliar isso agora, foi mal.' && r.simples, 'sample.json sem JSON na resposta rejeita { code: "invalid_json", text: resposta crua }');
  roteiro = () => ({ status: 200, corpo: resposta('{"flow":7,"rima":', 'MAX_TOKENS') });
  r = await p.evaluate(() => window.T.ia('Avalie', null, true));
  const cortado = await p.evaluate(() => window.T.ia('Escreva muito'));
  ok(r.code === 'invalid_json' && r.text === '{"flow":7,"rima":' && cortado.passou && cortado.valor.truncated === true, 'resposta cortada no limite: sample() avisa truncated: true e sample.json rejeita invalid_json');

  // erros HTTP
  for (const [status, codigo] of [[429, 'rate_limited'], [400, 'not_granted'], [401, 'not_granted'], [403, 'not_granted'], [500, 'upstream_error'], [503, 'upstream_error']]) {
    pedidos.length = 0;
    roteiro = () => ({ status, corpo: { error: { code: status, message: 'API key not valid. Please pass a valid API key.', status: 'X' } } });
    r = await p.evaluate(() => window.T.ia('oi'));
    ok(r.code === codigo && r.simples && pedidos.length === 1 && r.textos.length === 0, `HTTP ${status} → rejeita { code: "${codigo}" } (sem tentar outro modelo)`);
  }
  pedidos.length = 0;
  roteiro = () => ({ status: 404, corpo: {} });
  r = await p.evaluate(() => window.T.ia('oi'));
  ok(r.code === 'upstream_error' && pedidos.map((q) => q.modelo).join() === 'gemini-2.5-flash,gemini-flash-latest,gemini-2.0-flash', '404 em todos: tentou os três modelos (o lembrado primeiro) e rejeita upstream_error');
  roteiro = () => ({ abortar: true });
  r = await p.evaluate(() => window.T.ia('oi'));
  ok(r.code === 'upstream_error', 'rede caiu no meio → upstream_error');
  roteiro = () => ({ status: 200, corpo: { candidates: [{ finishReason: 'SAFETY' }] } });
  r = await p.evaluate(() => window.T.ia('oi'));
  const vazio = await (async () => {
    roteiro = () => ({ status: 200, corpo: resposta('  \n') });
    return p.evaluate(() => window.T.ia('oi'));
  })();
  roteiro = () => ({ status: 200, corpo: { promptFeedback: { blockReason: 'SAFETY' } } });
  const bloqueado = await p.evaluate(() => window.T.ia('oi'));
  ok(r.code === 'refused' && bloqueado.code === 'refused' && vazio.code === 'empty_completion', 'recusa do modelo → "refused"; resposta em branco → "empty_completion"');
  roteiro = () => ({ status: 200, corpo: { candidates: [{ content: { parts: [{ text: 'rascunho interno', thought: true }, { text: 'Parte 1. ' }, { text: 'Parte 2.' }] }, finishReason: 'STOP' }] } });
  r = await p.evaluate(() => window.T.ia('oi'));
  ok(r.passou && r.valor.text === 'Parte 1. Parte 2.', 'junta as partes de texto da resposta e pula o "pensamento" do modelo');

  // cancelar
  pedidos.length = 0;
  roteiro = () => ({ demora: 400, status: 200, corpo: resposta('tarde demais') });
  r = await p.evaluate(async () => {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 80);
    const t = Date.now();
    const x = await window.T.ia('oi', { signal: ctl.signal });
    x.ms = Date.now() - t;
    const ja = new AbortController();
    ja.abort();
    x.jaAbortado = await window.T.ia('oi', { signal: ja.signal });
    const mesmoBloco = new AbortController();
    const s = await window.claude.use('sample');
    const pm = window.T.codigo(s('oi', { signal: mesmoBloco.signal }));
    mesmoBloco.abort();
    x.mesmoBloco = await pm;
    return x;
  });
  await dormir(450);
  ok(r.code === 'cancelled' && r.ms < 300 && r.textos.length === 0 && r.textosDepois === 0, `signal abortado no meio → rejeita "cancelled" na hora (${r.ms} ms), sem onText`);
  ok(r.jaAbortado.code === 'cancelled' && r.mesmoBloco.code === 'cancelled' && pedidos.length === 1, 'signal já abortado (ou abortado no mesmo bloco da chamada) → "cancelled" sem mandar nada');

  // pedidos malformados: nada sai da página
  pedidos.length = 0;
  roteiro = () => ({ status: 200, corpo: resposta('ok') });
  r = await p.evaluate(async () => {
    const s = await window.claude.use('sample');
    const c = window.T.codigo;
    return {
      req: [await c(s('')), await c(s('   ')), await c(s()), await c(s({ prompt: 'oi' })), await c(s([])), await c(s([{ role: 'system', content: 'x' }])), await c(s([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }])), await c(s([{ role: 'user', content: '' }])), await c(s('oi', 'opções')), await c(s('oi', { signal: new AbortController() })), await c(s('oi', { onText: 'x' })), await c(s.json(''))],
      grande: await c(s('x'.repeat(262145))),
      imagens: await c(s('oi', { images: [new Blob(['x'])] })),
      ferramentas: await c(s('oi', { tools: [] })),
    };
  });
  ok(r.req.every((x) => x.code === 'invalid_request' && x.simples), 'input vazio, turnos tortos ou options errado rejeitam invalid_request');
  ok(r.grande.code === 'prompt_too_large' && r.imagens.code === 'images_unavailable' && r.ferramentas.code === 'tools_unavailable' && pedidos.length === 0, 'texto acima de 256 KiB → prompt_too_large; images/tools → *_unavailable; nada disso sai da página');

  // chave crua (sem JSON), chave trocada e chave apagada
  pedidos.length = 0;
  r = await p.evaluate(async () => {
    localStorage.setItem('bdr:gemini', 'AIzaCRUA-sem-aspas-123456');
    const tem = window.claude.temChaveIA();
    const x = await window.T.ia('oi');
    return { tem, passou: x.passou };
  });
  ok(r.tem && r.passou && pedidos[0].cabecalhos['x-goog-api-key'] === 'AIzaCRUA-sem-aspas-123456', 'chave guardada como texto cru (sem JSON) também vale, e é lida na hora de cada chamada');
  r = await p.evaluate(async () => {
    const s = await window.claude.use('sample');
    const x = { lixo: [] };
    for (const v of ['{"chave":"objeto"}', '""', '"tem espaço no meio"', '123456789012']) {
      localStorage.setItem('bdr:gemini', v);
      x.lixo.push(window.claude.temChaveIA());
    }
    x.apagou = window.claude.guardarChaveIA('');
    x.bruto = localStorage.getItem('bdr:gemini');
    x.tem = window.claude.temChaveIA();
    x.use = await window.claude.use('sample');
    x.chamada = await window.T.codigo(s('oi'));
    return x;
  });
  ok(r.lixo.every((v) => v === false), 'valor guardado que não é uma chave (objeto, vazio, com espaço, número) conta como sem chave');
  ok(r.apagou === true && r.bruto === null && r.tem === false && r.use === null && r.chamada.code === 'not_granted' && pedidos.length === 1, 'guardarChaveIA("") apaga: use("sample") volta a null e a função antiga rejeita not_granted sem chamar o Google');

  const tudo = console_.join('\n') + erros.join('\n');
  ok(!tudo.includes(CHAVE) && !tudo.includes('AIzaCRUA'), 'a chave não aparece em nenhuma linha do console');
  ok(erros.length === 0, 'nenhum erro solto na página' + (erros.length ? ': ' + erros.join(' | ') : ''));
  const ruido = console_.filter((l) => !l.startsWith('error: Failed to load resource'));
  ok(ruido.length === 0, 'o claude-web.js não escreve nada no console' + (ruido.length ? ': ' + ruido.join(' | ') : ''));

  // ======================================================= navegador sem nada
  console.log('— navegador sem reconhecimento nem voz');
  const q = await ctx.newPage();
  const errosQ = [];
  q.on('pageerror', (e) => errosQ.push(e.message));
  await q.goto(site.base + '/sem');
  r = await q.evaluate(async () => ({ d: await window.claude.use('dictation'), f: await window.claude.use('tts'), s: await window.claude.use('sample'), room: !!(await window.claude.use('room')), outro: await window.claude.use('db') }));
  ok(r.d === null && r.f === null, 'sem SpeechRecognition e sem speechSynthesis: use("dictation") e use("tts") devolvem null');
  ok(r.s === null && r.room === true && r.outro === null && errosQ.length === 0, 'e o resto segue: sample null (sem chave), room disponível, nada estoura');
} catch (e) {
  ok(false, 'o roteiro parou no meio: ' + (e && e.stack ? e.stack : e));
} finally {
  await b.close();
  site.fechar();
}
console.log(process.exitCode ? '\nVOZ E IA: TEM FALHA' : '\nVOZ E IA: tudo certo');
