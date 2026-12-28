// Arayüzün konuştuğu kapıdan bağlanır.  node izle.mjs <http://127.0.0.1:port/?k=..> [komut json] ... [--bekle] [--yaz dosya]
import { writeFileSync } from 'node:fs'
const [url, ...is] = process.argv.slice(2)
const u = new URL(url)
const r = await fetch(url, { redirect: 'manual' })
const cerez = r.headers.get('set-cookie').split(';')[0]
const ws = new WebSocket(`ws://${u.host}/ui`, { headers: { Cookie: cerez, Origin: u.origin } })
let son, sus = 0
const komut = is.filter(x => x.startsWith('{')), yaz = is.includes('--yaz') && is[is.indexOf('--yaz') + 1]
ws.onopen = () => komut.forEach(k => ws.send(k))
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.state) son = m.state; if (m.reply) console.log('yanıt', m.reply); if (process.env.AYRINTI && m.live) console.log(m.live) }
ws.onclose = () => { console.log('kapandı'); process.exit(1) }
const bas = Date.now()
const z = setInterval(() => {
  if (!son) return
  sus = son.scan || son.test || son.testsLeft || son.router.busy ? 0 : sus + 1
  if (!(is.includes('--bekle') ? sus > 8 : Date.now() - bas > 1500) && Date.now() - bas < 240e3) return
  clearInterval(z); if (yaz) writeFileSync(yaz, JSON.stringify(son, null, 1)); yazdir(son); process.exit(0)
}, 250)
function yazdir(s) {
  const ad = id => { const d = s.devices.find(x => x.id === id); return d ? d.customName ?? d.name ?? d.ip : s.extras.find(x => x.id === id)?.name ?? id }
  console.log(s.cidr, s.problem ?? '', 'okuyucu:', s.router.readerName, s.router.source ?? '', s.router.matched, 'süre', Math.round((Date.now() - bas) / 1000))
  for (const d of s.devices) { const l = s.links.find(x => x.deviceId === d.id); console.log(`${d.ip.padEnd(13)} ${ad(d.id).padEnd(16)} ${d.kind.padEnd(11)} ${(d.vendor ?? '-').padEnd(12)} ${l ? `${l.medium} ${l.band ?? ''} [${l.mediumCertainty}] -> ${ad(l.parentId)} [${l.parentCertainty}] ${l.linkRateDown ?? ''} | ${l.reasons.join('; ')}` : ''}`) }
  for (const m of s.measurements) console.log(`${ad(m.fromId)} > ${ad(m.toId)}`.padEnd(34), m.method.padEnd(9), '→', m.forwardMbps ?? '-', '←', m.backwardMbps ?? '-', m.lossPercent != null ? `kayıp ${m.lossPercent}%` : '', m.error ?? '', m.note ?? '')
  for (const x of s.speeds) console.log('hat', ad(x.deviceId), `↓${x.down ?? '-'}${x.downExact ? '' : '+'} ↑${x.up ?? '-'}${x.upExact ? '' : '+'}`)
}
