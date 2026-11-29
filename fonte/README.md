# Batalha de Rima

Jogo de batalha de rima online, com personagens em pixel: 1 contra 1 (bate-volta de 25 s ou 45 s), duplas e trios, jurados humanos com mesa reservada, Jurado IA (flow, rima, punchline, fatality), campeonato com chave, pódio, treino com Robô MC e dicionário de rimas.

Site: https://vinimarianotp.github.io/jogo-blue-lock/

## Como funciona por dentro

- `site/` é o jogo (HTML, CSS e módulos JS sem etapa de build). A mesma pasta é publicada como página no Claude.
- `web/claude-web.js` é a ponte da versão de site: sala pública por MQTT (brokers públicos), legenda pelo reconhecimento de voz do navegador, voz do Robô pelo sintetizador do navegador e IA pelo Gemini (cada pessoa cola a própria chave, que fica só no navegador dela).
- `site/js/aovivo.js` leva a voz do MC da vez pra sala (WebRTC, de aparelho pra aparelho). `site/js/ritmo.js` mede o encaixe no beat pelo som do microfone.
- `site/js/motor.js` são as regras (rounds, votos, chave do camp, pontos). Roda no aparelho de quem abriu a sala.
- `docs/` é o site montado (`node tools/montar-site.mjs`). No repositório publicado, o conteúdo de `docs/` fica na raiz, que é o que o GitHub Pages serve, e este projeto fica na pasta `fonte/`. Pra atualizar o site: monte e copie `docs/.` pra raiz.

## Rodar e testar

```bash
npm install
node tools/dev.mjs                 # jogo em http://localhost:4173 com sala simulada entre abas
node --test test/motor.test.mjs test/rima.test.mjs
node tools/fluxo-local.mjs         # joga uma batalha inteira no navegador (precisa do dev.mjs rodando)
node tools/fluxo-online.mjs        # três jogadores numa sala simulada
node tools/montar-site.mjs         # gera docs/ pro GitHub Pages
```

## Limites conhecidos

- A voz vai direto de um aparelho pro outro. Em algumas redes (4G com bloqueio, Wi-Fi de empresa) a ligação não fecha; nesses casos a pessoa acompanha pela legenda.
- A legenda e a contagem de rimas dependem do reconhecimento de voz do navegador (Chrome no computador e no Android). Ele costuma limpar gaguejo e hesitação.
- Beat por link só do YouTube; cada aparelho toca o vídeo por conta própria.
- Pontos e nível ficam guardados no navegador de cada pessoa.

## Créditos

- Lista de palavras: frequências do [wordfreq](https://github.com/rspeer/wordfreq) (CC BY-SA 4.0) e dicionário VERO pt-BR (LGPL-3.0 / MPL-2.0). `site/data/palavras.txt` é obra derivada dessas fontes.
- Letras: Anton, Barlow e Permanent Marker (SIL OFL 1.1).
- Interface: Preact + htm (MIT).
- Efeitos de plateia gerados com ElevenLabs; beats sintetizados no navegador.
