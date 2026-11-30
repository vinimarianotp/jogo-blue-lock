// plataforma.js — o que vem de fora da página: as capacidades do Claude
// (sala ao vivo, ditado, IA) e a memória do navegador. Tudo aqui pode faltar,
// então todo mundo que usa precisa saber viver sem.

/** Pega uma capacidade da página publicada; null quando não existe pra este visitante. */
export async function usar(nome) {
  try {
    const c = window.claude;
    if (!c || typeof c.use !== 'function') return null;
    return (await c.use(nome)) ?? null;
  } catch {
    return null;
  }
}

function caixa(tipo) {
  try {
    const s = window[tipo];
    const k = '__bdr_teste';
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch {
    return null;
  }
}

function criarGuarda(tipo) {
  const memoria = new Map();
  let s;
  const pegar = () => (s === undefined ? (s = caixa(tipo)) : s);
  return {
    ler(chave, padrao) {
      try {
        const bruto = pegar() ? pegar().getItem('bdr:' + chave) : memoria.get(chave);
        return bruto == null ? padrao : JSON.parse(bruto);
      } catch {
        return padrao;
      }
    },
    gravar(chave, valor) {
      const bruto = JSON.stringify(valor);
      memoria.set(chave, bruto);
      try {
        if (pegar()) pegar().setItem('bdr:' + chave, bruto);
      } catch {
        /* sem espaço ou bloqueado: fica só na memória */
      }
    },
  };
}

/** Fica neste navegador (perfil, skin, pontos). */
export const guarda = criarGuarda('localStorage');
/** Fica só nesta aba (identidade dentro da sala) — duas abas viram dois jogadores. */
export const guardaDaAba = criarGuarda('sessionStorage');

/** Celular ou tablet (?celular=1 força, pros roteiros de teste). */
export function ehCelular() {
  try {
    if (/[?&]celular=1/.test(location.search)) return true;
    const ua = navigator.userAgent || '';
    return /android|iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  } catch {
    return false;
  }
}

/**
 * (no site) Nome do navegador quando ele não deixa o jogo escrever a rima falada, ou '' quando deixa.
 * Opera/Opera GX e Brave têm a função só de enfeite; Firefox nem tem.
 */
export function navegadorSemLegenda() {
  try {
    if (!(window.claude && window.claude.web)) return '';
    const ua = navigator.userAgent || '';
    if (/\bOPR\/|\bOpera\b/i.test(ua)) return 'Opera';
    if (navigator.brave) return 'Brave';
    if (/firefox/i.test(ua)) return 'Firefox';
    if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) return 'este navegador';
    return '';
  } catch {
    return '';
  }
}

export function idAleatorio(n = 8) {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  const bytes = new Uint8Array(n);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < n; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < n; i++) s += letras[bytes[i] % letras.length];
  return s;
}

/** Copia texto; devolve false quando o navegador recusa (aí a tela mostra o texto pra copiar na mão). */
export async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

export function bytesJson(obj) {
  try {
    return new TextEncoder().encode(JSON.stringify(obj)).length;
  } catch {
    return Infinity;
  }
}
