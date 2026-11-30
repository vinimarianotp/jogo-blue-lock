import test from 'node:test';
import assert from 'node:assert/strict';
import { Motor, DUR, FECHO, ordemDoRound, montarChave, proximaLutaDaChave, registrarVencedor, chaveVez, chaveRound, vezAtual, nomeDaFase } from '../site/js/motor.js';

function cena({ fmt = 1, md = 3, seg = 30, mcs = 2, jurados = 1 } = {}) {
  let agora = 1000;
  let r = 0;
  const seq = [0.1, 0.7, 0.3, 0.9, 0.2, 0.6];
  const m = new Motor({ agora: () => agora, rand: () => seq[r++ % seq.length], analisar: (ls) => ({ pontos: Math.max(0, ls.length - 1) }) });
  const parts = [];
  for (let i = 0; i < mcs; i++) parts.push({ pid: 'm' + i, nome: 'MC' + i, papel: 'mc', on: true });
  for (let i = 0; i < jurados; i++) parts.push({ pid: 'j' + i, nome: 'J' + i, papel: 'jurado', on: true });
  m.definirParticipantes(parts);
  m.configurar({ fmt, md, seg });
  m.agora = () => agora;
  return { m, parts, passa: (ms) => { agora += ms; return m.tick(); }, agora: () => agora };
}

test('lobby: times respeitam o formato e o papel', () => {
  const { m } = cena({ fmt: 1, mcs: 3 });
  assert.equal(m.desejoTime('m0', 'A'), true);
  assert.equal(m.desejoTime('m1', 'A'), false, 'time cheio');
  assert.equal(m.desejoTime('j0', 'B'), false, 'jurado não rima');
  assert.equal(m.desejoTime('m1', 'B'), true);
  assert.deepEqual(m.e.times, { A: ['m0'], B: ['m1'] });
  assert.equal(m.faltaPraIniciar(), 0);
  m.desejoTime('m1', '');
  assert.equal(m.faltaPraIniciar(), 1);
  assert.equal(m.iniciarBatalha(), false);
});

test('quem sai do lobby libera a vaga', () => {
  const { m, parts } = cena({ mcs: 2 });
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.definirParticipantes(parts.filter((p) => p.pid !== 'm1'));
  assert.deepEqual(m.e.times, { A: ['m0'], B: [] });
});

test('batalha 1x1 melhor de 3 com jurado: 2x0', () => {
  const { m, passa } = cena();
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  assert.equal(m.iniciarBatalha(), true);
  let b = m.e.bat;
  assert.equal(b.et, 'intro');
  const ini = b.ini;
  passa(DUR.intro);
  b = m.e.bat;
  assert.equal(b.et, 'vez');
  const v1 = vezAtual(b, m.e.cfg);
  assert.equal(v1.time, ini);
  // linhas: analisar falso dá (n-1) pontos
  m.linhas(v1.pid, chaveVez(b), [[1, 'um'], [2, 'dois']]);
  m.linhas(v1.pid, chaveVez(b), [[2, 'dois'], [3, 'tres']]);
  assert.equal(m.e.bat.ri[ini === 'A' ? 0 : 1], 2);
  passa(30000);
  assert.equal(m.e.bat.et, 'pausa');
  passa(DUR.pausa);
  assert.equal(m.e.bat.et, 'vez');
  assert.notEqual(vezAtual(m.e.bat, m.e.cfg).time, ini);
  // MC passa a vez antes do tempo
  assert.equal(m.passar(vezAtual(m.e.bat, m.e.cfg).pid, chaveVez(m.e.bat)), true);
  assert.equal(m.e.bat.et, 'voto');
  assert.equal(m.voto('m0', chaveRound(m.e.bat), 'A'), false, 'MC não vota');
  assert.equal(m.voto('j0', chaveRound(m.e.bat), 'A'), true);
  passa(1000);
  assert.equal(m.e.bat.et, 'voto', 'segura o mínimo');
  passa(DUR.votoMin);
  assert.equal(m.e.bat.et, 'resultado');
  assert.equal(m.e.bat.hist.length, 1);
  passa(DUR.resultado);
  assert.equal(m.e.bat.rd, 2);
  assert.notEqual(m.e.bat.ini, ini, 'round 2 começa o outro');
  passa(DUR.intro); passa(30000); passa(DUR.pausa); passa(30000);
  assert.equal(m.e.bat.et, 'voto');
  m.voto('j0', chaveRound(m.e.bat), 'A');
  passa(DUR.votoMin);
  assert.equal(m.e.bat.venc, 'A');
  passa(DUR.resultado);
  assert.equal(m.e.bat.et, 'fim');
  assert.deepEqual(m.e.pts.m0, [3, 1, 1]);
  assert.deepEqual(m.e.pts.m1, [1, 0, 1]);
  assert.deepEqual(m.e.pts.j0, [1, 0, 0]);
  m.encerrarBatalha();
  assert.equal(m.e.fase, 'lobby');
  assert.equal(m.e.bat, null);
});

