import { useSyncExternalStore } from 'react'

export type Tema = 'system' | 'light' | 'dark'

const ANAHTAR = 'color-scheme'
const dinleyenler = new Set<() => void>()

function okuDepo(): Tema {
  try {
    const v = globalThis.localStorage?.getItem(ANAHTAR)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

let aktif: Tema = okuDepo()

/** <meta name="color-scheme"> öğesini günceller; CSS :has() kuralı temayı anında uygular. */
export function temaUygula(t: Tema = aktif) {
  aktif = t
  if (typeof document === 'undefined') return
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
  if (!meta && document.head) {
    meta = document.createElement('meta')
    meta.name = 'color-scheme'
    document.head.appendChild(meta)
  }
  if (meta) meta.content = t === 'system' ? 'light dark' : t
}

export function temaSec(t: Tema) {
  temaUygula(t)
  try {
    if (t === 'system') globalThis.localStorage?.removeItem(ANAHTAR)
    else globalThis.localStorage?.setItem(ANAHTAR, t)
  } catch {
    /* depolama kapalı olsa da geçerli sekmede uygulanır */
  }
  dinleyenler.forEach(f => f())
}

if (typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', e => {
    if (e.key === ANAHTAR || e.key === null) {
      temaUygula(okuDepo())
      dinleyenler.forEach(f => f())
    }
  })
}

export function useTema(): [Tema, (t: Tema) => void] {
  const deger = useSyncExternalStore(
    f => {
      dinleyenler.add(f)
      return () => { dinleyenler.delete(f) }
    },
    () => aktif,
    (): Tema => 'system',
  )
  return [deger, temaSec]
}
