import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { Readable } from 'node:stream'
import { expect, test } from 'vitest'
import { accounts, client, legalFrom, LIMITS, type Reply } from './accounts'

const ORIGIN = 'https://cairn.test'
const DAY = 24 * 3600_000
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url')
const sha = (b: Buffer | string) => createHash('sha256').update(b).digest()
const sealed = (n = 80) => 'x'.repeat(n)
const secret = () => randomBytes(32).toString('base64url')

function site(limits = LIMITS) {
  let time = 1e12
  let ip = 0
  const server = accounts(':memory:', { legal: { controller: 'a', contact: 'b', host: 'c' }, origin: ORIGIN, now: () => time, limits })
  const ask = async (method: string, path: string, body?: unknown, cookie = '', headers: Record<string, string> = {}): Promise<Reply & { json: any }> => {
    const req = Object.assign(Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]), {
      method, headers: { origin: ORIGIN, host: 'cairn.test', cookie, 'x-forwarded-for': `10.0.0.${ip}`, ...headers }, socket: {},
    }) as unknown as IncomingMessage
    const r = await server.handle(req, path)
    return { ...r, json: JSON.parse(r.body) }
  }
  const session = (r: Reply) => r.headers!['Set-Cookie'].split(';')[0]
  const challenge = async () => (await ask('POST', 'challenge')).json.challenge as string
  return { ask, session, challenge, server, wait: (ms: number) => (time += ms), move: () => ip++ }
}
type Site = ReturnType<typeof site>

function authenticator(rp = 'cairn.test') {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = randomBytes(16)
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin }))
  const head = (flags: number) => Buffer.concat([sha(rp), Buffer.from([flags, 0, 0, 0, 0])])
  return {
    id: b64(id),
    create: (challenge: string, origin = ORIGIN) => ({
      id: b64(id), clientData: b64(client('webauthn.create', challenge, origin)), publicKey: b64(publicKey.export({ format: 'der', type: 'spki' })),
      authData: b64(Buffer.concat([head(0x45), Buffer.alloc(16), Buffer.from([0, 16]), id])),
    }),
    get: (challenge: string, { origin = ORIGIN, flags = 5 } = {}) => {
      const [c, a] = [client('webauthn.get', challenge, origin), head(flags)]
      return { id: b64(id), clientData: b64(c), authData: b64(a), signature: b64(sign('sha256', Buffer.concat([a, sha(c)]), privateKey)) }
    },
  }
}
async function join(s: Site) {
  const key = authenticator()
  const recovery = secret()
  const r = await s.ask('POST', 'signup', { passkey: key.create(await s.challenge()), wrappedByPasskey: sealed(), recovery, wrapped: sealed(90) })
  expect(r.status).toBe(201)
  return { key, recovery, cookie: s.session(r) }
}
const trace = (n = 100) => ({ meta: sealed(50), data: sealed(n) })
const tid = (c = 'a') => c.repeat(22)

