import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import type { Kayit } from './sayfa/oynatici.ts'
import { borular } from './sayfa/borular.ts'

/** Kablo şekli ve içindeki sayılar doğrudan kayıttan çizilir; elle yazılmış sayı yoktur. */
const kayittan: Plugin = {
  name: 'kayittan',
  transformIndexHtml: {
    order: 'pre',
    handler: html => {
      const parca = borular(JSON.parse(readFileSync(new URL('./sayfa/ornek-ev.json', import.meta.url), 'utf8')) as Kayit)
      return html.replace(/<!--(\w+)-->/g, (_, ad: string) => parca[ad]!)
    },
  },
}

// GitHub sayfası: tanıtım ve programın gerçek arayüzüyle çalışan örnek. Göreli adresler alt klasörde de çalışır.
export default defineConfig({
  root: 'sayfa',
  base: './',
  publicDir: 'dosyalar',
  plugins: [react(), kayittan],
  build: {
    target: 'es2022', outDir: '../sayfa-cikti', emptyOutDir: true, assetsInlineLimit: 0,
    rolldownOptions: { input: ['index', 'ornek'].map(ad => resolve(import.meta.dirname, `sayfa/${ad}.html`)) },
  },
})
