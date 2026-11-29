// Verso em destaque no meio da tela, jurado automático (sem IA) e BPM medido do beat próprio.
import { lancar, BASE, preparar, relatorio, falar } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage());
// sem IA nenhuma: o jurado automático precisa dar nota e decidir
await p.goto(BASE + '?semia=1#local');
await p.getByRole('button', { name: /Começar batalha/ }).click();
await falar(p, ['Cheguei na batalha com o coração', 'Minha rima é pura emoção']);
await p.waitForSelector('.verso-destaque', { timeout: 3000 }).catch(() => {});
ok((await p.locator('.verso-destaque p mark').count()) === 1, 'verso com rima perfeita aparece grande no meio da tela');
const caixa = await p.locator('.verso-destaque').boundingBox();
ok(caixa && caixa.y > 120 && caixa.y + caixa.height < 600, `o destaque fica no meio (de ${Math.round(caixa.y)} a ${Math.round(caixa.y + caixa.height)} px numa tela de 844)`);
await p.screenshot({ path: 'tools/fotos/cel-verso-destaque.png' });
await p.getByRole('button', { name: /Encerrar a vez/ }).click();
await p.waitForFunction(() => document.querySelector('.mic-botao, .passar-botao') && /Round 1/i.test(document.querySelector('.relogio small').textContent), null, { timeout: 9000 });
await falar(p, ['Respondo na lata']);
await p.getByRole('button', { name: /Encerrar a vez/ }).click();
await p.waitForSelector('.voto-ia em', { timeout: 8000 }).catch(() => {});
const ficha = (await p.locator('.voto-ia').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
ok(/Jurado automático/i.test(ficha) && /flow/.test(ficha) && !/punchline \d/.test(ficha), 'sem IA, a ficha é do jurado automático: ' + ficha.slice(0, 150));
await p.screenshot({ path: 'tools/fotos/cel-jurado-automatico.png' });
await p.waitForSelector('text=vai pra', { timeout: 30000 });
const res = (await p.locator('.letreiro').innerText()).replace(/\s+/g, ' ');
ok(/jurado automático/i.test(res), 'round decidido pelo jurado automático: ' + res.slice(0, 120));
// BPM do beat próprio
const bpms = await p.evaluate(async () => {
  const m = await import('./js/musica.js');
  const saida = {};
  for (const id of ['detroit', 'trap', 'lofi', 'boombap', 'funk', 'drill']) saida[id] = m.medirBpm(await m.prepararBeat(id));
  return saida;
});
const perto = (v, alvo) => Math.abs(v - alvo) < 0.5 || Math.abs(v - alvo * 2) < 1 || Math.abs(v - alvo / 2) < 0.3;
ok(perto(bpms.detroit, 100) && perto(bpms.trap, 140) && perto(bpms.lofi, 82) && perto(bpms.boombap, 90) && perto(bpms.funk, 130) && perto(bpms.drill, 142), 'BPM medido pelo som bate com o real (ou o dobro): ' + JSON.stringify(bpms));
await p.goto(BASE + '#treino');
await p.setInputFiles('#meu-beat', 'site/audio/beats/trap.mp3');
await p.waitForSelector('text=BPM medido', { timeout: 20000 }).catch(() => {});
ok((await p.getByText(/BPM medido: 140/).count()) >= 1, 'treino mostra o BPM medido do beat que a pessoa colocou');
const usado = await p.evaluate(async () => (await import('./js/musica.js')).bpmDoBeat('boombap'));
ok(Math.abs(usado - 140) < 0.6, 'o medidor de encaixe passa a usar o BPM do beat próprio (' + usado + '), não o do beat do jogo');
await b.close();
relatorio();
