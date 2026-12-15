# Ekonomi analizi ve kararlar (15 Aralık 2026)

Soru: ekonomi zorlaştırılsın mı, gemi fiyatları artırılsın mı, altın satışı mantıklı mı?

## 1. Bugünkü tablo (ölçüm)

**Gemi fiyatları** her kademede ~2,5 kat artıyor:

| Kademe | Gemiler | Fiyat |
|---|---|---|
| 1 | Şalupa, Kayık, Tartane | 0 – 900 |
| 2 | Kalyata, Brigantin, Pinas | 1.800 – 3.200 |
| 3 | Şebek, Korvet, Karaka | 5.200 – 8.000 |
| 4 | Kadırga, Fırkateyn, Kalyon | 12.000 – 25.000 |
| 5 | Baştarda, Mavna, Büyük Kalyon | 52.000 – 140.000 |

**Normal bir oyuncu ne kadar hızlı ilerliyor** (`npm run sim`, 12 tohum, ortanca):

| Strateji | Brigantin | Fırkateyn | Kalyon | Büyük Kalyon |
|---|---|---|---|---|
| Tüccar | 21 dk | 144 dk | 291 dk | 10 saatten fazla |
| Yağmacı | 17 dk | 79 dk | 150 dk | 470 dk |
| Karma | 30 dk | 101 dk | 212 dk | 10 saatten fazla |

**Gerçek oyunda bot** (5 tohum × 20 dk, şalupa, yağmacı): 20 dakikada 0–452 altın. Yağma başına 2.000 sn'ye yakın döngü, çatışma 52–148 sn, denemelerin çoğu "kaçtı" ile bitiyor.

**Sonuç:** 1 milyon altınla her şey ucuz görünüyor, ama 100 altınla başlayan bir oyuncu için ekonomi zaten yavaş. Büyük Kalyon'a ulaşmak 8–10 saat sürüyor. Gemi fiyatlarını artırmak başlangıcı daha da sıkıcı yapar.

## 2. Kararlar

1. **Gemi fiyatları değişmedi.** Başlangıç zaten yavaş. Fiyat artışı en çok yeni oyuncuyu cezalandırır.
2. **Tayfa ücreti eklendi (asıl "zorlaştırma").** Her oyun günü (3 dk) adam başı 0,6 altın. Bu, harita seyrinde zaten ödenen kumanyayla aynı oran; önceden yalnızca seyirde ödeniyordu, normal yelkende bedavaydı (tutarsızdı).
   - Şalupa (12 adam): günde 8 altın, başlangıçta neredeyse hissedilmez.
   - Kalyon (100 adam): günde 60 altın.
   - Baştarda (280 adam): günde 168 altın. Büyük gemi artık bir masraf, sadece bir hedef değil.
   - Para yetmezse ödenemeyen adamların yarısı gemiyi terk eder.
3. **Atölyeler eklendi (para harcanacak yer + ikinci gelir yolu).**
   - Dost limanlarda, bölgenin ucuz ürettiği mala göre kurulur. Örnek: Doğu Akdeniz'de ipek tezgâhı, Venedik'te cam fırını.
   - Kuruluş 1.900–5.900 altın. Her oyun günü mal üretir, depoda 12 gün birikir.
   - Mal, arayan limana taşınırsa yaklaşık 20 günde (~1 saat oyun) kendini öder; yerinde satılırsa ~55 günde.
   - Liman sana kapanırsa üretim durur.
   - **Denizci okulu:** 1.500 altın, günde 5 bedava denizci.
4. **Tüccarlar yarı hasarda teslim oluyor** (önce %20). Savaşçı olmayan gemiyi batırana kadar dövmek hem uzun hem yanlışlıkla batırıp ganimeti kaybettiriyordu. Savaş gemileri yine %20'de teslim olur.

## 3. Altın satışı (uygulama içi satın alma)

Mantıklı, ama ölçülü olmalı. Tek oyunculu bir oyunda altın paketi "beklemeyi atlamak" demek. Paketler oyunun en tatlı kısmını (ilk gemileri kazanmayı) bir anda bitirirse oyuncu sıkılır.

