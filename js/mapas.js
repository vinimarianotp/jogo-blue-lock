// mapas.js — o lugar da batalha, em PIXEL ART (cenário de fundo do palco).
// Módulo puro: sem imports e sem DOM. Cada mapa é desenhado numa grade de 240 x 100 "pixels" e vira um SVG
// (string). O mapa não é escolhido por ninguém: sai da semente da batalha, então a sala inteira vê o mesmo
// lugar, e a cada batalha o lugar muda.
//
//   MAPAS                         -> [{ id, nome, onde }]
//   mapaDaBatalha(semente, n)     -> { id, nome }   (n = número da batalha na sala: roda os mapas sem repetir)
//   mapaSVG(id)                   -> string SVG

const L = 240;
const A = 100;

export const MAPAS = [
  { id: 'favela', nome: 'Favela', onde: 'na favela' },
  { id: 'praca', nome: 'Praça', onde: 'na praça' },
  { id: 'estacao', nome: 'Estação', onde: 'na estação' },
  { id: 'viaduto', nome: 'Viaduto', onde: 'embaixo do viaduto' },
];

// ------------------------------------------------------------------ sorteio

function hash(texto) {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function sorteio(semente) {
  let a = hash(String(semente)) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** O mapa de uma batalha: a sala sorteia onde começa e depois roda os lugares, sem repetir em seguida. */
export function mapaDaBatalha(semente, n = 0) {
  return MAPAS[(hash(String(semente)) + (n | 0)) % MAPAS.length];
}

// ------------------------------------------------------------------ tela

function tela() {
  const c = new Array(L * A).fill(null);
  const t = { c };
  t.p = (x, y, cor) => {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && x < L && y >= 0 && y < A) c[y * L + x] = cor;
  };
  t.r = (x0, y0, x1, y1, cor) => {
    for (let y = Math.max(0, Math.round(y0)); y <= Math.min(A - 1, Math.round(y1)); y++) {
      for (let x = Math.max(0, Math.round(x0)); x <= Math.min(L - 1, Math.round(x1)); x++) c[y * L + x] = cor;
    }
  };
  t.h = (y, x0, x1, cor) => t.r(x0, y, x1, y, cor);
  t.v = (x, y0, y1, cor) => t.r(x, y0, x, y1, cor);
  t.cor = (x, y) => (x >= 0 && x < L && y >= 0 && y < A ? c[Math.round(y) * L + Math.round(x)] : null);
  return t;
}

/** Junta os pixels em retângulos (por cor) e devolve o SVG. */
function paraSVG(t) {
  const usado = new Uint8Array(L * A);
  const porCor = new Map();
  for (let y = 0; y < A; y++) {
    for (let x = 0; x < L; x++) {
      const i = y * L + x;
      const cor = t.c[i];
      if (!cor || usado[i]) continue;
      let w = 1;
      while (x + w < L && t.c[i + w] === cor && !usado[i + w]) w++;
      let h = 1;
      desce: while (y + h < A) {
        for (let k = 0; k < w; k++) {
          const j = (y + h) * L + x + k;
          if (t.c[j] !== cor || usado[j]) break desce;
        }
        h++;
      }
      for (let yy = 0; yy < h; yy++) for (let k = 0; k < w; k++) usado[(y + yy) * L + x + k] = 1;
      if (!porCor.has(cor)) porCor.set(cor, []);
      porCor.get(cor).push(`M${x} ${y}h${w}v${h}h-${w}z`);
    }
  }
  let corpo = '';
  for (const [cor, d] of porCor) corpo += `<path fill="${cor}" d="${d.join('')}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="mapa" viewBox="0 0 ${L} ${A}" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" aria-hidden="true">${corpo}</svg>`;
}

// ------------------------------------------------------------------ cores

const hex = (n) => n.toString(16).padStart(2, '0');
function misturar(a, b, q) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => hex(Math.round(v + (pb[i] - v) * q))).join('');
}

// ------------------------------------------------------------------ peças que se repetem

function ceu(t, faixas, ate) {
  const passo = (ate + 1) / faixas.length;
  faixas.forEach((cor, i) => t.r(0, Math.round(i * passo), L - 1, Math.round((i + 1) * passo), cor));
}

function estrelas(t, rnd, n, ate, cor = '#f6f1e7') {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(rnd() * L);
    const y = Math.floor(rnd() * ate);
    t.p(x, y, cor);
    if (rnd() > 0.82) t.p(x + 1, y, misturar(cor, '#000000', 0.4));
  }
}

