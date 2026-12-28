export type Tur = 'Unknown' | 'Router' | 'AccessPoint' | 'Switch' | 'Computer' | 'Phone' | 'Tablet' | 'Tv' | 'Printer' | 'Camera' | 'SmartHome' | 'Speaker' | 'Console' | 'Storage'
export type Ortam = 'Unknown' | 'Wired' | 'Wifi' | 'Powerline'
export type Kesinlik = 'None' | 'Guess' | 'Strong' | 'Certain' | 'Manual'
export type Yontem = 'Tcp' | 'Browser' | 'WebRtc' | 'PingLoad'

export interface Cihaz {
  id: string; ip: string; mac?: string; randomMac: boolean; vendor?: string; name?: string; nameSource?: string; customName?: string; model?: string
  kind: Tur; kindReason?: string; customKind?: Tur; isSelf: boolean; isGateway: boolean; online: boolean; lastSeen: string
  ping?: { median: number; p90: number; jitter: number; sent: number; received: number; ttl: number }
  services: string[]
}
export interface Hat {
  deviceId: string; parentId?: string; parentCertainty: Kesinlik; medium: Ortam; mediumCertainty: Kesinlik; band?: string; port?: string; ssid?: string
  linkRateDown?: number; linkRateUp?: number; signalDbm?: number; reasons: string[]
}
export interface Ek { id: string; name: string; reason: string }
export interface HatHizi { deviceId: string; down?: number; up?: number; downExact: boolean; upExact: boolean; downBy?: string; upBy?: string }
export interface Olcum {
  id: string; fromId: string; toId: string; method: Yontem; forwardMbps?: number; backwardMbps?: number; idleMs?: number; loadedMs?: number; lossPercent?: number
  at: string; error?: string; note?: string
  /** Ping yankısının gidişi ve dönüşü toplandı (Wi-Fi'da ikisi aynı havayı paylaşır). */
  summed?: boolean
}
export interface Katilan { deviceId: string; kind: 'Self' | 'Program' | 'Browser'; name: string; canDirect: boolean }
export interface Ayarlar { auto: boolean; repeatMinutes: number; networkId?: string }
export interface Modem {
  readerId?: string; readerName?: string; need: 'None' | 'UserAndPassword' | 'PasswordOnly' | 'Community'; hint?: string; remembered: boolean; user?: string
  canRemember: boolean; busy: boolean; source?: string; readAt?: string; matched: number; address?: string
}
export interface Test { fromId: string; toId: string; method: Yontem; forward: boolean }
export interface Durum {
  version: string; problem?: string; networkId?: string; cidr?: string
  adapter?: { name: string; model?: string; wifiGeneration?: number; medium: Ortam; linkRateDown?: number; ssid?: string; band?: string; signalDbm?: number; locationBlocked: boolean }
  networks: { id: string; name: string; cidr: string; wifi: boolean }[]
  scan?: { phase: string; step: number; steps: number }; scannedAt?: string
  devices: Cihaz[]; links: Hat[]; extras: Ek[]; speeds: HatHizi[]; measurements: Olcum[]; peers: Katilan[]
  test?: Test; testsLeft: number; testsDone: number; nextRepeat?: string; settings: Ayarlar; router: Modem
  joinUrl?: string; hasAgentDownload: boolean; isWindows: boolean; firewallOpened: boolean
}
export interface Canli { fromId: string; toId: string; forward: boolean; mbps: number }
export interface Yanit { do: string; ok: boolean; message: string }
export type Komut = { do: string } & Record<string, unknown>
