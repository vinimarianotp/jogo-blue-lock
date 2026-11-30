// ui/voz.js — a rima entra pela VOZ. O microfone é o ditado do Claude: a pessoa
// fala, a plataforma devolve o texto (nunca o som). Não existe campo de digitar.
import { html, useState, useEffect, useRef, Icone, avisar } from './base.js?v=21b3c698';
import { usar } from '../plataforma.js?v=21b3c698';
import { nivelRima, limpar } from '../rima.js?v=21b3c698';
import { anotar } from '../diario.js?v=21b3c698';
import { ondeTemLegenda } from '../mic.js?v=21b3c698';

const MAX_PALAVRAS = 12; // um verso de batalha raramente passa disso
const MIN_PALAVRAS = 4;
const pesa = (p) => limpar(p).length >= 3; // "de", "que", "e" não fecham verso

/**
 * Fala comprida sem pontuação (o reconhecimento de voz do navegador não pontua, e quem rima sem respirar
 * manda vários versos de uma vez): quebra em versos procurando onde a rima fecha. Nada é cortado fora.
 */
function quebrarPorRima(texto) {
  const palavras = texto.split(' ').filter(Boolean);
  if (palavras.length < 2 * MIN_PALAVRAS) return [texto];
  const linhas = [];
  let ini = 0;
  let alvo = '';
  while (palavras.length - ini >= 2 * MIN_PALAVRAS) {
    const de = ini + MIN_PALAVRAS - 1;
    const ate = Math.min(ini + MAX_PALAVRAS - 1, palavras.length - MIN_PALAVRAS - 1);
    let corte = -1;
    // 1º: fecha onde rima com o fim do verso anterior
    if (alvo) for (let e = de; e <= ate && corte < 0; e++) if (pesa(palavras[e]) && nivelRima(palavras[e], alvo) >= 1) corte = e;
    // 2º: fecha numa palavra que vai rimar com outra logo adiante (o par do verso seguinte)
    for (let e = de; e <= ate && corte < 0; e++) {
      if (!pesa(palavras[e])) continue;
      for (let f = e + MIN_PALAVRAS; f <= Math.min(e + MAX_PALAVRAS, palavras.length - 1); f++) {
        if (pesa(palavras[f]) && nivelRima(palavras[e], palavras[f]) >= 1) {
          corte = e;
          break;
        }
      }
    }
    // sem rima à vista: se o que sobrou cabe num verso, fica inteiro; senão, verso de tamanho médio
    if (corte < 0) {
      if (palavras.length - ini <= MAX_PALAVRAS) break;
      corte = Math.min(ini + 7, ate);
    }
    linhas.push(palavras.slice(ini, corte + 1).join(' '));
    alvo = palavras[corte];
    ini = corte + 1;
  }
  if (ini < palavras.length) linhas.push(palavras.slice(ini).join(' '));
  return linhas;
}

/** Quebra um trecho ditado em versos: nas pausas que o ditado marca com pontuação e, sem pontuação, onde a rima fecha. */
export function emVersos(texto) {
  const pedacos = String(texto || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?;:])\s+|,\s+/)
    .map((p) => p.trim().replace(/^[,.;:!?\s]+|[,;:\s]+$/g, ''))
    .filter(Boolean);
  const versos = [];
  let atual = '';
  const fechar = () => {
    if (atual) for (const l of quebrarPorRima(atual)) versos.push(l.slice(0, 100));
    atual = '';
  };
  for (const p of pedacos) {
    atual = atual ? `${atual}, ${p}` : p;
    // verso muito curto gruda no próximo; muito longo fecha
    if (atual.split(' ').length >= 4 || atual.length > 60) fechar();
  }
  fechar();
  return versos;
}

/** O fim do que está sendo dito agora (o começo já passou: quem olha a tela quer ver a última palavra). */
export const rabo = (texto, n = 46) => {
  const t = String(texto || '').trim();
  return t.length > n ? '…' + t.slice(-n).replace(/^\S*\s/, '') : t;
};

/**
 * Liga o microfone. aoVerso(texto) recebe cada verso pronto; aoParcial(texto) o palpite ao vivo.
 * Devolve { pronto: null (ainda carregando) | false (não tem aqui) | true, estado, ouvindo, abrindo, noAr,
 * parcial, alternar, abrir, parar }.
 *
 * Dois cuidados que fazem diferença na rima:
 * - o microfone leva um instante pra abrir depois do toque: "abrindo" e "noAr" são coisas diferentes;
 * - o texto chega atrasado: ao parar, o que ainda estava saindo da boca é entregue como verso, não jogado fora.
 */
