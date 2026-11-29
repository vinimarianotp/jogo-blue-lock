// avatar.js — a skin do MC em PIXEL ART (corpo inteiro, estilo joguinho 16-bit).
// Módulo puro: sem imports e sem DOM. Desenha numa grade de 32 x 40 "pixels" e
// devolve um SVG (string) com um <path> por cor.
//
//   avatarSVG(cfg, { mood, mic, flip, sticker, rosto, title })
//   encodeAvatar(cfg) -> código curto [a-z0-9]      decodeAvatar(str) -> cfg
//
// Camadas, de trás pra frente: fundo · cabelo de trás/capuz · pernas e tênis ·
// tronco · braços · corrente · cabeça · rosto · barba · óculos · cabelo da
// frente · chapéu · braço levantado e microfone. O contorno escuro é calculado
// no final, em volta da silhueta.

const L = 32; // largura da grade
const A = 40; // altura da grade
const TINTA = '#15131a';
const BRANCO = '#f6f1e7';
const OURO = '#ffd21f';

// ---------------------------------------------------------------- opções

const PELE = [
  ['t1', 'Tom 1', '#ffdfc4'], ['t2', 'Tom 2', '#f3c9a2'], ['t3', 'Tom 3', '#e5b081'], ['t4', 'Tom 4', '#d09668'],
  ['t5', 'Tom 5', '#b67a4c'], ['t6', 'Tom 6', '#96603a'], ['t7', 'Tom 7', '#74472b'], ['t8', 'Tom 8', '#53331f'],
];
const COR_CABELO = [
  ['preto', 'Preto', '#3a3546'], ['castanho', 'Castanho', '#6a4226'], ['loiro', 'Loiro', '#e6b84f'],
  ['platinado', 'Platinado', '#ede8dc'], ['ruivo', 'Ruivo', '#c8501f'], ['azul', 'Azul', '#2f7bff'],
  ['rosa', 'Rosa', '#ff5fa2'], ['verde', 'Verde', '#2ed47a'], ['roxo', 'Roxo', '#8b4de8'], ['grisalho', 'Grisalho', '#a19eac'],
];
const COR_ROUPA = [
  ['preto', 'Preto', '#3b3747'], ['branco', 'Branco', '#f4f1ea'], ['amarelo', 'Amarelo', '#ffd21f'],
  ['rosa', 'Rosa', '#ff3d7f'], ['ciano', 'Ciano', '#25d0f5'], ['vermelho', 'Vermelho', '#e5352b'],
  ['verde', 'Verde', '#27b36a'], ['roxo', 'Roxo', '#7b3fe4'], ['laranja', 'Laranja', '#ff7a1a'], ['azul', 'Azul', '#2a4bb8'],
];
const FUNDO = [
  ['nenhum', 'Sem fundo', 'transparent'], ['amarelo', 'Amarelo', '#ffd21f'], ['rosa', 'Rosa', '#ff3d7f'],
  ['ciano', 'Ciano', '#25d0f5'], ['verde', 'Verde', '#3be38f'], ['roxo', 'Roxo', '#8b5cf6'],
  ['laranja', 'Laranja', '#ff7a1a'], ['vermelho', 'Vermelho', '#f0442f'], ['papel', 'Papel', '#f5f0e6'],
];
const COR_CALCA = [
  ['jeans', 'Jeans', '#3f63ad'], ['preto', 'Preto', '#34303f'], ['cinza', 'Cinza', '#858294'], ['caqui', 'Cáqui', '#b99b62'],
  ['militar', 'Verde militar', '#5c7040'], ['branco', 'Branco', '#e9e4d8'], ['vinho', 'Vinho', '#8a2d49'], ['claro', 'Jeans claro', '#86b6e8'],
];
const COR_TENIS = [
  ['branco', 'Branco', '#f4f1ea'], ['preto', 'Preto', '#3b3747'], ['vermelho', 'Vermelho', '#e5352b'], ['amarelo', 'Amarelo', '#ffd21f'],
  ['azul', 'Azul', '#2f7bff'], ['verde', 'Verde', '#27b36a'], ['rosa', 'Rosa', '#ff3d7f'], ['laranja', 'Laranja', '#ff7a1a'],
];

const ops = (lista) => lista.map(([id, label, swatch]) => (swatch ? { id, label, swatch } : { id, label }));

// `zoom` diz pro editor qual recorte mostra melhor aquela peça nas miniaturas.
export const AVATAR_SLOTS = [
  { key: 'pele', label: 'Pele', type: 'cor', options: ops(PELE) },
  { key: 'cabelo', label: 'Cabelo', type: 'estilo', zoom: 'rosto', options: ops([
    ['dreadslongos', 'Dreads longos'], ['dreadscurtos', 'Dreads curtos'], ['dreadspresos', 'Dreads presos'],
    ['trancas', 'Tranças'], ['nago', 'Nagô'], ['blackpower', 'Black power'], ['cacheado', 'Cacheado'],
    ['crespo', 'Crespo curto'], ['degrade', 'Degradê'], ['raspado', 'Raspado'], ['lisocurto', 'Liso curto'],
    ['lisolongo', 'Liso longo'], ['moicano', 'Moicano'], ['puffs', 'Puffs'], ['careca', 'Careca'],
  ]) },
  { key: 'corCabelo', label: 'Cor do cabelo', type: 'cor', options: ops(COR_CABELO) },
  { key: 'barba', label: 'Barba', type: 'estilo', zoom: 'rosto', options: ops([
    ['nenhuma', 'Sem barba'], ['cavanhaque', 'Cavanhaque'], ['bigode', 'Bigode'], ['cheia', 'Barba cheia'], ['rala', 'Barba rala'],
  ]) },
  { key: 'olhos', label: 'Olhos', type: 'estilo', zoom: 'rosto', options: ops([
    ['normal', 'Normal'], ['serio', 'Sério'], ['marrento', 'Marrento'], ['feliz', 'Feliz'], ['pisca', 'Piscadinha'],
  ]) },
  { key: 'boca', label: 'Boca', type: 'estilo', zoom: 'rosto', options: ops([
    ['sorriso', 'Sorriso'], ['sorrisao', 'Sorrisão'], ['serio', 'Sério'], ['marra', 'De canto'], ['grillz', 'Grillz dourado'],
  ]) },
  { key: 'chapeu', label: 'Cabeça', type: 'estilo', zoom: 'rosto', options: ops([
    ['nenhum', 'Nada'], ['bone', 'Boné aba reta'], ['bonetras', 'Boné pra trás'], ['bucket', 'Bucket'],
    ['touca', 'Touca'], ['durag', 'Durag'], ['bandana', 'Bandana'], ['headphone', 'Headphone'],
  ]) },
  { key: 'oculos', label: 'Óculos', type: 'estilo', zoom: 'rosto', options: ops([
    ['nenhum', 'Sem óculos'], ['juliet', 'Juliet'], ['escuro', 'Escuro quadrado'], ['redondo', 'Redondo'], ['grau', 'De grau'],
  ]) },
  { key: 'roupa', label: 'Roupa', type: 'estilo', options: ops([
    ['camiseta', 'Camiseta'], ['moletom', 'Moletom com capuz'], ['jersey', 'Jersey de basquete'],
    ['time', 'Camisa de time'], ['bomber', 'Jaqueta bomber'], ['regata', 'Regata'],
  ]) },
  { key: 'corRoupa', label: 'Cor da roupa', type: 'cor', options: ops(COR_ROUPA) },
  { key: 'corrente', label: 'Corrente', type: 'estilo', options: ops([
    ['nenhuma', 'Sem corrente'], ['fina', 'Fina de ouro'], ['grossa', 'Grossa de ouro'], ['prata', 'Prata com pingente'],
  ]) },
  { key: 'brinco', label: 'Brinco', type: 'estilo', zoom: 'rosto', options: ops([
    ['nenhum', 'Sem brinco'], ['argola', 'Argola'], ['ponto', 'Ponto de luz'],
  ]) },
  { key: 'fundo', label: 'Fundo', type: 'cor', options: ops(FUNDO) },
  { key: 'calca', label: 'Calça', type: 'estilo', options: ops([
    ['jeans', 'Jeans'], ['jogger', 'Jogger'], ['bermuda', 'Bermuda'], ['cargo', 'Cargo'],
  ]) },
  { key: 'corCalca', label: 'Cor da calça', type: 'cor', options: ops(COR_CALCA) },
  { key: 'tenis', label: 'Tênis', type: 'cor', options: ops(COR_TENIS) },
];

