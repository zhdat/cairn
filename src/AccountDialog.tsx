import { Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addPasskey, canSign, changeCode, deleteAccount, enterCode, erase, guideOf, legal, list, load, logIn, logOut, signedIn, signUp, store,
  type Content, type Entry, type Legal, type Pending,
} from './account'
import { toGpxAll } from './gpx'
import { km, metres } from './Profile'
import { save as saveFile } from './share'
import { measured, refuse, refused } from './stats'
import { newCode, readCode } from './vault'

type View = 'home' | 'enter' | 'list' | 'privacy' | { code: string; replace: boolean }
const date = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

/** « Mes traces » : connexion, liste et réglages du compte. Une fenêtre, ou le contenu d'un onglet du téléphone avec `page`. */
export function AccountDialog({ page = false, current, linked, onOpen, onSaved, onClose }: {
  page?: boolean
  /** Trace affichée, prête à être enregistrée ; null s'il n'y en a pas. */
  current: (() => Content) | null
  /** Trace du compte d'où vient celle affichée. */
  linked: string | null
  onOpen(content: Content, id: string): void
  onSaved(id: string): void
  onClose(): void
}) {
  const box = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState<View>(signedIn() ? 'list' : 'home')
  const [info, setInfo] = useState<Legal | string | null>(null)
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  /** Entré avec le code : sans passkey ici, il faudrait le retaper chaque fois. */
  const [bare, setBare] = useState(false)
  const [typed, setTyped] = useState('')
  const [noted, setNoted] = useState(false)

  /** Une action à la fois, avec son erreur affichée. */
  const act = async (work: () => Promise<string | void>) => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      setDone((await work()) ?? null)
    } catch (e) {
      console.error(e)
      setError(e instanceof Error ? e.message : 'Une erreur est survenue. Réessaie.')
      if (!signedIn()) setView((v) => (v === 'list' ? 'home' : v))
    } finally {
      setBusy(false)
    }
  }
  const refresh = async () => setEntries(await list())
  const enter = async () => {
    setView('list')
    await refresh()
  }
  const go = (v: View) => (setError(null), setDone(null), setNoted(false), setTyped(''), setView(v))
  useEffect(() => {
    box.current?.showModal()
    legal().then(setInfo, (e) => setInfo(e.message))
    if (signedIn()) void act(refresh)
  }, [])

  const button = (label: string, run: () => void, kind = 'second', disabled = false) => (
    <button className={kind} disabled={busy || disabled} onClick={run}>
      {label}
    </button>
  )
  const privacy = button('Confidentialité', () => go('privacy'), 'link')

  const save = (id?: string) => act(async () => {
    onSaved(await store(current!(), id))
    await refresh()
    return 'Trace enregistrée.'
  })
  const exportAll = () => act(async () => {
    const all = []
    for (const { id } of await list()) {
      const c = await load(id)
      all.push({ name: c.name, points: c.track, places: guideOf(c)?.marks.map((m) => ({ name: m.text, at: m.aside ?? m.at })) })
    }
    saveFile('cairn-mes-traces.gpx', toGpxAll(all), 'application/gpx+xml')
    return 'Toutes tes traces sont dans un seul fichier GPX.'
  })
  /** Ces changements demandent une connexion de moins de dix minutes. */
  const renewed = (work: () => Promise<string | void>) => act(async () => {
    if (await logIn()) {
      setView('enter')
      throw new Error('Entre d\'abord ton code de secours, puis recommence.')
    }
    return work()
  })

  let title = 'Mes traces'
  let content: ReactNode
  if (view === 'privacy') {
    title = 'Confidentialité'
    content = (
      <>
        {info && typeof info === 'object' ? <Privacy {...info} /> : <p>{info ?? 'Chargement…'}</p>}
        {button('Retour', () => go(signedIn() ? 'list' : 'home'))}
      </>
    )
  } else if (typeof info === 'string') content = <p>{info}</p>
  else if (typeof view === 'object') {
    title = 'Ton code de secours'
    content = (
      <>
        <p>
          Il permet de retrouver tes traces si tu perds ta passkey. <b>Personne ne peut te le redonner</b> : sans passkey ni code, tes traces sont
          perdues définitivement.
        </p>
        <p className="secret">{view.code}</p>
        <div className="pair">
          {button('Copier', () => act(async () => (await navigator.clipboard.writeText(view.code), 'Code copié.')))}
          {button('Télécharger', () => saveFile('cairn-code-de-secours.txt', `Code de secours Cairn (${location.host}) : ${view.code}\n`, 'text/plain'))}
        </div>
        <label className="agree">
          <input type="checkbox" checked={noted} onChange={(e) => setNoted(e.target.checked)} />
          J'ai gardé ce code en lieu sûr
        </label>
        {view.replace
          ? button('Remplacer l\'ancien code', () => act(async () => (await changeCode(view.code), setView('list'), 'Nouveau code actif. L\'ancien ne marche plus.')), 'primary', !noted)
          : button('Créer mon compte', () => act(async () => (await signUp(view.code), await enter())), 'primary', !noted)}
        {!view.replace && <p>Ton appareil va te proposer de créer une passkey : ton visage, ton empreinte ou le code de l'appareil remplace le mot de passe.</p>}
        {button('Annuler', () => go(signedIn() ? 'list' : 'home'), 'link')}
      </>
    )
  } else if (view === 'enter') {
    title = 'Code de secours'
    content = (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void act(async () => {
            if (!readCode(typed)) throw new Error('Le code compte 28 lettres et chiffres.')
            await enterCode(typed, pending)
            setBare(!pending)
            setPending(null)
            await enter()
          })
        }}
      >
        <p>{pending ? 'Ta passkey est reconnue, mais elle ne peut pas encore ouvrir tes traces ici. Entre ton code de secours.' : 'Entre le code reçu à la création du compte.'}</p>
        <input className="name" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Code de secours" autoComplete="off" autoCapitalize="characters" spellCheck={false} />
        <button className="primary" disabled={busy || !typed}>Continuer</button>
        <button type="button" className="link" onClick={() => (setPending(null), go('home'))}>Annuler</button>
      </form>
    )
  } else if (view === 'home')
    content = (
      <>
        <p>Enregistre tes traces et retrouve-les sur tous tes appareils. Ni nom, ni adresse e-mail, ni mot de passe.</p>
        <p>Elles sont chiffrées sur ton appareil : le site ne peut pas les lire.</p>
        {canSign() ? (
          <>
            {button('Se connecter', () => act(async () => {
              const p = await logIn()
              if (!p) return enter()
              setPending(p)
              setView('enter')
            }), 'primary')}
            {button('Créer un compte', () => go({ code: newCode(), replace: false }))}
          </>
        ) : <p className="problem">Ce navigateur ne gère pas les passkeys, ou l'adresse n'est pas en HTTPS.</p>}
        {button('Utiliser mon code de secours', () => go('enter'), 'link')}
        {privacy}
      </>
    )
  else
    content = (
      <>
        {bare && (
          <p className="problem">
            Tu es entré avec ton code. Ajoute une passkey sur cet appareil pour ne plus avoir à le taper.{' '}
            <button className="link" disabled={busy} onClick={() => act(async () => (await addPasskey(), setBare(false), 'Passkey ajoutée.'))}>Ajouter une passkey</button>
          </p>
        )}
        {current && linked && entries?.some((e) => e.id === linked) ? (
          <div className="pair">
            {button('Mettre à jour', () => save(linked), 'primary')}
            {button('Enregistrer à part', () => save())}
          </div>
        ) : current && button(page ? 'Enregistrer la sortie ouverte' : 'Enregistrer la trace affichée', () => save(), 'primary')}
        {entries === null ? <p>{busy && 'Chargement…'}</p> : entries.length === 0 ? <p>Aucune trace enregistrée pour l'instant.</p> : (
          <ul>
            {entries.map((e) => (
              <li key={e.id}>
                <button disabled={busy} aria-current={e.id === linked} onClick={() => act(async () => (onOpen(await load(e.id), e.id), box.current?.close()))}>
                  <b>{e.name}</b>
                  <small>{[`${km(e.distance)} km`, e.up !== null && `${metres(e.up)} m de montée`, date(e.updated)].filter(Boolean).join(' · ')}</small>
                </button>
                <button
                  className="icon"
                  disabled={busy}
                  aria-label={`Supprimer « ${e.name} »`}
                  title="Supprimer"
                  onClick={() => confirm(`Supprimer « ${e.name} » de ton compte ?`) && act(async () => (await erase(e.id), await refresh()))}
                >
                  <Trash2 size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary>Mon compte</summary>
          {button('Exporter toutes mes traces', exportAll, 'link', !entries?.length)}
          {button('Changer de code de secours', () => renewed(async () => setView({ code: newCode(), replace: true })), 'link')}
          {button('Se déconnecter de cet appareil', () => act(async () => (await logOut(), setEntries(null), setView('home'))), 'link')}
          {button('Se déconnecter partout', () => act(async () => (await logOut(true), setEntries(null), setView('home'))), 'link')}
          {button('Supprimer mon compte', () => {
            if (confirm('Supprimer ton compte et toutes ses traces ? C\'est définitif.'))
              void act(async () => (await deleteAccount(), setEntries(null), setView('home'), 'Compte supprimé. Tu peux aussi effacer la passkey « Cairn » de ton gestionnaire de mots de passe.'))
          }, 'link')}
          {privacy}
        </details>
      </>
    )

  const messages = (
    <>
      {error && <p className="problem" role="alert">{error}</p>}
      <p role="status">{done}</p>
    </>
  )
  if (page)
    return (
      <section className="send account">
        <div>
          {view !== 'list' && view !== 'home' && <h2>{title}</h2>}
          {content}
          {messages}
        </div>
      </section>
    )
  return (
    <dialog ref={box} className="send account" aria-labelledby="account-title" onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <h2 id="account-title">{title}</h2>
        {content}
        {messages}
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}

/** À relire dès que ce que garde le serveur change (server/accounts.ts), ou les services appelés. */
function Privacy({ controller, contact, host }: Legal) {
  const [counted, setCounted] = useState(!refused())
  return (
    <div className="privacy">
      <p><b>Responsable :</b> {controller}. <b>Contact :</b> {contact}. <b>Hébergement :</b> {host}.</p>
      <h3>Ce que le serveur garde</h3>
      <ul>
        <li>un identifiant tiré au hasard, la partie publique de tes passkeys et la date de dernière utilisation ;</li>
        <li>tes traces et leurs noms, chiffrés sur ton appareil, avec leur taille et leur date d'enregistrement ;</li>
        <li>ta clé de chiffrement, elle-même chiffrée par ta passkey et par ton code de secours, que le serveur ne connaît pas ;</li>
        <li>
          tes signalements, qui ne sont pas chiffrés : l'endroit, la date, le type et le texte sont visibles par tous. Ton compte n'est montré à personne, mais
          le serveur garde le lien, comme pour tes avis sur ceux des autres, afin que tu puisses les supprimer et pour limiter les abus.
        </li>
      </ul>
      <p>Ces données de compte servent seulement à te rendre le service que tu demandes. Elles ne sont ni vendues, ni communiquées à d'autres que les hébergeurs cités ici, ni utilisées pour des statistiques.</p>
      <h3>Combien de temps</h3>
      <ul>
        <li>Tes traces : jusqu'à ce que tu les supprimes. Un compte inutilisé pendant deux ans est effacé, sans rappel possible faute d'adresse.</li>
        <li>
          Des copies de secours, faites chaque nuit, évitent de tout perdre en cas de panne. Elles sont entièrement chiffrées avant d'être déposées sur
          Google Drive, peut-être hors d'Europe : Google ne peut pas les lire. Ce que tu supprimes en disparaît en deux mois environ.
        </li>
        <li>Tes signalements : 60 jours après la dernière observation, ou jusqu'à ce que tu les supprimes, un par un ou avec ton compte. Un signalement écrit sans réseau attend sur ton appareil.</li>
        <li>Ta connexion : 90 jours sans visite, grâce à un cookie indispensable. Il n'y a aucun cookie de suivi.</li>
        <li>Ton adresse IP : un jour au plus, en mémoire, pour limiter les abus.</li>
        <li>Une trace envoyée par QR code : un jour, chiffrée.</li>
        {measured() && <li>Les statistiques de visite : 25 mois, puis deux mois environ dans les copies de secours.</li>}
      </ul>
      {measured() && (
        <>
          <h3>Statistiques de visite</h3>
          <p>
            Pour savoir ce qui sert et l'améliorer, le site compte les visites avec Umami, sans cookie, sur son propre hébergement : date, site d'où tu
            viens, pays et ville approximatifs, langue, navigateur, système, taille d'écran et fonctions utilisées (par exemple « Import GPX », ou le sport d'une
            création automatique). Ton adresse IP sert à ce calcul mais n'est pas enregistrée. Ni tes traces, ni leurs noms, ni ta position, ni ton compte n'y figurent.
          </p>
          <label className="agree">
            <input type="checkbox" checked={counted} onChange={(e) => (refuse(!e.target.checked), setCounted(e.target.checked))} />
            Compter mes visites sur cet appareil
          </label>
        </>
      )}
      <h3>Services extérieurs</h3>
      <p>
        Pour afficher la carte, le relief, la météo ou les images satellites, et calculer un itinéraire, ton navigateur interroge directement
        l'IGN, Open-Meteo, Microsoft Planetary Computer et le calcul d'itinéraire de FOSSGIS (OpenStreetMap). Ils voient ton adresse IP et la zone demandée, jamais ton compte.
      </p>
      <h3>Tes droits</h3>
      <p>
        Tu peux consulter, exporter et supprimer tes données toi-même, dans « Mon compte », et tes signalements en les touchant sur la carte. Pour faire retirer celui d'un autre, écris au contact ci-dessus. Pour toute autre demande, écris au contact ci-dessus. Tu
        peux aussi saisir la CNIL (cnil.fr). Le site n'ayant ni ton nom ni ton adresse, il ne peut pas retrouver ton compte à ta place.
      </p>
    </div>
  )
}
