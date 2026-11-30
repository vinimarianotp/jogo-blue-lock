// motor.js — as regras da batalha. Roda só no aparelho do dono da sala (host)
// ou sozinho no modo "mesmo aparelho". Puro: sem DOM e sem rede, pra poder ser
// testado no Node (test/motor.test.mjs).
//
// O estado é um objeto JSON pequeno (viaja inteiro pela presença da sala):
//   { ep, v, t, fase, cfg, times, bat, camp, pts }
// ep  = época (sobe quando o host muda)      v = versão (sobe a cada mudança)
// t   = relógio do host quando escreveu      fase = 'lobby' | 'batalha' | 'camp'

export const DUR = {
  intro: 5000, // tela de VS antes do round
  pausa: 4000, // respiro entre um MC e outro
  voto: 25000, // tempo máximo pros jurados
  votoMin: 2500, // mesmo com todo mundo votando, segura um pouco
  votoSemJuri: 4500, // sem jurado: decide nas rimas
  resultado: 7000,
};

export const FORMATOS = [1, 2, 3];
export const TEMPOS = [25, 30, 45, 60];
export const PENA_PASSAR = { rima: 2, podio: 1 }; // o que perde quem passa a vez antes do tempo
export const IDAS_NO_BATE_VOLTA = 3;
export const BONUS_DE_RESPOSTA = 15; // décimos: até +1,5 na nota de quem respondeu de verdade, e na rima
export const FECHO = 3500; // depois do gongo, o verso que o MC já estava soltando ainda vale por esse tempo
export const IA_ESPERA = 20000; // quanto a votação segura esperando a nota do Jurado IA

const OUTRO = { A: 'B', B: 'A' };
const IDX = { A: 0, B: 1 };

export function estadoInicial() {
  return {
    ep: 1,
    v: 0,
    t: 0,
    fase: 'lobby',
    // bv = bate-volta (no 1x1 cada MC vai duas vezes por round) · ia = Jurado IA ligado
    cfg: { fmt: 1, md: 3, seg: 45, beat: 'boombap', bv: false, ia: true, dec: 'ia' }, // dec: quem decide o round ('ia' ou 'juri')
    times: { A: [], B: [] },
    bat: null,
    camp: null,
    pts: {},
  };
}

export const podeRimar = (papel) => papel === 'mc' || papel === 'ambos';
export const podeJulgar = (papel) => papel === 'jurado' || papel === 'ambos';

/** Ordem das vezes de um round: [[time, pid, ms], ...] */
export function ordemDoRound(bat, cfg) {
  const ini = bat.ini || 'A';
  const outro = OUTRO[ini];
  const n = Math.max(bat.A.length, bat.B.length);
  const ms = cfg.seg * 1000;
  const ordem = [];
  // Bate-volta (1x1): três idas pra cada, uma colada na outra. O tempo é só o teto de cada ida.
  if (n === 1 && cfg.bv) {
    for (let k = 0; k < IDAS_NO_BATE_VOLTA; k++) ordem.push([ini, bat[ini][0], ms], [outro, bat[outro][0], ms]);
    return ordem;
  }
  if (n === 1 && cfg.md === 3 && bat.rd === 3) {
    const curto = Math.max(15000, Math.round(ms / 2));
    for (let k = 0; k < 2; k++) {
      ordem.push([ini, bat[ini][0], curto], [outro, bat[outro][0], curto]);
    }
    return ordem;
  }
  for (let k = 0; k < n; k++) {
    if (bat[ini][k]) ordem.push([ini, bat[ini][k], ms]);
    if (bat[outro][k]) ordem.push([outro, bat[outro][k], ms]);
  }
  return ordem;
}

/** Este round é bate-volta? (rimou, o outro já devolve: sem pausa, sem contagem e sem perder ponto por devolver cedo) */
export function ehBateVolta(bat, cfg) {
  if (!bat || !cfg) return false;
  const n = Math.max(bat.A.length, bat.B.length);
  return n === 1 && (!!cfg.bv || (cfg.md === 3 && bat.rd === 3));
}

