import { reachable } from './areas'
import { ratio, strict } from './fit'
import { distance } from './geo'
import { common } from './pieces'
import type { Ground, Proposal, Request, Step } from './proposal'
import { races } from './raceOutings'
import { outings } from './roadOutings'
import { skiTours } from './skiOutings'
import type { Sport } from './sport'
import { assembled } from './trailOutings'
import { centre, names } from './via'

/** Création automatique d'itinéraires : plusieurs essais, mesurés pour de vrai, puis les meilleurs. */

/** Sorties calculées sur les sentiers balisés plutôt que par le serveur d'itinéraires. */
export const onTrails = (sport: Sport, ground: Ground) => (sport === 'hike' || sport === 'trail' ? ground !== 'road' : sport === 'run' && ground === 'trail')

/** Sentiers assemblés ici et, en trail, parcours déjà publiés, en tête. */
async function trailsAndRaces(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const within = req.drive ? reachable(req.from, req.drive, signal) : null
  if (req.sport !== 'trail' && req.sport !== 'run') return assembled(req, within, signal, onStep)
  const [known, made] = await Promise.allSettled([races(req, within, signal), assembled(req, within, signal, onStep)])
  signal.throwIfAborted()
  if (known.status === 'rejected') console.error(known.reason)
  const first = known.status === 'fulfilled' ? known.value : []
  if (made.status === 'rejected') {
    if (!first.length) throw made.reason
    console.error(made.reason)
    return first
  }
  const all = [...first, ...made.value.filter((p) => first.every((r) => common(p.track, r.track) < 0.7))]
  if (!strict(req.goal)) return all
  // Une distance précise : avec assez de choix, ce qui s'en écarte trop disparaît.
  const right = all.filter((p) => Math.abs(Math.log(ratio(req.goal, p.total))) < 0.12)
  return right.length >= 3 ? right : all
}

/** À pied, un lieu trop lointain demanderait de charger les sentiers de tout un département. */
function tooSpread({ sport, from, drive, via = [] }: Request): string | null {
  if (!via.length) return null
  const [start, limit] = drive ? [centre(via), sport === 'bike' ? 40_000 : 8000] : [from, sport === 'bike' ? 80_000 : 14_000]
  const far = via.find((v) => distance(start, v.at) > limit)
  if (!far) return null
  return drive ? `${names(via)} : ces lieux sont trop éloignés les uns des autres pour une seule sortie.`
    : `${far.name} est à ${Math.round(distance(start, far.at) / 1000)} km du départ, à vol d’oiseau. Choisis un départ plus proche${sport === 'run' || sport === 'bike' ? '' : ', ou accepte un trajet en voiture'}.`
}

export function createOuting(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const problem = tooSpread(req)
  if (problem) return Promise.reject(new Error(problem))
  return run(req, signal, onStep)
}
export const run = (req: Request, signal: AbortSignal, onStep: Step) => (req.sport === 'ski' ? skiTours : onTrails(req.sport, req.ground) ? trailsAndRaces : outings)(req, signal, onStep)
