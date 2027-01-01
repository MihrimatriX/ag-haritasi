import { useEffect, useRef, useState } from 'react'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CopySimpleIcon } from '@phosphor-icons/react/dist/csr/CopySimple'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { adi, hizi, hizYaz, kartAdi, KUTULAR, msYaz, olculebilir, once, oranYaz, ortamAdi, ortamBelirsiz, ortamRengi, ortamSinifi, sinyalSeviye, tahmin, tekYer, TURLER, turu, YONTEMLER } from './bilgi.ts'
import { Cizim } from './cizim.tsx'
import { kalinlik } from './duzen.ts'
import { Hizi } from './Harita.tsx'
import { TurIkon } from './ikon.tsx'
import type { Cihaz, Durum, Hat, Kesinlik, Komut, Olcum, Ortam, Tur } from './tip.ts'

const KESIN: Record<Kesinlik, string> = { None: 'bilinmiyor', Guess: 'tahmin', Strong: 'güçlü kanıt var', Certain: 'kesin', Manual: 'sen belirttin' }

export function Detay({ durum, cihaz: c, yolla, sec, kapat, katil }: { durum: Durum; cihaz: Cihaz; yolla: (k: Komut) => void; sec: (id: string) => void; kapat: () => void; katil: () => void }) {
  const hat = durum.links.find(l => l.deviceId === c.id)
  const otekiler = durum.devices.filter(d => d.online && d.id !== c.id)
  const olculen = otekiler.map(d => ({ d, h: hizi(durum, c.id, d.id), olur: olculebilir(durum, c.id, d.id) })).filter(x => x.h || x.olur)
  const yavasKablo = hat?.medium === 'Wired' && hat.linkRateDown !== undefined && hat.linkRateDown <= 100

  return (
    <aside className="detay" aria-label={`${adi(c)} ayrıntıları`}>
      <div className="vitrin" style={{ '--vurgu': ortamRengi(hat?.medium, hat?.band) } as React.CSSProperties}>
        <div className="vitrinDurum">
          <span className={`durumHap${c.online ? ' acik' : ' kapali'}`}>{c.online ? 'Çevrimiçi' : 'Çevrimdışı'}</span>
          {c.online && c.ping && <span className="durumHap">{msYaz(c.ping.median)}</span>}
        </div>
        <Cizim tur={turu(c)} ad={adi(c)} boy={102} />
        <button type="button" className="simge" onClick={kapat} aria-label="Ayrıntıları kapat"><XIcon size={18} /></button>
      </div>
      <header><AdDuzenle key={c.id} c={c} yolla={yolla} /></header>

      {!c.isGateway && (
        <section>
          <Guzergah durum={durum} c={c} sec={sec} />
          {tekYer(durum) && ortamBelirsiz(durum, c) && (
            <div className="nasil"><p>Modeme nasıl bağlı?</p><NasilBagli durum={durum} id={c.id} yolla={yolla} /></div>
          )}
          {yavasKablo && <p className="uyari">Bu kablo {oranYaz(hat!.linkRateDown!)} ile çalışıyor. Sınır cihazın ağ girişi ya da kablonun kendisi olabilir.</p>}
          <details><summary>Neden böyle çizildi</summary>
            <ul>
              <li>Nereye bağlı: <b>{KESIN[hat?.parentCertainty ?? 'None']}</b></li>
              <li>Kablo mu Wi-Fi mi: <b>{KESIN[hat?.mediumCertainty ?? 'None']}</b></li>
              {hat?.reasons.map(r => <li key={r}>{r}</li>)}
            </ul>
          </details>
          <ElleBagla key={c.id} durum={durum} c={c} yolla={yolla} />
        </section>
      )}

      {c.online && hat && <HizNeden durum={durum} c={c} hat={hat} />}

      {c.online && (
        <section>
          <h3>Hızlar <small>Mbps</small></h3>
          {olculen.length === 0
            ? <p className="soluk">Bu cihaz ölçüm isteğine yanıt vermiyor. <button type="button" className="bag" onClick={katil}>Cihazı katarsan</button> ölçülür.</p>
            : (
              <ul className="hizlar">
                {olculen.map(({ d, h, olur }) => {
                  const suruyor = !!durum.test && [durum.test.fromId, durum.test.toId].every(x => x === c.id || x === d.id)
                  return (
                    <li key={d.id} className={suruyor ? 'olcuyorSatir' : undefined}>
                      <span className="ad"><b>{d.isGateway ? 'Modem' : adi(d)}</b>
                        <small>{suruyor ? 'Ölçülüyor…' : h?.olcum ? `${kaynak(durum, h.olcum, c.id, d.id)}, ${once(h.olcum.at)}` : 'Henüz ölçülmedi'}</small></span>
                      {h?.olcum && !h.olcum.error && <Hizi h={h} />}
                      {olur && <button type="button" className="kucuk" disabled={suruyor} onClick={() => yolla({ do: 'olc', id: c.id, to: d.id })} aria-label={`${adi(d)} ile arasını ölç`}>{suruyor ? 'Ölçülüyor' : 'Ölç'}</button>}
                    </li>
                  )
                })}
              </ul>
            )}
        </section>
      )}

      <section>
        <h3>Cihaz</h3>
        <dl className="kunye">
          <div><dt>Adres</dt><dd><Kopyala deger={c.ip} ad="IP adresi" /></dd></div>
          {c.mac && <div><dt>MAC</dt><dd><Kopyala deger={c.mac} ad="MAC adresi" />{c.randomMac && <small>Gizlilik için rastgele</small>}</dd></div>}
          {(c.model ?? c.vendor) && <div><dt>{c.model ? 'Model' : 'Üretici'}</dt><dd>{c.model ?? c.vendor}</dd></div>}
          {c.ping && <div><dt>Gecikme</dt><dd>{msYaz(c.ping.median)}</dd></div>}
          {!c.online && <div><dt>Son görülme</dt><dd>{once(c.lastSeen)}</dd></div>}
          <div>
            <dt><label htmlFor="tur">Tür</label></dt>
            <dd>
              <select id="tur" value={turu(c)} onChange={e => yolla({ do: 'tur', id: c.id, kind: e.target.value as Tur })}>
                {(Object.keys(TURLER) as Tur[]).map(t => <option key={t} value={t}>{TURLER[t]}</option>)}
              </select>
            </dd>
          </div>
        </dl>
        {!c.online && <button type="button" className="ikinci" onClick={() => { yolla({ do: 'unut', id: c.id }); kapat() }}>Bu cihazı listeden çıkar</button>}
      </section>
    </aside>
  )
}

