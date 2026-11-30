// Bate-volta numa sala online (dois aparelhos): a troca é na hora nos dois, cada verso fica com quem disse,
// quem vai devolver vê o que o outro acabou de dizer, e a resposta na rima do outro conta ponto e bônus.
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const abrir = async (r) => preparar(await ctx.newPage(), `[${r}] `);
const entrar = async (p, nome, papel) => { await p.fill('#entrada-nome', nome); await p.locator('.papel-op', { hasText: papel }).first().click(); await p.locator('form button[type=submit]').click(); };
const A = await abrir('A');
await A.goto(BASE + '?teste=1&semia=1');
await A.getByRole('button', { name: 'Criar sala' }).click();
await entrar(A, 'Kaique', 'Os dois');
await A.waitForSelector('.codigo');
const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
const B = await abrir('B');
await B.goto(BASE + '?teste=1&semia=1#sala-' + codigo);
await entrar(B, 'Bia', 'Batalhador');
await B.waitForSelector('text=Esperando Kaique começar', { timeout: 12000 });
await A.getByText('+ Entrar no time A').click();
await B.getByText('+ Entrar no time B').click();
await A.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 8000 });
await A.getByRole('button', { name: /Bate-volta/ }).click();
await A.getByRole('button', { name: /Começar batalha/ }).click();
for (const p of [A, B]) await p.waitForSelector('.arena', { timeout: 8000 });
await A.waitForFunction(() => !!window.__sala.proximoMC(), null, { timeout: 5000 });
const primeiroEhA = await A.evaluate(() => window.__sala.proximoMC() === window.__sala.pid);
const [um, dois] = primeiroEhA ? [A, B] : [B, A];
await um.bringToFront();
await um.getByRole('button', { name: /Abrir o microfone/ }).click();
await um.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
// quem devolve em seguida já deixa o microfone pronto durante a ida do outro
await dois.bringToFront();
await dois.waitForFunction(() => window.__sala.souOProximo(), null, { timeout: 5000 }).catch(() => {});
ok(await dois.evaluate(() => window.__sala.souOProximo()), 'quem vai devolver já aparece como o próximo, com a ida do outro rolando');
await dois.getByRole('button', { name: /Abrir o microfone/ }).click();
await dois.waitForFunction(() => window.__mic() === 'listening', null, { timeout: 6000 });
// ida 1
await um.bringToFront();
await um.evaluate(() => window.__ditar('cheguei na batalha com o coração'));
await um.evaluate(() => window.__ditar('minha rima é pura emoção'));
await dois.waitForFunction(() => window.__sala.versos.length === 2, null, { timeout: 5000 });
await um.waitForTimeout(1300);
await um.getByRole('button', { name: /Devolvi/ }).click();
await dois.waitForFunction(() => window.__sala.minhaVez(), null, { timeout: 4000 });
ok(await dois.evaluate(() => window.__sala.bat.et === 'vez' && window.__sala.bat.i === 1 && window.__mic() === 'listening'), 'a vez trocou na hora (sem pausa) e o microfone de quem devolve já estava aberto');
await dois.bringToFront();
ok((await dois.locator('.letreiro .verso.antes').count()) === 2, 'quem devolve vê na tela o que o outro acabou de dizer');
// ida 2: resposta de uma linha só, na rima do outro
await dois.evaluate(() => window.__ditar('teu coração é fraco e sem noção'));
await um.waitForFunction(() => window.__sala.versos.length === 1 && window.__sala.versos[0].rima, null, { timeout: 5000 }).catch(() => {});
const visto = await um.evaluate(() => window.__sala.versos.map((v) => [v.pid === window.__sala.pid, !!v.rima]));
ok(visto.length === 1 && visto[0][0] === false && visto[0][1] === true, 'a resposta de uma linha, na rima do outro, acendeu como rima na tela do adversário');
const ri = await A.evaluate(() => window.__sala.bat.ri.slice());
ok(ri[0] > 0 && ri[1] > 0, 'rima cruzada (devolver na rima dele) conta no placar: ' + ri.join(' x '));
await dois.waitForTimeout(1300);
await dois.getByRole('button', { name: /Devolvi/ }).click();
// o resto das idas: devolve direto
for (let n = 2; n < 6; n++) {
  const quem = n % 2 === 0 ? um : dois;
  await quem.waitForFunction((i) => window.__sala.bat.et !== 'vez' || (window.__sala.bat.i === i && window.__sala.minhaVez()), n, { timeout: 6000 });
  if (await quem.evaluate(() => window.__sala.bat.et !== 'vez')) break;
  await quem.bringToFront();
  await quem.waitForFunction(() => window.__mic() === 'listening', null, { timeout: 5000 });
  await quem.evaluate((n) => window.__ditar(['eu sigo firme na missão', 'tu não tem noção', 'aqui é só pressão', 'acabou a sessão'][n - 2]), n);
  await quem.waitForTimeout(1300);
  await quem.getByRole('button', { name: /Devolvi/ }).click();
}
await A.waitForFunction(() => window.__sala.bat.et === 'resultado' || window.__sala.bat.et === 'fim', null, { timeout: 60000 });
const h = await A.evaluate(() => window.__sala.bat.hist[0]);
ok(h[8][0][0] === 3 && h[8][1][0] === 3, 'o jurado julgou as 3 idas de cada um');
ok(h[8][0][7] + h[8][1][7] > 0, 'teve bônus de resposta (' + h[8].map((g) => '+' + (g[7] / 10).toFixed(1)).join(' e ') + ')');
await A.bringToFront();
await A.waitForSelector('.chamada-etapa p.porque', { timeout: 8000 });
ok(true, 'e o motivo aparece: ' + (await A.locator('.chamada-etapa p.porque').innerText()).replace(/\s+/g, ' ').slice(0, 140));
await b.close();
relatorio();
