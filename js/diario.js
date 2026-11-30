// diario.js — caderninho do que acontece com o microfone e o som NESTE aparelho (fica só na memória da aba).
// Serve pro "Teste do microfone": quando a voz não entra, o relatório mostra o que o aparelho fez de verdade.
import { VERSAO } from './versao.js?v=780ee156';

const T0 = Date.now();
const linhas = [];

export function anotar(tipo, texto) {
  linhas.push([Date.now() - T0, tipo, String(texto == null ? '' : texto).slice(0, 110)]);
  if (linhas.length > 180) linhas.shift();
}

// a ponte do site (web/claude-web.js) avisa cada passo do reconhecedor de voz do aparelho
try {
  window.addEventListener('bdr:voz', (e) => {
    const d = (e && e.detail) || {};
    anotar('rec', d.e + (d.x ? ' ' + d.x : ''));
  });
  document.addEventListener('visibilitychange', () => anotar('aba', document.hidden ? 'escondida' : 'na frente'));
} catch {
  /* sem janela (teste fora do navegador) */
}

/** Texto pra copiar e mandar: versão, aparelho e os últimos acontecimentos. Não leva nome nem os versos. */
export function relatorio(extra = {}) {
  const n = typeof navigator === 'undefined' ? {} : navigator;
  const w = typeof window === 'undefined' ? {} : window;
  const cab = [
    'BATALHA DE RIMA · relatório do microfone',
    `versão: ${VERSAO.v} ${VERSAO.quando}`,
    `onde: ${w.claude && w.claude.web ? 'site' : 'dentro do Claude'}`,
    `aparelho: ${n.userAgent || '?'}`,
    `toque: ${n.maxTouchPoints || 0}`,
    `reconhecimento de voz: ${w.SpeechRecognition ? 'tem' : w.webkitSpeechRecognition ? 'tem (webkit)' : 'NÃO TEM'}`,
    `captura de microfone: ${n.mediaDevices && n.mediaDevices.getUserMedia ? 'tem' : 'NÃO TEM'}`,
    ...Object.entries(extra).map(([k, v]) => `${k}: ${v}`),
    '--- acontecimentos (segundos desde que a página abriu)',
  ];
  return cab.concat(linhas.map(([t, tipo, x]) => `${(t / 1000).toFixed(1).padStart(6)} ${tipo} ${x}`)).join('\n');
}
