// sala.js — a sala de batalha vista pela tela.
//
// SalaOnline: várias pessoas com a página aberta. Tudo viaja pela PRESENÇA da
// sala ao vivo do Claude (cada pessoa publica um objeto pequeno com perfil e
// ações; o dono da sala publica também o estado do jogo). Não usa eventos nem
// banco, então quem só tem permissão de ver também joga.
//
// SalaLocal: todo mundo no mesmo aparelho (roda presencial). Mesmo motor, sem rede.
//
// As duas têm a mesma cara pra interface: estado, jogadores, ações e eventos.

import { Motor, estadoInicial, chaveVez, chaveRound, vezAtual, ordemDoRound, ehBateVolta, timeDe, juradosDe, podeRimar, podeJulgar, FECHO } from './motor.js?v=21b3c698';
import { analisarVersos } from './rima.js?v=21b3c698';
import { usar, idAleatorio, bytesJson } from './plataforma.js?v=21b3c698';
import { anotar } from './diario.js?v=21b3c698';
import { mapaDaBatalha } from './mapas.js?v=21b3c698';
import { porQueGanhou } from './juri.js?v=21b3c698';
import { medirFlow, montarPedido, montarDecisao, notaAutomatica, ajustarEncaixe, medirResposta } from './juri.js?v=21b3c698';
import { aoBater } from './audio.js?v=21b3c698';
import { vozDisponivel, criarVozAoVivo } from './aovivo.js?v=21b3c698';
import { bpmDoBeat } from './musica.js?v=21b3c698';

export const LIMITE_DA_SALA = 20; // no máximo 20 pessoas por sala (rimando, julgando ou assistindo)
import { criarMedidorDeRitmo } from './ritmo.js?v=21b3c698';

/** No site (fora do Claude) dá pra usar o microfone de verdade: voz ao vivo e medida do beat. */
const noSite = () => !!(window.claude && window.claude.web);

const ASSENTAR_MS = 1300; // quem criou a sala espera isso antes de assumir que está sozinho
const ASSENTAR_VISITA_MS = 4500; // quem entrou por código espera mais: a sala já deve ter dono
const PASSO_MS = 2500; // cada pessoa mais nova espera um pouco mais pra assumir a sala
const TRAVADO_MS = 5000; // dono parado (aba dormindo): alguém assume
const MAX_LINHA = 100;
const LINHAS_NA_PRESENCA = 6; // uma fala comprida vira vários versos de uma vez: todos têm que chegar no dono da sala

export const CODIGO_OK = /^[a-z0-9]{4,8}$/;
export const novoCodigo = () => idAleatorio(5);

class Base {
  constructor() {
    this._mud = new Set();
    this._evt = new Set();
    this.versos = []; // versos da vez atual: [{ pid, seq, texto, rima }]
    this.mesa = []; // conversa da mesa dos jurados (só jurado recebe)
    this.versosK = '';
    this.rascunho = '';
    this.estado = null;
    this.jogadores = [];
    this._conhecidos = new Map();
    this._fotoEtapa = '';
  }

  aoMudar(cb) {
    this._mud.add(cb);
    return () => this._mud.delete(cb);
  }

  aoEvento(cb) {
    this._evt.add(cb);
    return () => this._evt.delete(cb);
  }

  _avisar() {
    for (const cb of this._mud) cb();
  }

  _evento(ev) {
    for (const cb of this._evt) {
      try {
        cb(ev);
      } catch (e) {
        console.error(e);
      }
    }
  }

  jogador(pid) {
    return this.jogadores.find((j) => j.pid === pid) || this._conhecidos.get(pid) || { pid, nome: 'MC', avatar: '', papel: 'mc', on: false };
  }

  get bat() {
    return this.estado ? this.estado.bat : null;
  }

  vez() {
    return this.estado ? vezAtual(this.estado.bat, this.estado.cfg) : null;
  }

  relogio() {
    return Date.now() + (this.offset || 0);
  }

  /** pid de quem está com o microfone ou vai pegar agora (na chamada do round é o primeiro da ordem). */
  proximoMC() {
    const b = this.bat;
    if (!b || !this.estado) return '';
    if (b.et === 'intro') {
      const o = ordemDoRound(b, this.estado.cfg)[0];
      return o ? o[1] : '';
    }
    const vez = this.vez();
    return vez ? vez.pid : '';
  }

  /** O lugar desta batalha: sorteado (ninguém escolhe), igual pra sala toda, e muda a cada batalha. */
  mapa() {
    const semente = this.codigo || (this._semente = this._semente || Math.random().toString(36).slice(2));
    return mapaDaBatalha(semente, Number(String((this.bat && this.bat.id) || '').replace(/\D/g, '')) || 0);
  }

  /** A batalha anotada, pronta pra virar clipe: quem rimou o quê, as notas e quem levou (ver clipe.js). */
  registro() {
    const b = this.bat;
    const e = this.estado;
    if (!b || !e || !b.venc) return null;
    const nome = (t) => b['n' + t] || b[t].map((pid) => this.jogador(pid).nome).join(' & ');
    const lado = (t) => [String(nome(t)).slice(0, 20), this.jogador(b[t][0]).avatar || ''];
    return {
      v: 1,
      q: Date.now(),
      m: this.mapa().id,
      b: String(e.cfg.beat || ''),
      p: Math.round(bpmDoBeat(e.cfg.beat) || e.cfg.bpm || 0),
      bv: e.cfg.bv ? 1 : 0,
      A: lado('A'),
      B: lado('B'),
      i: (this._todas || []).map((f) => [Number(f.k.split('.')[1]) || 1, f.time, this.jogador(f.pid).nome, this.jogador(f.pid).avatar || '', f.versos.slice(0, 24)]),
      r: b.hist.map((h) => [h[0], h[6] || 0, h[7] || 0, porQueGanhou(h, nome('A'), nome('B'))]),
      w: b.venc,
      s: [b.ws[0], b.ws[1]],
    };
  }

  /** O microfone deste aparelho serve pra esse MC? (no mesmo aparelho, serve pra todos) */
  _ehMeu(pid) {
    return !!pid && (this.local || pid === this.pid);
  }

