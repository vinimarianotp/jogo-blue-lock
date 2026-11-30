// Atualização do site e teste do microfone. Só no site montado: ALVO=web node tools/fluxo-versao.mjs
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
import { readFileSync } from 'node:fs';
if (!WEB) { console.log('roteiro só do site: rode com ALVO=web'); process.exit(0); }
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const versao = JSON.parse(readFileSync(new URL('../docs/versao.json', import.meta.url), 'utf8'));

// 1) todo arquivo do jogo é pedido com o número da versão, e a versão aparece no menu
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[versao] ');
  const pedidos = [];
  p.on('request', (r) => { const u = r.url(); if (/\/js\/.*\.js|\/web\/claude-web\.js|\/css\/app\.css/.test(u)) pedidos.push(u); });
  await p.goto(BASE);
  await p.waitForSelector('text=Criar sala');
  const sem = pedidos.filter((u) => !u.includes('?v=' + versao.v));
  ok(pedidos.length > 15 && sem.length === 0, `${pedidos.length} arquivos pedidos, todos com ?v=${versao.v}` + (sem.length ? ' · sem versão: ' + sem.slice(0, 3).join(', ') : ''));
  await p.getByRole('button', { name: 'Abrir menu' }).click();
  const rotulo = (await p.locator('.versao-do-jogo').innerText()).trim();
  ok(/Versão de \d\d\/\d\d/.test(rotulo), 'o menu mostra qual versão abriu: ' + rotulo);
  ok((await p.getByRole('button', { name: /Teste do microfone/ }).count()) === 1, 'o menu tem o Teste do microfone');
  await p.close();
}

// 2) saiu versão nova no servidor: a página troca sozinha de endereço uma vez (sem laço) e depois só avisa
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[nova] ');
  await p.route('**/versao.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ v: 'zzzz9999', quando: new Date().toISOString() }) }));
  await p.goto(BASE);
  await p.waitForURL(/\?v=zzzz9999/, { timeout: 8000 }).catch(() => {});
  ok(/\?v=zzzz9999/.test(p.url()), 'versão nova no ar: a página foi sozinha pro endereço novo (' + p.url().replace(BASE, '') + ')');
  await p.waitForSelector('.faixa-versao', { timeout: 8000 }).catch(() => {});
  ok((await p.locator('.faixa-versao').count()) === 1, 'se mesmo assim veio a antiga, não fica recarregando: mostra a faixa "Atualizar"');
  await p.close();
}

// 3) teste do microfone: fala, mostra o que ouviu e monta o relatório
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[mic] ');
  await p.goto(BASE + '?celular=1#mic');
  await p.getByRole('button', { name: /Testar o microfone/ }).click();
  await p.waitForFunction(() => window.__mic() === 'listening', null, { timeout: 6000 });
  await p.evaluate(() => window.__ditar('cheguei na batalha com o coração minha rima é pura emoção'));
  await p.waitForTimeout(600);
  await p.getByRole('button', { name: /Parar agora/ }).click();
  await p.waitForSelector('.relatorio', { timeout: 8000 });
  const txt = await p.locator('.relatorio').inputValue();
  ok(/Funcionou: o jogo ouviu \d+ palavras/.test(await p.locator('.aviso-linha').last().innerText()), 'teste do microfone diz que ouviu');
  ok(txt.includes('versão: ' + versao.v) && /rec abriu/.test(txt) && /rec texto/.test(txt) && /mic verso com/.test(txt) && /modo do microfone: legenda/.test(txt), 'o relatório traz a versão, o modo e o que o reconhecedor fez');
  ok(!/coração|emoção/.test(txt), 'o relatório não leva o que a pessoa rimou');
  console.log(txt.split('\n').slice(0, 12).map((l) => '     ' + l.slice(0, 110)).join('\n'));
  await p.close();
}
// 4) teste do microfone no computador: mostra a barra do som chegando e qual microfone está sendo usado
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(), '[mic-pc] ');
  await p.goto(BASE + '#mic');
  await p.getByRole('button', { name: /Testar o microfone/ }).click();
  await p.waitForSelector('.vu', { timeout: 8000 });
  const linha = (await p.locator('.voz .ouvindo').innerText()).replace(/\s+/g, ' ');
  ok(/Microfone: .+/.test(linha), 'no PC o teste mostra a barra do som e o microfone em uso (' + linha.slice(0, 70) + ')');
  await p.waitForTimeout(1500);
  await p.getByRole('button', { name: /Parar agora/ }).click();
  await p.waitForSelector('.relatorio', { timeout: 8000 });
  const veredito = (await p.locator('.aviso-linha').last().innerText()).replace(/\s+/g, ' ');
  const txt = await p.locator('.relatorio').inputValue();
  ok(/microfone: .+som mais alto \d+%/.test(txt), 'o relatório diz qual microfone e o som mais alto que chegou');
  ok(/está pegando a sua voz, mas o navegador não escreveu|não recebeu som nenhum/.test(veredito), 'sem palavra nenhuma, o teste diz se o problema é o microfone ou o navegador: ' + veredito.slice(0, 90) + '…');
  await p.close();
}
await b.close();
relatorio();
