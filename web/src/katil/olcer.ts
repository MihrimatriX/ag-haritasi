/** Alınan baytları 100 ms'lik dilimlere yazar; ısınma süresini atar. Merkezdeki FlowMeter ile aynı hesap. */
export class Olcer {
  private dilim: number[] = []
  private bas: number | null = null
  private sonCanli = 0

  private isinma: number
  private sure: number
  private canli?: (mbps: number) => void
  private simdi: () => number

  constructor(isinma: number, sure: number, canli?: (mbps: number) => void, simdi: () => number = () => performance.now()) {
    this.isinma = isinma
    this.sure = sure
    this.canli = canli
    this.simdi = simdi
  }

  ekle(bayt: number) {
    if (bayt <= 0) return
    const t = this.simdi()
    if (this.bas === null) this.bas = t
    const i = Math.max(0, Math.floor((t - this.bas) / 100))
    this.dilim[i] = (this.dilim[i] || 0) + bayt
    if (this.canli && i > this.sonCanli + 1) {
      this.sonCanli = i
      const a = Math.max(0, i - 5)
      this.canli((this.topla(a, i) * 8) / ((i - a) * 0.1) / 1e6)
    }
  }

  get bitti() {
    return this.bas !== null && this.simdi() - this.bas >= (this.isinma + this.sure) * 1000
  }

  sonuc(): number | null {
    if (this.bas === null) return null
    const a = Math.round(this.isinma * 10)
    let b = a + Math.round(this.sure * 10)
    while (b > a + 5 && !this.dilim[b - 1]) b--
    const t = this.topla(a, b)
    if (b - a < 5 || t === 0) return null
    return Math.round((t * 8) / ((b - a) * 0.1) / 1e5) / 10
  }

  private topla(a: number, b: number) {
    let s = 0
    for (let i = a; i < b; i++) s += this.dilim[i] || 0
    return s
  }
}

/**
 * Yollama tamponunu hatta göre ayarlar. Yavaş hatta büyük tampon, ölçüm bittikten sonra da saniyelerce akar ve sonraki ölçümü bozar;
 * hızlı hatta küçük tampon hızı keser. Tampon bir turda tümüyle boşalıyorsa iki katına çıkar.
 */
export class Tampon {
  hedef = 128 * 1024
  private dolduruldu = false
  bosluk(bekleyen: number): number {
    if (this.dolduruldu && bekleyen === 0 && this.hedef < 4 * 1024 * 1024) this.hedef *= 2
    this.dolduruldu = true
    return Math.max(0, this.hedef - bekleyen)
  }
}

export function gurultu(bayt: number): ArrayBuffer {
  const b = new Uint8Array(bayt)
  let x = 42
  for (let i = 0; i < bayt; i++) {
    x = (x * 1103515245 + 12345) & 0x7fffffff
    b[i] = x >> 16
  }
  return b.buffer
}
