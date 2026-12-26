/**
 * Chiffrement des traces sur l'appareil. Une clé au hasard par compte chiffre tout ; elle n'est confiée au serveur qu'emballée,
 * par la passkey ou par le code de secours, qu'il ne connaît ni l'un ni l'autre.
 */
type Bytes = Uint8Array<ArrayBuffer>
const text = new TextEncoder()

export const encode = (b: ArrayBuffer | Uint8Array): string => {
  let s = ''
  for (const v of b instanceof Uint8Array ? b : new Uint8Array(b)) s += String.fromCharCode(v)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const decode = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n))
export const newKey = () => encode(random(32))

const through = async (b: Bytes, by: GenericTransformStream): Promise<Bytes> => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(by as ReadableWritablePair<Bytes, Bytes>)).arrayBuffer())
const aes = (key: string, use: KeyUsage) => crypto.subtle.importKey('raw', decode(key), 'AES-GCM', false, [use])

/** `place` dit ce qu'est ce bloc : le serveur ne peut pas en faire passer un pour un autre. */
export async function seal(key: string, value: unknown, place: string): Promise<string> {
  const iv = random(12)
  const body = await through(text.encode(JSON.stringify(value)), new CompressionStream('gzip'))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text.encode(place) }, await aes(key, 'encrypt'), body))
  const all = new Uint8Array(12 + sealed.length)
  all.set(iv)
  all.set(sealed, 12)
  return encode(all)
}
/** Échoue si la clé n'est pas la bonne ou si le bloc a été modifié. */
export async function open(key: string, sealed: string, place: string): Promise<unknown> {
  const all = decode(sealed)
  const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: text.encode(place) }, await aes(key, 'decrypt'), all.subarray(12))
  return JSON.parse(new TextDecoder().decode(await through(new Uint8Array(body), new DecompressionStream('gzip'))))
}

/** Tire d'un secret déjà impossible à deviner une clé pour un seul usage. */
export async function derive(secret: Bytes, use: string): Promise<string> {
  const from = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return encode(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: text.encode(`cairn ${use}`) }, from, 256))
}

/** Sans I, L, O ni U, qu'on confond en recopiant. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** 28 caractères, soit 140 bits au hasard. */
export const newCode = () => [...random(28)].map((v, i) => (i && i % 4 === 0 ? '-' : '') + LETTERS[v & 31]).join('')
/** Le code tel qu'il a été donné, malgré la casse, les espaces et les lettres confondues ; null s'il est incomplet. */
export function readCode(typed: string): string | null {
  const s = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  return s.length === 28 && [...s].every((c) => LETTERS.includes(c)) ? s : null
}
/** Du code : de quoi se faire reconnaître du serveur, et de quoi ouvrir la clé, que le serveur ne peut pas déduire du premier. */
export async function fromCode(code: string) {
  const secret = text.encode(readCode(code)!)
  return { recovery: await derive(secret, 'secours connexion'), key: await derive(secret, 'secours clé') }
}
