// O beat Detroit aparece nas listas e toca o instrumental gravado.
import { lancar, BASE, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage());
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
await p.goto(BASE + '#local');
await p.getByRole('button', { name: /Detroit/ }).click();
ok((await p.getByRole('button', { name: /Detroit/ }).getAttribute('aria-pressed')) === 'true', 'Detroit escolhido nas regras da sala');
await p.getByRole('button', { name: /Começar batalha/ }).click();
await p.waitForSelector('.arena');
await p.waitForTimeout(2500);
const est = await p.evaluate(async () => { const m = await import('./js/musica.js'); const a = await import('./js/audio.js'); return { noAr: m.beatNoAr('x'), sint: a.beatTocando(), bpm: m.bpmDoBeat('detroit') }; });
ok(est.noAr === 'detroit' && est.sint === null, `na batalha toca o Detroit gravado (no ar: ${est.noAr}, bpm ${est.bpm})`);
await p.goto(BASE + '#treino');
ok((await p.getByRole('button', { name: /Detroit/ }).count()) === 1, 'Detroit também está no treino');
await b.close();
relatorio();
