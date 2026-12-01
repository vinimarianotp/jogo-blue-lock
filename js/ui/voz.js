// ui/voz.js — a rima entra pela VOZ. O microfone é o ditado do Claude: a pessoa
// fala, a plataforma devolve o texto (nunca o som). Não existe campo de digitar.
import { html, useState, useEffect, useRef, Icone, avisar } from './base.js?v=a847cb72';
import { usar } from '../plataforma.js?v=a847cb72';
import { nivelRima, limpar } from '../rima.js?v=a847cb72';
import { anotar } from '../diario.js?v=a847cb72';
import { ondeTemLegenda } from '../mic.js?v=a847cb72';

const MAX_PALAVRAS = 12; // um verso de batalha raramente passa disso
const MIN_PALAVRAS = 3;
const ESPERA_RIMA = 16; // até esse tanto de palavras sem rima, espera a próxima frase antes de fechar o verso
// palavrinhas que não fecham verso (ninguém rima em "de", "que", "vou")
const FRACAS = new Set('de da do das dos e o a os as um uma uns que se te me lhe em no na nos nas pra pro pras pros por com sem eu tu ele ela mas ou ao aos é tá tô vai vou foi tem ser ter meu teu seu minha tua sua nem como quando porque onde isso essa esse'.split(' '));
const PAUSA = '\u200b'; // marca invisível no fim da palavra depois da qual a pessoa respirou
const pesa = (p) => {
  const l = limpar(p);
  return l.length >= 2 && !FRACAS.has(l);
};

/**
 * Monta versos a partir do que o microfone vai entregando. O verso NÃO fecha onde a pessoa respira nem na
 * vírgula: fecha onde a rima cai. Ex.: "hoje eu mato você / tá ligado que eu vou ganhar, você vai se fuder":
 * "ganhar" fica no meio do verso; os fins são "você" e "fuder".
 *   palavras: o que ainda não virou verso · alvo: a palavra que fechou o último verso (pra achar a rima seguinte)
 *   tudo: não vem mais nada (a pessoa parou, a vez acabou): o que sobrar vira verso.
 * -> { versos: [texto], resto: [palavras], alvo }
 */
export function fecharVersos(palavras, alvo, tudo) {
  const versos = [];
  let ini = 0;
  const n = palavras.length;
  const limpa = (p) => p.replace(/[.,;:!?\u200b]+$/g, '');
  const fimDeFrase = (p) => /[.!?]\u200b?$/.test(p);
  // a pessoa respirou depois desta palavra (fim de um trecho que o microfone entregou). Respiro + rima = fim de verso.
  const respiro = (i) => palavras[i].endsWith(PAUSA) || (tudo && i === n - 1);
  for (;;) {
    const sobra = n - ini;
    if (sobra <= 0) break;
    const de = ini + MIN_PALAVRAS - 1;
    const ate = Math.min(ini + MAX_PALAVRAS - 1, n - 1);
    // Procura o melhor lugar pra fechar: rima cheia vale mais que rima fraca, e rima que cai num respiro vale
    // mais ainda. Rima fraca solta no meio da frase ("mato" com "ligado") não fecha verso.
    let corte = -1;
    let melhor = 3.9;
    // O primeiro lugar bom ganha (verso mais curto). Um lugar mais adiante só toma a vez se o primeiro era rima
    // fraca e o de adiante for bem melhor; rima cheia achada primeiro não perde o lugar.
    let cheia = false;
    const ganha = (p, nivel) => {
      if (corte >= 0 && (cheia || p <= melhor + 2.99)) return false;
      if (p <= melhor) return false;
      cheia = nivel >= 2;
      return true;
    };
    for (let e = de; e <= ate; e++) {
      if (!pesa(palavras[e])) continue;
      const w = limpa(palavras[e]);
      // fecha rimando com o fim do verso anterior
      const comAnterior = alvo ? nivelRima(w, alvo) : 0;
      if (comAnterior) {
        const p = comAnterior * 2 + (respiro(e) ? 3 : 0) + 0.5;
        if (ganha(p, comAnterior)) {
          melhor = p;
          corte = e;
        }
      }
      // fecha numa palavra que rima com outra mais adiante (o par, no verso seguinte).
      // Repetir a palavra que fechou o verso anterior não abre verso novo ("...você / ...você vai se fuder").
      if (alvo && limpar(w) === limpar(alvo)) continue;
      for (let f = e + MIN_PALAVRAS; f <= Math.min(e + MAX_PALAVRAS, n - 1); f++) {
        if (!pesa(palavras[f])) continue;
        const nivel = nivelRima(w, limpa(palavras[f]));
        if (!nivel) continue;
        const p = nivel * 2 + (respiro(e) ? 3 : 0) + (respiro(f) ? 2 : 0);
        if (ganha(p, nivel)) {
          melhor = p;
          corte = e;
        }
      }
    }
    if (corte < 0) {
      // sem rima à vista: se ainda pode vir mais fala, espera (o par pode estar na próxima frase)
      if (!tudo && sobra <= ESPERA_RIMA) break;
      if (tudo && sobra <= MAX_PALAVRAS) corte = n - 1;
      else {
        // comprido demais sem rima: fecha num respiro ou fim de frase, ou num tamanho médio
        for (let e = Math.min(ini + MAX_PALAVRAS - 1, n - 1); e >= de && corte < 0; e--) if (palavras[e].endsWith(PAUSA) || fimDeFrase(palavras[e])) corte = e;
        if (corte < 0) corte = Math.min(ini + 7, n - 1);
      }
    }
    const linha = palavras.slice(ini, corte + 1).join(' ').replace(/\u200b/g, '').replace(/[,;:\s]+$/g, '');
    if (linha) versos.push(linha.slice(0, 100));
    alvo = limpa(palavras[corte]);
    ini = corte + 1;
  }
  return { versos, resto: palavras.slice(ini), alvo };
}

