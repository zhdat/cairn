# Cairn

Outil personnel de tracé multisport (ski de rando, course, rando, vélo) sur la France.

```sh
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # accessible depuis un téléphone sur le même Wi-Fi
npm test
npm run build
```

Carte IGN, pentes, tracé libre, profil, import/export GPX, vigilance neige, bulletin avalanche (et son PDF),
méthodes de réduction du risque, itinéraires d'hiver connus, avalanches passées et météo.

Le bulletin avalanche demande une clé Météo-France (portail-api.meteofrance.fr, API « DonneesPubliquesBRA »), dans `.env` :
`METEOFRANCE_API_KEY=...`. Choisir une durée longue à la génération. La clé reste côté serveur (`server/bra.ts`) :
un simple hébergement de fichiers statiques ne suffit donc pas pour cette partie.

La trace en cours est enregistrée dans le navigateur (`localStorage`), sans synchronisation entre appareils.

- `src/geo.ts` : distances, rééchantillonnage, dénivelé, simplification
- `src/ign.ts` : tuiles, altimétrie et recherche de lieux (Géoplateforme IGN)
- `src/route.ts` : tracé par tronçons, droits ou calculés sur les chemins
- `src/sport.ts` : réglages et durée estimée par sport
- `src/MapView.tsx` : carte et édition de la trace
- `src/Profile.tsx` : profil altimétrique
- `src/Panels.tsx` : vigilance neige et météo
- `src/Sheet.tsx` : volet du téléphone (sur ordinateur : panneau flottant redimensionnable)
- `src/terrain.ts` : grille de relief IGN LiDAR HD (~7 m), pente, orientation, pentes raides au-dessus
- `src/hazard.ts` : regroupement en passages à surveiller
- `src/weather.ts` : météo Open-Meteo et versants sous le vent
- `src/bra.ts` : lecture du bulletin, massif de chaque point, niveau par passage
- `src/method.ts` : méthodes de réduction MRD, MRE et MRP, verdict en chaque point
- `src/known.ts` : itinéraires d'hiver connus (Fondation Petzl, flux IGN), assemblage des morceaux
- `src/massifs.json` : contours officiels 2026 (data.gouv.fr, « Archive des bulletins avalanches », Licence Ouverte 2.0)
- `server/bra.ts` : relais vers l'API Météo-France, cache de 10 min (branché par `server/vite.ts` en développement)
- `server/main.ts` : serveur de production, fichiers et relais
- `src/Conditions.tsx` : chargement du relief, de la météo et des bulletins

## Mise en ligne

Docker derrière Caddy, installé par Ansible :

1. Copier `deploy/inventory.example.ini` en `deploy/inventory.ini` et `deploy/vars.example.yml` en `deploy/vars.yml`, puis les adapter.
2. `ansible-playbook -i deploy/inventory.ini deploy/playbook.yml` (`--skip-tags caddy` tant que le DNS n'est pas en place).

La clé Météo-France est lue dans le `.env` local. Quand elle change, relancer la même commande. Le site n'a pas de mot de passe.

## Itinéraires

Calculés par le serveur public Valhalla de FOSSGIS (données OpenStreetMap), à raison d'une requête par seconde au plus :
les deux extrémités de chaque tronçon lui sont envoyées. Un chemin à plus de 250 m d'un point, ou plus long que
6 fois la ligne droite + 2 km, est refusé et remplacé par une ligne droite en pointillés.

En trail, jusqu'à trois variantes sont demandées et comparées : un kilomètre de route compte triple. Les voies piétonnes
de ville comptent comme des chemins ; un point intermédiaire aide à passer par la montagne.

## Édition

La trace se modifie à tout moment, même pendant l'analyse : glisser un point, ou tirer sur la ligne pour en créer un.
« Tracer » ne sert qu'à prolonger la trace ; cliquer alors sur un point existant s'y relie (boucle). Les points
superposés bougent ensemble. Au doigt, toucher d'abord le point, puis le glisser.

## Méthodes de réduction du risque

Chaque point de la trace est jugé avec le niveau du bulletin à son altitude (ou un niveau forcé à la main) :

| Risque | MRD (débutant) | MRE (élémentaire) |
| --- | --- | --- |
| 1 | moins de 40° | pas de limite |
| 2 | moins de 35° | moins de 40° |
| 3 | moins de 30°, pentes dominantes comprises | moins de 35°, pentes dominantes comprises |
| 4 | renoncer | moins de 30°, pentes dominantes comprises |
| 5 | renoncer | renoncer |

Les seuils sont ceux affichés par YETI (Camptocamp). En MRE, une orientation absente de la rose du bulletin compte pour
un degré de moins. La MRP (expert) divise le potentiel de danger (2, 4, 8, 16) par les facteurs de pente, d'orientation
et de groupe, avec un résultat à garder sous 1 ; règles reprises de G. Tsao, Le Crampon n° 345, GUMS, 2009.
Au risque 3, elle exige un facteur de chaque classe : sans groupe précisé, toute pente de 30° ou plus est hors limites.
Une pente dominante est jugée au niveau de risque le plus élevé entre la trace et son sommet.

## Itinéraires connus et avalanches passées

Bouton « Calques ». Les itinéraires viennent de la couche IGN `TRACES.RANDO.HIVERNALE` (Fondation Petzl), livrés en
morceaux avec leurs variantes : on charge le chemin le plus court entre l'extrémité la plus basse et la plus haute.
Les avalanches passées sont les couches CLPA (INRAE) du service WMS de Géorisques : emprises connues, pas d'accidents récents.

## Critères de vigilance

Les pentes calculées ont été comparées à la carte des pentes IGN (Galibier, Belledonne, Néouvielle) :
même classe pour environ 85 % des points, et 99 % ou plus des zones raides retrouvées avec la marge de 15 m.

Des choix simples, à ajuster, **non validés par un spécialiste** :

- pente raide : 30° ou plus à moins de 15 m environ de la trace ;
- pente au-dessus : 30° ou plus, à moins de 700 m, tournée vers la trace, vue sous au moins 25°
  (ligne d'énergie) et non masquée par une crête ;
- vent : versants opposés au vent d'altitude de 30 km/h ou plus pendant les 72 h avant le départ.
- bulletin : chaque passage reçoit le niveau le plus élevé (évolution comprise) des tranches d'altitude qu'il touche,
  pentes dominantes incluses. Un bulletin qui ne couvre pas l'heure de départ n'est appliqué à aucun passage.

À savoir : la carte des pentes ne dit rien du manteau neigeux, et l'absence de couleur signifie
« moins de 30° ou pas de donnée ». Un GPX importé est simplifié à 2 m près, et ses altitudes sont
remplacées par celles de l'IGN.
