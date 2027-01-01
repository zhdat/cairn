import type { LonLat } from './geo'
import type { Guide } from './guide'
import { cleanWrong, type Wrong } from './oneway'
import { isBack } from './schedule'
import { isPace, SPORTS, type Pace, type Sport } from './sport'
import { newKey, open, seal } from './vault'

export type Trace = { name: string; points: LonLat[]; guide?: Guide; sport?: Sport; /** Retour au plus tard, HH:MM. */ back?: string; /** Rythme de la personne pour ce sport. */ pace?: Pace; /** Contresens à vélo. */ wrong?: Wrong }

export const isLonLat = (p: unknown): p is LonLat => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85
/** Carnet de route ; ignoré s'il n'a pas la forme attendue. */
function cleanGuide(g: Partial<Guide> | undefined): Guide | undefined {
  if (!Array.isArray(g?.marks) || !Array.isArray(g.tips) || g.marks.length > 500 || g.tips.length > 30) return undefined
  const ok = g.tips.every((t) => typeof t === 'string') && g.marks.every((m) => m && Number.isFinite(m.d) && isLonLat(m.at) && typeof m.text === 'string' && ['park', 'path', 'turn', 'sight', 'night', 'end'].includes(m.kind))
  return ok ? { marks: g.marks.map(({ d, at, kind, text, aside }) => ({ d, at, kind, text: text.slice(0, 300), ...(isLonLat(aside) && { aside }) })), tips: g.tips.map((t) => t.slice(0, 500)) } : undefined
}

/** Ne garde que ce qui est attendu : le nom, des coordonnées valides, le sport, l'heure de retour et le carnet de route. */
export function clean(value: unknown): Trace | null {
  try {
    const { name, points, guide, sport, back, pace, wrong } = value as Trace
    if (typeof name !== 'string' || !Array.isArray(points) || points.length < 2) return null
    const extra = cleanGuide(guide)
    const against = cleanWrong(wrong)
    return points.every(isLonLat) ? { name: name.slice(0, 200), points, ...(extra && { guide: extra }), ...(typeof sport === 'string' && Object.hasOwn(SPORTS, sport) && { sport }), ...(isBack(back) && { back }), ...(isPace(pace) && { pace: { factor: pace.factor, hours: pace.hours } }), ...(against && { wrong: against }) } : null
  } catch {
    return null
  }
}

/** Dépose la trace chiffrée sur le serveur, pour une journée, et renvoie l'adresse à mettre dans le QR code, clé comprise. */
export async function sendTrace({ name, points, guide, sport, back, pace, wrong }: Trace, signal: AbortSignal): Promise<string> {
  const key = newKey()
  const body = await seal(key, { name, points: points.map((p) => p.map((v) => Number(v.toFixed(6)))), guide, sport, back, pace, wrong }, 'transfert')
  const res = await fetch('/api/transfer', { method: 'POST', body, signal })
  if (!res.ok) throw new Error(res.status === 413 ? 'Trace trop longue pour être envoyée ainsi : exporte-la en GPX.' : "La trace n'a pas pu être envoyée.")
  // Après le « # », rien n'est envoyé au serveur par le navigateur.
  return `${location.origin}/carte#sortie=${(await res.json()).id}.${key}`
}

/** Code et clé contenus dans une adresse lue ; null si elle ne vient pas de Cairn. */
export const codeIn = (text: string): string | null => /#sortie=([a-z0-9]{12}\.[\w-]{43})$/.exec(text)?.[1] ?? null

export async function receiveTrace(code: string): Promise<Trace> {
  const [id, key] = code.split('.')
  const res = await fetch(`/api/transfer/${id}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (!res) throw new Error('Pas de réseau : la trace ne peut pas être reçue.')
  if (res.status === 404) throw new Error("Ce code a expiré. Affiche-en un nouveau sur l'ordinateur.")
  const trace = res.ok ? clean(await open(key, (await res.json()).data, 'transfert').catch(() => null)) : null
  if (!trace) throw new Error("La trace n'a pas pu être reçue. Réessaie.")
  return trace
}
