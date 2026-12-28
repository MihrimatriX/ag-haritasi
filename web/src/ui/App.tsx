import { useEffect, useState } from 'react'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowsClockwise'
import { GaugeIcon } from '@phosphor-icons/react/dist/csr/Gauge'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { StopIcon } from '@phosphor-icons/react/dist/csr/Stop'
import { useBaglanti, type Baglanti } from './baglanti.ts'
import { adi, hizYaz, once, tahmin } from './bilgi.ts'
import { Detay } from './Detay.tsx'
import { Harita } from './Harita.tsx'
import { ModemIkon } from './ikon.tsx'
import { AyarPaneli, KatPaneli, ModemPaneli } from './Paneller.tsx'
import { Tablo } from './Tablo.tsx'
import type { Durum, Komut } from './tip.ts'

export function App() {
  return <Ekran {...useBaglanti()} />
}

export type PanelAdi = 'kat' | 'modem' | 'ayar'
type Baslangic = { sekme?: 'harita' | 'tablo'; secili?: string; panel?: PanelAdi; bakis?: string }

export function Ekran({ durum, canli, yanit, kopuk, yolla, baslangic = {} }: Baglanti & { baslangic?: Baslangic }) {
  const [sekme, setSekme] = useState(baslangic.sekme ?? 'harita')
  const [secili, sec] = useState<string | null>(baslangic.secili ?? null)
  const [bakis, setBakis] = useState<string | null>(baslangic.bakis ?? null)
  const [panel, setPanel] = useState<PanelAdi | null>(baslangic.panel ?? null)

  useEffect(() => {
    const kapat = (e: KeyboardEvent) => { if (e.key === 'Escape' && !panel) sec(null) }
    addEventListener('keydown', kapat)
    return () => removeEventListener('keydown', kapat)
  }, [panel])

  if (kopuk) return <main className="tekSoz"><h1>Uygulama kapandı</h1><p>Haritayı yeniden açmak için AgHaritasi programını çalıştır. Bu pencereyi kapatabilirsin.</p></main>
  if (!durum) return <main className="tekSoz"><h1>Açılıyor</h1></main>

  const cihaz = durum.devices.find(d => d.id === secili)
  const bakisGecerli = bakis && durum.devices.some(d => d.id === bakis && d.online) ? bakis : null
  const cevrimdisi = durum.devices.filter(d => !d.online)
  const uclar = durum.devices.filter(d => d.online && durum.peers.some(p => p.deviceId === d.id))
  const bos = durum.devices.length === 0

  return (
    <div className="uygulama">
      <header className="ust">
        <h1>Ağ haritası</h1>
        <p className="ozet">{ozet(durum)}</p>
        <div className="eylemler">
          <button type="button" onClick={() => setPanel('modem')}><ModemIkon size={18} />Modemden oku</button>
          <button type="button" onClick={() => setPanel('kat')}><PlusIcon size={18} />Cihaz kat</button>
          <button type="button" className="simge" onClick={() => setPanel('ayar')} aria-label="Ayarlar" title="Ayarlar"><SlidersHorizontalIcon size={20} /></button>
        </div>
      </header>

      <div className="serit">
        <div className="sekmeler" role="tablist" aria-label="Görünüm">
          <button type="button" role="tab" aria-selected={sekme === 'harita'} onClick={() => setSekme('harita')}>Harita</button>
          <button type="button" role="tab" aria-selected={sekme === 'tablo'} onClick={() => setSekme('tablo')}>Hız tablosu</button>
        </div>
        <Olcum durum={durum} canli={canli} yolla={yolla} />
      </div>

      <Ipucu durum={durum} yolla={yolla} ac={setPanel} />

      <div className="govde">
        <main>
          {durum.problem ? <div className="bosHal"><h2>{durum.problem}</h2><button type="button" className="ana-dugme" onClick={() => yolla({ do: 'tara' })}>Yeniden dene</button></div>
            : bos ? <div className="bosHal"><h2>{durum.scan?.phase ?? 'Cihazlar aranıyor'}</h2><p>İlk tarama genelde yarım dakikadan kısa sürer.</p></div>
            : sekme === 'tablo' ? <Tablo durum={durum} olc={(id, to) => yolla({ do: 'olc', id, to })} katil={() => setPanel('kat')} />
            : (
              <>
                <div className="bakis">
                  <label htmlFor="bakis">Gösterilen hız</label>
                  <select id="bakis" value={bakisGecerli ?? ''} onChange={e => setBakis(e.target.value || null)}>
                    <option value="">Modem ile arasındaki hız</option>
                    {uclar.map(u => <option key={u.id} value={u.id}>{adi(u)} ile arasındaki hız</option>)}
                  </select>
                  <span className="birim">Mbps</span>
                </div>
                <Harita durum={durum} canli={canli} bakis={bakisGecerli} secili={secili} sec={sec} katil={() => setPanel('kat')} />
                <Lejant durum={durum} />
              </>
            )}
          {cevrimdisi.length > 0 && !bos && (
            <details className="cevrimdisi"><summary>Şu an çevrimdışı olanlar ({cevrimdisi.length})</summary>
              <ul>{cevrimdisi.map(c => <li key={c.id}><button type="button" className="bag" onClick={() => sec(c.id)}>{adi(c)}</button><small>{once(c.lastSeen)} görüldü</small></li>)}</ul></details>
          )}
        </main>
        {cihaz && <Detay durum={durum} cihaz={cihaz} yolla={yolla} kapat={() => sec(null)} katil={() => setPanel('kat')} />}
      </div>

      {panel === 'kat' && <KatPaneli durum={durum} yolla={yolla} kapat={() => setPanel(null)} />}
      {panel === 'modem' && <ModemPaneli durum={durum} yolla={yolla} yanit={yanit} kapat={() => setPanel(null)} />}
      {panel === 'ayar' && <AyarPaneli durum={durum} yolla={yolla} kapat={() => setPanel(null)} />}
      <Bildirim yanit={yanit} panelde={panel === 'modem'} />
    </div>
  )
}

