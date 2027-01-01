import { around, reachable, shuffle, zonesIn } from './areas'
import { measure, ratio, TOO_FAR } from './fit'
import { simplify, type LonLat } from './geo'
import { loadRoute, routesIn } from './known'
import { fresh } from './pieces'
import type { Measure, Proposal, Request, Step } from './proposal'
import { outAndBack, straight } from './route'
import { closeEnough, driveTimes } from './routing'
import { duration } from './sport'

/**
 * À ski, seulement des itinéraires d'hiver déjà connus : les chemins d'été passent sous des pentes et dans des couloirs où aucun calcul
 * ne devrait envoyer quelqu'un.
 */
export async function skiTours(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  let zones = [{ name: '', at: req.from }]
  if (req.drive) {
    onStep('Recherche des secteurs à portée de voiture…')
    zones = shuffle(zonesIn(await reachable(req.from, req.drive, signal), '', false).filter((z) => z.high)).slice(0, 4)
    if (!zones.length) throw new Error(TOO_FAR)
  }
  onStep('Recherche des itinéraires d’hiver connus…')
  const known = (await Promise.all(zones.map((z) => routesIn(around(z.at, 14_000), signal)))).flat()
  const gap = (m: Measure) => Math.abs(Math.log(ratio(req.goal, m)))
  const rough = ({ metres, up }: { metres: number; up: number }) => gap({ metres: 2 * metres, up, down: up, hours: duration('ski', 2 * metres, up, up), top: null })
  // Parmi ceux qui conviennent à peu près, au hasard : la même demande ne redonne pas toujours les mêmes.
  const likely = shuffle(known.filter((r) => r.up > 150 && rough(r) < 0.3)).slice(0, 10)
  const found: { name: string; points: LonLat[]; tricky: boolean; m: Measure }[] = []
  for (const [i, { name, at }] of likely.entries()) {
    onStep(`Vérification d’un itinéraire (${i + 1} sur ${likely.length})…`)
    try {
      const { points, tricky } = await loadRoute(name, at)
      const light = simplify(points)
      if (!fresh(light, req.seen)) continue
      found.push({ name, tricky, points: light, m: await measure([...light, ...light.toReversed().slice(1)], 'ski', signal) })
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
    }
  }
  const best = found.filter((f) => f.m.up > 100 && gap(f.m) < 0.45).sort((a, b) => gap(a.m) - gap(b.m)).slice(0, 6)
  if (!best.length) throw new Error('Aucun itinéraire d’hiver connu de cette durée dans le secteur. Change la durée, le départ ou le temps de route.')
  const drives = req.drive ? await driveTimes(req.from, best.map((b) => b.points[0]), signal) : []
  const out: Proposal[] = []
  for (const [i, { name, points, tricky, m }] of best.entries())
    out.push({
      name,
      plan: outAndBack(straight(points)),
      routes: [],
      track: [...points, ...points.toReversed().slice(1)],
      total: m,
      days: [],
      nights: [],
      paved: null,
      trail: null,
      origin: 'known',
      date: req.date,
      drive: drives[i] ?? null,
      remarks: ['Choisi pour sa durée, sans tenir compte du risque d’avalanche : lis la vigilance neige avant de décider.', tricky && 'Passage délicat signalé (glissade dangereuse, crevasses, séracs…).'].filter((r) => r !== false),
    })
  return closeEnough(out, req.drive)
}
