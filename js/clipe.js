// clipe.js — o clipe da batalha: uma "edit" vertical (9:16), cortada no beat, com os versos entrando palavra
// por palavra, os bonecos, o mapa e a nota do jurado no fim. Sem plateia e sem grito: só o beat e a rima.
//
// O clipe não é um vídeo guardado: é a batalha anotada (quem rimou o quê, notas, quem levou), e o desenho é
// refeito na hora, quadro a quadro, num <canvas>. Por isso cabe num link e dá pra salvar dentro do jogo.
//
//   registroCurto <-> texto do link:  codificar(reg) / decodificar(texto)
//   montarRoteiro(reg)               -> { cenas, total (ms), batida (ms) }
//   prepararDesenho(reg)             -> Promise<recursos>   (imagens do mapa e dos bonecos, letras carregadas)
//   desenhar(ctx, roteiro, recursos, t)
import { avatarSVG } from './avatar.js?v=a847cb72';
import { mapaSVG, MAPAS } from './mapas.js?v=a847cb72';
import { analisarVersos } from './rima.js?v=a847cb72';
import { chaveDaFala } from './robo.js?v=a847cb72';
import { DURACAO_DAS_FALAS } from './robo-falas.js?v=a847cb72';

/** Linha do Robô com voz gravada: quanto dura a fala (ms), ou 0. No clipe ela toca junto com o verso. */
const duracaoDaFala = (texto) => DURACAO_DAS_FALAS[chaveDaFala(texto)] || 0;

export const LARGURA = 720;
export const ALTURA = 1280;

const AMARELO = '#ffd21f';
const ROSA = '#ff3d7f';
const CIANO = '#25d0f5';
const PAPEL = '#f6f1e7';
const TINTA = '#15131a';
const COR = { A: CIANO, B: ROSA };

