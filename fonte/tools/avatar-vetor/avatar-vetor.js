// Avatar / skin do MC — gera SVG (string) a partir de uma config compacta.
// Módulo puro: sem imports, sem DOM. viewBox 0 0 240 280 (busto: cabeça + ombros).
//
//   avatarSVG(cfg, { mood, mic, flip, sticker, title })
//   encodeAvatar(cfg) -> string curta [a-z0-9]   decodeAvatar(str) -> cfg
//
// Ordem das camadas: fundo · (capa do durag) · cabelo de trás · capuz · tronco ·
// pescoço · roupa · corrente · orelhas/brincos · cabeça · rosto · óculos ·
// cabelo da frente · chapéu · mão com microfone.

const OL = '#15131A'; // contorno
const W = 4;

// ---------- cores ----------
const PELE = [
  ['t1', 'Tom 1', '#FFDFC4'], ['t2', 'Tom 2', '#F3C9A2'], ['t3', 'Tom 3', '#E5B081'], ['t4', 'Tom 4', '#D09668'],
  ['t5', 'Tom 5', '#B67A4C'], ['t6', 'Tom 6', '#96603A'], ['t7', 'Tom 7', '#74472B'], ['t8', 'Tom 8', '#53331F'],
];
const COR_CABELO = [
  ['preto', 'Preto', '#35313F'], ['castanho', 'Castanho', '#5E3A22'], ['loiro', 'Loiro', '#E6B84F'],
  ['platinado', 'Platinado', '#EDE8DC'], ['ruivo', 'Ruivo', '#C8501F'], ['azul', 'Azul', '#2F7BFF'],
  ['rosa', 'Rosa', '#FF5FA2'], ['verde', 'Verde', '#2ED47A'], ['roxo', 'Roxo', '#8B4DE8'], ['grisalho', 'Grisalho', '#A19EAC'],
];
const COR_ROUPA = [
  ['preto', 'Preto', '#322E3B'], ['branco', 'Branco', '#F4F1EA'], ['amarelo', 'Amarelo', '#FFD21F'],
  ['rosa', 'Rosa', '#FF3D7F'], ['ciano', 'Ciano', '#25D0F5'], ['vermelho', 'Vermelho', '#E5352B'],
  ['verde', 'Verde', '#27B36A'], ['roxo', 'Roxo', '#7B3FE4'], ['laranja', 'Laranja', '#FF7A1A'], ['azul', 'Azul', '#2A4BB8'],
];
const FUNDO = [
  ['nenhum', 'Sem fundo', 'transparent'], ['amarelo', 'Amarelo', '#FFD21F'], ['rosa', 'Rosa', '#FF3D7F'],
  ['ciano', 'Ciano', '#25D0F5'], ['verde', 'Verde', '#3BE38F'], ['roxo', 'Roxo', '#8B5CF6'],
  ['laranja', 'Laranja', '#FF7A1A'], ['vermelho', 'Vermelho', '#F0442F'], ['papel', 'Papel', '#F5F0E6'],
];

const opts = (list) => list.map(([id, label, swatch]) => (swatch ? { id, label, swatch } : { id, label }));

export const AVATAR_SLOTS = [
  { key: 'pele', label: 'Pele', type: 'cor', options: opts(PELE) },
  { key: 'cabelo', label: 'Cabelo', type: 'estilo', options: opts([
    ['dreadslongos', 'Dreads longos'], ['dreadscurtos', 'Dreads curtos'], ['dreadspresos', 'Dreads presos'],
    ['trancas', 'Tranças'], ['nago', 'Nagô'], ['blackpower', 'Black power'], ['cacheado', 'Cacheado'],
    ['crespo', 'Crespo curto'], ['degrade', 'Degradê'], ['raspado', 'Raspado'], ['lisocurto', 'Liso curto'],
    ['lisolongo', 'Liso longo'], ['moicano', 'Moicano'], ['puffs', 'Puffs'], ['careca', 'Careca'],
  ]) },
  { key: 'corCabelo', label: 'Cor do cabelo', type: 'cor', options: opts(COR_CABELO) },
  { key: 'barba', label: 'Barba', type: 'estilo', options: opts([
    ['nenhuma', 'Sem barba'], ['cavanhaque', 'Cavanhaque'], ['bigode', 'Bigode'], ['cheia', 'Barba cheia'], ['rala', 'Barba rala'],
  ]) },
  { key: 'olhos', label: 'Olhos', type: 'estilo', options: opts([
    ['normal', 'Normal'], ['serio', 'Sério'], ['marrento', 'Marrento'], ['feliz', 'Feliz'], ['pisca', 'Piscadinha'],
  ]) },
  { key: 'boca', label: 'Boca', type: 'estilo', options: opts([
    ['sorriso', 'Sorriso'], ['sorrisao', 'Sorrisão'], ['serio', 'Sério'], ['marra', 'De canto'], ['grillz', 'Grillz dourado'],
  ]) },
  { key: 'chapeu', label: 'Cabeça', type: 'estilo', options: opts([
    ['nenhum', 'Nada'], ['bone', 'Boné aba reta'], ['bonetras', 'Boné pra trás'], ['bucket', 'Bucket'],
    ['touca', 'Touca'], ['durag', 'Durag'], ['bandana', 'Bandana'], ['headphone', 'Headphone'],
  ]) },
  { key: 'oculos', label: 'Óculos', type: 'estilo', options: opts([
    ['nenhum', 'Sem óculos'], ['juliet', 'Juliet'], ['escuro', 'Escuro quadrado'], ['redondo', 'Redondo'], ['grau', 'De grau'],
  ]) },
  { key: 'roupa', label: 'Roupa', type: 'estilo', options: opts([
    ['camiseta', 'Camiseta'], ['moletom', 'Moletom com capuz'], ['jersey', 'Jersey de basquete'],
    ['time', 'Camisa de time'], ['bomber', 'Jaqueta bomber'], ['regata', 'Regata'],
  ]) },
  { key: 'corRoupa', label: 'Cor da roupa', type: 'cor', options: opts(COR_ROUPA) },
  { key: 'corrente', label: 'Corrente', type: 'estilo', options: opts([
    ['nenhuma', 'Sem corrente'], ['fina', 'Fina de ouro'], ['grossa', 'Grossa de ouro'], ['prata', 'Prata com pingente'],
  ]) },
  { key: 'brinco', label: 'Brinco', type: 'estilo', options: opts([
    ['nenhum', 'Sem brinco'], ['argola', 'Argola'], ['ponto', 'Ponto de luz'],
  ]) },
  { key: 'fundo', label: 'Fundo', type: 'cor', options: opts(FUNDO) },
];

const SLOT = Object.fromEntries(AVATAR_SLOTS.map((s) => [s.key, s]));
const swatchOf = (key, id) => (SLOT[key].options.find((o) => o.id === id) || SLOT[key].options[0]).swatch;

// ---------- config ----------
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
    const idx = B36.indexOf(str.charAt(i));
    if (str.charAt(i) !== '' && idx >= 0 && idx < s.options.length) cfg[s.key] = s.options[idx].id;
  });
  return cfg;
}

function normalize(cfg) {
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
  const c = normalize(cfg);
  return AVATAR_SLOTS.map((s) => B36[Math.max(0, s.options.findIndex((o) => o.id === c[s.key]))]).join('');
}

