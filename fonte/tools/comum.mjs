// Coisas comuns dos roteiros de teste no navegador.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire('/opt/node-tools/node_modules/');
export const { chromium } = require('playwright');
// ALVO=web testa o site montado (docs/) com a ponte de verdade: broker MQTT local, microfone falso do
// Chromium, reconhecimento de voz e Gemini simulados. Sem ALVO, testa a página com a sala simulada.
export const WEB = process.env.ALVO === 'web';
export const BASE = WEB ? 'http://localhost:4174/' : 'http://localhost:4173/';
export const lancar = () => chromium.launch({ args: WEB ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] : [] });
// Enquanto site/js/rima.js não existe, um dublê simples (rima pelas 3 últimas letras).
const dubleRima = `export const limpar=(p)=>String(p||'').toLowerCase().replace(/[^\\p{L}]/gu,'');export const ultimaPalavra=(l)=>limpar(String(l||'').trim().split(/\\s+/).pop());export const silabas=(p)=>p.match(/[^aeiouáéíóúâêôãõ]*[aeiouáéíóúâêôãõ]+/g)||[p];export const chaveRima=(p)=>({perfeita:limpar(p).slice(-3),toante:limpar(p).slice(-2)});export const nivelRima=(a,b)=>{a=limpar(a);b=limpar(b);if(!a||!b||a===b)return 0;return a.slice(-3)===b.slice(-3)?2:a.slice(-2)===b.slice(-2)?1:0};export function analisarVersos(ls){const rimas=[];let pontos=0;ls.forEach((l,i)=>{for(let j=i-1;j>=Math.max(0,i-3);j--){const n=nivelRima(ultimaPalavra(l),ultimaPalavra(ls[j]));if(n){rimas.push({linha:i,com:j,nivel:n,palavra:ultimaPalavra(l),par:ultimaPalavra(ls[j])});pontos+=n;break}}});return{rimas,pontos,combo:rimas.length?rimas.length+1:0}}export async function carregarDicionario(){return{tamanho:5,tem:()=>true,buscar:(p)=>({palavra:p,perfeitas:['emoção','canção','mão'],toantes:['amor']}),aleatoria:()=>'coração',sugestoes:()=>['coração']}}`;
export const erros = [];
async function prepararWeb(p) {
  await p.addInitScript(() => {
    window.BDR_CONFIG = { brokers: ['ws://localhost:1895/mqtt'] };
    try { localStorage.setItem('bdr:gemini', JSON.stringify('chave-de-teste')); } catch {}
    // reconhecimento de voz de mentira: o teste "fala" chamando window.__ditar('frase')
    const q = new URLSearchParams(location.search);
    const ABRE = Number(q.get('abre') || 10);
    const FECHA = Number(q.get('fecha') || 10);
    // ?briga=1: igual celular de verdade, o reconhecimento de voz dá erro enquanto a página segura o microfone
    // ?semrede=1: navegador em que a legenda nunca funciona (Opera GX, Brave): todo começo dá erro de rede
    const BRIGA = q.get('briga') === '1';
    const SEMREDE = q.get('semrede') === '1';
    window.__capturas = 0; // quantas vezes a página pediu o microfone (getUserMedia)
    window.__micDaPagina = 0; // capturas ainda abertas
    try {
      const md = navigator.mediaDevices;
      const original = md.getUserMedia.bind(md);
      md.getUserMedia = async (c) => {
        const fluxo = await original(c);
        window.__capturas += 1;
        window.__micDaPagina += 1;
        let aberto = true;
        for (const t of fluxo.getTracks()) {
          const parar = t.stop.bind(t);
          t.stop = () => { if (aberto) { aberto = false; window.__micDaPagina -= 1; } parar(); };
        }
        return fluxo;
      };
    } catch { /* sem microfone no navegador de teste */ }
    class FalsoRec {
      constructor() { FalsoRec.atual = this; }
      // ?abre=ms e ?fecha=ms imitam o microfone de verdade: demora pra abrir e o fim da fala chega atrasado
      start() {
        FalsoRec.res = [];
        FalsoRec.prefixo = '';
        FalsoRec.sessaoInteira = q.get('inteira') === '1';
        FalsoRec.tentativas = (FalsoRec.tentativas || 0) + 1;
        if (q.get('mudo') === '1') return; // navegador em que o reconhecimento existe mas nunca responde (Opera GX)
        if (SEMREDE || (BRIGA && window.__micDaPagina > 0)) {
          setTimeout(() => { this.onerror && this.onerror({ error: SEMREDE ? 'network' : 'audio-capture' }); this.onend && this.onend({}); }, 40);
          return;
        }
        setTimeout(() => {
          this.vivo = true;
          this.onstart && this.onstart({});
          this.onaudiostart && this.onaudiostart({});
          // a briga é contínua: se a página pegar o microfone com o reconhecimento já aberto, ele cai
          if (BRIGA) this.vigia = setInterval(() => {
            if (!this.vivo) return clearInterval(this.vigia);
            if (window.__micDaPagina > 0) { clearInterval(this.vigia); this.vivo = false; this.onerror && this.onerror({ error: 'audio-capture' }); this.onend && this.onend({}); }
          }, 60);
        }, ABRE);
      }
      stop() { this.vivo = false; setTimeout(() => this.onend && this.onend({}), FECHA); }
      abort() { this.stop(); }
      addEventListener(tipo, cb) { this['on' + tipo] = cb; }
      removeEventListener() {}
    }
    FalsoRec.res = [];
    window.SpeechRecognition = window.webkitSpeechRecognition = FalsoRec;
    window.__mic = () => (FalsoRec.atual && FalsoRec.atual.vivo ? 'listening' : 'idle');
    window.__tentativasDeVoz = () => FalsoRec.tentativas || 0;
    // fala que ainda está saindo da boca: fica como palpite e só vira verso quando o microfone fecha
    window.__comecarAFalar = (texto) => {
      const r = FalsoRec.atual;
      if (!r || !r.vivo) return false;
      const a = [{ transcript: texto, confidence: 0.9 }];
      a.isFinal = false;
      FalsoRec.res.push(a);
      r.onresult && r.onresult({ resultIndex: FalsoRec.res.length - 1, results: FalsoRec.res });
      return true;
    };
    // Jeitos que o reconhecedor do CELULAR entrega uma fala (o teste usa com navegador se passando por Android):
    //  'cumulativo'  cada palavra nova vira um resultado "final" com a frase inteira até ali, confiança 0; o último vem com confiança de verdade
    //  'tudofinal'   igual, mas todos com confiança alta (nunca dá pra saber qual é o de verdade)
    //  'umso'        um resultado só, que vai crescendo e nunca fecha
    window.__falarNoCelular = async (texto, jeito = 'cumulativo', ms = 60) => {
      const r = FalsoRec.atual;
      if (!r || !r.vivo) return false;
      const palavras = texto.split(' ');
      const base = FalsoRec.res.length;
      for (let i = 1; i <= palavras.length; i++) {
        const t = (FalsoRec.prefixo || '') + palavras.slice(0, i).join(' ');
        const ultimo = i === palavras.length;
        const a = [{ transcript: t, confidence: jeito === 'tudofinal' ? 0.9 : jeito === 'cumulativo' ? (ultimo ? 0.9 : 0) : 0.5 }];
        a.isFinal = jeito !== 'umso';
        if (jeito === 'umso') FalsoRec.res[base] = a;
        else FalsoRec.res.push(a);
        if (!r.vivo) return false;
        r.onresult && r.onresult({ resultIndex: jeito === 'umso' ? base : FalsoRec.res.length - 1, results: FalsoRec.res });
        await new Promise((ok) => setTimeout(ok, ms));
      }
      if (jeito !== 'umso' && FalsoRec.sessaoInteira) FalsoRec.prefixo = (FalsoRec.prefixo || '') + texto + ' '; // a frase seguinte vem grudada na anterior
      return true;
    };
    window.__ditar = (texto) => {
      const r = FalsoRec.atual;
      if (!r || !r.vivo) return false;
      const fazer = (t, fim) => { const a = [{ transcript: t, confidence: 0.9 }]; a.isFinal = fim; return a; };
      const i = FalsoRec.res.length;
      FalsoRec.res.push(fazer(texto.slice(0, 10), false));
      r.onresult && r.onresult({ resultIndex: i, results: FalsoRec.res });
      FalsoRec.res[i] = fazer(texto, true);
      r.onresult && r.onresult({ resultIndex: i, results: FalsoRec.res });
      return true;
    };
  });
  await p.route('https://generativelanguage.googleapis.com/**', (r) => {
    const corpo = r.request().postData() || '';
    const texto = corpo.includes('Robô MC')
      ? 'Cheguei no palco com o flow afiado\nTeu verso é fraco, tá enferrujado\nEu rimo no improviso, bem preparado\nSai da frente que hoje eu tô inspirado\n\nJURADO: 7 - boa cadência, falta punchline.'
      : corpo.includes('vencedor')
        ? '{"vencedor":"A","motivo":"Rimou mais encaixado e fechou com punchline."}'
        : '{"flow":7,"rima":8,"punchline":6,"fatality":5,"comentario":"Chegou pesado, rimou encaixado."}';
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] }, finishReason: 'STOP' }] }) });
  });
  await p.route('https://www.youtube.com/**', (r) => r.abort());
}

