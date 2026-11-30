// Imitação local das capacidades da página (só pro servidor de desenvolvimento).
// A sala usa BroadcastChannel: abas do mesmo navegador viram "pessoas" diferentes.
(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('semsala')) { window.claude = { use: async () => null }; return; }
  const eu = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  const congelar = (o) => Object.freeze(o);

  function criarSala(nome) {
    const canal = new BroadcastChannel('mock-room:' + nome);
    const pares = new Map(); // peer -> { presence, updatedAt, visto }
    let minha = {};
    let foto = congelar([]);
    const ouvintes = new Set();
    const topicos = new Map();
    let pendente = null;
    let vivo = true;
    pares.set(eu, { presence: congelar({}), updatedAt: Date.now(), visto: Infinity });

    const montar = () => congelar([...pares.entries()].map(([peer, p]) => congelar({ peer, by: null, isMe: peer === eu, sameTab: peer === eu, kind: 'viewer', guest: false, presence: p.presence, updatedAt: p.updatedAt })));
    const marcar = (tipo, peer) => {
      if (!pendente) {
        pendente = { joined: new Set(), left: new Map(), updated: new Set() };
        setTimeout(entregar, 16);
      }
      if (tipo === 'left') { pendente.joined.delete(peer); pendente.updated.delete(peer); pendente.left.set(peer, foto.find((x) => x.peer === peer)); }
      else if (tipo === 'joined') pendente.joined.add(peer);
      else if (!pendente.joined.has(peer)) pendente.updated.add(peer);
    };
    const entregar = () => {
      const p = pendente; pendente = null;
      if (!vivo || !p) return;
      foto = montar();
      const pega = (set) => congelar([...set].map((peer) => foto.find((x) => x.peer === peer)).filter(Boolean));
      const mud = congelar({ peers: foto, joined: pega(p.joined), updated: pega(p.updated), left: congelar([...p.left.values()].filter(Boolean)) });
      for (const cb of ouvintes) cb(mud);
    };
    canal.onmessage = (ev) => {
      const m = ev.data;
      if (!vivo || !m || m.peer === eu) return;
      if (m.t === 'oi') canal.postMessage({ t: 'pres', peer: eu, presence: minha });
      if (m.t === 'pres' || m.t === 'oi' || m.t === 'hb') {
        const antes = pares.get(m.peer);
        if (!antes) { pares.set(m.peer, { presence: congelar(m.presence || {}), updatedAt: Date.now(), visto: Date.now() }); marcar('joined', m.peer); }
        else { antes.visto = Date.now(); if (m.t === 'pres') { antes.presence = congelar(m.presence || {}); antes.updatedAt = Date.now(); marcar('updated', m.peer); } }
      }
      if (m.t === 'tchau' && pares.has(m.peer)) { marcar('left', m.peer); pares.delete(m.peer); }
      if (m.t === 'ev') for (const cb of topicos.get(m.topic) || []) cb({ topic: m.topic, data: m.data, peer: m.peer, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false });
    };
    const hb = setInterval(() => {
      canal.postMessage({ t: 'hb', peer: eu });
      for (const [peer, p] of pares) if (peer !== eu && Date.now() - p.visto > 1800) { marcar('left', peer); pares.delete(peer); }
    }, 500);
    canal.postMessage({ t: 'oi', peer: eu, presence: minha });
    addEventListener('pagehide', () => canal.postMessage({ t: 'tchau', peer: eu }));
    marcar('joined', eu);

    return {
      name: nome,
      async emit(topic, data) { canal.postMessage({ t: 'ev', peer: eu, topic, data }); for (const cb of topicos.get(topic) || []) cb({ topic, data, peer: eu, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false }); },
      on(topic, cb) { if (!topicos.has(topic)) topicos.set(topic, new Set()); topicos.get(topic).add(cb); return () => topicos.get(topic).delete(cb); },
      async presence(patch) {
        const nova = { ...minha };
        for (const [k, v] of Object.entries(patch)) { if (v === null) delete nova[k]; else nova[k] = v; }
        if (new TextEncoder().encode(JSON.stringify(nova)).length > 4096) { const e = new Error('presence acima de 4 KiB'); e.code = 'invalid_argument'; console.error('[mock] presence estourou 4KiB'); throw e; }
        minha = nova;
        const p = pares.get(eu); p.presence = congelar(JSON.parse(JSON.stringify(minha))); p.updatedAt = Date.now();
        marcar('updated', eu);
        setTimeout(() => vivo && canal.postMessage({ t: 'pres', peer: eu, presence: minha }), 20 + Math.random() * 40);
      },
      peers() { return foto; },
      onPeers(cb) { ouvintes.add(cb); queueMicrotask(() => { if (vivo && ouvintes.has(cb)) { foto = montar(); cb(congelar({ peers: foto, joined: foto, updated: congelar([]), left: congelar([]) })); } }); return () => ouvintes.delete(cb); },
      connected() { return vivo; },
      onConnection(cb) { queueMicrotask(() => cb(true)); return () => {}; },
      async leave() { if (!vivo) return; vivo = false; clearInterval(hb); canal.postMessage({ t: 'tchau', peer: eu }); canal.close(); salas.delete(nome); },
    };
  }

  const salas = new Map();
  const lobby = criarSala('');
  const room = Object.freeze({
    ...lobby,
    async join(nome) {
      if (params.get('semjoin')) { const e = new Error('sem salas'); e.code = 'not_permitted'; throw e; }
      if (!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(nome)) { const e = new Error('nome'); e.code = 'invalid_argument'; throw e; }
      if (!salas.has(nome)) salas.set(nome, criarSala(nome));
      return salas.get(nome);
    },
  });
  const sample = Object.assign(async (entrada, opc = {}) => {
    const texto = 'Cheguei na batalha com o flow afiado\nTeu verso é fraco, tá todo enferrujado\nEu rimo no improviso, sou bem preparado\nSai da minha frente que hoje eu tô inspirado';
    opc.onText && opc.onText({ text: texto, delta: texto });
    return { text: texto, truncated: false };
  }, { json: async () => ({ nota: 8, comentario: 'Boa métrica, punchline forte no final.' }), limits: async () => ({ images: false }) });
  // ditado de mentira: o teste chama window.__ditar('frase') pra "falar"
  const dit = { estado: 'idle', parcial: new Set(), final: new Set(), st: new Set() };
  const mudar = (estado, reason) => { dit.estado = estado; for (const cb of dit.st) cb({ state: estado, reason }); };
  // Igual ao de verdade: demora pra abrir (?abre=ms) e, ao parar, o fim da fala chega atrasado (?fecha=ms).
  const ABRE = Number(params.get('abre') || 120);
  const FECHA = Number(params.get('fecha') || 250);
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  let solto = ''; // palpite que ainda não virou verso
  const dictation = {
    async start() {
      if (dit.estado === 'listening') return;
      mudar('starting');
      await espera(ABRE);
      if (dit.estado === 'starting') mudar('listening');
    },
    async stop() {
      if (dit.estado === 'idle') return;
      mudar('finishing');
      await espera(FECHA);
      const rabo = (solto + ' ' + (window.__rabo || '')).trim();
      solto = '';
      window.__rabo = '';
      if (rabo) for (const cb of dit.final) cb({ text: ' ' + rabo });
      mudar('idle', 'stopped');
    },
    active: () => dit.estado !== 'idle',
    onPartial(cb) { dit.parcial.add(cb); return () => dit.parcial.delete(cb); },
    onFinal(cb) { dit.final.add(cb); return () => dit.final.delete(cb); },
    onState(cb) { dit.st.add(cb); return () => dit.st.delete(cb); },
  };
  window.__mic = () => dit.estado;
  window.__ditar = (texto) => {
    if (dit.estado !== 'listening') return false;
    const inteiro = (solto ? solto + ' ' : '') + texto; // o que estava no ar fecha junto com a fala nova
    for (const cb of dit.parcial) cb({ text: inteiro.slice(0, 12) });
    solto = '';
    for (const cb of dit.final) cb({ text: ' ' + inteiro });
    return true;
  };
  // fala que ainda está saindo da boca: só vira verso quando o microfone fecha
  window.__comecarAFalar = (texto) => {
    if (dit.estado !== 'listening') return false;
    solto = texto;
    for (const cb of dit.parcial) cb({ text: texto });
    return true;
  };
  sample.json = async (pedido) => {
    await new Promise((r) => setTimeout(r, 600));
    if (String(pedido).includes('"vencedor"')) {
      // decide pelo lado que falou mais versos
      const conta = (lado) => (String(pedido).split('<verso lado="' + lado + '">').slice(1).map((x) => x.split('</verso>')[0].trim()).filter((x) => x && !x.includes('não rimou')).join('\n').split('\n').filter(Boolean).length);
      return { vencedor: conta('B') > conta('A') ? 'B' : 'A', motivo: 'Rimou mais encaixado e fechou com punchline.' };
    }
    const n = String(pedido).split('<verso>')[1].split('</verso>')[0].trim().split('\n').length;
    return { flow: Math.min(10, 4 + n), rima: Math.min(10, 3 + n * 2), punchline: 5, fatality: n > 1 ? 6 : 0, comentario: n > 1 ? 'Chegou pesado, rimou encaixado.' : 'Faltou gás no final.' };
  };
  window.claude = { use: async (n) => (n === 'room' ? room : n === 'sample' && !params.get('semia') ? sample : n === 'dictation' && !params.get('semvoz') ? dictation : n === 'tts' ? { speak: async (t) => { window.__falou = t; }, stop() {}, onState: () => () => {} } : null) };
})();
