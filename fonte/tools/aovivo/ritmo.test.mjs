// Contas do ritmo.js fora do navegador.  Uso: node --test tools/aovivo/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ritmo from '../../site/js/ritmo.js';

const { encaixeDosAtaques, pausasDosAtaques, constanciaDosAtaques, criarMedidorDeRitmo, _criarDetector } = ritmo;

/** Sorteio com semente (mulberry32): o teste dá sempre o mesmo resultado. */
function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const media = (v) => v.reduce((s, x) => s + x, 0) / v.length;
const BPMS = [82, 90, 130, 140, 142]; // os beats do jogo

/** n ataques em casas sorteadas de uma grade (passos por tempo), com atraso fixo e tremor de ±jit ms. */
function naGrade({ bpm, porTempo, n = 60, atraso = 0, jit = 0, r = sorteio(1), inicio = 5000, ocupa = 0.7 }) {
  const passo = 60000 / bpm / porTempo;
  const t = [];
  for (let k = 0; t.length < n; k++) if (r() < ocupa) t.push(inicio + k * passo + atraso + (r() * 2 - 1) * jit);
  return t;
}

// ------------------------------------------------------------ encaixe

test('encaixe: semicolcheias cravadas com 137 ms de atraso fixo passam de 90', () => {
  for (const bpm of BPMS) {
    const r = encaixeDosAtaques(naGrade({ bpm, porTempo: 4, atraso: 137 }), bpm, 5000);
    assert.equal(r.n, 60);
    assert.ok(r.encaixe > 90, `${bpm} bpm: ${r.encaixe}`);
    assert.equal(r.grade, 16);
    // o atraso fixo não muda nada, nem o ponto de partida da grade
    assert.equal(encaixeDosAtaques(naGrade({ bpm, porTempo: 4, atraso: 0 }), bpm, 5000).encaixe, r.encaixe);
    assert.equal(encaixeDosAtaques(naGrade({ bpm, porTempo: 4, atraso: 137 }), bpm, 123456.7).encaixe, r.encaixe);
  }
});

test('encaixe: com tremor de ±15 ms ainda passa de 70', () => {
  const notas = [];
  for (const bpm of BPMS) {
    for (let s = 1; s <= 20; s++) {
      const r = encaixeDosAtaques(naGrade({ bpm, porTempo: 4, atraso: 137, jit: 15, r: sorteio(s) }), bpm, 5000);
      assert.ok(r.encaixe > 70, `${bpm} bpm, semente ${s}: ${r.encaixe}`);
      notas.push(r.encaixe);
    }
  }
  console.log(`    ±15 ms: média ${media(notas).toFixed(1)}, pior ${Math.min(...notas)}`);
});

test('encaixe: 60 ataques sorteados dão menos de 25 na média de 50 sementes', () => {
  const notas = [];
  for (let s = 1; s <= 50; s++) {
    const r = sorteio(s);
    const t = Array.from({ length: 60 }, () => r() * 30000);
    notas.push(encaixeDosAtaques(t, 90, 0).encaixe);
  }
  console.log(`    sorteados: média ${media(notas).toFixed(1)}, maior ${Math.max(...notas)}`);
  assert.ok(media(notas) < 25, `média ${media(notas)}`);
  assert.ok(Math.max(...notas) < 40, `maior ${Math.max(...notas)}`);
});

test('encaixe: menos de 8 ataques ou sem bpm não tem nota', () => {
  const t = naGrade({ bpm: 90, porTempo: 4, n: 7 });
  assert.deepEqual(encaixeDosAtaques(t, 90, 5000), { encaixe: null, grade: null, n: 7 });
  assert.equal(encaixeDosAtaques(naGrade({ bpm: 90, porTempo: 4, n: 8 }), 90, 5000).encaixe, 100);
  const cheio = naGrade({ bpm: 90, porTempo: 4 });
  for (const bpm of [0, null, undefined, NaN, -90, Infinity, 'x']) assert.equal(encaixeDosAtaques(cheio, bpm, 0).encaixe, null, String(bpm));
  assert.deepEqual(encaixeDosAtaques([], 90, 0), { encaixe: null, grade: null, n: 0 });
  assert.deepEqual(encaixeDosAtaques(null, 90, 0), { encaixe: null, grade: null, n: 0 });
  assert.equal(encaixeDosAtaques([1, NaN, 'a', Infinity, 2], 90).n, 2, 'lixo fica de fora');
  assert.equal(encaixeDosAtaques(Float64Array.from(cheio), 90, 5000).encaixe, 100, 'aceita vetor tipado');
});

