import * as maplibregl from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { age, cause, CAUSES, type Avalanche } from './avalanches'
import { CLPA, drawTile } from './clpa'
import { CLOSED_LAYER, closedCard, closedData, type ClosedPath } from './closed'
import { period, QUIET_COLOR, quietData, type Zone } from './quiet'
import { Compass } from './compass'
import { useCursorMark, type Cursor } from './cursor'
import type { Night } from './proposal'
import type { LonLat } from './geo'
import type { Judged } from './hazard'
import { PLAN, SLOPES, tiles, type Place } from './ign'
import { KNOWN } from './known'
import { lightenMoves, refine } from './lightMesh'
import { PATHS, type Bounds, type Kind, type Parcours } from './parcours'
import { RELIEF, RELIEF_ZOOM, readRelief, reliefTile, SHADE, SHADE_SIZE, SHADE_ZOOM } from './relief'
import { DANGER_ZOOMS, dangerTile } from './dangerTile'
import { AGAINST_PAINT } from './oneway'
import { flatten, type Leg } from './route'
import { SNOW, SNOW_ZOOMS, snowTile, WINTER } from './snowTile'
import { addArrows, JUDGED, judgedData, previewData, PREVIEWS, SHOWN_PREVIEW, type Previews } from './trackLayers'
import { TRACES_ZOOM, type Traces } from './useTraces'
import { sunAt } from './sun'
import { SUN, SUN_ZOOMS, sunTile } from './sunTile'
import { REPORT_LAYER, reportFeatures, reportIcon, type Report } from './reports'
import type { Lieu } from './lieux'
import type { Webcam } from './webcams'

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

export type Base = 'plan' | 'photo' | 'snow'
export type PastState = 'loading' | 'ok' | 'error'
/** Itinéraires d'hiver, en lignes. */
const TRACES = ['traces', 'traces-tricky']
/** Itinéraires au même endroit. `id` : parcours OpenStreetMap ; sans lui, trace d'hiver, désignée par son nom. */
export type Choice = { at: LonLat; routes: { name: string; note?: string; id?: string }[] }
type Props = {
  /** Points modifiables, tels qu'affichés. */
  points: LonLat[]
  legs: Leg[]
  /** Un clic sur la carte prolonge la trace. Déplacer un point reste possible dans tous les cas. */
  drawing: boolean
  /** Le prochain clic sur la trace choisit un bout de la portion à modifier. */
  parting: boolean
  /** Portion choisie, ou en cours de retraçage. */
  portion: { path: LonLat[]; ends: LonLat[] } | null
  /** Retraçage : points entre lesquels on trace ; le reste ne se modifie pas. */
  retrace: { from: number; to: number } | null
  /** Points masqués : seule la ligne reste, et elle ne se modifie plus. */
  bare: boolean
  selected: number | null
  base: Base
  /** Jour de l'image satellite ; null = pas encore connu. */
  snowDay: string | null
  slopes: number
  /** Adresse des tuiles de la carte du risque ; null = masquée. */
  danger: string | null
  /** Points en terrain avalancheux typique, et passages à pied probables. */
  rings: { at: LonLat; grade: number }[]
  walks: LonLat[][]
  /** Points clés, numérotés dans l'ordre. */
  keys: LonLat[]
  webcams: Webcam[]
  /** Entrées de grottes. */
  caves: Lieu[]
  /** Vue en relief, orientable. */
  relief: boolean
  /** Vue photo : instant (ms) dont on montre le soleil ; null = lumière ordinaire. */
  sun: number | null
  /** Vue photo : ombrage du relief sur le fond « Neige ». */
  shadows: boolean
  /** Vue photo : images, ombrage et relief deux fois plus fins, donc plus longs à charger. */
  hd: boolean
  /** Vue photo, fond « Neige » : détail reconstitué d'après la pente et la photo d'été. */
  winter: boolean
  cursor: Cursor
  /** Points du profil, dans le même ordre. */
  line: { lon: number; lat: number }[]
  /** Cadrage demandé ; un nouvel objet déclenche le déplacement. */
  target: { points: LonLat[]; /** Serrer au plus près, pour un passage. */ close?: boolean } | null
  /** Largeur et hauteur (px) masquées par les panneaux. */
  inset: { left: number; bottom: number }
  /** Boutons ajoutés à ceux de la carte. */
  controls: ReactNode
  /** Trace découpée par verdict de la méthode de réduction ; vide = pas encore jugée. */
  judged: Judged[]
  /** Passages à surveiller, et l'indice de celui à faire ressortir (-1 = aucun). */
  spots: LonLat[][]
  spot: number
  /** Itinéraires connus et avalanches passées. */
  known: boolean
  /** Les mêmes itinéraires en lignes, vus de près. */
  traces: Traces
  past: boolean
  /** Zones sensibles pour la faune à montrer. */
  quiet: Zone[]
  /** Sentiers interdits au public. */
  closed: ClosedPath[]
  /** Avalanches signalées à afficher. */
  seen: Avalanche[]
  /** Signalements des utilisateurs, et jour de la sortie : les plus anciens sont estompés. */
  reports: Report[]
  day: string
  /** Le prochain clic choisit l'endroit d'un signalement. */
  placing: boolean
  onPlace(at: LonLat): void
  onReport(id: string): void
  /** Parcours de trail et de vélo à afficher. */
  parcours: Parcours[]
  /** Lieu trouvé par la recherche, marqué d'une épingle. */
  found: Place | null
  /** Nuits d'une randonnée de plusieurs jours. */
  nights: Night[]
  /** Où laisser la voiture. */
  park: LonLat | undefined
  /** Itinéraires trouvés à l'endroit touché. */
  choice: Choice | null
  /** Itinéraires proposés, à comparer avant d'en charger un ; la carte ne sert alors qu'à ça. */
  previews: Previews | null
  onPreview(i: number): void
  onLook(at: LonLat, radius: number): void
  onChoose(route: Choice['routes'][number], at: LonLat): void
  onChoice(c: Choice): void
  onForget(): void
  onLayerError(): void
  onReliefError(): void
  onSnowError(): void
  onSunError(): void
  onDangerState(s: PastState): void
  onView(center: LonLat, zoom: number, bounds: Bounds): void
  onReliefLoading(loading: boolean): void
  onPastState(s: PastState): void
  /** `reach` : marge du doigt ou de la souris, en mètres. */
  onPart(at: LonLat, reach: number): void
  onAdd(p: LonLat): void
  onInsert(index: number, p: LonLat): void
  onMove(index: number, p: LonLat): void
  onSelect(index: number | null): void
  onLink(index: number): void
  onRemove(index: number): void
  onSlopeError(): void
  onSlopeLoading(loading: boolean): void
}

const ATTRIBUTION = '© <a href="https://geoservices.ign.fr">IGN</a> Géoplateforme'
/** Opacité d'un passage, réglée sans toucher aux données : les remplacer ferait clignoter le halo. */
const SHOWN: maplibregl.ExpressionSpecification = ['coalesce', ['feature-state', 'shown'], 0]
const FADE = 280
const PHOTO = 'ORTHOIMAGERY.ORTHOPHOTOS'
const VIEW = 'cairn.view'
const PETZL = 'Itinéraires d’hiver © <a href="https://www.petzl.com/fondation/s/?language=fr">Fondation Petzl</a>, IGN'
/** Sans fondu : sur des calques transparents, il fait clignoter les tuiles une à une. */
const STEADY = { 'raster-fade-duration': 0 }
const LINES = ['line', 'line-unsure']
/** Repères qui ouvrent une fiche. */
const MARKS = ['seen', 'webcams', 'caves', 'reports']

