import type { DatabaseSync } from 'node:sqlite'

/**
 * Signalements du terrain, publics et sans nom. Contrairement aux traces, ils sont lisibles par tous, et la base sait quel compte
 * les a écrits : il faut pouvoir les supprimer et limiter les abus. Ce lien ne sort jamais d'ici.
 */
export const KINDS = ['avalanche', 'unstable', 'wet', 'ice', 'cornice', 'rocks', 'blocked', 'bare', 'other'] as const
export type Kind = (typeof KINDS)[number]
export type Report = {
  id: string
  kind: Kind
  lat: number
  lon: number
  /** Jour de l'observation, heure de Paris (AAAA-MM-JJ). */
  day: string
  /** Dernier jour où quelqu'un l'a vu : l'observation, ou la dernière confirmation. */
  seen: string
  text: string
  /** Personnes qui confirment, et qui disent que ce n'est plus d'actualité. */
  yes: number
  gone: number
  mine: boolean
  /** Avis déjà donné par ce compte. */
  voted: 'yes' | 'gone' | null
}

export const TEXT = 300
/** Au-delà, un signalement est effacé. */
export const KEEP = 60
/** Une observation plus ancienne ne renseigne plus personne. */
const OLDEST = 7
const PER_DAY = 20
/** Nombre de comptes qui, en signalant un texte abusif, le masquent. Le danger reste affiché : seul le texte peut nuire. */
const FLAGS = 3
const DAY = 24 * 3600_000

const dayOf = (t: number) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s))
const inside = (v: unknown, low: number, high: number): v is number => typeof v === 'number' && v >= low && v <= high

type Answer = { status: number; value: unknown }
const ok = (value: unknown = {}): Answer => ({ status: 200, value })
const no = (status: number, error: string): Answer => ({ status, value: { error } })

export function reports(db: DatabaseSync, now: () => number, allow: (key: string, max: number, period: number) => boolean) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, kind TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, day TEXT NOT NULL, text TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS votes (report TEXT NOT NULL REFERENCES reports ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, gone INTEGER NOT NULL, day TEXT NOT NULL, PRIMARY KEY (report, user)) STRICT;
    CREATE TABLE IF NOT EXISTS flags (report TEXT NOT NULL REFERENCES reports ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY (report, user)) STRICT;
    CREATE INDEX IF NOT EXISTS reports_user ON reports (user);
    CREATE INDEX IF NOT EXISTS votes_user ON votes (user);
    CREATE INDEX IF NOT EXISTS flags_user ON flags (user);
  `)
  const SEEN = 'max(r.day, coalesce((SELECT max(day) FROM votes WHERE report = r.id AND gone = 0), r.day))'

  const list = (user: string | null): Report[] =>
    db.prepare(`
      SELECT r.id, r.kind, r.lat, r.lon, r.day, ${SEEN} AS seen,
        CASE WHEN (SELECT count(*) FROM flags WHERE report = r.id) >= ${FLAGS} THEN '' ELSE r.text END AS text,
        (SELECT count(*) FROM votes WHERE report = r.id AND gone = 0) AS yes,
        (SELECT count(*) FROM votes WHERE report = r.id AND gone = 1) AS gone,
        r.user = ? AS mine, (SELECT gone FROM votes WHERE report = r.id AND user = ?) AS voted
      FROM reports r WHERE seen >= ? ORDER BY seen DESC, r.id LIMIT 5000
    `).all(user ?? '', user ?? '', dayOf(now() - KEEP * DAY)).map((r) => ({
      ...(r as unknown as Report),
      mine: r.mine === 1,
      voted: r.voted === null ? null : r.voted ? 'gone' : 'yes',
    }))

  /** `path` : ce qui suit « reports/ ». */
  function change(method: string, path: string, body: Record<string, unknown>, user: string): Answer {
    const [, id, action] = /^([\w-]{22})(?:\/(vote|flag))?$/.exec(path) ?? []
    if (!id) return no(404, 'Introuvable.')
    const old = db.prepare('SELECT user FROM reports WHERE id = ?').get(id) as { user: string } | undefined

    if (method === 'DELETE' && !action)
      return db.prepare('DELETE FROM reports WHERE id = ? AND user = ?').run(id, user).changes ? ok() : no(404, 'Ce signalement n\'existe plus.')
    if (method !== 'PUT') return no(405, 'Méthode refusée.')

    if (action) {
      if (!old) return no(404, 'Ce signalement n\'existe plus.')
      if (old.user === user) return no(403, 'C\'est ton signalement : supprime-le s\'il n\'est plus d\'actualité.')
      if (!allow(`vote ${user}`, 60, 3600_000)) return no(429, 'Trop d\'avis d\'affilée. Réessaie dans une heure.')
      if (action === 'flag') db.prepare('INSERT OR IGNORE INTO flags VALUES (?, ?)').run(id, user)
      else {
        if (typeof body.gone !== 'boolean') return no(400, 'Demande illisible.')
        db.prepare('INSERT INTO votes VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET gone = excluded.gone, day = excluded.day').run(id, user, body.gone ? 1 : 0, dayOf(now()))
      }
      return ok()
    }

    // Envoyé deux fois quand le réseau coupe avant la réponse : le premier envoi suffit.
    if (old) return old.user === user ? ok() : no(409, 'Ce signalement existe déjà.')
    const { kind, lat, lon, day } = body
    const text = typeof body.text === 'string' ? body.text.replace(/\p{C}+/gu, ' ').trim() : ''
    if (!KINDS.includes(kind as Kind) || !isDay(day)) return no(400, 'Demande illisible.')
    if (!inside(lat, 41, 51.5) || !inside(lon, -5.5, 10)) return no(400, 'Cet endroit est hors de France métropolitaine.')
    if (day > dayOf(now())) return no(400, 'La date est dans le futur.')
    if (day < dayOf(now() - OLDEST * DAY)) return no(400, `L'observation date de plus de ${OLDEST} jours : elle n'aiderait plus personne.`)
    if (text.length > TEXT) return no(400, `Le texte dépasse ${TEXT} caractères.`)
    if (/https?:|www\./i.test(text)) return no(400, 'Les liens ne sont pas acceptés dans un signalement.')
    if (kind === 'other' && !text) return no(400, 'Décris ce que tu as vu.')
    if (!allow(`report ${user}`, PER_DAY, DAY)) return no(429, 'Trop de signalements aujourd\'hui. Réessaie demain.')
    const round = (v: number) => Math.round(v * 1e5) / 1e5
    db.prepare('INSERT INTO reports VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, user, kind as Kind, round(lat), round(lon), day, text)
    return ok()
  }

  const clean = () => void db.prepare(`DELETE FROM reports AS r WHERE ${SEEN} < ?`).run(dayOf(now() - KEEP * DAY))
  return { list, change, clean }
}