  /** Vou rimar agora: dá pra já abrir o microfone e não perder a primeira palavra. */
  souOProximo() {
    const b = this.bat;
    if (!b) return false;
    if (b.et === 'intro' || b.et === 'pausa') return this._ehMeu(this.proximoMC());
    // bate-volta: não tem pausa entre as idas, então quem devolve em seguida já fica de microfone pronto
    if (b.et === 'vez' && this.bateVolta() && !this.minhaVez()) {
      const o = ordemDoRound(b, this.estado.cfg)[b.i + 1];
      return !!o && this._ehMeu(o[1]);
    }
    return false;
  }

  /** O round de agora é bate-volta (rimou, o outro já devolve)? */
  bateVolta() {
    return !!this.estado && ehBateVolta(this.bat, this.estado.cfg);
  }

  /** Minha vez acabou agora há pouco: o microfone ainda fica aberto um instante pra eu fechar o verso. */
  fechandoMinha(ms = FECHO) {
    const f = this._fechando;
    return !!f && this._ehMeu(f.pid) && Date.now() - f.fim <= ms;
  }

  /**
   * De quem é o verso que o microfone acabou de entregar: { k, pid } ou null.
   * Quase sempre é da vez que está rolando. Mas o texto chega atrasado: logo depois do gongo, o que entra ainda
   * é da vez que acabou. No bate-volta isso importa muito (o outro já está rimando):
   * - a tela manda fechar na hora o que estava no ar (fecharNaVoz) -> é da vez que acabou;
   * - sem esse recurso, se o MC estava no meio de uma frase no gongo, a primeira que fechar é da vez que acabou.
   */
  _donoDoVerso() {
    const f = this._fechando;
    const b = this.bat;
    if (!b) return null;
    const minha = this.minhaVez();
    const fecho = f && this._ehMeu(f.pid) && Date.now() <= f.ate && (b.et === 'pausa' || b.et === 'voto' || b.et === 'vez') && f.k.startsWith(`${b.id}.${b.rd}.`);
    if (fecho && (this._doAnterior || !minha || (f.falando && !f.entregou))) {
      if (minha && !this._doAnterior && !f.marcado) {
        f.marcado = true;
        setTimeout(() => {
          f.entregou = true; // tudo que veio junto nessa frase já foi; a próxima é da vez nova
        }, 0);
      }
      return { k: f.k, pid: f.pid };
    }
    if (!minha) return null;
    const vez = this.vez();
    return vez ? { k: chaveVez(b), pid: this.local ? vez.pid : this.pid } : null;
  }

  /** A tela fecha agora, como verso, o que o microfone estava ouvindo: isso pertence à vez que acabou. */
  fecharNaVoz(cortar) {
    const f = this._fechando;
    this._doAnterior = true;
    let feito = false;
    try {
      feito = !!cortar();
    } finally {
      this._doAnterior = false;
    }
    if (feito && f) f.entregou = true;
    return feito;
  }

  /** Número do próximo verso de uma vez (cada vez tem a sua contagem, porque verso atrasado entra fora de ordem). */
  _proximoSeq(k) {
    this._seqs = this._seqs || new Map();
    const n = (this._seqs.get(k) || 0) + 1;
    this._seqs.set(k, n);
    if (this._seqs.size > 40) this._seqs.delete(this._seqs.keys().next().value);
    return n;
  }

  /** ms que faltam pra etapa atual acabar (0 quando não há relógio correndo). */
  restante() {
    const b = this.bat;
    if (!b || !b.fim) return 0;
    return Math.max(0, b.fim - this.relogio());
  }

  jurados() {
    return this.bat ? juradosDe(this.bat, this.jogadores) : [];
  }

  /** Compara o estado novo com o anterior e avisa a tela das viradas de etapa. */
  _notarEtapa() {
    const b = this.bat;
    const foto = b ? `${b.id}|${b.rd}|${b.et}|${b.i}` : this.estado ? this.estado.fase : '';
    if (foto === this._fotoEtapa) return;
    const primeira = this._fotoEtapa === '';
    this._fotoEtapa = foto;
    // saiu de uma vez: manda pro Jurado IA antes de limpar os versos
    if (this._vezViva && (!b || b.et !== 'vez' || chaveVez(b) !== this._vezViva.k)) {
      const reg = this._vezViva;
      this._vezViva = null;
      // o fim do verso ainda está chegando do reconhecimento de voz: a vez fica "fechando" por uns segundos
      const fala = { k: reg.k, time: reg.time, pid: reg.pid, versos: this.versos.map((v) => v.texto) };
      // estava no meio de uma frase na hora do gongo? (aí vale esperar o fim dela antes de julgar)
      const falando = this._ehMeu(reg.pid) ? !!this._meuParcial : !!this.rascunho;
      this._meuParcial = '';
      this._fechando = { k: reg.k, pid: reg.pid, fim: Date.now(), ate: Date.now() + FECHO, fala, falando, n0: fala.versos.length };
      (this._falas = this._falas || []).push(fala);
      (this._todas = this._todas || []).push(fala); // a batalha inteira, pro clipe
      this._julgar(reg, fala);
    }
    if (b && b.et === 'intro') this._falas = [];
    if (b && b.et === 'intro' && b.rd === 1) this._todas = [];
    if (b && b.et === 'voto') this._decidirRound(chaveRound(b));
    if (b && b.et === 'vez') {
      const k = chaveVez(b);
      if (k !== this.versosK) {
        const mesmoRound = this.versosK && this.versosK.split('.').slice(0, 2).join('.') === k.split('.').slice(0, 2).join('.');
        this.versosAntes = mesmoRound ? { k: this.versosK, lista: this.versos } : null;
        this.versosK = k;
        this.versos = [];
        this.rascunho = '';
      }
      const vez = vezAtual(b, this.estado.cfg);
      if (vez && !primeira) this._vezViva = { k, pid: vez.pid, time: vez.time, ms: vez.ms, inicio: Date.now() };
    }
    if (b && b.et === 'intro' && b.rd === 1) {
      this.versos = [];
      this.versosK = '';
      this.mesa = [];
    }
    this._microfoneNoAr();
    // Quem acabou de entrar não precisa ouvir o gongo de uma etapa que já estava rolando.
    this._evento({ tipo: 'etapa', et: b ? b.et : this.estado ? this.estado.fase : '', bat: b, entrando: primeira });
  }

  // ------------------------------------------------ microfone de verdade (só no site)

