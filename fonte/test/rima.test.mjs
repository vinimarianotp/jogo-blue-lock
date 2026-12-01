// Testes do motor de rimas.  Rodar:  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  limpar, ultimaPalavra, silabas, silabaTonica, chaveRima, nivelRima, analisarVersos, criarDicionario,
} from '../site/js/rima.js';

const nivel = (a, b, esperado) =>
  assert.equal(nivelRima(a, b), esperado, `${a} × ${b}: ${JSON.stringify(chaveRima(a))} ${JSON.stringify(chaveRima(b))}`);

test('rimas perfeitas (nível 2)', () => {
  for (const [a, b] of [
    ['amor', 'calor'], ['coração', 'emoção'], ['batalha', 'navalha'], ['rima', 'cima'], ['favela', 'janela'],
    ['mel', 'céu'], ['falou', 'chegou'], ['dinheiro', 'primeiro'], ['quebrada', 'parada'], ['mano', 'humano'],
    ['gente', 'mente'], ['mundo', 'profundo'], ['verdade', 'cidade'], ['hoje', 'foge'], ['guerra', 'terra'],
    ['sonho', 'risonho'], ['filho', 'brilho'], ['viagem', 'coragem'], ['ninguém', 'alguém'], ['irmã', 'manhã'],
    ['pão', 'mão'], ['limões', 'corações'], ['pães', 'mães'], ['jardim', 'ruim'], ['lua', 'rua'], ['dia', 'alegria'],
    ['boa', 'pessoa'], ['ideia', 'plateia'], ['feio', 'meio'], ['história', 'glória'], ['sério', 'mistério'],
  ]) nivel(a, b, 2);
});

test('pronúncia brasileira entra na rima perfeita', () => {
  nivel('paz', 'mais', 2);            // vogal tônica + s/z final ganha i
  nivel('três', 'seis', 2);
  nivel('voz', 'depois', 2);
  nivel('luz', 'azuis', 2);
  nivel('brasil', 'viu', 2);          // l final = u
  nivel('sal', 'mau', 2);
  nivel('papel', 'céu', 2);
  nivel('rio', 'partiu', 2);          // -io tônico = -iu
  nivel('navio', 'brasil', 2);
  nivel('voo', 'vou', 2);
  nivel('falou', 'avô', 2);           // ou = ô
  nivel('beijo', 'desejo', 2);        // ei = e antes de j/x/r
  nivel('peixe', 'mexe', 2);
  nivel('caixa', 'graxa', 2);
  nivel('casa', 'brasa', 2);          // s entre vogais = z
  nivel('paço', 'passo', 2);          // ç = ss
  nivel('acha', 'taxa', 2);           // ch = x
  nivel('também', 'bem', 2);          // -ém = -em
  nivel('falarão', 'coração', 2);
  nivel('água', 'mágoa', 2);
  nivel('saiu', 'caiu', 2);
  nivel('azul', 'tatu', 2);
});

test('timbre aberto × fechado rebaixa para nível 1', () => {
  nivel('você', 'café', 1);
  nivel('avó', 'avô', 1);
  nivel('meu', 'céu', 1);
  nivel('herói', 'foi', 1);
  nivel('falou', 'avó', 1);
  nivel('café', 'boné', 2);
  nivel('dói', 'herói', 2);
});

test('rimas toantes / imperfeitas (nível 1)', () => {
  nivel('boca', 'moda', 1);
  nivel('vida', 'rima', 1);
  // na fala (e no rap) o r do fim some: "falar" soa "falá" e rima cheio com "lá"; "fuder" com "você"
  nivel('falar', 'lá', 2);
  nivel('mulher', 'café', 2);
  nivel('fuder', 'você', 2);
  nivel('leite', 'sete', 1);
  nivel('casa', 'mala', 1);
  nivel('carro', 'caro', 1);
  nivel('música', 'única', 1);
  nivel('também', 'mãe', 1);
  nivel('sol', 'falou', 1);
  nivel('tempo', 'vento', 1);
  nivel('favela', 'janelas', 1);      // singular × plural
});