// ------------------------------------------------------------------ link

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const deB64 = (texto) => {
  const s = atob(texto.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
};
async function passar(bytes, Classe) {
  const fluxo = new Blob([bytes]).stream().pipeThrough(new Classe('deflate-raw'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

/** O clipe inteiro num texto curto, pra ir no fim do link. */
export async function codificar(reg) {
  const bytes = new TextEncoder().encode(JSON.stringify(reg));
  try {
    if (typeof CompressionStream === 'function') return 'z' + b64(await passar(bytes, CompressionStream));
  } catch {
    /* navegador sem compressão: vai sem */
  }
  return 'j' + b64(bytes);
}

export async function decodificar(texto) {
  try {
    const t = String(texto || '');
    const bytes = t[0] === 'z' ? await passar(deB64(t.slice(1)), DecompressionStream) : deB64(t.slice(1));
    return validar(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

/** Confere e apara um registro que veio de fora (link de outra pessoa): só passa o que o desenho usa. */
export function validar(r) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.i) || !Array.isArray(r.A) || !Array.isArray(r.B)) return null;
  const lado = (x) => (x === 'B' ? 'B' : 'A');
  return {
    v: 1,
    q: Number(r.q) || 0,
    m: MAPAS.some((m) => m.id === r.m) ? r.m : MAPAS[0].id,
    b: txt(r.b, 16),
    p: Math.max(0, Math.min(220, Number(r.p) || 0)),
    bv: r.bv ? 1 : 0,
    A: [txt(r.A[0], 20) || 'MC A', txt(r.A[1], 20)],
    B: [txt(r.B[0], 20) || 'MC B', txt(r.B[1], 20)],
    i: r.i.slice(0, 40).filter(Array.isArray).map((x) => [Math.max(1, Math.min(9, Number(x[0]) || 1)), lado(x[1]), txt(x[2], 20), txt(x[3], 20), (Array.isArray(x[4]) ? x[4] : []).slice(0, 24).map((v) => txt(v, 100)).filter(Boolean)]),
    r: (Array.isArray(r.r) ? r.r : []).slice(0, 5).filter(Array.isArray).map((x) => [lado(x[0]), Math.max(0, Math.min(999, Number(x[1]) || 0)), Math.max(0, Math.min(999, Number(x[2]) || 0)), txt(x[3], 260)]),
    w: lado(r.w),
    s: [Number((r.s || [])[0]) || 0, Number((r.s || [])[1]) || 0],
  };
}

// ------------------------------------------------------------------ roteiro

/** Corta a batalha em cenas com tempo certo no beat. */
export function montarRoteiro(reg) {
  const bpm = reg.p >= 60 && reg.p <= 200 ? reg.p : 90;
  const batida = 60000 / bpm;
  const naBatida = (ms, min = 1) => Math.max(min, Math.round(ms / batida)) * batida;
  const cenas = [];
  let t = 0;
  const por = (c) => {
    c.t = t;
    cenas.push(c);
    t += c.d;
  };
  por({ tipo: 'abre', d: naBatida(2400, 4) });
  // batalha comprida: menos versos por ida, pra edit não passar de ~1 minuto
  const total = reg.i.reduce((n, x) => n + x[4].length, 0);
  const porIda = total > 36 ? 3 : total > 24 ? 4 : 6;
  const varios = reg.r.length > 1;
  let rd = 0;
  for (const [r, lado, nome, , versos] of reg.i) {
    if (r !== rd) {
      if (rd && reg.r[rd - 1]) por({ tipo: 'nota', rd, d: naBatida(2800, 4) });
      rd = r;
      if (varios) por({ tipo: 'round', rd, d: naBatida(900, 2) });
    }
    if (!versos.length) {
      por({ tipo: 'mudo', lado, nome, d: naBatida(1300, 2) });
      continue;
    }
    // escolhe o trecho da ida com mais rima (os versos ficam na ordem em que foram ditos)
    const a = analisarVersos(versos);
    const marca = new Map(a.rimas.map((x) => [x.linha, x]));
    const pares = new Set(a.rimas.map((x) => x.com)); // o verso que ABRE a rima: a palavra dele também acende
    let ini = 0;
    if (versos.length > porIda) {
      let melhor = -1;
      for (let i = 0; i + porIda <= versos.length; i++) {
        let p = 0;
        for (let k = i; k < i + porIda; k++) p += marca.has(k) ? marca.get(k).nivel : 0;
        if (p > melhor) {
          melhor = p;
          ini = i;
        }
      }
    }
    por({ tipo: 'entra', lado, nome, d: naBatida(650, 1) });
    let seguidas = 0;
    versos.slice(ini, ini + porIda).forEach((texto, j) => {
      const m = marca.get(ini + j);
      seguidas = m ? seguidas + 1 : 0;
      const palavras = texto.split(' ').filter(Boolean);
      // verso do Robô: a cena dura pelo menos o tempo da voz dele
      const voz = duracaoDaFala(texto);
      const d = Math.min(naBatida(650 + 200 * palavras.length, 2), batida * 6);
      por({ tipo: 'verso', lado, nome, palavras, rima: m ? m.nivel : 0, combo: seguidas >= 2 ? seguidas + 1 : 0, par: pares.has(ini + j), fala: voz ? texto : '', d: voz ? Math.max(d, naBatida(voz + 150, 2)) : d });
    });
  }
  if (rd && reg.r[rd - 1]) por({ tipo: 'nota', rd, d: naBatida(3000, 4) });
  por({ tipo: 'fim', d: naBatida(4600, 6) });
  return { cenas, total: t, batida };
}

// ------------------------------------------------------------------ recursos

function imagemDeSVG(svg, w, h) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    const comTamanho = svg.replace('<svg ', `<svg width="${w}" height="${h}" `);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(comTamanho);
  });
}

/** Imagens e letras que o desenho usa. Chame uma vez antes de tocar. */
export async function prepararDesenho(reg) {
  try {
    await Promise.all([document.fonts.load('400 80px Anton'), document.fonts.load('700 32px Barlow'), document.fonts.load('400 40px "Permanent Marker"')]);
  } catch {
    /* sem a letra do jogo: sai com a do aparelho */
  }
  const boneco = (codigo, lado, mood) => imagemDeSVG(avatarSVG(codigo || undefined, { mood, mic: mood === 'rimando', flip: lado === 'B', sticker: true }), 416, 520);
  // cada MC que aparece: [parado, rimando, vitória, derrota]
  const bonecos = new Map();
  const quem = [['A', reg.A[1]], ['B', reg.B[1]], ...reg.i.map((x) => [x[1], x[3]])];
  for (const [lado, codigo] of quem) {
    const k = lado + codigo;
    if (!bonecos.has(k)) bonecos.set(k, Promise.all(['idle', 'rimando', 'vitoria', 'derrota'].map((m) => boneco(codigo, lado, m))));
  }
  const prontos = new Map();
  for (const [k, p] of bonecos) prontos.set(k, await p);
  const mapa = await imagemDeSVG(mapaSVG(reg.m), 2400, 1000);
  return { mapa, bonecos: prontos, nomeDoMapa: (MAPAS.find((m) => m.id === reg.m) || MAPAS[0]).onde };
}

// ------------------------------------------------------------------ desenho

const suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, 3));
const entre = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));