test('sem jurado decide nas rimas; desempate vira bate-volta', () => {
  const { m, passa } = cena({ jurados: 0 });
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  const jogarRound = (vencedor) => {
    passa(DUR.intro);
    for (let k = 0; k < 8 && m.e.bat.et !== 'voto'; k++) {
      const b = m.e.bat;
      if (b.et === 'vez') {
        const v = vezAtual(b, m.e.cfg);
        if (v.time === vencedor) m.linhas(v.pid, chaveVez(b), [[1, 'a'], [2, 'b'], [3, 'c']]);
        passa(v.ms);
      } else passa(DUR.pausa);
    }
    assert.equal(m.e.bat.et, 'voto');
    passa(DUR.votoSemJuri);
    assert.equal(m.e.bat.et, 'resultado');
  };
  jogarRound('A');
  assert.equal(m.e.bat.hist[0][5], 'rimas');
  passa(DUR.resultado);
  jogarRound('B');
  passa(DUR.resultado);
  assert.equal(m.e.bat.rd, 3);
  assert.equal(ordemDoRound(m.e.bat, m.e.cfg).length, 4, 'bate-volta');
  assert.equal(ordemDoRound(m.e.bat, m.e.cfg)[0][2], 15000);
  jogarRound('B');
  assert.equal(m.e.bat.venc, 'B');
});

test('3x3 alterna os times', () => {
  const { m } = cena({ fmt: 3, mcs: 6 });
  m.embaralharTimes();
  assert.equal(m.e.times.A.length, 3);
  assert.equal(m.e.times.B.length, 3);
  m.iniciarBatalha();
  const o = ordemDoRound(m.e.bat, m.e.cfg);
  assert.equal(o.length, 6);
  assert.deepEqual(o.map((x) => x[0]).join(''), m.e.bat.ini === 'A' ? 'ABABAB' : 'BABABA');
});

test('MC que caiu perde a vez', () => {
  const { m, parts, passa } = cena({ fmt: 2, mcs: 4 });
  m.embaralharTimes(); m.iniciarBatalha();
  const o = ordemDoRound(m.e.bat, m.e.cfg);
  m.definirParticipantes(parts.map((p) => (p.pid === o[0][1] ? { ...p, on: false } : p)));
  passa(DUR.intro);
  assert.equal(m.e.bat.i, 1);
});

test('chave do camp com 5 equipes', () => {
  let r = 0;
  const camp = montarChave([['a', ['1']], ['b', ['2']], ['c', ['3']], ['d', ['4']], ['e', ['5']]], () => (r++ * 0.37) % 1);
  assert.equal(camp.ch.length, 7);
  assert.equal(camp.ch.filter((x) => x[1] === -1).length, 3);
  let n = 0;
  for (let m = proximaLutaDaChave(camp); m >= 0; m = proximaLutaDaChave(camp)) {
    registrarVencedor(camp, m, camp.ch[m][0]);
    if (++n > 10) break;
  }
  assert.equal(n, 4, '5 equipes = 4 lutas');
  assert.ok(camp.campeao >= 0);
  assert.equal(nomeDaFase(7, 6), 'Final');
  assert.equal(nomeDaFase(7, 4), 'Semifinal');
});

