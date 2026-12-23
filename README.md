# Cairn

Outil personnel de tracé multisport (ski de rando, course, rando, vélo) sur la France.

```sh
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # accessible depuis un téléphone sur le même Wi-Fi
npm test
npm run build
```

Carte IGN, pentes, tracé libre, profil, import/export GPX, vigilance neige, bulletin avalanche et météo.

Le bulletin avalanche demande une clé Météo-France (portail-api.meteofrance.fr, API « DonneesPubliquesBRA »), dans `.env` :
`METEOFRANCE_API_KEY=...`. Choisir une durée longue à la génération. La clé reste côté serveur (`server/bra.ts`) :
un simple hébergement de fichiers statiques ne suffit donc pas pour cette partie.

La trace en cours est enregistrée dans le navigateur (`localStorage`), sans synchronisation entre appareils.

- `src/geo.ts` : distances, rééchantillonnage, dénivelé, simplification
- `src/ign.ts` : tuiles, altimétrie et recherche de lieux (Géoplateforme IGN)
- `src/MapView.tsx` : carte et édition de la trace
- `src/Profile.tsx` : profil altimétrique
- `src/terrain.ts` : grille de relief IGN LiDAR HD (~7 m), pente, orientation, pentes raides au-dessus
- `src/hazard.ts` : regroupement en passages à surveiller
- `src/weather.ts` : météo Open-Meteo et versants sous le vent
- `src/bra.ts` : lecture du bulletin, massif de chaque point, niveau par passage
- `src/massifs.json` : contours officiels 2026 (data.gouv.fr, « Archive des bulletins avalanches », Licence Ouverte 2.0)
- `server/bra.ts` : relais vers l'API Météo-France, cache de 10 min
- `src/Conditions.tsx` : onglets Vigilance et Météo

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
