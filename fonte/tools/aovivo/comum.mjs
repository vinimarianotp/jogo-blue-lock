// Coisas comuns dos testes de voz ao vivo e de ritmo no navegador:
// um servidor mínimo (site/js + páginas de teste) e o Chromium com microfone de mentira.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire('/opt/node-tools/node_modules/');
export const { chromium } = require('playwright');

const raiz = fileURLToPath(new URL('../../site/', import.meta.url));
const tipos = { '.js': 'text/javascript; charset=utf-8', '.html': 'text/html; charset=utf-8' };

/** Sobe o servidor. `paginas` = { '/nome.html': '<html…>' }. Devolve { base, fechar }. */
export async function servir(paginas) {
  const srv = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (paginas[url.pathname]) {
        res.writeHead(200, { 'content-type': tipos['.html'], 'cache-control': 'no-store' });
        return res.end(paginas[url.pathname]);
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
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${srv.address().port}`, fechar: () => new Promise((r) => srv.close(r)) };
}

/** O microfone de mentira do Chromium solta um bipe; a permissão é aceita sozinha. */
export const abrirNavegador = () => chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

export function placar() {
  let falhas = 0;
  let certas = 0;
  return {
    ok(cond, msg, detalhe = '') {
      if (cond) certas += 1;
      else falhas += 1;
      console.log(`  ${cond ? 'ok    ' : 'FALHOU'} ${msg}${detalhe === '' ? '' : ' — ' + detalhe}`);
      return !!cond;
    },
    titulo: (t) => console.log('\n' + t),
    fim() {
      console.log(`\n${falhas ? 'FALHOU' : 'TUDO CERTO'}: ${certas} certas, ${falhas} falhas`);
      return falhas;
    },
  };
}

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Espera até fn() devolver algo verdadeiro (ou estourar o prazo: devolve o último valor). */
export async function ate(fn, prazo = 15000, passo = 100) {
  const fim = Date.now() + prazo;
  let v;
  for (;;) {
    v = await fn();
    if (v || Date.now() > fim) return v;
    await dormir(passo);
  }
}

/** Junta erros de console e de página (os testes exigem zero). */
export function vigiar(pagina, rotulo, erros) {
  pagina.on('pageerror', (e) => erros.push(`${rotulo} PAGEERROR ${e.message}`));
  pagina.on('console', (m) => {
    if (m.type() === 'error') erros.push(`${rotulo} ${m.text()}`);
  });
  return pagina;
}
