// Testa site/js/ritmo.js num Chromium sem tela, em tempo real: uma "voz" sintetizada
// (oscilador de 300 Hz abrindo e fechando, 20 ms de ataque) sai por um MediaStreamDestination
// e entra no medidor como se fosse o microfone. Com e sem bumbo de 60 Hz por baixo.
// Uso: node tools/aovivo/testa-ritmo.mjs
import { servir, abrirNavegador, placar, vigiar } from './comum.mjs';

const PAGINA = `<!doctype html><meta charset=utf8><title>ritmo</title>
<button id=toque>toque</button>
<script type=module>
  import { criarMedidorDeRitmo } from '/js/ritmo.js';
  document.getElementById('toque').addEventListener('click', () => { window.tocou = true; });

  /**
   * Toca todos os cenários ao mesmo tempo (cada um no seu MediaStreamDestination) e mede cada um.
   * cenario: { nome, voz: [s desde o tempo 1], bumbo: [s], faixa, ctxProprio, semBatida, semBpm,
   *            esticar: o beat tocado anda esse tanto mais devagar que o bpm informado (1 = igual) }
   */
  window.rodar = async (cenarios, { bpm, segundos, travadas = 0 }) => {
    const palco = new AudioContext();   // onde o som é feito
    const escuta = new AudioContext();  // onde os medidores escutam (outro relógio, como na vida real)
    await Promise.all([palco.resume(), escuta.resume()]);
    const AMP = 0.5;
    const t0 = palco.currentTime + 0.7;                           // tempo 1, no relógio do palco
    const inicio = performance.now() + (t0 - palco.currentTime) * 1000; // o mesmo instante em performance.now()
    const tempo = 60 / bpm;
    const rodadas = cenarios.map((c) => {
      const saida = palco.createMediaStreamDestination();
      if (c.voz && c.voz.length) {
        const osc = palco.createOscillator(); osc.frequency.value = 300;
        const g = palco.createGain(); g.gain.value = 0;
        for (const s of c.voz) {
          const t = t0 + s;
          g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(AMP, t + 0.02);
          g.gain.setValueAtTime(AMP, t + 0.08); g.gain.linearRampToValueAtTime(0, t + 0.12);
        }
        osc.connect(g); g.connect(saida); osc.start();
      }
      for (const s of c.bumbo || []) {                            // seno de 60 Hz morrendo, no mesmo volume da voz
        const t = t0 + s;
        const osc = palco.createOscillator(); osc.frequency.value = 60;
        const g = palco.createGain(); g.gain.setValueAtTime(AMP, t); g.gain.setTargetAtTime(0, t, 0.09);
        osc.connect(g); g.connect(saida); osc.start(t); osc.stop(t + 0.6);
      }
      const opcoes = { fluxo: saida.stream };
      if (!c.ctxProprio) opcoes.ctx = escuta;
      if ('faixa' in c) opcoes.faixa = c.faixa;
      const medidor = criarMedidorDeRitmo(opcoes);
      return { c, medidor };
    });
    if (rodadas.some((r) => !r.medidor)) return { erro: 'medidor não nasceu' };
    for (const r of rodadas) r.medidor.comecar(r.c.semBpm ? {} : { bpm, inicio });
    // a cada tempo, como o aoBater do audio.js: um setTimeout que cai mais ou menos na hora
    for (const r of rodadas) {
      if (r.c.semBatida) continue;
      const passo = tempo * (r.c.esticar || 1);
      for (let k = 1; k * passo < segundos; k++) setTimeout(() => r.medidor.batida(performance.now()), (t0 + k * passo - palco.currentTime) * 1000);
    }
    // travadas: a página fica presa (como numa animação pesada) e o medidor não pode perder som
    for (let k = 1; k <= travadas; k++) setTimeout(() => { const fim = performance.now() + 250; while (performance.now() < fim); }, 700 + k * (segundos * 1000 / (travadas + 1)));
    let vu = 0;
    const olhar = setInterval(() => { vu = Math.max(vu, rodadas[0].medidor.nivel()); }, 50);
    await new Promise((r) => setTimeout(r, 700 + segundos * 1000 + 300));
    clearInterval(olhar);
    const saida = rodadas.map(({ c, medidor }) => {
      const r = medidor.parar();
      const x = { nome: c.nome, r, de_novo: medidor.resultado(), ataques: medidor._ataques().map((a) => a.t - inicio), estado: medidor._estado() };
      medidor.encerrar();
      x.depois = [medidor.nivel(), medidor.comecar({ bpm }), JSON.stringify(medidor.resultado()) === JSON.stringify(r)];
      return x;
    });
    await Promise.all([palco.close(), escuta.close()]);
    return { saida, vu, taxa: [palco.sampleRate, escuta.sampleRate] };
  };
  window.pronto = true;
</script>`;

