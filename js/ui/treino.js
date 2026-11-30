// ui/treino.js — treino solo, na voz: beat, palavra da vez, contador de rimas e o Robô MC.
import { html, useState, useEffect, useRef, Icone, Segmento, useTique, avisar, mmss, irPara } from './base.js?v=780ee156';
import { analisarVersos, nivelRima, ultimaPalavra } from '../rima.js?v=780ee156';
import { BEATS, torcida, som, destravarAudio } from '../audio.js?v=780ee156';
import { soltarBeat as tocarBeat, cortarBeat as pararBeat, idDoYouTube, ehLink, podeYouTube, bpmDoBeat, prepararBeat, LISTA_DE_BEATS } from '../musica.js?v=780ee156';
import { perfil } from '../perfil.js?v=780ee156';
import { guarda } from '../plataforma.js?v=780ee156';
import { dicionario } from './dicionario.js?v=780ee156';
import { marcarRima } from './efeitos.js?v=780ee156';
import { useVoz, BotaoDeVoz } from './voz.js?v=780ee156';
import { MinhaMusica, VolumeDoBeat } from './sala.js?v=780ee156';
import { criarMedidorDeRitmo } from '../ritmo.js?v=780ee156';
import { viciosDeFala, ajustarEncaixe, rotuloDoEncaixe } from '../juri.js?v=780ee156';
import { NIVEIS_DO_ROBO } from '../robo.js?v=780ee156';
import { modoDoMic, marcarBriga } from '../mic.js?v=780ee156';
import { aoBater } from '../audio.js?v=780ee156';

const TEMAS = ['seu bairro', 'futebol de várzea', 'busão lotado', 'segunda-feira', 'celular sem bateria', 'churrasco de domingo', 'primeiro emprego', 'chuva na praça', 'mãe chamando pra jantar', 'final de campeonato', 'rolê sem dinheiro', 'vizinho barulhento', 'prova surpresa', 'marmita fria', 'wi-fi caindo', 'fila do pão', 'tênis novo', 'calor de 40 graus', 'boleto vencendo', 'amigo que some', 'sonho grande', 'respeito na roda'];