const SLOT = Object.fromEntries(AVATAR_SLOTS.map((s) => [s.key, s]));
const corDe = (chave, id) => (SLOT[chave].options.find((o) => o.id === id) || SLOT[chave].options[0]).swatch;

// ---------------------------------------------------------------- config

export function defaultAvatar() {
  const cfg = {};
  for (const s of AVATAR_SLOTS) cfg[s.key] = s.options[0].id;
  Object.assign(cfg, { pele: 't5', barba: 'cavanhaque', roupa: 'moletom', corRoupa: 'amarelo', corrente: 'grossa', fundo: 'rosa' });
  return cfg;
}

const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';

export function decodeAvatar(str) {
  const cfg = defaultAvatar();
  if (typeof str !== 'string') return cfg;
  AVATAR_SLOTS.forEach((s, i) => {
    const c = str.charAt(i);
    const idx = c === '' ? -1 : B36.indexOf(c);
    if (idx >= 0 && idx < s.options.length) cfg[s.key] = s.options[idx].id;
  });
  return cfg;
}

function normalizar(cfg) {
  if (typeof cfg === 'string') return decodeAvatar(cfg);
  const out = defaultAvatar();
  if (cfg && typeof cfg === 'object') {
    for (const s of AVATAR_SLOTS) {
      const v = cfg[s.key];
      if (typeof v === 'string' && s.options.some((o) => o.id === v)) out[s.key] = v;
    }
  }
  return out;
}

export function encodeAvatar(cfg) {
  const c = normalizar(cfg);
  return AVATAR_SLOTS.map((s) => B36[Math.max(0, s.options.findIndex((o) => o.id === c[s.key]))]).join('');
}

function sortear(rand, pares) {
  let total = 0;
  for (const p of pares) total += p[1];
  let r = rand() * total;
  for (const p of pares) {
    r -= p[1];
    if (r < 0) return p[0];
  }
  return pares[pares.length - 1][0];
}
const qualquer = (rand, chave, menos = []) => {
  const ids = SLOT[chave].options.map((o) => o.id).filter((id) => !menos.includes(id));
  return ids[Math.floor(rand() * ids.length) % ids.length];
};

export function randomAvatar(rand = Math.random) {
  const cfg = defaultAvatar();
  cfg.pele = qualquer(rand, 'pele');
  cfg.cabelo = sortear(rand, SLOT.cabelo.options.map((o) => [o.id, o.id === 'careca' ? 0.4 : o.id.startsWith('dreads') ? 1.4 : 1]));
  cfg.corCabelo = sortear(rand, [['preto', 44], ['castanho', 18], ['loiro', 8], ['platinado', 6], ['ruivo', 5], ['azul', 4], ['rosa', 4], ['verde', 3], ['roxo', 4], ['grisalho', 4]]);
  cfg.barba = sortear(rand, [['nenhuma', 50], ['cavanhaque', 16], ['bigode', 8], ['cheia', 12], ['rala', 14]]);
  cfg.olhos = sortear(rand, [['normal', 34], ['serio', 20], ['marrento', 22], ['feliz', 14], ['pisca', 10]]);
  cfg.boca = sortear(rand, [['sorriso', 28], ['sorrisao', 22], ['serio', 16], ['marra', 20], ['grillz', 14]]);
  cfg.chapeu = sortear(rand, [['nenhum', 52], ['bone', 10], ['bonetras', 8], ['bucket', 7], ['touca', 7], ['durag', 5], ['bandana', 6], ['headphone', 5]]);
  cfg.oculos = sortear(rand, [['nenhum', 60], ['juliet', 14], ['escuro', 12], ['redondo', 7], ['grau', 7]]);
  cfg.roupa = qualquer(rand, 'roupa');
  cfg.corRoupa = qualquer(rand, 'corRoupa');
  cfg.corrente = sortear(rand, [['nenhuma', 38], ['fina', 20], ['grossa', 26], ['prata', 16]]);
  cfg.brinco = sortear(rand, [['nenhum', 62], ['argola', 22], ['ponto', 16]]);
  cfg.fundo = qualquer(rand, 'fundo', ['nenhum']);
  cfg.calca = sortear(rand, [['jeans', 40], ['jogger', 22], ['bermuda', 20], ['cargo', 18]]);
  cfg.corCalca = sortear(rand, [['jeans', 30], ['preto', 22], ['cinza', 10], ['caqui', 10], ['militar', 8], ['branco', 6], ['vinho', 4], ['claro', 10]]);
  cfg.tenis = qualquer(rand, 'tenis');
  // fundo e roupa da mesma cor somem um no outro
  if (corDe('fundo', cfg.fundo).toLowerCase() === corDe('corRoupa', cfg.corRoupa).toLowerCase()) cfg.fundo = cfg.fundo === 'ciano' ? 'rosa' : 'ciano';
  return cfg;
}

// ----------------------------------------------------------------- cores

const hex2 = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function misturar(a, b, t) {
  const x = rgb(a);
  const y = rgb(b);
  return '#' + hex2(x[0] + (y[0] - x[0]) * t) + hex2(x[1] + (y[1] - x[1]) * t) + hex2(x[2] + (y[2] - x[2]) * t);
}
/** Três tons de um material: b = base, s = sombra, l = luz. */
const tons = (h) => ({ b: h, s: misturar(h, '#1a1030', 0.3), l: misturar(h, '#ffffff', 0.34) });

// ------------------------------------------------------------------ grade

function novaGrade() {
  const g = { c: Array.from({ length: A }, () => new Array(L).fill(null)) };
  g.p = (x, y, cor) => {
    if (x >= 0 && x < L && y >= 0 && y < A) g.c[y][x] = cor;
  };
  g.h = (y, x0, x1, cor) => {
    for (let x = x0; x <= x1; x++) g.p(x, y, cor);
  };
  g.v = (x, y0, y1, cor) => {
    for (let y = y0; y <= y1; y++) g.p(x, y, cor);
  };
  g.r = (x0, y0, x1, y1, cor) => {
    for (let y = y0; y <= y1; y++) g.h(y, x0, x1, cor);
  };
  // versões espelhadas (o boneco é simétrico em volta do meio, entre x=15 e x=16)
  g.pp = (x, y, cor) => {
    g.p(x, y, cor);
    g.p(L - 1 - x, y, cor);
  };
  g.hh = (y, x0, x1, cor) => {
    g.h(y, x0, x1, cor);
    g.h(y, L - 1 - x1, L - 1 - x0, cor);
  };
  g.vv = (x, y0, y1, cor) => {
    g.v(x, y0, y1, cor);
    g.v(L - 1 - x, y0, y1, cor);
  };
  g.rr = (x0, y0, x1, y1, cor) => {
    g.r(x0, y0, x1, y1, cor);
    g.r(L - 1 - x1, y0, L - 1 - x0, y1, cor);
  };
  g.tem = (x, y) => x >= 0 && x < L && y >= 0 && y < A && g.c[y][x] !== null;
  return g;
}