export const chaveRound = (bat) => `${bat.id}.${bat.rd}`;
export const chaveVez = (bat) => `${bat.id}.${bat.rd}.${bat.i}`;

/** Quem está (ou vai estar) com o microfone: { time, pid, ms } | null */
export function vezAtual(bat, cfg) {
  if (!bat || (bat.et !== 'vez' && bat.et !== 'pausa')) return null;
  const o = ordemDoRound(bat, cfg)[bat.i];
  return o ? { time: o[0], pid: o[1], ms: o[2] } : null;
}

export function timeDe(bat, pid) {
  if (!bat) return null;
  if (bat.A.includes(pid)) return 'A';
  if (bat.B.includes(pid)) return 'B';
  return null;
}

/** Jurados desta batalha: quem tem papel de jurado e não está rimando nela. */
export function juradosDe(bat, participantes) {
  const fora = [];
  for (const p of participantes) {
    if (p.on !== false && podeJulgar(p.papel) && !timeDe(bat, p.pid)) fora.push(p.pid);
  }
  return fora;
}

export function roundsParaVencer(cfg) {
  return cfg.md === 1 ? 1 : 2;
}

// ---------------------------------------------------------------- chaveamento

/** Monta o mata-mata. equipes: [[nome, [pids]], ...] -> { eq, ch } */
export function montarChave(equipes, rand = Math.random) {
  const eq = equipes.map(([nome, pids]) => [String(nome).slice(0, 18), pids.slice(0, 3)]);
  const n = eq.length;
  let tam = 2;
  while (tam < n) tam *= 2;
  const idx = eq.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const jogos1 = tam / 2;
  const folgas = tam - n;
  const ch = [];
  // As primeiras `folgas` lutas são W.O. (um time passa direto).
  let c = 0;
  for (let k = 0; k < jogos1; k++) {
    if (k < folgas) ch.push([idx[c++], -1, null]);
    else ch.push([idx[c++], idx[c++], null]);
  }
  for (let jogos = jogos1 / 2; jogos >= 1; jogos /= 2) {
    for (let k = 0; k < jogos; k++) ch.push([null, null, null]);
  }
  const camp = { eq, ch };
  for (let k = 0; k < jogos1; k++) {
    if (ch[k][1] === -1) registrarVencedor(camp, k, ch[k][0]);
  }
  return camp;
}

/** Posição de uma luta na chave: { fase, pos, jogosNaFase, base } */
export function posicaoNaChave(total, m) {
  let jogos = (total + 1) / 2;
  let base = 0;
  let fase = 0;
  while (m >= base + jogos) {
    base += jogos;
    jogos /= 2;
    fase++;
  }
  return { fase, pos: m - base, jogosNaFase: jogos, base };
}

export function registrarVencedor(camp, m, w) {
  const ch = camp.ch;
  ch[m][2] = w;
  const { pos, jogosNaFase, base } = posicaoNaChave(ch.length, m);
  if (jogosNaFase === 1) {
    camp.campeao = w;
    return;
  }
  const prox = base + jogosNaFase + Math.floor(pos / 2);
  ch[prox][pos % 2] = w;
}

export function proximaLutaDaChave(camp) {
  for (let m = 0; m < camp.ch.length; m++) {
    const [a, b, w] = camp.ch[m];
    if (w === null && a !== null && b !== null && a >= 0 && b >= 0) return m;
  }
  return -1;
}

export function nomeDaFase(total, m) {
  const { jogosNaFase } = posicaoNaChave(total, m);
  if (jogosNaFase === 1) return 'Final';
  if (jogosNaFase === 2) return 'Semifinal';
  if (jogosNaFase === 4) return 'Quartas';
  return 'Oitavas';
}

// ------------------------------------------------------------------- o motor

