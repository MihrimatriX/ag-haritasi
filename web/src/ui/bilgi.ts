import type { Cihaz, Durum, Hat, Olcum, Ortam, Tur, Yontem } from './tip.ts'

export const TURLER: Record<Tur, string> = {
  Unknown: 'Tanınmadı', Router: 'Modem', AccessPoint: 'Erişim noktası', Switch: 'Ağ anahtarı', Computer: 'Bilgisayar', Phone: 'Telefon', Tablet: 'Tablet', Tv: 'TV',
  Printer: 'Yazıcı', Camera: 'Kamera', SmartHome: 'Akıllı ev cihazı', Speaker: 'Hoparlör', Console: 'Oyun konsolu', Storage: 'Ağ diski',
}
export const YONTEMLER: Record<Yontem, string> = {
  Tcp: 'İki uçta da program', Browser: 'Program ile tarayıcı arasında', WebRtc: 'İki tarayıcı arasında', PingLoad: 'Kurulumsuz, ping yüküyle',
}
export const KUTULAR: Tur[] = ['AccessPoint', 'Switch', 'Router']

export const turu = (c: Cihaz) => c.customKind ?? c.kind
export const adi = (c: Cihaz) => c.customName ?? c.name ?? c.model ?? (turu(c) !== 'Unknown' ? TURLER[turu(c)] : c.vendor ? `${kisaUretici(c.vendor)} cihazı` : c.ip)

/** "Shenzhen iComm Semiconductor" yerine "iComm": şehir ve şirket türü adı uzatır, tanımaya yaramaz. */
export function kisaUretici(v: string): string {
  const z = v.replace(/^(shenzhen|guangdong|dongguan|guangzhou|hangzhou|zhejiang|beijing|shanghai|xiamen|sichuan|wuhan)\s+/i, '')
    .replace(/([\s.,]+(semiconductors?|technolog(y|ies)|electronics?|communications?|microelectronics|international|corporation|systems|group|ltd|inc|corp|co))+[\s.,]*$/i, '')
  return z.length > 1 ? z : v
}

/** Adın altına yazılacak model ya da üretici; adda zaten geçen kısım yinelenmez. */
export function modeli(c: Cihaz): string | undefined {
  const m = c.model ?? c.vendor
  if (!m) return undefined
  const ad = adi(c)
  if (m.toLowerCase().startsWith(ad.toLowerCase())) return m.slice(ad.length).replace(/^[\s(]+|\)$/g, '') || undefined
  return ad.toLowerCase().includes(m.toLowerCase()) ? undefined : m
}

export function hizYaz(v: number): string {
  return (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',')
}
export function oranYaz(v: number): string {
  return v >= 1000 ? `${String(Math.round(v / 100) / 10).replace('.', ',')} Gbps` : `${Math.round(v)} Mbps`
}
export const msYaz = (v: number) => `${(v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',')} ms`

export function ortamAdi(m: Ortam, band?: string): string {
  if (m === 'Wired') return 'Kablo'
  if (m === 'Powerline') return 'Elektrik hattı'
  if (m === 'Wifi') return band ? `Wi-Fi ${band.replace('.', ',')} GHz` : 'Wi-Fi'
  return 'Bağlantı türü bilinmiyor'
}
/** Bağlantı sınıfının renk değişkeni (renk.css). */
export const ortamRengi = (m: Ortam = 'Unknown', band?: string) => { const s = ortamSinifi(m, band); return `var(--${s === 'belirsiz' ? 'bilinmez' : s})` }
export const ortamSinifi = (m: Ortam, band?: string) => m === 'Wired' || m === 'Powerline' ? 'kablo' : m === 'Wifi' ? (band === '5' ? 'g5' : band === '6' ? 'g6' : band === '2.4' ? 'g2' : 'wifi') : 'belirsiz'