test('não rimam (nível 0)', () => {
  nivel('casa', 'mesa', 0);
  nivel('amor', 'amar', 0);
  nivel('rima', 'remo', 0);
  nivel('mau', 'gato', 0);            // ditongo "au" não é a-o
  nivel('canto', 'gato', 0);          // vogal nasal é outra classe
  nivel('mundo', 'tudo', 0);
  nivel('falam', 'falarão', 0);       // -am átono × -ão tônico
  nivel('sábia', 'sabia', 0);
  nivel('amor', 'amor', 0);           // mesma palavra
  nivel('Amor!', 'amor', 0);
  nivel('', 'amor', 0);
  nivel('tsc', 'amor', 0);
});

test('tônica: acento gráfico e regra geral', () => {
  assert.equal(chaveRima('café').perfeita, 'e');
  assert.equal(chaveRima('boné').perfeita, 'e');
  assert.equal(chaveRima('cafe').perfeita, 'e');                    // digitado sem acento → café
  assert.equal(chaveRima('sábado').perfeita, 'abadu');
  nivel('sábado', 'cágado', 1);
  assert.equal(chaveRima('órfão').perfeita, 'orfãw');               // agudo vence o til
  assert.equal(chaveRima('irmãzinha').perfeita, 'iNa');             // til fora da última sílaba não é tônica
  assert.equal(chaveRima('falam').perfeita, 'alãw');
  assert.equal(chaveRima('jovens').perfeita, 'ovẽys');
  assert.equal(chaveRima('jardins').perfeita, 'ĩs');
  assert.equal(chaveRima('ruim').perfeita, 'ĩ');
  assert.equal(chaveRima('rainha').perfeita, 'iNa');
  assert.equal(chaveRima('saída').perfeita, 'ida');
  assert.equal(chaveRima('porque').perfeita, 'orki');
  assert.equal(chaveRima('aqui').perfeita, 'i');
  assert.equal(chaveRima('tsc'), null);
  assert.deepEqual(Object.keys(chaveRima('amor')).slice(0, 2), ['perfeita', 'toante']);
});

test('digitação de chat: sem acento, abreviações, estrangeirismos, hífen', () => {
  nivel('coracao', 'emoção', 2);
  nivel('voce', 'bebê', 2);
  nivel('musica', 'única', 1);
  nivel('tambem', 'ninguem', 2);
  nivel('possivel', 'incrível', 2);
  nivel('vc', 'bebê', 2);
  nivel('vc', 'você', 0);             // mesma palavra
  nivel('flw', 'chegou', 2);
  nivel('mlk', 'cheque', 2);
  nivel('manooo', 'humano', 2);
  nivel('flow', 'falou', 2);
  nivel('show', 'gol', 2);
  nivel('rock', 'choque', 2);
  nivel('funk', 'tanque', 2);
  nivel('beat', 'convite', 2);
  nivel('internet', 'sete', 2);
  nivel('rap', 'crepe', 2);
  nivel('freestyle', 'ensaio', 2);
  nivel('guarda-chuva', 'luva', 2);
  nivel('amá-la', 'fala', 2);
  nivel('vê-lo', 'cabelo', 2);
  nivel("d'água", 'mágoa', 2);
});

test('limpar e ultimaPalavra', () => {
  assert.equal(limpar('  Batalha!! '), 'batalha');
  assert.equal(limpar('CORAÇÃO'), 'coração');
  assert.equal(limpar('«guarda-chuva»'), 'guarda-chuva');
  assert.equal(limpar('123'), '');
  assert.equal(limpar('...'), '');
  assert.equal(limpar(null), '');
  assert.equal(ultimaPalavra('E aí, mano!!! 🔥'), 'mano');
  assert.equal(ultimaPalavra('tá ligado? kkkk'), 'ligado');
  assert.equal(ultimaPalavra('vou te dar uma surra...'), 'surra');
  assert.equal(ultimaPalavra('(risos) hahaha'), 'risos');
  assert.equal(ultimaPalavra('é nóis ✌'), 'nóis');
  assert.equal(ultimaPalavra('cheguei em 2024'), 'em');
  assert.equal(ultimaPalavra('sente o flow, vc'), 'vc');
  assert.equal(ultimaPalavra('123 !!!'), '');
  assert.equal(ultimaPalavra(''), '');
  assert.equal(ultimaPalavra(undefined), '');
});

