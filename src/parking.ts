import type { Park } from '../server/chemins'
import { around, spots, type Spot } from './areas'
import { sideOf } from './camp'
import type { Proposal } from './generate'
import { distance, length, type LonLat } from './geo'
import type { Guide, Mark } from './guide'
import { link, loadNetwork, nearest, type Network } from './trails'

/**
 * Où laisser la voiture : un parking ou des places de bord de route connus, publics, et reliés à pied au départ.
 * Le relief seul ne suffit pas à en deviner d'autres : essayé, il confond un pré plat et un bas-côté deux fois sur trois.
 */

export type Lot = Spot & { side: boolean; fee: boolean | null; places: number | null; /** Présent dans OpenStreetMap, sans restriction d'accès. */ sure: boolean }

const SAME = 80
/** Parkings ouverts à tous. OpenStreetMap dit lesquels sont privés : il écarte aussi leur double de l'IGN. */
export function lots(parks: Park[], ign: Spot[]): Lot[] {
  const osm = parks.map((p) => ({ ...p, at: p.at.map((v) => v / 1e6) as LonLat }))
  const near = (at: LonLat) => osm.filter((p) => distance(p.at, at) < SAME)
  return [
    ...osm.filter((p) => !p.closed).map((p): Lot => ({
      kind: 'parking', at: p.at, name: p.name ?? '', main: !!p.wild || ign.some((s) => s.main && distance(s.at, p.at) < SAME),
      side: !!p.side, fee: p.fee ?? null, places: p.places ?? null, sure: true,
    })),
    ...ign.filter((s) => !near(s.at).length).map((s): Lot => ({ ...s, side: false, fee: null, places: null, sure: false })),
  ]
}

/** `walk` : mètres à pied jusqu'au départ. */
export type Parked = { at: LonLat; walk: number; side: string; lot: Lot }

/** Le parking le plus commode : près à pied, par de vrais chemins, et public de façon sûre. */
export function closestLot(net: Network, start: LonLat, all: Lot[]): Parked | null {
  const door = nearest(net, start, 40, { road: true })
  const found = all.map((lot) => ({ lot, straight: distance(lot.at, start) })).filter((l) => l.straight < 800).sort((a, b) => a.straight - b.straight).slice(0, 8)
    .flatMap(({ lot, straight }) => {
      const side = sideOf(lot.at, start)
      if (straight < 60) return [{ at: lot.at, walk: straight, side, lot }]
      const from = nearest(net, lot.at, 150, { road: true })
      if (door === null || from === null) return []
      const way = from === door ? 0 : link(net, [from, door], 1200)
      if (way === null) return []
      const walk = distance(lot.at, net.nodes[from]) + (way ? length(way.legs[0]) : 0)
      return walk > 1000 ? [] : [{ at: lot.at, walk, side, lot }]
    })
  const cost = (p: Parked) => p.walk + (p.lot.sure ? 0 : 150) + (p.lot.fee ? 100 : 0)
  return found.sort((a, b) => cost(a) - cost(b))[0] ?? null
}

const round = (m: number) => Math.max(10, Math.round(m / 10) * 10)
export function parkText({ walk, side, lot }: Parked, nights = 0): string {
  const next = walk < 40 ? 'Le départ est juste à côté.' : `Rejoins le départ à pied : environ ${round(walk)} m, ${side}.`
  const stay = nights ? ` La voiture y reste ${nights} nuit${nights > 1 ? 's' : ''} : vérifie que c’est permis.` : ''
  const about = [lot.fee === null ? null : lot.fee ? 'payant' : 'gratuit', lot.places && `${lot.places} place${lot.places > 1 ? 's' : ''}`].filter(Boolean).join(', ')
  const where = lot.side ? `sur les places au bord de la route${lot.name && ` « ${lot.name} »`}` : lot.name ? `à « ${lot.name} »` : 'sur le parking'
  return `Gare-toi ${where}${about && ` (${about})`}. ${lot.sure ? '' : 'Accès public à vérifier sur place. '}${next}${stay}`
}

/** Ajoute l'endroit où se garer en tête du carnet, qu'on crée au besoin. */
export function withPark(guide: Guide | undefined, start: LonLat, parked: Parked, nights = 0): Guide {
  const mark: Mark = { d: 0, at: start, kind: 'park', text: parkText(parked, nights), aside: parked.at }
  return { tips: guide?.tips ?? [], marks: [mark, ...(guide?.marks ?? [])] }
}

/** Cherche où se garer pour chaque proposition. En voiture, un départ sans parking connu passe après, ou disparaît s'il y a assez de choix. */
export async function addParking(found: Proposal[], driving: boolean, signal: AbortSignal): Promise<Proposal[]> {
  const all = await Promise.all(found.map(async (p) => {
    const start = p.track[0]
    try {
      const [net, ign] = await Promise.all([loadNetwork(start, 1200, signal), spots('parking', around(start, 900), signal)])
      const parked = closestLot(net, start, lots(net.parks, ign))
      if (parked) return { p: { ...p, guide: withPark(p.guide, start, parked, p.nights.length) }, rank: 0 }
      return { p: driving ? { ...p, remarks: [...p.remarks, 'Aucun stationnement connu près du départ : regarde la vue aérienne avant de partir.'] } : p, rank: driving ? 1 : 0 }
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
      return { p: driving ? { ...p, remarks: [...p.remarks, 'Le stationnement au départ n’a pas pu être vérifié.'] } : p, rank: 0 }
    }
  }))
  const good = all.filter((x) => x.rank === 0)
  return (good.length >= 3 ? good : all.toSorted((a, b) => a.rank - b.rank)).map((x) => x.p)
}
