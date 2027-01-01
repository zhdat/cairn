# Cairn

Outil personnel de tracé multisport (ski de rando, course, rando, vélo) sur la France.

```sh
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # accessible sur le même Wi-Fi (sans HTTPS : ni position, ni hors ligne)
npm run lint
npm test
npm run verifier       # lint, types et tests en parallèle ; relancé avant chaque push (.githooks, activé par npm install)
npm run build
```

Carte IGN, pentes, tracé libre, profil, import/export GPX, vigilance neige, bulletin avalanche (et son PDF),
méthodes de réduction du risque, itinéraires d'hiver connus, avalanches passées et météo.

Le bulletin avalanche demande une clé Météo-France (portail-api.meteofrance.fr, API « DonneesPubliquesBRA »), dans `.env` :
`METEOFRANCE_API_KEY=...`. Choisir une durée longue à la génération. La clé reste côté serveur (`server/bra.ts`) :
un simple hébergement de fichiers statiques ne suffit donc pas pour cette partie.

La trace en cours est enregistrée dans le navigateur (`localStorage`). Avec un compte, facultatif, on garde ses traces et on les retrouve sur ses
autres appareils.

## Comptes

Ni nom, ni e-mail, ni mot de passe : une passkey, et un code de secours. Les traces et leurs noms sont chiffrés sur l'appareil.

- `src/vault.ts` : chiffrement (AES-GCM). Une clé au hasard par compte, emballée par la passkey (extension PRF) et par le code de secours
- `src/account.ts`, `src/AccountDialog.tsx` : connexion, enregistrement, fenêtre « Mes traces » et page de confidentialité (à relire quand ce que garde le serveur change)
- `server/webauthn.ts` : contrôle des passkeys ; `server/accounts.ts` : base SQLite (`data/comptes.db`), limites anti-abus et ménage

**Sans passkey ni code de secours, les traces sont perdues** : personne ne peut les déchiffrer. Le chiffrement protège d'un vol de la base, pas d'un
serveur piraté qui changerait le code de la page.

Limites : 200 traces et 20 Mo par compte, 10 comptes par jour et par adresse IP, base de 5 Go. Un compte inutilisé deux ans est effacé.

En production, les comptes restent fermés tant que `accounts_controller`, `accounts_contact` et `accounts_host` manquent dans `deploy/vars.yml` ; relancer
ensuite le playbook. Changer de nom de domaine rend toutes les passkeys inutilisables : seuls les codes de secours marcheraient encore.
`comptes.db.copie`, refaite chaque jour, est sur le même disque : le volume `cairn_data` doit aussi être sauvegardé ailleurs, chiffré. La page de
confidentialité annonce Google Drive et deux mois au plus (30 jours, puis 30 jours de corbeille) : la corriger si la sauvegarde change.

## Téléphone

