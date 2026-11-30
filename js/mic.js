// mic.js — quem usa o microfone neste aparelho.
// No site existem dois jeitos de ouvir o MC: a LEGENDA (o reconhecimento de voz do navegador, que vira verso,
// rima e nota) e a VOZ AO VIVO (a página captura o microfone e manda o som pra sala, e mede o encaixe no beat).
// No computador os dois andam juntos. No celular eles brigam pelo mesmo microfone: com a página capturando, o
// reconhecimento recebe silêncio (ou erro) e fecha sozinho. Então no celular vale um só, e o padrão é a legenda.
import { perfil } from './perfil.js?v=780ee156';
import { ehCelular } from './plataforma.js?v=780ee156';

let brigou = false; // nesta visita os dois brigaram também aqui: fica só a legenda

/** 'tudo' (legenda + voz ao vivo) · 'legenda' · 'voz' · 'nada' */
export function modoDoMic(temLegenda) {
  const noSite = !!(window.claude && window.claude.web);
  if (!noSite) return temLegenda ? 'legenda' : 'nada'; // dentro do Claude a página não captura microfone
  if (!temLegenda) return 'voz';
  if (ehCelular()) return perfil.d.micCel === 'voz' ? 'voz' : 'legenda';
  return brigou ? 'legenda' : 'tudo';
}

export const marcarBriga = () => {
  brigou = true;
};

export { ehCelular };

/** Este navegador não escreve a rima: diz onde escreve, conforme o aparelho. */
export function ondeTemLegenda() {
  const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
  if (/\bOPR\/|\bOpera\b/i.test(ua)) return 'No Opera (e no Opera GX) isso não funciona: abre o jogo no Google Chrome ou no Edge.';
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'No iPhone a escrita da rima só funciona no Safari (com o Ditado ligado em Ajustes > Geral > Teclado).';
  if (/android/i.test(ua)) return 'No Android a escrita da rima funciona no Google Chrome (com o app Google ativado).';
  return 'A escrita da rima funciona no Google Chrome (no Opera GX, Brave e Firefox não).';
}