function pick(rand, pairs) {
  let total = 0;
  for (const p of pairs) total += p[1];
  let r = rand() * total;
  for (const p of pairs) { r -= p[1]; if (r < 0) return p[0]; }
  return pairs[pairs.length - 1][0];
}
const uniform = (rand, key, except = []) => {
  const ids = SLOT[key].options.map((o) => o.id).filter((id) => !except.includes(id));
  return ids[Math.floor(rand() * ids.length) % ids.length];
};

export function randomAvatar(rand = Math.random) {
  const cfg = defaultAvatar();
  cfg.pele = uniform(rand, 'pele');
  cfg.cabelo = pick(rand, SLOT.cabelo.options.map((o) => [o.id, o.id === 'careca' ? 0.4 : o.id.startsWith('dreads') ? 1.4 : 1]));
  cfg.corCabelo = pick(rand, [['preto', 44], ['castanho', 18], ['loiro', 8], ['platinado', 6], ['ruivo', 5], ['azul', 4], ['rosa', 4], ['verde', 3], ['roxo', 4], ['grisalho', 4]]);
  cfg.barba = pick(rand, [['nenhuma', 50], ['cavanhaque', 16], ['bigode', 8], ['cheia', 12], ['rala', 14]]);
  cfg.olhos = pick(rand, [['normal', 34], ['serio', 20], ['marrento', 22], ['feliz', 14], ['pisca', 10]]);
  cfg.boca = pick(rand, [['sorriso', 28], ['sorrisao', 22], ['serio', 16], ['marra', 20], ['grillz', 14]]);
  cfg.chapeu = pick(rand, [['nenhum', 52], ['bone', 10], ['bonetras', 8], ['bucket', 7], ['touca', 7], ['durag', 5], ['bandana', 6], ['headphone', 5]]);
  cfg.oculos = pick(rand, [['nenhum', 60], ['juliet', 14], ['escuro', 12], ['redondo', 7], ['grau', 7]]);
  cfg.roupa = uniform(rand, 'roupa');
  cfg.corRoupa = uniform(rand, 'corRoupa');
  cfg.corrente = pick(rand, [['nenhuma', 38], ['fina', 20], ['grossa', 26], ['prata', 16]]);
  cfg.brinco = pick(rand, [['nenhum', 52], ['argola', 26], ['ponto', 22]]);
  // fundo que não some atrás da roupa
  const clash = { amarelo: 'amarelo', rosa: 'rosa', ciano: 'ciano', vermelho: 'vermelho', verde: 'verde', roxo: 'roxo', laranja: 'laranja', branco: 'papel' }[cfg.corRoupa];
  cfg.fundo = uniform(rand, 'fundo', ['nenhum', clash].filter(Boolean));
  return cfg;
}

// ---------- utilidades de desenho ----------
const n1 = (n) => Math.round(n * 10) / 10;

function rgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function mix(a, b, t) {
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const dk = (c, t) => mix(c, OL, t);
const lt = (c, t) => mix(c, '#FFFFFF', t);
const luma = (c) => { const [r, g, b] = rgb(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
// tom de detalhe que aparece tanto em cor clara quanto escura
const detail = (c, t = 0.26) => (luma(c) < 0.28 ? lt(c, t * 0.75) : dk(c, t));

const P = (d, fill, w = W) => `<path d="${d}" fill="${fill}" stroke="${OL}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
const F = (d, fill, x = '') => `<path d="${d}" fill="${fill}"${x}/>`;
const S = (d, c, w = W, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${x}/>`;
const mirror = (s) => (s ? `<g transform="translate(240 0) scale(-1 1)">${s}</g>` : '');
const both = (s) => s + mirror(s);

// "corda": dread / trança / cordão — traço grosso com contorno e textura.
function rope(d, color, w, o = {}) {
  let s = S(d, OL, w + 4.4) + S(d, color, w);
  if (o.marks) {
    s += `<path d="${d}" pathLength="100" fill="none" stroke="${detail(color, 0.3)}" stroke-width="${w}" stroke-dasharray="${o.marks}" stroke-dashoffset="${o.off || -5}"/>`;
  }
  if (o.bead) {
    const at = o.beadAt || 82;
    s += `<path d="${d}" pathLength="100" fill="none" stroke="${OL}" stroke-width="${w + 1.2}" stroke-dasharray="0 ${at - 1.4} ${o.beadLen ? o.beadLen + 2.8 : 8.8} 100"/>`;
    s += `<path d="${d}" pathLength="100" fill="none" stroke="${o.bead}" stroke-width="${w + 1.2}" stroke-dasharray="0 ${at} ${o.beadLen || 6} 100"/>`;
  }
  return s;
}

// contorno "nuvem" (cachos) em volta de uma elipse
function cloud(cx, cy, rx, ry, n, rot = 0, k = 0.62) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (Math.PI * 2 * i) / n;
    pts.push([n1(cx + rx * Math.cos(a)), n1(cy + ry * Math.sin(a))]);
  }
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n], q = pts[i - 1];
    const r = n1(Math.hypot(p[0] - q[0], p[1] - q[1]) * k);
    d += `A${r} ${r} 0 0 1 ${p[0]} ${p[1]}`;
  }
  return d + 'Z';
}

// ---------- geometria base ----------
const HEAD = 'M68 120C68 80 92 58 120 58C148 58 172 80 172 120L172 142C172 172 150 196 120 196C90 196 68 172 68 142Z';
const CAP0 = 'M67 124C64 78 90 55 120 55C150 55 176 78 173 124C170 105 162 93 148 91Q120 84 92 91C78 93 70 105 67 124Z';
const CAP1 = 'M65 124C58 72 88 47 120 47C152 47 182 72 175 124C171 105 162 93 148 91Q120 84 92 91C78 93 69 105 65 124Z';
const HAIRLINE = 'M67 124C70 105 78 93 92 91Q120 84 148 91C162 93 170 105 173 124';
const body = (neck) => `M18 284C18 246 40 228 80 217L99 210${neck}L160 217C200 228 222 246 222 284Z`;
const NECK_CREW = 'C104 229 136 229 141 210';

