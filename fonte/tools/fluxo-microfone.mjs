// Os três consertos do microfone: (1) o tempo só conta com o microfone ouvindo, (2) o fim do verso que chega
// atrasado ainda vale, (3) quem vai rimar abre o microfone antes da vez. E o volume do beat vai até 200%.
// O microfone de mentira demora 1,2 s pra abrir e entrega o fim da fala 1 s depois de parar.
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
const LENTO = 'abre=1200&fecha=1000';

// ------------------------------------------------------------------ Robô MC (no palco)
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[robo] ');
  await p.goto(BASE + '?teste=1&inicia=a&semia=1&' + LENTO + '#treino');
  const vol = p.locator('.volume-beat input').first();
  ok((await vol.getAttribute('max')) === '2', 'treino: o volume do beat vai até 200%');
  ok(Number(await vol.inputValue()) >= 1, 'treino: o beat já vem em 100% (antes vinha em 55%): ' + (await vol.inputValue()));
  await p.getByRole('button', { name: /Entrar no palco/ }).click();
  await p.waitForSelector('.arena');
  // abre o microfone na chamada do round: quando a vez começa ele já está ouvindo
  await p.getByRole('button', { name: /Abrir o microfone/ }).click();
  await p.waitForTimeout(400);
  ok((await p.locator('.no-ar-linha.abrindo').count()) === 1, 'Robô: logo depois do toque avisa "abrindo o microfone"');
  await p.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
  const seg = await p.evaluate(() => Math.round(window.__sala.restante() / 1000));
  ok(seg >= 23, 'Robô: a vez começou com o microfone já aberto e o relógio cheio (' + seg + ' s)');
  await p.evaluate(() => window.__ditar('Cheguei pesado nessa quebrada'));
  await p.waitForTimeout(600);
  // está no meio de um verso (ainda sem fechar) e passa a vez: o fim tem que entrar e o Robô tem que responder a ele
  await p.evaluate(() => window.__comecarAFalar('minha rima é braba e sai na madrugada'));
  await p.getByRole('button', { name: /Terminei/ }).click();
  await p.getByRole('button', { name: /Toque de novo pra passar pro Robô/ }).click();
  await p.waitForFunction(() => window.__sala.versos.length >= 2 && window.__sala.versos.every((v) => v.pid === window.__sala.euPid), null, { timeout: 5000, polling: 50 }).catch(() => {});
  const meus = await p.evaluate(() => window.__sala.versos.map((v) => v.texto.toLowerCase()));
  ok(meus.length >= 2 && /madrugada/.test(meus[meus.length - 1]), 'Robô: o verso que ainda estava saindo da boca entrou na conta (' + meus.join(' / ') + ')');
  await p.waitForFunction(() => window.__sala.vezDoRobo() && window.__sala.versos.length >= 2, null, { timeout: 12000 });
  const dele = await p.evaluate(() => window.__sala.versos.map((v) => v.texto));
  if (!WEB) ok(/ada\W*$/i.test(dele[1]), 'Robô: ele respondeu na rima em que eu fechei (' + dele[1] + ')'); // no site de teste quem responde é a IA simulada
  await p.close();
}

// ------------------------------------------------------- perfil antigo: o beat baixo sobe sozinho
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await preparar(await ctx.newPage(), '[perfil] ');
  await p.goto(BASE + '#treino');
  await p.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => /perfil/.test(x));
    const d = JSON.parse(localStorage.getItem(k));
    delete d.volV;
    d.vol = { geral: 0.9, beat: 0.55, efeitos: 1 };
    localStorage.setItem(k, JSON.stringify(d));
  });
  await p.reload();
  await p.waitForSelector('.volume-beat input');
  ok(Number(await p.locator('.volume-beat input').first().inputValue()) === 1, 'quem já jogava com o beat em 55% volta com ele em 100%');
  await ctx.close();
}

