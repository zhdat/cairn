import type { Trip } from './trip'
import type { LonLat } from './geo'
import { toGpx } from './gpx'

const TYPE = 'application/gpx+xml'
/** Nom de fichier accepté par tous les systèmes. */
export const fileName = (title: string) => `${title.replace(/[\\/:*?"<>|]+/g, '-')}.gpx`

export const download = (title: string, gpx: string) => save(fileName(title), gpx, TYPE)
export function save(file: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = file
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Propose la trace aux applications du téléphone (Garmin Connect, Coros…). Chrome n'accepte pas les GPX et ne le dit
 * qu'au moment du partage : le fichier est alors téléchargé.
 */
export async function toWatch({ name, line, guide }: Pick<Trip, 'name' | 'line' | 'guide'>, more: { name: string; at: LonLat }[] = []): Promise<'shared' | 'cancelled' | 'saved'> {
  const title = name.trim() || 'Trace'
  const gpx = toGpx(title, line, [...(guide?.marks.map((m) => ({ name: m.text, at: m.aside ?? m.at })) ?? []), ...more])
  const files = [new File([gpx], fileName(title), { type: TYPE })]
  if (navigator.canShare?.({ files }))
    try {
      await navigator.share({ files })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  download(title, gpx)
  return 'saved'
}