// ---------- cabelo ----------
// cada estilo devolve { back, front, capBack, capFront } — cap* = versão por baixo de chapéu que cobre o topo.
function hairLayers(style, c, skin) {
  const hi = luma(c) < 0.28 ? lt(c, 0.2) : lt(c, 0.38);
  const sh = detail(c, 0.3);
  const scalp = mix(skin, c, 0.3);
  const fadeTone = mix(c, skin, 0.52);
  const restroke = S(HEAD, OL);
  const SIDE_FADE = 'M66.5 126C65 110 67 100 71.5 93L81 97C78 105 75.5 115 75 126Z';
  const sideFade = (tone) => both(F(SIDE_FADE, tone)) + restroke;
  const sideSolid = both(P('M66.5 126C65 111 67 102 71 95L81 99C78 107 76 116 76 126Z', c));
  const L = { back: '', front: '', capBack: '', capFront: '' };

  const dread = (pts, o = {}) => rope(`M${pts[0]} ${pts[1]}C${pts[2]} ${pts[3]} ${pts[4]} ${pts[5]} ${pts[6]} ${pts[7]}`, c, o.w || 11.5, { marks: o.marks || '1.6 7.4', off: o.off, bead: o.bead, beadAt: o.beadAt, beadLen: o.beadLen });
  const mx = (pts) => pts.map((v, i) => (i % 2 === 0 ? 240 - v : v));

  switch (style) {
    case 'careca':
      L.front = S('M90 78Q98 68 110 65', lt(skin, 0.4), 4.5);
      L.capFront = '';
      break;

    case 'raspado': {
      const tone = mix(c, skin, 0.3);
      L.front = P(CAP0, tone) + S('M92 68Q104 60 118 59', lt(tone, 0.25), 3.5);
      L.capFront = sideFade(tone);
      break;
    }

    case 'degrade': {
      L.front = both(F(SIDE_FADE, fadeTone)) + both(S('M71.5 110L78 106.5', skin, 2.4)) + restroke
        + P('M76 101C62 66 90 43 120 43C150 43 178 66 164 101L161 89Q120 83 79 89Z', c)
        + S('M94 58Q108 49 126 50', hi, 4);
      L.capFront = sideFade(fadeTone);
      break;
    }

    case 'blackpower': {
      L.back = P(cloud(120, 84, 78, 70, 17, -Math.PI / 2 + 0.18), c);
      L.front = F(CAP1, c)
        + S(HAIRLINE, OL)
        + S('M76 54q7 -9 16 -6M112 34q8 -7 17 -2M150 50q9 -4 14 5M92 72q6 -7 14 -4M136 70q8 -5 14 2M62 86q3 -9 11 -10M170 84q6 3 6 11', hi, 3.6);
      L.capBack = P(cloud(60, 124, 23, 27, 8, 0.3), c) + P(cloud(180, 124, 23, 27, 8, 0.1), c);
      L.capFront = both(S('M52 116q5 -7 12 -5', hi, 3.2));
      break;
    }

    case 'cacheado': {
      L.back = P(cloud(120, 90, 68, 58, 13, -Math.PI / 2 + 0.24, 0.66), c);
      const fringe = 'M66 126C62 108 67 95 78 91a11.5 11.5 0 0 0 21 3a11.5 11.5 0 0 0 21 -2a11.5 11.5 0 0 0 21 2a11.5 11.5 0 0 0 21 -3C173 95 178 108 174 126';
      L.front = F(fringe + 'L181 108C180 72 152 51 120 51C88 51 60 72 59 108Z', c)
        + S(fringe, OL)
        + S('M84 62q8 -9 18 -4M124 50q9 -6 18 1M152 72q8 -2 11 7M98 80q5 -6 12 -3M132 82q6 -5 12 0M70 84q3 -8 10 -9', hi, 3.6);
      L.capBack = P(cloud(60, 126, 21, 25, 7, 0.4, 0.66), c) + P(cloud(180, 126, 21, 25, 7, 0.2, 0.66), c);
      L.capFront = both(S('M52 118q5 -7 12 -5', hi, 3.2));
      break;
    }

    case 'crespo': {
      L.back = P(cloud(120, 92, 59, 47, 21, -Math.PI / 2 + 0.1, 0.6), c);
      const line = 'M69 114C70 99 77 91 88 89.5Q120 84 152 89.5C163 91 170 99 171 114';
      L.front = F(line + 'L174 104C174 74 150 53 120 53C90 53 66 74 66 104Z', c)
        + S(line, OL)
        + S('M90 60q7 -7 16 -5M126 54q8 -4 15 2M108 74q6 -5 12 -2M146 72q7 -2 9 5M80 76q4 -6 10 -6', hi, 3.2);
      L.capFront = sideSolid;
      break;
    }

    case 'lisocurto': {
      L.front = P('M65 122C57 72 88 45 122 45C158 45 183 76 175 122C173 107 167 97 158 91C138 100 108 100 86 86C76 92 68 105 65 122Z', c)
        + S('M94 58C110 70 132 80 154 82M112 52C128 60 146 68 164 76', sh, 2.8)
        + S('M82 68Q92 56 106 52', hi, 4);
      L.capFront = sideSolid;
      break;
    }

    case 'lisolongo': {
      const backD = 'M58 112C48 60 88 42 120 42C152 42 192 60 182 112L190 232C176 246 154 244 148 238L92 238C86 244 64 246 50 232Z';
      const lock = 'M70 96C58 138 54 196 58 246C68 254 80 250 84 242C78 198 78 146 84 110Z';
      const curtain = 'M120 53C94 53 70 70 66 126C76 110 98 92 120 68C142 92 164 110 174 126C170 70 146 53 120 53Z';
      L.back = P(backD, dk(c, 0.16));
      L.front = both(P(lock, c) + S('M68 130C64 170 64 210 68 240', sh, 2.6))
        + P(curtain, c)
        + S('M120 55L120 68', sh, 2.6) + S('M88 72Q98 60 112 57', hi, 4);
      L.capBack = L.back;
      L.capFront = both(P(lock, c) + S('M68 130C64 170 64 210 68 240', sh, 2.6));
      break;
    }

    case 'moicano': {
      const tone = mix(c, skin, 0.5);
      L.front = F(CAP0, tone) + restroke + S(HAIRLINE, dk(tone, 0.25), 2)
        + P('M103 89C94 64 97 36 110 18C113 28 119 14 125 9C128 22 137 17 141 30C146 52 145 70 137 89Q120 83 103 89Z', c)
        + S('M112 34C110 50 110 66 112 80M127 28C130 46 130 64 128 80', sh, 2.8)
        + S('M104 62Q104 46 110 34', hi, 3.6);
      L.capFront = sideFade(tone);
      break;
    }

    case 'puffs': {
      L.back = P(cloud(64, 60, 31, 29, 9, 0.2, 0.64), c) + P(cloud(176, 60, 31, 29, 9, 0.5, 0.64), c);
      L.front = P(CAP0, c)
        + S('M120 56L120 85', scalp, 2.8)
        + S('M94 66Q102 59 112 58', hi, 3.6)
        + both(S('M52 50q6 -8 15 -6M46 66q2 -7 8 -9', hi, 3.2))
        + both(P('M79 69l9 -8l5 6l-9 8z', '#FFD21F'));
      L.capBack = P(cloud(58, 134, 19, 21, 7, 0.4, 0.66), c) + P(cloud(182, 134, 19, 21, 7, 0.2, 0.66), c);
      L.capFront = sideSolid;
      break;
    }

    case 'nago': {
      let rows = '';
      for (const x of [82, 94.5, 107, 120, 133, 145.5, 158]) {
        const yb = 92.5 - (1 - Math.abs(x - 120) / 38) * 5.5 + (Math.abs(x - 120) > 30 ? 3 : 0);
        const xt = 120 + (x - 120) * 0.6;
        rows += S(`M${n1(x)} ${n1(yb)}Q${n1((x + xt) / 2 + (x - 120) * 0.06)} 70 ${n1(xt)} 56.5`, scalp, 2.4);
      }
      const tails = [[86, 150, 82, 170, 80, 186, 82, 204], [78, 146, 72, 166, 70, 184, 71, 198]];
      L.back = tails.map((t) => dread(t, { w: 7, marks: '2 5' })).join('') + tails.map((t) => dread(mx(t), { w: 7, marks: '2 5' })).join('');
      L.front = P(CAP0, c) + rows + S(CAP0, OL);
      L.capBack = L.back;
      L.capFront = sideSolid;
      break;
    }

    case 'dreadslongos': {
      const gold = '#FFC93C';
      const backL = [
        [92, 150, 88, 176, 86, 200, 88, 226],
        [80, 86, 44, 104, 34, 160, 36, 224],
        [82, 82, 54, 104, 46, 164, 49, 240],
      ];
      const frontL = [
        [74, 96, 58, 126, 52, 190, 55, 252],
        [78, 92, 68, 124, 66, 184, 70, 246],
      ];
      const backR = [
        [148, 150, 152, 176, 154, 200, 152, 222],
        [160, 86, 196, 104, 206, 158, 204, 232],
        [158, 82, 186, 104, 194, 164, 191, 238],
      ];
      const frontR = [
        [166, 96, 182, 126, 188, 188, 185, 244],
        [162, 92, 172, 124, 174, 186, 170, 254],
      ];
      L.back = backL.map((p, i) => dread(p, { off: -3 - i * 2 })).join('') + backR.map((p, i) => dread(p, { off: -4 - i * 2 })).join('');
      const falls = frontL.map((p, i) => dread(p, { off: -2 - i * 3, bead: i === 0 ? gold : null, beadAt: 84 })).join('')
        + frontR.map((p, i) => dread(p, { off: -5 - i * 2, bead: i === 1 ? '#F4F1EA' : null, beadAt: 80 })).join('');
      const ropeD = (d, o = {}) => rope(d, c, 11.5, { marks: '1.6 7.4', off: o.off, bead: o.bead, beadAt: o.beadAt });
      const partL = [
        'M119 50C92 45 64 64 58 106C53 150 50 200 54 250',
        'M119 53C97 51 73 68 68 108C64 150 64 196 68 240',
        'M119 57C100 59 82 74 76 102C73 118 72 134 73 152',
      ];
      const partR = [
        'M121 50C148 45 176 64 182 106C187 148 190 194 186 240',
        'M121 53C143 51 167 68 172 108C176 150 176 202 172 254',
        'M121 57C140 59 158 74 164 102C167 118 168 132 167 146',
      ];
      const top = partL.map((d, i) => ropeD(d, { off: -2 - i * 2, bead: i === 0 ? gold : null, beadAt: 90 })).join('')
        + partR.map((d, i) => ropeD(d, { off: -4 - i * 2, bead: i === 1 ? '#F4F1EA' : null, beadAt: 88 })).join('');
      L.front = P(CAP1, c) + S('M120 58L120 86', scalp, 2.4) + top;
      L.capBack = L.back;
      L.capFront = falls;
      break;
    }

    case 'trancas': {
      const o = { w: 7, marks: '1.3 2.9' };
      const backL = [[90, 150, 87, 176, 86, 204, 87, 232], [80, 84, 50, 104, 40, 160, 41, 236], [82, 82, 60, 104, 50, 164, 51, 250]];
      const frontL = [[72, 98, 58, 128, 54, 192, 56, 258], [76, 94, 66, 126, 62, 188, 65, 244], [80, 92, 74, 124, 71, 186, 74, 262]];
      const tip = (i) => (i % 2 === 0 ? '#FFC93C' : '#F4F1EA');
      L.back = backL.map((p) => dread(p, o)).join('') + backL.map((p) => dread(mx(p), o)).join('');
      const falls = frontL.map((p, i) => dread(p, { ...o, bead: tip(i), beadAt: 90, beadLen: 5 })).join('')
        + frontL.map((p, i) => dread(mx(p), { ...o, bead: tip(i + 1), beadAt: 90, beadLen: 5 })).join('');
      const parts = S('M120 49L120 86M104 51C100 62 97 74 96 88M136 51C140 62 143 74 144 88M90 57C85 68 82 80 81 93M150 57C155 68 158 80 159 93M79 66C75 77 72 90 71 103M161 66C165 77 168 90 169 103', scalp, 2.3);
      L.front = falls + P(CAP1, c) + parts + S(CAP1, OL);
      L.capBack = L.back;
      L.capFront = falls;
      break;
    }

    case 'dreadscurtos': {
      // anel de trás (aparece em volta da cabeça) + anel da frente (cai por cima)
      let ring = '';
      for (let i = 0; i < 9; i++) {
        const a = (-172 + i * 20.5) * Math.PI / 180;
        const cs = Math.cos(a), sn = Math.sin(a);
        const x0 = 120 + 40 * cs, y0 = 98 + 38 * sn;
        const x3 = 120 + 72 * cs, y3 = 98 + 66 * sn + 12 * Math.abs(cs) * Math.abs(cs);
        const x1 = 120 + 52 * cs, y1 = 98 + 52 * sn - 4, x2 = 120 + 66 * cs, y2 = 98 + 64 * sn;
        ring += dread([x0, y0, x1, y1, x2, y2, x3, y3].map(n1), { w: 11, marks: '3 13', off: -4 - i });
      }
      const top = [
        [100, 66, 90, 70, 80, 82, 77, 100], [140, 66, 150, 70, 160, 82, 163, 100],
        [108, 60, 104, 70, 98, 84, 99, 100], [132, 60, 138, 70, 143, 84, 141, 98],
        [120, 58, 120, 68, 118, 82, 121, 96],
      ];
      L.back = ring;
      L.front = P(CAP1, c) + top.map((p, i) => dread(p, { w: 11, marks: '3 13', off: -3 - i })).join('');
      const side = [[72, 100, 62, 108, 54, 120, 50, 136], [72, 104, 66, 116, 62, 130, 62, 148]];
      L.capBack = side.map((p) => dread(p, { w: 11, marks: '3 13' })).join('') + side.map((p) => dread(mx(p), { w: 11, marks: '3 13' })).join('');
      L.capFront = '';
      break;
    }

    case 'dreadspresos': {
      const spray = [
        [120, 46, 96, 40, 70, 46, 58, 70], [120, 46, 144, 40, 170, 46, 182, 70],
        [120, 46, 104, 30, 82, 22, 66, 34], [120, 46, 136, 30, 158, 22, 174, 34],
        [120, 46, 112, 28, 102, 14, 90, 10], [120, 46, 128, 28, 138, 14, 150, 10],
        [120, 46, 119, 30, 121, 16, 120, 6],
      ];
      const roots = S('M120 52L120 85M106 53C101 63 97 75 95 88M134 53C139 63 143 75 145 88M92 59C86 70 82 82 80 95M148 59C154 70 158 82 160 95M80 70C76 82 73 94 72 106M160 70C164 82 167 94 168 106', sh, 2.8);
      L.front = P(CAP1, c) + roots
        + spray.map((p, i) => dread(p, { w: 11, marks: '2.4 10.6', off: -4 - i })).join('')
        + P('M108 41Q120 36 132 41L133 51Q120 46 107 51Z', '#FFD21F');
      const low = [[90, 148, 86, 172, 84, 196, 86, 222], [80, 140, 68, 160, 62, 190, 64, 220]];
      L.capBack = low.map((p) => dread(p)).join('') + low.map((p) => dread(mx(p))).join('');
      L.capFront = '';
      break;
    }
    default:
      break;
  }
  return L;
}