// ------------------------------------------------------------------ corpo

function fundoDisco(g, cor) {
  const T = tons(cor);
  const cx = 15.5;
  const cy = 17;
  const r = 14.4;
  for (let y = 0; y < A; y++) {
    for (let x = 0; x < L; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > r) continue;
      // meia-lua mais escura embaixo, pra dar volume de adesivo
      g.p(x, y, Math.hypot(x - cx + 2, y - cy + 3) > r ? T.s : T.b);
    }
  }
}

function pernas(g, cfg, P) {
  const C = tons(corDe('corCalca', cfg.corCalca));
  const T = tons(corDe('tenis', cfg.tenis));
  // quadril
  g.r(12, 30, 19, 31, C.b);
  g.h(30, 12, 19, C.l);
  g.p(19, 31, C.s);
  const fim = cfg.calca === 'bermuda' ? 33 : 35;
  g.rr(12, 32, 14, fim, C.b);
  g.v(14, 32, fim, C.s);
  g.v(19, 32, fim, C.s);
  if (cfg.calca === 'jeans') {
    g.pp(13, 31, C.s); // bolsos
    g.hh(35, 12, 14, C.l); // barra dobrada
  } else if (cfg.calca === 'jogger') {
    g.vv(12, 30, 34, BRANCO); // listra lateral
    g.hh(35, 12, 14, C.s); // punho
  } else if (cfg.calca === 'bermuda') {
    g.hh(33, 12, 14, C.s);
    g.rr(12, 34, 14, 35, P.b); // canela
    g.v(14, 34, 35, P.s);
    g.v(19, 34, 35, P.s);
    g.hh(35, 12, 14, BRANCO); // meia
  } else if (cfg.calca === 'cargo') {
    g.pp(12, 32, C.l); // tampa do bolso
    g.vv(12, 33, 34, C.s);
    g.hh(35, 12, 14, C.s);
  }
  // tênis parrudo, sola branca
  g.rr(10, 36, 14, 37, T.b);
  g.hh(36, 10, 11, T.l);
  g.pp(13, 36, BRANCO); // cadarço
  g.pp(14, 37, T.s);
  g.hh(38, 10, 14, BRANCO);
  g.pp(14, 38, '#cfc8b8');
}

function tronco(g, cfg, P) {
  const R = tons(corDe('corRoupa', cfg.corRoupa));
  const estilo = cfg.roupa;
  const escura = '#2b2833';
  // capuz por trás do pescoço
  // (o tronco cobre x 12..19; os ombros, a linha y=20)
  g.h(19, 14, 17, P.s); // pescoço
  g.h(20, 10, 21, R.b);
  g.r(12, 21, 19, 29, R.b);
  g.v(19, 21, 29, R.s);
  g.h(29, 12, 19, R.s);
  g.v(12, 21, 27, R.l);
  if (estilo === 'camiseta') {
    g.h(20, 14, 17, P.b); // gola
    g.p(14, 21, R.s);
    g.p(17, 21, R.s);
  } else if (estilo === 'moletom') {
    g.h(20, 13, 18, R.s); // capuz caído
    g.v(14, 21, 23, BRANCO); // cordões
    g.v(17, 21, 22, BRANCO);
    g.h(28, 12, 19, R.s); // barra
    g.p(15, 26, R.s);
    g.p(16, 26, R.s); // bolso canguru (só a abertura)
  } else if (estilo === 'jersey') {
    g.h(20, 10, 21, P.b); // ombros de fora
    g.h(20, 12, 13, R.b);
    g.h(20, 18, 19, R.b);
    g.p(13, 21, BRANCO);
    g.p(18, 21, BRANCO);
    g.h(21, 14, 17, P.b);
    g.h(22, 14, 17, BRANCO); // debrum da gola
    // número 7
    g.h(24, 14, 17, BRANCO);
    g.p(17, 25, BRANCO);
    g.p(16, 26, BRANCO);
    g.p(16, 27, BRANCO);
    g.h(29, 12, 19, BRANCO);
  } else if (estilo === 'time') {
    for (let x = 12; x <= 19; x++) if (((x - 12) >> 1) % 2) g.v(x, 21, 29, BRANCO);
    g.v(19, 21, 29, misturar(BRANCO, '#1a1030', 0.25));
    g.h(20, 14, 17, P.b);
    g.p(14, 20, escura);
    g.p(17, 20, escura);
    g.p(15, 21, escura);
    g.p(16, 21, escura); // gola em V
  } else if (estilo === 'bomber') {
    g.h(20, 13, 18, escura);
    g.h(20, 15, 16, P.b);
    g.v(16, 21, 28, misturar(R.b, '#ffffff', 0.55)); // zíper
    g.v(15, 21, 28, R.s);
    for (let x = 12; x <= 19; x++) g.p(x, 29, x % 2 ? escura : '#4a4658'); // barra canelada
  } else if (estilo === 'regata') {
    g.h(20, 10, 21, P.b);
    g.h(20, 13, 14, R.b);
    g.h(20, 17, 18, R.b);
    g.h(21, 15, 16, P.b);
    g.p(12, 21, P.s);
    g.p(19, 21, P.s);
  }
  return R;
}

/** Quanto do braço a manga cobre: 0 = sem manga, 1 = curta, 2 = longa. */
const mangaDe = (roupa) => (roupa === 'moletom' || roupa === 'bomber' ? 2 : roupa === 'jersey' || roupa === 'regata' ? 0 : 1);

function bracoParado(g, lado, cfg, P, R) {
  // lado: 0 = esquerda da tela, 1 = direita
  const x0 = lado ? 20 : 9;
  const manga = mangaDe(cfg.roupa);
  const dentro = lado ? x0 : x0 + 2;
  for (let y = 21; y <= 27; y++) {
    const pano = manga === 2 || (manga === 1 && y <= 23);
    const T = pano ? R : P;
    g.h(y, x0, x0 + 2, T.b);
    g.p(dentro, y, T.s);
  }
  if (manga === 2) g.h(27, x0, x0 + 2, cfg.roupa === 'bomber' ? '#2b2833' : R.s); // punho
  if (manga === 1) g.h(23, x0, x0 + 2, R.s);
  g.r(x0, 28, x0 + 2, 29, P.b); // mão
  g.h(29, x0, x0 + 2, P.s);
}

function microfone(g, x, y) {
  // cabeça prateada 3x3 em (x, y) e cabo descendo pra direita
  g.r(x, y, x + 2, y + 2, '#b9bcc9');
  g.p(x, y, '#ffffff');
  g.p(x + 1, y + 1, '#8a8d9c');
  g.p(x + 2, y + 2, '#8a8d9c');
  g.p(x + 2, y, '#d9dbe4');
  g.p(x, y + 2, '#d9dbe4');
}

