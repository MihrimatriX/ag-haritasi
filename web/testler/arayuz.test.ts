// Derlenmiş gerçek arayüzü jsdom içinde açar, sahte bir WebSocket üzerinden sanal ağdan alınmış veriyi yollar ve tuşlara basar.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { JSDOM } from 'jsdom'

const kok = new URL('..', import.meta.url)
const veri = (ad: string) => JSON.parse(readFileSync(new URL(`../benzetim/ornek/${ad}.json`, kok), 'utf8'))
const js = readdirSync(new URL('dist/assets', kok)).find(f => f.endsWith('.js'))!
const kod = readFileSync(new URL(`dist/assets/${js}`, kok), 'utf8')

const giden: any[] = []
let soket: any, kapali = false
const dom = new JSDOM('<!doctype html><div id="kok"></div>', { url: 'http://127.0.0.1:8790/', runScripts: 'outside-only', pretendToBeVisual: true })
const w = dom.window as any
const hatalar: string[] = []
w.addEventListener('error', (e: any) => hatalar.push(String(e.error ?? e.message)))
w.console.error = (...a: any[]) => hatalar.push(a.join(' '))
w.WebSocket = class { readyState = 1; onopen?: () => void; onmessage?: (e: any) => void; onclose?: () => void
  constructor() { soket = this; setTimeout(() => kapali ? this.onclose?.() : this.onopen?.()) }
  send(s: string) { giden.push(JSON.parse(s)) } close() { this.readyState = 3 } }
const bekle = (ms = 30) => new Promise(r => setTimeout(r, ms))
const yolla = async (m: any) => { soket.onmessage({ data: JSON.stringify(m) }); await bekle() }
const $ = (s: string) => w.document.querySelector(s)
const $$ = (s: string) => [...w.document.querySelectorAll(s)] as any[]
const dugme = (metin: string, ic = 'body') => { const b = $$(`${ic} button`).find(x => x.textContent.trim() === metin); assert.ok(b, `düğme yok: ${metin}`); return b }
const bas = async (el: any) => { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await bekle() }
const yaz = async (el: any, deger: string) => {
  const proto = { INPUT: w.HTMLInputElement, SELECT: w.HTMLSelectElement, TEXTAREA: w.HTMLTextAreaElement }[el.tagName as 'INPUT']!.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, deger)
  el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); await bekle()
}
const tus = async (el: any, key: string) => { el.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true })); await bekle() }
const dugum = (ad: string) => $$('.dugum').find(x => x.querySelector('.ad b').textContent === ad)
const son = () => giden.at(-1)

before(async () => { w.eval(`(()=>{${kod}})()`); await bekle(60) })
after(() => { assert.deepEqual(hatalar, []); w.close() })

test('ilk veri gelene kadar açılış, sonra bütün cihazlar', async () => {
  assert.match($('#kok').textContent, /Açılıyor/)
  await yolla({ state: veri('modem') })
  const d = veri('modem')
  assert.equal($$('.dugum').length, d.devices.filter((c: any) => c.online && !c.isGateway).length)
  assert.equal($$('svg.hatlar .hat').length, $$('.dugum').length)
  assert.match($('.modem').textContent, /Keenetic Hopper/)
})

test('modemin soketleri bandı ve girişi söyler', () => {
  assert.deepEqual($$('.soket.ustte').map(x => x.textContent), ['5 GHz', '2,4 GHz'])
  assert.deepEqual($$('.soket.altta').map(x => x.textContent), ['LAN 1', 'LAN 2', 'LAN 3'])
})

test('yakınlaştırma ölçeği değiştirir, Sığdır geri alır', async () => {
  const olcek = () => $('.harita').style.transform
  const once = olcek()
  await bas($('[aria-label="Yakınlaştır"]')); assert.notEqual(olcek(), once)
  await bas(dugme('Sığdır')); assert.equal(olcek(), once)
  assert.ok(!$$('.yakinlik button').some(x => x.textContent === 'Sığdır'))
})

