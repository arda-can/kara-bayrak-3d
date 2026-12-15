# Gemi hızları, büyük gemiler ve son inceleme (15 Aralık 2026, üçüncü tur)

Oyuncunun telefondaki şikâyeti: "En büyük gemiyi aldım (140.000), tam yelkende bile ilerlemiyor, dönmüyor. %37 rüzgâr alıyorum, gitmiyor. İstanbul'u topa tutuyorum, hasar bile almıyor."

## 1. Teşhis

Telefondaki kayıttan okunan durum: Büyük Kalyon, 240/240 tayfa, bütün geliştirmeler 5. seviye, yelken hasarı yok. Buna rağmen:

| Ölçü | Büyük Kalyon (geliştirmeli) | Şalupa (geliştirmeli) |
|---|---|---|
| Azami hız | 26 | 55 |
| Rüzgâr %37'de (neredeyse karşıdan) | 9,6 | 20 |
| Dönüş | 18°/sn | 64°/sn |

Üç ayrı sebep üst üste binmişti:

1. **Hız tablosu çok açıktı.** Büyük Kalyon başlangıç şalupasının %48'i hızındaydı, Kalyon %57'si.
2. **Karşı rüzgâr çok cezalıydı** (çarpan 0,35). Kürekli gemiler bile rüzgârda yelkenli gibi davranıyordu.
3. **Kamera gemi boyuyla doğru orantılı uzaklaşıyordu.** Büyük Kalyon'da kamera şalupadakinin 3,2 katı uzakta duruyordu, deniz ekranda 3,2 kat yavaş kayıyordu. Düşük hızla çarpınca gemi ekranda şalupadan yaklaşık **7 kat** yavaş görünüyordu: "ilerlemiyor" hissinin büyük kısmı buydu.

İstanbul bombardımanı: kale yalnızca liman noktasının 70 birim çevresine düşen gülleleri sayıyordu. İstanbul'un evleri ise 280 birim yarıçapında ve iç kesime kurulu (merkez liman noktasından 148 birim içeride). Şehre düşen güllelerin çoğu hiçbir şey yapmıyordu. Ayrıca kale 6 topla 7 hasar veriyordu; 2.400 canlık gemiye etkisi yok denecek kadardı.

## 2. Yapılanlar

- **Hız ve dönüş tablosu sıkıştırıldı.** En yavaş gemi artık şalupanın %81'i. Büyük gemiler 34–37 hızla gidiyor, 26–31°/sn dönüyor. Kol farkı korunuyor; testte, her kolda büyüdükçe hız ve dönüş azalıyor.
- **Rüzgâr eğrisi:** yandan 0,75 → 0,8, karşıdan 0,35 → 0,45.
- **Kürekli gemiler** (Kayık, Kalyata, Şebek, Kadırga, Baştarda, Galeas) karşı rüzgârda kürekle yürür: çarpan en az 0,7. Göstergede "Rüzgâr" yerine "Kürek %70" yazar.
- **Kamera:** uzaklık `boy × 5,4` yerine `55 + boy × 2,9`. Şalupada aynı (119), Büyük Kalyon'da 378 yerine 258.
- **Yeni kol: Akıncı.** Latin (üçgen) yelkenli 5 gemi: Feluka, Karavela, Polaka, Barça, Kapudane. Her kademenin en hızlısı, ama yük gemisinden az ambarlı ve savaş gemisinden az toplu. Gemi sayısı 15'ten 20'ye çıktı.
- **Yeni düşman tipleri:** Ticaret Tartanası, Ticaret Karakası, Donanma Kadırgası (kürekli), Korsan Polakası. Deniz trafiği 32–44 gemiden 38–52 gemiye çıktı; oyuncunun çevresindeki hedef 8 gemiden 10 gemiye.
- **Saldırgan korsanlar biraz yavaşladı:** Kalyata 40 → 38. Yeni Polaka 37'de. Başlangıç şalupası (42) kaçabilsin diye (bkz. bölüm 4).
- **Kaleler ve bombardıman:**
  - Şehrin içine düşen her gülle kaleye hasar verir.
  - Başkent kaleleri güçlendi: 1.600 can, 10 top × 11 hasar.
  - Hasarlı ya da susturulmuş şehir tüter.
- **Tüccar teslimi:** oyuncunun isteğiyle %70 hasarda (eski %80, bir önceki tur %55).
- **Hediye (ilişki onarımı):** Meyhane'deki ilişki tablosunda her tarafın yanında "Hediye" düğmesi var. Atölye sekmesinde ilişki yetmiyorsa da aynı düğme çıkar.
  - Her hediye ilişkiyi +10 artırır, en fazla +50'ye kadar ("Dost" olmak için iş görmek gerekir).
  - Fiyat ilişkiye göre değişir: -4'ten 2.000 altın, -100'den 4.900 altın.
  - Osmanlı -4'teyken iki hediye (3.700 altın) atölye eşiğini (+15) geçirir.