// ---------- chapéus ----------
function hat(style, hc) {
  const sh = detail(hc, 0.24);
  const brim = luma(hc) < 0.28 ? lt(hc, 0.12) : dk(hc, 0.3);
  const hi = lt(hc, 0.45);
  const H = { back: '', front: '', covers: false, tight: false };
  switch (style) {
    case 'bone':
      H.covers = true;
      H.front = F('M72 108Q120 94 168 108L168 115Q120 101 72 115Z', 'rgba(21,19,26,.2)')
        + P('M63 98C55 58 86 33 120 33C154 33 185 58 177 98Q120 81 63 98Z', hc)
        + S('M120 35C116 52 115 70 117 86M93 43C84 58 80 76 80 92M147 43C156 58 160 76 160 92', sh, 2.6)
        + S('M82 60Q92 44 108 39', hi, 3.6)
        + P('M124 50l-11 15h8l-4 13l12 -16h-8z', '#F4F1EA', 2.6)
        + P('M51 97Q120 79 189 97C193 105 187 110 179 108Q120 93 61 108C53 110 47 105 51 97Z', brim)
        + S('M62 100Q120 85 178 100', lt(brim, 0.2), 2.4)
        + `<circle cx="120" cy="33.5" r="4.2" fill="${brim}" stroke="${OL}" stroke-width="3"/>`;
      break;
    case 'bonetras':
      H.covers = true;
      H.front = P('M63 101C55 58 86 33 120 33C154 33 185 58 177 101Q161 95 143 93.5C143 80 133 72 120 72C107 72 97 80 97 93.5Q79 95 63 101Z', hc)
        + S('M120 35C118 48 118 60 119 70M93 43C84 58 80 76 80 93M147 43C156 58 160 76 160 93', sh, 2.6)
        + S('M82 60Q92 44 108 39', hi, 3.6)
        + P('M96 90.5Q120 86.5 144 90.5L144 97Q120 93 96 97Z', brim)
        + `<circle cx="120" cy="93" r="2.6" fill="${hi}"/>`
        + `<circle cx="120" cy="33.5" r="4.2" fill="${brim}" stroke="${OL}" stroke-width="3"/>`;
      break;
    case 'bucket':
      H.covers = true;
      H.front = F('M72 108Q120 96 168 108L168 115Q120 103 72 115Z', 'rgba(21,19,26,.2)')
        + P('M73 92C68 58 86 38 120 38C154 38 172 58 167 92Z', hc)
        + S('M76 74Q120 64 164 74', sh, 2.6)
        + S('M86 58Q96 46 110 43', hi, 3.6)
        + P('M45 106C53 88 78 81 120 81C162 81 187 88 195 106C197 112 191 115 185 112C164 102 142 98 120 98C98 98 76 102 55 112C49 115 43 112 45 106Z', hc)
        + S('M58 103C78 93 98 89.5 120 89.5C142 89.5 162 93 182 103', sh, 2.2, ' stroke-dasharray="5 4.5"');
      break;
    case 'touca': {
      H.covers = true;
      let ribs = '';
      for (let x = 70; x <= 170; x += 10) {
        const y = 86 - (1 - ((x - 120) / 60) ** 2) * 8;
        ribs += `M${x} ${n1(y + 3)}L${x} ${n1(y + 17)}`;
      }
      H.front = P('M64 100C55 58 86 32 120 32C154 32 185 58 176 100Z', hc)
        + S('M84 58Q94 43 110 38', hi, 3.6)
        + P('M59 85Q120 69 181 85C183 93 183 100 181 107Q120 91 59 107C57 100 57 93 59 85Z', dk(hc, luma(hc) < 0.28 ? -0.12 : 0.12))
        + S(ribs, sh, 2.4);
      break;
    }
    case 'durag':
      H.covers = true;
      H.tight = true;
      H.back = P('M150 98C178 112 192 152 186 214C180 226 166 224 164 212C168 172 160 142 144 122Z', dk(hc, 0.22))
        + P('M156 100C186 108 204 142 204 196C198 206 186 204 184 194C184 156 174 130 152 116Z', dk(hc, 0.1));
      H.front = P('M65 128C59 76 89 51 120 51C151 51 181 76 175 128C173 113 167 101 156 96Q120 85 84 96C73 101 67 113 65 128Z', hc)
        + S('M120 52Q118 70 120 88', sh, 2.6)
        + S('M88 66Q98 56 110 54', hi, 4)
        + S('M150 62Q160 70 164 82', hi, 3);
      break;
    case 'bandana': {
      let dots = '';
      for (let i = 0; i < 7; i++) {
        const t = (i + 0.5) / 7, x = 68 + t * 104, y = 107 - Math.sin(t * Math.PI) * 13;
        dots += `<circle cx="${n1(x)}" cy="${n1(y)}" r="2.1" fill="#F4F1EA"/>`;
      }
      H.front = P('M174 100l15 -9l4 9l-13 7z', dk(hc, 0.15)) + P('M174 106l14 6l-4 10l-12 -9z', hc)
        + P('M65 101Q120 79 175 101L175 114Q120 92 65 114Z', hc)
        + dots;
      break;
    }
    case 'headphone': {
      const band = 'M60 124C52 60 92 39 120 39C148 39 188 60 180 124';
      const cup = 'M49 122a9.5 9.5 0 0 1 9.5 -9.5h2a9.5 9.5 0 0 1 9.5 9.5v22a9.5 9.5 0 0 1 -9.5 9.5h-2a9.5 9.5 0 0 1 -9.5 -9.5z';
      H.front = S(band, OL, 13.5) + S(band, '#2F2C38', 9) + S('M76 66Q92 46 116 44', '#5A5668', 2.6)
        + both(P(cup, hc) + S('M55 124v18', lt(hc, 0.45), 3) + P('M66 118h5v30h-5z', '#2F2C38', 3));
      break;
    }
    default:
      break;
  }
  return H;
}

