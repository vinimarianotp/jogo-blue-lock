// Olho de Vorath: service worker do app web (abre sem internet depois da primeira vez).
// ARQUIVO GERADO por tools/web_pwa.py a partir de godot/web/sw.modelo.js. Nao editar o sw.js da saida.
//
// Como funciona:
// - Cada versao do jogo tem um cache proprio (o nome leva a versao).
// - Versao nova: baixa tudo em segundo plano para um cache novo (so o que mudou; o resto e copiado
//   da versao anterior). Completa, ela fica esperando e so assume quando a pagina pede, no comeco
//   da proxima abertura do jogo, ou quando o jogo foi fechado de vez. Assim uma abertura nunca
//   mistura arquivos de duas versoes. Ao assumir, o cache antigo e apagado.
// - Pedidos da pagina: primeiro o cache, depois a rede.
'use strict';
const INFO = {"versao":"e6ad79282771","arquivos":[{"u":"abertura.jpg","t":117834,"h":"aac27bb6cafbe17b"},{"u":"apple-touch-icon.png","t":59816,"h":"770001b5f5cbbc59"},{"u":"asilo.pck.parte00.bin","t":17184343,"h":"711d0b1225169fe5","d":1},{"u":"catedral.pck.parte00.bin","t":19903570,"h":"0a145a26ce8eb200","d":1},{"u":"dravena.pck.parte00.bin","t":31457280,"h":"ecf8504277b23765","d":1},{"u":"dravena.pck.parte01.bin","t":21949394,"h":"f85a35ebf9d92de8","d":1},{"u":"floresta.pck.parte00.bin","t":13368054,"h":"c28357f3233dc2b0","d":1},{"u":"fortaleza.pck.parte00.bin","t":15724690,"h":"db1c46f04c5d0a7b","d":1},{"u":"icone-512.png","t":351948,"h":"c2ce3c83bc669baf"},{"u":"icone-mascara-512.png","t":413317,"h":"9d5e8db919d6b267"},{"u":"icone.png","t":66976,"h":"76c99bde0826717f"},{"u":"index.audio.position.worklet.js","t":2973,"h":"be33985bc7160d6b"},{"u":"index.audio.worklet.js","t":7298,"h":"5b476a9c9ce642c0"},{"u":"index.html","t":28467,"h":"6c1cd5111cb91f23"},{"u":"index.js","t":279815,"h":"33c94cb3175f3333"},{"u":"index.pck.parte00.bin","t":31457280,"h":"7c3690aa2b1f1073"},{"u":"index.pck.parte01.bin","t":26972410,"h":"aa9d554688ae19db"},{"u":"index.wasm.parte00.bin","t":10054758,"h":"2862a06f11ad1579"},{"u":"manifest.json","t":688,"h":"d3355525398c1a70"},{"u":"ov-offline.js","t":6267,"h":"02d3db27bc88fd72"},{"u":"partes.js","t":3674,"h":"ead08821ebee7535"},{"u":"rito.pck.parte00.bin","t":15559066,"h":"a6b2d863d7ff875f","d":1},{"u":"vila.pck.parte00.bin","t":12925967,"h":"9be1333392e98ccb","d":1},{"u":"versao.js","t":0,"h":""}]};

