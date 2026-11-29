// Robô MC sem IA: aparece, responde sozinho na rima do adversário, agressivo, e fala em voz alta.
import { lancar, BASE, preparar, relatorio, falar } from './comum.mjs';
const b = await lancar();
const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage());
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
await p.goto(BASE + '?semia=1#treino');
ok((await p.getByText('Batalhe contra o Robô MC').count()) === 1, 'sem IA nenhuma, o Robô MC aparece no treino');
await falar(p, ['Cheguei pesado nessa quebrada']);
// pausa longa no meio da vez: o Robô NÃO pode cortar
await p.waitForTimeout(4000);
ok((await p.locator('.caderno p.robo').count()) === 0 && (await p.locator('.passar-pro-robo').count()) === 1, 'ficou 4 s calado no meio da vez e o Robô não cortou');
await p.locator('.passar-pro-robo').click();
await p.waitForSelector('.caderno p.robo', { timeout: 9000 });
const linhas = await p.locator('.caderno p.robo').allInnerTexts();
ok(linhas.length === 5, 'respondeu sozinho com abertura + 4 versos: ' + linhas.length);
const fins = linhas.slice(1).map((l) => l.trim().split(/\s+/).pop().toLowerCase().replace(/[^\p{L}]/gu, ''));
ok(fins.every((f) => /a$/.test(f)), 'os 4 versos fecham na rima do adversário (quebrada): ' + fins.join(', '));
ok(linhas[0].trim().length > 8, 'abre com uma provocação (às vezes citando a palavra do adversário): ' + linhas[0]);
ok((await p.evaluate(() => window.__falou || '')).length > 40, 'falou a resposta em voz alta');
ok((await p.locator('.fala-juri').count()) === 1, 'o jurado comenta o verso do jogador');
console.log('     resposta do Robô:\n       ' + linhas.join('\n       '));
await falar(p, ['Tu não me assusta com esse papo errado']);
await p.waitForTimeout(1700);
await p.locator('.passar-pro-robo').click();
await p.waitForFunction(() => document.querySelectorAll('.caderno p.robo').length >= 10, null, { timeout: 9000 });
ok(true, 'segunda troca: a batalha continua no histórico');
// vez sem dizer nada, até o tempo acabar: o Robô entra sozinho e o jurado dá zero
await p.getByRole('button', { name: /Minha vez de novo/ }).click();
await p.waitForFunction(() => document.querySelectorAll('.caderno p.robo').length >= 15, null, { timeout: 32000 });
const ultimo = (await p.locator('.fala-juri').last().innerText()).replace(/\s+/g, ' ');
ok(/nota 0/.test(ultimo), 'tempo acabou sem rima: Robô entra sozinho e o jurado dá zero (' + ultimo.slice(0, 70) + ')');
await p.screenshot({ path: 'tools/fotos/cel-robo.png', fullPage: true });
await b.close();
relatorio();
