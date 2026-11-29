// Abre o jogo no Chromium e tira fotos das telas (uso: node tools/ver.mjs [telas...])
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
const base = 'http://localhost:4173/';
const stub = `export const limpar=(p)=>String(p||'').toLowerCase().replace(/[^\\p{L}]/gu,'');export const ultimaPalavra=(l)=>limpar(String(l||'').trim().split(/\\s+/).pop());export const silabas=(p)=>p.match(/[^aeiouáéíóúâêôãõ]*[aeiouáéíóúâêôãõ]+/g)||[p];export const chaveRima=(p)=>({perfeita:limpar(p).slice(-3),toante:limpar(p).slice(-2)});export const nivelRima=(a,b)=>{a=limpar(a);b=limpar(b);if(!a||!b||a===b)return 0;return a.slice(-3)===b.slice(-3)?2:a.slice(-2)===b.slice(-2)?1:0};export function analisarVersos(ls){const rimas=[];let pontos=0;ls.forEach((l,i)=>{for(let j=i-1;j>=Math.max(0,i-3);j--){const n=nivelRima(ultimaPalavra(l),ultimaPalavra(ls[j]));if(n){rimas.push({linha:i,com:j,nivel:n,palavra:ultimaPalavra(l),par:ultimaPalavra(ls[j])});pontos+=n;break}}});return{rimas,pontos,combo:rimas.length?rimas.length+1:0}}export async function carregarDicionario(){return{tamanho:5,tem:()=>true,buscar:(p)=>({palavra:p,perfeitas:['emoção','canção','mão'],toantes:['amor']}),aleatoria:()=>'coração',sugestoes:()=>['coração']}}`;
const telas = process.argv.slice(2);
const b = await chromium.launch();
const erros = [];
async function pagina(w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  if (!existsSync(new URL('../site/js/rima.js', import.meta.url))) await p.route('**/js/rima.js', (r) => r.fulfill({ contentType: 'text/javascript', body: stub }));
  p.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  p.on('pageerror', (e) => erros.push('PAGEERROR ' + e.message));
  return p;
}
for (const [nome, w, h] of [['cel', 390, 844], ['pc', 1280, 800]]) {
  const p = await pagina(w, h);
  for (const t of telas.length ? telas : ['', 'skin', 'pontos', 'rimas', 'treino', 'local']) {
    await p.goto(base + (t ? '#' + t : ''));
    await p.waitForTimeout(900);
    await p.screenshot({ path: `tools/fotos/${nome}-${t || 'inicio'}.png`, fullPage: false });
  }
  await p.context().close();
}
await b.close();
console.log(erros.length ? 'ERROS:\n' + [...new Set(erros)].join('\n') : 'sem erros no console');
