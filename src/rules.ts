import { inside, layer, polygonsOf, type Box, type Polygons, type Spot } from './areas'
import { distance, type LonLat } from './geo'

/**
 * Où le bivouac est permis. Principe : une réserve dont la règle n'est pas écrite ici est évitée, jamais supposée libre.
 * Règles relevées sur les sites officiels cités, en décembre 2026 ; elles changent, d'où le lien montré à chaque nuit.
 */
export const CHECKED = 'décembre 2026'

/**
 * `free` : rien de connu ici ; `limited` : permis sous conditions ; `hour` : permis à plus d'une heure de marche des limites et des
 * routes ; `hut` : seulement contre certains refuges ; `no` : interdit ; `unknown` : règle particulière, non vérifiée.
 */
export type Status = 'free' | 'limited' | 'hour' | 'hut' | 'no' | 'unknown'
export type Rule = { status: Status; where: string; text: string; link?: string }
export type Area = { id: string; name: string; polygons: Polygons }

type Known = Omit<Rule, 'where'> & {
  /** Refuges concernés, pour `hut`. */
  huts?: RegExp
  /** Période (MM-JJ) où la règle change. */
  except?: { from: string; to: string; status: Status; text: string }
  /** Hors de cette période, c'est interdit. */
  only?: { from: string; to: string }
}
const HOUR = 'De 19 h à 9 h, une seule nuit, petite tente, à plus d’une heure de marche des limites du parc et de toute route. Pas de feu.'
const RULES: Record<string, Known> = {
  FR3300001: {
    status: 'hut',
    text: 'Seulement sur l’aire du refuge, quand il est gardé, de 19 h à 8 h. Réservation obligatoire auprès du refuge.',
    link: 'https://www.vanoise-parcnational.fr/votre-visite/preparer-sa-visite/refuges-et-bivouac/le-bivouac-en-vanoise',
    // Le col de la Vanoise est cité par une brochure et exclu par une page du parc : laissé de côté.
    huts: /arpont|palet|femma|fours|leisse|martin|org[eè]re|plaisance|plan du lac|prariond|rosuel|turia|valette|vallonbrun|carro|aussois|mont.?pourri|dent parrach|entre.le.lac|entre.deux.eaux|gli[eè]re|lac blanc|merlet/i,
    only: { from: '06-15', to: '09-15' },
  },
  FR3300005: { status: 'hour', text: HOUR, link: 'https://www.ecrins-parcnational.fr/bivouac' },
  FR3300006: { status: 'hour', text: HOUR, link: 'https://mercantour-parcnational.fr/votre-visite/preparer-sa-visite/les-activites-de-pleine-nature' },
  FR3300003: { status: 'hour', text: HOUR, link: 'https://pyrenees-parcnational.fr/votre-visite/preparer-sa-visite/ou-dormir/bivouac' },
  FR3300011: {
    status: 'limited',
    text: 'Petite tente près des chemins, d’environ une heure avant le coucher du soleil à une heure après son lever. Pas de feu.',
    link: 'https://forets-parcnational.fr/votre-visite/la-reglementation/la-reglementation-du-coeur',
  },
  FR3300010: { status: 'no', text: 'Bivouac interdit.', link: 'https://www.calanques-parcnational.fr' },
  FR3300002: { status: 'no', text: 'Bivouac interdit.', link: 'https://www.portcros-parcnational.fr' },
  FR3600074: { status: 'limited', text: 'De 17 h à 9 h, si possible près des cabanes. Pas de feu dehors.', link: 'https://www.parc-du-vercors.fr/RNNHPV' },
  FR3600136: {
    status: 'limited',
    text: 'Tente tolérée du coucher au lever du soleil seulement. Pas de feu.',
    link: 'https://www.parc-chartreuse.net/reserve-naturelle-des-hauts-de-chartreuse/reglementation-mode-demploi/',
    except: { from: '07-01', to: '08-31', status: 'no', text: 'Bivouac sous tente interdit en juillet et en août.' },
  },
  // Aires délimitées et réservées : leur emplacement exact n'est pas dans nos données.
  FR3600038: { status: 'no', text: 'Seulement sur des aires réservées d’avance.', link: 'https://www.cen-haute-savoie.org/reserves-naturelles/contamines-montjoie/' },
  ...Object.fromEntries(
    ['FR3600018', 'FR3600103', 'FR3600107'].map((id) => [id, { status: 'no', text: 'Seulement sur des aires réservées d’avance en été.', link: 'https://haute-savoie.gouv.fr/Actions-de-l-Etat/Vos-loisirs/Montagne-en-ete/Bivouac-et-baignade-dans-les-reserves-naturelles' }] as const),
  ),
  FR3600004: { status: 'no', text: 'Seulement sur les aires d’Orédon et d’Aubert.', link: 'https://pyrenees-parcnational.fr/votre-visite/preparer-sa-visite/ou-dormir/bivouac' },
  FR8000012: { status: 'hut', text: 'Seulement sur l’aire d’un refuge, avec réservation. À confirmer auprès du parc.', link: 'https://www.pnr.corsica', huts: /./, only: { from: '06-01', to: '09-30' } },
}

