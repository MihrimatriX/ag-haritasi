// Tanıtım sayfasındaki örnek için sanal ağda bir tur ölçümü, anlık hızlarıyla birlikte kaydeder.
//   node kaydet.mjs <http://127.0.0.1:port/?k=..> <modem parolası> <cikti.json>
import { writeFileSync } from 'node:fs'
const [url, parola, cikti] = process.argv.slice(2)
const u = new URL(url)
const cerez = (await fetch(url, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0]
const ws = new WebSocket(`ws://${u.host}/ui`, { headers: { Cookie: cerez, Origin: u.origin } })
const yolla = k => ws.send(JSON.stringify(k))
let son, test = null, asama = 'bekle'
const olcumler = []
ws.onmessage = e => {
  const m = JSON.parse(e.data)
  if (m.state) {
    son = m.state
    const ayni = test && son.test && test.fromId === son.test.fromId && test.toId === son.test.toId
    if (asama === 'olc') {
      if (test && !ayni) { // Biten ölçümün sonucu ve ondan çıkan hat hızları.
        test.olcum = son.measurements.find(o => o.fromId === test.fromId && o.toId === test.toId)
        test.hizlar = son.speeds; olcumler.push(test); test = null
      }
      if (son.test && !test) test = { fromId: son.test.fromId, toId: son.test.toId, method: son.test.method, akislar: [] }
    }
  }
  if (m.live && test && m.live.fromId === test.fromId && m.live.toId === test.toId) {
    let a = test.akislar.at(-1)
    if (!a || a.ileri !== m.live.forward) test.akislar.push(a = { ileri: m.live.forward, mbps: [], t: [] })
    a.mbps.push(Math.round(m.live.mbps * 10) / 10); a.t.push(Math.round(performance.now()))
  }
  if (m.reply) console.log(m.reply.do, m.reply.message)
}
const bekle = async (kosul, sn) => { const s = Date.now(); while (!kosul()) { if (Date.now() - s > sn * 1000) throw new Error('zaman aşımı: ' + kosul); await new Promise(r => setTimeout(r, 200)) } }
await bekle(() => son?.scannedAt && !son.scan && son.peers.length >= 4, 60)
yolla({ do: 'durdur' }); yolla({ do: 'modemOku', id: 'keenetic', user: 'admin', password: parola })
await bekle(() => son.router.source && !son.router.busy && !son.test && !son.testsLeft, 30)
asama = 'olc'; yolla({ do: 'hepsiniOlc' })
await bekle(() => olcumler.length >= 13 && !son.test && !son.testsLeft, 180)
const aralik = olcumler.flatMap(o => o.akislar.flatMap(a => a.t.slice(1).map((x, i) => x - a.t[i])))
for (const o of olcumler) o.akislar = o.akislar.map(({ ileri, mbps }) => ({ ileri, mbps }))
writeFileSync(cikti, JSON.stringify({ durum: son, aralik: Math.round(aralik.reduce((a, b) => a + b, 0) / aralik.length), olcumler }))
console.log(olcumler.length, 'ölçüm,', olcumler.reduce((n, o) => n + o.akislar.reduce((k, a) => k + a.mbps.length, 0), 0), 'örnek, ortalama aralık', Math.round(aralik.reduce((a, b) => a + b, 0) / aralik.length), 'ms')
process.exit(0)
