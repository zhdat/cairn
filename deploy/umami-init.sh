#!/bin/bash
# Premier démarrage d'Umami : remplace le mot de passe d'usine avant que le tableau de bord soit public, puis déclare le site.
# Affiche l'identifiant du site. Usage : umami-init.sh domaine-de-cairn < mot-de-passe
set -euo pipefail
domain=$1
read -r password
call() { docker exec -i cairn-umami curl -sS --fail-with-body -X POST "http://localhost:3000/api/$1" -H 'Content-Type: application/json' "${@:2}" -d @-; }
field() { grep -oE "\"$1\":\"[^\"]+\"" | head -1 | cut -d'"' -f4; }

token=$(call auth/login <<< '{"username":"admin","password":"umami"}' | field token)
site=$(call websites -H "Authorization: Bearer $token" <<< "{\"name\":\"Cairn\",\"domain\":\"$domain\"}" | field id)
call me/password -H "Authorization: Bearer $token" <<< "{\"currentPassword\":\"umami\",\"newPassword\":\"$password\"}" > /dev/null
echo "$site"
