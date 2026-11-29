// Beat por link do YouTube. No site (ALVO=web): cola o link e o jogo abre o tocador dentro da página.
// Dentro do Claude (sem ALVO): o campo não aparece, porque a página não consegue tocar vídeo de fora.
import { lancar, BASE, WEB, preparar, relatorio } from './comum.mjs';
const b = await lancar();
const p = await preparar(await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage());
const ok = (c, m) => { console.log((c ? '  ok  ' : 'FALHOU ') + m); if (!c) process.exitCode = 1; };
await p.goto(BASE + '#local');
await p.waitForSelector('text=Regras da batalha');
ok((await p.locator('#meu-beat').count()) === 1, 'tem o botão de colocar o próprio beat em MP3');
if (!WEB) {
  ok((await p.locator('#link-youtube').count()) === 0 && (await p.getByText('só funciona na versão de site').count()) >= 1, 'dentro do Claude: sem campo de link, com o aviso');
} else {
  await p.fill('#link-youtube', 'isso não é link');
  await p.locator('#link-youtube').press('Enter');
  ok((await p.locator('.aviso', { hasText: 'Não achei o vídeo' }).count()) === 1, 'link inválido avisa');
  await p.fill('#link-youtube', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s');
  await p.fill('#bpm-youtube', '92');
  await p.locator('#link-youtube').press('Enter');
  await p.waitForFunction(() => /escolhido/.test(document.querySelector('#link-youtube').placeholder), null, { timeout: 4000 }).catch(() => {});
  ok(/escolhido/.test(await p.locator('#link-youtube').getAttribute('placeholder')), 'link aceito e guardado como beat da sala');
  await p.getByRole('button', { name: /Começar batalha/ }).click();
  await p.waitForSelector('.arena');
  await p.waitForSelector('#beat-youtube', { timeout: 4000 }).catch(() => {});
  ok((await p.locator('#beat-youtube:not([hidden])').count()) === 1, 'na batalha o tocador do YouTube abre dentro do jogo');
  await p.goto(BASE + '#treino');
  await p.fill('#link-beat-treino', 'https://youtu.be/dQw4w9WgXcQ');
  await p.locator('#link-beat-treino').press('Enter');
  ok(/escolhido/.test(await p.locator('#link-beat-treino').getAttribute('placeholder')), 'treino aceita link curto (youtu.be)');
}
await b.close();
relatorio();