function lua(t, cx, cy, r, cor = '#fff3c4') {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) t.p(cx + x, cy + y, x - y > r * 0.9 ? misturar(cor, '#8a7fb0', 0.35) : cor);
    }
  }
}

/** Linha de prédios ao fundo, com janelas acesas. */
function predios(t, rnd, { base, cor, janela, x0 = 0, x1 = L - 1, min = 12, max = 30, acesas = 0.3 }) {
  let x = x0;
  while (x <= x1) {
    const w = 8 + Math.floor(rnd() * 10);
    const h = min + Math.floor(rnd() * (max - min));
    t.r(x, base - h, x + w - 1, base, cor);
    t.v(x + w - 1, base - h, base, misturar(cor, '#000000', 0.25));
    if (rnd() > 0.6) t.r(x + 2, base - h - 3, x + 4, base - h - 1, cor); // caixa d'água / antena
    for (let wy = base - h + 3; wy < base - 2; wy += 4) {
      for (let wx = x + 2; wx < x + w - 2; wx += 3) {
        if (rnd() < acesas) t.r(wx, wy, wx, wy + 1, janela);
      }
    }
    x += w + (rnd() > 0.7 ? 1 : 0);
  }
}

/** Poste com luz quente e um halo em volta. */
function poste(t, x, base, altura, luz = '#ffd98a') {
  t.v(x, base - altura, base, '#2a2533');
  t.v(x + 1, base - altura, base, '#3b3547');
  t.h(base - altura, x - 3, x + 1, '#3b3547');
  t.r(x - 4, base - altura + 1, x - 2, base - altura + 2, luz);
  for (const [dx, dy] of [[-6, 1], [-5, 0], [-1, 0], [0, 1], [-5, 3], [-1, 3], [-3, 4], [-3, -1]]) {
    const c0 = t.cor(x + dx, base - altura + dy);
    if (c0) t.p(x + dx, base - altura + dy, misturar(c0, luz, 0.35));
  }
}

/** Fio com lampadinhas (ou bandeirinhas) fazendo barriga entre dois pontos. */
function varal(t, x0, y0, x1, y1, cores, { passo = 4, barriga = 5, bandeira = false, fio = '#15121c' } = {}) {
  const n = Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const q = i / n;
    const x = x0 + (x1 - x0) * q;
    const y = y0 + (y1 - y0) * q + Math.sin(q * Math.PI) * barriga;
    t.p(x, y, fio);
    if (i % passo === Math.floor(passo / 2)) {
      const cor = cores[Math.floor(i / passo) % cores.length];
      t.p(x, y + 1, cor);
      if (bandeira) {
        t.p(x + 1, y + 1, cor);
        t.p(x, y + 2, cor);
      }
    }
  }
}

function arvore(t, x, base, alt, rnd) {
  const tronco = '#3a2a22';
  const copa = ['#17402f', '#1f5a3d', '#2c7a4f'];
  t.r(x - 1, base - alt, x, base, tronco);
  t.v(x, base - alt, base, '#2a1e18');
  const r = 7 + Math.floor(rnd() * 3);
  const cy = base - alt - r + 3;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r - 2; dx <= r + 2; dx++) {
      const d = (dx * dx) / ((r + 2) * (r + 2)) + (dy * dy) / (r * r);
      if (d > 1) continue;
      const tom = dy < -r * 0.35 && dx < r * 0.3 ? 2 : dy > r * 0.4 || dx > r * 0.6 ? 0 : 1;
      t.p(x + dx, cy + dy, rnd() > 0.9 ? copa[Math.max(0, tom - 1)] : copa[tom]);
    }
  }
}

function grafite(t, rnd, x0, y0, x1, y1) {
  const tintas = ['#ff3d7f', '#25d0f5', '#ffd21f', '#3be38f', '#8b5cf6', '#ff7a1a', '#f6f1e7'];
  let x = x0;
  while (x < x1 - 3) {
    const w = 3 + Math.floor(rnd() * 4);
    const h = 3 + Math.floor(rnd() * Math.max(1, y1 - y0 - 3));
    const cor = tintas[Math.floor(rnd() * tintas.length)];
    const topo = y1 - h;
    t.r(x, topo, Math.min(x1, x + w - 1), y1, cor);
    t.h(topo, x, Math.min(x1, x + w - 1), misturar(cor, '#ffffff', 0.35));
    if (rnd() > 0.5) t.p(x + 1, topo + 1, '#15121c');
    x += w + 1;
  }
}

