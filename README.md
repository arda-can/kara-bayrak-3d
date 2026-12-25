# Kara Bayrak: Akdeniz 1538

TypeScript, Three.js ve Vite ile yapılmış 3D korsan oyunu. Telefonda ve masaüstü tarayıcıda oynanır, ana ekrana uygulama olarak eklenebilir (PWA).
Yıl 1538: Barbaros Kaptan-ı Derya, Preveze yaklaşıyor. Cezayirli bir reis olarak gerçek Akdeniz kıyılarında ticaret yap, yağmala, kaleleri bombala ve karaya akın et.

**Oyna:** https://arda-can.github.io/kara-bayrak-3d/ · Eski Karayip sürümü: https://arda-can.github.io/kara-bayrak-3d/karayip/

| Ostia (Roma) kalesi | Deniz haritası |
|---|---|
| ![Ostia](docs/ekranlar/akdeniz-ostia.png) | ![Harita](docs/ekranlar/akdeniz-harita.png) |

## İçerik

- **Gerçek Akdeniz:** Natural Earth kıyıları, Cebelitarık'tan İskenderiye'ye 54 liman, 100'den fazla ada ve kara parçası. Kültüre göre kasabalar: cami ve minareler, kiliseler, yel değirmenleri, kaleler.
- **Hikâye:** Cezayir'de bir şalupayla başlayıp Preveze Muharebesi'nde biten 10 bölüm. Son savaşta Turgut Reis ve Salih Reis yanında, Andrea Doria karşında.
- **Görevler:** her limanın ilan tahtasında emanet taşıma, mal tedariki, kelle avı ve akıncı izni. Aynı anda en çok 3 görev, süre sınırı yok.
- **Hazine ve yadigârlar:** yağmadan çıkan üç harita parçası gömülü bir hazinenin yerini gösterir. Hazinelerden kalıcı üstünlük veren yadigârlar çıkar.
- **Gece ve gündüz:** bir oyun günü 3 dakika. Gece şehirlerin ve gemilerin ışıkları yanar, düşman seni daha geç fark eder.
- **Hava:** bulut, yağmur, fırtına ve sis. Fırtınada tam yelken yıpranır, dinince enkaz ve kazazede bırakır; siste herkesin görüşü kısalır.
- **Filo:** teslim alıp yağmaladığın gemiyi yanına kat (Nam 3'ten sonra, en çok 3 gemi). Yanında yüzer, seninle dövüşür; limanda onarılır ya da satılır.
- **Müzik ve deniz sesi:** dosya yok, hepsi oyun sırasında üretilir; ud, ney ve bendir açık denizde, limanda ve savaşta farklı çalar. Seviyesi Ayarlar'da.
- **Taraflar:** 11 devlet (Osmanlı, Venedik, İspanya, Papalık…) ve 10 korsan grubu. 5'i saldırgandır; Cezayir Reisleri, Cerbe, Malta kadırgaları ve gizli Kara Bayrak Kardeşliği'ne katılabilirsin. Saldırdığın tarafın donanması seni avlar, limanları kapanır.
- **Mürettebat ve mühimmat:** isabet alınca adamların ölür, meyhanede yenilerini alırsın. Gülle, zincirli gülle (yelkenleri yırtar) ve saçma (tayfayı biçer); son ikisi barut harcar.
- **Nam (1–20):** namın yürüdükçe tüccarlar bayrağından kaçar, korsanlar seni tanır.
- **Kale ve akın:** kıyı kaleleri düşmana ateş eder, bombardımanla susar. "Askerlerini gönder" ile kasabayı yağmala.
- **23 mal, 15 gemi:** kürekli (Kayık → Baştarda), savaş (Şalupa → Galeas), yük (Tartane → Büyük Kalyon) kolları.
- **Seyir:** haritada keşfettiğin limana dokun; yolculuk zaman alır, fırtınaya ya da korsana rastlayabilirsin.

## Çalıştırma

```sh
npm ci
npm run dev
```

Terminalde yazan adresi tarayıcıda aç. Windows PowerShell `npm.ps1` hatası verirse `npm.cmd` kullan.

## Kontroller

| Klavye | Dokunmatik | İşlev |
|---|---|---|
| W / S | Yelken − / + | Yelken aç / kıs |
| A / D | Dümen sürgüsü | Dümen |
| Q / E | ◀ Sol / Sağ ▶ | İskele / sancak bordası |
| R | Mühimmat düğmesi | Gülle / zincir / saçma |
| F | Eylem düğmesi | Yağmala, akın, liman menüsü, hazine kaz, gemiyi filoya kat, muharebeyi başlat |
| M | Harita | Harita ve seyir |
| J | Soldaki hedef kutusuna dokun | Kaptan Defteri (hikâye, görevler, hazine, yadigârlar) |
| Esc | Ⅱ | Duraklat |

## Test ve derleme

```sh
npm run typecheck   # tür denetimi
npm test            # birim testleri
npm run build       # üretim derlemesi (dist/)
npm run e2e         # Chrome ile uçtan uca testler (önce build gerekir; Chrome kurulu olmalı)
npm run e2e:mobile  # telefon öykünmesiyle dokunmatik testler
npm run e2e:all     # masaüstü ve mobil testlerin hepsi aynı anda (yaklaşık 1 dakika)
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
- [Android ve içerik planı](docs/plan-android-ve-icerik.md)
- [Google Play'e çıkış](docs/google-play.md)
- [Hikâye, görevler, gece ve müzik turu](docs/hikaye-ve-gece-2026-12-25.md)
- [Fırtına, filo ve savaş görüntüsü turu](docs/firtina-ve-filo-2026-12-25.md)
