// gravador.js — grava a VOZ do MC em cada vez, pra ela entrar no clipe da batalha.
// Só existe onde a página tem o microfone aberto (computador no Chrome; no celular, só no modo "voz ao vivo"
// ou "os dois"). A gravação fica na memória desta aba: não vai pra lugar nenhum, só pro clipe/vídeo que você fizer.

const TIPOS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
export const podeGravarVoz = () => typeof MediaRecorder === 'function';

export function criarGravador() {
  const prontas = new Map(); // chave da vez -> { blob, ms }
  let atual = null; // { k, rec, pedacos, inicio, fim: Promise }

  function parar() {
    const a = atual;
    atual = null;
    if (!a) return Promise.resolve(null);
    try {
      if (a.rec.state !== 'inactive') a.rec.stop();
    } catch {
      /* já parou */
    }
    return a.fim;
  }

  return {
    /** Começa a gravar a vez `k` a partir do fluxo do microfone. */
    comecar(k, fluxo) {
      if (!podeGravarVoz() || !fluxo || (atual && atual.k === k)) return false;
      parar();
      try {
        const tipo = TIPOS.find((t) => MediaRecorder.isTypeSupported(t)) || '';
        const rec = new MediaRecorder(fluxo, tipo ? { mimeType: tipo, audioBitsPerSecond: 64000 } : undefined);
        const a = { k, rec, pedacos: [], inicio: Date.now() };
        rec.ondataavailable = (e) => e.data && e.data.size && a.pedacos.push(e.data);
        a.fim = new Promise((ok) => {
          rec.onstop = () => {
            const blob = new Blob(a.pedacos, { type: rec.mimeType || tipo || 'audio/webm' });
            const g = blob.size > 2000 ? { blob, ms: Date.now() - a.inicio } : null;
            if (g) prontas.set(k, g);
            if (prontas.size > 24) prontas.delete(prontas.keys().next().value);
            ok(g);
          };
          rec.onerror = () => ok(null);
        });
        rec.start(1000);
        atual = a;
        return true;
      } catch {
        return false;
      }
    },
    parar,
    gravando: () => (atual ? atual.k : ''),
    /** A gravação de uma vez ({ blob, ms }) ou null. */
    pegar: (k) => prontas.get(k) || null,
    limpar() {
      parar();
      prontas.clear();
    },
  };
}

/**
 * Acha onde a voz começa e acaba dentro de uma gravação (corta o silêncio das pontas).
 * -> { inicio, fim } em segundos
 */
export function trechoComVoz(buf) {
  const d = buf.getChannelData(0);
  const taxa = buf.sampleRate;
  const janela = Math.floor(taxa * 0.05);
  let pico = 0;
  const niveis = [];
  for (let i = 0; i + janela <= d.length; i += janela) {
    let s = 0;
    for (let j = i; j < i + janela; j += 4) s += d[j] * d[j];
    const v = Math.sqrt(s / (janela / 4));
    niveis.push(v);
    if (v > pico) pico = v;
  }
  if (pico < 0.004) return { inicio: 0, fim: 0 }; // não tem voz
  const corte = Math.max(0.006, pico * 0.12);
  let a = 0;
  let b = niveis.length - 1;
  while (a < b && niveis[a] < corte) a++;
  while (b > a && niveis[b] < corte) b--;
  return { inicio: Math.max(0, a * 0.05 - 0.12), fim: Math.min(buf.duration, (b + 1) * 0.05 + 0.25) };
}
