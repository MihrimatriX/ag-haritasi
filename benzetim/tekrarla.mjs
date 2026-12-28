// Ayarları ve otomatik tekrarı dener: 1 dakikaya kurar, durdurur, kendiliğinden başlamasını bekler; sonra otomatik ölçümü kapatır.
// node tekrarla.mjs <url>
const [url] = process.argv.slice(2); const u = new URL(url)
const r = await fetch(url, { redirect: 'manual' })
const ws = new WebSocket(`ws://${u.host}/ui`, { headers: { Cookie: r.headers.get('set-cookie').split(';')[0], Origin: u.origin } })
let son; const bek = []; const t0 = Date.now(), an = () => ((Date.now() - t0) / 1000).toFixed(1) + ' sn'
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.reply) console.log('yanıt', m.reply); if (m.state) { son = m.state; bek.splice(0).forEach(f => f()) } }
const durum = async (f, s = 110) => { const b = Date.now(); while (!son || !f(son)) { if (Date.now() - b > s * 1e3) throw new Error('süre doldu'); await Promise.race([new Promise(c => bek.push(c)), new Promise(c => setTimeout(c, 1000))]) } }
const yolla = o => ws.send(JSON.stringify(o))
await durum(s => !s.scan && s.test); console.log(an(), 'taramadan sonra ölçüm kendiliğinden başladı; kalan', son.testsLeft)
yolla({ do: 'ayar', settings: { ...son.settings, auto: true, repeatMinutes: 1 } }); await durum(s => s.settings.repeatMinutes === 1 && s.nextRepeat)
yolla({ do: 'durdur' }); await durum(s => !s.test && !s.testsLeft); console.log(an(), 'durduruldu; sonraki', son.nextRepeat)
yolla({ do: 'olc', id: 'yok', to: 'yok2' }); yolla({ do: 'modemOku', id: 'keenetic', user: 'admin', password: 'yanlis' }); yolla({ do: 'yapistir', text: 'merhaba' })
await durum(s => s.test, 100); console.log(an(), 'yeniden kendiliğinden başladı; kalan', son.testsLeft)
yolla({ do: 'ayar', settings: { ...son.settings, auto: false } }); await durum(s => !s.settings.auto && !s.nextRepeat); yolla({ do: 'durdur' }); await durum(s => !s.test && !s.testsLeft)
console.log(an(), 'otomatik kapalı, tekrar:', son.nextRepeat ?? 'yok'); process.exit(0)
