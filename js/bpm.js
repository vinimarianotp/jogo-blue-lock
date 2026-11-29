// bpm.js — descobre o BPM de um beat pelo som. Puro (sem DOM): roda no navegador e no Node (tools/bpm-lab.mjs).
//
// Passos: (1) curva de ataques da música; (2) autocorrelação, pra achar de quanto em quanto tempo o
// padrão se repete; (3) escolhe o tempo T que melhor explica as repetições em T, 2T, 4T e 8T
// (tempo, meio compasso, compasso, dois compassos); (4) ajuste fino numa grade de semicolcheias.
// O resultado fica entre 85 e 170 BPM: andamento lento vira o dobro (70 -> 140), que é a grade do medidor.

export function ataquesDaMusica(canais, sr, { pular = 5, janela = 60 } = {}) {
  const a = canais[0];
  const b = canais[1] || null;
  const ini = Math.min(Math.floor(sr * pular), Math.max(0, a.length - sr * 40));
  const fim = Math.min(a.length, ini + Math.floor(sr * janela));
  const passo = Math.max(1, Math.round(sr / 172)); // ~5,8 ms por quadro
  const n = Math.floor((fim - ini) / passo) - 2;
  if (n < 2000) return null; // menos de ~12 s de música
  const env = new Float32Array(n);
  let antes = 0;
  for (let i = 0; i < n; i++) {
    let soma = 0;
    const base = ini + i * passo;
    for (let k = 0; k < passo * 2; k += 2) {
      const v = b ? (a[base + k] + b[base + k]) * 0.5 : a[base + k];
      soma += v * v;
    }
    const e = Math.log(1e-7 + soma);
    env[i] = i ? Math.max(0, e - antes) : 0; // só as subidas (ataques)
    antes = e;
  }
  return { env, quadro: passo / sr };
}

export function bpmDosAtaques(env, quadro) {
  const n = env.length;
  let media = 0;
  for (let i = 0; i < n; i++) media += env[i];
  media /= n;
  const maxAtraso = Math.min(n - 2, Math.ceil(8 * (60 / 85) / quadro) + 2); // até 2 compassos do andamento mais lento
  const acf = new Float32Array(maxAtraso + 2);
  let zero = 0;
  for (let i = 0; i < n; i++) zero += (env[i] - media) ** 2;
  zero /= n;
  for (let atraso = 1; atraso <= maxAtraso + 1; atraso++) {
    let soma = 0;
    for (let i = 0; i + atraso < n; i++) soma += (env[i] - media) * (env[i + atraso] - media);
    acf[atraso] = soma / (n - atraso) / (zero || 1);
  }
  // pico local em volta de um atraso (a repetição nunca cai exatamente no quadro)
  const A = (atraso) => {
    let m = -1;
    const c = Math.round(atraso);
    for (let i = c - 2; i <= c + 2; i++) if (i >= 1 && i <= maxAtraso && acf[i] > m) m = acf[i];
    return m < 0 ? 0 : m;
  };
  let aprox = { n: -Infinity, bpm: 0 };
  for (let bpm = 85; bpm < 170; bpm += 0.25) {
    const P = 60 / bpm / quadro;
    // tempo, meio compasso, compasso e dois compassos; o compasso pesa mais, que é onde a música se repete
    const v = 0.6 * A(P) + A(2 * P) + 1.4 * A(4 * P) + 1.2 * A(8 * P);
    if (v > aprox.n) aprox = { n: v, bpm };
  }
  // ajuste fino: grade de semicolcheias perto do andamento achado
  const nota = (bpm, fase) => {
    const sub = 60 / bpm / 4 / quadro;
    let s = 0;
    let c = 0;
    for (let k = 0, pos = fase; pos < n - 2; k++, pos = fase + k * sub) {
      const i = Math.floor(pos);
      const f = pos - i;
      const peso = k % 4 === 0 ? 2 : k % 2 === 0 ? 1 : 0.5;
      s += (env[i] * (1 - f) + env[i + 1] * f) * peso;
      c += peso;
    }
    return c ? s / c : 0;
  };
  let melhor = { n: -1, bpm: aprox.bpm };
  for (let bpm = aprox.bpm * 0.988; bpm <= aprox.bpm * 1.012; bpm += 0.02) {
    const tempo = 60 / bpm / quadro;
    for (let f = 0; f < 32; f++) {
      const v = nota(bpm, (tempo * f) / 32);
      if (v > melhor.n) melhor = { n: v, bpm };
    }
  }
  return Math.round(melhor.bpm * 100) / 100;
}

/** canais: [Float32Array, Float32Array?] com o áudio; sr: taxa de amostragem. Devolve 0 se não der pra medir. */
export function medirBpmDoAudio(canais, sr) {
  try {
    const at = ataquesDaMusica(canais, sr);
    return at ? bpmDosAtaques(at.env, at.quadro) : 0;
  } catch {
    return 0;
  }
}