test('camp completo pelo motor', () => {
  const { m, passa } = cena({ mcs: 4, jurados: 1 });
  assert.equal(m.criarCamp({ nome: 'Camp', premio: 'R$ 50', fmt: 1, equipes: [['MC0', ['m0']], ['MC1', ['m1']], ['MC2', ['m2']], ['MC3', ['m3']]] }), true);
  assert.equal(m.e.fase, 'camp');
  let lutas = 0;
  while (m.proximaLuta()) {
    lutas++;
    for (let k = 0; k < 60 && m.e.bat.et !== 'fim'; k++) {
      if (m.e.bat.et === 'voto') m.voto('j0', chaveRound(m.e.bat), 'A');
      passa(60000);
    }
    assert.equal(m.e.bat.et, 'fim');
    m.encerrarBatalha();
    assert.equal(m.e.fase, 'camp');
  }
  assert.equal(lutas, 3);
  const c = m.e.camp;
  assert.ok(c.campeao != null);
  const campeao = c.eq[c.campeao][1][0];
  assert.equal(m.e.pts[campeao][0], 3 + 3 + 10);
  assert.ok(JSON.stringify(m.e).length < 1500, 'estado cabe folgado na presença: ' + JSON.stringify(m.e).length);
});

test('bate-volta: três idas pra cada, uma colada na outra (sem pausa), e devolver cedo não custa ponto', () => {
  const { m, passa } = cena({ seg: 25 });
  assert.equal(m.configurar({ bv: true }), true);
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  const o = ordemDoRound(m.e.bat, m.e.cfg);
  assert.equal(o.length, 6);
  assert.deepEqual(o.map((x) => x[2]), [25000, 25000, 25000, 25000, 25000, 25000]);
  assert.notEqual(o[0][0], o[1][0]);
  assert.equal(o[0][0], o[2][0]);
  passa(DUR.intro);
  assert.equal(m.e.bat.et, 'vez');
  const k0 = chaveVez(m.e.bat);
  const v0 = vezAtual(m.e.bat, m.e.cfg);
  // devolveu cedo: a vez do outro começa NA HORA (não tem etapa de pausa), sem pena e sem tempo extra
  const pts = JSON.stringify(m.e.pts);
  passa(3000);
  assert.equal(m.passar(v0.pid, k0), true);
  assert.equal(m.e.bat.et, 'vez');
  assert.equal(m.e.bat.i, 1);
  assert.notEqual(vezAtual(m.e.bat, m.e.cfg).pid, v0.pid);
  assert.equal(JSON.stringify(m.e.pts), pts, 'não perde ponto no pódio');
  assert.equal(m.e.bat.ps, undefined, 'não aparece como "passou a vez"');
  assert.equal(m.e.bat.fim - (1000 + DUR.intro + 3000), 25000, 'a ida seguinte tem o tempo normal, sem bônus');
  // o tempo acabando também troca direto
  passa(25000);
  assert.equal(m.e.bat.et, 'vez');
  assert.equal(m.e.bat.i, 2);
  // o verso que chega atrasado de quem acabou de rimar ainda entra, mesmo com o outro já rimando
  const k1 = `${m.e.bat.id}.1.1`;
  assert.equal(m.linhas(vezAtual({ ...m.e.bat, i: 1 }, m.e.cfg).pid, k1, [[1, 'um'], [2, 'dois']]), true);
});

