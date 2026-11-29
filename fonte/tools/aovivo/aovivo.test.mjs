// aovivo.js fora do navegador: tem que carregar e ficar mudo.  Uso: node --test tools/aovivo/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { vozDisponivel, criarVozAoVivo, _afinarSdp } from '../../site/js/aovivo.js';

test('sem RTCPeerConnection: vozDisponivel() é false e a voz nasce muda', async () => {
  assert.equal(typeof RTCPeerConnection, 'undefined');
  assert.equal(vozDisponivel(), false);
  const recados = [];
  let mudou = 0;
  const voz = criarVozAoVivo({ canal: { emitir: (t, d) => recados.push(d), escutar: () => () => {} }, meuPeer: 'a', aoMudar: () => (mudou += 1) });
  assert.equal(voz.definirPares(['b', 'c']), false);
  assert.equal(await voz.ligarMic(), false);
  assert.equal(voz.micLigado(), false);
  assert.equal(voz.transmitir(true), false);
  assert.equal(voz.ouvirSo(['b']), false);
  assert.equal(voz.fluxoDoMic(), null);
  assert.equal(voz.nivelDe('b'), 0);
  assert.equal(voz.destravar(), false);
  assert.deepEqual(voz.estado(), { mic: 'sem', transmitindo: false, pares: {}, travado: false });
  assert.equal(voz.sair(), false);
  assert.equal(recados.length, 0);
  assert.equal(mudou, 0);
  // argumentos faltando também não lançam
  assert.equal(criarVozAoVivo().estado().mic, 'sem');
  assert.equal(criarVozAoVivo({}).sair(), false);
});

const CHROME = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'c=IN IP4 0.0.0.0', 'a=mid:0', 'a=sendrecv', 'a=rtpmap:111 opus/48000/2', 'a=rtcp-fb:111 transport-cc', 'a=fmtp:111 minptime=10;useinbandfec=1', ''].join('\r\n');
const fmtp = (sdp) => sdp.split('\r\n').filter((l) => l.startsWith('a=fmtp:'));

test('_afinarSdp: pede mono com DTX só na linha do Opus', () => {
  const s = _afinarSdp(CHROME);
  assert.deepEqual(fmtp(s), ['a=fmtp:111 minptime=10;useinbandfec=1;stereo=0;sprop-stereo=0;usedtx=1']);
  assert.equal(s.replace(/a=fmtp:[^\r\n]*/, ''), CHROME.replace(/a=fmtp:[^\r\n]*/, ''), 'o resto fica igual');
  assert.equal(_afinarSdp(s), s, 'aplicar duas vezes não muda mais nada');
  // estéreo pedido por outro navegador (jeito do Firefox escrever) vira mono
  const ff = CHROME.replace('a=rtpmap:111 opus/48000/2', 'a=rtpmap:109 opus/48000/2').replace('a=fmtp:111 minptime=10;useinbandfec=1', 'a=fmtp:109 maxplaybackrate=48000;stereo=1;useinbandfec=1\r\na=fmtp:101 0-15');
  assert.deepEqual(fmtp(_afinarSdp(ff)), ['a=fmtp:109 maxplaybackrate=48000;useinbandfec=1;stereo=0;sprop-stereo=0;usedtx=1', 'a=fmtp:101 0-15']);
  // Opus sem linha fmtp: ganha uma, logo depois do rtpmap
  const sem = CHROME.replace('a=fmtp:111 minptime=10;useinbandfec=1\r\n', '');
  assert.ok(_afinarSdp(sem).includes('a=rtpmap:111 opus/48000/2\r\na=fmtp:111 stereo=0;sprop-stereo=0;usedtx=1\r\na=rtcp-fb'));
  // sem Opus, ou lixo: devolve como veio
  const pcmu = CHROME.replace('opus/48000/2', 'PCMU/8000');
  assert.equal(_afinarSdp(pcmu), pcmu);
  assert.equal(_afinarSdp(''), '');
  assert.equal(_afinarSdp(undefined), undefined);
  assert.equal(_afinarSdp(null), null);
});
