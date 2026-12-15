# Telefonda ilk deneme: geri bildirim (15 Aralık 2026)

Cihaz: S19 Max Pro S Edge (Unisoc T606, Mali-G57 MC1, Android 14, Chrome 159).

## Oyuncunun istekleri

| # | İstek | Durum |
|---|---|---|
| 1 | Gemi kendi kendine dönüyordu (ölçüm betiğiydi, oyun değil) | Betik durduruldu |
| 2 | İki parmakla yakınlaştır / uzaklaştır (pinch), kamerayı/haritayı döndürebilmek; sağ elle ayar yapılamıyor | Yapıldı: tek parmakla sürükle = döndür, iki parmak = yakınlaştır + çevir, çift dokunuş = sıfırla |
| 3 | Sağ üstteki küçük haritaya dokununca büyüsün / küçülsün | Yapıldı (büyükken 2,2 kat geniş alan gösterir) |
| 4 | Şehirler minnacık: liman şehirleri çok daha büyük ve 3D görünsün; Cezayir özellikle kötü | Yapıldı: 20 büyük şehir (260 ev, sur, kale, cami/katedral, saray, fener, rıhtım); Cezayir kasbah + kale |
| 5 | Liman ekranı görsel olarak kötü; liman büyük ve 3D dursun | Yapıldı: kamera şehri yavaşça döner, menü yan panelde, liman bayrağı ve sahibi başlıkta |
| 6 | Büyük harita güzel | — |
| 7 | Ambar büyütme: ambarı geliştirebilmek, daha büyük ambar | Yapıldı: Pazar sekmesinin üstünde ambar çubuğu + "Ambarı büyüt" düğmesi; şalopa 20 → 30, her geliştirme +%25 |
| 8 | Deniz daha güzel: dalgalı, 3D görünümlü | Yapıldı: dalga eğiminden ışık, kırışıklık, gökyüzü yansıması, güneş parıltısı, dalga tepesi köpüğü |
| 9 | Bayraklar gerçek millet bayrağı gibi seçilsin; kırmızıyı Osmanlı sandım, sarı İspanya çıktı | Yapıldı: gemi ve kalelerde gerçek dönem bayrakları; gemi üstünde "İspanyol · Tüccar" etiketi ve dost/düşman rengi |
| 10 | Gemiler daha güzel görünsün | Yapıldı: kıç kasarası, güverte tahtası, tayfa figürleri, iki tonlu gövde |
| 11 | Para kazanma: reklam nereye konur, satın alma mantıklı mı, ölünce reklamla kurtarma gibi | Altyapı + ilk yer: batınca "reklam izle, kayıpları geri al" (aşağıda) |
| 12 | Oyunu webten araştırıp genel olarak geliştir; bu haliyle "oynanmaz" | Sürekli |

## Para kazanma planı

**Önce ödüllü reklam, sonra (gerekirse) satın alma.**