| Paket | Altın | Önerilen fiyat | Ne alır |
|---|---|---|---|
| Küçük | 5.000 | 29,99 TL | 3. kademe bir gemi (Şebek) |
| Orta | 10.000 | 49,99 TL | Birkaç atölye ya da Kadırga'nın büyük kısmı |
| Büyük | 25.000 | 99,99 TL | Bir Kalyon |
| Hazine | 60.000 | 199,99 TL | 5. kademeye yaklaştırır |

- Fiyatlar Play Console'dan değiştirilebilir. Oyun gerçek fiyatı Play'den okur.
- Reklam ile satın alma birlikte en sağlıklısı. Ödüllü reklam (batınca kurtarma) herkese açık ve bedava; altın paketi acelesi olana.
- Satın alma yalnızca Google Play sürümünde çalışır. Kurulum adımları ve "sunucusuz onay" riski [google-play.md](google-play.md) bölüm 5'te.

## 4. Oyunda saçma bulduğum şeyler

| # | Sorun | Durum |
|---|---|---|
| 1 | Marmara kapalı bir göldü: Çanakkale ve İstanbul boğazları 2 km'lik haritada kara olmuştu, İstanbul'a denizden gidilemiyordu | Düzeltildi: boğazlar açıldı, "bütün limanlar birbirine bağlı" testi eklendi |
| 2 | Gelibolu limanı Saros Körfezi'ndeydi | Düzeltildi: liman boğazın içinde |
| 3 | Kaleye ateş edip batınca yine o kalenin önünde doğuluyor, sürekli ölüp mal kaybediliyordu | Düzeltildi: batınca kaleler sakinleşir, son liman düşmansa en yakın güvenli limanda doğulur, doğunca 8 sn koruma |
| 4 | Dost kaleye tek bir kaza güllesi hemen savaş başlatıyordu | Düzeltildi: ilk isabette uyarı, ikincisinde kale karşılık verir |
| 5 | Tüccarı teslim almak için %80 hasar vermek gerekiyordu; kovalamaca uzun, kazara batırma sık | Düzeltildi: tüccarlar %45'te teslim olur |
| 6 | Tayfa ücreti yalnızca harita seyrinde vardı | Düzeltildi: her gün ödenir |
| 7 | Para harcanacak yer azdı (gemi + geliştirme bitince altın birikiyordu) | Atölyeler eklendi |
| 8 | Dar boğazda şehrin dalgakıranı karşı kıyıya uzanıyordu | Düzeltildi |
| 9 | Ölünce tüm yük gidiyor; reklamla kurtarma var ama kart reklam ağı bağlanmadan görünmüyor | Açık: AdSense başvurusu bekleniyor |
| 10 | Bot gibi temkinli oynayan biri 20 dakikada çok az kazanıyor; yağma döngüsü uzun | Kısmen: tüccar teslimi hızlandı, ölçüm aşağıda |

## 5. Değişiklik sonrası bot ölçümü

Aynı bot, aynı 5 tohum × 20 dk, şalupa, yağmacı. Bot basit bir betik. İnsan oyuncu için kesin sınır değil, yalnızca önce/sonra karşılaştırması.

| Ölçüt (5 tohum toplamı) | Önce | Sonra |
|---|---|---|
| Teslim alınan (borda) | 3 | 5 |
| Yağma değeri | 810 altın | 1.692 altın |
| Ölüm | 4 | 3 |
| Bitişte altın (ortanca) | 100 | 125 |

Tüccar teslimi hızlanınca yağma değeri iki katına çıktı. Tayfa ücreti şalupada hissedilmiyor (günde 8 altın).

Ölçümde bir sorun çıktı: parası biten bir tohumda ücret ödenemedi ve tayfa 1 kişiye kadar düştü. Düzeltildi: ücret ödenemezse adamlar kaçar ama kadronun yarısı her zaman gemide kalır.

Ölümlerin hepsi saldırgan korsanlardan (Tetuan, Kalabriya kadırgaları; hızları şalupayla neredeyse aynı). Bot kaçmayı yine beceremiyor; insan oyuncu için bu bölge tehlikesi bilinçli bir tasarım.
