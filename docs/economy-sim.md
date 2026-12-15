# Ekonomi simülasyonu (otomatik üretilir: `npm run sim`)

Tohum sayısı: 12 (her hücre ortanca [p10–p90], dakika). Üst süre: 600 dk. Fiyat/denge değerleri **değiştirilmedi**; bu rapor mevcut `src/data` tablolarını ölçer.

> **DOĞRULANMAMIŞ TAHMİN.** Bu rapordaki süreler (ör. yağmacı için "merkez" Brigantin ≈ 11 dk) simülatörün **varsayımlarına** bağlıdır; insan oynanışıyla ölçülmedi. Bot sonucu (bölüm 5) kesin bir alt ya da üst sınır DEĞİLDİR: insan hızının botla simülatör arasında kalacağı da henüz bilinmiyor. İnsan verisi için oyundaki **Oynanış kaydı** (Ayarlar, varsayılan kapalı) kullanılacak; fiyat/denge kararı bu ölçümden sonra.

## Ne modelleniyor, ne ölçülmedi

Gerçek mantık modülleri kullanıldı: pazar fiyatları (günlük dalgalanma, satış baskısı, %15 makas), ganimet tabloları, tersane (gemi alımı, %50 iade, geliştirmelerin silinmesi, ambar kontrolü), onarım ve ölüm cezası. **Ölçülmemiş** olan savaş/ölüm/arama süreleri varsayımdır ve üç pakette aralık olarak verilir:

| Varsayım | kötümser | merkez | iyimser |
|---|---|---|---|
| Yağma hedefini bulma (sn) | 120 | 60 | 25 |
| Salvo isabet oranı | 0.35 | 0.55 | 0.8 |
| Düşman isabet oranı | 0.6 | 0.4 | 0.25 |
| Yağma başı ölüm olasılığı (silahlı hedef) | 0.06 | 0.02 | 0.005 |
| Savaş dışı hasar (azami canın oranı) | 0.15 | 0.08 | 0.03 |
| Ortalama rüzgâr çarpanı | 0.7 | 0.8 | 0.88 |
| Liman işlemi (sn) | 20 | 12 | 8 |
| Yeniden doğma + dönüş (sn) | 70 | 45 | 30 |

Sınırlamalar: ticaret tek mal/tek yön planlanır (en iyi altın/sn); yağmacı yalnızca ticaret gemilerini (şalupa, kalyon) avlar, donanmayı değil; ölüm olasılığı gemi büyüdükçe azalır (tahmin); geliştirme alımı Kızıl Liman'da varsayılır.

## 1. İlk Brigantin'e kadar süre (dk) — politika: sırayla

| Strateji | kötümser | merkez | iyimser |
|---|---|---|---|
| Tüccar | 25 [25–25] | 21 [21–21] | 24 [24–24] |
| Yağmacı | 30 [27–33] | 17 [15–18] | 6 [4–8] |
| Karma | 31 [22–48] | 30 [14–31] | 18 [4–22] |

⚠ Yağmacı "merkez" (17 [15–18] dk) **doğrulanmamış tahmindir**; gerçek insan süresi bu tablonun neresine düşeceği ölçülmedi.

## 2. Her gemiye ulaşma süresi (dk), merkez varsayım, politika: sırayla

| Strateji | Şalupa | Tartane | Kalyata | Brigantin | Pinas | Şebek | Korvet | Karaka | Kadırga | Fırkateyn | Kalyon | Baştarda | Mavna (Galeas) | Büyük Kalyon |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Tüccar | 0 [0–0] | >600 (0/12) | >600 (0/12) | 21 [21–21] | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) | 144 [144–144] | 291 [291–291] | >600 (0/12) | >600 (0/12) | >600 (0/12) |
| Yağmacı | 0 [0–0] | >600 (0/12) | >600 (0/12) | 17 [15–18] | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) | 79 [69–91] | 150 [134–156] | >600 (0/12) | >600 (0/12) | 470 [446–529] |
| Karma | 0 [0–0] | >600 (0/12) | >600 (0/12) | 30 [14–31] | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) | 101 [89–105] | 212 [194–220] | >600 (0/12) | >600 (0/12) | >600 (0/12) |

Aralık (ortanca): Amiral Gemisi'ne ulaşma, kötümser ↔ iyimser

| Strateji | kötümser | iyimser |
|---|---|---|
| Tüccar | >600 (0/12) | >600 (0/12) |
| Yağmacı | >600 (0/12) | 266 [249–272] |
| Karma | >600 (0/12) | >600 (4/12) |

## 3. Net kazanç hızı (altın/dk), tüm süre boyunca

Net kazanç = yağma altını + satış gelirleri − ticaret alış maliyeti. Onarım, geliştirme, gemi ve ölüm kaybı ayrı sütunlar (merkez, toplam).

| Strateji | kötümser | merkez | iyimser | onarım (merkez) | ölüm kaybı (merkez) | ölüm sayısı (merkez) |
|---|---|---|---|---|---|---|
| Tüccar | 90.5 | 113.5 | 101.7 | 0 | 0 | 0.0 |
| Yağmacı | 156.2 | 402.0 | 651.6 | 18930 | 0 | 0.0 |
| Karma | 109.7 | 185.9 | 278.2 | 9975 | 0 | 0.0 |

