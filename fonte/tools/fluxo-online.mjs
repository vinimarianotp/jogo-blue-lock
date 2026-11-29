// Três "pessoas" (abas) numa sala online simulada: dono + MC + jurado.
import { lancar, chromium, BASE, preparar, relatorio, erros, falar } from './comum.mjs';
const b = await lancar();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const t0 = Date.now();
const abrir = async (rotulo) => {
  const p = await preparar(await ctx.newPage(), `[${rotulo}] `);
  if (process.env.DBG) {
    p.on('console', (m) => m.text().startsWith('DBG') && console.log(((Date.now() - t0) / 1000).toFixed(1), rotulo, m.text().slice(0, 300)));
    await p.addInitScript(() => { window.__dbg = true; });
  }
  return p;
};
const ok = (cond, msg) => { console.log((cond ? '  ok  ' : 'FALHOU ') + msg); if (!cond) process.exitCode = 1; };
const entrar = async (p, nome, papel) => {
  await p.fill('#entrada-nome', nome);
  await p.locator('.papel-op', { hasText: papel }).first().click();
  await p.locator('form button[type=submit]').click();
};
const A = await abrir('A');
await A.goto(BASE);
await A.getByRole('button', { name: 'Criar sala' }).click();
await entrar(A, 'Kaique', 'Os dois');
await A.waitForSelector('.codigo');
const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
ok(/^[a-z0-9]{5}$/.test(codigo), 'sala criada: ' + codigo);
await A.waitForSelector('text=Começar batalha', { timeout: 8000 });
ok(true, 'A virou dono da sala');

const B = await abrir('B');
await B.goto(BASE + '#sala-' + codigo);
await entrar(B, 'Bia', 'Batalhador');
const C = await abrir('C');
await C.goto(BASE + '#sala-' + codigo);
await entrar(C, 'Juiz Zé', 'Jurado');
await B.waitForSelector('text=Esperando Kaique começar', { timeout: 9000 });
await C.waitForSelector('text=Esperando Kaique começar', { timeout: 9000 });
ok(true, 'B e C acharam a sala e seguem o dono');
await A.waitForFunction(() => document.querySelectorAll('.pessoa').length === 3, null, { timeout: 5000 }).catch(() => {});
ok((await A.locator('.pessoa').count()) === 3, 'A vê 3 pessoas');

await A.getByText('+ Entrar no time A').click();
await B.getByText('+ Entrar no time B').click();
await A.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 5000 });
ok(true, 'times formados');
ok((await C.getByText('+ Entrar no time').count()) === 0, 'jurado não vê botão de entrar no time');
await A.screenshot({ path: 'tools/fotos/on-1-lobby-dono.png' });
await C.screenshot({ path: 'tools/fotos/on-1-lobby-jurado.png' });

await A.getByRole('button', { name: 'Jurados decidem' }).click(); // neste roteiro quem decide é a mesa (a IA só aconselha)
await A.getByRole('button', { name: /Começar batalha/ }).click();
for (const p of [A, B, C]) await p.waitForSelector('.arena', { timeout: 5000 });
ok(true, 'os três entraram no palco');

const terminar = async (p) => { await p.locator('.passar-botao').click(); await p.locator('.passar-botao').click(); await p.waitForSelector('.passar-botao', { state: 'detached', timeout: 5000 }); }; // passar a vez só vale no segundo toque
const jogarVez = async (linhas) => {
  // descobre quem está com o mic
  let ativo = null;
  for (let t = 0; t < 60 && !ativo; t++) {
    for (const p of [A, B]) if (await p.locator('.mic-botao, .passar-botao').count()) ativo = p;
    if (!ativo) await A.waitForTimeout(250);
  }
  const outro = ativo === A ? B : A;
  await falar(ativo, linhas);
  await C.locator('.reacoes button').first().click();
  await C.waitForTimeout(500);
  return { ativo, outro };
};

