# Google Play'e çıkış (TWA)

Oyun bir web uygulamasıdır (PWA). Android sürümü, onu tam ekran açan ince bir kabuktur:
Trusted Web Activity (TWA). Oyun güncellemeleri GitHub Pages'e gönderildiği anda telefona da gelir.
Play'e yeniden yükleme yalnızca simge, ad gibi kabuk değişikliklerinde gerekir.

## 1. Web sürümünü yayınla (bir kez)

1. GitHub'da depo: **Settings → Pages → Source: GitHub Actions**.
2. `main` dalına her gönderim `.github/workflows/pages.yml` iş akışını çalıştırır:
   - Akdeniz sürümü: `https://arda-can.github.io/kara-bayrak-3d/`
   - Eski Karayip sürümü: `https://arda-can.github.io/kara-bayrak-3d/karayip/`

## 2. Android paketini üret

Gereken: Node 18+, JDK 17. Android SDK'yı Bubblewrap ilk çalıştırmada kendisi indirir.

```bash
npm i -g @bubblewrap/cli
cd android
bubblewrap init --manifest https://arda-can.github.io/kara-bayrak-3d/manifest.webmanifest
#   (sorulara android/twa-manifest.json'daki değerlerle cevap ver; imza anahtarı oluşturulur)
bubblewrap build
#   → app-release-bundle.aab (Play'e yüklenecek), app-release-signed.apk (telefonda deneme)
```

**İmza anahtarını (`kara-bayrak.keystore`) ve şifresini kaybetme, depoya koyma.**
Uygulamayı sonra güncellemek için hep aynı anahtar gerekir.

## 3. Alan adı doğrulaması (adres çubuğunu gizlemek için)

TWA, sitenin uygulamaya ait olduğunu `assetlinks.json` ile kanıtlar. Bu dosya **alan adının kökünde** olmalı:
`https://arda-can.github.io/.well-known/assetlinks.json`. Proje sitesi (`/kara-bayrak-3d/`) bunu sunamaz. İki yol var:

- **Kolay yol:** `arda-can.github.io` adında bir depo aç (kullanıcı sitesi). İçine `.well-known/assetlinks.json` ve boş bir `.nojekyll` koy.
- **Kendi alan adın** varsa Pages'e bağla. O zaman dosya bu depodan da yayınlanabilir.

Dosyanın içeriğini `bubblewrap fingerprint generateAssetLinks` üretir. Play App Signing kullanıyorsan,
Play Console → Kurulum → Uygulama imzalama sayfasındaki SHA-256 parmak izini de ekle.
Doğrulama yoksa oyun yine çalışır, yalnızca üstte ince bir adres çubuğu görünür.

## 4. Play Console

- Geliştirici hesabı (tek seferlik 25 $).
- Yeni uygulama → `app-release-bundle.aab`'yi önce **Dahili test** kanalına yükle ve kendi telefonunda dene (plan adım 9).
- **Hedef API:** 31 Ağustos 2026'dan sonra yeni uygulama ve güncellemeler Android 16'yı (API 36) hedeflemeli. `bubblewrap build` sonrası `app/build.gradle` içindeki `targetSdkVersion` 36 değilse Bubblewrap'i güncelle (`npm i -g @bubblewrap/cli@latest`, sonra `bubblewrap update`).
- **Kapalı test şartı:** 13 Kasım 2023'ten sonra açılan kişisel hesaplarda, üretime çıkmak için önce **en az 12 test kullanıcısı 14 gün boyunca** kapalı teste katılmış olmalı. 12–15 arkadaşının Gmail adresini topla, kapalı test kanalına ekle, bağlantıyı gönder; 14 gün dolunca Play Console → Kontrol paneli → "Üretime erişim başvurusu".
- Mağaza kaydı: kısa ve uzun açıklama, 512 px simge (`public/icons/icon-512.png`), 1024×500 öne çıkan görsel, en az 2 yatay ekran görüntüsü.
- İçerik derecelendirme anketi: çizgi film tarzı şiddet (gemi savaşı), kumar yok, kullanıcı etkileşimi yok.
- **Gizlilik politikası:** oyun kişisel veri toplamaz. Kayıt ve isteğe bağlı oynanış kaydı yalnızca cihazdaki `localStorage`'da tutulur. Hazır sayfa: `https://arda-can.github.io/kara-bayrak-3d/gizlilik.html`.
- Veri güvenliği formu: "Veri toplanmıyor, paylaşılmıyor".

## 5. Altın paketleri (uygulama içi satın alma)

Oyun Google Play Billing'i web tarafından (Digital Goods API) kullanır. `android/twa-manifest.json` içinde `"features": { "playBilling": { "enabled": true } }` açık; paket bu ayarla yeniden üretilmeli (`bubblewrap update` → `bubblewrap build`).

1. Play Console → Ödeme profili oluştur (banka/vergi bilgileri; satış yapmak için zorunlu).
2. Play Console → Uygulama → Para kazanma → Ürünler → **Uygulama içi ürünler**. Şu kimliklerle 4 ürün aç (kimlik birebir aynı olmalı, fiyatı Console belirler):

   | Ürün kimliği | Altın | Önerilen fiyat |
   |---|---|---|
   | `altin_5000` | 5.000 | 29,99 TL |
   | `altin_10000` | 10.000 | 49,99 TL |
   | `altin_25000` | 25.000 | 99,99 TL |
   | `altin_60000` | 60.000 | 199,99 TL |

3. Lisans test hesabına kendi Google hesabını ekle (Ayarlar → Lisans testi), uygulamayı **dahili test** kanalından kur ve bir paket al: test hesabından para çekilmez.
4. Mutlaka dene: alımdan sonra altın geliyor mu, aynı paket tekrar alınabiliyor mu, ödeme ekranında uygulamayı kapatıp açınca altın geliyor mu.

Bilinen risk: Google'ın belgesi alımın 3 gün içinde sunucudan "onaylanmasını" (acknowledge) anlatıyor; onaylanmayan alım iade edilir. Bizim sunucumuz yok. Oyun her alımı hemen "tüketir" (consume). Play Billing kütüphanesinde tüketmek onay yerine geçer, ama bunu dahili testte **3 gün sonra** Play Console → Siparişler'den alımın iade edilmediğini görerek doğrula. İade ediliyorsa küçük bir sunucu işlevi (ör. Cloudflare Worker + Play Developer API) gerekir.

Web sürümünde (GitHub Pages) "Hazine" sekmesi paketleri gösterir ama satın alma yalnızca Play sürümünde açılır. Akışı denemek için adrese `?magaza=demo` ekle (sahte satın alma, para alınmaz; `?magaza=kapali` ile kapanır).
