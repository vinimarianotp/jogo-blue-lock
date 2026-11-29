// Monta a versão de SITE (GitHub Pages) na pasta docs/, a partir de site/ (que é
// a mesma página publicada no Claude) + web/claude-web.js (sala pública por MQTT,
// ditado e voz do navegador, IA pelo Gemini). Uso: node tools/montar-site.mjs
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const BASE = process.env.BDR_BASE || 'https://vinimarianotp.github.io/jogo-blue-lock/';
const TITULO = 'Batalha de Rima Online · 1x1, duplas e trios com jurados e Jurado IA';
const DESCRICAO = 'Jogo de batalha de rima online e grátis: rime no microfone, a sala te ouve ao vivo, o jogo mede seu encaixe no beat e o Jurado IA avalia flow, punchline e fatality. Bate-volta, 45 segundos, trio, campeonato, treino e dicionário de rimas.';

// ---- versão: muda quando qualquer arquivo do jogo muda. Vai no endereço de cada arquivo (?v=...), pra o
// navegador nunca misturar pedaço velho guardado com pedaço novo, e num versao.json que o jogo confere sozinho.
async function listar(dir) {
  const saida = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) saida.push(...(await listar(dir + '/' + e.name)));
    else saida.push(dir + '/' + e.name);
  }
  return saida;
}
const soma = createHash('sha1');
for (const f of [...(await listar(raiz + 'site')), raiz + 'web/claude-web.js'].filter((f) => !f.endsWith('js/versao.js')).sort()) {
  soma.update(f.slice(raiz.length));
  soma.update(await readFile(f));
}
const V = soma.digest('hex').slice(0, 8);
const anterior = await readFile(raiz + 'site/js/versao.js', 'utf8').catch(() => '');
const mesma = anterior.includes(`v: '${V}'`);
const QUANDO = mesma ? (anterior.match(/quando: '([^']*)'/) || [])[1] || new Date().toISOString() : new Date().toISOString();
await writeFile(raiz + 'site/js/versao.js', `// versao.js — gerado por tools/montar-site.mjs a cada montagem (não edite na mão).\n// v muda quando qualquer arquivo do jogo muda; a tela mostra a data pra dar pra conferir qual versão abriu.\nexport const VERSAO = { v: '${V}', quando: '${QUANDO}' };\n`);

await rm(raiz + 'docs', { recursive: true, force: true });
await mkdir(raiz + 'docs/web', { recursive: true });
await cp(raiz + 'site', raiz + 'docs', { recursive: true });
await cp(raiz + 'web/claude-web.js', raiz + 'docs/web/claude-web.js');
// cada import entre os arquivos do jogo carrega o número da versão
let trocados = 0;
for (const f of (await listar(raiz + 'docs/js')).filter((f) => f.endsWith('.js'))) {
  const antes = await readFile(f, 'utf8');
  const depois = antes.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"?]+\.js)\2/g, (_, a, q, caminho) => {
    trocados += 1;
    return `${a}${q}${caminho}?v=${V}${q}`;
  });
  if (depois !== antes) await writeFile(f, depois);
}
if (trocados < 20) throw new Error('quase nenhum import recebeu versão: ' + trocados);
await writeFile(raiz + 'docs/versao.json', JSON.stringify({ v: V, quando: QUANDO }) + '\n');

let corpo = await readFile(raiz + 'site/index.html', 'utf8');
corpo = corpo
  .replace(/<title>[^<]*<\/title>\s*/, '')
  .replace(/<meta name="claude:viewport-fit-sides"[^>]*>\s*/, '')
  .replace(/<meta name="description"[^>]*>\s*/, '')
  .replace(/<link rel="stylesheet" href="css\/fontes.css">\s*<link rel="stylesheet" href="css\/app.css">\s*/, '')
  .replace('<script type="module" src="js/app.js"></script>', `<script src="web/claude-web.js?v=${V}"></script>\n<script type="module" src="js/app.js?v=${V}"></script>`);
if (!corpo.includes('web/claude-web.js')) throw new Error('não achei onde encaixar o claude-web.js');