export class Motor {
  constructor({ agora = Date.now, rand = Math.random, analisar, estado } = {}) {
    this.agora = agora;
    this.rand = rand;
    this.analisar = analisar || (() => ({ pontos: 0, rimas: [], combo: 0 }));
    this.e = estado ? JSON.parse(JSON.stringify(estado)) : estadoInicial();
    this.parts = new Map();
    this._ouvintes = new Set();
    this._linhas = new Map(); // chaveVez -> { mapa: Map(seq -> texto), creditado }
    this._votaram = new Set();
    this._n = 0;
  }

  aoMudar(cb) {
    this._ouvintes.add(cb);
    return () => this._ouvintes.delete(cb);
  }

  _mudar(fn) {
    const e = JSON.parse(JSON.stringify(this.e));
    const r = fn(e);
    if (r === false) return false;
    e.v = (this.e.v || 0) + 1;
    e.t = this.agora();
    this.e = e;
    for (const cb of this._ouvintes) cb(e);
    return true;
  }

  // ------------------------------------------------------------ participantes

  definirParticipantes(lista) {
    this.parts = new Map(lista.map((p) => [p.pid, p]));
    const e = this.e;
    if (e.fase !== 'lobby') return;
    // No lobby, quem saiu ou deixou de ser MC libera a vaga.
    const ok = (pid) => {
      const p = this.parts.get(pid);
      return p && p.on !== false && podeRimar(p.papel);
    };
    if (e.times.A.every(ok) && e.times.B.every(ok)) return;
    this._mudar((s) => {
      s.times.A = s.times.A.filter(ok);
      s.times.B = s.times.B.filter(ok);
    });
  }

  _lista() {
    return [...this.parts.values()];
  }

  // -------------------------------------------------------------------- lobby

  configurar(patch) {
    if (this.e.fase === 'batalha') return false;
    const noCamp = this.e.fase === 'camp'; // no camp o formato já está fechado
    return this._mudar((s) => {
      const c = s.cfg;
      if (!noCamp && FORMATOS.includes(patch.fmt)) c.fmt = patch.fmt;
      if (patch.md === 1 || patch.md === 3) c.md = patch.md;
      if (TEMPOS.includes(patch.seg)) c.seg = patch.seg;
      if (typeof patch.beat === 'string') c.beat = patch.beat.slice(0, 16);
      if (Number.isFinite(patch.bpm)) c.bpm = Math.max(0, Math.min(220, Math.round(patch.bpm))); // bpm de beat de fora (YouTube)
      if (!noCamp && typeof patch.bv === 'boolean') c.bv = patch.bv;
      if (typeof patch.ia === 'boolean') c.ia = patch.ia;
      if (patch.dec === 'ia' || patch.dec === 'juri') c.dec = patch.dec;
      s.times.A = s.times.A.slice(0, c.fmt);
      s.times.B = s.times.B.slice(0, c.fmt);
    });
  }

  /** Alguém pediu pra entrar num time (ou sair, com time vazio). */
  desejoTime(pid, time) {
    const e = this.e;
    if (e.fase !== 'lobby') return false;
    const p = this.parts.get(pid);
    const quer = time === 'A' || time === 'B' ? time : null;
    const atual = e.times.A.includes(pid) ? 'A' : e.times.B.includes(pid) ? 'B' : null;
    if (quer === atual) return false;
    if (quer && (!p || !podeRimar(p.papel))) return false;
    if (quer && e.times[quer].length >= e.cfg.fmt) return false;
    return this._mudar((s) => {
      s.times.A = s.times.A.filter((x) => x !== pid);
      s.times.B = s.times.B.filter((x) => x !== pid);
      if (quer) s.times[quer].push(pid);
    });
  }

  embaralharTimes() {
    if (this.e.fase !== 'lobby') return false;
    const mcs = this._lista()
      .filter((p) => p.on !== false && podeRimar(p.papel))
      .map((p) => p.pid);
    for (let i = mcs.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [mcs[i], mcs[j]] = [mcs[j], mcs[i]];
    }
    return this._mudar((s) => {
      const n = s.cfg.fmt;
      s.times.A = [];
      s.times.B = [];
      // Distribui alternando, pra não deixar um time cheio e o outro vazio.
      mcs.slice(0, n * 2).forEach((pid, i) => s.times[i % 2 ? 'B' : 'A'].push(pid));
    });
  }

