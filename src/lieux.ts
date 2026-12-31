import type { Lieu, Match } from '../server/lieux'

export type { Lieu, Match }

export async function fetchCaves(signal: AbortSignal): Promise<Lieu[]> {
  // Au tout premier appel, le serveur demande la liste nationale à Overpass.
  const res = await fetch('/api/lieux/grottes', { signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]) })
  if (!res.ok) throw new Error(`Grottes : HTTP ${res.status}`)
  return res.json()
}

/** Cols, sommets et grottes d'OpenStreetMap. Un complément : en cas de panne, la recherche de l'IGN suffit. */
export async function matchLieux(q: string): Promise<Match[]> {
  try {
    const res = await fetch(`/api/lieux/cherche/${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(4000) })
    const found: unknown = res.ok ? await res.json() : []
    return Array.isArray(found) ? found : []
  } catch (e) {
    console.error(e)
    return []
  }
}