test('sílabas', () => {
  const s = (p) => silabas(p).join('-');
  assert.equal(s('batalha'), 'ba-ta-lha');
  assert.equal(s('coração'), 'co-ra-ção');
  assert.equal(s('história'), 'his-tó-ria');
  assert.equal(s('água'), 'á-gua');
  assert.equal(s('carro'), 'car-ro');
  assert.equal(s('abraço'), 'a-bra-ço');
  assert.equal(s('transporte'), 'trans-por-te');
  assert.equal(s('ideia'), 'i-dei-a');
  assert.equal(s('saída'), 'sa-í-da');
  assert.equal(s('rainha'), 'ra-i-nha');
  assert.equal(s('quieto'), 'qui-e-to');
  assert.equal(s('guerra'), 'guer-ra');
  assert.equal(silabaTonica('batalha'), 1);
  assert.equal(silabaTonica('coração'), 2);
  assert.equal(silabaTonica('música'), 0);
  assert.deepEqual(silabas(''), []);
});

test('analisarVersos: estrofe de 6 versos', () => {
  const versos = [
    'Cheguei na batalha com o microfone na mão',      // 0
    'Minha rima é pesada, vem do coração',            // 1  rima com 0 (perfeita)
    'Tu fala demais mas não tem emoção',              // 2  rima com 1 (perfeita)  → 3 seguidos: bônus
    'Eu vim da quebrada, respeita a favela',          // 3  —
    'Meu verso é a chave que abre a janela',          // 4  rima com 3 (perfeita)
    'Agora sai fora que a noite é bela!!! 🔥',         // 5  rima com 4 (perfeita)  → bônus
  ];
  const r = analisarVersos(versos);
  assert.deepEqual(r.rimas.map((x) => [x.linha, x.com, x.nivel]), [[1, 0, 2], [2, 1, 2], [4, 3, 2], [5, 4, 2]]);
  assert.equal(r.rimas[0].palavra, 'coração');
  assert.equal(r.rimas[0].par, 'mão');
  assert.equal(r.pontos, 2 + 3 + 2 + 3);
  assert.equal(r.combo, 3);
  assert.deepEqual(analisarVersos(versos), r);         // determinístico
});

test('analisarVersos: esquema ABAB, toantes, repetição e entradas ruins', () => {
  const abab = analisarVersos(['olha o sol', 'vem pra rua', 'futebol', 'olha a lua']);
  assert.deepEqual(abab.rimas.map((x) => [x.linha, x.com, x.nivel]), [[2, 0, 2], [3, 1, 2]]);
  assert.equal(abab.combo, 3);
  assert.equal(abab.pontos, 2 + 3);
  const toante = analisarVersos(['abre a boca', 'tá na moda']);
  assert.deepEqual(toante.rimas.map((x) => x.nivel), [1]);
  assert.equal(toante.pontos, 1);
  assert.equal(toante.combo, 2);
  const repetida = analisarVersos(['meu amor', 'teu amor', 'nosso amor']);
  assert.equal(repetida.rimas.length, 0);
  assert.equal(repetida.pontos, 0);
  assert.equal(repetida.combo, 0);
  const longe = analisarVersos(['coração', 'um', 'dois', 'cinco', 'emoção']);   // mais de 3 versos atrás
  assert.equal(longe.rimas.length, 0);
  assert.deepEqual(analisarVersos([]), { rimas: [], pontos: 0, combo: 0 });
  assert.deepEqual(analisarVersos(null), { rimas: [], pontos: 0, combo: 0 });
  assert.equal(analisarVersos(['', null, 42, '...']).rimas.length, 0);
});

