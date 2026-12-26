import { type LonLat } from './geo'
import type { Guide } from './guide'
import { idOf } from './route'
import type { Sport } from './sport'
import { decode, derive, encode, fromCode, newKey, open, random, seal } from './vault'

/** Compte sans nom ni adresse : une passkey pour se connecter, et des traces chiffrées sur l'appareil avant l'envoi. */
const KEY = 'cairn.key'
export type Legal = { controller: string; contact: string; host: string }
/** Ce qu'on garde d'une trace : de quoi la modifier (points, tronçons, étapes) et la suivre (`track`). */
export type Content = {
  name: string
  points: LonLat[]
  track: LonLat[]
  distance: number
  up: number | null
  sport?: Sport
  trek?: { points: string; days: unknown[]; nights: unknown[]; guide?: Guide } | null
  [more: string]: unknown
}
type Meta = { name: string; distance: number; up: number | null; sport?: Sport }
export type Entry = Meta & { id: string; updated: number }

export class Failure extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/account/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000) }).catch(() => {
    throw new Failure('Pas de réseau, ou le serveur ne répond pas.', 0)
  })
  const value = await res.json().catch(() => ({}))
  if (res.status === 401) localStorage.removeItem(KEY)
  if (!res.ok) throw new Failure(value.error ?? 'Le serveur ne répond pas comme prévu. Réessaie.', res.status)
  return value
}

export const signedIn = () => localStorage.getItem(KEY) !== null
export const canSign = () => 'PublicKeyCredential' in window && isSecureContext
export const legal = () => call<Legal>('GET', 'legal')

const PRF = new TextEncoder().encode('cairn traces')
/** Secret que la passkey redonne à chaque connexion, sur tous les appareils où elle est ; absent si le gestionnaire ne sait pas faire. */
type Extension = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } }
const secretOf = async (c: PublicKeyCredential): Promise<string | null> => {
  const first = (c.getClientExtensionResults() as Extension).prf?.results?.first
  return first ? derive(new Uint8Array(ArrayBuffer.isView(first) ? first.buffer.slice(first.byteOffset, first.byteOffset + first.byteLength) as ArrayBuffer : first.slice(0)), 'passkey') : null
}
const extensions = { prf: { eval: { first: PRF } } } as AuthenticationExtensionsClientInputs
const challenge = async () => decode((await call<{ challenge: string }>('POST', 'challenge')).challenge)
const asked = async (work: Promise<Credential | null>): Promise<PublicKeyCredential> => {
  try {
    const c = await work
    if (c) return c as PublicKeyCredential
  } catch (e) {
    if ((e as Error).name !== 'NotAllowedError' && (e as Error).name !== 'AbortError') {
      console.error(e)
      throw new Failure('Cet appareil n\'a pas pu utiliser de passkey.', 0)
    }
  }
  throw new Failure('Passkey annulée, ou aucune passkey de Cairn sur cet appareil.', 0)
}

async function newPasskey(key: string) {
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
  const c = await asked(navigator.credentials.create({
    publicKey: {
      challenge: await challenge(),
      rp: { name: 'Cairn' },
      user: { id: random(16), name: `Cairn, ${today}`, displayName: `Cairn, ${today}` },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      extensions,
    },
  }))
  const r = c.response as AuthenticatorAttestationResponse
  const publicKey = r.getPublicKey()
  if (!publicKey) throw new Failure('Ce type de passkey n\'est pas pris en charge.', 0)
  let secret = await secretOf(c)
  // Certains gestionnaires ne donnent le secret qu'à la première connexion. Refusé : le code de secours servira une fois.
  if (!secret && (c.getClientExtensionResults() as Extension).prf?.enabled)
    secret = await navigator.credentials
      .get({ publicKey: { challenge: random(32), allowCredentials: [{ type: 'public-key', id: c.rawId }], userVerification: 'required', extensions } })
      .then((again) => again && secretOf(again as PublicKeyCredential), () => null)
  return {
    passkey: { id: c.id, clientData: encode(r.clientDataJSON), authData: encode(r.getAuthenticatorData()), publicKey: encode(publicKey) },
    wrappedByPasskey: secret && (await seal(secret, key, 'clé')),
  }
}