test('crée un compte, enregistre, relit, remplace et supprime une trace', async () => {
  const s = site()
  const { cookie } = await join(s)
  expect((await s.ask('PUT', `traces/${tid()}`, trace(), cookie)).status).toBe(200)
  expect((await s.ask('PUT', `traces/${tid()}`, trace(120), cookie)).status).toBe(200)
  expect((await s.ask('GET', 'traces', undefined, cookie)).json).toEqual([{ id: tid(), updated: 1e12, meta: sealed(50) }])
  expect((await s.ask('GET', `traces/${tid()}`, undefined, cookie)).json.data).toHaveLength(120)
  expect((await s.ask('DELETE', `traces/${tid()}`, undefined, cookie)).status).toBe(200)
  expect((await s.ask('GET', 'traces', undefined, cookie)).json).toEqual([])
})
test('le cookie est illisible par la page et réservé au site', async () => {
  const s = site()
  const r = await s.ask('POST', 'signup', { passkey: authenticator().create(await s.challenge()), wrappedByPasskey: null, recovery: secret(), wrapped: sealed() })
  expect(r.headers!['Set-Cookie']).toMatch(/^__Host-cairn=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; Secure; SameSite=Strict$/)
})
test('un compte ne voit ni ne touche les traces d\'un autre', async () => {
  const s = site()
  const [a, b] = [await join(s), await join(s)]
  await s.ask('PUT', `traces/${tid()}`, trace(), a.cookie)
  expect((await s.ask('GET', `traces/${tid()}`, undefined, b.cookie)).status).toBe(404)
  expect((await s.ask('DELETE', `traces/${tid()}`, undefined, b.cookie)).status).toBe(404)
  await s.ask('PUT', `traces/${tid()}`, trace(300), b.cookie)
  expect((await s.ask('GET', `traces/${tid()}`, undefined, a.cookie)).json.data).toHaveLength(100)
  expect((await s.ask('POST', 'wrap', { id: a.key.id, wrapped: sealed() }, b.cookie)).status).toBe(404)
  for (const [m, p] of [['GET', 'traces'], ['DELETE', ''], ['PUT', `traces/${tid()}`]]) expect((await s.ask(m, p, m === 'GET' ? undefined : {})).status).toBe(401)
})
test('la passkey reconnecte ; une réponse rejouée, falsifiée ou venue d\'ailleurs est refusée', async () => {
  const s = site()
  const { key } = await join(s)
  const answer = key.get(await s.challenge())
  const ok = await s.ask('POST', 'login', answer)
  expect([ok.status, ok.json.wrapped]).toEqual([200, sealed()])
  expect((await s.ask('POST', 'login', answer)).status).toBe(403)
  expect((await s.ask('POST', 'login', key.get(secret()))).status).toBe(403)
  expect((await s.ask('POST', 'login', key.get(await s.challenge(), { origin: 'https://piege.test' }))).status).toBe(403)
  // Sans vérification de la personne.
  expect((await s.ask('POST', 'login', key.get(await s.challenge(), { flags: 1 }))).status).toBe(403)
  expect((await s.ask('POST', 'login', { ...authenticator().get(await s.challenge()), id: key.id })).status).toBe(403)
  expect((await s.ask('POST', 'login', authenticator().get(await s.challenge()))).status).toBe(404)
  const late = key.get(await s.challenge())
  s.wait(6 * 60_000)
  expect((await s.ask('POST', 'login', late)).status).toBe(403)
})
test('refuse une création falsifiée', async () => {
  const s = site()
  const send = (passkey: unknown) => s.ask('POST', 'signup', { passkey, wrappedByPasskey: null, recovery: secret(), wrapped: sealed() })
  expect((await send(authenticator('piege.test').create(await s.challenge()))).status).toBe(403)
  expect((await send(authenticator().create(await s.challenge(), 'https://piege.test'))).status).toBe(403)
  expect((await send({ ...authenticator().create(await s.challenge()), id: authenticator().id })).status).toBe(403)
  expect((await send({ ...authenticator().create(await s.challenge()), publicKey: 'AAAA' })).status).toBe(403)
  const { key } = await join(s)
  expect((await send(key.create(await s.challenge()))).status).toBe(409)
})
test('le code de secours reconnecte ; une fois changé, l\'ancien ne vaut plus rien', async () => {
  const s = site()
  const { recovery, cookie } = await join(s)
  expect((await s.ask('POST', 'recover', { recovery })).json.wrapped).toBe(sealed(90))
  const next = secret()
  expect((await s.ask('POST', 'recovery', { recovery: next, wrapped: sealed(95) }, cookie)).status).toBe(200)
  expect((await s.ask('POST', 'recover', { recovery })).status).toBe(404)
  expect((await s.ask('POST', 'recover', { recovery: next })).json.wrapped).toBe(sealed(95))
  // Une session ancienne, peut-être volée, ne peut pas changer les clés.
  s.wait(11 * 60_000)
  expect((await s.ask('POST', 'recovery', { recovery, wrapped: sealed() }, cookie)).status).toBe(403)
})
test('une autre passkey ouvre le même compte', async () => {
  const s = site()
  const { cookie } = await join(s)
  await s.ask('PUT', `traces/${tid()}`, trace(), cookie)
  const second = authenticator()
  expect((await s.ask('POST', 'passkey', { passkey: second.create(await s.challenge()), wrappedByPasskey: sealed() }, cookie)).status).toBe(201)
  const r = await s.ask('POST', 'login', second.get(await s.challenge()))
  expect((await s.ask('GET', 'traces', undefined, s.session(r))).json).toHaveLength(1)
})
test('déconnexion ici ou partout', async () => {
  const s = site()
  const { key, cookie } = await join(s)
  const others = [s.session(await s.ask('POST', 'login', key.get(await s.challenge()))), s.session(await s.ask('POST', 'login', key.get(await s.challenge())))]
  await s.ask('POST', 'logout', {}, others[0])
  expect((await s.ask('GET', 'traces', undefined, others[0])).status).toBe(401)
  expect((await s.ask('GET', 'traces', undefined, cookie)).status).toBe(200)
  await s.ask('POST', 'logout', { all: true }, cookie)
  expect((await s.ask('GET', 'traces', undefined, others[1])).status).toBe(401)
})
test('supprimer le compte efface tout', async () => {
  const s = site()
  const { key, recovery, cookie } = await join(s)
  await s.ask('PUT', `traces/${tid()}`, trace(), cookie)
  expect((await s.ask('DELETE', '', {}, cookie)).status).toBe(200)
  expect((await s.ask('GET', 'traces', undefined, cookie)).status).toBe(401)
  expect((await s.ask('POST', 'login', key.get(await s.challenge()))).status).toBe(404)
  expect((await s.ask('POST', 'recover', { recovery })).status).toBe(404)
})
test('un compte utilisé reste, un compte oublié deux ans disparaît', async () => {
  const s = site()
  const [used, idle] = [await join(s), await join(s)]
  for (let i = 0; i < 25; i++) {
    s.wait(30 * DAY)
    expect((await s.ask('GET', 'traces', undefined, used.cookie)).status).toBe(200)
    s.server.clean()
  }
  expect((await s.ask('GET', 'traces', undefined, idle.cookie)).status).toBe(401)
  expect((await s.ask('POST', 'recover', { recovery: idle.recovery })).status).toBe(404)
  expect((await s.ask('POST', 'recover', { recovery: used.recovery })).status).toBe(200)
})
test('limite le nombre et le poids des traces, sans bloquer un remplacement', async () => {
  const s = site({ ...LIMITS, traces: 2, account: 700, trace: 400 })
  const { cookie } = await join(s)
  const put = (id: string, n: number) => s.ask('PUT', `traces/${tid(id)}`, trace(n), cookie).then((r) => r.status)
  expect(await put('a', 401)).toBe(400)
  expect(await put('a', 300)).toBe(200)
  expect(await put('b', 350)).toBe(409)
  expect(await put('b', 200)).toBe(200)
  expect(await put('c', 50)).toBe(409)
  expect(await put('a', 310)).toBe(200)
  expect((await s.ask('PUT', `traces/${tid('a')}`, { meta: sealed(), data: '{"name":"en clair"}' }, cookie)).status).toBe(400)
  expect((await s.ask('PUT', `traces/${tid('a')}`, { meta: sealed(), data: sealed(20_000) }, cookie)).status).toBe(413)
})
test('n\'enregistre plus rien quand la base est pleine', async () => {
  const s = site({ ...LIMITS, database: 1 })
  expect((await s.ask('POST', 'signup', { passkey: authenticator().create(await s.challenge()), wrappedByPasskey: null, recovery: secret(), wrapped: sealed() })).status).toBe(507)
})
test('freine les inscriptions et les essais d\'une même adresse', async () => {
  const s = site()
  for (let i = 0; i < 10; i++) await join(s)
  const more = async () => (await s.ask('POST', 'signup', { passkey: authenticator().create(await s.challenge()), wrappedByPasskey: null, recovery: secret(), wrapped: sealed() })).status
  expect(await more()).toBe(429)
  for (let i = 0; i < 60; i++) await s.ask('POST', 'recover', { recovery: secret() })
  expect((await s.ask('POST', 'recover', { recovery: secret() })).status).toBe(429)
  s.move()
  expect(await more()).toBe(201)
})
test('refuse les demandes d\'un autre site', async () => {
  const s = site()
  const { cookie } = await join(s)
  expect((await s.ask('DELETE', '', {}, cookie, { origin: 'https://piege.test' })).status).toBe(403)
  expect((await s.ask('GET', 'traces', undefined, cookie)).status).toBe(200)
})
test('reconnaît l\'adresse donnée par le proxy, et le foyer en IPv6', () => {
  const at = (ip: string) => client({ headers: { 'x-forwarded-for': ip }, socket: {} } as never)
  expect(at('6.6.6.6, 1.2.3.4')).toBe('1.2.3.4')
  expect(at('2a01:e0a:1:2:aaaa::1')).toBe(at('2a01:e0a:1:2:bbbb:1:2:3'))
  expect(at('2a01:e0a:1:3::1')).not.toBe(at('2a01:e0a:1:2::1'))
  expect(at('2a01::1')).toBe('2a01:0:0:0')
})
test('sans responsable déclaré, pas de comptes', async () => {
  expect(legalFrom({ ACCOUNTS_CONTACT: 'a@b.fr' })).toBeNull()
  expect((await accounts(':memory:', { legal: null }).handle({} as IncomingMessage, 'legal')).status).toBe(503)
})

