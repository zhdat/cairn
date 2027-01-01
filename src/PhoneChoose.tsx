import { useMemo, useState } from 'react'
import { Proposals, type More } from './Create'
import { createCursor } from './cursor'
import type { Proposal } from './proposal'
import { PhoneMap } from './PhoneMap'

const NONE: never[] = []
/** Propositions sur la carte : on les compare avant d'en préparer une. */
export function Choose(props: { found: Proposal[]; shown: number; more: More; onShow(i: number): void; onFound(all: Proposal[]): void; onChoose(p: Proposal): void; onAgain(): void; onClose(): void }) {
  const { found, shown, onShow } = props
  const [cursor] = useState(createCursor)
  const previews = useMemo(() => ({ tracks: found.map((p) => p.track), shown }), [found, shown])
  const { track } = found[shown]
  const target = useMemo(() => ({ points: track }), [track])
  return (
    <div className="app narrow phone">
      <PhoneMap
        previews={previews} onPreview={onShow} target={target} bottom={innerHeight * 0.5} cursor={cursor}
        line={NONE} points={NONE} judged={NONE} spot={NONE} asides={NONE} quiet={NONE} slopes={false} fix={null} following={false}
        onDrag={() => {}}
      />
      <a className="source" href="https://geoservices.ign.fr" target="_blank" rel="noreferrer" style={{ bottom: 'calc(50dvh + 6px)' }}>
        © IGN
      </a>
      <section className="side sheet" style={{ height: '50dvh' }}>
        <Proposals {...props} />
      </section>
    </div>
  )
}