test('sayılar ölçümden gelir; alt sınırlar "en az" ile yazılır', () => {
  const tv = dugum('Salon TV'), lap = dugum('LAPTOP-7QK2'), yaz = dugum('EPSON-L3250')
  assert.match(tv.querySelector('.hizi').textContent, /^en az9\dMbps$/)
  assert.deepEqual([...lap.querySelectorAll('.hizi span')].map((x: any) => x.getAttribute('aria-label')), ['inen 294', 'çıkan 290'])
  assert.match(yaz.textContent, /Ölçüme kapalı/)
  assert.equal(yaz.querySelectorAll('.hizi').length, 0)
})

test('ayrıntı açılır, ad ve tür değişir, elle bağlanır', async () => {
  await bas(dugum('Salon TV').querySelector('.ana'))
  assert.match($('.detay').textContent, /8C:79:F5:10:AA:21/)
  assert.match($('.detay').textContent, /Bu kablo 100 Mbps ile çalışıyor/)
  await bas($('.detay [aria-label="Adını değiştir"]'))
  await yaz($('.adForm input'), 'Oturma odası TV')
  $('.adForm').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await bekle()
  assert.deepEqual(son(), { do: 'ad', id: '8C:79:F5:10:AA:21', text: 'Oturma odası TV' })
  await yaz($('#tur'), 'Console')
  assert.deepEqual(son(), { do: 'tur', id: '8C:79:F5:10:AA:21', kind: 'Console' })
  await bas(dugme('Yanlışsa düzelt'))
  const [yer, ortam] = $$('.elle select')
  assert.ok(![...yer.options].some((o: any) => o.value === '8C:79:F5:10:AA:21'), 'kendisi aday değil')
  await yaz(yer, '30:DE:4B:66:20:40/192.168.1.40'); await yaz(ortam, '2.4')
  $('.elle').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await bekle()
  assert.deepEqual(son(), { do: 'bagla', id: '8C:79:F5:10:AA:21', to: '30:DE:4B:66:20:40/192.168.1.40', medium: 'Wifi', band: '2.4' })
  await tus(w.document.body, 'Escape')
  assert.ok(!$('.detay'))
})

test('ayrıntıda ölçülen ile bildirilen yan yana, kart ve Wi-Fi payı açıklanır', async () => {
  const d = veri('modem'), ben = d.devices.find((c: any) => c.isSelf), modem = d.devices.find((c: any) => c.isGateway)
  await yolla({ state: { ...d, adapter: { name: 'Wi-Fi', medium: 'Wifi', model: 'ASUS USB-AC58 USB Wireless adapter', wifiGeneration: 5, locationBlocked: true },
    links: d.links.map((l: any) => l.deviceId === ben.id ? { ...l, medium: 'Wifi', band: '5', port: undefined, linkRateDown: 585 } : l),
    speeds: d.speeds.map((s: any) => s.deviceId === ben.id ? { deviceId: ben.id, down: 282, up: 282, downExact: false, upExact: false, downBy: 'p', upBy: 'p' } : s),
    measurements: [{ id: 'p', fromId: ben.id, toId: modem.id, method: 'PingLoad', forwardMbps: 282, backwardMbps: 282, summed: true, at: d.scannedAt }] } })
  await bas(dugum(ben.name).querySelector('.ana'))
  const metin = $('.aciklama').textContent
  assert.match(metin, /en az 282 Mbps.*585 Mbps/); assert.match(metin, /ASUS USB-AC58, Wi-Fi 5 \(AC\)/); assert.match(metin, /aynı havayı paylaşır/)
  assert.equal($('.oran span').style.width.slice(0, 4), '48.2')
  assert.match($('.hizlar').textContent, /gidiş ve dönüş toplandı/)
  await tus(w.document.body, 'Escape'); await yolla({ state: d })
})

