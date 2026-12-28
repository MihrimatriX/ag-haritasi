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
const satir = (ad: string) => $$('.satir').find(x => x.querySelector('b').textContent === ad)
const son = () => giden.at(-1)

before(async () => { w.eval(`(()=>{${kod}})()`); await bekle(60) })
after(() => { assert.deepEqual(hatalar, []); w.close() })

test('ilk veri gelene kadar açılış, sonra bütün cihazlar', async () => {
  assert.match($('#kok').textContent, /Açılıyor/)
  await yolla({ state: veri('modem') })
  const d = veri('modem')
  assert.equal($$('.satir').length, d.devices.filter((c: any) => c.online && !c.isGateway).length)
  assert.equal($$('svg.demet .hat').length, $$('.satir').length)
  assert.match($('.modem').textContent, /Keenetic Hopper/)
})

test('kablolar birbirini kesmez ve satırına oturur', () => {
  const yollar = $$('svg.demet .hat path').map(p => p.getAttribute('d').match(/M([\d.]+) ([\d.]+)V([\d.]+)/).slice(1).map(Number))
  const [ana] = [yollar.filter(y => y[1] === yollar[0][1])]
  for (let i = 1; i < ana.length; i++) { assert.ok(ana[i][0] < ana[i - 1][0], 'sonraki kablo daha solda'); assert.ok(ana[i][2] > ana[i - 1][2], 've daha aşağı iniyor') }
  $$('.satir').forEach((s, i) => {
    const uc = $$('svg.demet .hat .uc')[i]
    const orta = Number(uc.getAttribute('y')) + Number(uc.getAttribute('height')) / 2
    assert.ok(Math.abs(orta - (parseFloat(s.style.top) + parseFloat(s.style.height) / 2)) < 0.6)
  })
})

test('sayılar ölçümden gelir; alt sınırlar "en az" ile yazılır', () => {
  const tv = satir('Salon TV'), lap = satir('LAPTOP-AFU'), yaz = satir('EPSON-L3250')
  assert.match(tv.querySelector('.sayi').textContent, /^en az 9\d$/)
  assert.match(lap.querySelector('.sayi').textContent, /^\d{3}$/)
  assert.match(yaz.textContent, /Ölçüme kapalı/)
  assert.equal(yaz.querySelectorAll('.sayi:not(.oran)').length, 0)
})

test('ayrıntı açılır, ad ve tür değişir, elle bağlanır', async () => {
  await bas(satir('Salon TV').querySelector('.ana'))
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

test('bakış noktası değişince o cihazla arasındaki hız gösterilir', async () => {
  const d = veri('modem'), lap = d.devices.find((c: any) => c.name === 'LAPTOP-AFU'), tel = d.devices.find((c: any) => c.name === 'Galaxy-S24')
  const o = d.measurements.find((m: any) => [m.fromId, m.toId].includes(lap.id) && [m.fromId, m.toId].includes(tel.id))
  await yaz($('#bakis'), lap.id)
  const beklenen = Math.round(o.toId === tel.id ? o.forwardMbps : o.backwardMbps)
  assert.equal(satir('Galaxy-S24').querySelector('.sayi').textContent, String(beklenen))
  assert.match(satir('LAPTOP-AFU').textContent, /buradan bakılıyor/)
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
  assert.match($('.suruyor').textContent, /MASAUSTU → Galaxy-S24182 Mbps/)
  assert.equal(satir('Galaxy-S24').querySelector('.sayi').textContent, '182')
  assert.equal($$('path.akis').length, 2)
  assert.deepEqual($$('path.akis').map(p => p.getAttribute('class')).sort(), ['akis asagi', 'akis yukari'])
  await bas(dugme('Durdur')); assert.deepEqual(son(), { do: 'durdur' })
  await yolla({ state: d }); assert.ok(!$('.suruyor'))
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
  await tus($('.panel'), 'Escape')
})

test('ayarlar: otomatik ölçüm ve yineleme', async () => {
  await bas($('[aria-label="Ayarlar"]'))
  await yaz($('.panel select'), '60'); assert.deepEqual(son(), { do: 'ayar', settings: { auto: true, repeatMinutes: 60 } })
  await bas($('.panel input[type=checkbox]')); assert.deepEqual(son(), { do: 'ayar', settings: { auto: false, repeatMinutes: 0 } })
  await tus($('.panel'), 'Escape')
})

test('ipucu, çevrimdışı cihaz, sorun ve kapanış ekranları', async () => {
  const d = veri('tarama')
  await yolla({ state: d }); assert.match($('.ipucu').textContent, /cihazın bağlantısı tahmin/)
  const tv = d.devices.find((c: any) => c.name === 'Salon TV')
  await yolla({ state: { ...d, devices: d.devices.map((c: any) => c === tv ? { ...c, online: false, ping: undefined } : c) } })
  assert.ok(!satir('Salon TV')); assert.match($('.cevrimdisi').textContent, /Salon TV/)
  await bas($('.cevrimdisi li button')); await bas(dugme('Bu cihazı listeden çıkar')); assert.deepEqual(son(), { do: 'unut', id: tv.id })
  await yolla({ state: { ...d, devices: [], links: [], speeds: [], measurements: [], peers: [], problem: 'Ağ bağlantısı yok' } })
  assert.match($('.bosHal').textContent, /Ağ bağlantısı yok/); await bas(dugme('Yeniden dene')); assert.deepEqual(son(), { do: 'tara' })
  kapali = true; soket.onclose(); await bekle(800)
  assert.match($('#kok').textContent, /Uygulama kapandı/)
})
