import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useRef, useState } from 'react'
import { count } from './stats'
import { sendTrace, type Trace } from './transfer'

/** Fenêtre de l'ordinateur : le QR code qui envoie la trace au téléphone. */
export function SendDialog({ trace, onClose }: { trace: Trace; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    box.current!.showModal()
    const abort = new AbortController()
    sendTrace(trace, abort.signal).then((u) => (count('Envoi au téléphone'), setUrl(u)), (e) => abort.signal.aborted || (console.error(e), setError(e instanceof Error ? e.message : 'Envoi impossible.')))
    return () => abort.abort()
  }, [])
  return (
    <dialog ref={box} className="send" onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <h2>Envoyer sur le téléphone</h2>
        {url ? <Code text={url} /> : <p className="code" role="status">{error ?? 'Envoi…'}</p>}
        <p>Ouvre Cairn sur ton téléphone et touche « Scanner le QR code ». Le code reste valable une journée.</p>
        <button className="primary" onClick={() => box.current!.close()}>
          Fermer
        </button>
      </div>
    </dialog>
  )
}

function Code({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const size = qr.getModuleCount()
    let path = ''
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`
    return { size, path }
  }, [text])
  // Quatre modules de marge blanche, même en thème sombre : sans eux, beaucoup de lecteurs échouent.
  return (
    <svg className="code" viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label="QR code de la trace" shapeRendering="crispEdges">
      <path d={path} fill="#000" />
    </svg>
  )
}
