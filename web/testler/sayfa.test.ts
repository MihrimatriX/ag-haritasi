// Tanıtım sayfası: örneğin oynatıcısı kaydın dışına çıkmaz, şekildeki her sayı kayıttan gelir.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { borular } from '../sayfa/borular.ts'
import { Oynatici, type Kayit } from '../sayfa/oynatici.ts'

const oku = (yol: string) => readFileSync(new URL(yol, import.meta.url), 'utf8')
const kayit = JSON.parse(oku('../sayfa/ornek-ev.json')) as Kayit
const bekle = async (kosul: () => boolean) => { for (let i = 0; i < 2000 && !kosul(); i++) await new Promise(r => setTimeout(r, 5)); assert.ok(kosul()) }
const sirali = (d: Kayit['durum']) => [...d.measurements].map(m => JSON.stringify(m)).sort()

test('tur bitince bütün ölçümler kayıttakiyle aynıdır', async () => {
  const o = new Oynatici(kayit, 1000), anlik: number[] = []
  o.dinle(() => { const c = o.bak().canli; if (c) anlik.push(c.mbps) })
  o.yolla({ do: 'hepsiniOlc' })
  assert.equal(o.bak().durum.testsLeft, kayit.olcumler.length - 1)
  assert.ok(o.bak().durum.test)
  await bekle(() => !o.bak().durum.test)
  assert.deepEqual(sirali(o.bak().durum), sirali(kayit.durum))
  assert.deepEqual(o.bak().durum.speeds, kayit.durum.speeds)
  assert.deepEqual(new Set(anlik), new Set(kayit.olcumler.flatMap(x => x.akislar.flatMap(a => a.mbps))))
})

test('durdur hemen durdurur, olmayan ölçüm uydurulmaz', () => {
  const o = new Oynatici(kayit)
  o.yolla({ do: 'hepsiniOlc' }); o.yolla({ do: 'durdur' })
  assert.equal(o.bak().canli, null)
  assert.equal(o.bak().durum.test, undefined)
  assert.equal(o.bak().durum.testsLeft, 0)
  const yazici = kayit.durum.devices.find(c => c.name === 'EPSON-L3250')!, modem = kayit.durum.devices.find(c => c.isGateway)!
  o.yolla({ do: 'olc', id: yazici.id, to: modem.id })
  assert.equal(o.bak().durum.test, undefined)
  assert.match(o.bak().yanit!.message, /örnek kayıtta yok/)
})

test('elle düzeltme yalnızca o cihazı değiştirir, geri alınır', () => {
  const o = new Oynatici(kayit), ipad = kayit.durum.devices.find(c => c.name === 'iPad')!, tekrar = kayit.durum.devices.find(c => c.kind === 'AccessPoint' && !c.isGateway)!
  const hat = () => o.bak().durum.links.find(l => l.deviceId === ipad.id)!
  o.yolla({ do: 'ad', id: ipad.id, text: ' Salon tableti ' })
  assert.equal(o.bak().durum.devices.find(c => c.id === ipad.id)!.customName, 'Salon tableti')
  o.yolla({ do: 'bagla', id: ipad.id, to: tekrar.id, medium: 'Wifi', band: '5' })
  assert.equal(hat().parentId, tekrar.id)
  assert.equal(hat().linkRateDown, undefined)
  o.yolla({ do: 'bagla', id: ipad.id })
  assert.deepEqual(hat(), kayit.durum.links.find(l => l.deviceId === ipad.id))
})

test('örnek ne parola sorar ne adres verir', () => {
  const { durum: d } = new Oynatici(kayit).bak()
  assert.equal(d.joinUrl, undefined)
  assert.equal(d.router.need, 'None')
})

test('sayfadaki bütün boşlukları kayıt doldurur, kalınlıklar orantılıdır', () => {
  const parca = borular(kayit), bosluk = [...oku('../sayfa/index.html').matchAll(/<!--(\w+)-->/g)].map(m => m[1]!)
  assert.ok(bosluk.length >= 5)
  for (const ad of bosluk) assert.ok(parca[ad], ad)
  const satirlar = [...parca.borular!.matchAll(/height:([\d.]+)px"><span style="height:([\d.]+)px[\s\S]*?<b>(?:en az )?([\d.,]+) Mbps<\/b><span>Bildirilen (\d+)/g)]
  assert.equal(satirlar.length, parca.borular!.split('<li').length - 1)
  for (const [, dis, ic, hiz, bildirilen] of satirlar) {
    assert.ok(Math.abs(+dis! / +bildirilen! - 0.09) < 0.001)
    // Yazılan hız yuvarlanmıştır (15,4 yerine 15); kalınlık ondan en çok yuvarlama payı kadar ayrılır.
    const yazilan = +hiz!.replace(',', '.'), pay = hiz!.includes(',') ? 0.05 : 0.5
    assert.ok(Math.abs(+ic! - yazilan * 0.09) <= pay * 0.09 + 0.006, `${hiz} Mbps, ${ic} px`)
  }
})
