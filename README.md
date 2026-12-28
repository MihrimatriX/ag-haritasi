# Ağ Haritası

Ev ağındaki cihazları bulan, neye bağlı olduklarını gösteren ve hızları kendiliğinden ölçen tek program. Kullanım için `paket/BENIOKU.txt`.

![Harita](docs/ekranlar/harita.png)

## Yapı

| Klasör | İçerik |
|---|---|
| `src/AgHaritasi.Core` | Tarama, cihaz tanıma, bağlantı ağacı, modem okuyucuları, ölçüm yöntemleri |
| `src/AgHaritasi.App` | ASP.NET Core sunucusu (merkez), öteki bilgisayarlarda çalışan katılımcı, Windows'a özgü işler |
| `web` | React + TypeScript arayüz ve telefonların açtığı katılma sayfası; programa gömülür |
| `tests` | C# testleri; arayüz testleri `web/testler` içinde |
| `benzetim` | Linux ağ ad alanlarıyla kurulan 11 cihazlı sanal ev ağı (root ister) |

## Derleme

.NET 10 SDK ve Node gerekir.

```sh
cd web && npm ci && npm run build && npm test && cd ..
dotnet test tests/AgHaritasi.Tests
dotnet publish src/AgHaritasi.App -c Release -r win-x64 -p:PublishSingleFile=true -o yayin/win
```

`-p:PublishSingleFile=true` şart: tek dosya, kırpma ve sıkıştırma ona bağlı. Dağıtım zip'i için `araclar/paketle.sh` (Linux).

## Yeni modem eklemek

`IRouterReader` arayüzünü uygula, `RouterReaders.All` listesine ekle. Arayüz, hangi bilginin sorulacağını `Need` ve `Hint` alanlarından alır. Örnek: `Readers/KeeneticReader.cs`.

## Kurallar

- Ölçülmemiş hiçbir sayı gösterilmez. Alt sınırlar "en az", cihazın kendi beyanı "Bildirilen" diye ayrılır.
- Bağlantının kaynağı saklanır: elle > modem tablosu ya da cihazın kendi ağ kartı > ortak MAC > tahmin.
- Ağ tarafına yalnızca katılma sayfası ve ölçüm uçları açıktır; arayüz yalnızca bu bilgisayardan ve anahtarla açılır.
- Modem parolası yalnızca Windows DPAPI ile saklanır.