- **Şehirler:**
  - Limanlarda demirli büyük yelkenliler (başkentte 3, tersaneli limanda 2, kasabada 1).
  - Şehir dışında tarlalar ve bağlar.
  - Hıristiyan ve Rum kasabalarının tepelerinde yel değirmenleri.

## 3. Bütün gemiler, ilk gemiye (Şalupa) göre

`npx tsx scripts/ship-speeds.ts` çıktısı. Hızlar geliştirmesiz, birim/sn.

| Gemi | Kol | Hız eski → yeni | Şalupaya göre eski → yeni | Karşı rüzgâr hızı eski → yeni | Dönüş °/sn eski → yeni | 180° dönüş sn eski → yeni | 1000 birim, yan rüzgâr, sn eski → yeni |
|---|---|---|---|---|---|---|---|
| Kayık (Fırkata) | Kürekli 1 | 44 → 45 | %105 → %107 | 15.4 → 31.5 (kürek) | 52 → 54 | 3.5 → 3.3 | 32 → 30 |
| Şalupa | Savaş 1 | 42 → 42 | %100 → %100 | 14.7 → 18.9 | 46 → 46 | 3.9 → 3.9 | 34 → 32 |
| Tartane | Yük 1 | 36 → 39 | %86 → %93 | 12.6 → 17.6 | 36 → 40 | 5.0 → 4.5 | 39 → 34 |
| Feluka | Akıncı 1 | — → 47 | — → %112 | — → 21.2 | — → 52 | — → 3.5 | — → 29 |
| Kalyata | Kürekli 2 | 41 → 43 | %98 → %102 | 14.3 → 30.1 (kürek) | 46 → 49 | 3.9 → 3.7 | 35 → 31 |
| Brigantin | Savaş 2 | 36 → 41 | %86 → %98 | 12.6 → 18.4 | 38 → 42 | 4.7 → 4.3 | 39 → 33 |
| Pinas | Yük 2 | 31 → 37 | %74 → %88 | 10.8 → 16.7 | 30 → 36 | 6.0 → 5.0 | 45 → 36 |
| Karavela | Akıncı 2 | — → 46 | — → %110 | — → 20.7 | — → 46 | — → 3.9 | — → 29 |
| Şebek | Kürekli 3 | 38 → 42 | %90 → %100 | 13.3 → 29.4 (kürek) | 40 → 45 | 4.5 → 4.0 | 37 → 32 |
| Korvet | Savaş 3 | 34 → 40 | %81 → %95 | 11.9 → 18.0 | 34 → 39 | 5.3 → 4.6 | 41 → 33 |
| Karaka | Yük 3 | 26 → 36 | %62 → %86 | 9.1 → 16.2 | 24 → 32 | 7.5 → 5.6 | 53 → 37 |
| Polaka | Akıncı 3 | — → 45 | — → %107 | — → 20.3 | — → 42 | — → 4.3 | — → 30 |
| Kadırga | Kürekli 4 | 36 → 41 | %86 → %98 | 12.6 → 28.7 (kürek) | 32 → 41 | 5.6 → 4.4 | 39 → 33 |
| Fırkateyn | Savaş 4 | 31 → 39 | %74 → %93 | 10.8 → 17.6 | 29 → 35 | 6.2 → 5.1 | 45 → 34 |
| Kalyon | Yük 4 | 24 → 35 | %57 → %83 | 8.4 → 15.8 | 20 → 29 | 9.0 → 6.2 | 58 → 38 |
| Barça | Akıncı 4 | — → 43 | — → %102 | — → 19.4 | — → 37 | — → 4.9 | — → 31 |
| Baştarda | Kürekli 5 | 33 → 40 | %79 → %95 | 11.5 → 28.0 (kürek) | 26 → 37 | 6.9 → 4.9 | 42 → 33 |
| Mavna (Galeas) | Savaş 5 | 25 → 37 | %60 → %88 | 8.8 → 25.9 (kürek) | 17 → 31 | 10.6 → 5.8 | 55 → 36 |
| Büyük Kalyon | Yük 5 | 20 → 34 | %48 → %81 | 7.0 → 15.3 | 13 → 26 | 13.8 → 6.9 | 69 → 39 |
| Kapudane | Akıncı 5 | — → 42 | — → %100 | — → 18.9 | — → 33 | — → 5.5 | — → 32 |

