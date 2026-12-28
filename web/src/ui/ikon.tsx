import { CubeIcon } from '@phosphor-icons/react/dist/csr/Cube'
import { DesktopTowerIcon } from '@phosphor-icons/react/dist/csr/DesktopTower'
import { DeviceMobileIcon } from '@phosphor-icons/react/dist/csr/DeviceMobile'
import { DeviceTabletIcon } from '@phosphor-icons/react/dist/csr/DeviceTablet'
import { GameControllerIcon } from '@phosphor-icons/react/dist/csr/GameController'
import { HardDrivesIcon } from '@phosphor-icons/react/dist/csr/HardDrives'
import { LaptopIcon } from '@phosphor-icons/react/dist/csr/Laptop'
import { PlugIcon } from '@phosphor-icons/react/dist/csr/Plug'
import { PrinterIcon } from '@phosphor-icons/react/dist/csr/Printer'
import { SecurityCameraIcon } from '@phosphor-icons/react/dist/csr/SecurityCamera'
import { SpeakerHifiIcon } from '@phosphor-icons/react/dist/csr/SpeakerHifi'
import { TelevisionIcon } from '@phosphor-icons/react/dist/csr/Television'
import { WifiHighIcon } from '@phosphor-icons/react/dist/csr/WifiHigh'
import type { ReactNode } from 'react'
import type { Tur } from './tip.ts'

/** Phosphor'da modem ve ağ anahtarı yok; aynı ızgarada (256 birim, 16 çizgi) çizildi. */
function Cizim({ size, children }: { size: number; children: ReactNode }) {
  return <svg width={size} height={size} viewBox="0 0 256 256" fill="none" stroke="currentColor" strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
}
export const ModemIkon = ({ size = 22 }: { size?: number }) => (
  <Cizim size={size}><rect x="24" y="136" width="208" height="72" rx="10" /><path d="M72 136V72M184 136V72M64 172h8M104 172h8M176 172h16" /><path d="M104 88a34 34 0 0 1 48 0M128 112v0" /></Cizim>
)
const AnahtarIkon = ({ size }: { size: number }) => (
  <Cizim size={size}><rect x="24" y="88" width="208" height="80" rx="10" /><path d="M64 132v12M96 132v12M128 132v12M160 132v12M192 116h4" /></Cizim>
)

export function TurIkon({ tur, ad = '', size = 22 }: { tur: Tur; ad?: string; size?: number }) {
  switch (tur) {
    case 'Router': return <ModemIkon size={size} />
    case 'Switch': return <AnahtarIkon size={size} />
    case 'AccessPoint': return <WifiHighIcon size={size} aria-hidden />
    case 'Computer': return /laptop|notebook|book\b|dizüstü/i.test(ad) ? <LaptopIcon size={size} aria-hidden /> : <DesktopTowerIcon size={size} aria-hidden />
    case 'Phone': return <DeviceMobileIcon size={size} aria-hidden />
    case 'Tablet': return <DeviceTabletIcon size={size} aria-hidden />
    case 'Tv': return <TelevisionIcon size={size} aria-hidden />
    case 'Printer': return <PrinterIcon size={size} aria-hidden />
    case 'Camera': return <SecurityCameraIcon size={size} aria-hidden />
    case 'SmartHome': return <PlugIcon size={size} aria-hidden />
    case 'Speaker': return <SpeakerHifiIcon size={size} aria-hidden />
    case 'Console': return <GameControllerIcon size={size} aria-hidden />
    case 'Storage': return <HardDrivesIcon size={size} aria-hidden />
    default: return <CubeIcon size={size} aria-hidden />
  }
}
