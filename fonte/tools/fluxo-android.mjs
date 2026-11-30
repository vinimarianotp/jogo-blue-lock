// O reconhecedor de voz do CELULAR entrega o texto de jeitos tortos. Aqui o navegador de teste se passa por
// Android e o reconhecedor de mentira imita três jeitos: o jogo tem que montar os mesmos versos em todos.
// Só no site montado: ALVO=web node tools/fluxo-android.mjs
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
if (!WEB) { console.log('roteiro só do site: rode com ALVO=web'); process.exit(0); }
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const UA = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const F1 = 'cheguei na batalha com o coração minha rima é pura emoção';
const F2 = 'solto o verso e vira canção tu não aguenta a pressão';
const ESPERADO = ['cheguei na batalha com o coração', 'minha rima é pura emoção', 'solto o verso e vira canção', 'tu não aguenta a pressão'];

for (const [jeito, extra] of [['cumulativo', ''], ['cumulativo', '&inteira=1'], ['tudofinal', ''], ['tudofinal', '&inteira=1'], ['umso', '']]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, hasTouch: true, isMobile: true });
  const p = await preparar(await ctx.newPage(), `[${jeito}${extra}] `);
  await p.goto(BASE + '?teste=1&inicia=a' + extra + '#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).tap();
  await p.waitForSelector('.arena');
  await p.getByRole('button', { name: /Abrir o microfone/ }).tap();
  await p.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
  ok(await p.evaluate(() => window.__capturas === 0), `${jeito}${extra}: no celular a página não captura o microfone`);
  await p.evaluate(([t, j]) => window.__falarNoCelular(t, j), [F1, jeito]);
  // durante a fala nada fecha antes da hora: o que tem na tela é o palpite
  const noMeio = await p.evaluate(() => window.__sala.versos.length);
  await p.waitForTimeout(1400); // pausa: fecha o verso
  const depois1 = await p.evaluate(() => window.__sala.versos.map((v) => v.texto.toLowerCase()));
  await p.evaluate(([t, j]) => window.__falarNoCelular(t, j), [F2, jeito]);
  await p.waitForTimeout(1400);
  const versos = await p.evaluate(() => window.__sala.versos.map((v) => v.texto.toLowerCase()));
  ok(noMeio === 0, `${jeito}${extra}: enquanto fala, nenhum verso picado sai antes da pausa`);
  ok(depois1.length === 2, `${jeito}${extra}: na pausa a primeira fala virou 2 versos (${depois1.length})`);
  ok(JSON.stringify(versos) === JSON.stringify(ESPERADO), `${jeito}${extra}: no fim, os 4 versos certos, sem repetir nem faltar palavra` + (JSON.stringify(versos) === JSON.stringify(ESPERADO) ? '' : '\n         veio: ' + versos.join(' | ')));
  const ri = await p.evaluate(() => window.__sala.bat.ri[0]);
  ok(ri >= 3, `${jeito}${extra}: as rimas contaram (${ri} pontos)`);
  await ctx.close();
}

// fala comprida sem respirar (20 palavras): vai fechando verso antes da pausa, e o fim entra quando para de falar
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, hasTouch: true, isMobile: true });
  const p = await preparar(await ctx.newPage(), '[comprida] ');
  await p.goto(BASE + '?teste=1&inicia=a#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).tap();
  await p.waitForSelector('.arena');
  await p.getByRole('button', { name: /Abrir o microfone/ }).tap();
  await p.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
  await p.evaluate(([t]) => window.__falarNoCelular(t, 'cumulativo', 40), [F1 + ' ' + F2 + ' eu venho da quebrada onde o bicho pega de madrugada']);
  const antesDaPausa = await p.evaluate(() => window.__sala.versos.length);
  await p.waitForTimeout(1400);
  const todos = await p.evaluate(() => window.__sala.versos.map((v) => v.texto.toLowerCase()));
  ok(antesDaPausa >= 2, 'fala comprida: já foi fechando verso no meio (' + antesDaPausa + ' antes da pausa)');
  ok(todos.join(' ') === F1 + ' ' + F2 + ' eu venho da quebrada onde o bicho pega de madrugada', 'fala comprida: nenhuma palavra perdida nem repetida (' + todos.length + ' versos)');
  // o tempo acaba no meio de uma frase: o que já foi dito entra
  await p.evaluate(() => { window.__falarNoCelular('não tenho medo de nada minha rima', 'cumulativo', 30); });
  await p.waitForTimeout(350);
  await p.evaluate(() => window.__sala.terminarVez());
  await p.waitForFunction(() => window.__sala.versos.some((v) => /medo de nada/i.test(v.texto)), null, { timeout: 5000 }).catch(() => {});
  ok(await p.evaluate(() => window.__sala.versos.some((v) => /medo de nada/i.test(v.texto))), 'fim da vez no meio da frase: o que já tinha sido dito entrou');
  await ctx.close();
}
// quem já liberou o microfone pro jogo antes não precisa tocar em nada: ele abre sozinho em cima da hora da vez
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, userAgent: UA, hasTouch: true, isMobile: true, permissions: ['microphone'] });
  const p = await preparar(await ctx.newPage(), '[liberado] ');
  await p.goto(BASE + '?teste=1&inicia=a#treino');
  await p.getByRole('button', { name: /Entrar no palco/ }).tap();
  await p.waitForSelector('.arena');
  await p.waitForSelector('.no-ar-linha.pronto', { timeout: 4000 }).catch(() => {});
  const texto = (await p.locator('.acoes').innerText()).replace(/\s+/g, ' ');
  ok(/Microfone pronto/.test(texto) && (await p.getByRole('button', { name: /Abrir o microfone/ }).count()) === 0, 'já liberado: não pede toque, mostra "Microfone pronto" (' + texto.slice(0, 60) + ')');
  const cedo = await p.evaluate(() => ({ mic: window.__mic(), falta: window.__sala.restante() }));
  ok(cedo.mic === 'idle' && cedo.falta > 1600, 'já liberado: não abre cedo demais (faltando ' + Math.round(cedo.falta / 100) / 10 + ' s o microfone ainda está fechado)');
  await p.waitForFunction(() => window.__mic() === 'listening', null, { timeout: 9000 });
  const naHora = await p.evaluate(() => ({ et: window.__sala.bat.et, falta: window.__sala.restante() }));
  ok(naHora.et === 'intro' ? naHora.falta <= 1700 : naHora.et === 'vez', 'já liberado: abriu sozinho em cima da hora (' + naHora.et + ', faltando ' + Math.round(naHora.falta / 100) / 10 + ' s)');
  await p.waitForFunction(() => window.__sala.minhaVez(), null, { timeout: 6000 });
  await p.evaluate(([t]) => window.__falarNoCelular(t, 'cumulativo'), [F1]);
  await p.waitForTimeout(1400);
  ok(await p.evaluate(() => window.__sala.versos.length === 2), 'já liberado: rimou sem ter tocado em nada e os versos entraram');
  await ctx.close();
}
await b.close();
relatorio();
