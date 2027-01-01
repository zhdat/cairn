import { Search as SearchIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { searchPlaces, type Place } from './ign'
import { tip } from './tip'

/** Recherche d'un lieu, en haut de la carte. */
export function PlaceSearch({ onPick }: { onPick(p: Place): void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Place[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (q.trim().length < 3) return setFound(null)
    let stale = false
    const t = setTimeout(async () => {
      try {
        const r = await searchPlaces(q.trim())
        if (!stale) (setFound(r), setError(false))
      } catch {
        if (!stale) (setFound([]), setError(true))
      }
    }, 300)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q])
  const pick = (p: Place) => (onPick(p), setQ(''))
  return (
    <form
      className="search"
      {...tip('Rechercher un lieu', 'search')}
      onSubmit={(e) => {
        e.preventDefault()
        if (found?.[0]) pick(found[0])
      }}
    >
      <SearchIcon size={18} />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') (setQ(''), e.currentTarget.blur())
        }}
        placeholder="Sommet, col, grotte, village…"
        aria-label="Rechercher un lieu"
      />
      {found && (
        <ul>
          {found.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => pick(p)}>
                {p.label}
              </button>
            </li>
          ))}
          {!found.length && <li className="none">{error ? 'Recherche indisponible' : 'Aucun lieu trouvé'}</li>}
        </ul>
      )}
    </form>
  )
}
