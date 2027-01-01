// Harita yerleşiminin geometrisi: farklı evler, pencere ölçüleri ve kalabalıklar için.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { hizi, kartAdi, kisaUretici, sinyalSeviye } from '../src/ui/bilgi.ts'
import { OLCU, yerlestir, type Duzen, type Kablo } from '../src/ui/duzen.ts'
import { Olcer } from '../src/katil/olcer.ts'

const veri = (ad: string) => JSON.parse(readFileSync(new URL(`../../benzetim/ornek/${ad}.json`, import.meta.url), 'utf8'))
const PENCERELER = [{ en: 1360, boy: 640 }, { en: 1920, boy: 900 }, { en: 980, boy: 600 }, { en: 480, boy: 620 }]

/** Rastgele ama her seferinde aynı ev: n cihaz, kimisi tekrarlayıcı ya da anahtar arkasında. */
function ev(n: number, tohum: number) {
  let s = tohum
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  const d = structuredClone(veri('modem')), modem = d.devices.find((c: any) => c.isGateway)
  d.devices = [modem]; d.links = []; d.speeds = []; d.extras = []
  const kutular: string[] = [modem.id]
  for (let i = 0; i < n; i++) {
    const id = `02:00:00:00:00:${i.toString(16).padStart(2, '0')}`, kutu = r() < 0.12, kablolu = r() < 0.4
    d.devices.push({ ...modem, id, ip: `192.168.1.${i + 2}`, isGateway: false, isSelf: i === 0, name: `Cihaz ${i}`, kind: kutu ? (kablolu ? 'Switch' : 'AccessPoint') : 'Phone' })
    const ust = kutular[Math.floor(r() * r() * kutular.length)]
    d.links.push({ deviceId: id, parentId: ust, parentCertainty: 'Certain', medium: kablolu ? 'Wired' : r() < 0.1 ? 'Unknown' : 'Wifi', mediumCertainty: r() < 0.3 ? 'Guess' : 'Certain', band: kablolu ? undefined : r() < 0.5 ? '5' : '2.4', reasons: [] })
    if (r() < 0.8) d.speeds.push({ deviceId: id, down: 5 + 900 * r() ** 2, up: 40, downExact: true, upExact: true })
    if (kutu) kutular.push(id)
  }
  return d
}

type Parca = { x0: number; x1: number; y0: number; y1: number }
/** Hattın üç düz parçası, kalınlığıyla birer dikdörtgen olarak; köşe yuvarlağı bunların içinde kalır. */
function parcalar(k: Kablo): Parca[] {
  const s = k.d.match(/-?[\d.]+/g)!.map(Number)
  const [x0, y0] = [s[0]!, s[1]!], yk = s[4]!, x1 = s[10]!, y1 = s.at(-1)!, t = k.kalinlik / 2
  const kutu = (a: number, b: number, c: number, e: number): Parca => ({ x0: Math.min(a, b) - t, x1: Math.max(a, b) + t, y0: Math.min(c, e), y1: Math.max(c, e) })
  const yatay = kutu(x0, x1, yk, yk)
  return [kutu(x0, x0, y0, yk), { ...yatay, y0: yk - t, y1: yk + t }, kutu(x1, x1, yk, y1)]
}
const degiyor = (a: Parca, b: Parca, pay = 0) => a.x0 < b.x1 - pay && b.x0 < a.x1 - pay && a.y0 < b.y1 - pay && b.y0 < a.y1 - pay

function denetle(z: Duzen, ad: string) {
  const alan = z.dugumler.map(o => ({ id: o.id, x0: o.x - o.en / 2, x1: o.x + o.en / 2, y0: o.y, y1: o.y + o.boy }))
  const modem = { id: '', x0: z.modem.x, x1: z.modem.x + z.modem.en, y0: z.modem.y, y1: z.modem.y + z.modem.boy }
  for (const a of [...alan, modem]) assert.ok(a.x0 >= -0.1 && a.x1 <= z.en + 0.1 && a.y0 >= -0.1 && a.y1 <= z.boy + 0.1, `${ad}: ${a.id} haritanın dışında`)
  assert.ok(modem.y0 - OLCU.anten >= -0.1, `${ad}: antenler haritanın dışında`)
  const girisler = z.girisler.filter(g => g.sinif === 'kablo').map(g => g.x).sort((a, b) => a - b)
  for (let i = 1; i < girisler.length; i++) assert.ok(girisler[i]! - girisler[i - 1]! >= OLCU.giris, `${ad}: modemin iki girişi üst üste`)
  // Hatlar antenlerin üstünden ve rafın altından yayılır.
  for (const k of z.kablolar) if (k.ust === z.modem.cihaz?.id) {
    const yatay = parcalar(k)[1]!
    if (yatay.x1 - yatay.x0 > k.kalinlik + 1) assert.ok(k.yon < 0 ? yatay.y1 <= modem.y0 - OLCU.anten : yatay.y0 >= modem.y1 + OLCU.raf - 4, `${ad}: ${k.id} hattı antenden ya da raftan geçiyor`)
  }
  const hepsi = [...alan, modem]
  for (let i = 0; i < hepsi.length; i++) for (let j = i + 1; j < hepsi.length; j++) assert.ok(!degiyor(hepsi[i]!, hepsi[j]!, 0.1), `${ad}: ${hepsi[i]!.id} ile ${hepsi[j]!.id} üst üste`)
  for (let i = 0; i < z.kablolar.length; i++) {
    const k = z.kablolar[i]!, p = parcalar(k), o = z.dugumler.find(x => x.id === k.id)!
    assert.ok(Math.abs(k.ucX - o.x) < 0.1, `${ad}: hat cihazın ortasına inmiyor`)
    assert.ok(Math.abs(k.ucY - (o.yon < 0 ? o.y + o.boy : o.y)) <= 8.1, `${ad}: hat cihaza değmiyor`)
    for (let j = i + 1; j < z.kablolar.length; j++) for (const a of p) for (const b of parcalar(z.kablolar[j]!)) assert.ok(!degiyor(a, b, 0.2), `${ad}: ${k.id} ile ${z.kablolar[j]!.id} kesişiyor`)
    for (const a of alan) if (a.id !== k.id && a.id !== k.ust) for (const b of p) assert.ok(!degiyor(a, b, 0.2), `${ad}: ${k.id} hattı ${a.id} üstünden geçiyor`)
  }
}