/** Sorteio com semente (mulberry32). */
function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BPM = 90;
const SEG = 16;
const T16 = 60 / BPM / 4;
const naGrade = (r) => Array.from({ length: Math.floor(SEG / T16) }, (_, k) => k * T16).filter(() => r() < 0.65);
function soltas(r) {
  const t = [];
  for (let x = 0.1; x < SEG - 0.2; x += 0.22 + r() * 0.5) t.push(x);
  return t;
}
const bumbo = Array.from({ length: Math.floor(SEG / (4 * T16)) }, (_, k) => k * 4 * T16);
const mediana = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];

/**
 * Casa os ataques medidos (ms) com as rajadas tocadas (s). O atraso do caminho é desconhecido:
 * procura o deslocamento que casa mais gente e mede o resto em relação a ele.
 */
function casar(ataques, quando, atrasoFixo = null) {
  let atraso = atrasoFixo;
  if (atraso === null) {
    let melhor = -1;
    for (let d = -100; d <= 400; d += 4) {
      const n = quando.filter((t) => ataques.some((a) => Math.abs(a - t * 1000 - d) < 20)).length;
      if (n > melhor) [melhor, atraso] = [n, d];
    }
    const sobras = quando.map((t) => ataques.map((a) => a - t * 1000 - atraso).sort((x, y) => Math.abs(x) - Math.abs(y))[0]).filter((x) => Math.abs(x) < 40);
    if (sobras.length) atraso += mediana(sobras);
  }
  const erros = [];
  for (const t of quando) {
    const e = ataques.map((a) => a - t * 1000 - atraso).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
    if (e !== undefined && Math.abs(e) < 35) erros.push(e);
  }
  const m = erros.reduce((s, e) => s + e, 0) / Math.max(1, erros.length);
  return { atraso, achadas: erros.length, tremor: Math.sqrt(erros.reduce((s, e) => s + (e - m) ** 2, 0) / Math.max(1, erros.length)) };
}

const { base, fechar } = await servir({ '/ritmo.html': PAGINA });
const nav = await abrirNavegador();
const p = placar();
const erros = [];
const mostrar = (x, extra = '') => `encaixe ${x.r.encaixe}, grade ${x.r.grade}, ${x.r.ataques} ataques, ${x.r.porSegundo}/s, constância ${x.r.constancia}, pausas ${x.r.pausas} (maior ${x.r.maiorPausa} s), falando ${x.r.falando}%${extra}`;

