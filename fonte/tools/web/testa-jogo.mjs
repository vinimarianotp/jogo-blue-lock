// O JOGO de verdade (site/, sem mexer em nada) rodando em cima do web/claude-web.js:
// três pessoas em três navegadores separados, sala pelo corretor MQTT local, versos
// "falados" pelo reconhecedor de mentira e o Jurado IA respondido pelo page.route.
// É um teste de fumaça: confere que o caminho inteiro fecha, não cada regra do jogo
// (isso é com tools/fluxo-online.mjs, no simulador). Uso: node tools/web/testa-jogo.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { navegador, ok, ate, dormir, subirCorretor, subirPagina } from './comum.mjs';
import { dubles } from './dubles.mjs';

const pasta = fileURLToPath(new URL('../../site/', import.meta.url));
const reset = ':root{color-scheme:light}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}';
// A mesma montagem do site publicado: o claude-web.js entra antes do jogo.
const pagina = () => {
  const corpo = readFileSync(pasta + 'index.html', 'utf8').replace('<script type="module" src="js/app.js"></script>', '<script src="web/claude-web.js"></script>\n<script type="module" src="js/app.js"></script>');
  if (!corpo.includes('web/claude-web.js')) throw new Error('não achei onde encaixar o claude-web.js no index.html');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${reset}</style>
<script>window.BDR_CONFIG = { brokers: ['ws://localhost:1885/mqtt', 'ws://localhost:1886/mqtt'], ice: [] };</script>
<script>(${dubles})();</script></head><body>${corpo}</body></html>`;
};

const corretor = await subirCorretor(1885);
const site = await subirPagina({ '/': pagina, '/index.html': pagina }, pasta);
const b = await navegador();
const erros = [];
const CHAVE = 'AIzaSyTESTE-chave_de_mentira_0123456789';
const NOTA = { flow: 8, rima: 7, punchline: 6, fatality: 5, comentario: 'Chegou pesado, rimou encaixado.' };
const pedidosIA = [];

const abrir = async (rotulo, comChave = false) => {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  if (comChave) await ctx.addInitScript((chave) => localStorage.setItem('bdr:gemini', JSON.stringify(chave)), CHAVE);
  await ctx.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    pedidosIA.push({ rotulo, url: req.url(), chave: req.headers()['x-goog-api-key'], corpo: req.postDataJSON() });
    await route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n' + JSON.stringify(NOTA) + '\n```' }] }, finishReason: 'STOP' }] }) });
  });
  const p = await ctx.newPage();
  p.rotulo = rotulo;
  // o corretor morto de propósito e o microfone que não existe aqui não contam como erro do jogo
  p.on('console', (m) => m.type() === 'error' && !/WebSocket connection|ERR_CONNECTION_REFUSED/.test(m.text()) && erros.push(`[${rotulo}] ${m.text()}`));
  p.on('pageerror', (e) => erros.push(`[${rotulo}] PAGEERROR ${e.message}`));
  return p;
};
const entrar = async (p, nome, papel) => {
  await p.fill('#entrada-nome', nome);
  await p.locator('.papel-op', { hasText: papel }).first().click();
  await p.locator('form button[type=submit]').click();
};
/** "Fala" na vez: toca no microfone (se ainda não está no ar) e dita cada verso pelo reconhecedor de mentira. */
const falar = async (p, versos) => {
  await p.waitForSelector('.mic-botao, .passar-botao', { timeout: 8000 });
  if (await p.locator('.mic-botao').count()) await p.locator('.mic-botao').click();
  const no_ar = await ate(() => p.evaluate(() => !!window.mic()), 3000);
  if (no_ar < 0) throw new Error('o reconhecedor não abriu no toque do microfone');
  for (const v of versos) {
    await p.evaluate((t) => {
      window.mic().interino(t.slice(0, 10));
      window.mic().final(t);
    }, v);
    await dormir(300);
  }
};