  /** Abre o microfone (tem que nascer de um toque). Liga a voz ao vivo e o medidor de ritmo. */
  async abrirMic() {
    if (!noSite()) return false;
    if (!this.voz && this.local && vozDisponivel()) this.voz = criarVozAoVivo({ canal: { emitir() {}, escutar: () => () => {} }, meuPeer: 'local', aoMudar: () => this._avisar() });
    if (!this.voz) return false;
    const ok = await this.voz.ligarMic();
    anotar('captura', ok ? 'a página abriu o microfone (voz ao vivo)' : 'a página NÃO conseguiu abrir o microfone');
    if (ok && !this.medidor) this.medidor = criarMedidorDeRitmo({ fluxo: this.voz.fluxoDoMic() });
    if (ok) this._micAoVivo(true);
    this._microfoneNoAr();
    this._avisar();
    return ok;
  }

  micAberto() {
    return !!(this.voz && this.voz.micLigado());
  }

  /** Solta o microfone da página (ele estava brigando com a legenda neste aparelho). */
  soltarMic() {
    anotar('captura', 'a página soltou o microfone');
    if (this.medidor) {
      this.medidor.encerrar();
      this.medidor = null;
      this._medindo = '';
    }
    if (this.voz) this.voz.desligarMic();
    this._micAoVivo(false);
    this._avisar();
  }

  /** Conta pra sala se a minha voz vai ao vivo (pra quem assiste saber se é pra ouvir ou pra ler). */
  _micAoVivo() {}

  /** Só quem está com a vez transmite; o medidor de ritmo acompanha a vez. */
  _microfoneNoAr() {
    if (!this.voz) return;
    const minha = this.minhaVez();
    // a sala ouve o MC até ele fechar o verso (um instante depois do gongo)
    const fechando = !minha && this.fechandoMinha(1800);
    this.voz.transmitir((minha || fechando) && !this.local);
    if (fechando && !this._soltaMic) {
      this._soltaMic = setTimeout(() => {
        this._soltaMic = null;
        this._microfoneNoAr();
      }, 1900);
    }
    if (!this.medidor) return;
    const k = minha ? chaveVez(this.bat) : '';
    if (k && this._medindo !== k) {
      this._medindo = k;
      const cfg = this.estado.cfg;
      this.medidor.comecar({ bpm: bpmDoBeat(cfg.beat) || cfg.bpm || 0, inicio: this._ultimaBatida || performance.now() });
    } else if (!k && this._medindo) {
      const chave = this._medindo;
      this._medindo = '';
      this._guardarRitmo(chave, this.medidor.parar());
    }
  }

  _guardarRitmo(k, r) {
    if (!r) return;
    // quase não falou: o que o microfone pegou foi o beat vazando da caixa, então não vale como encaixe
    const quaseMudo = r.falando != null && r.falando < 12;
    this.meuRitmo = { k, encaixe: r.encaixe == null || quaseMudo ? -1 : ajustarEncaixe(r.encaixe), pausas: r.pausas || 0, maiorPausa: r.maiorPausa || 0, ataques: r.ataques || 0 };
    this._ritmoPronto(this.meuRitmo);
  }

  _ritmoPronto() {}

  /** No fim do round, o Jurado IA compara as vezes e crava quem levou (só quem manda na sala pergunta). */
  async _decidirRound(kRound) {
    const m = this.motor;
    const e = this.estado;
    if (!m || !e || !e.cfg.ia || this.iaFora || this._decidido === kRound) return;
    // espera o fim do último verso chegar antes de olhar o que cada um rimou (só se ele ainda estava falando no gongo)
    const f0 = this._fechando;
    const esperaFecho = f0 ? (f0.falando ? Math.max(0, f0.ate - Date.now()) : 900) : 0;
    const falas = this._falas || [];
    if (!esperaFecho && !falas.some((f) => f.versos.length)) return;
    this._decidido = kRound;
    const ia = await usar('sample');
    if (!ia) {
      this.iaFora = true;
      return;
    }
    if (this.motor !== m || !m.iaDecidindo(kRound)) return;
    await new Promise((r) => setTimeout(r, Math.max(1100, esperaFecho + 300))); // espera o fim do último verso e a medida do microfone
    // chegou verso atrasado nesse meio-tempo: ainda pode vir mais, espera o tempo de fecho inteiro
    if (f0 && !f0.falando && f0.fala.versos.length !== f0.n0) await new Promise((r) => setTimeout(r, Math.max(0, f0.ate + 300 - Date.now())));
    const bat = m.e.bat;
    if (this.motor !== m || !bat) return;
    if (!falas.some((f) => f.versos.length)) {
      m.iaDecisao(kRound, {});
      return;
    }
    const bpm = bpmDoBeat(e.cfg.beat) || e.cfg.bpm || 0;
    const nome = (t) => bat['n' + t] || bat[t].map((pid) => this.jogador(pid).nome).join(' e ');
    try {
      const r = await ia.json(montarDecisao({ falas: falas.map((f) => ({ time: f.time, mc: this.jogador(f.pid).nome, versos: f.versos, ritmo: this.ritmoDe ? this.ritmoDe(f.pid, f.k) : null })), nomeA: nome('A'), nomeB: nome('B'), bpm }));
      if (this.motor === m) m.iaDecisao(kRound, r && typeof r === 'object' ? r : {});
    } catch (err) {
      if (this.motor === m) m.iaDecisao(kRound, {});
      const c = err && err.code;
      if (c === 'not_granted' || c === 'sampling_disabled' || c === 'not_declared') this.iaFora = true;
    }
  }