test('nota: quem respondeu de verdade e rimou ganha bônus; resposta sem rima não ganha', () => {
  const { m, passa } = cena({ seg: 30, jurados: 0 });
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  passa(DUR.intro);
  const k0 = chaveVez(m.e.bat);
  m.iaInicio(k0);
  m.iaNota(k0, { flow: 6, rima: 8, auto: true, resposta: -1 });
  const c0 = m.e.bat.jz[m.e.bat.jz.length - 1];
  assert.equal(c0[2], 70, 'abriu o round: sem bônus');
  assert.equal(c0[10], -1);
  passa(30000); // gongo: troca de MC
  passa(DUR.pausa); // segunda vez começa
  assert.equal(m.e.bat.et, 'vez');
  const k1 = chaveVez(m.e.bat);
  m.iaInicio(k1);
  m.iaNota(k1, { flow: 6, rima: 8, auto: true, resposta: 10 });
  const c1 = m.e.bat.jz[m.e.bat.jz.length - 1];
  assert.equal(c1[2], 85, 'respondeu na lata e na rima: +1,5');
  assert.equal(c1[11], 15);
  // resposta sem rima não leva bônus
  const { m: m2, passa: passa2 } = cena({ seg: 30 });
  m2.desejoTime('m0', 'A'); m2.desejoTime('m1', 'B');
  m2.iniciarBatalha();
  passa2(DUR.intro);
  const q = chaveVez(m2.e.bat);
  m2.iaInicio(q);
  m2.iaNota(q, { flow: 6, rima: 0, auto: true, resposta: 10 });
  assert.equal(m2.e.bat.jz[0][11], 0);
  // os critérios somados vão pro histórico do round, pra explicar a decisão
  passa(30000);
  passa(DUR.votoSemJuri + 100);
  const h = m.e.bat.hist[0];
  assert.equal(h[8].length, 2);
  assert.equal(h[8][0][0] + h[8][1][0], 2, 'duas vezes julgadas');
  assert.equal(h[8][0][7] + h[8][1][7], 15, 'o bônus aparece na conta');
});

test('sem jurado, o Jurado IA decide, e a votação espera a nota chegar', () => {
  const { m, passa } = cena({ jurados: 0 });
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  passa(DUR.intro);
  const k0 = chaveVez(m.e.bat); const t0 = vezAtual(m.e.bat, m.e.cfg).time;
  passa(30000); passa(DUR.pausa);
  const k1 = chaveVez(m.e.bat);
  passa(30000);
  assert.equal(m.e.bat.et, 'voto');
  assert.equal(m.iaInicio(k0), true);
  assert.equal(m.e.bat.pe, 1);
  passa(DUR.votoSemJuri + 1000);
  assert.equal(m.e.bat.et, 'voto', 'segura a votação enquanto a IA pensa');
  m.iaNota(k0, { flow: 8, rima: 7, punchline: 9, fatality: 6, comentario: 'Pesado!' });
  m.iaNota(k1, { flow: 5, rima: 5, punchline: 4, fatality: 0, comentario: 'Faltou gás.' });
  assert.equal(m.e.bat.pe, 0);
  assert.equal(m.e.bat.jz.length, 2);
  passa(100);
  assert.equal(m.e.bat.et, 'resultado');
  const h = m.e.bat.hist[0];
  assert.equal(h[0], t0, 'quem tirou a nota maior leva');
  assert.equal(h[5], 'ia', 'sem jurado humano, decide a IA');
  assert.ok(h[6] !== h[7]);
  const antes = JSON.stringify(m.e.bat.ia);
  m.iaNota('b1.1.0', { flow: 10, rima: 10, punchline: 10, fatality: 10 });
  assert.equal(JSON.stringify(m.e.bat.ia), antes, 'nota atrasada de round fechado não conta');
});

test('jurados mandam; a IA só desempata. Passar a vez tira ponto e dá tempo pro outro', () => {
  const { m, passa } = cena({ jurados: 2 });
  m.configurar({ dec: 'juri' }); // sala configurada pra jurado decidir
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  passa(DUR.intro);
  const v0 = vezAtual(m.e.bat, m.e.cfg); const k0 = chaveVez(m.e.bat);
  m.linhas(v0.pid, k0, [[1, 'a'], [2, 'b'], [3, 'c'], [4, 'd']]);
  const i0 = v0.time === 'A' ? 0 : 1;
  assert.equal(m.e.bat.ri[i0], 3);
  passa(10000);
  assert.equal(m.passar(v0.pid, k0), true);
  assert.equal(m.e.bat.ri[i0], 1, 'passar tira 2 de rima');
  assert.equal(m.e.bat.et, 'pausa');
  passa(DUR.pausa);
  assert.equal(m.e.bat.fim - (m.agora()), 30000 + 20000, 'o resto do tempo foi pro adversário');
  const k1 = chaveVez(m.e.bat);
  passa(50000);
  assert.equal(m.e.bat.et, 'voto');
  m.iaNota(k0, { flow: 9, rima: 9, punchline: 9, fatality: 9 });
  m.iaNota(k1, { flow: 2, rima: 2, punchline: 2, fatality: 0 });
  m.voto('j0', chaveRound(m.e.bat), 'A'); m.voto('j1', chaveRound(m.e.bat), 'B');
  passa(DUR.votoMin + 10);
  assert.equal(m.e.bat.hist[0][5], 'ia', 'jurados empataram: minerva da IA');
  assert.equal(m.e.bat.hist[0][0], v0.time);
  passa(DUR.resultado); passa(DUR.intro); passa(30000); passa(DUR.pausa); passa(30000);
  const outro = v0.time === 'A' ? 'B' : 'A';
  m.voto('j0', chaveRound(m.e.bat), outro); m.voto('j1', chaveRound(m.e.bat), outro);
  m.iaNota(chaveRound(m.e.bat) + '.0', { flow: 10, rima: 10, punchline: 10, fatality: 10 });
  passa(DUR.votoMin + 10);
  assert.equal(m.e.bat.hist[1][5], 'votos');
  assert.equal(m.e.bat.hist[1][0], outro, 'com maioria dos jurados, a IA não muda nada');
});

