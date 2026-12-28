import { KUTULAR, ortamAdi, ortamSinifi, tahmin, turu } from './bilgi.ts'
import type { Cihaz, Durum, Ek, Hat } from './tip.ts'

/** Haritanın yerleşimi: ekrandan bağımsız, sabit satır yükseklikleriyle hesaplanır; kablolar satırlara bu yüzden tam oturur. */
export const OLCU = { modem: 96, grup: 40, satir: 58, bosluk: 4, sol: 26, kivrim: 18, uc: 14 }

export interface Satir { tip: 'cihaz'; id: string; cihaz?: Cihaz; ek?: Ek; hat?: Hat; x: number; y: number; h: number }
export interface Baslik { tip: 'grup'; ad: string; sinif: string; adet: number; x: number; y: number; h: number }
export interface Kablo { id: string; ust: string; d: string; kalinlik: number; sinif: string; tahmin: boolean; olculdu: boolean; ucX: number; ucY: number }
export interface Duzen { ogeler: (Satir | Baslik)[]; kablolar: Kablo[]; yukseklik: number; listeX: number; modem?: Cihaz }

/** Ölçülen hızın kalınlığı. Logaritmik: 10 Mbps ile 1 Gbps aynı resimde okunabilsin. */
export function kalinlik(mbps: number | undefined): number {
  if (!mbps) return 2
  return Math.round(Math.min(14, Math.max(3, 2 + 3.4 * Math.log10(mbps / 4))) * 2) / 2
}

const SIRA = ['kablo', 'g6', 'g5', 'g2', 'wifi', 'belirsiz']

export function yerlestir(d: Durum): Duzen {
  const cihazlar = d.devices.filter(c => c.online)
  const modem = cihazlar.find(c => c.isGateway)
  const hat = new Map(d.links.map(l => [l.deviceId, l]))
  const hiz = new Map(d.speeds.map(s => [s.deviceId, Math.max(s.down ?? 0, s.up ?? 0)]))
  const dugum = new Map<string, { cihaz?: Cihaz; ek?: Ek }>([...d.extras.map(e => [e.id, { ek: e }] as const), ...cihazlar.map(c => [c.id, { cihaz: c }] as const)])
  const kok = modem?.id ?? ''
  const cocuk = new Map<string, string[]>()
  for (const id of dugum.keys()) {
    if (id === kok) continue
    const p = hat.get(id)?.parentId
    const ust = p && dugum.has(p) && p !== id ? p : kok
    cocuk.set(ust, [...(cocuk.get(ust) ?? []), id])
  }

  const ip = (id: string) => dugum.get(id)?.cihaz?.ip.split('.').reduce((a, b) => a * 256 + +b, 0) ?? 0
  const kutu = (id: string) => { const c = dugum.get(id)?.cihaz; return !c || KUTULAR.includes(turu(c)) || cocuk.has(id) }
  // Grup içinde: önce bu bilgisayar, sonra sade cihazlar, en sonda arkasında başka cihaz olan kutular.
  const sirala = (ids: string[]) => [...ids].sort((a, b) => +kutu(a) - +kutu(b) || +(dugum.get(b)?.cihaz?.isSelf ?? false) - +(dugum.get(a)?.cihaz?.isSelf ?? false) || ip(a) - ip(b))
  const demetEni = (ids: string[]) => ids.reduce((t, id) => t + kalinlik(hiz.get(id)) + OLCU.bosluk, 0)

  const ogeler: (Satir | Baslik)[] = []
  const kablolar: Kablo[] = []
  let y = OLCU.modem

  /** ustX, ustY: demetin çıktığı kutunun sol kenarı ve altı. Üstteki satırın kablosu en sağdadır; böylece hiçbir kablo ötekini kesmez. */
  function ciz(ust: string, ids: string[], ustX: number, ustY: number, x: number) {
    let serit = ustX + demetEni(ids)
    const kucukIzle = (id: string) => {
      const n = dugum.get(id)!
      const l = hat.get(id)
      const k = kalinlik(hiz.get(id))
      serit -= k + OLCU.bosluk
      const cx = serit + k / 2 + OLCU.bosluk / 2
      const orta = y + OLCU.satir / 2
      const r = OLCU.kivrim
      kablolar.push({
        id, ust, kalinlik: k, sinif: ortamSinifi(l?.medium ?? 'Unknown', l?.band), tahmin: tahmin(l), olculdu: hiz.has(id), ucX: x, ucY: orta,
        d: `M${cx} ${ustY}V${orta - r}Q${cx} ${orta} ${cx + r} ${orta}H${x}`,
      })
      ogeler.push({ tip: 'cihaz', id, cihaz: n.cihaz, ek: n.ek, hat: l, x, y, h: OLCU.satir })
      const satirAlti = y + OLCU.satir
      y += OLCU.satir
      const alt = sirala(cocuk.get(id) ?? [])
      if (alt.length) {
        const bas = x + OLCU.uc + 6
        ciz(id, alt, bas, satirAlti - 10, bas + demetEni(alt) + OLCU.kivrim + 14)
      }
    }
    if (ust !== kok) { ids.forEach(kucukIzle); return }
    for (const sinif of SIRA) {
      const grup = sirala(ids.filter(id => ortamSinifi(hat.get(id)?.medium ?? 'Unknown', hat.get(id)?.band) === sinif))
      if (!grup.length) continue
      const l = hat.get(grup[0]!)
      ogeler.push({ tip: 'grup', ad: sinif === 'wifi' ? 'Wi-Fi, bandı bilinmiyor' : ortamAdi(l?.medium ?? 'Unknown', l?.band), sinif, adet: grup.length, x, y, h: OLCU.grup })
      y += OLCU.grup
      grup.forEach(kucukIzle)
    }
  }

  const ilk = cocuk.get(kok) ?? []
  const listeX = OLCU.sol + demetEni(ilk) + OLCU.kivrim + 34
  ciz(kok, ilk, OLCU.sol, OLCU.modem - 16, listeX)
  return { ogeler, kablolar, yukseklik: y + 12, listeX, modem }
}

/** İki cihaz arasındaki yolda kalan kablolar ve akışın yönü: true ise cihazdan yukarı doğru. */
export function yol(d: Durum, a: string, b: string): Map<string, boolean> {
  const ust = new Map(d.links.map(l => [l.deviceId, l.parentId]))
  const tirman = (id: string) => { const z = [id]; for (let p = ust.get(id); p && z.length < 32; p = ust.get(p)) z.push(p); return z }
  const [za, zb] = [tirman(a), tirman(b)]
  const bulus = za.find(x => zb.includes(x))
  const m = new Map<string, boolean>()
  if (!bulus) return m
  for (const x of za) { if (x === bulus) break; m.set(x, true) }
  for (const x of zb) { if (x === bulus) break; m.set(x, false) }
  return m
}