function Rolando({ cfg, aoTerminar }) {
  const [inicio] = useState(() => Date.now());
  const [palavra, setPalavra] = useState('');
  const [dicas, setDicas] = useState([]);
  const [trocaEm, setTrocaEm] = useState(() => Date.now() + cfg.troca * 1000);
  const [versos, setVersos] = useState([]);
  const versosRef = useRef([]); // a lista de verdade: duas frases que chegam juntas não podem se atropelar
  const bonusRef = useRef(0);
  const [fechando, setFechando] = useState(false);
  const acabou = useRef(false);
  const [bonus, setBonus] = useState(0);
  const [selo, setSelo] = useState(null);
  const dic = useRef(null);
  const fim = inicio + cfg.duracao * 1000;
  useTique(200);

  const sortear = () => {
    if (cfg.modo === 'tema') {
      setPalavra(TEMAS[Math.floor(Math.random() * TEMAS.length)]);
      setDicas([]);
    } else if (cfg.modo === 'palavras' && dic.current) {
      const p = dic.current.aleatoria();
      setPalavra(p);
      setDicas(dic.current.buscar(p, { limite: 8 }).perfeitas.slice(0, 6));
    }
    setTrocaEm(Date.now() + cfg.troca * 1000);
  };

  useEffect(() => {
    let vivo = true;
    tocarBeat(cfg.beat);
    som('gongo', { volume: 0.6 });
    if (cfg.modo === 'tema') sortear();
    if (cfg.modo === 'palavras') {
      dicionario().then((d) => {
        if (!vivo) return;
        dic.current = d;
        sortear();
      }, () => vivo && avisar('O dicionário não carregou: segue no modo livre.'));
    }
    return () => {
      vivo = false;
      pararBeat();
    };
  }, []);

  const agora = Date.now();
  const analise = analisarVersos(versos);
  const pontos = analise.pontos + bonus;
  useEffect(() => {
    if (agora >= fim) encerrar(cfg.duracao);
    else if (cfg.modo !== 'livre' && agora >= trocaEm) sortear();
  });

  // cada frase falada chega aqui como um verso
  const registrar = (falado) => {
    const linha = String(falado || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (!linha) return;
    const nova = [...versosRef.current, linha];
    versosRef.current = nova;
    const a = analisarVersos(nova);
    const hit = a.rimas.find((r) => r.linha === nova.length - 1);
    let naPalavra = false;
    if (cfg.modo === 'palavras' && palavra && nivelRima(ultimaPalavra(linha), palavra) >= 1) {
      naPalavra = true;
      bonusRef.current += 2;
      setBonus(bonusRef.current);
    }
    if (naPalavra) {
      setSelo({ id: Date.now(), texto: 'Na palavra! +2' });
      torcida(a.combo >= 3 ? 3 : 2);
    } else if (hit) {
      setSelo({ id: Date.now(), texto: a.combo >= 3 ? `Combo x${a.combo}!` : hit.nivel === 2 ? 'Rima perfeita!' : 'Rimou!' });
      torcida(a.combo >= 3 ? 3 : hit.nivel === 2 ? 2 : 1);
    }
    setVersos(nova);
  };
  const soltarMicDoTreino = () => {
    if (medidor.current) medidor.current.encerrar();
    medidor.current = null;
    if (fluxoDoMic.current) for (const t of fluxoDoMic.current.getTracks()) t.stop();
    fluxoDoMic.current = null;
  };
  const voz = useVoz({
    aoVerso: registrar,
    // a legenda tropeçou com o microfone do medidor aberto: solta ele (fica sem medida de encaixe, mas com os versos)
    aoProblema: (codigo) => {
      if ((codigo !== 'audio_capture' && codigo !== 'short_sessions') || !fluxoDoMic.current) return;
      soltarMicDoTreino();
      marcarBriga();
      avisar('Neste aparelho não dá pra medir o encaixe e ouvir a rima ao mesmo tempo. Fiquei ouvindo a rima.', 7000);
    },
  });
  // No site, o microfone de verdade mede o encaixe no beat, as pausas e os vícios de fala.
  const medidor = useRef(null);
  const fluxoDoMic = useRef(null);
  const batida = useRef(0);
  useEffect(() => {
    const parar = aoBater(() => {
      batida.current = performance.now();
      if (medidor.current) medidor.current.batida(batida.current);
    });
    return () => {
      parar();
      if (medidor.current) medidor.current.encerrar();
      if (fluxoDoMic.current) for (const t of fluxoDoMic.current.getTracks()) t.stop(); // solta o microfone ao sair do treino
    };
  }, []);
  const abrirMic = async () => {
    if (medidor.current || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      // o cancelamento de eco tira o beat da caixa de dentro do microfone: assim o medidor ouve só a voz
      const fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      fluxoDoMic.current = fluxo;
      medidor.current = criarMedidorDeRitmo({ fluxo });
      if (medidor.current) medidor.current.comecar({ bpm: bpmDoBeat(cfg.beat), inicio: batida.current || performance.now() });
    } catch {
      /* sem microfone: segue só com a legenda */
    }
  };
  // no celular o medidor de encaixe não abre: ele tomaria o microfone da legenda (mic.js)
  const comMedidor = modoDoMic(voz.pronto !== false) !== 'legenda' && !!(window.claude && window.claude.web);
  // Acabou: fecha o microfone e ESPERA o fim do último verso chegar antes de fechar a conta.
  const encerrar = async (segundos) => {
    if (acabou.current) return;
    acabou.current = true;
    setFechando(true);
    const bruto = medidor.current ? medidor.current.parar() : null;
    await Promise.race([voz.parar(), new Promise((r) => setTimeout(r, 3200))]);
    await new Promise((r) => setTimeout(r, 120));
    const todos = versosRef.current;
    const a = analisarVersos(todos);
    const quaseMudo = bruto && bruto.falando != null && bruto.falando < 12;
    const ritmo = bruto ? { ...bruto, encaixe: bruto.encaixe == null || quaseMudo ? null : ajustarEncaixe(bruto.encaixe), bpm: bpmDoBeat(cfg.beat) } : null;
    aoTerminar({ pontos: a.pontos + bonusRef.current, combo: a.combo, versos: todos.length, segundos, ritmo, vicios: viciosDeFala(todos) });
  };

  const resto = Math.max(0, fim - agora);
  // encaixe ao vivo, medido pelo microfone em cima do BPM do beat que está tocando
  const aoVivo = medidor.current ? medidor.current.resultado() : null;
  const encAoVivo = aoVivo && aoVivo.encaixe != null ? ajustarEncaixe(aoVivo.encaixe) : -1;
  const marcas = new Map(analise.rimas.map((r) => [r.linha, r]));
  return html`<div class="pagina">
    <div class="marcadores">
      <div class="marcador"><strong>${mmss(resto)}</strong><small>Tempo</small></div>
      <div class="marcador"><strong>${pontos}</strong><small>Pontos de rima</small></div>
      <div class="marcador"><strong>${analise.combo}</strong><small>Maior combo</small></div>
      ${aoVivo
        ? html`<div class="marcador"><strong>${encAoVivo < 0 ? '…' : encAoVivo + '%'}</strong><small>Encaixe ${encAoVivo < 0 ? '(medindo)' : '· ' + rotuloDoEncaixe(encAoVivo)}</small></div>`
        : html`<div class="marcador"><strong>${versos.length}</strong><small>Versos</small></div>`}
    </div>
    ${cfg.modo !== 'livre' && html`<div class="palavra-da-vez">
      <span class="rotulo">${cfg.modo === 'tema' ? 'Tema' : 'Rima com'} · troca em ${Math.max(0, Math.ceil((trocaEm - agora) / 1000))} s</span>
      <strong key=${palavra}>${palavra || '…'}</strong>
      ${cfg.dicas && dicas.length > 0 && html`<div class="fichas" style="justify-content:center">${dicas.map((d) => html`<span class="ficha" key=${d}>${d}</span>`)}</div>`}
    </div>`}
    <section class="placa">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <h2>Seu caderno</h2>
        ${selo && html`<span class="etiqueta amarela" key=${selo.id} style="animation:carimbo .3s">${selo.texto}</span>`}
      </div>
      <div class="caderno">
        ${versos.length === 0 && html`<p class="muted" style="font-weight:500">Toque no microfone e rime em voz alta no beat. O jogo escreve os versos e conta as rimas.</p>`}
        ${versos.map((v, i) => html`<p key=${i} dangerouslySetInnerHTML=${{ __html: marcarRima(v, marcas.get(i)) }}></p>`)}
      </div>
      ${fechando
        ? html`<p class="dica-acao">Fechando o seu último verso…</p>`
        : html`<${BotaoDeVoz} voz=${voz} mic=${comMedidor ? { abrir: abrirMic, aberto: !!medidor.current } : null} dica="Toque uma vez e rime em cima do beat." />`}
      <${VolumeDoBeat} />
    </section>
    <div class="linha-botoes">
      ${cfg.modo !== 'livre' && html`<button type="button" class="btn fantasma" onClick=${sortear}><${Icone} n="dado" /> Trocar agora</button>`}
      <button type="button" class="btn papel" disabled=${fechando} onClick=${() => encerrar(Math.round((Date.now() - inicio) / 1000))}><${Icone} n="parar" /> Encerrar treino</button>
    </div>
  </div>`;
}

/**
 * A porta do palco: a batalha contra o Robô MC acontece na arena, igual batalha de gente (os dois no palco,
 * vez de cada um, plateia) e no fim o jurado dá a nota dos dois e diz quem ganhou.
 */
function RoboMC({ beat }) {
  const salvo = guarda.ler('robo', {});
  const [seg, setSeg] = useState([25, 45, 60].includes(salvo.seg) ? salvo.seg : 25);
  const [md, setMd] = useState(salvo.md === 3 ? 3 : 1);
  const [nivel, setNivel] = useState(NIVEIS_DO_ROBO.some((n) => n.v === salvo.nivel) ? salvo.nivel : 'medio');
  const [bv, setBv] = useState(!!salvo.bv);
  const entrar = () => {
    destravarAudio();
    pararBeat();
    guarda.gravar('robo', { seg, md, nivel, beat, bv });
    irPara('robo');
  };
  return html`<section class="placa" style="border-color:var(--rosa)">
    <h2><${Icone} n="robo" /> Batalhe contra o Robô MC</h2>
    <p class="muted" style="font-size:14.5px">Batalha de verdade, no palco: você rima, ele responde na rima em que você fechou e vem pra cima. Ele fala com voz de verdade. Quem começa sai no cara ou coroa, e no fim o jurado dá a nota dos dois e diz por que quem ganhou levou.</p>
    <div class="campo"><span>Estilo</span><${Segmento} rotulo="Estilo" valor=${bv} aoEscolher=${setBv} opcoes=${[{ v: false, t: 'Normal' }, { v: true, t: 'Bate-volta' }]} />
      <small class="muted">${bv ? 'Rimou, ele já devolve na sua rima: três idas pra cada, sem pausa. O tempo é só o teto de cada ida.' : 'Uma vez inteira pra cada um por round.'}</small>
    </div>
    <div class="campo"><span>Tempo de cada vez</span><${Segmento} rotulo="Tempo da vez" valor=${seg} aoEscolher=${setSeg} opcoes=${[{ v: 25, t: '25 s' }, { v: 45, t: '45 s' }, { v: 60, t: '60 s' }]} /></div>
    <div class="campo"><span>Rounds</span><${Segmento} rotulo="Rounds" valor=${md} aoEscolher=${setMd} opcoes=${[{ v: 1, t: '1 round' }, { v: 3, t: 'Melhor de 3' }]} /></div>
    <div class="campo"><span>Nível do Robô</span><${Segmento} rotulo="Nível do Robô" valor=${nivel} aoEscolher=${setNivel} opcoes=${NIVEIS_DO_ROBO} />
      <small class="muted">${nivel === 'leve' ? 'Rima pouco e erra: bom pra pegar o jeito.' : nivel === 'medio' ? 'Fecha quase tudo na rima. Pra ganhar tem que rimar de verdade.' : 'Emenda oito versos na rima. Só ganha quem tá afiado.'}</small>
    </div>
    <button type="button" class="btn rosa grande" onClick=${entrar}><${Icone} n="mic" /> Entrar no palco</button>
    <small class="muted">O beat da batalha é o que estiver escolhido aqui embaixo (ou o seu MP3).</small>
  </section>`;
}

/** Beat do treino por link do YouTube. */
function LinkDoBeat({ beat, aoEscolher }) {
  const [link, setLink] = useState('');
  if (!podeYouTube()) return html`<small class="muted">Beat por link do YouTube só funciona na versão de site.</small>`;
  const usar = (e) => {
    e.preventDefault();
    const id = idDoYouTube(link);
    if (!id) return avisar('Não achei o vídeo nesse link. Cola o link do YouTube inteiro.');
    aoEscolher('yt:' + id);
    setLink('');
  };
  return html`<form class="linha-botoes" style="align-items:center" onSubmit=${usar}>
    <input id="link-beat-treino" class="entrada" style="flex:1 1 200px" placeholder=${ehLink(beat) ? 'Beat do YouTube escolhido · cole outro link pra trocar' : 'Ou cole o link do beat no YouTube'} value=${link} onInput=${(e) => setLink(e.target.value)} />
    <button type="submit" class="btn pequeno">Usar</button>
  </form>`;
}

export function TreinoTela() {
  const [fase, setFase] = useState('config');
  const [cfg, setCfg] = useState({ modo: 'palavras', duracao: 120, troca: 12, beat: 'boombap', dicas: true });
  const [fim, setFim] = useState(null);
  const muda = (patch) => {
    if (patch.beat) prepararBeat(patch.beat);
    setCfg({ ...cfg, ...patch });
  };
  const comecar = () => {
    destravarAudio();
    setFase('rolando');
  };
  const terminar = (r) => {
    pararBeat();
    const xp = perfil.registrarTreino(r);
    setFim({ ...r, xp });
    setFase('fim');
    if (r.pontos > 0) torcida(3);
  };
  if (fase === 'rolando') return html`<${Rolando} cfg=${cfg} aoTerminar=${terminar} />`;
  return html`<div class="pagina">
    <div><span class="rotulo">Treino</span><h1 class="titulo">Aquece antes da roda</h1></div>
    <${RoboMC} beat=${cfg.beat} />
    ${fase === 'fim' && fim && html`<section class="placa" style="border-color:var(--amarelo)">
      <h2>Treino fechado</h2>
      <div class="marcadores">
        <div class="marcador"><strong>${fim.pontos}</strong><small>Pontos de rima</small></div>
        <div class="marcador"><strong>${fim.combo}</strong><small>Maior combo</small></div>
        <div class="marcador"><strong>${fim.versos}</strong><small>Versos</small></div>
        <div class="marcador"><strong>+${fim.xp}</strong><small>XP</small></div>
      </div>
      ${fim.ritmo && html`<div class="marcadores">
        <div class="marcador"><strong>${fim.ritmo.encaixe == null ? '—' : fim.ritmo.encaixe + '%'}</strong><small>Encaixe · ${rotuloDoEncaixe(fim.ritmo.encaixe)}</small></div>
        <div class="marcador"><strong>${fim.ritmo.pausas ?? 0}</strong><small>Pausas longas</small></div>
        <div class="marcador"><strong>${fim.ritmo.maiorPausa ? fim.ritmo.maiorPausa + ' s' : '—'}</strong><small>Maior pausa</small></div>
        <div class="marcador"><strong>${fim.ritmo.porSegundo ?? 0}</strong><small>Ataques por segundo</small></div>
      </div>
      <p class="muted" style="font-size:14px">${fim.ritmo.encaixe == null
        ? fim.ritmo.bpm
          ? 'Não deu pra medir o encaixe desta vez: o microfone pegou pouca voz. Rima mais perto do microfone.'
          : 'Não deu pra medir o encaixe: o jogo não sabe o BPM desse beat. Com os beats do jogo ou com o seu MP3 ele mede sozinho.'
        : `Medido pelo seu microfone em cima do beat de ${Math.round(fim.ritmo.bpm)} BPM. Acima de 50% você está no beat; acima de 70%, cravado. Com fone de ouvido a medida fica mais limpa.`}</p>`}
      ${fim.vicios && fim.vicios.length > 0 && html`<div class="aviso-linha">Vício de fala: ${fim.vicios.map(([p, n]) => `"${p}" ${n} vezes`).join(', ')}. Tenta trocar por pausa ou por rima.</div>`}
    </section>`}
    <section class="placa">
      <h2>Como vai ser</h2>
      <div class="campo"><span>Modo</span>
        <${Segmento} rotulo="Modo" valor=${cfg.modo} aoEscolher=${(v) => muda({ modo: v })} opcoes=${[{ v: 'palavras', t: 'Palavra pra rimar' }, { v: 'tema', t: 'Tema surpresa' }, { v: 'livre', t: 'Livre' }]} />
        <small class="muted">${cfg.modo === 'palavras' ? 'Aparece uma palavra e você encaixa, falando, uma rima com ela antes de trocar. Acertou: +2.' : cfg.modo === 'tema' ? 'Sai um tema do nada e você improvisa em cima até ele trocar.' : 'Só o beat e o cronômetro. O resto é com você.'}</small>
      </div>
      <div class="campo"><span>Duração</span><${Segmento} rotulo="Duração" valor=${cfg.duracao} aoEscolher=${(v) => muda({ duracao: v })} opcoes=${[{ v: 60, t: '1 min' }, { v: 120, t: '2 min' }, { v: 180, t: '3 min' }]} /></div>
      ${cfg.modo !== 'livre' && html`<div class="campo"><span>Troca a cada</span><${Segmento} rotulo="Troca" valor=${cfg.troca} aoEscolher=${(v) => muda({ troca: v })} opcoes=${[{ v: 8, t: '8 s · difícil' }, { v: 12, t: '12 s' }, { v: 20, t: '20 s · tranquilo' }]} /></div>`}
      ${cfg.modo === 'palavras' && html`<div class="campo"><span>Dicas de rima na tela</span><${Segmento} rotulo="Dicas" valor=${cfg.dicas} aoEscolher=${(v) => muda({ dicas: v })} opcoes=${[{ v: true, t: 'Com dicas' }, { v: false, t: 'Sem cola' }]} /></div>`}
      <div class="campo"><span>Beat</span><${Segmento} rotulo="Beat" valor=${cfg.beat} aoEscolher=${(v) => muda({ beat: v })} opcoes=${LISTA_DE_BEATS.map((b) => ({ v: b.id, t: `${b.nome} · ${b.bpm}` }))} /></div>
      <div class="linha-botoes"><${MinhaMusica} /></div>
      <${VolumeDoBeat} />
      <${LinkDoBeat} beat=${cfg.beat} aoEscolher=${(id) => muda({ beat: id })} />
      <button type="button" class="btn grande" onClick=${comecar}><${Icone} n="tocar" /> ${fase === 'fim' ? 'Treinar de novo' : 'Soltar o beat'}</button>
    </section>
  </div>`;
}
