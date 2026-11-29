// Serve a pasta docs/ (o site montado) em http://localhost:4174 — igual ao GitHub Pages.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = process.env.RAIZ ? (process.env.RAIZ.endsWith('/') ? process.env.RAIZ : process.env.RAIZ + '/') : fileURLToPath(new URL('../docs/', import.meta.url));
const porta = Number(process.env.PORT || 4174);
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const caminho = normalize(join(raiz, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!caminho.startsWith(raiz)) throw new Error('fora');
    const dados = await readFile(caminho);
    res.writeHead(200, { 'content-type': tipos[extname(caminho)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(dados);
  } catch {
    res.writeHead(404);
    res.end('nada aqui');
  }
}).listen(porta, () => console.log('http://localhost:' + porta));
