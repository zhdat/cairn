---
name: livrer
description: Commite, pousse, ouvre la PR, attend la CI, fusionne dans main et vérifie la mise en ligne de Cairn. À utiliser seulement quand l'utilisateur tape /livrer ou demande lui-même de fusionner, livrer ou déployer. Pas pour un simple « commit » ou « pousse », ni de ta propre initiative en fin de tâche.
---

# Livrer Cairn

Fusionner dans `main` met le site en ligne. L'appel de ce skill vaut accord pour tout le parcours, sur le travail en cours seulement.
Précisions éventuelles : $ARGUMENTS

1. **État.** `git fetch origin`, `git status -sb`, `git diff HEAD`, `git log --oneline origin/main..HEAD`.
   - Rien à commiter ni à fusionner : le dire et s'arrêter.
   - Des changements étrangers au sujet : ne pas les inclure, les signaler. En cas de doute, demander.
   - Ni secret, ni adresse privée, ni donnée personnelle : le dépôt est public.
2. **Branche.** Sur `main`, ou sur une branche dont la PR est déjà fusionnée : `git switch -c <sujet-court> origin/main`.
   Si Git refuse à cause des modifications en cours, s'arrêter et expliquer ; ne rien écraser.
   Si `origin/main` a avancé, la fusionner dans la branche ; résoudre seulement les conflits évidents.
3. **Contrôles.** `npm run verifier`. Corriger ce que ce travail a cassé. Ne jamais désactiver un test ni utiliser `--no-verify`.
   Mettre à jour `README.md` si un comportement a changé.
4. **Commit.** Ajouter les fichiers par leur nom. Message en français : « Sujet : ce qui change », puis le pourquoi en quelques lignes.
5. **PR.** `git push -u origin HEAD`, puis `gh pr create --base main` (ou réutiliser la PR ouverte) : ce qui change, et comment c'est vérifié.
6. **CI.** `gh pr checks <n> --watch --fail-fast --interval 10`, en arrière-plan. Si aucun contrôle n'apparaît encore, réessayer après quelques secondes.
   En échec : lire `gh run view <id> --log-failed`, corriger, repousser. Après deux corrections sans succès, s'arrêter et expliquer.
7. **Fusion.** Seulement si tout est vert : `gh pr merge <n> --merge --match-head-commit <sha de la branche>`.
8. **Mise en ligne.** Récupérer le commit de fusion (`gh pr view <n> --json mergeCommit`), trouver son exécution
   (`gh run list --branch main --commit <sha> --json databaseId`), puis `gh run watch <id> --exit-status --interval 10`, en arrière-plan.
   Ensuite, `curl -fsS https://cairn.calliste.ovh/sante` doit répondre `ok`.
   En échec, le serveur revient seul à la version précédente : lire les journaux et rendre compte. Ne pas lancer Ansible ni se connecter au serveur sans accord.
9. **Bilan.** Trois lignes au plus : PR, état de la mise en ligne, et ce qui reste à faire à la main. Si `compose.yaml.j2`, `caddy.yml`,
   `playbook.yml` ou `cairn-deploy.sh` ont changé, rappeler que le playbook est à relancer.

Ne pas supprimer de branche, sauf demande.