export async function preparar(p, rotulo = '') {
  if (WEB) await prepararWeb(p);
  if (!existsSync(new URL('../site/js/rima.js', import.meta.url))) await p.route('**/js/rima.js', (r) => r.fulfill({ contentType: 'text/javascript', body: dubleRima }));
  p.on('console', (m) => m.type() === 'error' && erros.push(rotulo + m.text()));
  p.on('pageerror', (e) => erros.push(rotulo + 'PAGEERROR ' + e.message));
  p.on('crash', () => erros.push(rotulo + 'A PÁGINA CAIU'));
  return p;
}
export const relatorio = () => console.log(erros.length ? 'ERROS:\n' + [...new Set(erros)].join('\n') : 'sem erros no console');

/** "Fala" versos na vez: liga o microfone (se preciso) e dita cada frase. */
export async function falar(p, versos) {
  await p.waitForSelector('.mic-botao, .passar-botao, .no-ar-linha', { timeout: 8000 });
  if (await p.locator('.mic-botao[aria-pressed=false]').count()) await p.locator('.mic-botao').click();
  // o microfone leva um instante pra abrir, e quem abriu antes da vez espera a vez começar
  await p.waitForSelector('.no-ar-linha:not(.abrindo):not(.pronto), .mic-botao.no-ar', { timeout: 15000 });
  for (const v of versos) {
    await p.evaluate((t) => window.__ditar(t), v);
    await p.waitForTimeout(300);
  }
}
