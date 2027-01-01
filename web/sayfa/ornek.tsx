import '@fontsource-variable/archivo/wght.css'
import '../src/ui/stil.css'
import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Ekran } from '../src/ui/App.tsx'
import { temaUygula } from '../src/ui/tema.ts'
import kayit from './ornek-ev.json'
import { Oynatici, type Kayit } from './oynatici.ts'

const oynatici = new Oynatici(kayit as unknown as Kayit)

function Ornek() {
  return <Ekran {...useSyncExternalStore(oynatici.dinle, oynatici.bak)} kopuk={false} yolla={oynatici.yolla} />
}

temaUygula()
const kok = document.getElementById('kok')!
createRoot(kok).render(<Ornek />)

// Harita görünür olunca kayıt bir kez kendiliğinden oynar; hareket istemeyen kişide kendiliğinden başlamaz.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const goz = new IntersectionObserver(([g]) => { if (g!.isIntersecting) { goz.disconnect(); setTimeout(() => { if (!oynatici.bak().durum.test) oynatici.yolla({ do: 'hepsiniOlc' }) }, 1500) } }, { threshold: 0.5 })
  goz.observe(kok)
}