function bracoComMic(g, cfg, P, R) {
  // braço direito dobrado, mão na altura da boca
  const manga = mangaDe(cfg.roupa);
  const cima = manga >= 1 ? R : P;
  const baixo = manga === 2 ? R : P;
  g.r(20, 21, 22, 23, cima.b);
  g.h(23, 20, 22, cima.s);
  g.r(22, 19, 24, 22, baixo.b); // antebraço subindo
  g.v(24, 19, 23, baixo.s);
  g.p(23, 23, baixo.s);
  if (manga === 2) g.h(19, 22, 24, cfg.roupa === 'bomber' ? '#2b2833' : R.s);
  g.r(21, 16, 23, 18, P.b); // mão
  g.h(18, 21, 23, P.s);
  g.p(21, 17, P.s); // dedos fechados
  g.p(22, 15, '#2b2833'); // cabo
  g.p(21, 15, '#2b2833');
  microfone(g, 19, 13);
}

function bracoPraCima(g, lado, cfg, P, R, comMic) {
  const manga = mangaDe(cfg.roupa);
  const x0 = lado ? 23 : 6;
  const ombro = lado ? 20 : 9;
  const pano = manga >= 1 ? R : P;
  g.r(ombro, 19, ombro + 2, 21, pano.b);
  for (let y = 13; y <= 20; y++) {
    const T = manga === 2 || (manga === 1 && y >= 18) ? R : P;
    g.h(y, x0, x0 + 2, T.b);
    g.p(lado ? x0 : x0 + 2, y, T.s);
  }
  if (manga === 2) g.h(13, x0, x0 + 2, cfg.roupa === 'bomber' ? '#2b2833' : R.s);
  g.r(x0, 10, x0 + 2, 12, P.b); // punho fechado
  g.h(12, x0, x0 + 2, P.s);
  g.p(x0 + 1, 10, P.l);
  if (comMic && lado) {
    g.p(x0 + 1, 9, '#2b2833');
    microfone(g, x0, 6);
  }
}

function corrente(g, tipo) {
  if (tipo === 'nenhuma') return;
  const prata = tipo === 'prata';
  const cor = prata ? '#cfd3dc' : OURO;
  const luz = prata ? '#ffffff' : '#fff3a0';
  const som = prata ? '#8a8fa0' : '#c98f00';
  const elos = [[13, 21], [14, 22], [15, 23], [16, 23], [17, 22], [18, 21]];
  for (const [x, y] of elos) g.p(x, y, cor);
  g.p(14, 22, luz);
  if (tipo === 'grossa') {
    for (const [x, y] of elos) g.p(x, y + 1, (x + y) % 2 ? som : cor);
    g.p(13, 20, cor);
    g.p(18, 20, cor);
    g.p(15, 23, luz);
  }
  if (prata) {
    g.r(15, 24, 16, 25, '#25d0f5'); // pingente
    g.p(15, 24, '#ffffff');
    g.p(16, 25, '#1593b3');
  }
}

function cabeca(g, cfg, P) {
  g.h(5, 11, 20, P.b);
  g.h(6, 10, 21, P.b);
  g.r(9, 7, 22, 16, P.b);
  g.h(17, 10, 21, P.b);
  g.h(18, 11, 20, P.s);
  g.v(22, 8, 16, P.s);
  g.p(21, 17, P.s);
  g.p(10, 17, P.b);
  // orelhas
  g.v(8, 11, 13, P.b);
  g.v(23, 11, 13, P.s);
  if (cfg.cabelo === 'careca' && !COBRE.includes(cfg.chapeu)) {
    g.p(12, 6, P.l);
    g.p(13, 6, P.l);
    g.p(11, 7, P.l);
  }
  if (cfg.brinco === 'argola') {
    g.p(8, 14, OURO);
    g.p(7, 15, OURO);
    g.p(8, 16, OURO);
    g.p(23, 14, OURO);
    g.p(24, 15, OURO);
    g.p(23, 16, OURO);
  } else if (cfg.brinco === 'ponto') {
    g.p(8, 14, '#ffffff');
    g.p(23, 14, '#9be8ff');
  }
}

function rosto(g, cfg, P, H, mood) {
  const escuro = TINTA;
  const sobr = misturar(P.b, '#1a1030', 0.55);
  const semOlhos = cfg.oculos === 'juliet' || cfg.oculos === 'escuro';
  // bochecha
  const rubor = misturar(P.b, '#ff5a6e', 0.38);
  g.hh(14, 10, 11, rubor);
  // nariz
  g.p(15, 13, P.s);
  g.p(16, 13, P.s);

  let olhos = cfg.olhos;
  if (mood === 'vitoria') olhos = 'feliz';
  const arco = (x) => {
    g.p(x, 12, escuro);
    g.p(x + 1, 11, escuro);
    g.p(x + 2, 11, escuro);
    g.p(x + 3, 12, escuro);
  };
  const bolinha = (x, alto = 3) => {
    g.r(x, 13 - alto, x + 1, 12, escuro);
    g.p(x, 13 - alto, '#ffffff');
  };
  if (!semOlhos) {
    if (olhos === 'feliz') {
      arco(11);
      arco(17);
    } else if (olhos === 'pisca') {
      bolinha(12);
      arco(17);
    } else if (olhos === 'marrento') {
      g.h(11, 11, 13, escuro);
      g.h(11, 18, 20, escuro);
      g.p(12, 12, escuro);
      g.p(19, 12, escuro);
      g.h(10, 11, 13, P.s); // pálpebra caída
      g.h(10, 18, 20, P.s);
    } else if (olhos === 'serio') {
      bolinha(12, 2);
      bolinha(18, 2);
    } else {
      bolinha(12);
      bolinha(18);
    }
  }
  // sobrancelhas
  if (mood === 'derrota') {
    g.p(11, 9, sobr); g.p(12, 9, sobr); g.p(13, 8, sobr);
    g.p(20, 9, sobr); g.p(19, 9, sobr); g.p(18, 8, sobr);
  } else if (olhos === 'marrento') {
    g.p(11, 8, sobr); g.p(12, 9, sobr); g.p(13, 9, sobr);
    g.p(20, 8, sobr); g.p(19, 9, sobr); g.p(18, 9, sobr);
  } else if (olhos === 'serio') {
    g.h(9, 11, 14, sobr);
    g.h(9, 17, 20, sobr);
  } else if (olhos !== 'feliz') {
    g.h(8, 11, 13, sobr);
    g.h(8, 18, 20, sobr);
  } else {
    g.h(9, 11, 13, sobr);
    g.h(9, 18, 20, sobr);
  }

  // barba (antes da boca)
  const B = cfg.barba;
  if (B === 'cavanhaque') {
    g.h(14, 13, 18, H.b);
    g.h(17, 13, 18, H.b);
    g.h(18, 12, 19, H.s);
    g.p(13, 16, H.b);
    g.p(18, 16, H.b);
  } else if (B === 'bigode') {
    g.h(14, 12, 19, H.b);
    g.p(12, 15, H.b);
    g.p(19, 15, H.b);
  } else if (B === 'cheia') {
    for (let y = 13; y <= 18; y++) {
      for (let x = 9; x <= 22; x++) {
        const lateral = x <= 11 || x >= 20;
        if (g.tem(x, y) && (lateral || y >= 17 || y === 14)) g.p(x, y, y >= 18 || x >= 21 ? H.s : H.b);
      }
    }
    g.v(12, 15, 16, H.b);
    g.v(19, 15, 16, H.b);
    g.h(19, 12, 19, H.s);
    g.hh(14, 10, 11, H.b);
  } else if (B === 'rala') {
    const ponto = misturar(P.b, H.b, 0.42);
    for (let y = 14; y <= 18; y++) {
      for (let x = 9; x <= 22; x++) {
        if (g.tem(x, y) && (x + y) % 2 === 0 && (x <= 12 || x >= 19 || y >= 17)) g.p(x, y, ponto);
      }
    }
  }

  // boca
  let boca = cfg.boca;
  if (mood === 'hype' || mood === 'vitoria') boca = boca === 'grillz' ? 'grillz' : 'sorrisao';
  const vinho = '#6e1c2b';
  if (mood === 'rimando') {
    g.h(15, 14, 17, boca === 'grillz' ? OURO : '#ffffff');
    g.h(16, 14, 17, vinho);
    g.h(17, 14, 17, vinho);
    g.h(17, 15, 16, '#e8607a'); // língua
    g.p(13, 15, escuro);
    g.p(18, 15, escuro);
  } else if (mood === 'derrota') {
    g.p(14, 17, escuro);
    g.p(15, 16, escuro);
    g.p(16, 16, escuro);
    g.p(17, 17, escuro);
  } else if (boca === 'sorrisao' || boca === 'grillz') {
    g.h(15, 13, 18, escuro);
    g.h(16, 14, 17, boca === 'grillz' ? OURO : '#ffffff');
    if (boca === 'grillz') g.p(15, 16, '#fff3a0');
    g.h(17, 14, 17, escuro);
  } else if (boca === 'serio') {
    g.h(16, 14, 17, escuro);
  } else if (boca === 'marra') {
    g.h(16, 14, 16, escuro);
    g.p(17, 15, escuro);
    g.p(18, 15, escuro);
  } else {
    g.h(16, 14, 17, escuro);
    g.p(13, 15, escuro);
    g.p(18, 15, escuro);
  }
  if (mood === 'derrota') {
    g.p(24, 7, '#bfefff');
    g.p(24, 8, '#7fd6f5');
    g.p(24, 9, '#7fd6f5');
  }
}