// ---------- rosto ----------
function eyeOpen(cx, cy, skin, o = {}) {
  const rx = o.rx || 10.5, ry = o.ry || 9.5, pr = o.pr || 5.5, dx = o.dx || 0, dy = o.dy || 0;
  let s = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#FFFDF8" stroke="${OL}" stroke-width="3.2"/>`;
  s += `<circle cx="${cx + dx}" cy="${n1(cy + dy + 0.5)}" r="${pr}" fill="${OL}"/><circle cx="${n1(cx + dx + 1.9)}" cy="${n1(cy + dy - 1.8)}" r="1.9" fill="#fff"/>`;
  if (o.lid) {
    const ly = n1(cy - ry + 2 * ry * o.lid);
    s += `<rect x="${cx - rx - 3}" y="${cy - ry - 4}" width="${2 * rx + 6}" height="${n1(ly - (cy - ry - 4))}" fill="${skin}"/>`;
    s += S(`M${cx - rx - 0.5} ${ly}L${cx + rx + 0.5} ${ly}`, OL, 4);
  } else {
    s += S(`M${n1(cx - rx + 0.6)} ${cy - 2.4}Q${cx} ${n1(cy - ry - 3.6)} ${n1(cx + rx - 0.6)} ${cy - 2.4}`, OL, 4.2);
  }
  return s;
}
const eyeArc = (cx, cy) => S(`M${cx - 10.5} ${cy + 3}Q${cx} ${cy - 10} ${cx + 10.5} ${cy + 3}`, OL, 4.4);

function brow(cx, inner, color, o = {}) {
  const cy = 111.5 + (o.y || 0);
  const tilt = o.tilt || 0;
  const xi = cx + inner * 12.5, xo = cx - inner * 13.5;
  const yi = cy + tilt, yo = cy - tilt * 0.45 + 1.5;
  return S(`M${xo} ${n1(yo)}Q${cx} ${n1(cy - (o.arch == null ? 4.5 : o.arch))} ${xi} ${n1(yi)}`, color, 5.8);
}

