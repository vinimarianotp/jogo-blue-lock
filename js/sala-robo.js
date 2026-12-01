// sala-robo.js — batalha contra o Robô MC no palco de verdade.
// É a sala de "mesmo aparelho" com dois MCs: você e o Robô. O Robô joga a vez dele sozinho (responde ao que
// você rimou, fala em voz alta e os versos entram no placar como os de qualquer MC), ninguém vota na mão:
// quem dá a nota e decide é o jurado do jogo (a IA quando tem; senão o jurado automático).
import { SalaLocal } from './sala.js?v=a847cb72';
import { chaveVez } from './motor.js?v=a847cb72';
import { usar } from './plataforma.js?v=a847cb72';
import { vezDoRobo } from './robo.js?v=a847cb72';
import { falarGravado, calarGravado, prepararFalas } from './robo-voz.js?v=a847cb72';
import { abafarBeat } from './musica.js?v=a847cb72';
import { AVATAR_DO_ROBO } from './avatar.js?v=a847cb72';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export class SalaRobo extends SalaLocal {
  constructor({ nome, avatar, seg = 25, md = 1, nivel = 'medio', beat = 'boombap', bv = false } = {}) {
    super({ jogadores: [] });
    this.contraRobo = true;
    this.nivel = nivel;
    this.motor.configurar({ fmt: 1, md, seg, beat, bv: !!bv, ia: true, dec: 'ia' });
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

  /** Quem começa sai no cara ou coroa (o segundo round é do outro). */
  iniciarBatalha() {
    // (?inicia=a ou b fixa o lado nos roteiros de teste)
    const fixo = typeof location !== 'undefined' ? /[?&]inicia=([ab])/i.exec(location.search) : null;
    return this.motor.iniciarBatalha(fixo ? { ini: fixo[1].toUpperCase() } : {});
  }

  // No bate-volta não tem pausa: durante a ida do Robô o meu microfone fica fechado (senão ele escreveria a
  // voz do Robô como se fosse verso meu) e abre no instante em que o Robô termina de falar.
  souOProximo() {
    if (this.vezDoRobo()) return !!this._roboAcabando;
    return super.souOProximo();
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
    this._roboAcabando = false;
    calarGravado();
    abafarBeat(1);
    if (this._fala && this._fala.stop) {
      try {
        this._fala.stop();
      } catch {
        /* já calado */
      }
    }
  }

  /** A vez do Robô: pensa um instante, solta verso por verso com a voz gravada e passa o microfone. */
  async _rimar(k) {
    const vivo = () => !this._fora && this._roboK === k && this.vezDoRobo() && chaveVez(this.bat) === k;
    const acabaEm = this.bat.fim;
    const bv = this.bateVolta();
    this._roboAcabando = false;
    // Um instante antes de responder: é quando o fim do seu verso (que o microfone entrega atrasado) termina de chegar.
    const [fala] = await Promise.all([usar('tts').catch(() => null), espera(bv ? 380 : 800)]);
    if (!vivo()) return;
    const meus = this._falaMinha ? this._falaMinha.versos.slice() : this._memoria;
    if (meus.length) this._memoria = meus;
    // os versos saem do repertório do Robô, que tem voz gravada (assim ele tem voz em qualquer aparelho)
    const linhas = vezDoRobo(meus, this.nivel, Math.random, { abrindo: !meus.length && this.bat.i === 0, bateVolta: bv });
    await Promise.race([prepararFalas(linhas), espera(2500)]);
    if (!vivo()) return;
    this._fala = fala;
    abafarBeat(0.4); // o beat abaixa pra voz dele aparecer
    let seq = 0;
    for (const linha of linhas) {
      // não começa um verso que não cabe no tempo que sobrou
      if (!vivo() || acabaEm - this.relogio() < 2500) break;
      seq += 1;
      this._novoVerso(this.roboPid, seq, linha);
      this.motor.linhas(this.roboPid, k, [[seq, linha]]);
      this._avisar();
      const gravado = await Promise.race([falarGravado(linha), espera(9000).then(() => false)]);
      if (!gravado && vivo()) {
        // sem gravação pra essa linha: voz do aparelho; se nem ela responder, segue pelo tempo de leitura
        const falando = fala ? Promise.race([fala.speak(linha, { rate: 1.15 }).catch(() => {}), espera(Math.max(3200, linha.length * 85))]) : null;
        await Promise.all([falando, espera(Math.max(1500, linha.length * 48))]);
      }
      await espera(bv ? 60 : 160);
    }
    if (!vivo()) return;
    abafarBeat(1);
    this._roboAcabando = true; // acabou de falar: seu microfone já pode abrir
    this._avisar();
    await espera(bv ? 450 : 700);
    if (vivo()) this.motor.pular(); // não precisa esperar o relógio
  }
}
