# Adalarda sıkışma ve yayına hazırlık raporu

15 Aralık 2026 · dördüncü tur

## Kısa cevap

- **Arkadaşlarına link olarak paylaşmaya hazır.** Adalarda sıkışma düzeldi, bütün testler geçiyor.
- **Google Play'e henüz hazır değil.** Top, isabet ve su sesleri eklendi (bölüm 6), ama müzik ve ortam sesi (dalga, rüzgâr) hâlâ yok. Play tarafında da senin yapman gereken hesap ve test adımları var. Bunlardan biri en az 14 gün sürüyor (bölüm 4).

## 1. Adalarda sıkışma (İzmir, Sakız, Midilli, Kiklad)

### Neden oluyordu

1. **Gemi kara ile tek bir çemberle çarpışıyordu.** Çember geminin ortasındaydı, yarıçapı gemi boyunun üçte biriydi. Büyük Kalyon'da bu çember geminin genişliğinden çok daha büyüktü. Sonuç:
   - gemi kıyıya yan yanaşamıyordu;
   - dar boğazlarda (Sakız–Çeşme, Sisam, Nakşa, Eğriboz) görünmez bir duvara çarpıyordu.
2. **Kıyıya değdiği anda hız 5'e iniyordu.** Kıyı boyunca sürtünen gemi durmuş gibi oluyordu.
3. **Yavaşken dönüş zayıftı.** Karaya burnunu sokan büyük gemi dönmekte zorlanıyordu.

### Ne değişti

- **Gövde baştan kıça üç çemberle çarpışıyor.** Çemberlerin yarıçapı yaklaşık gemi genişliği kadar. Gemi kıyıya yan yanaşabiliyor ve dar boğazlardan geçebiliyor.
- **Hız çarpma açısına göre düşüyor.** Kıyıya paralel sürtünürken gemi neredeyse tam hızla gidiyor, kafa kafaya çarpınca duruyor.
- **Karaya değdikten sonra 0,6 saniye güçlü dümen.** Gemi yavaşken bile dönüşün %75'ini yapabiliyor. Açık denizde dönüş eskisi gibi; düşman gemileri bundan güçlenmedi.
- **Sıkışma kurtarması.** Gemi kıyıya dayanmış hâlde 2,5 saniye ilerleyemezse:
  - baş ve kıç kısa süre karadan geçebiliyor, geminin ortası yine çarpışıyor;
  - gövde tamamen suya çıkınca her şey normale dönüyor.
- Bu kurallar hem oyuncuya hem düşman gemilerine uygulanıyor.

### Ölçümler

Her ölçüm aynı kodla iki kez yapıldı: önce eski çarpışmayla, sonra yeni çarpışmayla. Testteki "oyuncu", gerçek bir oyuncu gibi rotayı izliyor ve dümen kırıyor.

**Limandan limana yolculuk (Ege, 40 yolculuk).** 15 yolculuk liman çiftleri arasında, 25'i rastgele adalar arasında.

| Gemi | Eski: varan | Eski: takılma | Yeni: varan | Yeni: takılma |
|---|---|---|---|---|
| Kalyon | 37/40 | 3 | 40/40 | 0 |
| Büyük Kalyon | 30/40 | 11 (toplam 45 dk bekleme) | 40/40 | 0 |

Büyük Kalyon'un ortalama yolculuk süresi 119 saniyeden 68 saniyeye indi.

**Bütün Akdeniz (39 liman çifti).**

| Gemi | Eski takılma | Yeni takılma |
|---|---|---|
| Kalyon | 4 | 0 |
| Büyük Kalyon | 6 | 0 |

Eski takılma yerleri: Ostia–Napoli, Kvarner (Senj), Nil deltası, İzmir.

**Burnu karada başlayan gemi kurtulabiliyor mu?** Testte gemi Ege kıyısında 2.005 noktada başlatıldı. Her noktada gemi burnu karaya dönük, 3 farklı açıyla denendi.

