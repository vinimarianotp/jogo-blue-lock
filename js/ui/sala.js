// ui/sala.js — a sala: lobby, palco da batalha e chave do campeonato.
import { html, useState, useEffect, useRef, useMemo, Av, Icone, Segmento, Modal, useSala, useTique, usePerfil, avisar, irPara, mmss } from './base.js?v=a847cb72';
import { roundsParaVencer, ordemDoRound, podeRimar, nomeDaFase, posicaoNaChave, proximaLutaDaChave, DUR } from '../motor.js?v=a847cb72';
import { perfil, PAPEIS, nomeDoPapel } from '../perfil.js?v=a847cb72';
import { BEATS, som, torcida, destravarAudio, volumes } from '../audio.js?v=a847cb72';
import { soltarBeat, cortarBeat, beatNoAr, nomeDaMusica, carregarMusica, tirarMusica, podeYouTube, idDoYouTube, ehLink, linkDoBeat, prepararBeat, LISTA_DE_BEATS, bpmDaMinhaMusica, acertarVolume } from '../musica.js?v=a847cb72';
import { LIMITE_DA_SALA, chaveVez } from '../sala.js?v=a847cb72';
import { porQueGanhou } from '../juri.js?v=a847cb72';
import { ClipeTela } from './clipe.js?v=a847cb72';
import { podeJulgar } from '../motor.js?v=a847cb72';
import { copiar, usar } from '../plataforma.js?v=a847cb72';
import { randomAvatar, encodeAvatar } from '../avatar.js?v=a847cb72';
import { Confete, Plateia, Cenario, Moeda, marcarRima } from './efeitos.js?v=a847cb72';
import { mapaDaBatalha } from '../mapas.js?v=a847cb72';
import { useVoz, BotaoDeVoz } from './voz.js?v=a847cb72';
import { LINK_DA_PAGINA } from '../config.js?v=a847cb72';
import { modoDoMic, marcarBriga, ehCelular } from '../mic.js?v=a847cb72';

const nomeTime = (sala, bat, t) => {
  if (t === 'A' && bat.nA) return bat.nA;
  if (t === 'B' && bat.nB) return bat.nB;
  const ids = bat[t];
  if (ids.length === 1) return sala.jogador(ids[0]).nome;
  return ids.map((id) => sala.jogador(id).nome).join(' & ');
};

// ------------------------------------------------------------- cabeçalho

function SalaTopo({ sala, aoSair }) {
  const [mostrarLink, setMostrarLink] = useState(false);
  const link = LINK_DA_PAGINA ? `${LINK_DA_PAGINA}#sala-${sala.codigo}` : '';
  const convidar = async () => {
    const texto = link ? `Cola na batalha de rima! Sala ${sala.codigo.toUpperCase()}: ${link}` : `Cola na batalha de rima! Código da sala: ${sala.codigo.toUpperCase()}`;
    if (await copiar(texto)) avisar('Convite copiado. Cola no grupo!');
    else setMostrarLink(true);
  };
  if (sala.local) {
    return html`<div class="sala-topo">
      <h1 class="titulo">Roda no mesmo aparelho</h1>
      <span style="flex:1"></span>
      <button type="button" class="btn fantasma pequeno" onClick=${aoSair}><${Icone} n="sair" /> Sair</button>
    </div>`;
  }
  return html`<div class="sala-topo">
      <span class="rotulo">Sala</span>
      <span class="codigo">${sala.codigo.toUpperCase()}</span>
      <button type="button" class="btn pequeno" onClick=${convidar}><${Icone} n="copiar" /> Copiar convite</button>
      <span class="etiqueta"><${Icone} n="gente" /> ${sala.jogadores.length} de ${LIMITE_DA_SALA} na sala</span>
      ${!sala.conectado && html`<span class="etiqueta b">reconectando…</span>`}
      <span style="flex:1"></span>
      <button type="button" class="btn fantasma pequeno" onClick=${aoSair}><${Icone} n="sair" /> Sair</button>
    </div>
    ${mostrarLink &&
    html`<div class="aviso-linha">
      <div>Copie na mão e mande pra galera:<br /><b style="user-select:all;overflow-wrap:anywhere">${link || 'Código ' + sala.codigo.toUpperCase()}</b></div>
    </div>`}`;
}

// ------------------------------------------------------------------ lobby

function Vaga({ sala, time, pid, livre }) {
  const eu = sala.pid;
  if (pid) {
    const j = sala.jogador(pid);
    const posso = sala.souHost || pid === eu;
    const tirar = () => {
      if (sala.souHost) sala.moverJogador(pid, '');
      else if (pid === eu) sala.escolherTime('');
    };
    return html`<button type="button" class="vaga cheia" disabled=${!posso} onClick=${tirar} title=${posso ? 'Tirar do time' : ''}>
      <${Av} cfg=${j.avatar} flip=${time === 'B'} rosto=${true} />
      <b>${j.nome}${pid === eu ? ' (você)' : ''}</b>
    </button>`;
  }
  if (!sala.local && livre) {
    return html`<button type="button" class="vaga" onClick=${() => sala.escolherTime(time)}><span class="entrar">+ Entrar no time ${time}</span></button>`;
  }
  return html`<div class="vaga"><span class="muted">Vaga livre</span></div>`;
}

function Confronto({ sala }) {
  const e = sala.estado;
  const { fmt } = e.cfg;
  const euNoTime = e.times.A.includes(sala.pid) || e.times.B.includes(sala.pid);
  const livre = !sala.local && podeRimar(sala.eu.papel) && !euNoTime;
  const vagas = (t) => Array.from({ length: fmt }, (_, i) => html`<${Vaga} key=${t + i} sala=${sala} time=${t} pid=${e.times[t][i]} livre=${livre} />`);
  return html`<div class="confronto">
    <div class="time a"><h3>Time A</h3>${vagas('A')}</div>
    <div class="versus">VS</div>
    <div class="time b"><h3>Time B</h3>${vagas('B')}</div>
  </div>`;
}

/** Beat próprio: um MP3 que a pessoa baixou e escolhe do aparelho. Toca no lugar do beat do jogo, só neste aparelho. */
/** Volume do beat, bem à mão: vai até 200% pra quem acha o beat baixo na hora de rimar. */
export function VolumeDoBeat() {
  const p = usePerfil();
  const mudar = (e) => {
    const v = { ...p.vol, beat: Number(e.target.value) };
    perfil.mudar({ vol: v });
    volumes(v);
    acertarVolume();
  };
  return html`<label class="volume-beat">
    <span>Volume do beat · ${Math.round(p.vol.beat * 100)}%</span>
    <input type="range" min="0" max="2" step="0.05" value=${p.vol.beat} onInput=${mudar} aria-label="Volume do beat" />
  </label>`;
}

export function MinhaMusica({ aoMudar }) {
  const [nome, setNome] = useState(nomeDaMusica());
  const [abrindo, setAbrindo] = useState(false);
  const escolher = async (e) => {
    const arq = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!arq) return;
    setAbrindo(true);
    try {
      setNome(await carregarMusica(arq));
      aoMudar && aoMudar();
      avisar('Beat carregado. Ele toca neste aparelho no lugar do beat do jogo.');
    } catch {
      avisar('Não consegui abrir esse arquivo. Tenta um MP3.');
    }
    setAbrindo(false);
  };
  return html`<label class="btn fantasma pequeno" style="cursor:pointer">
      <${Icone} n="som" /> ${abrindo ? 'Abrindo…' : nome ? 'Trocar meu beat' : 'Colocar meu beat (MP3)'}
      <input id="meu-beat" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" hidden onChange=${escolher} />
    </label>
    ${nome && html`<button type="button" class="btn fantasma pequeno" onClick=${() => { tirarMusica(); setNome(''); aoMudar && aoMudar(); }}>Tirar "${nome.slice(0, 18)}"</button>`}
    <small class="muted" style="flex-basis:100%">${nome ? `Tocando "${nome}" neste aparelho${bpmDaMinhaMusica() ? ` · BPM medido: ${Math.round(bpmDaMinhaMusica())}` : ''}.` : 'Baixou um beat em MP3? Escolhe o arquivo e ele toca no lugar do beat do jogo, e o jogo mede o BPM dele sozinho.'} Vale só pra este aparelho: ideal pro modo mesmo aparelho e pro treino.</small>`;
}

/** Dentro do Claude o vídeo não toca na página: este botão abre o beat no YouTube em outra aba. */
export function AbrirBeat({ id, curto }) {
  return html`<a class=${'btn pequeno' + (curto ? ' fantasma' : '')} href=${linkDoBeat(id)} target="_blank" rel="noopener noreferrer"><${Icone} n="tocar" /> ${curto ? 'Abrir o beat' : 'Abrir o beat no YouTube'}</a>`;
}

/** Jurado cola o link do beat no YouTube; cada aparelho toca o vídeo por conta própria. */
function BeatDoYouTube({ sala, travado }) {
  if (!podeYouTube()) return html`<small class="muted">Beat por link do YouTube só funciona na versão de site: aqui dentro do Claude a página não consegue tocar vídeo de fora.</small>`;
  const c = sala.estado.cfg;
  const usando = String(c.beat).startsWith('yt:');
  const [link, setLink] = useState('');
  const [bpm, setBpm] = useState(c.bpm || '');
  const usar = (e) => {
    e.preventDefault();
    const id = idDoYouTube(link);
    if (!id) return avisar('Não achei o vídeo nesse link. Cola o link do YouTube inteiro.');
    sala.escolherBeat('yt:' + id);
    if (sala.souHost) sala.configurar({ bpm: Number(bpm) || 0 });
    setLink('');
    avisar(podeYouTube() ? 'Beat do YouTube escolhido. Cada um toca no próprio aparelho.' : 'Link salvo na sala. Cada um abre o beat no botão "Abrir o beat no YouTube".');
  };
  return html`<form class="linha-botoes" style="align-items:center" onSubmit=${usar}>
    <input id="link-youtube" class="entrada" style="flex:1 1 200px" disabled=${travado} placeholder=${usando ? 'Beat do YouTube escolhido · cole outro link pra trocar' : 'Cole o link do beat no YouTube'} value=${link} onInput=${(e) => setLink(e.target.value)} />
    <input id="bpm-youtube" class="entrada" style="flex:0 0 96px" disabled=${travado || !sala.souHost} inputmode="numeric" maxlength="3" placeholder="BPM" title="BPM do beat (opcional): com ele o jogo mede o encaixe" value=${bpm} onInput=${(e) => setBpm(e.target.value.replace(/\D/g, ''))} />
    <button type="submit" class="btn pequeno" disabled=${travado}>Usar</button>
    <small class="muted" style="flex-basis:100%">${podeYouTube() ? 'O vídeo toca dentro do jogo, no aparelho de cada um. Com o BPM o jogo mede o encaixe no beat.' : 'Aqui dentro do Claude a página não pode tocar vídeo de fora: o link fica salvo na sala e cada um abre o beat em outra aba. No site ele toca dentro do jogo.'} Spotify não deixa tocar música inteira em outro site, então o link é do YouTube.</small>
  </form>`;
}

