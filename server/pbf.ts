import { closeSync, fstatSync, openSync, readSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

/** Lecture des fichiers .osm.pbf : juste ce qu'il faut pour les chemins et leur balisage. Format : wiki.openstreetmap.org/wiki/PBF_Format */

type Tags = Record<string, string>
export type Bits = { buf: Buffer; at: number; end: number }
/** Entier à taille variable. Les numéros d'OpenStreetMap dépassent 32 bits, jamais 53. */
function varint(b: Bits): number {
  let [value, scale] = [0, 1]
  for (;;) {
    const byte = b.buf[b.at++]
    value += (byte & 127) * scale
    if (byte < 128) return value
    scale *= 128
  }
}
const signed = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2)
/** Parcourt les champs d'un message : `sub` pour un contenu, `value` pour un nombre. */
function fields(b: Bits, on: (field: number, sub: Bits, value: number) => void) {
  while (b.at < b.end) {
    const key = varint(b)
    const kind = key & 7
    if (kind === 0) on(key >>> 3, b, varint(b))
    else if (kind === 2) {
      const size = varint(b)
      const end = b.at + size
      on(key >>> 3, { buf: b.buf, at: b.at, end }, 0)
      b.at = end
    } else if (kind === 1) b.at += 8
    else if (kind === 5) b.at += 4
    else throw new Error('fichier OpenStreetMap illisible')
  }
}
const list = (b: Bits, delta: boolean): number[] => {
  const out: number[] = []
  for (let last = 0; b.at < b.end; ) out.push(delta ? (last += signed(varint(b))) : varint(b))
  return out
}

export type Visitor = {
  /** `tags` n'est lu que si on le demande : la plupart des objets ne nous intéressent pas. */
  way?(id: number, tags: () => Tags, refs: () => number[]): void
  relation?(id: number, tags: () => Tags, members: () => { type: string; ref: number }[]): void
  /** Degrés. Les nœuds arrivent par numéro croissant. */
  node?(id: number, lon: number, lat: number): void
  /** Les seuls nœuds qui portent la clé `mark`. */
  marked?(tags: Tags, lon: number, lat: number): void
  mark?: string
}
const TYPES = ['node', 'way', 'relation']

function visit(block: Buffer, v: Visitor, key: string | null) {
  const strings: Bits[] = []
  const groups: Bits[] = []
  let [grain, lat0, lon0] = [100, 0, 0]
  fields({ buf: block, at: 0, end: block.length }, (f, sub, n) => {
    if (f === 1) fields(sub, (_, s) => strings.push(s))
    else if (f === 2) groups.push(sub)
    else if (f === 17) grain = n
    else if (f === 19) lat0 = n
    else if (f === 20) lon0 = n
  })
  const text = (i: number) => strings[i].buf.toString('utf8', strings[i].at, strings[i].end)
  const wanted = key === null ? -1 : strings.findIndex((s) => s.end - s.at === key.length && s.buf.toString('latin1', s.at, s.end) === key)
  if (key !== null && wanted < 0) return
  const mark = v.mark && v.marked ? strings.findIndex((s) => s.end - s.at === v.mark!.length && s.buf.toString('latin1', s.at, s.end) === v.mark) : -1
  for (const g of groups)
    fields(g, (f, sub) => {
      if (f === 2 && v.node) {
        let [ids, lats, lons, pairs] = [null as Bits | null, null as Bits | null, null as Bits | null, null as Bits | null]
        fields(sub, (k, s) => void (k === 1 ? (ids = s) : k === 8 ? (lats = s) : k === 9 ? (lons = s) : k === 10 && (pairs = s)))
        const [i, y, x] = [ids!, lats!, lons!] as Bits[]
        // Clés et valeurs de tous les nœuds à la suite, un zéro après chacun.
        const kv = mark >= 0 ? (pairs as Bits | null) : null
        for (let [id, lat, lon] = [0, 0, 0]; i.at < i.end; ) {
          id += signed(varint(i))
          lat += signed(varint(y))
          lon += signed(varint(x))
          v.node(id, (lon0 + grain * lon) / 1e9, (lat0 + grain * lat) / 1e9)
          if (!kv) continue
          const own: number[] = []
          for (let k = 0; kv.at < kv.end && (k = varint(kv)); ) own.push(k, varint(kv))
          if (own.some((k, n) => n % 2 === 0 && k === mark))
            v.marked!(Object.fromEntries(own.flatMap((k, n) => (n % 2 ? [] : [[text(k), text(own[n + 1])]]))), (lon0 + grain * lon) / 1e9, (lat0 + grain * lat) / 1e9)
        }
      }
      if ((f !== 3 || !v.way) && (f !== 4 || !v.relation)) return
      let id = 0
      let [keys, vals] = [[] as number[], [] as number[]]
      let [refs, types] = [null as Bits | null, null as Bits | null]
      fields(sub, (k, s, n) => {
        if (k === 1) id = n
        else if (k === 2) keys = list(s, false)
        else if (k === 3) vals = list(s, false)
        else if (k === (f === 3 ? 8 : 9)) refs = s
        else if (k === 10 && f === 4) types = s
      })
      if (key !== null && !keys.includes(wanted)) return
      const tags = () => Object.fromEntries(keys.map((k, i) => [text(k), text(vals[i])]))
      if (f === 3) v.way!(id, tags, () => (refs ? list(refs, true) : []))
      else
        v.relation!(id, tags, () => {
          const kinds = types ? list(types, false) : []
          return refs ? list(refs, true).map((ref, i) => ({ type: TYPES[kinds[i]], ref })) : []
        })
    })
}

