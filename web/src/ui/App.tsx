import { useEffect, useId, useState } from 'react'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowsClockwise'
import { GaugeIcon } from '@phosphor-icons/react/dist/csr/Gauge'
import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin'
import { MapTrifoldIcon } from '@phosphor-icons/react/dist/csr/MapTrifold'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { StopIcon } from '@phosphor-icons/react/dist/csr/Stop'
import { TableIcon } from '@phosphor-icons/react/dist/csr/Table'
import { WifiHighIcon } from '@phosphor-icons/react/dist/csr/WifiHigh'
import { PlugIcon } from '@phosphor-icons/react/dist/csr/Plug'
import { useBaglanti, type Baglanti } from './baglanti.ts'
import { adi, hizYaz, once, ortamBelirsiz, ortamSinifi, tahmin, tekYer } from './bilgi.ts'
import { Detay, NasilBagli } from './Detay.tsx'
import { Harita } from './Harita.tsx'
import { ModemIkon } from './ikon.tsx'
import { AyarPaneli, KatPaneli, ModemPaneli } from './Paneller.tsx'
import { Tablo } from './Tablo.tsx'
import type { Cihaz, Durum, Komut } from './tip.ts'

export function App() {
  return <Ekran {...useBaglanti()} />
}

export type PanelAdi = 'kat' | 'modem' | 'ayar'
type Baslangic = { sekme?: 'harita' | 'tablo'; secili?: string; panel?: PanelAdi; bakis?: string; boyut?: { en: number; boy: number }; gecmis?: number[] }