test('bakış noktası değişince o cihazla arasındaki hız gösterilir', async () => {
  const d = veri('modem'), lap = d.devices.find((c: any) => c.name === 'LAPTOP-7QK2'), tel = d.devices.find((c: any) => c.name === 'Galaxy-S24')
  const o = d.measurements.find((m: any) => [m.fromId, m.toId].includes(lap.id) && [m.fromId, m.toId].includes(tel.id))
  await yaz($('#bakis'), lap.id)
  const [inen, cikan] = (o.toId === tel.id ? [o.forwardMbps, o.backwardMbps] : [o.backwardMbps, o.forwardMbps]).map(Math.round)
  assert.deepEqual([...dugum('Galaxy-S24').querySelectorAll('.hizi span')].map((x: any) => x.getAttribute('aria-label')), [`inen ${inen}`, `çıkan ${cikan}`])
  assert.match(dugum('LAPTOP-7QK2').textContent, /Buradan bakılıyor/)
  await yaz($('#bakis'), '')
})

test('hız tablosu: hücre ölçümü başlatır', async () => {
  await bas(dugme('Hız tablosu', '.sekmeler'))
  assert.equal($$('.hizTablosu tbody tr').length, $$('.hizTablosu tbody th').length)
  const tv = $$('.hizTablosu tbody tr').find(r => r.querySelector('th').textContent === 'Salon TV')
  await bas(tv.querySelector('td button'))
  assert.deepEqual(son(), { do: 'olc', id: '04:42:1A:7C:22:10', to: '8C:79:F5:10:AA:21' })
  await bas(dugme('Harita', '.sekmeler'))
})

test('ölçüm sürerken kim ölçülüyor görünür ve durdurulur', async () => {
  const d = veri('modem'), test = { fromId: '04:42:1A:7C:22:10', toId: 'A2:5B:71:0E:44:31', method: 'Browser', forward: true }
  await yolla({ state: { ...d, test, testsLeft: 3, testsDone: 2 } })
  await yolla({ live: { ...test, mbps: 181.6 } })
  assert.equal($('.olcum .anlik').textContent, '182 Mbps')
  assert.deepEqual($$('.olcum .kim b').map(b => b.textContent), ['MASAUSTU', 'Galaxy-S24'])
  assert.equal($('.olcum .ilerleme').textContent, '3 / 5')
  assert.equal(dugum('Galaxy-S24').querySelector('.oynar').textContent, '182')
  await yolla({ live: { ...test, mbps: 190 } }); assert.ok($('.iz .cizgi'), 'ikinci örnekten sonra çizgi çizilir')
  assert.deepEqual($$('.dugum.soluk').length, $$('.dugum').length - 2)
  assert.equal($$('path.akis').length, 2)
  assert.deepEqual($$('path.akis').map(p => p.getAttribute('class')).sort(), ['akis cihaza', 'akis modeme'])
  await bas(dugme('Durdur')); assert.deepEqual(son(), { do: 'durdur' })
  // İlk kez ölçülen (henüz kaydı olmayan) cihazda ve doğrudan modemle ölçülen katılımcıda da canlı hız haritada görünür.
  await yolla({ state: { ...d, speeds: [], measurements: [], test, testsLeft: 1, testsDone: 0 } })
  await yolla({ live: { ...test, mbps: 145.4 } })
  assert.equal(dugum('Galaxy-S24').querySelector('.oynar').textContent, '145')
  const modemId = d.devices.find((c: any) => c.isGateway).id, lapId = d.devices.find((c: any) => c.name === 'LAPTOP-7QK2').id
  const modemTest = { fromId: lapId, toId: modemId, method: 'PingLoad', forward: true }
  await yolla({ state: { ...d, speeds: [], measurements: [], test: modemTest, testsLeft: 1, testsDone: 0 } })
  await yolla({ live: { ...modemTest, mbps: 285.1 } })
  assert.equal(dugum('LAPTOP-7QK2').querySelector('.oynar').textContent, '285')
  await yolla({ state: d }); assert.ok(!$('.olcum'))
})