function face(cfg, mood, skin, browColor) {
  let L = {}, R = {}, bl = {}, br = {};
  let arcL = false, arcR = false;
  const style = mood === 'idle' ? cfg.olhos : mood;
  switch (style) {
    case 'serio': L = R = { lid: 0.34 }; bl = br = { tilt: 2.5, y: 2.5, arch: 1.5 }; break;
    case 'marrento': L = R = { lid: 0.3 }; bl = { tilt: 3, y: -4.5, arch: 5 }; br = { tilt: 5.5, y: 2.5, arch: 0.5 }; break;
    case 'feliz': arcL = arcR = true; bl = br = { y: -2, arch: 6 }; break;
    case 'pisca': arcL = true; bl = { y: 1, arch: 2, tilt: 2 }; br = { y: -3.5, arch: 6 }; break;
    case 'rimando': L = R = { pr: 5.2 }; bl = br = { tilt: 4.5, y: 0.5, arch: 2 }; break;
    case 'hype': L = R = { rx: 11.5, ry: 11.5, pr: 4.4 }; bl = br = { y: -7.5, arch: 7 }; break;
    case 'vitoria': arcL = arcR = true; bl = br = { y: -5, arch: 7 }; break;
    case 'derrota': L = R = { lid: 0.4, dy: 2.5 }; bl = br = { tilt: -5.5, y: 1, arch: 0.5 }; break;
    default: break;
  }
  let s = '';
  s += arcL ? eyeArc(98, 131) : eyeOpen(98, 130, skin, L);
  s += arcR ? eyeArc(142, 131) : eyeOpen(142, 130, skin, R);
  s += brow(98, 1, browColor, bl) + brow(142, -1, browColor, br);
  if (style === 'derrota') s += P('M164 106q7 11 1 16q-7 -1 -6 -8q1 -4 5 -8z', '#8FE3FF', 3);
  return s;
}

function mouth(cfg, mood) {
  const grillz = cfg.boca === 'grillz';
  const dark = '#5C1524', tongue = '#FF6F86';
  const teeth = grillz ? '#FFC93C' : '#FFFDF8';
  const gline = (d) => (grillz ? S(d, '#B07A12', 1.6) : '');
  const open = (outer, teethD, tongueD, lines) => P(outer, dark) + F(teethD, teeth) + gline(lines) + F(tongueD, tongue) + S(outer, OL);
  const style = mood === 'idle' ? cfg.boca : mood;
  switch (style) {
    case 'rimando':
      return open('M106 166Q120 161 134 166C138 180 132 191 120 191C108 191 102 180 106 166Z', 'M107.5 167.5Q120 163.5 132.5 167.5L133 172.5Q120 169.5 107 172.5Z', 'M110 184Q120 177 130 184Q126 189.5 120 189.5Q114 189.5 110 184Z', 'M114 166v6M120 165v6M126 166v6');
    case 'hype':
      return open('M100 163Q120 169 140 163C141 180 133 191 120 191C107 191 99 180 100 163Z', 'M102.5 165.5Q120 171 137.5 165.5L136.5 172.5Q120 177 103.5 172.5Z', 'M108 184Q120 176 132 184Q127 189.5 120 189.5Q113 189.5 108 184Z', 'M110 168.5v6M120 170.5v6M130 168.5v6');
    case 'vitoria':
    case 'sorrisao':
      return open('M102 166Q120 172 138 166C138 180 131 188 120 188C109 188 102 180 102 166Z', 'M104.5 168.5Q120 173.5 135.5 168.5L134.5 175Q120 179.5 105.5 175Z', 'M110 183Q120 177.5 130 183Q126 186.6 120 186.6Q114 186.6 110 183Z', 'M112 171.5v6M120 173v6M128 171.5v6');
    case 'derrota':
      return S('M107 179Q120 168 133 179', OL, 4.2);
    case 'serio':
      return S('M108 174Q120 172 132 174', OL, 4.2);
    case 'marra':
      return S('M106 176.5Q123 181 136 169.5', OL, 4.2) + S('M137 166l3 4.5', OL, 3);
    case 'grillz':
      return P('M102 167Q120 172 138 167C137 178 131 184 120 184C109 184 103 178 102 167Z', '#FFC93C')
        + S('M111 170.5v11M120 172v11.5M129 170.5v11M104.5 176Q120 180 135.5 176', '#B07A12', 1.7)
        + P('M131.5 164l1.6 4.4l4.4 1.6l-4.4 1.6l-1.6 4.4l-1.6 -4.4l-4.4 -1.6l4.4 -1.6z', '#FFFFFF', 1.6);
    case 'sorriso':
    default:
      return S('M104 169Q120 184 136 169', OL, 4.2) + S('M101 166l4 3.5M139 166l-4 3.5', OL, 3);
  }
}

function beard(style, bc, skin) {
  const hole = (d) => F(d, skin);
  switch (style) {
    case 'cavanhaque':
      return P('M103 166Q120 156 137 166C140 182 134 199 120 199C106 199 100 182 103 166Z', bc)
        + hole('M106.5 168.5Q120 163.5 133.5 168.5C134.5 176 129 181 120 181C111 181 105.5 176 106.5 168.5Z');
    case 'bigode':
      return P('M96.5 167C100 156 113 154 120 159.5C127 154 140 156 143.5 167C137 165.5 128 164.2 120 163.8C112 164.2 103 165.5 96.5 167Z', bc);
    case 'cheia':
      return P('M67 132L67 144C67 176 89 201 120 201C151 201 173 176 173 144L173 132C169 148 160 157 146 158.5Q133 154 120 160Q107 154 94 158.5C80 157 71 148 67 132Z', bc)
        + hole('M106.5 168.5Q120 163.5 133.5 168.5C134.5 176 129 181 120 181C111 181 105.5 176 106.5 168.5Z')
        + S('M84 176q4 6 9 9M156 176q-4 6 -9 9M108 191q12 5 24 0', detail(bc, 0.3), 2.6);
    case 'rala':
      return F('M70 140C70 172 92 194 120 194C148 194 170 172 170 140C166 154 158 161 146 161.5Q133 156 120 161Q107 156 94 161.5C82 161 74 154 70 140Z', bc, ' opacity=".28"');
    default:
      return '';
  }
}