// ------------------------------------------------------------------ os mapas

function favela(t, rnd) {
  ceu(t, ['#150c2e', '#1e1040', '#2e1556', '#47206b', '#6d2b78', '#a04078', '#d9607a'], 62);
  estrelas(t, rnd, 46, 26);
  lua(t, 196, 13, 6);
  // morro: silhueta
  const topo = (x) => 44 - Math.sin((x / L) * Math.PI) * 16 - Math.sin((x / L) * Math.PI * 3 + 1) * 4;
  for (let x = 0; x < L; x++) t.v(x, topo(x), 88, '#1c1430');
  // casinhas, de trás (alto) pra frente (baixo)
  const paredes = ['#c66a3f', '#b8553a', '#2ba79a', '#e0a23c', '#d2507a', '#7a5fc4', '#d6cfbd', '#4a86cf', '#c9793f', '#8fbf5a'];
  for (let fileira = 0; fileira < 7; fileira++) {
    const escuro = 0.5 - fileira * 0.06; // as de trás ficam mais na sombra
    let x = -4 + Math.floor(rnd() * 6);
    while (x < L) {
      const w = 9 + Math.floor(rnd() * 7);
      const h = 7 + Math.floor(rnd() * 6);
      const chao = topo(x + w / 2) + 12 + fileira * 6 + Math.floor(rnd() * 3);
      if (chao > 90) {
        x += w + 1;
        continue;
      }
      const base = misturar(paredes[Math.floor(rnd() * paredes.length)], '#150c2e', escuro);
      const y0 = chao - h;
      t.r(x, y0, x + w - 1, chao, base);
      t.v(x + w - 1, y0, chao, misturar(base, '#000000', 0.3)); // lado na sombra
      t.h(y0, x - 1, x + w, misturar(base, '#000000', 0.45)); // laje
      t.h(y0 + 1, x, x + w - 1, misturar(base, '#ffffff', 0.12));
      // janelas e porta
      const acesa = '#ffd86b';
      const apagada = '#1a1228';
      for (let wx = x + 2; wx < x + w - 3; wx += 4) {
        const luz = rnd() < 0.45;
        t.r(wx, y0 + 3, wx + 1, y0 + 4, luz ? acesa : apagada);
        if (luz) t.p(wx, y0 + 3, '#fff3c4');
      }
      if (rnd() > 0.5) t.r(x + w - 4, chao - 3, x + w - 3, chao, apagada);
      // em cima da laje: caixa d'água azul, antena, varal
      const sorte = rnd();
      if (sorte < 0.32) {
        t.r(x + 2, y0 - 3, x + 5, y0 - 1, '#2f6fd0');
        t.h(y0 - 3, x + 2, x + 5, '#6fa6ee');
      } else if (sorte < 0.5) {
        t.v(x + 3, y0 - 5, y0 - 1, '#15121c');
        t.h(y0 - 5, x + 2, x + 4, '#15121c');
        t.h(y0 - 3, x + 2, x + 4, '#15121c');
      } else if (sorte < 0.62) {
        t.h(y0 - 2, x + 1, x + w - 2, '#15121c');
        for (let k = x + 2; k < x + w - 2; k += 2) t.p(k, y0 - 1, ['#f6f1e7', '#ff3d7f', '#25d0f5', '#ffd21f'][k % 4]);
      }
      x += w + (rnd() > 0.55 ? 1 : 0);
    }
  }
  // escadaria subindo o morro
  for (let i = 0; i < 26; i++) {
    t.h(86 - i, 108 + Math.floor(i / 2) + (i % 4 < 2 ? 0 : 1), 111 + Math.floor(i / 2) + (i % 4 < 2 ? 0 : 1), i % 2 ? '#8d86a3' : '#5e5773');
  }
  // postes de madeira, fiação e uma pipa no céu
  for (const x of [22, 214]) {
    t.r(x, 34, x + 1, 90, '#2a1e18');
    t.h(37, x - 4, x + 5, '#2a1e18');
  }
  varal(t, 18, 37, 219, 37, ['#ffd86b'], { passo: 9, barriga: 7 });
  varal(t, 27, 37, 210, 37, ['#15121c'], { passo: 99, barriga: 11 });
  // tênis pendurado no fio
  t.v(150, 46, 49, '#15121c');
  t.r(149, 50, 151, 51, '#f6f1e7');
  t.p(152, 51, '#ff3d7f');
  // pipa
  for (let d = 0; d <= 2; d++) {
    t.h(15 - d, 62 - (2 - d), 62 + (2 - d), '#ff3d7f');
    t.h(15 + d, 62 - (2 - d), 62 + (2 - d), '#25d0f5');
  }
  t.p(62, 15, '#ffd21f');
  for (let i = 0; i < 9; i++) t.p(63 + i, 18 + Math.round(Math.sin(i * 0.9) * 1.5) + i, '#f6f1e7');
  // rua de baixo
  t.r(0, 88, L - 1, A - 1, '#191322');
  t.h(88, 0, L - 1, '#3a3350');
  for (let x = 6; x < L; x += 22) t.h(94, x, x + 9, '#3a3350');
}

