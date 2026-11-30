// ui/dicionario.js — dicionário de rimas: digita uma palavra, vê o que rima.
import { html, useState, useEffect, useRef, avisar } from './base.js?v=bd40d444';
import { carregarDicionario, silabas } from '../rima.js?v=bd40d444';
import { copiar } from '../plataforma.js?v=bd40d444';

let promessa = null;
export const dicionario = () => (promessa = promessa || carregarDicionario().catch((e) => { promessa = null; throw e; }));

const EXEMPLOS = ['batalha', 'coração', 'favela', 'verdade', 'respeito', 'caminhada', 'rua', 'vitória'];

function Grupo({ titulo, nota, palavras, aoEscolher }) {
  if (!palavras.length) return null;
  const porSilaba = new Map();
  for (const p of palavras) {
    const n = Math.min(5, silabas(p).length || 1);
    if (!porSilaba.has(n)) porSilaba.set(n, []);
    porSilaba.get(n).push(p);
  }
  return html`<section class="placa grupo-rimas">
    <h3>${titulo} <small>${nota}</small></h3>
    ${[...porSilaba.keys()].sort((a, b) => a - b).map((n) => html`<div class="campo" key=${n}>
      <span>${n === 1 ? '1 sílaba' : n >= 5 ? '5 sílabas ou mais' : n + ' sílabas'}</span>
      <div class="fichas">${porSilaba.get(n).map((p) => html`<button type="button" class="ficha" key=${p} onClick=${() => aoEscolher(p)}>${p}</button>`)}</div>
    </div>`)}
  </section>`;
}

export function DicionarioTela() {
  const [dic, setDic] = useState(null);
  const [erro, setErro] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  useEffect(() => {
    let vivo = true;
    dicionario().then((d) => vivo && setDic(d), () => vivo && setErro(true));
    return () => { vivo = false; };
  }, []);
  const termo = q.trim().toLowerCase();
  const res = dic && termo ? dic.buscar(termo, { limite: 90 }) : null;
  const sug = dic && termo && termo.length >= 2 ? dic.sugestoes(termo, 6).filter((s) => s !== termo) : [];
  const copiarTudo = async () => {
    const lista = [...res.perfeitas, ...res.toantes].join(', ');
    avisar((await copiar(lista)) ? 'Rimas copiadas.' : 'Não deu pra copiar aqui.');
  };
  return html`<div class="pagina">
    <div><span class="rotulo">Dicionário de rimas</span><h1 class="titulo">O que rima com…</h1></div>
    <div class="busca">
      <input id="busca-rima" ref=${ref} class="entrada" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite uma palavra" value=${q} onInput=${(e) => setQ(e.target.value)} />
      ${sug.length > 0 && html`<div class="sugestoes">${sug.map((s) => html`<button type="button" class="ficha" key=${s} onClick=${() => setQ(s)}>${s}</button>`)}</div>`}
    </div>
    ${erro && html`<div class="aviso-linha">Não consegui carregar a lista de palavras. Recarregue a página e tente de novo.</div>`}
    ${!dic && !erro && html`<p class="muted">Abrindo o dicionário…</p>`}
    ${dic && !termo && html`<section class="placa">
      <h2>Tenta uma dessas</h2>
      <div class="fichas">${EXEMPLOS.map((p) => html`<button type="button" class="ficha" key=${p} onClick=${() => setQ(p)}>${p}</button>`)}</div>
      <p class="muted" style="font-size:14px">${dic.tamanho.toLocaleString('pt-BR')} palavras, das mais usadas pras mais raras. Rima perfeita bate som por som; rima toante bate só nas vogais, que é o que mais rola no improviso.</p>
    </section>`}
    ${res && res.perfeitas.length + res.toantes.length === 0 && html`<section class="placa"><h2>Nada rimou com "${termo}"</h2><p class="muted">Confere a escrita (acento faz diferença) ou tenta uma palavra parecida.</p></section>`}
    ${res && res.perfeitas.length + res.toantes.length > 0 && html`
      <div class="linha-botoes" style="align-items:center">
        <span class="etiqueta amarela">${res.perfeitas.length + res.toantes.length} rimas pra "${termo}"</span>
        <button type="button" class="btn fantasma pequeno" onClick=${copiarTudo}>Copiar lista</button>
      </div>
      <${Grupo} titulo="Rimas perfeitas" nota="mesmo som do acento até o fim" palavras=${res.perfeitas} aoEscolher=${setQ} />
      <${Grupo} titulo="Rimas toantes" nota="mesmas vogais, consoantes diferentes" palavras=${res.toantes} aoEscolher=${setQ} />`}
  </div>`;
}
