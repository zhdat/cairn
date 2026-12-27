/**
 * Partie demandée d'un fichier (en-tête Range) : Safari refuse de lire une vidéo sans cela. undefined : fichier entier ; null : hors du fichier.
 * Une demande de plusieurs parties, permise mais inutile ici, reçoit le fichier entier.
 */
export function range(header: string | undefined, size: number): { start: number; end: number } | null | undefined {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? []
  if (!from && !to) return
  // « -500 » : les 500 derniers octets.
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1
  if (from && to && Number(to) < start) return
  return start < size ? { start, end } : null
}