// ---------------------------------------------------------- mesmo aparelho
{
  const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), '[local] ');
  await p.goto(BASE + '?teste=1&inicia=a&' + LENTO + '#local');
  await p.getByRole('button', { name: /Começar batalha/ }).click();
  await p.waitForSelector('.arena');
  // na chamada do round, quem vai rimar já abre o microfone
  await p.getByRole('button', { name: /Abrir o microfone/ }).click();
  await p.waitForSelector('.no-ar-linha.pronto', { timeout: 4000 });
  ok(true, 'mesmo aparelho: o microfone abriu ANTES da vez começar');
  ok(await p.evaluate(() => window.__sala.bat.et === 'intro'), 'mesmo aparelho: ainda é a chamada do round');
  // começa a falar um pouco antes do gongo e fecha depois: a primeira palavra não se perde
  await p.waitForFunction(() => window.__sala.bat.et === 'vez', null, { timeout: 8000 });
  await p.evaluate(() => window.__ditar('Cheguei na batalha com o coração'));
  await p.waitForTimeout(2800); // verso sem par espera a rima; 2,5 s calado e ele fecha sozinho
  const primeiro = await p.evaluate(() => ({ pid: window.__sala.vez().pid, n: window.__sala.versos.length }));
  ok(primeiro.n === 1, 'mesmo aparelho: o verso dito logo no começo da vez entrou');
  // gongo no meio do verso: o texto chega 1,5 s depois e ainda vale pra quem estava rimando
  await p.getByRole('button', { name: /Encerrar a vez/ }).click();
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => window.__sala.bat.et === 'pausa'), 'mesmo aparelho: a vez acabou (troca de MC)');
  await p.evaluate(() => window.__ditar('Minha rima é pura emoção'));
  await p.waitForTimeout(300);
  const depois = await p.evaluate(() => ({ n: window.__sala.versos.length, ri: window.__sala.bat.ri.slice(), dono: window.__sala.versos.map((v) => v.pid) }));
  ok(depois.n === 2 && depois.dono.every((x) => x === primeiro.pid), 'mesmo aparelho: o fim do verso, que chegou depois do gongo, ficou com quem rimou');
  ok(depois.ri[0] + depois.ri[1] > 0, 'mesmo aparelho: a rima fechada depois do gongo valeu ponto (' + depois.ri.join(' x ') + ')');
  ok(await p.evaluate(() => window.__mic() === 'listening'), 'mesmo aparelho: o microfone continua aberto pro próximo MC');
  // depois do tempo de fecho, o que for dito na troca não vai pra ninguém
  await p.waitForFunction(() => Date.now() > window.__sala._fechando.ate, null, { polling: 30, timeout: 6000 });
  const r = await p.evaluate(() => {
    if (window.__sala.bat.et !== 'pausa') return null;
    const n = window.__sala.versos.length;
    window.__ditar('isso aqui não é de ninguém');
    return [n, window.__sala.versos.length];
  });
  if (r) ok(r[0] === r[1], 'mesmo aparelho: passou o tempo de fecho, o que se fala na troca não conta');
  await p.close();
}

