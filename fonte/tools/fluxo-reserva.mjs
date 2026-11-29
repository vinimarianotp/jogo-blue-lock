// Planos B: sala sem "salas com nome" (todo mundo no saguão) e visitante sem sala ao vivo.
import { lancar, chromium, BASE, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const entrar = async (p, nome, papel) => { await p.fill('#entrada-nome', nome); await p.locator('.papel-op', { hasText: papel }).first().click(); await p.locator('form button[type=submit]').click(); };
const A = await preparar(await ctx.newPage(), '[A] ');
await A.goto(BASE + '?semjoin=1');
await A.getByRole('button', { name: 'Criar sala' }).click();
await entrar(A, 'Dona', 'Batalhador');
await A.waitForSelector('text=Sortear times', { timeout: 8000 });
const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
const B = await preparar(await ctx.newPage(), '[B] ');
await B.goto(BASE + '?semjoin=1#sala-' + codigo);
await entrar(B, 'Visita', 'Batalhador');
await B.waitForSelector('text=Esperando Dona começar', { timeout: 9000 });
ok(true, 'saguão: visita achou a sala ' + codigo + ' e segue a dona');
// outra sala no mesmo saguão não pode misturar
const C = await preparar(await ctx.newPage(), '[C] ');
await C.goto(BASE + '?semjoin=1#sala-zzz99');
await entrar(C, 'Outra', 'Batalhador');
await C.waitForSelector('text=Sortear times', { timeout: 9000 });
ok((await C.locator('.pessoa').count()) === 1 && (await A.locator('.pessoa').count()) === 2, 'saguão: salas com códigos diferentes não se misturam');
await A.getByText('+ Entrar no time A').click();
await B.getByText('+ Entrar no time B').click();
await A.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 5000 });
await A.getByRole('button', { name: /Começar batalha/ }).click();
await B.waitForSelector('.arena', { timeout: 5000 });
ok(true, 'saguão: batalha começou pros dois');
// trocar o nome dentro da sala
await A.getByRole('button', { name: /Parar a batalha/ }).click();
await A.waitForSelector('#nome-na-sala');
await A.fill('#nome-na-sala', 'Guerra MC');
await B.waitForSelector('text=Guerra MC', { timeout: 5000 });
ok(true, 'nome trocado dentro da sala aparece pros outros');
// sem sala ao vivo
const D = await preparar(await ctx.newPage(), '[D] ');
await D.goto(BASE + '?semsala=1');
await D.getByRole('button', { name: 'Criar sala' }).click();
await entrar(D, 'Sozinho', 'Batalhador');
await D.waitForSelector('text=só funciona pra quem está logado', { timeout: 5000 });
ok(true, 'sem sala ao vivo: explica e não trava');
await D.goto(BASE + '?semsala=1#local');
await D.waitForSelector('text=Começar batalha');
ok(true, 'sem sala ao vivo: modo mesmo aparelho segue funcionando');
await b.close();
relatorio();
