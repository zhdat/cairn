import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync, gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Cell, Closed } from './chemins'
import { cut, installedCell, installedClosed, REGIONS, stale } from './sentiers'

let dir: string
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'cairn-'))))
afterEach(() => rmSync(dir, { recursive: true }))

// De quoi écrire un petit fichier .osm.pbf.
const varint = (n: number): number[] => (n < 128 ? [n] : [(n % 128) + 128, ...varint(Math.floor(n / 128))])
const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n)
const num = (f: number, n: number) => [...varint(f * 8), ...varint(n)]
const sub = (f: number, b: number[]) => [...varint(f * 8 + 2), ...varint(b.length), ...b]
const packed = (f: number, l: number[]) => sub(f, l.flatMap(varint))
const deltas = (f: number, l: number[]) => packed(f, l.map((v, i) => zigzag(v - (l[i - 1] ?? 0))))
const bytes = (s: string) => [...Buffer.from(s)]
const blob = (type: string, data: number[]) => {
  const body = [...num(2, data.length), ...sub(3, [...deflateSync(Buffer.from(data))])]
  const head = [...sub(1, bytes(type)), ...num(3, body.length)]
  return [0, 0, 0, head.length, ...head, ...body]
}
const words = ['', 'highway', 'path', 'residential', 'type', 'route', 'hiking', 'ref', 'GR 5', 'private', 'access', 'amenity', 'parking', 'fee', 'no']
const w = (s: string) => words.indexOf(s)
const block = (group: number[]) => blob('OSMData', [...sub(1, words.flatMap((s) => sub(1, bytes(s)))), ...sub(2, group)])
const tags = (t: Record<string, string>) => [...packed(2, Object.keys(t).map(w)), ...packed(3, Object.values(t).map(w))]
const way = (id: number, t: Record<string, string>, refs: number[]) => sub(3, [...num(1, id), ...tags(t), ...deltas(8, refs)])
const BIG = 13_000_000_000
// Nœuds : longitude, latitude en dix-millionièmes de degré ; le dernier est dans le carré voisin.
const nodes: [number, number, number][] = [[1, 61000000, 451000000], [2, 61010000, 451010000], [BIG, 63000000, 451000000]]
const file = () => {
  const path = join(dir, 'essai.osm.pbf')
  writeFileSync(path, Buffer.from([
    ...blob('OSMHeader', []),
    ...block(sub(2, [...deltas(1, nodes.map((n) => n[0])), ...deltas(8, nodes.map((n) => n[2])), ...deltas(9, nodes.map((n) => n[1])), ...packed(10, [0, w('amenity'), w('parking'), w('fee'), w('no'), 0, 0])])),
    ...block([...way(10, { highway: 'path' }, [2, 1]), ...way(11, { highway: 'residential' }, [1, BIG]), ...way(13, { amenity: 'parking', access: 'private' }, [1, 2, 1]), ...way(12, { highway: 'path', access: 'private' }, [1, 2])]),
    ...block(sub(4, [...num(1, 5), ...tags({ type: 'route', route: 'hiking', ref: 'GR 5' }), ...packed(8, [0]), ...deltas(9, [10]), ...packed(10, [1])])),
  ]))
  return path
}

it('découpe un fichier en carrés, avec le balisage, sans les voies privées', () => {
  const cells = new Map<string, Cell>()
  const closed = new Map<string, Closed[]>()
  cut(file(), (c, v, shut) => (cells.set(c, v), closed.set(c, shut)))
  expect(closed.get('24-180')).toEqual([{ id: 12, p: [6100000, 45100000, 1000, 1000] }])
  expect(closed.get('25-180')).toEqual([])
  expect([...cells.keys()].sort()).toEqual(['24-180', '25-180'])
  const { ways, names } = cells.get('24-180')!
  expect(names).toEqual(['GR 5'])
  expect(ways).toEqual([
    { id: 10, k: 0, m: 2, hard: false, g: 2, n: [0], p: [6101000, 45101000, -1000, -1000] },
    { id: 11, k: 3, m: 0, hard: false, n: [], p: [6100000, 45100000, 200000, 0] },
  ])
  // Un point, et un contour réduit à son centre ; le parking privé reste signalé comme tel.
  expect(cells.get('24-180')!.parks).toEqual([{ at: [6101000, 45101000], fee: false }, { at: [6100500, 45100500], closed: true }])
  // Une voie à cheval est entière dans les deux.
  expect(cells.get('25-180')!.ways.map((x) => x.id)).toEqual([11])
})

it('réunit les régions d’un même carré, et ne dit « rien ici » que si toute la France est installée', () => {
  const put = (r: string, value: Cell) => writeFileSync(join(dir, r, '24-180.json.gz'), gzipSync(JSON.stringify(value)))
  const read = (b: Buffer | null) => b && (JSON.parse(gunzipSync(b).toString()) as Cell)
  const one = (id: number, name: string) => ({ ways: [{ id, k: 0, m: 1, hard: false, n: [0], p: [0, 0, 1, 1] }], names: [name] })
  for (const r of REGIONS.slice(0, 2)) mkdirSync(join(dir, r))
  expect(installedCell(dir, 24, 180)).toBeNull()
  put(REGIONS[0], one(1, 'A'))
  put(REGIONS[1], { ways: [...one(1, 'B').ways, ...one(2, 'B').ways], names: ['B'] })
  const both = read(installedCell(dir, 24, 180))!
  expect(both.ways.map((x) => [x.id, both.names[x.n[0]]])).toEqual([[1, 'A'], [2, 'B']])
  for (const r of REGIONS.slice(2)) mkdirSync(join(dir, r))
  expect(read(installedCell(dir, 1, 1))).toMatchObject({ ways: [], names: [] })
})

it('ne dit « aucun sentier interdit » que si toutes les régions les connaissent', () => {
  for (const r of REGIONS) mkdirSync(join(dir, r))
  expect(installedClosed(dir, 24, 180)).toBeNull()
  expect(stale(dir)).toEqual(REGIONS)
  for (const r of REGIONS) writeFileSync(join(dir, r, 'interdits'), '')
  // Installée avant que l'état des sentiers soit gardé : à refaire.
  expect(stale(dir)).toEqual(REGIONS)
  for (const r of REGIONS) writeFileSync(join(dir, r, 'etat'), '')
  expect(stale(dir)).toEqual([])
  const read = () => JSON.parse(gunzipSync(installedClosed(dir, 24, 180)!).toString())
  expect(read()).toEqual([])
  for (const r of REGIONS.slice(0, 2)) writeFileSync(join(dir, r, '24-180.interdits.json.gz'), gzipSync(JSON.stringify([{ id: 1, p: [0, 0, 1, 1] }])))
  expect(read()).toEqual([{ id: 1, p: [0, 0, 1, 1] }])
})
