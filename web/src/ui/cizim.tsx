import { useId, type ReactNode } from 'react'
import { OLCU, type Duzen, type Giris } from './duzen.ts'
import type { Tur } from './tip.ts'

/**
 * Haritadaki cihaz çizimleri. Hepsi 96 x 72'lik kutuda, tabanı 70'te durur; böylece rafa oturur. Renkler stil.css'ten gelir:
 * c-g gövde, c-g2 koyu gövde, c-a açık plastik, c-e ekran, c-v cihazın bağlantı rengi, c-l yanan ışık, c-k kâğıt, c-parla cam parıltısı.
 */
interface Cizili { tepe: number; cizim: ReactNode }

const delikler = (x0: number, x1: number, y0: number, y1: number, adim: number) => {
  let d = ''
  for (let y = y0; y <= y1; y += adim) for (let x = x0; x <= x1; x += adim) d += `M${x} ${y}h.01`
  return <path className="c-delik" d={d} />
}

const SOZLUK: Record<Tur | 'Laptop', Cizili> = {
  Tv: { tepe: 6, cizim: <>
    <path className="c-g2" d="M27 70l6-7h30l6 7z" />
    <path className="c-golge" d="M34 63h28l2 2H32z" />
    <rect className="c-g" x="2" y="6" width="92" height="57" rx="4.5" />
    <path className="c-kenar" d="M6.5 7h83" />
    <rect className="c-e" x="5" y="9" width="86" height="49" rx="2.5" />
    <path className="c-v" opacity=".52" d="M5 44c14-12 25-10 38-4s28 4 48-14v30a2.5 2.5 0 0 1-2.5 2.5H7.5A2.5 2.5 0 0 1 5 56z" />
    <path className="c-v" opacity=".88" d="M5 51c16-8 30-6 44-3s28 2 42-6v14a2.5 2.5 0 0 1-2.5 2.5H7.5A2.5 2.5 0 0 1 5 56z" />
    <path className="c-parla" d="M8 10h24L12 57H6V12a2 2 0 0 1 2-2z" />
    <path className="c-p" d="M43 21.5a1.5 1.5 0 0 1 2.3-1.3l12 7.5a1.5 1.5 0 0 1 0 2.6l-12 7.5a1.5 1.5 0 0 1-2.3-1.3z" />
    <circle className="c-l" cx="48" cy="60.5" r="1.2" />
  </> },
  Computer: { tepe: 4, cizim: <>
    <path className="c-g2" d="M28 52h10l1 12h8a3 3 0 0 1 3 3v3H16v-3a3 3 0 0 1 3-3h8z" />
    <rect className="c-g" x="0" y="8" width="66" height="46" rx="4.5" />
    <path className="c-kenar" d="M4.5 9h57" />
    <rect className="c-e" x="3" y="11" width="60" height="38" rx="2.5" />
    <rect className="c-v" x="3" y="11" width="13" height="38" rx="2.5" opacity=".48" />
    <path className="c-parla" d="M5 12h16L9 48H4V13a1 1 0 0 1 1-1z" />
    <path className="c-satir" d="M21 18h16M21 24h30M21 30h22M21 36h27M21 42h12" />
    <path className="c-vs" strokeWidth="2.4" d="M42 18h9M47 30h10M37 42h15" />
    <rect className="c-g2" x="71" y="4" width="25" height="66" rx="4.5" />
    <path className="c-kenar" d="M75 5h17" />
    <rect className="c-g" x="74" y="8" width="19" height="7" rx="1.8" />
    <circle className="c-l" cx="89" cy="11.5" r="1.3" />
    <circle className="c-e" cx="83.5" cy="31" r="8.5" /><circle className="c-vs" cx="83.5" cy="31" r="7" strokeWidth="2.1" /><circle className="c-v" cx="83.5" cy="31" r="2" />
    <circle className="c-e" cx="83.5" cy="53" r="8.5" /><circle className="c-vs" cx="83.5" cy="53" r="7" strokeWidth="2.1" /><circle className="c-v" cx="83.5" cy="53" r="2" />
  </> },
  Laptop: { tepe: 10, cizim: <>
    <rect className="c-g" x="14" y="10" width="68" height="50" rx="5.5" />
    <path className="c-kenar" d="M19 11h58" />
    <rect className="c-e" x="17" y="13" width="62" height="43" rx="2.5" />
    <rect className="c-v" x="17" y="13" width="62" height="8" rx="2.5" opacity=".58" />
    <path className="c-parla" d="M19 14h18L24 55h-6V15a1 1 0 0 1 1-1z" />
    <path className="c-satir" d="M23 29h20M23 36h34M23 43h26" />
    <path className="c-vs" strokeWidth="2.4" d="M48 29h16M54 43h12" />
    <path className="c-a" d="M3 61h90l-3 6.5a4 4 0 0 1-3.6 2.5H9.6A4 4 0 0 1 6 67.5z" />
    <path className="c-golge" d="M38 61h20l-1.5 2.5h-17z" />
  </> },
  Phone: { tepe: 1, cizim: <>
    <rect className="c-g" x="30" y="1" width="36" height="69" rx="8" />
    <path className="c-kenar" d="M37 2h22" />
    <rect className="c-e" x="32.5" y="3.5" width="31" height="64" rx="5.8" />
    <path className="c-v" opacity=".52" d="M32.5 34c8-8 16-7 31-14v42a5.5 5.5 0 0 1-5.5 5.5H38a5.5 5.5 0 0 1-5.5-5.5z" />
    <path className="c-parla" d="M35 4.5h12L35 50V7.5a3 3 0 0 1 0-3z" />
    <rect className="c-g2" x="42.5" y="6" width="11" height="3.2" rx="1.6" />
    <path className="c-pkutu" d="M38 40h5M45.5 40h5M53 40h5M38 48h5M45.5 48h5M53 48h5" />
    <path className="c-satir" strokeWidth="2.6" d="M39 17h18M43 22.5h10" />
    <path className="c-satir" strokeWidth="1.6" d="M43 64h10" />
  </> },
  Tablet: { tepe: 8, cizim: <>
    <path className="c-g2" d="M36 62h24l5 8H31z" />
    <rect className="c-g" x="8" y="8" width="80" height="57" rx="6.5" />
    <path className="c-kenar" d="M14 9h68" />
    <rect className="c-e" x="12" y="12" width="72" height="49" rx="3.2" />
    <path className="c-v" opacity=".48" d="M12 48c13-13 22-13 34-6s24 3 38-10v26a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3z" />
    <path className="c-parla" d="M14 13h22L20 60h-7V14a1 1 0 0 1 1-1z" />
    <circle className="c-v" cx="27" cy="25" r="6" />
    <path className="c-satir" d="M40 23h32M40 30h20" />
  </> },
  Printer: { tepe: 6, cizim: <>
    <path className="c-k" d="M27 6h42v26H27z" /><path className="c-kcizgi" d="M33 13h22M33 19h30" />
    <rect className="c-a" x="8" y="27" width="80" height="33" rx="6.5" />
    <path className="c-g2" d="M20 47h56v13H20z" />
    <path className="c-k" d="M25 51h46l4 19H21z" /><path className="c-vs" strokeWidth="2.4" d="M32 58h22M31 64h32" />
    <rect className="c-e" x="61" y="32.5" width="17" height="9" rx="2" /><path className="c-vs" strokeWidth="2" d="M64.5 37h8" />
    <circle className="c-l" cx="17" cy="37" r="1.7" /><path className="c-golge" d="M23 36h22v2H23z" />
  </> },
  Camera: { tepe: 4, cizim: <>
    <path className="c-a" d="M28 70a5 5 0 0 1 5-6h30a5 5 0 0 1 5 6z" />
    <path className="c-g2" d="M43 48h10v17H43z" />
    <circle className="c-a" cx="48" cy="28" r="24" />
    <circle className="c-g2" cx="48" cy="28" r="16" /><circle className="c-e" cx="48" cy="28" r="11" />
    <circle className="c-v" cx="48" cy="28" r="6.5" /><circle className="c-p" cx="44.5" cy="24.5" r="2.2" /><circle className="c-p" opacity=".45" cx="51" cy="31.5" r="1.1" />
    <circle className="c-l" cx="48" cy="8.5" r="1.6" />
  </> },
  SmartHome: { tepe: 4, cizim: <>
    <rect className="c-a" x="25" y="4" width="46" height="66" rx="13" />
    <circle className="c-golge" cx="48" cy="29" r="17.5" /><circle className="c-g2" cx="48" cy="29" r="14.5" />
    <circle className="c-e" cx="42" cy="29" r="2.8" /><circle className="c-e" cx="54" cy="29" r="2.8" />
    <circle className="c-vs" cx="48" cy="29" r="16.5" strokeWidth="2.2" />
    <rect className="c-v" x="40" y="55" width="16" height="6" rx="3" />
  </> },
  Speaker: { tepe: 3, cizim: <>
    <rect className="c-g" x="28" y="3" width="40" height="67" rx="13" />
    <path className="c-kenar" d="M36 4h24" />
    {delikler(35, 61, 22, 62, 5.2)}
    <ellipse className="c-e" cx="48" cy="11" rx="14" ry="4.5" /><ellipse className="c-vs" cx="48" cy="11" rx="12" ry="3.3" strokeWidth="2" />
  </> },
  Console: { tepe: 6, cizim: <>
    <path className="c-a" d="M6 10a4 4 0 0 1 4-4h17a4 4 0 0 1 4 4v60H6z" /><path className="c-g2" d="M13 6h11v64H13z" /><path className="c-vs" strokeWidth="1.8" d="M12 8v60M25 8v60" />
    <path className="c-g" d="M50 34h28c8 0 12 7 14.5 17s2.5 19-3.5 19-7-10-12-10H51c-5 0-6 10-12 10s-6-9-3.5-19S42 34 50 34z" />
    <circle className="c-g2" cx="53" cy="55" r="5" /><circle className="c-g2" cx="75" cy="55" r="5" />
    <path className="c-satir" strokeWidth="3" d="M48 40.5v6M45 43.5h6" />
    <circle className="c-v" cx="80" cy="39.5" r="1.9" /><circle className="c-v" cx="84" cy="43.5" r="1.9" /><circle className="c-v" cx="76" cy="43.5" r="1.9" /><circle className="c-v" cx="80" cy="47.5" r="1.9" />
    <path className="c-v" d="M58 37h12v7a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2z" opacity=".55" />
  </> },
  Storage: { tepe: 5, cizim: <>
    <rect className="c-g" x="12" y="5" width="72" height="62" rx="5.5" />
    <path className="c-kenar" d="M17 6h62" />
    <path className="c-g2" d="M18 67h10v3H18zM68 67h10v3H68z" />
    {[0, 1, 2, 3].map(i => <g key={i}><rect className="c-g2" x={17 + i * 15.8} y="10" width="14" height="42" rx="2.2" /><path className="c-satir" strokeWidth="2" d={`M${20.5 + i * 15.8} 46.5h7`} /><circle className="c-l" cx={24 + i * 15.8} cy="14.5" r="1.4" /></g>)}
    <rect className="c-e" x="17" y="56" width="30" height="7" rx="2" /><path className="c-vs" strokeWidth="2" d="M20.5 59.5h15" /><circle className="c-v" cx="76" cy="59.5" r="2.6" />
  </> },
  AccessPoint: { tepe: 6, cizim: <>
    <rect className="c-g2" x="16" y="6" width="6" height="44" rx="3" /><rect className="c-g2" x="74" y="6" width="6" height="44" rx="3" />
    <path className="c-vs" strokeWidth="3" d="M37 27a15.5 15.5 0 0 1 22 0M42 33.5a8.5 8.5 0 0 1 12 0" /><circle className="c-v" cx="48" cy="39" r="2.2" />
    <rect className="c-a" x="8" y="46" width="80" height="22" rx="7" /><path className="c-g2" d="M18 68h9v2h-9zM69 68h9v2h-9z" />
    <circle className="c-l" cx="20" cy="57" r="1.8" /><circle className="c-v" cx="28" cy="57" r="1.8" /><circle className="c-v" cx="36" cy="57" r="1.8" /><path className="c-golge" d="M54 56h24v2H54z" />
  </> },
  Switch: { tepe: 30, cizim: <>
    <rect className="c-g" x="0" y="30" width="96" height="36" rx="4.5" />
    <path className="c-kenar" d="M5 31h86" />
    <path className="c-g2" d="M10 66h12v4H10zM74 66h12v4H74z" />
    {[0, 1, 2, 3, 4].map(i => <g key={i}><path className="c-e" d={`M${7 + i * 15} 45h12v14H${7 + i * 15}z`} /><path className="c-altin" d={`M${10 + i * 15} 55v3M${13 + i * 15} 55v3M${16 + i * 15} 55v3`} /><circle className={i < 3 ? 'c-l' : 'c-e'} cx={13 + i * 15} cy="38" r="1.6" /></g>)}
    <circle className="c-v" cx="88" cy="38" r="2" />
  </> },
  Router: { tepe: 4, cizim: <>
    {[10, 24, 66, 80].map(x => <rect key={x} className="c-g2" x={x} y="4" width="6" height="44" rx="3" />)}
    <path className="c-vs" strokeWidth="3" d="M39 26a13 13 0 0 1 18 0M43.5 32a7 7 0 0 1 9 0" /><circle className="c-v" cx="48" cy="37" r="2" />
    <rect className="c-g" x="2" y="44" width="92" height="24" rx="6" />
    <path className="c-kenar" d="M8 45h80" />
    <path className="c-g2" d="M12 68h11v2H12zM73 68h11v2H73z" />
    <circle className="c-l" cx="14" cy="56" r="1.8" /><circle className="c-l" cx="22" cy="56" r="1.8" /><circle className="c-v" cx="30" cy="56" r="1.8" />
    <path className="c-satir" strokeWidth="2" d="M60 53h24M60 59h24" />
  </> },
  Unknown: { tepe: 12, cizim: <>
    <rect className="c-a" x="16" y="12" width="64" height="58" rx="9" />
    <rect className="c-e" x="24" y="20" width="48" height="34" rx="4" />
    <path className="c-vs" strokeWidth="4" d="M42 32.5a6 6 0 1 1 8.5 5.5c-2 1-2.5 2-2.5 4" /><circle className="c-v" cx="48" cy="48" r="2.4" />
    <circle className="c-l" cx="28" cy="62" r="1.7" /><path className="c-golge" d="M54 61h16v2H54z" />
  </> },
}