test('encaixe: colcheias e suingue escolhem a grade 8; semicolcheias, a 16', () => {
  for (const bpm of BPMS) {
    const tempo = 60000 / bpm;
    for (const jit of [0, 12]) {
      const retas = encaixeDosAtaques(naGrade({ bpm, porTempo: 2, atraso: 80, jit, r: sorteio(7) }), bpm, 5000);
      assert.equal(retas.grade, 8, `colcheias retas ${bpm} ±${jit}`);
      assert.ok(retas.encaixe > 70, `colcheias retas ${bpm} ±${jit}: ${retas.encaixe}`);
      // suingue: a colcheia do contratempo atrasa (60% e 2/3 do tempo)
      for (const suingue of [0.6, 2 / 3]) {
        const r = sorteio(3);
        const t = [];
        for (let k = 0; k < 40; k++) t.push(5000 + k * tempo + (r() * 2 - 1) * jit, 5000 + (k + suingue) * tempo + (r() * 2 - 1) * jit);
        const s = encaixeDosAtaques(t, bpm, 5000);
        assert.equal(s.grade, 8, `suingue ${suingue.toFixed(2)} ${bpm} ±${jit}`);
      }
      assert.equal(encaixeDosAtaques(naGrade({ bpm, porTempo: 4, jit, r: sorteio(9) }), bpm, 5000).grade, 16, `semicolcheias ${bpm} ±${jit}`);
    }
  }
  // o suingue de semicolcheia dos beats do jogo (57% e 60%) ainda encaixa bem na grade 16
  for (const [bpm, sw] of [[90, 0.57], [82, 0.6]]) {
    const dp = 60000 / bpm / 4;
    const t = Array.from({ length: 64 }, (_, n) => 5000 + n * dp + (n % 2 ? (sw - 0.5) * 2 * dp : 0));
    const r = encaixeDosAtaques(t, bpm, 5000);
    console.log(`    suingue ${sw} do beat de ${bpm} bpm: encaixe ${r.encaixe}`);
    assert.equal(r.grade, 16);
    assert.ok(r.encaixe > 70, String(r.encaixe));
  }
});

// -------------------------------------------------------------- pausas

test('pausas: vãos de 1 s ou mais entre o primeiro e o último ataque', () => {
  assert.deepEqual(pausasDosAtaques([]), { pausas: 0, maiorPausa: 0 });
  assert.deepEqual(pausasDosAtaques(null), { pausas: 0, maiorPausa: 0 });
  assert.deepEqual(pausasDosAtaques([1234]), { pausas: 0, maiorPausa: 0 });
  assert.deepEqual(pausasDosAtaques([0, 400, 1600, 4100]), { pausas: 2, maiorPausa: 2.5 }, 'vãos de 0,4 / 1,2 / 2,5 s');
  assert.deepEqual(pausasDosAtaques([4100, 0, 1600, 400]), { pausas: 2, maiorPausa: 2.5 }, 'fora de ordem dá no mesmo');
  assert.deepEqual(pausasDosAtaques([0, 999, 1998]), { pausas: 0, maiorPausa: 0 }, '0,999 s ainda não é pausa');
  assert.deepEqual(pausasDosAtaques([0, 1000]), { pausas: 1, maiorPausa: 1 }, '1,0 s já é');
  // seis semicolcheias a 90 bpm dão 1 s, mas a conta em ponto flutuante devolve 999,9999999999991
  const p16 = 60000 / 90 / 4;
  assert.ok(5000 + 7 * p16 - (5000 + p16) < 1000);
  assert.deepEqual(pausasDosAtaques([5000 + p16, 5000 + 7 * p16]), { pausas: 1, maiorPausa: 1 }, 'resto de ponto flutuante não derruba o 1,0');
  assert.deepEqual(pausasDosAtaques([0, 1260, 1500]), { pausas: 1, maiorPausa: 1.3 }, 'uma casa decimal');
  assert.deepEqual(pausasDosAtaques(naGrade({ bpm: 90, porTempo: 4 })), { pausas: 0, maiorPausa: 0 }, 'rima corrida não tem pausa');
});

// ---------------------------------------------------------- constância

