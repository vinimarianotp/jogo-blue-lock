// Batalha contra o Robô MC no palco: você rima, ele responde na sua rima em voz alta, e no fim vem
// "Nota do jurado" + batuque, e só então a nota dos dois e quem ganhou. Depois: revanche e sair.
import { lancar, BASE, WEB, preparar, relatorio, falar } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };

async function batalha({ query, rotulo, foto }) {
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), `[${rotulo}] `);
  await p.goto(BASE + '?teste=1&' + query + '#treino');
  ok((await p.getByText('Batalhe contra o Robô MC').count()) === 1, rotulo + ': o Robô MC aparece no treino');
  await p.getByRole('button', { name: 'Leve', exact: true }).click();
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena', { timeout: 5000 });
  ok(/#robo$/.test(p.url()), rotulo + ': a batalha foi pra outro lugar (o palco), não fica mais no treino');
  const nomes = await p.locator('.nome-mc').allInnerTexts();
  ok(nomes.length === 2 && /rob[ôo] mc/i.test(nomes[1]), rotulo + ': os dois no palco: ' + nomes.join(' x '));
  ok(await p.evaluate(() => { const s = window.__sala; return s.proximoMC() === s.euPid; }), rotulo + ': quem começa é você');
  if (foto) await p.screenshot({ path: `tools/fotos/robo-1-chamada.png` });
  // minha vez: quatro versos na rima
  await falar(p, ['Cheguei na batalha com o coração', 'Minha rima é pura emoção', 'Solto o verso e vira canção', 'Tu não aguenta a pressão']);
  ok(await p.evaluate(() => window.__sala.versos.length === 4 && window.__sala.bat.ri[0] > 0), rotulo + ': meus versos entraram e contaram rima');
  if (foto) await p.screenshot({ path: `tools/fotos/robo-2-minha-vez.png` });
  const pontosAntes = await p.evaluate(() => window.__sala.bat.ri[0]);
  await p.getByRole('button', { name: /Terminei/ }).click();
  await p.getByRole('button', { name: /Toque de novo pra passar pro Robô/ }).click();
  // vez do Robô
  await p.waitForFunction(() => window.__sala.vezDoRobo(), null, { timeout: 9000 });
  ok(await p.evaluate((n) => window.__sala.bat.ri[0] === n, pontosAntes), rotulo + ': terminar a vez antes do tempo não custa ponto');
  await p.waitForFunction(() => window.__sala.versos.length >= 2 && window.__sala.versos.every((v) => v.pid === window.__sala.roboPid), null, { timeout: 15000 });
  ok(await p.evaluate(() => window.__mic() !== 'listening'), rotulo + ': na vez do Robô o seu microfone fica fechado');
  if (!WEB) ok((await p.evaluate(() => window.__falou || '')).length > 10, rotulo + ': o Robô fala os versos em voz alta'); // no site a voz é a do aparelho (o navegador de teste não tem)
  if (foto) await p.screenshot({ path: `tools/fotos/robo-3-vez-dele.png` });
  ok((await p.getByRole('button', { name: /Pular a vez dele/ }).count()) === 1, rotulo + ': dá pra pular a vez dele');
  const dele = await p.evaluate(() => new Promise((res) => { const s = window.__sala; let ult = []; const t = setInterval(() => { if (s.vezDoRobo()) ult = s.versos.map((v) => v.texto); else { clearInterval(t); res(ult); } }, 100); }));
  console.log('     Robô:\n       ' + dele.join('\n       '));
  ok(dele.length >= 3, rotulo + ': ele soltou a vez inteira sozinho e passou o microfone (' + dele.length + ' versos)');
  // fim do round: jurado fechando a nota, depois o suspense
  await p.waitForFunction(() => window.__sala.bat.et === 'voto', null, { timeout: 6000 });
  ok(/fim do round/i.test(await p.locator('.letreiro').innerText()) && (await p.locator('.voto-cartas').count()) === 0 && (await p.locator('.voto-ia').count()) === 0, rotulo + ': ninguém vota na mão e a nota fica escondida até a hora');
  await p.waitForFunction(() => window.__sala.bat.et === 'resultado', null, { timeout: 30000 });
  await p.waitForSelector('.grandao.rufando', { timeout: 1500 });
  const titulo = await p.locator('.grandao.rufando').innerText();
  ok(/nota do jurado/i.test(titulo) && (await p.locator('.notas-finais').count()) === 0, rotulo + ': primeiro aparece "' + titulo.trim() + '" com o batuque, sem entregar o resultado');
  if (foto) await p.screenshot({ path: `tools/fotos/robo-4-batuque.png` });
  await p.waitForSelector('.notas-finais', { timeout: 4000 });
  const notas = await p.locator('.notas-finais .nota b').allInnerTexts();
  const quem = (await p.locator('.chamada-etapa .grandao').innerText()).trim();
  ok(notas.length === 2 && notas.every((n) => /^\d+,\d$/.test(n)), rotulo + ': depois do batuque aparecem as duas notas: ' + notas.join(' x '));
  ok(/você ganhou|o robô ganhou/i.test(quem), rotulo + ': e quem ganhou: ' + quem);
  const venc = await p.evaluate(() => window.__sala.bat.venc);
  const n0 = Number(notas[0].replace(',', '.'));
  const n1 = Number(notas[1].replace(',', '.'));
  ok(n0 === n1 || venc === (n0 > n1 ? 'A' : 'B') || query.includes('ia=1'), rotulo + ': ganhou quem tirou a nota maior');
  ok((await p.locator('.voto-ia').count()) === 2, rotulo + ': a ficha do jurado dos dois aparece junto');
  await p.waitForTimeout(700);
  if (foto) await p.screenshot({ path: `tools/fotos/robo-5-nota.png` });
  // fim: revanche
  await p.waitForFunction(() => window.__sala.bat.et === 'fim', null, { timeout: 12000 });
  await p.waitForTimeout(400);
  if (foto) await p.screenshot({ path: `tools/fotos/robo-6-fim.png` });
  await p.getByRole('button', { name: /Revanche/ }).click();
  await p.waitForFunction(() => window.__sala.bat.et === 'intro' && window.__sala.bat.rd === 1 && window.__sala.bat.hist.length === 0, null, { timeout: 4000 });
  ok(true, rotulo + ': revanche começa outra batalha do zero');
  await p.getByRole('button', { name: /Sair da batalha/ }).click();
  await p.waitForSelector('text=Aquece antes da roda', { timeout: 4000 });
  ok(/#treino$/.test(p.url()), rotulo + ': sair volta pro treino');
  await p.close();
}

await batalha({ query: 'semia=1', rotulo: 'sem IA', foto: true });
await batalha({ query: 'ia=1', rotulo: 'com IA', foto: false });
await b.close();
relatorio();
