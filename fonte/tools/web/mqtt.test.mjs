// Testes de unidade (Node) do cliente MQTT que mora dentro de web/claude-web.js e das
// funções puras da voz e da IA. Uso: node --test tools/web/mqtt.test.mjs
// O mqtt-packet (que vem junto com o aedes) serve de gabarito: o que eu monto ele tem
// que entender, e o que ele monta eu tenho que entender.
import test from 'node:test';
import assert from 'node:assert/strict';
import mqttPacket from 'mqtt-packet';
import { carregarNoNode } from './comum.mjs';

const { mqtt, picar, escolherVoz, lerJson, peer } = carregarNoNode().claude._interno;
const bytes = (u8) => Array.from(u8);
const texto = (u8) => new TextDecoder().decode(u8);

/** Passa bytes pelo leitor do mqtt-packet e devolve os pacotes que ele entendeu. */
function gabarito(u8) {
  const p = mqttPacket.parser({ protocolVersion: 4 });
  const vistos = [];
  p.on('packet', (x) => vistos.push(x));
  p.on('error', (e) => {
    throw e;
  });
  p.parse(Buffer.from(u8));
  return vistos;
}

/** Um PUBLISH cujo "remaining length" dá exatamente `tam`. */
function publishDeTamanho(tam, topico = 'bdr1/sala/p/abcdefgh12345678') {
  const corpo = new Uint8Array(tam - 2 - topico.length).fill(0x61);
  return { topico, corpo, pacote: mqtt.publish(topico, corpo) };
}

test('varint: tamanhos nas viradas de 1, 2, 3 e 4 bytes', () => {
  assert.deepEqual(mqtt.varint(0), [0x00]);
  assert.deepEqual(mqtt.varint(127), [0x7f]);
  assert.deepEqual(mqtt.varint(128), [0x80, 0x01]);
  assert.deepEqual(mqtt.varint(16383), [0xff, 0x7f]);
  assert.deepEqual(mqtt.varint(16384), [0x80, 0x80, 0x01]);
  assert.deepEqual(mqtt.varint(2097151), [0xff, 0xff, 0x7f]);
  assert.deepEqual(mqtt.varint(2097152), [0x80, 0x80, 0x80, 0x01]);
  assert.deepEqual(mqtt.varint(268435455), [0xff, 0xff, 0xff, 0x7f]);
});

test('publish: vai e volta inteiro em 127, 128, 16383 e 16384 bytes', () => {
  for (const tam of [127, 128, 16383, 16384, 2097151, 2097152]) {
    const { topico, corpo, pacote } = publishDeTamanho(tam);
    const cabeca = 1 + mqtt.varint(tam).length;
    assert.equal(pacote.length, cabeca + tam, `tamanho total com ${tam}`);
    assert.deepEqual(bytes(pacote.subarray(1, cabeca)), mqtt.varint(tam));
    // o meu leitor
    const d = new mqtt.Decodificador(1 << 22);
    const [p, ...resto] = d.empurrar(pacote);
    assert.equal(resto.length, 0);
    assert.equal(p.tipo, 3);
    assert.equal(p.corpo.length, tam);
    const m = mqtt.ler(p);
    assert.equal(m.topico, topico);
    assert.equal(m.qos, 0);
    assert.equal(m.payload.length, corpo.length);
    assert.equal(d.resto, null);
    // o gabarito
    const [g] = gabarito(pacote);
    assert.equal(g.cmd, 'publish');
    assert.equal(g.topic, topico);
    assert.equal(g.qos, 0);
    assert.equal(g.retain, false);
    assert.equal(g.payload.length, corpo.length);
  }
});

test('publish partido em dois quadros, em qualquer ponto do corte', () => {
  for (const tam of [60, 128, 300]) {
    const { topico, pacote } = publishDeTamanho(tam);
    for (let corte = 1; corte < pacote.length; corte++) {
      const d = new mqtt.Decodificador();
      assert.equal(d.empurrar(pacote.slice(0, corte)).length, 0, `nada antes da hora (corte ${corte})`);
      const saiu = d.empurrar(pacote.slice(corte));
      assert.equal(saiu.length, 1, `um pacote depois do corte ${corte}`);
      assert.equal(mqtt.ler(saiu[0]).topico, topico);
      assert.equal(saiu[0].corpo.length, tam);
      assert.equal(d.resto, null);
    }
  }
});

test('publish picado byte a byte', () => {
  const { pacote } = publishDeTamanho(200);
  const d = new mqtt.Decodificador();
  let saiu = [];
  for (let i = 0; i < pacote.length; i++) saiu = saiu.concat(d.empurrar(pacote.slice(i, i + 1)));
  assert.equal(saiu.length, 1);
  assert.equal(saiu[0].corpo.length, 200);
});

