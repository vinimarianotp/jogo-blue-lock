// Coisas comuns dos testes da versão de site (tools/web): corretor MQTT local,
// servidor da página de teste, navegador e o carregador do claude-web.js no Node.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import mqttPacket from 'mqtt-packet';
import WebSocket from 'ws';

// BDR_WEB aponta outro arquivo no lugar do de verdade (pra conferir que os testes pegam um defeito plantado numa cópia).
export const ARQUIVO = process.env.BDR_WEB || fileURLToPath(new URL('../../web/claude-web.js', import.meta.url));

/** O Chromium dos testes (Playwright já instalado na máquina). */
export function navegador() {
  const require = createRequire('/opt/node-tools/node_modules/');
  return require('playwright').chromium.launch();
}

export const ok = (cond, msg) => {
  console.log((cond ? '  ok  ' : 'FALHOU ') + msg);
  if (!cond) process.exitCode = 1;
  return !!cond;
};
export const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** Espera `fn` dar verdadeiro; devolve quantos ms levou, ou -1 se estourou o prazo. */
export async function ate(fn, prazo = 2000, passo = 20) {
  const t0 = Date.now();
  for (;;) {
    if (await fn()) return Date.now() - t0;
    if (Date.now() - t0 > prazo) return -1;
    await dormir(passo);
  }
}

/** Sobe o corretor local num processo à parte (pra poder matar de verdade no meio do teste). */
export function subirCorretor(porta = 1885) {
  const proc = spawn(process.execPath, [fileURLToPath(new URL('./broker-local.mjs', import.meta.url)), String(porta)], { stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((pronto, falhou) => {
    proc.stdout.on('data', (d) => {
      if (process.env.DBG) process.stdout.write(d);
      if (String(d).includes('ws://')) {
        pronto({
          porta,
          matar: () =>
            new Promise((r) => {
              if (proc.exitCode !== null || proc.signalCode) return r();
              proc.once('exit', () => r());
              proc.kill('SIGKILL');
            }),
        });
      }
    });
    proc.once('exit', (c) => falhou(new Error(`corretor da porta ${porta} saiu (${c})`)));
  });
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

/** Servidor mínimo: `rotas` é { '/caminho': 'html' | (url) => 'html' }; /claude-web.js (e /web/claude-web.js)
 *  sai do arquivo de verdade; o resto, se `pasta` vier, sai dela (pra servir o site/ do jogo). */
export function subirPagina(rotas, pasta = '') {
  const servidor = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/claude-web.js' || url.pathname === '/web/claude-web.js') {
        res.writeHead(200, { 'content-type': TIPOS['.js'], 'cache-control': 'no-store' });
        return res.end(await readFile(ARQUIVO));
      }
      const rota = rotas[url.pathname];
      if (rota !== undefined) {
        res.writeHead(200, { 'content-type': TIPOS['.html'], 'cache-control': 'no-store' });
        return res.end(typeof rota === 'function' ? rota(url) : rota);
      }
      if (!pasta) throw new Error('nada');
      const caminho = normalize(join(pasta, decodeURIComponent(url.pathname)));
      if (!caminho.startsWith(pasta)) throw new Error('fora da pasta');
      const dados = await readFile(caminho);
      res.writeHead(200, { 'content-type': TIPOS[extname(caminho)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(dados);
    } catch {
      res.writeHead(404);
      res.end('nada aqui');
    }
  });
  return new Promise((pronto) => servidor.listen(0, '127.0.0.1', () => pronto({ base: `http://localhost:${servidor.address().port}`, fechar: () => servidor.close() })));
}

/** Roda o claude-web.js dentro do Node com uma `window` de mentira; devolve essa janela (com `.claude`). */
export function carregarNoNode(janela = {}) {
  const w = { navigator: { userAgent: 'node' }, ...janela };
  new Function('window', readFileSync(ARQUIVO, 'utf8'))(w);
  return w;
}

/** Um cliente MQTT cru, feito com outras peças (ws + mqtt-packet): enxerga e escreve o que passa no fio. */
export async function clienteCru(porta = 1885) {
  const ws = new WebSocket(`ws://localhost:${porta}/mqtt`, 'mqtt');
  const leitor = mqttPacket.parser({ protocolVersion: 4 });
  const recebidos = []; // { topico, corpo, em }
  let conectou;
  const conectado = new Promise((r) => (conectou = r));
  leitor.on('packet', (p) => {
    if (p.cmd === 'connack' || p.cmd === 'suback') conectou();
    if (p.cmd === 'publish') recebidos.push({ topico: p.topic, corpo: p.payload.toString('utf8'), em: Date.now() });
  });
  ws.on('message', (d) => leitor.parse(d));
  await new Promise((r, j) => {
    ws.once('open', r);
    ws.once('error', j);
  });
  ws.send(mqttPacket.generate({ cmd: 'connect', protocolId: 'MQTT', protocolVersion: 4, clean: true, clientId: 'cru' + Math.random().toString(36).slice(2, 10), keepalive: 60 }));
  await conectado;
  return {
    recebidos,
    async assinar(filtro) {
      const pronto = new Promise((r) => (conectou = r));
      ws.send(mqttPacket.generate({ cmd: 'subscribe', messageId: 1, subscriptions: [{ topic: filtro, qos: 0 }] }));
      await pronto;
    },
    publicar: (topico, corpo) => ws.send(mqttPacket.generate({ cmd: 'publish', topic: topico, payload: corpo, qos: 0, retain: false })),
    fechar: () => ws.close(),
  };
}