for (const ad of ['modem', 'tarama']) test(`örnek ev (${ad}) her pencerede düzgün`, () => { for (const p of PENCERELER) denetle(yerlestir(veri(ad), p), `${ad} ${p.en}x${p.boy}`) })

test('rastgele 240 ev: hatlar kesişmez, cihazlar üst üste binmez, hiçbir şey dışarı taşmaz', () => {
  for (let t = 1; t <= 60; t++) for (const [i, p] of PENCERELER.entries()) denetle(yerlestir(ev(1 + (t * 7 + i * 11) % 48, t * 31 + i), p), `tohum ${t}, ${p.en}x${p.boy}`)
})

test('modem yokken ve tek cihazda da çizilir', () => {
  const d = veri('modem')
  denetle(yerlestir({ ...d, devices: d.devices.filter((c: any) => !c.isGateway) }, PENCERELER[0]!), 'modemsiz')
  denetle(yerlestir({ ...d, devices: d.devices.filter((c: any) => c.isGateway || c.isSelf) }, PENCERELER[0]!), 'tek')
})

test('üretici adı kısalır ama boş kalmaz', () => {
  assert.deepEqual(['Shenzhen iComm Semiconductor', 'TP-Link Systems Inc.', 'Samsung', 'Hui Zhou Gaoshengda Technology Co.,LTD'].map(kisaUretici),
    ['iComm', 'TP-Link', 'Samsung', 'Hui Zhou Gaoshengda'])
})

test('Wi-Fi kartının adı kısalır, nesli bir kez yazılır', () => {
  const ad = (model?: string, wifiGeneration?: number, medium: 'Wifi' | 'Wired' = 'Wifi') => kartAdi({ name: 'Wi-Fi', medium, model, wifiGeneration, locationBlocked: false })
  assert.deepEqual([ad('ASUS USB-AC58 USB Wireless adapter', 5), ad('Intel(R) Wi-Fi 6 AX201 160MHz', 6), ad(undefined, 5), ad('Realtek Gaming GbE', undefined, 'Wired'), ad()],
    ['ASUS USB-AC58, Wi-Fi 5 (AC)', 'Intel(R) Wi-Fi 6 AX201 160MHz', 'Wi-Fi 5 (AC)', null, null])
})

test('üst yarıda Wi-Fi, alt yarıda kablo ve belirsizler durur', () => {
  const d = veri('tarama'), z = yerlestir(d, PENCERELER[0]!)
  for (const k of z.kablolar.filter(k => k.ust === z.modem.cihaz!.id)) assert.equal(k.yon, ['kablo', 'belirsiz'].includes(k.sinif) ? 1 : -1, k.sinif)
})

test('döngülü üst bağlantılar yerleşimi kilitlemez', () => {
  const d = structuredClone(veri('modem'))
  const a = d.devices.find((c: any) => !c.isGateway && c.kind === 'AccessPoint')!
  const b = d.devices.find((c: any) => !c.isGateway && c.id !== a.id)!
  d.links = d.links.map((l: any) => l.deviceId === a.id ? { ...l, parentId: b.id } : l.deviceId === b.id ? { ...l, parentId: a.id } : l)
  const z = yerlestir(d, PENCERELER[0]!)
  assert.ok(z.en > 0 && z.boy > 0)
})

test('Olcer sıfır başlangıç zamanında ve sinyalSeviye kademelerinde doğru çalışır', () => {
  let simdi = 0
  const o = new Olcer(1, 2, undefined, () => simdi)
  for (let ms = 0; ms <= 3000; ms += 100) { simdi = ms; o.ekle(125_000) }
  assert.ok(o.bitti)
  assert.equal(o.sonuc(), 10)
  assert.deepEqual([-50, -60, -70, -82].map(sinyalSeviye), [4, 3, 2, 1])
})

test('hizi hatalı ölçümü ve tek yönlü çok duraklı ölçümü kaybetmez', () => {
  const d = structuredClone(veri('modem'))
  const ben = d.devices.find((c: any) => c.isSelf)!
  const tv = d.devices.find((c: any) => c.name === 'Salon TV')!
  const kam = d.devices.find((c: any) => c.name === 'ipcam-giris')!
  const hatali = { ...d, speeds: d.speeds.filter((s: any) => s.deviceId !== tv.id), measurements: [{ id: 'e1', fromId: ben.id, toId: tv.id, method: 'PingLoad', at: d.scannedAt, error: 'Yanıt yok' }] }
  assert.equal(hizi(hatali, tv.id, null)?.olcum?.error, 'Yanıt yok')
  const tekYon = { ...d, measurements: [{ id: 'u1', fromId: kam.id, toId: ben.id, method: 'Tcp', forwardMbps: 42, at: d.scannedAt }] }
  assert.equal(hizi(tekYon, kam.id, null)?.cikan, 42)
})