function letra(ctx, peso, tam, familia) {
  ctx.font = `${peso} ${tam}px ${familia}`;
}

/** Quebra palavras em linhas que cabem em `max`. -> [[{ p, w }]] */
function linhasDe(ctx, palavras, max) {
  const espaco = ctx.measureText(' ').width;
  const linhas = [[]];
  let larg = 0;
  for (const p of palavras) {
    const w = ctx.measureText(p).width;
    if (linhas[linhas.length - 1].length && larg + espaco + w > max) {
      linhas.push([]);
      larg = 0;
    }
    larg += (linhas[linhas.length - 1].length ? espaco : 0) + w;
    linhas[linhas.length - 1].push({ p, w });
  }
  return { linhas, espaco };
}

function contornado(ctx, texto, x, y, cor, grosso = 10) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = grosso;
  ctx.strokeStyle = TINTA;
  ctx.strokeText(texto, x, y);
  ctx.fillStyle = cor;
  ctx.fillText(texto, x, y);
}

function fundo(ctx, R, t, batida, zoom) {
  ctx.fillStyle = '#0c0a10';
  ctx.fillRect(0, 0, LARGURA, ALTURA);
  if (R.mapa) {
    // o mapa ocupa a metade de cima e anda devagar de um lado pro outro
    const h = 700 * zoom;
    const w = h * 2.4;
    const anda = (Math.sin(t / 9000) * 0.5 + 0.5) * (w - LARGURA);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(R.mapa, -anda, 700 - h, w, h);
    ctx.imageSmoothingEnabled = true;
  }
  const g = ctx.createLinearGradient(0, 0, 0, ALTURA);
  g.addColorStop(0, 'rgba(12,10,16,0.55)');
  g.addColorStop(0.22, 'rgba(12,10,16,0.05)');
  g.addColorStop(0.48, 'rgba(12,10,16,0.25)');
  g.addColorStop(0.58, 'rgba(12,10,16,0.96)');
  g.addColorStop(1, '#0c0a10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, LARGURA, ALTURA);
  // pulso do beat nas bordas
  const pulso = Math.exp(-((t % batida) / batida) * 5);
  ctx.fillStyle = `rgba(255,210,31,${0.05 * pulso})`;
  ctx.fillRect(0, 0, LARGURA, ALTURA);
  return pulso;
}

function boneco(ctx, img, cx, pe, alt, alfa = 1) {
  if (!img) return;
  const w = alt * 0.8;
  ctx.globalAlpha = alfa;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, cx - w / 2, pe - alt, w, alt);
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 1;
}

function etiqueta(ctx, texto, cx, y, cor) {
  letra(ctx, 400, 34, 'Anton, Impact, sans-serif');
  const w = ctx.measureText(texto.toUpperCase()).width + 36;
  ctx.fillStyle = TINTA;
  ctx.fillRect(cx - w / 2 - 4, y - 4, w + 8, 56);
  ctx.fillStyle = cor;
  ctx.fillRect(cx - w / 2, y, w, 48);
  ctx.fillStyle = TINTA;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto.toUpperCase(), cx, y + 26);
}

function topo(ctx, reg, roteiro, t) {
  // barra de progresso fininha, igual vídeo curto
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(24, 26, LARGURA - 48, 6);
  ctx.fillStyle = PAPEL;
  ctx.fillRect(24, 26, (LARGURA - 48) * Math.min(1, t / roteiro.total), 6);
  letra(ctx, 400, 30, 'Anton, Impact, sans-serif');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  contornado(ctx, 'BATALHA DE RIMA', 26, 48, AMARELO, 8);
}