  /** Só quem manda na sala chama o Jurado IA; a nota entra no estado e vale um voto no round. */
  async _julgar(reg, fala) {
    const m = this.motor;
    const e = this.estado;
    if (!m || !e || !e.cfg.ia) return;
    if (!m.iaInicio(reg.k)) return;
    // A medida do microfone do MC leva ~1 s pra chegar. Se ele estava no meio de uma frase no gongo (ou chegou
    // verso atrasado), espera o tempo de fecho inteiro; senão a nota sai logo, pra dar tempo de ler na troca de MC.
    const f = this._fechando && this._fechando.fala === fala ? this._fechando : null;
    await new Promise((r) => setTimeout(r, 1200));
    if (f && (f.falando || fala.versos.length !== f.n0)) await new Promise((r) => setTimeout(r, Math.max(0, f.ate + 300 - Date.now())));
    if (this.motor !== m || !m.e.bat) return;
    const versos = fala.versos;
    const bat = m.e.bat;
    const ritmo = this.ritmoDe ? this.ritmoDe(reg.pid, reg.k) : null;
    const segundos = Math.max(1, Math.round((Date.now() - reg.inicio) / 1000));
    const medidas = medirFlow(versos, segundos);
    // sem verso e sem voz medida: não tem o que julgar
    if (!versos.length && !(ritmo && ritmo.ataques >= 8)) {
      m.iaFalhou(reg.k);
      return;
    }
    // o que o adversário disse logo antes, neste round: é o que dá pra responder
    const todas = this._falas || [];
    const ate = todas.indexOf(fala);
    const anterior = (ate >= 0 ? todas.slice(0, ate) : todas).filter((x) => x.time !== reg.time && x.versos.length).pop();
    const anteriores = anterior ? anterior.versos.slice(-8) : [];
    const respostaMedida = anteriores.length ? medirResposta({ versos, anteriores }).resposta : -1;
    const ia = versos.length && !this.iaFora ? await usar('sample') : null;
    if (ia && this.motor === m) {
      const bpm = bpmDoBeat(e.cfg.beat) || e.cfg.bpm || 0;
      const rival = bat[reg.time === 'A' ? 'B' : 'A'].map((pid) => this.jogador(pid).nome).join(' e ');
      try {
        const r = await ia.json(montarPedido({ versos, medidas, bpm, segundos, mc: this.jogador(reg.pid).nome, adversario: rival, ritmo, anteriores }));
        if (r && typeof r === 'object' && Number.isFinite(Number(r.flow))) {
          const resposta = !anteriores.length ? -1 : Number.isFinite(Number(r.resposta)) ? Number(r.resposta) : respostaMedida;
          if (this.motor === m) m.iaNota(reg.k, { ...r, resposta, ritmo });
          return;
        }
      } catch (err) {
        const c = err && err.code;
        if (c === 'not_granted' || c === 'sampling_disabled' || c === 'not_declared') this.iaFora = true;
      }
    }
    // sem IA (ou ela falhou): o jurado automático do jogo dá a nota com o que foi medido
    if (this.motor === m) m.iaNota(reg.k, { ...notaAutomatica({ versos, medidas, ritmo, anteriores }), auto: true, ritmo });
  }

  /** Registra um verso novo da vez e descobre se ele rimou. */
  _novoVerso(pid, seq, texto, k = this.versosK) {
    // o verso entra na lista da vez dele: a que está rolando ou a que acabou de fechar (verso atrasado)
    const lista = k === this.versosK ? this.versos : this.versosAntes && this.versosAntes.k === k ? this.versosAntes.lista : null;
    if (!lista || lista.some((v) => v.seq === seq)) return;
    lista.push({ pid, seq, texto, rima: null, em: Date.now() });
    lista.sort((a, b) => a.seq - b.seq);
    const f = this._fechando;
    if (f && f.k === k && f.pid === pid) f.fala.versos = lista.map((v) => v.texto);
    // bate-volta: a resposta que fecha na rima do último verso do outro também acende
    const apoio = k === this.versosK && this.bateVolta() && this.versosAntes && this.versosAntes.lista.length ? this.versosAntes.lista[this.versosAntes.lista.length - 1].texto : '';
    const analise = analisarVersos(apoio ? [apoio, ...lista.map((v) => v.texto)] : lista.map((v) => v.texto));
    if (apoio) analise.rimas = analise.rimas.filter((r) => r.linha >= 1).map((r) => ({ ...r, linha: r.linha - 1 }));
    for (const v of lista) v.rima = null;
    for (const r of analise.rimas) if (lista[r.linha]) lista[r.linha].rima = r;
    const idx = lista.findIndex((v) => v.seq === seq);
    const rima = lista[idx] ? lista[idx].rima : null;
    this._evento({ tipo: 'verso', pid, texto, rima, combo: analise.combo, pontos: analise.pontos, k, atrasado: k !== this.versosK });
  }
}

// ------------------------------------------------------------------ online

/** Canal de presença: uma sala com nome, ou (se a plataforma negar) o saguão filtrado pelo código. */
function canalDeSala(sala) {
  return {
    set: (patch) => sala.presence(patch).catch((e) => console.warn('presença', e && e.code)),
    pares: () => sala.peers(),
    ouvir: (cb, erro) => sala.onPeers(cb, erro),
    conectado: () => sala.connected(),
    sair: () => sala.leave().catch(() => {}),
    emitir: (topico, dados) => sala.emit(topico, dados).catch(() => {}),
    escutar: (topico, cb) => sala.on(topico, cb),
  };
}

function canalNoSaguao(room, codigo) {
  const chaves = new Set();
  return {
    set: (patch) => {
      for (const k of Object.keys(patch)) chaves.add(k);
      return room.presence({ ...patch, sala: codigo }).catch((e) => console.warn('presença', e && e.code));
    },
    pares: () => room.peers().filter((p) => p.presence && p.presence.sala === codigo),
    ouvir: (cb, erro) => room.onPeers(cb, erro),
    conectado: () => room.connected(),
    sair: () => {
      const limpa = { sala: null };
      for (const k of chaves) limpa[k] = null;
      return room.presence(limpa).catch(() => {});
    },
  };
}

export class SalaOnline extends Base {
  constructor({ codigo, perfil, pid, criar = false }) {
    super();
    this.criei = criar;
    this.local = false;
    this.codigo = codigo;
    this.pid = pid;
    this.perfil = { ...perfil };
    this.souHost = false;
    this.hostPid = null;
    this.conectado = false;
    this.offset = 0;
    this.motor = null;
    this._meu = {}; // cópia do que publiquei na presença
    this._visto = new Map(); // pid -> contadores já vistos (pra virar evento uma vez só)
    this._seq = 0;
    this._linhas = [];
    this._rxN = 0;
    this._tmN = 0;
    this._entrou = 0;
    this._semDono = 0;
    this._versaoVista = '';
    this._desliga = [];
    this.encerrada = null;
  }