/** No site: explica quem está julgando e deixa colar a chave do Gemini ali mesmo. */
function ChaveNaSala() {
  const [tem, setTem] = useState(() => !!(window.claude.temChaveIA && window.claude.temChaveIA()));
  const [chave, setChave] = useState('');
  const salvar = (e) => {
    e.preventDefault();
    if (!chave.trim()) return;
    window.claude.guardarChaveIA(chave.trim());
    setTem(true);
    setChave('');
    avisar('Chave salva neste navegador. O Jurado IA entra na próxima vez.');
  };
  if (tem) return html`<small class="muted">Jurado IA ligado com a sua chave do Gemini (guardada só neste navegador).</small>`;
  return html`<form class="aviso-linha" style="flex-direction:column;gap:8px" onSubmit=${salvar}>
    <span><b>Sem chave de IA, quem julga é o jurado automático do jogo</b>: ele dá nota de rima e de flow (encaixe, pausas, muletas) e decide o round. Pra ter o Jurado IA completo, com punchline e fatality, cole uma chave grátis do Gemini. Só quem abre a sala precisa.</span>
    <span>Pegue em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" style="color:var(--amarelo)">aistudio.google.com/apikey</a> (entra com o Google e clica em "Create API key").</span>
    <div class="linha-botoes" style="flex-wrap:nowrap;gap:6px">
      <input id="chave-na-sala" class="entrada" style="padding:9px 12px;font-size:14px" type="password" autocomplete="off" placeholder="Colar a chave aqui" value=${chave} onInput=${(e) => setChave(e.target.value)} />
      <button type="submit" class="btn pequeno">Salvar</button>
    </div>
  </form>`;
}

const ESTILOS = [
  { id: 'bv', nome: 'Bate-volta · 25 s', desc: 'Um contra um, 25 segundos pra cada, duas idas por round. Resposta na lata.', cfg: { fmt: 1, seg: 25, bv: true } },
  { id: '45', nome: '45 segundos', desc: 'Um contra um no formato clássico de nacional: 45 segundos pra cada MC por round.', cfg: { fmt: 1, seg: 45, bv: false } },
  { id: 'trio', nome: 'Trio', desc: 'Três contra três: os times se alternam, 25 segundos pra cada MC.', cfg: { fmt: 3, seg: 25, bv: false } },
];

function Regras({ sala }) {
  const e = sala.estado;
  const c = e.cfg;
  const travado = !sala.souHost;
  const [previa, setPrevia] = useState(false);
  const ouvir = () => {
    destravarAudio();
    if (previa) {
      cortarBeat();
      setPrevia(false);
    } else {
      soltarBeat(c.beat);
      setPrevia(true);
    }
  };
  // ao sair do lobby só corta o som se a prévia estava tocando (senão cortaria o beat da batalha que começou)
  const previaRef = useRef(false);
  previaRef.current = previa;
  useEffect(() => () => { if (previaRef.current) cortarBeat(); }, []);
  const mexeNoBeat = sala.souHost || podeJulgar(sala.eu.papel);
  const escolherBeat = (id) => {
    sala.escolherBeat(id);
    if (previa && !nomeDaMusica()) soltarBeat(id);
  };
  return html`<section class="placa o3">
    <h2>Regras da batalha</h2>
    ${travado && html`<p class="muted" style="font-size:14px">Só quem abriu a sala mexe aqui.</p>`}
    <div class="campo">
      <span>Estilo da batalha</span>
      <div class="segmento" role="group" aria-label="Estilo da batalha">
        ${ESTILOS.map((x) => html`<button type="button" key=${x.id} disabled=${travado} aria-pressed=${String(c.fmt === x.cfg.fmt && c.seg === x.cfg.seg && !!c.bv === x.cfg.bv)} onClick=${() => sala.configurar(x.cfg)}>${x.nome}</button>`)}
      </div>
      <small class="muted">${(ESTILOS.find((x) => c.fmt === x.cfg.fmt && c.seg === x.cfg.seg && !!c.bv === x.cfg.bv) || { desc: 'Estilo montado na mão, com os ajustes abaixo.' }).desc}</small>
    </div>
    <div class="campo">
      <span>Quem decide o round</span>
      <${Segmento} rotulo="Quem decide o round" valor=${c.ia === false ? 'fora' : c.dec === 'juri' ? 'juri' : 'ia'} travado=${travado} aoEscolher=${(v) => sala.configurar(v === 'fora' ? { ia: false } : { ia: true, dec: v })} opcoes=${[{ v: 'ia', t: 'Jurado IA decide' }, { v: 'juri', t: 'Jurados decidem' }, { v: 'fora', t: 'Sem IA' }]} />
      <small class="muted">${c.ia === false ? 'Sem IA: vale o voto dos jurados; sem jurado, quem rimou mais.' : c.dec === 'juri' ? 'Os jurados votam com a ficha da IA na mão (flow, rima, punchline, fatality). Se empatarem, a IA desempata.' : 'O Jurado IA ouve as duas vezes, compara flow, rima, punchline e fatality e crava quem levou, com o motivo na tela. Os jurados da sala acompanham a ficha.'}</small>
    </div>
    ${c.ia !== false && window.claude && window.claude.web && html`<${ChaveNaSala} />`}
    <div class="campo">
      <span>Formato</span>
      <${Segmento} rotulo="Formato" valor=${c.fmt} travado=${travado} aoEscolher=${(v) => sala.configurar({ fmt: v })} opcoes=${[{ v: 1, t: '1 contra 1' }, { v: 2, t: '2 contra 2' }, { v: 3, t: '3 contra 3' }]} />
    </div>
    <div class="campo">
      <span>Rounds</span>
      <${Segmento} rotulo="Rounds" valor=${c.md} travado=${travado} aoEscolher=${(v) => sala.configurar({ md: v })} opcoes=${[{ v: 3, t: 'Melhor de 3' }, { v: 1, t: 'Round único' }]} />
    </div>
    <div class="campo">
      <span>Tempo de cada MC</span>
      <${Segmento} rotulo="Tempo" valor=${c.seg} travado=${travado} aoEscolher=${(v) => sala.configurar({ seg: v })} opcoes=${[{ v: 25, t: '25 s' }, { v: 30, t: '30 s' }, { v: 45, t: '45 s' }, { v: 60, t: '60 s' }]} />
    </div>
    <div class="campo">
      <span>Beat</span>
      <${Segmento} rotulo="Beat" valor=${c.beat} travado=${!mexeNoBeat} aoEscolher=${escolherBeat} opcoes=${LISTA_DE_BEATS.map((b) => ({ v: b.id, t: `${b.nome} · ${b.bpm}` }))} />
      <small class="muted">Quem escolhe o beat são os jurados (e quem abriu a sala).</small>
      <${BeatDoYouTube} sala=${sala} travado=${!mexeNoBeat} />
      <div class="linha-botoes">
        <button type="button" class="btn fantasma pequeno" onClick=${ouvir}><${Icone} n=${previa ? 'parar' : 'tocar'} /> ${previa ? 'Parar' : 'Ouvir o beat'}</button>
        <${MinhaMusica} aoMudar=${() => { cortarBeat(); setPrevia(false); }} />
      </div>
      <${VolumeDoBeat} />
    </div>
  </section>`;
}

function Gente({ sala }) {
  const e = sala.estado;
  const [novo, setNovo] = useState('');
  const adicionar = (ev) => {
    ev.preventDefault();
    const nome = novo.trim();
    if (!nome) return;
    sala.adicionarJogador({ nome, avatar: encodeAvatar(randomAvatar()) });
    setNovo('');
  };
  const timeDe = (pid) => (e.times.A.includes(pid) ? 'A' : e.times.B.includes(pid) ? 'B' : '');
  return html`<section class="placa o2">
    <h2>${sala.local ? 'MCs da roda' : `Na sala (${sala.jogadores.length})`}</h2>
    ${sala.local &&
    html`<form class="linha-botoes" onSubmit=${adicionar} style="flex-wrap:nowrap">
      <input id="novo-mc" class="entrada" maxlength="16" placeholder="Nome do MC" value=${novo} onInput=${(ev) => setNovo(ev.target.value)} />
      <button class="btn pequeno" type="submit" aria-label="Adicionar MC"><${Icone} n="mais" /></button>
    </form>`}
    <div class="gente">
      ${sala.jogadores.map((j) => {
        const t = timeDe(j.pid);
        const mexe = sala.souHost && podeRimar(j.papel);
        return html`<div class="pessoa" key=${j.pid}>
          ${sala.local
            ? html`<button type="button" style="background:none;border:0;padding:0" title="Sortear outra skin" onClick=${() => sala.editarJogador(j.pid, { avatar: encodeAvatar(randomAvatar()) })}><${Av} cfg=${j.avatar} rosto=${true} /></button>`
            : html`<${Av} cfg=${j.avatar} rosto=${true} />`}
          <span class="nome">
            ${sala.local
              ? html`<input class="entrada nome-local" maxlength="16" aria-label=${'Nome do MC ' + j.nome} value=${j.nome} onInput=${(ev) => sala.editarJogador(j.pid, { nome: ev.target.value.slice(0, 16) })} onBlur=${(ev) => !ev.target.value.trim() && sala.editarJogador(j.pid, { nome: 'MC' })} />`
              : html`<b>${j.nome}${j.eu ? ' (você)' : ''}</b>
                  <small>${nomeDoPapel(j.papel)}${j.pid === sala.hostPid ? ' · abriu a sala' : ''}</small>`}
          </span>
          ${mexe &&
          html`<span class="lados">
            <button type="button" class="a" aria-pressed=${String(t === 'A')} aria-label="Time A" onClick=${() => sala.moverJogador(j.pid, t === 'A' ? '' : 'A')}>A</button>
            <button type="button" class="b" aria-pressed=${String(t === 'B')} aria-label="Time B" onClick=${() => sala.moverJogador(j.pid, t === 'B' ? '' : 'B')}>B</button>
          </span>`}
          ${sala.local && html`<button type="button" class="icone-btn" style="width:34px;height:34px" aria-label=${'Remover ' + j.nome} onClick=${() => sala.removerJogador(j.pid)}><${Icone} n="lixo" /></button>`}
        </div>`;
      })}
      ${sala.jogadores.length === 0 && html`<p class="muted">Adicione os MCs que vão rimar hoje.</p>`}
    </div>
  </section>`;
}

