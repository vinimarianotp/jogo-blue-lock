// 3 contra 3 no mesmo aparelho + dicionário + treino rolando (fotos).
import { lancar, chromium, BASE, preparar, relatorio, falar } from './comum.mjs';
const b = await lancar();
for (const [nome, w, h] of [['cel', 390, 844], ['pc', 1280, 800]]) {
  const p = await preparar(await (await b.newContext({ viewport: { width: w, height: h } })).newPage());
  await p.goto(BASE + '#local');
  await p.getByRole('button', { name: 'Trio', exact: true }).click();
  for (const n of ['Dandara', 'Zé Pilintra', 'Nega Braba', 'Tiziu']) { await p.fill('#novo-mc', n); await p.keyboard.press('Enter'); }
  await p.waitForTimeout(300);
  await p.screenshot({ path: `tools/fotos/${nome}-trio-lobby.png`, fullPage: true });
  await p.getByRole('button', { name: /Começar batalha/ }).click();
  await falar(p, ['Meu time chegou pesado na praça. Quem não aguenta o tranco, disfarça.']);
  await p.waitForTimeout(600);
  await p.screenshot({ path: `tools/fotos/${nome}-trio-vez.png` });
  await p.goto(BASE + '#rimas');
  await p.fill('#busca-rima', 'batalha');
  await p.waitForTimeout(900);
  await p.screenshot({ path: `tools/fotos/${nome}-rimas-busca.png` });
  await p.goto(BASE + '#treino');
  // Robô MC: fala, espera, ele responde sozinho (texto + voz)
  await falar(p, ['Robô, cheguei pra te desligar da tomada']);
  await p.waitForTimeout(1700);
  await p.locator('.passar-pro-robo').click();
  await p.waitForSelector('.caderno p.robo', { timeout: 9000 });
  const falou = await p.evaluate(() => window.__falou || '');
  console.log(falou.length > 20 ? '  ok  robô respondeu sozinho e em voz alta' : 'FALHOU robô não falou');
  await p.screenshot({ path: `tools/fotos/${nome}-robo.png`, fullPage: true });
  await p.getByRole('button', { name: /Soltar o beat/ }).click();
  await p.waitForTimeout(1200);
  await falar(p, ['Treino todo dia pra ficar no ponto', 'Minha rima chega e acerta o conto']);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `tools/fotos/${nome}-treino-rolando.png` });
  await p.context().close();
}
await b.close();
relatorio();
