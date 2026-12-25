import type { Sample } from './geo'
import { routeRisk, WORST } from './odds'
import { km } from './Profile'
import { JUDGED_COLORS } from './trackLayers'

const color = (v: number) => (v < 1 ? JUDGED_COLORS.ok : v < 2 ? JUDGED_COLORS.far : JUDGED_COLORS.out)
const word = (v: number) => (v < 1 ? 'modéré' : v < 2 ? 'accru' : 'élevé')
const text = (v: number) => (Math.floor(v * 100) / 100).toFixed(2).replace('.', ',')

/** Indice de risque de l'itinéraire, et où il est le plus haut. */
export function RiskIndex({ samples, risks }: { samples: Sample[]; risks: (number | null)[] | null }) {
  if (!risks) return null
  const route = routeRisk(samples, risks)
  const end = samples.at(-1)?.d ?? 0
  const most = risks.reduce<number>((best, r, i) => (r !== null && r > (risks[best] ?? -1) ? i : best), 0)
  return (
    <section className="card risk-index">
      <h3>Indice de risque</h3>
      {!route ? (
        <p className="wait">Non évalué : niveau de risque ou relief inconnu.</p>
      ) : (
        <>
          <p>
            <b className="pill" style={{ background: color(route.value) }}>{text(route.value)}</b>
            <span>
              sur 3 : risque <b>{word(route.value)}</b>. Point le plus haut : {text(risks[most]!)} au km {km(samples[most].d)}.
            </span>
          </p>
          <svg viewBox="0 0 1000 60" preserveAspectRatio="none" role="img" aria-label={`Indice de risque le long de la trace, ${text(risks[most]!)} au plus haut`}>
            {[20, 40].map((y) => <path key={y} d={`M0 ${y}H1000`} />)}
            {end > 0 && samples.slice(1).map((p, i) => {
              const [a, b] = [risks[i], risks[i + 1]]
              const v = a === null || b === null ? null : Math.max(a, b)
              const h = v === null ? 60 : Math.max(2, v * 20)
              const [from, to] = [samples[i].d, p.d].map((d) => (d / end) * 1000)
              return <rect key={i} x={from} width={to - from + 0.5} y={60 - h} height={h} fill={v === null ? JUDGED_COLORS.unknown : color(v)} />
            })}
          </svg>
          {route.missing > 0 && <p className="problem">Calculé sans {km(route.missing)} km où le niveau ou le relief est inconnu : il peut être sous-estimé.</p>}
        </>
      )}
      <details>
        <summary>Comment c'est calculé</summary>
        <p>
          En chaque point : raideur du terrain dans un rayon de 40 m, niveau du bulletin, altitude par rapport à sa limite, orientation. Le
          poids de chacun vient d'une étude suisse sur 57 800 km de traces et 1 250 accidents (méthode SLABS, utilisée par Skitourenguru).
          Par exemple, un degré de risque de plus multiplie le risque par 4,3, et passer de 30° à 35° par 4,9.
        </p>
        <p>
          L'indice de l'itinéraire est la moyenne de ses {WORST} m les plus exposés. Éviter tout ce qui dépasse 1 aurait évité 80 % des
          accidents de l'étude, et 60 % pour ce qui dépasse 2 : il en reste donc aussi en vert.
        </p>
        <p>
          Ce n'est pas la probabilité d'une avalanche, et ce n'est pas l'indice officiel de Skitourenguru : les valeurs peuvent différer. Il ne
          compte ni les avalanches venues de plus haut, ni la forêt, ni les conséquences d'une chute. Il ne remplace pas la méthode de réduction.
        </p>
      </details>
    </section>
  )
}
