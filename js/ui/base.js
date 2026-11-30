// ui/base.js — peças pequenas que todas as telas usam.
import { h, html, render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from '../vendor/preact-htm.js?v=780ee156';
import { avatarSVG } from '../avatar.js?v=780ee156';
import { perfil } from '../perfil.js?v=780ee156';

export { h, html, render, useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect };

/** Boneco em pixel (cfg pode ser o código curto da skin). `rosto` recorta só a cabeça, pra lugares pequenos. */
export function Av({ cfg, mood, mic, flip, sticker, rosto, classe, titulo }) {
  const svg = useMemo(() => {
    try {
      return avatarSVG(cfg, { mood, mic, flip, sticker, rosto, title: titulo });
    } catch (e) {
      console.error('avatar', e);
      return '';
    }
  }, [typeof cfg === 'string' ? cfg : JSON.stringify(cfg), mood, mic, flip, sticker, rosto, titulo]);
  return html`<span class=${'av ' + (classe || '')} dangerouslySetInnerHTML=${{ __html: svg }}></span>`;
}

const TRACOS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  fechar: 'M6 6l12 12M18 6L6 18',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M8.5 21h7',
  copiar: 'M9 9h10v11H9zM5 15V4h10',
  gente: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3.5 5.5',
  trofeu: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1A3.5 3.5 0 0 1 16 10.5M12 13v4M8.5 20h7M10 17h4',
  livro: 'M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9M9 8.5h4',
  alvo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  camisa: 'M8.5 4L4 6.5l1.8 4 2.2-1V20h8V9.5l2.2 1 1.8-4L15.5 4a3.5 3.5 0 0 1-7 0z',
  casa: 'M4 11l8-7 8 7M6.5 9.5V20h11V9.5M10 20v-5h4v5',
  martelo: 'M13.5 5.5l5 5M11 8l5 5M12.2 6.8l-6.7 6.7 2 2 6.7-6.7M4 20h9M16.5 3.5l4 4-2.5 2.5-4-4z',
  megafone: 'M4 10v4l3 .5V9.5zM7 9.5l10-4.5v14l-10-4.5M8.5 15l1 4.5h2.5l-1-4M20 9.5v5',
  tocar: 'M8 5.5v13l11-6.5z',
  parar: 'M7 7h10v10H7z',
  pular: 'M6 6v12l9-6zM18 6v12',
  embaralhar: 'M4 7h3.5c5 0 5 10 10 10H20M4 17h3.5c1.6 0 2.7-1 3.6-2.4M20 7h-2.5c-1.6 0-2.7 1-3.6 2.4M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5',
  som: 'M5 10v4h3l5 4V6l-5 4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  certo: 'M5 12.5l4.5 4.5L19 7.5',
  coroa: 'M4 18h16M4.5 8l3.5 5 4-7 4 7 3.5-5-1.5 10h-12z',
  sair: 'M10 4.5H5.5v15H10M14 8l4 4-4 4M9 12h9',
  dado: 'M5 5h14v14H5zM9 9h.01M15 9h.01M9 15h.01M15 15h.01M12 12h.01',
  mais: 'M12 5v14M5 12h14',
  lixo: 'M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10 10.5v6M14 10.5v6',
  celular: 'M8 3.5h8a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19V5A1.5 1.5 0 0 1 8 3.5zM10.5 17.5h3',
  enviar: 'M4 12l16-7-6 16-3-6.5z',
  robo: 'M12 3v3M6.5 6h11A1.5 1.5 0 0 1 19 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 16.5v-9A1.5 1.5 0 0 1 6.5 6zM9 11h.01M15 11h.01M9.5 14.5h5M2.5 11v3M21.5 11v3',
};

export function Icone({ n }) {
  return html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${TRACOS[n] || ''} /></svg>`;
}

export function usePerfil() {
  const [, set] = useState(0);
  useEffect(() => perfil.aoMudar(() => set((x) => x + 1)), []);
  return perfil.d;
}

/** Redesenha quando a sala muda. */
export function useSala(sala) {
  const [, set] = useState(0);
  useEffect(() => (sala ? sala.aoMudar(() => set((x) => x + 1)) : undefined), [sala]);
}

/** Redesenha a cada `ms` (cronômetros). */
export function useTique(ms, ligado = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!ligado) return undefined;
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, ligado]);
}

export function Segmento({ valor, opcoes, aoEscolher, travado, rotulo }) {
  return html`<div class="segmento" role="group" aria-label=${rotulo}>
    ${opcoes.map(
      (o) => html`<button type="button" key=${o.v} aria-pressed=${String(valor === o.v)} disabled=${travado} onClick=${() => aoEscolher(o.v)}>${o.t}</button>`
    )}
  </div>`;
}

export function Modal({ titulo, aoFechar, children }) {
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && aoFechar && aoFechar();
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, [aoFechar]);
  return html`<div class="modal-fundo" onClick=${(e) => e.target === e.currentTarget && aoFechar && aoFechar()}>
    <div class="modal" role="dialog" aria-modal="true" aria-label=${titulo}>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
        <h2>${titulo}</h2>
        ${aoFechar && html`<button type="button" class="icone-btn" aria-label="Fechar" onClick=${aoFechar}><${Icone} n="fechar" /></button>`}
      </div>
      ${children}
    </div>
  </div>`;
}

// ------------------------------------------------------------------ avisos
let avisos = [];
let idAviso = 0;
const ouvintes = new Set();

export function avisar(texto, ms = 2600) {
  const a = { id: ++idAviso, texto };
  avisos = [...avisos, a].slice(-3);
  for (const cb of ouvintes) cb();
  setTimeout(() => {
    avisos = avisos.filter((x) => x !== a);
    for (const cb of ouvintes) cb();
  }, ms);
}

export function Avisos() {
  const [, set] = useState(0);
  useEffect(() => {
    const cb = () => set((x) => x + 1);
    ouvintes.add(cb);
    return () => ouvintes.delete(cb);
  }, []);
  return html`<div class="avisos" role="status" aria-live="polite">${avisos.map((a) => html`<div class="aviso" key=${a.id}>${a.texto}</div>`)}</div>`;
}

export const irPara = (rota) => {
  if (location.hash.replace('#', '') === rota) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = rota ? '#' + rota : '';
};

export const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s);
};
