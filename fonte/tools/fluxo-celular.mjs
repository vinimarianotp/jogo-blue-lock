// O microfone que "fechava sozinho": no celular a legenda (reconhecimento de voz) e a captura do microfone pela
// página brigam. Aqui o reconhecimento de mentira dá erro enquanto a página segura o microfone (?briga=1).
// Só faz sentido no site montado: ALVO=web node tools/fluxo-celular.mjs
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
if (!WEB) { console.log('roteiro só do site: rode com ALVO=web'); process.exit(0); }
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const novo = async (rot) => preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), `[${rot}] `);
const avisos = (p) => p.locator('.aviso').allInnerTexts();

// 1) celular: o jogo nem pede o microfone da página; a legenda abre, fica aberta e capta
{
  const p = await novo('celular');
  await p.goto(BASE + '?teste=1&inicia=a&celular=1&briga=1#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  await p.getByRole('button', { name: /Abrir o microfone/ }).click();
  await p.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
  ok(await p.evaluate(() => window.__capturas === 0), 'celular: a página não captura o microfone (não briga com a legenda)');
  await p.evaluate(() => window.__ditar('Cheguei na batalha com o coração'));
  await p.waitForTimeout(2500);
  ok(await p.evaluate(() => window.__mic() === 'listening' && window.__sala.versos.length === 1), 'celular: o microfone continua aberto e o verso entrou');
  ok((await avisos(p)).length === 0, 'celular: sem aviso de erro');
  await p.close();
}

// 2) celular na sala online: mesma coisa, e quem assiste é avisado que é pela legenda
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const abrir = async (r, q) => { const p = await preparar(await ctx.newPage(), `[${r}] `); p.q = q; return p; };
  const entrar = async (p, nome, papel) => { await p.fill('#entrada-nome', nome); await p.locator('.papel-op', { hasText: papel }).first().click(); await p.locator('form button[type=submit]').click(); };
  const A = await abrir('A');
  await A.goto(BASE + '?teste=1&inicia=a&celular=1&briga=1');
  await A.getByRole('button', { name: 'Criar sala' }).click();
  await entrar(A, 'Kaique', 'Os dois');
  await A.waitForSelector('.codigo');
  const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
  const B = await abrir('B');
  await B.goto(BASE + '?teste=1&inicia=a&celular=1&briga=1#sala-' + codigo);
  await entrar(B, 'Bia', 'Batalhador');
  await B.waitForSelector('text=Esperando Kaique começar', { timeout: 12000 });
  await A.getByText('+ Entrar no time A').click();
  await B.getByText('+ Entrar no time B').click();
  await A.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 8000 });
  await A.getByRole('button', { name: /Começar batalha/ }).click();
  for (const p of [A, B]) await p.waitForSelector('.arena', { timeout: 8000 });
  await A.waitForFunction(() => !!window.__sala.proximoMC(), null, { timeout: 5000 });
  const primeiroEhA = await A.evaluate(() => window.__sala.proximoMC() === window.__sala.pid);
  const [mc, outro] = primeiroEhA ? [A, B] : [B, A];
  await mc.bringToFront();
  await mc.getByRole('button', { name: /Abrir o microfone/ }).click();
  await mc.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
  await mc.evaluate(() => window.__ditar('Cheguei na batalha com o coração'));
  await outro.waitForFunction(() => window.__sala.versos.length === 1, null, { timeout: 5000 });
  ok(await mc.evaluate(() => window.__capturas === 0 && window.__mic() === 'listening'), 'celular online: microfone aberto, sem captura da página, verso chegou na sala');
  const selo = (await outro.locator('.selo-voz').innerText().catch(() => '')).trim();
  ok(/legenda/i.test(selo), 'celular online: quem assiste vê que é pela legenda (' + selo + ')');
  await ctx.close();
}

