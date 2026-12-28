# Ağ Haritası

[![Sürüm](https://github.com/MihrimatriX/ag-haritasi/actions/workflows/surum.yml/badge.svg)](https://github.com/MihrimatriX/ag-haritasi/actions/workflows/surum.yml)
[![Son sürüm](https://img.shields.io/github/v/release/MihrimatriX/ag-haritasi?label=son%20s%C3%BCr%C3%BCm&color=14202b)](https://github.com/MihrimatriX/ag-haritasi/releases/latest)
![Windows 64 bit](https://img.shields.io/badge/Windows-64%20bit-1b4fb0)
![.NET 10](https://img.shields.io/badge/.NET-10-512bd4)

Hangi cihaz nereden bağlı, gerçekte kaç Mbps alıyor? Ağ Haritası evdeki cihazları kendisi bulur, modeme giden yollarını çizer ve aralarındaki hızı ölçer. Windows için tek dosya, kurulum yok.

**[Tarayıcıda çalışan örneği dene](https://mihrimatrix.github.io/ag-haritasi/)** · **[Windows için indir](https://github.com/MihrimatriX/ag-haritasi/releases/latest)**

![Harita: rafın üstünde antenli modem, duvarda Wi-Fi cihazları, alttaki kabinde kablolu cihazlar](docs/ekranlar/harita.png)

## Ne yapar

- **Cihazları bulur ve tanır.** Ping'i kapalı olanlar dahil. Adı, üreticiyi ve türü cihazın ağa söylediklerinden çıkarır.
- **Bağlantıları gösterir.** Keenetic ve FRITZ!Box modemlerden hangi cihazın hangi girişte ya da bantta olduğunu okur. Öteki modemlerde listeyi yapıştırırsın. Okunamayan bağlantı tahmin olarak, kesik çizgiyle durur.
- **Hızı gerçekten ölçer.** TV, kamera ve ağ diski için bir şey kurmadan alt sınırı bulur. Telefon kare kodu okutarak, başka bir bilgisayar programı açarak katılır; inen ve çıkan hız ayrı ayrı çıkar.
- **Veriyi evde tutar.** Cihaz listesi ve ölçümler bilgisayardan çıkmaz.

![Hız tablosu: cihazların birbirleriyle arasındaki hızlar](docs/ekranlar/hiz-tablosu.png)

## Kullanım

1. [Son sürümün zip'ini](https://github.com/MihrimatriX/ag-haritasi/releases/latest) indir, bir klasöre çıkar.
2. `AgHaritasi.exe` dosyasını aç. Program imzasız olduğu için Windows uyarırsa "Ek bilgi", sonra "Yine de çalıştır".
3. Tarama ve ölçüm kendiliğinden başlar.

Sayıların anlamı, ölçülemeyenler ve neyin denenip denenmediği [`paket/BENIOKU.txt`](paket/BENIOKU.txt) dosyasında.

## Geliştirme

### Yapı

| Klasör | İçerik |
|---|---|
| `src/AgHaritasi.Core` | Tarama, cihaz tanıma, bağlantı ağacı, modem okuyucuları, ölçüm yöntemleri |
| `src/AgHaritasi.App` | ASP.NET Core sunucusu (merkez), öteki bilgisayarlarda çalışan katılımcı, Windows'a özgü işler |
| `web` | React + TypeScript arayüz ve telefonların açtığı katılma sayfası; programa gömülür |
| `web/sayfa` | GitHub sayfası: tanıtım ve programın gerçek arayüzüyle çalışan örnek |
| `tests` | C# testleri; arayüz testleri `web/testler` içinde |
| `benzetim` | Linux ağ ad alanlarıyla kurulan 11 cihazlı sanal ev ağı (root ister) |

### Derleme

.NET 10 SDK (ya da yenisi) ve Node 24 ya da yenisi gerekir.

```sh
cd web && npm ci && npm run build && npm test && cd ..
dotnet test --project tests/AgHaritasi.Tests
node --test araclar/surum.test.mjs
dotnet publish src/AgHaritasi.App -c Release -r win-x64 -p:PublishSingleFile=true -o yayin/win
```

`-p:PublishSingleFile=true` şart: tek dosya, kırpma ve sıkıştırma ona bağlı. Dağıtım zip'i için `araclar/paketle.sh` (Linux).

### Sürümler

`main`'e gelen her commit yeni bir sürüm çıkarır (`.github/workflows/surum.yml`): numarayı bulur, programı derler, testleri çalıştırır, zip'i GitHub sürümlerine koyar. Numara elle yazılmaz; `araclar/surum.mjs` son sürümden sonraki commit başlıklarına bakar:

| Commit başlığı | Artan | Örnek |
|---|---|---|
| `büyük: …` ya da `BREAKING CHANGE` | ilk sayı | 1.4.2 → 2.0.0 |
| `yeni: …` ya da `feat: …` | orta sayı | 1.4.2 → 1.5.0 |
| başka her şey | son sayı | 1.4.2 → 1.4.3 |

Yalnızca belge ya da GitHub sayfası değişmişse sürüm çıkmaz. Arka arkaya gelen commit'ler tek sürümde toplanabilir.

Birleştirme isteklerinde `.github/workflows/denetim.yml` derler, testleri çalıştırır ve npm paketlerinde bilinen açık arar. Paket güncellemelerini Dependabot ayda bir getirir.

### GitHub sayfası

```sh
cd web && npm run sayfa   # web/sayfa-cikti
```

Paylaşım görseli `web/araclar/kart.html` dosyasından üretilir.

Sayfadaki sayıların hepsi `web/sayfa/ornek-ev.json` kaydından gelir. Kayıt sanal ağda `benzetim/kaydet.mjs` ile alınır. `.github/workflows/sayfa.yml` sayfayı ancak depoda Pages açıksa yayınlar (Settings > Pages > Source: GitHub Actions). Pages, ücretsiz GitHub hesabında yalnızca herkese açık depolarda çalışır.

### Yeni modem eklemek

`IRouterReader` arayüzünü uygula, `RouterReaders.All` listesine ekle. Arayüz, hangi bilginin sorulacağını `Need` ve `Hint` alanlarından alır. Örnek: `Readers/KeeneticReader.cs`.

### Kurallar

- Ölçülmemiş hiçbir sayı gösterilmez. Alt sınırlar "en az", cihazın kendi beyanı "Bildirilen" diye ayrılır.
- Ping yükü aynı veriyi hem götürür hem getirir. Wi-Fi'da iki yön aynı havayı paylaştığı için toplanır, kabloda toplanmaz (`Topology/Echo.cs`).
- Bağlantının kaynağı saklanır: elle > modem tablosu ya da cihazın kendi ağ kartı > ortak MAC > tahmin.
- Ağ tarafına yalnızca katılma sayfası ve ölçüm uçları açıktır; arayüz yalnızca bu bilgisayardan ve anahtarla açılır.
- Modem parolası yalnızca Windows DPAPI ile saklanır.
- Windows araçları tam yoluyla çağrılır, Windows kitaplıkları yalnızca System32'den yüklenir.

## Lisans

[MIT](LICENSE). Programa giren açık kaynak parçaların lisansları dağıtım zip'indeki `LISANSLAR.txt` dosyasında.