Ortalama rüzgâr çarpanı (rastgele rota): eski 0.713 → yeni 0.763; kürekli 0.808

Geliştirmeler (yelken +%30, dümen +%40) hepsine aynı oranda eklenir.

## 4. Bot: büyük gemilerle oynandı

`BOT_SHIP=<gemi> BOT_SEEDS=1,2,3,4 BOT_MINUTES=15 npm run bot`: her gemi 4 farklı dünyada 15'er dakika (toplam 60 dakika) oynadı. Eski sürüm (önceki commit) ile yeni sürüm aynı botla ölçüldü.

Bota iki gerçekçi kural eklendi:
- Saldıran gemi çok zayıfsa (canının üçte biri, topunun yarısı) kaçmaz, savaşır. Eskiden 2.400 canlık Büyük Kalyon, 120 canlık kalyatadan sırtını dönüp kaçıyor ve ölüyordu.
- Şalupa 2 küçük toplu tartanaya saldırır.

| Gemi | Sürüm | Ort. hız | Ölüm | Ele geçirilen / batırılan | Ganimet değeri | Ort. çatışma |
|---|---|---|---|---|---|---|
| Şalupa | eski | 28,5 | 1 | 3 / 0 | 978 | 126 sn |
| Şalupa | yeni | 32,2 | 2 | 2 / 0 | 855 | 65 sn |
| Kalyon | eski | 18,1 | 0 | 8 / 8 | 7.803 | 27 sn |
| Kalyon | yeni | 23,9 | 2 | 7 / 6 | 5.047 | 57 sn |
| Büyük Kalyon | eski | 14,9 | 0 | 5 / 21 | 7.524 | 22 sn |
| Büyük Kalyon | yeni | 24,5 | 0 | 10 / 25 | 8.708 | 14 sn |
| Baştarda | yeni | 29,4 | 1 | 17 / 11 | 11.068 | 25 sn |
| Kapudane | yeni | 28,8 | 1 | 13 / 14 | 12.020 | 16 sn |
| Barça | yeni | 31,9 | 5 | 14 / 11 | 9.650 | 32 sn |

Okuma:

- **Büyük Kalyon:** ortalama hızı %64 arttı (14,9 → 24,5), çatışma 22 → 14 sn'ye indi, hiç ölmedi. Ganimet 7.524 → 8.708. Bot rastgele olduğu için dalgalanıyor: korsan ayarından önceki koşuda 15.148'di.
- **Kalyon:** yeni Donanma Kadırgası (hız 36) karşısında zorlanıyor. Bot İspanya ile ilişkiyi -86'ya kadar düşürüp donanma avına yakalanıyor; dikkatli oyuncu bunu yaşamaz. Kürekli donanma gemisinin yük gemisini yakalaması tarihsel olarak da doğru.
- **Şalupa:**
  - İlk ölçümde (korsan hızları değişmeden) 4 ölüm ve 76 kaçış vardı.
  - Saldırgan korsanların hızı 40'tan 38'e indirilince 2 ölüm ve 36 kaçışa düştü.
  - Ganimet eski sürüme yakın; tüccar teslimi %70 hasara çıktığı için çatışma biraz uzun.
- **Barça** (akıncı 4) hızlı ama 640 canla kırılgan. Bot İspanya ile ilişkiyi -100'e kadar düşürdüğü için donanma kadırgalarına yakalandı (5 ölüm). Akıncı, ilişkisine dikkat eden ve vur-kaç oynayan oyuncunun gemisi.

## 5. Son inceleme: başka neye bakıldı

| Konu | Bulgu | Durum |
|---|---|---|
| Latin yelkenli gemiler | Kare yelken serenleri olmadığı için boş geometri birleştiriliyor, oyun çöküyordu | Bot yakaladı, düzeltildi |
| Uzak kamera | Büyük gemide deniz yavaş kayıyor, gemi duruyor sanılıyor | Düzeltildi |
| Kale isabet alanı | Şehre düşen gülle boşa gidiyordu | Şehrin tamamı sayılıyor |
| İlişki bozulunca geri dönüş yok | Yalnızca günde 2 puan kendiliğinden iyileşme vardı | Hediye eklendi |
| Kürekli gemilerin farkı yoktu | Rüzgârda yelkenli gibiydiler | Kürekle yürür |
| Tüccar teslimi | %55 hasar çok kolaydı | %70 hasar |
| Deniz boş görünüyordu | Yakında 8 gemi, 7 düşman tipi | 10 gemi, 11 düşman tipi |
