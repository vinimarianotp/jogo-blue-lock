// claude-web.js — o "Claude" da versão de SITE (GitHub Pages).
//
// Dentro do Claude o jogo fala com a plataforma só por `await window.claude.use(nome)`
// (ver site/js/plataforma.js). No site aberto essa plataforma não existe; este arquivo
// — script CLÁSSICO, carregado antes do jogo — monta um `window.claude` com as mesmas
// quatro capacidades em cima do que todo navegador tem:
//
//   room      → corretores MQTT públicos por WebSocket (cliente MQTT 3.1.1 próprio, aqui dentro)
//   dictation → Web Speech API (SpeechRecognition)
//   tts       → speechSynthesis
//   sample    → API do Google Gemini, com a chave que a pessoa guardou NESTE navegador
//
// Tudo aqui pode faltar: `use()` devolve null e as chamadas rejeitam com { code }; nada estoura.
//
// Ajustes opcionais, lidos na hora do uso:
//   window.BDR_CONFIG = { brokers: ['wss://…/mqtt', …], ice: [...] }
// (`ice` é de quem monta o áudio por WebRTC; aqui só `brokers` importa.)
//
// ---------------------------------------------------------------- protocolo da sala
// Tópicos MQTT (QoS 0, sem retain), corpo sempre JSON em UTF-8:
//
//   bdr1/<sala>/p/<peer>     presença de UM participante
//       {"s":7,"p":{…}}            o objeto inteiro; `s` é a sequência (só cresce na vida da aba).
//                                  Sai a cada mudança (no máximo ~15/s) e quando alguém pede.
//       {"s":7,"p":{…},"h":1}      idem + "cheguei": quem ouve se reapresenta em até ~120 ms
//       {"s":7}                    sinal de vida, a cada 2,5 s, sem repetir o objeto
//       {"s":8,"x":1}  (ou vazio)  tchau: some na hora (leave() e pagehide)
//   bdr1/<sala>/q/<peer>     (vazio) "não tenho a presença atual do <peer>": ele republica inteira.
//                            Quem ouve um sinal de vida de um peer desconhecido, ou com `s`
//                            maior que o que tem, pede assim (no máximo 1 pedido por segundo).
//   bdr1/<sala>/e/<tópico>   evento de emit():  {"f":"<peer>","n":12,"d":<dados>}
//
// <sala> é o nome do join(); o saguão é "_" (que não é nome válido de sala). <peer> são 16
// letras/números sorteados por aba. Cada aba assina `bdr1/<sala>/#` em TODOS os corretores,
// publica em todos os que estiverem conectados e joga fora o repetido: presença pelo `s`
// (só vale se for maior que o último visto daquele peer), evento pelo par (f, n). Assim um
// corretor fora do ar não derruba a sala.
// 8 s sem sinal nenhum de um peer e ele é dado como fora. Nada fica guardado no corretor.
// Aviso: corretor público não tem senha — qualquer um pode ler e publicar nesses tópicos.
(() => {
  'use strict';
  const W = window;
  // Dentro do Claude de verdade a plataforma já chegou antes: não mexe.
  if (W.claude && typeof W.claude.use === 'function' && !W.claude.web) return;

  // ------------------------------------------------------------------ miudezas
  const congelar = Object.freeze;
  const VAZIO = congelar([]);
  const agora = () => Date.now();
  const enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
  const dec = typeof TextDecoder === 'function' ? new TextDecoder() : null;
  const bytesDe = (texto) => (enc ? enc.encode(texto).length : texto.length * 3);
  /** Erro da sala: Error com `.code`, como a plataforma (e o simulador) fazem. */
  const recusa = (code, message) => {
    const e = new Error(message || code);
    e.code = code;
    return Promise.reject(e);
  };
  /** Erro de ditado, voz e IA: objeto simples { code, message, ... }. */
  const falha = (code, message, extra) => Object.assign({ code, message: message || code }, extra);
  /** Chama código de fora sem deixar um erro dele quebrar o que roda aqui dentro. */
  const chamar = (cb, valor) => {
    try {
      cb(valor);
    } catch (e) {
      setTimeout(() => {
        throw e;
      }, 0);
    }
  };
  const soltar = (ouvintes, valor) => {
    for (const o of [...ouvintes]) if (ouvintes.has(o)) chamar(o.cb, valor);
  };
  const ouvir = (ouvintes, cb) => {
    if (typeof cb !== 'function') return () => {};
    const o = { cb };
    ouvintes.add(o);
    return () => {
      ouvintes.delete(o);
    };
  };
  function idAleatorio(n) {
    const letras = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = new Uint8Array(n);
    try {
      crypto.getRandomValues(bytes);
    } catch {
      for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let s = '';
    for (let i = 0; i < n; i++) s += letras[bytes[i] % letras.length];
    return s;
  }

  // =================================================================== MQTT 3.1.1
  // Só o que a sala usa: CONNECT (sessão limpa + keepalive), SUBSCRIBE/UNSUBSCRIBE,
  // PUBLISH QoS 0, PINGREQ/PINGRESP e DISCONNECT, em quadros binários do WebSocket.
  const mqtt = (() => {
    const utf8 = (s) => enc.encode(String(s));
    /** "Remaining length": 7 bits por byte, o bit alto diz que tem mais. */
    function varint(n) {
      const b = [];
      do {
        let d = n % 128;
        n = Math.floor(n / 128);
        if (n > 0) d |= 128;
        b.push(d);
      } while (n > 0);
      return b;
    }
    function pacote(cabeca, partes) {
      let tam = 0;
      for (const p of partes) tam += p.length;
      const vi = varint(tam);
      const saida = new Uint8Array(1 + vi.length + tam);
      saida[0] = cabeca;
      saida.set(vi, 1);
      let o = 1 + vi.length;
      for (const p of partes) {
        saida.set(p, o);
        o += p.length;
      }
      return saida;
    }
    const u16 = (n) => new Uint8Array([(n >> 8) & 255, n & 255]);
    const txt = (s) => {
      const b = utf8(s);
      const saida = new Uint8Array(2 + b.length);
      saida[0] = b.length >> 8;
      saida[1] = b.length & 255;
      saida.set(b, 2);
      return saida;
    };

    /** Junta os pedaços que chegam e devolve pacotes inteiros: um pacote pode vir partido
     *  em dois quadros, e um quadro pode trazer vários pacotes. */
    class Decodificador {
      constructor(maximo = 1 << 20) {
        this.resto = null;
        this.maximo = maximo;
      }

      /** Lança se o fluxo estiver corrompido (aí a conexão é refeita). */
      empurrar(pedaco) {
        let buf = pedaco instanceof Uint8Array ? pedaco : new Uint8Array(pedaco);
        if (this.resto) {
          const junto = new Uint8Array(this.resto.length + buf.length);
          junto.set(this.resto);
          junto.set(buf, this.resto.length);
          buf = junto;
          this.resto = null;
        }
        const pacotes = [];
        let i = 0;
        while (buf.length - i >= 2) {
          let tam = 0;
          let mult = 1;
          let k = i + 1;
          let fechou = false;
          while (k < buf.length && k <= i + 4) {
            const b = buf[k++];
            tam += (b & 127) * mult;
            mult *= 128;
            if (!(b & 128)) {
              fechou = true;
              break;
            }
          }
          if (!fechou) {
            if (k > i + 4) throw new Error('mqtt: tamanho inválido');
            break; // o tamanho ainda não chegou inteiro
          }
          if (tam > this.maximo) throw new Error('mqtt: pacote grande demais');
          if (buf.length - k < tam) break; // o corpo ainda não chegou inteiro
          pacotes.push({ tipo: buf[i] >> 4, flags: buf[i] & 15, corpo: buf.subarray(k, k + tam) });
          i = k + tam;
        }
        if (i < buf.length) this.resto = buf.slice(i);
        return pacotes;
      }
    }

    /** Abre o corpo dos pacotes que interessam: PUBLISH (3), CONNACK (2) e SUBACK (9). */
    function ler(p) {
      const c = p.corpo;
      if (p.tipo === 3) {
        const qos = (p.flags >> 1) & 3;
        let o = 2 + ((c[0] << 8) | c[1]);
        if (c.length < 2 || o + (qos ? 2 : 0) > c.length) throw new Error('mqtt: publish truncado');
        const topico = dec.decode(c.subarray(2, o));
        let id = 0;
        if (qos) {
          id = (c[o] << 8) | c[o + 1];
          o += 2;
        }
        return { topico, payload: c.subarray(o), qos, id };
      }
      if (p.tipo === 2) return { codigo: c.length >= 2 ? c[1] : 255 };
      if (p.tipo === 9) return { id: (c[0] << 8) | c[1], codigos: Array.from(c.subarray(2)) };
      return {};
    }

    return {
      varint,
      Decodificador,
      ler,
      connect: ({ clientId, keepalive }) => pacote(0x10, [txt('MQTT'), new Uint8Array([4, 2]), u16(keepalive), txt(clientId)]),
      subscribe: (id, filtros) => pacote(0x82, [u16(id), ...filtros.flatMap((f) => [txt(f), new Uint8Array([0])])]),
      unsubscribe: (id, filtros) => pacote(0xa2, [u16(id), ...filtros.map(txt)]),
      publish: (topico, payload) => pacote(0x30, [txt(topico), typeof payload === 'string' ? utf8(payload) : payload]),
      puback: (id) => pacote(0x40, [u16(id)]),
      pingreq: () => new Uint8Array([0xc0, 0]),
      disconnect: () => new Uint8Array([0xe0, 0]),
    };
  })();

  // ========================================================================= sala
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
  const PREFIXO = 'bdr1/';
  const SAGUAO = '_';
  const SALA_OK = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
  const TOPICO_OK = /^[a-z][a-z0-9_.-]{0,47}$/;
  const PEER_OK = /^[a-z0-9]{8,24}$/;
  const MAX_PRESENCA = 4096; // bytes do JSON da presença inteira
  const MAX_EVENTO = 16384; // bytes do JSON de um emit (folga pra SDP de WebRTC)
  const MAX_PARES = 256;
  const MAX_SALAS = 16;
  const INTERVALO_MS = 66; // presença sai no máximo ~15 vezes por segundo
  const BATIDA_MS = 2500; // de quanto em quanto sai o sinal de vida
  const ENTRE_PEDIDOS_MS = 1000; // não peço a presença do mesmo peer mais que isso
  const EXPIRA_MS = 8000; // sem sinal por esse tempo: saiu
  const CARENCIA_MS = 3500; // ao reconectar, quem estava aqui tem esse tempo pra reaparecer
  const TUMULO_MS = 10000; // por quanto tempo lembro de quem deu tchau (pra ignorar eco atrasado)
  const QUADRO_MS = 16; // onPeers junta as mudanças de um quadro
  const TIQUE_MS = 500;
  const SALTO_MS = 5000; // relógio pulou isso sem nada rodar: o aparelho dormiu
  const ESPERA_JOIN_MS = 5000; // join() não fica preso se nenhum corretor responder
  const OCIOSA_MS = 30000; // sem sala nenhuma por esse tempo: desliga as conexões
  const KEEPALIVE_S = 60;

  const EU = idAleatorio(16); // esta aba, até recarregar
  let SEQ = 0; // sequência de presença/evento: uma só pra aba inteira, só cresce

  /** Uma conexão MQTT com um corretor; cai, espera e volta sozinha. */
  class Conexao {
    constructor(rede, url) {
      this.rede = rede;
      this.url = url;
      this.ws = null;
      this.estado = 'fechada'; // fechada | abrindo | cumprimentando | pronta
      this.inscritas = new Map(); // sala -> 'pedindo' | 'ok' | 'negada'
      this.pendentes = new Map(); // id do SUBSCRIBE -> salas pedidas
      this.id = 0;
      this.tentativas = 0;
      this.timer = null;
      this.avisou = false;
      this.morta = false; // endereço que o navegador recusa: não adianta insistir
      this.suspeita = false; // o aparelho dormiu: só volta a valer depois de responder um ping
      this.sonda = 0;
      this.desde = 0;
      this.prontaEm = 0;
      this.rx = 0;
      this.tx = 0;
    }

    abrir() {
      if (this.ws || this.morta) return;
      clearTimeout(this.timer);
      this.timer = null;
      let ws;
      try {
        ws = new W.WebSocket(this.url, 'mqtt');
      } catch (e) {
        this.morta = true;
        this.reclamar((e && e.name) || 'endereço recusado');
        return;
      }
      ws.binaryType = 'arraybuffer';
      this.ws = ws;
      this.estado = 'abrindo';
      this.desde = agora();
      const decod = new mqtt.Decodificador();
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.estado = 'cumprimentando';
        this.mandar(mqtt.connect({ clientId: this.rede.cliente, keepalive: KEEPALIVE_S }));
      };
      ws.onmessage = (ev) => {
        if (this.ws !== ws || typeof ev.data === 'string') return;
        this.rx = agora();
        try {
          for (const p of decod.empurrar(new Uint8Array(ev.data))) this.receber(p);
        } catch {
          if (this.ws === ws) this.cair('resposta inválida');
          return;
        }
        this.rede.pulso();
      };
      ws.onerror = () => {}; // o onclose vem logo atrás
      ws.onclose = () => {
        if (this.ws === ws) this.cair('conexão fechada');
      };
    }

    mandar(bytes) {
      const ws = this.ws;
      if (!ws || ws.readyState !== 1) return false;
      try {
        ws.send(bytes);
        this.tx = agora();
        return true;
      } catch {
        return false;
      }
    }

    receber(p) {
      if (p.tipo === 2) {
        if (mqtt.ler(p).codigo !== 0) return this.cair('conexão recusada');
        this.estado = 'pronta';
        this.prontaEm = agora();
        this.avisou = false;
        this.inscritas.clear();
        this.pendentes.clear();
        this.inscrever([...this.rede.salas.keys()]);
        this.rede.mudou();
      } else if (p.tipo === 9) {
        const r = mqtt.ler(p);
        const nomes = this.pendentes.get(r.id) || [];
        this.pendentes.delete(r.id);
        nomes.forEach((nome, i) => {
          if (this.inscritas.get(nome) !== 'pedindo') return;
          if (r.codigos[i] === 0x80) {
            this.inscritas.set(nome, 'negada');
            this.reclamar('assinatura negada');
          } else {
            this.inscritas.set(nome, 'ok');
            this.rede.inscrita(this, nome);
          }
        });
        this.rede.mudou();
      } else if (p.tipo === 3) {
        const m = mqtt.ler(p);
        if (m.qos === 1) this.mandar(mqtt.puback(m.id));
        this.rede.mensagem(m.topico, m.payload);
      } else if (p.tipo === 13) {
        this.sonda = 0;
        if (this.suspeita) {
          // respondeu depois do cochilo: a conexão está viva, me reapresento por ela
          this.suspeita = false;
          for (const [nome, e] of this.inscritas) if (e === 'ok') this.rede.inscrita(this, nome);
          this.rede.mudou();
        }
      }
    }

    inscrever(nomes) {
      if (this.estado !== 'pronta' || !nomes.length) return;
      this.id = (this.id % 65535) + 1;
      for (const n of nomes) this.inscritas.set(n, 'pedindo');
      this.pendentes.set(this.id, nomes);
      this.mandar(mqtt.subscribe(this.id, nomes.map((n) => PREFIXO + n + '/#')));
    }

    desinscrever(nome) {
      if (!this.inscritas.delete(nome) || this.estado !== 'pronta') return;
      this.id = (this.id % 65535) + 1;
      this.mandar(mqtt.unsubscribe(this.id, [PREFIXO + nome + '/#']));
    }

    /** Esta conexão está levando e trazendo as mensagens desta sala? */
    serve(nome) {
      return this.estado === 'pronta' && !this.suspeita && this.inscritas.get(nome) === 'ok';
    }

    /** Pergunta se o corretor ainda está aí; sem resposta em 6 s a conexão é refeita. */
    sondar() {
      this.sonda = agora();
      this.mandar(mqtt.pingreq());
    }

    tique(t) {
      if (this.estado === 'fechada') return;
      if (this.estado !== 'pronta') {
        if (t - this.desde > 8000) this.cair('sem resposta');
        return;
      }
      if (this.sonda && t - this.sonda > 6000) return this.cair('parou de responder');
      if (!this.sonda && t - this.rx > 10000) this.sondar();
      else if (t - this.tx > 20000) this.mandar(mqtt.pingreq());
    }

    largar() {
      const ws = this.ws;
      this.ws = null;
      if (ws) {
        ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
        try {
          ws.close();
        } catch {
          /* já fechado */
        }
      }
      this.estado = 'fechada';
      this.inscritas.clear();
      this.pendentes.clear();
      this.suspeita = false;
      this.sonda = 0;
    }

    cair(motivo) {
      const estava = this.estado === 'pronta';
      const durou = agora() - this.prontaEm;
      this.largar();
      if (!estava) this.reclamar(motivo);
      else if (durou > 10000) this.tentativas = 0;
      this.rede.mudou();
      if (this.rede.ativa && !this.morta) {
        const espera = Math.min(30000, 1000 * 2 ** Math.min(this.tentativas, 5)) * (0.75 + Math.random() * 0.5);
        this.tentativas += 1;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => {
          this.timer = null;
          this.abrir();
        }, espera);
      }
    }

    /** A rede (ou a aba) voltou: tenta agora em vez de esperar o próximo intervalo. */
    jaVai() {
      if (this.estado !== 'fechada' || this.morta || !this.rede.ativa) return;
      this.tentativas = 0;
      this.abrir();
    }

    /** Despedida educada, sem religar (ninguém mais está em sala). */
    fechar() {
      clearTimeout(this.timer);
      this.timer = null;
      if (this.estado === 'pronta') this.mandar(mqtt.disconnect());
      this.largar();
    }

    /** Um aviso por queda de cada corretor, e só. */
    reclamar(motivo) {
      if (this.avisou) return;
      this.avisou = true;
      console.warn(`[sala] corretor ${this.url} fora do ar (${motivo}); a sala segue pelos outros`);
    }
  }

  /** Todas as conexões + as salas em que esta aba está. */
  class Rede {
    constructor(urls) {
      this.cliente = 'bdr' + idAleatorio(18);
      this.conexoes = urls.map((u) => new Conexao(this, u));
      this.salas = new Map();
      this.ativa = false;
      this.relogio = null;
      this.ultimoTique = 0;
      this.ociosaDesde = 0;
      this.escutando = false;
    }

    ligar() {
      if (this.ativa) return;
      this.ativa = true;
      this.ultimoTique = agora();
      this.relogio = setInterval(() => this.tique(), TIQUE_MS);
      for (const c of this.conexoes) {
        c.tentativas = 0;
        c.abrir();
      }
      if (this.escutando) return;
      this.escutando = true;
      const ja = () => {
        if (!this.ativa) return;
        for (const c of this.conexoes) c.jaVai();
        this.tique();
      };
      try {
        W.addEventListener('online', ja);
        // saindo da página: avisa na hora, em vez de deixar os outros esperando o sinal sumir
        W.addEventListener('pagehide', () => {
          for (const s of this.salas.values()) s.tchau();
        });
        // voltou do cache de "voltar": o tchau já foi, então me apresento de novo
        W.addEventListener('pageshow', (e) => {
          if (!e || !e.persisted || !this.ativa) return;
          for (const s of this.salas.values()) s.renovar();
          this.acordar();
          ja();
        });
        W.document.addEventListener('visibilitychange', () => {
          if (!W.document.hidden) ja();
        });
      } catch {
        /* fora de uma página de verdade (teste): sem esses avisos */
      }
    }

    desligar() {
      this.ativa = false;
      clearInterval(this.relogio);
      this.relogio = null;
      for (const c of this.conexoes) c.fechar();
      this.mudou();
    }

    entrar(sala) {
      this.salas.set(sala.nome, sala);
      this.ligar();
      for (const c of this.conexoes) c.inscrever([sala.nome]);
    }

    sair(sala) {
      if (this.salas.get(sala.nome) !== sala) return;
      this.salas.delete(sala.nome);
      for (const c of this.conexoes) c.desinscrever(sala.nome);
      if (!this.salas.size) this.ociosaDesde = agora();
    }

    /** Manda pra todo corretor conectado; devolve quantos receberam. */
    publicar(bytes) {
      let n = 0;
      for (const c of this.conexoes) if (c.estado === 'pronta' && c.mandar(bytes)) n += 1;
      return n;
    }

    mensagem(topico, payload) {
      if (!topico.startsWith(PREFIXO)) return;
      const partes = topico.slice(PREFIXO.length).split('/');
      const sala = partes.length === 3 && this.salas.get(partes[0]);
      if (sala) sala.receber(partes[1], partes[2], payload);
    }

    inscrita(conexao, nome) {
      const sala = this.salas.get(nome);
      if (sala) sala.ola(conexao);
    }

    mudou() {
      for (const s of [...this.salas.values()]) s.reavaliar();
    }

    /** O aparelho dormiu: ninguém garante que as conexões abertas ainda existem. */
    acordar() {
      for (const c of this.conexoes) {
        if (c.estado !== 'pronta') continue;
        c.suspeita = true;
        c.sondar();
      }
      this.mudou();
    }

    tique() {
      const t = agora();
      const salto = t - this.ultimoTique > SALTO_MS;
      this.ultimoTique = t;
      if (!this.ativa) return;
      if (salto) this.acordar();
      for (const c of this.conexoes) c.tique(t);
      for (const s of [...this.salas.values()]) s.tique(t);
      if (!this.salas.size && t - this.ociosaDesde > OCIOSA_MS) this.desligar();
    }

    /** Aba em segundo plano tem o relógio freado; mensagem chegando também faz o tique andar. */
    pulso() {
      if (this.ativa && agora() - this.ultimoTique > 2 * TIQUE_MS) this.tique();
    }
  }

  /** Uma sala (ou o saguão): minha presença, a dos outros e os eventos. */
  class Sala {
    constructor(rede, nome) {
      this.rede = rede;
      this.nome = nome;
      this.vivo = true;
      this.ativa = false; // já pedi pra rede me inscrever
      this.ligada = false; // tem pelo menos um corretor levando esta sala
      this.aoLigar = null;
      this.aoSair = null;
      this.topicoP = PREFIXO + nome + '/p/' + EU;
      this.texto = '{}'; // minha presença, já em JSON
      this.minha = {};
      this.seq = ++SEQ;
      this.pacote = null; // PUBLISH da presença inteira, pronto pra repetir
      this.batida = null; // PUBLISH do sinal de vida
      this.pedidos = new Map(); // peer -> quando pedi a presença dele pela última vez
      this.pares = new Map(); // peer -> { obj (Peer congelado), s, visto }
      this.pares.set(EU, { obj: this.fazer(EU, congelar({}), agora()), s: 0, visto: Infinity });
      this.tumulos = new Map(); // peer -> { s, ate }
      this.foto = null;
      this.pendente = null;
      this.ouvintes = new Set();
      this.conexao = new Set();
      this.topicos = new Map();
      this.vistos = new Map(); // peer -> Set de `n` de eventos já entregues
      this.ultimoEnvio = 0;
      this.envioEm = 0;
      this.timerEnvio = null;
      this.api = congelar({
        name: nome === SAGUAO ? '' : nome,
        emit: (topico, dados) => this.emit(topico, dados),
        on: (topico, cb, erro) => this.on(topico, cb, erro),
        presence: (patch) => this.presence(patch),
        peers: () => this.peers(),
        onPeers: (cb) => this.onPeers(cb),
        connected: () => this.ligada,
        onConnection: (cb) => this.onConnection(cb),
        leave: () => this.leave(),
      });
    }

    fazer(peer, presence, updatedAt) {
      const eu = peer === EU;
      return congelar({ peer, by: null, isMe: eu, sameTab: eu, kind: 'viewer', guest: false, presence, updatedAt });
    }

    /** O saguão só abre conexão quando alguém usa de verdade. */
    ativar() {
      if (this.ativa || !this.vivo) return;
      this.ativa = true;
      this.rede.entrar(this);
    }

    // ------------------------------------------------------------ quem está aqui

    peers() {
      if (!this.foto) this.foto = congelar([...this.pares.values()].map((p) => p.obj));
      return this.foto;
    }

    /** Anota a mudança; a entrega sai junta, uma vez por quadro, já com o saldo. */
    marcar(tipo, peer, antigo) {
      this.foto = null;
      if (!this.pendente) {
        this.pendente = { joined: new Set(), updated: new Set(), left: new Map() };
        setTimeout(() => this.entregar(), QUADRO_MS);
      }
      const p = this.pendente;
      if (tipo === 'left') {
        p.updated.delete(peer);
        if (!p.joined.delete(peer)) p.left.set(peer, antigo); // entrou e saiu no mesmo quadro: nem um nem outro
      } else if (tipo === 'joined') {
        if (p.left.delete(peer)) p.updated.add(peer);
        else p.joined.add(peer);
      } else if (!p.joined.has(peer)) p.updated.add(peer);
    }

    entregar() {
      const p = this.pendente;
      this.pendente = null;
      if (!this.vivo || !p) return;
      const foto = this.peers();
      const pega = (set) => congelar(foto.filter((x) => set.has(x.peer)));
      const mud = congelar({ peers: foto, joined: pega(p.joined), updated: pega(p.updated), left: congelar([...p.left.values()]) });
      if (!mud.joined.length && !mud.updated.length && !mud.left.length) return;
      for (const o of [...this.ouvintes]) if (o.pronto && this.ouvintes.has(o)) chamar(o.cb, mud);
    }

    onPeers(cb) {
      if (typeof cb !== 'function' || !this.vivo) return () => {};
      this.ativar();
      const o = { cb, pronto: false };
      this.ouvintes.add(o);
      // a primeira entrega mostra a sala inteira como "joined", eu incluído
      queueMicrotask(() => {
        if (!this.vivo || !this.ouvintes.has(o)) return;
        this.entregar(); // fecha o que estava pendente pros ouvintes antigos
        o.pronto = true;
        const foto = this.peers();
        chamar(cb, congelar({ peers: foto, joined: foto, updated: VAZIO, left: VAZIO }));
      });
      return () => {
        this.ouvintes.delete(o);
      };
    }

    onConnection(cb) {
      if (typeof cb !== 'function' || !this.vivo) return () => {};
      this.ativar();
      const o = { cb, pronto: false };
      this.conexao.add(o);
      queueMicrotask(() => {
        if (!this.conexao.has(o)) return;
        o.pronto = true;
        chamar(cb, this.ligada);
      });
      return () => {
        this.conexao.delete(o);
      };
    }

    reavaliar() {
      const ligada = this.vivo && this.rede.conexoes.some((c) => c.serve(this.nome));
      if (ligada === this.ligada) return;
      this.ligada = ligada;
      if (ligada) {
        // voltei: quem estava aqui ganha uma carência pra responder ao meu "cheguei"
        const piso = agora() - (EXPIRA_MS - CARENCIA_MS);
        for (const [peer, p] of this.pares) if (peer !== EU && p.visto < piso) p.visto = piso;
        if (this.aoLigar) this.aoLigar();
      }
      for (const o of [...this.conexao]) if (o.pronto && this.conexao.has(o)) chamar(o.cb, ligada);
    }

    // ------------------------------------------------------------ minha presença

    presence(patch) {
      try {
        if (!this.vivo) return recusa('invalid_argument', 'esta sala já foi deixada');
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return recusa('invalid_argument', 'presence espera um objeto');
        const nova = { ...this.minha };
        for (const k of Object.keys(patch)) {
          if (patch[k] === null) delete nova[k];
          else nova[k] = patch[k];
        }
        const texto = JSON.stringify(nova);
        if (bytesDe(texto) > MAX_PRESENCA) return recusa('invalid_argument', `presence acima de ${MAX_PRESENCA} bytes de JSON`);
        this.ativar();
        if (texto === this.texto) return Promise.resolve(); // nada mudou: não gasta rede
        this.minha = JSON.parse(texto); // cópia limpa: mexer no objeto de quem chamou não muda nada aqui
        this.texto = texto;
        this.renovar();
        this.pares.get(EU).obj = this.fazer(EU, congelar(JSON.parse(texto)), agora());
        this.marcar('updated', EU);
        this.agendarEnvio(0);
        return Promise.resolve();
      } catch {
        return recusa('invalid_argument', 'presence precisa ser JSON puro');
      }
    }

    /** No máximo um envio a cada INTERVALO_MS; várias mudanças seguidas viram um envio só. */
    agendarEnvio(atraso) {
      if (!this.vivo || !this.ativa) return;
      const quando = Math.max(agora() + atraso, this.ultimoEnvio + INTERVALO_MS);
      if (this.envioEm && quando >= this.envioEm) return; // já tem um marcado pra antes
      clearTimeout(this.timerEnvio);
      this.envioEm = quando;
      const disparar = () => {
        if (this.envioEm !== quando) return;
        this.envioEm = 0;
        this.enviar(true);
      };
      const espera = quando - agora();
      if (espera <= 0) queueMicrotask(disparar);
      else this.timerEnvio = setTimeout(disparar, espera);
    }

    corpo(ola) {
      return `{"s":${this.seq},"p":${this.texto}${ola ? ',"h":1' : ''}}`;
    }

    /** A presença inteira (mudou, ou alguém pediu) ou só o sinal de vida. */
    enviar(inteira) {
      if (!this.vivo) return;
      this.ultimoEnvio = agora();
      if (inteira) this.rede.publicar(this.pacote || (this.pacote = mqtt.publish(this.topicoP, this.corpo(false))));
      else this.rede.publicar(this.batida || (this.batida = mqtt.publish(this.topicoP, `{"s":${this.seq}}`)));
    }

    /** Ouvi um peer cuja presença atual eu não tenho (perdi a mudança, ou nem o conheço): peço. */
    pedir(peer, t) {
      const ultimo = this.pedidos.get(peer);
      if (ultimo ? t - ultimo < ENTRE_PEDIDOS_MS : this.pedidos.size >= MAX_PARES) return;
      this.pedidos.set(peer, t);
      this.rede.publicar(mqtt.publish(PREFIXO + this.nome + '/q/' + peer, ''));
    }

    /** Acabei de ser inscrito neste corretor: "cheguei", e quem estiver aqui se reapresenta. */
    ola(conexao) {
      if (this.vivo) conexao.mandar(mqtt.publish(this.topicoP, this.corpo(true)));
    }

    tchau() {
      if (!this.vivo || !this.ativa) return;
      this.renovar();
      this.rede.publicar(mqtt.publish(this.topicoP, `{"s":${this.seq},"x":1}`));
    }

    renovar() {
      this.seq = ++SEQ;
      this.pacote = this.batida = null;
    }

    tique(t) {
      if (this.ligada) {
        for (const [peer, p] of this.pares) {
          if (peer === EU || t - p.visto <= EXPIRA_MS) continue;
          this.pares.delete(peer);
          this.marcar('left', peer, p.obj);
        }
      }
      for (const [peer, tum] of this.tumulos) if (t > tum.ate) this.tumulos.delete(peer);
      for (const [peer, quando] of this.pedidos) if (t - quando > TUMULO_MS) this.pedidos.delete(peer);
      if (t - this.ultimoEnvio >= BATIDA_MS) this.enviar(false);
    }

    // ---------------------------------------------------------- o que vem da rede

    receber(tipo, resto, bytes) {
      if (!this.vivo) return;
      if (tipo === 'p') this.receberPresenca(resto, bytes);
      else if (tipo === 'e') this.receberEvento(resto, bytes);
      else if (tipo === 'q' && resto === EU) this.agendarEnvio(20 + Math.random() * 100); // alguém não tem a minha presença
    }

    receberPresenca(peer, bytes) {
      if (peer === EU || !PEER_OK.test(peer) || bytes.length > MAX_PRESENCA + 64) return;
      const t = agora();
      let m = null;
      if (bytes.length) {
        try {
          m = JSON.parse(dec.decode(bytes));
        } catch {
          return;
        }
        if (!m || typeof m !== 'object' || !Number.isSafeInteger(m.s) || m.s < 0) return;
      }
      const atual = this.pares.get(peer);
      const tum = this.tumulos.get(peer);
      if (!m || m.x) {
        // tchau; se for de antes de ele ter voltado, não vale mais
        if (m && ((tum && m.s <= tum.s) || (atual && m.s <= atual.s))) return;
        this.tumulos.set(peer, { s: m ? m.s : atual ? atual.s : 0, ate: t + TUMULO_MS });
        if (atual) {
          this.pares.delete(peer);
          this.marcar('left', peer, atual.obj);
        }
        return;
      }
      if (tum && m.s <= tum.s) return; // eco atrasado de quem já saiu (veio por um corretor mais lento)
      const inteira = m.p !== undefined; // sem `p` é só sinal de vida
      const presenca = () => congelar(m.p && typeof m.p === 'object' && !Array.isArray(m.p) ? m.p : {});
      if (!atual) {
        if (this.pares.size >= MAX_PARES) return;
        if (!inteira) return this.pedir(peer, t);
        this.tumulos.delete(peer);
        this.pares.set(peer, { obj: this.fazer(peer, presenca(), t), s: m.s, visto: t });
        this.marcar('joined', peer);
      } else {
        atual.visto = t;
        if (m.s > atual.s) {
          // repetido (veio por outro corretor) tem o mesmo `s`: só o que é novo mexe na presença
          if (!inteira) this.pedir(peer, t);
          else {
            atual.s = m.s;
            atual.obj = this.fazer(peer, presenca(), t);
            this.marcar('updated', peer);
          }
        }
      }
      if (m.h) this.agendarEnvio(20 + Math.random() * 100);
      // Aba em segundo plano tem o relógio freado: o sinal de vida pega carona em quem chega.
      else if (t - this.ultimoEnvio >= BATIDA_MS) this.enviar(false);
    }

    // ------------------------------------------------------------------- eventos

    emit(topico, dados) {
      try {
        if (!this.vivo) return recusa('invalid_argument', 'esta sala já foi deixada');
        if (typeof topico !== 'string' || !TOPICO_OK.test(topico)) return recusa('invalid_argument', 'tópico inválido');
        const texto = dados === undefined ? undefined : JSON.stringify(dados);
        if (dados !== undefined && texto === undefined) return recusa('invalid_argument', 'data precisa ser JSON puro');
        if (texto !== undefined && bytesDe(texto) > MAX_EVENTO) return recusa('invalid_argument', `data acima de ${MAX_EVENTO} bytes de JSON`);
        this.ativar();
        if (!this.ligada) return Promise.resolve(); // sem rede o recado se perde (não fica em fila), como na plataforma
        this.rede.publicar(mqtt.publish(PREFIXO + this.nome + '/e/' + topico, `{"f":"${EU}","n":${++SEQ}${texto === undefined ? '' : ',"d":' + texto}}`));
        // o meu chega pra mim também, sem passar pela rede
        const copia = texto === undefined ? undefined : JSON.parse(texto);
        queueMicrotask(() => this.despachar(topico, copia, EU));
        return Promise.resolve();
      } catch {
        return recusa('invalid_argument', 'data precisa ser JSON puro');
      }
    }

    on(topico, cb, erro) {
      if (typeof cb !== 'function' || !this.vivo) return () => {};
      if (typeof topico !== 'string' || !TOPICO_OK.test(topico)) {
        if (typeof erro === 'function') queueMicrotask(() => chamar(erro, { code: 'invalid_argument', message: 'tópico inválido' }));
        return () => {};
      }
      this.ativar();
      if (!this.topicos.has(topico)) this.topicos.set(topico, new Set());
      const set = this.topicos.get(topico);
      const o = { cb };
      set.add(o);
      return () => {
        set.delete(o);
        if (!set.size && this.topicos.get(topico) === set) this.topicos.delete(topico);
      };
    }

    despachar(topico, dados, peer) {
      const set = this.topicos.get(topico);
      if (!set || !this.vivo) return;
      const eu = peer === EU;
      soltar(set, congelar({ topic: topico, data: dados, peer, by: null, isMe: eu, sameTab: eu, kind: 'viewer', guest: false }));
    }

    receberEvento(topico, bytes) {
      if (!this.topicos.has(topico) || bytes.length > MAX_EVENTO + 128) return;
      let m;
      try {
        m = JSON.parse(dec.decode(bytes));
      } catch {
        return;
      }
      if (!m || typeof m.f !== 'string' || m.f === EU || !PEER_OK.test(m.f) || !Number.isSafeInteger(m.n)) return;
      // o mesmo recado chega uma vez por corretor: só o primeiro passa
      let vistos = this.vistos.get(m.f);
      if (!vistos) {
        if (this.vistos.size >= 2 * MAX_PARES) this.vistos.delete(this.vistos.keys().next().value);
        this.vistos.set(m.f, (vistos = new Set()));
      }
      if (vistos.has(m.n)) return;
      vistos.add(m.n);
      if (vistos.size > 512) {
        let sobra = 256;
        for (const n of vistos) {
          vistos.delete(n);
          if (--sobra <= 0) break;
        }
      }
      const par = this.pares.get(m.f);
      if (par) par.visto = agora();
      this.despachar(topico, m.d, m.f);
    }

    leave() {
      if (!this.vivo) return Promise.resolve();
      try {
        this.tchau();
      } catch {
        /* sem rede: os outros me tiram pelo silêncio */
      }
      this.vivo = false;
      clearTimeout(this.timerEnvio);
      this.envioEm = 0;
      if (this.ativa) this.rede.sair(this);
      this.ligada = false;
      this.pendente = null;
      this.foto = VAZIO;
      this.ouvintes.clear();
      this.conexao.clear();
      this.topicos.clear();
      if (this.aoLigar) this.aoLigar();
      if (this.aoSair) this.aoSair();
      return Promise.resolve();
    }
  }

  let room; // undefined = ainda não montei
  function pegarSala() {
    if (room !== undefined) return room;
    if (typeof W.WebSocket !== 'function' || !enc || !dec) return null;
    const cfg = W.BDR_CONFIG || {};
    const urls = [...new Set(Array.isArray(cfg.brokers) ? cfg.brokers : BROKERS)].filter((u) => typeof u === 'string' && /^wss?:\/\/./.test(u)).slice(0, 6);
    if (!urls.length) return null;
    const rede = new Rede(urls);
    const saguao = new Sala(rede, SAGUAO).api;
    const nomeadas = new Map();
    room = congelar({
      emit: saguao.emit,
      on: saguao.on,
      presence: saguao.presence,
      peers: saguao.peers,
      onPeers: saguao.onPeers,
      connected: saguao.connected,
      onConnection: saguao.onConnection,
      /** Entra na sala com nome; resolve quando o primeiro corretor confirma (ou depois de 5 s, ainda reconectando). */
      join(nome) {
        if (typeof nome !== 'string' || !SALA_OK.test(nome)) return recusa('invalid_argument', 'nome de sala inválido');
        let s = nomeadas.get(nome);
        if (!s) {
          if (nomeadas.size >= MAX_SALAS) return recusa('limit_reached', `no máximo ${MAX_SALAS} salas por página`);
          s = new Sala(rede, nome);
          const sala = s;
          nomeadas.set(nome, sala);
          sala.aoSair = () => {
            if (nomeadas.get(nome) === sala) nomeadas.delete(nome);
          };
          sala.pronta = new Promise((ok) => {
            const espera = setTimeout(ok, ESPERA_JOIN_MS);
            sala.aoLigar = () => {
              sala.aoLigar = null;
              clearTimeout(espera);
              ok();
            };
          }).then(() => sala.api);
          try {
            sala.ativar();
          } catch {
            /* a sala fica "reconectando" */
          }
        }
        return s.pronta;
      },
    });
    return room;
  }

  // ======================================================================= ditado
  // A voz vira texto pelo reconhecimento do próprio navegador (Chrome, Edge, Safari).
  const ERROS_DITADO = { 'not-allowed': 'not_granted', 'service-not-allowed': 'service_off', 'language-not-supported': 'unavailable' };
  // Opera (e Opera GX) e Brave têm o reconhecimento "de enfeite": existe, mas nunca escreve nada. Trato como se não tivesse.
  const semReconhecimentoDeVerdade = () => {
    try {
      const n = W.navigator || {};
      return /\bOPR\/|\bOpera\b/i.test(n.userAgent || '') || !!n.brave;
    } catch {
      return false;
    }
  };
  const classeDeDitado = () => {
    if (semReconhecimentoDeVerdade()) return null;
    const C = W.SpeechRecognition || W.webkitSpeechRecognition;
    return typeof C === 'function' ? C : null;
  };

  /** Conta pra página o que o reconhecedor de voz do aparelho está fazendo (ela anota num diário pro teste do microfone). */
  const contar = (e, x) => {
    try {
      W.dispatchEvent(new W.CustomEvent('bdr:voz', { detail: { e, x: x == null ? '' : String(x) } }));
    } catch {
      /* sem eventos: segue sem diário */
    }
  };

  function criarDitado() {
    const ouv = { parcial: new Set(), final: new Set(), estado: new Set(), problema: new Set() };
    // No celular (Android e iPhone) o reconhecedor não entrega os resultados como no computador: marca palpite
    // como "final", repete a frase inteira a cada palavra, às vezes nunca fecha. Lá eu não confio nas marcas dele:
    // junto tudo numa frase só e fecho o verso eu mesmo, na pausa (ver aoResultadoMovel).
    const uaDoAparelho = (W.navigator && W.navigator.userAgent) || '';
    const movel = /android|iphone|ipad|ipod/i.test(uaDoAparelho) || (/macintosh/i.test(uaDoAparelho) && W.navigator && W.navigator.maxTouchPoints > 1);
    const android = false; // (o caminho antigo do Android saiu: celular agora passa por aoResultadoMovel)
    const PAUSA_QUE_FECHA = 1000; // ms sem palavra nova = fim do verso
    const PALAVRAS_DEMAIS = 18; // fala comprida sem respirar: vai fechando o que já assentou
    let estado = 'idle';
    let sessao = null; // reconhecedor no ar
    let quer = false; // a página ainda quer ouvir (o navegador encerra sozinho no silêncio; aí eu religo)
    let lingua = 'pt-BR';
    let inicio = null; // start() esperando: { promessa, ok, erro }
    let parada = null; // stop() esperando: { promessa, ok }
    let parcial = '';
    let colou = false; // já saiu algum trecho final nesta página: o próximo leva espaço na frente
    let curtas = 0; // sessões seguidas que morreram na largada
    let falhas = 0; // erros seguidos do reconhecedor (rede, microfone ocupado): tenta de novo antes de desistir
    let religa = null;
    let guarda = null;
    let vigiaDeInicio = null; // o navegador pode nunca responder ao pedido de abrir (aí não dá pra ficar em "abrindo" pra sempre)

    const mudar = (novo, reason) => {
      if (novo === estado) return;
      estado = novo;
      soltar(ouv.estado, novo === 'idle' && reason ? { state: novo, reason } : { state: novo });
    };
    const mandarParcial = (texto) => {
      if (texto === parcial) return;
      parcial = texto;
      soltar(ouv.parcial, { text: texto });
    };
    const mandarFinal = (texto) => {
      const t = String(texto || '').replace(/\s+/g, ' ').trim();
      if (!t) return;
      soltar(ouv.final, { text: (colou ? ' ' : '') + t });
      colou = true;
    };

    /** Fim de tudo: volta pro idle e acerta as promessas penduradas. */
    function encerrar(reason) {
      contar('fechou', reason);
      quer = false;
      clearTimeout(religa);
      clearTimeout(guarda);
      clearTimeout(vigiaDeInicio);
      religa = guarda = vigiaDeInicio = null;
      const i = inicio;
      const p = parada;
      inicio = parada = null;
      mudar('idle', reason);
      if (i) i.erro(falha(reason === 'hidden' ? 'stopped' : reason, 'o ditado não começou: ' + reason));
      if (p) p.ok();
    }

    // ------------------------------------------------------------ celular
    /** O que já foi dito nesta sessão e ainda não virou verso. */
    function pendenteDe(s) {
      const h = s.hipotese || '';
      const d = s.dito || '';
      if (!d) return h;
      if (h.toLowerCase().startsWith(d.toLowerCase())) return h.slice(d.length).trim();
      // o reconhecedor reescreveu o começo (que já virou verso): vale o que passa do tamanho já entregue
      if (h.length <= d.length) return '';
      let c = d.length;
      if (h[c] !== ' ' && h[c - 1] !== ' ') {
        const e = h.indexOf(' ', c);
        c = e < 0 ? h.length : e;
      }
      return h.slice(c).trim();
    }

    /** Fecha como verso o que está pendente (ou, se `guardaFim`, tudo menos as 3 últimas palavras, que ainda podem mudar). */
    function fecharPendente(s, guardaFim) {
      clearTimeout(s.pausa);
      s.pausa = null;
      const p = pendenteDe(s);
      if (!p) return;
      let fecho = p;
      if (guardaFim) {
        const w = p.split(' ');
        fecho = w.slice(0, -3).join(' ');
        if (!fecho) return;
      }
      const sobra = p.slice(fecho.length); // o rabo que continua pendente
      s.dito = (s.hipotese || '').slice(0, (s.hipotese || '').length - sobra.length).trim();
      mandarFinal(fecho);
      mandarParcial(pendenteDe(s));
    }

    function aoResultadoMovel(s, ev) {
      const res = (ev && ev.results) || [];
      // Dobra a lista numa frase só: palpite que só cresce em cima do anterior entra no lugar dele
      // (é assim que o celular repete "eu", "eu vim", "eu vim pra" como se fossem três resultados).
      const partes = [];
      for (let i = 0; i < res.length; i++) {
        const alt = res[i] && res[i][0];
        const t = alt ? String(alt.transcript || '').replace(/\s+/g, ' ').trim() : '';
        if (!t) continue;
        const ult = partes.length ? partes[partes.length - 1].toLowerCase() : '';
        const tl = t.toLowerCase();
        if (ult && tl.startsWith(ult)) partes[partes.length - 1] = t;
        else if (ult && ult.startsWith(tl)) continue;
        else partes.push(t);
      }
      const nova = partes.join(' ');
      if (!nova) return;
      falhas = 0; // ouviu alguma coisa: o reconhecedor está vivo
      curtas = 0;
      s.hipotese = nova;
      const p = pendenteDe(s);
      mandarParcial(p);
      clearTimeout(s.pausa);
      if (p.split(' ').length >= PALAVRAS_DEMAIS) fecharPendente(s, true);
      if (pendenteDe(s)) s.pausa = setTimeout(() => sessao === s && fecharPendente(s, false), PAUSA_QUE_FECHA);
    }

    function aoResultado(s, ev) {
      if (movel) return aoResultadoMovel(s, ev);
      const res = (ev && ev.results) || [];
      const finais = [];
      let interino = '';
      // No computador a lista traz os fechados e, no fim, os palpites (às vezes dois): junto todos os que
      // ainda não fecharam. No Android os "fechados de mentira" ficam pra trás na lista: só olho do que mudou em diante.
      const de = 0;
      // depois de um corte (cut): as primeiras `s.pular` palavras do que ainda vai fechar já foram entregues ou descartadas
      // O corte vale pro resultado que estava aberto na hora do corte (s.corteEm); se o reconhecedor largou aquele
      // e abriu outro, o corte não se aplica mais.
      const semCortadas = (texto, gasta, indice) => {
        if (!s.pular) return texto;
        if (indice > s.corteEm) {
          s.pular = 0;
          return texto;
        }
        const w = texto.split(' ').filter(Boolean);
        const tira = Math.min(s.pular, w.length);
        if (gasta) s.pular -= tira;
        return w.slice(tira).join(' ');
      };
      let abertoEm = -1;
      for (let i = de; i < res.length; i++) {
        const alt = res[i] && res[i][0];
        if (!alt || s.fechados.has(i)) continue;
        let t = String(alt.transcript || '');
        if (!res[i].isFinal || (android && alt.confidence === 0)) {
          if (abertoEm < 0) abertoEm = i;
          interino += t;
          continue;
        }
        s.fechados.add(i); // cada resultado fechado sai uma vez só
        t = semCortadas(t.replace(/\s+/g, ' ').trim(), true, i);
        if (!t) continue;
        if (android) {
          const antes = s.dito;
          if (antes && t.toLowerCase().startsWith(antes.toLowerCase())) {
            s.dito = t;
            t = t.slice(antes.length);
          } else s.dito = (antes ? antes + ' ' : '') + t;
        }
        finais.push(t);
      }
      if (finais.length || interino) {
        falhas = 0; // ouviu alguma coisa: o reconhecedor está vivo
        curtas = 0;
      }
      for (const t of finais) mandarFinal(t);
      s.abertoEm = abertoEm; // qual resultado está em aberto agora (pro corte saber a quem se aplica)
      mandarParcial(semCortadas(interino.replace(/\s+/g, ' ').trim(), false, abertoEm < 0 ? Infinity : abertoEm));
    }

    /**
     * (só nesta ponte) Corta AGORA o que o microfone está ouvindo, sem fechar o microfone. No bate-volta a vez troca
     * de MC na hora: o que estava no ar é de quem acabou de rimar (keep: sai como verso já) ou é ruído de antes da
     * minha vez (keep = false: joga fora). O que vier depois é fala nova.
     */
    function cut(opc) {
      const s = sessao;
      if (!s || estado !== 'listening') return false;
      const keep = !opc || opc.keep !== false;
      contar('corte', keep ? 'guarda' : 'descarta');
      if (movel) {
        if (keep) fecharPendente(s, false);
        else {
          clearTimeout(s.pausa);
          s.pausa = null;
          s.dito = s.hipotese || '';
          mandarParcial('');
        }
        return true;
      }
      const t = parcial;
      if (!t) return true;
      s.pular = (s.pular || 0) + t.split(' ').filter(Boolean).length;
      s.corteEm = s.abertoEm >= 0 ? s.abertoEm : Infinity;
      mandarParcial('');
      if (keep) mandarFinal(t);
      return true;
    }

    function aoFim(s) {
      clearTimeout(s.pausa);
      // sobrou palpite sem fechar (parada no meio, rede caiu): vale como dito
      if (parcial) {
        const t = parcial;
        mandarParcial('');
        mandarFinal(t);
      }
      // sem permissão ou sem suporte não adianta insistir
      if (s.erro === 'not_granted' || s.erro === 'unavailable' || s.erro === 'service_off' || s.erro === 'needs_tap') return encerrar(s.erro);
      if (!quer) return encerrar('stopped');
      if (W.document && W.document.hidden) return encerrar('hidden');
      if (s.erro) {
        // Erro passageiro (rede, microfone ocupado por outra captura): avisa a página, que pode soltar o
        // microfone dela, e tenta de novo. Só desiste depois de 4 seguidos, dizendo o motivo.
        falhas += 1;
        soltar(ouv.problema, { code: s.erro, attempt: falhas });
        if (falhas >= 4) return encerrar(s.erro);
        religa = setTimeout(() => {
          religa = null;
          if (!quer) return;
          try {
            abrirSessao(true); // religada sem toque
          } catch {
            encerrar(s.erro);
          }
        }, 350 * falhas);
        return undefined;
      }
      // O navegador encerrou sozinho (silêncio): religa sem a página perceber.
      curtas = s.comecou && agora() - s.comecou >= 1000 ? 0 : curtas + 1;
      if (curtas === 2) soltar(ouv.problema, { code: 'short_sessions', attempt: curtas });
      if (curtas >= 5) return encerrar('upstream_error');
      const religar = () => {
        religa = null;
        if (!quer) return;
        try {
          abrirSessao(true); // religada sem toque
        } catch {
          curtas += 1;
          if (curtas >= 5) encerrar('upstream_error');
          else religa = setTimeout(religar, 300 * curtas);
        }
      };
      if (curtas) religa = setTimeout(religar, 300 * curtas);
      else religar();
    }

    function abrirSessao(auto) {
      const r = new (classeDeDitado())();
      const s = { r, fechados: new Set(), dito: '', hipotese: '', pausa: null, pular: 0, corteEm: Infinity, abertoEm: -1, comecou: 0, erro: '', auto: !!auto };
      r.lang = lingua;
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 1;
      const acabar = () => {
        if (sessao !== s) return;
        contar('sessao-acabou', `${s.comecou ? ((agora() - s.comecou) / 1000).toFixed(1) + ' s' : 'nem abriu'}${s.erro ? ' erro ' + s.erro : ''}${quer ? ' (religa)' : ''}`);
        sessao = null;
        aoFim(s);
      };
      r.onaudiostart = () => contar('audio-abriu');
      r.onspeechstart = () => contar('fala-comecou');
      r.onspeechend = () => contar('fala-parou');
      r.onaudioend = () => contar('audio-fechou');
      r.onnomatch = () => contar('nao-entendeu');
      r.onstart = () => {
        contar('abriu', estado);
        clearTimeout(vigiaDeInicio);
        vigiaDeInicio = null;
        if (sessao !== s) return;
        s.comecou = agora();
        if (estado !== 'starting') return;
        mudar('listening');
        const i = inicio;
        inicio = null;
        if (i) i.ok();
      };
      r.onresult = (ev) => {
        try {
          const res = ev.results || [];
          const u = res[res.length - 1];
          contar('texto', `${res.length} ${u && u.isFinal ? 'final' : 'parcial'} ${u && u[0] ? String(u[0].transcript || '').length : 0} letras conf ${u && u[0] && u[0].confidence != null ? Number(u[0].confidence).toFixed(2) : '?'}`);
        } catch {
          /* só diário */
        }
        if (sessao === s) aoResultado(s, ev);
      };
      r.onerror = (ev) => {
        const c = ev && ev.error;
        contar('erro', c);
        if (sessao !== s || c === 'no-speech' || c === 'aborted') return; // silêncio não é erro
        s.erro = ERROS_DITADO[c] || (c === 'audio-capture' ? 'audio_capture' : c === 'network' ? 'network' : 'upstream_error');
        // o aparelho barrou uma reabertura que não veio de toque (iPhone faz isso): não é bloqueio de verdade
        if (s.auto && s.erro === 'not_granted') s.erro = 'needs_tap';
        setTimeout(acabar, 1500); // o onend devia vir logo; se não vier, encerro eu
      };
      r.onend = acabar;
      sessao = s;
      contar('pediu-abrir', lingua + (r.continuous ? ' continuo' : ''));
      try {
        r.start();
      } catch (e) {
        sessao = null;
        throw e;
      }
    }

    function start(opc) {
      let l = 'pt-BR';
      if (opc != null) {
        if (typeof opc !== 'object') return Promise.reject(falha('invalid_argument', 'start espera { language }'));
        if (opc.language != null) {
          if (typeof opc.language !== 'string' || !/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(opc.language)) return Promise.reject(falha('invalid_argument', 'language inválida'));
          l = opc.language;
        }
      }
      if (estado === 'listening') return Promise.resolve();
      if (estado === 'starting') return inicio.promessa;
      if (estado === 'finishing') return parada.promessa.then(() => start(opc));
      if (!classeDeDitado()) return Promise.reject(falha('unavailable', 'este navegador não tem reconhecimento de voz'));
      lingua = l;
      quer = true;
      curtas = 0;
      falhas = 0;
      const i = {};
      i.promessa = new Promise((ok, erro) => {
        i.ok = ok;
        i.erro = erro;
      });
      inicio = i;
      mudar('starting');
      if (inicio !== i) return i.promessa; // um ouvinte já mandou parar
      // Abre o microfone JÁ, no mesmo toque da pessoa: nada é esperado antes.
      try {
        abrirSessao();
      } catch {
        encerrar('upstream_error');
        return i.promessa;
      }
      // Tem navegador (Opera GX, por exemplo) em que o reconhecimento existe mas nunca responde, nem com erro.
      // Se em 6 s ele não abriu: ou está esperando a pessoa clicar em "Permitir", ou não vai abrir nunca.
      const desistir = () => {
        if (inicio !== i || estado !== 'starting') return;
        contar('nao-abriu', 'desisti');
        const s = sessao;
        sessao = null;
        try {
          if (s) s.r.abort();
        } catch {
          /* nem começou */
        }
        encerrar('no_start');
      };
      clearTimeout(vigiaDeInicio);
      vigiaDeInicio = setTimeout(async () => {
        if (inicio !== i || estado !== 'starting') return;
        let permissao = '';
        try {
          permissao = (await W.navigator.permissions.query({ name: 'microphone' })).state;
        } catch {
          /* navegador sem consulta de permissão */
        }
        if (inicio !== i || estado !== 'starting') return;
        contar('nao-abriu', 'permissão ' + (permissao || '?'));
        if (permissao === 'prompt') {
          // o navegador está perguntando: avisa a página e dá mais tempo pra pessoa clicar
          soltar(ouv.problema, { code: 'waiting_permission', attempt: 1 });
          vigiaDeInicio = setTimeout(desistir, 25000);
        } else desistir();
      }, 6000);
      return i.promessa;
    }

    function stop() {
      if (estado === 'idle') return Promise.resolve();
      if (parada) return parada.promessa;
      const p = {};
      p.promessa = new Promise((ok) => {
        p.ok = ok;
      });
      parada = p;
      quer = false;
      const s = sessao;
      if (estado === 'starting' || !s) {
        // ainda abrindo (ou entre uma sessão e outra): cancela sem esperar palavra nenhuma
        sessao = null;
        if (s) {
          try {
            s.r.abort();
          } catch {
            /* já parado */
          }
        }
        encerrar('stopped');
        return p.promessa;
      }
      mudar('finishing');
      const forcar = () => {
        if (sessao !== s) return;
        sessao = null;
        try {
          s.r.abort();
        } catch {
          /* já parado */
        }
        aoFim(s);
      };
      guarda = setTimeout(forcar, 3000); // as últimas palavras têm esse tempo pra chegar
      try {
        s.r.stop();
      } catch {
        forcar();
      }
      return p.promessa;
    }

    return congelar({
      start: (opc) => {
        try {
          return start(opc);
        } catch {
          return Promise.reject(falha('upstream_error', 'o reconhecimento de voz falhou'));
        }
      },
      stop: () => {
        try {
          return stop();
        } catch {
          return Promise.resolve();
        }
      },
      active: () => estado !== 'idle',
      onPartial: (cb) => ouvir(ouv.parcial, cb),
      onFinal: (cb) => ouvir(ouv.final, cb),
      cut: (opc) => {
        try {
          return cut(opc);
        } catch {
          return false;
        }
      },
      // (só nesta ponte) o reconhecedor tropeçou e vai tentar de novo: { code: 'audio_capture' | 'network' | 'short_sessions' | ... }
      onTrouble: (cb) => ouvir(ouv.problema, cb),
      onState(cb) {
        const largar = ouvir(ouv.estado, cb);
        if (typeof cb === 'function' && estado !== 'idle') {
          const quando = estado;
          queueMicrotask(() => {
            if (estado === quando) chamar(cb, { state: estado });
          });
        }
        return largar;
      },
    });
  }

  let ditado = null;
  const pegarDitado = () => (classeDeDitado() ? ditado || (ditado = criarDitado()) : null);

  // ========================================================================== voz
  // O texto vira fala pela voz do próprio aparelho (speechSynthesis).
  const MAX_FALA = 220; // letras por pedaço: o Chrome corta falas longas no meio
  const ERROS_FALA = { 'not-allowed': 'no_gesture', 'audio-busy': 'busy', 'language-unavailable': 'unavailable', 'voice-unavailable': 'unavailable', canceled: 'stopped', interrupted: 'stopped' };
  const MOTIVO_FALA = { no_gesture: 'not_granted', busy: 'interrupted', stopped: 'interrupted', unavailable: 'unavailable' };

  /** Quebra o texto em pedaços curtos: um por verso; verso longo demais racha na pontuação. */
  function picar(texto) {
    const saida = [];
    for (const linha of String(texto).replace(/```[\s\S]*?```/g, ' ').replace(/[*_#`~]/g, '').split(/\n+/)) {
      const limpa = linha.replace(/\s+/g, ' ').trim();
      if (!limpa) continue;
      if (limpa.length <= MAX_FALA) {
        saida.push(limpa);
        continue;
      }
      let atual = '';
      for (const frase of limpa.match(/[^.!?;:,]+[.!?;:,]*\s*|[.!?;:,]+\s*/g) || [limpa]) {
        if (atual && (atual + frase).length > MAX_FALA) {
          saida.push(atual.trim());
          atual = '';
        }
        atual += frase;
        while (atual.length > MAX_FALA) {
          const espaco = atual.lastIndexOf(' ', MAX_FALA);
          const corte = espaco > 40 ? espaco : MAX_FALA;
          saida.push(atual.slice(0, corte).trim());
          atual = atual.slice(corte);
        }
      }
      if (atual.trim()) saida.push(atual.trim());
    }
    return saida;
  }

  function escolherVoz(vozes, lingua) {
    const norma = (l) => String(l || '').toLowerCase().replace('_', '-');
    let alvo = norma(lingua) || 'pt-br';
    if (alvo === 'pt') alvo = 'pt-br';
    const base = alvo.split('-')[0];
    let melhor = null;
    let nota = 0;
    for (const v of vozes || []) {
      const l = norma(v && v.lang);
      let n = l === alvo ? 100 : l.split('-')[0] === base ? 50 : 0;
      if (!n) continue;
      if (/natural|neural|premium|enhanced/i.test(v.name || '')) n += 8;
      else if (/google/i.test(v.name || '')) n += 5;
      if (v.default) n += 1;
      if (n > nota) {
        nota = n;
        melhor = v;
      }
    }
    return melhor;
  }

  function criarFala() {
    const ss = W.speechSynthesis;
    const ouv = new Set();
    let estado = 'idle';
    let atual = null; // leitura no ar: { pedacos, i, falas, ms, timer, ok, erro }

    const mudar = (novo, reason) => {
      if (novo === estado) return;
      estado = novo;
      soltar(ouv, novo === 'idle' && reason ? { state: novo, reason } : { state: novo });
    };
    const lerVozes = () => {
      try {
        return ss.getVoices() || [];
      } catch {
        return [];
      }
    };
    /** A lista de vozes costuma chegar depois: espera o aviso do navegador (um pouco, não pra sempre). */
    const esperarVozes = () =>
      new Promise((ok) => {
        let feito = false;
        const fim = () => {
          if (feito) return;
          feito = true;
          clearTimeout(prazo);
          try {
            ss.removeEventListener('voiceschanged', fim);
          } catch {
            /* navegador antigo */
          }
          ok(lerVozes());
        };
        const prazo = setTimeout(fim, 1500);
        try {
          ss.addEventListener('voiceschanged', fim);
        } catch {
          fim();
        }
      });
    /** Desliga a leitura atual sem avisar ninguém: quem chamou decide o que contar. */
    const soltarAtual = () => {
      const a = atual;
      atual = null;
      if (!a) return null;
      clearTimeout(a.timer);
      for (const u of a.falas) u.onstart = u.onend = u.onerror = null;
      return a;
    };
    const calar = () => {
      try {
        ss.cancel();
      } catch {
        /* nada falando */
      }
    };
    function falhar(a, code) {
      if (atual !== a) return;
      soltarAtual();
      calar();
      const reason = MOTIVO_FALA[code] || 'upstream_error';
      mudar('idle', reason);
      a.erro(falha(code, 'a voz falhou: ' + code, code === 'stopped' ? { reason } : undefined));
    }
    function proximo(a, vozes) {
      if (atual !== a) return;
      if (a.i >= a.pedacos.length) {
        soltarAtual();
        mudar('idle', 'completed');
        a.ok({ playedMs: Math.round(a.ms) });
        return;
      }
      const p = a.pedacos[a.i++];
      const u = new W.SpeechSynthesisUtterance(p.texto);
      const voz = escolherVoz(vozes, p.lingua);
      if (voz) u.voice = voz;
      u.lang = voz ? voz.lang : p.lingua;
      u.rate = p.rate;
      let t0 = 0;
      const vigiar = (ms) => {
        clearTimeout(a.timer);
        a.timer = setTimeout(() => falhar(a, 'upstream_error'), ms);
      };
      u.onstart = () => {
        if (atual !== a) return;
        t0 = agora();
        mudar('speaking');
        vigiar(10000 + (p.texto.length * 300) / p.rate); // travou no meio: não deixa pendurado
      };
      u.onend = () => {
        if (atual !== a) return;
        if (t0) a.ms += agora() - t0;
        clearTimeout(a.timer);
        proximo(a, vozes);
      };
      u.onerror = (ev) => falhar(a, ERROS_FALA[ev && ev.error] || 'upstream_error');
      a.falas.push(u); // segura a fala: se o coletor de lixo levar, o Chrome nunca avisa que acabou
      vigiar(8000); // não começou (voz bloqueada sem toque, sem voz no aparelho…)
      try {
        if (ss.paused) ss.resume(); // o Chrome às vezes fica "pausado" à toa e engole a fila
        ss.speak(u);
      } catch {
        falhar(a, 'upstream_error');
      }
    }

    function speak(oQue, opc) {
      const o = opc && typeof opc === 'object' ? opc : {};
      if (o.language != null && typeof o.language !== 'string') return Promise.reject(falha('invalid_argument', 'language precisa ser texto'));
      const taxa = (r) => (typeof r === 'number' && isFinite(r) ? Math.min(1.5, Math.max(0.7, r)) : 1);
      const pedacos = [];
      for (const l of Array.isArray(oQue) ? oQue : [oQue]) {
        const linha = typeof l === 'string' ? { text: l } : l;
        if (!linha || typeof linha.text !== 'string') return Promise.reject(falha('invalid_argument', 'speak espera um texto'));
        for (const texto of picar(linha.text)) pedacos.push({ texto, rate: taxa(linha.rate != null ? linha.rate : o.rate), lingua: (typeof linha.language === 'string' && linha.language) || o.language || 'pt-BR' });
      }
      if (!pedacos.length) return Promise.reject(falha('invalid_argument', 'nada pra falar'));
      // um speak novo toma o lugar do que estava no ar
      const antiga = soltarAtual();
      let ocupado = !!antiga;
      try {
        ocupado = ocupado || ss.speaking || ss.pending;
      } catch {
        /* segue como livre */
      }
      if (antiga) {
        mudar('idle', 'replaced');
        antiga.erro(falha('stopped', 'trocada por uma fala nova', { reason: 'replaced' }));
      }
      const a = { pedacos, i: 0, falas: [], ms: 0, timer: null };
      const promessa = new Promise((ok, erro) => {
        a.ok = ok;
        a.erro = erro;
      });
      atual = a;
      mudar('starting');
      const ir = () => {
        if (atual !== a) return;
        const vozes = lerVozes();
        if (vozes.length) proximo(a, vozes);
        else esperarVozes().then((v) => proximo(a, v));
      };
      if (ocupado) {
        calar();
        setTimeout(ir, 80); // falar colado no cancel() faz alguns navegadores engolirem a fala nova
      } else ir();
      return promessa;
    }

    function stop() {
      const a = soltarAtual();
      calar();
      if (a) {
        mudar('idle', 'stopped');
        a.erro(falha('stopped', 'parada pela página', { reason: 'stopped' }));
      }
      return Promise.resolve();
    }

    lerVozes(); // já pede a lista, pra ela estar pronta na primeira fala
    try {
      W.addEventListener('pagehide', calar); // o Chrome segue falando depois que a página sai
    } catch {
      /* sem janela de verdade */
    }
    return congelar({
      speak: (oQue, opc) => {
        try {
          return speak(oQue, opc);
        } catch {
          return Promise.reject(falha('upstream_error', 'a voz falhou'));
        }
      },
      stop: () => {
        try {
          return stop();
        } catch {
          return Promise.resolve();
        }
      },
      active: () => estado !== 'idle',
      onState(cb) {
        const largar = ouvir(ouv, cb);
        if (typeof cb === 'function' && estado !== 'idle') {
          const quando = estado;
          queueMicrotask(() => {
            if (estado === quando) chamar(cb, { state: estado });
          });
        }
        return largar;
      },
    });
  }

  let fala = null;
  const pegarFala = () => (W.speechSynthesis && typeof W.speechSynthesis.speak === 'function' && typeof W.SpeechSynthesisUtterance === 'function' ? fala || (fala = criarFala()) : null);

  // =========================================================================== IA
  // Gemini com a chave que a pessoa colou neste navegador. A chave só viaja no
  // cabeçalho da chamada pro Google: nunca vai em endereço, erro ou console.
  const CHAVE_IA = 'bdr:gemini';
  const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const MODELOS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-2.0-flash'];
  const MAX_PEDIDO = 262144;
  const PRAZO_IA_MS = 90000;
  const RECUSAS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'LANGUAGE', 'IMAGE_SAFETY']);
  let modeloBom = ''; // o primeiro modelo que respondeu: as próximas chamadas começam por ele

  function lerChave() {
    let bruto;
    try {
      bruto = W.localStorage.getItem(CHAVE_IA);
    } catch {
      return '';
    }
    if (typeof bruto !== 'string') return '';
    let chave = bruto;
    try {
      const v = JSON.parse(bruto); // o jogo guarda como JSON ("AIza…"); texto cru também serve
      if (typeof v !== 'string') return '';
      chave = v;
    } catch {
      /* texto cru */
    }
    chave = chave.trim();
    return /^[\x21-\x7e]{8,256}$/.test(chave) ? chave : '';
  }
  const temChaveIA = () => !!lerChave();
  function guardarChaveIA(texto) {
    try {
      const chave = String(texto == null ? '' : texto).trim();
      if (chave) W.localStorage.setItem(CHAVE_IA, JSON.stringify(chave));
      else W.localStorage.removeItem(CHAVE_IA);
      return true;
    } catch {
      return false;
    }
  }

  /** "prompt" ou [{ role, content }] → `contents` do Gemini (turnos seguidos do mesmo lado viram um). */
  function montarTurnos(entrada) {
    const lista = typeof entrada === 'string' ? [{ role: 'user', content: entrada }] : entrada;
    if (!Array.isArray(lista) || !lista.length) throw falha('invalid_request', 'input precisa ser um texto ou uma lista de turnos { role, content }');
    const contents = [];
    let bytes = 0;
    for (const t of lista) {
      if (!t || (t.role !== 'user' && t.role !== 'assistant') || typeof t.content !== 'string' || !t.content.trim()) throw falha('invalid_request', 'cada turno precisa de role "user" ou "assistant" e content com texto');
      bytes += bytesDe(t.content);
      const role = t.role === 'user' ? 'user' : 'model';
      const ultimo = contents[contents.length - 1];
      if (ultimo && ultimo.role === role) ultimo.parts[0].text += '\n\n' + t.content;
      else contents.push({ role, parts: [{ text: t.content }] });
    }
    if (contents[0].role !== 'user' || contents[contents.length - 1].role !== 'user') throw falha('invalid_request', 'a conversa precisa começar e terminar num turno "user"');
    if (bytes > MAX_PEDIDO) throw falha('prompt_too_large', `input acima de ${MAX_PEDIDO} bytes`);
    return contents;
  }

  /** Leitura tolerante: a resposta inteira; senão o miolo de UMA cerca de código; senão do primeiro { ou [ ao último } ou ]. */
  function lerJson(texto) {
    const t = String(texto).trim();
    const tentar = (s) => {
      try {
        return [JSON.parse(s)];
      } catch {
        return null;
      }
    };
    let r = tentar(t);
    if (r) return r;
    const cercas = t.match(/```[^\n`]*\n[\s\S]*?```/g);
    if (cercas && cercas.length === 1) {
      r = tentar(cercas[0].replace(/^```[^\n`]*\n/, '').replace(/```$/, ''));
      if (r) return r;
    }
    const a = t.search(/[{[]/);
    const b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    return a >= 0 && b > a ? tentar(t.slice(a, b + 1)) : null;
  }

  async function pedir(entrada, opc, comoJson) {
    if (opc !== undefined && (opc === null || typeof opc !== 'object' || Array.isArray(opc) || typeof opc.abort === 'function' || typeof opc.arrayBuffer === 'function')) throw falha('invalid_request', 'options precisa ser um objeto simples ({ onText, signal })');
    const o = opc || {};
    const sinal = o.signal;
    if (sinal != null && (typeof AbortSignal !== 'function' || !(sinal instanceof AbortSignal))) throw falha('invalid_request', 'signal precisa ser um AbortSignal (passe ctl.signal, não o controlador)');
    if (o.onText != null && typeof o.onText !== 'function') throw falha('invalid_request', 'onText precisa ser uma função');
    if (o.images != null) throw falha('images_unavailable', 'esta versão não manda imagens');
    if (o.tools != null) throw falha('tools_unavailable', 'esta versão não roda ferramentas');
    const contents = montarTurnos(entrada);
    await null; // a chamada só sai no próximo microtask: abortar no mesmo bloco não manda nada
    const cancelado = () => !!(sinal && sinal.aborted);
    if (cancelado()) throw falha('cancelled', 'cancelado antes de sair');
    const chave = lerChave();
    if (!chave) throw falha('not_granted', 'não há chave de IA guardada neste navegador');
    // O jogo é batalha de rima: xingamento e ameaça figurada entre os MCs fazem parte. Por isso o filtro de
    // "assédio" e de "conteúdo perigoso" só barra o que for grave; discurso de ódio segue no padrão.
    const safetySettings = [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
      { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
    ];
    const corpo = JSON.stringify(comoJson ? { contents, safetySettings, generationConfig: { responseMimeType: 'application/json' } } : { contents, safetySettings });
    const ctl = new AbortController();
    const abortar = () => ctl.abort();
    if (sinal) sinal.addEventListener('abort', abortar, { once: true });
    const prazo = setTimeout(abortar, PRAZO_IA_MS);
    try {
      const ordem = modeloBom ? [modeloBom, ...MODELOS.filter((m) => m !== modeloBom)] : MODELOS;
      let resp = null;
      let modelo = '';
      for (modelo of ordem) {
        try {
          resp = await W.fetch(GEMINI + modelo + ':generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: corpo, signal: ctl.signal, credentials: 'omit', cache: 'no-store' });
        } catch {
          throw cancelado() ? falha('cancelled', 'cancelado') : falha('upstream_error', 'a chamada pro Gemini não completou');
        }
        if (resp.status !== 404) break; // 404: este modelo não existe (mais) pra esta chave; tenta o próximo
      }
      if (!resp.ok) {
        const s = resp.status;
        throw falha(s === 400 || s === 401 || s === 403 ? 'not_granted' : s === 429 ? 'rate_limited' : 'upstream_error', 'Gemini respondeu HTTP ' + s);
      }
      modeloBom = modelo;
      let dados;
      try {
        dados = await resp.json();
      } catch {
        throw cancelado() ? falha('cancelled', 'cancelado') : falha('upstream_error', 'resposta do Gemini ilegível');
      }
      const cand = dados && dados.candidates && dados.candidates[0];
      const fim = cand && cand.finishReason;
      if ((dados && dados.promptFeedback && dados.promptFeedback.blockReason) || RECUSAS.has(fim)) throw falha('refused', 'o Gemini recusou este pedido');
      const partes = (cand && cand.content && cand.content.parts) || [];
      const texto = partes.map((p) => (p && typeof p.text === 'string' && !p.thought ? p.text : '')).join('');
      if (!texto.trim()) throw falha('empty_completion', 'o Gemini não escreveu nada');
      if (cancelado()) throw falha('cancelled', 'cancelado', { text: texto });
      if (o.onText) chamar(o.onText, { text: texto, delta: texto });
      return { text: texto, truncated: fim === 'MAX_TOKENS', modelTierApplied: 'default' };
    } finally {
      clearTimeout(prazo);
      if (sinal) sinal.removeEventListener('abort', abortar);
    }
  }

  const sample = Object.assign((entrada, opc) => pedir(entrada, opc, false), {
    async json(entrada, opc) {
      const r = await pedir(entrada, opc, true);
      const v = r.truncated ? null : lerJson(r.text);
      if (!v) throw falha('invalid_json', r.truncated ? 'a resposta foi cortada antes de fechar o JSON' : 'a resposta não trouxe um JSON legível', { text: r.text });
      return v[0];
    },
    limits: async () => ({ maxPromptBytes: MAX_PEDIDO }),
  });

  // ================================================================ window.claude
  W.claude = {
    web: true,
    /** Mesma chamada da plataforma: resolve a capacidade, ou null quando este navegador não tem. */
    use(nome) {
      let r = null;
      try {
        if (nome === 'room') r = pegarSala();
        else if (nome === 'dictation') r = pegarDitado();
        else if (nome === 'tts') r = pegarFala();
        else if (nome === 'sample') r = typeof W.fetch === 'function' && typeof AbortController === 'function' && temChaveIA() ? sample : null;
      } catch {
        r = null;
      }
      return Promise.resolve(r || null);
    },
    temChaveIA,
    guardarChaveIA,
    /** Só pros testes (tools/web): o codificador MQTT e as funções puras. */
    _interno: congelar({ mqtt, picar, escolherVoz, lerJson, peer: EU }),
  };
})();
