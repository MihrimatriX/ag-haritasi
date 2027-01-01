import { gurultu, Olcer, Tampon } from './olcer.ts'

export interface Is {
  no: number
  job: 'WsConnect' | 'Rtc' | 'Cancel' | string
  ip?: string
  port?: number
  token?: string
  send?: boolean
  seconds?: number
  offer?: boolean
}
export interface Isaret { no: number; sdp?: string; type?: RTCSdpType; candidate?: string; mid?: string }
export interface Sonuc { no: number; mbps?: number; error?: string }

const ISINMA = 1
const YOL = 3
const PARCA = 64 * 1024
const veri = gurultu(PARCA)

/** Süren bir iş: iptal edilebilir. */
export interface Calisan { bitis: Promise<Sonuc>; iptal(): void; isaret?(s: Isaret): void }

const boy = (d: unknown) => d instanceof ArrayBuffer ? d.byteLength : typeof Blob !== 'undefined' && d instanceof Blob ? d.size : 0

export function wsIsi(is: Is, canli: (mbps: number) => void): Calisan {
  const sure = is.seconds || 3
  const yollar: WebSocket[] = []
  let kapat = () => {}
  const bitis = new Promise<Sonuc>(coz => {
    const olcer = new Olcer(ISINMA, sure, canli)
    let acik = 0, kapali = 0, bas = 0, bitti = false
    const son = (s: Sonuc) => {
      if (bitti) return
      bitti = true
      clearTimeout(sinir)
      yollar.forEach(w => { try { w.close() } catch { /* zaten kapalı */ } })
      coz(s)
    }
    kapat = () => son({ no: is.no, error: 'Durduruldu' })
    const sinir = setTimeout(() => son(is.send && acik ? { no: is.no } : sonucla()), (ISINMA + sure + 6) * 1000)
    const sonucla = (): Sonuc => {
      const m = olcer.sonuc()
      return m === null ? { no: is.no, error: acik ? 'Veri akmadı' : 'Bağlanılamadı. Güvenlik duvarı engelliyor olabilir.' } : { no: is.no, mbps: m }
    }
    for (let i = 0; i < YOL; i++) {
      const w = new WebSocket('ws://' + is.ip + ':' + is.port + '/hiz?k=' + is.token)
      w.binaryType = 'arraybuffer'
      yollar.push(w)
      w.onopen = () => {
        acik++
        if (!bas) bas = performance.now()
        if (is.send) yolla(w)
      }
      w.onmessage = e => {
        olcer.ekle(boy(e.data))
        if (olcer.bitti) son(sonucla())
      }
      w.onclose = () => { if (++kapali === YOL) son(is.send && acik ? { no: is.no } : sonucla()) }
    }
    function yolla(w: WebSocket) {
      const tampon = new Tampon()
      const don = () => {
        if (bitti || w.readyState !== 1) return
        if (performance.now() - bas > (ISINMA + sure + 0.4) * 1000) { w.close(); return }
        const n = tampon.bosluk(w.bufferedAmount)
        for (let k = n; k > 0; k -= PARCA) w.send(veri)
        setTimeout(don, n > 0 ? 0 : 4)
      }
      don()
    }
  })
  return { bitis, iptal: () => kapat() }
}

export function rtcIsi(is: Is, canli: (mbps: number) => void, isaretle: (s: Isaret) => void): Calisan {
  const sure = is.seconds || 3
  const pc = new RTCPeerConnection({ iceServers: [] })
  const bekleyen: Isaret[] = []
  let kapat = () => {}
  const olcer = new Olcer(ISINMA, sure, canli)
  const bitis = new Promise<Sonuc>(coz => {
    let bitti = false, acildi = false
    const son = (s: Sonuc) => {
      if (bitti) return
      bitti = true
      clearTimeout(sinir)
      setTimeout(() => pc.close(), 200)
      coz(s)
    }
    kapat = () => son({ no: is.no, error: 'Durduruldu' })
    const sinir = setTimeout(() => son(acildi ? sonucla() : { no: is.no, error: 'İki cihaz birbirine doğrudan ulaşamadı' }), (ISINMA + sure + 9) * 1000)
    const sonucla = (): Sonuc => {
      if (is.send) return { no: is.no }
      const m = olcer.sonuc()
      return m === null ? { no: is.no, error: 'Veri akmadı' } : { no: is.no, mbps: m }
    }
    pc.onicecandidate = e => { if (e.candidate && e.candidate.candidate) isaretle({ no: is.no, candidate: e.candidate.candidate, mid: e.candidate.sdpMid || '0' }) }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') son({ no: is.no, error: 'İki cihaz birbirine doğrudan ulaşamadı' }) }
    const kur = (k: RTCDataChannel) => {
      k.binaryType = 'arraybuffer'
      k.onmessage = e => { olcer.ekle(boy(e.data)); if (olcer.bitti) { son(sonucla()); k.close() } }
      k.onclose = () => son(sonucla())
      const ac = () => {
        acildi = true
        if (!is.send) return
        const bas = performance.now()
        const tampon = new Tampon()
        const don = () => {
          if (bitti || k.readyState !== 'open') return
          if (performance.now() - bas > (ISINMA + sure + 0.4) * 1000) { setTimeout(() => son(sonucla()), 500); return }
          const n = Math.min(tampon.bosluk(k.bufferedAmount), 1024 * 1024)
          try { for (let j = n; j > 0; j -= PARCA) k.send(veri) } catch { /* tampon dolu, sonraki turda */ }
          setTimeout(don, n > 0 ? 0 : 6)
        }
        don()
      }
      if (k.readyState === 'open') ac(); else k.onopen = ac
    }
    if (is.offer) {
      kur(pc.createDataChannel('hiz', { ordered: true }))
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => isaretle({ no: is.no, sdp: pc.localDescription!.sdp, type: 'offer' }))
        .catch(() => son({ no: is.no, error: 'Tarayıcı bağlantı kuramadı' }))
    } else pc.ondatachannel = e => kur(e.channel)
  })

  const isaret = (s: Isaret) => {
    if (s.sdp && s.type) {
      pc.setRemoteDescription({ type: s.type, sdp: s.sdp }).then(() => {
        bekleyen.splice(0).forEach(aday)
        if (s.type === 'offer') return pc.createAnswer().then(a => pc.setLocalDescription(a)).then(() => isaretle({ no: is.no, sdp: pc.localDescription!.sdp, type: 'answer' }))
      }).catch(() => { /* süre sınırı sonucu bildirir */ })
    } else if (s.candidate) { if (pc.remoteDescription) aday(s); else bekleyen.push(s) }
  }
  const aday = (s: Isaret) => { pc.addIceCandidate({ candidate: s.candidate, sdpMid: s.mid }).catch(() => { /* çözülemeyen aday */ }) }
  return { bitis, iptal: () => kapat(), isaret }
}
