// Beat próprio: escolhe um MP3 do aparelho e ele toca no lugar do beat do jogo.
import { lancar, BASE, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage());
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
await p.goto(BASE + '#local');
await p.waitForSelector('#meu-beat', { state: 'attached' });
await p.setInputFiles('#meu-beat', 'site/audio/beats/detroit.mp3');
await p.waitForSelector('text=Trocar meu beat', { timeout: 15000 });
ok(true, 'arquivo MP3 aceito no lobby');
await p.getByRole('button', { name: /Começar batalha/ }).click();
await p.waitForSelector('.arena');
await p.waitForTimeout(1500);
const est = await p.evaluate(async () => { const m = await import('./js/musica.js'); const a = await import('./js/audio.js'); return { nome: m.nomeDaMusica(), noAr: m.beatNoAr('meu'), sint: a.beatTocando() }; });
ok(est.nome === 'detroit' && est.noAr === 'meu' && est.sint === null, `na batalha toca o arquivo escolhido (${JSON.stringify(est)})`);
await p.goto(BASE + '#treino');
ok((await p.locator('#meu-beat').count()) === 1, 'o botão também está no treino');
await b.close();
relatorio();
