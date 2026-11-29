// Folhas de conferência das skins em pixel (uso: node tools/avatar-pixel/ver.mjs)
import { chromium } from '../comum.mjs';
import * as av from '../../site/js/avatar.js';
import { writeFileSync } from 'node:fs';
const base = av.defaultAvatar();
const cel = (cfg, o = {}, leg = '', w = 128) => `<figure style="margin:0;width:${w}px"><div style="width:${w}px;height:${o.rosto ? w : Math.round(w * 1.25)}px">${av.avatarSVG(cfg, o).replace('<svg', '<svg width="100%" height="100%"')}</div><figcaption>${leg}</figcaption></figure>`;
const folha = (titulo, celulas, fundo = '#0f0d14') => `<section style="background:${fundo};padding:10px"><h2>${titulo}</h2><div style="display:flex;flex-wrap:wrap;gap:8px">${celulas.join('')}</div></section>`;
const slot = (k) => av.AVATAR_SLOTS.find((s) => s.key === k).options.map((o) => o.id);
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const paginas = {
  poses: folha('poses', [
    ...['idle', 'rimando', 'hype', 'vitoria', 'derrota'].map((m) => cel(base, { mood: m }, m)),
    cel(base, { mic: true }, 'mic'), cel(base, { mood: 'vitoria', mic: true }, 'vitoria+mic'), cel(base, { flip: true, mood: 'rimando' }, 'flip'), cel(base, { sticker: true }, 'sticker'), cel(base, { rosto: true }, 'rosto'),
    cel({ ...base, fundo: 'nenhum' }, {}, 'sem fundo'), cel({ ...base, fundo: 'nenhum' }, { rosto: true }, 'rosto s/ fundo', 64),
  ]) + folha('cabelos', slot('cabelo').flatMap((c) => [cel({ ...base, cabelo: c, barba: 'nenhuma', fundo: 'ciano' }, {}, c), cel({ ...base, cabelo: c, corCabelo: 'loiro', pele: 't2', fundo: 'nenhum', barba: 'nenhuma' }, { rosto: true }, c)])),
  chapeus: folha('chapéus x cabelos', slot('chapeu').flatMap((h) => ['dreadslongos', 'blackpower', 'lisolongo', 'trancas', 'crespo', 'puffs'].map((c) => cel({ ...base, chapeu: h, cabelo: c, fundo: 'nenhum' }, { rosto: true }, h + '/' + c, 96)))),
  pecas: folha('roupas', slot('roupa').flatMap((r) => [cel({ ...base, roupa: r, corrente: 'nenhuma', corRoupa: 'ciano' }, {}, r), cel({ ...base, roupa: r, corRoupa: 'vermelho' }, { mood: 'rimando' }, r)]))
    + folha('calças e tênis', slot('calca').flatMap((c, i) => [cel({ ...base, calca: c, corCalca: slot('corCalca')[i], tenis: slot('tenis')[i + 1], fundo: 'nenhum' }, {}, c)]).concat(slot('corrente').map((c) => cel({ ...base, corrente: c, corRoupa: 'preto', fundo: 'amarelo' }, {}, c))))
    + folha('rosto', [...slot('oculos').map((x) => cel({ ...base, oculos: x, fundo: 'nenhum' }, { rosto: true }, x, 96)), ...slot('barba').map((x) => cel({ ...base, barba: x, pele: 't3', corCabelo: 'castanho', fundo: 'nenhum' }, { rosto: true }, x, 96)), ...slot('olhos').map((x) => cel({ ...base, olhos: x, barba: 'nenhuma', cabelo: 'crespo', fundo: 'nenhum' }, { rosto: true }, x, 96)), ...slot('boca').map((x) => cel({ ...base, boca: x, barba: 'nenhuma', cabelo: 'degrade', fundo: 'nenhum' }, { rosto: true }, x, 96)), ...slot('pele').map((x) => cel({ ...base, pele: x, barba: 'nenhuma', cabelo: 'careca', brinco: 'argola', fundo: 'nenhum' }, { rosto: true }, x, 96))]),
  sorteio: folha('sorteados', Array.from({ length: 24 }, () => cel(av.randomAvatar(rnd), {}, '', 112))) + folha('no cartaz amarelo', Array.from({ length: 8 }, () => cel({ ...av.randomAvatar(rnd), fundo: 'nenhum' }, { mood: 'rimando' }, '', 112)), '#ffd21f') + folha('pequenos', Array.from({ length: 16 }, () => cel(av.randomAvatar(rnd), { rosto: true }, '', 34)).concat(Array.from({ length: 10 }, () => cel(av.randomAvatar(rnd), {}, '', 44)))),
};
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1100, height: 800 } });
for (const [nome, corpo] of Object.entries(paginas)) {
  await p.setContent(`<body style="margin:0;background:#0f0d14;color:#aaa;font:11px sans-serif"><style>h2{margin:0 0 6px;font:12px sans-serif;color:#888}figcaption{text-align:center}</style>${corpo}</body>`);
  await p.screenshot({ path: `tools/avatar-pixel/${nome}.png`, fullPage: true });
}
await b.close();
const t = Date.now(); let n = 0, soma = 0;
for (let i = 0; i < 400; i++) { const s = av.avatarSVG(av.randomAvatar(rnd), { mood: ['idle', 'rimando', 'vitoria'][i % 3], sticker: i % 2 === 0 }); soma += s.length; n++; if (/undefined|NaN/.test(s)) throw new Error('lixo no SVG'); }
console.log('ok', n, 'média', Math.round(soma / n), 'bytes', ((Date.now() - t) / n).toFixed(2), 'ms cada', 'código padrão', av.encodeAvatar(base));
