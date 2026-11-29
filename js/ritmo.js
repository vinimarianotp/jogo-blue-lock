// ritmo.js — a voz está no beat?
//
// Mede, pelo microfone ao vivo, se os ataques das sílabas do MC caem sempre no
// mesmo ponto da batida. O horário absoluto não dá pra saber (a caixa de som e
// o microfone atrasam, e no Bluetooth atrasam muito), então NÃO medimos a
// distância até a grade: medimos a CONSTÂNCIA DA FASE. Cada ataque vira um
// ângulo dentro da subdivisão do beat (colcheia ou semicolcheia) e o tamanho
// do vetor médio R diz o quanto os ângulos concordam: 0 = espalhado, 1 = todo
// ataque no mesmo ponto, não importa qual atraso fixo exista no caminho.
//
// Módulo puro, sem imports. Onde não existe AudioContext (ou o fluxo não tem
// áudio) criarMedidorDeRitmo devolve null e nada lança erro.
//
// RELÓGIOS (como um ataque vira milissegundos de performance.now())
//  1. O som é contado em quadros do AudioContext: o ataque achado no quadro q
//     aconteceu em tCtx = q / sampleRate, o mesmo relógio de ctx.currentTime.
//  2. A grade do beat chega em performance.now() (`inicio` e `batida(tempo)`).
//     A cada leitura guardo a diferença d = performance.now() − ctx.currentTime·1000.
//     ctx.currentTime anda aos saltos (um buffer do aparelho por vez), então d
//     é um dente de serra; o MÍNIMO dos últimos 2 s é o ponto estável dele.
//     Logo: tPerf = tCtx·1000 + min(d). O mínimo deslizante também acompanha a
//     folga entre o relógio do som e o do sistema.
//  3. `batida(tempo)` corrige a grade: a mediana do erro das últimas batidas
//     (em relação à grade nominal inicio + k·60000/bpm) é descontada de cada
//     ataque. Sem batida(), vale a grade nominal.
//  Qualquer atraso CONSTANTE em 1, 2 ou 3 (latência do microfone, da saída, do
//  cancelador de eco, do setTimeout de quem chama batida) não muda o resultado.
//
// COMO O SOM É LIDO (sem AudioWorklet, que precisaria de outro arquivo ou de blob:)
//  microfone -> filtro da faixa da voz (150–4000 Hz, nós do WebAudio) -> AnalyserNode.
//  Um setInterval de 10 ms lê o analisador como se fosse uma fita: ele guarda os
//  últimos ~0,35 s, e a diferença de ctx.currentTime entre duas leituras diz quantas
//  amostras são novas. Assim o relógio da página pode atrasar (até ~0,35 s) sem perder
//  som, e a hora de cada ataque sai da contagem de amostras, não da hora da leitura.
//
// API: criarMedidorDeRitmo, encaixeDosAtaques, pausasDosAtaques, constanciaDosAtaques
//      (+ _criarDetector, para teste fora do navegador)

const TAU = Math.PI * 2;
const temJanela = typeof window !== 'undefined';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const agoraMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

const MIN_ATAQUES = 8; // menos que isso não dá pra falar de encaixe
const MARGEM_GRADE = 0.02; // a semicolcheia só leva se encaixar claramente melhor que a colcheia
const PAUSA_MS = 1000; // silêncio entre dois ataques que já conta como pausa

// ------------------------------------------------------------ contas puras

function tempos(lista) {
  const t = [];
  if (lista && typeof lista.length === 'number') for (let i = 0; i < lista.length; i++) if (Number.isFinite(lista[i])) t.push(Number(lista[i]));
  return t;
}

