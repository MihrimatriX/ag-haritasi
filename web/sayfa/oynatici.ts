import type { Canli, Durum, HatHizi, Komut, Olcum, Yanit, Yontem } from '../src/ui/tip.ts'

export interface Kayit {
  durum: Durum
  /** İki anlık hız arasındaki süre, ms. */
  aralik: number
  olcumler: { fromId: string; toId: string; method: Yontem; akislar: { ileri: boolean; mbps: number[] }[]; olcum: Olcum; hizlar: HatHizi[] }[]
}
type Goruntu = { durum: Durum; canli: Canli | null; yanit: (Yanit & { no: number }) | null }

/** Programın yerine geçer: sanal ağda kaydedilmiş ölçümleri aynı sırayla yeniden oynatır. Hiçbir ağa bağlanmaz, hiçbir şey saklamaz. */
export class Oynatici {
  private g: Goruntu
  private sira: Kayit['olcumler'] = []
  private zaman: ReturnType<typeof setTimeout> | undefined
  private no = 0
  private readonly dinleyenler = new Set<() => void>()
  private readonly kayit: Kayit
  private readonly hiz: number

  constructor(kayit: Kayit, hiz = 2) {
    this.kayit = kayit
    this.hiz = hiz
    // Örnekte ne modem parolası sorulur ne de başkasının ağında işe yaramayacak bir adres gösterilir.
    const { nextRepeat: _, joinUrl: __, ...durum } = kayit.durum
    this.g = { durum: { ...durum, testsLeft: 0, testsDone: 0, router: { ...durum.router, need: 'None', hint: undefined } }, canli: null, yanit: null }
  }

  bak = () => this.g
  dinle = (f: () => void) => { this.dinleyenler.add(f); return () => { this.dinleyenler.delete(f) } }

  yolla = (k: Komut) => {
    const id = k.id as string
    switch (k.do) {
      case 'hepsiniOlc': this.basla(this.kayit.olcumler); break
      case 'olc': {
        const o = this.kayit.olcumler.find(x => (x.fromId === id && x.toId === k.to) || (x.fromId === k.to && x.toId === id))
        if (o) this.basla([o]); else this.soyle(k.do, 'Bu iki cihazın ölçümü örnek kayıtta yok. Programda bu düğme ölçümü başlatır.')
        break
      }
      case 'durdur': this.bitir(); break
      case 'ad': this.cihaz(id, { customName: (k.text as string).trim() || undefined }); break
      case 'tur': this.cihaz(id, { customKind: k.kind as Durum['devices'][number]['kind'] }); break
      case 'bagla': this.durum({
        links: this.g.durum.links.map(l => l.deviceId !== id ? l
          : k.to === undefined ? this.kayit.durum.links.find(x => x.deviceId === id)!
          : { ...l, parentId: k.to as string, parentCertainty: 'Manual', medium: k.medium as typeof l.medium, band: k.band as string | undefined, mediumCertainty: 'Manual', port: undefined, linkRateDown: undefined, linkRateUp: undefined, signalDbm: undefined, ssid: undefined, reasons: ['Elle seçildi'] }),
      }); break
      case 'ayar': this.durum({ settings: k.settings as Durum['settings'] }); break
      default: this.soyle(k.do, 'Bu sayfa bir örnek. Bu düğme, programı kendi evinde açınca çalışır.')
    }
  }

  private basla(sira: Kayit['olcumler']) {
    clearTimeout(this.zaman)
    this.sira = [...sira]
    this.durum({ testsDone: 0, testsLeft: sira.length })
    this.sonraki()
  }

  private sonraki() {
    const o = this.sira.shift()
    if (!o) { this.bitir(); return }
    const ornekler = o.akislar.flatMap(a => a.mbps.map(mbps => ({ fromId: o.fromId, toId: o.toId, forward: a.ileri, mbps })))
    const adim = (i: number) => {
      const c = ornekler[i]
      if (c) {
        this.yaz({ canli: c, durum: { ...this.g.durum, testsLeft: this.sira.length + 1, test: { fromId: o.fromId, toId: o.toId, method: o.method, forward: c.forward } } })
        this.zaman = setTimeout(adim, this.kayit.aralik / this.hiz, i + 1)
        return
      }
      this.yaz({ canli: null, durum: { ...this.g.durum, test: undefined, testsDone: this.g.durum.testsDone + 1, speeds: o.hizlar, measurements: [...this.g.durum.measurements.filter(m => m.fromId !== o.fromId || m.toId !== o.toId), o.olcum] } })
      this.sonraki()
    }
    adim(0)
  }

  private bitir() {
    clearTimeout(this.zaman)
    this.sira = []
    this.yaz({ canli: null, durum: { ...this.g.durum, test: undefined, testsLeft: 0, testsDone: 0 } })
  }

  private cihaz(id: string, ek: Partial<Durum['devices'][number]>) { this.durum({ devices: this.g.durum.devices.map(c => c.id === id ? { ...c, ...ek } : c) }) }
  private durum(ek: Partial<Durum>) { this.yaz({ durum: { ...this.g.durum, ...ek } }) }
  private soyle(is: string, message: string) { this.yaz({ yanit: { do: is, ok: true, message, no: ++this.no } }) }
  private yaz(ek: Partial<Goruntu>) { this.g = { ...this.g, ...ek }; this.dinleyenler.forEach(f => f()) }
}