/** Quebra um trecho inteiro em versos de uma vez (o mesmo corte por rima, sem esperar mais fala). */
export function emVersos(texto) {
  return fecharVersos(String(texto || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean), '', true).versos;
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
  const ref = useRef({ ditado: null, solto: '', limpar: [], pediuParar: true, ouviu: false, pendente: [], alvo: '', tFecha: null });
  useEffect(() => {
    if (!ligado) return undefined; // quem só assiste não pede microfone nenhum
    let vivo = true;
    const r = ref.current;
    // O que o microfone entrega vai se juntando; o verso só sai quando a rima fecha (ou quando a pessoa para).
    const soltarVersos = (tudo) => {
      const x = fecharVersos(r.pendente, r.alvo, tudo);
      r.pendente = x.resto;
      r.alvo = x.alvo;
      for (const v of x.versos) cb.current.aoVerso && cb.current.aoVerso(v);
      mostrar();
    };
    const mostrar = () => {
      const t = [...r.pendente, r.solto].filter(Boolean).join(' ').replace(/\u200b/g, '');
      setParcial(t);
      if (cb.current.aoParcial) cb.current.aoParcial(t);
    };
    const agendar = () => {
      clearTimeout(r.tFecha);
      r.tFecha = r.pendente.length ? setTimeout(() => soltarVersos(true), 2500) : null; // 2,5 s calado: fecha o que sobrou
    };
    const entregar = (texto) => {
      const novas = String(texto || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
      if (!novas.length) return;
      novas[novas.length - 1] += PAUSA; // o microfone entregou até aqui: foi onde a pessoa respirou
      r.pendente = r.pendente.concat(novas);
      // a vez já acabou (só está chegando o fim do verso): não espera rima nenhuma, entrega já
      soltarVersos(!!r.semEspera);
      agendar();
    };
    r.fecharTudo = () => {
      clearTimeout(r.tFecha);
      r.tFecha = null;
      soltarVersos(true);
    };
    r.descartar = () => {
      clearTimeout(r.tFecha);
      r.tFecha = null;
      r.pendente = [];
      r.solto = '';
      mostrar();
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
          mostrar();
          if (t && r.tFecha) agendar(); // ainda está falando: não fecha o que sobrou
        }),
        d.onFinal((e) => {
          anotar('mic', 'verso com ' + String(e.text || '').trim().split(/\s+/).filter(Boolean).length + ' palavras');
          r.ouviu = true;
          r.textoEm = Date.now();
          r.solto = '';
          entregar(e.text);
        }),
        d.onState((e) => {
          // fechou com um pedaço ainda sem virar verso: ele vale (era o fim da rima)
          if (e.state === 'idle') {
            const t = r.solto;
            r.solto = '';
            if (t) entregar(t);
            if (r.fecharTudo) r.fecharTudo(); // microfone fechou: o que sobrou vira verso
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
    if (!d || typeof d.cut !== 'function' || !d.active()) {
      // microfone que não sabe cortar: pelo menos o que já chegou e ainda não era verso é resolvido aqui
      if (guarda) r.fecharTudo && r.fecharTudo();
      else r.descartar && r.descartar();
      r.semEspera = !!guarda;
      if (!guarda) r.alvo = '';
      return false;
    }
    anotar('mic', guarda ? 'corte: fecha o que estava no ar' : 'corte: descarta o que veio antes');
    const feito = d.cut({ keep: !!guarda });
    // o que já tinha chegado e ainda não era verso: fecha agora (era de quem rimava) ou joga fora
    if (guarda) r.fecharTudo && r.fecharTudo();
    else r.descartar && r.descartar();
    // fechou a vez: o que ainda chegar é rabo de verso e sai na hora; começou a minha: volta a esperar a rima
    r.semEspera = !!guarda;
    if (!guarda) r.alvo = '';
    return !!feito;
  };
  /** Quando chegou o último texto do microfone (0 = nunca): serve pra notar uma legenda aberta mas surda. */
  const ultimoTexto = () => ref.current.textoEm || 0;
  /** A palavra em que o adversário fechou (bate-volta): se eu devolver nessa rima, o verso fecha na hora. */
  const rimarCom = (palavra) => {
    ref.current.alvo = String(palavra || '');
  };
  /** Começou uma vez nova neste microfone: volta a montar verso esperando a rima (alvo = palavra do adversário, no bate-volta). */
  const novaVez = (alvo) => {
    ref.current.semEspera = false;
    ref.current.alvo = String(alvo || '');
  };
  return { cortar, rimarCom, novaVez, ultimoTexto, pronto: ditado === undefined ? null : !!ditado, estado, ouvindo, abrindo: estado === 'starting', noAr: estado === 'listening', fechando: estado === 'finishing', parcial, alternar, abrir, parar };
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
