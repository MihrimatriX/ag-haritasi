import { adi, hizYaz, hizi, ortamAdi, ortamSinifi, TURLER, turu } from '../src/ui/bilgi.ts'
import type { Kayit } from './oynatici.ts'

/** Tanıtım sayfasındaki şekil: dış boru bildirilen bağlantı hızı, iç dolgu ölçülen hız, ikisi aynı ölçekte. */
export function borular({ durum: d }: Kayit): Record<string, string> {
  const hatlar = d.links.flatMap(l => {
    const c = d.devices.find(x => x.id === l.deviceId)!, h = hizi(d, c.id, null)
    return l.linkRateDown && h?.inen && !c.isSelf && turu(c) !== 'AccessPoint' ? [{ c, l, bildirilen: l.linkRateDown, inen: h.inen, kesin: h.inenKesin }] : []
  }).sort((a, b) => b.bildirilen - a.bildirilen)
  const kalin = (mbps: number) => (mbps * 0.09).toFixed(2)
  const satir = hatlar.map(({ c, l, bildirilen, inen, kesin }) => `
      <li class="${ortamSinifi(l.medium, l.band)}">
        <span class="boru" style="height:${kalin(bildirilen)}px"><span style="height:${kalin(inen)}px"></span></span>
        <p><b>${c.name ? adi(c) : TURLER[turu(c)]}</b><span>${ortamAdi(l.medium, l.band)}</span></p>
        <p><b>${kesin ? '' : 'en az '}${hizYaz(inen)} Mbps</b><span>Bildirilen ${Math.round(bildirilen)}</span></p>
      </li>`).join('')
  const fark = hatlar.filter(x => x.kesin).reduce((a, b) => b.bildirilen - b.inen > a.bildirilen - a.inen ? b : a)
  return {
    borular: satir,
    borubaslik: `Bağlantı ${Math.round(fark.bildirilen)} diyor, hattan ${hizYaz(fark.inen)} geçiyor`,
    cihazsayisi: String(d.devices.length),
    olcumsayisi: String(d.measurements.length),
  }
}
