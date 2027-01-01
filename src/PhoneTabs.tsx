import { Ellipsis, FolderHeart, ListChecks, Map, WandSparkles, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type Tab = 'map' | 'trips' | 'create' | 'traces' | 'more'
const TABS: [Tab, string, LucideIcon][] = [
  ['map', 'Carte', Map],
  ['trips', 'Sorties', ListChecks],
  ['create', 'Créer', WandSparkles],
  ['traces', 'Traces', FolderHeart],
  ['more', 'Plus', Ellipsis],
]

/** Barre d'onglets du téléphone. `news` : onglet où quelque chose attend d'être vu. */
export function TabBar({ tab, news, onTab }: { tab: Tab; news: Tab | null; onTab(t: Tab): void }) {
  return (
    <nav className="tabbar" aria-label="Navigation">
      {TABS.map(([id, label, Icon]) => (
        <button
          key={id}
          className={`to-${id}`}
          aria-current={id === tab ? 'page' : undefined}
          onClick={() => {
            // Comme sur iPhone : toucher l'onglet déjà ouvert remonte en haut de la page.
            if (id === tab) document.querySelector('.page:not([hidden])')?.scrollTo({ top: 0, behavior: 'smooth' })
            else onTab(id)
          }}
        >
          <span>
            <Icon size={24} strokeWidth={id === tab ? 2.3 : 1.8} />
            {news === id && id !== tab && <i role="img" aria-label="Nouveau" />}
          </span>
          {label}
        </button>
      ))}
    </nav>
  )
}

/** Page d'un onglet, avec son grand titre. */
export const Page = ({ title, hidden, children }: { title: string; hidden?: boolean; children: ReactNode }) => (
  <main className="page" hidden={hidden}>
    <h1>{title}</h1>
    {children}
  </main>
)

/** Lignes réunies dans un même cadre, avec un titre au-dessus. */
export const Group = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="rows">
    {title && <h2>{title}</h2>}
    <div>{children}</div>
  </section>
)
