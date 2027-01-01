import '@fontsource-variable/archivo/wght.css'
import './stil.css'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { temaUygula } from './tema.ts'

temaUygula()
createRoot(document.getElementById('kok')!).render(<App />)