function oculos(g, tipo) {
  if (tipo === 'nenhum') return;
  if (tipo === 'juliet') {
    const aro = '#d9dbe4';
    g.h(10, 9, 22, aro);
    g.rr(10, 11, 14, 12, '#25d0f5');
    g.hh(12, 10, 14, '#ff5fa2');
    g.pp(10, 11, '#bff3ff');
    g.pp(14, 12, '#b83a78');
    g.p(15, 11, aro);
    g.p(16, 11, aro);
    g.pp(10, 13, aro);
    g.pp(8, 10, aro);
  } else if (tipo === 'escuro') {
    g.h(10, 9, 22, TINTA);
    g.rr(10, 11, 14, 12, '#23202b');
    g.pp(11, 11, '#6f6a80');
    g.pp(8, 10, TINTA);
  } else {
    const redondo = tipo === 'redondo';
    const aro = redondo ? OURO : '#2b2833';
    // aros em volta dos olhos (o olho continua aparecendo)
    g.hh(9, 11, 14, aro);
    g.hh(13, 11, 14, aro);
    g.vv(10, 10, 12, aro);
    g.vv(15, 10, 12, aro);
    if (!redondo) {
      g.pp(10, 9, aro);
      g.pp(10, 13, aro);
      g.pp(15, 9, aro);
      g.pp(15, 13, aro);
    }
    g.pp(9, 10, aro); // haste
    g.pp(8, 10, aro);
  }
}

// ----------------------------------------------------------------- cabelo

const COBRE = ['bone', 'bonetras', 'bucket', 'touca', 'durag']; // chapéus que escondem o topo da cabeça

function calota(g, H) {
  g.h(3, 11, 20, H.b);
  g.h(4, 10, 21, H.b);
  g.r(8, 5, 23, 7, H.b);
  g.h(7, 17, 23, H.s);
  g.p(23, 6, H.s);
  g.h(4, 12, 14, H.l);
  g.p(11, 5, H.l);
}

const costeleta = (g, H) => {
  g.pp(9, 8, H.b);
  g.pp(9, 9, H.s);
};

/** Uma mecha (dread ou trança) descendo de y0 a y1. */
function mecha(g, x, y0, y1, H, larg = 2, conta = null) {
  for (let y = y0; y <= y1; y++) {
    const cor = (y - y0) % 3 === 2 ? H.s : H.b;
    g.h(y, x, x + larg - 1, cor);
    if (larg > 1 && (y - y0) % 3 === 0) g.p(x, y, H.l);
  }
  if (conta) g.h(y1, x, x + larg - 1, conta);
}
const mechas = (g, x, y0, y1, H, larg = 2, conta = null) => {
  mecha(g, x, y0, y1, H, larg, conta);
  mecha(g, L - x - larg, y0, y1, H, larg, conta);
};

function disco(g, cx, cy, r, H, textura = true) {
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (y < 1 || Math.hypot(x - cx, y - cy) > r) continue;
      let cor = H.b;
      if (textura) {
        const k = (x * 7 + y * 13) % 11;
        if (k === 0) cor = H.l;
        else if (k === 5 || k === 8) cor = H.s;
      }
      g.p(x, y, cor);
    }
  }
}

