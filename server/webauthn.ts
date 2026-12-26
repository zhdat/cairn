import { createHash, createPublicKey, verify } from 'node:crypto'

/** Contrôle des passkeys (WebAuthn), sans dépendance : aucune attestation n'est demandée, donc aucun CBOR à lire. */
export type Site = { origin: string; host: string }
export type Signed = { id: string; clientData: string; authData: string; signature: string }
export type Created = { id: string; clientData: string; authData: string; publicKey: string }

const bytes = (s: unknown) => Buffer.from(typeof s === 'string' ? s : '', 'base64url')
const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest()
export const isId = (s: unknown): s is string => typeof s === 'string' && /^[\w-]{16,1400}$/.test(s)

/** Défi signé, si la réponse vient bien de ce site et d'une personne vérifiée (visage, empreinte ou code) ; sinon null. */
function context(type: string, clientData: Buffer, authData: Buffer, site: Site): string | null {
  try {
    const c = JSON.parse(clientData.toString('utf8'))
    const flags = authData[32]
    const ok = c.type === type && c.origin === site.origin && !c.crossOrigin && authData.length >= 37 && authData.subarray(0, 32).equals(sha256(site.host)) && (flags & 5) === 5
    return ok && typeof c.challenge === 'string' ? c.challenge : null
  } catch {
    return null
  }
}

const readKey = (spki: Buffer) => createPublicKey({ key: spki, format: 'der', type: 'spki' })

/** Défi auquel répond cette nouvelle passkey, ou null si elle est refusée. */
export function created(c: Created, site: Site): string | null {
  const authData = bytes(c.authData)
  const id = bytes(c.id)
  // Identifiant de la clé : longueur à l'octet 53, valeur à partir du 55.
  if (!isId(c.id) || authData.length < 55 + id.length || !(authData[32] & 0x40) || authData.readUInt16BE(53) !== id.length || !authData.subarray(55, 55 + id.length).equals(id)) return null
  try {
    const key = readKey(bytes(c.publicKey))
    const { namedCurve, modulusLength = 0 } = key.asymmetricKeyDetails ?? {}
    if (!(key.asymmetricKeyType === 'ec' && namedCurve === 'prime256v1') && !(key.asymmetricKeyType === 'rsa' && modulusLength >= 2048 && modulusLength <= 4096)) return null
  } catch {
    return null
  }
  return context('webauthn.create', bytes(c.clientData), authData, site)
}

/** Défi signé par la passkey `publicKey`, ou null. Le compteur n'est pas suivi : les passkeys synchronisées le laissent à zéro. */
export function signed(c: Signed, publicKey: string, site: Site): string | null {
  const [clientData, authData] = [bytes(c.clientData), bytes(c.authData)]
  try {
    if (!verify('sha256', Buffer.concat([authData, sha256(clientData)]), readKey(bytes(publicKey)), bytes(c.signature))) return null
  } catch {
    return null
  }
  return context('webauthn.get', clientData, authData, site)
}
