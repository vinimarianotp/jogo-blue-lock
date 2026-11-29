// ui/skin.js — ateliê da skin: monta o seu MC peça por peça.
import { html, useState, Av, Icone, usePerfil, avisar } from './base.js?v=f0873e63';
import { AVATAR_SLOTS, decodeAvatar, encodeAvatar, randomAvatar } from '../avatar.js?v=f0873e63';
import { perfil } from '../perfil.js?v=f0873e63';

const POSES = [
  { id: 'idle', nome: 'De boa' },
  { id: 'rimando', nome: 'Rimando' },
  { id: 'vitoria', nome: 'Vitória' },
];

export function SkinTela({ aoMudarPerfil }) {
  const p = usePerfil();
  const cfg = decodeAvatar(p.avatar);
  const [aba, setAba] = useState(AVATAR_SLOTS[1].key);
  const [pose, setPose] = useState('idle');
  const slot = AVATAR_SLOTS.find((s) => s.key === aba) || AVATAR_SLOTS[0];
  const salvar = (novo) => {
    const codigo = encodeAvatar(novo);
    perfil.mudar({ avatar: codigo });
    aoMudarPerfil && aoMudarPerfil({ avatar: codigo });
  };
  const trocar = (id) => salvar({ ...cfg, [slot.key]: id });
  const nome = (e) => {
    const v = e.target.value.slice(0, 16);
    perfil.mudar({ nome: v });
    aoMudarPerfil && aoMudarPerfil({ nome: v || 'MC' });
  };
  return html`<div class="pagina">
    <div>
      <span class="rotulo">Sua skin</span>
      <h1 class="titulo">Monta o seu MC</h1>
    </div>
    <div class="atelie">
      <div class="vitrine">
        <${Av} cfg=${p.avatar} mood=${pose} mic=${pose === 'rimando'} sticker=${true} titulo=${'Skin de ' + (p.nome || 'MC')} />
        <div class="segmento" role="group" aria-label="Pose" style="width:100%">
          ${POSES.map((x) => html`<button type="button" key=${x.id} aria-pressed=${String(pose === x.id)} onClick=${() => setPose(x.id)}>${x.nome}</button>`)}
        </div>
        <label class="campo" style="width:100%"><span>Nome de MC</span><input id="nome-mc" class="entrada" maxlength="16" placeholder="Como te chamam na roda?" value=${p.nome} onInput=${nome} /></label>
        <button type="button" class="btn papel largo" onClick=${() => { salvar(randomAvatar()); avisar('Skin sorteada. Gostou? Ajusta o que quiser.'); }}><${Icone} n="dado" /> Sortear skin</button>
      </div>
      <section class="placa">
        <div class="abas" role="tablist" aria-label="Partes da skin">
          ${AVATAR_SLOTS.map((s) => html`<button type="button" role="tab" key=${s.key} aria-selected=${String(aba === s.key)} onClick=${() => setAba(s.key)}>${s.label}</button>`)}
        </div>
        ${slot.type === 'cor'
          ? html`<div class="cores" role="group" aria-label=${slot.label}>
              ${slot.options.map((o) => html`<button type="button" key=${o.id} class=${'cor' + (o.swatch === 'transparent' ? ' sem' : '')} style=${`background:${o.swatch === 'transparent' ? 'var(--muro-2)' : o.swatch}`} aria-pressed=${String(cfg[slot.key] === o.id)} aria-label=${o.label} title=${o.label} onClick=${() => trocar(o.id)}></button>`)}
            </div>`
          : html`<div class="opcoes" role="group" aria-label=${slot.label}>
              ${slot.options.map((o) => html`<button type="button" class=${'opcao' + (slot.zoom === 'rosto' ? ' de-rosto' : '')} key=${o.id} aria-pressed=${String(cfg[slot.key] === o.id)} onClick=${() => trocar(o.id)}>
                <${Av} cfg=${encodeAvatar({ ...cfg, [slot.key]: o.id, fundo: 'nenhum' })} rosto=${slot.zoom === 'rosto'} />
                ${o.label}
              </button>`)}
            </div>`}
        <p class="muted" style="font-size:13.5px">Salva sozinho neste navegador. É essa skin que sobe no palco quando você entra numa sala.</p>
      </section>
    </div>
  </div>`;
}