/** O microfone fechou sem ninguém pedir: explica o porquê em vez de só sumir. */
const PORQUE_FECHOU = {
  not_granted: 'O microfone está bloqueado pra esta página. Libere nas permissões do navegador.',
  audio_capture: 'O microfone está ocupado por outro app ou outra aba. Fecha o outro e toca de novo.',
  network: 'A legenda de voz deste navegador não respondeu. Ela funciona no Google Chrome (no Opera GX, Brave e Firefox não).',
  upstream_error: 'A legenda de voz deste navegador não funcionou. Abre o jogo no Google Chrome.',
  needs_tap: 'O microfone fechou e este aparelho só reabre com toque. Toque no microfone de novo.',
  no_start: 'Este navegador não abriu o microfone pra escrever a rima. Isso funciona no Google Chrome (no Opera GX, Brave e Firefox não). Abre o jogo no Chrome.',
  demorou: 'O microfone não abriu. Se apareceu um pedido de permissão do microfone, clica em Permitir e toca de novo.',
  service_off: 'O reconhecimento de voz está desligado neste aparelho. No iPhone: Ajustes > Geral > Teclado > Ativar Ditado. No Android: deixe o app Google ativado.',
  unavailable: 'Este navegador não tem legenda de voz. Abre o jogo no Google Chrome.',
};

export function useVoz({ aoVerso, aoParcial, aoProblema, ligado = true }) {
  const [ditado, setDitado] = useState(undefined);
  const [estado, setEstado] = useState('idle');
  const [parcial, setParcial] = useState('');
  const cb = useRef({});
  cb.current = { aoVerso, aoParcial, aoProblema };
  const ref = useRef({ ditado: null, solto: '', limpar: [], pediuParar: true, ouviu: false });
  useEffect(() => {
    if (!ligado) return undefined; // quem só assiste não pede microfone nenhum
    let vivo = true;
    const r = ref.current;
    const entregar = (texto) => {
      for (const v of emVersos(texto)) cb.current.aoVerso && cb.current.aoVerso(v);
    };
    usar('dictation').then((d) => {
      if (!vivo) return;
      r.ditado = d || null;
      setDitado(d);
      if (!d) return;
      r.limpar = [
        d.onPartial((e) => {
          const t = e.text || '';
          if (t) {
            r.ouviu = true;
            r.textoEm = Date.now();
          }
          r.solto = t;
          setParcial(t);
          if (cb.current.aoParcial) cb.current.aoParcial(t);
        }),
        d.onFinal((e) => {
          anotar('mic', 'verso com ' + String(e.text || '').trim().split(/\s+/).filter(Boolean).length + ' palavras');
          r.ouviu = true;
          r.textoEm = Date.now();
          r.solto = '';
          setParcial('');
          entregar(e.text);
        }),
        d.onState((e) => {
          // fechou com um pedaço ainda sem virar verso: ele vale (era o fim da rima)
          if (e.state === 'idle' && r.solto) {
            const t = r.solto;
            r.solto = '';
            setParcial('');
            entregar(t);
          }
          anotar('mic', 'estado ' + e.state + (e.reason ? ' (' + e.reason + ')' : '') + (e.state === 'idle' && !r.pediuParar ? ' SEM NINGUÉM PEDIR' : ''));
          setEstado(e.state);
          // fechou sozinho (ninguém pediu): diz o motivo, e se a legenda deste navegador não funciona, desiste dela
          if (e.state === 'listening') r.silencioso = false; // abriu de verdade: daqui pra frente, se fechar, avisa
          if (e.state === 'idle' && !r.pediuParar && !r.silencioso && PORQUE_FECHOU[e.reason]) {
            avisar(PORQUE_FECHOU[e.reason], 8000);
            if (cb.current.aoProblema) cb.current.aoProblema(e.reason, true);
            if (!r.ouviu && (e.reason === 'network' || e.reason === 'upstream_error' || e.reason === 'unavailable' || e.reason === 'no_start')) {
              r.ditado = null;
              setDitado(null); // daqui pra frente o jogo trata este navegador como sem legenda
            }
          }
        }),
      ];
      // (só no site) o reconhecedor tropeçou e vai tentar de novo: quem estiver segurando o microfone solta
      if (typeof d.onTrouble === 'function') {
        r.limpar.push(
          d.onTrouble((e) => {
            anotar('mic', 'tropeço ' + e.code + ' tentativa ' + e.attempt);
            if (e.code === 'waiting_permission') avisar('O navegador está pedindo permissão do microfone: clica em Permitir (o aviso aparece perto do endereço da página).', 9000);
            if (cb.current.aoProblema) cb.current.aoProblema(e.code, false);
          }),
        );
      }
    });
    return () => {
      vivo = false;
      const soltar = () => {
        for (const f of r.limpar) f();
        r.limpar = [];
      };
      // ao sair da tela fecha o microfone, mas espera as últimas palavras chegarem antes de largar a escuta
      if (r.ditado && r.ditado.active()) {
        r.ditado.stop().catch(() => {});
        setTimeout(soltar, 3200);
      } else soltar();
    };
  }, [ligado]);
  const avisarErro = (e) => {
    const codigo = e && e.code;
    ref.current.pediuParar = true; // já estou avisando aqui: o fechamento que vem junto não avisa de novo
    if (PORQUE_FECHOU[codigo]) avisar(PORQUE_FECHOU[codigo], 8000);
    else if (codigo !== 'stopped' && codigo !== 'dismissed') avisar('O microfone não abriu. Toque de novo.');
  };
  // "Abrindo" não pode durar pra sempre: se em 35 s o microfone não abriu nem deu erro, fecha e explica.
  useEffect(() => {
    if (estado !== 'starting') return undefined;
    const t = setTimeout(() => {
      const r = ref.current;
      anotar('mic', 'ficou abrindo e não abriu: fechei');
      r.pediuParar = true;
      if (r.ditado && r.ditado.active()) r.ditado.stop().catch(() => {});
      if (!r.silencioso) avisar(PORQUE_FECHOU.demorou, 9000);
    }, 35000);
    return () => clearTimeout(t);
  }, [estado]);
  /** Abre o microfone. Com { quieto: true } não reclama se não abrir (tentativa sem toque da pessoa). */
  const abrir = (opcoes) => {
    const d = ref.current.ditado;
    if (!d) return Promise.resolve(false);
    if (d.active() && estado !== 'finishing') return Promise.resolve(true);
    const quieto = !!(opcoes && opcoes.quieto);
    anotar('mic', quieto ? 'abrir (sozinho)' : 'abrir (toque)');
    ref.current.pediuParar = false;
    ref.current.silencioso = quieto; // tentativa sem toque que não abre não vira aviso: o botão continua lá
    // precisa nascer do toque da pessoa, sem esperar nada antes
    return d.start({ language: 'pt-BR' }).then(
      () => true,
      (e) => {
        if (e && e.code === 'unavailable') return d.start().then(() => true, (e2) => (quieto || avisar('O microfone não abriu neste aparelho.'), false));
        if (!quieto) avisarErro(e);
        return false;
      },
    );
  };
  const parar = () => {
    const d = ref.current.ditado;
    ref.current.pediuParar = true;
    if (d && d.active()) anotar('mic', 'parar');
    return d && d.active() ? d.stop().catch(() => {}) : Promise.resolve();
  };
  const ouvindo = estado === 'listening' || estado === 'starting';
  const alternar = () => {
    if (ouvindo) parar();
    else abrir();
  };
  /**
   * Corta agora o que o microfone está ouvindo, sem fechar: guarda = sai como verso já (era o fim da vez de quem
   * rimava); senão joga fora (era barulho de antes da minha vez). Devolve false onde o microfone não sabe cortar.
   */
  const cortar = (guarda) => {
    const r = ref.current;
    const d = r.ditado;
    if (!d || typeof d.cut !== 'function' || !d.active()) return false;
    anotar('mic', guarda ? 'corte: fecha o que estava no ar' : 'corte: descarta o que veio antes');
    const feito = d.cut({ keep: !!guarda });
    if (feito && !guarda) {
      r.solto = '';
      setParcial('');
    }
    return !!feito;
  };
  /** Quando chegou o último texto do microfone (0 = nunca): serve pra notar uma legenda aberta mas surda. */
  const ultimoTexto = () => ref.current.textoEm || 0;
  return { cortar, ultimoTexto, pronto: ditado === undefined ? null : !!ditado, estado, ouvindo, abrindo: estado === 'starting', noAr: estado === 'listening', fechando: estado === 'finishing', parcial, alternar, abrir, parar };
}