const CABELO = {
  careca: {},
  raspado: {
    frente(g, H, P) {
      const a = misturar(P.b, H.b, 0.72);
      const b = misturar(P.b, H.b, 0.5);
      g.h(5, 11, 20, a);
      g.h(6, 10, 21, a);
      g.h(7, 9, 22, b);
      g.pp(9, 8, b);
    },
  },
  degrade: {
    frente(g, H, P) {
      g.h(2, 12, 19, H.b);
      g.h(3, 11, 20, H.b);
      g.r(10, 4, 21, 6, H.b);
      g.h(3, 12, 14, H.l);
      g.h(6, 16, 21, H.s);
      const meio = misturar(P.b, H.b, 0.55);
      g.pp(9, 5, H.b);
      g.vv(9, 6, 7, meio);
      g.h(7, 10, 21, meio);
      g.pp(9, 8, misturar(P.b, H.b, 0.3));
    },
    lados: costeleta,
  },
  crespo: {
    frente(g, H) {
      calota(g, H);
      g.h(2, 12, 13, H.b);
      g.h(2, 15, 16, H.b);
      g.h(2, 18, 19, H.b);
      for (const [x, y] of [[11, 6], [14, 5], [17, 6], [20, 5], [13, 3], [18, 4], [22, 6], [9, 6]]) g.p(x, y, H.l);
      for (const [x, y] of [[12, 7], [15, 6], [19, 7], [16, 4], [10, 5]]) g.p(x, y, H.s);
      costeleta(g, H);
    },
    lados: costeleta,
  },
  blackpower: {
    tras(g, H) {
      disco(g, 15.5, 9, 9.6, H);
    },
    frente(g, H) {
      for (let y = 1; y <= 7; y++) {
        for (let x = 6; x <= 25; x++) {
          if (Math.hypot(x - 15.5, y - 9) > 9.6) continue;
          const k = (x * 7 + y * 13) % 11;
          g.p(x, y, k === 0 ? H.l : k === 5 || k === 8 ? H.s : H.b);
        }
      }
      g.vv(8, 8, 9, H.b);
    },
    lados(g, H) {
      disco(g, 7.5, 10.5, 2.6, H);
      disco(g, 23.5, 10.5, 2.6, H);
    },
  },
  cacheado: {
    tras(g, H) {
      disco(g, 15.5, 8, 8.2, H);
      disco(g, 8, 12, 2.4, H);
      disco(g, 23, 12, 2.4, H);
    },
    frente(g, H) {
      for (let y = 1; y <= 7; y++) {
        for (let x = 7; x <= 24; x++) {
          if (Math.hypot(x - 15.5, y - 8) > 8.2) continue;
          const k = (x * 5 + y * 9) % 7;
          g.p(x, y, k === 0 ? H.l : k === 3 ? H.s : H.b);
        }
      }
      // cachos caindo na testa
      g.p(11, 8, H.b);
      g.p(14, 8, H.b);
      g.p(18, 8, H.b);
      g.p(21, 8, H.s);
    },
    lados(g, H) {
      disco(g, 7.6, 11, 2.4, H);
      disco(g, 23.4, 11, 2.4, H);
    },
  },
  puffs: {
    tras(g, H) {
      disco(g, 8.5, 3.6, 3.3, H);
      disco(g, 22.5, 3.6, 3.3, H);
    },
    frente(g, H, P) {
      calota(g, H);
      g.v(15, 3, 6, misturar(P.b, H.b, 0.45)); // risca no meio
      disco(g, 8.5, 3.6, 3.3, H);
      disco(g, 22.5, 3.6, 3.3, H);
      g.pp(11, 5, OURO); // xuxinha
    },
    lados: costeleta,
  },
  moicano: {
    frente(g, H, P) {
      const lado = misturar(P.b, H.b, 0.5);
      g.h(5, 11, 20, lado);
      g.h(6, 10, 21, lado);
      g.h(7, 9, 22, lado);
      g.r(14, 2, 17, 7, H.b);
      g.h(1, 15, 16, H.b);
      g.v(14, 2, 7, H.l);
      g.v(17, 2, 7, H.s);
      g.p(15, 1, H.l);
    },
    lados: costeleta,
  },
  lisocurto: {
    frente(g, H) {
      calota(g, H);
      g.h(8, 9, 16, H.b); // franja de lado
      g.h(9, 9, 12, H.b);
      g.p(13, 9, H.s);
      g.h(8, 17, 18, H.s);
      g.h(5, 13, 18, H.l);
      g.pp(9, 9, H.b);
      g.p(22, 8, H.s);
    },
    lados: costeleta,
  },
  lisolongo: {
    tras(g, H) {
      g.r(7, 5, 24, 23, H.b);
      g.v(24, 6, 23, H.s);
      g.h(23, 7, 24, H.s);
    },
    frente(g, H, P, tampa) {
      if (!tampa) {
        calota(g, H);
        g.v(15, 3, 7, H.s); // risca
        g.h(5, 10, 13, H.l);
      }
      g.rr(7, 8, 9, 21, H.b); // mechas na frente dos ombros
      g.vv(9, 8, 21, H.s);
      g.vv(7, 9, 20, H.l);
      g.hh(22, 7, 8, H.s);
    },
    sempre: true,
  },
  dreadslongos: {
    tras(g, H) {
      mechas(g, 3, 10, 20, H);
    },
    frente(g, H, P, tampa) {
      if (!tampa) {
        g.h(2, 11, 20, H.b);
        g.h(3, 10, 21, H.b);
        g.r(8, 4, 23, 7, H.b);
        g.vv(8, 5, 7, H.s);
        for (const x of [11, 14, 17, 20]) g.v(x, 3, 7, H.s); // raízes
        g.h(3, 12, 13, H.l);
        g.p(15, 3, H.l);
        g.pp(9, 4, H.l);
      }
      // cada dread é uma mecha de 2 pixels com um vão entre elas
      mechas(g, 6, 6, 26, H, 2, OURO);
      mechas(g, 9, 8, 16, H, 2);
    },
    sempre: true,
  },
  dreadscurtos: {
    frente(g, H, P, tampa) {
      if (!tampa) {
        calota(g, H);
        for (const x of [10, 13, 16, 19, 22]) g.v(x, 4, 7, H.s);
        // mechas espetadas
        mecha(g, 9, 1, 3, H);
        mecha(g, 12, 1, 2, H);
        mecha(g, 15, 0, 2, H);
        mecha(g, 18, 1, 2, H);
        mecha(g, 21, 1, 3, H);
        g.pp(7, 5, H.b);
        g.pp(6, 4, H.b);
      }
      mechas(g, 7, 6, 12, H);
      mechas(g, 9, 8, 10, H, 1);
    },
    sempre: true,
  },
  dreadspresos: {
    tras(g, H) {
      mechas(g, 5, 9, 18, H);
    },
    frente(g, H, P, tampa) {
      if (tampa) {
        mechas(g, 7, 8, 14, H);
        return;
      }
      calota(g, H);
      for (const x of [10, 13, 16, 19, 22]) g.v(x, 4, 7, H.s);
      // coque de dreads amarrado no alto
      g.h(3, 13, 18, OURO);
      mecha(g, 11, 0, 2, H);
      mecha(g, 13, 0, 2, H, 2);
      mecha(g, 15, 0, 2, H);
      mecha(g, 17, 0, 2, H, 2);
      mecha(g, 19, 1, 2, H);
      g.p(10, 2, H.b);
      g.p(21, 2, H.b);
      costeleta(g, H);
    },
    sempre: true,
  },
  trancas: {
    tras(g, H) {
      mechas(g, 4, 10, 24, H, 1, '#25d0f5');
    },
    frente(g, H, P, tampa) {
      if (!tampa) {
        calota(g, H);
        g.v(15, 3, 7, misturar(P.b, H.b, 0.4)); // risca
        for (const x of [10, 12, 18, 20, 22]) g.v(x, 4, 7, H.s);
      }
      mechas(g, 6, 7, 29, H, 1, '#ff5fa2');
      mechas(g, 8, 7, 27, H, 1, OURO);
      mechas(g, 10, 8, 15, H, 1);
    },
    sempre: true,
  },
  nago: {
    tras(g, H) {
      mechas(g, 7, 14, 20, H, 1);
    },
    frente(g, H, P, tampa) {
      mechas(g, 8, 14, 22, H, 1, OURO); // trancinhas na nuca
      if (tampa) return;
      const couro = misturar(P.b, H.b, 0.38);
      g.h(4, 10, 21, H.b);
      g.h(3, 11, 20, H.b);
      for (let y = 4; y <= 7; y++) {
        for (let x = 9; x <= 22; x++) g.p(x, y, x % 2 ? couro : y === 7 ? H.s : H.b);
      }
      g.h(3, 11, 20, H.b);
      for (let x = 11; x <= 20; x += 2) g.p(x, 3, couro);
    },
    sempre: true,
  },
};

// ----------------------------------------------------------------- chapéu

