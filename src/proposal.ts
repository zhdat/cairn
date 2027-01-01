import type { Camp } from './camp'
import type { LonLat } from './geo'
import type { Guide } from './guide'
import type { Plan } from './route'
import type { Rule } from './rules'
import type { Mood, Sight } from './sights'
import type { Sport } from './sport'
import type { Quality } from './trails'
import type { Via } from './via'

/** Ce qu'on demande à la création d'itinéraires, et ce qu'elle propose. */

export type Relief = 'any' | 'flat' | 'hilly' | 'steep'
export type Ground = 'any' | 'road' | 'trail'
export type Goal = { hours: number } | { km: number }
export type Request = {
  sport: Sport
  from: LonLat
  goal: Goal
  relief: Relief
  ground: Ground
  loop: boolean
  /** Heures de route acceptées ; 0 : départ sur place. */
  drive: number
  /** Jour de la sortie (AAAA-MM-JJ). */
  date: string
  /** Traces déjà proposées, à ne pas redonner. */
  seen?: LonLat[][]
  /** Ce qu'on a envie de voir. */
  mood?: Mood
  /** Lieux par lesquels passer, dans n'importe quel ordre. */
  via?: Via[]
}

export type Measure = { metres: number; up: number; down: number; hours: number; top: number | null }
export type Night = {
  at: LonLat
  name: string
  ele: number | null
  rule: Rule
  /** Lac à côté. */
  lake: string | null
  /** Source, fontaine ou refuge le plus proche. */
  water: { name: string; metres: number } | null
  /** Place de tente repérée ; absente là où le terrain n'a pas pu être mesuré. */
  camp?: Camp
}
export type Proposal = {
  name: string
  plan: Plan
  /** Chemins déjà calculés du plan, pour ne pas les redemander. */
  routes: [string, LonLat[]][]
  track: LonLat[]
  total: Measure
  days: Measure[]
  nights: Night[]
  /** Part (0 à 1) sur revêtement dur ; null si on ne l'a pas mesurée. */
  paved: number | null
  /** `known` : itinéraire balisé ou répertorié qui existe déjà ; `new` : assemblé ici. */
  origin: 'known' | 'new'
  /** Balisage et part de route ; null hors des sorties sur sentiers. */
  trail: Quality | null
  /** Jour prévu (AAAA-MM-JJ). */
  date: string
  /** Trajet en voiture (h). */
  drive: number | null
  remarks: string[]
  /** Lieux où passe la trace, et mètres de crête ; absents hors des sentiers. */
  sights?: Sight[]
  ridge?: number
  /** Secteur, quand on y va en voiture. */
  place?: string
  guide?: Guide
}
export type Step = (text: string) => void