const ld = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: 'Batalha de Rima',
  url: BASE,
  description: DESCRICAO,
  inLanguage: 'pt-BR',
  genre: ['Música', 'Hip hop', 'Freestyle'],
  gamePlatform: 'Navegador',
  applicationCategory: 'Game',
  operatingSystem: 'Qualquer um com navegador',
  playMode: ['MultiPlayer', 'SinglePlayer'],
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
};
const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${TITULO}</title>
<meta name="description" content="${DESCRICAO}">
<link rel="canonical" href="${BASE}">
<meta name="theme-color" content="#0f0d14">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${TITULO}">
<meta property="og:description" content="${DESCRICAO}">
<meta property="og:url" content="${BASE}">
<meta property="og:image" content="${BASE}capa.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="manifest" href="manifest.webmanifest">
<link rel="stylesheet" href="css/fontes.css?v=${V}">
<link rel="stylesheet" href="css/app.css?v=${V}">
<style>:root{padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
</head>
<body>
${corpo}
<noscript><p style="padding:16px">Batalha de Rima é um jogo de batalha de rima online: 1 contra 1, duplas e trios, com jurados, Jurado IA, campeonato, treino e dicionário de rimas. Ative o JavaScript pra jogar.</p></noscript>
</body>
</html>
`;
await writeFile(raiz + 'docs/index.html', html);
await writeFile(raiz + 'docs/404.html', html.replace('<head>', `<head>\n<meta http-equiv="refresh" content="0; url=${BASE}">`));
await writeFile(raiz + 'docs/.nojekyll', '');
await writeFile(raiz + 'docs/robots.txt', `User-agent: *\nAllow: /\nSitemap: ${BASE}sitemap.xml\n`);
await writeFile(raiz + 'docs/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${BASE}</loc><lastmod>${new Date().toISOString().slice(0, 10)}</lastmod><changefreq>weekly</changefreq></url>\n</urlset>\n`);
await writeFile(raiz + 'docs/manifest.webmanifest', JSON.stringify({ name: 'Batalha de Rima', short_name: 'Batalha de Rima', description: DESCRICAO, lang: 'pt-BR', start_url: './', display: 'standalone', background_color: '#0f0d14', theme_color: '#0f0d14', icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }] }, null, 2));

// ícone e capa saem do próprio desenho em pixel do jogo
const av = await import(raiz + 'site/js/avatar.js');
const mc = { ...av.defaultAvatar(), fundo: 'amarelo' };
await writeFile(raiz + 'docs/favicon.svg', av.avatarSVG(mc, { rosto: true }));
try {
  const { createRequire } = await import('node:module');
  const { chromium } = createRequire('/opt/node-tools/node_modules/')('playwright');
  const fontes = await readFile(raiz + 'site/css/fontes.css', 'utf8');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const rival = { ...av.randomAvatar(() => 0.37), fundo: 'nenhum' };
  await p.setContent(`<style>${fontes}body{margin:0;width:1200px;height:630px;background:radial-gradient(circle at 1px 1px,rgba(21,19,26,.16) 2px,transparent 2.6px) 0 0/16px 16px,#ffd21f;display:grid;grid-template-columns:1.25fr 1fr;align-items:end;overflow:hidden;font-family:Anton,Impact,sans-serif;color:#15131a}h1{font-size:176px;line-height:.86;margin:0 0 20px 56px;text-transform:uppercase;text-shadow:7px 7px 0 #ff3d7f}h1 em{font-style:normal;color:#f6f1e7;-webkit-text-stroke:3px #15131a;text-shadow:7px 7px 0 #15131a}p{font:400 34px 'Permanent Marker',cursive;margin:0 0 60px 60px;max-width:560px}.mcs{display:flex;align-items:flex-end;height:600px}.mcs svg{height:100%;margin-left:-70px;filter:drop-shadow(8px 8px 0 rgba(21,19,26,.9))}</style><div><h1>Batalha <em>de</em> Rima</h1><p>Rime no mic, a sala te ouve e o Jurado IA dá a nota.</p></div><div class="mcs">${av.avatarSVG({ ...mc, fundo: 'nenhum' }, { mood: 'rimando', mic: true })}${av.avatarSVG(rival, { flip: true, mood: 'hype' })}</div>`);
  await p.screenshot({ path: raiz + 'docs/capa.png' });
  await b.close();
} catch (e) {
  console.warn('capa.png não gerada:', e.message);
}
console.log('site montado em docs/ para', BASE, '· versão', V, QUANDO);