function chapeu(g, cfg, fase) {
  const tipo = cfg.chapeu;
  if (tipo === 'nenhum') return;
  const C = tons(corDe('corRoupa', cfg.corRoupa));
  const copa = () => {
    g.h(2, 12, 19, C.b);
    g.h(3, 10, 21, C.b);
    g.h(4, 9, 22, C.b);
    g.r(8, 5, 23, 7, C.b);
    g.h(3, 12, 14, C.l);
    g.h(4, 10, 11, C.l);
    g.v(23, 5, 7, C.s);
    g.h(7, 18, 22, C.s);
  };
  if (fase === 'tras') {
    if (tipo === 'durag') {
      g.r(5, 9, 6, 15, C.s); // rabo do durag
      g.p(6, 16, C.s);
      g.p(7, 17, C.s);
    }
    if (tipo === 'bonetras') {
      g.h(7, 5, 7, C.s); // aba aparecendo atrás
      g.h(8, 5, 8, C.b);
    }
    return;
  }
  if (tipo === 'bone') {
    copa();
    g.p(15, 1, C.s);
    g.p(16, 1, C.s); // botão
    g.h(8, 8, 26, C.b); // aba reta
    g.h(9, 9, 26, C.s);
    g.h(8, 22, 26, C.l);
    g.r(15, 4, 16, 5, BRANCO); // logo
    g.p(16, 6, BRANCO);
  } else if (tipo === 'bonetras') {
    copa();
    g.h(7, 13, 18, C.s);
    g.h(8, 14, 17, TINTA); // abertura com fecho
    g.h(8, 9, 13, C.b);
    g.h(8, 18, 22, C.s);
    g.p(15, 1, C.s);
    g.p(16, 1, C.s);
  } else if (tipo === 'bucket') {
    g.h(2, 12, 19, C.b);
    g.h(3, 11, 20, C.b);
    g.r(10, 4, 21, 6, C.b);
    g.h(6, 10, 21, C.s); // fita
    g.h(3, 12, 14, C.l);
    g.h(7, 8, 23, C.b);
    g.h(8, 6, 25, C.b);
    g.h(9, 7, 24, C.s);
    g.h(8, 6, 9, C.l);
  } else if (tipo === 'touca') {
    g.h(1, 12, 19, C.b);
    g.h(2, 10, 21, C.b);
    g.r(8, 3, 23, 6, C.b);
    g.h(2, 12, 14, C.l);
    g.v(23, 3, 6, C.s);
    for (let x = 8; x <= 23; x++) {
      g.p(x, 7, x % 2 ? C.l : C.b); // barra canelada
      g.p(x, 8, x % 2 ? C.b : C.s);
    }
  } else if (tipo === 'durag') {
    g.h(3, 11, 20, C.b);
    g.h(4, 10, 21, C.b);
    g.r(9, 5, 22, 7, C.b);
    g.pp(8, 6, C.b);
    g.pp(8, 7, C.b);
    g.v(15, 3, 7, C.l); // costura
    g.v(16, 3, 7, C.s);
    g.h(7, 17, 22, C.s);
    g.h(4, 11, 13, C.l);
    g.h(8, 7, 9, C.s); // nó
  } else if (tipo === 'bandana') {
    g.r(8, 6, 23, 7, C.b);
    g.h(7, 8, 23, C.s);
    for (const [x, y] of [[10, 6], [13, 6], [16, 6], [19, 6], [22, 6]]) g.p(x, y, BRANCO);
    g.r(24, 6, 25, 7, C.b); // nó e pontas
    g.p(25, 8, C.s);
    g.p(26, 9, C.b);
    g.p(24, 8, C.b);
  } else if (tipo === 'headphone') {
    const arco = '#3b3747';
    g.h(1, 11, 20, arco);
    g.pp(10, 2, arco);
    g.pp(9, 2, arco);
    g.pp(8, 3, arco);
    g.pp(7, 4, arco);
    g.vv(7, 5, 9, arco);
    g.h(1, 13, 15, '#6f6a80');
    g.rr(6, 10, 8, 14, C.b); // conchas
    g.vv(6, 10, 14, C.s);
    g.pp(7, 11, C.l);
    g.pp(8, 12, arco);
  }
}

// ------------------------------------------------------------ montagem

function contornar(g) {
  const novo = g.c.map((linha) => linha.slice());
  for (let y = 0; y < A; y++) {
    for (let x = 0; x < L; x++) {
      if (g.c[y][x] !== null) continue;
      if (g.tem(x - 1, y) || g.tem(x + 1, y) || g.tem(x, y - 1) || g.tem(x, y + 1)) novo[y][x] = TINTA;
    }
  }
  g.c = novo;
}

function anelBranco(g) {
  const novo = g.c.map((linha) => linha.slice());
  for (let y = 0; y < A; y++) {
    for (let x = 0; x < L; x++) {
      if (g.c[y][x] !== null) continue;
      let perto = false;
      for (let dy = -1; dy <= 1 && !perto; dy++) for (let dx = -1; dx <= 1; dx++) if (g.tem(x + dx, y + dy)) perto = true;
      if (perto) novo[y][x] = '#ffffff';
    }
  }
  g.c = novo;
}

/** Junta os pixels de cada cor num <path> só (faixas horizontais). */
function pintar(camadas, espelhar) {
  const porCor = new Map();
  const final = Array.from({ length: A }, () => new Array(L).fill(null));
  for (const g of camadas) {
    for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) if (g.c[y][x] !== null) final[y][x] = g.c[y][x];
  }
  for (let y = 0; y < A; y++) {
    let x = 0;
    while (x < L) {
      const cor = final[y][x];
      if (cor === null) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < L && final[y][x + w] === cor) w++;
      const x0 = espelhar ? L - x - w : x;
      porCor.set(cor, (porCor.get(cor) || '') + `M${x0} ${y}h${w}v1h-${w}z`);
      x += w;
    }
  }
  let out = '';
  for (const [cor, d] of porCor) out += `<path fill="${cor}" d="${d}"/>`;
  return out;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapar = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

const MOODS = ['idle', 'rimando', 'hype', 'vitoria', 'derrota'];

// ---------------------------------------------------------------- Robô MC
// O adversário do treino tem corpo próprio: lata, antena, visor de LED e alto-falante no peito.
// Mesma grade e mesmas poses do boneco de gente (parado, rimando com microfone, braços pra cima, derrotado).

export const AVATAR_DO_ROBO = 'robo';