| Gemi | Sıkışma (eski → yeni) | Kurtulma süresi, ortanca (eski → yeni) | Kıyıya sürterken hız, açık denize göre (eski → yeni) |
|---|---|---|---|
| Şalupa | 0 → 0 | 3,6 sn → 1,8 sn | %43 → %82 |
| Kalyon | 0 → 0 | 5,9 sn → 3,8 sn | %43 → %83 |
| Büyük Kalyon | 9 → **0** | 7,4 sn → 5,2 sn | %41 → %82 |

- Eski sıkışma yerleri: Sakız–Çeşme boğazı (38,43K 26,15D) ve Eğriboz (38,83K 23,20D).
- Aynı ölçüm bütün Akdeniz'de (2.733 kıyı noktası) de yapıldı. Eskiden üç gemide 9–13 sıkışma vardı (Kerç Boğazı, Eğriboz), şimdi hiç yok.

**Artık her derlemede çalışan testler:**

- 10 Ege rotası: İzmir–Sakız, İzmir–Midilli, Sakız–Midilli, Midilli–Gelibolu, İzmir–Rodos, Sakız–Nakşa, Nakşa–Rodos, Nakşa–Kandiye, Gelibolu–İstanbul, İzmir–Nakşa. Kalyon ve Büyük Kalyon hepsinde takılmadan varmalı.
- Gömülen gemi her açıdan denize çıkmalı.
- Kıyıya dayanan gemide sıkışma kurtarması devreye girmeli.

Ölçüm araçları:

- `npx tsx scripts/coast-route.ts [eski|yeni]` — Ege rotaları. Önüne `AKDENIZ=1` eklenirse bütün harita.
- `npx tsx scripts/coast-stuck.ts [eski|yeni] [ege|akdeniz]` — kıyı taraması.

## 2. Bot oyunu (kontrol)

Bot her gemiyle 4 farklı oyun oynadı, her biri 15 dakika (toplam 60 dakika).

| Gemi | Ölüm | Başarılı yağma (batırma + rampa) | Ganimet değeri | Ortalama hız |
|---|---|---|---|---|
| Büyük Kalyon | 0 | 46 (29 + 17) | 11.101 | 23,7 |
| Şalupa | 4 | 0 | 0 | 33,5 |
| Şalupa, düşmanlar eski çarpışmayla (kontrol) | 3 | 0 | 0 | 35,4 |

- **Büyük Kalyon:** sorunsuz.
- **Şalupa:** bot kötü oynuyor. Silahlı her gemiden kaçıyor ve önceki turlarda da 1 ile 4 arası öldü.
- **Kontrol koşusu:** düşmanlar eski çarpışmayla oynadığında sonuç 3 ölüm, yeni çarpışmayla 4 ölüm. Bu fark rastgele sapma içinde. Yani yeni çarpışma düşmanları belirgin şekilde güçlendirmedi.
- Bu turda düşmanların dönüşüne dokunulmadı. Bir ara açık denizde dönüşü artırmayı denedim; düşmanları da hızlandırdığı için geri aldım.

## 3. Paylaşmaya uygun mu?

**Web linki olarak: evet.**

| Kontrol | Sonuç |
|---|---|
| Birim testleri | 212/212 |
| Masaüstü uçtan uca test (menü, seyir, liman, savaş, kayıt, ticaret…) | 115/115 |
| Mobil test (dokunmatik, dikey ekran uyarısı, menü sığması) | hepsi geçti |
| Kare süresi (3. tur ölçümü) | p95 14,2 ms (60 fps sınırı 16,7 ms) |
| Boyut | JS 798 KB (sıkıştırılmış 235 KB), toplam ~0,9 MB |
| Konsol hataları | yok |
| Gizlilik sayfası | güncellendi (Play ödemeleri, sunucu yok, reklam yok) |

## 4. Geriye kalanlar

### Oyun tarafı (ben yapabilirim)

| Öncelik | Eksik | Neden önemli |
|---|---|---|
| 1 | **Müzik ve ortam sesi yok** (dalga, rüzgâr, liman). Top, isabet ve su sesleri eklendi | Sessiz seyir uzun yolculuklarda boş hissettirir. Play yorumlarında eleştirilir. |
| 2 | Yalnızca Türkçe | Play'de kitleyi çok daraltır. İngilizce eklemek orta büyüklükte bir iş. |
| 3 | Kayıt yalnızca telefonda | Tarayıcı verisi silinince ya da telefon değişince kayıt gider. Bulut kaydı için sunucu ya da Google girişi gerekir. |
| 4 | Hata bildirimi yok | Başkasının telefonunda oyun çökerse haberin olmaz. |
| 5 | Telefonda hızlı yolculuk sonrası 0,6–0,8 sn takılma | Küçük ama hissediliyor. |

