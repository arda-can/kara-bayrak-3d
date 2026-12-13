# Kara Bayrak

TypeScript, Three.js ve Vite ile yapılan, masaüstü tarayıcıda oynanan 3D korsan oyunu. Ticaret gemilerini yağmala, ganimeti limanda sat, gemini geliştir ve daha büyük gemilere geç.

![Ana menü](docs/ekranlar/01-ana-menu.png)

| Çatışma: borda ateşi | Liman pazarı |
|---|---|
| ![Çatışma](docs/ekranlar/02-catisma.png) | ![Liman](docs/ekranlar/04-liman.png) |

**Durum: oynanabilir prototip.** Ün, mürettebat, görevler, final ve ses henüz yok. Mobil kontroller yok.

## Çalıştırma

Node.js ve WebGL destekleyen bir masaüstü tarayıcı (Chrome önerilir) gerekir.

```sh
npm ci
npm run dev
```

Terminalde yazan adresi tarayıcıda aç. Windows PowerShell `npm.ps1` hatası verirse `npm.cmd` kullan.

## Kontroller

| Girdi | İşlev |
|---|---|
| W / S | Yelken aç / kıs |
| A / D | Dümen |
| Q / E | İskele / sancak bordası ateşi |
| F | Teslim olan gemiyi yağmala / liman menüsü |
| M | Harita |
| Esc | Duraklat |
| Fare tekerleği | Yakınlaştır / uzaklaştır |

Limana yavaş yaklaşınca pazar, tersane, gemi satın alma ve onarım menüsü açılır. Şalupa ile başlarsın; en büyük gemi Amiral Gemisi'dir.

## Test ve derleme

```sh
npm run typecheck   # tür denetimi
npm test            # birim testleri
npm run build       # üretim derlemesi (dist/)
npm run e2e         # Chrome ile uçtan uca testler (önce build gerekir; Chrome kurulu olmalı)
npm run verify      # hepsi sırayla
```

Chrome otomatik bulunamazsa `CHROME_PATH` ortam değişkenini Chrome'un yolu yap. Diğer araçlar: `npm run perf` (performans), `npm run sim` (ekonomi simülasyonu, `docs/economy-sim.md`; süreler doğrulanmamış tahmindir), `npm run bot` (tarayıcı botu).

## Kayıt ve gizlilik

Oyun kaydı tarayıcının `localStorage` alanındadır; tarayıcı verisini silmek veya farklı bir adresten açmak kaydı etkiler. Ayarlar'daki **Oynanış kaydı** varsayılan olarak kapalıdır; açılırsa denge ölçümü için yalnızca bu cihazda veri tutar, hiçbir yere göndermez.

Üretim sürümünde `?debug` adres eki F1 hata ayıklama panelini açar.

## Belgeler

- [Oyun tasarımı](GAME_DESIGN.md)
- [Yol haritası](ROADMAP.md)
- [Ekonomi simülasyonu](docs/economy-sim.md)
