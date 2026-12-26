import { useEffect, useRef, useState, type ReactNode } from 'react'
import { signedIn } from './account'
import type { LonLat } from './geo'
import { active, flag, over, publish, removeReport, REPORTS, vote, type Kind, type Report } from './reports'
import { inDays } from './season'

const TEXT = 300
const day = (d: string) => new Date(`${d}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const people = (n: number) => `${n} personne${n > 1 ? 's' : ''}`

/** Écrire un signalement à l'endroit `at`, ou lire `report` et donner son avis. */
export function ReportDialog({ at, report, date, onMove, onAccount, onChanged, onClose }: {
  at?: LonLat
  report?: Report
  /** Jour de la sortie : dit si le signalement compte. */
  date: string
  /** Choisir l'endroit sur la carte. */
  onMove?(): void
  onAccount(): void
  /** Publié, supprimé ou jugé : la liste est à relire. */
  onChanged(notice: string | null): void
  onClose(): void
}) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current!.showModal(), [])
  const [kind, setKind] = useState<Kind | ''>('')
  const [when, setWhen] = useState(0)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const act = async (work: () => Promise<string | null>) => {
    setBusy(true)
    setError(null)
    try {
      onChanged(await work())
      box.current?.close()
    } catch (e) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'Une erreur est survenue. Réessaie.')
      setBusy(false)
    }
  }
  const member = signedIn()
  const join = (why: string) => (
    <>
      <p>{why}</p>
      <button className="primary" onClick={onAccount}>Se connecter ou créer un compte</button>
    </>
  )

  let title = 'Signaler un endroit'
  let content: ReactNode
  if (report) {
    const { label, danger, days } = REPORTS[report.kind]
    const counts = active(report, date)
    title = label
    content = (
      <>
        <p>
          Vu {day(report.day)}
          {report.yes > 0 && `, confirmé par ${people(report.yes)}${report.seen > report.day ? `, la dernière fois ${day(report.seen)}` : ''}`}
          {report.gone > 0 && `. Plus d'actualité pour ${people(report.gone)}`}.
        </p>
        {report.text && <p className="told-text">{report.text}</p>}
        <p>
          {!danger ? 'Information seulement : elle ne change pas l\'analyse du risque.'
            : counts ? 'Ce danger compte dans l\'analyse des traces qui passent à moins de 100 m.'
            : over(report) ? 'Il ne compte plus dans l\'analyse : plusieurs personnes disent que c\'est fini.'
            : `Il ne compte plus dans l'analyse le jour de ta sortie : plus de ${days} jours sans confirmation. Le danger peut quand même y être.`}
        </p>
        <p>Écrit par un utilisateur, sans vérification.</p>
        {report.mine ? (
          <button className="second" disabled={busy} onClick={() => act(async () => (await removeReport(report.id), 'Signalement supprimé.'))}>Supprimer mon signalement</button>
        ) : member ? (
          <>
            <button className="second" aria-pressed={report.voted === 'yes'} disabled={busy} onClick={() => act(async () => (await vote(report.id, false), 'Merci, c\'est confirmé.'))}>Je l'ai vu aussi</button>
            <button className="second" aria-pressed={report.voted === 'gone'} disabled={busy} onClick={() => act(async () => (await vote(report.id, true), 'Merci, ton avis est pris en compte.'))}>Ce n'est plus d'actualité</button>
            {report.text && <button className="link" disabled={busy} onClick={() => act(async () => (await flag(report.id), 'Merci. Le texte sera masqué si d\'autres personnes le signalent aussi.'))}>Texte abusif ou personnel</button>}
          </>
        ) : join('Tu es passé par là ? Connecte-toi pour confirmer, ou dire que c\'est fini.')}
      </>
    )
  } else if (!member) content = join('Pour éviter les abus, il faut un compte pour signaler : une passkey suffit, sans nom ni adresse e-mail. Ton signalement n\'affichera rien sur toi.')
  else
    content = (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (kind && at)
            void act(async () =>
              (await publish({ kind, lon: at[0], lat: at[1], day: inDays(-when), text: text.trim() })) === 'sent'
                ? 'Signalement publié. Merci !'
                : 'Pas de réseau : le signalement partira à la prochaine ouverture de Cairn avec du réseau.')
        }}
      >
        <label>
          Qu'as-tu vu ?
          <select required value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="" disabled>Choisir…</option>
            {(Object.keys(REPORTS) as Kind[]).map((k) => <option key={k} value={k}>{REPORTS[k].label}</option>)}
          </select>
        </label>
        <label>
          Quand ?
          <select value={when} onChange={(e) => setWhen(Number(e.target.value))}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n === 0 ? "Aujourd'hui" : n === 1 ? 'Hier' : day(inDays(-n))}</option>)}
          </select>
        </label>
        <label>
          {kind === 'other' ? 'Précise' : 'À préciser (facultatif)'}
          <textarea rows={3} maxLength={TEXT} required={kind === 'other'} value={text} placeholder="Altitude, versant, ce que tu as fait…" onChange={(e) => setText(e.target.value)} />
        </label>
        {onMove && <button type="button" className="link" onClick={onMove}>Choisir un autre endroit sur la carte</button>}
        <p>Visible par tous, sans ton nom. N'écris rien de personnel. Ce n'est pas une alerte : en cas d'accident, appelle le 112.</p>
        <button className="primary" disabled={busy || !kind}>{busy ? 'Envoi…' : 'Publier'}</button>
      </form>
    )
  return (
    <dialog ref={box} className="send contact told" aria-labelledby="report-title" onClose={onClose}>
      <div>
        <h2 id="report-title">{title}</h2>
        {content}
        {error && <p className="problem" role="alert">{error}</p>}
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
