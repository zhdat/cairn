import { dangerMap, type Job } from './danger'

// Hors du fil principal : la carte reste fluide pendant le calcul.
self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: Job }>) => {
  try {
    const codes = dangerMap(job)
    self.postMessage({ id, codes }, { transfer: [codes.buffer] })
  } catch (e) {
    self.postMessage({ id, error: String(e) })
  }
}