const trackData = (points: LonLat[], legs: Leg[], selected: number | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    ...legs.map((l, i) => ({
      type: 'Feature' as const,
      properties: { leg: i, sure: l.state === 'ok' },
      geometry: { type: 'LineString' as const, coordinates: l.path },
    })),
    // Par-dessus le tronçon : ce qui rejoint le chemin en ligne droite.
    ...legs.flatMap((l, i) =>
      (l.loose ?? []).map((path) => ({ type: 'Feature' as const, properties: { leg: i, sure: false }, geometry: { type: 'LineString' as const, coordinates: path } })),
    ),
    ...legs.flatMap((l) =>
      (l.against ?? []).map((path) => ({ type: 'Feature' as const, properties: { against: true }, geometry: { type: 'LineString' as const, coordinates: path } })),
    ),
    // La trace d'un seul tenant, pour ses flèches.
    ...(legs.length ? [{ type: 'Feature' as const, properties: { whole: true }, geometry: { type: 'LineString' as const, coordinates: flatten(points, legs) } }] : []),
    ...points.map((p, i) => ({
      type: 'Feature' as const,
      properties: {
        i,
        role: i === selected ? 'selected' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'mid',
      },
      geometry: { type: 'Point' as const, coordinates: p },
    })),
  ],
})

const NOTHING: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

const seenData = (seen: Avalanche[]): GeoJSON.FeatureCollection => {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  return {
    type: 'FeatureCollection',
    features: seen.map((a) => ({
      type: 'Feature',
      properties: { id: a.id, age: age(a.date, today) },
      geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
    })),
  }
}

function quietCard(zones: Zone[]): HTMLElement {
  const box = document.createElement('div')
  box.className = 'seen-card'
  for (const z of zones) {
    const [name, text] = [document.createElement('b'), document.createElement('p')]
    name.textContent = z.name
    text.textContent = `Sensible ${period(z.months)}.${z.rules.length ? ` ${z.rules.join(', ')}.` : ''}`
    box.append(name, text)
    if (!z.url) continue
    const a = document.createElement('a')
    Object.assign(a, { href: z.url, target: '_blank', rel: 'noreferrer', textContent: "Ce qu'il faut savoir" })
    box.append(a)
  }
  return box
}

function describe(a: Avalanche): HTMLElement {
  const box = document.createElement('div')
  box.className = 'seen-card'
  const line = (tag: string, text: string) => {
    const e = document.createElement(tag)
    e.textContent = text
    if (text) box.append(e)
    return e
  }
  const day = new Date(`${a.date}T12:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  line('b', `Avalanche du ${day}`)
  const why = cause(a.text)
  line('span', CAUSES[why] + (why === 'unknown' ? '' : ', d’après le récit')).className = `cause ${why}`
  line('p', a.place)
  const aspect = a.aspect.replaceAll('W', 'O')
  const height = a.start === null ? '' : `départ à ${a.start} m${a.stop === null ? '' : `, arrêt à ${a.stop} m`}`
  line('p', [aspect && `Versant ${aspect}`, height].filter(Boolean).join(' · '))
  line('p', a.text).className = 'text'
  const link = line('a', 'Voir sur data-avalanche.org') as HTMLAnchorElement
  link.href = `https://www.data-avalanche.org/avalanche/${encodeURIComponent(a.id)}`
  link.target = '_blank'
  link.rel = 'noreferrer'
  return box
}

function camCard(c: Webcam): HTMLElement {
  const box = document.createElement('div')
  box.className = 'seen-card'
  const add = (tag: string, text: string) => {
    const e = document.createElement(tag)
    e.textContent = text
    box.append(e)
    return e
  }
  const link = (text: string, href: string) => Object.assign(add('a', text) as HTMLAnchorElement, { href, target: '_blank', rel: 'noreferrer' })
  add('b', c.name)
  if (c.ele !== null) add('span', `${c.ele} m`)
  link('Ouvrir la webcam', c.url)
  link('Fiche Camptocamp', `https://www.camptocamp.org/waypoints/${c.id}`)
  return box
}

function caveCard(c: Lieu): HTMLElement {
  const box = document.createElement('div')
  box.className = 'seen-card'
  const add = (tag: string, text: string) => box.append(Object.assign(document.createElement(tag), { textContent: text }))
  add('b', c.name || 'Grotte sans nom')
  if (c.ele !== undefined) add('span', `${c.ele} m`)
  if (c.closed) add('p', 'Accès interdit ou privé.')
  return box
}

/** Entrée de grotte : une arche sombre. */
function caveIcon(): ImageData {
  const size = 44
  const ctx = new OffscreenCanvas(size, size).getContext('2d')!
  const disc = (r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  disc(22, '#fff')
  disc(18, '#5b4636')
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(12, 31)
  ctx.lineTo(12, 23)
  ctx.arc(22, 23, 10, Math.PI, 0)
  ctx.lineTo(32, 31)
  ctx.lineTo(27, 31)
  ctx.lineTo(27, 25)
  ctx.arc(22, 25, 5, 0, Math.PI, true)
  ctx.lineTo(17, 31)
  ctx.fill()
  return ctx.getImageData(0, 0, size, size)
}

/** Pictogramme dessiné ici : une image chargée arriverait après les points. */
function camIcon(): ImageData {
  const [w, h] = [56, 44]
  const ctx = new OffscreenCanvas(w, h).getContext('2d')!
  const box = (x: number, y: number, dx: number, dy: number, r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, dx, dy, r)
    ctx.fill()
  }
  box(0, 0, w, h, 14, '#fff')
  box(4, 4, w - 8, h - 8, 10, '#0f5e59')
  box(13, 14, 20, 16, 4, '#fff')
  ctx.beginPath()
  ctx.moveTo(35, 22)
  ctx.lineTo(43, 15)
  ctx.lineTo(43, 29)
  ctx.fill()
  return ctx.getImageData(0, 0, w, h)
}

function savedView(): { center: LonLat; zoom: number } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW) ?? '')
    if (Number.isFinite(v.zoom) && v.center.every(Number.isFinite)) return v
  } catch {
    // Première visite.
  }
  return { center: [6.4, 45.2], zoom: 7.5 }
}