test('constância: funciona sem bpm e separa fala regular de fala solta', () => {
  assert.equal(constanciaDosAtaques([]), 0);
  assert.equal(constanciaDosAtaques([0, 100, 200, 300]), 0, 'poucos intervalos');
  assert.ok(constanciaDosAtaques(naGrade({ bpm: 90, porTempo: 4, ocupa: 1 })) > 95, 'metrônomo');
  const mista = constanciaDosAtaques(naGrade({ bpm: 90, porTempo: 4, ocupa: 0.7 }));
  assert.ok(mista > 90, `colcheias e semicolcheias misturadas: ${mista}`);
  const tremida = [];
  const semPulso = [];
  for (let s = 1; s <= 30; s++) {
    tremida.push(constanciaDosAtaques(naGrade({ bpm: 90, porTempo: 4, jit: 15, r: sorteio(s) })));
    const r = sorteio(100 + s);
    let t = 0;
    semPulso.push(constanciaDosAtaques(Array.from({ length: 60 }, () => (t += 90 - 250 * Math.log(1 - r())))));
  }
  console.log(`    constância: ±15 ms ${media(tremida).toFixed(1)}, soltos ${media(semPulso).toFixed(1)}`);
  assert.ok(media(tremida) > 60, `±15 ms: ${media(tremida)}`);
  assert.ok(media(semPulso) < 25, `soltos: ${media(semPulso)}`);
  // um respiro no meio não estraga
  const comRespiro = naGrade({ bpm: 90, porTempo: 4, n: 30, ocupa: 1 }).concat(naGrade({ bpm: 90, porTempo: 4, n: 30, ocupa: 1, inicio: 5000 + 30 * (60000 / 90 / 4) + 2777 }));
  assert.ok(constanciaDosAtaques(comRespiro) > 95, 'respiro fica de fora');
});

// ------------------------------------------------- detector, sem navegador
// Mesma conta do navegador, com os filtros do WebAudio refeitos aqui (biquad do "cookbook").

const TAXA = 48000;
function biquad(tipo, f, q) {
  const w = (2 * Math.PI * f) / TAXA;
  const c = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  const b0 = tipo === 'alta' ? (1 + c) / 2 : (1 - c) / 2;
  const b1 = tipo === 'alta' ? -(1 + c) : 1 - c;
  const a0 = 1 + al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b0 * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}
/** filtro: false = sem a faixa da voz (o som inteiro vira "voz"); fatia: false = sem conferir a fatia de energia. */
function ouvir(som, { filtro = true, fatia = true } = {}) {
  const fs = filtro ? [biquad('alta', 150, 0.5412), biquad('alta', 150, 1.3066), biquad('baixa', 4000, 0.5412), biquad('baixa', 4000, 1.3066)] : [];
  const x = Float32Array.from(som, (v) => fs.reduce((s, f) => f(s), v));
  const inteiro = filtro && fatia ? som : null;
  const ataques = [];
  const d = _criarDetector(TAXA, { aoAtaque: (t, pico, troca) => (troca ? (ataques[ataques.length - 1] = { t: t * 1000, pico }) : ataques.push({ t: t * 1000, pico })) });
  for (let i = 0; i < x.length; i += 441) d.alimentar(x, inteiro, i, Math.min(x.length, i + 441), i); // pedaços de tamanho torto, como no navegador
  // o mesmo corte do medidor: sai quem ficou 20 dB abaixo das sílabas fortes
  const picos = ataques.map((a) => a.pico).sort((a, b) => a - b);
  const forte = picos[Math.floor(0.75 * (picos.length - 1))];
  return ataques.filter((a) => ataques.length < 4 || a.pico >= Math.max(-55, forte - 20)).map((a) => a.t);
}
/** Rajadas de 300 Hz com 20 ms de ataque (a "voz" do teste). */
function rajadas(som, quando, amp = 0.5) {
  for (const t of quando) {
    const i0 = Math.round(t * TAXA);
    for (let i = 0; i < 0.12 * TAXA && i0 + i < som.length; i++) {
      const s = i / TAXA;
      som[i0 + i] += amp * (s < 0.02 ? s / 0.02 : s < 0.08 ? 1 : 1 - (s - 0.08) / 0.04) * Math.sin(2 * Math.PI * 300 * s);
    }
  }
}
/** Bumbo sintético: seno de 60 Hz morrendo. */
function bumbos(som, quando, amp = 0.5) {
  for (const t of quando) {
    const i0 = Math.round(t * TAXA);
    for (let i = 0; i < 0.45 * TAXA && i0 + i < som.length; i++) som[i0 + i] += amp * Math.exp(-i / TAXA / 0.09) * Math.sin((2 * Math.PI * 60 * i) / TAXA);
  }
}
const SEG = 16;
const T16 = 60 / 90 / 4;
const tempos4 = Array.from({ length: Math.floor((SEG - 1) / (4 * T16)) }, (_, k) => 0.5 + k * 4 * T16);
const casas = (r) => Array.from({ length: Math.floor((SEG - 1) / T16) }, (_, k) => 0.5 + k * T16).filter(() => r() < 0.65);
function soltas(r) {
  const t = [];
  for (let x = 0.5; x < SEG - 0.5; x += 0.22 + r() * 0.5) t.push(x);
  return t;
}
const perto = (ataques, quando, ms = 45) => quando.filter((t) => ataques.some((a) => Math.abs(a - t * 1000) < ms)).length;

