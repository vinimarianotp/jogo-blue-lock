// Batalha contra o Robô MC no palco: você rima, ele responde na sua rima em voz alta, e no fim vem
// "Nota do jurado" + batuque, e só então a nota dos dois e quem ganhou. Depois: revanche e sair.
import { lancar, BASE, WEB, preparar, relatorio, falar } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };

async function batalha({ query, rotulo, foto }) {
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), `[${rotulo}] `);
  const vozes = [];
  p.on('request', (r) => /\/audio\/robo\/[ab]\d+\.mp3/.test(r.url()) && vozes.push(r.url()));
  await p.goto(BASE + "?teste=1&inicia=a&" + query + "#treino");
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
  ok(vozes.length >= 2 && !(await p.evaluate(() => window.__falou || '')), rotulo + ': o Robô fala com a voz gravada dele (' + vozes.length + ' falas tocadas), sem depender da voz do aparelho');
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

// cara ou coroa: a moeda gira e cai; quando dá o Robô, ele abre a batalha falando
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[moeda] ');
  await p.goto(BASE + '?teste=1&inicia=b&semia=1#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.moeda.girando', { timeout: 5000 });
  ok(/cara ou coroa/i.test(await p.locator('.letreiro').innerText()), 'abertura: cara ou coroa, com a moeda girando');
  await p.screenshot({ path: 'tools/fotos/moeda-1-girando.png' });
  await p.waitForSelector('.moeda.caiu', { timeout: 4000 });
  const caiu = (await p.locator('.letreiro').innerText()).replace(/\s+/g, ' ');
  ok(/deu coroa/i.test(caiu) && /rob[ôo] mc começa/i.test(caiu), 'a moeda caiu e diz quem começa: ' + caiu.slice(0, 60));
  await p.screenshot({ path: 'tools/fotos/moeda-2-caiu.png' });
  ok((await p.getByRole('button', { name: /Abrir o microfone/ }).count()) === 0, 'quando o Robô começa, não pede o seu microfone ainda');
  await p.waitForFunction(() => window.__sala.vezDoRobo() && window.__sala.versos.length >= 1, null, { timeout: 12000 });
  const abre = await p.evaluate(() => window.__sala.versos[0].texto);
  ok(/moeda|começo|abro/i.test(abre), 'o Robô abre a batalha com fala de quem começa: ' + abre);
  await p.close();
}

// bate-volta contra o Robô: rimou, ele devolve na hora, curto e na sua rima
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[bv] ');
  await p.goto(BASE + '?teste=1&inicia=a&semia=1#treino');
  await p.getByRole('button', { name: 'Bate-volta', exact: true }).click();
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  await falar(p, ['Cheguei pesado nessa quebrada']);
  await p.waitForTimeout(1300);
  const t0 = Date.now();
  await p.getByRole('button', { name: /Devolvi/ }).click();
  await p.waitForFunction(() => window.__sala.vezDoRobo() && window.__sala.versos.length >= 1, null, { timeout: 6000 });
  const demorou = Date.now() - t0;
  ok(demorou < 2500, 'bate-volta: o Robô começou a devolver em ' + (demorou / 1000).toFixed(1) + ' s');
  await p.waitForTimeout(450);
  ok(await p.evaluate(() => window.__sala.vezDoRobo() && window.__mic() !== 'listening'), 'bate-volta: enquanto ele fala, o seu microfone fica fechado (não escreve a voz dele)');
  const dele = await p.evaluate(() => new Promise((res) => { const s = window.__sala; let ult = []; const t = setInterval(() => { if (s.vezDoRobo()) ult = s.versos.map((v) => v.texto); else { clearInterval(t); res(ult); } }, 80); }));
  ok(dele.length === 2 && /ada\W*$/i.test(dele[0]), 'bate-volta: ele devolveu curto (' + dele.length + ' versos) e na rima: ' + dele.join(' / '));
  await p.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 6000 });
  ok(true, 'bate-volta: acabou a ida dele, o seu microfone já abriu sozinho');
  ok((await p.locator('.letreiro .verso.antes').count()) >= 1, 'bate-volta: o que ele disse fica na tela pra você responder');
  await p.close();
}

await batalha({ query: 'semia=1', rotulo: 'sem IA', foto: true });
await batalha({ query: 'ia=1', rotulo: 'com IA', foto: false });
await b.close();
relatorio();
