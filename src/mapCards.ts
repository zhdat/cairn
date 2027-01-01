import { cause, CAUSES, type Avalanche } from './avalanches'
import type { Lieu } from './lieux'
import { period, type Zone } from './quiet'
import type { Webcam } from './webcams'

/** Fiches ouvertes en touchant un repère de la carte. */

export function quietCard(zones: Zone[]): HTMLElement {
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

export function describe(a: Avalanche): HTMLElement {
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

export function camCard(c: Webcam): HTMLElement {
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

export function caveCard(c: Lieu): HTMLElement {
  const box = document.createElement('div')
  box.className = 'seen-card'
  const add = (tag: string, text: string) => box.append(Object.assign(document.createElement(tag), { textContent: text }))
  add('b', c.name || 'Grotte sans nom')
  if (c.ele !== undefined) add('span', `${c.ele} m`)
  if (c.closed) add('p', 'Accès interdit ou privé.')
  return box
}