Une autre application s'ouvre sur téléphone : importer un GPX, préparer la sortie avec du réseau, puis la rouvrir sur le terrain,
même sans réseau. Elle montre la position sur la trace, le passage en cours et le suivant. La position n'est lue que
quand l'écran est allumé. L'analyse, le bulletin et la carte (jusqu'à 600 m autour de la trace) sont gardés sur le téléphone.
Il faut le site en HTTPS. `/carte?complet` ouvre le site entier. Le hors ligne s'essaie avec `npm run build`, pas avec `npm run dev`.

- `src/Phone.tsx` : état des sorties gardées, préparation et onglets ; `src/PhoneTabs.tsx` : barre d'onglets du bas (Carte, Sorties, Créer, Traces, Plus), pages et lignes groupées ; `src/PhoneTrips.tsx` : sorties gardées et ajout ; `src/PhoneMore.tsx` : secours, aide, questions courantes et réglages ; `src/PhoneField.tsx` : la sortie sur le terrain ; `src/PhoneNow.tsx` : où j'en suis, heure limite, décision proche ; `src/PhoneChoose.tsx` : propositions ; `src/PhoneMap.tsx` : carte ; `src/notes.ts` : ce qu'on coche et l'avancée, par sortie
- La carte reste ouverte sous les autres onglets, pour que le suivi continue ; une recherche lancée dans « Créer » se poursuit aussi, et une pastille signale les propositions trouvées
- `src/trip.ts` : préparation, sauvegarde et jugement d'une sortie
- `src/SendDialog.tsx`, `src/Scanner.tsx`, `src/transfer.ts` : QR code de l'ordinateur au téléphone ; `server/transfer.ts` garde la trace un jour, en mémoire, chiffrée (la clé n'est que dans le QR code)
- `src/share.ts` : GPX vers l'application de la montre par le partage du téléphone, ou téléchargé quand le navigateur refuse (Chrome)
- `src/where.ts` : endroit de la trace où l'on se trouve, aller ou retour
- `src/usePosition.ts` : GPS
- `src/compare.ts`, `src/CompareDialog.tsx` : deux itinéraires côte à côte, le premier gardé dans le navigateur
- `src/review.ts`, `src/ReviewDialog.tsx` : GPX de la montre face à l'estimation ; le rythme appris reste dans le navigateur, et suit la trace vers le téléphone
- `src/quiet.ts`, `src/QuietNote.tsx`, `server/quiet.ts` : zones sensibles pour la faune et espaces réglementés (Biodiv'Sports), renouvelés chaque semaine
- `src/Rescue.tsx`, `src/ContactDialog.tsx`, `src/messages.ts` : fiche de secours (112, position, SMS) et message à un proche ; rien ne passe par le serveur
- `src/schedule.ts`, `src/ScheduleView.tsx` : horaire (site et téléphone), retard et heure limite de demi-tour, avec un cinquième de pauses et une heure de marge avant la nuit,
  ou l'heure de retour choisie si elle vient plus tôt
- Jusqu'à trois sorties gardées (`MOST` dans `src/trip.ts`) : objectif, repli ou échappatoire du même jour, ou autres jours. « Mettre à jour » vaut pour toutes celles du même jour
- `src/decision.ts`, `src/DecisionList.tsx` : points de décision avant les passages les plus sévères (quatre au plus), heure limite, liste à cocher sur place, repères dans le GPX. Seuils choisis ici, sans autre preuve
- `src/days.ts`, `src/DayCompare.tsx` : les sept prochains jours côte à côte ; le risque reste « inconnu » hors du bulletin. `src/advice.ts` : phrase du panneau « Trace » sur le jour choisi. Elle déconseille d'après les seuils de `HARSH` et le verdict de la méthode, ne garantit jamais, et ne montre un autre jour que si sa météo est connue et bonne ; quand c'est l'avalanche qui pose problème, il faut aussi un niveau annoncé, plus bas et sous le seuil de renoncement
- `src/offline.ts` : cartes gardées ; `src/sw.js` : application gardée (liste remplie par `vite.config.ts`)

## Partage et référencement

- `index.html`, `src/accueil.css` : accueil (`/`, et `/decouvrir`, son ancienne adresse), une présentation avec le style de l'application ;
  à relire quand les fonctions changent. Vidéo : `public/cairn.mp4` (H.264, 720p) et son image d'attente `public/cairn-video.jpg`.
  Une icône d'écran d'accueil, un QR code de trace ou `/?complet` passent directement à `/carte` : ne pas retirer ce renvoi, des téléphones en dépendent
- `carte.html` : l'application (`/carte`) ; `/carte#creer` l'ouvre sur la création d'itinéraire (`src/entry.ts`)
- `public/partage.png` : image des liens partagés (1200 × 630)
- `server/range.ts` : envoi de la vidéo par morceaux, exigé par Safari
- `server/share.ts` : ce qui dépend du domaine (`ORIGIN`) : adresse canonique, image, `robots.txt` et `sitemap.xml`. Sans `ORIGIN`, le site
  demande à ne pas être référencé

## Fichiers

- `src/App.tsx` : assemblage du site. Son état est réparti par sujet : `src/usePlanHistory.ts` (annuler, rétablir), `src/useAltitudes.ts`, `src/useAnalysis.ts` (tout le risque le long de la trace),
  `src/useLayers.ts` (calques et leurs données), `src/useScenery.ts` (3D et vue photo), `src/usePortion.ts` (modifier une partie), `src/useSnowPasses.ts`, `src/useUserReports.ts`, `src/useKeyboard.ts`
- `src/saved.ts` : trace en cours et plan A, gardés dans le navigateur
- `src/TraceHead.tsx`, `src/TraceToolbar.tsx`, `src/TraceNotices.tsx`, `src/RiskLine.tsx` : morceaux du panneau et des outils de tracé
- `src/Desk.tsx`, `src/styles/desk.css` : cadre de l'ordinateur, disposé comme un éditeur de code. En haut : trace, modification, recherche et compte ; à gauche : ce que montre le panneau (toucher l'outil ouvert le referme) ; à droite : calques, 3D, vue photo, signalement ; en bas : le profil. Une pastille sur « Trace » annonce un signalement ou une zone sensible à lire, ou une vérification qui a échoué
- `src/Create.tsx`, `src/AskFields.tsx` : création d'un itinéraire. L'essentiel d'abord (départ, longueur, relief), le reste en tuiles facultatives qui montrent leur choix actuel (en lignes sur téléphone, où chaque question a sa carte et le bouton son bandeau)
- `src/SportPicker.tsx` : choix du sport ; « Course » réunit route (`run`) et trail (`trail`), qui restent deux sports dans le code
- `src/Overview.tsx`, `src/dayBrief.ts` : sur ordinateur, la sortie en un coup d'œil sous les chiffres de la trace (pire météo pendant la sortie, retour, étapes, carnet) ; chaque ligne ouvre son outil
- `src/tabs.ts` : analyses proposées selon la trace, outils sur ordinateur et onglets sur téléphone
- `src/style.css` : importe `src/styles/`, une feuille par partie de l'écran ; leur ordre compte
- `src/geo.ts` : distances, rééchantillonnage, dénivelé, simplification
- `src/ign.ts` : tuiles, altimétrie et recherche de lieux et d'adresses (Géoplateforme IGN)
- `src/route.ts` : tracé par tronçons, droits ou calculés sur les chemins
- `src/Create.tsx` : formulaire de création automatique, propositions et étapes
- `src/generate.ts` : sorties à la journée ; choisit entre `src/trailOutings.ts` (sentiers assemblés et balades balisées), `src/raceOutings.ts` (parcours de trail publiés),
  `src/roadOutings.ts` (boucles et allers-retours par le serveur d'itinéraires, essayés, mesurés puis classés) et `src/skiOutings.ts` (itinéraires d'hiver connus)
