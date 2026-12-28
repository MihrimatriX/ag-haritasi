import { useMemo, useState } from 'react'
import { adi, hizYaz, hizi, modeli, neden, oranYaz, turu, type Hiz } from './bilgi.ts'
import { OLCU, yerlestir, yol, type Kablo, type Satir } from './duzen.ts'
import { ModemIkon, TurIkon } from './ikon.tsx'
import type { Canli, Durum } from './tip.ts'

export interface HaritaGiris {
  durum: Durum
  canli: Canli | null
  bakis: string | null
  secili: string | null
  sec: (id: string | null) => void
  katil: () => void
}

export function Harita({ durum, canli, bakis, secili, sec, katil }: HaritaGiris) {
  const duzen = useMemo(() => yerlestir(durum), [durum])
  const [uzerinde, setUzerinde] = useState<string | null>(null)
  const test = durum.test
  const akis = useMemo(() => {
    if (!test) return null
    return test.forward ? yol(durum, test.fromId, test.toId) : yol(durum, test.toId, test.fromId)
  }, [durum, test])
  const merkez = bakis ?? duzen.modem?.id
  const iz = uzerinde ?? secili
  const vurgu = !akis && iz && merkez && iz !== merkez ? yol(durum, iz, merkez) : null

  return (
    <div className="harita" style={{ height: duzen.yukseklik }}>
      <svg className="demet" width={duzen.listeX + 80} height={duzen.yukseklik} aria-hidden="true">
        {duzen.kablolar.map(k => <KabloCiz key={k.id} k={k} soluk={vurgu !== null && vurgu.size > 0 && !vurgu.has(k.id)} akis={akis?.get(k.id)} />)}
      </svg>

      <button type="button" className={`modem${secili === duzen.modem?.id ? ' secili' : ''}`} disabled={!duzen.modem} onClick={() => duzen.modem && sec(duzen.modem.id)}>
        <ModemIkon size={30} />
        <span className="ad">
          <b>{duzen.modem ? adi(duzen.modem) : 'Modem bulunamadı'}</b>
          <small>{duzen.modem ? [duzen.modem.ip, modeli(duzen.modem)].filter(Boolean).join(' · ') : 'Ağ geçidi yanıt vermiyor'}</small>
        </span>
      </button>

      <div className="basliklar" style={{ left: duzen.listeX }} aria-hidden="true">
        <span className="sayi">İnen</span><span className="sayi">Çıkan</span><span className="sayi oran">Bildirilen</span>
      </div>

      <ul className="satirlar">
        {duzen.ogeler.map(o => o.tip === 'grup'
          ? <li key={`g-${o.sinif}`} className="grup" style={{ top: o.y, left: o.x, height: o.h }}><i className={`renk ${o.sinif}`} /><span>{o.ad}</span><small>{o.adet}</small></li>
          : (
            <li key={o.id} className={`satir${o.id === secili ? ' secili' : ''}${akis?.has(o.id) ? ' canli' : ''}`} style={{ top: o.y, left: o.x, height: o.h }}>
              <SatirIci o={o} durum={durum} bakis={bakis} canli={canli} sec={() => sec(o.id === secili ? null : o.id)} katil={katil} uzerinde={setUzerinde} />
            </li>
          ))}
      </ul>
    </div>
  )
}

function KabloCiz({ k, soluk, akis }: { k: Kablo; soluk: boolean; akis: boolean | undefined }) {
  const w = k.kalinlik
  return (
    <g className={`hat ${k.sinif}${soluk ? ' soluk' : ''}`}>
      <path d={k.d} strokeWidth={w} strokeDasharray={k.tahmin ? `${Math.max(7, w * 1.4)} ${Math.max(4, w * 0.8)}` : undefined} />
      {akis !== undefined && <path className={`akis ${akis ? 'yukari' : 'asagi'}`} d={k.d} strokeWidth={Math.max(2, w * 0.4)} />}
      <rect className="uc" x={k.ucX - 4} y={k.ucY - (w / 2 + 3)} width={12} height={w + 6} rx={2.5} />
    </g>
  )
}

