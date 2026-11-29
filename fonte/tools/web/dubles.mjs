// Dublês de navegador pros testes do site: funções que rodam DENTRO da página de teste
// (vão como texto num <script>, antes do claude-web.js). Os serviços de voz de verdade
// não existem no Chromium sem tela, então o teste "fala" e "ouve" por estes aqui.

/** Põe na página um webkitSpeechRecognition e um speechSynthesis de mentira. */
export const dubles = () => {
  // Reconhecedor de voz de mentira: o teste "fala" chamando interino()/final()/silencio().
  class FalsoReconhecedor {
    constructor() {
      FalsoReconhecedor.todos.push(this);
      this.resultados = [];
      this.ativo = false;
    }

    start() {
      if (this.ativo) throw new DOMException('já começou', 'InvalidStateError');
      this.ativo = true;
      FalsoReconhecedor.chamadas.push({ noClique: !!window.dentroDoClique, lang: this.lang, continuous: this.continuous, interimResults: this.interimResults });
      const modo = window.modoDoMic || 'ok';
      setTimeout(() => {
        if (!this.ativo) return;
        if (modo !== 'ok') return this.morrer(modo); // not-allowed, network…
        this.emitir('start');
      }, 15);
    }

    stop() {
      if (!this.ativo) return;
      setTimeout(() => {
        if (!this.ativo) return;
        // como o Chrome: fecha o palpite pendente antes de encerrar (a não ser que o teste peça o contrário)
        const ultimo = this.resultados[this.resultados.length - 1];
        if (ultimo && !ultimo.isFinal && !window.micNaoFecha) this.final(ultimo[0].transcript);
        this.ativo = false;
        this.emitir('end');
      }, 25);
    }

    abort() {
      if (!this.ativo) return;
      this.ativo = false;
      setTimeout(() => {
        this.emitir('error', { error: 'aborted' });
        this.emitir('end');
      }, 5);
    }

    emitir(tipo, extra) {
      const h = this['on' + tipo];
      if (typeof h === 'function') h.call(this, Object.assign({ type: tipo }, extra));
    }

    resultado(texto, fechado, confianca) {
      const r = Object.assign([{ transcript: texto, confidence: fechado ? (confianca ?? 0.9) : 0 }], { isFinal: fechado });
      const n = this.resultados.length;
      const i = n && !this.resultados[n - 1].isFinal ? n - 1 : n;
      this.resultados[i] = r;
      this.emitir('result', { resultIndex: i, results: this.resultados.slice() });
    }

    interino(texto) {
      this.resultado(texto, false);
    }

    final(texto, confianca) {
      this.resultado(texto, true, confianca);
    }

    /** O navegador encerra sozinho depois de um tempo sem fala. */
    silencio() {
      this.emitir('error', { error: 'no-speech' });
      this.ativo = false;
      this.emitir('end');
    }

    morrer(erro) {
      this.emitir('error', { error: erro });
      this.ativo = false;
      this.emitir('end');
    }
  }
  FalsoReconhecedor.todos = [];
  FalsoReconhecedor.chamadas = [];
  window.FalsoReconhecedor = FalsoReconhecedor;
  window.mic = () => FalsoReconhecedor.todos.filter((r) => r.ativo).pop();
  Object.defineProperty(window, 'SpeechRecognition', { value: undefined, configurable: true, writable: true });
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: FalsoReconhecedor, configurable: true, writable: true });

  // Sintetizador de mentira: "fala" cada trecho por `duracao` ms, na ordem, e cancela como o Chrome.
  class FalsaFala {
    constructor(texto) {
      this.text = texto;
      this.rate = 1;
      this.lang = '';
      this.voice = null;
    }
  }
  const falso = {
    vozes: [],
    duracao: 40,
    erro: '',
    speaking: false,
    pending: false,
    fila: [],
    atual: null,
    faladas: [],
    cancelamentos: 0,
    ouvintes: new Set(),
    getVoices() {
      return this.vozes;
    },
    addEventListener(tipo, f) {
      if (tipo === 'voiceschanged') this.ouvintes.add(f);
    },
    removeEventListener(tipo, f) {
      this.ouvintes.delete(f);
    },
    chegarVozes(lista) {
      this.vozes = lista;
      for (const f of [...this.ouvintes]) f({ type: 'voiceschanged' });
    },
    speak(u) {
      this.fila.push(u);
      this.pending = true;
      this.rodar();
    },
    rodar() {
      if (this.atual || !this.fila.length) return;
      const u = (this.atual = this.fila.shift());
      this.pending = this.fila.length > 0;
      this.speaking = true;
      this.timer = setTimeout(() => {
        if (this.erro) {
          const erro = this.erro;
          this.erro = '';
          this.atual = null;
          this.speaking = false;
          if (u.onerror) u.onerror({ error: erro });
          return this.rodar();
        }
        if (u.onstart) u.onstart({});
        this.timer = setTimeout(() => {
          this.atual = null;
          this.speaking = false;
          this.faladas.push({ texto: u.text, rate: u.rate, lang: u.lang, voz: u.voice && u.voice.name });
          if (u.onend) u.onend({});
          this.rodar();
        }, this.duracao);
      }, 8);
    },
    cancel() {
      this.cancelamentos += 1;
      clearTimeout(this.timer);
      const cortada = this.atual;
      const naFila = this.fila;
      this.atual = null;
      this.fila = [];
      this.speaking = this.pending = false;
      // o Chrome avisa as falas derrubadas com erro "interrupted"/"canceled"
      setTimeout(() => {
        if (cortada && cortada.onerror) cortada.onerror({ error: 'interrupted' });
        for (const u of naFila) if (u.onerror) u.onerror({ error: 'canceled' });
      }, 0);
    },
  };
  window.falso = falso;
  window.VOZES = [
    { name: 'Samantha', lang: 'en-US', default: true },
    { name: 'Joana', lang: 'pt-PT' },
    { name: 'Luciana', lang: 'pt-BR' },
    { name: 'Google português do Brasil', lang: 'pt-BR' },
  ];
  Object.defineProperty(window, 'speechSynthesis', { value: falso, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FalsaFala, configurable: true, writable: true });
};

/** Navegador sem reconhecimento de voz e sem voz nenhuma (Firefox, por exemplo). */
export const semNada = () => {
  for (const k of ['SpeechRecognition', 'webkitSpeechRecognition', 'speechSynthesis', 'SpeechSynthesisUtterance']) Object.defineProperty(window, k, { value: undefined, configurable: true, writable: true });
};
