import { useState } from 'react'
import { adi, hizYaz, hizi, olculebilir, turu } from './bilgi.ts'
import { TurIkon } from './ikon.tsx'
import type { Canli, Durum } from './tip.ts'

/** Hızın tek renkli beş kademesi; eşikler günlük işlere göre seçildi (4K yayın ~25, gigabit hat ~900). */
export const kademe = (v: number) => v < 10 ? 1 : v < 50 ? 2 : v < 150 ? 3 : v < 500 ? 4 : 5
export const KADEMELER = ['10 altı', '10–50', '50–150', '150–500', '500 üstü']

/** Hücreye basınca ölçülecek çift. Modem kendisi ölçemez; o sütunda bu bilgisayarla ölçülür. */
function cift(d: Durum, id: string, sutun: string): [string, string] | null {
  if (olculebilir(d, id, sutun)) return [id, sutun]
  const ben = d.devices.find(c => c.isSelf)?.id
  return ben && d.devices.some(c => c.id === sutun && c.isGateway) && olculebilir(d, ben, id) ? [ben, id] : null
}

/** Logaritmik hız çubuğu genişliği (0–100%). */
const cubukOran = (v: number) => Math.min(100, Math.max(8, Math.round(Math.log10(Math.max(1, v) + 1) / Math.log10(1001) * 100)))

export function Tablo({ durum, canli, olc, katil, sec }: { durum: Durum; canli?: Canli | null; olc: (a: string, b: string) => void; katil: () => void; sec?: (id: string) => void }) {
  const [odak, setOdak] = useState<{ r: string; c: string } | null>(null)
  const cihazlar = durum.devices.filter(c => c.online)
  const uclar = cihazlar.filter(c => c.isGateway || durum.peers.some(p => p.deviceId === c.id)).sort((a, b) => +b.isGateway - +a.isGateway || +b.isSelf - +a.isSelf)
  const satirlar = cihazlar.filter(c => !c.isGateway)

  // Yalnızca gerçekten ölçülmüş sayılardan özet.
  const tumHizlar = durum.speeds.map(s => Math.max(s.down ?? 0, s.up ?? 0)).filter(v => v > 0)
  const enYuksek = tumHizlar.length ? Math.max(...tumHizlar) : null
  const olculenAdet = tumHizlar.length

  return (
    <div className="tabloSayfa">
      {olculenAdet > 0 && (
        <div className="tabloOzet">
          <div className="ozetKart"><small>Ölçülen hat</small><b>{olculenAdet} / {satirlar.length}</b></div>
          {enYuksek !== null && <div className="ozetKart"><small>En yüksek kanıtlanan hız</small><b>{hizYaz(enYuksek)} Mbps</b></div>}
          <div className="ozetKart"><small>Ölçüme katılan</small><b>{durum.peers.length} cihaz</b></div>
        </div>
      )}
      <div className="tabloKap" tabIndex={0} role="region" aria-labelledby="tablo-aciklama" onMouseLeave={() => setOdak(null)}>
        <table className="hizTablosu">
          <caption id="tablo-aciklama">Her hücrede önce soldaki cihaza inen, sonra ondan çıkan hız var; birim Mbps. İkisi aynıysa bir kez yazılır. Bir hücreye basınca o hız yeniden ölçülür.</caption>
          <thead>
            <tr>
              <th scope="col">Cihaz</th>
              {uclar.map(u => <th scope="col" key={u.id} className={odak?.c === u.id ? 'vurgulu' : undefined}>{u.isGateway ? 'Modem' : adi(u)}</th>)}
            </tr>
          </thead>
          <tbody>
            {satirlar.map(c => (
              <tr key={c.id} className={odak?.r === c.id ? 'vurguluSatir' : undefined}>
                <th scope="row" className={odak?.r === c.id ? 'vurgulu' : undefined}>
                  {sec
                    ? <button type="button" className="cihazAdi satirDugme" onClick={() => sec(c.id)}><TurIkon tur={turu(c)} ad={adi(c)} size={19} />{adi(c)}</button>
                    : <span className="cihazAdi"><TurIkon tur={turu(c)} ad={adi(c)} size={19} />{adi(c)}</span>}
                </th>
                {uclar.map(u => {
                  if (u.id === c.id) return <td key={u.id} className="ayni" aria-label="Aynı cihaz" />
                  const h = hizi(durum, c.id, u.id)
                  const olur = cift(durum, c.id, u.id)
                  const eslesen = durum.test && (
                    [durum.test.fromId, durum.test.toId].every(x => x === c.id || x === u.id) ||
                    (u.isGateway && olur !== null && [durum.test.fromId, durum.test.toId].every(x => x === olur[0] || x === olur[1]))
                  )
                  const degerler = [h?.inen, h?.cikan].filter(x => x !== undefined)
                  if (!degerler.length) return (
                    <td key={u.id} onMouseEnter={() => setOdak({ r: c.id, c: u.id })}>
                      <button type="button" className={`hucre bos${eslesen ? ' olcuyor' : ''}`} disabled={!olur || !!eslesen} title={h?.olcum?.error} onClick={() => olur && olc(...olur)}>
                        {eslesen ? (canli ? `${hizYaz(canli.mbps)} Mbps` : 'Ölçülüyor') : h?.olcum?.error ? 'Ölçülemedi' : olur ? 'Ölç' : '–'}
                      </button>
                    </td>
                  )
                  const kesin = h!.inenKesin && h!.cikanKesin
                  const [inen, cikan] = [h!.inen, h!.cikan].map(x => x === undefined ? '–' : hizYaz(x))
                  const taban = Math.min(...degerler)
                  return (
                    <td key={u.id} onMouseEnter={() => setOdak({ r: c.id, c: u.id })}>
                      <button type="button" className={`hucre k${kademe(taban)}${eslesen ? ' olcuyor' : ''}`} disabled={!olur || !!eslesen} onClick={() => olur && olc(...olur)} style={{ '--doluluk': `${cubukOran(taban)}%` } as React.CSSProperties}>
                        <span className="hucreMetin">{eslesen ? (canli ? `${hizYaz(canli.mbps)} Mbps` : 'Ölçülüyor') : <>{!kesin && <small>en az </small>}{inen}{inen !== cikan && <><i>/</i>{cikan}</>}</>}</span>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tabloAlt">
        <ul className="kademeler" aria-label="Renk kademeleri, Mbps">{KADEMELER.map((k, i) => <li key={k}><i className={`k${i + 1}`} />{k}</li>)}</ul>
        <p>Sütunlar ölçüme katılan cihazlardır. <button type="button" className="bag" onClick={katil}>Yeni bir cihaz katınca</button> onun için de bir sütun açılır.</p>
      </div>
    </div>
  )
}
