import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowsDownUpIcon } from '@phosphor-icons/react/dist/csr/ArrowsDownUp'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { MapPinIcon } from '@phosphor-icons/react/dist/csr/MapPin'
import { MinusIcon } from '@phosphor-icons/react/dist/csr/Minus'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { adi, hizYaz, hizi, modeli, neden, oranYaz, ortamAdi, turu, type Hiz } from './bilgi.ts'
import { yerlestir, yol, type Dugum, type Kablo } from './duzen.ts'
import { ModemIkon, TurIkon } from './ikon.tsx'
import type { Canli, Durum } from './tip.ts'

export interface HaritaGiris {
  durum: Durum
  canli: Canli | null
  bakis: string | null
  secili: string | null
  sec: (id: string | null) => void
  katil: () => void
  /** Bağlantısı şu an sorulan cihaz; haritada işaretlenir. */
  sorulan?: string
  boyut?: { en: number; boy: number }
}

export function Harita({ durum, canli, bakis, secili, sec, katil, sorulan, boyut }: HaritaGiris) {
  const kap = useRef<HTMLDivElement>(null)
  const pencere = useBoyut(kap, boyut)
  const [elle, setElle] = useState<number | null>(null)
  const { duzen, olcek } = useMemo(() => olcekle(durum, pencere, elle), [durum, pencere, elle])
  const surukle = useSurukle(kap)
  // Harita pencereye sığmıyorsa modem ortaya gelir; sonrasında kaydırma kullanıcınındır.
  const ortala = `${pencere.en} ${pencere.boy} ${olcek} ${duzen.dugumler.length > 0}`
  useLayoutEffect(() => {
    const el = kap.current
    if (el) { el.scrollLeft = (duzen.modem.x + duzen.modem.en / 2) * olcek - pencere.en / 2; el.scrollTop = duzen.ufuk * olcek - pencere.boy / 2 }
  }, [ortala])
  const [uzerinde, setUzerinde] = useState<string | null>(null)
  const test = durum.test
  const akis = useMemo(() => {
    if (!test) return null
    return test.forward ? yol(durum, test.fromId, test.toId) : yol(durum, test.toId, test.fromId)
  }, [durum, test])
  const modem = duzen.modem.cihaz
  const merkez = bakis ?? modem?.id
  const iz = uzerinde ?? secili
  const vurgu = akis ?? (iz && merkez && iz !== merkez ? yol(durum, iz, merkez) : null)
  const soluk = (id: string) => vurgu !== null && vurgu.size > 0 && !vurgu.has(id)
  const uclar = test ? [test.fromId, test.toId] : iz && merkez ? [iz, merkez] : []
  // Ayrıntı açılınca harita kayar ve farenin altına başka cihaz gelebilir; vurgu tıklanan cihazda kalır.
  const tikla = (id: string) => { setUzerinde(null); sec(id === secili ? null : id) }
  const alttakiler = new Set(duzen.kablolar.filter(k => k.yon > 0 && k.ust === (modem?.id ?? '')).map(k => k.sinif))
  // Kablo sayısı çok olan haritada önce sönük, sonra vurgulu hatlar çizilir; vurgulanan hep üstte kalır.
  const sirali = vurgu ? [...duzen.kablolar].sort((a, b) => +vurgu.has(a.id) - +vurgu.has(b.id)) : duzen.kablolar

  return (
    <div className="cerceve">
      <div className="kap" ref={kap} {...surukle}>
        <div className="olcekli" style={{ width: Math.floor(duzen.en * olcek), height: Math.floor(duzen.boy * olcek) }}>
          <div className="harita" style={{ width: duzen.en, height: duzen.boy, transform: olcek === 1 ? undefined : `scale(${olcek})` }}>
            <div className="yer" style={{ top: duzen.ufuk }} />
            <p className="yon hava" style={{ top: duzen.ufuk - 34 }} aria-hidden="true">Wi-Fi</p>
            <p className="yon" style={{ top: duzen.ufuk + 10, maxWidth: duzen.modem.x - 36 }} aria-hidden="true">{!alttakiler.has('belirsiz') ? 'Kablo' : alttakiler.has('kablo') ? 'Kablo ve bilinmeyen' : 'Bağlantı türü bilinmiyor'}</p>

            <svg className="hatlar" width={duzen.en} height={duzen.boy} aria-hidden="true">
              {sirali.map(k => <Hatci key={k.id} k={k} soluk={soluk(k.id)} akis={akis?.get(k.id)} />)}
            </svg>

            <button type="button" className={`modem${modem && secili === modem.id ? ' secili' : ''}`} disabled={!modem}
              style={{ left: duzen.modem.x, top: duzen.modem.y, width: duzen.modem.en, height: duzen.modem.boy }} onClick={() => modem && tikla(modem.id)}>
              {duzen.soketler.map(s => <span key={`${s.yon}${s.sinif}${s.ad}`} className={`soket ${s.yon < 0 ? 'ustte' : 'altta'}`} style={{ left: s.x }}><i className={`renk ${s.sinif}`} style={{ width: s.en }} />{s.ad}</span>)}
              <span className="kimlik">
                <ModemIkon size={30} />
                <span className="ad">
                  <b>{modem ? adi(modem) : 'Modem bulunamadı'}</b>
                  <small>{modem ? [modem.ip, modeli(modem)].filter(Boolean).join(' · ') : 'Ağ geçidi yanıt vermiyor'}</small>
                </span>
              </span>
            </button>

            <ul className="dugumler">
              {duzen.dugumler.map(o => (
                <li key={o.id} className={`dugum${o.kutu ? ' kutu' : ''}${o.yon < 0 ? ' havada' : ''}${o.id === secili ? ' secili' : ''}${o.id === sorulan ? ' sorulan' : ''}${test && uclar.includes(o.id) ? ' canli' : ''}${vurgu && soluk(o.id) && !uclar.includes(o.id) && o.id !== secili ? ' soluk' : ''}`}
                  style={{ left: o.x - o.en / 2, top: o.y, width: o.en, height: o.boy }}
                  onPointerEnter={() => o.cihaz && setUzerinde(o.id)} onPointerLeave={() => setUzerinde(null)}>
                  <Cihazi o={o} durum={durum} bakis={bakis} canli={canli} sec={() => tikla(o.id)} katil={katil} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="yakinlik" role="group" aria-label="Yakınlaştırma">
        {elle !== null && <button type="button" className="kucuk" onClick={() => setElle(null)}>Sığdır</button>}
        <button type="button" className="simge" aria-label="Uzaklaştır" title="Uzaklaştır" disabled={olcek <= OLCEKLER[0]!} onClick={() => setElle(OLCEKLER.findLast(o => o < olcek - 0.01) ?? null)}><MinusIcon size={16} weight="bold" /></button>
        <button type="button" className="simge" aria-label="Yakınlaştır" title="Yakınlaştır" disabled={olcek >= OLCEKLER.at(-1)!} onClick={() => setElle(OLCEKLER.find(o => o > olcek + 0.01) ?? null)}><PlusIcon size={16} weight="bold" /></button>
      </div>
    </div>
  )
}

const OLCEKLER = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5]

/**
 * Kendiliğinden: sığan en büyük ölçek, 0,7'nin altına inmeden; yazılar okunur kalsın. Küçülünce yerleşime daha geniş bir pencere düşer.
 * Az cihazlı ev büyütülür, yoksa geniş pencerenin ortasında küçücük kalırdı; kalabalık evde büyütmek cihazları sıkıştırır.
 */
function olcekle(durum: Durum, p: { en: number; boy: number }, elle: number | null) {
  const dene = (olcek: number) => ({ olcek, duzen: yerlestir(durum, { en: p.en / olcek, boy: p.boy / olcek }) })
  if (elle !== null) return dene(elle)
  const az = durum.devices.filter(c => c.online && !c.isGateway).length + durum.extras.length <= 6
  const adaylar = [...(az ? [1.3, 1.15] : []), 1, 0.9, 0.8, 0.7].map(o => dene(o))
  return adaylar.find(({ olcek: o, duzen: d }) => d.en * o <= p.en + 1 && d.boy * o <= p.boy + 1) ?? adaylar.at(-1)!
}

/** Boş yerden tutup sürüklemek haritayı kaydırır; dokunmatikte tarayıcının kendi kaydırması çalışır. */
function useSurukle(kap: React.RefObject<HTMLDivElement | null>) {
  const bas = useRef<{ x: number; y: number; sol: number; ust: number } | null>(null)
  return {
    onPointerDown(e: React.PointerEvent) {
      const el = kap.current
      if (!el || e.pointerType !== 'mouse' || e.button !== 0 || (e.target as Element).closest('button')) return
      if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return
      if (e.nativeEvent.offsetX > el.clientWidth && e.target === el) return
      bas.current = { x: e.clientX, y: e.clientY, sol: el.scrollLeft, ust: el.scrollTop }
      el.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: React.PointerEvent) {
      const b = bas.current, el = kap.current
      if (b && el) { el.scrollLeft = b.sol - (e.clientX - b.x); el.scrollTop = b.ust - (e.clientY - b.y) }
    },
    onPointerUp() { bas.current = null },
    onPointerCancel() { bas.current = null },
  }
}

/** Haritanın sığacağı alan. Kaydırma çubuğu ölçüyü değiştirip yerleşimi titretmesin diye dış ölçü okunur. */
function useBoyut(kap: React.RefObject<HTMLDivElement | null>, verilen?: { en: number; boy: number }) {
  const [b, setB] = useState(verilen ?? { en: globalThis.innerWidth || 1360, boy: (globalThis.innerHeight || 820) - 180 })
  useLayoutEffect(() => {
    const el = kap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const g = new ResizeObserver(() => {
      const [en, boy] = [el.offsetWidth, el.offsetHeight]
      if (en && boy) setB(o => o.en === en && o.boy === boy ? o : { en, boy })
    })
    g.observe(el)
    return () => g.disconnect()
  }, [])
  return b
}

function Hatci({ k, soluk, akis }: { k: Kablo; soluk: boolean; akis: boolean | undefined }) {
  const w = k.kalinlik
  return (
    <g className={`hat ${k.sinif}${soluk ? ' soluk' : ''}`}>
      <path d={k.d} strokeWidth={w} strokeDasharray={k.tahmin ? `${Math.max(7, w * 1.4)} ${Math.max(4, w * 0.8)}` : undefined} />
      {akis !== undefined && <path className={`akis ${akis ? 'modeme' : 'cihaza'}`} d={k.d} strokeWidth={Math.max(2, w * 0.4)} />}
      {k.kutuya ? null : k.kablolu
        ? <rect className="uc" x={k.ucX - (w / 2 + 3)} y={k.yon > 0 ? k.ucY - 6 : k.ucY - 4} width={w + 6} height={10} rx={2} />
        : <circle className="uc" cx={k.ucX} cy={k.ucY} r={w / 2 + 2.5} />}
    </g>
  )
}

function Cihazi({ o, durum, bakis, canli, sec, katil }: { o: Dugum; durum: Durum; bakis: string | null; canli: Canli | null; sec: () => void; katil: () => void }) {
  if (!o.cihaz) return (
    <div className="ana" title={o.ek?.reason}>
      <TurIkon tur="AccessPoint" size={30} kalin />
      <span className="ad"><b>{o.ek?.name}</b><small>Ağda kendini göstermiyor</small></span>
    </div>
  )
  const c = o.cihaz
  const h = bakis === c.id ? null : hizi(durum, c.id, bakis)
  const n = neden(durum, c)
  const oran = o.hat?.linkRateDown
  const nerede = ortamAdi(o.hat?.medium ?? 'Unknown', o.hat?.band)
  const ipucu = [adi(c), [c.ip, modeli(c)].filter(Boolean).join(' · '), nerede, oran ? `Bildirilen bağlantı hızı ${oranYaz(oran)}` : null].filter(Boolean).join('\n')
  const sayi = bakis === c.id ? <span className="durumu">Buradan bakılıyor</span>
    : h?.olcum?.error ? <span className="durumu" title={h.olcum.error}>Ölçülemedi</span>
    : h && (h.inen !== undefined || h.cikan !== undefined) ? <Hizi h={h} canli={canliHiz(canli, c.id, bakis ?? durum.devices.find(x => x.isSelf)?.id)} />
    : n.katilir ? null
    : <span className="durumu">{n.metin}</span>
  return (
    <>
      <button type="button" className="ana" onClick={sec} title={ipucu} aria-label={`${adi(c)}${c.isSelf ? ', bu bilgisayar' : ''}, ${nerede}, ayrıntılar`}>
        <TurIkon tur={turu(c)} ad={adi(c)} size={o.kutu ? 30 : 44} kalin />
        <span className="ad"><b>{c.isSelf && <MapPinIcon className="igne" size={15} weight="fill" aria-hidden />}{adi(c)}</b>{sayi}</span>
      </button>
      {sayi === null && <button type="button" className="durumu bag" onClick={katil}>{n.metin}</button>}
    </>
  )
}

/** Şu an ölçülen akışın bu cihazdaki yönü: 'inen' cihaza doğru. */
function canliHiz(canli: Canli | null, id: string, karsi: string | undefined): { yon: 'inen' | 'cikan'; mbps: number } | null {
  // Sayı yalnızca cihazda gösterilen hızı ölçen akışta canlanır; aynı anda öteki uçtaki cihaz oynamaz.
  if (!canli || !((canli.fromId === id && canli.toId === karsi) || (canli.toId === id && canli.fromId === karsi))) return null
  return { yon: (canli.toId === id) === canli.forward ? 'inen' : 'cikan', mbps: canli.mbps }
}

/** İnen ve çıkan hız. İkisi aynı ölçümden çıkan tek sayıysa bir kez yazılır; alt sınırlar "en az" ile başlar. */
export function Hizi({ h, canli }: { h: Hiz; canli?: { yon: 'inen' | 'cikan'; mbps: number } | null }) {
  const inen = canli?.yon === 'inen' ? canli.mbps : h.inen
  const cikan = canli?.yon === 'cikan' ? canli.mbps : h.cikan
  const kesin = (h.inenKesin || h.inen === undefined || canli?.yon === 'inen') && (h.cikanKesin || h.cikan === undefined || canli?.yon === 'cikan')
  const tek = !canli && inen !== undefined && cikan !== undefined && hizYaz(inen) === hizYaz(cikan)
  return (
    <span className="hizi" title={kesin ? undefined : 'Alt sınır: hat en az bu kadar hızlı, daha hızlı da olabilir'}>
      {!kesin && <small>en az</small>}
      {tek
        ? <span aria-label={`inen ve çıkan ${hizYaz(inen!)}`}><ArrowsDownUpIcon size={13} weight="bold" aria-hidden />{hizYaz(inen!)}</span>
        : <>
            <span className={canli?.yon === 'inen' ? 'oynar' : undefined} aria-label={inen === undefined ? 'inen ölçülmedi' : `inen ${hizYaz(inen)}`}><ArrowDownIcon size={13} weight="bold" aria-hidden />{inen === undefined ? '–' : hizYaz(inen)}</span>
            <span className={canli?.yon === 'cikan' ? 'oynar' : undefined} aria-label={cikan === undefined ? 'çıkan ölçülmedi' : `çıkan ${hizYaz(cikan)}`}><ArrowUpIcon size={13} weight="bold" aria-hidden />{cikan === undefined ? '–' : hizYaz(cikan)}</span>
          </>}
    </span>
  )
}