function praca(t, rnd) {
  ceu(t, ['#090c24', '#0d1233', '#121a45', '#18235a', '#20306e', '#2b3f85'], 66);
  estrelas(t, rnd, 60, 34);
  lua(t, 40, 12, 5, '#eaf2ff');
  predios(t, rnd, { base: 70, cor: '#0f1638', janela: '#ffd98a', min: 16, max: 40, acesas: 0.28 });
  predios(t, rnd, { base: 72, cor: '#16204d', janela: '#ffe9b0', min: 8, max: 24, acesas: 0.36 });
  // igrejinha da praça ao fundo
  const ig = 172;
  t.r(ig, 46, ig + 22, 72, '#d9d2c0');
  t.r(ig + 8, 30, ig + 14, 46, '#d9d2c0');
  for (let d = 0; d < 5; d++) t.h(29 - d, ig + 8 + d * 0.7, ig + 14 - d * 0.7, '#8a3b3b');
  t.v(ig + 11, 20, 24, '#f6f1e7');
  t.h(22, ig + 10, ig + 12, '#f6f1e7');
  t.r(ig + 10, 34, ig + 12, 38, '#ffd98a');
  t.r(ig + 9, 60, ig + 13, 72, '#4a2f24');
  t.h(46, ig - 1, ig + 23, '#8a3b3b');
  t.v(ig + 22, 46, 72, '#b3ab97');
  for (const x of [ig + 3, ig + 17]) t.r(x, 52, x + 2, 57, '#ffd98a');
  // chão de pedra portuguesa (ondas)
  t.r(0, 72, L - 1, A - 1, '#262338');
  for (let y = 74; y < A; y += 4) {
    for (let x = 0; x < L; x++) {
      if ((x + Math.round(Math.sin((x + y * 3) / 6) * 2) + y) % 8 < 3) t.p(x, y + Math.round(Math.sin(x / 5) * 1), '#3a3654');
    }
  }
  t.h(72, 0, L - 1, '#4a4568');
  // coreto no meio
  const cx = 120;
  t.r(cx - 22, 68, cx + 22, 74, '#8f8aa6');
  t.h(68, cx - 23, cx + 23, '#c9c4dc');
  t.r(cx - 20, 74, cx + 20, 76, '#5e5973');
  for (const x of [cx - 19, cx - 9, cx + 8, cx + 18]) {
    t.r(x, 48, x + 1, 68, '#e9e4d8');
    t.v(x + 1, 48, 68, '#b3ab97');
  }
  t.h(60, cx - 19, cx + 19, '#e9e4d8'); // gradil
  for (let x = cx - 18; x < cx + 19; x += 3) t.v(x, 60, 67, '#b3ab97');
  for (let d = 0; d < 9; d++) t.h(47 - d, cx - 24 + d * 2.4, cx + 24 - d * 2.4, d % 2 ? '#b8443f' : '#8a2f33');
  t.h(48, cx - 25, cx + 25, '#5e1f26');
  t.v(cx, 33, 38, '#e9e4d8');
  t.r(cx - 1, 31, cx + 1, 33, '#ffd21f');
  // árvores, postes, bandeirinhas e bancos
  for (const [x, alt] of [[26, 22], [66, 26], [150, 20], [222, 24]]) arvore(t, x, 78, alt, rnd);
  for (const x of [48, 96, 146, 200]) poste(t, x, 80, 30);
  varal(t, 44, 51, 92, 51, ['#ff3d7f', '#ffd21f', '#25d0f5', '#3be38f', '#f6f1e7'], { passo: 3, barriga: 5, bandeira: true });
  varal(t, 92, 51, 142, 51, ['#25d0f5', '#ff7a1a', '#ffd21f', '#ff3d7f', '#3be38f'], { passo: 3, barriga: 5, bandeira: true });
  varal(t, 142, 51, 196, 51, ['#ffd21f', '#3be38f', '#ff3d7f', '#f6f1e7', '#25d0f5'], { passo: 3, barriga: 5, bandeira: true });
  for (const x of [12, 204]) {
    t.r(x, 80, x + 16, 81, '#6b4a2e');
    t.r(x, 77, x + 16, 77, '#6b4a2e');
    t.v(x + 1, 77, 84, '#2a2533');
    t.v(x + 15, 77, 84, '#2a2533');
  }
}