/** Lieux précis fermés, ou réservés à des aires délimitées, en plus des règles ci-dessus. */
const CLOSED: { at: LonLat; km: number; /** Lacs concernés dans ce rayon, à moins de 900 m ; sans nom, tout le rayon. */ lakes?: RegExp; rule: Rule }[] = [
  { at: [6.08, 44.96], km: 8, lakes: /muzelle|lauvitel/i, rule: { status: 'no', where: 'Lacs de la Muzelle et du Lauvitel', text: 'Seulement sur les aires délimitées.', link: 'https://www.ecrins-parcnational.fr/bivouac' } },
  { at: [5.95, 45.12], km: 12, lakes: /merlat|claret|achard/i, rule: { status: 'no', where: 'Lacs Merlat, Claret et Achard', text: 'Bivouac interdit par arrêté municipal (toute l’année ou en saison).', link: 'https://belledonne.n2000.fr/comment-agir/les-outils-natura-2000-pour-la-preservtion-de-la-biodiversite' } },
  { at: [7.44, 44.07], km: 5, rule: { status: 'no', where: 'Merveilles et Fontanalba', text: 'Seulement sur les aires des deux refuges.', link: 'https://mercantour-parcnational.fr' } },
  { at: [6.71, 44.23], km: 2.5, rule: { status: 'unknown', where: 'Lac d’Allos', text: 'Règle locale non vérifiée.' } },
  { at: [-0.49, 42.85], km: 4, lakes: /gentau/i, rule: { status: 'unknown', where: 'Lac Gentau', text: 'Une partie des rives est fermée.' } },
  { at: [5.92, 45.04], km: 6, rule: { status: 'unknown', where: 'Plateau du Taillefer', text: 'Bivouac limité à des zones délimitées.' } },
]

export const ALLOWED: Status[] = ['free', 'limited', 'hour', 'hut']
const FREE: Rule = {
  status: 'free',
  where: 'Hors réserve et cœur de parc',
  text: 'Aucune interdiction connue ici. Un arrêté municipal ou le propriétaire peut s’y opposer : demande en mairie. En général de 19 h à 9 h.',
}

const PROTECTED = ['patrinat_pn2:pn', 'patrinat_rnn:rnn', 'patrinat_rnr:rnr', 'patrinat_rnc:pnm', 'patrinat_rb:rb', 'patrinat_ripn:ripn', 'patrinat_apb:apb', 'patrinat_pnr:pnr']
/** Espaces protégés du secteur. Une couche manquante fait tout échouer : mieux vaut ne rien proposer que se tromper. */
export async function protectedAreas(box: Box, signal: AbortSignal): Promise<Area[]> {
  const all = await Promise.all(PROTECTED.map((type) => layer(type, box, signal, { whole: true })))
  return all.flat().flatMap(({ properties: p, geometry }) => {
    const [id, name] = [String(p.id_mnhn ?? ''), String(p.nom_site ?? 'Espace protégé')]
    // Aire d'adhésion d'un parc national, parc régional : le droit commun s'y applique, sauf en Corse.
    if (id.startsWith('FR34') || (id.startsWith('FR80') && !RULES[id])) return []
    return [{ id, name, polygons: polygonsOf(geometry) }]
  })
}

const within = (date: string, { from, to }: { from: string; to: string }) => date.slice(5) >= from && date.slice(5) <= to
const SEVERITY: Status[] = ['free', 'limited', 'hour', 'hut', 'unknown', 'no']

/** Règle la plus stricte à cet endroit et à cette date (AAAA-MM-JJ). `places` : lacs et refuges des environs. */
export function ruleAt(at: LonLat, date: string, areas: Area[], places: Spot[]): Rule {
  const rules: Rule[] = [FREE]
  for (const c of CLOSED) {
    if (distance(at, c.at) > c.km * 1000) continue
    if (!c.lakes || places.some((s) => s.kind === 'lake' && c.lakes!.test(s.name) && distance(s.at, at) < 900)) rules.push(c.rule)
  }
  for (const a of areas) {
    if (!inside(at, a.polygons)) continue
    const known = RULES[a.id]
    if (!known) {
      rules.push({ status: 'unknown', where: a.name, text: 'Espace protégé dont la règle n’est pas connue de Cairn.' })
      continue
    }
    const { huts, except, only, status, text, link } = known
    const rule = (s: Status, t: string) => rules.push({ status: s, where: a.name, text: t, link })
    if (except && within(date, except)) rule(except.status, except.text)
    else if (only && !within(date, only)) rule('no', 'Interdit hors de la saison où les refuges sont gardés.')
    else if (huts && !places.some((s) => s.kind === 'hut' && s.main && huts.test(s.name) && distance(s.at, at) < 250)) rule('no', text)
    else rule(status, text)
  }
  return rules.reduce((a, b) => (SEVERITY.indexOf(b.status) > SEVERITY.indexOf(a.status) ? b : a))
}

/** Espace où la règle « une heure de marche » s'applique ici. */
export const hourArea = (at: LonLat, areas: Area[]) => areas.find((a) => RULES[a.id]?.status === 'hour' && inside(at, a.polygons))

/** Distance (m) à la limite la plus proche. */
export function toEdge([lon, lat]: LonLat, polygons: Polygons): number {
  const k = Math.cos((lat * Math.PI) / 180)
  let best = Infinity
  for (const rings of polygons)
    for (const ring of rings)
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = [(ring[i - 1][0] - lon) * k, ring[i - 1][1] - lat]
        const [dx, dy] = [(ring[i][0] - lon) * k - ax, ring[i][1] - lat - ay]
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
      }
  return best * 111_195
}