test('modem paneli: parola yollanır, ekranda kalmaz; liste yapıştırılır', async () => {
  await bas(dugme('Modemden oku', '.eylemler'))
  assert.equal(w.document.activeElement.getAttribute('role'), 'dialog')
  const [ad, parola] = $$('.panel input')
  assert.equal(parola.type, 'password')
  await yaz(ad, 'admin'); await yaz(parola, 'gizli')
  $$('.panel form')[0].dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await bekle()
  assert.deepEqual(son(), { do: 'modemOku', id: 'keenetic', user: 'admin', password: 'gizli', remember: false })
  assert.equal($$('.panel input')[1].value, '')
  await yolla({ reply: { do: 'modemOku', ok: false, message: 'Kullanıcı adı ya da parola yanlış.' } })
  assert.match($('.panel [role=status]').textContent, /parola yanlış/)
  await yaz($('.panel textarea'), '192.168.1.21 LAN3')
  $$('.panel form')[1].dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await bekle()
  assert.deepEqual(son(), { do: 'yapistir', text: '192.168.1.21 LAN3' })
  await tus($('.panel'), 'Escape'); assert.ok(!$('.panel'))
  assert.ok(!$('.bildirim'), 'panelde görülen yanıt yeniden çıkmaz')
  await yolla({ reply: { do: 'olc', ok: false, message: 'Bu iki cihaz arasında ölçüm yapılamıyor.' } })
  assert.match($('.bildirim').textContent, /ölçüm yapılamıyor/)
})

test('cihaz katma paneli: kare kod, güvenlik duvarı', async () => {
  await yolla({ state: { ...veri('modem'), isWindows: true, firewallOpened: false } })
  await bas(dugme('Cihaz kat'))
  assert.ok($('.kareKod path').getAttribute('d').length > 500)
  assert.match($('.panel').textContent, /192\.168\.1\.10:8790/)
  await bas(dugme('İzin ver')); assert.deepEqual(son(), { do: 'guvenlikDuvari' })
  assert.ok(dugme('Onay bekleniyor').disabled)
  $('.ortu').dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true })); await bekle()
  assert.ok($('.panel'), 'dışına tıklamak paneli kapatmaz')
  await yolla({ reply: { do: 'guvenlikDuvari', ok: false, message: 'İzin verilmedi.' } })
  assert.match($('.adimlar [role=alert]').textContent, /İzin verilmedi/)
  await bas(dugme('Yeniden dene')); assert.deepEqual(son(), { do: 'guvenlikDuvari' })
  await yolla({ state: { ...veri('modem'), isWindows: true, firewallOpened: true } })
  await yolla({ reply: { do: 'guvenlikDuvari', ok: true, message: 'İzin verildi.' } })
  assert.match($('.adimlar li').textContent, /Windows izni verildi/)
  assert.match($('.adimlar li:last-child').textContent, /Galaxy-S24.*ölçüme hazır/)
  await tus($('.panel'), 'Escape'); assert.ok(!$('.panel'))
})

test('modem okunamıyorsa bağlantısı bilinmeyen cihazlar teker teker sorulur', async () => {
  const d = veri('tarama'), modem = d.devices.find((c: any) => c.isGateway)
  // Yalnızca modemi olan, modemi okunamayan ev; TV ile yazıcının bağlantısı bilinmiyor.
  const devices = d.devices.filter((c: any) => c.kind !== 'AccessPoint')
  const bilinmeyen = ['Salon TV', 'EPSON-L3250'].map(ad => devices.find((c: any) => c.name === ad).id)
  const links = d.links.filter((l: any) => devices.some((c: any) => c.id === l.deviceId))
    .map((l: any) => ({ ...l, parentId: modem.id, ...(bilinmeyen.includes(l.deviceId) ? { medium: 'Unknown', band: undefined, mediumCertainty: 'None' } : { mediumCertainty: 'Certain' }) }))
  await yolla({ state: { ...d, devices, links, extras: [], router: { need: 'None', remembered: false, canRemember: true, busy: false, matched: 0 } } })
  assert.match($('.ipucu').textContent, /Salon TV modeme nasıl bağlı\? 2 cihaz/)
  assert.ok(dugum('Salon TV').classList.contains('sorulan'))
  await bas(dugme('Wi-Fi ile', '.ipucu')); assert.deepEqual(son(), { do: 'bagla', id: bilinmeyen[0], to: modem.id, medium: 'Wifi' })
  await bas(dugme('Bilmiyorum', '.ipucu')); assert.match($('.ipucu').textContent, /EPSON-L3250 modeme nasıl bağlı\?/)
  await bas(dugme('Bilmiyorum', '.ipucu')); assert.match($('.ipucu').textContent, /2 cihazın bağlantısı tahmin/)
  await bas(dugum('Salon TV').querySelector('.ana'))
  await bas(dugme('Kabloyla', '.detay')); assert.deepEqual(son(), { do: 'bagla', id: bilinmeyen[0], to: modem.id, medium: 'Wired' })
  await tus(w.document.body, 'Escape')
})

