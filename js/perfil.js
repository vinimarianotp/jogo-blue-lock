// perfil.js — quem é você neste navegador: nome, skin, papel preferido e pontos.
import { guarda, guardaDaAba, idAleatorio } from './plataforma.js?v=6d47569a';
import { randomAvatar, encodeAvatar } from './avatar.js?v=6d47569a';

const TITULOS = ['Novato da roda', 'MC de praça', 'Rimador', 'Linha de frente', 'Dono da punchline', 'Monstro do improviso', 'Lenda da batalha'];

export function nivelDe(xp) {
  const x = Math.max(0, xp || 0);
  const n = Math.floor(Math.sqrt(x / 120));
  const base = n * n * 120;
  const prox = (n + 1) * (n + 1) * 120;
  return { n: n + 1, titulo: TITULOS[Math.min(n, TITULOS.length - 1)], progresso: (x - base) / (prox - base), falta: prox - x };
}

export const PAPEIS = [
  { id: 'mc', nome: 'Batalhador', desc: 'Pega o mic e rima.' },
  { id: 'jurado', nome: 'Jurado', desc: 'Vota em quem levou cada round.' },
  { id: 'ambos', nome: 'Os dois', desc: 'Rima nas suas batalhas e julga as dos outros.' },
  { id: 'plateia', nome: 'Plateia', desc: 'Assiste e reage aos versos.' },
];
export const nomeDoPapel = (id) => (PAPEIS.find((p) => p.id === id) || PAPEIS[0]).nome;

const PADRAO = { nome: '', avatar: '', papel: 'mc', xp: 0, batalhas: 0, vitorias: 0, rimas: 0, combo: 0, julgadas: 0, camps: 0, treinos: 0, historico: [], contadas: [], vol: { geral: 0.9, beat: 1, efeitos: 0.8 }, volV: 2, micCel: 'legenda' };

const guardado = guarda.ler('perfil', {});
let dados = { ...PADRAO, ...guardado };
dados.vol = { ...PADRAO.vol, ...(dados.vol || {}) };
// O beat saía baixo de fábrica (55%) e a plateia cobria ele: quem vem da versão antiga sobe pro novo padrão.
if ((guardado.volV | 0) < 2) {
  dados.vol = { ...dados.vol, beat: Math.max(1, Number(dados.vol.beat) || 0), efeitos: Math.min(0.8, Number(dados.vol.efeitos) || 0.8) };
  dados.volV = 2;
  if (guardado.avatar) guarda.gravar('perfil', dados);
}
if (!Array.isArray(dados.historico)) dados.historico = [];
if (!Array.isArray(dados.contadas)) dados.contadas = [];
if (!dados.avatar) {
  dados.avatar = encodeAvatar(randomAvatar());
  guarda.gravar('perfil', dados);
}
const ouvintes = new Set();

export const perfil = {
  get d() {
    return dados;
  },
  mudar(patch) {
    dados = { ...dados, ...patch };
    guarda.gravar('perfil', dados);
    for (const cb of ouvintes) cb(dados);
  },
  aoMudar(cb) {
    ouvintes.add(cb);
    return () => ouvintes.delete(cb);
  },
  /** Identidade desta aba dentro das salas (duas abas = dois jogadores). */
  pid() {
    let id = guardaDaAba.ler('pid', '');
    if (!id) {
      id = idAleatorio(8);
      guardaDaAba.gravar('pid', id);
    }
    return id;
  },
  /** Soma o resultado de uma batalha uma única vez (chave = sala + batalha). */
  registrarBatalha({ chave, como, venceu, pontosRima = 0, combo = 0, titulo = '', camp = false }) {
    if (dados.contadas.includes(chave)) return 0;
    let xp = 0;
    const patch = { contadas: [...dados.contadas, chave].slice(-40) };
    if (como === 'mc') {
      xp = 40 + (venceu ? 80 : 0) + pontosRima * 5 + (camp ? 200 : 0);
      patch.batalhas = dados.batalhas + 1;
      patch.vitorias = dados.vitorias + (venceu ? 1 : 0);
      patch.rimas = dados.rimas + pontosRima;
      patch.combo = Math.max(dados.combo, combo);
      if (camp) patch.camps = dados.camps + 1;
    } else if (como === 'jurado') {
      xp = 25;
      patch.julgadas = dados.julgadas + 1;
    }
    patch.xp = dados.xp + xp;
    patch.historico = [{ t: Date.now(), titulo, como, venceu: !!venceu, xp }, ...dados.historico].slice(0, 12);
    this.mudar(patch);
    return xp;
  },
  registrarTreino({ pontos = 0, combo = 0, segundos = 0 }) {
    const xp = pontos * 2 + Math.round(segundos / 6);
    this.mudar({ xp: dados.xp + xp, treinos: dados.treinos + 1, rimas: dados.rimas + pontos, combo: Math.max(dados.combo, combo), historico: [{ t: Date.now(), titulo: 'Treino', como: 'treino', venceu: false, xp }, ...dados.historico].slice(0, 12) });
    return xp;
  },
};
