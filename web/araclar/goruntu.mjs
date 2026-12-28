// Arayüzün gerçek bileşenlerini, sanal ağdan alınmış bir anlık görüntüyle sunucu tarafında çizip HTML'e yazar.
// node araclar/goruntu.mjs <anlik.json> <cikti.html> '{"sekme":"tablo"}'
import { readFileSync, writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
const [, , veri, cikti, secenek = '{}'] = process.argv
const { ek = {}, canli = null, ...baslangic } = JSON.parse(secenek)
const v = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', ssr: { noExternal: [/phosphor/, 'uqr'] }, optimizeDeps: { noDiscovery: true } })
try {
  const { Ekran } = await v.ssrLoadModule('/src/ui/App.tsx')
  const durum = { ...JSON.parse(readFileSync(veri, 'utf8')), ...ek }
  const govde = renderToStaticMarkup(createElement(Ekran, { durum, canli, yanit: null, kopuk: false, yolla() {}, baslangic }))
  writeFileSync(cikti, `<!doctype html><html lang="tr"><meta charset="utf-8"><body><div id="kok">${govde}</div></body></html>`)
} finally { await v.close() }
