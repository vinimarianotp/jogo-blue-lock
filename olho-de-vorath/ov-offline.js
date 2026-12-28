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