function estacao(t, rnd) {
  ceu(t, ['#06131c', '#081c28', '#0b2735', '#0f3342', '#144250', '#1b5560'], 60);
  estrelas(t, rnd, 34, 22, '#cfe9f2');
  predios(t, rnd, { base: 64, cor: '#0a202b', janela: '#9fe3f5', min: 14, max: 36, acesas: 0.22 });
  predios(t, rnd, { base: 66, cor: '#0f2e3b', janela: '#ffe9a8', min: 6, max: 20, acesas: 0.3 });
  // elevado do trem
  t.r(0, 40, L - 1, 45, '#5b6272');
  t.h(40, 0, L - 1, '#8891a3');
  t.h(45, 0, L - 1, '#3b414d');
  for (let x = 14; x < L; x += 44) {
    t.r(x, 46, x + 5, 70, '#4a505e');
    t.v(x + 5, 46, 70, '#343944');
    t.r(x - 2, 46, x + 7, 47, '#5b6272');
  }
  // trem passando
  const tx = 52;
  for (let v = 0; v < 3; v++) {
    const x = tx + v * 46;
    t.r(x, 30, x + 43, 39, '#c2cad9');
    t.h(30, x + 1, x + 42, '#e6ebf4');
    t.r(x, 36, x + 43, 37, '#e5352b');
    t.h(39, x, x + 43, '#6b7385');
    for (let j = x + 3; j < x + 40; j += 7) {
      t.r(j, 32, j + 4, 34, '#ffe9a8');
      t.p(j, 32, '#fff8dc');
    }
    t.r(x + 20, 32, x + 22, 38, '#8891a3'); // porta
  }
  t.r(tx - 3, 33, tx - 1, 38, '#c2cad9');
  t.p(tx - 3, 36, '#fff3c4'); // farol
  // prédio da estação
  t.r(34, 56, 206, 86, '#17414f');
  t.h(56, 33, 207, '#2c7186');
  t.r(34, 57, 206, 58, '#0e2a34');
  for (let y = 61; y < 86; y += 4) t.h(y, 34, 206, '#123642'); // azulejo
  for (let x = 40; x < 206; x += 6) t.v(x, 59, 86, '#123642');
  // entradas (bocas de escada) com luz
  for (const x of [58, 164]) {
    t.r(x, 66, x + 18, 86, '#081820');
    t.r(x + 1, 66, x + 17, 67, '#fff3c4');
    for (let d = 0; d < 6; d++) t.h(84 - d * 3, x + 2 + d, x + 16 - d, '#1d4b5a');
    t.v(x - 1, 64, 86, '#2c7186');
    t.v(x + 19, 64, 86, '#2c7186');
  }
  // placa com o M
  t.r(108, 60, 132, 74, '#1756c4');
  t.r(109, 61, 131, 73, '#1f6ae6');
  const M = ['1...1', '11.11', '1.1.1', '1...1', '1...1'];
  M.forEach((linha, j) => [...linha].forEach((ch, i) => ch === '1' && t.r(115 + i * 2, 63 + j * 2, 116 + i * 2, 64 + j * 2, '#f6f1e7')));
  t.r(119, 75, 121, 86, '#3b414d');
  // lâmpadas da marquise e relógio
  for (let x = 38; x < 206; x += 12) {
    t.r(x, 59, x + 2, 59, '#fff3c4');
    const c0 = t.cor(x + 1, 60);
    if (c0) t.p(x + 1, 60, misturar(c0, '#fff3c4', 0.4));
  }
  t.r(146, 62, 152, 68, '#f6f1e7');
  t.v(149, 63, 65, '#15121c');
  t.h(65, 149, 151, '#15121c');
  // calçada com piso tátil amarelo
  t.r(0, 86, L - 1, A - 1, '#1c2530');
  t.h(86, 0, L - 1, '#3d4a59');
  for (let x = 0; x < L; x += 3) t.r(x, 91, x + 1, 92, '#e0b52a');
  for (const x of [20, 218]) poste(t, x, 88, 30, '#cfe9f2');
}

