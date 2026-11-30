// ui/mic.js — Teste do microfone: 12 segundos falando, o jogo mostra o que ouviu e monta um relatório
// do que o aparelho fez (pra descobrir por que a voz não entra num celular específico).
import { html, useState, useEffect, useRef, Icone, avisar, useTique } from './base.js?v=6d47569a';
import { useVoz, rabo } from './voz.js?v=6d47569a';
import { relatorio, anotar } from '../diario.js?v=6d47569a';
import { copiar } from '../plataforma.js?v=6d47569a';
import { destravarAudio } from '../audio.js?v=6d47569a';
import { soltarBeat, cortarBeat, destravarMusica } from '../musica.js?v=6d47569a';
import { modoDoMic, ondeTemLegenda, ehCelular } from '../mic.js?v=6d47569a';
import { VERSAO } from '../versao.js?v=6d47569a';
import { perfil } from '../perfil.js?v=6d47569a';

const DURA = 12000;

export const dataDaVersao = () => {
  if (!VERSAO.quando) return 'de teste';
  try {
    return 'de ' + new Date(VERSAO.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return VERSAO.v;
  }
};

export function MicTela() {
  const [comBeat, setComBeat] = useState(true);
  const [fim, setFim] = useState(0); // 0 = parado
  const [versos, setVersos] = useState([]);
  const [feito, setFeito] = useState(false);
  const [texto, setTexto] = useState('');
  const lista = useRef([]);
  const voz = useVoz({
    aoVerso: (t) => {
      lista.current = [...lista.current, t];
      setVersos(lista.current);
    },
  });
  useTique(250, fim > 0);
  useEffect(() => () => cortarBeat(), []);
  const resto = fim ? Math.max(0, fim - Date.now()) : 0;
  const encerrar = async () => {
    setFim(0);
    await Promise.race([voz.parar(), new Promise((r) => setTimeout(r, 3200))]);
    cortarBeat();
    await new Promise((r) => setTimeout(r, 150));
    const palavras = lista.current.join(' ').split(/\s+/).filter(Boolean).length;
    anotar('teste', `fim: ${lista.current.length} versos, ${palavras} palavras`);
    setTexto(relatorio({ 'modo do microfone': modoDoMic(voz.pronto !== false), celular: ehCelular() ? 'sim' : 'não', 'beat no teste': comBeat ? 'sim' : 'não', 'volume do beat': Math.round((perfil.d.vol.beat || 0) * 100) + '%', 'o jogo ouviu': `${lista.current.length} versos, ${palavras} palavras` }));
    setFeito(true);
  };
  useEffect(() => {
    if (fim && resto <= 0) encerrar();
  });
  const comecar = () => {
    destravarAudio();
    destravarMusica();
    lista.current = [];
    setVersos([]);
    setFeito(false);
    anotar('teste', 'começou' + (comBeat ? ' com beat' : ' sem beat'));
    voz.abrir().then((ok) => {
      if (!ok) return;
      if (comBeat) soltarBeat('boombap');
      setFim(Date.now() + DURA);
    });
  };
  const mandar = async () => {
    if (await copiar(texto)) avisar('Relatório copiado. Agora é só colar e mandar.', 5000);
    else avisar('Não deu pra copiar sozinho: segura o dedo no texto e copia.', 6000);
  };
  const palavras = versos.join(' ').split(/\s+/).filter(Boolean).length;
  return html`<div class="pagina">
    <div><span class="rotulo">Versão ${dataDaVersao()}</span><h1 class="titulo">Teste do microfone</h1></div>
    <section class="placa">
      <p class="muted" style="font-size:14.5px">São 12 segundos. Toque, rime qualquer coisa em voz alta e o jogo mostra o que ouviu. Se não ouvir, o relatório aqui embaixo diz o que o seu aparelho fez.</p>
      ${voz.pronto === false && html`<div class="aviso-linha">Neste navegador o jogo não consegue escrever a sua rima. ${ondeTemLegenda()}</div>`}
      ${fim > 0
        ? html`<div class="voz">
            <p class="no-ar-linha grande"><i></i> ${Math.ceil(resto / 1000)} s · ${rabo(voz.parcial, 34) || (voz.noAr ? 'pode falar' : 'abrindo…')}</p>
            <button type="button" class="btn fantasma pequeno" onClick=${encerrar}>Parar agora</button>
          </div>`
        : voz.abrindo
        ? html`<p class="no-ar-linha grande abrindo"><i></i> Abrindo o microfone…</p>`
        : html`<button type="button" class="btn mic-botao" disabled=${voz.pronto !== true} onClick=${comecar}><${Icone} n="mic" /> ${feito ? 'Testar de novo' : 'Testar o microfone'}</button>
            <label class="volume-beat" style="justify-content:center"><input type="checkbox" checked=${comBeat} onChange=${(e) => setComBeat(e.target.checked)} style="flex:none;min-width:0" /> <span>com o beat tocando (igual na batalha)</span></label>`}
      ${(versos.length > 0 || feito) && html`<div class="caderno" style="max-height:none">
        ${versos.length === 0 ? html`<p class="muted" style="font-weight:500">O jogo não ouviu nenhuma palavra.</p>` : versos.map((v, i) => html`<p key=${i}>${v}</p>`)}
      </div>`}
      ${feito && html`<div class=${palavras > 0 ? 'aviso-linha ok' : 'aviso-linha'}>${palavras > 0 ? `Funcionou: o jogo ouviu ${palavras} ${palavras === 1 ? 'palavra' : 'palavras'}. Se faltou muita coisa, testa de novo sem o beat pra comparar.` : 'Não ouviu nada. Copia o relatório e manda pra quem cuida do jogo.'}</div>`}
    </section>
    ${feito && html`<section class="placa">
      <h2>Relatório</h2>
      <button type="button" class="btn" onClick=${mandar}><${Icone} n="copiar" /> Copiar relatório</button>
      <textarea class="entrada relatorio" readonly rows="10" onFocus=${(e) => e.target.select()}>${texto}</textarea>
      <small class="muted">Não leva seu nome nem o que você rimou: só o modelo do aparelho, a versão do jogo e o que o microfone fez.</small>
    </section>`}
  </div>`;
}