function SatirIci({ o, durum, bakis, canli, sec, katil, uzerinde }: { o: Satir; durum: Durum; bakis: string | null; canli: Canli | null; sec: () => void; katil: () => void; uzerinde: (id: string | null) => void }) {
  if (!o.cihaz) return (
    <div className="ic" title={o.ek?.reason}>
      <span className="kutu"><TurIkon tur="AccessPoint" /></span>
      <span className="ad"><b>{o.ek?.name}</b><small>{o.ek?.reason}</small></span>
    </div>
  )
  const c = o.cihaz
  const merkez = bakis === c.id
  const h = merkez ? null : hizi(durum, c.id, bakis)
  const n = neden(durum, c)
  const oran = o.hat?.linkRateDown
  const alt = [c.isSelf ? 'Bu bilgisayar' : null, c.ip, modeli(c)].filter(Boolean).join(' · ')
  return (
    <div className="ic" onPointerEnter={() => uzerinde(c.id)} onPointerLeave={() => uzerinde(null)}>
      <button type="button" className="ana" onClick={sec} aria-label={`${adi(c)}, ayrıntılar`}>
        <span className="kutu"><TurIkon tur={turu(c)} ad={adi(c)} /></span>
        <span className="ad"><b>{adi(c)}</b><small>{alt}</small></span>
      </button>
      {merkez ? <span className="durumu">Hızlar buradan bakılıyor</span>
        : h?.olcum?.error ? <span className="durumu" title={h.olcum.error}>Ölçülemedi</span>
        : h && (h.inen !== undefined || h.cikan !== undefined) ? <Sayilar h={h} canli={canliHiz(canli, c.id, bakis ?? durum.devices.find(x => x.isSelf)?.id)} />
        : n.katilir ? <button type="button" className="durumu bag" onClick={katil}>{n.metin}</button>
        : <span className="durumu">{n.metin}</span>}
      <span className="sayi oran" title={oran ? 'Modemin ya da cihazın bildirdiği bağlantı hızı. Ölçüm değildir; gerçek aktarım bunun altında kalır.' : undefined}>{oran ? oranYaz(oran) : ''}</span>
    </div>
  )
}

/** Şu an ölçülen akışın bu satırdaki yönü: 'inen' cihaza doğru. */
function canliHiz(canli: Canli | null, id: string, karsi: string | undefined): { yon: 'inen' | 'cikan'; mbps: number } | null {
  // Sayı yalnızca satırda gösterilen hızı ölçen akışta canlanır; aynı anda öteki uçtaki satır oynamaz.
  if (!canli || !((canli.fromId === id && canli.toId === karsi) || (canli.toId === id && canli.fromId === karsi))) return null
  return { yon: (canli.toId === id) === canli.forward ? 'inen' : 'cikan', mbps: canli.mbps }
}

export function Sayilar({ h, canli }: { h: Hiz; canli?: { yon: 'inen' | 'cikan'; mbps: number } | null }) {
  return (
    <>
      <Sayi v={canli?.yon === 'inen' ? canli.mbps : h.inen} kesin={h.inenKesin || canli?.yon === 'inen'} yon="inen" />
      <Sayi v={canli?.yon === 'cikan' ? canli.mbps : h.cikan} kesin={h.cikanKesin || canli?.yon === 'cikan'} yon="çıkan" />
    </>
  )
}
function Sayi({ v, kesin, yon }: { v?: number; kesin: boolean; yon: string }) {
  if (v === undefined) return <span className="sayi bos" aria-label={`${yon} ölçülmedi`}>–</span>
  return <span className="sayi" title={kesin ? undefined : 'Alt sınır: hat en az bu kadar hızlı, daha hızlı da olabilir'}>{!kesin && <small>en az </small>}{hizYaz(v)}</span>
}

export const satirYuksekligi = OLCU.satir
