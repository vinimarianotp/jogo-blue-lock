// robo-voz.js — a voz do Robô MC. Cada fala do repertório tem um áudio gravado (site/audio/robo/), então ele
// tem voz em qualquer aparelho, sem depender da voz sintética do celular. Linha que veio da IA (não está no
// repertório) cai na voz do aparelho.
import { chaveDaFala } from './robo.js?v=bd40d444';
import { DURACAO_DAS_FALAS } from './robo-falas.js?v=bd40d444';
import { carregarAudio, tocarAudio } from './audio.js?v=bd40d444';

const urlDa = (chave) => new URL(`../audio/robo/${chave}.mp3`, import.meta.url);

/** Tem voz gravada pra essa linha? -> chave do arquivo ou '' */
export const falaGravada = (texto) => {
  const k = chaveDaFala(texto);
  return k && DURACAO_DAS_FALAS[k] ? k : '';
};

/** Quanto dura a fala gravada dessa linha (ms), ou 0. */
export const duracaoDaFala = (texto) => DURACAO_DAS_FALAS[falaGravada(texto)] || 0;

/** Já vai baixando as falas de uma vez inteira (pra não ter espera entre um verso e outro). */
export function prepararFalas(linhas) {
  return Promise.all(linhas.map((l) => (falaGravada(l) ? carregarAudio(urlDa(falaGravada(l))) : null)));
}

/** O áudio de uma fala, pronto (pro clipe). */
export const audioDaFala = (texto) => (falaGravada(texto) ? carregarAudio(urlDa(falaGravada(texto))) : Promise.resolve(null));

let tocando = null;

/** Fala a linha com a voz gravada. Resolve true quando acabou de falar; false se não tem gravação (ou não tocou). */
export async function falarGravado(texto) {
  const k = falaGravada(texto);
  if (!k) return false;
  const buf = await carregarAudio(urlDa(k));
  const t = tocarAudio(buf, { volume: 1.25 });
  if (!t) return false;
  tocando = t;
  await t.fim;
  if (tocando === t) tocando = null;
  return true;
}

export function calarGravado() {
  if (tocando) tocando.parar();
  tocando = null;
}
