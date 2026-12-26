import { createHash, randomBytes } from 'node:crypto'
import { renameSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { backup, DatabaseSync } from 'node:sqlite'
import { read } from './body.ts'
import { reports } from './reports.ts'
import { created, isId, signed, type Created, type Signed, type Site } from './webauthn.ts'

/**
 * Comptes, traces enregistrées et signalements (reports.ts). Les traces sont chiffrées sur l'appareil : ce serveur n'a ni leur contenu, ni leur nom, ni de
 * quoi les lire. Il ne connaît ni nom ni adresse e-mail, seulement un identifiant au hasard et des clés publiques.
 */
const DAY = 24 * 3600_000
export const LIMITS = {
  traces: 200,
  /** Caractères par compte et par trace, une fois chiffrés. */
  account: 20_000_000,
  trace: 2_000_000,
  meta: 4_000,
  passkeys: 10,
  /** Taille de la base au-delà de laquelle plus rien ne s'enregistre. */
  database: 5_000_000_000,
}
const SESSION = 90 * DAY
/** Ajouter une clé ou changer de code demande une connexion récente. */
const FRESH = 10 * 60_000
const UNUSED = 2 * 365 * DAY
const COOKIE = '__Host-cairn'

export type Legal = { controller: string; contact: string; host: string }
export type Reply = { status: number; body: string; headers?: Record<string, string> }
const reply = (status: number, value: unknown = {}, headers?: Record<string, string>): Reply => ({ status, body: JSON.stringify(value), headers })
const fail = (status: number, error: string) => reply(status, { error })

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const token = () => randomBytes(32).toString('base64url')
const isSecret = (s: unknown): s is string => typeof s === 'string' && /^[\w-]{43}$/.test(s)
/** Bloc chiffré ; le serveur ne peut en vérifier que la forme et la taille. */
const isSealed = (s: unknown, max: number): s is string => typeof s === 'string' && s.length <= max && /^[\w-]{38,}$/.test(s)
const isTraceId = (s: string) => /^[\w-]{22}$/.test(s)

/** Adresse de l'appareil : la dernière ajoutée, par notre Caddy. En IPv6, un foyer a tout un /64. */
export function client(req: Pick<IncomingMessage, 'headers' | 'socket'>): string {
  const ip = String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim() || (req.socket.remoteAddress ?? '')
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [head, tail] = ip.split('::')
  const start = head.split(':').filter(Boolean)
  const end = tail?.split(':').filter(Boolean) ?? []
  return [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end].slice(0, 4).join(':')
}

/** Compte les appels sur une période, en mémoire seulement : aucune adresse IP n'est enregistrée. */
function limiter(now: () => number) {
  const seen = new Map<string, { n: number; until: number }>()
  return (key: string, max: number, period: number): boolean => {
    if (seen.size > 20_000) for (const [k, v] of seen) if (v.until < now()) seen.delete(k)
    // Toujours plein : on refuse plutôt que d'oublier qui a abusé.
    if (seen.size > 200_000 && !seen.has(key)) return false
    const old = seen.get(key)
    const s = old && old.until >= now() ? old : { n: 0, until: now() + period }
    seen.set(key, { ...s, n: s.n + 1 })
    return s.n < max
  }
}

export function accounts(file: string, { legal, origin, now = Date.now, limits = LIMITS }: {
  /** Responsable affiché dans la page de confidentialité ; sans lui, pas de comptes. */
  legal: Legal | null
  /** Adresse du site ; à défaut (développement), celle de la requête. */
  origin?: string
  now?: () => number
  limits?: typeof LIMITS
}) {
  if (!legal) return { handle: async () => fail(503, 'Les comptes ne sont pas ouverts sur ce site.'), clean: () => {}, save: async () => {}, close: () => {} }
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, seen INTEGER NOT NULL, recovery TEXT NOT NULL UNIQUE, wrapped TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS passkeys (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, key TEXT NOT NULL, wrapped TEXT) STRICT;
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, since INTEGER NOT NULL, until INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS traces (user TEXT NOT NULL REFERENCES users ON DELETE CASCADE, id TEXT NOT NULL, updated INTEGER NOT NULL, meta TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user, id)) STRICT;
    CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys (user);
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user);
  `)
  const run = (sql: string, ...args: (string | number | null)[]) => Number(db.prepare(sql).run(...args).changes)
  const get = <T>(sql: string, ...args: (string | number)[]) => db.prepare(sql).get(...args) as T | undefined
  const together = (work: () => void) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      work()
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const allow = limiter(now)
  const field = reports(db, now, allow)

  // Défis à usage unique : une réponse interceptée ne peut pas resservir.
  const challenges = new Map<string, number>()
  const challenge = () => {
    for (const [c, until] of challenges) if (until < now() || challenges.size >= 10_000) challenges.delete(c)
    const c = token()
    challenges.set(c, now() + 5 * 60_000)
    return c
  }
  const expected = (c: string | null) => {
    if (c === null) return false
    const until = challenges.get(c)
    challenges.delete(c)
    return until !== undefined && until >= now()
  }

  const cookie = (value: string, age: number) => ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${Math.floor(age / 1000)}; HttpOnly; Secure; SameSite=Strict` })
  const open = (user: string) => {
    const t = token()
    run('INSERT INTO sessions VALUES (?, ?, ?, ?)', hash(t), user, now(), now() + SESSION)
    run('UPDATE users SET seen = ? WHERE id = ?', now(), user)
    return cookie(t, SESSION)
  }
  const session = (req: IncomingMessage) => {
    const t = new RegExp(`(?:^|; )${COOKIE}=([\\w-]{43})(?:;|$)`).exec(req.headers.cookie ?? '')?.[1]
    const s = t && get<{ hash: string; user: string; since: number; until: number }>('SELECT * FROM sessions WHERE hash = ? AND until >= ?', hash(t), now())
    if (!s) return null
    let headers: Record<string, string> | undefined
    // Une fois par jour au plus : la session se prolonge et le compte reste « utilisé ».
    if (s.until - now() < SESSION - DAY) {
      run('UPDATE sessions SET until = ? WHERE hash = ?', now() + SESSION, s.hash)
      run('UPDATE users SET seen = ? WHERE id = ?', now(), s.user)
      headers = cookie(t, SESSION)
    }
    return { ...s, headers }
  }

  async function handle(req: IncomingMessage, path: string): Promise<Reply> {
    const method = req.method ?? 'GET'
    const host = req.headers.host ?? ''
    const from = origin ?? `${/^localhost(:|$)/.test(host) ? 'http' : 'https'}://${host}`
    const site: Site = { origin: from, host: new URL(from).hostname }
    const ip = client(req)
    if (!allow(`all ${ip}`, 600, 10 * 60_000)) return fail(429, 'Trop de demandes. Réessaie dans quelques minutes.')
    if (method === 'GET' && path === 'legal') return reply(200, legal)

    let body: Record<string, any> = {}
    if (method !== 'GET') {
      // Avec le cookie « Strict », empêche un autre site d'agir à la place de la personne.
      if (req.headers.origin !== site.origin) return fail(403, 'Demande refusée.')
      const text = await read(req, limits.trace + limits.meta + 1000)
      if (text === null) return fail(413, 'Trace trop lourde pour être enregistrée.')
      try {
        body = text ? JSON.parse(text) : {}
      } catch {
        return fail(400, 'Demande illisible.')
      }
      if (!body || typeof body !== 'object') return fail(400, 'Demande illisible.')
    }

    if (method === 'POST' && ['challenge', 'login', 'recover', 'signup'].includes(path)) {
      if (!allow(`auth ${ip}`, 60, 10 * 60_000)) return fail(429, 'Trop d\'essais. Réessaie dans quelques minutes.')
      if (path === 'challenge') return reply(200, { challenge: challenge() })
      if (path === 'login') {
        const c = body as Signed
        const known = isId(c.id) ? get<{ user: string; key: string; wrapped: string | null }>('SELECT * FROM passkeys WHERE id = ?', c.id) : undefined
        if (!known) return fail(404, 'Cette passkey ne correspond à aucun compte. Il a peut-être été supprimé.')
        if (!expected(signed(c, known.key, site))) return fail(403, 'Connexion refusée. Réessaie.')
        return reply(200, { wrapped: known.wrapped }, open(known.user))
      }
      if (path === 'recover') {
        const u = isSecret(body.recovery) ? get<{ id: string; wrapped: string }>('SELECT * FROM users WHERE recovery = ?', hash(body.recovery)) : undefined
        return u ? reply(200, { wrapped: u.wrapped }, open(u.id)) : fail(404, 'Code de secours inconnu. Vérifie chaque caractère.')
      }
      const c = body.passkey as Created
      if (!c || !isSecret(body.recovery) || !isSealed(body.wrapped, 200) || !(body.wrappedByPasskey === null || isSealed(body.wrappedByPasskey, 200))) return fail(400, 'Demande illisible.')
      if (!expected(created(c, site))) return fail(403, 'Passkey refusée. Réessaie.')
      if (get('SELECT 1 FROM passkeys WHERE id = ?', c.id)) return fail(409, 'Cette passkey a déjà un compte.')
      if (!allow(`signup ${ip}`, 10, DAY)) return fail(429, 'Trop de comptes créés depuis cette connexion. Réessaie demain.')
      if (full()) return fail(507, 'Plus de place sur le serveur pour de nouveaux comptes.')
      const user = token()
      together(() => {
        run('INSERT INTO users VALUES (?, ?, ?, ?)', user, now(), hash(body.recovery), body.wrapped)
        run('INSERT INTO passkeys VALUES (?, ?, ?, ?)', c.id, user, c.publicKey, body.wrappedByPasskey)
      })
      return reply(201, {}, open(user))
    }

    const me = session(req)
    // Les signalements se lisent sans compte ; il en faut un pour écrire.
    if (path === 'reports' && method === 'GET') return reply(200, field.list(me?.user ?? null), me?.headers)
    const about = /^reports\/(.+)$/.exec(path)?.[1]
    if (!me) return fail(401, about ? 'Connecte-toi pour signaler ou donner ton avis.' : 'Connecte-toi pour retrouver tes traces.')
    const { user, headers } = me
    const fresh = now() - me.since < FRESH

    if (about) {
      if (method === 'PUT' && full()) return fail(507, 'Plus de place sur le serveur.')
      const { status, value } = field.change(method, about, body, user)
      return reply(status, value, headers)
    }
    if (path === '' && method === 'DELETE') {
      run('DELETE FROM users WHERE id = ?', user)
      // Le journal garde sinon une copie de ce qui vient d'être effacé.
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      return reply(200, {}, cookie('', 0))
    }
    if (path === 'logout' && method === 'POST') {
      if (body.all === true) run('DELETE FROM sessions WHERE user = ?', user)
      else run('DELETE FROM sessions WHERE hash = ?', me.hash)
      return reply(200, {}, cookie('', 0))
    }
    if (method === 'POST' && ['passkey', 'wrap', 'recovery'].includes(path)) {
      if (!fresh) return fail(403, 'Reconnecte-toi avant ce changement.')
      if (path === 'recovery') {
        if (!isSecret(body.recovery) || !isSealed(body.wrapped, 200)) return fail(400, 'Demande illisible.')
        run('UPDATE users SET recovery = ?, wrapped = ? WHERE id = ?', hash(body.recovery), body.wrapped, user)
        return reply(200, {}, headers)
      }
      if (path === 'wrap') {
        if (!isId(body.id) || !isSealed(body.wrapped, 200)) return fail(400, 'Demande illisible.')
        return run('UPDATE passkeys SET wrapped = ? WHERE id = ? AND user = ?', body.wrapped, body.id, user) ? reply(200, {}, headers) : fail(404, 'Passkey inconnue.')
      }
      const c = body.passkey as Created
      if (!c || !(body.wrappedByPasskey === null || isSealed(body.wrappedByPasskey, 200))) return fail(400, 'Demande illisible.')
      if (!expected(created(c, site))) return fail(403, 'Passkey refusée. Réessaie.')
      if (get('SELECT 1 FROM passkeys WHERE id = ?', c.id)) return fail(409, 'Cette passkey est déjà enregistrée.')
      if (get<{ n: number }>('SELECT count(*) AS n FROM passkeys WHERE user = ?', user)!.n >= limits.passkeys) return fail(409, `Pas plus de ${limits.passkeys} passkeys par compte.`)
      run('INSERT INTO passkeys VALUES (?, ?, ?, ?)', c.id, user, c.publicKey, body.wrappedByPasskey)
      return reply(201, {}, headers)
    }

    if (path === 'traces' && method === 'GET')
      return reply(200, db.prepare('SELECT id, updated, meta FROM traces WHERE user = ? ORDER BY updated DESC').all(user), headers)
    const id = /^traces\/(.+)$/.exec(path)?.[1]
    if (!id || !isTraceId(id)) return fail(404, 'Introuvable.')
    if (method === 'GET') {
      const t = get<{ data: string }>('SELECT data FROM traces WHERE user = ? AND id = ?', user, id)
      return t ? reply(200, t, headers) : fail(404, 'Cette trace n\'est plus dans ton compte.')
    }
    if (method === 'DELETE') return run('DELETE FROM traces WHERE user = ? AND id = ?', user, id) ? reply(200, {}, headers) : fail(404, 'Cette trace n\'est plus dans ton compte.')
    if (method !== 'PUT') return fail(405, 'Méthode refusée.')
    if (!isSealed(body.meta, limits.meta) || !isSealed(body.data, limits.trace)) return fail(400, 'Trace illisible ou trop lourde.')
    if (!allow(`write ${user}`, 200, 3600_000)) return fail(429, 'Trop d\'enregistrements d\'affilée. Réessaie dans une heure.')
    // Sans compter la version remplacée.
    const used = get<{ n: number; size: number }>('SELECT count(*) AS n, coalesce(sum(length(meta) + length(data)), 0) AS size FROM traces WHERE user = ? AND id <> ?', user, id)!
    if (used.n >= limits.traces) return fail(409, `Ton compte contient déjà ${limits.traces} traces. Supprime-en pour en ajouter.`)
    if (used.size + body.meta.length + body.data.length > limits.account) return fail(409, 'Ton compte est plein. Supprime des traces pour en ajouter.')
    if (full()) return fail(507, 'Plus de place sur le serveur. Exporte ta trace en GPX.')
    run('INSERT INTO traces VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET updated = excluded.updated, meta = excluded.meta, data = excluded.data', user, id, now(), body.meta, body.data)
    return reply(200, { updated: now() }, headers)
  }
  function full() {
    const { page_count: n } = get<{ page_count: number }>('PRAGMA page_count')!
    const { page_size: size } = get<{ page_size: number }>('PRAGMA page_size')!
    const { freelist_count: free } = get<{ freelist_count: number }>('PRAGMA freelist_count')!
    return (n - free) * size > limits.database
  }

  /** Efface les sessions finies et les comptes dont personne ne s'est servi depuis deux ans. */
  const clean = () => {
    run('DELETE FROM sessions WHERE until < ?', now())
    run('DELETE FROM users WHERE seen < ?', now() - UNUSED)
    field.clean()
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }
  /** Une seule copie, remplacée chaque jour : un compte supprimé en disparaît donc en un jour. */
  const save = async () => {
    await backup(db, `${file}.copie.tmp`)
    renameSync(`${file}.copie.tmp`, `${file}.copie`)
  }
  return { handle, clean, save, close: () => db.close() }
}

/** Réglages du serveur ; null tant que le responsable et son contact ne sont pas renseignés. */
export function legalFrom(env: Record<string, string | undefined>): Legal | null {
  const { ACCOUNTS_CONTROLLER: controller, ACCOUNTS_CONTACT: contact, ACCOUNTS_HOST: host } = env
  return controller && contact && host ? { controller, contact, host } : null
}
