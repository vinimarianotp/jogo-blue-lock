// sala-robo.js — batalha contra o Robô MC no palco de verdade.
// É a sala de "mesmo aparelho" com dois MCs: você e o Robô. O Robô joga a vez dele sozinho (responde ao que
// você rimou, fala em voz alta e os versos entram no placar como os de qualquer MC), ninguém vota na mão:
// quem dá a nota e decide é o jurado do jogo (a IA quando tem; senão o jurado automático).
import { SalaLocal } from './sala.js?v=f0873e63';
import { chaveVez } from './motor.js?v=f0873e63';
import { usar } from './plataforma.js?v=f0873e63';
import { vezDoRobo, pedidoDoRobo } from './robo.js?v=f0873e63';
import { AVATAR_DO_ROBO } from './avatar.js?v=f0873e63';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export class SalaRobo extends SalaLocal {
  constructor({ nome, avatar, seg = 25, md = 1, nivel = 'medio', beat = 'boombap' } = {}) {
    super({ jogadores: [] });
    this.contraRobo = true;
    this.nivel = nivel;
    this.motor.configurar({ fmt: 1, md, seg, beat, bv: false, ia: true, dec: 'ia' });
    this.euPid = this.adicionarJogador({ nome: nome || 'Você', avatar }).pid; // time A
    this.roboPid = this.adicionarJogador({ nome: 'Robô MC', avatar: AVATAR_DO_ROBO }).pid; // time B
    this._memoria = []; // o último que você rimou (o Robô responde a isso)
    // quem chama iniciarBatalha() é a tela, depois de ligar os sons do palco
  }

  // Só os dois MCs: sem mesa de jurados pra votar na mão.
  _sincronizar() {
    this.motor.definirParticipantes(this.jogadores.map((j) => ({ pid: j.pid, nome: j.nome, papel: j.papel, on: true })));
    this._avisar();
  }

  jurados() {
    return [];
  }

  souJurado() {
    return false;
  }

  votar() {
    return false;
  }

  /** Você começa o primeiro round (o segundo é dele). */
  iniciarBatalha() {
    return this.motor.iniciarBatalha({ ini: 'A' });
  }

  /** Outra batalha, do zero, com as mesmas regras. */
  revanche() {
    this._calarRobo();
    this.motor.encerrarBatalha();
    return this.iniciarBatalha();
  }

  sair() {
    this._fora = true;
    this._calarRobo();
    super.sair();
  }

  // o microfone deste aparelho é só seu: na vez do Robô ele fica fechado
  _ehMeu(pid) {
    return !!pid && pid !== this.roboPid;
  }

  minhaVez() {
    const vez = this.vez();
    return !!(this.bat && this.bat.et === 'vez' && vez && vez.pid !== this.roboPid);
  }

  vezDoRobo() {
    const vez = this.vez();
    return !!(this.bat && this.bat.et === 'vez' && vez && vez.pid === this.roboPid);
  }

  /** Terminei antes do tempo: passa pro Robô sem perder ponto (é treino). */
  terminarVez() {
    if (this.minhaVez()) this.motor.pular();
  }

  /** Não quero ouvir o resto: corta a vez do Robô. */
  pularRobo() {
    if (!this.vezDoRobo()) return;
    this._calarRobo();
    this.motor.pular();
  }

  _notarEtapa() {
    super._notarEtapa();
    if (!this.roboPid) return; // ainda montando a sala
    // guarda o que você rimou por último (o registro da vez continua recebendo o fim do verso que chega atrasado)
    const minha = [...(this._falas || [])].reverse().find((f) => f.pid === this.euPid);
    if (minha) this._falaMinha = minha;
    if (this.vezDoRobo()) {
      const k = chaveVez(this.bat);
      if (this._roboK !== k) {
        this._roboK = k;
        this._rimar(k);
      }
    } else if (this._roboK) this._calarRobo();
  }

  _calarRobo() {
    this._roboK = '';
    if (this._fala && this._fala.stop) {
      try {
        this._fala.stop();
      } catch {
        /* já calado */
      }
    }
  }

  async _versos(meus) {
    const ia = this.iaFora ? null : await usar('sample').catch(() => null);
    if (ia) {
      try {
        const r = await Promise.race([ia(pedidoDoRobo(meus.join('\n').slice(0, 800), { nivel: this.nivel })), espera(9000).then(() => null)]);
        const linhas = String((r && r.text) || '')
          .split(/\n\s*JURADO:/i)[0]
          .split('\n')
          .map((x) => x.replace(/^[-•\d.)\s]+/, '').trim())
          .filter(Boolean);
        if (linhas.length >= 2) return linhas.slice(0, 8).map((l) => l.slice(0, 100));
      } catch (e) {
        const c = e && e.code;
        if (c === 'not_granted' || c === 'sampling_disabled' || c === 'not_declared') this.iaFora = true;
      }
    }
    return vezDoRobo(meus, this.nivel); // sem IA (ou ela falhou): o repertório do próprio jogo
  }

  /** A vez do Robô: pensa um instante, solta verso por verso em voz alta e passa o microfone. */
  async _rimar(k) {
    const vivo = () => !this._fora && this._roboK === k && this.vezDoRobo() && chaveVez(this.bat) === k;
    const acabaEm = this.bat.fim;
    const meus = this._falaMinha ? this._falaMinha.versos.slice() : this._memoria;
    if (meus.length) this._memoria = meus;
    const [linhas, fala] = await Promise.all([this._versos(meus), usar('tts').catch(() => null), espera(900)]);
    if (!vivo()) return;
    this._fala = fala;
    let seq = 0;
    for (const linha of linhas) {
      // não começa um verso que não cabe no tempo que sobrou
      if (!vivo() || acabaEm - this.relogio() < 2500) break;
      seq += 1;
      this._novoVerso(this.roboPid, seq, linha);
      this.motor.linhas(this.roboPid, k, [[seq, linha]]);
      this._avisar();
      // se a voz do aparelho não responder, o verso não fica preso: segue pelo tempo de leitura
      const falando = fala ? Promise.race([fala.speak(linha, { rate: 1.15 }).catch(() => {}), espera(Math.max(3200, linha.length * 85))]) : null;
      await Promise.all([falando, espera(Math.max(1500, linha.length * 48))]);
      await espera(200);
    }
    await espera(700);
    if (vivo()) this.motor.pular(); // acabou o que tinha pra dizer: não precisa esperar o relógio
  }
}