/** Crée le compte. Le code a déjà été montré : sans lui ni la passkey, les traces seraient perdues. */
export async function signUp(code: string) {
  const key = newKey()
  const made = await newPasskey(key)
  const backup = await fromCode(code)
  await call('POST', 'signup', { ...made, recovery: backup.recovery, wrapped: await seal(backup.key, key, 'clé') })
  localStorage.setItem(KEY, key)
}

/** Passkey reconnue mais qui n'ouvre pas encore la clé : le code de secours est demandé une fois. */
export type Pending = { id: string; secret: string | null }
export async function logIn(): Promise<Pending | null> {
  const c = await asked(navigator.credentials.get({ publicKey: { challenge: await challenge(), userVerification: 'required', extensions } }))
  const r = c.response as AuthenticatorAssertionResponse
  const { wrapped } = await call<{ wrapped: string | null }>('POST', 'login', { id: c.id, clientData: encode(r.clientDataJSON), authData: encode(r.authenticatorData), signature: encode(r.signature) })
  const secret = await secretOf(c)
  const key = wrapped && secret ? await open(secret, wrapped, 'clé').catch(() => null) : null
  if (typeof key !== 'string') return { id: c.id, secret }
  localStorage.setItem(KEY, key)
  return null
}
export async function enterCode(code: string, pending: Pending | null) {
  const backup = await fromCode(code)
  const { wrapped } = await call<{ wrapped: string }>('POST', 'recover', { recovery: backup.recovery })
  const key = (await open(backup.key, wrapped, 'clé')) as string
  localStorage.setItem(KEY, key)
  // La prochaine connexion se fera sans le code. Facultatif : un échec ne doit pas empêcher d'entrer.
  if (pending?.secret) await call('POST', 'wrap', { id: pending.id, wrapped: await seal(pending.secret, key, 'clé') }).catch(console.error)
}

const mine = () => {
  const key = localStorage.getItem(KEY)
  if (!key) throw new Failure('Connecte-toi pour retrouver tes traces.', 401)
  return key
}
export const addPasskey = async () => void (await call('POST', 'passkey', await newPasskey(mine())))
/** Remplace le code de secours ; l'ancien ne vaut plus rien. */
export async function changeCode(code: string) {
  const backup = await fromCode(code)
  await call('POST', 'recovery', { recovery: backup.recovery, wrapped: await seal(backup.key, mine(), 'clé') })
}
export async function logOut(all = false) {
  // Hors ligne, l'appareil oublie quand même la clé.
  await call('POST', 'logout', { all }).catch((e) => {
    if (all && e.status !== 401) throw e
  })
  localStorage.removeItem(KEY)
}
export async function deleteAccount() {
  await call('DELETE', '')
  localStorage.removeItem(KEY)
}

export async function list(): Promise<Entry[]> {
  const key = mine()
  const all = await call<{ id: string; updated: number; meta: string }[]>('GET', 'traces')
  return Promise.all(
    all.map(async ({ id, updated, meta }) => {
      const m = (await open(key, meta, `titre ${id}`).catch(() => null)) as Meta | null
      return { ...(m ?? { name: 'Trace illisible', distance: 0, up: null }), id, updated }
    }),
  )
}
export async function load(id: string): Promise<Content> {
  const { data } = await call<{ data: string }>('GET', `traces/${id}`)
  try {
    return (await open(mine(), data, `trace ${id}`)) as Content
  } catch {
    throw new Failure('Cette trace ne peut pas être déchiffrée.', 0)
  }
}
/** Enregistre, ou remplace la trace `id` ; renvoie son identifiant. */
export async function store(content: Content, id = encode(random(16))): Promise<string> {
  const key = mine()
  const { distance, up, sport } = content
  const name = content.name.trim().slice(0, 200) || 'Trace'
  const meta: Meta = { name, distance, up, sport }
  await call('PUT', `traces/${id}`, { meta: await seal(key, meta, `titre ${id}`), data: await seal(key, { ...content, name }, `trace ${id}`) })
  return id
}
export const erase = (id: string) => call('DELETE', `traces/${id}`)

/** Carnet de route d'une trace enregistrée, s'il la décrit encore. */
export const guideOf = ({ trek, points }: Content) => (trek && trek.points === idOf(points) ? trek.guide : undefined)
