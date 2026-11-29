// (1) O beat gravado toca no lugar do sintetizado. (2) A sala barra a 21ª pessoa.
import { lancar, BASE, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const ctx = await b.newContext({ viewport: { width: 390, height: 700 } });
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const p = await preparar(await ctx.newPage());
await p.goto(BASE + '#treino');
await p.getByRole('button', { name: /Soltar o beat/ }).click();
await p.waitForTimeout(2500);
const est = await p.evaluate(async () => {
  const m = await import('./js/musica.js');
  const a = await import('./js/audio.js');
  const g = await import('./js/beats-gravados.js');
  return { noAr: m.beatNoAr('nenhum'), sintetizado: a.beatTocando(), bpm: m.bpmDoBeat('boombap'), laco: g.BEATS_GRAVADOS.boombap.laco };
});
ok(est.noAr === 'boombap' && est.sintetizado === null, `treino toca o instrumental gravado (no ar: ${est.noAr}, sintetizado: ${est.sintetizado}, bpm ${est.bpm}, laço ${est.laco}s)`);
for (const id of ['boombap', 'trap', 'funk', 'drill', 'lofi']) {
  const d = await p.evaluate(async (x) => { const m = await import('./js/musica.js'); const buf = await m.prepararBeat(x); return buf ? buf.duration : 0; }, id);
  ok(d > 40, `${id}: arquivo abre e decodifica (${d.toFixed(1)} s)`);
}
await p.close();

// lotação: 21 abas tentam entrar na mesma sala
const entrar = async (pg, nome) => { await pg.fill('#entrada-nome', nome); await pg.locator('.papel-op', { hasText: 'Plateia' }).first().click(); await pg.locator('form button[type=submit]').click(); };
const A = await preparar(await ctx.newPage());
await A.goto(BASE);
await A.getByRole('button', { name: 'Criar sala' }).click();
await entrar(A, 'Dono');
await A.waitForSelector('.codigo');
const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
const abas = [];
for (let i = 2; i <= 21; i++) {
  const pg = await preparar(await ctx.newPage());
  await pg.goto(BASE + '#sala-' + codigo);
  await entrar(pg, 'P' + i);
  abas.push(pg);
  await pg.waitForTimeout(150);
}
await A.waitForTimeout(6000);
const ultima = abas[abas.length - 1];
ok((await ultima.getByText('Sala cheia').count()) === 1, 'a 21ª pessoa vê "Sala cheia"');
ok((await abas[abas.length - 2].getByText('Sala cheia').count()) === 0, 'a 20ª entrou normal');
const visto = await A.locator('.sala-topo .etiqueta').first().innerText();
ok(/20 de 20/.test(visto), 'o dono vê a sala com ' + visto.trim());
await b.close();
relatorio();
