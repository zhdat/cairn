import type { Webcam } from '../server/webcams'

export type { Webcam }

export async function fetchWebcams(signal: AbortSignal): Promise<Webcam[]> {
  // Au tout premier appel, le serveur doit lire quelque 200 fiches.
  const res = await fetch('/api/webcams', { signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]) })
  if (!res.ok) throw new Error(`Webcams : HTTP ${res.status}`)
  return res.json()
}
