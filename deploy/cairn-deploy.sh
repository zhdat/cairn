#!/bin/bash
# Installé sur le serveur en /usr/local/bin/cairn-deploy par le playbook. Lit les sources (.tar.gz) sur son entrée, construit
# l'image, démarre le site et revient à la version précédente s'il ne répond pas.
# C'est la seule commande permise à la clé de GitHub : ne rien lire de ce que le client demande.
set -euo pipefail
stack=${CAIRN_STACK:-__STACK_DIR__}

exec 9> "${CAIRN_LOCK:-/run/lock/cairn-deploy}"
flock -w 600 9

src=$(mktemp -d)
trap 'rm -rf "$src"' EXIT
head -c 50000000 | tar xz --no-same-owner --no-same-permissions -C "$src"

# Le site actuel continue de tourner pendant la construction.
docker build -t cairn:next "$src"

before=$(docker image inspect -f '{{.Id}}' cairn:latest 2>/dev/null || true)
docker tag cairn:next cairn:latest
docker rmi cairn:next > /dev/null

cd "$stack"
if docker compose up -d --wait --wait-timeout 120; then
  after=$(docker image inspect -f '{{.Id}}' cairn:latest)
  # Seulement l'ancienne image de Cairn : les autres sites du serveur ne sont pas concernés.
  if [ -n "$before" ] && [ "$before" != "$after" ]; then docker rmi "$before" > /dev/null 2>&1 || true; fi
  echo 'Nouvelle version en ligne.'
  exit 0
fi

docker compose logs --tail 30 || true
if [ -n "$before" ]; then
  echo 'Le site ne répond pas : retour à la version précédente.'
  docker tag "$before" cairn:latest
  docker compose up -d --wait --wait-timeout 120
fi
exit 1