try {
  console.log('— três pessoas, três navegadores, uma sala');
  const A = await abrir('A', true);
  await A.goto(site.base + '/');
  await A.waitForFunction(() => window.__bdrNoAr === true || document.querySelector('.principal-cta'), null, { timeout: 10000 });
  ok(await A.evaluate(() => window.claude.web === true && typeof window.claude.use === 'function'), 'o jogo subiu com o window.claude do site');
  await A.getByRole('button', { name: 'Criar sala' }).click();
  await entrar(A, 'Kaique', 'Os dois');
  await A.waitForSelector('.codigo', { timeout: 8000 });
  const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
  ok(/^[a-z0-9]{5}$/.test(codigo), 'sala criada: ' + codigo);
  await A.waitForSelector('text=Começar batalha', { timeout: 8000 });
  ok(true, 'A virou dono da sala');
  const B = await abrir('B');
  await B.goto(site.base + '/#sala-' + codigo);
  await entrar(B, 'Bia', 'Batalhador');
  const C = await abrir('C');
  await C.goto(site.base + '/#sala-' + codigo);
  await entrar(C, 'Juiz Zé', 'Jurado');
  await B.waitForSelector('text=Esperando Kaique começar', { timeout: 9000 });
  await C.waitForSelector('text=Esperando Kaique começar', { timeout: 9000 });
  ok(true, 'B e C acharam a sala pelo código e seguem o dono');
  for (const p of [A, B, C]) await p.waitForFunction(() => document.querySelectorAll('.pessoa').length === 3, null, { timeout: 5000 }).catch(() => {});
  ok((await A.locator('.pessoa').count()) === 3 && (await B.locator('.pessoa').count()) === 3 && (await C.locator('.pessoa').count()) === 3, 'os três se veem na lista');
  ok((await A.getByText('reconectando').count()) + (await B.getByText('reconectando').count()) === 0, 'ninguém aparece como "reconectando" (um corretor morto não atrapalha)');

  await A.getByText('+ Entrar no time A').click();
  await B.getByText('+ Entrar no time B').click();
  await A.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 5000 });
  await C.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 5000 });
  ok(true, 'times formados (o desejo de cada um viaja pela presença até o dono)');
  await A.getByRole('button', { name: /Começar batalha/ }).click();
  for (const p of [A, B, C]) await p.waitForSelector('.arena', { timeout: 6000 });
  ok(true, 'os três entraram no palco');

  console.log('— a vez: verso falado, lido por todos');
  const daVez = async () => {
    for (let t = 0; t < 80; t++) {
      for (const p of [A, B]) if (await p.locator('.mic-botao, .passar-botao').count()) return p;
      await dormir(250);
    }
    throw new Error('ninguém recebeu o microfone');
  };
  let mc = await daVez();
  await falar(mc, ['Cheguei na batalha com o coração', 'Minha rima é pura emoção']);
  await C.waitForFunction(() => document.querySelectorAll('.letreiro .verso').length === 2, null, { timeout: 5000 }).catch(() => {});
  ok((await C.locator('.letreiro .verso').count()) === 2, `o jurado lê os 2 versos que o MC ${mc.rotulo} falou`);
  ok((await C.locator('.letreiro mark').count()) >= 1, 'e a rima vem marcada');
  const outro = mc === A ? B : A;
  ok((await outro.locator('.letreiro .verso').count()) === 2, 'o adversário também lê');
  await C.locator('.reacoes button').first().click();
  await mc.locator('.passar-botao').click();
  await mc.waitForSelector('.passar-botao', { state: 'detached', timeout: 6000 });
  mc = await daVez();
  await falar(mc, ['Respondo na lata, sem enrolação']);
  await mc.locator('.passar-botao').click();
  await C.waitForSelector('.voto-cartas', { timeout: 8000 });
  ok(true, 'depois das duas vezes o jurado recebe as cartas de voto');

  console.log('— Jurado IA (Gemini de mentira) pelo dono da sala');
  await C.waitForSelector('.voto-ia em', { timeout: 8000 }).catch(() => {});
  ok((await C.locator('.voto-ia em').count()) >= 1, 'a ficha do Jurado IA chega pro jurado humano');
  ok(pedidosIA.length >= 1 && pedidosIA.every((q) => q.rotulo === 'A' && q.chave === CHAVE && !q.url.includes(CHAVE)), `só o dono chamou a IA (${pedidosIA.length} chamada(s)), com a chave dele no cabeçalho`);
  ok(pedidosIA.length >= 1 && /<verso>/.test(pedidosIA[0].corpo.contents[0].parts[0].text) && pedidosIA[0].corpo.generationConfig.responseMimeType === 'application/json', 'o pedido leva o verso e pede JSON');
  await C.locator('.voto-cartas .btn').first().click();
  await A.waitForSelector('text=vai pra', { timeout: 8000 });
  ok(true, 'round fechado com o voto do jurado');

  console.log('— o dono fecha a aba');
  await A.close();
  const assumiu = await ate(async () => (await B.getByText('Sortear times').count()) + (await C.getByText('Sortear times').count()) + (await B.getByRole('button', { name: /Pular|Encerrar/ }).count()) + (await C.getByRole('button', { name: /Pular|Encerrar/ }).count()) > 0, 15000, 250);
  ok(assumiu >= 0, `alguém assumiu a sala ${(assumiu / 1000).toFixed(1)} s depois do dono sair`);
  ok((await B.locator('.arena').count()) + (await C.locator('.arena').count()) === 2, 'e a batalha segue de onde estava');

  ok(erros.length === 0, erros.length ? 'erros no console:\n' + [...new Set(erros)].join('\n') : 'sem erros no console');
} catch (e) {
  ok(false, 'o roteiro parou no meio: ' + (e && e.stack ? e.stack : e));
  if (erros.length) console.log('erros no console:\n' + [...new Set(erros)].join('\n'));
} finally {
  await b.close();
  site.fechar();
  await corretor.matar();
}
console.log(process.exitCode ? '\nJOGO NO SITE: TEM FALHA' : '\nJOGO NO SITE: tudo certo');