/**
 * Passar a vez custa ponto, então não pode acontecer sem querer: o botão é pequeno, fica longe de onde
 * estava o microfone e só vale no segundo toque.
 */
function PassarAVez({ aoPassar, rotulos, direto }) {
  const [armado, setArmado] = useState(false);
  const t = useRef(null);
  useEffect(() => () => clearTimeout(t.current), []);
  const tocar = () => {
    // no bate-volta devolver é o jogo: um toque só (o botão só aparece um instante depois da vez começar)
    if (direto) return aoPassar();
    if (armado) {
      clearTimeout(t.current);
      aoPassar();
      return;
    }
    setArmado(true);
    t.current = setTimeout(() => setArmado(false), 3000);
  };
  return html`<button type="button" class=${'btn pequeno passar-botao ' + (armado ? 'rosa' : 'fantasma')} onClick=${tocar}>${armado ? (rotulos && rotulos[1]) || 'Toque de novo pra passar (perde ponto)' : (rotulos && rotulos[0]) || 'Passar a vez'}</button>`;
}

/**
 * O botão grandão de falar, com o que o jogo está ouvindo logo embaixo.
 * espera = texto de quem ainda vai rimar ("sua vez em 3 s"): o microfone abre antes pra não perder a primeira palavra.
 */
export function BotaoDeVoz({ voz, dica, aoPassar, mic, espera, rotulosDePassar, soVoz, armado, passarDireto }) {
  // mic = { abrir(), aberto } quando o aparelho tem microfone de verdade (site): a voz vai ao vivo pra sala
  const tocar = () => {
    voz.alternar(); // o ditado tem que nascer direto do toque
    if (mic) mic.abrir();
  };
  if (voz.pronto === null && !soVoz) return html`<p class="dica-acao">Carregando o microfone…</p>`;
  if ((voz.pronto === false || soVoz) && mic) {
    // sem legenda automática neste navegador, mas a voz vai ao vivo
    return html`<div class="voz">
      ${mic.aberto
        ? html`<p class="no-ar-linha grande"><i></i> ${espera ? 'Microfone aberto · ' + espera : 'No ar: a sala está te ouvindo'}</p>${aoPassar && !espera && html`<${PassarAVez} aoPassar=${aoPassar} rotulos=${rotulosDePassar} direto=${passarDireto} />`}`
        : html`<button type="button" class="btn mic-botao" onClick=${() => mic.abrir()}><${Icone} n="mic" /> ${espera ? 'Abrir o microfone' : 'Toque e rime'}</button>`}
      <p class="ouvindo quebra">${soVoz && voz.pronto !== false ? 'Modo voz ao vivo: a galera te ouve, mas o jogo não conta as rimas. Pra contar, troca no menu (Microfone no celular).' : 'Este navegador não escreve a rima: a galera te ouve, mas o jogo não conta as rimas. ' + ondeTemLegenda()}</p>
    </div>`;
  }
  if (voz.pronto === false) {
    if (espera) return html`<p class="dica-acao">${espera}</p>`;
    return html`<div class="voz">
      <div class="aviso-linha">Aqui o microfone do jogo não abre. Ele funciona no Chrome do computador ou do Android, logado no Claude. No modo mesmo aparelho dá pra rimar ao vivo, com os jurados votando.</div>
      ${aoPassar && html`<button type="button" class="btn fantasma passar-botao" onClick=${aoPassar}>Passar a vez (perde ponto)</button>`}
    </div>`;
  }
  // o toque já foi, mas o microfone ainda não está ouvindo: avisa, pra pessoa não queimar a primeira palavra
  if (voz.abrindo) {
    return html`<div class="voz">
      <p class="no-ar-linha grande abrindo"><i></i> Abrindo o microfone…</p>
      <p class="ouvindo quebra">Se o navegador pedir permissão do microfone, clica em Permitir.</p>
      <button type="button" class="btn fantasma pequeno" onClick=${() => voz.parar()}>Cancelar e tentar de novo</button>
    </div>`;
  }
  // Quem vai rimar agora abre o microfone antes: quando a vez começar, ele já está ouvindo.
  if (espera) {
    // microfone já liberado neste aparelho: ele abre sozinho em cima da hora (não precisa de toque)
    if (armado && !voz.noAr) return html`<div class="voz"><p class="no-ar-linha grande pronto"><i></i> Microfone pronto · ${espera}</p><p class="ouvindo quebra">Ele abre sozinho quando a sua vez começar.</p></div>`;
    return html`<div class="voz">
      ${voz.noAr
        ? html`<p class="no-ar-linha grande pronto"><i></i> Microfone aberto · ${espera}</p>`
        : html`<button type="button" class="btn mic-botao" aria-pressed="false" onClick=${tocar}><${Icone} n="mic" /> Abrir o microfone</button>
            <p class="ouvindo quebra">${espera}. Abre agora pra não perder a primeira palavra.</p>`}
    </div>`;
  }
  // Na batalha o microfone não pausa: no ar, o botão vira "passar a vez".
  if (aoPassar && voz.noAr) {
    return html`<div class="voz">
      <p class="no-ar-linha grande"><i></i> No ar: ${rabo(voz.parcial) || 'solta o verso'}</p>
      <${PassarAVez} aoPassar=${aoPassar} rotulos=${rotulosDePassar} direto=${passarDireto} />
    </div>`;
  }
  return html`<div class="voz">
    <button type="button" class=${'btn mic-botao' + (voz.noAr ? ' no-ar' : '')} aria-pressed=${String(voz.noAr)} onClick=${tocar}>
      <${Icone} n="mic" /> ${voz.noAr ? 'No ar · pausar' : 'Toque e rime'}
    </button>
    <p class="ouvindo" aria-live="off">${voz.noAr ? rabo(voz.parcial, 70) || 'Ouvindo… solta o verso' : dica || 'O jogo só escuta depois do seu toque.'}</p>
  </div>`;
}
