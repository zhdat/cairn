import { distance, type LonLat, type Sample } from './geo'
import { clock, type Plan } from './schedule'
import { SPORTS, type Sport } from './sport'
import { parisTime } from './sun'

/** Textes à envoyer : position aux secours, et sortie prévue à un proche. */
export const degrees = ([lon, lat]: LonLat) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`
const link = ([lon, lat]: LonLat) => `https://www.google.com/maps?q=${lat.toFixed(5)},${lon.toFixed(5)}`
/** Heure à la minute : aux secours, un arrondi tromperait. */
export const exact = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ')

export type Here = { at: LonLat; accuracy: number; time: number; /** Altitude du GPS. */ ele?: number | null }
/** Altitude : celle de la carte si la trace passe tout près, sinon celle du GPS, moins sûre. */
export function heightAt(here: Here, line: Sample[] = []): number | null {
  let [best, away] = [null as number | null, 50]
  for (const p of line) {
    const d = distance([p.lon, p.lat], here.at)
    if (d < away && p.ele !== null) [best, away] = [p.ele, d]
  }
  return best ?? here.ele ?? null
}
export function sosText(here: Here, ele: number | null): string {
  return `URGENCE. J'ai besoin de secours. Ma position à ${exact(here.time)} : ${degrees(here.at)} (à ${Math.max(1, Math.round(here.accuracy))} m près)${ele === null ? '' : `, altitude environ ${Math.round(ele / 10) * 10} m`}. ${link(here.at)}`
}
/** Ouvre l'application de messages, sur iPhone comme sur Android. */
export const sms = (to: string, text: string) => `sms:${to}?&body=${encodeURIComponent(text)}`

const date = (t: number) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
/** Valeur d'un champ date et heure, en heure française. */
export const field = (t: number) => new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T').slice(0, 16)
export const readField = (v: string) => parisTime(v.slice(0, 10), Number(v.slice(11, 13)) * 60 + Number(v.slice(14, 16)))
/** Deux heures après l'arrivée prévue, à la demi-heure suivante. */
export const alarmFor = (p: Plan) => Math.ceil((p.end + 2 * 3600_000) / 1800_000) * 1800_000

export function outingText({ name, sport, line, start, plan, alarm, note, others = [] }: { name: string; sport: Sport; line: Sample[]; /** AAAA-MM-JJTHH:MM. */ start: string; plan: Plan | null; alarm: number; note: string; /** Autres itinéraires prêts pour le même jour. */ others?: { name: string; line: Sample[] }[] }): string {
  const begin = readField(start)
  const high = line.reduce((a, b) => ((b.ele ?? -Infinity) > (a.ele ?? -Infinity) ? b : a))
  return [
    `Je pars en sortie (${SPORTS[sport].label.toLowerCase()}) : ${name.trim() || 'sans nom'}, ${(line.at(-1)!.d / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km${high.ele === null ? '' : `, point haut ${Math.round(high.ele)} m`}.`,
    `Départ : ${date(begin)} vers ${clock(begin)}, ici : ${link([line[0].lon, line[0].lat])}`,
    high.ele !== null && `Point haut : ${link([high.lon, high.lat])}`,
    plan && `Retour prévu vers ${clock(plan.end)}.`,
    ...others.map((o) => `Si je change de plan : ${o.name.trim() || 'sans nom'}, au départ de ${link([o.line[0].lon, o.line[0].lat])}`),
    note.trim(),
    `Sans nouvelles de moi ${date(alarm)} à ${clock(alarm)}, essaie de m'appeler, puis appelle le 112 et donne ce message.`,
  ].filter(Boolean).join('\n').replaceAll('\u00a0', ' ')
}