const report = (more = {}) => ({ kind: 'wet', lat: 45.1234567, lon: 6.1, day: '2001-09-09', text: 'Neige très humide', ...more })
test('un signalement est public, sans rien dire de son auteur', async () => {
  const s = site()
  const { cookie } = await join(s)
  expect((await s.ask('PUT', `reports/${tid()}`, report())).status).toBe(401)
  expect((await s.ask('PUT', `reports/${tid()}`, report(), cookie)).status).toBe(200)
  // Renvoyé après une coupure : pas de doublon.
  expect((await s.ask('PUT', `reports/${tid()}`, report(), cookie)).status).toBe(200)
  const seen = (await s.ask('GET', 'reports')).json
  expect(seen).toEqual([{ id: tid(), kind: 'wet', lat: 45.12346, lon: 6.1, day: '2001-09-09', seen: '2001-09-09', text: 'Neige très humide', yes: 0, gone: 0, mine: false, voted: null }])
  expect((await s.ask('GET', 'reports', undefined, cookie)).json[0].mine).toBe(true)
})
test('refuse un signalement illisible, futur, trop vieux, hors de France ou avec un lien', async () => {
  const s = site()
  const { cookie } = await join(s)
  for (const bad of [{ kind: 'x' }, { day: '2001-09-10' }, { day: '2001-08-30' }, { day: 'hier' }, { lat: 12 }, { lon: '6' }, { text: 'www.pub.fr' }, { text: 'x'.repeat(301) }, { kind: 'other', text: ' ' }])
    expect((await s.ask('PUT', `reports/${tid()}`, report(bad), cookie)).status).toBe(400)
  expect((await s.ask('GET', 'reports')).json).toEqual([])
})
test('les autres confirment ou démentent, une fois chacun ; seul l\'auteur supprime', async () => {
  const s = site()
  const [a, b] = [await join(s), await join(s)]
  await s.ask('PUT', `reports/${tid()}`, report(), a.cookie)
  expect((await s.ask('PUT', `reports/${tid()}/vote`, { gone: true }, a.cookie)).status).toBe(403)
  s.wait(DAY)
  await s.ask('PUT', `reports/${tid()}/vote`, { gone: true }, b.cookie)
  expect((await s.ask('GET', 'reports', undefined, b.cookie)).json[0]).toMatchObject({ yes: 0, gone: 1, voted: 'gone', seen: '2001-09-09' })
  await s.ask('PUT', `reports/${tid()}/vote`, { gone: false }, b.cookie)
  expect((await s.ask('GET', 'reports', undefined, b.cookie)).json[0]).toMatchObject({ yes: 1, gone: 0, voted: 'yes', seen: '2001-09-10' })
  expect((await s.ask('DELETE', `reports/${tid()}`, undefined, b.cookie)).status).toBe(404)
  expect((await s.ask('DELETE', `reports/${tid()}`, undefined, a.cookie)).status).toBe(200)
  expect((await s.ask('GET', 'reports')).json).toEqual([])
})
test('trois comptes masquent un texte abusif, pas le danger', async () => {
  const s = site()
  const { cookie } = await join(s)
  await s.ask('PUT', `reports/${tid()}`, report(), cookie)
  for (let i = 0; i < 3; i++) await s.ask('PUT', `reports/${tid()}/flag`, {}, (await join(s)).cookie)
  expect((await s.ask('GET', 'reports')).json).toMatchObject([{ kind: 'wet', text: '' }])
})
test('un signalement disparaît avec son compte, ou après 60 jours', async () => {
  const s = site()
  const [a, b] = [await join(s), await join(s)]
  await s.ask('PUT', `reports/${tid('a')}`, report(), a.cookie)
  await s.ask('PUT', `reports/${tid('b')}`, report(), b.cookie)
  await s.ask('DELETE', '', undefined, a.cookie)
  expect((await s.ask('GET', 'reports')).json).toHaveLength(1)
  s.wait(61 * DAY)
  expect((await s.ask('GET', 'reports')).json).toEqual([])
  s.server.clean()
  s.wait(-61 * DAY)
  expect((await s.ask('GET', 'reports')).json).toEqual([])
})
