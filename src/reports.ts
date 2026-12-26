import type { Kind, Report } from '../server/reports'
import { call, Failure, signedIn } from './account'
import type { LonLat, Sample } from './geo'
import type { Verdict } from './method'
import { encode, random } from './vault'

export type { Kind, Report }

/**
 * Signalements du terrain, écrits par les utilisateurs et visibles par tous. Un danger signalé rend le verdict plus sévère, jamais
 * plus favorable : ni un manque de neige, ni l'absence de signalement ne veulent dire que c'est sûr.
 * `days` : durée pendant laquelle il compte, après la dernière observation. Choisie ici, sans autre preuve que le bon sens.
 */
export const REPORTS: Record<Kind, { label: string; danger: boolean; days: number }> = {
  avalanche: { label: 'Avalanche ou coulée récente', danger: true, days: 5 },
  unstable: { label: 'Neige instable : plaque, fissures, « woumf »', danger: true, days: 5 },
  wet: { label: 'Neige très humide', danger: true, days: 3 },
  ice: { label: 'Neige dure ou glace', danger: true, days: 3 },
  cornice: { label: 'Corniche', danger: true, days: 14 },
  rocks: { label: 'Chutes de pierres', danger: true, days: 30 },
  blocked: { label: 'Passage coupé ou dangereux', danger: true, days: 30 },
  bare: { label: 'Manque de neige', danger: false, days: 7 },
  other: { label: 'Autre information', danger: false, days: 7 },
}
export const REPORT_COLOR = '#7a4100'
/** Un signalement vaut pour la trace à moins de cette distance (m) : le point est posé à la main, ou au GPS. */
export const NEAR = 100

const DAY = 24 * 3600_000
/** Plusieurs personnes disent que c'est fini, et elles sont plus nombreuses que celles qui confirment. */
export const over = (r: Report) => r.gone >= 2 && r.gone > r.yes
/** Compte encore à cette date (AAAA-MM-JJ…) ? */
export const active = (r: Report, date: string) => !over(r) && Date.parse(date.slice(0, 10)) - Date.parse(r.seen) <= REPORTS[r.kind].days * DAY

export type Meeting = { report: Report; /** Points de la trace concernés. */ hits: number[]; /** Le plus proche. */ i: number; away: number }
/** Signalements encore valables que la trace approche, dans l'ordre du parcours. */
export function meetings(line: Pick<Sample, 'lon' | 'lat'>[], reports: Report[], date: string): Meeting[] {
  if (!line.length) return []
  const box = line.reduce((b, p) => [Math.min(b[0], p.lon), Math.min(b[1], p.lat), Math.max(b[2], p.lon), Math.max(b[3], p.lat)], [Infinity, Infinity, -Infinity, -Infinity])
  const pad = 0.003
  return reports
    .filter((r) => active(r, date) && r.lon >= box[0] - pad && r.lon <= box[2] + pad && r.lat >= box[1] - pad && r.lat <= box[3] + pad)
    .flatMap((report) => {
      const ky = 111_195
      const kx = ky * Math.cos((report.lat * Math.PI) / 180)
      const at = (i: number) => [(line[i].lon - report.lon) * kx, (line[i].lat - report.lat) * ky]
      const hits = new Set<number>()
      let [i, away] = [0, Infinity]
      const take = (k: number, d: number) => {
        if (d <= NEAR) hits.add(k)
        if (d < away) [i, away] = [k, d]
      }
      line.forEach((_, k) => {
        const [bx, by] = at(k)
        take(k, Math.hypot(bx, by))
        if (!k) return
        // Entre deux points espacés, la trace peut passer tout près du signalement.
        const [ax, ay] = at(k - 1)
        const [dx, dy] = [bx - ax, by - ay]
        const t = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
        const d = Math.hypot(ax + t * dx, ay + t * dy)
        take(t < 0.5 ? k - 1 : k, d)
      })
      return hits.size ? [{ report, hits: [...hits].sort((a, b) => a - b), i, away }] : []
    })
    .sort((a, b) => a.i - b.i)
}

const LOW: Verdict[] = ['ok', 'far']
/** Verdict de la méthode, aggravé par les dangers signalés. Un point hors limites, ou impossible à juger, le reste. */
export function withReports(verdicts: Verdict[], met: Meeting[]): Verdict[] {
  const hit = new Set(met.flatMap((m) => (REPORTS[m.report.kind].danger ? m.hits : [])))
  return hit.size ? verdicts.map((v, i) => (hit.has(i) && LOW.includes(v) ? 'reported' : v)) : verdicts
}
export const dangers = (met: Meeting[]) => met.filter((m) => REPORTS[m.report.kind].danger).length

