// Servidor de desenvolvimento: embrulha site/index.html no mesmo esqueleto que a
// publicação usa e injeta a imitação das capacidades (tools/mock-claude.js).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../site/', import.meta.url));
const porta = Number(process.env.PORT || 4173);
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const reset = ':root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}';

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/__mock.js') {
      res.writeHead(200, { 'content-type': tipos['.js'] });
      return res.end(await readFile(new URL('./mock-claude.js', import.meta.url)));
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const pagina = await readFile(join(raiz, 'index.html'), 'utf8');
      res.writeHead(200, { 'content-type': tipos['.html'], 'cache-control': 'no-store' });
      return res.end(`<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${reset}</style><script src="/__mock.js"></script></head><body>${pagina}</body></html>`);
    }
    const caminho = normalize(join(raiz, decodeURIComponent(url.pathname)));
    if (!caminho.startsWith(raiz)) throw new Error('fora');
    const dados = await readFile(caminho);
    res.writeHead(200, { 'content-type': tipos[extname(caminho)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(dados);
  } catch {
    res.writeHead(404);
    res.end('nada aqui');
  }
}).listen(porta, () => console.log('http://localhost:' + porta));
