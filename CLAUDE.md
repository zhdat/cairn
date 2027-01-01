# Cairn

Tracé multisport (ski de rando, course, trail, rando, vélo) sur la France. React 19, MapLibre et Vite ; serveur Node sans framework.
En ligne sur https://cairn.calliste.ovh. **Le dépôt et ses journaux CI sont publics** : rien de privé dans le code, les commits ou les PR.

`README.md` décrit chaque fichier, les sources de données et les seuils. Cherche-y la section utile (`grep -n`) avant d'explorer le code,
et mets-la à jour dans le même commit quand un comportement change.

## Commandes

- `npm run dev` : http://localhost:5173, relais `/api` compris. Le hors ligne ne s'essaie qu'avec `npm run build` puis `npm run preview`.
- `npm run lint`, `npx tsc --noEmit`, `npm test` : environ 8 s en tout, relancés par `.githooks/pre-push`.
- `npx vitest run src/route.test.ts` : un seul fichier de tests.

## Repères

- `src/App.tsx` : état et assemblage du site ; `src/MapView.tsx` : carte et édition ; `src/Panels.tsx` : neige et météo.
- `src/Phone.tsx` : **application distincte** pour le téléphone. Toute évolution visible : se demander si elle la concerne aussi. `/?complet` y ouvre le site entier.
- `src/generate.ts` (sorties à la journée), `src/bivouac.ts` (plusieurs jours), `src/sights.ts` (intérêt d'un parcours) : création d'itinéraires.
- `src/method.ts`, `src/hazard.ts`, `src/danger.ts` : risque d'avalanche.
- `server/main.ts` : production ; `server/vite.ts` : mêmes relais en développement. Une nouvelle route `/api` se branche dans les deux.
- Gros fichiers (`App`, `MapView`, `Phone`, `generate`) : lis la partie utile, pas tout. Nouvelle logique : un module à part, avec ses tests.

## Conventions

- Textes, commentaires, commits et PR en français simple. Les commentaires disent pourquoi, pas quoi.
- Une branche et une PR par sujet, fusionnées par un commit de fusion. Titre de commit : « Sujet : ce qui change », sans préfixe `feat:`.
- Pas de nouvelle dépendance sans demander.
- TypeScript est exécuté tel quel par Node côté serveur : imports avec `.ts`, ni `enum` ni `namespace`.

## Règles à ne pas casser

- Sécurité : ne jamais écrire « sûr » ni « OK » ; une donnée manquante reste « inconnue ». Ne change pas un seuil de risque sans le demander.
- Course et vélo : aucune mention d'avalanche.
- Vie privée : traces chiffrées sur l'appareil, statistiques sans trace, nom ni lieu. Si ce que garde le serveur change, relire la page de confidentialité (`src/AccountDialog.tsx`).
- Changer de nom de domaine rendrait toutes les passkeys inutilisables.

## Pièges

- Overpass est souvent saturé : passer par la copie locale (`npm run sentiers`, `data/chemins`) et les caches de `data/`, jamais par une boucle de requêtes.
- Valhalla (FOSSGIS) : une requête par seconde au plus. Les tests n'appellent aucun service.
- `data/` contient la base locale des comptes : ne pas l'effacer.
- Une fusion dans `main` met en ligne. Le playbook Ansible ne sert que si changent la clé Météo-France, `compose.yaml.j2`, Caddy ou `cairn-deploy.sh` : demander avant.

## Vérifications visuelles

- Vérifie d'abord par le DOM, les tests ou les logs.
- Navigateur : `playwright-core` avec `executablePath: '/usr/bin/chromium'` (pas de Chrome installé).
- Prends une seule capture, en fin de tâche, réduite et cadrée sur la zone utile.
- Si plusieurs captures sont nécessaires, délègue la vérification à un sous-agent qui ne renvoie que sa conclusion.