/** Un fichier trié (nœuds, chemins, relations), comme ceux de Geofabrik. */
export function openPbf(file: string) {
  const fd = openSync(file, 'r')
  const total = fstatSync(fd).size
  const bytes = (at: number, size: number) => {
    const b = Buffer.allocUnsafe(size)
    if (readSync(fd, b, 0, size, at) !== size) throw new Error('fichier OpenStreetMap incomplet')
    return b
  }
  const blobs: { at: number; size: number }[] = []
  for (let at = 0; at < total; ) {
    const head = bytes(at + 4, bytes(at, 4).readUInt32BE())
    let [type, size] = ['', 0]
    fields({ buf: head, at: 0, end: head.length }, (f, s, n) => void (f === 1 ? (type = s.buf.toString('latin1', s.at, s.end)) : f === 3 && (size = n)))
    at += 4 + head.length
    if (type === 'OSMData') blobs.push({ at, size })
    at += size
  }
  const load = ({ at, size }: { at: number; size: number }): Buffer => {
    const b = bytes(at, size)
    let out: Buffer | null = null
    fields({ buf: b, at: 0, end: size }, (f, s) => {
      if (f === 1) out = b.subarray(s.at, s.end)
      if (f === 3) out = inflateSync(b.subarray(s.at, s.end))
    })
    if (!out) throw new Error('compression inconnue')
    return out
  }
  /** Premier genre d'objet d'un bloc : 0 nœuds, 1 chemins, 2 relations. */
  const kind = (i: number) => {
    let found = 0
    const block = load(blobs[i])
    fields({ buf: block, at: 0, end: block.length }, (f, s) => {
      if (f === 2) fields(s, (g) => void (found = Math.max(0, g - 2)))
    })
    return found
  }
  const first = (k: number) => {
    let [low, high] = [0, blobs.length]
    while (low < high) {
      const mid = (low + high) >> 1
      if (kind(mid) < k) low = mid + 1
      else high = mid
    }
    return low
  }
  const [ways, relations] = [first(1), first(2)]
  // Un bloc peut mêler deux genres à la limite : on y repasse.
  const run = (from: number, to: number, v: Visitor, key: string | null) => {
    for (let i = Math.max(0, from); i < to; i++) visit(load(blobs[i]), v, key)
  }
  return {
    nodes: (node: NonNullable<Visitor['node']>, mark?: string, marked?: Visitor['marked']) => run(0, ways, { node, mark, marked }, null),
    ways: (key: string, way: NonNullable<Visitor['way']>) => run(ways - 1, relations, { way }, key),
    relations: (key: string, relation: NonNullable<Visitor['relation']>) => run(relations - 1, blobs.length, { relation }, key),
    close: () => closeSync(fd),
  }
}
