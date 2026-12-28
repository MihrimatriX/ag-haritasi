// Telefon ve tabletin açtığı sayfanın asıl betiğini (dist/katil.js) tarayıcı olmadan çalıştırır: sayfa öğeleri taklit,
// WebSocket Node'un kendisinin, WebRTC ise tarayıcılardakiyle aynı libwebrtc.   node sayfa.mjs <http://merkez:port> <ad>
import vm from 'node:vm'
import { createRequire } from 'node:module'
const wrtc = createRequire(import.meta.url)('@roamhq/wrtc')
const [adres, ad] = process.argv.slice(2)
const UA = {
  telefon: 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  tablet: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
}[ad]
const host = new URL(adres).host
const html = await (await fetch(adres + '/', { headers: { 'User-Agent': UA } })).text()
const js = await (await fetch(adres + '/katil.js')).text()
const ogeler = {}
for (const m of html.matchAll(/id="(\w+)"/g)) ogeler[m[1]] = { hidden: false, set textContent(t) { if (this.t !== t && m[1] !== 'hizSayi') console.log(`[${ad}] ${m[1]}: ${t}`); this.t = t }, get textContent() { return this.t } }
class WS extends WebSocket { constructor(u) { super(u, { headers: { Origin: 'http://' + host, 'User-Agent': UA } }) } }
const siniflar = new Set()
const window = { WebSocket: WS, RTCPeerConnection: wrtc.RTCPeerConnection, location: { host }, navigator: { userAgent: UA }, performance, setTimeout, clearTimeout, console,
  document: { getElementById: id => ogeler[id], body: { getAttribute: () => /data-sayfa="(\w+)"/.exec(html)[1], classList: { toggle: (c, v) => v ? siniflar.add(c) : siniflar.delete(c) } } } }
window.window = window
vm.runInNewContext(js, window)
