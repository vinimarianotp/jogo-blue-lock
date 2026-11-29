// Corretor MQTT local pros testes da sala do site (aedes em cima de WebSocket).
// Uso: node tools/web/broker-local.mjs [porta]   →   ws://localhost:1885/mqtt
import http from 'node:http';
import { Aedes } from 'aedes';
import { WebSocketServer, createWebSocketStream } from 'ws';

const porta = Number(process.argv[2] || process.env.PORTA || 1885);
const aedes = await Aedes.createBroker();
const servidor = http.createServer((req, res) => {
  res.writeHead(426, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('aqui só tem MQTT por WebSocket, em /mqtt');
});
// O navegador pede o subprotocolo "mqtt"; o ws devolve o primeiro pedido, que é ele.
const wss = new WebSocketServer({ server: servidor, path: '/mqtt' });
wss.on('connection', (ws, req) => aedes.handle(createWebSocketStream(ws), req));
if (process.env.DBG) aedes.on('publish', (p, c) => c && console.log('pub', c.id, p.topic, p.payload.length));
servidor.listen(porta, () => console.log(`corretor mqtt em ws://localhost:${porta}/mqtt`));