test('dicionário: carrega rápido e sugere palavras comuns primeiro', () => {
  const texto = fs.readFileSync(new URL('../site/data/palavras.txt', import.meta.url), 'utf8');
  const t0 = performance.now();
  const dic = criarDicionario(texto);
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, `indexação levou ${ms.toFixed(0)} ms`);
  assert.ok(dic.tamanho >= 60000 && dic.tamanho <= 120000, `tamanho ${dic.tamanho}`);
  assert.ok(Buffer.byteLength(texto) <= 1_300_000);
  assert.ok(dic.tem('coração') && dic.tem('Batalha') && !dic.tem('xyzqw'));

  const cor = dic.buscar('coração', { limite: 30 });
  assert.equal(cor.palavra, 'coração');
  for (const p of ['então', 'mão', 'irmão', 'razão', 'paixão', 'canção']) assert.ok(cor.perfeitas.includes(p), `coração → ${p} no top 30`);
  assert.ok(!cor.perfeitas.includes('coração'));
  assert.equal(cor.perfeitas.length, 30);
  const top = dic.buscar('coração').perfeitas;           // limite padrão: 60
  assert.equal(top.length, 60);
  assert.ok(top.includes('emoção') && top.includes('canção'), `emoção/canção no top 60: ${top.join(' ')}`);

  const bat = dic.buscar('batalha').perfeitas;
  for (const p of ['trabalha', 'falha', 'navalha', 'medalha']) assert.ok(bat.includes(p), `batalha → ${p}`);
  const br = dic.buscar('brasil').perfeitas;
  for (const p of ['mil', 'viu', 'abril', 'frio']) assert.ok(br.includes(p), `brasil → ${p}`);
  const fav = dic.buscar('favela').perfeitas;
  for (const p of ['janela', 'bela', 'novela', 'panela']) assert.ok(fav.includes(p), `favela → ${p}`);
  assert.ok(!fav.includes('pela') && !dic.buscar('você').perfeitas.includes('que'), 'palavras gramaticais não entram nas sugestões');
  assert.ok(dic.buscar('paz').perfeitas.includes('mais'));
  assert.ok(dic.buscar('flow').perfeitas.includes('falou'));
  assert.ok(dic.buscar('amor').toantes.includes('falou'));
  assert.ok(dic.buscar('avó').perfeitas.includes('só'));
  assert.ok(!dic.buscar('avó').perfeitas.includes('avô'), 'timbre oposto vai para as toantes');
  assert.ok(dic.buscar('avó').toantes.includes('avô') || dic.buscar('avó', { limite: 300 }).toantes.includes('avô'));

  // digitação sem acento e abreviação resolvem para a grafia certa
  assert.equal(dic.buscar('coracao').palavra, 'coração');
  assert.equal(dic.buscar('musica').palavra, 'música');
  assert.equal(dic.buscar('voce').palavra, 'você');
  assert.equal(dic.buscar('vc').palavra, 'você');
  assert.deepEqual(dic.buscar('').perfeitas, []);
  assert.deepEqual(dic.buscar('!!!').toantes, []);

  // nada de xingamento de identidade
  for (const p of ['viado', 'bicha', 'retardado', 'traveco', 'boiola']) assert.ok(!dic.tem(p), p);

  assert.deepEqual(dic.sugestoes('cora', 3), ['coração', 'coragem', 'corações']);
  assert.equal(dic.sugestoes('musi', 1)[0], 'música');
  assert.deepEqual(dic.sugestoes(''), []);

  let semente = 7;
  const rng = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 200; i++) {
    const p = dic.aleatoria({ rng });
    assert.ok(p.length >= 4 && dic.posicao(p) >= 0 && dic.posicao(p) < 4000, p);
    assert.ok(dic.buscar(p, { limite: 4 }).perfeitas.length >= 3, `${p} tem poucas rimas`);
  }
});

test('dicionário: indexação em fatias (modo do navegador)', () => {
  const dic = criarDicionario('amor\ncalor\ndor\nflor\nmesa\n', { adiar: true });
  assert.equal(dic.indexadas, 0);
  assert.equal(dic.indexar(0), true);
  assert.equal(dic.indexadas, 5);
  assert.deepEqual(dic.buscar('amor').perfeitas, ['calor', 'dor', 'flor']);
  assert.deepEqual(dic.buscar('amor').toantes, []);
});