// Olho de Vorath: guarda os arquivos do jogo no aparelho para abrir sem internet.
// Este arquivo roda em dois lugares: na pagina (primeira abertura, com barra de progresso)
// e dentro do service worker (atualizacoes em segundo plano). O sw.js da pasta de saida
// ja traz uma copia deste codigo embutida (feita por tools/web_pwa.py).
(function (g) {
	'use strict';
	const PREFIXO = 'olho-de-vorath-';
	const CHAVE_LISTA = '__ov_lista__';
	const buscar = g.fetch.bind(g);
	let emUso = null;

	function nomeCache(versao) {
		return PREFIXO + versao;
	}

	// Baixa para o cache da versao tudo o que ainda falta. Pode ser interrompido e retomado:
	// o que ja foi guardado nao baixa de novo, e o que nao mudou e copiado da versao anterior.
	async function completar(info, base, aoProgredir) {
		const nome = nomeCache(info.versao);
		const cache = await g.caches.open(nome);
		// Pacotes que o jogo pede depois (marca d) nao entram na primeira abertura; se a versao anterior ja
		// tinha o mesmo pacote guardado, ele vem junto sem baixar de novo.
		const essenciais = info.arquivos.filter(function (a) { return !a.d; });
		const total = essenciais.reduce(function (s, a) { return s + a.t; }, 0);
		let feito = 0;
		function avisar() {
			if (aoProgredir) {
				aoProgredir(Math.min(feito, total), total);
			}
		}

		const antigos = [];
		const nomes = await g.caches.keys();
		for (const k of nomes) {
			if (!k.startsWith(PREFIXO) || k === nome) {
				continue;
			}
			try {
				const c = await g.caches.open(k);
				const r = await c.match(new URL(CHAVE_LISTA, base).href);
				if (r) {
					const li = await r.json();
					const porHash = new Map();
					li.arquivos.forEach(function (a) {
						if (a.h) {
							porHash.set(a.h, a.u);
						}
					});
					antigos.push({ cache: c, porHash: porHash });
				}
			} catch (e) {
				// cache antigo ilegivel: ignora
			}
		}

		for (const arq of info.arquivos) {
			const chave = new URL(arq.u, base).href;
			if (await cache.match(chave)) {
				feito += arq.d ? 0 : arq.t;
				avisar();
				continue;
			}
			let copiado = false;
			if (arq.h) {
				for (const ant of antigos) {
					const u = ant.porHash.get(arq.h);
					const r = u ? await ant.cache.match(new URL(u, base).href) : null;
					if (r) {
						await cache.put(chave, r);
						copiado = true;
						break;
					}
				}
			}
			if (arq.d) {
				continue;
			}
			if (copiado) {
				feito += arq.t;
				avisar();
				continue;
			}
			const resp = await buscar(chave, { cache: 'no-cache' });
			if (!resp.ok) {
				throw new Error('Falhou ao baixar ' + arq.u + ' (' + resp.status + ')');
			}
			const pedacos = [];
			let n = 0;
			const leitor = resp.body.getReader();
			for (;;) {
				const r = await leitor.read();
				if (r.done) {
					break;
				}
				pedacos.push(r.value);
				n += r.value.length;
				feito += r.value.length;
				avisar();
			}
			if (arq.h && n !== arq.t) {
				throw new Error('Arquivo incompleto: ' + arq.u);
			}
			const cab = new Headers();
			const tipo = resp.headers.get('Content-Type');
			if (tipo) {
				cab.set('Content-Type', tipo);
			}
			await cache.put(chave, new Response(new Blob(pedacos), { status: 200, headers: cab }));
		}
		await cache.put(new URL(CHAVE_LISTA, base).href, new Response(JSON.stringify(info), { headers: { 'Content-Type': 'application/json' } }));
		return nome;
	}

	// Guarda no aparelho os arquivos de um pacote que o jogo pediu durante a partida.
	async function guardarPacote(info, base, nomePck, aoProgredir) {
		const cache = await g.caches.open(nomeCache(info.versao));
		const lista = info.arquivos.filter(function (a) { return a.d && a.u.indexOf(nomePck) === 0; });
		const total = lista.reduce(function (s, a) { return s + a.t; }, 0);
		let feito = 0;
		for (const arq of lista) {
			const chave = new URL(arq.u, base).href;
			if (await cache.match(chave)) {
				feito += arq.t;
				continue;
			}
			const resp = await buscar(chave, { cache: 'no-cache' });
			if (!resp.ok) {
				throw new Error('Falhou ao baixar ' + arq.u + ' (' + resp.status + ')');
			}
			const pedacos = [];
			let n = 0;
			const leitor = resp.body.getReader();
			for (;;) {
				const r = await leitor.read();
				if (r.done) {
					break;
				}
				pedacos.push(r.value);
				n += r.value.length;
				if (aoProgredir) {
					aoProgredir(feito + n, total);
				}
			}
			if (arq.h && n !== arq.t) {
				throw new Error('Arquivo incompleto: ' + arq.u);
			}
			feito += n;
			await cache.put(chave, new Response(new Blob(pedacos), { status: 200 }));
		}
	}

	// Diz se a versao ja esta inteira no aparelho.
	async function completo(info, base) {
		const nome = nomeCache(info.versao);
		if (!(await g.caches.has(nome))) {
			return false;
		}
		const cache = await g.caches.open(nome);
		return !!(await cache.match(new URL(CHAVE_LISTA, base).href));
	}

	// Na pagina: faz o motor do jogo ler os arquivos direto do cache do aparelho, sem depender do
	// service worker ja estar no comando (na primeira abertura ele ainda nao esta).
	function usar(info, base) {
		emUso = { nome: nomeCache(info.versao), base: base };
	}

	if (typeof window !== 'undefined' && g === window) {
		window.fetch = async function (recurso, opcoes) {
			if (emUso && (!opcoes || !opcoes.method || opcoes.method === 'GET')) {
				try {
					const url = new URL(typeof recurso === 'string' ? recurso : recurso.url, document.baseURI);
					if (url.href.startsWith(emUso.base)) {
						const cache = await g.caches.open(emUso.nome);
						const guardado = await cache.match(url.origin + url.pathname);
						if (guardado) {
							return guardado;
						}
					}
				} catch (e) {
					// cache indisponivel: segue pela rede
				}
			}
			return buscar(recurso, opcoes);
		};
	}

	// Apaga os caches de versoes que nao sao a atual.
	async function limparAntigos(versao) {
		const nomes = await g.caches.keys();
		await Promise.all(nomes.filter(function (k) {
			return k.startsWith(PREFIXO) && k !== nomeCache(versao);
		}).map(function (k) {
			return g.caches.delete(k);
		}));
	}

	g.ovOffline = {
		PREFIXO: PREFIXO,
		nomeCache: nomeCache,
		completar: completar,
		completo: completo,
		guardarPacote: guardarPacote,
		usar: usar,
		limparAntigos: limparAntigos,
	};
}(typeof self !== 'undefined' ? self : this));


