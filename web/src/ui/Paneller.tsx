import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CopySimpleIcon } from '@phosphor-icons/react/dist/csr/CopySimple'
import { DesktopIcon } from '@phosphor-icons/react/dist/csr/Desktop'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash'
import { MoonIcon } from '@phosphor-icons/react/dist/csr/Moon'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { encode } from 'uqr'
import { adi, once } from './bilgi.ts'
import { useTema, type Tema } from './tema.ts'
import type { Ayarlar, Durum, Komut, Yanit } from './tip.ts'

export function Panel({ baslik, kapat, children }: { baslik: string; kapat: () => void; children: ReactNode }) {
  const kutu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onceki = document.activeElement as HTMLElement | null
    kutu.current?.focus()
    return () => onceki?.focus?.()
  }, [])
  // Tab panelin dışına çıkmasın.
  const dolas = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); kapat(); return }
    if (e.key !== 'Tab' || !kutu.current) return
    const hepsi = [...kutu.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href], summary')]
    const [ilk, son] = [hepsi[0], hepsi.at(-1)]
    if (e.shiftKey && (document.activeElement === ilk || document.activeElement === kutu.current)) { e.preventDefault(); son?.focus() }
    else if (!e.shiftKey && document.activeElement === son) { e.preventDefault(); ilk?.focus() }
  }
  // Dışına tıklamak kapatmaz: yarım kalan izin isteği ya da yapıştırılan liste yanlış bir tıklamayla kaybolmasın.
  return (
    <div className="ortu">
      <div className="panel" role="dialog" aria-modal="true" aria-label={baslik} tabIndex={-1} ref={kutu} onKeyDown={dolas}>
        <header><h2>{baslik}</h2><button type="button" className="simge" onClick={kapat} aria-label="Kapat"><XIcon size={18} /></button></header>
        {children}
      </div>
    </div>
  )
}

export function KareKod({ metin, boy = 208 }: { metin: string; boy?: number }) {
  const { yol, n } = useMemo(() => {
    const q = encode(metin, { ecc: 'M', border: 3 })
    let yol = ''
    q.data.forEach((satir, y) => {
      for (let x = 0; x < satir.length; x++) {
        if (!satir[x]) continue
        const bas = x
        while (satir[x + 1]) x++
        yol += `M${bas} ${y}h${x - bas + 1}v1h-${x - bas + 1}z`
      }
    })
    return { yol, n: q.size }
  }, [metin])
  return <svg className="kareKod" width={boy} height={boy} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label={`${metin} adresinin kare kodu`}><rect width={n} height={n} fill="#fff" /><path d={yol} fill="#14202b" /></svg>
}

/** Windows güvenlik duvarı izni. Sonucu bu adımın içinde yazar; kullanıcı neyin olduğunu başka yerde aramaz. */
function IzinAdimi({ durum, yolla, yanit }: { durum: Durum; yolla: (k: Komut) => void; yanit: (Yanit & { no: number }) | null }) {
  const [istek, setIstek] = useState<'yok' | 'bekliyor' | 'red' | 'tamam'>('yok')
  const [baslangic] = useState(yanit?.no ?? 0)
  useEffect(() => { if (yanit?.do === 'guvenlikDuvari' && yanit.no > baslangic) setIstek(yanit.ok ? 'tamam' : 'red') }, [yanit])
  if (durum.firewallOpened || istek === 'tamam') return <li className="bitti"><h3>Windows izni verildi<CheckCircleIcon size={20} weight="fill" aria-hidden /></h3></li>
  const bekliyor = istek === 'bekliyor'
  return (
    <li>
      <h3>Windows'tan izin al</h3>
      {bekliyor
        ? <p role="status">Windows'un açtığı pencerede <b>Evet</b>'e bas. Pencereyi görmüyorsan görev çubuğundaki kalkan simgesine tıkla.</p>
        : <p>Güvenlik duvarı öteki cihazların bu bilgisayara ulaşmasını engelliyor olabilir. İzin yalnızca bu uygulamaya ve yalnızca aynı ağdaki cihazlar için verilir. Windows onay isterken soran programı "Windows Komut İşlemcisi" diye gösterir.</p>}
      {istek === 'red' && <p className="uyari" role="alert">İzin verilmedi. Windows'un sorduğu pencerede Evet'e basman gerekiyor.</p>}
      <button type="button" className="ana-dugme" disabled={bekliyor} onClick={() => { setIstek('bekliyor'); yolla({ do: 'guvenlikDuvari' }) }}>{bekliyor ? 'Onay bekleniyor' : istek === 'red' ? 'Yeniden dene' : 'İzin ver'}</button>
    </li>
  )
}