1. **Batınca kurtarma (yapıldı).** Gemi batınca kart çıkar: "📺 Reklam izle: kayıpları geri al, tam canla başla" ya da "Limanda devam et". Reklam izlenirse kaybedilen altın ve yük geri gelir. Reklam her seferinde oyuncunun seçimidir (zorla açılmaz).
2. **Sonraki yerler (önerilen):** sandık yağmasında "reklamla iki kat ganimet", limanda günde birkaç kez "reklamla ücretsiz onarım". Her ikisi de isteğe bağlı.
3. **Reklam ağı:**
   - Şu an kod üç sağlayıcıyı tanır: *yok* (varsayılan, düğme görünmez), *deneme* (`?reklam=demo`, 5 sn'lik sahte reklam), *Google H5 Games Ads* (AdSense yayıncı kimliği `VITE_ADSENSE_CLIENT` ile derlenince açılır).
   - Web/PWA ve Google Play TWA için H5 Games Ads (Ad Placement API) uygun. AdSense hesabı + H5 oyun başvurusu ve onayı gerekir.
   - Daha sağlam alternatif: Play sürümünü Capacitor ile paketleyip AdMob ödüllü reklam kullanmak (yerli SDK, daha yüksek gelir, daha çok iş).
4. **Satın alma:** Play Billing'in web (TWA) tarafı, satın almayı 3 gün içinde sunucudan onaylamayı ister. Bizim sunucumuz yok (statik sayfa). Bu yüzden şimdilik mantıklı değil. İlk adım reklam. Satın alma eklenecekse en basit yol tek seferlik "Reklamsız + başlangıç paketi" (Capacitor + Play Billing eklentisi ile).

## Ölçümler (telefon)

İlk deneme (eski sürüm):

- Kare hızı 36–42, kare süreleri 16–50 ms arasında zıplıyor (takılma hissi).
- İşlemci karede ~4,5 ms; darboğaz grafik işlemcisi.
- Deniz gizlenince 38 → 59 kare/sn. Deniz malzemesi: Phong 39, parlamasız 41, ışıksız 55 kare/sn.
- Çözünürlük oranı 1,83 → 1,0 ile 33 → 44 kare/sn.
- 2,5 dk oyunda ısınma: işlemci 41 → 43 °C, pil 26 → 28 °C (sorun yok).

Yeni sürüm (büyük şehirler + yeni deniz):

- Açık deniz 37 kare/sn, İstanbul önünde 35, Cezayir limanında 35 (eski sürümle aynı seviye; şehirler ve deniz daha zengin olduğu hâlde yavaşlamadı).
- Işınlanınca (yeni oyun / ölüm / seyir sonu) çevre baştan kuruluyor: telefonda 0,6–0,8 sn. Bu sürenin çoğu kara parçaları (masaüstü 4× yavaşlatılmış: kara 0,7–1,3 sn, şehir 0,1–0,15 sn, gemiler 0,3 sn).
- Seyir sırasında şehir yaklaşınca yaşanan tek karelik donma kaldırıldı: şehir artık kare başına 3 ms'lik parçalar hâlinde kuruluyor.
- Reklamla kurtarma telefonda denendi: 700 → 1000 altın ve 5 mal geri geldi, tam canla başladı.

## İkinci tur istekleri (aynı gün, telefonda oynarken)

| # | İstek | Durum |
|---|---|---|
| 13 | Gelibolu'dan İstanbul'a geçilemiyor | Düzeltildi: Çanakkale ve İstanbul boğazları açıldı, Gelibolu limanı boğaza taşındı, tüm limanların denizden bağlı olduğu test ediliyor |
| 14 | Gelibolu Kalesi'ne ateş edince sürekli orada ölüp mal kaybetme | Düzeltildi: kale batınca sakinleşir, düşman limanda doğulmaz, 8 sn koruma; dost kaleye ilk isabet yalnızca uyarı |
| 15 | Harita güzel, dokuları daha canlı olsun | Yapıldı: renkli kara (kum, ova, orman lekeleri, çöl, kabartma), derinliğe göre deniz, portolan kıyı çizgileri, pusula gülü |
| 16 | Şehirlerde parayla bir şeyler kurmak (dokuma tezgâhı → ipek), denizci yetiştirme | Yapıldı: liman menüsünde "Atölye" sekmesi (23 tür atölye + denizci okulu) |
| 17 | Evler biraz daha büyük | Yapıldı: %35 büyük, şehir alanı genişledi |
| 18 | Altın satın alma bölümü (5.000 / 10.000 altın…) | Yapıldı: "Hazine" sekmesi; gerçek ödeme Google Play sürümünde (Play Console'da ürün açılmalı) |
| 19 | Ekonomiyi zorlaştır, gemi fiyatları artsın mı, analiz raporu | Rapor: [ekonomi-analizi-2026-12-15.md](ekonomi-analizi-2026-12-15.md). Fiyatlar aynı kaldı; günlük tayfa ücreti eklendi |
| 20 | Botla oyna, saçma şeyleri bul ve düzelt | Rapor aynı dosyada (bölüm 4–5) |

## Üçüncü tur istekleri (Büyük Kalyon aldıktan sonra)

| # | İstek | Durum |
|---|---|---|
| 21 | En büyük gemi çok yavaş, dönmüyor, %37 rüzgârda ilerlemiyor | Düzeltildi: hız tablosu sıkıştı (en yavaş gemi şalupanın %81'i), karşı rüzgâr 0,35 → 0,45, kamera büyük gemide daha yakın, kürekliler karşı rüzgârda kürekle yürür. Rapor: [gemi-hizlari-2026-12-15.md](gemi-hizlari-2026-12-15.md) |
| 22 | İstanbul'u topa tutuyorum, hasar almıyor | Düzeltildi: şehrin içine düşen her gülle kaleye işler, başkent kalesi güçlü, şehir tüter |
| 23 | İlişki kötü olduğu için atölye kuramadım | "Hediye" eklendi: +10 ilişki, fiyat ilişkiye göre |
| 24 | Tüccar teslimi %45 kolay, %70 olsun | Yapıldı: %70 hasarda teslim |
| 25 | Daha çok gemi | 5 yeni gemi (Akıncı kolu, latin yelken) + 4 yeni düşman tipi + daha kalabalık deniz |
| 26 | Şehirler daha güzel olsun | Demirli büyük gemiler, tarlalar, bağlar, yel değirmenleri |
| 27 | Botla analiz, son inceleme | Rapor aynı dosyada (bölüm 4–5) |

## Dördüncü tur istekleri (adalar ve yayın)

| # | İstek | Durum |
|---|---|---|
| 28 | Adalarda (İzmir, Sakız, Midilli…) gemi sıkışıyor, yürümüyor | Düzeltildi: gövde baştan kıça üç çemberle çarpışıyor; kıyıya sürterken hız korunuyor; karaya değince güçlü dümen; 2,5 sn ilerleyemeyen gemi için sıkışma kurtarması. Büyük Kalyon Ege'de 30/40 yolculuktan 40/40'a çıktı. Rapor: [yayina-hazirlik-2026-12-15.md](yayina-hazirlik-2026-12-15.md) |
| 29 | Başka bir şey kaldı mı, paylaşılmaya uygun mu? | Aynı raporda: link olarak paylaşmaya hazır; Play için ses ve Play Console adımları (12 kişi × 14 gün kapalı test, hedef API 36) kaldı |
| 30 | Top atınca hafif top sesleri | Yapıldı: top, isabet, karaya düşme ve su sıçraması sesleri (dosyasız, Web Audio). Uzak ses kısık ve boğuk, sağ/sol yönlü. Ayarlar'da ses seviyesi çalışıyor |