export async function fetchReports(): Promise<Report[]> {
  try {
    return await call<Report[]>('GET', 'reports')
  } catch (e) {
    // Site sans comptes : il n'y a pas de signalements du tout.
    if (e instanceof Failure && e.status === 503) return []
    throw e
  }
}

export type Draft = Pick<Report, 'kind' | 'lat' | 'lon' | 'day' | 'text'>
type Waiting = Draft & { id: string }
const OUTBOX = 'cairn.reports'
export function waiting(): Waiting[] {
  try {
    const all = JSON.parse(localStorage.getItem(OUTBOX) ?? '[]')
    return Array.isArray(all) ? all : []
  } catch {
    return []
  }
}
const keep = (all: Waiting[]) => (all.length ? localStorage.setItem(OUTBOX, JSON.stringify(all)) : localStorage.removeItem(OUTBOX))

/** Publie, ou garde le signalement sur l'appareil quand il n'y a pas de réseau, ce qui est courant en montagne. */
export async function publish(draft: Draft): Promise<'sent' | 'waiting'> {
  const one = { ...draft, id: encode(random(16)) }
  try {
    await call('PUT', `reports/${one.id}`, draft)
    return 'sent'
  } catch (e) {
    if (!(e instanceof Failure) || e.status !== 0) throw e
    // L'identifiant est gardé : si le serveur l'avait bien reçu, le second envoi ne crée pas de doublon.
    keep([...waiting(), one])
    return 'waiting'
  }
}
let sending = false
/** Envoie ce qui attendait. Un signalement refusé pour de bon est abandonné, et son motif renvoyé. */
export async function flush(): Promise<{ sent: number; refused: string | null }> {
  let [sent, refused]: [number, string | null] = [0, null]
  if (sending || !signedIn()) return { sent, refused }
  sending = true
  try {
    for (const { id, ...draft } of waiting()) {
      try {
        await call('PUT', `reports/${id}`, draft)
        sent++
      } catch (e) {
        const status = e instanceof Failure ? e.status : 0
        // Réseau, connexion, limite ou panne : il pourra partir plus tard.
        if (![400, 409].includes(status)) break
        refused = (e as Error).message
      }
      keep(waiting().filter((w) => w.id !== id))
    }
  } finally {
    sending = false
  }
  return { sent, refused }
}

export const vote = (id: string, gone: boolean) => call('PUT', `reports/${id}/vote`, { gone })
export const flag = (id: string) => call('PUT', `reports/${id}/flag`, {})
export const removeReport = (id: string) => call('DELETE', `reports/${id}`)

/** Triangle pour un danger, rond pour une information : la forme se lit sans la couleur. */
export function reportIcon(danger: boolean): ImageData {
  const ctx = Object.assign(document.createElement('canvas'), { width: 60, height: 56 }).getContext('2d')!
  ctx.lineJoin = 'round'
  const shape = () => {
    ctx.beginPath()
    if (danger) (ctx.moveTo(30, 10), ctx.lineTo(51, 46), ctx.lineTo(9, 46), ctx.closePath())
    else ctx.arc(30, 28, 17, 0, 2 * Math.PI)
  }
  shape()
  Object.assign(ctx, { strokeStyle: '#fff', lineWidth: 16 })
  ctx.stroke()
  shape()
  Object.assign(ctx, { strokeStyle: danger ? REPORT_COLOR : '#46596a', fillStyle: danger ? REPORT_COLOR : '#46596a', lineWidth: 7 })
  ctx.stroke()
  ctx.fill()
  ctx.fillStyle = '#fff'
  if (danger) (ctx.fillRect(27, 20, 6, 15), ctx.fillRect(27, 39, 6, 6))
  else (ctx.fillRect(27, 18, 6, 6), ctx.fillRect(27, 27, 6, 13))
  return ctx.getImageData(0, 0, 60, 56)
}
export const reportFeatures = (reports: Report[], date: string): GeoJSON.Feature[] =>
  reports.map((r) => ({
    type: 'Feature',
    properties: { id: r.id, icon: REPORTS[r.kind].danger ? 'danger-mark' : 'info-mark', on: active(r, date), rank: (active(r, date) ? 2 : 0) + (REPORTS[r.kind].danger ? 1 : 0) },
    geometry: { type: 'Point', coordinates: [r.lon, r.lat] satisfies LonLat },
  }))
/** Commun à l'ordinateur et au téléphone. Un signalement ancien reste visible, en transparence. */
export const REPORT_LAYER = {
  id: 'reports',
  type: 'symbol' as const,
  source: 'reports',
  layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['get', 'rank'] },
  paint: { 'icon-opacity': ['case', ['get', 'on'], 1, 0.45] },
}
