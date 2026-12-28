// oui-data (IEEE kayıtları) paketinden küçük bir ikili tablo üretir: src/AgHaritasi.Core/Data/oui.bin
// Kullanım: node araclar/oui-uret.mjs <oui-data/index.json>
import { readFileSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";

const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));

const SHORT = [
  [/^tp-?link/i, "TP-Link"], [/^zte\b/i, "ZTE"], [/^huawei/i, "Huawei"], [/^samsung/i, "Samsung"],
  [/^xiaomi|^beijing xiaomi/i, "Xiaomi"], [/^hon hai|^foxconn/i, "Foxconn"], [/^espressif/i, "Espressif"],
  [/^tuya/i, "Tuya"], [/^hewlett packard enterprise/i, "HPE"], [/^hp inc|^hewlett/i, "HP"], [/^lg electronics/i, "LG"],
  [/^lg innotek/i, "LG Innotek"], [/^asustek/i, "ASUS"], [/^giga-?byte/i, "Gigabyte"], [/^micro-star/i, "MSI"],
  [/^avm\b|^fritz/i, "FRITZ!"], [/^keenetic/i, "Keenetic"], [/^zyxel/i, "Zyxel"], [/^d-?link/i, "D-Link"],
  [/^arcadyan/i, "Arcadyan"], [/^sercomm/i, "Sercomm"], [/^sagemcom/i, "Sagemcom"], [/^vestel/i, "Vestel"],
  [/^airties/i, "AirTies"], [/^netmaster/i, "Netmaster"], [/^compal/i, "Compal"], [/^routerboard|^mikrotik/i, "MikroTik"],
  [/^raspberry/i, "Raspberry Pi"], [/^amazon tech/i, "Amazon"], [/^google/i, "Google"], [/^sony interactive/i, "Sony PlayStation"],
  [/^sony mobile/i, "Sony Mobile"], [/^sony/i, "Sony"], [/^nintendo/i, "Nintendo"], [/^microsoft/i, "Microsoft"],
  [/^azurewave/i, "AzureWave"], [/^liteon|^lite-?on/i, "Lite-On"], [/^cloud network technology/i, "Cloud Network Technology"],
  [/^intel corp/i, "Intel"], [/^realtek/i, "Realtek"], [/^hangzhou hikvision/i, "Hikvision"], [/^zhejiang dahua/i, "Dahua"],
  [/^reolink/i, "Reolink"], [/^shenzhen reecam/i, "Reecam"], [/^ubiquiti/i, "Ubiquiti"], [/^synology/i, "Synology"],
  [/^qnap/i, "QNAP"], [/^western digital/i, "Western Digital"], [/^canon/i, "Canon"], [/^seiko epson/i, "Epson"],
  [/^brother/i, "Brother"], [/^signify|^philips lighting/i, "Philips Hue"], [/^arcelik|^arçelik/i, "Arçelik"],
  [/^guangdong oppo/i, "OPPO"], [/^vivo mobile/i, "vivo"], [/^oneplus/i, "OnePlus"], [/^motorola mobility/i, "Motorola"],
  [/^tcl /i, "TCL"], [/^roku/i, "Roku"], [/^sonos/i, "Sonos"], [/^bose/i, "Bose"], [/^harman/i, "Harman"],
  [/^shelly|^allterco/i, "Shelly"], [/^sonoff|^itead/i, "Sonoff"], [/^dell/i, "Dell"], [/^lenovo/i, "Lenovo"],
  [/^cisco/i, "Cisco"], [/^netgear/i, "Netgear"], [/^linksys|^belkin/i, "Linksys"], [/^mercusys/i, "Mercusys"],
  [/^tenda/i, "Tenda"], [/^apple/i, "Apple"], [/^honor device/i, "Honor"], [/^realme/i, "realme"], [/^general mobile/i, "General Mobile"],
];
const LEGAL = /[\s,.]*\b(co|ltd|llc|inc|corp|corporation|corporate|limited|gmbh|ag|s\.?a\.?s?|s\.?p\.?a|b\.?v|a\.?s|oy|ab|company|international|technology|technologies|electronics|communications?|systems?|group|pte|pvt|private|kg|san|tic|ve|sanayi|ticaret)\b\.?/gi;

function clean(name) {
  name = name.split("\n")[0].trim();
  for (const [re, short] of SHORT) if (re.test(name)) return short;
  let s = name.replace(LEGAL, "").replace(/\(.*?\)/g, "").replace(/[\s,.&]+$/g, "").replace(/\s{2,}/g, " ").trim();
  if (s.length < 3) s = name;
  if (s === s.toUpperCase() && s.length > 5) s = s.toLowerCase().replace(/(^|[\s\-/])\p{L}/gu, (m) => m.toUpperCase());
  return s.slice(0, 40);
}

const names = new Map();
const rows = [];
for (const [prefix, value] of Object.entries(raw)) {
  if (!/^[0-9A-F]{6,9}$/.test(prefix)) continue;
  const n = clean(value);
  if (/^ieee registration/i.test(value)) continue; // alt bloklara bölünmüş; onların kendi satırı var
  if (!names.has(n)) names.set(n, names.size);
  rows.push([prefix, names.get(n)]);
}
rows.sort((a, b) => (a[0].length - b[0].length) || (a[0] < b[0] ? -1 : 1));

// Biçim: int32 ad sayısı, adlar (uzunluk önekli UTF-8); her önek uzunluğu (6, 7, 9 hane) için int32 sayı, uint64 değerler, uint16 ad sıraları.
const enc = new TextEncoder();
const parts = [];
const i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32LE(v); parts.push(b); };
i32(names.size);
for (const n of names.keys()) { const b = enc.encode(n); parts.push(Buffer.from([b.length]), Buffer.from(b)); }
for (const len of [6, 7, 9]) {
  const set = rows.filter((r) => r[0].length === len).sort((a, b) => parseInt(a[0], 16) - parseInt(b[0], 16));
  i32(set.length);
  const v = Buffer.alloc(set.length * 8), k = Buffer.alloc(set.length * 2);
  set.forEach((r, i) => { v.writeBigUInt64LE(BigInt("0x" + r[0]), i * 8); k.writeUInt16LE(r[1], i * 2); });
  parts.push(v, k);
}
const out = brotliCompressSync(Buffer.concat(parts), { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 24 } });
writeFileSync(new URL("../src/AgHaritasi.Core/Data/oui.bin", import.meta.url), out);
console.log(`${rows.length} önek, ${names.size} ad, ${(out.length / 1024).toFixed(0)} KB`);
