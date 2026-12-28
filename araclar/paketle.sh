#!/bin/sh
# Arayüzü ve Windows programını derler, dağıtım zip'ini yayin/ altına koyar.
set -e
cd "$(dirname "$0")/.."
# Sürüm git geçmişinden; geçmiş yoksa (indirilen kaynak zip'i) Directory.Build.props'tan.
S=${SURUM:-$(node araclar/surum.mjs 2>/dev/null || sed -n 's/.*<Version>\(.*\)<.*/\1/p' Directory.Build.props)}
(cd web && npm run build)
rm -rf yayin/win yayin/AgHaritasi yayin/*.zip
dotnet publish src/AgHaritasi.App -c Release -r win-x64 -p:PublishSingleFile=true -p:Version="$S" -o yayin/win
mkdir -p yayin/AgHaritasi
cp yayin/win/AgHaritasi.exe yayin/AgHaritasi/
python3 - <<'P'
import pathlib, shutil
net = pathlib.Path(shutil.which('dotnet')).resolve().parent
crlf = lambda s: '\ufeff' + s.replace('\r\n', '\n').replace('\n', '\r\n')
yaz = lambda ad, s: pathlib.Path('yayin/AgHaritasi', ad).write_bytes(crlf(s).encode())
yaz('BENIOKU.txt', pathlib.Path('paket/BENIOKU.txt').read_text())
b = ['Ağ Haritası şu açık kaynak parçaları kullanır. Üretici adları IEEE\'nin herkese açık MAC adresi kayıtlarından alınmıştır.\n']
for ad, yol in [('.NET', net / 'LICENSE.txt'), ('React, React DOM', 'web/node_modules/react/LICENSE'), ('Phosphor Icons', 'web/node_modules/@phosphor-icons/react/LICENSE'), ('uqr', 'web/node_modules/uqr/LICENSE'), ('Archivo', 'web/node_modules/@fontsource-variable/archivo/LICENSE')]:
    b.append(f'{"=" * 70}\n{ad}\n{"=" * 70}\n{pathlib.Path(yol).read_text().strip()}\n')
yaz('LISANSLAR.txt', '\n'.join(b))
P
(cd yayin && python3 -m zipfile -c "AgHaritasi-$S-win-x64.zip" AgHaritasi)
ls -l yayin/*.zip
