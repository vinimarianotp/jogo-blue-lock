// ui/voz.js — a rima entra pela VOZ. O microfone é o ditado do Claude: a pessoa
// fala, a plataforma devolve o texto (nunca o som). Não existe campo de digitar.
import { html, useState, useEffect, useRef, Icone, avisar } from './base.js';
import { usar } from '../plataforma.js';

/** Quebra um trecho ditado em versos (nas pausas que o ditado marca com pontuação). */
export function emVersos(texto) {
  const pedacos = String(texto || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?;:])\s+|,\s+/)
    .map((p) => p.trim().replace(/^[,.;:!?\s]+|[,;:\s]+$/g, ''))
    .filter(Boolean);
  const versos = [];
  let atual = '';
  for (const p of pedacos) {
    atual = atual ? `${atual}, ${p}` : p;
    // verso muito curto gruda no próximo; muito longo fecha
    if (atual.split(' ').length >= 4 || atual.length > 60) {
      versos.push(atual.slice(0, 100));
      atual = '';
    }
  }
  if (atual) versos.push(atual.slice(0, 100));
  return versos;
}

/**
 * Liga o microfone. aoVerso(texto) recebe cada verso pronto; aoParcial(texto) o palpite ao vivo.
 * Devolve { pronto: null (ainda abrindo) | false (não tem aqui) | true, ouvindo, parcial, alternar }.
 */
export function useVoz({ aoVerso, aoParcial }) {
  const [ditado, setDitado] = useState(undefined);
  const [ouvindo, setOuvindo] = useState(false);
  const [parcial, setParcial] = useState('');
  const cb = useRef({});
  cb.current = { aoVerso, aoParcial };
  useEffect(() => {
    let vivo = true;
    let limpar = [];
    usar('dictation').then((d) => {
      if (!vivo) return;
      setDitado(d);
      if (!d) return;
      limpar = [
        d.onPartial((e) => {
          const t = e.text || '';
          setParcial(t);
          if (cb.current.aoParcial) cb.current.aoParcial(t);
        }),
        d.onFinal((e) => {
          setParcial('');
          for (const v of emVersos(e.text)) cb.current.aoVerso && cb.current.aoVerso(v);
        }),
        d.onState((e) => setOuvindo(e.state === 'listening' || e.state === 'starting')),
      ];
    });
    return () => {
      vivo = false;
      for (const f of limpar) f();
    };
  }, []);
  // ao sair da tela (acabou a vez), fecha o microfone
  useEffect(() => () => {
    if (ditado && ditado.active()) ditado.stop().catch(() => {});
  }, [ditado]);
  const alternar = () => {
    if (!ditado) return;
    if (ouvindo) {
      ditado.stop().catch(() => {});
      return;
    }
    // precisa nascer do toque da pessoa, sem esperar nada antes
    ditado.start({ language: 'pt-BR' }).catch((e) => {
      const codigo = e && e.code;
      if (codigo === 'unavailable') ditado.start().catch(() => avisar('O microfone não abriu neste aparelho.'));
      else if (codigo === 'not_granted') avisar('O microfone está bloqueado pra esta página. Libere nas permissões.');
      else if (codigo !== 'stopped' && codigo !== 'dismissed') avisar('O microfone não abriu. Toque de novo.');
    });
  };
  const parar = () => (ditado && ditado.active() ? ditado.stop().catch(() => {}) : Promise.resolve());
  return { pronto: ditado === undefined ? null : !!ditado, ouvindo, parcial, alternar, parar };
}

/**
 * Passar a vez custa ponto, então não pode acontecer sem querer: o botão é pequeno, fica longe de onde
 * estava o microfone e só vale no segundo toque.
 */
function PassarAVez({ aoPassar }) {
  const [armado, setArmado] = useState(false);
  const t = useRef(null);
  useEffect(() => () => clearTimeout(t.current), []);
  const tocar = () => {
    if (armado) {
      clearTimeout(t.current);
      aoPassar();
      return;
    }
    setArmado(true);
    t.current = setTimeout(() => setArmado(false), 3000);
  };
  return html`<button type="button" class=${'btn pequeno passar-botao ' + (armado ? 'rosa' : 'fantasma')} onClick=${tocar}>${armado ? 'Toque de novo pra passar (perde ponto)' : 'Passar a vez'}</button>`;
}

/** O botão grandão de falar, com o que o jogo está ouvindo logo embaixo. */
export function BotaoDeVoz({ voz, dica, aoPassar, mic }) {
  // mic = { abrir(), aberto } quando o aparelho tem microfone de verdade (site): a voz vai ao vivo pra sala
  const tocar = () => {
    voz.alternar(); // o ditado tem que nascer direto do toque
    if (mic) mic.abrir();
  };
  if (voz.pronto === null) return html`<p class="dica-acao">Abrindo o microfone…</p>`;
  if (voz.pronto === false && mic) {
    // sem legenda automática neste navegador, mas a voz vai ao vivo
    return html`<div class="voz">
      ${mic.aberto
        ? html`<p class="no-ar-linha grande"><i></i> No ar: a sala está te ouvindo</p>${aoPassar && html`<${PassarAVez} aoPassar=${aoPassar} />`}`
        : html`<button type="button" class="btn mic-botao" onClick=${() => mic.abrir()}><${Icone} n="mic" /> Toque e rime</button>`}
      <p class="ouvindo">Este navegador não faz legenda: a galera te ouve, mas o jogo não conta as rimas. No Chrome conta.</p>
    </div>`;
  }
  if (voz.pronto === false) {
    return html`<div class="voz">
      <div class="aviso-linha">Aqui o microfone do jogo não abre. Ele funciona no Chrome do computador ou do Android, logado no Claude. No modo mesmo aparelho dá pra rimar ao vivo, com os jurados votando.</div>
      ${aoPassar && html`<button type="button" class="btn fantasma passar-botao" onClick=${aoPassar}>Passar a vez (perde ponto)</button>`}
    </div>`;
  }
  // Na batalha o microfone não pausa: no ar, o botão vira "passar a vez".
  if (aoPassar && voz.ouvindo) {
    return html`<div class="voz">
      <p class="no-ar-linha grande"><i></i> No ar: ${voz.parcial || 'solta o verso'}</p>
      <${PassarAVez} aoPassar=${aoPassar} />
    </div>`;
  }
  return html`<div class="voz">
    <button type="button" class=${'btn mic-botao' + (voz.ouvindo ? ' no-ar' : '')} aria-pressed=${String(voz.ouvindo)} onClick=${tocar}>
      <${Icone} n="mic" /> ${voz.ouvindo ? 'No ar · pausar' : 'Toque e rime'}
    </button>
    <p class="ouvindo" aria-live="off">${voz.ouvindo ? voz.parcial || 'Ouvindo… solta o verso' : dica || 'O jogo só escuta depois do seu toque.'}</p>
  </div>`;
}
