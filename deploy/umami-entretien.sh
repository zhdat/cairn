#!/bin/bash
# Chaque nuit (cron, installé par umami.yml) : efface les visites de plus de 25 mois, puis exporte la base dans umami.dump.
# La sauvegarde du serveur emporte ce fichier : copier le volume d'un PostgreSQL en marche ne donnerait pas une base sûre.
#
# Restaurer, Umami arrêté mais sa base en marche :
#   docker compose exec -T db pg_restore -U umami -d umami --clean --if-exists --single-transaction < umami.dump
set -euo pipefail
umask 077
cd "$(dirname "$0")"
trap 'echo "$(date +%F_%Hh%M) ÉCHEC, ligne $LINENO"' ERR
db() { docker compose exec -T db "$@"; }

# Durée annoncée dans la page de confidentialité (src/AccountDialog.tsx).
db psql -U umami -d umami -q -v ON_ERROR_STOP=1 --single-transaction <<'SQL'
DELETE FROM event_data WHERE created_at < now() - interval '25 months';
DELETE FROM website_event WHERE created_at < now() - interval '25 months';
DELETE FROM session_data WHERE created_at < now() - interval '25 months';
DELETE FROM session_link WHERE created_at < now() - interval '25 months';
DELETE FROM session s WHERE created_at < now() - interval '25 months'
  AND NOT EXISTS (SELECT FROM website_event e WHERE e.session_id = s.session_id);
SQL

# L'ancien export reste en place tant que le nouveau n'est pas complet et relisible.
db pg_dump -U umami -d umami -Fc > umami.dump.new
db pg_restore --list < umami.dump.new > /dev/null
mv umami.dump.new umami.dump
echo "$(date +%F_%Hh%M) terminé : $(stat -c %s umami.dump | numfmt --to=iec)"