  async entrar() {
    const room = await usar('room');
    if (!room) {
      const e = new Error('sala ao vivo indisponível');
      e.code = 'sem_sala';
      throw e;
    }
    const nome = 'bdr-' + this.codigo;
    let fim;
    const morreu = (e) => {
      this.encerrada = (e && e.code) || 'erro';
      this.conectado = false;
      this._avisar();
    };
    try {
      const [a, b] = await Promise.all([room.join(nome), room.join(nome + '.h')]);
      this.c1 = canalDeSala(a);
      this.c2 = canalDeSala(b);
    } catch (e) {
      if (e && (e.code === 'not_granted' || e.code === 'revoked')) {
        const err = new Error('sem acesso');
        err.code = 'sem_sala';
        throw err;
      }
      // Sem salas com nome: todo mundo no saguão, separado pelo código.
      this.c1 = this.c2 = canalNoSaguao(room, this.codigo);
    }
    this._entrou = Date.now();
    this._j = this._entrou;
    this._semBatida = aoBater(() => {
      this._ultimaBatida = performance.now();
      if (this.medidor && this._medindo) this.medidor.batida(this._ultimaBatida);
    });
    this._publicarPerfil();
    const recalcular = () => this._recalcular();
    this._desliga.push(this.c1.ouvir(recalcular, morreu));
    if (this.c2 !== this.c1) this._desliga.push(this.c2.ouvir(recalcular, morreu));
    this._relogio = setInterval(() => this._pulso(), 250);
    fim = () => this.sair();
    this._aoSairDaPagina = fim;
    addEventListener('pagehide', fim);
    this._recalcular();
    return this;
  }

  sair() {
    if (this._saiu) return;
    this._saiu = true;
    clearInterval(this._relogio);
    removeEventListener('pagehide', this._aoSairDaPagina);
    for (const d of this._desliga) {
      try {
        d();
      } catch {
        /* já desligado */
      }
    }
    if (this._semBatida) this._semBatida();
    if (this.voz) this.voz.sair();
    if (this.medidor) this.medidor.encerrar();
    if (this.c2 && this.c2 !== this.c1) this.c2.sair();
    if (this.c1) this.c1.sair();
  }

  _set(patch) {
    Object.assign(this._meu, patch);
    for (const k of Object.keys(patch)) if (patch[k] === null) delete this._meu[k];
    return this.c1.set(patch);
  }

  _ritmoPronto(r) {
    this._set({ rt: [r.k, r.encaixe, r.pausas, Math.round(r.maiorPausa * 10), r.ataques] });
  }

  _micAoVivo(sim) {
    if ((this._meu.mv || 0) !== (sim ? 1 : 0)) this._set({ mv: sim ? 1 : 0 });
  }

  /** Medida de ritmo que o MC publicou pra uma vez (ou null). */
  ritmoDe(pid, k) {
    const j = this.jogadores.find((x) => x.pid === pid);
    const rt = j && j.pres && j.pres.rt;
    if (!Array.isArray(rt) || rt[0] !== k) return null;
    return { encaixe: Number(rt[1]), pausas: Number(rt[2]) || 0, maiorPausa: (Number(rt[3]) || 0) / 10, ataques: Number(rt[4]) || 0 };
  }

  _publicarPerfil() {
    const p = this.perfil;
    this._set({ id: this.pid, n: String(p.nome || 'MC').slice(0, 16), a: String(p.avatar || '').slice(0, 40), r: p.papel || 'mc', j: this._j });
  }

  // ---------------------------------------------------------- quem está aqui

  _recalcular(quieto = false) {
    if (this._saiu) return;
    const agora = Date.now();
    const antes = quieto ? this._assinatura() : '';
    this.conectado = !!this.c1.conectado();
    const pares1 = this.c1.pares();
    const porPid = new Map();
    const pidDoPeer = new Map();
    for (const p of pares1) {
      const pr = p.presence;
      if (!pr || typeof pr.id !== 'string' || !pr.id) continue;
      pidDoPeer.set(p.peer, pr.id);
      const atual = porPid.get(pr.id);
      if (!atual || p.sameTab || (!atual.sameTab && p.updatedAt > atual.updatedAt)) porPid.set(pr.id, p);
    }
    // Minha própria presença pode ainda não ter voltado da rede: uso a cópia local.
    const lista = [];
    for (const [pid, p] of porPid) {
      const pr = pid === this.pid ? this._meu : p.presence;
      lista.push({ pid, nome: String(pr.n || 'MC').slice(0, 16), avatar: String(pr.a || ''), papel: pr.r || 'mc', j: Number(pr.j) || 0, peer: p.peer, eu: pid === this.pid, on: true, pres: pr });
    }
    if (!porPid.has(this.pid)) {
      const pr = this._meu;
      lista.push({ pid: this.pid, nome: pr.n, avatar: pr.a, papel: pr.r, j: pr.j, peer: null, eu: true, on: true, pres: pr });
    }
    lista.sort((a, b) => a.j - b.j || (a.pid < b.pid ? -1 : 1));
    // sala cheia: quem chegou depois do 20º fica de fora
    if (lista.findIndex((x) => x.eu) >= LIMITE_DA_SALA && agora - this._entrou > 2500) {
      this.lotada = true;
      this.sair();
      this._avisar();
      return;
    }
    if (noSite() && vozDisponivel()) {
      const eu = pares1.find((p) => p.sameTab);
      if (eu && !this.voz) this.voz = criarVozAoVivo({ canal: this.c1, meuPeer: eu.peer, ice: (window.BDR_CONFIG || {}).ice, aoMudar: () => this._avisar() });
      if (this.voz) this.voz.definirPares(lista.filter((j) => !j.eu && j.peer).map((j) => j.peer));
    }
    for (const j of lista) this._conhecidos.set(j.pid, { pid: j.pid, nome: j.nome, avatar: j.avatar, papel: j.papel, on: false });
    this.jogadores = lista;

    // Quem está publicando o estado do jogo?
    const publicadores = [];
    for (const p of this.c2.pares()) {
      const hs = p.presence && p.presence.hs;
      if (!hs || typeof hs !== 'object' || p.sameTab) continue;
      const pid = pidDoPeer.get(p.peer);
      const jog = pid && lista.find((x) => x.pid === pid);
      if (!jog) continue; // fantasma: saiu da sala principal
      publicadores.push({ pid, j: jog.j, hs });
    }
    // Vale a época mais nova; no empate, quem andou mais; no empate, o mais antigo na sala.
    publicadores.sort((a, b) => (b.hs.ep || 0) - (a.hs.ep || 0) || (b.hs.v || 0) - (a.hs.v || 0) || a.j - b.j);
    const melhor = publicadores[0] || null;
    const meuJ = this._j;

    if (this.motor) {
      const { ep, v } = this.motor.e;
      const o = melhor && melhor.hs;
      if (o && (o.ep > ep || (o.ep === ep && (o.v > v || (o.v === v && melhor.j < meuJ))))) this._largarSala();
    }
    if (!this.motor) {
      if (melhor) {
        this._semDono = 0;
        this._seguir(melhor);
        // Dono travado (aba dormindo no celular): depois de um tempo, o próximo assume.
        const b = melhor.hs.bat;
        const atrasado = b && b.et !== 'fim' && b.fim && this.relogio() - b.fim;
        if (atrasado > TRAVADO_MS) {
          const fila = lista.filter((x) => x.pid !== melhor.pid);
          const pos = fila.findIndex((x) => x.eu);
          if (this.conectado && pos >= 0 && atrasado > TRAVADO_MS + pos * PASSO_MS) this._assumirSala(melhor.hs);
        }
      } else {
        if (!this._semDono) this._semDono = agora;
        const pos = lista.findIndex((x) => x.eu);
        const espera = (this.estado ? 600 : this.criei ? ASSENTAR_MS : ASSENTAR_VISITA_MS) + pos * PASSO_MS;
        // sem conexão não assume nada: evitaria voltar com um estado velho e atropelar a sala
        if (this.conectado && agora - Math.max(this._semDono, this._entrou) >= espera) this._assumirSala(this.estado);
      }
    }
    if (this.motor) this._alimentarMotor(lista);
    this._derivarEventos(lista);
    if (!quieto || antes !== this._assinatura()) this._avisar();
  }