function viaduto(t, rnd) {
  ceu(t, ['#160c24', '#231031', '#3a153f', '#571c49', '#7e294f', '#b03f52', '#e06a4c'], 64);
  estrelas(t, rnd, 28, 16);
  predios(t, rnd, { base: 68, cor: '#1c0f2c', janela: '#ffb86b', min: 16, max: 38, acesas: 0.3 });
  predios(t, rnd, { base: 70, cor: '#2a1338', janela: '#ffd98a', min: 8, max: 22, acesas: 0.34 });
  // tabuleiro do viaduto
  const conc = '#54506a';
  t.r(0, 32, L - 1, 41, conc);
  t.h(32, 0, L - 1, '#7d7896');
  t.h(41, 0, L - 1, '#2f2c3d');
  t.r(0, 28, L - 1, 29, '#3b3850'); // mureta
  for (let x = 2; x < L; x += 6) t.v(x, 29, 31, '#3b3850');
  // arco por baixo e pilares
  for (let x = 0; x < L; x++) {
    const q = ((x + 52) % 104) / 104;
    const prof = Math.round(Math.sin(q * Math.PI) * 6);
    if (prof > 0) t.v(x, 42, 42 + (6 - prof), '#3f3b52');
    else t.v(x, 42, 48, '#3f3b52');
  }
  const pilares = [44, 148];
  for (const x of pilares) {
    t.r(x, 42, x + 20, 88, conc);
    t.v(x, 42, 88, '#7d7896');
    t.r(x + 16, 42, x + 20, 88, '#3f3b52');
    t.r(x - 3, 42, x + 23, 45, '#4a4660');
    grafite(t, rnd, x + 1, 58, x + 15, 86);
    // lambe-lambe
    t.r(x + 3, 49, x + 8, 55, '#f6f1e7');
    t.r(x + 4, 50, x + 7, 52, '#ff3d7f');
    t.h(54, x + 4, x + 7, '#15121c');
  }
  // luminárias penduradas embaixo do viaduto, com cone de luz
  for (const x of [20, 110, 214]) {
    t.v(x, 42, 47, '#15121c');
    t.r(x - 2, 48, x + 2, 49, '#ffe9a8');
    for (let d = 1; d <= 16; d++) {
      for (let k = -Math.floor(d / 2) - 1; k <= Math.floor(d / 2) + 1; k++) {
        const c0 = t.cor(x + k, 49 + d);
        if (c0 && (d + k) % 2 === 0) t.p(x + k, 49 + d, misturar(c0, '#ffe9a8', 0.16));
      }
    }
  }
  // ônibus passando em cima
  const bx = 150;
  t.r(bx, 20, bx + 34, 28, '#e0b52a');
  t.h(20, bx + 1, bx + 33, '#f4d35e');
  t.r(bx + 2, 22, bx + 30, 24, '#9fe3f5');
  for (let x = bx + 6; x < bx + 30; x += 6) t.v(x, 22, 24, '#e0b52a');
  t.r(bx, 26, bx + 34, 26, '#15121c');
  t.p(bx + 34, 25, '#fff3c4');
  t.p(bx, 25, '#e5352b');
  for (const x of [bx + 5, bx + 26]) t.r(x, 28, x + 3, 29, '#15121c');
  // muro grafitado ao fundo e asfalto
  t.r(70, 70, 143, 88, '#332f45');
  t.h(70, 70, 143, '#4a4660');
  grafite(t, rnd, 72, 74, 142, 87);
  t.r(0, 88, L - 1, A - 1, '#16131f');
  t.h(88, 0, L - 1, '#3b3850');
  for (let x = 4; x < L; x += 20) t.h(94, x, x + 9, '#e0b52a');
}

const DESENHOS = { favela, praca, estacao, viaduto };
const prontos = new Map();

/** SVG do mapa (o mesmo id dá sempre o mesmo desenho). */
export function mapaSVG(id) {
  const chave = DESENHOS[id] ? id : MAPAS[0].id;
  if (prontos.has(chave)) return prontos.get(chave);
  const t = tela();
  DESENHOS[chave](t, sorteio('mapa:' + chave));
  const svg = paraSVG(t);
  prontos.set(chave, svg);
  return svg;
}
