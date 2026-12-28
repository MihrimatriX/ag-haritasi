// Sanal cihazların ağda söyledikleri: modem (Keenetic arayüzü, DNS, UPnP), TV, NAS, yazıcı, kamera, tekrarlayıcı.
import dgram from 'node:dgram'
import http from 'node:http'
import net from 'node:net'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

const ben = process.argv[2]
const ag = JSON.parse(readFileSync(new URL('./ag.json', import.meta.url)))
const c = ag.cihazlar.find(x => x.ad === ben)
const ip = `${ag.ag}.${c.ip}`
const adlar = { 10: 'MASAUSTU', 12: 'DiskStation', 21: 'Samsung-TV', 30: 'LAPTOP-7QK2', 31: 'Galaxy-S24', 32: 'iPad', 40: 'RE450', 41: 'ipcam-giris', 50: 'EPSON-L3250' }

function ad(n) { const b = []; for (const p of n.split('.').filter(Boolean)) { b.push(Buffer.byteLength(p), ...Buffer.from(p)) } return Buffer.from([...b, 0]) }
function oku(b, i) { const p = []; while (b[i]) { p.push(b.toString('utf8', i + 1, i + 1 + b[i])); i += b[i] + 1 } return [p.join('.'), i + 1] }
function kayit(n, tur, veri) { const h = Buffer.alloc(10); h.writeUInt16BE(tur, 0); h.writeUInt16BE(1, 2); h.writeUInt32BE(120, 4); h.writeUInt16BE(veri.length, 8); return Buffer.concat([ad(n), h, veri]) }
function yanit(id, soru, kayitlar) { const h = Buffer.alloc(12); h.writeUInt16BE(id, 0); h.writeUInt16BE(0x8400, 2); h.writeUInt16BE(soru ? 1 : 0, 4); h.writeUInt16BE(kayitlar.length, 6); return Buffer.concat([h, soru ?? Buffer.alloc(0), ...kayitlar]) }

function mdns(host, hizmetler, txt = []) {
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true })
  s.on('message', (b, r) => {
    let i = 12; const k = []
    for (let n = b.readUInt16BE(4); n-- > 0;) {
      const [q, son] = oku(b, i); i = son + 4
      if (q === '_services._dns-sd._udp.local') for (const h of hizmetler) k.push(kayit(q, 12, ad(h + '.local')))
      else if (hizmetler.includes(q.replace(/\.local$/, ''))) { k.push(kayit(q, 12, ad(`${host}.${q}`))); if (txt.length) k.push(kayit(`${host}.${q}`, 16, Buffer.concat(txt.map(t => Buffer.from([t.length, ...Buffer.from(t)]))))) }
      else if (q === ip.split('.').reverse().join('.') + '.in-addr.arpa') k.push(kayit(q, 12, ad(host + '.local')))
    }
    if (k.length) s.send(yanit(0, null, k), r.port, r.address)
  })
  s.bind(5353, () => s.addMembership('224.0.0.251', ip))
}

function upnp(tur, adi, yapan, model, port = 49152) {
  http.createServer((_, r) => r.end(`<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>${tur}</deviceType><friendlyName>${adi}</friendlyName><manufacturer>${yapan}</manufacturer><modelName>${model}</modelName></device></root>`)).listen(port)
  const s = dgram.createSocket({ type: 'udp4', reuseAddr: true })
  s.on('message', (b, r) => { if (b.toString().startsWith('M-SEARCH')) setTimeout(() => s.send(`HTTP/1.1 200 OK\r\nST: ${tur}\r\nLOCATION: http://${ip}:${port}/d.xml\r\nUSN: uuid:1::${tur}\r\n\r\n`, r.port, r.address), Math.random() * 300) })
  s.bind(1900, () => s.addMembership('239.255.255.250', ip))
}

const kapi = p => net.createServer(s => { s.on('error', () => {}); s.end() }).listen(p)
const sayfa = (baslik) => http.createServer((_, r) => r.end(`<title>${baslik}</title>`)).listen(80)