export function Placar({ sala }) {
  const linhas = Object.entries(sala.estado.pts || {})
    .map(([pid, v]) => ({ pid, nome: sala.jogador(pid).nome, pts: v[0], vit: v[1], bat: v[2] }))
    .sort((a, b) => b.pts - a.pts || b.vit - a.vit);
  if (!linhas.length) return null;
  const degraus = [linhas[1], linhas[0], linhas[2]];
  return html`<section class="placa o4">
    <h2>Pódio da sala</h2>
    <div class="podio">
      ${degraus.map((l, i) => {
        const lugar = [2, 1, 3][i];
        return html`<div class=${'degrau d' + lugar} key=${lugar}>
          ${l ? html`<${Av} cfg=${sala.jogador(l.pid).avatar} mood=${lugar === 1 ? 'vitoria' : 'idle'} /><b>${l.nome}</b>` : html`<span class="vago">vago</span>`}
          <div class="bloco"><strong>${lugar}º</strong>${l ? html`<small>${l.pts} pts</small>` : ''}</div>
        </div>`;
      })}
    </div>
    <table class="tabela">
      <thead><tr><th>#</th><th>MC</th><th class="num">Pontos</th><th class="num">Vitórias</th><th class="num">Batalhas</th></tr></thead>
      <tbody>
        ${linhas.map((l, i) => html`<tr key=${l.pid} class=${l.pid === sala.pid ? 'eu' : ''}><td>${i + 1}</td><td>${l.nome}</td><td class="num">${l.pts}</td><td class="num">${l.vit}</td><td class="num">${l.bat}</td></tr>`)}
      </tbody>
    </table>
    <p class="muted" style="font-size:13px">Vitória vale 3, batalha perdida vale 1, jurado que votou ganha 1, campeão do camp leva +10.</p>
  </section>`;
}

function MeuPapel({ sala }) {
  const papel = sala.eu.papel;
  const p = usePerfil();
  const renomear = (e) => {
    const v = e.target.value.slice(0, 16);
    perfil.mudar({ nome: v });
    sala.mudarPerfil({ nome: v.trim() || 'MC' });
  };
  return html`<label class="campo">
      <span>Seu nome de MC (pode trocar quando quiser)</span>
      <input id="nome-na-sala" class="entrada" maxlength="16" placeholder="Seu nome na roda" value=${p.nome} onInput=${renomear} />
    </label>
    <div class="campo">
    <span>Você entra como</span>
    <${Segmento} rotulo="Seu papel" valor=${papel} aoEscolher=${(v) => {
      perfil.mudar({ papel: v });
      sala.mudarPerfil({ papel: v });
    }} opcoes=${PAPEIS.map((p) => ({ v: p.id, t: p.nome }))} />
  </div>`;
}

function Lobby({ sala, aoSair }) {
  const e = sala.estado;
  const [camp, setCamp] = useState(false);
  const { fmt } = e.cfg;
  const falta = Math.max(0, fmt - e.times.A.length) + Math.max(0, fmt - e.times.B.length);
  const mcs = sala.jogadores.filter((j) => podeRimar(j.papel));
  const dono = sala.jogador(sala.hostPid);
  const euNoTime = e.times.A.includes(sala.pid) || e.times.B.includes(sala.pid);
  const livre = !sala.local && podeRimar(sala.eu.papel) && !euNoTime && falta > 0;
  const comecar = () => {
    destravarAudio();
    if (!sala.iniciarBatalha()) avisar('Complete os dois times pra começar.');
  };
  return html`<div class="pagina">
    <${SalaTopo} sala=${sala} aoSair=${aoSair} />
    <div class="grade-lobby">
      <div class="col">
        <section class="placa o1">
          <h2>Quem contra quem</h2>
          <${Confronto} sala=${sala} />
          ${!sala.local && html`<${MeuPapel} sala=${sala} />`}
          ${sala.souHost
            ? html`<div class="linha-botoes">
                <button type="button" class="btn grande" style="flex:1 1 220px" disabled=${falta > 0} onClick=${comecar}><${Icone} n="mic" /> Começar batalha</button>
                <button type="button" class="btn fantasma" onClick=${() => sala.embaralharTimes()} disabled=${mcs.length < 2}><${Icone} n="embaralhar" /> Sortear times</button>
                <button type="button" class="btn papel" onClick=${() => setCamp(true)} disabled=${mcs.length < 2 * fmt}><${Icone} n="trofeu" /> Criar camp</button>
              </div>
              ${falta > 0 && html`<p class="muted" style="font-size:14px">${falta === 1 ? 'Falta 1 MC' : `Faltam ${falta} MCs`} pra fechar o ${fmt} contra ${fmt}.${sala.local ? ' Use os botões A e B ao lado de cada MC.' : ''}</p>`}`
            : html`<div class="aviso-linha">Esperando ${dono.nome} começar. ${livre ? 'Escolha seu time enquanto isso.' : euNoTime ? 'Você já está no confronto.' : podeRimar(sala.eu.papel) ? 'Os times estão fechados: você entra na próxima.' : sala.eu.papel === 'plateia' ? 'Você assiste e faz barulho.' : 'Você julga esta batalha.'}</div>`}
        </section>
        <${Regras} sala=${sala} />
      </div>
      <div class="col">
        <${Gente} sala=${sala} />
        <${Placar} sala=${sala} />
      </div>
    </div>
    ${camp && html`<${CriarCamp} sala=${sala} aoFechar=${() => setCamp(false)} />`}
  </div>`;
}

// ------------------------------------------------------------------- camp

function CriarCamp({ sala, aoFechar }) {
  const mcs = sala.jogadores.filter((j) => podeRimar(j.papel));
  const [nome, setNome] = useState('Camp da Praça');
  const [premio, setPremio] = useState('');
  const [fmt, setFmt] = useState(sala.estado.cfg.fmt);
  const [fora, setFora] = useState(() => new Set());
  const [semente, setSemente] = useState(1);
  const dentro = mcs.filter((j) => !fora.has(j.pid));
  const equipes = useMemo(() => {
    const lista = dentro.slice();
    // sorteio estável por semente, pra prévia não mudar a cada tecla
    let s = semente * 9301 + 49297;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = lista.length - 1; i > 0; i--) {
      const k = Math.floor(rnd() * (i + 1));
      [lista[i], lista[k]] = [lista[k], lista[i]];
    }
    const eq = [];
    for (let i = 0; i + fmt <= lista.length; i += fmt) {
      const membros = lista.slice(i, i + fmt);
      eq.push([membros.map((m) => m.nome).join(' & ').slice(0, 18), membros.map((m) => m.pid)]);
    }
    return eq.slice(0, 8);
  }, [dentro.map((j) => j.pid).join(','), fmt, semente]);
  const sobra = dentro.length - equipes.length * fmt;
  const criar = () => {
    if (sala.criarCamp({ nome, premio, fmt, equipes })) aoFechar();
    else avisar('Precisa de pelo menos 2 equipes completas.');
  };
  const alternar = (pid) => {
    const n = new Set(fora);
    if (n.has(pid)) n.delete(pid);
    else n.add(pid);
    setFora(n);
  };
  return html`<${Modal} titulo="Criar campeonato" aoFechar=${aoFechar}>
    <label class="campo"><span>Nome do camp</span><input id="camp-nome" class="entrada" maxlength="28" value=${nome} onInput=${(e) => setNome(e.target.value)} /></label>
    <label class="campo">
      <span>Premiação (opcional)</span>
      <input id="camp-premio" class="entrada" maxlength="60" placeholder="Ex.: R$ 50 no Pix pro campeão" value=${premio} onInput=${(e) => setPremio(e.target.value)} />
      <small class="muted">Só aparece escrito na chave. O jogo não mexe com dinheiro: a premiação é combinada e paga por fora, entre vocês.</small>
    </label>
    <div class="campo"><span>Formato</span><${Segmento} rotulo="Formato do camp" valor=${fmt} aoEscolher=${setFmt} opcoes=${[{ v: 1, t: '1 contra 1' }, { v: 2, t: 'Duplas' }, { v: 3, t: 'Trios' }]} /></div>
    <div class="campo">
      <span>Quem entra (${dentro.length} de ${mcs.length})</span>
      <div class="fichas">
        ${mcs.map((j) => html`<button type="button" class="ficha" key=${j.pid} aria-pressed=${String(!fora.has(j.pid))} style=${fora.has(j.pid) ? 'opacity:.45;text-decoration:line-through' : 'border-color:var(--amarelo)'} onClick=${() => alternar(j.pid)}>${j.nome}${j.eu ? ' (você)' : ''}</button>`)}
      </div>
    </div>
    <div class="campo">
      <span>${fmt === 1 ? 'Inscritos' : 'Equipes sorteadas'} (${equipes.length})</span>
      <div class="fichas">${equipes.map((eq, i) => html`<span class="ficha" key=${i}>${eq[0]}</span>`)}</div>
      ${sobra > 0 && html`<small class="muted">${sobra === 1 ? '1 MC ficou' : `${sobra} MCs ficaram`} sem equipe completa e fica de fora.</small>`}
      ${fmt > 1 && html`<button type="button" class="btn fantasma pequeno" style="align-self:flex-start" onClick=${() => setSemente(semente + 1)}><${Icone} n="dado" /> Sortear de novo</button>`}
    </div>
    <button type="button" class="btn grande largo" disabled=${equipes.length < 2} onClick=${criar}><${Icone} n="trofeu" /> Montar a chave</button>
  <//>`;
}