// ------------------------------------------------------------- sala online
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const abrir = async (r) => preparar(await ctx.newPage(), `[${r}] `);
  const entrar = async (p, nome, papel) => {
    await p.fill('#entrada-nome', nome);
    await p.locator('.papel-op', { hasText: papel }).first().click();
    await p.locator('form button[type=submit]').click();
  };
  const A = await abrir('A');
  await A.goto(BASE + '?teste=1&inicia=a&' + LENTO);
  await A.getByRole('button', { name: 'Criar sala' }).click();
  await entrar(A, 'Kaique', 'Os dois');
  await A.waitForSelector('.codigo');
  const codigo = (await A.locator('.codigo').innerText()).toLowerCase();
  const B = await abrir('B');
  await B.goto(BASE + '?teste=1&inicia=a&' + LENTO + '#sala-' + codigo);
  await entrar(B, 'Bia', 'Batalhador');
  await B.waitForSelector('text=Esperando Kaique começar', { timeout: 9000 });
  await A.getByText('+ Entrar no time A').click();
  await B.getByText('+ Entrar no time B').click();
  await A.waitForFunction(() => document.querySelectorAll('.vaga.cheia').length === 2, null, { timeout: 5000 });
  await A.getByRole('button', { name: /Começar batalha/ }).click();
  for (const p of [A, B]) await p.waitForSelector('.arena', { timeout: 5000 });
  // quem começa vê o botão de abrir o microfone já na chamada; o outro não
  await A.waitForFunction(() => !!window.__sala.proximoMC(), null, { timeout: 4000 });
  const primeiroEhA = await A.evaluate(() => window.__sala.proximoMC() === window.__sala.pid);
  const [mc, outro] = primeiroEhA ? [A, B] : [B, A];
  await mc.bringToFront();
  ok((await mc.getByRole('button', { name: /Abrir o microfone/ }).count()) === 1 && (await outro.getByRole('button', { name: /Abrir o microfone/ }).count()) === 0, 'online: só quem vai rimar agora vê o botão de abrir o microfone antes da vez');
  await mc.getByRole('button', { name: /Abrir o microfone/ }).click();
  await mc.waitForFunction(() => window.__sala.bat.et === 'vez' && window.__mic() === 'listening', null, { timeout: 9000 });
  ok((await mc.locator('.passar-botao').count()) === 1, 'online: a vez começou com o microfone já no ar');
  await mc.evaluate(() => window.__ditar('Cheguei na batalha com o coração'));
  await outro.waitForFunction(() => window.__sala.versos.length === 1, null, { timeout: 4000 });
  // o dono encerra a vez com o MC no meio de um verso: o microfone fecha 1,5 s depois e o texto chega em seguida
  await mc.evaluate(() => window.__comecarAFalar('Minha rima é pura emoção'));
  await A.bringToFront();
  await A.evaluate(() => window.__sala.pular());
  await mc.waitForFunction(() => window.__sala.bat.et !== 'vez' || window.__sala.vez().pid !== window.__sala.pid, null, { timeout: 4000 });
  await mc.bringToFront();
  await outro.waitForFunction(() => window.__sala.versos.length === 2, null, { timeout: 6000 }).catch(() => {});
  const visto = await outro.evaluate(() => window.__sala.versos.map((v) => v.texto));
  ok(visto.length === 2 && /emoção/.test(visto[1]), 'online: o fim do verso chegou pra sala depois do gongo (' + visto.join(' / ') + ')');
  const ri = await A.evaluate(() => window.__sala.bat.ri.slice());
  ok(ri[0] + ri[1] > 0, 'online: e a rima valeu ponto no placar (' + ri.join(' x ') + ')');
  await mc.waitForFunction(() => window.__mic() === 'idle', null, { timeout: 5000 });
  ok(true, 'online: depois de fechar o verso, o microfone de quem rimou desliga');
  // a vez do outro: ele abre na troca; e na volta de quem já abriu uma vez, o microfone reabre sozinho
  await outro.bringToFront();
  if (await outro.getByRole('button', { name: /Abrir o microfone|Toque e rime/ }).count()) await outro.getByRole('button', { name: /Abrir o microfone|Toque e rime/ }).click();
  await outro.waitForFunction(() => window.__sala.minhaVez() && window.__mic() === 'listening', null, { timeout: 9000 });
  await outro.evaluate(() => window.__ditar('Respondo na lata sem enrolação'));
  // rimou 15 segundos sem respirar: chega tudo de uma vez, sem pontuação. Tem que virar vários versos e nenhum se perder.
  await outro.evaluate(() => window.__ditar('eu venho da quebrada onde o bicho pega de madrugada não tenho medo de nada minha rima é pesada e tu fica calada porque aqui é porrada cheguei na batalha com o coração minha rima é pura emoção solto o verso e vira canção tu não aguenta a pressão'));
  await mc.waitForFunction(() => window.__sala.versos.length >= 8 && /pressão$/.test(window.__sala.versos[window.__sala.versos.length - 1].texto), null, { timeout: 6000 }).catch(() => {});
  const longos = await mc.evaluate(() => window.__sala.versos.map((v) => v.texto));
  ok(longos.length >= 8 && longos.slice(1).join(' ').split(' ').length === 49 && /pressão$/.test(longos[longos.length - 1]) && /quebrada$/.test(longos[1]), 'online: fala comprida sem pausa virou ' + (longos.length - 1) + ' versos, sem perder palavra, e todos chegaram na sala');
  const riLongo = await A.evaluate(() => window.__sala.bat.ri.slice());
  ok(Math.max(...riLongo) >= 8, 'online: e as rimas dela contaram no placar (' + riLongo.join(' x ') + ')');
  await A.evaluate(() => window.__sala.pular());
  // round seguinte: quem já abriu o microfone uma vez não precisa tocar de novo, ele reabre sozinho na chamada
  await A.waitForFunction(() => window.__sala.bat.rd === 2 && window.__sala.bat.et === 'intro', null, { timeout: 40000 });
  const quem = (await A.evaluate(() => window.__sala.souOProximo())) ? A : B;
  await quem.bringToFront();
  await quem.waitForFunction(() => window.__mic() === 'listening', null, { timeout: 5000 });
  ok(await quem.evaluate(() => window.__sala.bat.et === 'intro' || window.__sala.minhaVez()), 'online: no round seguinte o microfone reabriu sozinho, antes da vez, sem toque');
  await ctx.close();
}
await b.close();
relatorio();