if (ben === 'modem') {
  // Ters DNS: DHCP'de verilen adlar.
  const d = dgram.createSocket('udp4')
  d.on('message', (b, r) => { const [q, i] = oku(b, 12); const n = +q.split('.')[0]; const soru = b.subarray(12, i + 4); d.send(yanit(b.readUInt16BE(0), soru, adlar[n] && q.endsWith('in-addr.arpa') ? [kayit(q, 12, ad(adlar[n] + '.lan'))] : []), r.port, r.address) })
  d.bind(53)
  upnp('urn:schemas-upnp-org:device:InternetGatewayDevice:1', 'Keenetic Hopper', 'Keenetic', 'Hopper (KN-3810)', 1900)
  keenetic()
} else if (ben === 'tv') { mdns('Samsung', ['_airplay._tcp', '_androidtvremote2._tcp']); upnp('urn:schemas-upnp-org:device:MediaRenderer:1', 'Salon TV', 'Samsung Electronics', 'QE55Q70C') }
else if (ben === 'nas') { sayfa('DiskStation - Synology NAS'); kapi(445); kapi(5000); mdns('DiskStation', ['_smb._tcp', '_workstation._tcp']) }
else if (ben === 'yazici') { kapi(9100); kapi(631); sayfa('EPSON L3250 Series'); mdns('EPSON L3250 Series', ['_ipp._tcp', '_printer._tcp'], ['ty=EPSON L3250 Series']) }
else if (ben === 'kamera') { kapi(554); sayfa('IP Camera') }
else if (ben === 'tekrar') sayfa('TP-Link RE450 Range Extender')
else if (ben === 'tablet') mdns('iPad', ['_companion-link._tcp'])
else if (ben === 'telefon') mdns('Android', [])
else kapi(6053)

/** Keenetic'in kendi arayüzünün kullandığı adresler; alan adları açık kaynak istemcilerden alındı. Parola: deneme123 */
function keenetic() {
  const oturum = new Set(); let soru = ''
  const f = (ad_, ek) => { const x = ag.cihazlar.find(y => y.ad === ad_); return { mac: x.mac, via: x.mac, ip: `${ag.ag}.${x.ip}`, hostname: adlar[x.ip] ?? '', name: '', active: true, link: 'up', ...ek } }
  const g = { ssid: 'Ev', ap: 'WifiMaster1/AccessPoint0' }, d = { ssid: 'Ev', ap: 'WifiMaster0/AccessPoint0' }
  const host = [f('masaustu', { speed: 1000, port: '1', duplex: true }), f('nas', { speed: 1000, port: '2', duplex: true }), f('tv', { speed: 100, port: '3', duplex: true }),
    f('laptop', { ...g, txrate: 866, rssi: -52 }), f('telefon', { ...g, txrate: 573, rssi: -58 }), f('tekrar', { ...g, txrate: 433, rssi: -61 }),
    f('tablet', { ...d, txrate: 144, rssi: -63 }), f('yazici', { ...d, txrate: 72, rssi: -55 }), f('priz', { ...d, txrate: 54, rssi: -67 })]
  http.createServer((q, r) => {
    const acik = oturum.has(/s=(\w+)/.exec(q.headers.cookie ?? '')?.[1])
    const json = o => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify(o)) }
    if (q.url === '/auth' && q.method === 'POST') {
      let b = ''; q.on('data', x => b += x).on('end', () => {
        const { login, password } = JSON.parse(b)
        const dogru = createHash('sha256').update(soru + createHash('md5').update(`${login}:Keenetic Hopper:deneme123`).digest('hex')).digest('hex')
        if (password !== dogru) { r.statusCode = 401; r.end(); return }
        const s = randomBytes(8).toString('hex'); oturum.add(s); r.setHeader('Set-Cookie', `s=${s}; Path=/; HttpOnly`); r.end()
      }); return
    }
    if (q.url === '/') { r.end('<title>Keenetic Web Interface</title>'); return }
    if (!acik) { soru = randomBytes(16).toString('hex'); r.statusCode = 401; r.setHeader('X-NDM-Realm', 'Keenetic Hopper'); r.setHeader('X-NDM-Challenge', soru); r.end(); return }
    if (q.url === '/auth') r.end()
    else if (q.url === '/rci/show/ip/hotspot') json({ host })
    else if (q.url === '/rci/show/interface') json({ WifiMaster0: { type: 'WifiMaster', band: '2.4 GHz' }, WifiMaster1: { type: 'WifiMaster', band: '5 GHz' } })
    else if (q.url === '/rci/show/version') json({ model: 'Hopper (KN-3810)' })
    else { r.statusCode = 404; r.end() }
  }).listen(80)
}
process.on('uncaughtException', e => console.error(ben, e))
