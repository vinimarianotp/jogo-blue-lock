// Bate-volta: rimou, o outro já devolve. Sem pausa, sem contagem, devolver não custa ponto, o fim do verso de
// quem acabou fica com ele, e no fim o jurado explica por que quem ganhou foi escolhido (com a nota de resposta).
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage());
await p.goto(BASE + '?teste=1&semia=1#local');
await p.getByRole('button', { name: /Bate-volta/ }).click();
await p.getByRole('button', { name: /Começar batalha/ }).click();
await p.waitForSelector('.arena');
await p.getByRole('button', { name: /Abrir o microfone/ }).click();
await p.waitForFunction(() => window.__sala.bat.et === 'vez' && window.__mic() === 'listening', null, { timeout: 9000 });
const ordem = await p.evaluate(() => window.__sala.bat.i);
const quemA = await p.evaluate(() => window.__sala.vez().pid);
ok(await p.evaluate(() => window.__sala.bateVolta()), 'o round é bate-volta');

// ida 1: abre o round
await p.evaluate(() => window.__ditar('cheguei na batalha com o coração'));
await p.evaluate(() => window.__ditar('minha rima é pura emoção'));
await p.waitForTimeout(1300);
const pts0 = await p.evaluate(() => JSON.stringify(window.__sala.estado.pts));
// está no meio de um verso e devolve: a vez do outro começa NA HORA
await p.evaluate(() => window.__comecarAFalar('solto o verso e vira canção'));
await p.getByRole('button', { name: /Devolvi/ }).click();
await p.waitForFunction((i) => window.__sala.bat.i === i + 1, ordem, { timeout: 3000 });
const logo = await p.evaluate(() => ({ et: window.__sala.bat.et, i: window.__sala.bat.i, mic: window.__mic(), pts: JSON.stringify(window.__sala.estado.pts), ps: window.__sala.bat.ps || null }));
ok(logo.et === 'vez', 'devolveu: não tem pausa nem contagem, a vez do outro já está valendo');
ok(logo.mic === 'listening', 'o microfone continua aberto pra quem devolve');
ok(logo.pts === pts0 && !logo.ps, 'devolver cedo não custou ponto');
ok((await p.locator('.letreiro .verso.antes').count()) >= 1, 'o que o outro acabou de dizer continua na tela, em cima');
const quemB = await p.evaluate(() => window.__sala.vez().pid);
if (WEB) {
  // no site o microfone corta na troca: o verso que estava no ar ficou com quem rimava
  await p.waitForTimeout(300);
  const antes = await p.evaluate(() => window.__sala.versosAntes.lista.map((v) => [v.pid, v.texto]));
  ok(antes.length === 3 && antes.every((v) => v[0] === quemA) && /canção/.test(antes[2][1]), 'o fim do verso de quem acabou de rimar ficou com ele (' + antes.length + ' versos)');
}
// ida 2: responde na rima e pega a palavra
await p.evaluate(() => window.__ditar('teu coração é fraco não tem emoção'));
await p.evaluate(() => window.__ditar('eu chego na batalha e viro a situação'));
await p.waitForTimeout(300);
const meusB = await p.evaluate(() => window.__sala.versos.map((v) => [v.pid, v.texto]));
if (WEB) ok(meusB.length === 2 && meusB.every((v) => v[0] === quemB), 'a resposta ficou com quem respondeu (' + meusB.length + ' versos)');
await p.waitForTimeout(1300);
await p.getByRole('button', { name: /Devolvi/ }).click();
// as outras idas: uma linha cada e devolve
for (let n = 0; n < 4; n++) {
  await p.waitForFunction((i) => window.__sala.bat.et !== 'vez' || window.__sala.bat.i === i, ordem + 2 + n, { timeout: 4000 });
  if (await p.evaluate(() => window.__sala.bat.et !== 'vez')) break;
  await p.evaluate((n) => window.__ditar(['eu sigo na missão', 'tu não tem noção', 'aqui é pressão', 'acabou a sessão'][n]), n);
  await p.waitForTimeout(1300);
  await p.getByRole('button', { name: /Devolvi/ }).click();
}
await p.waitForFunction(() => window.__sala.bat.et === 'voto', null, { timeout: 5000 });
ok(await p.evaluate(() => window.__sala.bat.i === 5), 'foram 3 idas pra cada, uma colada na outra');
await p.locator('.voto-cartas .btn').first().click({ timeout: 1500 }).catch(() => {});
await p.waitForSelector('.chamada-etapa p.porque', { timeout: 40000 });
const porque = (await p.locator('.chamada-etapa p.porque').innerText()).replace(/\s+/g, ' ');
ok(/levou/.test(porque) && porque.length > 30, 'no fim o jurado explica a decisão: ' + porque);
const h = await p.evaluate(() => window.__sala.bat.hist[0]);
ok(h[8][0][0] + h[8][1][0] >= 4, 'o jurado julgou as idas dos dois (' + h[8][0][0] + ' e ' + h[8][1][0] + ')');
const respostas = await p.evaluate(() => window.__sala.bat.hist[0][8].map((g) => g[7]));
ok(respostas[0] + respostas[1] > 0, 'quem respondeu de verdade e rimou ganhou bônus na nota (' + respostas.map((x) => '+' + (x / 10).toFixed(1)).join(' e ') + ')');
await p.screenshot({ path: 'tools/fotos/batevolta-resultado.png' });
await b.close();
relatorio();