function ozet(d: Durum): string {
  const n = d.devices.filter(c => c.online).length
  if (d.scan) return `${d.scan.phase}${n ? `, şu ana dek ${n} cihaz` : ''}`
  return [n ? `${n} cihaz` : null, d.adapter?.ssid ?? d.cidr, d.scannedAt ? `tarama ${once(d.scannedAt)}` : null].filter(Boolean).join(' · ')
}

function Olcum({ durum: d, canli, yolla }: { durum: Durum; canli: Baglanti['canli']; yolla: (k: Komut) => void }) {
  const bul = (id: string) => { const c = d.devices.find(x => x.id === id); return c ? adi(c) : '?' }
  if (d.test) {
    const [a, b] = d.test.forward ? [d.test.fromId, d.test.toId] : [d.test.toId, d.test.fromId]
    const top = d.testsDone + d.testsLeft
    return (
      <div className="olcum suruyor">
        <progress value={d.testsDone} max={Math.max(1, top)} aria-label="Ölçüm ilerlemesi" />
        <span className="kim"><b>{bul(a)}</b> → <b>{bul(b)}</b></span>
        <span className="anlik">{canli ? `${hizYaz(canli.mbps)} Mbps` : 'hazırlanıyor'}</span>
        <button type="button" onClick={() => yolla({ do: 'durdur' })}><StopIcon size={16} weight="fill" />Durdur</button>
      </div>
    )
  }
  return (
    <div className="olcum">
      <button type="button" disabled={!!d.scan} onClick={() => yolla({ do: 'tara' })}><ArrowsClockwiseIcon size={18} />Yeniden tara</button>
      <button type="button" className="ana-dugme" disabled={!!d.scan || !d.devices.some(c => c.isSelf)} onClick={() => yolla({ do: 'hepsiniOlc' })}><GaugeIcon size={18} />Hızları ölç</button>
    </div>
  )
}

/** Aynı anda en fazla bir ipucu; en çok fark yaratanı. */
function Ipucu({ durum: d, yolla, ac }: { durum: Durum; yolla: (k: Komut) => void; ac: (p: PanelAdi) => void }) {
  if (d.scan || d.problem) return null
  const belirsiz = d.links.filter(l => d.devices.some(c => c.id === l.deviceId && c.online) && tahmin(l)).length
  if (belirsiz > 0 && !d.router.source) return <p className="ipucu"><span>{belirsiz} cihazın bağlantısı tahmin; haritada kesik çizgiyle duruyor. Modemden okununca kesinleşir.</span><button type="button" className="kucuk" onClick={() => ac('modem')}>Modemden oku</button></p>
  if (d.adapter?.locationBlocked) return <p className="ipucu"><span>Windows konum izni kapalı olduğu için bu bilgisayarın hangi Wi-Fi yayınına bağlı olduğu okunamıyor.</span><button type="button" className="kucuk" onClick={() => yolla({ do: 'konumAyari' })}>İzin sayfasını aç</button></p>
  if (d.adapter?.medium === 'Wifi') return <p className="ipucu"><span>Bu bilgisayar Wi-Fi'da olduğu için ölçümler onun Wi-Fi hızıyla sınırlı. Modeme kabloyla bağlarsan her cihazın kendi hızı çıkar.</span></p>
  return null
}

function Lejant({ durum }: { durum: Durum }) {
  const cizgiler = durum.links.filter(l => durum.devices.some(c => c.id === l.deviceId && c.online))
  return (
    <ul className="lejant">
      <li><svg width="44" height="14" aria-hidden="true"><path d="M2 7H12" strokeWidth="3" /><path d="M16 7H26" strokeWidth="6" /><path d="M30 7H42" strokeWidth="11" /></svg>Kalınlık: ölçülen hız</li>
      {cizgiler.some(l => tahmin(l)) && <li><svg width="44" height="14" aria-hidden="true"><path d="M2 7H42" strokeWidth="5" strokeDasharray="8 4" /></svg>Kesik: tahmin</li>}
      <li><b>en az</b> Alt sınır; hat daha hızlı olabilir</li>
      <li><b>Bildirilen</b> Cihazın ya da modemin söylediği bağlantı hızı, ölçüm değil</li>
    </ul>
  )
}

/** Modem paneli kendi yanıtını içinde gösterir; orada görülen yanıt panel kapanınca yeniden çıkmaz. */
function Bildirim({ yanit, panelde }: { yanit: Baglanti['yanit']; panelde: boolean }) {
  const [gorunen, setGorunen] = useState<Baglanti['yanit']>(null)
  useEffect(() => {
    if (!yanit || panelde) return
    setGorunen(yanit)
    const t = setTimeout(() => setGorunen(null), 6000)
    return () => clearTimeout(t)
    // Yalnızca yeni yanıt gelince çalışır; panelin kapanması eski yanıtı geri getirmez.
  }, [yanit])
  return <div className="bildirimKap" role="status">{gorunen && <p className={`bildirim${gorunen.ok ? '' : ' hata'}`}>{gorunen.message}</p>}</div>
}
