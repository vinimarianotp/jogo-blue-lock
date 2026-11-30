// app.js — casca do jogo: topo, menu lateral, rotas (pelo # do endereço) e início.
import { html, render, useState, useEffect, useRef, Av, Icone, Modal, Avisos, Segmento, usePerfil, avisar, irPara } from './ui/base.js?v=780ee156';
import { perfil, nivelDe, PAPEIS } from './perfil.js?v=780ee156';
import { entrarNaSala, temSalaAoVivo, SalaLocal, novoCodigo, CODIGO_OK } from './sala.js?v=780ee156';
import { SalaTela, RoboTela, ligarSons, ligarPerfil } from './ui/sala.js?v=780ee156';
import { SalaRobo } from './sala-robo.js?v=780ee156';
import { guarda, guardaDaAba, ehCelular, navegadorSemLegenda, copiar } from './plataforma.js?v=780ee156';
import { LINK_DA_PAGINA } from './config.js?v=780ee156';
import { SkinTela } from './ui/skin.js?v=780ee156';
import { PontosTela } from './ui/pontos.js?v=780ee156';
import { DicionarioTela } from './ui/dicionario.js?v=780ee156';
import { TreinoTela } from './ui/treino.js?v=780ee156';
import { MicTela, dataDaVersao } from './ui/mic.js?v=780ee156';
import { ClipesTela, ClipeDoLink } from './ui/clipe.js?v=780ee156';
import { VERSAO } from './versao.js?v=780ee156';
import { destravarAudio, carregarSons, volumes } from './audio.js?v=780ee156';
import { cortarBeat as pararBeat, destravarMusica, acertarVolume, prepararBeat } from './musica.js?v=780ee156';
import { randomAvatar, encodeAvatar } from './avatar.js?v=780ee156';