Gemi basamağı başına net kazanç (altın/dk), merkez, politika: sırayla (basamakta ≥1 dk geçirilenler):

| Strateji | Kayık (Fırkata) | Şalupa | Tartane | Kalyata | Brigantin | Pinas | Şebek | Korvet | Karaka | Kadırga | Fırkateyn | Kalyon | Baştarda | Mavna (Galeas) | Büyük Kalyon |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Tüccar | — | 130 | — | — | 118 | — | — | — | — | — | 123 | 106 | — | — | — |
| Yağmacı | — | 171 | — | — | 275 | — | — | — | — | — | 294 | 458 | — | — | — |
| Karma | — | 135 | — | — | 216 | — | — | — | — | — | 170 | 191 | — | — | — |

## 4. Gemi politikaları: sırayla mı, atlayarak mı? (Amiral/son gemiye ulaşma, dk)

Merkez varsayım. "Hedef gemi" politikanın son gemisidir (atlayarak politikalarda bazı gemiler hiç alınmaz).

| Strateji | Politika | Brigantin | Fırkateyn | Kalyon | Hat Gemisi | Amiral Gemisi |
|---|---|---|---|---|---|---|
| Yağmacı | sırayla (hepsi) | 17 [15–18] | 79 [69–91] | 150 [134–156] | >600 (0/12) | 470 [446–529] |
| Yağmacı | sırayla + ucuz geliştirme | 19 [16–20] | 100 [92–112] | 186 [168–196] | >600 (0/12) | >600 (5/12) |
| Yağmacı | atlayarak (Brigantin, Kalyon, Amiral) | 17 [15–18] | atlanır | 108 [95–128] | atlanır | 436 [416–492] |
| Yağmacı | atlayarak (Fırkateyn, Hat Gemisi) | atlanır | 119 [113–129] | atlanır | >600 (0/12) | atlanır |
| Karma | sırayla (hepsi) | 30 [14–31] | 101 [89–105] | 212 [194–220] | >600 (0/12) | >600 (0/12) |
| Karma | sırayla + ucuz geliştirme | 29 [14–36] | 135 [122–145] | 272 [247–297] | >600 (0/12) | >600 (0/12) |
| Karma | atlayarak (Brigantin, Kalyon, Amiral) | 30 [14–31] | atlanır | 134 [120–150] | atlanır | >600 (0/12) |
| Karma | atlayarak (Fırkateyn, Hat Gemisi) | atlanır | 96 [86–107] | atlanır | >600 (0/12) | atlanır |

Gemi harcamaları: tüm gemileri sırayla almanın iadeler sonrası toplam bedeli 188.250 altın (geliştirme ve onarım hariç); tek seferlik bir bakiye değil, zamana yayılan gider.

## 5. Gerçek oynanışla kontrol (tarayıcı botu, şalupa)

`npm run bot`: gerçek oyunda, gerçek doğma sistemiyle, 5 tohum × 20 dk, yağmacı bot (ticaret gemilerini kovalar, bordadan ateş eder, teslim olanı borda eder). Bot basit bir betiktir (ör. kaçan hedefi 300 sn sonra bırakır). Sonucu insan için **kesin bir sınır oluşturmaz**: insanın botla simülatör arasında kalacağı varsayımı henüz doğrulanmadı. Bot yalnızca simülatörün varsayımlarını gerçek oyunla karşılaştırmak içindir.

| Ölçüt | Bot (gerçek oyun) | Sim kötümser | Sim merkez | Sim iyimser |
|---|---|---|---|---|
| Yağma denemesi | 12 (3 borda, 7 vazgeçilen, 2 batırılan) | | | |
| Başarılı yağma başına döngü süresi (sn) | 2014 | 152 | 84 | 56 |
| Bulma süresi, başarılı (sn, ortanca) | 19 | 120 | 60 | 25 |
| Savaş süresi, başarılı (sn, ortanca) | 52 | 26 | 18 | 25 |
| Yağma başına ganimet değeri (altın) | 270 | 351 | 351 | 783 |
| Değer/dk (onarım öncesi) | 8 | 139 | 251 | 844 |
| Ölüm / 100 dk | 4.0 | | | |

**Duyarlılık (bir ölçüm değil, "bot kadar yavaş olsaydı" senaryosu): bot hızında yağmacı** (findSec = 700, diğerleri kötümser), ortanca [p10–p90] dk:

| Brigantin | Fırkateyn | Kalyon | Hat Gemisi | Amiral Gemisi |
|---|---|---|---|---|
| 118 [106–131] | >600 (0/12) | >600 (0/12) | >600 (0/12) | >600 (0/12) |

Yorum: ganimet değeri tahminle uyumlu mu, süreler hangi paketin aralığında — rakamlara bakarak okunur; botun vazgeçtiği denemeler "kaçan hedef" sorununu gösterir (düşman şalupa oyuncudan yavaş ama kovalama zaman alır). Sim'in `findSec` değeri bu kovalamayı da kapsar.

