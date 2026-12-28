// node --test araclar/surum.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { coz, gecmis, notlar, sonraki } from './surum.mjs'

const c = (...konular) => konular.map(konu => ({ konu }))

test('her commit sürümü artırır; önek kaçıncı sayının artacağını seçer', () => {
  assert.equal(sonraki('v1.4.2', []), '1.4.2')
  assert.equal(sonraki('v1.4.2', c('Modem okuyucusunda yazım hatası')), '1.4.3')
  assert.equal(sonraki('v1.4.2', c('düzeltme: tarama takılıyordu', 'belge: README')), '1.4.3')
  assert.equal(sonraki('v1.4.2', c('düzeltme: a', 'yeni: b')), '1.5.0')
  assert.equal(sonraki('v1.4.2', c('feat(harita): b')), '1.5.0')
  assert.equal(sonraki('v1.4.2', c('Büyük: ayar dosyası değişti')), '2.0.0')
  assert.equal(sonraki('v1.4.2', c('feat!: b', 'yeni: c')), '2.0.0')
  assert.equal(sonraki('v1.4.2', [{ konu: 'yeni: a', govde: 'açıklama\n\nBREAKING CHANGE: eski ayarlar okunmaz' }]), '2.0.0')
  assert.equal(sonraki('v1.9.9', c('x')), '1.9.10')
})

test('başlık temizlenir; tanınmayan önek olduğu gibi kalır', () => {
  assert.deepEqual(coz({ konu: 'yeni: izleme penceresi' }), { adim: 'yeni', bolum: 'Yenilikler', baslik: 'İzleme penceresi' })
  assert.equal(coz({ konu: 'Ağ Haritası 1.0.0: tarama' }).baslik, 'Ağ Haritası 1.0.0: tarama')
  assert.equal(coz({ konu: 'Keenetic: port okuma' }).baslik, 'Keenetic: port okuma')
  assert.equal(notlar(c('düzeltme: b', 'yeni: a')), '## Yenilikler\n\n- A\n\n## Düzeltmeler\n\n- B\n')
})

test('gerçek depoda son sürümden bu yana gelenler sayılır', () => {
  const d = mkdtempSync(join(tmpdir(), 'surum-'))
  const git = (...a) => execFileSync('git', ['-C', d, '-c', 'user.name=x', '-c', 'user.email=x@example.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { stdio: 'pipe' })
  let ilk
  const surum = () => { const { son, commitler } = gecmis(d, ilk); return sonraki(son, commitler) }
  const commit = m => git('commit', '--allow-empty', '-m', m)
  try {
    git('init', '-b', 'main'); commit('ilk')
    ilk = { son: 'v1.0.0', commit: git('rev-parse', 'HEAD').toString().trim() }; assert.equal(surum(), '1.0.0')
    commit('düzeltme: a'); assert.equal(surum(), '1.0.1')
    git('switch', '-c', 'dal'); commit('yeni: b'); git('switch', 'main')
    git('merge', '--no-ff', '-m', 'Merge pull request #1', 'dal'); assert.equal(surum(), '1.1.0')
    assert.equal(notlar(gecmis(d, ilk).commitler), '## Yenilikler\n\n- B\n\n## Düzeltmeler\n\n- A\n')
    git('tag', 'v1.1.0'); git('tag', 'v1.0.9'); git('tag', 'vesaire'); commit('c'); assert.equal(surum(), '1.1.1')
    git('tag', 'v1.10.0'); commit('d'); assert.equal(surum(), '1.10.1')
  } finally { rmSync(d, { recursive: true }) }
})