// ---------- óculos ----------
function glasses(style) {
  const silver = '#D9DCE5', gold = '#FFC93C';
  switch (style) {
    case 'juliet': {
      const lens = 'M79 121L113 123.5C114 135 108 144 98 144C88 144 80 137 79 121Z';
      const one = S(lens, OL, 9) + `<path d="${lens}" fill="#25D0F5" stroke="${silver}" stroke-width="3.6" stroke-linejoin="round"/>`
        + F('M84 133L110 127C110 136 105.5 141 98 141C91.5 141 86.5 138 84 133Z', '#FF3D7F', ' opacity=".9"')
        + S('M85.5 126.5L93 127', '#FFFFFF', 2.6);
      return both(S('M80 124L67 122', OL, 7.5) + S('M80 124L68 122.2', silver, 3.2)) + both(one)
        + S('M112 125Q120 120.5 128 125', OL, 8) + S('M112 125Q120 120.5 128 125', silver, 3.4);
    }
    case 'escuro': {
      const lens = 'M79 119h31a4 4 0 0 1 4 4v8a11 11 0 0 1 -11 11h-17a11 11 0 0 1 -11 -11v-8a4 4 0 0 1 4 -4z';
      return both(S('M76 124L67 122.5', OL, 5.5)) + both(P(lens, '#1F1C27') + S('M85 135l9 -10', '#77738A', 3) + S('M93 137l6 -7', '#4A4658', 2.4))
        + S('M113 125Q120 121 127 125', OL, 5.5);
    }
    case 'redondo': {
      const c = (x) => `<circle cx="${x}" cy="130" r="14.5" fill="rgba(255,255,255,.14)" stroke="${OL}" stroke-width="7"/><circle cx="${x}" cy="130" r="14.5" fill="none" stroke="${gold}" stroke-width="3"/>`
        + S(`M${x - 8} 124q3 -5 8 -6`, 'rgba(255,255,255,.7)', 2.2);
      return both(S('M84 127L67 123', OL, 6.5) + S('M84 127L68 123.3', gold, 2.6)) + c(98) + c(142)
        + S('M112 128Q120 123.5 128 128', OL, 7) + S('M112 128Q120 123.5 128 128', gold, 3);
    }
    case 'grau': {
      const lens = 'M83 118h30a5 5 0 0 1 5 5v13a6 6 0 0 1 -6 6h-28a6 6 0 0 1 -6 -6v-13a5 5 0 0 1 5 -5z';
      return both(S('M78 125L67 123', OL, 4.5)) + both(`<path d="${lens.replace('M83 118', 'M82 118')}" fill="rgba(255,255,255,.12)" stroke="${OL}" stroke-width="4.4" stroke-linejoin="round"/>` + S('M85 128l6 -6', 'rgba(255,255,255,.7)', 2.2))
        + S('M117 126Q120 124 123 126', OL, 4.4);
    }
    default:
      return '';
  }
}

// ---------- roupa ----------
function clothes(style, c, uid, flip) {
  const sh = luma(c) < 0.28 ? lt(c, 0.1) : dk(c, 0.2);
  const line = detail(c, 0.34);
  const alt = luma(c) > 0.8 ? '#2B2833' : '#F4F1EA'; // cor de detalhe (listras, vivos)
  const sleeveShade = both(F('M182 227C205 238 216 256 217.5 282L197 282C197 262 193 243 182 227Z', sh));
  const seams = both(S('M62 226C54 246 52 266 54 284', line, 2.6));
  const R = { back: '', front: '', sleeveless: false };
  switch (style) {
    case 'camiseta':
      R.front = P(body(NECK_CREW), c) + sleeveShade + seams
        + P('M94.5 208.5C99 237 141 237 145.5 208.5L139.5 211C135.5 227 104.5 227 100.5 211Z', sh);
      break;
    case 'moletom':
      R.back = P('M69 226C60 196 84 173 120 173C156 173 180 196 171 226Z', dk(c, 0.22));
      R.front = P(body('C103 233 137 233 141 210'), c) + sleeveShade + seams
        + P('M89 207C88 242 152 242 151 207L141.5 210C139.5 228 100.5 228 98.5 210Z', c)
        + S('M120 235.5L120 250', line, 2.6)
        + rope('M110 236C109 246 108 256 109 268', '#F4F1EA', 3.2) + rope('M130 236C131 245 132 253 131 262', '#F4F1EA', 3.2);
      break;
    case 'jersey':
      R.sleeveless = true;
      R.front = P('M58 284C54 258 62 238 80 218L96.5 211C101 238 139 238 143.5 211L160 218C178 238 186 258 182 284Z', c)
        + both(S('M83.5 222.5C68 240 61 260 64.5 284', alt, 4.6))
        + P('M92.5 210C97 244 143 244 147.5 210L141 212.5C137 234 103 234 99 212.5Z', alt)
        + ((n) => (flip ? mirror(n) : n))(S('M109 254h22l-13 30', OL, 11) + S('M109 254h22l-13 30', alt, 5.6));
      break;
    case 'time': {
      const id = `av${uid}t`;
      const v = 'L120 241L141 210';
      let stripes = '';
      for (const x of [39, 75, 111, 147, 183]) stripes += `<rect x="${x}" y="200" width="18" height="90" fill="${alt}"/>`;
      R.front = `<clipPath id="${id}"><path d="${body(v)}"/></clipPath>` + F(body(v), c)
        + `<g clip-path="url(#${id})">${stripes}</g>` + S(body(v), OL)
        + P('M94.5 207.5L120 247L145.5 207.5L139.5 210.5L120 238L100.5 210.5Z', luma(c) < 0.28 ? '#F4F1EA' : '#2B2833')
        + P('M146 242h15v8c0 7 -7.5 11 -7.5 11s-7.5 -4 -7.5 -11z', c === '#FFD21F' ? '#F4F1EA' : '#FFD21F', 3);
      break;
    }
    case 'bomber': {
      const rib = dk(c, luma(c) < 0.28 ? -0.14 : 0.3);
      R.front = P(body(NECK_CREW), '#F4F1EA')
        + S('M103 222.5C110 229 130 229 137 222.5', '#C9C4B8', 2.6)
        + both(P('M18 284C18 246 40 228 80 217L99 210C100 226 108 242 117.5 254L117.5 284Z', c)
          + F('M58 232C36 242 24 258 22.5 282L43 282C43 262 47 245 58 232Z', sh)
          + S('M62 226C54 246 52 266 54 284', line, 2.6)
          + P('M90.5 205C88 224 101 244 117.5 257L120 244.5C109 235 102.5 222 101 208Z', rib)
          + S('M93 214l8 -2M96.5 224l8 -3.5M102.5 234l7.5 -5M110 243l6.5 -6', detail(rib, 0.34), 2.2))
        + S('M120 257L120 284', OL, 6) + S('M120 258L120 284', '#C9CCD6', 2.4);
      break;
    }
    case 'regata':
      R.sleeveless = true;
      R.front = P('M70 284C68 262 72 240 84 216L101 210C101 247 139 247 139 210L156 216C168 240 172 262 170 284Z', c)
        + S('M105.5 213C106 243 134 243 134.5 213', line, 2.6)
        + both(S('M88.5 220C78 240 75 262 76.5 284', line, 2.6));
      break;
    default:
      break;
  }
  return R;
}

function chain(style) {
  const gold = '#FFC93C';
  switch (style) {
    case 'fina': {
      const d = 'M100 206C102 242 138 242 140 206';
      return S(d, OL, 6.4) + S(d, gold, 2.8);
    }
    case 'grossa': {
      const d = 'M96 204C98 254 142 254 144 204';
      return S(d, OL, 11.5) + S(d, gold, 7)
        + `<path d="${d}" fill="none" stroke="#B5820F" stroke-width="7" stroke-dasharray="1.6 6.6"/>`
        + `<path d="${d}" fill="none" stroke="#FFF1B0" stroke-width="2.2" stroke-dasharray="3 5.2" stroke-dashoffset="-2.6" stroke-linecap="round"/>`;
    }
    case 'prata': {
      const d = 'M100 206C102 240 138 240 140 206';
      return S(d, OL, 6.4) + S(d, '#D9DCE5', 2.8)
        + P('M120 232l9.5 9l-9.5 13l-9.5 -13z', '#8FE3FF', 3.2)
        + S('M111.5 241h17M116.5 241l3.5 12l3.5 -12', '#E8FBFF', 1.6);
    }
    default:
      return '';
  }
}

