import { useEffect, useRef, useState } from 'react'
import { list, load, signedIn, type Content, type Entry } from './account'
import { km, metres } from './Profile'
import { latest } from './recent'
import { sportIcon } from './SportPicker'

/** Dernières traces du compte, à rouvrir d'un clic. Rien de plus n'est gardé sur l'appareil : sans compte, seulement de quoi se connecter. */
export function RecentTraces({ paused, onOpen, onAccount }: {
  /** La fenêtre « Mes traces » est ouverte : la liste est relue à sa fermeture. */
  paused: boolean
  onOpen(content: Content, id: string): void
  onAccount(): void
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const shown = useRef(true)
  const known = signedIn()
  useEffect(() => {
    shown.current = true
    return () => void (shown.current = false)
  }, [])
  useEffect(() => {
    if (paused) return
    let current = true
    setError(null)
    if (!signedIn()) return setEntries(null)
    list().then(
      (all) => current && setEntries(latest(all)),
      (e) => current && (console.error(e), setEntries(null), setError('Tes dernières traces n\'ont pas pu être chargées.')),
    )
    return () => void (current = false)
  }, [paused])

  const open = async (id: string) => {
    setOpening(id)
    setError(null)
    try {
      const content = await load(id)
      // Parti créer ou dessiner entre-temps : ne pas remplacer ce qu'il fait.
      if (shown.current) onOpen(content, id)
    } catch (e) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'Cette trace n\'a pas pu être ouverte.')
    } finally {
      setOpening(null)
    }
  }

  if (!known && !error) return <button className="link" onClick={onAccount}>Retrouver mes traces enregistrées</button>
  return (
    <section className="recent" aria-label="Tes dernières traces">
      <header>
        <h3>Tes dernières traces</h3>
        <button className="link" onClick={onAccount}>{known ? 'Toutes' : 'Se connecter'}</button>
      </header>
      {error ? <p role="alert">{error}</p> : !entries ? <p role="status">Chargement…</p> : !entries.length ? <p>Aucune pour l'instant. Ouvre une trace, puis enregistre-la dans « Mes traces ».</p> : null}
      {entries && entries.length > 0 && (
        <ul>
          {entries.map((e) => {
            const Icon = e.sport && sportIcon(e.sport)
            return (
              <li key={e.id}>
                <button disabled={opening !== null} aria-busy={opening === e.id} title={e.name} onClick={() => void open(e.id)}>
                  {Icon ? <Icon size={20} /> : <i />}
                  <span>
                    <b>{e.name}</b>
                    <small>{opening === e.id ? 'Ouverture…' : [`${km(e.distance)} km`, e.up !== null && `${metres(e.up)} m de montée`, new Date(e.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
