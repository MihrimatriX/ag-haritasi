import { KUTULAR, ortamSinifi, tahmin, turu } from './bilgi.ts'
import type { Cihaz, Durum, Ek, Hat } from './tip.ts'

/**
 * Haritanın yerleşimi. Modem ortada, bir rafın üstünde durur; Wi-Fi ile bağlananlar üstteki duvarda, kabloyla bağlananlar alttaki kabinde.
 * Her şey pencerenin ölçüsünden hesaplanır, DOM ölçülmez; hatlar cihazlara bu yüzden tam oturur.
 * stil.css içindeki .dugum ve .modem ölçüleri OLCU ile aynı olmalı.
 */
export const OLCU = { modemBoy: 118, modemEn: 340, anten: 52, raf: 22, giris: 21, simge: 66, yaprak: 122, kutuEn: 232, kutuBoy: 72, uc: 8, satirArasi: 20, serit: 7, kenar: 22 }

export type Yon = -1 | 1
/** x: ortası, y: üst kenarı. yon -1 ise modemin üstünde, 1 ise altında. */
export interface Dugum { id: string; cihaz?: Cihaz; ek?: Ek; hat?: Hat; kutu: boolean; yon: Yon; x: number; y: number; en: number; boy: number }
export interface Kablo { id: string; ust: string; kutuya: boolean; d: string; kalinlik: number; sinif: string; tahmin: boolean; kablolu: boolean; ucX: number; ucY: number; yon: Yon }
export interface Soket { ad: string; sinif: string; x: number; en: number; yon: Yon }
/** Bir hattın modemden çıktığı yer; x modemin sol kenarından. */
export interface Giris { id: string; x: number; yon: Yon; sinif: string; kalinlik: number }
export interface Duzen { en: number; boy: number; ufuk: number; modem: { x: number; y: number; en: number; boy: number; cihaz?: Cihaz }; dugumler: Dugum[]; kablolar: Kablo[]; soketler: Soket[]; girisler: Giris[] }

/** Ölçülen hızın kalınlığı. Logaritmik: 10 Mbps ile 1 Gbps aynı resimde okunabilsin. */
export function kalinlik(mbps: number | undefined): number {
  if (!mbps) return 2
  return Math.round(Math.min(14, Math.max(3, 2 + 3.4 * Math.log10(mbps / 4))) * 2) / 2
}

const HAVA = ['g5', 'g6', 'wifi', 'g2']
const YER = ['kablo', 'belirsiz']
const SOKET_ADI: Record<string, string> = { kablo: 'LAN', g5: '5 GHz', g6: '6 GHz', g2: '2,4 GHz', wifi: 'Wi-Fi', belirsiz: 'Belirsiz' }

/** Bir üst cihazın çocuklarının yan yana dizilişi: sol kenar 0. */
interface Dal { en: number; yerler: { id: string; x: number; sira: number; alt?: Dal }[] }
interface Aralik { yazi: number; iki: boolean }
// Önce ferah diziliş; pencere daraldıkça iki sıraya, sonra dar yazıya geçilir. Hiçbiri sığmazsa harita yana kayar.
const ARALIKLAR: Aralik[] = [{ yazi: 150, iki: false }, { yazi: 140, iki: true }, { yazi: 112, iki: true }]