function desenharRobo(g, mood, comMic) {
  const M = { l: '#e2e6f2', b: '#aab1c6', s: '#7a8199' }; // lata
  const E = { l: '#6d7591', b: '#4a5068', s: '#343849' }; // peças escuras
  const VISOR = '#16131f';
  const led = mood === 'derrota' ? '#ff4d4d' : mood === 'vitoria' ? '#ffd21f' : mood === 'rimando' || mood === 'hype' ? '#ff3d7f' : '#25d0f5';
  const praCima = mood === 'hype' || mood === 'vitoria';
  // pernas e pés
  g.r(12, 30, 19, 31, E.b);
  g.h(30, 12, 19, E.l);
  g.rr(12, 32, 14, 35, M.b);
  g.vv(14, 32, 35, M.s);
  g.hh(33, 12, 14, E.s); // joelho
  g.rr(10, 36, 14, 38, E.b);
  g.hh(36, 10, 14, E.l);
  g.hh(38, 10, 14, E.s);
  // tronco
  g.h(19, 14, 17, E.s); // pescoço
  g.h(18, 14, 17, E.b);
  g.h(20, 10, 21, M.l);
  g.r(11, 21, 20, 29, M.b);
  g.v(20, 21, 29, M.s);
  g.h(29, 11, 20, M.s);
  g.v(11, 21, 28, M.l);
  // alto-falante no peito (equalizador)
  g.r(13, 22, 18, 27, VISOR);
  const barras = mood === 'rimando' || mood === 'hype' ? [4, 2, 5, 3, 5, 2] : mood === 'derrota' ? [1, 1, 1, 1, 1, 1] : [2, 3, 2, 4, 3, 2];
  barras.forEach((h, i) => g.v(13 + i, 28 - h, 27, i % 3 === 0 ? '#25d0f5' : i % 3 === 1 ? '#ffd21f' : '#ff3d7f'));
  g.pp(12, 28, E.s); // parafusos
  // braços
  const braco = (lado) => {
    const x0 = lado ? 21 : 8;
    g.r(x0, 21, x0 + 2, 27, M.b);
    g.v(lado ? x0 : x0 + 2, 21, 27, M.s);
    g.h(24, x0, x0 + 2, E.b); // cotovelo
    g.r(x0, 28, x0 + 2, 29, E.b); // garra
    g.p(x0 + 1, 29, VISOR);
  };
  const bracoPraCima = (lado) => {
    const x0 = lado ? 23 : 6;
    g.r(lado ? 21 : 8, 19, lado ? 23 : 10, 21, M.b);
    g.r(x0, 13, x0 + 2, 20, M.b);
    g.v(lado ? x0 : x0 + 2, 13, 20, M.s);
    g.h(16, x0, x0 + 2, E.b);
    g.r(x0, 10, x0 + 2, 12, E.b);
    g.p(x0 + 1, 10, VISOR);
  };
  if (!praCima) {
    braco(0);
    if (!comMic) braco(1);
  }
  // cabeça quadrada, antena e orelhas de parafuso
  g.v(15, 1, 4, E.b);
  g.v(16, 1, 4, E.s);
  g.r(14, 0, 17, 1, led);
  g.p(14, 0, '#ffffff');
  g.r(9, 5, 22, 17, M.b);
  g.h(5, 9, 22, M.l);
  g.v(9, 5, 16, M.l);
  g.v(22, 6, 17, M.s);
  g.h(17, 9, 22, M.s);
  g.vv(8, 9, 12, E.b);
  g.pp(7, 10, E.s);
  g.pp(7, 11, E.s);
  // visor com olhos de LED
  g.r(11, 8, 20, 12, VISOR);
  if (mood === 'derrota') {
    for (const x of [12, 17]) {
      g.p(x, 9, led); g.p(x + 2, 9, led); g.p(x + 1, 10, led); g.p(x, 11, led); g.p(x + 2, 11, led); // X
    }
  } else if (mood === 'vitoria') {
    for (const x of [12, 17]) {
      g.p(x, 11, led); g.p(x + 1, 10, led); g.p(x + 2, 11, led); // ^ ^
    }
  } else if (mood === 'rimando' || mood === 'hype') {
    // olho bravo: inclinado pra dentro
    g.r(12, 10, 14, 11, led); g.p(12, 9, led);
    g.r(17, 10, 19, 11, led); g.p(19, 9, led);
  } else {
    g.r(12, 9, 14, 11, led);
    g.r(17, 9, 19, 11, led);
    g.p(12, 9, '#ffffff'); g.p(17, 9, '#ffffff');
  }
  // boca de grade (abre quando rima)
  if (mood === 'rimando' || mood === 'hype') {
    g.r(12, 13, 19, 16, VISOR);
    for (let x = 12; x <= 19; x += 2) g.v(x, 14, 15, '#ffffff');
  } else if (mood === 'derrota') {
    g.h(15, 13, 18, VISOR);
    g.p(12, 16, VISOR); g.p(19, 16, VISOR);
  } else {
    g.r(12, 14, 19, 15, VISOR);
    for (let x = 13; x <= 19; x += 2) g.p(x, 14, M.l);
    if (mood === 'vitoria') { g.p(11, 13, VISOR); g.p(20, 13, VISOR); }
  }
  // braços que passam na frente
  if (praCima) {
    bracoPraCima(0);
    bracoPraCima(1);
    if (comMic) {
      g.p(24, 9, '#2b2833');
      microfone(g, 23, 6);
    }
  } else if (comMic) {
    g.r(20, 21, 22, 23, M.b);
    g.h(23, 20, 22, M.s);
    g.r(22, 19, 24, 22, M.b);
    g.v(24, 19, 23, M.s);
    g.r(21, 16, 23, 18, E.b); // garra segurando
    g.h(18, 21, 23, E.s);
    g.p(22, 15, '#2b2833');
    g.p(21, 15, '#2b2833');
    microfone(g, 19, 13);
  }
}

function roboSVG(o) {
  const mood = MOODS.includes(o.mood) ? o.mood : 'idle';
  const fundo = novaGrade();
  fundoDisco(fundo, '#ff3d7f');
  const g = novaGrade();
  desenharRobo(g, mood, !!o.mic || mood === 'rimando');
  contornar(g);
  if (o.sticker) anelBranco(g);
  const rosto_ = !!o.rosto;
  const vb = rosto_ ? '4 0 24 24' : `0 0 ${L} ${A}`;
  const par = rosto_ ? 'xMidYMid meet' : 'xMidYMax meet';
  const acess = o.title ? ` role="img" aria-label="${escapar(o.title)}"` : ' aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="avatar" viewBox="${vb}" preserveAspectRatio="${par}" shape-rendering="crispEdges"${acess}>${o.title ? `<title>${escapar(o.title)}</title>` : ''}${pintar([fundo, g], !!o.flip)}</svg>`;
}

export function avatarSVG(cfgEntrada, o = {}) {
  if (cfgEntrada === AVATAR_DO_ROBO) return roboSVG(o);
  const cfg = normalizar(cfgEntrada);
  const mood = MOODS.includes(o.mood) ? o.mood : 'idle';
  const P = tons(corDe('pele', cfg.pele));
  const H = tons(corDe('corCabelo', cfg.corCabelo));
  const tampa = COBRE.includes(cfg.chapeu);
  const somLongo = cfg.chapeu === 'durag'; // o durag só deixa passar o que cai comprido
  const estilo = CABELO[cfg.cabelo] || {};

  const fundo = novaGrade();
  const cor = corDe('fundo', cfg.fundo);
  if (cor && cor !== 'transparent') fundoDisco(fundo, cor);

  const g = novaGrade();
  // --- atrás
  chapeu(g, cfg, 'tras');
  if (estilo.tras && (!tampa || estilo.sempre)) estilo.tras(g, H, P, tampa);
  if (cfg.roupa === 'moletom') {
    const R0 = tons(corDe('corRoupa', cfg.corRoupa));
    g.r(10, 17, 21, 20, R0.s); // capuz atrás da nuca
  }
  // --- corpo
  pernas(g, cfg, P);
  const R = tronco(g, cfg, P);
  const praCima = mood === 'hype' || mood === 'vitoria';
  const comMic = !!o.mic || mood === 'rimando';
  if (!praCima) {
    bracoParado(g, 0, cfg, P, R);
    if (!comMic) bracoParado(g, 1, cfg, P, R);
  }
  corrente(g, cfg.corrente);
  // --- cabeça
  cabeca(g, cfg, P);
  rosto(g, cfg, P, H, mood);
  oculos(g, cfg.oculos);
  if (estilo.frente && (!tampa || estilo.sempre) && !(somLongo && cfg.cabelo === 'dreadscurtos')) estilo.frente(g, H, P, tampa);
  if (tampa && !somLongo && estilo.lados) estilo.lados(g, H, P);
  chapeu(g, cfg, 'frente');
  // --- braços que passam na frente de tudo
  if (praCima) {
    bracoPraCima(g, 0, cfg, P, R, false);
    bracoPraCima(g, 1, cfg, P, R, comMic);
  } else if (comMic) bracoComMic(g, cfg, P, R);

  contornar(g);
  if (o.sticker) anelBranco(g);

  const rosto_ = !!o.rosto;
  const vb = rosto_ ? '4 0 24 24' : `0 0 ${L} ${A}`;
  const par = rosto_ ? 'xMidYMid meet' : 'xMidYMax meet';
  const acess = o.title ? ` role="img" aria-label="${escapar(o.title)}"` : ' aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="avatar" viewBox="${vb}" preserveAspectRatio="${par}" shape-rendering="crispEdges"${acess}>${o.title ? `<title>${escapar(o.title)}</title>` : ''}${pintar([fundo, g], !!o.flip)}</svg>`;
}
