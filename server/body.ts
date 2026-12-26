import type { IncomingMessage } from 'node:http'

/** Corps d'une requête ; null s'il dépasse `max` octets. */
export async function read(req: IncomingMessage, max: number): Promise<string | null> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > max) return null
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}