// 3) computador em que os dois brigam: o primeiro tropeço solta o microfone da página e a legenda segue aberta
{
  const p = await novo('briga');
  await p.goto(BASE + '?teste=1&inicia=a&briga=1#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  await p.waitForFunction(() => window.__sala.minhaVez(), null, { timeout: 9000 });
  // abre com a vez já rolando: legenda e microfone da página no mesmo toque (é aí que brigam)
  await p.getByRole('button', { name: /Toque e rime|Abrir o microfone/ }).click();
  await p.waitForFunction(() => window.__capturas >= 1, null, { timeout: 6000 });
  await p.waitForFunction(() => window.__micDaPagina === 0 && window.__mic() === 'listening', null, { timeout: 9000 }).catch(() => {});
  ok(await p.evaluate(() => window.__capturas >= 1 && window.__micDaPagina === 0), 'briga: a página pegou o microfone, a legenda caiu e o jogo soltou o microfone da página sozinho');
  ok(await p.evaluate(() => window.__mic() === 'listening'), 'briga: a legenda reabriu sozinha, sem novo toque');
  await p.evaluate(() => window.__ditar('Cheguei na batalha com o coração'));
  await p.waitForTimeout(2800); // verso sem par espera a rima; 2,5 s calado e ele fecha
  ok(await p.evaluate(() => window.__sala.versos.length === 1), 'briga: depois disso a legenda abriu e captou o verso (não fechou sozinho)');
  const a = (await avisos(p)).join(' | ');
  ok(/legenda/i.test(a), 'briga: e explicou o que fez (' + a.slice(0, 90) + ')');
  await p.close();
}

// 4) navegador em que a legenda nunca funciona: em vez de fechar calado, diz o motivo e manda pro Chrome
{
  const p = await novo('semrede');
  await p.goto(BASE + '?teste=1&inicia=a&semrede=1#treino');
  await p.getByRole('button', { name: /Soltar o beat/ }).click();
  await p.getByRole('button', { name: /Toque e rime/ }).click();
  await p.waitForFunction(() => [...document.querySelectorAll('.aviso')].some((x) => /chrome/i.test(x.textContent)), null, { timeout: 15000 }).catch(() => {});
  const a = (await avisos(p)).join(' | ');
  ok(/chrome/i.test(a), 'sem legenda: explica o motivo e indica o Chrome (' + a.slice(0, 110) + ')');
  const n = await p.evaluate(() => window.__tentativasDeVoz());
  ok(n >= 3, 'sem legenda: tentou ' + n + ' vezes antes de desistir');
  ok((await p.getByText(/não escreve a rima/).count()) >= 1, 'sem legenda: o jogo passa a tratar o navegador como sem legenda (não fica abrindo e fechando)');
  await p.close();
}
// 5) navegador que fica em "abrindo" pra sempre (o reconhecimento existe mas nunca responde): o jogo desiste, explica e segue
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['microphone'] });
  const p = await preparar(await ctx.newPage(), '[mudo] ');
  await p.goto(BASE + '?teste=1&inicia=a&mudo=1#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  await p.getByRole('button', { name: /Abrir o microfone/ }).click();
  await p.waitForSelector('.no-ar-linha.abrindo', { timeout: 4000 });
  ok((await p.getByRole('button', { name: /Cancelar e tentar de novo/ }).count()) === 1, 'abrindo: tem como cancelar em vez de ficar preso');
  await p.waitForFunction(() => [...document.querySelectorAll('.aviso')].some((x) => /chrome/i.test(x.textContent)), null, { timeout: 12000 }).catch(() => {});
  const a = (await avisos(p)).join(' | ');
  ok(/chrome/i.test(a), 'não abriu em 6 s: o jogo para de esperar e diz o que fazer (' + a.slice(0, 80) + '…)');
  ok((await p.locator('.no-ar-linha.abrindo').count()) === 0, 'e não fica mais preso em "abrindo"');
  await ctx.close();
}
// 6) Opera: o jogo avisa logo de cara (não deixa a pessoa esperando o microfone "abrir")
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0' });
  const p = await preparar(await ctx.newPage(), '[opera] ');
  await p.goto(BASE + '?teste=1&inicia=a#treino');
  await p.waitForSelector('.aviso-navegador', { timeout: 6000 });
  const faixa = (await p.locator('.aviso-navegador').innerText()).replace(/\s+/g, ' ');
  ok(/Opera/.test(faixa) && /Chrome/.test(faixa), 'Opera: aviso logo ao abrir (' + faixa.slice(0, 80) + ')');
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  await p.waitForFunction(() => window.__sala.minhaVez(), null, { timeout: 9000 });
  ok((await p.locator('.no-ar-linha.abrindo').count()) === 0 && (await p.getByText(/não escreve a rima/).count()) >= 1, 'Opera: no palco não fica em "abrindo": diz que este navegador não escreve a rima');
  await ctx.close();
}
await b.close();
relatorio();
