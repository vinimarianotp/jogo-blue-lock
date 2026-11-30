// ui/mic.js — Teste do microfone: 12 segundos falando, o jogo mostra o que ouviu e monta um relatório
// do que o aparelho fez (pra descobrir por que a voz não entra num celular específico).
import { html, useState, useEffect, useRef, Icone, avisar, useTique } from './base.js?v=21b3c698';
import { useVoz, rabo } from './voz.js?v=21b3c698';
import { relatorio, anotar } from '../diario.js?v=21b3c698';
import { copiar } from '../plataforma.js?v=21b3c698';
import { destravarAudio } from '../audio.js?v=21b3c698';
import { soltarBeat, cortarBeat, destravarMusica } from '../musica.js?v=21b3c698';
import { modoDoMic, ondeTemLegenda, ehCelular } from '../mic.js?v=21b3c698';
import { VERSAO } from '../versao.js?v=21b3c698';
import { perfil } from '../perfil.js?v=21b3c698';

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
  // No computador o teste também escuta o microfone direto, pra mostrar se o som está chegando e de qual microfone.
  const [nivel, setNivel] = useState(0);
  const [aparelho, setAparelho] = useState('');
  const captura = useRef(null); // { fluxo, ctx, timer, max }
  const soltarCaptura = () => {
    const c = captura.current;
    captura.current = null;
    if (!c) return 0;
    clearInterval(c.timer);
    for (const t of c.fluxo.getTracks()) t.stop();
    c.ctx.close().catch(() => {});
    setNivel(0);
    return c.max;
  };
  const abrirCaptura = async () => {
    if (modoDoMic(true) === 'legenda' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const medidor = ctx.createAnalyser();
      medidor.fftSize = 1024;
      ctx.createMediaStreamSource(fluxo).connect(medidor);
      const amostra = new Float32Array(medidor.fftSize);
      const c = { fluxo, ctx, max: 0, timer: 0 };
      c.timer = setInterval(() => {
        medidor.getFloatTimeDomainData(amostra);
        let soma = 0;
        for (let i = 0; i < amostra.length; i++) soma += amostra[i] * amostra[i];
        const v = Math.min(1, Math.sqrt(soma / amostra.length) * 6);
        c.max = Math.max(c.max, v);
        setNivel(v);
      }, 100);
      captura.current = c;
      const nome = (fluxo.getAudioTracks()[0] || {}).label || 'microfone padrão';
      setAparelho(nome);
      anotar('captura', 'teste ouvindo direto: ' + nome);
    } catch (e) {
      anotar('captura', 'teste não conseguiu ouvir direto: ' + ((e && e.name) || 'erro'));
    }
  };
  const [maximo, setMaximo] = useState(-1); // -1 = não mediu (celular ou dentro do Claude)
  const voz = useVoz({
    aoVerso: (t) => {
      lista.current = [...lista.current, t];
      setVersos(lista.current);
    },
  });
  useTique(250, fim > 0);
  useEffect(() => () => {
    cortarBeat();
    soltarCaptura();
  }, []);
  const resto = fim ? Math.max(0, fim - Date.now()) : 0;
  const encerrar = async () => {
    setFim(0);
    await Promise.race([voz.parar(), new Promise((r) => setTimeout(r, 3200))]);
    const tinhaCaptura = !!captura.current;
    const pico = soltarCaptura();
    setMaximo(tinhaCaptura ? pico : -1);
    anotar('captura', tinhaCaptura ? 'som mais alto no teste: ' + Math.round(pico * 100) + '%' : 'sem medida direta do som');
    cortarBeat();
    await new Promise((r) => setTimeout(r, 150));
    const palavras = lista.current.join(' ').split(/\s+/).filter(Boolean).length;
    anotar('teste', `fim: ${lista.current.length} versos, ${palavras} palavras`);
    setTexto(relatorio({ 'modo do microfone': modoDoMic(voz.pronto !== false), celular: ehCelular() ? 'sim' : 'não', 'beat no teste': comBeat ? 'sim' : 'não', 'volume do beat': Math.round((perfil.d.vol.beat || 0) * 100) + '%', microfone: tinhaCaptura ? `${aparelho} · som mais alto ${Math.round(pico * 100)}%` : 'sem medida direta', 'o jogo ouviu': `${lista.current.length} versos, ${palavras} palavras` }));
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
    setMaximo(-1);
    anotar('teste', 'começou' + (comBeat ? ' com beat' : ' sem beat'));
    abrirCaptura();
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
            ${captura.current && html`<div class="vu" role="img" aria-label="Som chegando do microfone"><i style=${`width:${Math.round(nivel * 100)}%`}></i></div>
              <p class="ouvindo quebra">Microfone: ${aparelho}. A barra tem que mexer quando você fala.</p>`}
            <button type="button" class="btn fantasma pequeno" onClick=${encerrar}>Parar agora</button>
          </div>`
        : voz.abrindo
        ? html`<p class="no-ar-linha grande abrindo"><i></i> Abrindo o microfone…</p>`
        : html`<button type="button" class="btn mic-botao" disabled=${voz.pronto !== true} onClick=${comecar}><${Icone} n="mic" /> ${feito ? 'Testar de novo' : 'Testar o microfone'}</button>
            <label class="volume-beat" style="justify-content:center"><input type="checkbox" checked=${comBeat} onChange=${(e) => setComBeat(e.target.checked)} style="flex:none;min-width:0" /> <span>com o beat tocando (igual na batalha)</span></label>`}
      ${(versos.length > 0 || feito) && html`<div class="caderno" style="max-height:none">
        ${versos.length === 0 ? html`<p class="muted" style="font-weight:500">O jogo não ouviu nenhuma palavra.</p>` : versos.map((v, i) => html`<p key=${i}>${v}</p>`)}
      </div>`}
      ${feito && html`<div class=${palavras > 0 ? 'aviso-linha ok' : 'aviso-linha'}>${palavras > 0
        ? `Funcionou: o jogo ouviu ${palavras} ${palavras === 1 ? 'palavra' : 'palavras'}. Se faltou muita coisa, testa de novo sem o beat pra comparar.`
        : maximo >= 0 && maximo < 0.04
        ? `O navegador não recebeu som nenhum do microfone "${aparelho}". Ele pode estar mudo ou ser o microfone errado: clica no ícone ao lado do endereço da página (cadeado ou microfone) e escolhe o microfone certo, ou confere em Configurações de som do Windows qual é o microfone de entrada.`
        : maximo >= 0.04
        ? `O microfone "${aparelho}" está pegando a sua voz, mas o navegador não escreveu nada. A escrita da rima só funciona no Google Chrome (no Opera GX, Brave e Firefox não). Se já é o Chrome, testa de novo sem o beat.`
        : 'Não ouviu nada. Copia o relatório e manda pra quem cuida do jogo.'}</div>`}
    </section>
    ${feito && html`<section class="placa">
      <h2>Relatório</h2>
      <button type="button" class="btn" onClick=${mandar}><${Icone} n="copiar" /> Copiar relatório</button>
      <textarea class="entrada relatorio" readonly rows="10" onFocus=${(e) => e.target.select()}>${texto}</textarea>
      <small class="muted">Não leva seu nome nem o que você rimou: só o modelo do aparelho, a versão do jogo e o que o microfone fez.</small>
    </section>`}
  </div>`;
}