export const tahmin = (h: Hat | undefined) => !h || h.mediumCertainty === 'Guess' || h.mediumCertainty === 'None' || h.parentCertainty === 'Guess' || h.parentCertainty === 'None'

/** Ağda modemden başka bağlanılacak yer görünmüyor mu? O zaman tek soru kalır: kablo mu, Wi-Fi mi. */
export const tekYer = (d: Durum) => d.extras.length === 0 && !d.devices.some(c => c.online && !c.isGateway && KUTULAR.includes(turu(c)))
/** Kablo mu Wi-Fi mi olduğu bilinmeyen ya da yalnızca tahmin edilen cihaz mı? Bu bilgisayar kendi bağlantısını bilir. */
export function ortamBelirsiz(d: Durum, c: Cihaz): boolean {
  if (!c.online || c.isGateway || c.isSelf) return false
  const k = d.links.find(l => l.deviceId === c.id)?.mediumCertainty ?? 'None'
  return k === 'None' || k === 'Guess'
}

const NESIL: Record<number, string> = { 4: 'N', 5: 'AC', 6: 'AX', 7: 'BE' }
/** "ASUS USB-AC58 USB Wireless adapter" kartı için "ASUS USB-AC58, Wi-Fi 5 (AC)". */
export function kartAdi(a: Durum['adapter']): string | null {
  if (a?.medium !== 'Wifi' || (!a.model && !a.wifiGeneration)) return null
  const model = a.model?.replace(/\s+#\d+$/, '').replace(/(\s+(usb|pcie?|wi-?fi|wireless|wlan|network|lan|nic|dual[- ]?band|adapter|adaptör|card|controller))+$/i, '')
  // Intel gibi üreticiler nesli zaten ada yazar.
  const nesil = a.wifiGeneration && !new RegExp(`wi-?fi ${a.wifiGeneration}`, 'i').test(model ?? '') ? `Wi-Fi ${a.wifiGeneration} (${NESIL[a.wifiGeneration]})` : null
  return [model, nesil].filter(Boolean).join(', ')
}

/** Bir satırda gösterilecek hız. Kesin değilse "en az" diye okunur. */
export interface Hiz { inen?: number; cikan?: number; inenKesin: boolean; cikanKesin: boolean; olcum?: Olcum }

const cift = (o: Olcum, a: string, b: string) => (o.fromId === a && o.toId === b) || (o.fromId === b && o.toId === a)
export const olcumBul = (d: Durum, a: string, b: string) => d.measurements.find(o => cift(o, a, b))

/** Cihazdan modeme kadar geçilen hatlar, cihazınki önde. Modeme ulaşılamıyorsa null. */
function modemeYol(d: Durum, id: string): string[] | null {
  const z: string[] = []
  for (let p: string | undefined = id; p && z.length < 32; p = d.links.find(l => l.deviceId === p)?.parentId) {
    if (d.devices.some(c => c.id === p && c.isGateway)) return z
    z.push(p)
  }
  return null
}

/** Cihaz ile modem arası. Modem ölçüme katılamadığı için, modemin içinden geçen ölçümlerden çıkar:
 * modeme doğrudan bağlı cihazda bu kendi hattının hızıdır, tekrarlayıcı arkasındakinde ise en azından ölçülen kadardır.
 */
function modemHizi(d: Durum, id: string): Hiz | null {
  const yol = modemeYol(d, id)
  if (!yol) return null
  if (yol.length === 1) {
    const h = d.speeds.find(x => x.deviceId === id)
    if (h) {
      const by = h.downBy ?? h.upBy
      return { inen: h.down, cikan: h.up, inenKesin: h.downExact, cikanKesin: h.upExact, olcum: d.measurements.find(o => o.id === by) }
    }
    const ben = d.devices.find(c => c.isSelf)?.id
    const hata = ben ? olcumBul(d, id, ben) : undefined
    return hata?.error ? { inenKesin: false, cikanKesin: false, olcum: hata } : null
  }
  let en: Hiz | null = null
  for (const o of d.measurements) {
    const oteki = o.fromId === id ? o.toId : o.toId === id ? o.fromId : null
    if (!oteki || o.error) continue
    const y = modemeYol(d, oteki)
    if (!y || y.some(x => yol.includes(x))) continue
    const [inen, cikan] = o.toId === id ? [o.forwardMbps, o.backwardMbps] : [o.backwardMbps, o.forwardMbps]
    if (Math.max(inen ?? 0, cikan ?? 0) > Math.max(en?.inen ?? 0, en?.cikan ?? 0)) en = { inen, cikan, inenKesin: false, cikanKesin: false, olcum: o }
  }
  if (en) return en
  const ben = d.devices.find(c => c.isSelf)?.id
  const hata = ben ? olcumBul(d, id, ben) : undefined
  return hata?.error ? { inenKesin: false, cikanKesin: false, olcum: hata } : null
}

/** Sinyal gücünü 1–4 arası çubuk kademesine çevirir. */
export function sinyalSeviye(dbm: number): 1 | 2 | 3 | 4 {
  if (dbm >= -55) return 4
  if (dbm >= -65) return 3
  if (dbm >= -75) return 2
  return 1
}

/** bakis boşsa ya da modemse cihazın modemle arası, değilse o cihazla arası. İnen: cihaza doğru. */
export function hizi(d: Durum, id: string, bakis: string | null): Hiz | null {
  if (bakis === null || d.devices.some(c => c.id === bakis && c.isGateway)) return modemHizi(d, id)
  const o = olcumBul(d, id, bakis)
  if (!o || (o.forwardMbps === undefined && o.backwardMbps === undefined)) return o ? { inenKesin: false, cikanKesin: false, olcum: o } : null
  const kesin = o.method === 'Tcp' || o.method === 'Browser'
  return o.toId === id
    ? { inen: o.forwardMbps, cikan: o.backwardMbps, inenKesin: kesin, cikanKesin: kesin, olcum: o }
    : { inen: o.backwardMbps, cikan: o.forwardMbps, inenKesin: kesin, cikanKesin: kesin, olcum: o }
}

/** İki cihaz arasında şu an ölçüm yapılabilir mi? Programdaki kuralın aynısı. */
export function olculebilir(d: Durum, a: string, b: string): boolean {
  if (a === b) return false
  const [ca, cb] = [a, b].map(x => d.devices.find(c => c.id === x && c.online))
  if (!ca || !cb) return false
  const [pa, pb] = [a, b].map(x => d.peers.findLast(p => p.deviceId === x))
  const program = (p?: { kind: string }) => p !== undefined && p.kind !== 'Browser'
  if (program(pa)) return pb !== undefined || cb.ping !== undefined
  if (program(pb)) return pa !== undefined || ca.ping !== undefined
  return pa !== undefined && pb !== undefined && pa.canDirect && pb.canDirect
}

/** Cihaz neden ölçülemedi, kullanıcı ne yapabilir? */
export function neden(d: Durum, c: Cihaz): { metin: string; katilir: boolean } {
  if (d.scan && !d.scannedAt) return { metin: 'Taranıyor', katilir: false }
  if (d.peers.some(p => p.deviceId === c.id) || c.ping) return { metin: d.testsLeft > 0 || d.test ? 'Sırada' : 'Ölçülmedi', katilir: false }
  return ['Phone', 'Tablet', 'Computer', 'Tv', 'Console', 'Unknown'].includes(turu(c)) ? { metin: 'Katılınca ölçülür', katilir: true } : { metin: 'Ölçüme kapalı', katilir: false }
}

export function once(t: string, simdi = Date.now()): string {
  const s = Math.max(0, (simdi - new Date(t).getTime()) / 1000)
  if (s < 60) return 'az önce'
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`
  if (s < 86400) return `${Math.floor(s / 3600)} saat önce`
  return new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
}
