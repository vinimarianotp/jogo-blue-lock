// ui/pontos.js — seu nível, XP e histórico (fica neste navegador).
import { html, Av, usePerfil } from './base.js?v=a847cb72';
import { nivelDe } from '../perfil.js?v=a847cb72';

const quando = (t) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function PontosTela() {
  const p = usePerfil();
  const n = nivelDe(p.xp);
  const marcadores = [
    [p.batalhas, 'Batalhas'],
    [p.vitorias, 'Vitórias'],
    [p.rimas, 'Pontos de rima'],
    [p.combo, 'Maior combo'],
    [p.julgadas, 'Batalhas julgadas'],
    [p.treinos, 'Treinos'],
    [p.camps, 'Camps vencidos'],
    [p.batalhas ? Math.round((p.vitorias / p.batalhas) * 100) + '%' : '—', 'Aproveitamento'],
  ];
  return html`<div class="pagina">
    <div><span class="rotulo">Pontos</span><h1 class="titulo">Sua caminhada</h1></div>
    <section class="placa">
      <div class="nivel">
        <${Av} cfg=${p.avatar} mood="vitoria" />
        <div style="display:flex;flex-direction:column;gap:8px;min-width:0">
          <span class="rotulo">Nível ${n.n}</span>
          <h2>${n.titulo}</h2>
          <div class="xp" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(n.progresso * 100)}><i style=${`width:${Math.max(3, n.progresso * 100)}%`}></i></div>
          <span class="muted" style="font-size:14px"><b style="color:var(--amarelo)">${p.xp} XP</b> · faltam ${n.falta} pro próximo nível</span>
        </div>
      </div>
    </section>
    <div class="marcadores">${marcadores.map(([v, t]) => html`<div class="marcador" key=${t}><strong>${v}</strong><small>${t}</small></div>`)}</div>
    <section class="placa">
      <h2>Como pontua</h2>
      <div class="regras">
        <div><b>Na batalha</b><span>40 XP por batalhar, +80 se vencer e 5 XP por ponto de rima que o jogo detectar nos seus versos.</span></div>
        <div><b>Como jurado</b><span>25 XP por batalha julgada.</span></div>
        <div><b>No treino</b><span>2 XP por ponto de rima e mais um pouco por minuto no beat.</span></div>
      </div>
    </section>
    <section class="placa">
      <h2>Últimas</h2>
      ${p.historico.length === 0
        ? html`<p class="muted">Nada ainda. Entra numa sala ou faz um treino pra começar a subir de nível.</p>`
        : html`<table class="tabela"><tbody>
            ${p.historico.map((h, i) => html`<tr key=${i}><td class="muted">${quando(h.t)}</td><td>${h.titulo}${h.como === 'jurado' ? ' · jurado' : h.como === 'mc' ? (h.venceu ? ' · vitória' : ' · derrota') : ''}</td><td class="num"><b style="color:var(--amarelo)">+${h.xp}</b></td></tr>`)}
          </tbody></table>`}
      <p class="muted" style="font-size:13px">Seus pontos ficam guardados neste navegador. O placar de cada sala vale enquanto a sala estiver aberta.</p>
    </section>
  </div>`;
}