const ESCOPO = self.registration.scope;

self.addEventListener('install', function (ev) {
	ev.waitUntil((async function () {
		await self.ovOffline.completar(INFO, ESCOPO, null);
		if (!self.registration.active) {
			// Primeira instalacao: nao ha versao anterior em uso, pode assumir na hora.
			await self.skipWaiting();
		}
	}()));
});

self.addEventListener('activate', function (ev) {
	ev.waitUntil((async function () {
		await self.ovOffline.limparAntigos(INFO.versao);
		await self.clients.claim();
	}()));
});

self.addEventListener('fetch', function (ev) {
	const pedido = ev.request;
	if (pedido.method !== 'GET') {
		return;
	}
	const url = new URL(pedido.url);
	if (url.origin !== self.location.origin || !url.href.startsWith(ESCOPO)) {
		return;
	}
	ev.respondWith((async function () {
		let chave = url.origin + url.pathname;
		if (pedido.mode === 'navigate' || chave === ESCOPO) {
			chave = ESCOPO + 'index.html';
		}
		const cache = await caches.open(self.ovOffline.nomeCache(INFO.versao));
		const guardado = await cache.match(chave);
		if (guardado) {
			return guardado;
		}
		return fetch(pedido);
	}()));
});

self.addEventListener('message', function (ev) {
	if (ev.data === 'ativar') {
		self.skipWaiting();
	} else if (ev.data === 'versao' && ev.source) {
		ev.source.postMessage({ tipo: 'versao', versao: INFO.versao });
	}
});
