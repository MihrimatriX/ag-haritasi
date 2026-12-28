// Sürümü git geçmişinden çıkarır; hiçbir dosyaya elle sürüm yazılmaz.
//   node araclar/surum.mjs            sıradaki sürüm (HEAD zaten etiketliyse o sürüm)
//   node araclar/surum.mjs --notlar   son sürümden bu yana değişenler, Markdown
// Kural: "yeni:" ya da "feat:" ortadaki sayıyı, "büyük:" ya da "!:" ilk sayıyı, öteki her commit son sayıyı artırır.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const TUR = /^([\p{L}]+)(\([^)]*\))?(!)?:\s*/u
/** Etiketli ilk sürüm çıkana kadar sayım buradan başlar: 1.0.0 elle yayımlandı, etiketi yok. */
const ILK = { son: 'v1.0.0', commit: '9e0f9185d70d8ca56d739cbcff163f56ff51be33' }
const SIRA = { yama: 0, yeni: 1, buyuk: 2 }

/** Bir commit'in türü ve öneki atılmış başlığı. */
export function coz({ konu, govde = '' }) {
  const m = TUR.exec(konu), ad = m?.[1].toLocaleLowerCase('tr') ?? ''
  const tanidik = /^(yeni|feat|büyük|buyuk|düzeltme|duzeltme|fix|docs|belge|test|chore|ci|build|refactor|perf|style|bakım|bakim)$/.test(ad)
  const buyuk = !!m?.[3] || ad === 'büyük' || ad === 'buyuk' || /^(BREAKING CHANGE|BÜYÜK DEĞİŞİKLİK):/m.test(govde)
  const baslik = tanidik ? konu.slice(m[0].length) : konu
  return {
    adim: buyuk ? 'buyuk' : ad === 'yeni' || ad === 'feat' ? 'yeni' : 'yama',
    bolum: buyuk ? 'Büyük değişiklikler' : ad === 'yeni' || ad === 'feat' ? 'Yenilikler' : /^(düzeltme|duzeltme|fix)$/.test(ad) ? 'Düzeltmeler' : 'Diğer',
    baslik: baslik.charAt(0).toLocaleUpperCase('tr') + baslik.slice(1),
  }
}

export function sonraki(son, commitler) {
  const [a, b, c] = son.replace(/^v/, '').split('.').map(Number)
  if (!commitler.length) return `${a}.${b}.${c}`
  const adim = Math.max(...commitler.map(x => SIRA[coz(x).adim]))
  return adim === 2 ? `${a + 1}.0.0` : adim === 1 ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`
}

export function notlar(commitler) {
  const bolumler = new Map([['Büyük değişiklikler', []], ['Yenilikler', []], ['Düzeltmeler', []], ['Diğer', []]])
  for (const x of commitler) { const { bolum, baslik } = coz(x); bolumler.get(bolum).push(`- ${baslik}`) }
  return [...bolumler].filter(([, l]) => l.length).map(([ad, l]) => `## ${ad}\n\n${l.join('\n')}`).join('\n\n') + '\n'
}

/** Son sürüm (etiketi, yoksa ilk sürüm) ve ondan bu yana gelen commit'ler. */
export function gecmis(dizin = '.', ilk = ILK) {
  const git = (...a) => execFileSync('git', ['-C', dizin, ...a], { encoding: 'utf8' }).trim()
  const etiket = git('tag', '--merged', 'HEAD', '--list', 'v[0-9]*', '--sort=-v:refname').split('\n')[0]
  const son = etiket || ilk.son, aralik = `${etiket || ilk.commit}..HEAD`
  const oku = (...ek) => git('log', '--format=%s%x1f%b%x1e', ...ek, aralik).split('\x1e').map(x => x.trim()).filter(Boolean).map(x => { const [konu, govde] = x.split('\x1f'); return { konu, govde } })
  const commitler = oku('--no-merges')
  return { son, commitler: commitler.length ? commitler : oku() }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { son, commitler } = gecmis(fileURLToPath(new URL('..', import.meta.url)))
  console.log(process.argv.includes('--notlar') ? notlar(commitler) : sonraki(son, commitler))
}