const lerRota = () => {
  // link de clipe: o que vem depois de "clipe=" é o clipe inteiro (maiúscula e minúscula importam)
  const cru = location.hash.replace(/^#/, '');
  if (cru.startsWith('clipe=')) return { tela: 'clipe', dados: cru.slice(6) };
  const h = cru.toLowerCase();
  if (h.startsWith('sala-')) {
    const codigo = h.slice(5);
    return CODIGO_OK.test(codigo) ? { tela: 'sala', codigo } : { tela: 'inicio' };
  }
  return { tela: ['treino', 'skin', 'pontos', 'rimas', 'local', 'robo', 'mic', 'clipes'].includes(h) ? h : 'inicio' };
};

// ------------------------------------------------------------------ início

function Inicio({ online, sala, aoCriar }) {
  const p = usePerfil();
  const [entrar, setEntrar] = useState(false);
  const [codigo, setCodigo] = useState('');
  const ir = (e) => {
    e.preventDefault();
    const c = codigo.trim().toLowerCase().replace(/^sala-?/, '');
    if (!CODIGO_OK.test(c)) return avisar('O código tem de 4 a 8 letras e números.');
    setEntrar(false);
    irPara('sala-' + c);
  };
  return html`<div class="pagina">
    <section class="cartaz">
      <div class="texto">
        <span class="selo">1 contra 1 · duplas · trios · campeonato</span>
        <h1>Batalha <em>de</em> Rima</h1>
        <p class="chamada">Abre a sala, chama a roda e solta o verso. Rimou bonito, a plateia vai abaixo.</p>
        <div class="linha-botoes">
          ${sala
            ? html`<button type="button" class="btn grande principal-cta" onClick=${() => irPara('sala-' + sala.codigo)}><${Icone} n="mic" /> Voltar pra sala ${sala.codigo.toUpperCase()}</button>`
            : html`<button type="button" class="btn grande principal-cta" onClick=${aoCriar}><${Icone} n="mic" /> Criar sala</button>`}
          <button type="button" class="btn grande papel" onClick=${() => setEntrar(true)}>Entrar com código</button>
        </div>
        <div class="linha-botoes">
          <button type="button" class="btn pequeno papel" onClick=${() => irPara('local')}><${Icone} n="celular" /> Todo mundo no mesmo aparelho</button>
        </div>
        ${online === false && html`<p style="font-size:14px;font-weight:700;max-width:46ch">A sala online só abre pra quem está logado no Claude e foi convidado pra esta página. Sem isso, dá pra jogar no mesmo aparelho, treinar e montar a skin.</p>`}
      </div>
      <div class="mc">
        <span class="balao">${p.nome ? `${p.nome} na área!` : 'Solta o beat!'}</span>
        <${Av} cfg=${p.avatar} mood="rimando" mic=${true} titulo="Sua skin" />
      </div>
    </section>

    <div class="atalhos">
      <button type="button" class="atalho" onClick=${() => irPara('treino')}><span class="bola"><${Icone} n="alvo" /></span><span><b>Treino</b><small>Beat, palavra surpresa e contador de rimas pra aquecer sozinho, na voz.</small></span></button>
      <button type="button" class="atalho" onClick=${() => irPara('skin')}><span class="bola"><${Icone} n="camisa" /></span><span><b>Sua skin</b><small>Boneco em pixel: dreads, tranças, boné, juliet, corrente, tênis. Monta o seu MC.</small></span></button>
      <button type="button" class="atalho" onClick=${() => irPara('pontos')}><span class="bola"><${Icone} n="trofeu" /></span><span><b>Pontos</b><small>${nivelDe(p.xp).titulo} · ${p.xp} XP · ${p.vitorias} ${p.vitorias === 1 ? 'vitória' : 'vitórias'}</small></span></button>
    </div>

    <section class="placa">
      <h2>Como rola</h2>
      <div class="regras">
        <div><b>Escolhe o papel</b><span>Batalhador rima, jurado vota, "os dois" rima nas suas e julga as dos outros. Plateia assiste e reage.</span></div>
        <div><b>É na voz</b><span>Chegou sua vez, toca no microfone e rima falando. O jogo transcreve o verso pra sala toda; não tem campo de digitar.</span></div>
        <div><b>Escolhe o estilo</b><span>Bate-volta de 25 segundos, 45 segundos no formato clássico, ou trio. Dá pra ajustar tempo, rounds e beat.</span></div>
        <div><b>Rimou, a plateia vibra</b><span>Ninguém aperta nada: o jogo lê o fim de cada verso e solta o barulho sozinho. Rima perfeita vale 2, toante vale 1, três seguidas viram combo.</span></div>
        <div><b>Jurado IA decide</b><span>Ele compara as duas vezes (flow, rima, punchline, fatality) e crava quem levou o round, com o motivo na tela.</span></div>
        <div><b>Jurados da sala</b><span>Recebem a ficha da IA e conversam numa mesa reservada. Se preferir, a sala pode deixar a decisão com eles e a IA só desempata.</span></div>
        <div><b>Passar a vez</b><span>Travou? Dá pra passar: o resto do seu tempo vai pro adversário e você perde 2 de rima no round e 1 ponto no pódio.</span></div>
        <div><b>Sobe no pódio</b><span>Cada vitória soma pontos na sala e te leva pro pódio. No seu perfil, o XP sobe seu nível.</span></div>
        <div><b>Campeonato</b><span>Quem abriu a sala monta a chave com até 8 equipes. A premiação, se tiver, vocês combinam por fora.</span></div>
      </div>
    </section>

    ${entrar && html`<${Modal} titulo="Entrar numa sala" aoFechar=${() => setEntrar(false)}>
      <form onSubmit=${ir} style="display:flex;flex-direction:column;gap:14px">
        <label class="campo"><span>Código que te mandaram</span><input id="codigo-sala" class="entrada" style="font-size:24px;letter-spacing:.14em;text-transform:uppercase" maxlength="8" autocomplete="off" autocapitalize="characters" placeholder="ABC23" value=${codigo} onInput=${(e) => setCodigo(e.target.value)} /></label>
        <button type="submit" class="btn grande">Entrar</button>
      </form>
    <//>`}
  </div>`;
}

// ------------------------------------------------- porta de entrada da sala

function Entrada({ codigo, criando, online, aoEntrar, aoVoltar }) {
  const p = usePerfil();
  const [nome, setNome] = useState(p.nome);
  const [papel, setPapel] = useState(p.papel);
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState('');
  const entrar = async (e) => {
    e.preventDefault();
    const n = nome.trim().slice(0, 16);
    if (!n) return setErro('Coloca seu nome de MC pra galera te reconhecer.');
    destravarAudio();
    destravarMusica();
    carregarSons();
    perfil.mudar({ nome: n, papel });
    setIndo(true);
    setErro('');
    try {
      await aoEntrar();
    } catch (err) {
      setIndo(false);
      setErro(err && err.code === 'sem_sala' ? 'A sala online não abriu neste acesso. Ela só funciona pra quem está logado no Claude e foi convidado pra esta página.' : 'Não deu pra entrar agora. Tenta de novo.');
    }
  };
  return html`<div class="pagina" style="max-width:640px">
    <div><span class="rotulo">${criando ? 'Abrindo a sala' : 'Você foi chamado pra sala'}</span><h1 class="titulo">Sala ${codigo.toUpperCase()}</h1></div>
    <form class="placa" onSubmit=${entrar}>
      <div style="display:flex;gap:14px;align-items:center">
        <${Av} cfg=${p.avatar} classe="entrada-av" />
        <label class="campo" style="flex:1"><span>Nome de MC</span><input id="entrada-nome" class="entrada" maxlength="16" placeholder="Como te chamam na roda?" value=${nome} onInput=${(e) => setNome(e.target.value)} /></label>
      </div>
      <div class="campo">
        <span>Você entra como</span>
        <div class="papeis">
          ${PAPEIS.map((x) => html`<button type="button" class="papel-op" key=${x.id} aria-pressed=${String(papel === x.id)} onClick=${() => setPapel(x.id)}><b>${x.nome}</b><small>${x.desc}</small></button>`)}
        </div>
        <small class="muted">Dá pra trocar depois, dentro da sala.</small>
      </div>
      ${erro && html`<div class="aviso-linha">${erro}</div>`}
      ${online === false && !erro && html`<div class="aviso-linha">Parece que a sala online não está liberada neste acesso. Pode tentar mesmo assim.</div>`}
      <div class="linha-botoes">
        <button type="submit" class="btn grande" style="flex:1 1 200px" disabled=${indo}><${Icone} n="mic" /> ${indo ? 'Entrando…' : criando ? 'Abrir a sala' : 'Entrar na sala'}</button>
        <button type="button" class="btn fantasma" onClick=${aoVoltar}>Voltar</button>
      </div>
      <button type="button" class="btn fantasma pequeno" style="align-self:flex-start" onClick=${() => irPara('skin')}><${Icone} n="camisa" /> Mudar a skin antes</button>
    </form>
  </div>`;
}

// ------------------------------------------------------------------- casca

/** No site, o Jurado IA e o Robô MC usam a chave do Gemini de quem está jogando (fica só neste navegador). */
function ChaveDaIA() {
  const [tem, setTem] = useState(() => !!(window.claude.temChaveIA && window.claude.temChaveIA()));
  const [chave, setChave] = useState('');
  const salvar = (e) => {
    e.preventDefault();
    window.claude.guardarChaveIA(chave.trim());
    setTem(!!chave.trim());
    setChave('');
    avisar(chave.trim() ? 'Chave salva neste navegador. Jurado IA e Robô MC liberados.' : 'Chave apagada.');
  };
  return html`<form class="campo" style="padding:4px 12px" onSubmit=${salvar}>
    <span>Jurado IA e Robô MC ${tem ? '· chave salva' : '· falta a chave do Gemini'}</span>
    <div class="linha-botoes" style="flex-wrap:nowrap;gap:6px">
      <input id="chave-gemini" class="entrada" style="padding:8px 10px;font-size:14px" type="password" autocomplete="off" placeholder=${tem ? 'Colar outra chave' : 'Colar a chave do Gemini'} value=${chave} onInput=${(e) => setChave(e.target.value)} />
      <button type="submit" class="btn pequeno">${chave.trim() || !tem ? 'Salvar' : 'Apagar'}</button>
    </div>
    <small class="muted" style="font-size:12px">Grátis em aistudio.google.com/apikey. Fica guardada só neste navegador; quem abre a sala é quem precisa ter.</small>
  </form>`;
}

function Gaveta({ rota, sala, aoFechar }) {
  const p = usePerfil();
  const ir = (r) => {
    aoFechar();
    irPara(r);
  };
  const item = (r, icone, texto, extra = '') => html`<button type="button" class=${'item-menu ' + extra + (rota.tela === (r || 'inicio') ? ' ativo' : '')} onClick=${() => ir(r)}><${Icone} n=${icone} /> ${texto}</button>`;
  const vol = (campo) => (e) => {
    const v = { ...p.vol, [campo]: Number(e.target.value) };
    perfil.mudar({ vol: v });
    volumes(v);
    acertarVolume();
  };
  return html`<button type="button" class="veu" aria-label="Fechar menu" onClick=${aoFechar}></button>
    <nav class="gaveta" aria-label="Menu">
      <div class="cab"><span class="marca">Batalha de Rima</span><button type="button" class="icone-btn" aria-label="Fechar menu" onClick=${aoFechar}><${Icone} n="fechar" /></button></div>
      ${item('', 'casa', 'Início')}
      ${sala && html`<button type="button" class=${'item-menu' + (rota.tela === 'sala' ? ' ativo' : '')} onClick=${() => ir('sala-' + sala.codigo)}><${Icone} n="mic" /> Sala ${sala.codigo.toUpperCase()}</button>`}
      ${item('local', 'celular', 'Mesmo aparelho')}
      ${item('treino', 'alvo', 'Treino')}
      ${item('skin', 'camisa', 'Sua skin')}
      ${item('pontos', 'trofeu', 'Pontos')}
      ${item('clipes', 'tocar', 'Clipes')}
      <hr />
      <div class="volumes">
        <label for="vol-beat">Beat ${Math.round(p.vol.beat * 100)}%</label><input id="vol-beat" type="range" min="0" max="2" step="0.05" value=${p.vol.beat} onInput=${vol('beat')} />
        <label for="vol-efeitos">Plateia</label><input id="vol-efeitos" type="range" min="0" max="1" step="0.05" value=${p.vol.efeitos} onInput=${vol('efeitos')} />
      </div>
      ${window.claude && window.claude.web && ehCelular() && html`<div class="campo" style="padding:4px 12px 0">
        <span>Microfone no celular</span>
        <${Segmento} rotulo="Microfone no celular" valor=${p.micCel === 'voz' ? 'voz' : 'legenda'} aoEscolher=${(v) => perfil.mudar({ micCel: v })} opcoes=${[{ v: 'legenda', t: 'Contar rimas' }, { v: 'voz', t: 'Voz ao vivo' }]} />
        <small class="muted" style="font-size:12px">${p.micCel === 'voz' ? 'A sala ouve a sua voz, mas o jogo não escreve os versos nem dá nota.' : 'O jogo escreve seus versos, conta as rimas e dá nota. A sala acompanha pela legenda (no celular não dá pros dois juntos).'}</small>
      </div>`}
      ${window.claude && window.claude.web && html`<${ChaveDaIA} />`}
      <div class="rodape">
        ${item('mic', 'mic', 'Teste do microfone', 'discreto')}
        ${item('rimas', 'livro', 'Dicionário de rimas', 'discreto')}
        <span style="padding:0 12px" class="versao-do-jogo">Versão ${dataDaVersao()}</span>
        <span style="padding:0 12px">Palavras: frequências do wordfreq (CC BY-SA 4.0) e dicionário VERO pt-BR (LGPL/MPL). Letras: Anton, Barlow e Permanent Marker (OFL).</span>
      </div>
    </nav>`;
}

/** No site: pergunta ao servidor (sem cache) qual é a versão no ar. Devolve { v, quando } se for outra. */
async function versaoNova() {
  if (!(window.claude && window.claude.web) || VERSAO.v === 'dev') return null;
  try {
    const r = await fetch(new URL('../versao.json', import.meta.url).href.split('?')[0] + '?t=' + Date.now(), { cache: 'no-store' });
    const j = await r.json();
    return j && typeof j.v === 'string' && j.v !== VERSAO.v ? j : null;
  } catch {
    return null;
  }
}

/** Abre a versão nova de verdade: endereço novo, que o navegador ainda não guardou. */
function irPraVersao(v) {
  guardaDaAba.gravar('atualizou', v);
  location.replace(location.pathname + '?v=' + encodeURIComponent(v) + location.hash);
}

function App() {
  const [nova, setNova] = useState(null); // saiu versão nova do jogo
  const semLegenda = navegadorSemLegenda(); // Opera, Brave, Firefox: o navegador não escreve a rima falada
  const [rota, setRota] = useState(lerRota);
  const [menu, setMenu] = useState(false);
  const [online, setOnline] = useState(null);
  const [sala, setSala] = useState(null);
  const [local, setLocal] = useState(null);
  const [robo, setRobo] = useState(null); // palco contra o Robô MC
  const criando = useRef('');
  const p = usePerfil();

  useEffect(() => {
    const mudou = () => {
      setRota(lerRota());
      setMenu(false);
    };
    addEventListener('hashchange', mudou);
    temSalaAoVivo().then(setOnline);
    volumes(perfil.d.vol);
    // som só depois do primeiro toque na página
    const acordar = () => {
      destravarAudio();
      destravarMusica();
      carregarSons();
      prepararBeat('boombap');
    };
    addEventListener('pointerdown', acordar, { once: true });
    addEventListener('keydown', acordar, { once: true });
    // O celular guarda a página e pode abrir uma versão velha: confere ao abrir, ao voltar pra aba e de tempo em tempo.
    const conferir = async () => {
      const j = await versaoNova();
      if (!j) return;
      // Acabou de abrir a página e não está em batalha: troca sozinho (uma vez por versão, pra nunca ficar em laço).
      // Depois disso só avisa, pra não derrubar um treino ou uma batalha no meio.
      const parado = !/^(sala-|local|robo)/.test(location.hash.replace('#', ''));
      if (performance.now() < 15000 && parado && guardaDaAba.ler('atualizou', '') !== j.v) irPraVersao(j.v);
      else setNova(j);
    };
    conferir();
    const tv = setInterval(conferir, 4 * 60 * 1000);
    const voltou = () => !document.hidden && conferir();
    document.addEventListener('visibilitychange', voltou);
    return () => {
      removeEventListener('hashchange', mudou);
      clearInterval(tv);
      document.removeEventListener('visibilitychange', voltou);
    };
  }, []);

  // trilha e pontos seguem a sala que estiver na tela
  const ativa = rota.tela === 'robo' ? robo : rota.tela === 'local' ? local : rota.tela === 'sala' && sala && sala.codigo === rota.codigo ? sala : null;
  useEffect(() => {
    if (!ativa) {
      pararBeat({ fade: 200 });
      return undefined;
    }
    const a = ligarSons(ativa);
    const b = ligarPerfil(ativa);
    // o palco do Robô só começa depois dos sons ligados (senão a chamada do round sai muda)
    if (ativa.contraRobo && ativa.estado.fase !== 'batalha') ativa.iniciarBatalha();
    return () => {
      a();
      b();
      pararBeat({ fade: 200 });
    };
  }, [ativa]);

  // Entrou no palco do Robô: monta a batalha com o que foi escolhido no treino. Saiu: desmonta.
  useEffect(() => {
    if (rota.tela === 'robo' && !robo) {
      const c = guarda.ler('robo', {});
      const d = perfil.d;
      const nova = new SalaRobo({ nome: d.nome || 'Você', avatar: d.avatar, seg: c.seg, md: c.md, nivel: c.nivel, beat: c.beat, bv: !!c.bv });
      if (location.search.includes('teste')) window.__sala = nova; // gancho pros roteiros de teste
      setRobo(nova);
    } else if (rota.tela !== 'robo' && robo) {
      robo.sair();
      setRobo(null);
    }
  }, [rota.tela]);

  useEffect(() => {
    if (rota.tela === 'local' && !local) {
      const nomes = ['MC Um', 'MC Dois'];
      const nova = new SalaLocal({ jogadores: nomes.map((nome) => ({ nome, avatar: encodeAvatar(randomAvatar()) })) });
      if (location.search.includes('teste')) window.__sala = nova; // gancho pros roteiros de teste
      setLocal(nova);
    }
  }, [rota.tela]);

  const criar = () => {
    const c = novoCodigo();
    criando.current = c;
    irPara('sala-' + c);
  };
  const entrar = async (codigo) => {
    if (sala) sala.sair();
    const d = perfil.d;
    const nova = await entrarNaSala({ codigo, pid: perfil.pid(), criar: criando.current === codigo, perfil: { nome: d.nome, avatar: d.avatar, papel: d.papel } });
    if (location.search.includes('teste')) window.__sala = nova; // gancho pros roteiros de teste
    setSala(nova);
  };
  const sairDaSala = () => {
    if (sala) sala.sair();
    setSala(null);
    irPara('');
  };
  const sairDoLocal = () => {
    if (local) local.sair();
    setLocal(null);
    irPara('');
  };
  const mudouPerfil = (patch) => sala && sala.mudarPerfil(patch);

  let tela;
  if (rota.tela === 'sala') {
    tela = sala && sala.codigo === rota.codigo
      ? html`<${SalaTela} sala=${sala} aoSair=${sairDaSala} />`
      : html`<${Entrada} key=${rota.codigo} codigo=${rota.codigo} criando=${criando.current === rota.codigo} online=${online} aoEntrar=${() => entrar(rota.codigo)} aoVoltar=${() => irPara('')} />`;
  } else if (rota.tela === 'local') tela = local ? html`<${SalaTela} sala=${local} aoSair=${sairDoLocal} />` : null;
  else if (rota.tela === 'robo') tela = robo ? html`<${RoboTela} sala=${robo} />` : null;
  else if (rota.tela === 'treino') tela = html`<${TreinoTela} />`;
  else if (rota.tela === 'mic') tela = html`<${MicTela} />`;
  else if (rota.tela === 'clipes') tela = html`<${ClipesTela} />`;
  else if (rota.tela === 'clipe') tela = html`<${ClipeDoLink} key=${rota.dados} dados=${rota.dados} />`;
  else if (rota.tela === 'skin') tela = html`<${SkinTela} aoMudarPerfil=${mudouPerfil} />`;
  else if (rota.tela === 'pontos') tela = html`<${PontosTela} />`;
  else if (rota.tela === 'rimas') tela = html`<${DicionarioTela} />`;
  else tela = html`<${Inicio} online=${online} sala=${sala} aoCriar=${criar} />`;

  return html`<div class="app">
    <header class="topo">
      <button type="button" class="icone-btn" aria-label="Abrir menu" aria-expanded=${String(menu)} onClick=${() => setMenu(true)}><${Icone} n="menu" /></button>
      <button type="button" class="marca" onClick=${() => irPara('')}>Batalha de Rima</button>
      <span class="espaco"></span>
      <button type="button" class="ficha-perfil" onClick=${() => irPara('skin')} aria-label="Sua skin e nome">
        <span class="mini"><${Av} cfg=${p.avatar} rosto=${true} /></span>
        <b>${p.nome || 'Seu MC'}</b>
        <span class="nv">Nv ${nivelDe(p.xp).n}</span>
      </button>
    </header>
    ${semLegenda && html`<div class="faixa-versao aviso-navegador" role="status">
      <span>No ${semLegenda} o jogo não consegue ouvir a sua rima. Abre no <b>Google Chrome</b> (ou no Edge).</span>
      <button type="button" class="btn pequeno" onClick=${async () => avisar((await copiar(LINK_DA_PAGINA)) ? 'Link copiado. Agora cola no Chrome.' : 'O link é ' + LINK_DA_PAGINA, 7000)}>Copiar o link</button>
    </div>`}
    ${nova && html`<div class="faixa-versao" role="status">Saiu versão nova do jogo. <button type="button" class="btn pequeno" onClick=${() => irPraVersao(nova.v)}>Atualizar</button></div>`}
    <main class="principal" id="principal">${tela}</main>
    ${menu && html`<${Gaveta} rota=${rota} sala=${sala} aoFechar=${() => setMenu(false)} />`}
    <${Avisos} />
  </div>`;
}

const raiz = document.getElementById('app');
raiz.textContent = '';
render(html`<${App} />`, raiz);
window.__bdrNoAr = true;
