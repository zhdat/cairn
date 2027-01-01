import { inside, wintry, type Polygons } from './areas'
import { comma, EACH, guessed, measure, ratio, reliefGap, sized, strict } from './fit'
import type { LonLat } from './geo'
import { common, fresh, joined, toPlan } from './pieces'
import type { Measure, Proposal, Request } from './proposal'
import { racesNear } from './races'
import { outAndBack } from './route'
import { closeEnough, driveTimes } from './routing'
import { sightsIn, suits, type Sight } from './sights'
import { SPORTS } from './sport'
import { gapTo, missed } from './via'

/** Parcours de trail publiés par d'autres, mesurés comme les nôtres. */
export async function races(req: Request, within: Promise<Polygons> | null, signal: AbortSignal): Promise<Proposal[]> {
  const { sport, from, goal, relief, loop, seen, mood = 'any', via = [] } = req
  const reach = await within
  const metres = guessed(req) / (loop ? 1 : 2)
  // Pour une durée, la distance n'est qu'une supposition : on en mesure de plus variées.
  const found = await racesNear({ from, inReach: reach && ((p) => inside(p, reach)), metres, spread: strict(goal) ? 0.25 : 0.6 }, loop, 10, signal)
  const off = (m: Measure) => Math.abs(Math.log(ratio(goal, m)))
  const measured: ((typeof found)[number] & { way: LonLat[]; m: Measure })[] = []
  // Une à la fois : l'altimétrie de l'IGN refuse les rafales, et les sentiers assemblés s'en servent en même temps.
  for (const r of found) {
    const track = loop ? r.track : joined([r.track, r.track.toReversed()])
    if (!fresh(track, seen) || via.some((v) => gapTo(track, v.at) > 100)) continue
    try {
      measured.push({ ...r, track, way: r.track, m: await measure(track, sport, signal) })
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
    }
  }
  const best = measured.filter((r) => off(r.m) < 0.25 && reliefGap(relief, sport, r.m) < 0.3).sort((a, b) => off(a.m) - off(b.m))
  const kept: ((typeof best)[number] & { sights: Sight[] })[] = []
  for (const r of best) {
    if (kept.length >= EACH) break
    // Le même parcours est parfois publié par deux sources.
    if (kept.some((k) => k.name === r.name || common(r.track, k.track) >= 0.7)) continue
    const [xs, ys] = [r.way.map((p) => p[0]), r.way.map((p) => p[1])]
    const [low, high] = [(v: number[]) => v.reduce((a, b) => Math.min(a, b)), (v: number[]) => v.reduce((a, b) => Math.max(a, b))]
    const all = await sightsIn([low(xs), low(ys), high(xs), high(ys)], () => null, signal).catch((e) => (signal.throwIfAborted(), console.error(e), [] as Sight[]))
    const sights = all.filter((s) => gapTo(r.way, s.at) < 70).sort((a, b) => b.weight - a.weight)
    // Les crêtes ne sont pas mesurées ici : dans le doute, le parcours reste.
    if (mood === 'ridge' || suits({ sights, ridge: 0, value: 0, peak: 0 }, mood)) kept.push({ ...r, sights })
  }
  const drives = req.drive ? await driveTimes(from, kept.map((r) => r.way[0]), signal) : []
  return closeEnough(kept.map((r, i): Proposal => {
    const count = Math.min(4, r.way.length - 1)
    const marks = Array.from({ length: count + 1 }, (_, k) => Math.round((k * (r.way.length - 1)) / count))
    const built = toPlan(marks.slice(1).map((to, k) => r.way.slice(marks[k], to + 1)), SPORTS[sport].network)
    return {
      ...(loop ? built : { ...built, plan: outAndBack(built.plan), track: joined([built.track, built.track.toReversed()]) }),
      name: r.name, total: r.m, days: [], nights: [], paved: null, origin: 'known', trail: null, date: req.date, drive: drives[i] ?? null, sights: r.sights, place: r.by,
      remarks: [
        ...sized(goal, ratio(goal, r.m)),
        !req.drive && r.away > 150 && `Le parcours commence à ${comma(r.away / 1000)} km de ton départ, à vol d’oiseau.`,
        r.m.top !== null && r.m.top > 1800 && wintry(req.date) && `Monte à ${Math.round(r.m.top)} m : neige probable à cette date.`,
        ...missed(r.track, via),
      ].filter((x) => x !== false),
    }
  }), req.drive)
}