const cizili = (tur: Tur, ad: string) => SOZLUK[tur === 'Computer' && /laptop|notebook|book\b|dizüstü/i.test(ad) ? 'Laptop' : tur]
/** Çizimin üst boşluğu, haritadaki ölçekte: kablo cihazın gövdesine kadar uzasın, havada kalmasın. */
export const tepesi = (tur: Tur, ad: string) => cizili(tur, ad).tepe * OLCU.simge / 72

export function Cizim({ tur, ad = '', boy = OLCU.simge }: { tur: Tur; ad?: string; boy?: number }) {
  return <svg className="cizim" width={boy * 96 / 72} height={boy} viewBox="0 0 96 72" aria-hidden="true">{cizili(tur, ad).cizim}</svg>
}

/** Modemin kendisi: antenler, gövde, ışıklar ve bağlı her kablo için bir giriş. Yazılar üstüne HTML olarak gelir. */
export function ModemCizim({ duzen, calisir, akan }: { duzen: Duzen; calisir: boolean; akan: ReadonlyMap<string, boolean> | null }) {
  const uid = useId()
  const { en, boy } = duzen.modem, a = OLCU.anten
  const wifi = duzen.girisler.some(g => g.yon < 0)
  const kablolar = duzen.girisler.filter(g => g.yon > 0)
  const gId = `mg-${uid}`, aId = `ma-${uid}`, sId = `ms-${uid}`
  return (
    <svg className={`modemCizim${calisir ? '' : ' kapali'}`} width={en} height={a + boy} viewBox={`0 ${-a} ${en} ${a + boy}`} aria-hidden="true">
      <defs>
        <linearGradient id={gId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--modemUst)" />
          <stop offset=".45" stopColor="var(--modem)" />
          <stop offset="1" stopColor="var(--modemAlt)" />
        </linearGradient>
        <linearGradient id={aId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--modemUst)" />
          <stop offset=".5" stopColor="var(--modem)" />
          <stop offset="1" stopColor="var(--modemAlt)" />
        </linearGradient>
        <linearGradient id={sId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".14" />
          <stop offset=".45" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {([[15, -9, -1], [33, -3, 0], [en - 33, 3, 0], [en - 15, 9, 1]] as const).map(([x, aci, y]) => (
        <g key={x} transform={`rotate(${aci} ${x} 0)`}>
          {wifi && y !== 0 && [10, 17, 24].map((r, i) => <path key={r} className={`dalga d${i}`} d={`M${x + y * r * 0.72} ${-a + 6 - r * 0.7}A${r} ${r} 0 0 ${y > 0 ? 1 : 0} ${x + y * r * 0.72} ${-a + 6 + r * 0.7}`} />)}
          <path className="anten" d={`M${x - 4} ${-a + 5}a4 4 0 0 1 8 0L${x + 6} 6h-12z`} fill={`url(#${aId})`} />
          <rect x={x - 7.5} y="-6" width="15" height="10" rx="3" fill="var(--modemAlt)" />
          <path className="parlak" d={`M${x - 5} -4.5h10`} />
        </g>
      ))}
      <rect className="govde" x="0" y="0" width={en} height={boy - 3} rx="14" fill={`url(#${gId})`} />
      <rect x="0" y="0" width={en} height={boy - 3} rx="14" fill={`url(#${sId})`} />
      <path className="parlak" d={`M15 1.5H${en - 15}`} />
      <path className="ayak" d={`M26 ${boy - 3}h34v3H26zM${en - 60} ${boy - 3}h34v3h-34z`} />
      <path className="izgara" d={[0, 1, 2, 3, 4].map(i => `M${18 + i * 6} 38v30M${en - 18 - i * 6} 38v30`).join('')} />
      <g className="isiklar">
        <circle className="c-l" cx="19" cy="88" r="3" />
        <circle className={wifi ? 'c-l' : 'sonuk'} cx="31" cy="88" r="3" />
        <circle className={kablolar.length ? 'c-l' : 'sonuk'} cx="43" cy="88" r="3" />
      </g>
      {kablolar.map(g => <GirisCizim key={g.id} g={g} boy={boy} akar={akan?.has(g.id) ?? false} />)}
    </svg>
  )
}

function GirisCizim({ g, boy, akar }: { g: Giris; boy: number; akar: boolean }) {
  const y = boy - 22
  // Türü bilinmeyen bağlantı bir ağ girişine takılıymış gibi çizilmez.
  if (g.sinif !== 'kablo') return <rect className="bosluk" x={g.x - g.kalinlik / 2 - 1.5} y={y + 10} width={g.kalinlik + 3} height="12" rx="2" />
  return (
    <g>
      <path className="giris" d={`M${g.x - 10.5} ${y}h21v19h-21z`} />
      <path className="c-altin" d={[-6, -3, 0, 3, 6].map(i => `M${g.x + i} ${y + 2.5}v4`).join('')} />
      <circle className={`c-l${akar ? ' yanip' : ''}`} cx={g.x + 7} cy={y - 4} r="1.7" />
    </g>
  )
}