export function KatPaneli({ durum, yolla, yanit, kapat }: { durum: Durum; yolla: (k: Komut) => void; yanit: (Yanit & { no: number }) | null; kapat: () => void }) {
  const [kopya, setKopya] = useState(false)
  useEffect(() => {
    if (!kopya) return
    const t = setTimeout(() => setKopya(false), 2400)
    return () => clearTimeout(t)
  }, [kopya])
  const url = durum.joinUrl
  const katilanlar = durum.peers.filter(p => p.kind !== 'Self').map(p => durum.devices.find(d => d.id === p.deviceId)).filter(d => d !== undefined)
  return (
    <Panel baslik="Cihaz kat" kapat={kapat}>
      {url ? <ol className="adimlar">
        {durum.isWindows && <IzinAdimi durum={durum} yolla={yolla} yanit={yanit} />}
        <li>
          <h3>Sayfayı öteki cihazda aç</h3>
          <div className="kat">
            <div className="kareKodCerceve"><KareKod metin={url} boy={176} /></div>
            <div>
              <h4>Telefon, tablet, TV</h4>
              <p>Aynı Wi-Fi'dayken kodu kamerayla okut ya da adresi tarayıcıya yaz. Kurulum yok.</p>
              <p className="adres"><code>{url.replace('http://', '')}</code>
                <button type="button" className="kucuk" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setKopya(true)) }}>
                  {kopya ? <><CheckIcon size={14} weight="bold" />Kopyalandı</> : <><CopySimpleIcon size={14} />Kopyala</>}
                </button></p>
              <h4>Başka bir bilgisayar</h4>
              <p>{durum.hasAgentDownload
                ? 'Aynı adresi orada aç ve sayfadaki programı indir. Tarayıcıdan da katılabilir ama program daha doğru ölçer. Program imzasız olduğu için Windows ilk açılışta uyarı gösterebilir.'
                : 'Aynı adresi orada aç; sayfa açık kaldığı sürece ölçüme katılır.'}</p>
            </div>
          </div>
        </li>
        <li className={katilanlar.length ? 'bitti' : undefined}>
          <h3>{katilanlar.length ? <>Katıldı<CheckCircleIcon size={20} weight="fill" aria-hidden /></> : 'Ölçüm bitene kadar sayfayı açık tut'}</h3>
          <p role="status">{katilanlar.length ? <><b>{katilanlar.map(adi).join(', ')}</b> ölçüme hazır. Ölçüm bitene kadar sayfa orada açık kalsın.</> : 'Henüz katılan yok. Sayfa öteki cihazda açılınca adı burada görünür.'}</p>
        </li>
      </ol> : <p>Ağ bağlantısı bulununca katılma adresi burada çıkar.</p>}
    </Panel>
  )
}

export function ModemPaneli({ durum, yolla, yanit, kapat }: { durum: Durum; yolla: (k: Komut) => void; yanit: (Yanit & { no: number }) | null; kapat: () => void }) {
  const r = durum.router
  const [ad, setAd] = useState(r.user ?? '')
  const [parola, setParola] = useState('')
  const [goster, setGoster] = useState(false)
  const [sakla, setSakla] = useState(r.remembered)
  const [metin, setMetin] = useState('')
  const [baslangic] = useState(yanit?.no ?? 0)
  const sonuc = yanit && yanit.no > baslangic && (yanit.do === 'modemOku' || yanit.do === 'yapistir') ? yanit : null
  const modem = durum.devices.find(d => d.isGateway)
  return (
    <Panel baslik="Modemden oku" kapat={kapat}>
      <p>Hangi cihazın hangi girişte ya da hangi Wi-Fi bandında olduğunu kesin olarak yalnızca modem bilir. Okunan bilgi bu bilgisayarda kalır.</p>
      {r.source && <p className="tamam">{r.source}: {r.matched} cihaz eşleşti{r.readAt && `, ${once(r.readAt)}`}. <button type="button" className="bag" onClick={() => yolla({ do: 'tabloyuSil' })}>Okunanı sil</button></p>}
      {r.readerId ? (
        <form className="giris kartForm" onSubmit={e => { e.preventDefault(); yolla({ do: 'modemOku', id: r.readerId, user: ad, password: parola, remember: sakla }); setParola(''); setGoster(false) }}>
          <h3>{r.readerName} bulundu</h3>
          {r.hint && <p className="soluk">{r.hint}</p>}
          {r.need === 'UserAndPassword' && <label>Kullanıcı adı<input name="user" value={ad} onChange={e => setAd(e.target.value)} autoComplete="off" spellCheck={false} /></label>}
          {r.need !== 'None' && (
            <label>Parola
              <span className="parolaAlan">
                <input name="password" type={goster ? 'text' : 'password'} value={parola} onChange={e => setParola(e.target.value)} autoComplete="off" />
                <button type="button" className="simge parolaGoz" onClick={() => setGoster(v => !v)} aria-label={goster ? 'Parolayı gizle' : 'Parolayı göster'}>
                  {goster ? <EyeSlashIcon size={17} /> : <EyeIcon size={17} />}
                </button>
              </span>
            </label>
          )}
          {r.need !== 'None' && (r.canRemember
            ? <label className="onay"><input name="remember" type="checkbox" checked={sakla} onChange={e => setSakla(e.target.checked)} />Her açılışta kendisi okusun. Parola Windows'un korumasıyla, yalnızca senin hesabında saklanır.</label>
            : <p className="soluk">Parola saklanmaz; uygulama kapanınca unutulur.</p>)}
          <div className="dugmeler">
            <button type="submit" className="ana-dugme" disabled={r.busy || (r.need !== 'None' && !parola)}>{r.busy ? 'Okunuyor' : 'Oku'}</button>
            {r.remembered && <button type="button" className="kucuk" onClick={() => yolla({ do: 'modemiUnut' })}>Saklanan parolayı sil</button>}
          </div>
        </form>
      ) : <p className="soluk">Bu modemin arayüzünü uygulama kendisi okuyamıyor. Aşağıdaki yol, bağlı cihazların adresini listeleyen her modemde kullanılabilir.</p>}
      <form className="giris kartForm" onSubmit={e => { e.preventDefault(); yolla({ do: 'yapistir', text: metin }) }}>
        <h3>{r.readerId ? 'Ya da listeyi yapıştır' : 'Listeyi yapıştır'}</h3>
        <p className="soluk">Modemin arayüzünü{modem && <> (<code>{modem.ip}</code>)</>} tarayıcıda aç, bağlı cihazların göründüğü sayfada tümünü seçip kopyala, buraya yapıştır. LAN ve Wi-Fi listeleri ayrı sayfalardaysa ikisini de arka arkaya yapıştır.</p>
        <textarea name="pasted" rows={5} value={metin} onChange={e => setMetin(e.target.value)} aria-label="Modemin cihaz listesi" spellCheck={false} />
        <div className="dugmeler"><button type="submit" className={r.readerId ? 'kucuk' : 'ana-dugme'} disabled={!metin.trim()}>Listeyi oku</button></div>
      </form>
      {sonuc && <p className={sonuc.ok ? 'tamam' : 'uyari'} role="status">{sonuc.message}</p>}
    </Panel>
  )
}

