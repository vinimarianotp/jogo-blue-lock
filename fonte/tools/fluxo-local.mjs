// Joga uma batalha inteira no modo "mesmo aparelho" e fotografa cada etapa.
import { lancar, chromium, BASE, preparar, relatorio, falar } from './comum.mjs';
const [w, h, nome] = process.argv[2] === 'pc' ? [1280, 800, 'pc'] : [390, 844, 'cel'];
const b = await lancar();
const p = await preparar(await (await b.newContext({ viewport: { width: w, height: h } })).newPage());
const foto = (n) => p.screenshot({ path: `tools/fotos/${nome}-arena-${n}.png` });
await p.goto(BASE + '#local');
await p.getByRole('button', { name: /Começar batalha/ }).click();
await p.waitForTimeout(1200);
await foto('1-intro');
await falar(p, ['Cheguei na batalha com o coração', 'Minha rima é pura emoção', 'Solto o verso e vira canção']);
await p.waitForTimeout(250);
await foto('2-vez');
await p.getByRole('button', { name: /Encerrar a vez/ }).click();
await p.waitForTimeout(700);
await foto('3-pausa');
console.log((await p.locator('.no-ar-linha.pronto').count()) === 1 ? '  ok  na troca de MC o microfone continua aberto, esperando a vez' : 'FALHOU o microfone fechou na troca de MC');
await falar(p, ['Respondo na lata sem enrolação']);
await p.getByRole('button', { name: /Encerrar a vez/ }).click();
await p.waitForTimeout(700);
await foto('4-voto');
await p.waitForSelector('.voto-ia em', { timeout: 10000 });
await foto('4b-voto-com-ia');
await p.locator('.voto-cartas .btn').first().click({ timeout: 1500 }).catch(() => {}); // a IA pode decidir antes do toque
await p.waitForSelector('text=vai pra', { timeout: 12000 });
console.log(/decisão do Jurado IA/i.test(await p.locator('.letreiro').innerText()) ? '  ok  round decidido pelo Jurado IA, com o motivo na tela' : 'FALHOU a IA não decidiu o round');
await p.waitForTimeout(600);
await foto('5-resultado');
// rounds seguintes corridos (quem decide é a IA; sem verso, vale o toque dos jurados), até a batalha acabar
for (let t = 0; t < 90 && !(await p.getByText('Voltar pro lobby').count()); t++) {
  if (await p.locator('.voto-cartas .btn').count()) await p.locator('.voto-cartas .btn').first().click({ timeout: 1000 }).catch(() => {});
  else if (await p.getByRole('button', { name: /Encerrar a vez/ }).count()) await p.getByRole('button', { name: /Encerrar a vez/ }).click({ timeout: 1000 }).catch(() => {});
  await p.waitForTimeout(700);
}
await foto('6-resultado-final');
await p.waitForSelector('text=Voltar pro lobby', { timeout: 12000 });
await p.waitForTimeout(500);
await foto('7-fim');
await p.getByRole('button', { name: /Voltar pro lobby/ }).click();
await p.waitForTimeout(500);
await foto('8-lobby');
await b.close();
relatorio();
