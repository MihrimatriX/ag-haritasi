import { useCallback, useEffect, useRef, useState } from 'react'
import type { Canli, Durum, Komut, Yanit } from './tip.ts'

export interface Baglanti {
  durum: Durum | null
  canli: Canli | null
  yanit: (Yanit & { no: number }) | null
  kopuk: boolean
  yolla: (k: Komut) => void
}

export function useBaglanti(): Baglanti {
  const [durum, setDurum] = useState<Durum | null>(null)
  const [canli, setCanli] = useState<Canli | null>(null)
  const [yanit, setYanit] = useState<Baglanti['yanit']>(null)
  const [kopuk, setKopuk] = useState(false)
  const soket = useRef<WebSocket | null>(null)

  useEffect(() => {
    let bitti = false, no = 0, bekle = 0, sayac: ReturnType<typeof setTimeout>
    const baglan = () => {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:'
      const s = soket.current = new WebSocket(`${proto}//${location.host}/ui`)
      s.onopen = () => { bekle = 0; setKopuk(false) }
      s.onmessage = e => {
        let m: { state?: Durum; live?: Canli; reply?: Yanit }
        try { m = JSON.parse(e.data as string) as { state?: Durum; live?: Canli; reply?: Yanit } } catch { return }
        if (m.state) { setDurum(m.state); if (!m.state.test) setCanli(null) }
        if (m.live) setCanli(m.live)
        if (m.reply) setYanit({ ...m.reply, no: ++no })
      }
      s.onclose = () => {
        if (bitti) return
        if (++bekle > 1) setKopuk(true)
        sayac = setTimeout(baglan, bekle > 5 ? 3000 : 700)
      }
    }
    baglan()
    return () => { bitti = true; clearTimeout(sayac); soket.current?.close() }
  }, [])

  const yolla = useCallback((k: Komut) => { if (soket.current?.readyState === 1) soket.current.send(JSON.stringify(k)) }, [])
  return { durum, canli, yanit, kopuk, yolla }
}