function Kopyala({ deger, ad }: { deger: string; ad: string }) {
  const [tamam, setTamam] = useState(false)
  useEffect(() => {
    if (!tamam) return
    const t = setTimeout(() => setTamam(false), 1800)
    return () => clearTimeout(t)
  }, [tamam])
  return (
    <span className="kopyaSatir">
      <code>{deger}</code>
      <button type="button" className="kopyaDugme" aria-label={`${ad} kopyala`} title={tamam ? 'Kopyalandı' : `${ad} kopyala`}
        onClick={() => { void navigator.clipboard?.writeText(deger).then(() => setTamam(true)) }}>
        {tamam ? <CheckIcon size={14} weight="bold" /> : <CopySimpleIcon size={14} />}
      </button>
    </span>
  )
}

function SinyalCubuk({ dbm }: { dbm: number }) {
  const seviye = sinyalSeviye(dbm)
  return (
    <span className={`sinyalCubuk s${seviye}`} aria-hidden="true">
      {[1, 2, 3, 4].map(i => <i key={i} className={i <= seviye ? 'dolu' : undefined} />)}
    </span>
  )
}

/** Bildirilen bağlantı hızı ile ölçülen yan yana; Wi-Fi'da aradaki farkın nereden geldiği. */
function HizNeden({ durum, c, hat }: { durum: Durum; c: Cihaz; hat: Hat }) {
  const h = durum.speeds.find(x => x.deviceId === c.id)
  const olculen = Math.max(h?.down ?? 0, h?.up ?? 0), bildirilen = hat.linkRateDown
  const kart = c.isSelf ? kartAdi(durum.adapter) : null
  if (!bildirilen || !olculen) return null
  const kesin = h!.down === olculen ? h!.downExact : h!.upExact
  const ping = durum.measurements.find(o => o.id === (h!.down === olculen ? h!.downBy : h!.upBy))?.method === 'PingLoad'
  const yuzde = Math.min(100, 100 * olculen / bildirilen)
  return (
    <section className="aciklama" style={{ '--vurgu': ortamRengi(hat.medium, hat.band) } as React.CSSProperties}>
      <div className="aciklamaBas">
        <h3>Hattın hızı</h3>
        <span className="verimHap">%{Math.round(yuzde)}</span>
      </div>
      <div className="oran" role="img" aria-label={`Bildirilen ${oranYaz(bildirilen)}, ölçülen ${kesin ? '' : 'en az '}${hizYaz(olculen)} Mbps`}><span style={{ width: `${yuzde}%` }} /></div>
      <div className="oranlar">
        <span><b>{!kesin && 'en az '}{hizYaz(olculen)} Mbps</b><small>ölçülen</small></span>
        <span><b>{oranYaz(bildirilen)}</b><small>bildirilen bağlantı hızı</small></span>
      </div>
      {kart && <p>Bu bilgisayarın kartı <b>{kart}</b>. Modem daha yeni olsa da bağlantı bu kartın hızını aşamaz.</p>}
      {hat.medium === 'Wifi' && <p>Wi-Fi'da bildirilen hızın kabaca yarısı ile üçte ikisi veriye kalır; gerisi sıra beklemeye ve onaylara gider.{ping && ' İnen ve çıkan aynı havayı paylaşır: bu sayı, ikisi aynı anda akarken geçenlerin toplamı.'}</p>}
    </section>
  )
}

/** Kabloyu ya da Wi-Fi'ı kullanıcıdan öğrenir; cevap elle düzeltme gibi saklanır ve oradan geri alınır. */
export function NasilBagli({ durum, id, yolla }: { durum: Durum; id: string; yolla: (k: Komut) => void }) {
  const modem = durum.devices.find(d => d.isGateway)?.id
  return (['Wired', 'Wifi'] as const).map(medium => (
    <button key={medium} type="button" className="kucuk" onClick={() => yolla({ do: 'bagla', id, to: modem, medium })}>{medium === 'Wired' ? 'Kabloyla' : 'Wi-Fi ile'}</button>
  ))
}

/** Modemden bu cihaza kadar geçilen duraklar; aradaki çizgi haritadakiyle aynı renkte ve kalınlıkta. */
function Guzergah({ durum, c, sec }: { durum: Durum; c: Cihaz; sec: (id: string) => void }) {
  const adlar: string[] = []
  for (let p: string | undefined = c.id; p && !adlar.includes(p) && adlar.length < 32; p = durum.links.find(l => l.deviceId === p)?.parentId) adlar.unshift(p)
  return (
    <ol className="guzergah">
      {adlar.map((id, i) => {
        const d = durum.devices.find(x => x.id === id), ek = durum.extras.find(x => x.id === id)
        const l = i > 0 ? durum.links.find(x => x.deviceId === id) : undefined
        const h = durum.speeds.find(x => x.deviceId === id)
        const sinyalMetin = l?.signalDbm !== undefined ? `sinyal ${l.signalDbm >= -60 ? 'güçlü' : l.signalDbm >= -70 ? 'orta' : 'zayıf'} (${l.signalDbm} dBm)` : null
        return (
          <li key={id}>
            {i > 0 && (
              <div className="ara">
                <i className={`renk ${ortamSinifi(l?.medium ?? 'Unknown', l?.band)}${tahmin(l) ? ' tahmin' : ''}`} style={{ width: kalinlik(Math.max(h?.down ?? 0, h?.up ?? 0)) }} />
                <span><b>{ortamAdi(l?.medium ?? 'Unknown', l?.band)}</b>{tahmin(l) && ', tahmin'}
                  {(l?.port || sinyalMetin) && (
                    <small className="araBilgi">
                      {l?.port && <span className="girisEtiket">{l.port}</span>}
                      {l?.signalDbm !== undefined && <><SinyalCubuk dbm={l.signalDbm} /><span>{sinyalMetin}</span></>}
                    </small>
                  )}
                  {l?.linkRateDown !== undefined && <small>Bildirilen {oranYaz(l.linkRateDown)}, ölçüm değil</small>}</span>
              </div>
            )}
            <div className="durak">
              <TurIkon tur={d ? turu(d) : 'AccessPoint'} ad={d ? adi(d) : ''} size={20} />
              {d && d.id !== c.id ? <button type="button" className="bag" onClick={() => sec(d.id)}>{adi(d)}</button> : <b>{d ? adi(d) : ek?.name}</b>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Hızın nereden geldiği. Modemle arası çoğu zaman modemin içinden geçen başka bir ölçümden çıkar. */
function kaynak(d: Durum, o: Olcum, a: string, b: string): string {
  if (o.error) return o.error
  if ([a, b].every(x => x === o.fromId || x === o.toId)) return o.note ?? (o.summed ? `${YONTEMLER[o.method]}, gidiş ve dönüş toplandı` : YONTEMLER[o.method])
  const adlar = [o.fromId, o.toId].filter(x => x !== a).map(x => d.devices.find(c => c.id === x)).filter(c => c !== undefined).map(adi)
  return `${adlar.join(' ve ')} ile ölçümden`
}

function AdDuzenle({ c, yolla }: { c: Cihaz; yolla: (k: Komut) => void }) {
  const [metin, setMetin] = useState<string | null>(null)
  const kutu = useRef<HTMLInputElement>(null)
  useEffect(() => { if (metin !== null) kutu.current?.select() }, [metin === null])
  if (metin === null) return (
    <h2>{adi(c)}<button type="button" className="simge" onClick={() => setMetin(adi(c))} aria-label="Adını değiştir"><PencilSimpleIcon size={16} /></button></h2>
  )
  const bitir = () => { if (metin.trim() !== adi(c)) yolla({ do: 'ad', id: c.id, text: metin }); setMetin(null) }
  return (
    <form className="adForm" onSubmit={e => { e.preventDefault(); bitir() }}>
      <input name="deviceName" ref={kutu} value={metin} maxLength={60} aria-label="Cihazın adı" placeholder={c.name ?? c.ip} onChange={e => setMetin(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setMetin(null) } }} />
      <button type="submit" className="kucuk">Kaydet</button>
    </form>
  )
}

const ORTAMLAR: { deger: string; ad: string; medium: Ortam; band?: string }[] = [
  { deger: 'kablo', ad: 'Kablo', medium: 'Wired' }, { deger: '5', ad: 'Wi-Fi 5 GHz', medium: 'Wifi', band: '5' }, { deger: '2.4', ad: 'Wi-Fi 2,4 GHz', medium: 'Wifi', band: '2.4' },
  { deger: '6', ad: 'Wi-Fi 6 GHz', medium: 'Wifi', band: '6' }, { deger: 'wifi', ad: 'Wi-Fi, bandını bilmiyorum', medium: 'Wifi' }, { deger: 'elektrik', ad: 'Elektrik hattı adaptörü', medium: 'Powerline' },
]

function ElleBagla({ durum, c, yolla }: { durum: Durum; c: Cihaz; yolla: (k: Komut) => void }) {
  const hat = durum.links.find(l => l.deviceId === c.id)
  const ortamBul = (h?: Hat) => ORTAMLAR.find(o => o.medium === h?.medium && o.band === h?.band)?.deger ?? 'kablo'
  const [acik, setAcik] = useState(false)
  const [yer, setYer] = useState(hat?.parentId ?? '')
  const [ortam, setOrtam] = useState(ortamBul(hat))
  const elle = hat?.parentCertainty === 'Manual' || hat?.mediumCertainty === 'Manual'
  // Kendisi ya da kendi arkasındaki bir cihaz üst olarak seçilemez; harita döngüye girerdi.
  const altinda = (id: string) => { for (let p: string | undefined = id, n = 0; p && n < 32; n++) { if (p === c.id) return true; p = durum.links.find(l => l.deviceId === p)?.parentId } return false }
  const adaylar = durum.devices.filter(d => d.online && !altinda(d.id)).sort((a, b) => +b.isGateway - +a.isGateway || +KUTULAR.includes(turu(b)) - +KUTULAR.includes(turu(a)))
  const ekAdaylar = durum.extras.filter(e => !altinda(e.id))
  const ac = () => {
    setYer(hat?.parentId ?? adaylar[0]?.id ?? '')
    setOrtam(ortamBul(hat))
    setAcik(true)
  }
  if (!acik) return (
    <div className="dugmeler">
      <button type="button" className="kucuk" onClick={ac}>Yanlışsa düzelt</button>
      {elle && <button type="button" className="kucuk" onClick={() => yolla({ do: 'bagla', id: c.id })}>Otomatiğe dön</button>}
    </div>
  )
  return (
    <form className="elle" onSubmit={e => { e.preventDefault(); const o = ORTAMLAR.find(x => x.deger === ortam)!; yolla({ do: 'bagla', id: c.id, to: yer || adaylar[0]?.id, medium: o.medium, band: o.band }); setAcik(false) }}>
      <label>Bağlı olduğu yer<select name="parentId" value={yer} onChange={e => setYer(e.target.value)}>{adaylar.map(d => <option key={d.id} value={d.id}>{adi(d)}</option>)}{ekAdaylar.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
      <label>Bağlantı türü<select name="medium" value={ortam} onChange={e => setOrtam(e.target.value)}>{ORTAMLAR.map(o => <option key={o.deger} value={o.deger}>{o.ad}</option>)}</select></label>
      <div className="dugmeler"><button type="submit" className="ana-dugme">Kaydet</button><button type="button" className="kucuk" onClick={() => setAcik(false)}>Vazgeç</button></div>
    </form>
  )
}
