// Carregador de pedacos do Olho de Vorath (versao Web).
// Algumas hospedagens limitam o tamanho de cada arquivo. O script tools/web_dividir.py corta os
// arquivos grandes (index.wasm, index.pck) em pedacos e escreve a lista abaixo. Este codigo faz o
// motor do Godot receber os pedacos colados, na ordem, como se fosse o arquivo inteiro.
// Com a lista vazia ele nao muda nada.
(function () {
	'use strict';
	const PARTES = /*PARTES_INICIO*/{"asilo.pck": {"tamanho": 21005872, "gzip": true, "partes": ["asilo.pck.parte00.bin"]}, "catedral.pck": {"tamanho": 25409280, "gzip": true, "partes": ["catedral.pck.parte00.bin"]}, "dravena.pck": {"tamanho": 88550156, "gzip": true, "partes": ["dravena.pck.parte00.bin", "dravena.pck.parte01.bin"]}, "floresta.pck": {"tamanho": 16916860, "gzip": true, "partes": ["floresta.pck.parte00.bin"]}, "fortaleza.pck": {"tamanho": 20581884, "gzip": true, "partes": ["fortaleza.pck.parte00.bin"]}, "index.pck": {"tamanho": 73428156, "gzip": true, "partes": ["index.pck.parte00.bin", "index.pck.parte01.bin"]}, "index.wasm": {"tamanho": 39514754, "gzip": true, "partes": ["index.wasm.parte00.bin"]}, "rito.pck": {"tamanho": 29371084, "gzip": true, "partes": ["rito.pck.parte00.bin"]}, "vila.pck": {"tamanho": 15901352, "gzip": true, "partes": ["vila.pck.parte00.bin"]}}/*PARTES_FIM*/;
	const buscar = window.fetch.bind(window);
	// A casca usa isto para avisar quando o aparelho nao sabe descompactar (iOS antes do 16.4).
	window.OV_PRECISA_DESCOMPACTAR = Object.keys(PARTES).some(function (nome) {
		return PARTES[nome].gzip;
	});

	function nomeDe(url) {
		try {
			return new URL(url, document.baseURI).pathname.split('/').pop();
		} catch (e) {
			return String(url).split('?')[0].split('/').pop();
		}
	}

	function colar(respostas, info) {
		let i = 0;
		let leitor = null;
		let corpo = new ReadableStream({
			pull: function (controle) {
				function proximo() {
					if (!leitor) {
						if (i >= respostas.length) {
							controle.close();
							return Promise.resolve();
						}
						leitor = respostas[i++].body.getReader();
					}
					return leitor.read().then(function (r) {
						if (r.done) {
							leitor = null;
							return proximo();
						}
						controle.enqueue(r.value);
						return undefined;
					});
				}
				return proximo();
			},
			cancel: function () {
				if (leitor) {
					leitor.cancel();
				}
			},
		});
		if (info.gzip) {
			corpo = corpo.pipeThrough(new DecompressionStream('gzip'));
		}
		return corpo;
	}

	window.fetch = function (recurso, opcoes) {
		const url = typeof recurso === 'string' ? recurso : (recurso && recurso.url);
		const nome = url ? nomeDe(url) : '';
		const info = Object.prototype.hasOwnProperty.call(PARTES, nome) ? PARTES[nome] : null;
		if (!info) {
			return buscar(recurso, opcoes);
		}
		if (info.gzip && typeof DecompressionStream === 'undefined') {
			return Promise.reject(new Error('Este navegador e antigo demais para abrir o jogo. Atualize o iOS (16.4 ou mais novo).'));
		}
		const base = new URL(url, document.baseURI);
		return Promise.all(info.partes.map(function (p) {
			return buscar(new URL(p, base).href);
		})).then(function (respostas) {
			for (let k = 0; k < respostas.length; k++) {
				if (!respostas[k].ok) {
					return new Response(null, { status: respostas[k].status, statusText: 'Falhou o pedaco ' + info.partes[k] });
				}
			}
			const cabecalhos = new Headers();
			cabecalhos.set('Content-Type', nome.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');
			cabecalhos.set('Content-Length', String(info.tamanho));
			return new Response(colar(respostas, info), { status: 200, headers: cabecalhos });
		});
	};
}());