test('detector: acha as rajadas da grade e não inventa ataque no silêncio nem no chiado', () => {
  const r = sorteio(11);
  const quando = casas(r);
  const som = new Float32Array(SEG * TAXA);
  rajadas(som, quando);
  const a = ouvir(som);
  const achou = perto(a, quando) / quando.length;
  const nota = encaixeDosAtaques(a, 90, 500);
  console.log(`    na grade: ${a.length} ataques pra ${quando.length} rajadas (${Math.round(achou * 100)}% achadas), encaixe ${nota.encaixe}`);
  assert.ok(achou >= 0.9, `achou ${achou}`);
  assert.ok(a.length <= quando.length, 'sem ataque a mais');
  assert.ok(nota.encaixe > 90, String(nota.encaixe));
  for (let i = 1; i < a.length; i++) assert.ok(a[i] - a[i - 1] >= 90, 'no mínimo 90 ms entre ataques');
  assert.equal(ouvir(new Float32Array(4 * TAXA)).length, 0, 'silêncio');
  const chiado = Float32Array.from({ length: 6 * TAXA }, () => (r() * 2 - 1) * 0.01);
  assert.equal(ouvir(chiado).length, 0, 'chiado parado não é ataque');
});

test('detector: rajadas soltas não encaixam; o bumbo do beat não entra na conta por causa do filtro', () => {
  const linhas = [];
  for (const semente of [21, 22, 23, 24]) {
    const r = sorteio(semente);
    const quando = soltas(r);
    const limpa = new Float32Array(SEG * TAXA);
    rajadas(limpa, quando);
    const comBumbo = Float32Array.from(limpa);
    bumbos(comBumbo, tempos4);
    // bumbo "sozinho" = longe de qualquer rajada: se virar ataque, foi o beat que entrou na conta
    const sozinhos = tempos4.filter((t) => !quando.some((q) => q > t - 0.2 && q < t + 0.1));
    const a0 = ouvir(limpa);
    const a1 = ouvir(comBumbo);
    const a2 = ouvir(comBumbo, { filtro: false });
    const n0 = encaixeDosAtaques(a0, 90, 500).encaixe;
    const n1 = encaixeDosAtaques(a1, 90, 500).encaixe;
    const n2 = encaixeDosAtaques(a2, 90, 500).encaixe;
    linhas.push(`semente ${semente}: sem bumbo ${n0}, com bumbo ${n1} (${perto(a1, sozinhos, 30)}/${sozinhos.length} bumbos viraram ataque), sem filtro ${n2} (${perto(a2, sozinhos, 30)}/${sozinhos.length})`);
    assert.ok(n0 < 30, `soltas: ${n0}`);
    assert.ok(n1 < 40, `soltas com bumbo: ${n1}`);
    assert.ok(perto(a1, quando) / quando.length >= 0.9, 'as rajadas continuam achadas com o bumbo por baixo');
    assert.equal(perto(a1, sozinhos, 30), 0, 'com o filtro nenhum bumbo vira ataque');
    assert.ok(perto(a2, sozinhos, 30) >= sozinhos.length * 0.8, 'sem o filtro o bumbo vira ataque (o teste tem dente)');
  }
  console.log('    ' + linhas.join('\n    '));
});

test('detector: MC calado e só o bumbo vazando não vira ritmo perfeito', () => {
  const som = new Float32Array(SEG * TAXA);
  bumbos(som, tempos4);
  const soFiltro = ouvir(som, { fatia: false });
  const completo = ouvir(som);
  console.log(`    só o bumbo: ${soFiltro.length} ataques só com o filtro (encaixe ${encaixeDosAtaques(soFiltro, 90, 500).encaixe}); ${completo.length} conferindo a fatia de energia na faixa da voz`);
  assert.ok(soFiltro.length >= tempos4.length * 0.8, 'só o filtro não basta quando não há voz pra comparar');
  assert.equal(completo.length, 0, 'com a fatia de energia, o bumbo sozinho não dá ataque nenhum');
  // e a voz junto com o bumbo (mesma hora, mesmo volume) continua valendo
  const junto = new Float32Array(SEG * TAXA);
  bumbos(junto, tempos4);
  rajadas(junto, tempos4);
  assert.ok(perto(ouvir(junto), tempos4) >= tempos4.length * 0.9, 'voz em cima do bumbo é achada');
});

// ------------------------------------------------- onde não tem navegador

test('sem AudioContext o medidor não nasce e nada lança erro', () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(criarMedidorDeRitmo(), null);
  assert.equal(criarMedidorDeRitmo({}), null);
  assert.equal(criarMedidorDeRitmo({ fluxo: { getAudioTracks: () => [{}] } }), null);
  assert.equal(criarMedidorDeRitmo({ ctx: {}, fluxo: null }), null);
});
