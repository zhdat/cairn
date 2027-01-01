import * as maplibregl from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { drawTile } from './clpa'
import { dangerTile } from './dangerTile'
import { reliefTile, SHADE_SIZE } from './relief'
import { snowTile } from './snowTile'
import { sunTile } from './sunTile'

/** Tuiles calculées dans le navigateur : chacune a son protocole. */

maplibregl.setWorkerUrl(workerUrl)
maplibregl.addProtocol('clpa', async ({ url }) => {
  const [z, x, y] = url.slice('clpa://'.length).split('/').map(Number)
  return { data: await drawTile(z, x, y) }
})
maplibregl.addProtocol('snow', async ({ url }, abort) => {
  const [day, z, x, y] = url.slice('snow://'.length).split('/')
  return { data: await snowTile(day, Number(z), Number(x), Number(y), abort.signal) }
})
maplibregl.addProtocol('winter', async ({ url }, abort) => {
  const [day, z, x, y] = url.slice('winter://'.length).split('/')
  return { data: await snowTile(day, Number(z), Number(x), Number(y), abort.signal, true) }
})
maplibregl.addProtocol('relief', async ({ url }, abort) => {
  const [z, x, y] = url.slice('relief://'.length).split('/').map(Number)
  return { data: await reliefTile(z, x, y, abort.signal) }
})

maplibregl.addProtocol('danger', async ({ url }, abort) => {
  const [key, z, x, y] = url.slice('danger://'.length).split('/')
  return { data: await dangerTile(key, Number(z), Number(x), Number(y), abort.signal) }
})
maplibregl.addProtocol('shade', async ({ url }, abort) => {
  const [z, x, y] = url.slice('shade://'.length).split('/').map(Number)
  return { data: await reliefTile(z, x, y, abort.signal, SHADE_SIZE) }
})

maplibregl.addProtocol('sun', async ({ url }, abort) => {
  const [time, z, x, y] = url.slice('sun://'.length).split('/').map(Number)
  return { data: await sunTile(time, z, x, y, abort.signal) }
})