const ARALIKLAR: [number, string][] = [[0, 'Yalnızca açılışta'], [30, '30 dakikada bir'], [60, 'Saatte bir'], [180, '3 saatte bir'], [720, '12 saatte bir']]
const TEMALAR: { deger: Tema; ad: string; ikon: typeof DesktopIcon }[] = [
  { deger: 'system', ad: 'Sistem', ikon: DesktopIcon },
  { deger: 'light', ad: 'Açık', ikon: SunIcon },
  { deger: 'dark', ad: 'Koyu', ikon: MoonIcon },
]

export function AyarPaneli({ durum, yolla, kapat }: { durum: Durum; yolla: (k: Komut) => void; kapat: () => void }) {
  const a = durum.settings
  const [tema, setTema] = useTema()
  const yaz = (d: Partial<Ayarlar>) => yolla({ do: 'ayar', settings: { ...a, ...d } })
  return (
    <Panel baslik="Ayarlar" kapat={kapat}>
      <div className="ayarGrup">
        <span className="ayarEtiket" id="tema-etiket">Görünüm</span>
        <div className="temaSec" role="radiogroup" aria-labelledby="tema-etiket">
          {TEMALAR.map(({ deger, ad, ikon: Ikon }) => (
            <button key={deger} type="button" role="radio" aria-checked={tema === deger} onClick={() => setTema(deger)}>
              <Ikon size={16} weight={tema === deger ? 'fill' : 'regular'} aria-hidden />{ad}
            </button>
          ))}
        </div>
      </div>
      <label className="onay"><input name="auto" type="checkbox" checked={a.auto} onChange={e => yaz({ auto: e.target.checked })} />Taramadan sonra hızları kendiliğinden ölç</label>
      <p className="soluk">Ölçüm sırasında ağ kısa süre dolar; hangi iki cihazın ölçüldüğü altta görünür ve istediğin an durdurabilirsin.</p>
      <label>Uygulama açıkken yeniden ölç<select name="repeatMinutes" value={a.repeatMinutes} disabled={!a.auto} onChange={e => yaz({ repeatMinutes: +e.target.value })}>{ARALIKLAR.map(([d, m]) => <option key={d} value={d}>{m}</option>)}</select></label>
      {durum.networks.length > 1 && <label>Haritası çıkarılan ağ<select name="networkId" value={durum.networkId ?? ''} onChange={e => yaz({ networkId: e.target.value })}>{durum.networks.map(n => <option key={n.id} value={n.id}>{n.name} ({n.cidr})</option>)}</select></label>}
      <p className="soluk surumNot">Tarama yalnızca kendi ağında yapılır, sonuçlar bu bilgisayarda durur. Sürüm {durum.version}</p>
    </Panel>
  )
}