  _assinatura() {
    return `${this.souHost}|${this.hostPid}|${this._versaoVista}|${this.jogadores.length}|${this.conectado}`;
  }

  _seguir(pub) {
    const hs = pub.hs;
    const versao = `${hs.ep}.${hs.v}`;
    this.hostPid = pub.pid;
    this.souHost = false;
    if (versao === this._versaoVista) return;
    this._versaoVista = versao;
    this.offset = (hs.t || Date.now()) - Date.now();
    this.estado = hs;
    this._notarEtapa();
  }

  _assumirSala(base) {
    const estado = base ? JSON.parse(JSON.stringify(base)) : estadoInicial();
    if (base) {
      estado.ep = (base.ep || 0) + 1;
      // Os prazos estavam no relógio do dono antigo: traz pro meu.
      if (estado.bat && estado.bat.fim) estado.bat.fim -= this.offset || 0;
      if (estado.bat && estado.bat.ab) estado.bat.ab -= this.offset || 0;
    }
    this.offset = 0;
    this.motor = new Motor({ estado, analisar: analisarVersos });
    this.motor._n = estado.nb || 0;
    this.souHost = true;
    this.hostPid = this.pid;
    this.estado = this.motor.e;
    this.motor.aoMudar((e) => {
      this.estado = e;
      this._publicarEstado();
      this._notarEtapa();
      this._avisar();
    });
    this._publicarEstado();
    this._notarEtapa();
  }

  _largarSala() {
    this.motor = null;
    this.souHost = false;
    this.c2.set({ hs: null });
  }

  _publicarEstado() {
    if (!this.motor) return;
    let hs = { ...this.motor.e, t: Date.now() };
    // No saguão o estado divide os 4 KiB com o meu perfil: aperta se precisar.
    const limite = this.c2 === this.c1 ? 2600 : 3800;
    if (bytesJson(hs) > limite) {
      const vivos = new Set(this.jogadores.map((j) => j.pid));
      hs = { ...hs, pts: Object.fromEntries(Object.entries(hs.pts).filter(([pid]) => vivos.has(pid))) };
    }
    this.c2.set({ hs });
  }

  _alimentarMotor(lista) {
    const m = this.motor;
    const parts = lista.map((j) => ({ pid: j.pid, nome: j.nome, papel: j.papel, on: true }));
    const bat = m.e.bat;
    if (bat) {
      for (const pid of [...bat.A, ...bat.B]) {
        if (!parts.some((p) => p.pid === pid)) parts.push({ pid, nome: this.jogador(pid).nome, papel: 'mc', on: false });
      }
    }
    m.definirParticipantes(parts);
    for (const j of lista) {
      const pr = j.pres;
      let v = this._visto.get('h:' + j.pid);
      if (!v) this._visto.set('h:' + j.pid, (v = { tm: -1 }));
      if (Array.isArray(pr.tm) && pr.tm[0] !== v.tm) {
        v.tm = pr.tm[0];
        m.desejoTime(j.pid, pr.tm[1]);
      }
      // jurado escolhe o beat (no lobby ou na chave do camp)
      if (Array.isArray(pr.bt) && pr.bt[0] !== v.bt) {
        v.bt = pr.bt[0];
        if (podeJulgar(j.papel)) m.configurar({ beat: String(pr.bt[1] || '') });
      }
      if (Array.isArray(pr.vt)) m.voto(j.pid, pr.vt[0], pr.vt[1]);
      if (Array.isArray(pr.ln)) m.linhas(j.pid, pr.ln[0], pr.ln[1]);
      if (typeof pr.fz === 'string') m.passar(j.pid, pr.fz);
    }
  }

  _pulso() {
    if (this._saiu) return;
    if (this.motor) this.motor.tick();
    else this._recalcular(true); // confere dono travado / sala sem dono mesmo sem ninguém mexer
  }

