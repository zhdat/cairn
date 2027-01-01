

/** Pourquoi la distance de sécurité change d'un endroit à l'autre. */
export function SafeDistance() {
  return (
    <details>
      <summary>À quelle distance d'une pente est-on à l'abri ?</summary>
      <p>
        Il n'y a pas de distance fixe : elle dépend de la hauteur de la pente et du terrain en dessous. Cairn part du plus haut départ
        possible et descend à 25° : tout ce qui se trouve sous cette ligne peut être atteint.
      </p>
      <p>
        Repère, à l'horizontale depuis le départ : environ 110 m pour 50 m de dénivelé, 215 m pour 100 m, 430 m pour 200 m. Une bosse ou une
        crête arrête la zone plus tôt.
      </p>
      <p>
        Au risque 3, la trace est rouge si cette pente est à moins de 70 m ou fait 3 hectares ou plus. Plus petite et plus loin, elle met la
        trace en orange. À partir du risque 4, tout ce qui peut être atteint compte.
      </p>
      <p>
        Pourquoi 25° : sur près de 19 000 avalanches relevées par satellite en Suisse, l'angle moyen entre le départ et l'arrêt est de 33°.
        Environ 1 sur 10 descend plus loin que 25°. Avec 30°, ce serait 3 sur 10, pour ne gagner que 80 m sous une pente de 200 m.
      </p>
      <p>
        La plupart des plaques de skieur s'arrêtent bien avant : la moitié font moins de 150 m de long. Une très grosse avalanche, elle, va plus loin. La recherche s'arrête à 700 m, donc sous une face de plus de 300 m de
        haut, la zone réelle peut dépasser celle affichée.
      </p>
    </details>
  )
}
