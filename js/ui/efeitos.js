// ui/efeitos.js — plateia, confete e o destaque da palavra que rimou.
import { html, useEffect, useRef, useMemo } from './base.js?v=6d47569a';
import { avatarSVG, randomAvatar } from '../avatar.js?v=6d47569a';
import { mapaSVG } from '../mapas.js?v=6d47569a';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapar = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

/** Texto do verso (que vem de outra pessoa) como HTML seguro, com a última palavra marcada se rimou. */
export function marcarRima(texto, rima) {
  const t = String(texto || '');
  if (!rima) return escapar(t);
  const m = /([\p{L}\p{M}'-]+)([^\p{L}\p{M}]*)$/u.exec(t);
  if (!m) return escapar(t);
  const antes = t.slice(0, m.index);
  return `${escapar(antes)}<mark class="${rima.nivel === 2 ? 'forte' : ''}">${escapar(m[1])}</mark>${escapar(m[2])}`;
}

/** Fileira de gente na beira do palco, em blocos de pixel. Pula no ritmo; com `agito`, pula de verdade. */
export function Plateia({ agito }) {
  const gente = useMemo(() => {
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const u = 6; // tamanho do "pixel" da plateia
    const fila = (tom, base, salto) => {
      const lista = [];
      for (let x = -12; x < 2400; ) {
        const cab = (3 + Math.floor(rnd() * 2)) * u;
        const corpo = cab + 2 * u;
        const alt = (base + Math.floor(rnd() * 6)) * u;
        lista.push({ x, cab, corpo, alt, tom, bracos: rnd() > 0.5, bone: rnd() > 0.68, atraso: -(rnd() * 0.66).toFixed(2) });
        x += corpo + (salto + Math.floor(rnd() * 2)) * u;
      }
      return lista;
    };
    return [...fila('#141019', 13, 0), ...fila('#221b30', 8, 1)];
  }, []);
  const u = 6;
  return html`<div class=${'plateia' + (agito ? ' agito' : '')} aria-hidden="true">
    <svg viewBox="0 0 2400 140" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges">
      ${gente.map((g, i) => {
        const topo = 140 - g.alt;
        const { x, cab, corpo } = g;
        return html`<g class="fulano" key=${i} style=${`animation-delay:${g.atraso}s`} fill=${g.tom}>
          ${g.bracos && html`<rect x=${x} y=${topo - u * 2} width=${u} height=${cab + u * 3} /><rect x=${x + corpo - u} y=${topo - u * 3} width=${u} height=${cab + u * 4} />`}
          <rect x=${x} y=${topo + cab + u} width=${corpo} height="170" />
          <rect x=${x + u * 2} y=${topo + cab} width=${cab - u * 2} height=${u} />
          <rect x=${x + u} y=${topo} width=${cab} height=${cab} />
          <rect x=${x + u} y=${topo} width=${cab} height=${u} fill="#4a3f63" />
          ${g.bone && html`<rect x=${x + u} y=${topo + u} width=${cab + u} height=${u} fill="#4a3f63" />`}
        </g>`;
      })}
    </svg>
  </div>`;
}

const CORES = ['#ffd21f', '#ff3d7f', '#25d0f5', '#b6ff3c', '#f6f1e7'];

/** Chuva de papel picado; cada vez que `tiros` sobe, solta mais. */
export function Confete({ tiros }) {
  const ref = useRef(null);
  const pecas = useRef([]);
  const quadro = useRef(0);
  useEffect(() => {
    if (!tiros) return undefined;
    const cv = ref.current;
    if (!cv || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const ctx = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = (cv.width = cv.clientWidth * dpr);
    const h = (cv.height = cv.clientHeight * dpr);
    for (let i = 0; i < 130; i++) {
      pecas.current.push({ x: Math.random() * w, y: -Math.random() * h * 0.4, vx: (Math.random() - 0.5) * 5 * dpr, vy: (2 + Math.random() * 5) * dpr, t: (6 + Math.random() * 8) * dpr, g: Math.random() * 6.3, vg: (Math.random() - 0.5) * 0.4, cor: CORES[i % CORES.length] });
    }
    const passo = () => {
      ctx.clearRect(0, 0, w, h);
      pecas.current = pecas.current.filter((p) => p.y < h + 30);
      for (const p of pecas.current) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.06 * dpr;
        p.g += p.vg;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.g);
        ctx.fillStyle = p.cor;
        ctx.fillRect(-p.t / 2, -p.t / 4, p.t, p.t / 2);
        ctx.restore();
      }
      if (pecas.current.length) quadro.current = requestAnimationFrame(passo);
      else ctx.clearRect(0, 0, w, h);
    };
    cancelAnimationFrame(quadro.current);
    quadro.current = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro.current);
  }, [tiros]);
  return html`<canvas class="confete" ref=${ref} aria-hidden="true"></canvas>`;
}

/**
 * O lugar da batalha (mapa em pixel art) com o público lá atrás: gente de verdade do jogo (mesmos bonecos),
 * que fica no balanço e, quando sai rima boa (agito), levanta os braços e pula.
 */
export function Cenario({ mapa, semente, agito }) {
  const fundo = useMemo(() => mapaSVG(mapa), [mapa]);
  const gente = useMemo(() => {
    let s = 7;
    for (const ch of String(semente || 'roda')) s = (s * 31 + ch.charCodeAt(0)) % 2147483647;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const fila = (n) =>
      Array.from({ length: n }, () => {
        const cfg = { ...randomAvatar(rnd), fundo: 'nenhum' };
        return { parado: avatarSVG(cfg, { mood: 'idle', flip: rnd() > 0.5 }), pulando: avatarSVG(cfg, { mood: 'hype', flip: rnd() > 0.5 }), atraso: -(rnd() * 0.7).toFixed(2), sobe: Math.round(rnd() * 8) };
      });
    return { tras: fila(14), frente: fila(13) };
  }, [semente]);
  const pessoa = (g, i) => html`<span class="torcedor" key=${i} style=${`animation-delay:${g.atraso}s;margin-bottom:${g.sobe}%`}>
    <span class="parado" dangerouslySetInnerHTML=${{ __html: g.parado }}></span>
    <span class="pulando" dangerouslySetInnerHTML=${{ __html: g.pulando }}></span>
  </span>`;
  return html`<div class="cenario" aria-hidden="true">
    <div class="cenario-fundo" dangerouslySetInnerHTML=${{ __html: fundo }}></div>
    <div class=${'publico' + (agito ? ' agito' : '')}>
      <div class="fila tras">${gente.tras.map(pessoa)}</div>
      <div class="fila frente">${gente.frente.map(pessoa)}</div>
    </div>
  </div>`;
}