function versoNaTela(ctx, c, tl, sacode) {
  const cor = COR[c.lado];
  // tamanho da letra: o maior que couber em até 3 linhas
  let tam = 84;
  let dis;
  for (; tam >= 46; tam -= 8) {
    letra(ctx, 400, tam, 'Anton, Impact, sans-serif');
    dis = linhasDe(ctx, c.palavras.map((p) => p.toUpperCase()), LARGURA - 90);
    if (dis.linhas.length <= 3) break;
  }
  const alturaLinha = tam * 1.16;
  const y0 = 965 - ((dis.linhas.length - 1) * alturaLinha) / 2 + sacode[1];
  // faixa inclinada atrás do verso, na cor do lado
  ctx.save();
  ctx.translate(LARGURA / 2 + sacode[0], y0 + ((dis.linhas.length - 1) * alturaLinha) / 2);
  ctx.rotate(-0.035);
  ctx.fillStyle = cor;
  ctx.globalAlpha = 0.16 + 0.1 * suave(entre(tl, 0, 180));
  ctx.fillRect(-LARGURA, -(dis.linhas.length * alturaLinha) / 2 - 22, LARGURA * 2, dis.linhas.length * alturaLinha + 44);
  ctx.restore();
  ctx.globalAlpha = 1;
  const n = c.palavras.length;
  const cada = (c.d * 0.6) / n; // as palavras entram ao longo de 60% da cena
  let i = 0;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  dis.linhas.forEach((linha, li) => {
    const larg = linha.reduce((s, x) => s + x.w, 0) + dis.espaco * (linha.length - 1);
    let x = (LARGURA - larg) / 2 + sacode[0];
    const y = y0 + li * alturaLinha;
    for (const item of linha) {
      const nasce = i * cada;
      if (tl >= nasce) {
        const k = suave(entre(tl, nasce, nasce + 110));
        const ultima = i === n - 1;
        const rimou = ultima && (c.rima > 0 || c.par); // só as palavras que rimam ficam em amarelo
        ctx.save();
        ctx.translate(x + item.w / 2, y);
        ctx.scale(1.28 - 0.28 * k, 1.28 - 0.28 * k);
        if (rimou) {
          ctx.shadowColor = AMARELO;
          ctx.shadowBlur = 26;
        }
        ctx.textAlign = 'center';
        contornado(ctx, item.p, 0, 0, rimou ? AMARELO : PAPEL, Math.max(8, tam / 7));
        ctx.restore();
      }
      x += item.w + dis.espaco;
      i += 1;
    }
  });
  return (n - 1) * cada; // quando a última palavra (a da rima) entra
}

