// Yori: abre sem internet depois da primeira vez. Os pedacos grandes (.bin) quem guarda e a propria pagina, no cofre yori-jogo.
'use strict';
const CASCA = 'yori-casca';
const ARQUIVOS = ['./', 'index.html', 'index.js', 'partes.js', 'manifest.json', 'capa.jpg', 'icone.png', 'icone-180.png', 'icone-192.png', 'index.audio.worklet.js', 'index.audio.position.worklet.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CASCA).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
	const u = new URL(e.request.url);
	if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope) || u.pathname.endsWith('.bin')) return;
	const chave = e.request.mode === 'navigate' ? self.registration.scope : u.origin + u.pathname;
	// rede primeiro, para pegar versao nova; sem internet (ou rede lenta demais), usa o que esta guardado
	e.respondWith((async () => {
		const c = await caches.open(CASCA);
		try {
			const r = await fetch(chave, { cache: 'no-cache', signal: AbortSignal.timeout(6000) });
			if (r.ok) c.put(chave, r.clone());
			return r;
		} catch (erro) {
			return (await c.match(chave)) || Response.error();
		}
	})());
});