### Senin yapman gerekenler (Google Play)

Adım adım anlatım [google-play.md](google-play.md) dosyasında.

1. Play Console geliştirici hesabı: tek seferlik 25 $ ve kimlik doğrulaması.
2. `arda-can.github.io` adında bir depo açıp içine `assetlinks.json` koymak. Bu, uygulamada üstteki adres çubuğunu gizler.
3. Bubblewrap ile paketi üretmek. **Hedef API 36 olmalı:** 31 Ağustos 2026'dan beri yeni uygulamalar için zorunlu.
4. **Kapalı test: en az 12 kişi, 14 gün.** 2023'ten sonra açılan kişisel hesaplarda bu yapılmadan üretime çıkılamıyor. En uzun süren adım bu, o yüzden erken başla.
5. Mağaza kaydı:
   - kısa ve uzun açıklama;
   - simge, 1024×500 öne çıkan görsel, ekran görüntüleri;
   - içerik derecelendirme anketi;
   - veri güvenliği formu;
   - geliştirici iletişim e-postası (Play zorunlu tutuyor ve mağazada herkese görünüyor).
6. Altın paketleri: Play Console'da 4 ürünü açmak ve lisans test kullanıcısıyla denemek. Sonra **3 gün bekleyip** alımın iade edilmediğini kontrol etmek.
7. Reklam (isteğe bağlı): şu an kapalı. Eklenirse gizlilik sayfası ve veri güvenliği formu güncellenmeli.

## 5. Önerim

1. **Hemen:** linki arkadaşlarına gönder. Özellikle Ege'de büyük gemiyle oynayıp sıkışma olup olmadığını söylesinler.
2. **Paralel:** Play hesabını aç ve kapalı testi başlat. 14 günlük süre bu arada işlesin.
3. **Sıradaki geliştirme:** müzik ve dalga/rüzgâr sesi. Sonra, istersen İngilizce.

## 6. Top sesleri (ek)

Ses dosyası yok: bütün sesler oyunun içinde, Web Audio ile o anda üretiliyor. Oyunun boyutu değişmedi.

- **Top atışı:** her top ayrı patlar, borda ateşi sırayla gürler. Her atış biraz farklı duyulur.
- **İsabet:** güllenin gemiye çarpması tahta çatırtısı ve tok bir vuruşla duyulur. Karaya düşen gülle boğuk bir "güm" çıkarır.
- **Su:** ıskalanan gülle suya düşünce sıçrama sesi çıkar. Batan gemi büyük bir sıçrama yapar.
- **Uzaklık ve yön:** uzaktaki düşman topları kısık ve boğuk duyulur, 1.100 birimden ötesi hiç duyulmaz. Ses kameraya göre sağdan ya da soldan gelir.
- **Seviye:** ses ayarı %70'teyken yakın topun tepe seviyesi tam ölçeğin %30'u. Bir sıkıştırıcı, birçok top aynı anda patlayınca sesin patlamasını önler.
- **Telefonu yormaz:** aynı anda en çok 12 ses çalar (oyuncunun topları için 16).
- **Ayarlar → Ses seviyesi:** kaydırıcı artık çalışıyor. Bırakınca örnek bir top sesi çalar. 0'a çekince ses kapanır.
- **Tarayıcı kuralı:** ses ilk dokunuşta ya da tuşa basınca açılır. Uygulama arka plana alınınca ses durur.

## Kaynaklar

- Kişisel hesaplarda 12 test kullanıcısı / 14 gün şartı: https://support.google.com/googleplay/android-developer/answer/14151465
- Hedef API seviyesi şartı: https://developer.android.com/google/play/requirements/target-sdk ve https://support.google.com/googleplay/android-developer/answer/11926878
