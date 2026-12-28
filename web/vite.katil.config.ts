import { defineConfig } from 'vite'

// Katılma sayfası eski televizyon tarayıcılarında da açılmalı: modülsüz, ES2015, tek dosya.
export default defineConfig({
  publicDir: false,
  build: {
    target: 'es2015',
    cssTarget: 'chrome61',
    emptyOutDir: false,
    lib: { entry: 'src/katil/katil.ts', name: 'katil', formats: ['iife'], fileName: () => 'katil.js', cssFileName: 'katil' },
  },
})