function Camp({ sala, aoSair }) {
  const e = sala.estado;
  const c = e.camp;
  const total = c.ch.length;
  const prox = proximaLutaDaChave(c);
  const colunas = [];
  for (let m = 0; m < total; m++) {
    const { fase } = posicaoNaChave(total, m);
    (colunas[fase] = colunas[fase] || []).push(m);
  }
  const nomeEq = (i) => (i === null ? 'A definir' : i === -1 ? 'Passa direto' : c.eq[i][0]);
  const campeao = c.campeao != null ? c.eq[c.campeao] : null;
  const comecar = () => {
    destravarAudio();
    sala.proximaLuta();
  };
  return html`<div class="pagina">
    <${SalaTopo} sala=${sala} aoSair=${aoSair} />
    <section class="placa">
      <span class="rotulo">Campeonato · ${c.fmt === 1 ? '1 contra 1' : c.fmt === 2 ? 'duplas' : 'trios'}</span>
      <h1 class="titulo">${c.nome}</h1>
      ${c.premio && html`<p><span class="etiqueta amarela">Premiação</span> <b>${c.premio}</b> <span class="muted" style="font-size:13px">· combinada por fora, entre os participantes</span></p>`}
      ${campeao &&
      html`<div class="campeao">
        <div class="trupe">${campeao[1].map((pid) => html`<${Av} key=${pid} cfg=${sala.jogador(pid).avatar} mood="vitoria" />`)}</div>
        <div><span class="rotulo" style="color:#4a3f10">Campeão do camp</span><h2>${campeao[0]}</h2></div>
      </div>`}
      <div class="chave">
        ${colunas.map(
          (lutas, f) => html`<div class="coluna" key=${f}>
            <small>${nomeDaFase(total, lutas[0])}</small>
            ${lutas.map((m) => {
              const [a, b, w] = c.ch[m];
              return html`<div class=${'luta' + (m === prox ? ' agora' : '')} key=${m}>
                <div class=${(w !== null && w === a ? 'venceu' : '') + (a === null ? ' vazio' : '')}><span>${nomeEq(a)}</span>${w !== null && w === a ? html`<${Icone} n="certo" />` : ''}</div>
                <div class=${(w !== null && w === b ? 'venceu' : '') + (b === null || b === -1 ? ' vazio' : '')}><span>${nomeEq(b)}</span>${w !== null && w === b && b !== -1 ? html`<${Icone} n="certo" />` : ''}</div>
              </div>`;
            })}
          </div>`
        )}
      </div>
      ${prox >= 0 && html`<div class="campo">
        <span>Beat da próxima batalha (jurados escolhem)</span>
        <${Segmento} rotulo="Beat" valor=${e.cfg.beat} travado=${!(sala.souHost || podeJulgar(sala.eu.papel))} aoEscolher=${(id) => sala.escolherBeat(id)} opcoes=${LISTA_DE_BEATS.map((b) => ({ v: b.id, t: `${b.nome} · ${b.bpm}` }))} />
        <${BeatDoYouTube} sala=${sala} travado=${!(sala.souHost || podeJulgar(sala.eu.papel))} />
      </div>`}
      ${sala.souHost
        ? html`<div class="linha-botoes">
            ${prox >= 0 && html`<button type="button" class="btn grande" style="flex:1 1 240px" onClick=${comecar}><${Icone} n="mic" /> ${nomeDaFase(total, prox)}: ${nomeEq(c.ch[prox][0])} x ${nomeEq(c.ch[prox][1])}</button>`}
            <button type="button" class="btn fantasma" onClick=${() => sala.encerrarCamp()}>${campeao ? 'Fechar o camp' : 'Cancelar o camp'}</button>
          </div>`
        : prox >= 0 && html`<div class="aviso-linha">Próxima: ${nomeEq(c.ch[prox][0])} x ${nomeEq(c.ch[prox][1])}. Esperando ${sala.jogador(sala.hostPid).nome} soltar o beat.</div>`}
    </section>
    <${Placar} sala=${sala} />
  </div>`;
}

// ------------------------------------------------------------------ palco

function Canto({ sala, bat, time, vez, etapa }) {
  const ids = bat[time];
  const ativo = vez && vez.time === time ? vez.pid : null;
  const principalId = ativo || sala._ultimoDoTime?.[time] || ids[0];
  if (ativo) (sala._ultimoDoTime = sala._ultimoDoTime || {})[time] = ativo;
  const reservas = ids.filter((id) => id !== principalId).slice(0, 2);
  const acabou = etapa === 'fim' || (etapa === 'resultado' && bat.hist.length);
  const venc = etapa === 'fim' ? bat.venc : etapa === 'resultado' && bat.hist.length ? bat.hist[bat.hist.length - 1][0] : null;
  const mood = acabou ? (venc === time ? 'vitoria' : 'derrota') : ativo && etapa === 'vez' ? 'rimando' : 'idle';
  const estado = etapa === 'vez' ? (ativo ? ' aceso' : ' apagado') : acabou && venc && venc !== time ? ' apagado' : '';
  const j = sala.jogador(principalId);
  return html`<div class=${`canto ${time.toLowerCase()}${estado}`}>
    ${reservas.map((id, i) => html`<div class=${`lutador reserva r${i + 1}`} key=${id}><${Av} cfg=${sala.jogador(id).avatar} flip=${time === 'B'} /></div>`)}
    <div class="lutador principal"><${Av} cfg=${j.avatar} flip=${time === 'B'} mood=${mood} mic=${!!ativo && etapa === 'vez'} sticker=${true} /></div>
    <span class="nome-mc">${j.nome}</span>
  </div>`;
}