/** Desenha o quadro do instante t (ms). */
export function desenhar(ctx, reg, roteiro, R, t) {
  const { cenas, batida } = roteiro;
  let c = cenas[cenas.length - 1];
  for (const x of cenas) {
    if (t < x.t + x.d) {
      c = x;
      break;
    }
  }
  const tl = Math.max(0, t - c.t);
  const img = (lado, codigo, mood) => (R.bonecos.get(lado + codigo) || [])[['idle', 'rimando', 'vitoria', 'derrota'].indexOf(mood)] || null;
  const pulso0 = Math.exp(-((t % batida) / batida) * 5);
  ctx.save();
  ctx.clearRect(0, 0, LARGURA, ALTURA);

  if (c.tipo === 'abre') {
    fundo(ctx, R, t, batida, 1.12 - 0.12 * suave(entre(tl, 0, c.d)));
    const k = suave(entre(tl, 0, 420));
    boneco(ctx, img('A', reg.A[1], 'idle'), 170 - 260 * (1 - k), 760, 430 * (1 + 0.03 * pulso0));
    boneco(ctx, img('B', reg.B[1], 'idle'), LARGURA - 170 + 260 * (1 - k), 760, 430 * (1 + 0.03 * pulso0));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tam = (nome) => Math.min(120, Math.floor((LARGURA - 80) / Math.max(4, nome.length) * 1.9));
    const a = reg.A[0].toUpperCase();
    const b = reg.B[0].toUpperCase();
    if (tl > 150) {
      letra(ctx, 400, tam(a), 'Anton, Impact, sans-serif');
      contornado(ctx, a, LARGURA / 2, 860, CIANO, 14);
    }
    if (tl > 420) {
      letra(ctx, 400, 86, 'Anton, Impact, sans-serif');
      ctx.save();
      ctx.translate(LARGURA / 2, 965);
      ctx.rotate(-0.08);
      const s = 1.6 - 0.6 * suave(entre(tl, 420, 600));
      ctx.scale(s, s);
      contornado(ctx, 'VS', 0, 0, AMARELO, 14);
      ctx.restore();
    }
    if (tl > 700) {
      letra(ctx, 400, tam(b), 'Anton, Impact, sans-serif');
      contornado(ctx, b, LARGURA / 2, 1070, ROSA, 14);
    }
    letra(ctx, 400, 36, '"Permanent Marker", cursive');
    ctx.fillStyle = PAPEL;
    ctx.fillText((reg.bv ? 'bate-volta · ' : '') + R.nomeDoMapa, LARGURA / 2, 1170);
  } else if (c.tipo === 'round') {
    fundo(ctx, R, t, batida, 1.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    letra(ctx, 400, 170, 'Anton, Impact, sans-serif');
    ctx.save();
    ctx.translate(LARGURA / 2, 900);
    const s = 1.5 - 0.5 * suave(entre(tl, 0, 200));
    ctx.scale(s, s);
    contornado(ctx, 'ROUND ' + c.rd, 0, 0, AMARELO, 18);
    ctx.restore();
  } else if (c.tipo === 'entra' || c.tipo === 'verso' || c.tipo === 'mudo') {
    const ida = reg.i.find((x) => x[2] === c.nome && x[1] === c.lado) || [];
    const outro = c.lado === 'A' ? 'B' : 'A';
    const corte = c.tipo === 'verso' ? suave(entre(tl, 0, 160)) : 1;
    fundo(ctx, R, t, batida, 1.07 - 0.07 * corte); // cada verso abre com um corte de zoom
    // a rima acende a tela e sacode
    let sacode = [0, 0];
    let clarao = 0;
    const cx = c.lado === 'A' ? 215 : LARGURA - 215;
    const cxOutro = c.lado === 'A' ? LARGURA - 130 : 130;
    boneco(ctx, img(outro, reg[outro][1], 'idle'), cxOutro, 730, 300, 0.55);
    const entrou = c.tipo === 'entra' ? suave(entre(tl, 0, 260)) : 1;
    boneco(ctx, img(c.lado, ida[3] != null ? ida[3] : reg[c.lado][1], c.tipo === 'mudo' ? 'idle' : 'rimando'), cx + (c.lado === 'A' ? -1 : 1) * 320 * (1 - entrou), 770, 520 * (1 + 0.04 * pulso0));
    etiqueta(ctx, c.nome, cx, 772, COR[c.lado]);
    if (c.tipo === 'verso') {
      // primeiro descobre quando a palavra da rima entra, pra sacudir na hora certa
      const cada = (c.d * 0.6) / c.palavras.length;
      const hora = (c.palavras.length - 1) * cada;
      if (c.rima && tl >= hora) {
        const q = 1 - entre(tl, hora, hora + 260);
        sacode = [Math.sin(tl * 0.09) * 9 * q, Math.cos(tl * 0.11) * 7 * q];
        clarao = (c.rima === 2 ? 0.34 : 0.2) * (1 - entre(tl, hora, hora + 200));
      }
      versoNaTela(ctx, c, tl, sacode);
      if (c.combo && tl >= hora) {
        ctx.save();
        ctx.translate(c.lado === 'A' ? LARGURA - 170 : 170, 820);
        ctx.rotate(c.lado === 'A' ? 0.12 : -0.12);
        const s = 1.5 - 0.5 * suave(entre(tl, hora, hora + 160));
        ctx.scale(s, s);
        letra(ctx, 400, 54, 'Anton, Impact, sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        contornado(ctx, 'COMBO X' + c.combo, 0, 0, ROSA, 12);
        ctx.restore();
      }
    } else if (c.tipo === 'mudo') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      letra(ctx, 400, 44, '"Permanent Marker", cursive');
      ctx.fillStyle = PAPEL;
      ctx.globalAlpha = 0.8;
      ctx.fillText('(travou)', LARGURA / 2, 965);
      ctx.globalAlpha = 1;
    }
    if (clarao > 0) {
      ctx.fillStyle = `rgba(255,255,255,${clarao})`;
      ctx.fillRect(0, 0, LARGURA, ALTURA);
    }
  } else if (c.tipo === 'nota') {
    fundo(ctx, R, t, batida, 1.04);
    const r = reg.r[c.rd - 1] || ['A', 0, 0, ''];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    letra(ctx, 400, 78, 'Anton, Impact, sans-serif');
    const treme = tl < 900 ? [Math.sin(tl * 0.5) * 3, Math.cos(tl * 0.45) * 3] : [0, 0];
    contornado(ctx, 'NOTA DO JURADO', LARGURA / 2 + treme[0], 250 + treme[1], AMARELO, 14);
    if (reg.r.length > 1) {
      letra(ctx, 400, 38, '"Permanent Marker", cursive');
      ctx.fillStyle = PAPEL;
      ctx.fillText('round ' + c.rd, LARGURA / 2, 330);
    }
    const sobe = suave(entre(tl, 900, 1500));
    const temNota = r[1] > 0 || r[2] > 0;
    [['A', 190, r[1]], ['B', LARGURA - 190, r[2]]].forEach(([lado, x, nota]) => {
      const levou = r[0] === lado && tl > 1500;
      boneco(ctx, img(lado, reg[lado][1], tl > 1500 ? (r[0] === lado ? 'vitoria' : 'derrota') : 'idle'), x, 760, 380, tl > 1500 && r[0] !== lado ? 0.55 : 1);
      etiqueta(ctx, reg[lado][0], x, 770, COR[lado]);
      if (tl > 900 && temNota) {
        letra(ctx, 400, levou ? 168 : 132, 'Anton, Impact, sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (levou) {
          ctx.shadowColor = AMARELO;
          ctx.shadowBlur = 40;
        }
        contornado(ctx, ((nota / 10) * sobe).toFixed(1).replace('.', ','), x, 960, COR[lado], 16);
        ctx.shadowBlur = 0;
      }
    });
    if (tl > 1500) {
      letra(ctx, 400, 60, 'Anton, Impact, sans-serif');
      ctx.textAlign = 'center';
      contornado(ctx, (reg.r.length > 1 ? 'ROUND PRA ' : 'DEU ') + reg[r[0]][0].toUpperCase(), LARGURA / 2, 1120, COR[r[0]], 12);
      if (tl < 1700) {
        ctx.fillStyle = `rgba(255,255,255,${0.3 * (1 - entre(tl, 1500, 1700))})`;
        ctx.fillRect(0, 0, LARGURA, ALTURA);
      }
    }
  } else {
    // fim: quem ganhou e por quê
    fundo(ctx, R, t, batida, 1.1 - 0.06 * suave(entre(tl, 0, c.d)));
    const w = reg.w;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    letra(ctx, 400, 44, '"Permanent Marker", cursive');
    ctx.fillStyle = PAPEL;
    ctx.fillText(reg.r.length > 1 ? `ganhou por ${Math.max(reg.s[0], reg.s[1])} a ${Math.min(reg.s[0], reg.s[1])}` : 'quem levou', LARGURA / 2, 190);
    boneco(ctx, img(w, reg[w][1], 'vitoria'), LARGURA / 2, 760, 540 * (1 + 0.04 * pulso0));
    const nome = reg[w][0].toUpperCase();
    letra(ctx, 400, Math.min(150, Math.floor(((LARGURA - 80) / Math.max(4, nome.length)) * 1.9)), 'Anton, Impact, sans-serif');
    ctx.save();
    ctx.translate(LARGURA / 2, 880);
    const s = 1.4 - 0.4 * suave(entre(tl, 0, 240));
    ctx.scale(s, s);
    ctx.shadowColor = COR[w];
    ctx.shadowBlur = 36;
    contornado(ctx, nome, 0, 0, COR[w], 16);
    ctx.restore();
    // o motivo do jurado, em letra de ler
    const motivo = (reg.r[reg.r.length - 1] || [])[3] || '';
    if (motivo && tl > 500) {
      letra(ctx, 600, 31, 'Barlow, system-ui, sans-serif');
      const dis = linhasDe(ctx, motivo.split(' '), LARGURA - 110);
      ctx.fillStyle = PAPEL;
      ctx.globalAlpha = suave(entre(tl, 500, 800));
      dis.linhas.slice(0, 5).forEach((linha, i) => ctx.fillText(linha.map((x) => x.p).join(' '), LARGURA / 2, 990 + i * 40));
      ctx.globalAlpha = 1;
    }
    if (tl < 220) {
      ctx.fillStyle = `rgba(255,255,255,${0.35 * (1 - entre(tl, 0, 220))})`;
      ctx.fillRect(0, 0, LARGURA, ALTURA);
    }
  }
  topo(ctx, reg, roteiro, t);
  ctx.restore();
}
