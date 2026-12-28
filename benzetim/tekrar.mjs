// Aynı çifti art arda ölçer.  node tekrar.mjs <url> <kez> <ipA> <ipB> [<ipA> <ipB>]...
const [url, kez, ...ip] = process.argv.slice(2); const u = new URL(url)
const r = await fetch(url, { redirect: 'manual' })
const ws = new WebSocket(`ws://${u.host}/ui`, { headers: { Cookie: r.headers.get('set-cookie').split(';')[0], Origin: u.origin } })
let son; const bekleyen = []
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.reply && !m.reply.ok) console.log(m.reply); if (m.state) { son = m.state; bekleyen.splice(0).forEach(f => f()) } }
const durum = async f => { while (!son || !f(son)) await new Promise(c => bekleyen.push(c)) }
await durum(s => !s.scan && !s.test && !s.testsLeft)
for (let i = 0; i < ip.length; i += 2) {
  const [a, b] = [ip[i], ip[i + 1]].map(x => son.devices.find(d => d.ip === '192.168.1.' + x)); const l = []
  for (let k = 0; k < kez; k++) {
    const once = son.testsDone
    ws.send(JSON.stringify({ do: 'olc', id: a.id, to: b.id }))
    await durum(s => s.test); await durum(s => !s.test && !s.testsLeft)
    const m = son.measurements.find(m => [m.fromId, m.toId].includes(a.id) && [m.fromId, m.toId].includes(b.id))
    l.push(`${m.forwardMbps}/${m.backwardMbps}${m.error ?? ''}`)
  }
  console.log(a.name, '>', b.name, l.join('  '))
}
process.exit(0)