try {
  const pg = vigiar(await nav.newPage(), 'ritmo', erros);
  await pg.goto(base + '/ritmo.html');
  await pg.waitForFunction(() => window.pronto);
  await pg.click('#toque');

  const grade = naGrade(sorteio(5));
  const solta = soltas(sorteio(6));
  // a mesma voz na grade, com dois respiros: 1,33 s e 2,67 s sem ataque
  const comPausas = Array.from({ length: Math.floor(SEG / T16) }, (_, k) => k).filter((k) => !(k >= 20 && k < 27) && !(k >= 50 && k < 65)).map((k) => k * T16);
  const cenarios = [
    { nome: 'voz na grade', voz: grade, ctxProprio: true },
    { nome: 'voz solta', voz: solta },
    { nome: 'voz solta + bumbo', voz: solta, bumbo },
    { nome: 'voz solta + bumbo, SEM o filtro', voz: solta, bumbo, faixa: null },
    { nome: 'voz na grade + bumbo', voz: grade, bumbo },
    { nome: 'voz na grade, sem batida()', voz: grade, semBatida: true },
    { nome: 'voz na grade, sem bpm', voz: grade, semBpm: true },
    { nome: 'voz na grade com respiros', voz: comPausas },
    { nome: 'silêncio', voz: [] },
    // o beat de verdade 1% mais lento que o bpm informado: sem batida() a fase roda uma semicolcheia inteira em 16 s
    { nome: 'beat 1% fora, com batida()', voz: grade.map((t) => t * 1.01), esticar: 1.01 },
    { nome: 'beat 1% fora, sem batida()', voz: grade.map((t) => t * 1.01), esticar: 1.01, semBatida: true },
    { nome: 'só o bumbo (MC calado)', voz: [], bumbo },
  ];
  // É um teste em tempo real: com a máquina muito ocupada o próprio som do Chromium engasga (o tremor
  // dos ataques, que é de ~1,5 ms, passa de 6 ms). Rodada assim não mede o módulo: repete, até 3 vezes.
  let res;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    console.log(`tocando ${cenarios.length} cenários por ${SEG} s a ${BPM} bpm…`);
    res = await pg.evaluate(([c, o]) => window.rodar(c, o), [cenarios, { bpm: BPM, segundos: SEG }]);
    if (res.erro) throw new Error(res.erro);
    const controle = [['voz na grade', grade], ['voz solta', solta]].map(([nome, quando]) => casar(res.saida.find((x) => x.nome === nome).ataques, quando).tremor);
    const perdas = res.saida.reduce((n, x) => n + x.estado.buracos, 0);
    if (Math.max(...controle) <= 6 && perdas === 0) break;
    console.log(`  rodada ${tentativa} descartada: máquina ocupada (tremor ±${Math.max(...controle).toFixed(1)} ms, ${perdas} leituras perdidas)`);
  }
  const de = (nome) => res.saida.find((x) => x.nome === nome);
  console.log(`taxas de amostragem (palco / escuta): ${res.taxa.join(' / ')} Hz`);

  p.titulo('(b) voz na grade de semicolcheias × voz solta');
  let x = de('voz na grade');
  let c = casar(x.ataques, grade);
  console.log('   ', mostrar(x, `; ${c.achadas}/${grade.length} rajadas achadas, atraso do caminho ${c.atraso.toFixed(0)} ms, tremor ±${c.tremor.toFixed(1)} ms`));
  p.ok(x.r.encaixe > 60, 'na grade: encaixe > 60', x.r.encaixe);
  p.ok(c.achadas / grade.length >= 0.8, 'na grade: pelo menos 80% das rajadas achadas', `${Math.round((100 * c.achadas) / grade.length)}%`);
  p.ok(x.r.ataques <= grade.length * 1.05, 'sem ataques inventados', `${x.r.ataques} pra ${grade.length} rajadas`);
  p.ok(x.r.grade === 16, 'grade 16');
  p.ok(x.estado.meuContexto === true && x.estado.contexto === 'running', 'este medidor criou o próprio AudioContext', `${x.estado.taxa} Hz`);
  p.ok(JSON.stringify(x.r) === JSON.stringify(x.de_novo) && x.depois[0] === 0 && x.depois[1] === false && x.depois[2] === true, 'parar() congela o resultado; depois de encerrar() nada mexe');
  p.ok(res.vu > 0.5 && res.vu <= 1, 'nivel() acompanha a voz', res.vu.toFixed(2));
  x = de('voz solta');
  c = casar(x.ataques, solta);
  console.log('   ', mostrar(x, `; ${c.achadas}/${solta.length} rajadas achadas, tremor ±${c.tremor.toFixed(1)} ms`));
  p.ok(x.r.encaixe < 30, 'solta: encaixe < 30', x.r.encaixe);
  p.ok(c.achadas / solta.length >= 0.8, 'solta: as rajadas também são achadas (a nota baixa é do ritmo, não de surdez)', `${Math.round((100 * c.achadas) / solta.length)}%`);
  const semBumbo = x.r.encaixe;
  const atrasoDoCaminho = c.atraso;

  p.titulo('(c) bumbo de 60 Hz em todo tempo, no mesmo volume da voz');
  // bumbos longe de qualquer rajada: se algum virar ataque, foi o beat que entrou na conta
  const sozinhos = bumbo.filter((t) => !solta.some((q) => q > t - 0.2 && q < t + 0.1));
  x = de('voz solta + bumbo');
  let kb = casar(x.ataques, sozinhos, atrasoDoCaminho).achadas;
  console.log('   ', mostrar(x, `; ${kb}/${sozinhos.length} bumbos viraram ataque`));
  p.ok(x.r.encaixe < 40, 'solta + bumbo: encaixe < 40', x.r.encaixe);
  p.ok(Math.abs(x.r.encaixe - semBumbo) <= 10, 'o bumbo quase não muda a nota', `${semBumbo} sem, ${x.r.encaixe} com`);
  // (fora do tempo real, em ritmo.test.mjs, a conta é exata: zero. Aqui tolero um, que é o que um engasgo do som no meio de um bumbo produz.)
  p.ok(kb <= 1, 'os bumbos não viram ataque', `${kb}/${sozinhos.length}`);
  p.ok(casar(x.ataques, solta).achadas / solta.length >= 0.8, 'a voz continua achada com o bumbo por baixo');
  x = de('voz solta + bumbo, SEM o filtro');
  kb = casar(x.ataques, sozinhos, atrasoDoCaminho).achadas;
  console.log('   ', mostrar(x, `; ${kb}/${sozinhos.length} bumbos viraram ataque`));
  p.ok(kb >= sozinhos.length * 0.7, 'contraprova: sem o filtro de voz os bumbos viram ataque', `${kb}/${sozinhos.length}`);
  x = de('voz na grade + bumbo');
  console.log('   ', mostrar(x));
  p.ok(x.r.encaixe > 60 && x.r.ataques <= grade.length * 1.05, 'na grade + bumbo: encaixe > 60 e sem ataques a mais', x.r.encaixe);
  x = de('só o bumbo (MC calado)');
  console.log('   ', mostrar(x));
  p.ok(x.r.ataques === 0 && x.r.encaixe === null && x.r.falando === 0, 'MC calado, só o bumbo: nenhum ataque, sem nota (o beat sozinho não finge ritmo)', `${x.estado.brutos} ataques brutos`);

  p.titulo('grade, relógio e o resto do resultado');
  x = de('voz na grade, sem batida()');
  console.log('   ', mostrar(x));
  p.ok(x.r.encaixe > 60 && x.estado.desvio === 0, 'sem batida(): vale a grade nominal', x.r.encaixe);
  console.log(`    com batida(): desvio final da grade ${de('voz na grade + bumbo').estado.desvio.toFixed(1)} ms (o atraso do setTimeout, descontado igual de todo ataque)`);
  x = de('beat 1% fora, com batida()');
  const fora = de('beat 1% fora, sem batida()');
  console.log('   ', mostrar(x, `; desvio final da grade ${x.estado.desvio.toFixed(0)} ms`));
  console.log('   ', mostrar(fora));
  p.ok(x.r.encaixe > 60 && fora.r.encaixe < 40, 'beat 1% fora do bpm informado: batida() segura a grade (sem ela a nota cai)', `${x.r.encaixe} com, ${fora.r.encaixe} sem`);
  x = de('voz na grade, sem bpm');
  console.log('   ', mostrar(x));
  p.ok(x.r.encaixe === null && x.r.grade === null && x.r.constancia > 60, 'sem bpm: encaixe null, mas a constância sai', `constância ${x.r.constancia}`);
  x = de('voz na grade com respiros');
  console.log('   ', mostrar(x));
  p.ok(x.r.pausas === 2 && Math.abs(x.r.maiorPausa - 16 * T16) <= 0.1, 'dois respiros: pausas 2 e a maior com ~2,7 s', `${x.r.pausas} pausas, maior ${x.r.maiorPausa} s`);
  const esperado = (100 * comPausas.length * 0.13) / (SEG + 1);
  p.ok(Math.abs(x.r.falando - esperado) <= 8, 'falando ≈ parte do tempo com voz', `${x.r.falando}% (rajadas somam ${esperado.toFixed(0)}%)`);
  x = de('silêncio');
  p.ok(x.r.ataques === 0 && x.r.encaixe === null && x.r.falando === 0 && x.r.pausas === 0 && x.r.maiorPausa === 0 && x.r.porSegundo === 0 && x.r.constancia === 0, 'silêncio: tudo zerado, encaixe null', JSON.stringify(x.r));

  p.titulo('página travando 250 ms seis vezes no meio da medida');
  const res2 = await pg.evaluate(([c2, o]) => window.rodar(c2, o), [[{ nome: 'grade com travadas', voz: grade }, { nome: 'solta com travadas', voz: solta }], { bpm: BPM, segundos: SEG, travadas: 6 }]);
  x = res2.saida[0];
  c = casar(x.ataques, grade);
  console.log('   ', mostrar(x, `; ${c.achadas}/${grade.length} rajadas achadas, tremor ±${c.tremor.toFixed(1)} ms`));
  p.ok(x.r.encaixe > 60 && c.achadas / grade.length >= 0.8, 'na grade: encaixe > 60 e 80% achadas mesmo com a página engasgando', `${x.r.encaixe}, ${Math.round((100 * c.achadas) / grade.length)}%`);
  p.ok(x.estado.buracos === 0, 'nenhum pedaço do som se perdeu nas travadas (o analisador guarda ~0,35 s)');
  p.ok(res2.saida[1].r.encaixe < 30, 'solta: continua < 30', res2.saida[1].r.encaixe);

  p.titulo('console');
  p.ok(erros.length === 0, 'nenhum erro de página ou de console', erros.join(' || '));
} catch (e) {
  p.ok(false, 'o roteiro quebrou', String((e && e.stack) || e));
} finally {
  await nav.close();
  await fechar();
}
process.exit(p.fim() ? 1 : 0);