- `src/proposal.ts` : demande et proposition ; `src/fit.ts` : mesure et écart à la demande ; `src/pieces.ts` : assembler et comparer des traces ; `src/routing.ts` : questions au serveur d'itinéraires
- `src/bivouac.ts` : randonnées de plusieurs jours, nuits et étapes
- `src/trails.ts`, `server/chemins.ts` : chemins d'OpenStreetMap avec leur balisage (GR, PR) et calcul d'itinéraire qui les préfère aux routes.
  L'état du terrain (`groundOf` : visibilité, difficulté, surface, végétation…) est gardé aussi. En trail et en course sur chemins, un sentier sans balisage
  ni description compte double, un terrain difficile (T3, rocher, peu visible) 2,5 fois, un sentier envahi ou presque invisible 5 fois ; en rando, seul
  ce dernier est écarté (3 fois). Une remarque le dit quand plus de 10 % du parcours est concerné. Une région installée sans cet état est refaite d'office
- `server/sentiers.ts`, `server/pbf.ts` : installe les chemins de toute la France. OpenStreetMap (ODbL) est téléchargé par région chez Geofabrik,
  découpé en carrés dans `data/chemins`, renouvelé chaque mois. En production, tout seul 5 minutes après le démarrage ; en développement,
  `npm run sentiers` (ou `npm run sentiers corse`). Prévoir 1 Go de disque et 1,5 Go de mémoire libre pendant l'installation. Tant qu'une région
  manque, ses carrés sont demandés à Overpass
  `waymarked` y retrouve aussi les boucles balisées entières, proposées comme « Parcours existant » à côté des parcours inédits. Les essais
  sont triés sur un relief grossier du secteur (`overview`), seuls les meilleurs sont mesurés précisément.
  Le relief demandé compte à chaque étape : en « plat » et « vallonné », la montée rallonge les chemins (`CLIMB_COST`) et les lieux trop hauts passent après
  (`away`). La longueur demandée reste prioritaire : là où tout monte, l'écart de relief est signalé par une remarque
- `src/sights.ts` : ce qui rend un parcours inédit intéressant. On choisit d'abord un à trois beaux endroits (sommets, cols, cascades, lacs,
  points de vue, lieux anciens de la BD TOPO) puis la boucle qui les relie. La note tient compte des lieux, des crêtes, de la place du point haut
  et des crochets inutiles. Poids et seuils choisis ici, sans autre preuve que des essais
- `src/races.ts` : en trail et en course sur chemins, parcours de trail déjà publiés (mêmes sources que le calque), proposés en tête : à portée de voiture, ou à moins de
  3 km du départ sans voiture. Un parcours incomplet est écarté
- `src/via.ts` : « Passer par » : jusqu'à trois lieux imposés, dans l'ordre le plus court, complétés par d'autres beaux endroits si la demande est plus longue.
  Ni à ski, ni en bivouac. Un lieu sans chemin ouvert à moins de 250 m est refusé ; au-delà de 60 m, une remarque le dit
- `src/parking.ts` : où se garer. Parkings publics d'OpenStreetMap (copie locale) et de l'IGN, places de bord de route comprises, reliés à
  pied au départ. Un départ sans stationnement connu passe après les autres
- `src/camp.ts` : places de tente. Autour de chaque nuit (150 m), cherche dans le LiDAR HD de l'IGN un carré de 4 × 4 m par tente, plat (8 % au plus),
  régulier et sans végétation, à l'écart de l'eau, des chemins, des bâtiments et des cultures. Une nuit sans place est écartée ; là où le LiDAR
  manque (Morvan), elle est signalée comme non vérifiée
