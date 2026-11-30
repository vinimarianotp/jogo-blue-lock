// Clipe da batalha: aparece no fim, toca a "edit", salva dentro do jogo, publica por link e baixa em vídeo.
import { lancar, BASE, preparar, relatorio, falar } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
const p = await preparar(await ctx.newPage());
await p.goto(BASE + '?teste=1&inicia=a&semia=1#treino');
await p.getByRole('button', { name: 'Leve', exact: true }).click();
await p.getByRole('button', { name: /Entrar no palco/ }).click();
await p.waitForSelector('.arena');
await falar(p, ['Cheguei na batalha com o coração', 'Minha rima é pura emoção', 'Solto o verso e vira canção', 'Tu não aguenta a pressão']);
await p.getByRole('button', { name: /Terminei/ }).click();
await p.getByRole('button', { name: /Toque de novo pra passar pro Robô/ }).click();
await p.waitForFunction(() => window.__sala.bat.et === 'fim', null, { timeout: 60000 });
const reg = await p.evaluate(() => window.__sala.registro());
ok(reg && reg.i.length === 2 && reg.i[0][4].length === 4 && reg.i[1][4].length >= 3 && reg.r.length === 1 && /levou/.test(reg.r[0][3]), `a batalha ficou anotada: ${reg.i.map((x) => x[2] + ' ' + x[4].length + ' versos').join(', ')} · "${reg.r[0][3].slice(0, 70)}…"`);
await p.getByRole('button', { name: /Ver o clipe/ }).click();
await p.waitForSelector('.clipe-tela canvas');
await p.waitForFunction(() => !!document.querySelector('.clipe-botoes .btn'), null, { timeout: 15000 });
// fotos em momentos diferentes da edit
const dura = await p.evaluate(async () => (await import('/js/clipe.js')).montarRoteiro(window.__sala.registro()).total);
ok(dura > 12000 && dura < 90000, 'o clipe tem ' + Math.round(dura / 1000) + ' s');
for (const [nome, ms] of [['1-abre', 1200], ['2-verso', 5200], ['3-verso-robo', Math.round(dura * 0.6)]]) {
  await p.waitForTimeout(Math.max(0, ms - (await p.evaluate(() => performance.now() - (window.__t0clipe || (window.__t0clipe = performance.now()))))));
  await p.locator('.clipe-tela canvas').screenshot({ path: `tools/fotos/clipe-${nome}.png` });
}
// desenha quadros certos direto (independente do relógio) pra conferir o fim
await p.evaluate(async () => {
  const m = await import('/js/clipe.js');
  const reg = window.__sala.registro();
  const rot = m.montarRoteiro(reg);
  const R = await m.prepararDesenho(reg);
  for (const [nome, t] of [['nota', rot.cenas.find((c) => c.tipo === 'nota').t + 2300], ['fim', rot.total - 1500]]) {
    const c = document.createElement('canvas');
    c.width = m.LARGURA; c.height = m.ALTURA; c.id = 'quadro-' + nome;
    c.style.cssText = 'position:fixed;left:0;top:0;width:360px;height:640px;z-index:999';
    document.body.appendChild(c);
    m.desenhar(c.getContext('2d'), reg, rot, R, t);
  }
});
await p.locator('#quadro-nota').screenshot({ path: 'tools/fotos/clipe-4-nota.png' });
await p.evaluate(() => document.querySelector('#quadro-nota').remove());
await p.locator('#quadro-fim').screenshot({ path: 'tools/fotos/clipe-5-fim.png' });
await p.evaluate(() => document.querySelector('#quadro-fim').remove());
// salvar dentro do jogo
await p.getByRole('button', { name: /Salvar no jogo/ }).click();
ok(await p.evaluate(() => JSON.parse(localStorage.getItem('bdr:clipes')).length === 1), 'salvou o clipe dentro do jogo');
// publicar: link que abre o clipe dentro do jogo
await p.getByRole('button', { name: /Publicar/ }).click();
await p.waitForTimeout(600);
const link = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '');
ok(/#clipe=[zj][\w-]+$/.test(link), 'publicar copiou um link de clipe (' + link.length + ' letras)');
// baixar em vídeo: grava a edit com o beat
const temGravador = await p.evaluate(() => typeof MediaRecorder === 'function');
if (temGravador) {
  await p.getByRole('button', { name: /Baixar em vídeo/ }).click();
  await p.waitForSelector('a[download]', { timeout: dura + 30000 });
  const v = await p.evaluate(async () => { const a = document.querySelector('a[download]'); const r = await fetch(a.href); const bl = await r.blob(); return { nome: a.getAttribute('download'), tipo: bl.type, kb: Math.round(bl.size / 1024) }; });
  ok(v.kb > 200 && /^video\//.test(v.tipo), `vídeo gravado: ${v.nome} · ${v.tipo} · ${v.kb} KB`);
}
await p.getByRole('button', { name: 'Fechar' }).click();
// galeria
await p.goto(BASE + '#clipes');
await p.waitForSelector('.clipe-cartao');
ok((await p.locator('.clipe-cartao').count()) === 1, 'o clipe aparece em Clipes, no menu');
// quem abre o link assiste dentro do jogo (outra pessoa, outro navegador)
const q = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[link] ');
await q.goto(BASE + link.slice(link.indexOf('#')));
await q.waitForSelector('.clipe-tela canvas', { timeout: 10000 });
await q.waitForFunction(() => !!document.querySelector('.clipe-botoes .btn'), null, { timeout: 15000 });
ok(true, 'o link abre o clipe dentro do jogo pra quem recebe');
await q.goto(BASE + '#clipe=zXXXXquebrado');
await q.waitForSelector('text=não abriu', { timeout: 6000 });
ok(true, 'link quebrado avisa em vez de travar');
await b.close();
relatorio();