test('ayarlar: tema seçimi, otomatik ölçüm ve yineleme', async () => {
  await bas($('[aria-label="Ayarlar"]'))
  await bas(dugme('Koyu', '.temaSec'))
  assert.equal($('meta[name="color-scheme"]').getAttribute('content'), 'dark')
  await bas(dugme('Açık', '.temaSec'))
  assert.equal($('meta[name="color-scheme"]').getAttribute('content'), 'light')
  await bas(dugme('Sistem', '.temaSec'))
  assert.equal($('meta[name="color-scheme"]').getAttribute('content'), 'light dark')
  await yaz($('.panel select'), '60'); assert.deepEqual(son(), { do: 'ayar', settings: { auto: true, repeatMinutes: 60 } })
  await bas($('.panel input[type=checkbox]')); assert.deepEqual(son(), { do: 'ayar', settings: { auto: false, repeatMinutes: 0 } })
  await tus($('.panel'), 'Escape')
})

test('tek ölçümde 0 / 0 yerine 1 / 1 görünür ve hız tablosunda modem sütunu canlı güncellenir', async () => {
  const d = veri('modem'), testVeri = { fromId: '04:42:1A:7C:22:10', toId: '8C:79:F5:10:AA:21', method: 'PingLoad', forward: true }
  await yolla({ state: { ...d, test: testVeri, testsLeft: 0, testsDone: 0 } })
  assert.equal($('.olcum .ilerleme').textContent, '1 / 1')
  await bas(dugme('Hız tablosu', '.sekmeler'))
  await yolla({ live: { ...testVeri, mbps: 94.2 } })
  const tv = $$('.hizTablosu tbody tr').find(r => r.querySelector('th').textContent === 'Salon TV')
  assert.match(tv.querySelector('td button').textContent, /94 Mbps/)
  assert.ok(tv.querySelector('td button').disabled)
  await bas(tv.querySelector('th button'))
  assert.ok($('.detay'))
  await tus(w.document.body, 'Escape')
  await bas(dugme('Harita', '.sekmeler'))
  await yolla({ state: d })
})

test('ipucu, çevrimdışı cihaz, sorun ve kapanış ekranları', async () => {
  const d = veri('tarama')
  await yolla({ state: d }); assert.match($('.ipucu').textContent, /cihazın bağlantısı tahmin/)
  const tv = d.devices.find((c: any) => c.name === 'Salon TV')
  await yolla({ state: { ...d, devices: d.devices.map((c: any) => c === tv ? { ...c, online: false, ping: undefined } : c) } })
  assert.ok(!dugum('Salon TV')); assert.match($('.cevrimdisi').textContent, /Salon TV/)
  await bas($('.cevrimdisi li button')); await bas(dugme('Bu cihazı listeden çıkar')); assert.deepEqual(son(), { do: 'unut', id: tv.id })
  await yolla({ state: { ...d, devices: [], links: [], speeds: [], measurements: [], peers: [], problem: 'Ağ bağlantısı yok' } })
  assert.match($('.bosHal').textContent, /Ağ bağlantısı yok/); await bas(dugme('Yeniden dene')); assert.deepEqual(son(), { do: 'tara' })
  kapali = true; soket.onclose(); await bekle(800)
  assert.match($('#kok').textContent, /Uygulama kapandı/)
})
