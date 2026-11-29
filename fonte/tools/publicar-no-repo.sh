#!/usr/bin/env bash
# Leva o site montado (docs/) pra RAIZ do repositório publicado e o projeto pra pasta fonte/.
# Uso: bash tools/publicar-no-repo.sh /caminho/do/clone   (depois: git add -A, commit e push lá)
set -euo pipefail
ORIGEM="$(cd "$(dirname "$0")/.." && pwd)"
DESTINO="${1:?diga a pasta do clone do repositório}"
[ -d "$DESTINO/.git" ] || { echo "não é um clone git: $DESTINO"; exit 1; }
[ -f "$ORIGEM/docs/index.html" ] || { echo "rode antes: node tools/montar-site.mjs"; exit 1; }
# só o que o site montado gera na raiz é trocado; README.md, sw.js, .gitignore e o .git ficam
for item in index.html 404.html capa.png favicon.svg manifest.webmanifest robots.txt sitemap.xml .nojekyll audio css data js web; do
  rm -rf "${DESTINO:?}/$item"
done
cp -r "$ORIGEM/docs/." "$DESTINO/"
rm -rf "${DESTINO:?}/fonte"
mkdir -p "$DESTINO/fonte"
tar -C "$ORIGEM" --exclude=./node_modules --exclude=./docs --exclude=./.git --exclude=./tools/fotos --exclude=./tools/.wl \
  --exclude=./tools/sfx-raw --exclude=./tools/sfx-longos --exclude=./tools/avatar-preview --exclude=./tools/beats-brutos \
  --exclude='./tools/avatar-pixel/*.png' --exclude='*.log' -cf - . | tar -C "$DESTINO/fonte" -xf -
echo "raiz e fonte/ atualizadas em $DESTINO"
