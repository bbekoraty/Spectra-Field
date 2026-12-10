/*
 * Typing on a short landscape screen (a DJI remote): the keyboard covers the lower half, and with it most fields.
 * So while a text field has the focus it is lifted to the top of the screen, alone, with its label and a Done
 * button; everything else waits underneath. The keyboard rises from the bottom, so the top is always in view.
 */
import { useSyncExternalStore } from 'react'

export interface Typing { on: boolean; label: string; bottom: number }
let state: Typing = { on: false, label: '', bottom: 0 }
const subs = new Set<() => void>()
const put = (s: Typing) => { state = s; document.documentElement.classList.toggle('typing', s.on); subs.forEach((f) => f()) }
export function useTyping(): Typing { return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state) }
export const doneTyping = () => { (document.activeElement as HTMLElement | null)?.blur() }

const SKIP = ['checkbox', 'radio', 'range', 'file', 'button', 'submit', 'reset', 'color', 'hidden']
const isText = (el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !SKIP.includes(el.type))

function labelOf(el: HTMLInputElement | HTMLTextAreaElement): string {
  return el.getAttribute('aria-label') || el.closest('label')?.querySelector('span')?.textContent || el.placeholder || ''
}

export function initTyping() {
  const short = window.matchMedia('(orientation: landscape) and (max-height: 560px)')
  const vv = window.visualViewport
  const size = () => document.documentElement.style.setProperty('--vvh', `${Math.round(vv?.height ?? window.innerHeight)}px`)
  size()
  vv?.addEventListener('resize', size)
  document.addEventListener('focusin', (e) => {
    if (!isText(e.target) || !(short.matches || state.on)) return
    const el = e.target
    put({ on: true, label: labelOf(el), bottom: 0 })
    requestAnimationFrame(() => { if (document.activeElement === el) put({ ...state, bottom: Math.round(el.getBoundingClientRect().bottom) }) })
  })
  document.addEventListener('focusout', () => {
    // a tap from one field straight into another keeps the mode
    setTimeout(() => { if (state.on && !isText(document.activeElement)) put({ on: false, label: '', bottom: 0 }) }, 0)
  })
}