function Letreiro({ sala, bat, cfg, vez, resto, suspense, local }) {
  const et = bat.et;
  const nomeA = nomeTime(sala, bat, 'A');
  const nomeB = nomeTime(sala, bat, 'B');
  if (et === 'vez') {
    const bv = sala.bateVolta();
    const versos = sala.versos.slice(bv ? -3 : -4);
    // bate-volta: o que o outro acabou de dizer continua ali em cima (é a isso que a vez de agora responde)
    const antes = bv && sala.versosAntes ? sala.versosAntes.lista.slice(-2) : [];
    const outroLado = vez.time === 'A' ? 'b' : 'a';
    return html`<div class=${'letreiro' + (bv ? ' troca' : '')}>
      ${versos.length === 0 && antes.length === 0 && html`<div class="chamada-etapa"><p>${sala.contraRobo && vez.pid === sala.roboPid ? 'O Robô MC pegou o mic…' : sala.local ? `${sala.jogador(vez.pid).nome} tá com o mic. Solta o verso!` : `${sala.jogador(vez.pid).nome} tá com o mic…`}</p></div>`}
      ${antes.map((v) => html`<p key=${'a' + v.seq} class=${'verso antes ' + (outroLado || '')} dangerouslySetInnerHTML=${{ __html: marcarRima(v.texto, v.rima) }}></p>`)}
      ${versos.map((v, i) => html`<p key=${v.seq} class=${'verso' + (i === versos.length - 1 ? ' ultimo' : '')} dangerouslySetInnerHTML=${{ __html: marcarRima(v.texto, v.rima) }}></p>`)}
      ${!sala.local && html`<p class="rascunho">${sala.rascunho ? sala.rascunho + '…' : ''}</p>`}
      ${!sala.local && sala.voz && vez.pid !== sala.pid && html`<${SeloDeVoz} sala=${sala} pid=${vez.pid} />`}
    </div>`;
  }
  let corpo;
  if (et === 'intro') {
    const o = ordemDoRound(bat, cfg)[0];
    const desempate = cfg.md === 3 && bat.rd === 3;
    // primeiro round: cara ou coroa pra ver quem começa (a moeda gira 2 s e cai)
    const moeda = bat.rd === 1;
    const girando = moeda && resto > DUR.intro - 2000;
    corpo = moeda
      ? html`<${Moeda} lado=${bat.ini} girando=${girando} />
          ${girando
            ? html`<span class="rotulo">Cara ou coroa</span><p><b class="lado-a">cara: ${nomeA}</b> · <b class="lado-b">coroa: ${nomeB}</b></p>`
            : html`<span class=${'grandao ' + bat.ini.toLowerCase()}>${bat.ini === 'A' ? 'Deu cara!' : 'Deu coroa!'}</span><p>${sala.jogador(o[1]).nome} começa</p>`}
          ${local && html`<span class="rotulo local-da-batalha">Hoje a batalha é ${local}</span>`}`
      : html`<span class="grandao">${desempate ? 'Round final' : `Round ${bat.rd}`}</span>
          <p>${sala.jogador(o[1]).nome} começa${desempate && bat.A.length === 1 ? ' · bate-volta' : ''}</p>
          ${local && html`<span class="rotulo local-da-batalha">Hoje a batalha é ${local}</span>`}`;
  } else if (et === 'pausa') {
    corpo = html`<span class="rotulo">Agora é a vez de</span><span class=${'grandao ' + vez.time.toLowerCase()}>${sala.jogador(vez.pid).nome}</span>
      ${bat.ps && html`<p>${sala.jogador(bat.ps[0]).nome} passou a vez: perdeu ponto e deixou ${bat.ps[1]} s pro adversário.</p>`}
      <${Veredito} sala=${sala} bat=${bat} />`;
  } else if (et === 'voto' && sala.contraRobo) {
    corpo = html`<span class="grandao">Fim do round</span><p>O jurado tá fechando a nota dos dois…</p>`;
  } else if (et === 'voto') {
    const juri = sala.jurados();
    const votaram = juri.filter((p) => bat.vt[p]).length;
    corpo = html`${(bat.jz || []).length || bat.pe ? html`<span class="rotulo">Quem levou o round?</span>` : html`<span class="grandao">Quem levou?</span>`}
      <div class="numeros">
        <span class="etiqueta a">${nomeA}: ${bat.ri[0]} de rima</span><span class="etiqueta b">${nomeB}: ${bat.ri[1]} de rima</span>
      </div>
      <p>${cfg.ia && cfg.dec !== 'juri' ? (bat.dv ? 'O Jurado IA já decidiu.' : bat.pe > 0 ? 'O Jurado IA está decidindo o round…' : sala.local ? 'IA fora do ar: jurados, toquem em quem levou.' : 'IA fora do ar: vale o voto dos jurados.') : sala.local ? 'Jurados: toquem em quem levou o round.' : juri.length ? `${votaram} de ${juri.length} ${juri.length === 1 ? 'jurado votou' : 'jurados votaram'}` : cfg.ia ? 'Sem jurado humano: decide o Jurado IA, depois as rimas.' : 'Sem jurado na sala: quem rimou mais leva o round.'}</p>
      <${Veredito} sala=${sala} bat=${bat} />`;
  } else if (et === 'resultado' || et === 'fim') {
    const h = bat.hist[bat.hist.length - 1];
    const porNota = !!h && h[5] === 'ia' && (h[6] > 0 || h[7] > 0);
    const n1 = (v) => (v / 10).toFixed(1).replace('.', ',');
    // o jurado explica a decisão (com o que ele mediu de cada um)
    const porque = porQueGanhou(h, sala.contraRobo ? 'Você' : nomeA, sala.contraRobo ? 'o Robô' : nomeB);
    // as duas notas do round, lado a lado (quem levou fica aceso)
    const notas = porNota
      ? html`<div class="notas-finais">
          <div class=${'nota a' + (h[0] === 'A' ? ' levou' : '')}><small>${nomeA}</small><b>${n1(h[6])}</b></div>
          <span class="x">x</span>
          <div class=${'nota b' + (h[0] === 'B' ? ' levou' : '')}><small>${nomeB}</small><b>${n1(h[7])}</b></div>
        </div>`
      : null;
    if (suspense && h) {
      // o batuque: primeiro o suspense, depois a nota e quem levou
      const titulo = h[5] === 'votos' ? 'Decisão dos jurados' : h[5] === 'rimas' ? 'Contando as rimas' : h[5] === 'moeda' ? 'Deu empate' : 'Nota do jurado';
      corpo = html`<span class="grandao rufando">${titulo}</span><p class="rufo" aria-hidden="true"><i></i><i></i><i></i></p>`;
    } else if (et === 'fim' || bat.venc) {
      const w = bat.venc;
      if (sala.contraRobo) {
        corpo = html`<span class="rotulo">Nota do jurado${bat.hist.length > 1 ? ` · batalha ${bat.ws[0]} a ${bat.ws[1]}` : ''}</span>
          ${notas}
          <span class=${'grandao ' + w.toLowerCase()}>${w === 'A' ? 'Você ganhou!' : 'O Robô ganhou'}</span>
          <p class="porque">${porque || (w === 'A' ? 'Amassou a lata!' : 'Dessa vez deu ele. Pede a revanche.')}</p>
          <${Veredito} sala=${sala} bat=${bat} />`;
      } else {
        corpo = html`<span class="rotulo">Vitória na batalha · ${bat.ws[0]} a ${bat.ws[1]}</span>
          <span class=${'grandao ' + w.toLowerCase()}>${w === 'A' ? nomeA : nomeB}</span>
          ${et === 'resultado' ? notas : null}
          <p>${bat.mid != null ? 'Segue vivo no camp!' : 'A roda veio abaixo!'}</p>
          ${porque && html`<p class="porque">${bat.hist.length > 1 ? 'No último round: ' : ''}${porque}</p>`}`;
      }
    } else {
      const como = { votos: `${h[1]} a ${h[2]} nos votos dos jurados`, ia: cfg.dec === 'juri' && h[1] + h[2] > 0 ? `jurados empataram em ${h[1]} a ${h[2]}: voto de minerva do Jurado IA` : (bat.jz || []).some((j) => j[5] < 0) && !(bat.dv && bat.dv[1]) ? 'decisão do jurado automático do jogo (rima e flow medidos)' : `decisão do Jurado IA${bat.dv && bat.dv[1] ? `: "${bat.dv[1]}"` : ''}`, rimas: h[1] + h[2] > 0 ? `empate nos votos, levou nas rimas (${h[3]} a ${h[4]})` : `levou nas rimas: ${h[3]} a ${h[4]}`, moeda: 'empate total, foi no cara ou coroa' }[h[5]];
      corpo = html`<span class="rotulo">${porNota && sala.contraRobo ? 'Nota do jurado · ' : ''}Round ${bat.rd} vai pra</span>
        ${sala.contraRobo ? notas : null}
        <span class=${'grandao ' + h[0].toLowerCase()}>${sala.contraRobo ? (h[0] === 'A' ? 'Você' : 'Robô MC') : h[0] === 'A' ? nomeA : nomeB}</span>
        <p class="porque">${porque || como}</p>
        <${Veredito} sala=${sala} bat=${bat} />`;
    }
  }
  // no palco do Robô o resultado ocupa o letreiro inteiro (nota grande + ficha do jurado)
  return html`<div class=${'letreiro' + (sala.contraRobo && (et === 'resultado' || et === 'fim') ? ' cheio' : '')}><div class="chamada-etapa">${corpo}</div></div>`;
}

/** Quanto dura o suspense antes de aparecer quem levou (a pancada final do batuque cai nesse instante). */
export const SUSPENSE_MS = 2150;

/**
 * A vez é na voz: um toque abre o microfone e cada frase vira um verso na tela de todo mundo.
 * espera = quem vai rimar agora abre o microfone antes da vez começar.
 */
function VozDaVez({ sala, voz, espera }) {
  const noSite = !!(window.claude && window.claude.web);
  // no celular a legenda e a voz ao vivo brigam pelo microfone: vale uma só (mic.js)
  const modo = modoDoMic(voz.pronto !== false);
  const mic = modo === 'tudo' || modo === 'voz' ? { abrir: () => sala.abrirMic(), aberto: sala.micAberto() } : null;
  // no celular, com o microfone já liberado, ele reabre sozinho em cima da hora: até lá mostra "pronto" em vez de botão
  const armado = !!espera && !!sala._micJaAbriu && ehCelular() && modo !== 'voz';
  const bv = sala.bateVolta();
  const passar = () => {
    // no bate-volta é um toque só: ignora o toque que cai logo que a vez começa (ainda era pra outra coisa)
    if (bv && Date.now() - ((sala._vezViva && sala._vezViva.inicio) || 0) < 1200) return;
    if (sala.contraRobo) sala.terminarVez();
    else sala.passarVez();
  };
  return html`<${BotaoDeVoz} voz=${voz} mic=${mic} soVoz=${modo === 'voz'} armado=${armado} espera=${espera} aoPassar=${passar} passarDireto=${bv} rotulosDePassar=${sala.contraRobo ? (bv ? ['Devolvi · vez do Robô'] : ['Terminei · vez do Robô', 'Toque de novo pra passar pro Robô']) : bv ? ['Devolvi · vez dele'] : null} dica=${sala.local ? 'Toque pro jogo ouvir a rima, medir o encaixe no beat e o Jurado IA analisar.' : noSite ? 'Toque uma vez e rime: a sala te ouve ao vivo.' : 'Toque uma vez e rime: a sala toda acompanha o verso.'} />`;
}

/**
 * O microfone da batalha vive a batalha inteira (não nasce e morre a cada vez), por dois motivos:
 * - ele abre ANTES da vez (quem vai rimar agora), pra primeira palavra não se perder enquanto o microfone liga;
 * - ele fecha um instante DEPOIS do gongo, pro fim do verso ainda entrar.
 */
