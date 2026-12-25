import type { LonLat } from './geo'
import type { Guide } from './guide'

export type Trace = { name: string; points: LonLat[]; guide?: Guide }

/** Dépose la trace sur le serveur, pour une journée, et renvoie l'adresse à mettre dans le QR code. */
export async function sendTrace({ name, points, guide }: Trace, signal: AbortSignal): Promise<string> {
  const body = JSON.stringify({ name, points: points.map((p) => p.map((v) => Number(v.toFixed(6)))), guide })
  const res = await fetch('/api/transfer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal })
  if (!res.ok) throw new Error(res.status === 413 ? 'Trace trop longue pour être envoyée ainsi : exporte-la en GPX.' : "La trace n'a pas pu être envoyée.")
  return `${location.origin}/#sortie=${(await res.json()).id}`
}

/** Code contenu dans une adresse lue ; null si elle ne vient pas de Cairn. */
export const codeIn = (text: string): string | null => /#sortie=([a-z0-9]{12})$/.exec(text)?.[1] ?? null

export async function receiveTrace(code: string): Promise<Trace> {
  const res = await fetch(`/api/transfer/${code}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (!res) throw new Error('Pas de réseau : la trace ne peut pas être reçue.')
  if (res.status === 404) throw new Error("Ce code a expiré. Affiche-en un nouveau sur l'ordinateur.")
  if (!res.ok) throw new Error("La trace n'a pas pu être reçue. Réessaie.")
  return res.json()
}