let r = await jogarVez(['Cheguei na batalha com o coração', 'Minha rima é pura emoção']);
ok((await C.locator('.letreiro .verso').count()) === 2, 'jurado lê os 2 versos do MC');
ok((await C.locator('.letreiro mark').count()) === 1, 'rima marcada na tela do jurado');
const conta = await C.locator('.conta b').allInnerTexts();
ok(conta.includes('2'), 'placar de rimas na tela do jurado: ' + conta.join(' x '));
ok((await C.locator('.grito').count()) + (await A.locator('.grito').count()) === 0, 'não existe botão de gritar');
await C.screenshot({ path: 'tools/fotos/on-2-vez-jurado.png' });
await r.ativo.screenshot({ path: 'tools/fotos/on-2-vez-mc.png' });
ok((await r.ativo.locator('.reacoes').count()) === 0 && (await C.locator('.reacoes').count()) === 1 && (await r.ativo.locator('input, textarea').count()) === 0, 'quem assiste reage, quem rima fala (e ninguém tem campo de digitar)');
await terminar(r.ativo);
r = await jogarVez(['Respondo na lata, sem enrolação']);
await terminar(r.ativo);
await C.waitForSelector('.voto-cartas', { timeout: 6000 });
ok((await A.locator('.voto-cartas').count()) === 0, 'MC não vota na própria batalha');
await C.waitForSelector('.voto-ia em', { timeout: 6000 });
ok((await C.locator('.voto-ia em').count()) >= 1, 'ficha do Jurado IA chega pro jurado');
ok((await A.locator('.voto-ia').count()) + (await B.locator('.voto-ia').count()) === 0, 'MCs não veem a ficha da IA durante a votação');
await C.fill('#recado-juri', 'Pra mim o primeiro levou');
await C.keyboard.press('Enter');
ok((await C.locator('.mesa p').count()) === 1 && (await A.locator('.mesa').count()) + (await B.locator('.mesa').count()) === 0, 'mesa dos jurados: jurado escreve, MC não vê');
await C.screenshot({ path: 'tools/fotos/on-3-voto-jurado.png' });
await C.locator('.voto-cartas .btn').first().click();
await A.waitForSelector('text=vai pra', { timeout: 12000 }); // tem o batuque de suspense antes
ok(true, 'round 1 fechado com o voto do jurado');
await B.screenshot({ path: 'tools/fotos/on-4-resultado.png' });

// round 2
r = await jogarVez(['Segundo round e eu sigo na missão']);
await terminar(r.ativo);
r = await jogarVez(['Fecho a conta com a minha visão']);
await terminar(r.ativo);
await C.waitForSelector('.voto-cartas', { timeout: 6000 });
await C.locator('.voto-cartas .btn').first().click();
await A.waitForSelector('text=Voltar pro lobby', { timeout: 16000 });
ok(true, 'batalha decidida em 2 rounds');
await A.screenshot({ path: 'tools/fotos/on-5-fim.png' });
await A.getByRole('button', { name: 'Voltar pro lobby' }).click();
await C.waitForSelector('text=Pódio da sala', { timeout: 5000 });
const placar = await C.locator('.tabela tbody tr').allInnerTexts();
ok(placar.length === 3 && /Kaique\s+3\s+1\s+1/.test(placar[0].replace(/\t/g, ' ')), 'placar: ' + placar.map((l) => l.replace(/\s+/g, ' ')).join(' | '));
const xp = await A.evaluate(() => JSON.parse(localStorage.getItem('bdr:perfil')).xp);
ok(xp > 0, 'XP somado no perfil: ' + xp);

// camp: precisa de 2 equipes -> cria e joga a final inteira pulando etapas
await A.getByRole('button', { name: /Criar camp/ }).click();
await A.fill('#camp-premio', 'R$ 50 no Pix');
await A.getByRole('button', { name: /Montar a chave/ }).click();
await C.waitForSelector('.chave', { timeout: 5000 });
ok(true, 'chave do camp aparece pro jurado');
await C.screenshot({ path: 'tools/fotos/on-6-camp.png' });
await A.getByRole('button', { name: /Final:/ }).click();
await A.waitForSelector('.arena');
for (let t = 0; t < 40; t++) {
  if (await A.getByText('Voltar pra chave do camp').count()) break;
  if (await C.locator('.voto-cartas').count()) { await C.locator('.voto-cartas .btn').first().click().catch(() => {}); await A.waitForTimeout(2700); }
  else { await A.getByRole('button', { name: /Pular|Encerrar a vez/ }).first().click().catch(() => {}); await A.waitForTimeout(350); }
}
await A.getByRole('button', { name: 'Voltar pra chave do camp' }).click();
await C.waitForSelector('.campeao', { timeout: 5000 });
ok(true, 'campeão do camp anunciado');
await C.screenshot({ path: 'tools/fotos/on-7-campeao.png' });
await A.getByRole('button', { name: /Fechar o camp/ }).click();
await C.waitForSelector('text=Esperando Kaique começar', { timeout: 5000 });

// o dono vai embora: alguém assume com o mesmo placar
await A.close();
await B.waitForSelector('text=Sortear times', { timeout: 12000 }).catch(() => {});
const bDono = await B.getByText('Sortear times').count();
const cDono = await C.getByText('Sortear times').count();
ok(bDono + cDono === 1, `depois que o dono saiu, exatamente um assumiu (B=${bDono}, C=${cDono})`);
const placar2 = await C.locator('.tabela tbody tr').count();
ok(placar2 >= 2, 'placar sobreviveu à troca de dono (' + placar2 + ' linhas)');
await b.close();
relatorio();
