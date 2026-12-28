import { adi, hizYaz, hizi, olculebilir, turu } from './bilgi.ts'
import { TurIkon } from './ikon.tsx'
import type { Durum } from './tip.ts'

/** Hızın tek renkli beş kademesi; eşikler günlük işlere göre seçildi (4K yayın ~25, gigabit hat ~900). */
export const kademe = (v: number) => v < 10 ? 1 : v < 50 ? 2 : v < 150 ? 3 : v < 500 ? 4 : 5
export const KADEMELER = ['10 altı', '10–50', '50–150', '150–500', '500 üstü']

/** Hücreye basınca ölçülecek çift. Modem kendisi ölçemez; o sütunda bu bilgisayarla ölçülür. */
function cift(d: Durum, id: string, sutun: string): [string, string] | null {
  if (olculebilir(d, id, sutun)) return [id, sutun]
  const ben = d.devices.find(c => c.isSelf)?.id
  return ben && d.devices.some(c => c.id === sutun && c.isGateway) && olculebilir(d, ben, id) ? [ben, id] : null
}

export function Tablo({ durum, olc, katil }: { durum: Durum; olc: (a: string, b: string) => void; katil: () => void }) {
  const cihazlar = durum.devices.filter(c => c.online)
  const uclar = cihazlar.filter(c => c.isGateway || durum.peers.some(p => p.deviceId === c.id)).sort((a, b) => +b.isGateway - +a.isGateway || +b.isSelf - +a.isSelf)
  const satirlar = cihazlar.filter(c => !c.isGateway)
  return (
    <div className="tabloKap">
      <table className="hizTablosu">
        <caption>Her hücrede önce soldaki cihaza inen, sonra ondan çıkan hız var; birim Mbps. İkisi aynıysa bir kez yazılır. Bir hücreye basınca o hız yeniden ölçülür.</caption>
        <thead><tr><th scope="col">Cihaz</th>{uclar.map(u => <th scope="col" key={u.id}>{u.isGateway ? 'Modem' : adi(u)}</th>)}</tr></thead>
        <tbody>
          {satirlar.map(c => (
            <tr key={c.id}>
              <th scope="row"><span className="cihazAdi"><TurIkon tur={turu(c)} ad={adi(c)} size={19} />{adi(c)}</span></th>
              {uclar.map(u => {
                if (u.id === c.id) return <td key={u.id} className="ayni" aria-label="Aynı cihaz" />
                const h = hizi(durum, c.id, u.id)
                const su = durum.test && [durum.test.fromId, durum.test.toId].every(x => x === c.id || x === u.id)
                const olur = cift(durum, c.id, u.id)
                const degerler = [h?.inen, h?.cikan].filter(x => x !== undefined)
                if (!degerler.length) return <td key={u.id}><button type="button" className="hucre bos" disabled={!olur} title={h?.olcum?.error} onClick={() => olur && olc(...olur)}>{su ? 'Ölçülüyor' : h?.olcum?.error ? 'Ölçülemedi' : olur ? 'Ölç' : '–'}</button></td>
                const kesin = h!.inenKesin && h!.cikanKesin
                const [inen, cikan] = [h!.inen, h!.cikan].map(x => x === undefined ? '–' : hizYaz(x))
                return (
                  <td key={u.id}>
                    <button type="button" className={`hucre k${kademe(Math.min(...degerler))}`} disabled={!olur} onClick={() => olur && olc(...olur)}>
                      {su ? 'Ölçülüyor' : <>{!kesin && <small>en az </small>}{inen}{inen !== cikan && <><i>/</i>{cikan}</>}</>}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="tabloAlt">
        <ul className="kademeler" aria-label="Renk kademeleri, Mbps">{KADEMELER.map((k, i) => <li key={k}><i className={`k${i + 1}`} />{k}</li>)}</ul>
        <p>Sütunlar ölçüme katılan cihazlardır. <button type="button" className="bag" onClick={katil}>Yeni bir cihaz katınca</button> onun için de bir sütun açılır.</p>
      </div>
    </div>
  )
}
