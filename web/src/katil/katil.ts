import './katil.css'
import { rtcIsi, wsIsi, type Calisan, type Is, type Isaret } from './isler.ts'

const bul = (id: string) => document.getElementById(id)!
const yaz = (id: string, t: string) => { bul(id).textContent = t }
const goster = (id: string, var_: boolean) => { bul(id).hidden = !var_ }
const sayi = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',')

if (document.body.getAttribute('data-sayfa') === 'program') program()
else tarayici()

function hiz(mbps: number | null) {
  goster('hiz', mbps !== null)
  document.body.classList.toggle('olcuyor', mbps !== null)
  if (mbps !== null) yaz('hizSayi', sayi(mbps))
}

function hal(sinif: 'bekliyor' | 'bagli' | 'kopuk') {
  document.body.classList.remove('hal-bekliyor', 'hal-bagli', 'hal-kopuk')
  document.body.classList.add('hal-' + sinif)
}

/** Telefon, tablet ve televizyonların açtığı sayfa. */
function tarayici() {
  const isler: { [no: number]: Calisan } = {}
  let ayrildi = false, sayac = 0
  let soket: WebSocket | null = null

  hal('bekliyor')
  if (/Windows NT/.test(navigator.userAgent)) goster('indir', true)
  bul('ayril').onclick = () => {
    ayrildi = !ayrildi
    yaz('ayril', ayrildi ? 'Yeniden katıl' : 'Ölçümden ayrıl')
    if (ayrildi) { if (soket) soket.close(); hal('kopuk'); durum('Ayrıldın', 'Bu cihaz artık ölçülmüyor.') } else { hal('bekliyor'); baglan() }
  }
  baglan()

  function durum(baslik: string, metin: string) { yaz('baslik', baslik); yaz('metin', metin) }

  function baglan() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://'
    const s = soket = new WebSocket(proto + location.host + '/katilim')
    let ret = false
    const yolla = (o: object) => { if (s.readyState === 1) s.send(JSON.stringify(o)) }
    s.onopen = () => yolla({ hello: { kind: 'Browser', rtc: typeof RTCPeerConnection === 'function' } })
    s.onmessage = e => {
      let m: { welcome?: { name: string; hubName: string }; refused?: string; order?: Is; rtc?: Isaret }
      try { m = JSON.parse(e.data as string) as typeof m } catch { return }
      if (m.refused) { ret = true; hal('kopuk'); durum('Katılamadı', m.refused); return }
      if (m.welcome) { hal('bagli'); durum('Katıldın', 'Bu cihaz haritada “' + m.welcome.name + '” olarak görünüyor. Ölçüm kendiliğinden başlar; bitene kadar bu sayfa ve ekran açık kalsın.'); return }
      if (m.rtc) { const c = isler[m.rtc.no]; if (c && c.isaret) c.isaret(m.rtc); return }
      if (m.order) isYap(m.order, yolla)
    }
    s.onclose = () => {
      for (const no of Object.keys(isler)) isler[+no].iptal()
      hiz(null)
      if (ayrildi || soket !== s) return
      hal('kopuk')
      if (!ret) durum('Bağlantı yok', 'Bilgisayardaki Ağ Haritası uygulaması açık mı? Açılınca kendiliğinden bağlanır.')
      setTimeout(() => { if (!ayrildi && soket === s) { hal('bekliyor'); baglan() } }, ret ? 10000 : 2500)
    }
  }

  function isYap(is: Is, yolla: (o: object) => void) {
    if (is.job === 'Cancel') { if (isler[is.no]) isler[is.no].iptal(); return }
    const canli = (mbps: number) => { hiz(mbps); yolla({ live: { no: is.no, mbps: Math.round(mbps * 10) / 10 } }) }
    let c: Calisan
    try {
      if (is.job === 'WsConnect') c = wsIsi(is, canli)
      else if (is.job === 'Rtc') c = rtcIsi(is, canli, s => yolla({ rtc: s }))
      else { yolla({ result: { no: is.no, error: 'Bu iş tarayıcıda yapılamıyor' } }); return }
    } catch { yolla({ result: { no: is.no, error: 'Tarayıcı bu ölçümü desteklemiyor' } }); return }
    isler[is.no] = c
    const benim = ++sayac
    hiz(0)
    yolla({ ready: is.no })
    c.bitis.then(r => {
      delete isler[is.no]
      yolla({ result: r })
      setTimeout(() => { if (benim === sayac) hiz(null) }, 900)
    })
  }
}

/** Öteki bilgisayarlarda çalışan programın kendi penceresi. */
function program() {
  let bitti = false
  hal('bekliyor')
  bul('ayril').onclick = () => {
    bitti = true
    fetch('/kapat', { method: 'POST' }).catch(() => {})
    hiz(null)
    hal('kopuk')
    yaz('baslik', 'Ayrıldın')
    yaz('metin', 'Program kapandı. Bu pencereyi kapatabilirsin.')
    goster('ayril', false)
  }
  const sor = () => {
    if (bitti) return
    fetch('/durum').then(r => r.json()).then((d: { connected: boolean; hub: string; name?: string; liveMbps?: number; error?: string }) => {
      if (bitti) return
      hal(d.connected ? 'bagli' : 'bekliyor')
      yaz('baslik', d.connected ? 'Katıldın' : 'Bağlanıyor')
      yaz('metin', d.connected ? 'Bu bilgisayar haritada “' + (d.name || '') + '” olarak görünüyor. Ölçümler bitene kadar pencere açık kalsın; kapatınca program da kapanır.' : d.error || d.hub + ' adresine bağlanılıyor.')
      hiz(d.liveMbps === undefined ? null : d.liveMbps)
    }).catch(() => { hal('kopuk'); yaz('baslik', 'Program kapandı'); yaz('metin', 'Bu pencereyi kapatabilirsin.'); hiz(null) })
    setTimeout(sor, 700)
  }
  sor()
}
