import type { ReactNode } from 'react'
import type { Avalanche } from './avalanches'
import type { ClosedPath } from './closed'
import type { Cursor } from './cursor'
import type { LonLat } from './geo'
import type { Judged } from './hazard'
import type { Place } from './ign'
import type { Lieu } from './lieux'
import type { MassifArea } from './massifs'
import type { Bounds, Parcours } from './parcours'
import type { Night } from './proposal'
import type { Zone } from './quiet'
import type { Report } from './reports'
import type { Leg } from './route'
import type { Previews } from './trackLayers'
import type { Traces } from './useTraces'
import type { Webcam } from './webcams'

export type Base = 'plan' | 'photo' | 'snow'
export type PastState = 'loading' | 'ok' | 'error'
/** Itinéraires au même endroit. `id` : parcours OpenStreetMap ; sans lui, trace d'hiver, désignée par son nom. */
export type Choice = { at: LonLat; routes: { name: string; note?: string; id?: string }[] }
export type MapProps = {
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
  inset: { left: number; right: number; bottom: number }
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
  /** Massifs dont on trace le contour et le nom. */
  massifs: MassifArea[]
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