test('dois (e três) pacotes num quadro só', () => {
  const a = mqtt.publish('bdr1/x/e/sinal', '{"f":"abcdefgh12345678","n":1,"d":"oi"}');
  const b = mqtt.publish('bdr1/x/p/abcdefgh12345678', '');
  const pong = new Uint8Array([0xd0, 0x00]);
  const junto = new Uint8Array([...a, ...pong, ...b]);
  const d = new mqtt.Decodificador();
  const saiu = d.empurrar(junto);
  assert.deepEqual(saiu.map((p) => p.tipo), [3, 13, 3]);
  assert.equal(texto(mqtt.ler(saiu[0]).payload), '{"f":"abcdefgh12345678","n":1,"d":"oi"}');
  assert.equal(mqtt.ler(saiu[2]).payload.length, 0, 'publish vazio (tchau)');
  assert.equal(mqtt.ler(saiu[2]).topico, 'bdr1/x/p/abcdefgh12345678');
});

test('um pacote e meio num quadro, o resto no seguinte', () => {
  const a = mqtt.publish('bdr1/x/e/a', 'primeiro');
  const b = mqtt.publish('bdr1/x/e/b', 'segundo'.repeat(40));
  const junto = new Uint8Array([...a, ...b]);
  const d = new mqtt.Decodificador();
  const um = d.empurrar(junto.slice(0, a.length + 2)); // o corte cai no meio do tamanho do segundo
  assert.equal(um.length, 1);
  assert.equal(texto(mqtt.ler(um[0]).payload), 'primeiro');
  const dois = d.empurrar(junto.slice(a.length + 2));
  assert.equal(dois.length, 1);
  assert.equal(texto(mqtt.ler(dois[0]).payload), 'segundo'.repeat(40));
});

test('aceita ArrayBuffer, e tamanho corrompido estoura em vez de travar', () => {
  const d = new mqtt.Decodificador();
  const pacote = mqtt.publish('t', 'x');
  assert.equal(d.empurrar(pacote.buffer.slice(pacote.byteOffset, pacote.byteOffset + pacote.length)).length, 1);
  assert.throws(() => new mqtt.Decodificador().empurrar(new Uint8Array([0x30, 0xff, 0xff, 0xff, 0xff, 0x01])), /tamanho/);
  assert.throws(() => new mqtt.Decodificador(1000).empurrar(new Uint8Array([0x30, 0xe9, 0x07])), /grande/);
});

test('o que eu monto o gabarito entende: connect, subscribe, unsubscribe, ping, disconnect', () => {
  const [c] = gabarito(mqtt.connect({ clientId: 'bdrabc123', keepalive: 60 }));
  assert.equal(c.cmd, 'connect');
  assert.equal(c.protocolId, 'MQTT');
  assert.equal(c.protocolVersion, 4);
  assert.equal(c.clean, true);
  assert.equal(c.keepalive, 60);
  assert.equal(c.clientId, 'bdrabc123');
  assert.equal(c.will, undefined);
  assert.equal(c.username, undefined);

  const [s] = gabarito(mqtt.subscribe(7, ['bdr1/bdr-abc12/#', 'bdr1/bdr-abc12.h/#']));
  assert.equal(s.cmd, 'subscribe');
  assert.equal(s.messageId, 7);
  assert.deepEqual(s.subscriptions.map((x) => [x.topic, x.qos]), [['bdr1/bdr-abc12/#', 0], ['bdr1/bdr-abc12.h/#', 0]]);

  const [u] = gabarito(mqtt.unsubscribe(65535, ['bdr1/bdr-abc12/#']));
  assert.equal(u.cmd, 'unsubscribe');
  assert.equal(u.messageId, 65535);
  assert.deepEqual(u.unsubscriptions, ['bdr1/bdr-abc12/#']);

  assert.equal(gabarito(mqtt.pingreq())[0].cmd, 'pingreq');
  assert.equal(gabarito(mqtt.disconnect())[0].cmd, 'disconnect');
  const [ack] = gabarito(mqtt.puback(513));
  assert.equal(ack.cmd, 'puback');
  assert.equal(ack.messageId, 513);

  const [p] = gabarito(mqtt.publish('bdr1/s/e/sinal', '{"d":"ação"}'));
  assert.equal(p.payload.toString('utf8'), '{"d":"ação"}');
});