function useMicDaBatalha(sala) {
  const b = sala.bat;
  const rimo = sala.local || !!(b && (b.A.includes(sala.pid) || b.B.includes(sala.pid))); // jurado e plateia não abrem microfone
  const voz = useVoz({
    aoVerso: (t) => sala.mandarLinha(t),
    aoParcial: (t) => sala.rascunhar(t),
    ligado: rimo,
    // a legenda tropeçou com o microfone da página aberto: solta ele e fica só com a legenda
    aoProblema: (codigo) => {
      if ((codigo !== 'audio_capture' && codigo !== 'short_sessions') || !sala.micAberto()) return;
      sala.soltarMic();
      marcarBriga();
      avisar('Neste aparelho a legenda e a voz ao vivo brigam pelo microfone. Fiquei com a legenda: o jogo conta suas rimas.', 7000);
    },
  });
  const minha = sala.minhaVez();
  const proximo = sala.souOProximo();
  // No bate-volta contra o Robô ele devolve na hora, falando: o microfone fecha já (o que estava no ar é entregue
  // no corte), senão a voz do Robô entraria como verso seu.
  const tolerancia = sala.contraRobo && sala.bateVolta() ? 0 : 1500;
  const fechando = !minha && !proximo && tolerancia > 0 && sala.fechandoMinha(tolerancia);
  const quer = minha || proximo || fechando;
  // No celular o reconhecimento de voz desiste sozinho depois de uns segundos de silêncio: reabrir cedo demais
  // faz ele cair bem na hora da vez. Então lá ele reabre em cima da hora (o palco redesenha 5x por segundo).
  const cedo = ehCelular() && proximo && !minha && sala.restante() > 1600;
  // a pessoa já abriu o microfone nesta sala: fica guardado na sala, pra valer também na revanche e na próxima batalha
  if (voz.noAr || sala.micAberto()) sala._micJaAbriu = true;
  // Se este navegador já liberou o microfone pro jogo antes, não precisa de toque nenhum: ele abre sozinho na vez.
  useEffect(() => {
    if (!rimo || sala._micJaAbriu || sala._perguntouMic) return;
    sala._perguntouMic = true;
    try {
      navigator.permissions.query({ name: 'microphone' }).then(
        (p) => {
          if (p && p.state === 'granted') sala._micJaAbriu = true;
        },
        () => {},
      );
    } catch {
      /* navegador sem consulta de permissão: segue pelo toque */
    }
  }, [rimo]);
  // Legenda aberta mas SURDA: o microfone da página está ouvindo você falar e, em 7 s de vez, não chegou texto
  // nenhum. É a mesma briga pelo microfone, só que sem erro: solta o microfone da página e fica a legenda.
  const noArDesde = useRef(0);
  if (!voz.noAr || !minha) noArDesde.current = 0;
  else if (!noArDesde.current) noArDesde.current = Date.now();
  useEffect(() => {
    if (!noArDesde.current || !sala.micAberto() || Date.now() - noArDesde.current < 7000) return;
    if (voz.ultimoTexto() >= noArDesde.current) return;
    const r = sala.medidor ? sala.medidor.resultado() : null;
    if (!r || (r.ataques || 0) < 8) return; // ninguém falou ainda: não dá pra concluir nada
    sala.soltarMic();
    marcarBriga();
    avisar('O jogo não estava ouvindo sua rima porque a voz ao vivo segurava o microfone. Soltei: agora ele ouve.', 7000);
  });
  // Troca de vez com o microfone aberto (no bate-volta é na hora): o que estava no ar é de quem acabou de rimar
  // e sai como verso já; o que o meu microfone pegou ANTES da minha vez começar não é verso meu.
  const kVez = sala.bat && sala.bat.et === 'vez' ? chaveVez(sala.bat) : '';
  const kAntes = useRef('');
  useEffect(() => {
    const antes = kAntes.current;
    kAntes.current = kVez;
    if (antes === kVez) return;
    const f = sala._fechando;
    if (antes && f && f.k === antes && sala._ehMeu(f.pid)) sala.fecharNaVoz(() => voz.cortar(true));
    else if (kVez && sala.minhaVez()) voz.cortar(false);
    // Vez nova neste microfone: volta a montar verso esperando a rima. No bate-volta, se eu devolver na rima em
    // que o outro fechou, o verso fecha na hora (não espera o próximo).
    if (kVez && sala.minhaVez()) {
      const antesDele = sala.bateVolta() && sala.versosAntes && sala.versosAntes.lista.length ? sala.versosAntes.lista[sala.versosAntes.lista.length - 1].texto.trim().split(/\s+/).pop() : '';
      voz.novaVez(antesDele);
    }
  }, [kVez]);
  // abriu o microfone com a vez já rolando: um bip avisa a hora em que ele começou a ouvir de verdade
  useEffect(() => {
    if (voz.noAr && sala.minhaVez()) som('bip', { volume: 0.5 });
  }, [voz.noAr]);
  useEffect(() => {
    if (!quer) {
      voz.parar();
      return;
    }
    // depois do primeiro toque, o microfone tenta voltar sozinho quando chega a vez de novo
    const modo = modoDoMic(voz.pronto !== false);
    if ((minha || proximo) && sala._micJaAbriu && !cedo) {
      if (modo !== 'voz' && voz.pronto && voz.estado === 'idle') voz.abrir({ quieto: true });
      if ((modo === 'tudo' || modo === 'voz') && !sala.micAberto()) sala.abrirMic();
    }
  }, [quer, minha, proximo, cedo]);
  return voz;
}

/** Conversa reservada: só quem está julgando esta batalha vê e escreve aqui. */
function MesaDosJurados({ sala }) {
  const [texto, setTexto] = useState('');
  const mandar = (e) => {
    e.preventDefault();
    if (sala.mandarRecado(texto)) setTexto('');
  };
  const ultimos = sala.mesa.slice(-4);
  return html`<div class="mesa">
    <span class="rotulo">Mesa dos jurados · os MCs não veem</span>
    ${ultimos.map((m) => html`<p key=${m.pid + m.seq}><b>${m.pid === sala.pid ? 'Você' : sala.jogador(m.pid).nome}:</b> ${m.texto}</p>`)}
    <form class="fila" onSubmit=${mandar}>
      <input id="recado-juri" class="entrada" maxlength="140" autocomplete="off" enterkeyhint="send" placeholder="Fala com os outros jurados" value=${texto} onInput=${(e) => setTexto(e.target.value)} />
      <button type="submit" class="btn pequeno" aria-label="Mandar recado"><${Icone} n="enviar" /></button>
    </form>
  </div>`;
}

/** Pra quem assiste: mostra se o áudio do MC da vez está chegando. */
function SeloDeVoz({ sala, pid }) {
  const j = sala.jogadores.find((x) => x.pid === pid);
  const est = sala.voz.estado();
  const liga = j && j.peer ? est.pares[j.peer] : null;
  const semVoz = !!(j && j.pres && !j.pres.mv); // MC no celular (ou sem microfone aberto): a rima chega pela legenda
  const texto = semVoz ? 'Este MC está sem voz ao vivo: acompanhe o verso pela legenda' : est.travado ? 'Toque na tela pra liberar o áudio do MC' : liga === 'conectado' ? 'Ao vivo: você está ouvindo o MC' : liga === 'falhou' ? 'Sem áudio com este MC (a rede barrou). Acompanhe pela legenda.' : 'Ligando o áudio…';
  return html`<p class=${'selo-voz' + (liga === 'conectado' && !semVoz ? ' ok' : '')}><i></i>${texto}</p>`;
}

function Veredito({ sala, bat }) {
  const lista = bat.jz || [];
  const aberto = sala.contraRobo ? bat.et === 'resultado' || bat.et === 'fim' : sala.local || sala.souJurado() || bat.et === 'resultado' || bat.et === 'fim';
  if (!aberto || (!lista.length && !bat.pe)) return null;
  const n1 = (v) => (v / 10).toFixed(1).replace('.', ',');
  if (sala.contraRobo) {
    // no palco do Robô a nota grande já está na tela: aqui vai só o porquê, em duas linhas por MC
    const dec = (v) => String(v).replace('.', ',');
    return html`<div class="veredito compacto">
      ${lista.map((j, i) => html`<div class=${'voto-ia ' + j[0].toLowerCase()} key=${i}>
        <b>${j[1] === sala.roboPid ? 'Robô MC' : 'Você'} · ${n1(j[2])}</b>
        <span>${j[5] < 0 ? `flow ${dec(j[3])} · rima ${dec(j[4])}` : `flow ${dec(j[3])} · rima ${dec(j[4])} · punchline ${dec(j[5])} · fatality ${dec(j[6])}`}${j[10] >= 0 ? ` · resposta ${dec(j[10])}${j[11] > 0 ? ` (+${n1(j[11])})` : ''}` : ''}${j[8] >= 0 ? ` · encaixe ${j[8]}%` : ''}${j[7] ? ` · ${j[7]}` : ''}</span>
      </div>`)}
    </div>`;
  }
  return html`<div class="veredito">
    ${lista.map((j, i) => html`<div class=${'voto-ia ' + j[0].toLowerCase()} key=${i}>
      <b>${j[5] < 0 ? 'Jurado automático' : 'Jurado IA'} · ${sala.jogador(j[1]).nome}: ${n1(j[2])}</b>
      <span>${j[5] < 0 ? `flow ${j[3]} · rima ${j[4]}` : `flow ${j[3]} · rima ${j[4]} · punchline ${j[5]} · fatality ${j[6]}`}${j[10] >= 0 ? ` · resposta ${j[10]}${j[11] > 0 ? ` (+${n1(j[11])} na nota)` : ''}` : ''}</span>
      ${(j[8] >= 0 || j[9] >= 0) && html`<span>${j[8] >= 0 ? `encaixe no beat ${j[8]}%` : 'encaixe não medido'}${j[9] >= 0 ? ` · ${j[9]} ${j[9] === 1 ? 'pausa longa' : 'pausas longas'}` : ''} (medido pelo microfone)</span>`}
      ${j[7] && html`<em>"${j[7]}"</em>`}
    </div>`)}
    ${bat.pe > 0 && html`<div class="voto-ia"><b>Jurado IA analisando o verso…</b></div>`}
  </div>`;
}

/** Botões do palco contra o Robô: é treino, então nada de voto, de mesa de jurados nem de perder ponto. */
function AcoesRobo({ sala, bat, voz, aoClipe }) {
  const et = bat.et;
  const sair = html`<button type="button" class="btn fantasma pequeno" onClick=${() => irPara('treino')}>Sair da batalha</button>`;
  if (et === 'fim') {
    return html`<div class="acoes"><div class="barra-host">
      <button type="button" class="btn grande" onClick=${() => { destravarAudio(); sala.revanche(); }}><${Icone} n="tocar" /> Revanche</button>
      <button type="button" class="btn rosa" onClick=${aoClipe}>Ver o clipe</button>
      <button type="button" class="btn fantasma" onClick=${() => irPara('treino')}>Voltar pro treino</button>
    </div></div>`;
  }
  if (et === 'vez' && sala.minhaVez()) return html`<div class="acoes"><${VozDaVez} sala=${sala} voz=${voz} /><div class="barra-host">${sair}</div></div>`;
  if (et === 'vez') {
    return html`<div class="acoes"><p class="dica-acao">O Robô tá rimando. Escuta e já pensa na resposta.</p>
      <div class="barra-host"><button type="button" class="btn fantasma pequeno" onClick=${() => sala.pularRobo()}><${Icone} n="pular" /> Pular a vez dele</button>${sair}</div></div>`;
  }
  if ((et === 'intro' || et === 'pausa') && sala.souOProximo()) {
    const falta = Math.max(1, Math.ceil(sala.restante() / 1000));
    return html`<div class="acoes"><${VozDaVez} sala=${sala} voz=${voz} espera=${`Você rima em ${falta} s`} /><div class="barra-host">${sair}</div></div>`;
  }
  const fechando = sala.fechandoMinha(1500) && voz && (voz.noAr || voz.fechando);
  const dica = fechando ? 'Fechando o seu verso…' : et === 'voto' ? 'O jurado tá fechando a nota…' : et === 'pausa' ? 'Agora é o Robô. Segura.' : et === 'intro' ? 'O Robô começa esse round.' : '';
  return html`<div class="acoes"><p class="dica-acao">${dica}</p>${et !== 'resultado' && html`<div class="barra-host">${sair}</div>`}</div>`;
}