  /** Transforma mudanças na presença dos outros em eventos (verso, reação). */
  _derivarEventos(lista) {
    const bat = this.bat;
    const vez = this.vez();
    const k = bat && bat.et === 'vez' ? chaveVez(bat) : '';
    // quem acabou de rimar ainda pode estar fechando o verso (o texto chega atrasado)
    const f = this._fechando && Date.now() <= this._fechando.ate + 1500 && (this._fechando.k === this.versosK || (this.versosAntes && this.versosAntes.k === this._fechando.k)) ? this._fechando : null;
    let rascunho = '';
    for (const j of lista) {
      if (j.eu) continue;
      const pr = j.pres;
      let v = this._visto.get(j.pid);
      const novo = !v;
      if (novo) this._visto.set(j.pid, (v = { lnK: '', lnSeq: 0, rxN: 0 }));
      // os versos dele valem pra vez que está rolando (se é ele quem rima) ou pra que acabou de fechar (atrasado)
      const kDele = vez && j.pid === vez.pid && k ? k : '';
      const kTarde = f && j.pid === f.pid ? f.k : '';
      const kLn = Array.isArray(pr.ln) && Array.isArray(pr.ln[1]) ? pr.ln[0] : '';
      if (kLn && (kLn === kDele || kLn === kTarde)) {
        v.vistos = v.vistos || {};
        for (const par of pr.ln[1]) {
          if (Array.isArray(par) && par[0] > (v.vistos[kLn] || 0) && typeof par[1] === 'string') {
            v.vistos[kLn] = par[0];
            this._novoVerso(j.pid, par[0], par[1].slice(0, MAX_LINHA), kLn);
          }
        }
        const chaves = Object.keys(v.vistos);
        if (chaves.length > 12) delete v.vistos[chaves[0]];
      }
      if (kDele && Array.isArray(pr.dg) && pr.dg[0] === k) rascunho = String(pr.dg[1] || '').slice(0, MAX_LINHA);
      // recado da mesa: só entra na tela de quem está julgando esta batalha
      if (Array.isArray(pr.ch) && this.souJurado()) {
        for (const par of pr.ch) {
          if (Array.isArray(par) && par[0] > (v.chSeq || 0) && typeof par[1] === 'string') {
            v.chSeq = par[0];
            this._recado(j.pid, par[0], par[1].slice(0, 140));
          }
        }
      }
      if (Array.isArray(pr.rx)) {
        const n = Number(pr.rx[0]) || 0;
        if (novo) v.rxN = n;
        else if (n > v.rxN) {
          v.rxN = n;
          this._evento({ tipo: 'reacao', pid: j.pid, emoji: String(pr.rx[1] || '🔥').slice(0, 4) });
        }
      }
    }
    if (!vez || vez.pid !== this.pid) this.rascunho = rascunho;
  }

  // ------------------------------------------------------------ minhas ações

  get eu() {
    return this.jogador(this.pid);
  }

  mudarPerfil(patch) {
    Object.assign(this.perfil, patch);
    this._publicarPerfil();
    this._recalcular();
  }

  escolherTime(time) {
    this._tmN += 1;
    this._set({ tm: [this._tmN, time || ''] });
    this._recalcular();
  }

  reagir(emoji) {
    this._rxN += 1;
    this._set({ rx: [this._rxN, emoji] });
    this._evento({ tipo: 'reacao', pid: this.pid, emoji, meu: true });
  }

  _recado(pid, seq, texto) {
    if (this.mesa.some((m) => m.pid === pid && m.seq === seq)) return;
    this.mesa = [...this.mesa, { pid, seq, texto }].slice(-30);
  }

  /** Conversa reservada dos jurados: o jogo só mostra pra quem está julgando. */
  mandarRecado(texto) {
    const limpo = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!limpo || !this.souJurado()) return false;
    this._chN = (this._chN || 0) + 1;
    this._ch = [...(this._ch || []), [this._chN, limpo]].slice(-4);
    this._set({ ch: this._ch });
    this._recado(this.pid, this._chN, limpo);
    this._avisar();
    return true;
  }

  minhaVez() {
    const vez = this.vez();
    return !!(this.bat && this.bat.et === 'vez' && vez && vez.pid === this.pid);
  }

  mandarLinha(texto) {
    const limpo = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINHA);
    const dono = limpo ? this._donoDoVerso() : null;
    if (!dono) return false;
    const k = dono.k;
    if (this._lnK !== k) {
      this._lnK = k;
      this._linhas = [];
      this._linhaEm = new Map();
    }
    this._seq = this._proximoSeq(k);
    this._linhas.push([this._seq, limpo]);
    // Uma fala comprida vira vários versos no mesmo instante: os que acabaram de sair (5 s) continuam na
    // presença até o dono da sala ver, mesmo passando do limite normal; só o tamanho total tem teto.
    const agora = Date.now();
    (this._linhaEm = this._linhaEm || new Map()).set(this._seq, agora);
    let corte = Math.max(0, this._linhas.length - LINHAS_NA_PRESENCA);
    while (corte > 0 && agora - (this._linhaEm.get(this._linhas[corte - 1][0]) || 0) < 5000) corte -= 1;
    let lista = this._linhas.slice(corte);
    while (lista.length > LINHAS_NA_PRESENCA && JSON.stringify(lista).length > 1200) lista = lista.slice(1);
    this._linhas = lista;
    this._meuParcial = '';
    this._set({ ln: [k, this._linhas], dg: [k, ''] });
    this._novoVerso(this.pid, this._seq, limpo, k);
    this._recalcular();
    return true;
  }

  rascunhar(texto) {
    this._meuParcial = this.minhaVez() ? String(texto || '').trim() : '';
    if (!this.minhaVez()) return;
    const agora = Date.now();
    this._rascunhoPendente = String(texto || '').trim().slice(-MAX_LINHA); // o fim do que está sendo dito (o começo já passou)
    if (this._rascunhoTimer) return;
    const espera = Math.max(0, 180 - (agora - (this._rascunhoEm || 0)));
    this._rascunhoTimer = setTimeout(() => {
      this._rascunhoTimer = null;
      this._rascunhoEm = Date.now();
      if (this.minhaVez()) this._set({ dg: [chaveVez(this.bat), this._rascunhoPendente] });
    }, espera);
  }

  passarVez() {
    if (!this.minhaVez()) return;
    this._set({ fz: chaveVez(this.bat) });
    if (this.motor) this._recalcular();
  }

  souJurado() {
    return this.jurados().includes(this.pid);
  }

  meuVoto() {
    const b = this.bat;
    if (!b || !Array.isArray(this._meu.vt) || this._meu.vt[0] !== chaveRound(b)) return null;
    return this._meu.vt[1];
  }

  votar(time) {
    const b = this.bat;
    if (!b || b.et !== 'voto' || !this.souJurado()) return false;
    this._set({ vt: [chaveRound(b), time] });
    this._recalcular();
    return true;
  }

  // -------------------------------------------------- comandos do dono da sala

  _cmd(fn) {
    if (!this.motor) return false;
    const r = fn(this.motor);
    return r;
  }

  configurar(patch) {
    return this._cmd((m) => m.configurar(patch));
  }

  /** Quem é jurado (ou o dono) escolhe o beat da próxima batalha. */
  escolherBeat(id) {
    if (this.motor) return this.motor.configurar({ beat: id });
    if (!podeJulgar(this.eu.papel)) return false;
    this._btN = (this._btN || 0) + 1;
    this._set({ bt: [this._btN, id] });
    return true;
  }

  moverJogador(pid, time) {
    return this._cmd((m) => m.desejoTime(pid, time));
  }

  embaralharTimes() {
    return this._cmd((m) => m.embaralharTimes());
  }

  iniciarBatalha() {
    return this._cmd((m) => m.iniciarBatalha());
  }

  pular() {
    return this._cmd((m) => m.pular());
  }

  encerrarBatalha() {
    return this._cmd((m) => m.encerrarBatalha());
  }

  criarCamp(dados) {
    return this._cmd((m) => m.criarCamp(dados));
  }

  proximaLuta() {
    return this._cmd((m) => m.proximaLuta());
  }

  encerrarCamp() {
    return this._cmd((m) => m.encerrarCamp());
  }
}