- `src/guide.ts`, `src/GuideView.tsx` : carnet de route d'un parcours créé par Cairn : chemins à suivre, balisage, lieux croisés, conseils du jour
  (coucher du soleil, eau, passages T3, descente raide, feux, chasse, troupeaux). Un clic sur une étape montre sa portion sur la carte et le profil. Il suit la trace sur le téléphone et dans le GPX, et disparaît si
  on modifie la trace
- `src/season.ts` : saison d'avalanche selon la date et l'altitude
- `src/areas.ts` : secteurs de marche, trajet en voiture, lacs, sources, refuges et parkings (BD TOPO de l'IGN)
- `src/rules.ts` : règles du bivouac par espace protégé, avec leur source ; à relire chaque année
- `src/sport.ts` : réglages et durée estimée par sport
- `src/MapView.tsx` : carte. `src/mapStyle.ts` : sources et calques ; `src/sourcesNote.ts` : sources repliées en une ligne ; `src/compass.ts` : boussole, seulement quand la carte est tournée ; `src/mapPointer.ts` : clics et glissements, édition de la trace ; `src/mapLoading.ts` : chargements et échecs ; `src/mapProtocols.ts` : tuiles calculées ici ;
  `src/mapProps.ts` : ce que la carte reçoit ; `src/useMapData.ts`, `src/useMapMarkers.ts`, `src/useMapScene.ts` : données, étiquettes et décor ; `src/mapData.ts`, `src/mapCards.ts`, `src/mapIcons.ts` : GeoJSON, fiches et pictogrammes
- `src/LayersMenu.tsx` : volet des calques, par groupes à déplier ; replié, un groupe dit ce qu'il affiche ou ce qui n'a pas pu se charger (`src/layerGroup.ts`) ; avec `src/SnowChoice.tsx`, `src/DangerLayer.tsx`, `src/PathLayers.tsx` et `src/AvalancheLayers.tsx` ; `src/Layers.tsx` : ses éléments communs (`src/thumbs` : vignettes, tirées de la carte) ; `src/Legends.tsx` : légendes
- `src/Start.tsx` : écran de départ, sans trace ; sur ordinateur, `src/RecentTraces.tsx` y propose les dernières traces du compte (`src/recent.ts`), rien de plus n'étant gardé sur l'appareil
- `src/watch.ts`, `src/WatchDialog.tsx` : envoi guidé vers la montre, étape par étape selon la marque ; à relire quand les applications des fabricants changent
- `src/Tour.tsx`, `src/tourPlace.ts` : tutoriel (première visite sur ordinateur et sur téléphone, première trace, première sortie sur téléphone), rouvert par le bouton « Aide » (onglet « Plus » sur téléphone) ; ses
  textes sont à relire quand l'interface change
- `src/shortcuts.ts`, `src/ShortcutsDialog.tsx` : raccourcis clavier, et leur liste (touche « ? »)
- `src/Menu.tsx` : menu « Modifier » de la trace
- `src/Tips.tsx`, `src/tip.ts` : infobulles, avec la touche du raccourci ; un bouton en reçoit une par `{...tip('Calques', 'layers')}`
- `src/Profile.tsx`, `src/zoom.ts` : profil altimétrique. La couleur dit la pente de la trace, en % ; les traits neutres dessous, les passages à surveiller (terrain de 30° ou plus, traversé ou au-dessus). « Agrandir une partie » (ou glisser la souris dessus) n'affiche que la portion choisie, avec son dénivelé ; « Tout afficher » ou Échap revient à toute la trace
- `src/ascent.ts`, `src/AscentDialog.tsx` : à vélo, montée choisie entre deux points du profil, détaillée au kilomètre (pente, altitude, durée)
- `src/Vigilance.tsx` : vigilance neige, avec `src/Bulletins.tsx`, `src/MethodControls.tsx` (verdict de la méthode, affiché en premier, et ses réglages, repliés), `src/PassageItem.tsx` et `src/SafeDistance.tsx` ; `src/WeatherTable.tsx` : météo ; `src/OutingPicker.tsx` : jour et heure du départ ; `src/analysis.ts` : analyse d'une trace
- `src/Sheet.tsx` : volet du téléphone (sur ordinateur : panneau ancré à gauche, redimensionnable)
- `src/terrain.ts` : grille de relief IGN LiDAR HD (~7 m), pente, orientation, pentes raides au-dessus
- `src/relief.ts` : relief de la vue 3D (LiDAR HD, complété par le relief mondial de l'IGN), sans exagération
- `src/sun.ts` : vue photo, position du soleil, creux et crêtes et ombres portées par le relief (`sun.worker.ts` : relief et calcul hors du fil principal, `sunTile.ts` : tuiles, `SunBar.tsx` : choix de l'heure, ombres affichées ou non) ; images, ombrage et relief y sont deux fois plus fins (`photo-hd`, `shade-hd`, `relief-hd` dans `src/mapStyle.ts`)
- `src/snow.ts` : fond « Neige », images Sentinel-2 récentes (Copernicus, via Microsoft Planetary Computer, sans clé)
- `src/snowTile.ts` : dessin de ce fond, neige du satellite et détails de la photo IGN, nuages en rose (infrarouge), hachures sans image ; en vue photo, essai d'hiver reconstitué (part de neige du satellite, répartie selon la pente et la photo)
- `src/reports.ts`, `src/ReportDialog.tsx`, `src/ReportNote.tsx`, `server/reports.ts` : signalements des utilisateurs, publics et sans nom, écrits avec un compte
  (table à part dans `data/comptes.db`). Un danger à moins de 100 m de la trace aggrave le verdict (`reported`), jamais l'inverse ; il ne touche ni l'indice
  de 0 à 3 ni la carte du risque. Durées par type dans `REPORTS`, choisies ici sans autre preuve. Sans réseau, le signalement attend sur l'appareil.
  Modération : `npm run signalements`, puis `npm run signalements effacer <id>` ; en production, `docker exec cairn node server/signalements.ts`
- `src/hazard.ts` : regroupement en passages à surveiller
- `src/weather.ts` : météo Open-Meteo et versants sous le vent
- `src/bra.ts` : lecture du bulletin, massif de chaque point, niveau par passage
- `src/danger.ts` : carte du risque, méthode appliquée à chaque maille (`danger.worker.ts` : calcul hors du fil principal, `dangerTile.ts` : bulletins et dessin des tuiles)
- `src/typical.ts` : terrain avalancheux typique et passages à pied probables
- `src/parcours.ts`, `server/parcours.ts` : parcours de trail et de vélo (OpenStreetMap, Geotrek)
- `src/noBounce.ts` : pas de rebond de la page sur iPhone
- `server/lieux.ts`, `src/lieux.ts` : cols, sommets, points de vue et grottes d'OpenStreetMap (ODbL), en une demande à Overpass, gardés un mois dans
  `data/parcours/lieux.json.gz`. Ils complètent la recherche de l'IGN, à qui il manque des cols, et donnent le calque « Grottes ». La commune vient de geo.api.gouv.fr
- `src/webcams.ts` : webcams, `server/webcams.ts` : relais vers Camptocamp, liste gardée une semaine
- `src/method.ts` : méthodes de réduction MRD, MRE et MRP, verdict en chaque point
- `src/summary.ts` : verdict en une ligne, visible dans tous les onglets (sur ordinateur, sauf « Neige », qui donne le détail)
- `src/known.ts` : itinéraires d'hiver connus (Fondation Petzl, flux IGN), assemblage des morceaux
- `src/massifs.json` : contours officiels 2026 (data.gouv.fr, « Archive des bulletins avalanches », Licence Ouverte 2.0) : Alpes, Pyrénées et Corse.
  `src/massifs.ts` : calque « Massifs », contours et noms (écrits en images, le style n'a pas de police)
- `server/bra.ts` : relais vers l'API Météo-France, cache de 10 min (branché par `server/vite.ts` en développement)
- `server/main.ts` : serveur de production, fichiers et relais
- `src/Conditions.tsx` : chargement du relief, de la météo et des bulletins

## Mise en ligne

Docker derrière Caddy, installé par Ansible :

1. Copier `deploy/inventory.example.ini` en `deploy/inventory.ini` et `deploy/vars.example.yml` en `deploy/vars.yml`, puis les adapter.
2. `ansible-playbook -i deploy/inventory.ini deploy/playbook.yml` (`--skip-tags caddy` tant que le DNS n'est pas en place).

### À chaque push sur `main`

`.github/workflows/ci.yml` contrôle le code (oxlint, tests, types, build, failles connues) et l'image Docker, puis met le site en ligne si tout
passe. Les pull requests sont contrôlées, jamais déployées. Le serveur construit la nouvelle version pendant que l'ancienne tourne, et revient
à l'ancienne si la nouvelle ne répond pas (`deploy/cairn-deploy.sh`).

GitHub n'a ni accès root ni clé Météo-France : sa clé SSH ne peut lancer que `cairn-deploy`. Sa moitié publique est `github_key` dans
`deploy/vars.yml`. L'environnement GitHub `production` contient `DEPLOY_SSH_KEY`, `DEPLOY_TARGET` (`utilisateur@serveur`) et
`DEPLOY_KNOWN_HOSTS`. Le dépôt est public, donc les journaux aussi : ne rien y écrire de privé.

Le playbook reste nécessaire pour la première installation, et quand changent la clé Météo-France, `compose.yaml.j2`, Caddy ou
`cairn-deploy.sh`.

La clé Météo-France est lue dans le `.env` local. Quand elle change, relancer la même commande. Le site n'a pas de mot de passe.

### Statistiques de visite

Facultatives, avec [Umami](https://umami.is), sans cookie : visites, provenance, appareil et fonctions utilisées. Rien n'est mesuré en développement, ni tant
que `umami_script` et `umami_website_id` manquent dans `deploy/vars.yml`.

1. Pointer le DNS de `umami_domain` vers le serveur, puis `ansible-playbook -i deploy/inventory.ini deploy/umami.yml`. Si un Umami tourne déjà, y déclarer
   plutôt le site à la main.
2. Copier les deux lignes affichées dans `deploy/vars.yml`, puis relancer `playbook.yml`.

- `src/stats.ts` : tout ce qui est envoyé. Le suivi automatique d'Umami reste coupé, car l'adresse de la page peut contenir la clé d'une trace. Ne jamais y
  ajouter de trace, de nom ni de lieu ; relire la page de confidentialité quand la liste change
- `server/stats.ts` : réglage écrit dans la page au démarrage
- Les visites hors ligne ne sont pas comptées. La case « Compter mes visites » de la page de confidentialité permet de refuser
- `deploy/umami-entretien.sh` : chaque nuit à 3 h 30, efface les visites de plus de 25 mois et exporte la base dans `umami.dump`, dans le dossier de la
  stack. La sauvegarde du serveur, à 4 h, doit emporter ce dossier. Journal : `entretien.log` ; restauration : en tête du script

## Itinéraires

Calculés par le serveur public Valhalla de FOSSGIS (données OpenStreetMap), à raison d'une requête par seconde au plus :
les deux extrémités de chaque tronçon lui sont envoyées. Un chemin à plus de 250 m d'un point, ou plus long que
6 fois la ligne droite + 2 km, est refusé et remplacé par une ligne droite en pointillés. Le bout qui rejoint un point à plus de 25 m du chemin
est aussi en pointillés.

Valhalla ignore les sentiers interdits au public (`access=no`, `foot=no`…), que le fond IGN dessine sans le dire : le calque « Sentiers
interdits » les montre en rouge. Ils sont préparés par `npm run sentiers` ; une région installée sans eux est refaite d'office. Le téléphone
garde avec chaque sortie ceux qui passent près de la trace.

À vélo, les sens uniques sont respectés, doubles-sens cyclables compris. Le bouton « Sens uniques » permet de les ignorer sur toute la trace
(`ignore_oneways`) : une seconde requête repère alors les bouts à contresens, montrés en rouge avec un avertissement. Rien n'écarte
les ronds-points pris à l'envers, sinon cet avertissement. Les contresens suivent la trace sur le téléphone (QR code
ou compte), en mètres depuis le départ (`src/oneway.ts`) : en rouge sur la carte, et annoncés 300 m avant. Les sorties créées par Cairn respectent toujours les sens uniques.

En trail, jusqu'à trois variantes sont demandées et comparées : un kilomètre de route compte triple, un passage T3 double, au-delà triple. L'entretien des sentiers n'y est pas connu,
contrairement aux sorties créées par Cairn. Les voies piétonnes
de ville comptent comme des chemins ; un point intermédiaire aide à passer par la montagne.

## Édition

La trace se modifie à tout moment, même pendant l'analyse : glisser un point, ou tirer sur la ligne pour en créer un.
« Prolonger » ajoute des points au bout de la trace ; cliquer alors sur un point existant s'y relie (boucle). Les points
superposés bougent ensemble. Au doigt, toucher d'abord le point, puis le glisser.
« Calques » > « Affichage » > « Masquer les points de la trace » ne laisse que la ligne, alors protégée des modifications sur la carte ;
les points reviennent le temps de « Prolonger ».

« Modifier une partie » (touche D) : toucher le début puis la fin sur la trace ou sur son profil ; toucher ailleurs déplace
le bout le plus proche. On peut alors la retracer point par point, la recalculer par les chemins, la passer en ligne droite,
ne garder qu'elle, ou la supprimer si elle touche le départ ou l'arrivée. Les bouts se posent n'importe où, même entre deux
points : `src/portion.ts` coupe le chemin déjà trouvé au lieu de le redemander, donc le reste de la trace ne bouge pas.
Sur un aller-retour, les deux bouts sont pris sur le même passage ; le profil permet de choisir le retour.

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
Le potentiel peut être affiné par niveau, dans les plages de YETI : 1 à 2, 3 à 6, 6 à 12. Il revient à sa valeur habituelle à chaque ouverture.
Au risque 3, un potentiel sous 8 ne change rien, les facteurs exigés divisant déjà par 8 au moins. Au risque 4, il n'y a rien à affiner.
Au risque 3, elle exige un facteur de chaque classe : sans groupe précisé, toute pente de 30° ou plus est hors limites.
Une pente dominante est jugée au niveau de risque le plus élevé entre la trace et son sommet.

Au risque 3, une pente dominante met la trace hors limites si elle est à moins de 70 m, ou si elle fait 3 ha ou plus d'un seul tenant (forêt
dense exclue). Plus petite et plus loin, elle donne le verdict `far`, en orange : dans les limites, mais une avalanche pourrait arriver. À partir
du risque 4, tout compte. Les 70 m sont le rayon qui correspond le mieux à ce que des experts regardent au risque 3 (Schmudlach et al., 2018,
repris par Degraeuwe et al., ISSW 2024). Les 3 ha sont un choix de Cairn, **non validé par un spécialiste**. Le cas qui a motivé la règle : L'Aguilliers, vers le Mas
des Faures, où une pente de 2 ha et 62 m de haut mettait la trace en rouge jusqu'à 500 m de distance.

En MRE et en MRP, la rose peut être corrigée à la main. La MRD ignore l'orientation. YETI, lui, demande de saisir la rose et
affiche deux couleurs ; nous ne savons pas quelle limite il applique hors des orientations saisies.

Sur la carte, la trace est verte dans les limites de la méthode, orange sous une petite pente à distance, rouge hors de ces limites, grise quand le bulletin ou le relief
manque, bleue tant qu'elle n'est pas jugée (ou pour un sport sans neige). Entre deux points, le verdict le moins favorable
l'emporte. Vert ne veut pas dire sûr. La raideur se lit sur le calque des pentes et dans la liste des passages.

## Indice de risque

`src/odds.ts` : une valeur de 0 à 3 par point et pour l'itinéraire, d'après SLABS, la méthode de Skitourenguru (Degraeuwe, Schmudlach, Winkler et
Köhler, ISSW 2024, P12.2). Entrées : raideur à moins de 40 m (85e centile), niveau, altitude par rapport à la limite du bulletin, part des
orientations signalées. Rapports de risque du tableau 1, seuils de la figure 2 : 2,52 fois le risque moyen (indice 1), 6,73 fois (indice 2).

- Choix de Cairn, absents de l'article : interpolation entre les valeurs publiées, disque de 40 m au lieu de leur « pente pertinente »,
  échelle logarithmique entre les seuils. Sans altitude limite dans le bulletin, 2000 m ; le niveau donné pour une altitude n'est jamais réduit.
- Itinéraire : moyenne des 250 m les plus exposés, règle publiée en 2016 (Schmudlach et Köhler, ISSW). Rien ne dit qu'elle est encore en usage.
- Les valeurs peuvent donc différer de celles de Skitourenguru. Pas compté : avalanches venues de plus haut, forêt, conséquences.

## Points clés

`src/keyPoints.ts`, `src/KeyChart.tsx` : graphique « pente et niveau de danger », celui des cours français sur la MRD et la MRE.

- Cairn propose jusqu'à 5 points : les plus au-delà des limites, à 300 m au moins les uns des autres (ou un douzième de la trace). On peut les
  renommer, les déplacer, en ajouter ou en retirer. La liste corrigée est enregistrée avec la trace, pas envoyée au téléphone.
- Pente retenue : au point même au risque 1, à 15 m environ au risque 2, pentes dominantes comprises à partir du risque 3 (mêmes règles que le
  verdict). Limite : au-delà de 15 m, une pente raide **en dessous** de la trace n'est pas vue.
- Flèche : évolution donnée par le bulletin (`EVOLURISQUE`), seulement si le niveau monte. Il n'en donne ni l'heure ni la cause. S'il signale de
  la neige humide sans évolution, un avertissement remplace la flèche.
- Pas compté : l'orientation. Le verdict de la trace reste la référence. Au risque 4, le schéma des cours admet moins de 25° pour les débutants ;
  Cairn demande de renoncer.

## Carte du risque

Calque « Risque selon le bulletin » : la méthode choisie est appliquée à chaque maille du relief (7 m), au niveau du bulletin pour
son massif et son altitude. À partir du risque 3, la zone située sous les pentes hors limites est colorée aussi, avec la règle des
« pentes au-dessus » décrite plus bas. Sur deux secteurs (Belledonne, Beaufortain), cette zone concorde avec l'analyse de la trace
pour 96 % et 91 % des points comparés. La trace garde en plus une marge de 15 m : elle peut être hors limites juste à côté d'une couleur.

La distance de sécurité sous une pente n'est donc pas fixe : environ 2,1 fois le dénivelé jusqu'au départ le plus haut, à l'horizontale.
La recherche s'arrête à 700 m : sous une face de plus de 300 m de haut, la zone réelle peut aller plus loin.

Les 25° ont été vérifiés en décembre 2026, et gardés. Sur 18 737 avalanches relevées par satellite en Suisse (Toft et al., 2023), l'angle
départ-arrêt suit une loi normale de moyenne 33° et d'écart type 6,1° : environ 10 % vont plus loin que 25°, 31 % plus loin que 30°. Passer à
30° ne réduirait la zone que de 430 à 350 m sous une pente de 200 m. La médiane des avalanches de skieurs est bien plus courte (150 m de
long, Schweizer, 2002) : la zone est une marge de prudence, pas la distance habituelle.

## Forêt

Hauteur des arbres du LiDAR HD de l'IGN (`woodland` dans `src/terrain.ts`). Forêt dense : arbres de 5 m ou plus sur 70 % du sol, mesuré sur
20 m environ, donc sans trouée. La littérature situe l'effet vers 50 à 60 % de couvert ; des départs ayant été observés à 68 %, le seuil est
au-dessus. **Non validé par un spécialiste.** Feuillus et conifères ne sont pas distingués, et une coupe récente peut manquer.

- Une pente en forêt dense ne compte plus comme départ possible au-dessus de la trace, ni sur la carte du risque.
- Une pente traversée garde son verdict : les méthodes de réduction ignorent la forêt. Elle est seulement signalée.
- La forêt n'arrête pas une avalanche partie de plus haut. Sans donnée, on calcule comme s'il n'y avait pas d'arbre.

## Couches fragiles et déclenchement à distance

Les situations avalancheuses viennent du champ `SitAvalTyp` du bulletin (3 = couche fragile persistante). Le déclenchement à distance n'a pas
de champ : les phrases qui en parlent sont cherchées dans le texte et citées telles quelles. Ni l'un ni l'autre ne change le verdict.

## Parcours de trail et de vélo

Deux sources, gardées un mois dans `data/parcours` :

- OpenStreetMap (ODbL), par Overpass : trails de toute la France (`route=running`), chargés d'avance ; sentiers balisés (`hiking`, `foot`, sauf
  GR nationaux et chemins européens) et circuits de vélo de route (`bicycle`), par carrés d'un demi-degré, à la demande. La première fois peut
  prendre une minute quand Overpass est saturé. Un sentier sans nom prend son numéro ou sa balise.
- Geotrek, publié par des parcs et départements (`GEOTREK` dans `server/parcours.ts`) : trail et vélo de route. Pour ajouter une source, y mettre
  son adresse et les numéros de `/trek_practice/`, puis allonger `SOURCES` dans `src/parcours.ts`.

VTT et gravel sont écartés. Un parcours est livré en tronçons : `follow` les met bout à bout, et signale
ceux qui restent incomplets. Sur 184 trails dont la longueur est connue, 174 la retrouvent à 15 % près.

## Terrain typique et passages à pied

Idées de Skitourenguru, dont les formules ne sont pas entièrement publiées ; seuils choisis ici, **non validés par un spécialiste**.

- Anneaux gris (1 à 3), sans tenir compte du bulletin : 30° (1 point) ou 35° (2 points), grande pente d'au moins 3 ha, couloir ou
  combe, zone CLPA (1 point chacun). Un anneau pour 2 points, deux pour 3, trois pour 4 et plus. Aucun en forêt dense, sauf en zone CLPA.
- Passages à pied (pointillés blancs) : 40° sur la trace, ou 35° sur une arête ou dans un couloir, sur 30 m au moins. Sur des traces de
  la Fondation Petzl, environ un tiers des points des « passages délicats » dépassent ces seuils, contre 1 % ailleurs.

## Webcams

Fiches de Camptocamp (CC BY-SA 3.0), environ 200 dont une centaine dans les Alpes françaises. Leur API refuse les autres sites :
le serveur les relève une fois par semaine dans `data/webcams.json`. L'image s'ouvre chez son exploitant.

## Itinéraires connus et avalanches passées

Bouton « Calques ». Les itinéraires viennent de la couche IGN `TRACES.RANDO.HIVERNALE` (Fondation Petzl), livrés en
morceaux avec leurs variantes : on charge le chemin le plus court entre l'extrémité la plus basse et la plus haute.
Les zones d'avalanche sont celles de la CLPA (INRAE), par le service WFS de Géorisques : emprises connues, sans date.
`server/clpa.ts` les télécharge par carrés, gardés un mois dans `data/clpa` ; `src/clpa.ts` les dessine en une seule couleur.
Le service coupe ses réponses à 500 objets sans le dire : un carré plein est redemandé en quatre.

Les avalanches signalées viennent du flux public de data-avalanche.org, limité aux 20 dernières. Le serveur
(`server/avalanches.ts`) le relève chaque heure et garde tout dans `data/avalanches.json` (volume Docker `data` en
production) : l'historique commence donc au premier lancement. Leur FAQ demande de les contacter et de les citer pour
utiliser leurs données ; l'export complet s'obtient auprès d'eux (data.avalanche.org@gmail.com).

La cause (préventif, skieur, naturel) est lue dans le récit par `src/avalanches.ts`. Une négation ou plusieurs causes
citées donnent « cause non précisée ». Il n'existe pas, à notre connaissance, de source ouverte des tirs préventifs (PIDA).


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
