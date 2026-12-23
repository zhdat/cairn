# Cairn

Outil personnel de tracé multisport (ski de rando, course, rando, vélo) sur la France.

```sh
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # accessible depuis un téléphone sur le même Wi-Fi
npm test
npm run build
```

Étape 1 : carte IGN, pentes, tracé libre, profil, import/export GPX. Aucun serveur ni clé.
La trace en cours est enregistrée dans le navigateur (`localStorage`), sans synchronisation entre appareils.

- `src/geo.ts` : distances, rééchantillonnage, dénivelé, simplification
- `src/ign.ts` : tuiles, altimétrie et recherche de lieux (Géoplateforme IGN)
- `src/MapView.tsx` : carte et édition de la trace
- `src/Profile.tsx` : profil altimétrique

À savoir : la carte des pentes ne dit rien du manteau neigeux, et l'absence de couleur signifie
« moins de 30° ou pas de donnée ». Un GPX importé est simplifié à 2 m près, et ses altitudes sont
remplacées par celles de l'IGN.