test('o que o gabarito monta eu entendo: connack, suback, publish QoS 1, pingresp', () => {
  const gerar = (p) => new Uint8Array(mqttPacket.generate(p));
  const d = new mqtt.Decodificador();
  const fluxo = new Uint8Array([
    ...gerar({ cmd: 'connack', returnCode: 0, sessionPresent: false }),
    ...gerar({ cmd: 'suback', messageId: 300, granted: [0, 128] }),
    ...gerar({ cmd: 'publish', topic: 'bdr1/s/p/abcdefgh12345678', payload: '{"s":3,"p":{"n":"Zé"}}', qos: 1, messageId: 4660 }),
    ...gerar({ cmd: 'pingresp' }),
    ...gerar({ cmd: 'connack', returnCode: 5, sessionPresent: false }),
  ]);
  const [ok, sub, pub, pong, negado] = d.empurrar(fluxo);
  assert.equal(ok.tipo, 2);
  assert.equal(mqtt.ler(ok).codigo, 0);
  assert.equal(sub.tipo, 9);
  assert.deepEqual(mqtt.ler(sub), { id: 300, codigos: [0, 128] });
  const m = mqtt.ler(pub);
  assert.equal(m.qos, 1);
  assert.equal(m.id, 4660);
  assert.equal(m.topico, 'bdr1/s/p/abcdefgh12345678');
  assert.equal(texto(m.payload), '{"s":3,"p":{"n":"Zé"}}');
  assert.equal(pong.tipo, 13);
  assert.equal(mqtt.ler(negado).codigo, 5);
});

test('cada aba tem um peer de 16 letras/números', () => {
  assert.match(peer, /^[a-z0-9]{16}$/);
  assert.notEqual(peer, carregarNoNode().claude._interno.peer);
});

test('sem WebSocket, sem voz e sem chave: use() devolve null, nunca estoura', async () => {
  const { claude } = carregarNoNode();
  assert.equal(claude.web, true);
  for (const nome of ['room', 'dictation', 'tts', 'sample', 'db', '', undefined]) assert.equal(await claude.use(nome), null, String(nome));
  assert.equal(claude.temChaveIA(), false);
  assert.equal(claude.guardarChaveIA('x'), false, 'sem localStorage não guarda, mas também não estoura');
});

test('dentro do Claude de verdade o arquivo não mexe em nada', () => {
  const plataforma = { use: async () => 'a de verdade' };
  assert.equal(carregarNoNode({ claude: plataforma }).claude, plataforma);
});

test('voz: texto vira pedaços curtos, um por verso', () => {
  assert.deepEqual(picar('Cheguei na batalha\n\ncom o **flow** afiado\n'), ['Cheguei na batalha', 'com o flow afiado']);
  const longo = picar('palavra '.repeat(120) + 'fim. ' + 'outra frase bem comprida, cheia de vírgula, que não acaba nunca mais. '.repeat(6));
  assert.ok(longo.length > 4);
  assert.ok(longo.every((p) => p.length > 0 && p.length <= 220), 'nenhum pedaço passa de 220 letras');
  assert.equal(longo.join(' ').replace(/\s+/g, ' '), ('palavra '.repeat(120) + 'fim. ' + 'outra frase bem comprida, cheia de vírgula, que não acaba nunca mais. '.repeat(6)).trim().replace(/\s+/g, ' '), 'nenhuma palavra se perde');
  assert.deepEqual(picar('   \n  '), []);
});

test('voz: prefere pt-BR, depois outro português, senão nenhuma', () => {
  const v = (name, lang, extra) => ({ name, lang, ...extra });
  const lista = [v('Samantha', 'en-US', { default: true }), v('Joana', 'pt-PT'), v('Luciana', 'pt-BR'), v('Google português do Brasil', 'pt-BR')];
  assert.equal(escolherVoz(lista, 'pt-BR').name, 'Google português do Brasil');
  assert.equal(escolherVoz(lista.slice(0, 3), 'pt-BR').name, 'Luciana');
  assert.equal(escolherVoz(lista.slice(0, 2), 'pt-BR').name, 'Joana');
  assert.equal(escolherVoz(lista.slice(0, 1), 'pt-BR'), null);
  assert.equal(escolherVoz([v('Felipe', 'pt_BR')], 'pt-BR').name, 'Felipe', 'Android escreve pt_BR');
  assert.equal(escolherVoz(lista, 'en-US').name, 'Samantha');
  assert.equal(escolherVoz([], 'pt-BR'), null);
});

test('IA: leitura tolerante do JSON', () => {
  assert.deepEqual(lerJson('{"flow":7}'), [{ flow: 7 }]);
  assert.deepEqual(lerJson('  [1,2]\n'), [[1, 2]]);
  assert.deepEqual(lerJson('null'), [null], 'null é um valor JSON válido');
  assert.deepEqual(lerJson('Claro!\n```json\n{"flow":7,"comentario":"boa"}\n```\nÉ isso.'), [{ flow: 7, comentario: 'boa' }]);
  assert.deepEqual(lerJson('```\n[1]\n```'), [[1]]);
  assert.deepEqual(lerJson('Segue a nota: {"flow":7,"rima":[1,2]} valeu'), [{ flow: 7, rima: [1, 2] }]);
  assert.equal(lerJson('sem json nenhum'), null);
  assert.equal(lerJson('{"a":1} e {"b":2}'), null, 'dois valores não valem');
  assert.equal(lerJson('{"cortado":'), null);
  assert.equal(lerJson(''), null);
});