export async function entrarNaSala({ codigo, perfil, pid, criar = false }) {
  const sala = new SalaOnline({ codigo, perfil, pid, criar });
  await sala.entrar();
  return sala;
}

/** A sala ao vivo existe pra este visitante? (false em link público ou sem login) */
export async function temSalaAoVivo() {
  return !!(await usar('room'));
}

// ------------------------------------------------------------------- local

export class SalaLocal extends Base {
  constructor({ jogadores = [] } = {}) {
    super();
    this.local = true;
    this.codigo = '';
    this.pid = 'aparelho';
    this.souHost = true;
    this.hostPid = 'aparelho';
    this.conectado = true;
    this.offset = 0;
    this._n = 0;
    this._seq = 0;
    this.motor = new Motor({ analisar: analisarVersos });
    this.estado = this.motor.e;
    this.motor.aoMudar((e) => {
      this.estado = e;
      this._notarEtapa();
      this._avisar();
    });
    for (const j of jogadores) this.adicionarJogador(j);
    this._semBatida = aoBater(() => {
      this._ultimaBatida = performance.now();
      if (this.medidor && this._medindo) this.medidor.batida(this._ultimaBatida);
    });
    this._relogio = setInterval(() => this.motor.tick(), 250);
    this._notarEtapa();
  }

  sair() {
    clearInterval(this._relogio);
    if (this._semBatida) this._semBatida();
    if (this.voz) this.voz.sair();
    if (this.medidor) this.medidor.encerrar();
  }

  get eu() {
    return { pid: 'aparelho', nome: 'Este aparelho', avatar: '', papel: 'aparelho', eu: true, on: true };
  }

  _sincronizar() {
    this.motor.definirParticipantes([...this.jogadores.map((j) => ({ pid: j.pid, nome: j.nome, papel: j.papel, on: true })), { pid: 'juri', nome: 'Jurados', papel: 'jurado', on: true }]);
    this._avisar();
  }

  adicionarJogador({ nome, avatar }) {
    this._n += 1;
    const j = { pid: 'L' + this._n, nome: String(nome || 'MC ' + this._n).slice(0, 16), avatar: avatar || '', papel: 'mc', on: true, eu: false, j: this._n };
    this.jogadores = [...this.jogadores, j];
    this._sincronizar();
    // quem chega já ocupa a primeira vaga livre
    const { times, cfg } = this.motor.e;
    if (this.motor.e.fase === 'lobby') {
      const lado = times.A.length <= times.B.length ? 'A' : 'B';
      if (times[lado].length < cfg.fmt) this.motor.desejoTime(j.pid, lado);
    }
    return j;
  }

  editarJogador(pid, patch) {
    this.jogadores = this.jogadores.map((j) => (j.pid === pid ? { ...j, ...patch } : j));
    this._sincronizar();
  }

  removerJogador(pid) {
    this.jogadores = this.jogadores.filter((j) => j.pid !== pid);
    this._sincronizar();
  }

  jurados() {
    return ['juri'];
  }

  ritmoDe(pid, k) {
    return this.meuRitmo && this.meuRitmo.k === k ? this.meuRitmo : null;
  }

  mudarPerfil() {}
  escolherTime() {}
  reagir(emoji) {
    this._evento({ tipo: 'reacao', pid: 'aparelho', emoji, meu: true });
  }

  minhaVez() {
    return !!(this.bat && this.bat.et === 'vez');
  }

  mandarLinha(texto) {
    const limpo = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LINHA);
    // na vez é de quem está rimando; logo depois do gongo ainda é de quem acabou de rimar
    const dono = limpo ? this._donoDoVerso() : null;
    if (!dono) return false;
    const seq = this._proximoSeq(dono.k);
    this._meuParcial = '';
    this._novoVerso(dono.pid, seq, limpo, dono.k);
    this.motor.linhas(dono.pid, dono.k, [[seq, limpo]]);
    return true;
  }

  rascunhar(texto) {
    this._meuParcial = this.minhaVez() ? String(texto || '').trim() : '';
  }

  passarVez() {
    const vez = this.vez();
    if (this.minhaVez() && vez) this.motor.passar(vez.pid, chaveVez(this.bat));
  }

  mandarRecado() {
    return false;
  }

  souJurado() {
    return true;
  }

  meuVoto() {
    return this.bat && this.bat.vt ? this.bat.vt.juri || null : null;
  }

  votar(time) {
    const b = this.bat;
    if (!b || b.et !== 'voto') return false;
    return this.motor.voto('juri', chaveRound(b), time);
  }

  configurar(patch) {
    return this.motor.configurar(patch);
  }

  escolherBeat(id) {
    return this.motor.configurar({ beat: id });
  }

  moverJogador(pid, time) {
    return this.motor.desejoTime(pid, time);
  }

  embaralharTimes() {
    return this.motor.embaralharTimes();
  }

  iniciarBatalha() {
    return this.motor.iniciarBatalha();
  }

  pular() {
    return this.motor.pular();
  }

  encerrarBatalha() {
    return this.motor.encerrarBatalha();
  }

  criarCamp(dados) {
    return this.motor.criarCamp(dados);
  }

  proximaLuta() {
    return this.motor.proximaLuta();
  }

  encerrarCamp() {
    return this.motor.encerrarCamp();
  }
}

export { timeDe, podeRimar, podeJulgar, chaveVez, chaveRound };
