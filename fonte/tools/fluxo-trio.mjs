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
  // Robô MC: a batalha é no palco (roteiro próprio em fluxo-robo.mjs); aqui só a foto da chamada
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  await p.waitForTimeout(900);
  console.log((await p.locator('.nome-mc').count()) === 2 ? '  ok  palco do Robô abriu com os dois MCs' : 'FALHOU palco do Robô não abriu');
  await p.screenshot({ path: `tools/fotos/${nome}-robo.png` });
  await p.getByRole('button', { name: /Sair da batalha/ }).click();
  await p.waitForSelector('text=Aquece antes da roda');
  await p.getByRole('button', { name: /Soltar o beat/ }).click();
  await p.waitForTimeout(1200);
  await falar(p, ['Treino todo dia pra ficar no ponto', 'Minha rima chega e acerta o conto']);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `tools/fotos/${nome}-treino-rolando.png` });
  await p.context().close();
}
await b.close();
relatorio();