export function yerlestir(d: Durum, pencere: { en: number; boy: number }): Duzen {
  const cihazlar = d.devices.filter(c => c.online)
  const modem = cihazlar.find(c => c.isGateway)
  const hat = new Map(d.links.map(l => [l.deviceId, l]))
  const hiz = new Map(d.speeds.map(s => [s.deviceId, Math.max(s.down ?? 0, s.up ?? 0)]))
  const varlik = new Map<string, { cihaz?: Cihaz; ek?: Ek }>([...d.extras.map(e => [e.id, { ek: e }] as const), ...cihazlar.map(c => [c.id, { cihaz: c }] as const)])
  const kok = modem?.id ?? ''
  const cocuk = new Map<string, string[]>()
  for (const id of varlik.keys()) {
    if (id === kok) continue
    const p = hat.get(id)?.parentId
    const ust = p && varlik.has(p) && p !== id ? p : kok
    cocuk.set(ust, [...(cocuk.get(ust) ?? []), id])
  }
  const kalin = (id: string) => kalinlik(hiz.get(id))
  const sinifi = (id: string) => ortamSinifi(hat.get(id)?.medium ?? 'Unknown', hat.get(id)?.band)
  const ip = (id: string) => varlik.get(id)?.cihaz?.ip.split('.').reduce((a, b) => a * 256 + +b, 0) ?? 0
  const kutuMu = (id: string) => { const c = varlik.get(id)?.cihaz; return !c || KUTULAR.includes(turu(c)) || cocuk.has(id) }
  const ben = (id: string) => varlik.get(id)?.cihaz?.isSelf ?? false
  const sirala = (ids: string[], gruplar: string[]) => [...ids].sort((a, b) =>
    gruplar.indexOf(sinifi(a)) - gruplar.indexOf(sinifi(b)) || +kutuMu(a) - +kutuMu(b) || +ben(b) - +ben(a) || ip(a) - ip(b))

  function diz(ids: string[], a: Aralik, gorulen = new Set<string>()): Dal {
    const adim = a.iki ? a.yazi / 2 + 16 : a.yazi + 8
    const yerler: Dal['yerler'] = []
    let sag = 0, n = 0, son = 0
    for (const id of ids) {
      if (gorulen.has(id)) continue
      gorulen.add(id)
      if (kutuMu(id)) {
        const cocuklar = cocuk.get(id)
        const alt = cocuklar && diz(sirala(cocuklar, [...YER, ...HAVA]), a, gorulen)
        const en = Math.max(OLCU.kutuEn, alt?.en ?? 0)
        const x = (yerler.length ? sag + 24 : 0) + en / 2
        yerler.push({ id, x, sira: 0, alt })
        sag = x + en / 2; n = 0
      } else {
        const x = n ? son + adim : (yerler.length ? sag + 24 : 0) + a.yazi / 2
        yerler.push({ id, x, sira: a.iki ? n % 2 : 0 })
        son = x; sag = x + a.yazi / 2; n++
      }
    }
    return { en: sag, yerler }
  }

  const dugumler: Dugum[] = [], kablolar: Kablo[] = [], soketler: Soket[] = [], girisler: Giris[] = []
  const sinir = pencere.en - 2 * OLCU.kenar
  const yari = { '-1': sirala((cocuk.get(kok) ?? []).filter(id => HAVA.includes(sinifi(id))), HAVA), '1': sirala((cocuk.get(kok) ?? []).filter(id => !HAVA.includes(sinifi(id))), YER) }
  const sec = (ids: string[]) => {
    const adaylar = ARALIKLAR.map(a => ({ a, dal: diz(ids, a) }))
    // Altıdan çok cihaz tek sırada tarak gibi durur; yer olsa da iki sıraya bölünür.
    return adaylar.find(({ a, dal }) => dal.en <= sinir && (a.iki || ids.length <= 6)) ?? adaylar.at(-1)!
  }
  const hava = sec(yari['-1']), yer = sec(yari['1'])

  /** Yarımları önce "modemden uzaklık" (u) ile hesaplar, sonra ekrana çevirir; üst yarı alt yarının aynadaki halidir. */
  interface Cizim { id: string; x: number; u: number; kutu: boolean; yazi: number }
  interface Yol { id: string; ust: string; xs: number; us: number; serit: number; x: number; u: number }
  function dalCiz(dal: Dal, ust: string, ortaX: number, us: number, a: Aralik, ek: number, cizimler: Cizim[], yollar: Yol[], soketX: Map<string, number>, taban = 0, pay = 80): number {
    if (!dal.yerler.length) return us
    let sol = ortaX - dal.en / 2
    // En yakın hat kendi soketinin tam karşısına kaydırılır; küçük kırıklar yerine düz iner.
    const fark = dal.yerler.map(y => sol + y.x - soketX.get(y.id)!).reduce((e, f) => Math.abs(f) < Math.abs(e) ? f : e, Infinity)
    // İç dallar kendilerine ayrılan yerden (pay) dışarı kaymaz; komşularına binerlerdi.
    if (Math.abs(fark) <= pay) sol -= fark
    const serit = new Map<string, number>()
    let derin = 0
    for (const taraf of [dal.yerler.filter(y => sol + y.x > soketX.get(y.id)! + 0.5).reverse(), dal.yerler.filter(y => sol + y.x < soketX.get(y.id)! - 0.5)]) {
      let s = 18 + taban
      for (const y of taraf) { const k = kalin(y.id); serit.set(y.id, s + k / 2); s += k + OLCU.serit; derin = Math.max(derin, s) }
    }
    const bas = us + ek * 0.4
    const ilk = bas + Math.max(34 + taban, derin) + 22 + ek * 0.6
    let son = 0
    for (const y of dal.yerler) {
      const x = sol + y.x, kutu = kutuMu(y.id)
      const u = ilk + y.sira * (OLCU.yaprak + OLCU.uc + OLCU.satirArasi)
      yollar.push({ id: y.id, ust, xs: soketX.get(y.id)!, us, serit: bas + (serit.get(y.id) ?? 18 + taban), x, u })
      cizimler.push({ id: y.id, x, u: u + (kutu ? 0 : OLCU.uc), kutu, yazi: a.yazi })
      let bitis = u + (kutu ? OLCU.kutuBoy : OLCU.uc + OLCU.yaprak)
      if (y.alt) {
        const top = y.alt.yerler.reduce((t, c) => t + kalin(c.id) + OLCU.serit, -OLCU.serit)
        const sx = new Map<string, number>(); let p = x - top / 2
        for (const c of y.alt.yerler) { const k = kalin(c.id); sx.set(c.id, p + k / 2); p += k + OLCU.serit }
        bitis = dalCiz(y.alt, y.id, x, u + OLCU.kutuBoy, a, 0, cizimler, yollar, sx, 0, Math.max(0, OLCU.kutuEn - y.alt.en) / 2)
      }
      son = Math.max(son, bitis)
    }
    return son
  }

  /** Modemin bir kenarındaki soketler: her grup kendi adıyla, kablolar biliniyorsa giriş numarasıyla. */
  function soketle(ids: string[], gruplar: string[]): { en: number; x: Map<string, number>; adlar: { ad: string; sinif: string; x: number; en: number }[] } {
    const x = new Map<string, number>(), adlar: { ad: string; sinif: string; x: number; en: number }[] = []
    let p = 0
    for (const g of gruplar) {
      const grup = ids.filter(id => sinifi(id) === g)
      if (!grup.length) continue
      if (p) p += 14
      const girisli = g === 'kablo' && grup.every(id => (hat.get(id)?.port?.length ?? 99) <= 6)
      if (girisli) for (const id of grup) {
        const k = kalin(id)
        x.set(id, p + 25); adlar.push({ ad: hat.get(id)!.port!, sinif: g, x: p + 25, en: k + 4 }); p += 50
      } else {
        // Kablo bir ağ girişinden çıkar; girişler üst üste binmesin.
        const yeri = (id: string) => g === 'kablo' ? Math.max(kalin(id), OLCU.giris) : kalin(id)
        const top = grup.reduce((t, id) => t + yeri(id) + OLCU.serit, -OLCU.serit), en = Math.max(56, top + 4)
        let q = p + (en - top) / 2
        for (const id of grup) { const k = yeri(id); x.set(id, q + k / 2); q += k + OLCU.serit }
        adlar.push({ ad: SOKET_ADI[g]!, sinif: g, x: p + en / 2, en: top + 4 }); p += en
      }
    }
    return { en: p, x, adlar }
  }

  const s = { '-1': soketle(yari['-1'], HAVA), '1': soketle(yari['1'], YER) }
  const modemEn = Math.max(OLCU.modemEn, s['-1'].en + 88, s['1'].en + 48)
  const hesapla = (yon: Yon, ek: number) => {
    const { dal, a } = yon < 0 ? hava : yer
    const { en, x } = s[`${yon}`]
    const cizimler: Cizim[] = [], yollar: Yol[] = []
    // Hatlar antenlerin üstünde ve rafın altında yayılır.
    const taban = yon < 0 ? OLCU.anten : OLCU.raf - 10
    const derinlik = dalCiz(dal, kok, 0, 0, a, ek, cizimler, yollar, new Map([...x].map(([id, v]) => [id, v - en / 2])), taban)
    return { cizimler, yollar, derinlik: Math.max(derinlik, yon < 0 ? OLCU.anten : OLCU.raf) }
  }
  const [ilkUst, ilkAlt] = [hesapla(-1, 0), hesapla(1, 0)]
  const bosluk = Math.max(0, pencere.boy - (ilkUst.derinlik + ilkAlt.derinlik + OLCU.modemBoy + 2 * OLCU.kenar))
  // Pencere yüksekse hatlar biraz uzar; harita ortada büzülmüş durmaz.
  const ekBoy = Math.min(80, bosluk * 0.4)
  const yarimlar = [[-1, hesapla(-1, ekBoy)], [1, hesapla(1, ekBoy)]] as const

  const sinirlar = yarimlar.flatMap(([, y]) => y.cizimler.flatMap(c => { const g = (c.kutu ? OLCU.kutuEn : c.yazi) / 2; return [c.x - g, c.x + g] }))
  const solSinir = Math.min(-modemEn / 2, ...sinirlar), sagSinir = Math.max(modemEn / 2, ...sinirlar)
  const icEn = sagSinir - solSinir + 2 * OLCU.kenar
  const en = Math.max(pencere.en, icEn)
  // Modem pencerenin ortasında; bir yan taşıyorsa harita o kadar kayar.
  const mx = Math.min(Math.max(en / 2, OLCU.kenar - solSinir), en - OLCU.kenar - sagSinir)
  const icBoy = yarimlar[0][1].derinlik + yarimlar[1][1].derinlik + OLCU.modemBoy + 2 * OLCU.kenar
  const boy = Math.max(pencere.boy, icBoy)
  const my = OLCU.kenar + (boy - icBoy) / 2 + yarimlar[0][1].derinlik

  for (const [yon, y] of yarimlar) {
    const kenar = yon < 0 ? my : my + OLCU.modemBoy
    const ekran = (u: number) => kenar + yon * u
    for (const c of y.cizimler) {
      const boyu = c.kutu ? OLCU.kutuBoy : OLCU.yaprak
      const v = varlik.get(c.id)!
      dugumler.push({ id: c.id, cihaz: v.cihaz, ek: v.ek, hat: hat.get(c.id), kutu: c.kutu, yon, x: mx + c.x, y: yon < 0 ? ekran(c.u) - boyu : ekran(c.u), en: c.kutu ? OLCU.kutuEn : c.yazi, boy: boyu })
    }
    for (const p of y.yollar) {
      const l = hat.get(p.id), sinif = sinifi(p.id), kablolu = sinif === 'kablo'
      const xs = mx + p.xs, x = mx + p.x, dx = x - xs, t = Math.sign(dx)
      const r = Math.min(kablolu ? 12 : 24, Math.abs(dx) / 2, p.serit - p.us, p.u - p.serit)
      const [y0, yk, y1] = [ekran(p.us), ekran(p.serit), ekran(p.u)]
      kablolar.push({
        id: p.id, ust: p.ust, kutuya: kutuMu(p.id), kalinlik: kalin(p.id), sinif, tahmin: tahmin(l), kablolu, ucX: x, ucY: y1, yon,
        d: `M${n(xs)} ${n(y0)}V${n(yk - yon * r)}Q${n(xs)} ${n(yk)} ${n(xs + t * r)} ${n(yk)}H${n(x - t * r)}Q${n(x)} ${n(yk)} ${n(x)} ${n(yk + yon * r)}V${n(y1)}`,
      })
    }
    for (const [id, x] of s[`${yon}`].x) girisler.push({ id, x: x - s[`${yon}`].en / 2 + modemEn / 2, yon, sinif: sinifi(id), kalinlik: kalin(id) })
    for (const ad of s[`${yon}`].adlar) soketler.push({ ...ad, x: ad.x - s[`${yon}`].en / 2 + modemEn / 2, yon })
  }
  return { en, boy, ufuk: my + OLCU.modemBoy, modem: { x: mx - modemEn / 2, y: my, en: modemEn, boy: OLCU.modemBoy, cihaz: modem }, dugumler, kablolar, soketler, girisler }
}
const n = (v: number) => Math.round(v * 10) / 10

/** İki cihaz arasındaki yolda kalan hatlar ve akışın yönü: true ise cihazdan modeme doğru. */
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