function mediana(v) {
  if (!v.length) return 0;
  const o = Array.from(v).sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** Tamanho do vetor médio dos ângulos 2π·x/periodo. */
function resultante(xs, periodo, origem = 0) {
  let c = 0;
  let s = 0;
  for (const x of xs) {
    const a = (TAU * (x - origem)) / periodo;
    c += Math.cos(a);
    s += Math.sin(a);
  }
  return xs.length ? Math.hypot(c, s) / xs.length : 0;
}

/** R que n ângulos sorteados dariam em média (Rayleigh): o "zero" da nota. */
const acaso = (n) => Math.sqrt(Math.PI / (4 * n));
const semAcaso = (r, n) => clamp((r - acaso(n)) / (1 - acaso(n)), 0, 1);

/**
 * Encaixe dos ataques (ms) na grade de um beat que tem um tempo em `inicioMs`.
 * Devolve { encaixe: 0..100 | null, grade: 8 | 16 | null, n } (+ r8 e r16, os R crus).
 * encaixe = 100·(R − acaso)/(1 − acaso), com R = o melhor entre colcheia e semicolcheia
 * e acaso = √(π/4n); null com menos de 8 ataques ou sem bpm.
 */
export function encaixeDosAtaques(temposMs, bpm, inicioMs = 0) {
  const t = tempos(temposMs);
  const n = t.length;
  const b = Number(bpm);
  if (!(b > 0) || !Number.isFinite(b) || n < MIN_ATAQUES) return { encaixe: null, grade: null, n };
  const tempo = 60000 / b;
  const origem = Number.isFinite(inicioMs) ? Number(inicioMs) : 0;
  const r8 = resultante(t, tempo / 2, origem);
  const r16 = resultante(t, tempo / 4, origem);
  // Quem cai na colcheia também cai na semicolcheia: no empate fica a grade mais larga.
  const grade = r16 > r8 + MARGEM_GRADE ? 16 : 8;
  return { encaixe: Math.round(100 * semAcaso(Math.max(r8, r16), n)), grade, n, r8, r16 };
}

/** Pausas longas (≥ 1 s) entre o primeiro e o último ataque: { pausas, maiorPausa (s, uma casa) }. */
export function pausasDosAtaques(temposMs) {
  const t = tempos(temposMs).sort((a, b) => a - b);
  let pausas = 0;
  let maior = 0;
  for (let i = 1; i < t.length; i++) {
    const vao = t[i] - t[i - 1];
    if (vao >= PAUSA_MS - 1e-6) {
      pausas += 1;
      if (vao > maior) maior = vao;
    }
  }
  return { pausas, maiorPausa: Math.round(maior / 100) / 10 };
}

/**
 * Regularidade dos intervalos entre ataques, 0..100, sem precisar do bpm: acha o
 * pulso da própria fala (mediana dos intervalos, ou metade dela) e mede o quanto
 * os intervalos são múltiplos inteiros desse pulso. Respiros longos ficam de fora.
 */
export function constanciaDosAtaques(temposMs) {
  const t = tempos(temposMs).sort((a, b) => a - b);
  const todos = [];
  for (let i = 1; i < t.length; i++) if (t[i] > t[i - 1]) todos.push(t[i] - t[i - 1]);
  if (todos.length < 4) return 0;
  const meio = mediana(todos);
  const v = todos.filter((x) => x <= meio * 4.5);
  if (v.length < 4) return 0;
  let melhor = 0;
  for (const div of [1, 2]) {
    let pulso = mediana(v) / div;
    for (let volta = 0; volta < 2; volta++) {
      // ajusta o pulso pelos múltiplos (mínimos quadrados): a mediana sozinha erra uns %
      let cima = 0;
      let baixo = 0;
      for (const x of v) {
        const k = Math.max(1, Math.round(x / pulso));
        cima += x * k;
        baixo += k * k;
      }
      pulso = cima / baixo;
    }
    melhor = Math.max(melhor, semAcaso(resultante(v, pulso), v.length));
  }
  return Math.round(100 * melhor);
}

// --------------------------------------------------- detector de ataques
//
// Recebe o som já filtrado na faixa da voz e devolve os ataques:
//  - energia em passos de 5 ms, somada em janelas de 20 ms (dois ciclos de uma voz grave);
//  - novidade = quanto o nível (dB) subiu em relação à janela anterior;
//  - limiar que se ajusta: mediana + k·MAD da novidade do último 1,5 s, entre 4 e 9 dB;
//  - a hora do ataque é o ponto da maior subida (em amplitude) nos 40 ms seguintes,
//    então um estalo fraco antes da vogal não rouba a marcação;
//  - no mínimo 90 ms entre dois ataques (um bem mais forte logo depois toma o lugar do fraco);
//  - se vier junto o som inteiro (sem filtro), só vale ataque em que a faixa da voz carrega
//    pelo menos ~3% da energia: bumbo e chimbal do beat vazando da caixa ficam de fora.

const PASSO_S = 0.005;
const JANELA = 4; // passos por janela de energia
const HIST = 300; // passos lembrados pro limiar (1,5 s)
const K_MAD = 3;
const SUBIDA_MIN = 4; // dB em 20 ms
const SUBIDA_MAX = 9;
const ESPERA = 8; // passos olhando pra frente antes de fechar um ataque (40 ms)
const INTERVALO_MIN_S = 0.09;
const PISO_DB = -55; // abaixo disso é silêncio ou chiado
const CHAO = 1e-7; // -70 dBFS: o log não despenca no silêncio digital
const TROCA_DB = 8;
const PARTE_MIN = 0.03; // -15 dB: fatia mínima da energia total que tem que estar na faixa da voz
const CORTE_DB = 20; // na conta final sai quem ficou tão abaixo das sílabas fortes (vazamento do beat)

/**
 * Detector puro (gancho de teste). alimentar(voz, inteiro, de, ate, quadro): `voz` é o som na faixa da voz,
 * `inteiro` o mesmo trecho sem filtro (ou null), `quadro` o índice absoluto de voz[de].
 */
export function _criarDetector(taxa, { aoAtaque, aoPasso } = {}) {
  const passo = Math.max(1, Math.round(taxa * PASSO_S));
  const energia = new Float64Array(JANELA);
  const energiaInteira = new Float64Array(JANELA);
  const nivelAnt = new Float64Array(JANELA);
  const ampAnt = new Float64Array(JANELA);
  const novidade = new Float32Array(HIST);
  const rascunho = new Float32Array(HIST);
  let soma = 0;
  let somaInteira = 0;
  let temInteiro = false;
  let cont = 0;
  let h = 0; // passos desde o último buraco
  let limiar = SUBIDA_MIN;
  let nivel = -100;
  let cand = null;
  let ultimo = null;

  function acharLimiar() {
    const n = Math.min(h + 1, HIST);
    if (n < 40) return SUBIDA_MIN;
    const v = rascunho.subarray(0, n);
    v.set(novidade.subarray(0, n));
    v.sort();
    const med = v[n >> 1];
    for (let i = 0; i < n; i++) v[i] = Math.abs(v[i] - med);
    v.sort();
    return clamp(med + K_MAD * v[n >> 1], SUBIDA_MIN, SUBIDA_MAX);
  }

  function fecharCandidato() {
    const c = cand;
    cand = null;
    if (c.parte < PARTE_MIN) return; // quase tudo fora da faixa da voz: é o beat, não o MC
    const t = c.t - (JANELA * passo) / taxa; // onde a subida começou
    if (ultimo && t - ultimo.t < INTERVALO_MIN_S) {
      if (c.pico > ultimo.pico + TROCA_DB) {
        ultimo = { t, pico: c.pico };
        if (aoAtaque) aoAtaque(t, c.pico, true);
      }
      return;
    }
    ultimo = { t, pico: c.pico };
    if (aoAtaque) aoAtaque(t, c.pico, false);
  }

  function fecharPasso(tFim) {
    const i = h % JANELA;
    energia[i] = soma / cont;
    energiaInteira[i] = somaInteira / cont;
    soma = 0;
    somaInteira = 0;
    cont = 0;
    let e = 0;
    let eInteira = 0;
    const cheios = Math.min(h + 1, JANELA);
    for (let k = 0; k < cheios; k++) {
      e += energia[k];
      eInteira += energiaInteira[k];
    }
    e /= cheios;
    const parte = temInteiro ? e / (eInteira / cheios + CHAO) : 1;
    const db = 10 * Math.log10(e + CHAO);
    const amp = Math.sqrt(e);
    const quente = h >= JANELA;
    const subiuDb = quente ? db - nivelAnt[i] : 0;
    const subiuAmp = quente ? amp - ampAnt[i] : 0;
    nivelAnt[i] = db;
    ampAnt[i] = amp;
    novidade[h % HIST] = subiuDb;
    if (h % 4 === 0) limiar = acharLimiar();
    nivel = db;
    if (aoPasso) aoPasso(db, tFim, parte);
    if (cand) {
      if (db > cand.pico) {
        cand.pico = db;
        cand.parte = parte;
      }
      if (subiuAmp > cand.sub) {
        cand.sub = subiuAmp;
        cand.t = tFim;
      }
      if (h - cand.h0 >= ESPERA) fecharCandidato();
    } else if (quente && subiuDb >= limiar && db >= PISO_DB) {
      cand = { h0: h, t: tFim, sub: subiuAmp, pico: db, parte };
    }
    h += 1;
  }

  return {
    passo,
    alimentar(voz, inteiro, de, ate, quadro) {
      temInteiro = !!inteiro;
      for (let k = de; k < ate; k++) {
        const x = voz[k];
        soma += x * x;
        if (inteiro) somaInteira += inteiro[k] * inteiro[k];
        if (++cont === passo) fecharPasso((quadro + (k - de) + 1) / taxa);
      }
    },
    /** Faltou um pedaço do som: esquece o que estava no meio pra não inventar ataque na emenda. */
    buraco() {
      soma = 0;
      somaInteira = 0;
      cont = 0;
      h = 0;
      cand = null;
      limiar = SUBIDA_MIN;
    },
    nivelDb: () => nivel,
    limiarDb: () => limiar,
  };
}

/** Tira os ataques muito abaixo das sílabas fortes. Devolve { lista, piso } (piso = chão de detecção em dB). */
function semVazamento(ataques) {
  if (ataques.length < 4) return { lista: ataques, piso: PISO_DB };
  const picos = ataques.map((a) => a.pico).sort((a, b) => a - b);
  const forte = picos[Math.floor(0.75 * (picos.length - 1))];
  const piso = Math.max(PISO_DB, forte - CORTE_DB);
  return { lista: ataques.filter((a) => a.pico >= piso), piso };
}

const nivelDeDb = (db) => clamp((db + 60) / 60, 0, 1);

// ------------------------------------------------------------- medidor

/**
 * Medidor ao vivo. ctx: AudioContext (se faltar, crio um e fecho no encerrar); fluxo: MediaStream do microfone.
 * `faixa` ([grave, agudo] em Hz, padrão 150–4000; null desliga o filtro) existe pra teste.
 * Devolve null onde não dá pra medir.
 */
export function criarMedidorDeRitmo({ ctx, fluxo, faixa = [150, 4000] } = {}) {
  let ac = null;
  let ctxMeu = false;
  try {
    const AC = temJanela && (window.AudioContext || window.webkitAudioContext);
    if (!AC || !fluxo || typeof fluxo.getAudioTracks !== 'function' || !fluxo.getAudioTracks().length) return null;
    ac = ctx || null;
    if (!ac) {
      ac = new AC({ latencyHint: 'interactive' });
      ctxMeu = true;
    }
    if (typeof ac.createMediaStreamSource !== 'function' || typeof ac.createAnalyser !== 'function' || ac.state === 'closed') throw new Error('sem nós');

    // microfone -> passa-alta 4ª ordem -> passa-baixa 4ª ordem -> analisador (não vai pra saída: ninguém se ouve)
    //          \-> analisador do som inteiro (pra saber que fatia da energia está na faixa da voz)
    const nos = [ac.createMediaStreamSource(fluxo)];
    const filtrado = Array.isArray(faixa) && faixa.length === 2;
    if (filtrado) {
      for (const [tipo, f] of [['highpass', faixa[0]], ['lowpass', faixa[1]]]) {
        for (const q of [0.5412, 1.3066]) {
          const filtro = ac.createBiquadFilter();
          filtro.type = tipo;
          filtro.frequency.value = f;
          filtro.Q.value = 20 * Math.log10(q); // as duas seções de um Butterworth de 4ª ordem (no WebAudio esse Q é em dB)
          nos.push(filtro);
        }
      }
    }
    const novoAnalisador = () => {
      const a = ac.createAnalyser();
      a.fftSize = 16384; // ~0,35 s guardados: a leitura pode atrasar isso sem perder som
      a.smoothingTimeConstant = 0;
      return a;
    };
    const analisador = novoAnalisador();
    nos.push(analisador);
    for (let i = 1; i < nos.length; i++) nos[i - 1].connect(nos[i]);
    const analisadorInteiro = filtrado ? novoAnalisador() : null;
    if (analisadorInteiro) {
      nos[0].connect(analisadorInteiro);
      nos.push(analisadorInteiro);
    }

    const taxa = ac.sampleRate;
    const N = analisador.fftSize;
    const amostras = new Float32Array(N);
    const inteiras = analisadorInteiro ? new Float32Array(N) : null;
    const bytes = typeof analisador.getFloatTimeDomainData === 'function' ? null : new Uint8Array(N);
    const lerDe = (a, destino) => {
      if (!bytes) return a.getFloatTimeDomainData(destino);
      a.getByteTimeDomainData(bytes); // navegador antigo: 8 bits dão pro gasto
      for (let i = 0; i < N; i++) destino[i] = (bytes[i] - 128) / 128;
    };
    const ler = () => {
      lerDe(analisador, amostras);
      if (analisadorInteiro) lerDe(analisadorInteiro, inteiras);
    };

    // --- relógio: quadros do contexto -> performance.now() (ver o topo do arquivo)
    let difs = []; // fila crescente de { p, d } pro mínimo deslizante
    let desloc = 0;
    const acertarRelogio = () => {
      const p = agoraMs();
      const d = p - ac.currentTime * 1000;
      while (difs.length && difs[difs.length - 1].d >= d) difs.pop();
      difs.push({ p, d });
      while (difs[0].p < p - 2000) difs.shift();
      desloc = difs[0].d;
    };

    // --- a medida em curso
    let medindo = false;
    let encerrado = false;
    let bpm = 0;
    let inicio = 0;
    let desvio = 0; // quanto a grade de verdade está adiantada/atrasada em relação à nominal (ms)
    let erros = [];
    let comeco = 0;
    let fim = 0;
    let ataques = []; // { t: ms de performance.now() já sem o desvio da grade, pico: dB }
    const niveis = new Uint32Array(91); // quantos passos com cara de voz em cada dB de -90 a 0
    let passos = 0; // passos medidos ao todo
    let congelado = null;

    let anteriorGuardado = false; // o último ataque do detector entrou nesta medida?
    const detector = _criarDetector(taxa, {
      aoAtaque(tCtx, pico, troca) {
        const t = tCtx * 1000 + desloc;
        const guardar = medindo && t >= comeco;
        if (guardar) {
          const a = { t: t - desvio, pico };
          if (troca && anteriorGuardado) ataques[ataques.length - 1] = a;
          else ataques.push(a);
        }
        anteriorGuardado = guardar;
      },
      aoPasso(db, _t, parte) {
        if (!medindo) return;
        passos += 1;
        if (parte >= PARTE_MIN) niveis[clamp(Math.round(db) + 90, 0, 90)] += 1;
      },
    });

    let ultimoQuadro = -1;
    let ultimaLeitura = 0;
    let buracos = 0;
    function amostrar() {
      if (encerrado) return;
      try {
        if (ac.state !== 'running') {
          // contexto parado: o relógio dele congela; recomeça a conta quando voltar
          difs = [];
          ultimoQuadro = -1;
          return;
        }
        const p = agoraMs();
        if (p - ultimaLeitura > 500) difs = [];
        ultimaLeitura = p;
        acertarRelogio();
        const quadro = Math.round(ac.currentTime * taxa);
        if (ultimoQuadro < 0) {
          ultimoQuadro = quadro;
          detector.buraco();
          return;
        }
        let novos = quadro - ultimoQuadro;
        if (novos <= 0) return;
        ler();
        if (novos > N) {
          // a leitura atrasou mais do que o analisador guarda: esse pedaço do som se perdeu
          buracos += 1;
          detector.buraco();
          novos = N;
        }
        // as `novos` últimas amostras do analisador são os quadros (quadro - novos) .. quadro
        detector.alimentar(amostras, inteiras, N - novos, N, quadro - novos);
        ultimoQuadro = quadro;
      } catch {
        /* contexto fechado por fora: fica quieto */
      }
    }

    const acordar = () => {
      try {
        if (ac.state === 'suspended') {
          const r = ac.resume();
          if (r && r.catch) r.catch(() => {});
        }
      } catch {
        /* fechado */
      }
    };
    acordar();
    // Contexto criado longe de um toque nasce parado em alguns navegadores: o próximo toque acorda
    // (no celular o que vale é o fim do toque, então escuto os dois).
    const gesto = () => acordar();
    const GESTOS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
    if (ctxMeu && typeof document !== 'undefined') for (const g of GESTOS) document.addEventListener(g, gesto, { capture: true, passive: true });
    const relogio = setInterval(amostrar, 10);

    /**
     * { ataques, encaixe: 0..100 | null (menos de 8 ataques ou sem bpm), porSegundo, grade: 8 | 16 | null,
     *   constancia: 0..100, pausas, maiorPausa (s), falando: 0..100 (% do tempo medido com voz acima do chão de detecção) }
     */
    function resultado() {
      if (congelado) return congelado;
      const { lista, piso } = semVazamento(ataques);
      const t = lista.map((a) => a.t);
      const n = t.length;
      const segundos = Math.max(0, ((medindo ? agoraMs() : fim) - comeco) / 1000);
      const { encaixe, grade } = encaixeDosAtaques(t, bpm, inicio);
      let comVoz = 0;
      for (let i = 0; i <= 90; i++) if (i - 90 >= piso) comVoz += niveis[i];
      return {
        ataques: n,
        encaixe,
        porSegundo: segundos > 0 ? Math.round((n / segundos) * 100) / 100 : 0,
        grade,
        constancia: constanciaDosAtaques(t),
        ...pausasDosAtaques(t),
        falando: passos ? Math.round((100 * comVoz) / passos) : 0,
      };
    }

    return {
      /** Começa uma medida. bpm do beat; inicio = performance.now() de um tempo qualquer do beat. */
      comecar({ bpm: b, inicio: i } = {}) {
        if (encerrado) return false;
        acordar();
        amostrar(); // o que já estava no ar fica fora da medida
        bpm = Number(b) > 0 && Number.isFinite(Number(b)) ? Number(b) : 0;
        comeco = agoraMs();
        inicio = Number.isFinite(i) ? Number(i) : comeco;
        desvio = 0;
        erros = [];
        ataques = [];
        anteriorGuardado = false;
        niveis.fill(0);
        passos = 0;
        fim = 0;
        congelado = null;
        medindo = true;
        return true;
      },
      /** Opcional: a cada tempo (semínima) do beat, com performance.now(). Segura a grade no lugar. */
      batida(tempo) {
        if (!medindo || !bpm) return;
        const t = Number.isFinite(tempo) ? Number(tempo) : agoraMs();
        const T = 60000 / bpm;
        const k = Math.round((t - inicio - desvio) / T);
        erros.push(t - (inicio + k * T));
        if (erros.length > 9) erros.shift();
        const novo = mediana(erros);
        // os ataques de antes da primeira batida entraram sem desconto: acerta agora
        if (erros.length === 1) for (const a of ataques) a.t -= novo;
        desvio = novo;
      },
      /** Fecha a medida e devolve o resultado (que fica guardado até o próximo comecar). */
      parar() {
        if (medindo) {
          amostrar();
          fim = agoraMs();
          medindo = false;
          congelado = resultado();
        }
        return resultado();
      },
      resultado,
      /** 0..1, nível da voz agora (pra um VU). */
      nivel() {
        if (encerrado) return 0;
        if (agoraMs() - ultimaLeitura > 8) amostrar();
        return nivelDeDb(detector.nivelDb());
      },
      /** Solta tudo. O fluxo do microfone é de quem chamou: não paro as faixas dele. */
      encerrar() {
        if (encerrado) return;
        if (medindo) {
          fim = agoraMs();
          medindo = false;
          congelado = resultado();
        }
        encerrado = true;
        clearInterval(relogio);
        if (typeof document !== 'undefined') for (const g of GESTOS) document.removeEventListener(g, gesto, { capture: true });
        for (const no of nos) {
          try {
            no.disconnect();
          } catch {
            /* já solto */
          }
        }
        if (ctxMeu) {
          try {
            const r = ac.close();
            if (r && r.catch) r.catch(() => {});
          } catch {
            /* já fechado */
          }
        }
      },
      /** Diagnóstico: os ataques que entram na conta (ms de performance.now(), já sem o desvio da grade) e o estado do relógio. */
      _ataques: () => semVazamento(ataques).lista.map((a) => ({ ...a })),
      _estado: () => ({ contexto: ac.state, taxa, desloc, desvio, limiar: detector.limiarDb(), meuContexto: ctxMeu, brutos: ataques.length, buracos }),
    };
  } catch {
    if (ctxMeu && ac) {
      try {
        ac.close();
      } catch {
        /* nada */
      }
    }
    return null;
  }
}
