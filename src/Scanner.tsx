import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { codeIn } from './transfer'

/**
 * Lecteur de QR code du téléphone. Il est dans l'application car, sur iPhone, l'appareil photo ouvrirait Safari, dont les
 * sorties gardées ne sont pas celles de l'application installée.
 */
export function Scanner({ onCode, onClose }: { onCode(code: string): void; onClose(): void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [message, setMessage] = useState("Vise le QR code affiché sur l'ordinateur")
  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let over = false
    const run = async () => {
      if (!navigator.mediaDevices) throw new Error('Caméra indisponible')
      const [{ default: jsQR }, camera] = await Promise.all([
        import('jsqr'),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }).then((s) => {
          // Fermé pendant la demande d'autorisation : la caméra ne doit pas rester allumée.
          if (over) s.getTracks().forEach((t) => t.stop())
          return (stream = s)
        }),
      ])
      if (over) return
      const v = video.current!
      v.srcObject = camera
      await v.play()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const look = () => {
        if (over) return
        if (v.videoWidth) {
          const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight))
          canvas.width = Math.round(v.videoWidth * k)
          canvas.height = Math.round(v.videoHeight * k)
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
          const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })
          const code = found && codeIn(found.data)
          if (code) return onCode(code)
          if (found?.data) setMessage('Ce QR code ne vient pas de Cairn')
        }
        timer = setTimeout(look, 120)
      }
      look()
    }
    run().catch((e) => {
      if (over) return
      console.error(e)
      setMessage(
        (e as Error).name === 'NotAllowedError' ? "Caméra refusée : autorise-la pour Cairn dans les réglages du téléphone, ou importe un GPX." : 'Caméra indisponible : importe plutôt un GPX.',
      )
    })
    return () => {
      over = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return (
    <div className="scanner" role="dialog" aria-label="Scanner le QR code">
      <video ref={video} muted playsInline />
      <i aria-hidden />
      <p role="status">{message}</p>
      <button onClick={onClose} aria-label="Fermer">
        <X size={24} />
      </button>
    </div>
  )
}