function MarkaIkon() {
  return (
    <svg className="markaIkon" width="32" height="32" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="15" className="markaZemin" />
      <rect x="11" y="11" width="28" height="11" rx="3.5" className="markaKutu" />
      <path d="M33 22v2q0 7 7 7h13" stroke="var(--kablo)" strokeWidth="6" strokeLinecap="round" />
      <path d="M25 22v13q0 7 7 7h21" stroke="var(--g5)" strokeWidth="5" strokeLinecap="round" />
      <path d="M17 22v24q0 7 7 7h29" stroke="var(--g2)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

export function Ekran({ durum, canli, yanit, kopuk, yolla, baslangic = {} }: Baglanti & { baslangic?: Baslangic }) {
  const [sekme, setSekme] = useState(baslangic.sekme ?? 'harita')
  const [secili, sec] = useState<string | null>(baslangic.secili ?? null)
  const [bakis, setBakis] = useState<string | null>(baslangic.bakis ?? null)
  const [panel, setPanel] = useState<PanelAdi | null>(baslangic.panel ?? null)
  const [gecilen, setGecilen] = useState<string[]>([])

  useEffect(() => {
    const kapat = (e: KeyboardEvent) => { if (e.key === 'Escape' && !panel) sec(null) }
    addEventListener('keydown', kapat)
    return () => removeEventListener('keydown', kapat)
  }, [panel])

  if (kopuk) return <main className="tekSoz"><MarkaIkon /><h1>Uygulama kapandı</h1><p>Haritayı yeniden açmak için AgHaritasi programını çalıştır. Bu pencereyi kapatabilirsin.</p></main>
  if (!durum) return <main className="tekSoz"><MarkaIkon /><h1>Açılıyor</h1><p>Yerel ağ sunucusuna bağlanılıyor…</p></main>

  const cihaz = durum.devices.find(d => d.id === secili)
  const bakisGecerli = bakis && durum.devices.some(d => d.id === bakis && d.online) ? bakis : null
  const uclar = durum.devices.filter(d => d.online && durum.peers.some(p => p.deviceId === d.id))
  const bos = durum.devices.length === 0
  const haritada = sekme === 'harita' && !durum.problem && !bos
  const sorular = sorulacaklar(durum, gecilen, secili)
  const katilanSayisi = durum.peers.filter(p => p.kind !== 'Self').length
  const cevrimici = durum.devices.filter(d => d.online && !d.isGateway)
  const hatHaritasi = new Map(durum.links.map(l => [l.deviceId, l]))
  const wifiSayi = cevrimici.filter(c => { const s = ortamSinifi(hatHaritasi.get(c.id)?.medium ?? 'Unknown', hatHaritasi.get(c.id)?.band); return s !== 'kablo' && s !== 'belirsiz' }).length
  const kabloSayi = cevrimici.filter(c => ortamSinifi(hatHaritasi.get(c.id)?.medium ?? 'Unknown', hatHaritasi.get(c.id)?.band) === 'kablo').length

  return (
    <div className={`uygulama${haritada ? ' haritada' : ''}`}>
      <header className="ust">
        <div className="baslik">
          <MarkaIkon />
          <div className="baslikMetin">
            <h1>Ağ haritası</h1>
            <p><i className={`canliNokta${durum.scan ? ' tarar' : durum.test ? ' olcer' : ''}`} aria-hidden="true" />{ozet(durum)}</p>
          </div>
        </div>
        <div className="sekmeler" role="tablist" aria-label="Görünüm">
          <button type="button" role="tab" aria-selected={sekme === 'harita'} onClick={() => setSekme('harita')}><MapTrifoldIcon size={17} weight={sekme === 'harita' ? 'duotone' : 'regular'} aria-hidden />Harita</button>
          <button type="button" role="tab" aria-selected={sekme === 'tablo'} onClick={() => setSekme('tablo')}><TableIcon size={17} weight={sekme === 'tablo' ? 'duotone' : 'regular'} aria-hidden />Hız tablosu</button>
        </div>
        <div className="eylemler">
          <button type="button" className={`sade${durum.router.source ? ' etkin' : ''}`} title="Modemden oku" onClick={() => setPanel('modem')}><ModemIkon size={18} /><span>Modemden oku</span></button>
          <button type="button" className={`sade${katilanSayisi > 0 ? ' etkin' : ''}`} title="Cihaz kat" onClick={() => setPanel('kat')}><PlusIcon size={17} weight="bold" /><span>Cihaz kat</span></button>
          <button type="button" className={`sade${durum.scan ? ' doner' : ''}`} title="Yeniden tara" disabled={!!durum.scan} onClick={() => yolla({ do: 'tara' })}><ArrowsClockwiseIcon size={17} /><span>Yeniden tara</span></button>
          <button type="button" className="simge" onClick={() => setPanel('ayar')} aria-label="Ayarlar" title="Ayarlar"><SlidersHorizontalIcon size={19} /></button>
          <button type="button" className="ana-dugme" disabled={!!durum.scan || !!durum.test || !durum.devices.some(c => c.isSelf)} onClick={() => yolla({ do: 'hepsiniOlc' })}><GaugeIcon size={18} weight="bold" />Hızları ölç</button>
        </div>
      </header>

      <div className="govde">
        <main>
          <Ipucu durum={durum} yolla={yolla} ac={setPanel} sorular={sorular} gec={id => setGecilen(g => [...g, id])} />
          {durum.problem ? <div className="bosHal"><h2>{durum.problem}</h2><button type="button" className="ana-dugme" onClick={() => yolla({ do: 'tara' })}>Yeniden dene</button></div>
            : bos ? <div className="bosHal"><h2>{durum.scan?.phase ?? 'Cihazlar aranıyor'}</h2><p>İlk tarama genelde yarım dakikadan kısa sürer.</p>{durum.scan && <progress value={durum.scan.step} max={Math.max(1, durum.scan.steps)} aria-label="Tarama ilerlemesi" />}</div>
            : sekme === 'tablo' ? <div className="sayfa"><Tablo durum={durum} canli={canli} olc={(id, to) => yolla({ do: 'olc', id, to })} katil={() => setPanel('kat')} sec={sec} /></div>
            : (
              <>
                <div className="bakis">
                  <div className="bakisSec">
                    <label htmlFor="bakis">Gösterilen hız</label>
                    <select id="bakis" value={bakisGecerli ?? ''} onChange={e => setBakis(e.target.value || null)}>
                      <option value="">Modem ile arasındaki hız</option>
                      {uclar.map(u => <option key={u.id} value={u.id}>{adi(u)} ile arasındaki hız</option>)}
                    </select>
                    <span className="birimRozet">Mbps</span>
                  </div>
                  {(wifiSayi > 0 || kabloSayi > 0) && (
                    <div className="dagilim" aria-hidden="true">
                      {wifiSayi > 0 && <span className="rozet"><WifiHighIcon size={14} weight="bold" />{wifiSayi} Wi-Fi</span>}
                      {kabloSayi > 0 && <span className="rozet"><PlugIcon size={14} weight="bold" />{kabloSayi} kablo</span>}
                    </div>
                  )}
                  <Cevrimdisi durum={durum} sec={sec} />
                </div>
                <Harita durum={durum} canli={canli} bakis={bakisGecerli} secili={secili} sec={sec} katil={() => setPanel('kat')} sorulan={sorular[0]?.id} boyut={baslangic.boyut} />
              </>
            )}
          {durum.test ? <Olcum durum={durum} canli={canli} yolla={yolla} gecmis={baslangic.gecmis} /> : haritada && <Lejant durum={durum} />}
        </main>
        {cihaz && <Detay durum={durum} cihaz={cihaz} yolla={yolla} sec={sec} kapat={() => sec(null)} katil={() => setPanel('kat')} />}
      </div>

      {panel === 'kat' && <KatPaneli durum={durum} yolla={yolla} yanit={yanit} kapat={() => setPanel(null)} />}
      {panel === 'modem' && <ModemPaneli durum={durum} yolla={yolla} yanit={yanit} kapat={() => setPanel(null)} />}
      {panel === 'ayar' && <AyarPaneli durum={durum} yolla={yolla} kapat={() => setPanel(null)} />}
      <Bildirim yanit={yanit} panelde={panel === 'modem' || (panel === 'kat' && yanit?.do === 'guvenlikDuvari')} />
    </div>
  )
}

function ozet(d: Durum): string {
  const n = d.devices.filter(c => c.online).length
  if (d.scan) return `${d.scan.phase}${n ? `, şu ana dek ${n} cihaz` : ''}`
  return [n ? `${n} cihaz` : null, d.adapter?.ssid ?? d.cidr, d.scannedAt ? `tarama ${once(d.scannedAt)}` : null].filter(Boolean).join(' · ')
}

/** Ölçüm sürerken altta durur: kim kiminle, şu anki hız, son saniyelerin çizgisi ve durdurma düğmesi. */
function Olcum({ durum: d, canli, yolla, gecmis: ilk = [] }: { durum: Durum; canli: Baglanti['canli']; yolla: (k: Komut) => void; gecmis?: number[] }) {
  const bul = (id: string) => { const c = d.devices.find(x => x.id === id); return c ? adi(c) : '?' }
  const t = d.test!
  const akis = `${t.fromId} ${t.toId} ${t.forward}`
  const [iz, setIz] = useState(() => ({ akis, son: canli, v: ilk.length ? ilk : (canli ? [canli.mbps] : []) }))
  // Yeni bir örnek gelince çizgiye eklenir; ölçülen çift ya da yön değişince çizgi baştan başlar.
  if (iz.akis !== akis || iz.son !== canli) setIz({ akis, son: canli, v: [...(iz.akis === akis ? iz.v : []), ...(canli ? [canli.mbps] : [])].slice(-60) })
  const [a, b] = t.forward ? [t.fromId, t.toId] : [t.toId, t.fromId]
  const top = Math.max(1, d.testsDone + d.testsLeft)
  return (
    <div className="alt olcum">
      <Iz v={iz.v} />
      <p className="anlik">{canli ? <><b>{hizYaz(canli.mbps)}</b> Mbps</> : 'Hazırlanıyor'}</p>
      <p className="kim"><b>{bul(a)}</b><ArrowRightIcon size={16} weight="bold" aria-label="yönünde" /><b>{bul(b)}</b></p>
      <div className="ilerleme"><progress value={d.testsDone} max={top} aria-label="Ölçüm ilerlemesi" /><span>{Math.min(top, d.testsDone + 1)} / {top}</span></div>
      <button type="button" className="durdur" onClick={() => yolla({ do: 'durdur' })}><StopIcon size={15} weight="fill" />Durdur</button>
    </div>
  )
}

function Iz({ v }: { v: number[] }) {
  const uid = useId()
  const [en, boy] = [176, 38], enCok = Math.max(1, ...v) * 1.12
  const kord = v.map((y, i) => [i * en / 59, boy - 2 - y / enCok * (boy - 6)] as const)
  const nokta = kord.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
  const son = kord.at(-1)
  return (
    <svg className="iz" width={en} height={boy} aria-hidden="true">
      <defs>
        <linearGradient id={`iz-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--kablo)" stopOpacity=".28" />
          <stop offset="1" stopColor="var(--kablo)" stopOpacity=".02" />
        </linearGradient>
      </defs>
      <path className="taban" d={`M0 ${boy - 0.5}H${en}`} />
      {nokta.length > 1 && (
        <>
          <path className="dolgu" fill={`url(#iz-${uid})`} d={`M0 ${boy}L${nokta.join('L')}L${son![0].toFixed(1)} ${boy}Z`} />
          <path className="cizgi" d={`M${nokta.join('L')}`} />
          <circle className="izNokta" cx={son![0].toFixed(1)} cy={son![1].toFixed(1)} r="3.2" />
        </>
      )}
    </svg>
  )
}

function Cevrimdisi({ durum, sec }: { durum: Durum; sec: (id: string) => void }) {
  const liste = durum.devices.filter(d => !d.online)
  if (!liste.length) return null
  return (
    <details className="cevrimdisi"><summary>Çevrimdışı ({liste.length})</summary>
      <ul>{liste.map(c => <li key={c.id}><button type="button" className="bag" onClick={() => sec(c.id)}>{adi(c)}</button><small>{once(c.lastSeen)} görüldü</small></li>)}</ul></details>
  )
}

/** Modem okunamıyorsa cihazlar teker teker sorulur. Okunabiliyorsa sorulmaz: modem hepsini bir kerede ve kesin söyler. */
function sorulacaklar(d: Durum, gecilen: string[], secili: string | null): Cihaz[] {
  if (d.scan || d.problem || d.router.source || d.router.readerId || !tekYer(d) || !d.devices.some(c => c.isGateway)) return []
  // Ayrıntısı açık cihaz önce sorulur; yukarıda başka, yanda başka cihaz sorulmasın.
  return d.devices.filter(c => ortamBelirsiz(d, c) && !gecilen.includes(c.id)).sort((a, b) => +(b.id === secili) - +(a.id === secili))
}

/** Aynı anda en fazla bir ipucu; en çok fark yaratanı. */
function Ipucu({ durum: d, yolla, ac, sorular, gec }: { durum: Durum; yolla: (k: Komut) => void; ac: (p: PanelAdi) => void; sorular: Cihaz[]; gec: (id: string) => void }) {
  if (d.scan || d.problem) return null
  const soru = sorular[0]
  if (soru) return (
    <div className="ipucu">
      <p><b>{adi(soru)}</b> modeme nasıl bağlı?{sorular.length > 1 && <small> {sorular.length} cihaz soruluyor</small>}</p>
      <div className="yanitlar" key={soru.id}>
        <NasilBagli durum={d} id={soru.id} yolla={yolla} />
        <button type="button" className="kucuk sessiz" onClick={() => gec(soru.id)}>Bilmiyorum</button>
      </div>
    </div>
  )
  // Başka bağlanılacak yer yoksa yalnızca türü bilinmeyenler sayılır; modeme bağlı sayılmaları yeterince güvenli.
  const belirsiz = d.router.readerId || !tekYer(d)
    ? d.links.filter(l => d.devices.some(c => c.id === l.deviceId && c.online) && tahmin(l)).length
    : d.devices.filter(c => ortamBelirsiz(d, c)).length
  if (belirsiz > 0 && !d.router.source) return <p className="ipucu"><span>{belirsiz} cihazın bağlantısı tahmin; haritada kesik çizgiyle duruyor. Modemden okununca kesinleşir.</span><button type="button" className="kucuk" onClick={() => ac('modem')}>Modemden oku</button></p>
  if (d.adapter?.locationBlocked) return <p className="ipucu"><span>Windows konum izni kapalı olduğu için bu bilgisayarın hangi Wi-Fi yayınına bağlı olduğu okunamıyor.</span><button type="button" className="kucuk" onClick={() => yolla({ do: 'konumAyari' })}>İzin sayfasını aç</button></p>
  if (d.adapter?.medium === 'Wifi') return <p className="ipucu"><span>Bu bilgisayar Wi-Fi'da olduğu için ölçümler onun Wi-Fi hızıyla sınırlı. Modeme kabloyla bağlarsan her cihazın kendi hızı çıkar.</span></p>
  return null
}

function Lejant({ durum }: { durum: Durum }) {
  const cizgiler = durum.links.filter(l => durum.devices.some(c => c.id === l.deviceId && c.online))
  return (
    <ul className="alt lejant">
      <li><svg width="44" height="14" aria-hidden="true"><path d="M2 7H12" strokeWidth="3" strokeLinecap="round" /><path d="M16 7H26" strokeWidth="6" strokeLinecap="round" /><path d="M30 7H42" strokeWidth="11" strokeLinecap="round" /></svg>Kalınlık: ölçülen hız</li>
      {cizgiler.some(l => tahmin(l)) && <li><svg width="44" height="14" aria-hidden="true"><path d="M2 7H42" strokeWidth="5" strokeDasharray="8 4" strokeLinecap="round" /></svg>Kesik: bağlantı tahmin</li>}
      <li><ArrowDownIcon size={14} weight="bold" />Cihaza inen</li>
      <li><ArrowUpIcon size={14} weight="bold" />Cihazdan çıkan</li>
      <li><b>en az</b>Alt sınır, daha hızlı olabilir</li>
      <li><MapPinIcon className="igne" size={15} weight="fill" />Bu bilgisayar</li>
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