export const MapView = memo(function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [slot] = useState(() => {
    const el = document.createElement('div')
    el.className = 'maplibregl-ctrl maplibregl-ctrl-group rail'
    return el
  })

  useEffect(() => {
    const raster = (layer: string, maxzoom: number, format?: string) => ({
      type: 'raster' as const,
      tiles: [tiles(layer, format)],
      tileSize: 256,
      maxzoom,
      attribution: ATTRIBUTION,
    })
    const map = new maplibregl.Map({
      container: box.current!,
      ...savedView(),
      maxZoom: 18.5,
      // À plat, la carte tourne à la souris mais ne s'incline pas : l'inclinaison est réservée à la 3D.
      touchPitch: false,
      maxPitch: 0,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          plan: raster(PLAN, 19),
          photo: raster(PHOTO, 19, 'image/jpeg'),
          // Vue de loin, quelques tuiles pour tout l'écran : elle évite des trous gris pendant que le détail arrive.
          'plan-far': raster(PLAN, 12),
          'photo-far': raster(PHOTO, 12, 'image/jpeg'),
          shade: { type: 'raster-dem', tiles: [SHADE], tileSize: SHADE_SIZE, minzoom: 12, maxzoom: SHADE_ZOOM, encoding: 'terrarium' },
          // Vue photo : la moitié de la taille d'affichage, donc deux fois plus de détails sur un écran fin.
          'photo-hd': { ...raster(PHOTO, 19, 'image/jpeg'), tileSize: 128 },
          'shade-hd': { type: 'raster-dem', tiles: [SHADE], tileSize: SHADE_SIZE / 2, minzoom: 12, maxzoom: SHADE_ZOOM + 1, encoding: 'terrarium' },
          // Pas plus fin : à 128, deux fois moins d'images par seconde (Mali-G720) pour une différence à peine visible.
          'relief-hd': { type: 'raster-dem', tiles: [SHADE], tileSize: 256, maxzoom: SHADE_ZOOM, encoding: 'terrarium', attribution: ATTRIBUTION },
          slopes: raster(SLOPES, 16),
          known: {
            ...raster(KNOWN, 16),
            minzoom: 6,
            attribution: PETZL,
          },
          traces: { type: 'geojson', data: NOTHING, attribution: PETZL },
          past: {
            type: 'raster',
            tiles: [CLPA],
            tileSize: 512,
            minzoom: 7,
            maxzoom: 15,
            attribution: 'CLPA © <a href="https://www.avalanches.fr">INRAE</a>, <a href="https://www.georisques.gouv.fr">Géorisques</a>',
          },
          quiet: { type: 'geojson', data: NOTHING, attribution: 'Zones sensibles © <a href="https://biodiv-sports.fr">Biodiv\'Sports</a> (LPO)' },
          closed: { type: 'geojson', data: NOTHING, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
          relief: {
            type: 'raster-dem',
            tiles: [RELIEF],
            tileSize: 256,
            maxzoom: RELIEF_ZOOM,
            encoding: 'terrarium',
            attribution: ATTRIBUTION,
          },
          // Sans simplification, le halo, les couleurs et la trace restent superposés à tous les zooms.
          spots: { type: 'geojson', data: NOTHING, tolerance: 0 },
          seen: {
            type: 'geojson',
            data: seenData([]),
            attribution: 'Avalanches signalées © <a href="https://www.data-avalanche.org">data-avalanche.org</a>',
          },
          track: { type: 'geojson', data: trackData([], [], null), tolerance: 0, attribution: 'Itinéraires © OpenStreetMap' },
          judged: { type: 'geojson', data: NOTHING, tolerance: 0 },
          portion: { type: 'geojson', data: NOTHING, tolerance: 0 },
          walks: { type: 'geojson', data: NOTHING, tolerance: 0 },
          previews: { type: 'geojson', data: NOTHING },
          rings: { type: 'geojson', data: NOTHING },
          reports: { type: 'geojson', data: NOTHING },
          caves: { type: 'geojson', data: NOTHING, attribution: 'Grottes © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
          webcams: {
            type: 'geojson',
            data: NOTHING,
            attribution: 'Webcams © <a href="https://www.camptocamp.org">Camptocamp</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/deed.fr">CC BY-SA</a>)',
          },
          parcours: { type: 'geojson', data: NOTHING, attribution: 'Parcours © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, parcs et départements (<a href="https://geotrek.fr">Geotrek</a>)' },
        },
        layers: [
          // Visible là où l'image satellite manque : une photo d'été y ferait croire à l'absence de neige.
          { id: 'blank', type: 'background', paint: { 'background-color': '#c3cad1' } },
          { id: 'plan-far', type: 'raster', source: 'plan-far', paint: STEADY },
          { id: 'photo-far', type: 'raster', source: 'photo-far', layout: { visibility: 'none' }, paint: STEADY },
          { id: 'plan', type: 'raster', source: 'plan', paint: STEADY },
          { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' }, paint: STEADY },
          { id: 'photo-hd', type: 'raster', source: 'photo-hd', layout: { visibility: 'none' }, paint: STEADY },
          ...['shade', 'shade-hd'].map((id): maplibregl.HillshadeLayerSpecification => ({
            id,
            type: 'hillshade',
            source: id,
            minzoom: 13,
            layout: { visibility: 'none' },
            paint: {
              // Le soleil d'hiver au passage du satellite, vers 11 h 30 : les ombres s'accordent à celles de l'image.
              'hillshade-illumination-direction': 165,
              'hillshade-illumination-anchor': 'map',
              'hillshade-exaggeration': 0.45,
              'hillshade-shadow-color': '#1d2f4a',
              'hillshade-accent-color': '#1d2f4a',
              // Presque aucun éclaircissement : une face rocheuse nue paraîtrait enneigée.
              'hillshade-highlight-color': 'rgba(255, 255, 255, 0.08)',
            },
          })),
          { id: 'slopes', type: 'raster', source: 'slopes', paint: STEADY },
          { id: 'past', type: 'raster', source: 'past', layout: { visibility: 'none' }, paint: { ...STEADY, 'raster-opacity': 0.45 } },
          { id: 'quiet', type: 'fill', source: 'quiet', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': QUIET_COLOR, 'fill-opacity': 0.25 } },
          { id: 'quiet-edge', type: 'line', source: 'quiet', paint: { 'line-color': QUIET_COLOR, 'line-width': 2, 'line-dasharray': [3, 1.5] } },
          { id: 'known', type: 'raster', source: 'known', layout: { visibility: 'none' }, paint: STEADY },
          // Comme sur l'image de l'IGN : même bleu, passages délicats en pointillés.
          ...[false, true].map((tricky): maplibregl.LineLayerSpecification => ({
            id: tricky ? 'traces-tricky' : 'traces',
            type: 'line',
            source: 'traces',
            minzoom: TRACES_ZOOM,
            filter: ['==', ['get', 'tricky'], tricky],
            layout: { visibility: 'none', 'line-cap': tricky ? 'butt' : 'round', 'line-join': 'round' },
            paint: { 'line-color': '#003dc4', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 4], ...(tricky && { 'line-dasharray': [1.4, 1.1] }) },
          })),
          CLOSED_LAYER,
          ...(['parcours-casing', 'parcours'] as const).map((id): maplibregl.LineLayerSpecification => ({
            id,
            type: 'line',
            source: 'parcours',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': id === 'parcours' ? ['get', 'color'] : '#fff',
              'line-opacity': id === 'parcours' ? 0.9 : 0.75,
              'line-width': ['interpolate', ['linear'], ['zoom'], 6, id === 'parcours' ? 1.5 : 3, 13, id === 'parcours' ? 3.5 : 6.5],
            },
          })),
          {
            id: 'spot-casing',
            type: 'line',
            source: 'spots',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#fff', 'line-width': 38, 'line-opacity': SHOWN },
          },
          {
            id: 'spot',
            type: 'line',
            source: 'spots',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#00b0f0', 'line-width': 30, 'line-opacity': SHOWN },
          },
          {
            id: 'portion',
            type: 'line',
            source: 'portion',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#00b0f0', 'line-width': 22, 'line-opacity': 0.75 },
          },
          {
            id: 'casing',
            type: 'line',
            source: 'track',
            filter: ['has', 'leg'],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#fff', 'line-width': 9 },
          },
          {
            id: 'line',
            type: 'line',
            source: 'track',
            filter: ['has', 'leg'],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#1757ac', 'line-width': 5.5 },
          },
          JUDGED,
          // À vélo, ce qui se prend à contresens.
          {
            id: 'against',
            type: 'line',
            source: 'track',
            filter: ['has', 'against'],
            layout: { 'line-cap': 'round' },
            paint: AGAINST_PAINT,
          },
          // Itinéraire non trouvé : des coupures blanches laissent voir le verdict en dessous.
          {
            id: 'line-unsure',
            type: 'line',
            source: 'track',
            filter: ['==', ['get', 'sure'], false],
            paint: { 'line-color': '#fff', 'line-width': 6, 'line-dasharray': [1, 1.6] },
          },
          {
            id: 'walks',
            type: 'line',
            source: 'walks',
            minzoom: 11.5,
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#fff', 'line-width': 3, 'line-dasharray': [0, 2.4] },
          },
          // Un anneau de plus par degré. Le liseré blanc les détache des pentes colorées.
          ...[1, 2, 3].flatMap((grade) =>
            [3.4, 1.6].map((width, k): maplibregl.CircleLayerSpecification => ({
              id: `ring-${grade}-${k}`,
              type: 'circle',
              source: 'rings',
              minzoom: 11.5,
              filter: ['>=', ['get', 'grade'], grade],
              paint: {
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3 + 2 * grade, 15, 5 + 3.5 * grade],
                'circle-color': 'transparent',
                'circle-stroke-color': k ? '#3f4a55' : '#fff',
                'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, width * 0.6, 15, width],
              },
            })),
          ),
          {
            id: 'seen',
            type: 'circle',
            source: 'seen',
            layout: { 'circle-sort-key': ['-', ['get', 'age']] },
            paint: {
              'circle-radius': 8,
              'circle-color': ['match', ['get', 'age'], 0, '#7c2dd8', 1, '#0891b2', '#8a97a3'],
              'circle-stroke-color': '#fff',
              'circle-stroke-width': 2.5,
            },
          },
          ...PREVIEWS,
          {
            id: 'vertices',
            type: 'circle',
            source: 'track',
            filter: ['has', 'role'],
            paint: {
              'circle-radius': ['match', ['get', 'role'], 'mid', 4.5, 7],
              'circle-color': ['match', ['get', 'role'], 'selected', '#191919', 'mid', '#fff', '#1757ac'],
              'circle-stroke-color': ['match', ['get', 'role'], 'mid', '#1757ac', '#fff'],
              'circle-stroke-width': 2,
            },
          },
          {
            id: 'portion-ends',
            type: 'circle',
            source: 'portion',
            filter: ['==', ['geometry-type'], 'Point'],
            paint: { 'circle-radius': 9, 'circle-color': '#00b0f0', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 },
          },
        ],
      },
    })
    mapRef.current = map
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    // En bas, chaque contrôle se place au-dessus des précédents.
    map.addControl(new maplibregl.ScaleControl(), 'bottom-right')
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }),
      'bottom-right',
    )
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    map.addControl(new Compass(), 'bottom-right')
    map.addControl({ onAdd: () => slot, onRemove: () => slot.remove() }, 'bottom-right')

    map.once('style.load', () => {
      addArrows(map, 'track', ['has', 'whole'], 'vertices')
      addArrows(map, 'previews', SHOWN_PREVIEW, 'previews-start')
      map.addImage('cave', caveIcon(), { pixelRatio: 2 })
      // De loin, celles qui se chevauchent sont omises : il y en a plus de dix mille.
      map.addLayer({ id: 'caves', type: 'symbol', source: 'caves', layout: { 'icon-image': 'cave', 'icon-allow-overlap': ['step', ['zoom'], false, 13, true] } }, 'vertices')
      map.addImage('webcam', camIcon(), { pixelRatio: 2 })
      map.addLayer({ id: 'webcams', type: 'symbol', source: 'webcams', layout: { 'icon-image': 'webcam', 'icon-allow-overlap': true } }, 'vertices')
      map.addImage('danger-mark', reportIcon(true), { pixelRatio: 2 })
      map.addImage('info-mark', reportIcon(false), { pixelRatio: 2 })
      map.addLayer(REPORT_LAYER as maplibregl.SymbolLayerSpecification, 'vertices')
    })

    const source = () => map.getSource('track') as maplibregl.GeoJSONSource
    /** Élément de la trace sous le pointeur, avec une marge adaptée au doigt. */
    const hit = (pt: { x: number; y: number }, layers: string[], margin: number) =>
      layers.every((l) => map.getLayer(l)) &&
      map
        .queryRenderedFeatures(
          [
            [pt.x - margin, pt.y - margin],
            [pt.x + margin, pt.y + margin],
          ],
          { layers },
        )
        .at(0)?.properties
    const pathsAt = ({ x, y }: { x: number; y: number }): Choice['routes'] => {
      if (!map.getLayer('parcours')) return []
      const m = margin + 2
      const all = map.queryRenderedFeatures([[x - m, y - m], [x + m, y + m]], { layers: ['parcours'] })
      const routes = all.map(({ properties: q }) => ({
        id: q.id as string,
        name: q.name as string,
        // Même nom et même longueur : le même parcours, publié par deux sources.
        same: q.km ? `${q.name}|${Math.round(q.km)}` : q.id,
        note: [PATHS[q.kind as Kind].label, q.km && `${String(q.km).replace('.', ',')} km`, q.by].filter(Boolean).join(' · '),
      }))
      return [...new Map(routes.map((r) => [r.same, r])).values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')).slice(0, 30)
    }
    /** Tronçon sous le pointeur. Points masqués, tirer sur la ligne en créerait un qu'on ne verrait pas. */
    const hitLine = (pt: { x: number; y: number }, margin: number) => (latest.current.bare ? undefined : hit(pt, LINES, margin))
    /** En 3D, on peut toucher le ciel : la position rendue par la carte ne correspond alors à rien. */
    const sky = (pt: { x: number; y: number }, at: maplibregl.LngLat) => {
      if (!map.getTerrain()) return false
      // Au ras de l'horizon, quelques pixels valent des kilomètres : au-delà de six largeurs de carte, on ignore.
      const metresPerPixel = (40075016 / (512 * 2 ** map.getZoom())) * Math.cos((at.lat * Math.PI) / 180)
      if (at.distanceTo(map.getCenter()) > 6 * map.getContainer().clientWidth * metresPerPixel) return true
      const back = map.project(at)
      return !(Math.hypot(back.x - pt.x, back.y - pt.y) < 25)
    }
    let margin = 5
    /** Point modifiable : pendant un retraçage, seulement ceux de la portion, sans ses bouts. */
    const inside = (i: number) => {
      const { retrace: r } = latest.current
      return !r || (i > r.from && i < r.to)
    }
    /** `pull` : on tire sur la ligne, ce qui y crée un point. */
    let drag: { i: number; at: LonLat; from: { x: number; y: number }; pull: boolean; moved: boolean } | null = null
    let swallowClick = false
    type Pointer = maplibregl.MapMouseEvent | maplibregl.MapTouchEvent

    // MapLibre tourne déjà avec Ctrl : Cmd fait pareil, pour les pavés tactiles sans bouton droit.
    const turning = (e: MouseEvent) => e.button === 0 && (e.ctrlKey || e.metaKey)
    map.getCanvasContainer().addEventListener('mousedown', (e) => turning(e) && !e.ctrlKey && Object.defineProperty(e, 'ctrlKey', { value: true }), { capture: true })

    const down = (e: Pointer) => {
      const touch = 'touches' in e.originalEvent
      margin = touch ? 16 : 6
      swallowClick = false
      drag = null
      if (touch && (e.originalEvent as TouchEvent).touches.length > 1) return
      if (!touch && (e.originalEvent as MouseEvent).button !== 0) return
      // On tourne la vue, même en partant de la trace ; un geste trop court ne pose pas de point.
      if (!touch && turning(e.originalEvent as MouseEvent)) return void (swallowClick = true)
      const { drawing, selected, placing, parting, retrace } = latest.current
      if (placing || parting) return
      const start = { at: e.lngLat.toArray() as LonLat, from: e.point, moved: false }
      const v = hit(e.point, ['vertices'], margin)
      // Au doigt, hors tracé, il faut d'abord toucher le point : sinon on le déplacerait en bougeant la carte.
      if (v && inside(v.i) && (!touch || drawing || v.i === selected)) drag = { i: v.i, pull: false, ...start }
      const l = !v && !touch && (drawing || !hit(e.point, MARKS, margin)) && hitLine(e.point, margin)
      if (l && (!retrace || (l.leg >= retrace.from && l.leg < retrace.to))) drag = { i: l.leg + 1, pull: true, ...start }
      if (drag) e.preventDefault()
    }
    const preview = ({ i, at, pull }: NonNullable<typeof drag>) => {
      const { points, legs } = latest.current
      if (pull) {
        const bent: Leg[] = [
          { path: [points[i - 1], at], state: 'pending' },
          { path: [at, points[i]], state: 'pending' },
        ]
        return trackData(points.toSpliced(i, 0, at), legs.toSpliced(i - 1, 1, ...bent), i)
      }
      // Les points superposés (boucle, aller-retour) bougent ensemble.
      const together = points.map((q) => q[0] === points[i][0] && q[1] === points[i][1])
      const next = points.map((q, k) => (together[k] ? at : q))
      const near = legs.map((l, k): Leg =>
        together[k] || together[k + 1] ? { path: [next[k], next[k + 1]], state: 'pending' } : l,
      )
      return trackData(next, near, i)
    }
    const follow = (e: Pointer) => {
      if (drag) {
        if (sky(e.point, e.lngLat)) return
        drag.at = e.lngLat.toArray() as LonLat
        if (Math.hypot(e.point.x - drag.from.x, e.point.y - drag.from.y) > 3) drag.moved = true
        if (drag.moved) source().setData(preview(drag))
      } else if (!('touches' in e.originalEvent) && !map.isMoving()) {
        const { drawing, previews, placing, parting } = latest.current
        if (placing) return void (map.getCanvas().style.cursor = 'crosshair')
        if (parting) return void (map.getCanvas().style.cursor = hit(e.point, LINES, 12) ? 'pointer' : '')
        if (previews) return void (map.getCanvas().style.cursor = hit(e.point, ['previews-others'], 6) ? 'pointer' : '')
        const v = hit(e.point, ['vertices'], 6)
        const over = v ? (drawing ? 'pointer' : 'grab') : !drawing && hit(e.point, [...MARKS, 'parcours', ...TRACES], 6) ? 'pointer' : hitLine(e.point, 6) ? 'grab' : drawing ? 'crosshair' : ''
        map.getCanvas().style.cursor = over
      }
    }
    /** Dernier mouvement reçu, traité une seule fois par image : une souris en envoie bien plus. */
    let queued: Pointer | null = null
    let frame = 0
    const flush = () => {
      cancelAnimationFrame(frame)
      frame = 0
      const e = queued
      queued = null
      if (e) follow(e)
    }
    const move = (e: Pointer) => {
      queued = e
      frame ||= requestAnimationFrame(flush)
    }
    const up = () => {
      // Le point se pose là où on l'a lâché, pas à l'image précédente.
      if (drag) flush()
      if (drag?.moved) {
        if (drag.pull) latest.current.onInsert(drag.i, drag.at)
        else latest.current.onMove(drag.i, drag.at)
        swallowClick = true
      }
      drag = null
    }
    map.on('mousedown', down)
    map.on('touchstart', down)
    map.on('mousemove', move)
    map.on('touchmove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('touchend', up)
    map.on('contextmenu', (e) => {
      const v = hit(e.point, ['vertices'], 10)
      if (v && inside(v.i) && !latest.current.parting) latest.current.onSelect(v.i)
    })
    map.on('click', (e) => {
      if (swallowClick) {
        swallowClick = false
        return
      }
      if (sky(e.point, e.lngLat)) return
      const p = latest.current
      if (p.placing) return p.onPlace(e.lngLat.toArray() as LonLat)
      if (p.previews) {
        const other = hit(e.point, ['previews-others'], margin)
        if (other) p.onPreview(other.i)
        return
      }
      const at = e.lngLat.toArray() as LonLat
      if (p.parting) {
        // Marge mesurée au sol, à cet endroit : en 3D, un pixel ne vaut pas la même distance partout.
        const reach = margin * 2
        const aside = map.unproject([e.point.x + reach, e.point.y])
        return p.onPart(at, Math.min(5000, e.lngLat.distanceTo(aside)))
      }
      const v = hit(e.point, ['vertices'], margin)
      if (p.drawing) {
        if (!v) return p.onAdd(at)
        if (p.retrace) return p.onLink(v.i)
        const last = p.points.at(-1)!
        const here = p.points[v.i]
        // Le dernier point ne peut pas être relié à lui-même.
        return here[0] === last[0] && here[1] === last[1] ? p.onSelect(p.points.length - 1) : p.onLink(v.i)
      }
      if (v) return p.onSelect(v.i === p.selected ? null : v.i)
      const told = hit(e.point, ['reports'], margin)
      if (told) return (p.onSelect(null), p.onReport(told.id))
      const s = hit(e.point, ['seen'], margin)
      const avalanche = s && p.seen.find((a) => a.id === s.id)
      if (avalanche) {
        p.onSelect(null)
        new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false })
          .setLngLat([avalanche.lon, avalanche.lat])
          .setDOMContent(describe(avalanche))
          .addTo(map)
        return
      }
      const c = hit(e.point, ['webcams'], margin)
      const cam = c && p.webcams.find((w) => w.id === c.id)
      if (cam) {
        p.onSelect(null)
        new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false }).setLngLat([cam.lon, cam.lat]).setDOMContent(camCard(cam)).addTo(map)
        return
      }
      const hole = hit(e.point, ['caves'], margin)
      const cave = hole && p.caves.find((g) => g.id === hole.id)
      if (cave) {
        p.onSelect(null)
        new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false }).setLngLat(cave.at).setDOMContent(caveCard(cave)).addTo(map)
        return
      }
      const l = hitLine(e.point, margin)
      if (l) return p.onInsert(l.leg + 1, at)
      p.onSelect(null)
      // Plusieurs parcours suivent souvent le même chemin : on les propose tous.
      const near = p.parcours.length ? pathsAt(e.point) : []
      if (near.length) return p.onChoice({ at, routes: near })
      if (p.closed.length && hit(e.point, ['closed'], margin)) {
        new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false }).setLngLat(at).setDOMContent(closedCard()).addTo(map)
        return
      }
      const calm = p.known || !p.quiet.length ? [] : map.queryRenderedFeatures(e.point, { layers: ['quiet', 'quiet-edge'] }).map((f) => f.properties.id)
      const zones = p.quiet.filter((z) => calm.includes(z.id))
      if (zones.length) {
        new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false }).setLngLat(at).setDOMContent(quietCard(zones)).addTo(map)
        return
      }
      if (!p.known) return
      // Lignes chargées : à côté, il n'y a rien à demander. Sinon, seule l'image est là, et l'IGN dit ce qui passe tout près.
      const drawn = p.traces.ready
      if (drawn && !hit(e.point, TRACES, margin + 2)) return
      p.onLook(at, (((drawn ? 2 : 1) * margin * 360) / (512 * 2 ** map.getZoom())) * Math.cos((at[1] * Math.PI) / 180))
    })
    map.doubleClickZoom.disable()

    map.on('moveend', () => {
      localStorage.setItem(VIEW, JSON.stringify({ center: map.getCenter().toArray(), zoom: map.getZoom() }))
    })
    const view = () => latest.current.onView(map.getCenter().toArray() as LonLat, map.getZoom(), map.getBounds().toArray().flat() as Bounds)
    map.on('moveend', view)
    view()
    let again: ReturnType<typeof setTimeout> | undefined
    let redo: ReturnType<typeof setTimeout> | undefined
    // Une tuile de pentes en attente ressemble à un terrain peu raide : on le signale.
    const pending = () => {
      if (!map.getSource('slopes')) return
      latest.current.onSlopeLoading(!map.isSourceLoaded('slopes') || (!!map.getSource('danger') && !map.isSourceLoaded('danger')))
      // De même, une montagne dont le relief manque encore paraît plate.
      latest.current.onReliefLoading(!!map.getTerrain() && !map.isSourceLoaded(map.getTerrain()!.source))
    }
    // Certains pilotes graphiques (Mali sous Linux) affichent parfois l'image avant d'avoir tout dessiné : un halo manque
    // le temps d'une image. Envoyer les commandes dès la fin du dessin l'évite, sans attendre le résultat.
    const gl = map.getCanvas().getContext('webgl2')
    map.on('render', () => gl?.flush())
    map.on('move', pending)
    map.on('sourcedata', pending)
    map.on('sourcedataloading', pending)
    map.on('idle', pending)
    map.on('sourcedataloading', (e) => {
      if (e.sourceId === 'past' && latest.current.past && !again) latest.current.onPastState('loading')
    })
    map.on('idle', () => latest.current.danger && !redo && latest.current.onDangerState('ok'))
    map.on('idle', () => latest.current.past && !again && latest.current.onPastState('ok'))
    map.on('error', (e) => {
      const { sourceId } = e as unknown as { sourceId?: string }
      if (sourceId === 'slopes') latest.current.onSlopeError()
      else if (sourceId && /^(relief|shade)(-hd)?$/.test(sourceId)) latest.current.onReliefError()
      else if (sourceId === 'danger') {
        latest.current.onDangerState('error')
        redo ??= setTimeout(() => {
          redo = undefined
          if (!map.getSource('danger')) return
          latest.current.onDangerState('loading')
          map.refreshTiles('danger')
        }, 8000)
      }
      else if (sourceId?.startsWith('sun-')) latest.current.onSunError()
      else if (sourceId === 'snow') latest.current.onSnowError()
      else if (sourceId === 'known') latest.current.onLayerError()
      else if (sourceId === 'past') {
        // MapLibre ne redemande jamais une tuile en échec : on s'en charge, sans attendre un mouvement de la carte.
        latest.current.onPastState('error')
        clearTimeout(again)
        again = setTimeout(() => {
          again = undefined
          if (!latest.current.past) return
          latest.current.onPastState('loading')
          map.refreshTiles('past')
        }, 5000)
      }
      else console.error(e.error)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(again)
      clearTimeout(redo)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('touchend', up)
      map.remove()
    }
  }, [])

  const { parting, portion, retrace, points, legs, selected, drawing, bare, base, snowDay, slopes, relief, sun, shadows, hd, winter, cursor, line, target, judged, spots, spot, known, traces, past, quiet, closed, seen, reports, day, placing, choice, danger, rings, walks, webcams, caves, parcours, found, nights, park, keys, previews } = props
  /** Applique une mise à jour dès que le style est prêt. */
  const whenReady = (fn: (map: maplibregl.Map) => void) => {
    const map = mapRef.current!
    if (map.getLayer('vertices')) {
      fn(map)
      return
    }
    const run = () => fn(map)
    map.once('style.load', run)
    return () => void map.off('style.load', run)
  }
  useEffect(
    () => whenReady((m) => (m.getSource('track') as maplibregl.GeoJSONSource).setData(trackData(points, legs, selected))),
    [points, legs, selected],
  )
  useEffect(() => whenReady((m) => (m.getSource('previews') as maplibregl.GeoJSONSource).setData(previewData(previews))), [previews])
  // Trace dense (GPX importé) : les points intermédiaires n'apparaissent qu'en zoomant.
  const dense = points.length > 60
  useEffect(
    () =>
      whenReady((m) => {
        const shown: maplibregl.ExpressionSpecification | number = dense ? ['step', ['zoom'], ['match', ['get', 'role'], 'mid', 0, 1], 13.5, 1] : 1
        m.setPaintProperty('vertices', 'circle-opacity', shown)
        m.setPaintProperty('vertices', 'circle-stroke-opacity', shown)
      }),
    [dense],
  )
  useEffect(() => whenReady((m) => m.setLayoutProperty('vertices', 'visibility', bare ? 'none' : 'visible')), [bare])
  useEffect(() => {
    if (!drawing) mapRef.current!.getCanvas().style.cursor = placing ? 'crosshair' : ''
  }, [drawing, placing, parting])
  // Sur téléphone, les sources dépliées couvriraient la trace à toucher.
  useEffect(() => {
    const el = mapRef.current!.getContainer()
    if (parting && el.clientWidth < 900) el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
  }, [parting])
  useEffect(
    () =>
      whenReady((m) =>
        (m.getSource('portion') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: !portion ? [] : [
            ...(portion.path.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: portion.path } }] : []),
            ...portion.ends.map((at) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: at } })),
          ],
        }),
      ),
    [portion],
  )
  // Actions sur le point sélectionné
  const place = selected === null ? undefined : points[selected]
  useEffect(() => {
    if (!place || selected === null) return
    const box = document.createElement('div')
    box.className = 'point-menu'
    const action = (label: string, run: () => void) => {
      const b = document.createElement('button')
      b.textContent = label
      b.onclick = run
      box.append(b)
    }
    const end = latest.current.points.at(-1)!
    if (!retrace && (end[0] !== place[0] || end[1] !== place[1])) action("Relier l'arrivée ici", () => latest.current.onLink(selected))
    action('Supprimer', () => latest.current.onRemove(selected))
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, maxWidth: 'none', focusAfterOpen: false })
      .setLngLat(place)
      .setDOMContent(box)
      .addTo(mapRef.current!)
    return () => void popup.remove()
  }, [place?.[0], place?.[1], selected])
  useEffect(
    () =>
      whenReady((m) => {
        for (const id of ['plan', 'photo']) {
          m.setLayoutProperty(id, 'visibility', base === id && !(hd && id === 'photo') ? 'visible' : 'none')
          m.setLayoutProperty(`${id}-far`, 'visibility', base === id ? 'visible' : 'none')
        }
        m.setLayoutProperty('photo-hd', 'visibility', hd && base === 'photo' ? 'visible' : 'none')
        m.setLayoutProperty('slopes', 'visibility', slopes ? 'visible' : 'none')
        m.setPaintProperty('slopes', 'raster-opacity', slopes)
      }),
    [base, slopes, hd],
  )
  useEffect(() => {
    return whenReady((m) => {
      // Tout est recréé à chaque date : en changeant seulement l'adresse, des tuiles d'un autre jour pouvaient rester.
      if (m.getLayer('snow')) m.removeLayer('snow')
      if (m.getSource('snow')) m.removeSource('snow')
      const shown = base === 'snow' && snowDay !== null
      if (!shown) return
      m.addSource('snow', {
        type: 'raster',
        tiles: [(hd && winter ? WINTER : SNOW)(snowDay)],
        tileSize: hd ? 256 : 512,
        ...SNOW_ZOOMS,
        attribution:
          'Contient des données <a href="https://www.copernicus.eu">Copernicus</a> Sentinel-2, via <a href="https://planetarycomputer.microsoft.com">Planetary Computer</a>',
      })
      m.addLayer({ id: 'snow', type: 'raster', source: 'snow', paint: STEADY }, 'shade')
    })
  }, [base, snowDay, hd, winter])
  useEffect(
    () =>
      whenReady((m) => {
        const shown = base === 'snow' && snowDay !== null && (shadows || !hd)
        for (const id of ['shade', 'shade-hd']) {
          ;(m.getSource(id) as maplibregl.RasterDEMTileSource).readImageNow = readRelief
          m.setLayoutProperty(id, 'visibility', shown && hd === (id === 'shade-hd') ? 'visible' : 'none')
        }
      }),
    [base, snowDay, hd, shadows],
  )
  useEffect(() => {
    return whenReady((m) => {
      // Recréé à chaque réglage, comme le fond « Neige » : jamais deux calculs différents côte à côte.
      if (m.getLayer('danger')) m.removeLayer('danger')
      if (m.getSource('danger')) m.removeSource('danger')
      if (!danger) return
      m.addSource('danger', { type: 'raster', tiles: [danger], tileSize: 512, ...DANGER_ZOOMS, attribution: 'Bulletin avalanche © Météo-France' })
      m.addLayer({ id: 'danger', type: 'raster', source: 'danger', paint: STEADY }, 'past')
    })
  }, [danger])
  useEffect(
    () =>
      whenReady((m) => {
        const set = (id: string, features: GeoJSON.Feature[]) => (m.getSource(id) as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features })
        const point = (at: LonLat, properties: object): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: at } })
        set('rings', rings.map((r) => point(r.at, { grade: r.grade })))
        set('walks', walks.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })))
        set('webcams', webcams.map((w) => point([w.lon, w.lat], { id: w.id })))
      }),
    [rings, walks, webcams],
  )
  useEffect(
    () =>
      whenReady((m) => {
        ;(m.getSource('caves') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: caves.map((c) => ({ type: 'Feature', properties: { id: c.id }, geometry: { type: 'Point', coordinates: c.at } })),
        })
      }),
    [caves],
  )
  useEffect(
    () => whenReady((m) => (m.getSource('quiet') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: quietData(quiet) })),
    [quiet],
  )
  useEffect(
    () => whenReady((m) => (m.getSource('closed') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: closedData(closed) })),
    [closed],
  )
  useEffect(
    () =>
      whenReady((m) =>
        (m.getSource('parcours') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: parcours.map(({ id, name, kind, km, by, lines }) => ({
            type: 'Feature',
            properties: { id, name, kind, km, by, color: PATHS[kind].color },
            geometry: { type: 'MultiLineString', coordinates: lines },
          })),
        }),
      ),
    [parcours],
  )
  // Une étiquette par nuit. Le doigt passe au travers : elle ne gêne ni la carte ni le tracé.
  useEffect(() => {
    const markers = nights.map((n, i) => {
      const tag = document.createElement('div')
      tag.className = 'night'
      tag.textContent = `Nuit ${i + 1}`
      return new maplibregl.Marker({ element: tag, anchor: 'bottom', offset: [0, -10] }).setLngLat(n.camp?.at ?? n.at).addTo(mapRef.current!)
    })
    return () => markers.forEach((m) => m.remove())
  }, [nights])
  useEffect(() => {
    const markers = keys.map((at, i) => {
      const tag = document.createElement('div')
      tag.className = 'key-mark'
      tag.textContent = `${i + 1}`
      return new maplibregl.Marker({ element: tag }).setLngLat(at).addTo(mapRef.current!)
    })
    return () => markers.forEach((m) => m.remove())
  }, [keys])
  useEffect(() => {
    if (!park) return
    const tag = document.createElement('div')
    tag.className = 'night park'
    tag.textContent = 'P'
    tag.title = 'Parking'
    const marker = new maplibregl.Marker({ element: tag }).setLngLat(park).addTo(mapRef.current!)
    return () => void marker.remove()
  }, [park])
  // Lieu recherché : une épingle et son nom, jusqu'à la recherche suivante.
  useEffect(() => {
    if (!found) return
    const pin = document.createElement('div')
    pin.className = 'pin'
    const name = document.createElement('span')
    name.textContent = found.label
    const close = document.createElement('button')
    close.textContent = '×'
    close.ariaLabel = close.title = 'Retirer le repère'
    close.onclick = (e) => (e.stopPropagation(), latest.current.onForget())
    name.append(close)
    const drop = document.createElement('i')
    pin.append(name, drop)
    const marker = new maplibregl.Marker({ element: pin, anchor: 'bottom' }).setLngLat(found.at).addTo(mapRef.current!)
    return () => void marker.remove()
  }, [found])
  const tilted = useRef(false)
  const stopLight = useRef<(() => void) | undefined>(undefined)
  // Avant l'inclinaison : la caméra se place d'après l'altitude du sol.
  useEffect(
    () =>
      whenReady((m) => {
        if (!relief) return
        const source = hd ? 'relief-hd' : 'relief'
        if (m.getTerrain()?.source === source) return
        stopLight.current?.()
        ;(m.getSource(source) as maplibregl.RasterDEMTileSource).readImageNow = readRelief
        m.setTerrain({ source, exaggeration: 1 })
        if (!m.terrain) return
        if (hd) refine(m.terrain)
        stopLight.current = lightenMoves(m, m.terrain)
      }),
    [relief, hd],
  )
  useEffect(
    () =>
      whenReady((m) => {
        if (relief === tilted.current) return
        tilted.current = relief
        if (relief) {
          // Sans exagération : les pentes se voient telles qu'elles sont.
          m.touchZoomRotate.enableRotation()
          m.touchPitch.enable()
          m.keyboard.enableRotation()
          // MapLibre n'affiche la brume des lointains qu'au-delà de 60°.
          m.setMaxPitch(75)
          m.easeTo({ pitch: 68, duration: 800 })
        } else {
          m.touchZoomRotate.disableRotation()
          m.touchPitch.disable()
          m.keyboard.disableRotation()
          stopLight.current?.()
          stopLight.current = undefined
          m.setTerrain(null)
          m.easeTo({ pitch: 0, bearing: 0, duration: 500 })
          // Une fois à plat seulement : plus tôt, la carte se redresserait d'un coup.
          const flat = () => latest.current.relief || m.setMaxPitch(0)
          if (m.isMoving()) m.once('moveend', flat)
          else flat()
        }
      }),
    [relief],
  )
  // Vue photo : presque à hauteur d'homme, face à la montagne, avec l'horizon et le ciel.
  useEffect(
    () =>
      whenReady((m) => {
        if (!relief) return
        m.setMaxPitch(hd ? 85 : 75)
        if (hd) m.easeTo({ pitch: 80, duration: 1000 })
      }),
    [relief, hd],
  )
  const sunLayer = useRef<string | undefined>(undefined)
  const sunCount = useRef(0)
  // La photo d'été contient déjà ses propres ombres : on y appuie moins les nôtres.
  const veil = useRef(1)
  useEffect(
    () =>
      whenReady((m) => {
        const c = m.getCenter()
        const light = sun === null ? null : sunAt(sun, c.lng, c.lat)
        // Soleil bas : l'horizon se réchauffe et le ciel s'assombrit.
        const low = light !== null && light.altitude < 12
        const haze = low ? '#f0d9c2' : light ? '#dbe7f2' : '#e6eff7'
        m.setSky({
          'sky-color': low ? '#4b82bf' : light ? '#2f7cc9' : '#8fbce6',
          'horizon-color': haze,
          'fog-color': low ? '#cfc8cf' : light ? '#bdd0e3' : '#e6eff7',
          'fog-ground-blend': light ? 0.6 : 0.8,
          'horizon-fog-blend': 0.6,
          'sky-horizon-blend': light ? 0.6 : 0.85,
        })
        // Les détails du fond « Neige » s'éclairent du même côté que les ombres.
        for (const id of ['shade', 'shade-hd']) m.setPaintProperty(id, 'hillshade-illumination-direction', light ? Math.round(light.azimuth) % 360 : 165)
      }),
    [sun],
  )
  useEffect(
    () =>
      whenReady((m) => {
        const old = sunLayer.current
        const drop = (id: string) => {
          if (m.getLayer(id)) m.removeLayer(id)
          if (m.getSource(id)) m.removeSource(id)
        }
        // Un numéro par calque : revenir vite à la même heure ne doit pas retomber sur un calque qui s'en va.
        const id = `sun-${++sunCount.current}`
        sunLayer.current = sun === null ? undefined : id
        if (sun === null) return void (old && drop(old))
        m.addSource(id, { type: 'raster', tiles: [SUN(sun)], tileSize: 256, ...SUN_ZOOMS })
        m.addLayer({ id, type: 'raster', source: id, paint: { ...STEADY, 'raster-opacity': old ? 0 : veil.current } }, 'slopes')
        if (!old) return
        // Les ombres d'avant restent jusqu'à ce que les nouvelles soient prêtes : rien ne clignote.
        m.once('idle', () => {
          drop(old)
          if (m.getLayer(id)) m.setPaintProperty(id, 'raster-opacity', veil.current)
        })
      }),
    [sun],
  )
  useEffect(() => {
    veil.current = base === 'photo' ? 0.65 : 1
    return whenReady((m) => {
      const id = sunLayer.current
      if (id && m.getLayer(id)) m.setPaintProperty(id, 'raster-opacity', veil.current)
    })
  }, [base])
  useEffect(
    () => whenReady((m) => (m.getSource('judged') as maplibregl.GeoJSONSource).setData(judgedData(judged))),
    [judged],
  )
  useEffect(
    () =>
      whenReady((m) => {
        for (const id of ['known', 'traces', 'traces-tricky']) m.setLayoutProperty(id, 'visibility', known ? 'visible' : 'none')
        m.setLayoutProperty('past', 'visibility', past ? 'visible' : 'none')
      }),
    [known, past],
  )
  useEffect(
    () =>
      whenReady((m) =>
        (m.getSource('traces') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: traces.lines.map(({ path, tricky }) => ({ type: 'Feature', properties: { tricky }, geometry: { type: 'LineString', coordinates: path } })),
        }),
      ),
    [traces.lines],
  )
  // Tant qu'il manque des lignes, l'image reste dessous : un itinéraire ne disparaît jamais.
  useEffect(() => {
    const map = mapRef.current!
    const swap = () => map.setLayerZoomRange('known', 0, traces.ready ? TRACES_ZOOM : 24)
    if (!traces.ready) return whenReady(swap)
    // Au repos, donc une fois les lignes dessinées : sinon, tout s'effacerait un instant.
    map.once('idle', swap)
    map.triggerRepaint()
    return () => void map.off('idle', swap)
  }, [traces.ready])
  /** Opacité actuelle de chaque passage encore visible. */
  const glow = useRef(new Map<number, number>())
  useEffect(
    () =>
      whenReady((m) => {
        m.removeFeatureState({ source: 'spots' })
        glow.current.clear()
        ;(m.getSource('spots') as maplibregl.GeoJSONSource).setData({
          type: 'FeatureCollection',
          features: spots.map((coordinates, id) => ({ type: 'Feature', id, properties: {}, geometry: { type: 'LineString', coordinates } })),
        })
      }),
    [spots],
  )
  // Fondu croisé de l'ancien passage au nouveau, depuis là où en était le précédent fondu.
  useEffect(() => {
    let frame = 0
    const off = whenReady((m) => {
      const from = new Map(glow.current)
      if (spot >= 0 && !from.has(spot)) from.set(spot, 0)
      const length = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADE
      const began = performance.now()
      const step = () => {
        const t = length ? Math.min(1, (performance.now() - began) / length) : 1
        for (const [id, start] of from) {
          const shown = start + ((id === spot ? 1 : 0) - start) * t
          m.setFeatureState({ source: 'spots', id }, { shown })
          if (shown) glow.current.set(id, shown)
          else glow.current.delete(id)
        }
        if (t < 1) frame = requestAnimationFrame(step)
      }
      step()
    })
    return () => {
      off?.()
      cancelAnimationFrame(frame)
    }
  }, [spot, spots])
  useEffect(() => whenReady((m) => (m.getSource('seen') as maplibregl.GeoJSONSource).setData(seenData(seen))), [seen])
  useEffect(
    () => whenReady((m) => (m.getSource('reports') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: reportFeatures(reports, day) })),
    [reports, day],
  )
  // Itinéraires connus à l'endroit touché
  useEffect(() => {
    if (!choice) return
    const box = document.createElement('div')
    box.className = 'routes-menu'
    const title = document.createElement('p')
    title.textContent = 'Charger un itinéraire'
    box.append(title)
    for (const route of choice.routes) {
      const b = document.createElement('button')
      b.textContent = route.name
      if (route.note) b.append(Object.assign(document.createElement('small'), { textContent: route.note }))
      b.onclick = () => latest.current.onChoose(route, choice.at)
      box.append(b)
    }
    const popup = new maplibregl.Popup({ closeButton: false, maxWidth: '280px', focusAfterOpen: false })
      .setLngLat(choice.at)
      .setDOMContent(box)
      .addTo(mapRef.current!)
    return () => void popup.remove()
  }, [choice])
  useCursorMark(mapRef, cursor, line)
  useEffect(() => {
    if (!target?.points.length) return
    const bounds = new maplibregl.LngLatBounds()
    target.points.forEach((p) => bounds.extend(p))
    const map = mapRef.current!
    const { clientWidth, clientHeight } = map.getContainer()
    const left = Math.min(latest.current.inset.left, clientWidth * 0.55)
    const hidden = Math.min(latest.current.inset.bottom, clientHeight * 0.55)
    // Sur téléphone, les sources dépliées cacheraient le passage : elles se replient, comme quand on déplace la carte.
    if (target.close && clientWidth < 900) map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
    // Inclinée, la carte déborde du cadre calculé à plat.
    const spare = map.getPitch() > 0 ? 45 : 0
    map.fitBounds(bounds, {
      padding: { top: 80 + spare, left: left + 50 + spare, right: 70 + spare, bottom: hidden + 40 + (clientHeight > 700 ? 2.5 : 1) * spare },
      maxZoom: target.close ? 15.7 : 14,
      bearing: map.getBearing(),
      duration: target.close ? 900 : 600,
    })
  }, [target])

  return (
    <>
      <div ref={box} className="map" />
      {createPortal(props.controls, slot)}
    </>
  )
})