function Acoes({ sala, bat, vez, voz, aoClipe }) {
  if (sala.contraRobo) return html`<${AcoesRobo} sala=${sala} bat=${bat} voz=${voz} aoClipe=${aoClipe} />`;
  const et = bat.et;
  const minha = sala.minhaVez();
  const host = sala.souHost;
  const mesa = !sala.local && sala.souJurado() && et !== 'fim' ? html`<${MesaDosJurados} sala=${sala} />` : null;
  const barraHost =
    host && et !== 'fim'
      ? html`<div class="barra-host">
          <button type="button" class="btn fantasma pequeno" onClick=${() => sala.pular()}><${Icone} n="pular" /> ${et === 'vez' ? 'Encerrar a vez' : 'Pular'}</button>
          <button type="button" class="btn fantasma pequeno" onClick=${() => sala.encerrarBatalha()}>Parar a batalha</button>
        </div>`
      : null;
  if (et === 'vez') {
    const reacoes = html`<div class="fila" style="justify-content:center">
      <div class="reacoes">${['🔥', '👏', '💀', '😂'].map((em) => html`<button type="button" key=${em} aria-label=${'Reagir ' + em} onClick=${() => sala.reagir(em)}>${em}</button>`)}</div>
    </div>`;
    if (sala.local) return html`<div class="acoes"><${VozDaVez} sala=${sala} voz=${voz} />${barraHost}</div>`;
    if (minha) return html`<div class="acoes"><${VozDaVez} sala=${sala} voz=${voz} />${host && html`<div class="barra-host"><button type="button" class="btn fantasma pequeno" onClick=${() => sala.encerrarBatalha()}>Parar a batalha</button></div>`}</div>`;
    if (sala.souOProximo()) return html`<div class="acoes"><${VozDaVez} sala=${sala} voz=${voz} espera="Você devolve em seguida" />${barraHost}</div>`;
    return html`<div class="acoes">${mesa}${reacoes}${barraHost}</div>`;
  }
  if (et === 'voto') {
    if (sala.souJurado()) {
      const meu = sala.meuVoto();
      const cfg = sala.estado.cfg;
      const reserva = cfg.ia && cfg.dec !== 'juri'; // a IA decide: o voto da mesa só vale se ela falhar
      return html`<div class="acoes">
        <div class="voto-cartas">
          <button type="button" class=${'btn ciano' + (meu === 'A' ? ' escolhido' : '')} onClick=${() => sala.votar('A')}><small>${meu === 'A' ? 'SEU VOTO' : reserva ? 'SE A IA FALHAR' : 'VOTAR EM'}</small>${nomeTime(sala, bat, 'A')}</button>
          <button type="button" class=${'btn rosa' + (meu === 'B' ? ' escolhido' : '')} onClick=${() => sala.votar('B')}><small>${meu === 'B' ? 'SEU VOTO' : reserva ? 'SE A IA FALHAR' : 'VOTAR EM'}</small>${nomeTime(sala, bat, 'B')}</button>
        </div>
        ${mesa}
        ${barraHost}
      </div>`;
    }
    return html`<div class="acoes"><p class="dica-acao">${sala.fechandoMinha(1500) && voz && (voz.noAr || voz.fechando) ? 'Fechando o seu verso…' : 'Os jurados estão votando…'}</p>${barraHost}</div>`;
  }
  if (et === 'fim') {
    return html`<div class="acoes">
      <div class="barra-host"><button type="button" class="btn rosa" onClick=${aoClipe}>Ver o clipe da batalha</button></div>
      ${host
        ? html`<div class="barra-host"><button type="button" class="btn grande" onClick=${() => sala.encerrarBatalha()}>${bat.mid != null ? 'Voltar pra chave do camp' : 'Voltar pro lobby'}</button></div>`
        : html`<p class="dica-acao">Esperando ${sala.jogador(sala.hostPid).nome} puxar a próxima.</p>`}
    </div>`;
  }
  // quem vai rimar agora já abre o microfone: quando a vez começar, ele está ouvindo
  if ((et === 'intro' || et === 'pausa') && sala.souOProximo()) {
    const falta = Math.max(1, Math.ceil(sala.restante() / 1000));
    const quem = sala.local ? sala.jogador(sala.proximoMC()).nome + ' rima' : 'você rima';
    return html`<div class="acoes"><${VozDaVez} sala=${sala} voz=${voz} espera=${`${quem} em ${falta} s`} />${barraHost}</div>`;
  }
  // acabou de rimar: o fim do verso ainda está chegando
  const fechando = et === 'pausa' && sala.fechandoMinha(1500) && voz && (voz.noAr || voz.fechando);
  const dica = fechando ? 'Fechando o seu verso…' : et === 'intro' ? 'Se prepara…' : et === 'pausa' ? 'Troca de MC.' : '';
  return html`<div class="acoes">${et === 'pausa' ? mesa : null}<p class="dica-acao">${dica}</p>${barraHost}</div>`;
}

let idFx = 0;

function Arena({ sala }) {
  const e = sala.estado;
  const bat = e.bat;
  const cfg = e.cfg;
  const vez = sala.vez();
  const resto = sala.restante();
  const [carimbos, setCarimbos] = useState([]);
  const [voadores, setVoadores] = useState([]);
  const [agito, setAgito] = useState(false);
  const [tremor, setTremor] = useState(0);
  const [tiros, setTiros] = useState(0);
  const [clipe, setClipe] = useState(null); // clipe da batalha aberto por cima do palco
  const [destaque, setDestaque] = useState(null); // verso muito bom: aparece grande no meio da tela
  const destaqueT = useRef(null);
  const agitoT = useRef(null);
  useTique(200, bat.et !== 'fim');
  const voz = useMicDaBatalha(sala);
  // Suspense do resultado: "Nota do jurado" + batuque, e só depois aparecem a nota e quem levou.
  const chaveRes = bat.et === 'resultado' ? `${bat.id}.${bat.rd}` : '';
  const revelado = useRef(sala._resultadoVisto || '');
  const [, redesenhar] = useState(0);
  const suspense = !!chaveRes && revelado.current !== chaveRes;

  useEffect(() => {
    const carimbar = (texto, classe) => {
      const c = { id: ++idFx, texto, classe, x: 38 + Math.random() * 24, y: 14 + Math.random() * 26, giro: -10 + Math.random() * 20 };
      setCarimbos((l) => [...l.slice(-3), c]);
      setTimeout(() => setCarimbos((l) => l.filter((x) => x !== c)), 1300);
    };
    const voar = (emoji) => {
      // sobe pelas laterais, pra não tampar o verso no meio
      const v = { id: ++idFx, emoji, x: Math.random() < 0.5 ? 2 + Math.random() * 16 : 80 + Math.random() * 14, giro: -25 + Math.random() * 50 };
      setVoadores((l) => [...l.slice(-14), v]);
      setTimeout(() => setVoadores((l) => l.filter((x) => x !== v)), 1500);
    };
    const agitar = (ms) => {
      setAgito(true);
      clearTimeout(agitoT.current);
      agitoT.current = setTimeout(() => setAgito(false), ms);
    };
    const parar = sala.aoEvento((ev) => {
      if (ev.tipo === 'reacao') voar(ev.emoji);
      else if (ev.tipo === 'verso' && ev.rima) {
        agitar(2800);
        // rima perfeita ou combo: o verso sobe pro meio da tela
        if (ev.rima.nivel === 2 || ev.combo >= 3) {
          setDestaque({ id: ++idFx, html: marcarRima(ev.texto, ev.rima), nome: sala.jogador(ev.pid).nome, combo: ev.combo >= 3 ? ev.combo : 0 });
          clearTimeout(destaqueT.current);
          destaqueT.current = setTimeout(() => setDestaque(null), 3400);
        }
        if (ev.combo >= 3 && ev.rima.nivel >= 1) {
          carimbar(`Combo x${ev.combo}!`, 'combo');
          setTremor((x) => x + 1);
        } else if (ev.rima.nivel !== 2) carimbar('Rimou!', ''); // rima perfeita já vai no destaque do meio da tela
      } else if (ev.tipo === 'etapa' && !ev.entrando) {
        if (ev.et === 'fim') setTiros((x) => x + 1); // (no resultado o agito espera o batuque acabar)
      }
    });
    return () => {
      parar();
      clearTimeout(agitoT.current);
    };
  }, [sala]);

  useEffect(() => {
    if (!chaveRes || revelado.current === chaveRes) return undefined;
    const t = setTimeout(() => {
      revelado.current = chaveRes;
      sala._resultadoVisto = chaveRes; // sair e voltar pra tela não repete o suspense
      setAgito(true);
      clearTimeout(agitoT.current);
      agitoT.current = setTimeout(() => setAgito(false), 2500);
      setTiros((x) => x + 1);
      redesenhar((x) => x + 1);
    }, SUSPENSE_MS);
    return () => clearTimeout(t);
  }, [chaveRes]);

  // bip da contagem (3, 2, 1) antes de cada vez
  const seg = Math.ceil(resto / 1000);
  const ultimoBip = useRef('');
  useEffect(() => {
    if ((bat.et === 'intro' || bat.et === 'pausa') && seg <= 3 && seg >= 1) {
      const k = `${bat.et}${bat.rd}${bat.i}${seg}`;
      if (ultimoBip.current !== k) {
        ultimoBip.current = k;
        som('bip', { volume: 0.7 });
      }
    }
  }, [seg, bat.et]);

  // O lugar da batalha é sorteado (ninguém escolhe): sai do código da sala, então todo mundo vê o mesmo mapa,
  // e a cada batalha o lugar muda.
  const mapa = sala.mapa();
  const sementeDoMapa = sala.codigo || sala._semente || '';
  // enquanto o batuque rola, o placar ainda não entrega quem levou
  const hUlt = bat.hist[bat.hist.length - 1];
  const ws = suspense && hUlt ? [bat.ws[0] - (hUlt[0] === 'A' ? 1 : 0), bat.ws[1] - (hUlt[0] === 'B' ? 1 : 0)] : bat.ws;
  const etVisto = suspense ? 'voto' : bat.et;
  const notaAberta = sala.contraRobo ? (bat.et === 'resultado' && !suspense) || bat.et === 'fim' : sala.local || sala.souJurado() || (bat.et === 'resultado' && !suspense) || bat.et === 'fim';
  const precisa = roundsParaVencer(cfg);
  const pinos = (n) => Array.from({ length: precisa }, (_, i) => html`<i key=${i} class=${i < n ? 'ganho' : ''}></i>`);
  const totalRi = bat.ri[0] + bat.ri[1];
  const rotuloRelogio = { intro: `Round ${bat.rd} · ${mapa.nome}`, vez: `Round ${bat.rd} · ${mapa.nome}`, pausa: 'Troca', voto: 'Votação', resultado: 'Resultado', fim: 'Fim' }[bat.et];
  const mostraTempo = bat.et !== 'fim' && bat.et !== 'resultado';
  return html`<div class="arena" key=${bat.id}>
    <${Cenario} mapa=${mapa.id} semente=${sementeDoMapa + bat.id} agito=${agito} />
    <div class="placar">
      <div class="lado a"><b>${nomeTime(sala, bat, 'A')}</b><div class="pinos">${pinos(ws[0])}</div></div>
      <div class=${'relogio' + (bat.et === 'vez' && seg <= 5 ? ' acabando' : '')}>
        <small>${rotuloRelogio}</small>
        <strong>${mostraTempo ? mmss(resto) : ws[0] + ' x ' + ws[1]}</strong>
      </div>
      <div class="lado b"><b>${nomeTime(sala, bat, 'B')}</b><div class="pinos">${pinos(ws[1])}</div></div>
    </div>
    <div class=${'ringue' + (tremor ? ' tremer' : '')} key=${'r' + tremor}>
      <${Canto} sala=${sala} bat=${bat} time="A" vez=${vez} etapa=${etVisto} />
      <div class="meio">
        <span class="vs">VS</span>
        <div class="termometro">
          <div class="barra"><i class="a" style=${`width:${totalRi ? (bat.ri[0] / totalRi) * 100 : 0}%`}></i><i class="b" style=${`width:${totalRi ? (bat.ri[1] / totalRi) * 100 : 0}%`}></i></div>
          <div class="conta"><b class="a">${bat.ri[0]}</b><small>rimas</small><b class="b">${bat.ri[1]}</b></div>
          ${cfg.ia && notaAberta && html`<div class="conta"><b class="a">${((bat.ia || [0, 0])[0] / 10).toFixed(1)}</b><small>IA</small><b class="b">${((bat.ia || [0, 0])[1] / 10).toFixed(1)}</b></div>`}
        </div>
      </div>
      <${Canto} sala=${sala} bat=${bat} time="B" vez=${vez} etapa=${etVisto} />
    </div>
    <${Letreiro} sala=${sala} bat=${bat} cfg=${cfg} vez=${vez} resto=${resto} suspense=${suspense} local=${mapa.onde} />
    <${Plateia} agito=${agito} />
    <${Acoes} sala=${sala} bat=${bat} vez=${vez} voz=${voz} aoClipe=${() => { destravarAudio(); setClipe(sala.registro()); }} />
    ${clipe && html`<${ClipeTela} reg=${clipe} aoFechar=${() => setClipe(null)} />`}
    <div class="carimbos" aria-hidden="true">
      ${carimbos.map((c) => html`<span key=${c.id} class=${'carimbo ' + c.classe} style=${`left:${c.x}%;top:${c.y}%;--giro:${c.giro}deg`}>${c.texto}</span>`)}
      ${voadores.map((v) => html`<span key=${v.id} class="voador" style=${`left:${v.x}%;--giro:${v.giro}deg`}>${v.emoji}</span>`)}
    </div>
    ${destaque && html`<div class="verso-destaque" key=${destaque.id} aria-hidden="true">
      <small>${destaque.nome}${destaque.combo ? ` · combo x${destaque.combo}` : ' · rima perfeita'}</small>
      <p dangerouslySetInnerHTML=${{ __html: destaque.html }}></p>
    </div>`}
    <${Confete} tiros=${tiros} />
  </div>`;
}