  faltaPraIniciar() {
    const { times, cfg } = this.e;
    return Math.max(0, cfg.fmt - times.A.length) + Math.max(0, cfg.fmt - times.B.length);
  }

  // ------------------------------------------------------------------ batalha

  iniciarBatalha(opc = {}) {
    const e = this.e;
    if (e.bat && e.bat.et !== 'fim') return false;
    const A = (opc.A || e.times.A).slice();
    const B = (opc.B || e.times.B).slice();
    if (!A.length || !B.length) return false;
    if (opc.mid == null && this.faltaPraIniciar() > 0) return false;
    this._linhas.clear();
    this._votaram.clear();
    this._iaPend = new Set();
    return this._mudar((s) => {
      this._n = Math.max(this._n, s.nb || 0) + 1;
      s.nb = this._n;
      s.fase = 'batalha';
      s.bat = {
        id: 'b' + this._n,
        A,
        B,
        rd: 1,
        ws: [0, 0],
        ini: opc.ini === 'A' || opc.ini === 'B' ? opc.ini : this.rand() < 0.5 ? 'A' : 'B',
        et: 'intro',
        i: 0,
        fim: this.agora() + DUR.intro,
        ri: [0, 0],
        ia: [0, 0], // soma das notas do Jurado IA no round (em décimos)
        ag: [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]], // soma dos critérios do round por lado (ver iaNota)
        jz: [], // últimos vereditos da IA: [time, pid, nota, flow, rima, punchline, fatality, comentário]
        pe: 0, // avaliações da IA ainda chegando
        dv: null, // decisão do Jurado IA pro round: [time, motivo]
        vt: {},
        hist: [],
        venc: null,
      };
      if (opc.nA) s.bat.nA = opc.nA;
      if (opc.nB) s.bat.nB = opc.nB;
      if (opc.mid != null) s.bat.mid = opc.mid;
    });
  }

  /** O relógio anda aqui. Chame umas 4x por segundo. */
  tick() {
    const bat = this.e.bat;
    if (!bat || bat.et === 'fim') return false;
    const agora = this.agora();
    if (bat.et === 'voto') {
      const juri = juradosDe(bat, this._lista());
      const todos = juri.length > 0 && juri.every((pid) => bat.vt[pid]);
      const esperandoIA = bat.pe > 0 && agora - (bat.ab || 0) < IA_ESPERA;
      if (esperandoIA) return false;
      // quando é a IA que decide, não precisa esperar o voto de ninguém
      if (this.e.cfg.ia && this.e.cfg.dec !== 'juri' && bat.dv && agora - (bat.ab || 0) >= DUR.votoMin) return this._avancar();
      if (todos && agora - (bat.ab || 0) >= DUR.votoMin) return this._avancar();
    }
    if (agora >= bat.fim) return this._avancar();
    return false;
  }

  /** Pula a etapa atual (host) — também usado quando o MC termina antes. */
  pular() {
    const bat = this.e.bat;
    if (!bat || bat.et === 'fim') return false;
    return this._avancar();
  }

  /** O próprio MC avisa que terminou a vez dele. */
  passar(pid, k) {
    const bat = this.e.bat;
    if (!bat || bat.et !== 'vez' || k !== chaveVez(bat)) return false;
    const vez = vezAtual(bat, this.e.cfg);
    if (!vez || vez.pid !== pid) return false;
    // No bate-volta, devolver cedo é o jogo: não custa ponto nem dá tempo extra.
    if (ehBateVolta(bat, this.e.cfg)) return this._avancar();
    // Passar a vez custa caro: -2 de rima no round, -1 no pódio, e o resto do tempo vai pro próximo.
    const resto = Math.max(0, bat.fim - this.agora());
    this._mudar((s) => {
      const b = s.bat;
      const i = IDX[vez.time];
      b.ri[i] = Math.max(0, b.ri[i] - PENA_PASSAR.rima);
      const p = s.pts[pid] || [0, 0, 0];
      s.pts[pid] = [Math.max(0, p[0] - PENA_PASSAR.podio), p[1], p[2]];
      b.bn = Math.min(resto, 30000); // bônus de tempo pra vez seguinte
      b.ps = [pid, Math.round(resto / 1000)];
    });
    return this._avancar();
  }

  _avancar() {
    return this._mudar((s) => {
      const bat = s.bat;
      const cfg = s.cfg;
      const agora = this.agora();
      const ordem = ordemDoRound(bat, cfg);
      const abrirVez = (i) => {
        // MC que caiu perde a vez (se voltar a tempo, pega a próxima).
        while (i < ordem.length) {
          const p = this.parts.get(ordem[i][1]);
          if (!p || p.on !== false) break;
          i++;
        }
        if (i >= ordem.length) return abrirVoto();
        bat.i = i;
        bat.et = 'vez';
        bat.fim = agora + ordem[i][2] + (bat.bn || 0);
        bat.bn = 0;
      };
      const abrirVoto = () => {
        bat.et = 'voto';
        bat.bn = 0;
        bat.vt = {};
        bat.ab = agora;
        const juri = juradosDe(bat, this._lista());
        bat.fim = agora + (juri.length ? DUR.voto : DUR.votoSemJuri);
      };
      switch (bat.et) {
        case 'intro':
          abrirVez(0);
          break;
        case 'vez':
          // o reconhecimento de voz chega atrasado: o fim do verso desta vez ainda entra por alguns segundos
          if (ordem[bat.i]) this._fecho = { k: chaveVez(bat), time: ordem[bat.i][0], pid: ordem[bat.i][1], ate: agora + FECHO };
          if (bat.i < ordem.length - 1) {
            if (ehBateVolta(bat, cfg)) abrirVez(bat.i + 1); // bate-volta: o outro já devolve, sem pausa nem contagem
            else {
              bat.et = 'pausa';
              bat.i += 1;
              bat.fim = agora + DUR.pausa;
            }
          } else abrirVoto();
          break;
        case 'pausa':
          abrirVez(bat.i);
          break;
        case 'voto':
          this._fecharRound(s);
          break;
        case 'resultado':
          if (bat.venc) {
            bat.et = 'fim';
            bat.fim = 0;
          } else {
            const ini1 = bat.ini;
            bat.rd += 1;
            bat.ini = bat.rd === 2 ? OUTRO[ini1] : this.rand() < 0.5 ? 'A' : 'B';
            bat.i = 0;
            bat.ri = [0, 0];
            bat.ia = [0, 0];
            bat.ag = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
            bat.dv = null;
            bat.vt = {};
            bat.et = 'intro';
            bat.fim = agora + DUR.intro;
          }
          break;
        default:
          return false;
      }
    });
  }

  _fecharRound(s) {
    const bat = s.bat;
    const juri = juradosDe(bat, this._lista());
    let vA = 0;
    let vB = 0;
    for (const pid of juri) {
      if (bat.vt[pid] === 'A') vA++;
      else if (bat.vt[pid] === 'B') vB++;
      if (bat.vt[pid]) this._votaram.add(pid);
    }
    // Decisão do Jurado IA: o veredito do round (comparando as duas vezes) ou, sem ele, a soma das notas.
    const ia = bat.ia || [0, 0];
    const daIA = s.cfg.ia ? (bat.dv && (bat.dv[0] === 'A' || bat.dv[0] === 'B') ? bat.dv[0] : ia[0] !== ia[1] ? (ia[0] > ia[1] ? 'A' : 'B') : null) : null;
    const dosJurados = vA !== vB ? (vA > vB ? 'A' : 'B') : null;
    let venc;
    let como;
    if (s.cfg.dec !== 'juri' && daIA) {
      venc = daIA; // a IA decide
      como = 'ia';
    } else if (dosJurados) {
      venc = dosJurados;
      como = 'votos';
    } else if (daIA) {
      venc = daIA; // jurados empataram (ou não tem jurado): minerva da IA
      como = 'ia';
    } else if (bat.ri[0] !== bat.ri[1]) {
      venc = bat.ri[0] > bat.ri[1] ? 'A' : 'B';
      como = 'rimas';
    } else {
      venc = this.rand() < 0.5 ? 'A' : 'B';
      como = 'moeda';
    }
    bat.ws[IDX[venc]] += 1;
    // histórico do round: [quem levou, votos A, votos B, rimas A, rimas B, como decidiu, nota IA de A, nota IA de B]
    // ... e, pra explicar a decisão no fim: os critérios somados de cada lado e a frase do Jurado IA (se teve)
    const ag = (bat.ag || []).map((g) => (g || []).map((x) => Math.round(x * 10) / 10));
    bat.hist.push([venc, vA, vB, bat.ri[0], bat.ri[1], como, ia[0], ia[1], ag, bat.dv && bat.dv[1] ? bat.dv[1] : '']);
    bat.et = 'resultado';
    bat.fim = this.agora() + DUR.resultado;
    if (bat.ws[IDX[venc]] >= roundsParaVencer(s.cfg)) {
      bat.venc = venc;
      this._pontuar(s);
    }
  }

  _pontuar(s) {
    const bat = s.bat;
    const soma = (pid, p, w, b) => {
      const a = s.pts[pid] || [0, 0, 0];
      s.pts[pid] = [a[0] + p, a[1] + w, a[2] + b];
    };
    for (const pid of bat[bat.venc]) soma(pid, 3, 1, 1);
    for (const pid of bat[OUTRO[bat.venc]]) soma(pid, 1, 0, 1);
    for (const pid of this._votaram) soma(pid, 1, 0, 0);
  }

  // ---------------------------------------------------- entradas da galera

  voto(pid, k, escolha) {
    const bat = this.e.bat;
    if (!bat || bat.et !== 'voto' || k !== chaveRound(bat)) return false;
    if (escolha !== 'A' && escolha !== 'B') return false;
    if (bat.vt[pid] === escolha) return false;
    if (!juradosDe(bat, this._lista()).includes(pid)) return false;
    return this._mudar((s) => {
      s.bat.vt[pid] = escolha;
    });
  }

  /** linhas = [[seq, texto], ...] — as últimas linhas que o MC mandou nesta vez. */
  linhas(pid, k, linhas) {
    const bat = this.e.bat;
    if (!bat || !Array.isArray(linhas)) return false;
    let vez = null;
    if (bat.et === 'vez' && k === chaveVez(bat)) vez = vezAtual(bat, this.e.cfg);
    else {
      // a vez acabou agora há pouco: o verso que já estava saindo da boca ainda vale
      const f = this._fecho;
      if (f && f.k === k && this.agora() <= f.ate && (bat.et === 'pausa' || bat.et === 'voto' || bat.et === 'vez') && k.startsWith(`${bat.id}.${bat.rd}.`)) vez = f;
    }
    if (!vez || vez.pid !== pid) return false;
    let reg = this._linhas.get(k);
    if (!reg) this._linhas.set(k, (reg = { mapa: new Map(), creditado: 0 }));
    let novo = false;
    for (const par of linhas) {
      if (!Array.isArray(par)) continue;
      const seq = par[0] | 0;
      if (seq > 0 && typeof par[1] === 'string' && !reg.mapa.has(seq)) {
        reg.mapa.set(seq, par[1]);
        novo = true;
      }
    }
    if (!novo) return false;
    const textos = [...reg.mapa.keys()].sort((a, b) => a - b).map((q) => reg.mapa.get(q));
    // Bate-volta: devolver na rima em que o outro fechou é rima também. O último verso da ida anterior entra
    // como apoio (um verso sozinho não pontua, então o que sair a mais é a rima da resposta).
    let apoio = '';
    if (ehBateVolta(bat, this.e.cfg)) {
      const partes = k.split('.');
      const antes = this._linhas.get(`${partes[0]}.${partes[1]}.${Number(partes[2]) - 1}`);
      if (antes && antes.mapa.size) apoio = antes.mapa.get(Math.max(...antes.mapa.keys()));
    }
    const pontos = this.analisar(apoio ? [apoio, ...textos] : textos).pontos | 0;
    const delta = pontos - reg.creditado;
    if (delta <= 0) return false;
    reg.creditado = pontos;
    return this._mudar((s) => {
      s.bat.ri[IDX[vez.time]] += delta;
    });
  }

  /** Sai da tela de fim (ou aborta) e volta pro lobby ou pra chave do camp. */
  // ----------------------------------------------------------- Jurado IA

  _vezDaChave(k) {
    const bat = this.e.bat;
    if (!bat || typeof k !== 'string') return null;
    const pre = `${bat.id}.${bat.rd}.`;
    if (!k.startsWith(pre) || bat.et === 'resultado' || bat.et === 'fim') return null;
    const o = ordemDoRound(bat, this.e.cfg)[Number(k.slice(pre.length))];
    return o ? { time: o[0], pid: o[1] } : null;
  }

  /** A avaliação de uma vez começou: a votação espera um pouco por ela. */
  iaInicio(k) {
    if (!this._vezDaChave(k)) return false;
    this._iaPend = this._iaPend || new Set();
    this._iaPend.add(k);
    return this._mudar((s) => {
      s.bat.pe = this._iaPend.size;
    });
  }

  /** Chegou a nota. d = { flow, rima, punchline, fatality, comentario } (0 a 10). */
  iaNota(k, d) {
    const vez = this._vezDaChave(k);
    if (this._iaPend) this._iaPend.delete(k);
    if (!vez) return this.e.bat ? this._mudar((s) => { s.bat.pe = this._iaPend ? this._iaPend.size : 0; }) : false;
    const n = (v) => Math.max(0, Math.min(10, Number(v) || 0));
    const flow = n(d.flow);
    const rima = n(d.rima);
    const punch = n(d.punchline);
    const fatal = n(d.fatality);
    const auto = !!d.auto; // jurado automático: só flow e rima (sem IA não dá pra julgar punchline nem fatality)
    const base = Math.round((auto ? flow * 0.5 + rima * 0.5 : flow * 0.3 + rima * 0.25 + punch * 0.3 + fatal * 0.15) * 10); // em décimos
    // Resposta: quem devolveu de verdade o que o adversário disse, E rimou bem, ganha mais (só rimar o assunto dele sem rima não vale).
    const resp = d.resposta >= 0 ? n(d.resposta) : -1; // -1 = não tinha o que responder (abriu o round)
    const bonus = resp >= 0 ? Math.round((resp / 10) * BONUS_DE_RESPOSTA * Math.min(1, rima / 6)) : 0;
    const nota = Math.min(100, base + bonus);
    return this._mudar((s) => {
      const bat = s.bat;
      bat.ia = bat.ia || [0, 0];
      bat.ia[IDX[vez.time]] += nota;
      const rt = d.ritmo || {};
      // ficha: [time, pid, nota, flow, rima, punchline, fatality, comentário, encaixe no beat (-1 = sem medida), pausas]
      bat.jz = [...(bat.jz || []), [vez.time, vez.pid, nota, flow, rima, auto ? -1 : punch, auto ? -1 : fatal, String(d.comentario || '').replace(/\s+/g, ' ').slice(0, 110), rt.encaixe >= 0 ? Math.round(rt.encaixe) : -1, rt.pausas >= 0 ? rt.pausas | 0 : -1, resp >= 0 ? Math.round(resp * 10) / 10 : -1, bonus]].slice(-2);
      // soma do round por lado, pro jurado explicar a decisão: [vezes, flow, rima, punchline, fatality, resposta, vezes com resposta, bônus]
      bat.ag = bat.ag || [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
      const g = bat.ag[IDX[vez.time]];
      g[0] += 1;
      g[1] += flow;
      g[2] += rima;
      g[3] += auto ? 0 : punch;
      g[4] += auto ? 0 : fatal;
      if (resp >= 0) {
        g[5] += resp;
        g[6] += 1;
      }
      g[7] += bonus;
      bat.pe = this._iaPend ? this._iaPend.size : 0;
    });
  }

  /** O Jurado IA comparou as vezes do round e cravou quem levou. d = { vencedor: 'A'|'B', motivo } */
  iaDecisao(kRound, d) {
    const bat = this.e.bat;
    if (this._iaPend) this._iaPend.delete('R:' + kRound);
    if (!bat || chaveRound(bat) !== kRound || bat.et === 'resultado' || bat.et === 'fim') return false;
    const v = d && (d.vencedor === 'A' || d.vencedor === 'B') ? d.vencedor : null;
    return this._mudar((s) => {
      if (v) s.bat.dv = [v, String(d.motivo || '').replace(/\s+/g, ' ').slice(0, 140)];
      s.bat.pe = this._iaPend ? this._iaPend.size : 0;
    });
  }

  /** Marca que a decisão do round está a caminho (a votação espera). */
  iaDecidindo(kRound) {
    const bat = this.e.bat;
    if (!bat || chaveRound(bat) !== kRound) return false;
    this._iaPend = this._iaPend || new Set();
    this._iaPend.add('R:' + kRound);
    return this._mudar((s) => {
      s.bat.pe = this._iaPend.size;
    });
  }

  iaFalhou(k) {
    if (!this._iaPend || !this._iaPend.delete(k) || !this.e.bat) return false;
    return this._mudar((s) => {
      s.bat.pe = this._iaPend.size;
    });
  }

  encerrarBatalha() {
    const e = this.e;
    if (!e.bat) return false;
    return this._mudar((s) => {
      const bat = s.bat;
      if (s.camp && bat.mid != null) {
        if (bat.venc) {
          const [a, b] = s.camp.ch[bat.mid];
          registrarVencedor(s.camp, bat.mid, bat.venc === 'A' ? a : b);
          if (s.camp.campeao != null) {
            for (const pid of s.camp.eq[s.camp.campeao][1]) {
              const p = s.pts[pid] || [0, 0, 0];
              s.pts[pid] = [p[0] + 10, p[1], p[2]];
            }
          }
        }
        s.fase = 'camp';
      } else s.fase = 'lobby';
      s.bat = null;
    });
  }

  // --------------------------------------------------------------- campeonato

  criarCamp({ nome, premio, fmt, equipes }) {
    if (this.e.fase === 'batalha') return false;
    if (!Array.isArray(equipes) || equipes.length < 2 || equipes.length > 8) return false;
    return this._mudar((s) => {
      if (FORMATOS.includes(fmt)) s.cfg.fmt = fmt;
      const camp = montarChave(equipes, this.rand);
      camp.nome = String(nome || 'Camp da Rima').slice(0, 28);
      camp.premio = String(premio || '').slice(0, 60);
      camp.fmt = s.cfg.fmt;
      if (camp.campeao === undefined) camp.campeao = null;
      s.camp = camp;
      s.fase = 'camp';
      s.times = { A: [], B: [] };
    });
  }

  proximaLuta() {
    const e = this.e;
    if (e.fase !== 'camp' || !e.camp) return false;
    const m = proximaLutaDaChave(e.camp);
    if (m < 0) return false;
    const [a, b] = e.camp.ch[m];
    return this.iniciarBatalha({
      A: e.camp.eq[a][1],
      B: e.camp.eq[b][1],
      nA: e.camp.eq[a][0],
      nB: e.camp.eq[b][0],
      mid: m,
    });
  }

  encerrarCamp() {
    if (this.e.fase !== 'camp') return false;
    return this._mudar((s) => {
      s.camp = null;
      s.fase = 'lobby';
    });
  }
}
