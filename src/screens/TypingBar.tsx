import { Check } from 'lucide-react'
import { doneTyping, useTyping } from '../lib/typing'
import { useT } from '../lib/i18n'

/** What sits around a text field while it is lifted to the top for typing (see lib/typing.ts). */
export function TypingBar() {
  const t = useT()
  const ty = useTyping()
  if (!ty.on) return null
  const stop = (e: React.PointerEvent) => { e.preventDefault(); doneTyping() }
  return <>
    <div className="typingLabel">{ty.label}</div>
    <button className="btn primary sm typingDone" onPointerDown={stop}><Check size={18} /> {t('done')}</button>
    {/* everything under the field waits: a tap there only puts the keyboard away */}
    <div className="typingBlock" style={{ top: ty.bottom ? ty.bottom + 6 : '45%' }} onPointerDown={stop} />
  </>
}