// ------------------------------------------------------- sons e pontuação

/** Liga a trilha: beat, gongo e a plateia, que reage sozinha quando o jogo acha uma rima. */
export function ligarSons(sala) {
  return sala.aoEvento((ev) => {
    const e = sala.estado;
    const beat = e && e.cfg ? e.cfg.beat : 'boombap';
    prepararBeat(beat); // já vai baixando o instrumental da sala
    if (ev.tipo === 'etapa') {
      const rolando = ev.et === 'intro' || ev.et === 'vez' || ev.et === 'pausa';
      if (rolando && beatNoAr(beat) !== beat) soltarBeat(beat);
      if (ev.entrando) return;
      if (ev.et === 'intro') {
        som('scratch', { volume: 0.8 });
        // cara ou coroa do primeiro round: um "tim" quando a moeda cai
        if (ev.bat && ev.bat.rd === 1) setTimeout(() => som('bip', { volume: 0.6, tom: 1.6 }), 2000);
      }
      else if (ev.et === 'vez') {
        // bate-volta: só a primeira ida do round tem gongo; nas trocas, um risco baixinho (nada que tampe a resposta)
        if (sala.bateVolta() && ev.bat && ev.bat.i > 0) som('scratch', { volume: 0.25 });
        else som('gongo', { volume: 0.7 });
      }
      else if (ev.et === 'voto') {
        cortarBeat({ fade: 900 });
        som('scratch', { volume: 0.7 });
      } else if (ev.et === 'resultado') {
        // "nota do jurado": batuque de suspense e, na pancada final, a galera vem abaixo
        cortarBeat({ fade: 200 });
        som('rufar', { volume: 0.95 });
        setTimeout(() => torcida(3), SUSPENSE_MS);
      } else if (ev.et === 'fim') {
        if (sala.contraRobo && ev.bat && ev.bat.venc === 'B') som('vaia', { volume: 0.8 }); // perdeu pro Robô
        else {
          som('vitoria');
          som('aplauso', { volume: 0.8 });
        }
      } else if (!rolando) cortarBeat({ fade: 300 });
    } else if (ev.tipo === 'verso' && ev.rima) {
      // no bate-volta a plateia não grita no meio: o outro precisa ouvir pra devolver
      if (!sala.bateVolta()) torcida(ev.combo >= 3 ? 3 : ev.rima.nivel === 2 ? 2 : 1);
    }
  });
}

/** Quando a batalha acaba, soma no seu perfil (XP, vitórias, rimas). */
export function ligarPerfil(sala) {
  if (sala.local) return () => {};
  let minhasRimas = 0;
  let meuCombo = 0;
  return sala.aoEvento((ev) => {
    if (ev.tipo === 'verso' && ev.pid === sala.pid) {
      minhasRimas = Math.max(minhasRimas, ev.pontos || 0);
      meuCombo = Math.max(meuCombo, ev.combo || 0);
    }
    if (ev.tipo !== 'etapa' || ev.et !== 'fim' || ev.entrando || !ev.bat || !ev.bat.venc) return;
    const bat = ev.bat;
    const meuTime = bat.A.includes(sala.pid) ? 'A' : bat.B.includes(sala.pid) ? 'B' : null;
    const chave = `${sala.codigo}:${bat.id}:${bat.A.join('')}${bat.B.join('')}`;
    const titulo = `${nomeTime(sala, bat, 'A')} x ${nomeTime(sala, bat, 'B')}`;
    let xp = 0;
    if (meuTime) xp = perfil.registrarBatalha({ chave, como: 'mc', venceu: bat.venc === meuTime, pontosRima: minhasRimas, combo: meuCombo, titulo });
    else if (sala.souJurado()) xp = perfil.registrarBatalha({ chave, como: 'jurado', titulo });
    if (xp) avisar(`+${xp} XP no seu perfil`);
    minhasRimas = 0;
    meuCombo = 0;
  });
}

export function SalaTela({ sala, aoSair }) {
  useSala(sala);
  const e = sala.estado;
  if (sala.lotada) {
    return html`<div class="pagina"><section class="placa"><h2>Sala cheia</h2><p class="muted">Essa sala já tem ${LIMITE_DA_SALA} pessoas, que é o máximo. Pede pra abrirem outra ou espera alguém sair.</p><button type="button" class="btn" onClick=${aoSair}>Voltar pro início</button></section></div>`;
  }
  if (sala.encerrada) {
    return html`<div class="pagina"><section class="placa"><h2>A conexão com a sala caiu</h2><p class="muted">Seu acesso a esta página mudou ou a sala ao vivo foi desligada.</p><button type="button" class="btn" onClick=${aoSair}>Voltar pro início</button></section></div>`;
  }
  if (!e) {
    return html`<div class="pagina">
      <${SalaTopo} sala=${sala} aoSair=${aoSair} />
      <section class="placa"><h2>Procurando a sala…</h2><p class="muted">Se ninguém estiver nela, você abre e vira quem manda no beat.</p></section>
    </div>`;
  }
  if (e.fase === 'batalha' && e.bat) return html`<div style="height:100%" onClickCapture=${() => sala.voz && sala.voz.destravar && sala.voz.destravar()}><${Arena} sala=${sala} /></div>`;
  if (e.fase === 'camp' && e.camp) return html`<${Camp} sala=${sala} aoSair=${aoSair} />`;
  return html`<${Lobby} sala=${sala} aoSair=${aoSair} />`;
}

export { DUR };

/** O palco da batalha contra o Robô MC (a sala é criada pelo app, que também liga os sons nela). */
export function RoboTela({ sala }) {
  useSala(sala);
  // no fim, a batalha conta como treino no perfil
  useEffect(() => {
    let rimas = 0;
    let combo = 0;
    let inicio = Date.now();
    return sala.aoEvento((ev) => {
      if (ev.tipo === 'verso' && ev.pid === sala.euPid) {
        rimas = Math.max(rimas, ev.pontos || 0);
        combo = Math.max(combo, ev.combo || 0);
      }
      if (ev.tipo !== 'etapa') return;
      if (ev.et === 'intro' && ev.bat && ev.bat.rd === 1) {
        rimas = 0;
        combo = 0;
        inicio = Date.now();
      }
      if (ev.et === 'fim' && ev.bat && ev.bat.venc) {
        const xp = perfil.registrarTreino({ pontos: rimas + (ev.bat.venc === 'A' ? 5 : 0), combo, segundos: Math.round((Date.now() - inicio) / 1000) });
        if (xp) avisar(`+${xp} XP no seu perfil`);
      }
    });
  }, [sala]);
  const e = sala.estado;
  if (!e || e.fase !== 'batalha' || !e.bat) return html`<div class="pagina"><p class="dica-acao">Subindo no palco…</p></div>`;
  return html`<div style="height:100%"><${Arena} sala=${sala} /></div>`;
}