test('por padrão quem decide o round é o Jurado IA, mesmo contra a maioria dos jurados', () => {
  const { m, passa } = cena({ jurados: 2 });
  assert.equal(m.e.cfg.dec, 'ia');
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  passa(DUR.intro); passa(30000); passa(DUR.pausa); passa(30000);
  assert.equal(m.e.bat.et, 'voto');
  const kr = chaveRound(m.e.bat);
  assert.equal(m.iaDecidindo(kr), true);
  m.voto('j0', kr, 'A'); m.voto('j1', kr, 'A');
  passa(DUR.votoMin + 50);
  assert.equal(m.e.bat.et, 'voto', 'espera a decisão da IA');
  m.iaDecisao(kr, { vencedor: 'B', motivo: 'Punchline mais forte e fechou com fatality.' });
  assert.equal(m.e.bat.pe, 0);
  passa(50);
  assert.equal(m.e.bat.et, 'resultado');
  assert.equal(m.e.bat.hist[0][0], 'B');
  assert.equal(m.e.bat.hist[0][5], 'ia');
  assert.match(m.e.bat.dv[1], /Punchline/);
  // IA fora do ar no round seguinte: valem os jurados
  passa(DUR.resultado); passa(DUR.intro); passa(30000); passa(DUR.pausa); passa(30000);
  assert.equal(m.e.bat.dv, null);
  m.voto('j0', chaveRound(m.e.bat), 'A'); m.voto('j1', chaveRound(m.e.bat), 'A');
  passa(DUR.votoMin + 50);
  assert.equal(m.e.bat.hist[1][5], 'votos');
  assert.equal(m.e.bat.hist[1][0], 'A');
});

test('o fim do verso ainda vale um instante depois do gongo (o texto da voz chega atrasado)', () => {
  const { m, passa } = cena({ seg: 30 });
  m.desejoTime('m0', 'A'); m.desejoTime('m1', 'B');
  m.iniciarBatalha();
  passa(DUR.intro);
  const b0 = m.e.bat;
  const v = vezAtual(b0, m.e.cfg);
  const k = chaveVez(b0);
  const i = v.time === 'A' ? 0 : 1;
  const outro = v.pid === 'm0' ? 'm1' : 'm0';
  m.linhas(v.pid, k, [[1, 'um'], [2, 'dois']]);
  assert.equal(m.e.bat.ri[i], 1);
  passa(30000); // gongo: troca de MC
  assert.equal(m.e.bat.et, 'pausa');
  // o verso que já estava saindo da boca chega 1 s depois e entra na conta de quem rimou
  passa(1000);
  assert.equal(m.linhas(v.pid, k, [[1, 'um'], [2, 'dois'], [3, 'tres']]), true);
  assert.equal(m.e.bat.ri[i], 2);
  // o adversário não consegue escrever na vez que fechou
  assert.equal(m.linhas(outro, k, [[9, 'x'], [10, 'y']]), false);
  // passou do tempo de fecho: não entra mais
  passa(FECHO);
  assert.equal(m.linhas(v.pid, k, [[1, 'um'], [2, 'dois'], [3, 'tres'], [4, 'quatro']]), false);
  assert.equal(m.e.bat.ri[i], 2);
});