function earrings(style) {
  switch (style) {
    case 'argola':
      return both(`<circle cx="62.5" cy="153" r="6.6" fill="none" stroke="${OL}" stroke-width="6.4"/><circle cx="62.5" cy="153" r="6.6" fill="none" stroke="#FFC93C" stroke-width="2.8"/>`);
    case 'ponto':
      return both(`<circle cx="63" cy="148.5" r="3.8" fill="#E8FBFF" stroke="${OL}" stroke-width="2.8"/><circle cx="62" cy="147.4" r="1.1" fill="#fff"/>`);
    default:
      return '';
  }
}

function micHand(skin, sleeve) {
  const handle = 'M158 201L186 266';
  let grille = '';
  for (let i = -2; i <= 2; i++) grille += `M${n1(141 + i * 1.5)} ${n1(190 + i * 5.2)}L${n1(165 + i * 1.5)} ${n1(182 + i * 5.2)}`;
  const arm = sleeve
    ? P('M170 250C178 262 184 273 189 284L226 284C218 262 206 246 193 236Z', sleeve) + S('M172 252L194 238', detail(sleeve, 0.34), 5)
    : P('M170 250C178 262 184 273 189 284L224 284C216 262 205 246 193 236Z', skin);
  return arm
    + S(handle, OL, 16.5) + S(handle, '#2F2C38', 12) + S('M161 208l3 7', '#5A5668', 3)
    + `<circle cx="153" cy="190" r="15.5" fill="#C9CCD6" stroke="${OL}" stroke-width="${W}"/>`
    + S(grille, '#8E91A0', 1.8)
    + S('M146 181q4 -4 9 -4', '#FFFFFF', 2.6)
    + S('M160.5 202.5l9.5 -4', OL, 8.5) + S('M160.5 202.5l9.5 -4', '#FFD21F', 4.4)
    + P('M161 229C160 218 172 212 183 216C194 220 199 231 195 242C191 253 177 258 168 252C162 248 160 239 161 229Z', skin)
    + S('M166 229q9 -6 19 -3M165.5 237.5q10 -6 22 -3M168 245.5q9 -5 19 -3', dk(skin, 0.34), 2.6);
}

function backdrop(color) {
  if (!color || color === 'transparent') return '';
  const dot = dk(color, 0.2);
  let dots = '';
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 9; gx++) {
      const x = 22 + gx * 12.5 + (gy % 2) * 6.25, y = 168 + gy * 12.5;
      const dist = Math.hypot(x - 120, y - 152);
      if (dist > 101) continue;
      const t = Math.max(0, Math.min(1, (y - 160) / 90)) * Math.max(0, Math.min(1, (130 - x) / 100));
      const r = 4.6 * Math.sqrt(t);
      if (r > 0.9) dots += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}"/>`;
    }
  }
  return `<circle cx="120" cy="152" r="110" fill="${color}"/><g fill="${dot}">${dots}</g>`
    + S('M52 96A88 88 0 0 1 128 50', lt(color, 0.45), 5, ' opacity=".7"');
}

// ---------- montagem ----------
let uidSeq = 0;
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const MOODS = ['idle', 'rimando', 'hype', 'vitoria', 'derrota'];

export function avatarSVG(cfgIn, o = {}) {
  const cfg = normalize(cfgIn);
  const uid = ++uidSeq;
  const mood = MOODS.includes(o.mood) ? o.mood : 'idle';
  const skin = swatchOf('pele', cfg.pele);
  const skinSh = mix(skin, '#3A1420', 0.26);
  const hairC = swatchOf('corCabelo', cfg.corCabelo);
  const clothC = swatchOf('corRoupa', cfg.corRoupa);
  const vivid = ['azul', 'rosa', 'verde', 'roxo'].includes(cfg.corCabelo);
  const browC = vivid || cfg.corCabelo === 'preto' ? '#221E28' : dk(hairC, cfg.corCabelo === 'castanho' ? 0.4 : 0.52);

  const h = hat(cfg.chapeu, clothC);
  const hair = hairLayers(cfg.cabelo, hairC, skin);
  const longHair = ['dreadslongos', 'trancas', 'lisolongo', 'dreadspresos', 'nago'].includes(cfg.cabelo);
  const hideAll = h.tight && !longHair;
  const hairBack = hideAll ? '' : h.covers ? hair.capBack : hair.back;
  const hairFront = hideAll ? '' : h.covers ? hair.capFront : hair.front;
  const wear = clothes(cfg.roupa, clothC, uid, !!o.flip);

  let s = '';
  // costas
  s += h.back + hairBack + wear.back;
  // tronco + pescoço
  s += P('M18 284C18 246 40 228 80 217L99 208L141 208L160 217C200 228 222 246 222 284Z', skin);
  if (wear.sleeveless) s += both(S('M57 284C57 268 59.5 256 64 246', skinSh, 3)) + both(S('M44 240Q56 230 72 226', lt(skin, 0.3), 3.4));
  s += F('M99 172L99 214C104 230 136 230 141 214L141 172Z', skin)
    + F('M99 184L141 184L141 199Q120 213 99 199Z', skinSh)
    + S('M99 190L99 211M141 190L141 211', OL);
  s += wear.front + chain(cfg.corrente);
  // cabeça
  const ear = `<ellipse cx="66" cy="136" rx="9.5" ry="13.5" fill="${skin}" stroke="${OL}" stroke-width="${W}"/>` + S('M64.5 130Q60.5 136 65.5 142', skinSh, 2.8);
  s += both(ear) + earrings(cfg.brinco);
  s += P(HEAD, skin);
  const blush = mix(skin, '#FF4D5E', 0.4);
  s += both(`<ellipse cx="86" cy="155" rx="9" ry="5.5" fill="${blush}" opacity=".5"/>`);
  if (cfg.barba === 'rala') s += beard('rala', hairC, skin) ;
  s += face(cfg, mood, skin, browC);
  s += S('M114.5 149.5Q120 157 126.5 150.5', mix(skin, '#3A1420', 0.55), 3.6);
  if (cfg.barba !== 'rala') s += beard(cfg.barba, hairC, skin);
  s += mouth(cfg, mood);
  s += glasses(cfg.oculos);
  s += hairFront + h.front;
  if (o.mic) s += micHand(skin, cfg.roupa === 'moletom' || cfg.roupa === 'bomber' ? clothC : null);

  let defs = '';
  let open = '<g>';
  if (o.sticker) {
    const fid = `av${uid}s`;
    defs = `<filter id="${fid}" x="-12%" y="-12%" width="124%" height="124%" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="4.5" result="d"/><feGaussianBlur in="d" stdDeviation="2" result="b"/><feComponentTransfer in="b" result="t"><feFuncA type="linear" slope="9" intercept="-3.2"/></feComponentTransfer><feFlood flood-color="#FFFDF8"/><feComposite in2="t" operator="in" result="w"/><feMerge><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
    open = `<g filter="url(#${fid})">`;
  }
  const flipOpen = o.flip ? '<g transform="translate(240 0) scale(-1 1)">' : '<g>';
  const title = o.title ? `<title>${esc(o.title)}</title>` : '';
  const aria = o.title ? ` role="img" aria-label="${esc(o.title)}"` : ' aria-hidden="true"';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="avatar" viewBox="0 0 240 280" preserveAspectRatio="xMidYMax meet"${aria}>${title}${defs ? `<defs>${defs}</defs>` : ''}${flipOpen}${backdrop(swatchOf('fundo', cfg.fundo))}${open}${s}</g></g></svg>`;
}
